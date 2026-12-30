// The game's API, end to end inside one process: a temporary fleet file with
// a game block, a temporary data directory, and requests through Fastify.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { makePhoto } from './exif-fixture.js';

const dir = mkdtempSync(path.join(tmpdir(), 'festibus-api-'));
const fleetFile = path.join(dir, 'fleet.json');
process.env.FLEET_FILE = fleetFile;
process.env.GAME_DATA_DIR = path.join(dir, 'game');

const NOW = Date.parse('2026-12-22T18:00:30-05:00');
const T = Date.parse('2026-12-22T18:00:00-05:00');
const MIN = 60 * 1000;
const HERE = { latitude: 39.9526, longitude: -75.1652 };
const north = (m) => HERE.latitude + m / 111194.9;

const GAME = {
  startsAt: '2026-12-12T10:00:00-05:00',
  endsAt: '2026-12-31T23:59:59-05:00',
  uploadsEndAt: '2027-01-03T23:59:59-05:00',
};

function writeFleet(game) {
  writeFileSync(
    fleetFile,
    JSON.stringify({
      vehicles: [
        { id: '9027', district: 'Elmwood' },
        { id: '9000', district: 'Woodland' },
        { id: '3230', district: 'Midvale', ridesFrom: '2026-12-21' },
        { id: '3252', district: 'Southern', ridesFrom: '2026-12-21' },
      ],
      ...(game ? { game } : {}),
    })
  );
}

let app;
let store;
let history;

before(async () => {
  writeFleet(GAME);
  const Fastify = (await import('fastify')).default;
  const gameRoutes = (await import('../routes/game.js')).default;
  const { openGame } = await import('../lib/game-runtime.js');
  app = Fastify();
  await app.register(gameRoutes, { now: () => NOW });
  await app.ready();
  ({ store, history } = await openGame());

  // 9027 and 9000 parked side by side, 40 m and 90 m north of City Hall;
  // 3230 parked 120 m south (before its ridesFrom date it would be a stamp,
  // but on December 22 it's a road catch)
  const stay = (vehicleId, metresNorth) =>
    history.merge(vehicleId, [
      { firstAt: T - 30 * MIN, lastAt: NOW, latitude: north(metresNorth), longitude: HERE.longitude, onTrip: false, routeId: null },
    ]);
  stay('9027', 40);
  stay('9000', 90);
  stay('3230', -120);
  stay('3252', 2000);
});

after(async () => {
  await app.close();
  const { closeGame } = await import('../lib/game-runtime.js');
  await closeGame();
  rmSync(dir, { recursive: true, force: true });
});

function multipart(fields, photo) {
  const boundary = '----festibus' + Math.random().toString(16).slice(2);
  const chunks = [];
  for (const [name, value] of Object.entries(fields)) {
    chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`));
  }
  if (photo) {
    chunks.push(
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="photo"; filename="p.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`),
      photo,
      Buffer.from('\r\n')
    );
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return { payload: Buffer.concat(chunks), headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

const auth = (token) => ({ authorization: `Bearer ${token}` });

async function start(body = { ageConfirmed: true, photoPermission: true }) {
  const res = await app.inject({ method: 'POST', url: '/api/game/start', payload: body });
  return res;
}

async function submit(token, { photo, fields = {} }) {
  const { payload, headers } = multipart(fields, photo);
  const res = await app.inject({ method: 'POST', url: '/api/game/catches', payload, headers: { ...headers, ...auth(token) } });
  return res;
}

const photoAt = (metresNorth, extra = {}) =>
  makePhoto(
    { latitude: north(metresNorth), longitude: HERE.longitude, taken: '2026:12:22 18:00:00', offset: '-05:00', ...extra },
    { width: 640, height: 480 }
  );

test('the game is off without a game block, and off until it has a start date', async () => {
  writeFleet(null);
  await new Promise((r) => setTimeout(r, 20));
  // Fleet edits are noticed by the file's modified time
  const off = await app.inject({ url: '/api/game' });
  assert.deepEqual(off.json(), { status: 'off', public: false });
  assert.equal((await start()).statusCode, 409);

  writeFleet({ ...GAME, startsAt: null });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual((await app.inject({ url: '/api/game' })).json(), { status: 'off', public: false });

  writeFleet(GAME);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal((await app.inject({ url: '/api/game' })).json().status, 'running');
});

test('starting needs the age confirmation, and a valid email if one is given', async () => {
  assert.equal((await start({ ageConfirmed: false })).statusCode, 400);
  assert.equal((await start({ photoPermission: true })).statusCode, 400);
  assert.equal((await start({ ageConfirmed: true, email: 'nope' })).statusCode, 400);
  const res = await start({ ageConfirmed: true, photoPermission: false, email: 'Rider@Example.com' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json().player, { email: 'rider@example.com', photoPermission: false });
  assert.ok(res.json().token.length >= 40);
});

test('a catch flow: one match, a choice, a miss, a repeat, and the collection', async () => {
  const { token } = (await start()).json();

  // Photo taken 130 m south of City Hall: only 3230 is within 150 m
  const one = await submit(token, { photo: await photoAt(-130) });
  assert.equal(one.statusCode, 200);
  assert.equal(one.json().result, 'caught');
  assert.equal(one.json().catch.vehicleId, '3230');
  assert.equal(one.json().catch.kind, 'road');
  assert.equal(one.json().catch.source, 'photo');
  assert.equal(one.json().catch.distanceM, 10);
  assert.deepEqual(one.json().progress, { road: 1, display: 0, test: 0, total: 4 });

  // At City Hall: 9027 (40 m) and 9000 (90 m) both match, and 3230 (120 m) is already caught
  const two = await submit(token, { photo: await photoAt(0) });
  assert.equal(two.json().result, 'choose');
  assert.deepEqual(two.json().candidates.map((c) => c.vehicleId), ['9027', '9000']);
  const pendingId = two.json().catch.id;

  const notAChoice = await app.inject({
    method: 'POST',
    url: `/api/game/catches/${pendingId}/choose`,
    payload: { vehicleId: '3252' },
    headers: auth(token),
  });
  assert.equal(notAChoice.statusCode, 400);
  const chose = await app.inject({
    method: 'POST',
    url: `/api/game/catches/${pendingId}/choose`,
    payload: { vehicleId: '9000' },
    headers: auth(token),
  });
  assert.equal(chose.json().result, 'caught');
  assert.equal(chose.json().catch.vehicleId, '9000');
  assert.deepEqual(chose.json().progress, { road: 2, display: 0, test: 0, total: 4 });

  // 600 m north: nothing close; 9000 is the nearest at 510 m
  const miss = await submit(token, { photo: await photoAt(600) });
  assert.deepEqual(miss.json(), { result: 'none', nearest: { vehicleId: '9000', distanceM: 510 }, radiusM: 150 });

  // Again beside 3230 only
  const repeat = await submit(token, { photo: await photoAt(-125) });
  assert.deepEqual(repeat.json(), { result: 'already_caught', vehicleId: '3230', kind: 'road' });

  const collection = (await app.inject({ url: '/api/game', headers: auth(token) })).json();
  assert.equal(collection.status, 'running');
  assert.equal(collection.settings.displayStampLabel, 'Met at LOVE Park');
  assert.deepEqual(collection.catches.map((c) => c.vehicleId).sort(), ['3230', '9000']);
  assert.deepEqual(collection.choosing, []);
  assert.deepEqual(collection.progress, { road: 2, display: 0, test: 0, total: 4 });

  // The rider's own photo, and its thumbnail, as JPEG
  const photo = await app.inject({ url: `/api/game/photos/${one.json().catch.id}`, headers: auth(token) });
  assert.equal(photo.statusCode, 200);
  assert.equal(photo.headers['content-type'], 'image/jpeg');
  const thumb = await app.inject({ url: `/api/game/photos/${one.json().catch.id}?size=thumb`, headers: auth(token) });
  assert.equal(thumb.statusCode, 200);
  assert.ok(thumb.rawPayload.length < photo.rawPayload.length);

  // Nobody else can read it
  const other = (await start()).json().token;
  assert.equal((await app.inject({ url: `/api/game/photos/${one.json().catch.id}`, headers: auth(other) })).statusCode, 404);
  assert.equal((await app.inject({ url: `/api/game/photos/${one.json().catch.id}` })).statusCode, 404);
  // Nor settle someone else's choice
  const theirs = await app.inject({
    method: 'POST',
    url: `/api/game/catches/${pendingId}/choose`,
    payload: { vehicleId: '9027' },
    headers: auth(other),
  });
  assert.equal(theirs.statusCode, 404);
});

test('a photo without a location counts by the browser, now', async () => {
  const { token } = (await start()).json();
  const noGps = await makePhoto(null, { width: 640, height: 480 });

  const browser = await submit(token, {
    photo: noGps,
    fields: { latitude: north(45), longitude: HERE.longitude, accuracy: 12 },
  });
  assert.equal(browser.json().result, 'choose');
  assert.equal(browser.json().catch.source, 'browser');

  const rough = await submit(token, { photo: noGps, fields: { latitude: north(45), longitude: HERE.longitude, accuracy: 400 } });
  assert.deepEqual(rough.json(), { result: 'inaccurate', accuracyM: 400, limitM: 100 });

  const nothing = await submit(token, { photo: noGps });
  assert.deepEqual(nothing.json(), { result: 'no_location' });
});

test('a photo of a bus before its ridesFrom date is a display stamp', async () => {
  const { token } = (await start()).json();
  // December 13, 3252 parked 20 m from the rider, reporting
  const dec13 = Date.parse('2026-12-13T14:00:00-05:00');
  history.merge('3252', [
    { firstAt: dec13 - 60 * MIN, lastAt: dec13 + 60 * MIN, latitude: north(20), longitude: HERE.longitude + 0.01, onTrip: false, routeId: null },
  ]);
  const photo = await makePhoto(
    { latitude: HERE.latitude, longitude: HERE.longitude + 0.01, taken: '2026:12:13 14:00:00', offset: '-05:00' },
    { width: 640, height: 480 }
  );
  const res = await submit(token, { photo });
  assert.equal(res.json().result, 'caught');
  assert.equal(res.json().catch.vehicleId, '3252');
  assert.equal(res.json().catch.kind, 'display');
  assert.deepEqual(res.json().progress, { road: 0, display: 1, test: 0, total: 4 });
});

test('email and photo permission can be changed; bad requests are refused', async () => {
  const { token } = (await start()).json();
  assert.equal((await app.inject({ method: 'POST', url: '/api/game/save', payload: { email: 'x' }, headers: auth(token) })).statusCode, 400);
  const saved = await app.inject({ method: 'POST', url: '/api/game/save', payload: { email: 'a@example.com' }, headers: auth(token) });
  assert.deepEqual(saved.json().player, { email: 'a@example.com', photoPermission: true });
  const perm = await app.inject({
    method: 'POST',
    url: '/api/game/permission',
    payload: { photoPermission: false },
    headers: auth(token),
  });
  assert.equal(perm.json().player.photoPermission, false);

  // No token, a made-up token, not a photo
  assert.equal((await app.inject({ method: 'POST', url: '/api/game/save', payload: { email: 'a@example.com' } })).statusCode, 401);
  assert.equal(
    (await app.inject({ method: 'POST', url: '/api/game/save', payload: { email: 'a@example.com' }, headers: auth('x'.repeat(43)) })).statusCode,
    401
  );
  const notPhoto = await submit(token, { photo: Buffer.from('<html></html>') });
  assert.equal(notPhoto.statusCode, 415);
  const noPhoto = await submit(token, {});
  assert.equal(noPhoto.statusCode, 400);
});

test('GET /api/game says whether the game is public; nothing else depends on it', async () => {
  delete process.env.GAME_PUBLIC;
  assert.equal((await app.inject({ url: '/api/game' })).json().public, false);
  for (const value of ['1', 'true', 'TRUE']) {
    process.env.GAME_PUBLIC = value;
    assert.equal((await app.inject({ url: '/api/game' })).json().public, true, value);
  }
  for (const value of ['0', 'false', 'yes', '']) {
    process.env.GAME_PUBLIC = value;
    assert.equal((await app.inject({ url: '/api/game' })).json().public, false, value);
  }
  // Not public, and the API works the same: the switch only decides what the page shows
  process.env.GAME_PUBLIC = 'false';
  assert.equal((await start()).statusCode, 200);
  delete process.env.GAME_PUBLIC;
});

test('a catch waiting on a choice can be given up, and its photo read until then, only by its player', async () => {
  const { token } = (await start()).json();
  const other = (await start()).json().token;
  // At City Hall: 9027, 9000 and 3230 all match
  const res = await submit(token, { photo: await photoAt(0) });
  assert.equal(res.json().result, 'choose');
  const id = res.json().catch.id;

  // The waiting choice is listed, and its photo can be read by its player only
  const listed = (await app.inject({ url: '/api/game', headers: auth(token) })).json().choosing;
  assert.deepEqual(listed.map((c) => c.id), [id]);
  assert.equal(listed[0].candidates.length, 3);
  const photo = await app.inject({ url: `/api/game/photos/${id}`, headers: auth(token) });
  assert.equal(photo.statusCode, 200);
  assert.equal(photo.headers['content-type'], 'image/jpeg');
  assert.equal((await app.inject({ url: `/api/game/photos/${id}?size=thumb`, headers: auth(token) })).statusCode, 200);
  assert.equal((await app.inject({ url: `/api/game/photos/${id}`, headers: auth(other) })).statusCode, 404);

  // Someone else can't give it up
  assert.equal((await app.inject({ method: 'DELETE', url: `/api/game/catches/${id}`, headers: auth(other) })).statusCode, 404);
  assert.equal((await app.inject({ method: 'DELETE', url: `/api/game/catches/${id}` })).statusCode, 401);

  const gone = await app.inject({ method: 'DELETE', url: `/api/game/catches/${id}`, headers: auth(token) });
  assert.deepEqual(gone.json(), { result: 'given_up' });
  assert.deepEqual((await app.inject({ url: '/api/game', headers: auth(token) })).json().choosing, []);
  assert.equal((await app.inject({ url: `/api/game/photos/${id}`, headers: auth(token) })).statusCode, 404);
  // Giving up twice, or a settled catch, finds nothing
  assert.equal((await app.inject({ method: 'DELETE', url: `/api/game/catches/${id}`, headers: auth(token) })).statusCode, 404);
  assert.equal((await app.inject({ method: 'DELETE', url: '/api/game/catches/9027-road', headers: auth(token) })).statusCode, 404);
});

test('a tester can move one vehicle for their own catch check; it makes a test catch that never counts', async () => {
  const { token } = (await start()).json();
  // 2 km east of City Hall: no vehicle is anywhere near
  const far = { latitude: HERE.latitude, longitude: HERE.longitude + 0.0235 };
  const photo = await makePhoto(
    { ...far, taken: '2026:12:22 18:00:00', offset: '-05:00' },
    { width: 640, height: 480 }
  );
  const override = { testBus: '9027', testLat: String(far.latitude), testLon: String(far.longitude) };
  const before = history.stays.get('9027').length;

  // Without the override: nothing there
  assert.equal((await submit(token, { photo })).json().result, 'none');

  // Invalid overrides are ignored: the request is checked as a normal one
  for (const bad of [
    { ...override, testBus: '4627' },
    { ...override, testLat: '95' },
    { ...override, testLon: 'east' },
    { testBus: '9027' },
  ]) {
    assert.equal((await submit(token, { photo, fields: bad })).json().result, 'none', JSON.stringify(bad));
  }

  // With the switch off, the override is refused
  process.env.GAME_TEST_MODE = 'false';
  assert.equal((await submit(token, { photo, fields: override })).json().result, 'none');
  assert.equal((await app.inject({ url: '/api/game', headers: auth(token) })).json().testMode, false);
  delete process.env.GAME_TEST_MODE;
  assert.equal((await app.inject({ url: '/api/game', headers: auth(token) })).json().testMode, true);

  // With it: 9027 counts as standing right there, for this request only
  const tested = await submit(token, { photo, fields: override });
  assert.equal(tested.json().result, 'caught');
  assert.equal(tested.json().catch.vehicleId, '9027');
  assert.equal(tested.json().catch.test, true);
  assert.deepEqual(tested.json().progress, { road: 0, display: 0, test: 1, total: 4 });

  // Nothing shared changed: another rider's photo there still finds nothing, and no history was written
  const other = (await start()).json().token;
  assert.equal((await submit(other, { photo })).json().result, 'none');
  assert.equal(history.stays.get('9027').length, before);

  // A second test catch of the same vehicle is a repeat
  assert.equal((await submit(token, { photo, fields: override })).json().result, 'already_caught');

  // A real catch of the same vehicle replaces the test one
  const real = await submit(token, { photo: await photoAt(10) });
  assert.equal(real.json().result, 'choose');
  const settled = await app.inject({
    method: 'POST',
    url: `/api/game/catches/${real.json().catch.id}/choose`,
    payload: { vehicleId: '9027' },
    headers: auth(token),
  });
  assert.equal(settled.json().result, 'caught');
  assert.equal(settled.json().catch.test, false);
  const collection = (await app.inject({ url: '/api/game', headers: auth(token) })).json();
  assert.deepEqual(collection.catches.filter((c) => c.vehicleId === '9027').map((c) => c.test), [false]);
  assert.equal(collection.progress.test, 0);
  assert.equal(collection.progress.road, 1);

  // A test catch never replaces a real one, and a real one never replaces a real one
  assert.equal((await submit(token, { photo, fields: override })).json().result, 'already_caught');
  assert.equal((await submit(token, { photo: await photoAt(-125) })).json().result, 'caught');
  const again = await submit(token, { photo: await photoAt(-125) });
  assert.equal(again.json().result, 'already_caught');
});

test('catches of a vehicle that has left the fleet still count, and it can no longer be caught', async () => {
  const { hashToken } = await import('../lib/players.js');
  const { countedCatches } = await import('../lib/standings.js');
  const { token } = (await start()).json();
  const key = hashToken(token);
  const collection = async () => {
    const res = await app.inject({ url: '/api/game', headers: auth(token) });
    assert.equal(res.statusCode, 200);
    return res.json();
  };

  // 3416 isn't in the fleet file; these were caught while it was
  const image = await photoAt(0);
  const photos = { full: image, thumb: image };
  const base = { takenAt: T, submittedAt: T, ...HERE, source: 'photo', accuracyM: null, distanceM: 20, routeId: null };
  await store.addCatch(key, { ...base, vehicleId: '3416', kind: 'display' }, photos);
  assert.deepEqual((await collection()).progress, { road: 0, display: 1, test: 0, total: 4 });
  await store.addCatch(key, { ...base, vehicleId: '3416', kind: 'road' }, photos);

  const held = await collection();
  assert.deepEqual(held.catches.map((c) => c.id).sort(), ['3416-display', '3416-road']);
  assert.deepEqual(held.progress, { road: 1, display: 1, test: 0, total: 5 });
  assert.equal((await app.inject({ url: '/api/game/photos/3416-road', headers: auth(token) })).statusCode, 200);

  // A new catch adds to it, and the count shown is the one the standings use
  const next = await submit(token, { photo: await photoAt(-130) });
  assert.equal(next.json().catch.vehicleId, '3230');
  assert.deepEqual(next.json().progress, { road: 2, display: 1, test: 0, total: 5 });
  assert.equal(countedCatches(await store.catchesFor(key), Date.parse(GAME.endsAt)), 2);

  // A photo that was already waiting on a choice can still be settled as it
  const other = (await start()).json().token;
  const pending = await store.addPending(
    hashToken(other),
    { ...base, candidates: [{ vehicleId: '3416', kind: 'road', distanceM: 20, routeId: null }, { vehicleId: '9027', kind: 'road', distanceM: 40, routeId: null }] },
    photos
  );
  const settled = await app.inject({
    method: 'POST',
    url: `/api/game/catches/${pending.id}/choose`,
    payload: { vehicleId: '3416' },
    headers: auth(other),
  });
  assert.equal(settled.json().result, 'caught');
  assert.deepEqual(settled.json().progress, { road: 1, display: 0, test: 0, total: 5 });

  // Parked right beside the rider, it is not offered any more
  history.merge('3416', [
    { firstAt: T - 30 * MIN, lastAt: NOW, latitude: north(1000), longitude: HERE.longitude, onTrip: false, routeId: null },
  ]);
  const miss = await submit(token, { photo: await photoAt(1000) });
  assert.equal(miss.json().result, 'none');
  assert.notEqual(miss.json().nearest.vehicleId, '3416');
});
