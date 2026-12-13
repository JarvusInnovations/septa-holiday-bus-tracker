// The crew page's tally and the page itself: a temporary fleet file with a
// game block, a temporary data directory, and requests through Fastify.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { tallyByVehicle, CrewTally } from '../lib/crew-tally.js';

const dir = mkdtempSync(path.join(tmpdir(), 'festibus-crew-'));
const fleetFile = path.join(dir, 'fleet.json');
const publicDir = path.join(dir, 'public');
process.env.FLEET_FILE = fleetFile;
process.env.GAME_DATA_DIR = path.join(dir, 'game');

const NOW = Date.parse('2026-12-13T12:00:00-05:00');
const VEHICLES = [
  { id: '9027', name: 'Home Alone' },
  { id: '3230', name: 'Star Wars', ridesFrom: '2026-12-21' },
  { id: '3252', name: 'Bluey', ridesFrom: '2026-12-21' },
];
writeFileSync(
  fleetFile,
  JSON.stringify({
    vehicles: VEHICLES,
    game: { startsAt: '2026-12-12T00:00:00-05:00', endsAt: '2026-12-31T23:59:59-05:00', uploadsEndAt: '2027-01-03T23:59:59-05:00' },
  })
);
mkdirSync(publicDir);
writeFileSync(path.join(publicDir, 'crew.html'), '<!doctype html><meta name="robots" content="noindex"><title>Crew</title>');

const KEY_A = 'a'.repeat(64);
const KEY_B = 'b'.repeat(64);
let app;
let storage;
let clock = NOW;

const putCatch = (key, vehicleId, kind, extra = {}) =>
  storage.put(
    `catches/${key}/${vehicleId}-${kind}.json`,
    JSON.stringify({ id: `${vehicleId}-${kind}`, vehicleId, kind, test: false, takenAt: NOW, email: 'never@example.com', ...extra })
  );

before(async () => {
  const Fastify = (await import('fastify')).default;
  const crewRoutes = (await import('../routes/crew.js')).default;
  const { openGame } = await import('../lib/game-runtime.js');
  ({ storage } = await openGame());
  await putCatch(KEY_A, '3230', 'display');
  await putCatch(KEY_B, '3230', 'display');
  await putCatch(KEY_A, '9027', 'road');
  await putCatch(KEY_B, '3252', 'display', { test: true });
  // Waiting on a rider's choice: not a catch yet
  await storage.put(`pending/${KEY_A}/0123456789abcdef.json`, JSON.stringify({ vehicleId: '3252' }));
  app = Fastify();
  await app.register(crewRoutes, { publicDir, now: () => clock, ttlMs: 30000 });
  await app.ready();
});

after(async () => {
  await app.close();
  const { closeGame } = await import('../lib/game-runtime.js');
  await closeGame();
  rmSync(dir, { recursive: true, force: true });
});

test('the tally counts catches per vehicle, most first, with a total; test catches and pending choices never count', async () => {
  const res = await app.inject({ method: 'GET', url: '/api/crew/tally' });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.status, 'running');
  assert.equal(body.total, 3);
  assert.equal(body.updatedAt, new Date(NOW).toISOString());
  assert.deepEqual(
    body.vehicles.map((v) => [v.id, v.name, v.count, v.stamps, v.road]),
    [
      ['3230', 'Star Wars', 2, 2, 0],
      ['9027', 'Home Alone', 1, 0, 1],
      ['3252', 'Bluey', 0, 0, 0],
    ]
  );
  assert.match(res.headers['cache-control'], /max-age=30/);
});

test('the tally says nothing about players', async () => {
  const text = (await app.inject({ method: 'GET', url: '/api/crew/tally' })).body;
  for (const secret of [KEY_A, KEY_B, 'never@example.com', 'catches/', 'players']) assert.ok(!text.includes(secret), secret);
  const keys = new Set((await app.inject({ method: 'GET', url: '/api/crew/tally' })).json().vehicles.flatMap(Object.keys));
  assert.deepEqual([...keys].sort(), ['count', 'id', 'name', 'road', 'stamps', 'type']);
});

test('the tally is cached briefly, then counted again', async () => {
  await putCatch(KEY_B, '9027', 'road');
  clock = NOW + 10 * 1000;
  assert.equal((await app.inject({ method: 'GET', url: '/api/crew/tally' })).json().total, 3);
  clock = NOW + 31 * 1000;
  const fresh = (await app.inject({ method: 'GET', url: '/api/crew/tally' })).json();
  assert.equal(fresh.total, 4);
  assert.equal(fresh.updatedAt, new Date(NOW + 31 * 1000).toISOString());
});

test('concurrent requests share one count, and a real catch is read only once', async () => {
  let lists = 0;
  let reads = 0;
  const counting = {
    list: async (prefix) => {
      lists += 1;
      return storage.list(prefix);
    },
    get: async (name) => {
      reads += 1;
      return storage.get(name);
    },
  };
  const tally = new CrewTally(counting, { ttlMs: 1000 });
  const fleet = { vehicles: VEHICLES.map((v) => ({ type: 'bus', ...v })) };
  await Promise.all(Array.from({ length: 20 }, () => tally.get(fleet, NOW)));
  assert.equal(lists, 1);
  assert.equal(reads, 5); // four real catches and one test catch
  await tally.get(fleet, NOW + 2000);
  assert.equal(lists, 2);
  assert.equal(reads, 6); // only the test catch, which a real one may replace, is read again
});

test('a test catch replaced by a real one is counted once it is real', () => {
  const vehicles = [{ id: '1', type: 'bus' }];
  assert.equal(tallyByVehicle([{ vehicleId: '1', kind: 'road', test: true }], vehicles).total, 0);
  assert.equal(tallyByVehicle([{ vehicleId: '1', kind: 'road', test: false }], vehicles).total, 1);
  // A vehicle no longer in the fleet is left out
  assert.equal(tallyByVehicle([{ vehicleId: '2', kind: 'road', test: false }], vehicles).total, 0);
});

test('the crew page is served at /crew and /crew/, marked noindex', async () => {
  for (const url of ['/crew', '/crew/']) {
    const res = await app.inject({ method: 'GET', url });
    assert.equal(res.statusCode, 200, url);
    assert.match(res.headers['content-type'], /text\/html/);
    assert.match(res.headers['x-robots-tag'], /noindex/);
    assert.match(res.body, /noindex/);
  }
});

test('with no game, the tally says off and reads nothing', async () => {
  const Fastify = (await import('fastify')).default;
  const crewRoutes = (await import('../routes/crew.js')).default;
  writeFileSync(fleetFile, JSON.stringify({ vehicles: VEHICLES }));
  // The fleet file is re-read when its modification time changes
  const later = new Date(Date.now() + 5000);
  const { utimesSync } = await import('node:fs');
  utimesSync(fleetFile, later, later);
  const off = Fastify();
  await off.register(crewRoutes, { now: () => NOW });
  await off.ready();
  assert.deepEqual((await off.inject({ method: 'GET', url: '/api/crew/tally' })).json(), { status: 'off' });
  assert.equal((await off.inject({ method: 'GET', url: '/crew' })).statusCode, 404);
  await off.close();
});
