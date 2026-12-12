import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { GameStore } from '../lib/game-store.js';
import { PositionRecorder, planRecord } from '../lib/position-history.js';

const T = Date.parse('2026-12-22T18:00:00-05:00');
const KEY = 'a'.repeat(32);

let dir;
let store;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'festibus-game-'));
  store = new GameStore(dir);
});

afterEach(() => {
  store.close();
  rmSync(dir, { recursive: true, force: true });
});

const newPlayer = (tokenHash = 'h1', extra = {}) =>
  store.createPlayer({ tokenHash, nowMs: T, photoPermission: true, ...extra });

const catchOf = (playerId, vehicleId, extra = {}) => ({
  playerId,
  vehicleId,
  kind: 'road',
  takenAt: T,
  submittedAt: T,
  latitude: 39.95,
  longitude: -75.16,
  source: 'photo',
  accuracyM: 5,
  distanceM: 20,
  photoKey: KEY,
  ...extra,
});

test('a player is found by the hash of their token', () => {
  const player = newPlayer('hash-1', { email: 'rider@example.com' });
  assert.deepEqual(store.playerByTokenHash('hash-1'), {
    id: player.id,
    createdAt: T,
    email: 'rider@example.com',
    photoPermission: true,
  });
  assert.equal(store.playerByTokenHash('someone-else'), undefined);

  store.setPhotoPermission(player.id, false, T + 1);
  store.setEmail(player.id, 'new@example.com', T + 1);
  assert.equal(store.player(player.id).photoPermission, false);
  assert.equal(store.player(player.id).email, 'new@example.com');
});

test('the database allows one road catch and one display stamp per vehicle per player', () => {
  const a = newPlayer('a');
  const b = newPlayer('b');
  assert.ok(store.addCatch(catchOf(a.id, '3230')));
  assert.equal(store.addCatch(catchOf(a.id, '3230')), null);
  assert.ok(store.addCatch(catchOf(a.id, '3230', { kind: 'display' })));
  assert.equal(store.addCatch(catchOf(a.id, '3230', { kind: 'display' })), null);
  assert.ok(store.addCatch(catchOf(b.id, '3230')));
  assert.deepEqual([...store.caughtKeys(a.id)].sort(), ['3230:display', '3230:road']);
});

test('a catch waiting for a choice is settled once, and never into a duplicate', () => {
  const player = newPlayer();
  const candidates = [{ vehicleId: '9027', distanceM: 30 }, { vehicleId: '9000', distanceM: 60 }];
  const first = store.addCatch(catchOf(player.id, null, { candidates }));
  const second = store.addCatch(catchOf(player.id, null, { candidates }));
  assert.deepEqual(store.catch(first.id).candidates, candidates);
  assert.equal(store.caughtKeys(player.id).size, 0);

  assert.equal(store.settleCatch(first.id, { vehicleId: '9027', kind: 'road', distanceM: 30 }), true);
  assert.equal(store.catch(first.id).vehicleId, '9027');
  assert.equal(store.catch(first.id).kind, 'road');
  assert.equal(store.catch(first.id).candidates, null);
  assert.equal(store.settleCatch(second.id, { vehicleId: '9027', kind: 'road', distanceM: 30 }), false);
});

test('the standings count only players with an email, and only road catches by the last catch day', () => {
  const withEmail = newPlayer('a', { email: 'a@example.com' });
  const without = newPlayer('b');
  const lateOnly = newPlayer('c', { email: 'c@example.com' });
  store.addCatch(catchOf(withEmail.id, '9027'));
  store.addCatch(catchOf(withEmail.id, '9000'));
  store.addCatch(catchOf(withEmail.id, '3230', { takenAt: T + 30 * 24 * 3600 * 1000 }));
  store.addCatch(catchOf(withEmail.id, null, { candidates: [] }));
  store.addCatch(catchOf(withEmail.id, '3252', { kind: 'display' }));
  store.addCatch(catchOf(without.id, '9027'));
  store.addCatch(catchOf(lateOnly.id, '9027', { takenAt: T + 30 * 24 * 3600 * 1000 }));

  const entries = store.standingsEntries(T + 24 * 3600 * 1000).sort((x, y) => x.playerId - y.playerId);
  assert.deepEqual(entries, [
    { playerId: withEmail.id, catches: 2 },
    { playerId: lateOnly.id, catches: 0 },
  ]);

  store.writeStandings([{ place: 1, playerId: withEmail.id, catches: 2, draw: 0.5 }], T);
  assert.deepEqual(store.standings(), [
    { place: 1, playerId: withEmail.id, catches: 2, draw: 0.5, fixedAt: T, email: 'a@example.com' },
  ]);
});

test('photos are written under the photo directory and removed with their catch', () => {
  const player = newPlayer();
  store.savePhoto(KEY, Buffer.from('full'), Buffer.from('thumb'));
  assert.ok(existsSync(path.join(dir, 'photos', `${KEY}.jpg`)));
  assert.ok(existsSync(path.join(dir, 'photos', `${KEY}-thumb.jpg`)));
  assert.throws(() => store.photoPath('../../etc/passwd'), /bad photo key/);

  const entry = store.addCatch(catchOf(player.id, '9027'));
  store.removeCatch(entry.id);
  assert.equal(store.catch(entry.id), undefined);
  assert.equal(existsSync(store.photoPath(KEY)), false);
});

test('the data survives closing and reopening the store', () => {
  const player = newPlayer('keep');
  store.addCatch(catchOf(player.id, '9027'));
  store.close();
  store = new GameStore(dir);
  assert.equal(store.playerByTokenHash('keep').id, player.id);
  assert.equal(store.catchesFor(player.id).length, 1);
});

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

test('nothing new is stored while a vehicle has not moved', () => {
  const recorder = new PositionRecorder(store);
  recorder.record([report(T)]);
  recorder.record([report(T)]);
  recorder.record([report(T + 5000, 2)]);
  recorder.record([report(T + 60000, 1)]);
  recorder.record([report(T + 90000, 400)]);
  recorder.record([report(T + 95000, 400, { vehicleId: '9000' })]);

  const tracks = store.staysBetween(['9027', '9000', '3230'], T - 1000, T + 100000);
  assert.deepEqual(
    tracks.get('9027').map((s) => [s.firstAt - T, s.lastAt - T]),
    [[0, 60000], [90000, 90000]]
  );
  assert.equal(tracks.get('9000').length, 1);
  assert.deepEqual(tracks.get('3230'), []);

  // Only stays that touch the window
  assert.equal(store.staysBetween(['9027'], T + 70000, T + 80000).get('9027').length, 0);

  // A recorder started later (after a restart) carries on from the stored stays
  const after = new PositionRecorder(store);
  after.record([report(T + 100000, 401)]);
  assert.equal(store.staysBetween(['9027'], T, T + 200000).get('9027').length, 2);
  assert.deepEqual(
    after.lastSeen().map((s) => [s.vehicleId, s.seenAtMs - T]).sort(),
    [['9000', 95000], ['9027', 100000]]
  );
});
