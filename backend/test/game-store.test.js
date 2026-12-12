// The game's store and position history, on the local-directory storage backend.

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createStorage } from '../lib/storage/index.js';
import { GameStore, catchIdOf, parseCatchId } from '../lib/game-store.js';
import { PositionHistory, planRecord, hourKey } from '../lib/position-history.js';
import { hashToken } from '../lib/players.js';

const T = Date.parse('2026-12-22T18:00:00-05:00');
const HOUR = 3600 * 1000;
const PHOTOS = { full: Buffer.from('full photo'), thumb: Buffer.from('thumb') };

let dir;
let storage;
let store;

beforeEach(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'festibus-game-'));
  storage = await createStorage({ GAME_DATA_DIR: dir });
  store = new GameStore(storage);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

async function drain(stream) {
  assert.ok(stream);
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

const keyOf = (name) => hashToken(name);
const newPlayer = (name = 'p1', extra = {}) =>
  store.createPlayer(keyOf(name), { nowMs: T, photoPermission: true, ...extra });

const catchOf = (vehicleId, kind = 'road', extra = {}) => ({
  vehicleId,
  kind,
  takenAt: T,
  submittedAt: T,
  latitude: 39.95,
  longitude: -75.16,
  source: 'photo',
  accuracyM: 5,
  distanceM: 20,
  routeId: null,
  ...extra,
});

test('a player is one object named by the hash of their token, and the token is not stored', async () => {
  const key = keyOf('secret-token');
  await store.createPlayer(key, { nowMs: T, photoPermission: true, email: 'rider@example.com' });
  assert.ok(existsSync(path.join(dir, 'players', `${key}.json`)));
  const stored = readFileSync(path.join(dir, 'players', `${key}.json`), 'utf8');
  assert.ok(!stored.includes('secret-token'));

  const player = await store.getPlayer(key);
  assert.equal(player.email, 'rider@example.com');
  assert.equal(player.photoPermission, true);
  assert.equal(player.ageConfirmedAt, T);
  assert.equal(await store.getPlayer(keyOf('someone else')), null);

  await store.setPhotoPermission(key, false, T + 1);
  await store.setEmail(key, 'new@example.com', T + 2);
  const updated = await store.getPlayer(key);
  assert.equal(updated.photoPermission, false);
  assert.equal(updated.photoPermissionAt, T + 1);
  assert.equal(updated.email, 'new@example.com');
  assert.equal(updated.emailAt, T + 2);
  await assert.rejects(store.getPlayer('../etc'), /bad player key/);
});

test('one road catch and one display stamp per vehicle per player, enforced by create-only objects', async () => {
  const a = await newPlayer('a');
  const b = await newPlayer('b');
  assert.ok(await store.addCatch(a.key, catchOf('3230'), PHOTOS));
  assert.equal(await store.addCatch(a.key, catchOf('3230'), PHOTOS), null);
  assert.ok(await store.addCatch(a.key, catchOf('3230', 'display'), PHOTOS));
  assert.equal(await store.addCatch(a.key, catchOf('3230', 'display'), PHOTOS), null);
  assert.ok(await store.addCatch(b.key, catchOf('3230'), PHOTOS));
  assert.deepEqual([...(await store.caughtKeys(a.key))].sort(), ['3230:display', '3230:road']);
  assert.deepEqual(
    (await store.catchesFor(a.key)).map((c) => c.id),
    ['3230-display', '3230-road']
  );
  assert.ok(existsSync(path.join(dir, 'catches', a.key, '3230-road.json')));
  assert.ok(existsSync(path.join(dir, 'photos', a.key, '3230-road.jpg')));
  assert.ok(existsSync(path.join(dir, 'photos', a.key, '3230-road-thumb.jpg')));
});

test('racing catches of the same vehicle: exactly one is kept, with its own photo', async () => {
  const a = await newPlayer('a');
  const results = await Promise.all(
    [1, 2, 3, 4].map((n) => store.addCatch(a.key, catchOf('9027', 'road', { submittedAt: T + n }), { full: Buffer.from(`photo ${n}`), thumb: Buffer.from('t') }))
  );
  const winners = results.filter(Boolean);
  assert.equal(winners.length, 1);
  const n = winners[0].submittedAt - T;
  assert.equal(readFileSync(path.join(dir, 'photos', a.key, '9027-road.jpg'), 'utf8'), `photo ${n}`);
});

test('a catch waiting for a choice is settled into a catch, and its pending objects go', async () => {
  const a = await newPlayer('a');
  const candidates = [
    { vehicleId: '9027', kind: 'road', distanceM: 30, routeId: null },
    { vehicleId: '9000', kind: 'road', distanceM: 60, routeId: null },
  ];
  const pending = await store.addPending(a.key, { ...catchOf(null), vehicleId: undefined, kind: undefined, candidates }, PHOTOS);
  assert.deepEqual((await store.pendingFor(a.key)).map((p) => p.id), [pending.id]);
  assert.equal((await store.caughtKeys(a.key)).size, 0);

  const settled = await store.settlePending(a.key, pending, candidates[1]);
  assert.equal(settled.id, '9000-road');
  assert.equal(settled.distanceM, 60);
  assert.deepEqual(await store.pendingFor(a.key), []);
  assert.deepEqual(await storage.list(`pending/${a.key}/`), []);
  assert.deepEqual(await storage.get(`photos/${a.key}/9000-road.jpg`), PHOTOS.full);

  // A second pending photo choosing a vehicle already held: no duplicate, and the pending goes
  const again = await store.addPending(a.key, { ...catchOf(null), candidates }, PHOTOS);
  assert.equal(await store.settlePending(a.key, again, candidates[1]), null);
  assert.deepEqual(await storage.list(`pending/${a.key}/`), []);
  assert.equal(await store.getPending(a.key, 'not-an-id'), null);
});

test('photos are read only under the player\'s own key', async () => {
  const a = await newPlayer('a');
  const b = await newPlayer('b');
  await store.addCatch(a.key, catchOf('9027'), PHOTOS);
  // Read each stream to its end: a stream left open would still be opening its file when
  // afterEach removes the directory, and fail the file with an ENOENT after the test ended.
  assert.deepEqual(await drain(await store.photoStream(a.key, '9027-road')), PHOTOS.full);
  assert.deepEqual(await drain(await store.photoStream(a.key, '9027-road', 'thumb')), PHOTOS.thumb);
  assert.equal(await store.photoStream(b.key, '9027-road'), null);
  assert.equal(await store.photoStream(a.key, '../../players/x'), null);
});

test('a removed catch takes its photos with it', async () => {
  const a = await newPlayer('a');
  await store.addCatch(a.key, catchOf('9027'), PHOTOS);
  const removed = await store.removeCatch(a.key, '9027-road');
  assert.equal(removed.id, '9027-road');
  assert.deepEqual(await storage.list(`catches/${a.key}/`), []);
  assert.deepEqual(await storage.list(`photos/${a.key}/`), []);
  assert.equal(await store.removeCatch(a.key, '9027-road'), null);
});

test('the standings order is written once, then only replaced on purpose', async () => {
  assert.equal(await store.getStandings(), null);
  assert.equal(await store.createStandings({ order: [1] }), true);
  assert.equal(await store.createStandings({ order: [2] }), false);
  assert.deepEqual(await store.getStandings(), { order: [1] });
  await store.replaceStandings({ order: [3] });
  assert.deepEqual(await store.getStandings(), { order: [3] });
});

test('catch ids', () => {
  assert.equal(catchIdOf('3230', 'display'), '3230-display');
  assert.deepEqual(parseCatchId('3230-display'), { vehicleId: '3230', kind: 'display' });
  assert.equal(parseCatchId('3230-stamp'), null);
  assert.equal(parseCatchId('../x-road'), null);
  assert.throws(() => catchIdOf('32/30', 'road'), /bad catch/);
});

// Position history

const report = (at, east = 0, extra = {}) => ({
  vehicleId: '9027',
  at,
  latitude: 39.95,
  longitude: -75.16 + east / 85000,
  onTrip: true,
  routeId: '15',
  ...extra,
});

test('a new report is skipped, extends the stay, or starts a new one', () => {
  const last = { ...report(T), firstAt: T, lastAt: T };
  assert.equal(planRecord(undefined, report(T)), 'insert');
  assert.equal(planRecord(last, report(T)), 'skip');
  assert.equal(planRecord(last, report(T - 5000)), 'skip');
  assert.equal(planRecord(last, report(T + 5000, 3)), 'extend');
  assert.equal(planRecord(last, report(T + 5000, 50)), 'insert');
  assert.equal(planRecord(last, report(T + 5000, 0, { onTrip: false, routeId: null })), 'insert');
  assert.equal(planRecord(last, report(T + 5000, 0, { routeId: '33' })), 'insert');
});

test('hours are named in UTC', () => {
  assert.equal(hourKey(Date.parse('2026-12-22T18:59:59-05:00')), '2026-12-22T23');
  assert.equal(hourKey(Date.parse('2026-12-22T19:00:00-05:00')), '2026-12-23T00');
});

test('nothing new is kept while a vehicle has not moved; changed hours are written whole', async () => {
  const history = new PositionHistory(storage);
  await history.load(T);
  history.record([report(T)]);
  history.record([report(T)]);
  history.record([report(T + 5000, 2)]);
  history.record([report(T + 60000, 1)]);
  history.record([report(T + 90000, 400)]);
  history.record([report(T + 95000, 400, { vehicleId: '9000' })]);

  const tracks = await history.staysBetween(['9027', '9000', '3230'], T - 1000, T + 100000);
  assert.deepEqual(
    tracks.get('9027').map((s) => [s.firstAt - T, s.lastAt - T]),
    [[0, 60000], [90000, 90000]]
  );
  assert.equal(tracks.get('9000').length, 1);
  assert.deepEqual(tracks.get('3230'), []);
  // Only stays that touch the range
  assert.equal((await history.staysBetween(['9027'], T + 70000, T + 80000)).get('9027').length, 0);

  // Nothing is in storage until a flush
  assert.deepEqual(await storage.list('positions/'), []);
  await history.flush();
  assert.deepEqual(await storage.list('positions/'), [
    'positions/9000/2026-12-22T23.jsonl',
    'positions/9027/2026-12-22T23.jsonl',
  ]);
  const lines = (await storage.get('positions/9027/2026-12-22T23.jsonl')).toString().trim().split('\n');
  assert.equal(lines.length, 2);
  assert.deepEqual(JSON.parse(lines[0]), { firstAt: T, lastAt: T + 60000, latitude: 39.95, longitude: -75.16, onTrip: true, routeId: '15' });
});

test('after a restart the recent history comes back, and carries on where it left off', async () => {
  const before = new PositionHistory(storage);
  await before.load(T);
  before.record([report(T)]);
  before.record([report(T + 60000)]);
  await before.stop();

  const after = new PositionHistory(storage);
  await after.load(T + 2 * 60000);
  // The same spot: the stay is extended, not duplicated
  after.record([report(T + 120000, 1)]);
  const track = (await after.staysBetween(['9027'], T - HOUR, T + HOUR)).get('9027');
  assert.deepEqual(track.map((s) => [s.firstAt - T, s.lastAt - T]), [[0, 120000]]);
  assert.deepEqual(after.lastSeen(), [{ vehicleId: '9027', latitude: 39.95, longitude: -75.16, seenAtMs: T + 120000 }]);
});

test('an older hour is read from storage only when a photo needs it, and old hours are let go', async () => {
  const history = new PositionHistory(storage, { recentHours: 2 });
  await history.load(T - 30 * HOUR);
  history.record([report(T - 30 * HOUR)]);
  history.record([report(T - 30 * HOUR + 60000, 500)]);
  history.record([report(T, 900)]);
  await history.flush();
  history.prune(T);
  // The day-old hour is no longer in memory
  assert.equal(history.stays.get('9027').length, 1);

  const fresh = new PositionHistory(storage, { recentHours: 2 });
  await fresh.load(T);
  assert.equal(fresh.stays.get('9027').length, 1);
  const old = (await fresh.staysBetween(['9027'], T - 30 * HOUR - 60000, T - 30 * HOUR + 120000)).get('9027');
  assert.deepEqual(old.map((s) => s.firstAt - T), [-30 * HOUR, -30 * HOUR + 60000]);
});
