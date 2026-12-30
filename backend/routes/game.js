// The API for Festibus Spotter, the photo game. See docs/specs/catch-em-all.md.
//
// A player is whoever holds a token, sent as "Authorization: Bearer <token>".
// A player can only ever read their own collection and photos. Each request
// reads and writes only the caller's own objects.

import multipart from '@fastify/multipart';
import { getFleet } from '../lib/fleet.js';
import { gameStatus, acceptsCatches } from '../lib/game-config.js';
import { checkCatch, catchLocation } from '../lib/catch-check.js';
import { newToken, hashToken, tokenFromHeader, normalizeEmail } from '../lib/players.js';
import { RateLimiter } from '../lib/rate-limit.js';
import { openGame, gameIsPublic, gameTestMode } from '../lib/game-runtime.js';

// Photo handling loads sharp, a native module; only load it when a photo arrives
const photoTools = () => import('../lib/photo-meta.js');

const TEN_MINUTES = 10 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

// The ingress adds the rider's address as the last X-Forwarded-For entry
function clientAddress(request) {
  const forwarded = String(request.headers['x-forwarded-for'] ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  return forwarded.at(-1) || request.socket.remoteAddress || 'unknown';
}

function toNumber(value) {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/**
 * A tester's override from a catch request: one fleet vehicle placed at given
 * coordinates, for this request's check only. Null when test mode is off or
 * anything is out of place (then the request is checked as a normal one).
 */
export function testOverride(fields, fleet, enabled) {
  if (!enabled || !fields.testBus) return null;
  const latitude = toNumber(fields.testLat);
  const longitude = toNumber(fields.testLon);
  if (latitude == null || longitude == null || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  if (!fleet.vehicles.some((v) => v.id === fields.testBus)) return null;
  return { vehicleId: fields.testBus, latitude, longitude };
}

function catchView(entry) {
  return {
    id: entry.id,
    test: Boolean(entry.test),
    vehicleId: entry.vehicleId ?? null,
    kind: entry.kind ?? null,
    takenAt: new Date(entry.takenAt).toISOString(),
    source: entry.source,
    distanceM: entry.distanceM == null ? null : Math.round(entry.distanceM),
    routeId: entry.routeId ?? null,
    ...(entry.candidates ? { candidates: entry.candidates } : {}),
  };
}

function playerView(player) {
  return player && { email: player.email, photoPermission: player.photoPermission };
}

// Test catches are shown in the collection but never counted. A catch of a
// vehicle that has since left the fleet still counts, as it does in the
// standings; a rider who caught one on the road has it in their total too, so
// the count never passes the total.
function progressOf(catches, fleet) {
  const real = catches.filter((c) => !c.test);
  const road = real.filter((c) => c.kind === 'road');
  const catchable = new Set([...fleet.vehicles.map((v) => v.id), ...road.map((c) => c.vehicleId)]);
  return {
    road: road.length,
    display: real.filter((c) => c.kind === 'display').length,
    test: catches.filter((c) => c.test).length,
    total: catchable.size,
  };
}

export default async function gameRoutes(fastify, { now = () => Date.now() } = {}) {
  const limiter = new RateLimiter(TEN_MINUTES);
  const startLimiter = new RateLimiter(HOUR);

  // Uploads are only parsed here; the rest of the app is untouched
  await fastify.register(multipart, {
    limits: { files: 1, fields: 10, fieldSize: 1000, parts: 12, fileSize: 50 * 1024 * 1024 },
  });

  function context() {
    const fleet = getFleet();
    const nowMs = now();
    return { fleet, game: fleet.game, nowMs, status: gameStatus(fleet.game, nowMs) };
  }

  function limited(reply, limiterUsed, key) {
    reply.header('Retry-After', String(limiterUsed.retryAfterSeconds(key)));
    return reply.code(429).send({ error: 'too_many_requests', message: 'Too many tries. Wait a few minutes and try again.' });
  }

  // Storage problems answer 503 rather than a bare 500
  fastify.setErrorHandler((error, request, reply) => {
    if (error.statusCode && error.statusCode < 500) return reply.send(error);
    request.log.error(error);
    return reply.code(503).send({ error: 'unavailable', message: "The game can't be reached right now. Try again soon." });
  });

  /** The caller's player (or null), and the game's store. */
  async function callerOf(request) {
    const { store, history } = await openGame();
    const token = tokenFromHeader(request.headers.authorization);
    const player = token ? await store.getPlayer(hashToken(token)) : null;
    return { player, store, history };
  }

  /**
   * Common gate for requests that change something: the game must be taking
   * entries, the caller must be a player, and within the limits.
   */
  async function gate(request, reply, kind) {
    const ctx = context();
    if (!acceptsCatches(ctx.game, ctx.nowMs)) {
      reply.code(409).send({ error: 'not_running', message: 'Festibus Spotter is not taking entries right now.' });
      return null;
    }
    const address = `addr:${clientAddress(request)}`;
    const [perAddress, perPlayer] =
      kind === 'catch'
        ? [ctx.game.catchesPerAddress, ctx.game.catchesPerPlayer]
        : [ctx.game.updatesPerAddress, ctx.game.updatesPerPlayer];
    if (!limiter.hit(`${kind}:${address}`, perAddress, ctx.nowMs)) {
      limited(reply, limiter, `${kind}:${address}`);
      return null;
    }
    const { player, store, history } = await callerOf(request);
    if (!player) {
      reply.code(401).send({ error: 'no_player', message: 'Start the game first.' });
      return null;
    }
    if (!limiter.hit(`${kind}:player:${player.key}`, perPlayer, ctx.nowMs)) {
      limited(reply, limiter, `${kind}:player:${player.key}`);
      return null;
    }
    return { ...ctx, player, store, history };
  }

  fastify.addHook('onSend', async (request, reply, payload) => {
    if (!reply.hasHeader('Cache-Control')) reply.header('Cache-Control', 'no-store');
    return payload;
  });

  // Game status and settings, and the caller's collection. "public" says
  // whether the game is open to everyone or only to testers; it only decides
  // what the page shows, and gates nothing here.
  fastify.get('/api/game', async (request, reply) => {
    const ctx = context();
    const isPublic = gameIsPublic();
    if (ctx.status === 'off' || ctx.status === 'upcoming') {
      return { status: ctx.status, public: isPublic };
    }

    const address = `read:${clientAddress(request)}`;
    if (!limiter.hit(address, ctx.game.readsPerAddress, ctx.nowMs)) return limited(reply, limiter, address);

    const { player, store } = await callerOf(request);
    const [catches, choosing] = player
      ? await Promise.all([store.catchesFor(player.key), store.pendingFor(player.key)])
      : [[], []];
    return {
      status: ctx.status,
      public: isPublic,
      testMode: gameTestMode(),
      settings: {
        startsAt: new Date(ctx.game.startsAt).toISOString(),
        endsAt: new Date(ctx.game.endsAt).toISOString(),
        uploadsEndAt: new Date(ctx.game.uploadsEndAt).toISOString(),
        catchRadiusMeters: ctx.game.catchRadiusMeters,
        maxAccuracyMeters: ctx.game.maxAccuracyMeters,
        maxPhotoMegabytes: ctx.game.maxPhotoMegabytes,
        prizes: ctx.game.prizes,
        displayStampLabel: ctx.game.displayStampLabel,
      },
      player: playerView(player),
      catches: catches.map(catchView),
      choosing: choosing.map(catchView),
      progress: progressOf(catches, ctx.fleet),
    };
  });

  // Start: confirm age, set the photo permission, optionally leave an email
  fastify.post(
    '/api/game/start',
    {
      schema: {
        body: {
          type: 'object',
          required: ['ageConfirmed'],
          properties: {
            ageConfirmed: { type: 'boolean' },
            photoPermission: { type: 'boolean' },
            email: { type: ['string', 'null'], maxLength: 254 },
          },
        },
      },
    },
    async (request, reply) => {
      const ctx = context();
      if (!acceptsCatches(ctx.game, ctx.nowMs)) {
        return reply.code(409).send({ error: 'not_running', message: 'Festibus Spotter is not taking entries right now.' });
      }
      const address = `start:${clientAddress(request)}`;
      if (!startLimiter.hit(address, ctx.game.startsPerAddress, ctx.nowMs)) return limited(reply, startLimiter, address);

      const { ageConfirmed, photoPermission = true, email } = request.body;
      if (ageConfirmed !== true) {
        return reply.code(400).send({ error: 'age', message: 'You must be 18 or older to play.' });
      }
      let cleanEmail = null;
      if (email != null && email.trim() !== '') {
        cleanEmail = normalizeEmail(email);
        if (!cleanEmail) return reply.code(400).send({ error: 'email', message: "That email address doesn't look right." });
      }

      const { store } = await openGame();
      const token = newToken();
      const player = await store.createPlayer(hashToken(token), { nowMs: ctx.nowMs, photoPermission, email: cleanEmail });
      return { token, player: playerView(player) };
    }
  );

  // Submit a photo
  fastify.post('/api/game/catches', async (request, reply) => {
    const ctx = await gate(request, reply, 'catch');
    if (!ctx) return reply;
    const { game, fleet, nowMs, player, store, history } = ctx;

    if (!request.isMultipart()) {
      return reply.code(415).send({ error: 'not_multipart', message: 'Send the photo as a file upload.' });
    }

    const fields = {};
    let photo = null;
    try {
      for await (const part of request.parts({ limits: { fileSize: game.maxPhotoMegabytes * 1024 * 1024 } })) {
        if (part.type === 'file') {
          if (part.fieldname === 'photo' && !photo) photo = await part.toBuffer();
          else await part.toBuffer();
        } else {
          fields[part.fieldname] = part.value;
        }
      }
    } catch (error) {
      if (error.statusCode === 413 || error.code === 'FST_REQ_FILE_TOO_LARGE') {
        return reply
          .code(413)
          .send({ error: 'too_large', message: `That photo is too big. The limit is ${game.maxPhotoMegabytes} MB.` });
      }
      throw error;
    }

    const { readPhotoMeta, preparePhoto, isImage } = await photoTools();
    if (!photo || photo.length === 0) {
      return reply.code(400).send({ error: 'no_photo', message: 'Add a photo to catch a Festibus.' });
    }
    if (!(await isImage(photo))) {
      return reply.code(415).send({ error: 'not_an_image', message: "That file isn't a photo we can read." });
    }

    const location = catchLocation(
      await readPhotoMeta(photo),
      { latitude: toNumber(fields.latitude), longitude: toNumber(fields.longitude), accuracyM: toNumber(fields.accuracy) },
      nowMs
    );

    // A tester's override moves one vehicle for this request's check only:
    // nothing shared changes, and position history is not written
    const override = testOverride(fields, fleet, gameTestMode());
    let vehicles = fleet.vehicles;
    let tracks = new Map();
    if (location) {
      const from = location.takenAtMs - (game.windowBeforeSeconds + game.lastSeenParkedHours * 3600) * 1000;
      const to = location.takenAtMs + (game.windowAfterSeconds + game.reportGapSeconds) * 1000;
      tracks = await history.staysBetween(
        fleet.vehicles.map((v) => v.id),
        from,
        to
      );
      if (override) {
        tracks = new Map(tracks);
        tracks.set(override.vehicleId, [
          { vehicleId: override.vehicleId, firstAt: from, lastAt: to, latitude: override.latitude, longitude: override.longitude, onTrip: false, routeId: null },
        ]);
        // Its display position, if any, doesn't apply either
        vehicles = fleet.vehicles.map((v) => (v.id === override.vehicleId ? { ...v, display: null } : v));
      }
    }

    const outcome = checkCatch({
      location,
      nowMs,
      game,
      vehicles,
      tracks,
      // A real catch may replace a test catch, so only real ones count as held for it
      caught: await store.caughtKeys(player.key, { realOnly: !override }),
    });

    if (outcome.result !== 'caught' && outcome.result !== 'choose') {
      // Nothing is kept for a photo that caught nothing
      return outcome;
    }

    const photos = await preparePhoto(photo, game);
    const base = {
      takenAt: location.takenAtMs,
      submittedAt: nowMs,
      latitude: location.latitude,
      longitude: location.longitude,
      source: location.source,
      accuracyM: location.accuracyM,
      // Made under a tester's override: shown, never counted
      test: Boolean(override),
    };

    if (outcome.result === 'choose') {
      const pending = await store.addPending(player.key, { ...base, candidates: outcome.candidates }, photos);
      return { result: 'choose', catch: catchView(pending), candidates: outcome.candidates };
    }

    const entry = await store.addCatch(
      player.key,
      { ...base, vehicleId: outcome.vehicleId, kind: outcome.kind, distanceM: outcome.distanceM, routeId: outcome.routeId },
      photos
    );
    if (!entry) {
      // Caught the same vehicle a moment ago, in another tab
      return { result: 'already_caught', vehicleId: outcome.vehicleId, kind: outcome.kind };
    }
    return {
      result: 'caught',
      catch: catchView(entry),
      progress: progressOf(await store.catchesFor(player.key), fleet),
    };
  });

  // Settle a catch that matched several vehicles
  fastify.post(
    '/api/game/catches/:id/choose',
    {
      schema: {
        params: { type: 'object', properties: { id: { type: 'string', maxLength: 40 } } },
        body: { type: 'object', required: ['vehicleId'], properties: { vehicleId: { type: 'string', maxLength: 20 } } },
      },
    },
    async (request, reply) => {
      const ctx = await gate(request, reply, 'update');
      if (!ctx) return reply;
      const { player, store, fleet } = ctx;

      // Looked up under the caller's own key, so someone else's id finds nothing
      const pending = await store.getPending(player.key, request.params.id);
      if (!pending) {
        return reply.code(404).send({ error: 'not_found', message: "That choice isn't yours, or is already settled." });
      }
      const choice = pending.candidates.find((c) => c.vehicleId === request.body.vehicleId);
      if (!choice) {
        return reply.code(400).send({ error: 'not_a_choice', message: "That vehicle wasn't one of the choices." });
      }
      const entry = await store.settlePending(player.key, pending, choice);
      if (!entry) {
        return { result: 'already_caught', vehicleId: choice.vehicleId, kind: choice.kind };
      }
      return {
        result: 'caught',
        catch: catchView(entry),
        progress: progressOf(await store.catchesFor(player.key), fleet),
      };
    }
  );

  // Give up a catch that is waiting on a choice: its objects and photo are deleted
  fastify.delete(
    '/api/game/catches/:id',
    { schema: { params: { type: 'object', properties: { id: { type: 'string', maxLength: 40 } } } } },
    async (request, reply) => {
      const ctx = await gate(request, reply, 'update');
      if (!ctx) return reply;
      // Looked up under the caller's own key, so someone else's id finds nothing
      const pending = await ctx.store.getPending(ctx.player.key, request.params.id);
      if (!pending) {
        return reply.code(404).send({ error: 'not_found', message: "That choice isn't yours, or is already settled." });
      }
      await ctx.store.removePending(ctx.player.key, pending.id);
      return { result: 'given_up' };
    }
  );

  // The caller's own photo, or its thumbnail
  fastify.get(
    '/api/game/photos/:id',
    {
      schema: {
        params: { type: 'object', properties: { id: { type: 'string', maxLength: 40 } } },
        querystring: { type: 'object', properties: { size: { type: 'string', enum: ['full', 'thumb'] } } },
      },
    },
    async (request, reply) => {
      const ctx = context();
      if (ctx.status === 'off' || ctx.status === 'upcoming') return reply.code(404).send({ error: 'not_found' });
      const address = `read:${clientAddress(request)}`;
      if (!limiter.hit(address, ctx.game.readsPerAddress, ctx.nowMs)) return limited(reply, limiter, address);

      const { player, store } = await callerOf(request);
      // Photos are found under the caller's own key, so another player's are never reachable
      const stream = player && (await store.photoStream(player.key, request.params.id, request.query.size));
      if (!stream) return reply.code(404).send({ error: 'not_found' });
      reply.header('Cache-Control', 'private, max-age=86400');
      reply.type('image/jpeg');
      return reply.send(stream);
    }
  );

  // Leave an email address. Version 1 stores it and sends nothing.
  fastify.post(
    '/api/game/save',
    {
      schema: {
        body: { type: 'object', required: ['email'], properties: { email: { type: 'string', maxLength: 254 } } },
      },
    },
    async (request, reply) => {
      const ctx = await gate(request, reply, 'update');
      if (!ctx) return reply;
      const email = normalizeEmail(request.body.email);
      if (!email) return reply.code(400).send({ error: 'email', message: "That email address doesn't look right." });
      return { player: playerView(await ctx.store.setEmail(ctx.player.key, email, ctx.nowMs)) };
    }
  );

  // Change the photo permission
  fastify.post(
    '/api/game/permission',
    {
      schema: {
        body: {
          type: 'object',
          required: ['photoPermission'],
          properties: { photoPermission: { type: 'boolean' } },
        },
      },
    },
    async (request, reply) => {
      const ctx = await gate(request, reply, 'update');
      if (!ctx) return reply;
      const player = await ctx.store.setPhotoPermission(ctx.player.key, request.body.photoPermission, ctx.nowMs);
      return { player: playerView(player) };
    }
  );
}
