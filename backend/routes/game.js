// The API for Festibus Spotter, the photo game. See docs/specs/catch-em-all.md.
//
// A player is whoever holds a token, sent as "Authorization: Bearer <token>".
// A player can only ever read their own collection and photos.

import { randomBytes } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import multipart from '@fastify/multipart';
import { getFleet } from '../lib/fleet.js';
import { gameStatus, acceptsCatches } from '../lib/game-config.js';
import { checkCatch, catchLocation } from '../lib/catch-check.js';
import { newToken, hashToken, tokenFromHeader, normalizeEmail } from '../lib/players.js';
import { RateLimiter } from '../lib/rate-limit.js';
import { openGame } from '../lib/game-runtime.js';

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

function catchView(entry) {
  return {
    id: entry.id,
    vehicleId: entry.vehicleId,
    kind: entry.kind,
    takenAt: new Date(entry.takenAt).toISOString(),
    source: entry.source,
    distanceM: entry.distanceM == null ? null : Math.round(entry.distanceM),
    routeId: entry.routeId,
    ...(entry.candidates ? { candidates: entry.candidates } : {}),
  };
}

function playerView(player) {
  return player && { email: player.email, photoPermission: player.photoPermission };
}

function progressOf(catches, fleet) {
  const settled = catches.filter((c) => c.vehicleId);
  const ids = new Set(fleet.vehicles.map((v) => v.id));
  return {
    road: settled.filter((c) => c.kind === 'road' && ids.has(c.vehicleId)).length,
    display: settled.filter((c) => c.kind === 'display' && ids.has(c.vehicleId)).length,
    total: fleet.vehicles.length,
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

  /** The caller's player, or null. */
  async function callerOf(request) {
    const token = tokenFromHeader(request.headers.authorization);
    if (!token) return { player: null };
    const { store } = await openGame();
    return { player: store.playerByTokenHash(hashToken(token)) ?? null, store };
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
    const { player, store } = await callerOf(request);
    if (!player) {
      reply.code(401).send({ error: 'no_player', message: 'Start the game first.' });
      return null;
    }
    if (!limiter.hit(`${kind}:player:${player.id}`, perPlayer, ctx.nowMs)) {
      limited(reply, limiter, `${kind}:player:${player.id}`);
      return null;
    }
    return { ...ctx, player, store };
  }

  fastify.addHook('onSend', async (request, reply, payload) => {
    if (!reply.hasHeader('Cache-Control')) reply.header('Cache-Control', 'no-store');
    return payload;
  });

  // Game status and settings, and the caller's collection
  fastify.get('/api/game', async (request, reply) => {
    const ctx = context();
    if (ctx.status === 'off' || ctx.status === 'upcoming') {
      return { status: ctx.status };
    }

    const address = `read:${clientAddress(request)}`;
    if (!limiter.hit(address, ctx.game.readsPerAddress, ctx.nowMs)) return limited(reply, limiter, address);

    const { player, store } = await callerOf(request);
    const catches = player ? store.catchesFor(player.id) : [];
    return {
      status: ctx.status,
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
      catches: catches.filter((c) => c.vehicleId).map(catchView),
      choosing: catches.filter((c) => !c.vehicleId).map(catchView),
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
      const player = store.createPlayer({
        tokenHash: hashToken(token),
        nowMs: ctx.nowMs,
        photoPermission,
        email: cleanEmail,
      });
      return { token, player: playerView(player) };
    }
  );

  // Submit a photo
  fastify.post('/api/game/catches', async (request, reply) => {
    const ctx = await gate(request, reply, 'catch');
    if (!ctx) return reply;
    const { game, fleet, nowMs, player, store } = ctx;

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

    let tracks = new Map();
    if (location) {
      const from = location.takenAtMs - (game.windowBeforeSeconds + game.lastSeenParkedHours * 3600) * 1000;
      const to = location.takenAtMs + (game.windowAfterSeconds + game.reportGapSeconds) * 1000;
      tracks = store.staysBetween(
        fleet.vehicles.map((v) => v.id),
        from,
        to
      );
    }

    const outcome = checkCatch({
      location,
      nowMs,
      game,
      vehicles: fleet.vehicles,
      tracks,
      caught: store.caughtKeys(player.id),
    });

    if (outcome.result !== 'caught' && outcome.result !== 'choose') {
      // Nothing is kept for a photo that caught nothing
      return outcome;
    }

    const photoKey = randomBytes(16).toString('hex');
    const { full, thumb } = await preparePhoto(photo, game);
    store.savePhoto(photoKey, full, thumb);

    const base = {
      playerId: player.id,
      takenAt: location.takenAtMs,
      submittedAt: nowMs,
      latitude: location.latitude,
      longitude: location.longitude,
      source: location.source,
      accuracyM: location.accuracyM,
      photoKey,
    };

    if (outcome.result === 'choose') {
      const entry = store.addCatch({ ...base, candidates: outcome.candidates });
      return { result: 'choose', catch: catchView(entry), candidates: outcome.candidates };
    }

    const entry = store.addCatch({
      ...base,
      vehicleId: outcome.vehicleId,
      kind: outcome.kind,
      distanceM: outcome.distanceM,
      routeId: outcome.routeId,
    });
    if (!entry) {
      // Caught the same vehicle a moment ago, in another tab
      store.removePhoto(photoKey);
      return { result: 'already_caught', vehicleId: outcome.vehicleId, kind: outcome.kind };
    }
    return {
      result: 'caught',
      catch: catchView(entry),
      progress: progressOf(store.catchesFor(player.id), fleet),
    };
  });

  // Settle a catch that matched several vehicles
  fastify.post(
    '/api/game/catches/:id/choose',
    {
      schema: {
        params: { type: 'object', properties: { id: { type: 'integer' } } },
        body: { type: 'object', required: ['vehicleId'], properties: { vehicleId: { type: 'string', maxLength: 20 } } },
      },
    },
    async (request, reply) => {
      const ctx = await gate(request, reply, 'update');
      if (!ctx) return reply;
      const { player, store, fleet } = ctx;

      const entry = store.catch(request.params.id);
      if (!entry || entry.playerId !== player.id) {
        return reply.code(404).send({ error: 'not_found', message: "That catch isn't yours, or doesn't exist." });
      }
      if (!entry.candidates) {
        return reply.code(409).send({ error: 'settled', message: 'That catch is already settled.' });
      }
      const choice = entry.candidates.find((c) => c.vehicleId === request.body.vehicleId);
      if (!choice) {
        return reply.code(400).send({ error: 'not_a_choice', message: "That vehicle wasn't one of the choices." });
      }
      if (!store.settleCatch(entry.id, choice)) {
        return { result: 'already_caught', vehicleId: choice.vehicleId, kind: choice.kind };
      }
      return {
        result: 'caught',
        catch: catchView(store.catch(entry.id)),
        progress: progressOf(store.catchesFor(player.id), fleet),
      };
    }
  );

  // The caller's own photo, or its thumbnail
  fastify.get(
    '/api/game/photos/:id',
    {
      schema: {
        params: { type: 'object', properties: { id: { type: 'integer' } } },
        querystring: { type: 'object', properties: { size: { type: 'string', enum: ['full', 'thumb'] } } },
      },
    },
    async (request, reply) => {
      const ctx = context();
      if (ctx.status === 'off' || ctx.status === 'upcoming') return reply.code(404).send({ error: 'not_found' });
      const address = `read:${clientAddress(request)}`;
      if (!limiter.hit(address, ctx.game.readsPerAddress, ctx.nowMs)) return limited(reply, limiter, address);

      const { player, store } = await callerOf(request);
      const entry = player && store.catch(request.params.id);
      // The same answer for someone else's photo as for none, so ids reveal nothing
      if (!entry || entry.playerId !== player.id) return reply.code(404).send({ error: 'not_found' });

      const file = store.photoPath(entry.photoKey, request.query.size === 'thumb' ? 'thumb' : 'full');
      if (!existsSync(file)) return reply.code(404).send({ error: 'not_found' });
      reply.header('Cache-Control', 'private, max-age=86400');
      reply.type('image/jpeg');
      return reply.send(createReadStream(file));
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
      ctx.store.setEmail(ctx.player.id, email, ctx.nowMs);
      return { player: playerView(ctx.store.player(ctx.player.id)) };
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
      ctx.store.setPhotoPermission(ctx.player.id, request.body.photoPermission, ctx.nowMs);
      return { player: playerView(ctx.store.player(ctx.player.id)) };
    }
  );
}
