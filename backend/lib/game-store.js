// Festibus Spotter's players, catches and photos, kept as objects (see
// lib/storage). The object names are the schema:
//
//   players/{playerKey}.json                       one player
//   catches/{playerKey}/{vehicleId}-{kind}.json    one catch, written create-only
//   photos/{playerKey}/{vehicleId}-{kind}.jpg      its photo, and -thumb.jpg
//   pending/{playerKey}/{id}.json                  a catch waiting on the rider's choice,
//   pending/{playerKey}/{id}.jpg                   with its photo, and -thumb.jpg
//   standings/order.json                           the fixed order, from the standings command
//
// playerKey is the SHA-256 hex of the player's secret token, so a request's
// token finds its player with one read and the token itself is never stored.
// While serving requests only one player's objects are ever read or written.

import { randomBytes } from 'node:crypto';
import { getJson, putJson, putJsonIfAbsent } from './storage/index.js';

const KEY = /^[a-f0-9]{64}$/;
const VEHICLE = /^[A-Za-z0-9_.]{1,20}$/;
const KINDS = new Set(['road', 'display']);
const PENDING_ID = /^[a-f0-9]{16}$/;

/** A catch's id within a player's collection, e.g. "3230-display". */
export function catchIdOf(vehicleId, kind) {
  if (!VEHICLE.test(String(vehicleId)) || !KINDS.has(kind)) throw new Error(`bad catch ${vehicleId} ${kind}`);
  return `${vehicleId}-${kind}`;
}

/** "3230-display" -> { vehicleId: '3230', kind: 'display' }, or null if it isn't a catch id. */
export function parseCatchId(id) {
  const match = /^([A-Za-z0-9_.]{1,20})-(road|display)$/.exec(String(id));
  return match ? { vehicleId: match[1], kind: match[2] } : null;
}

const checkKey = (playerKey) => {
  if (!KEY.test(String(playerKey))) throw new Error('bad player key');
  return playerKey;
};

export class GameStore {
  constructor(storage) {
    this.storage = storage;
  }

  // Players

  async getPlayer(playerKey) {
    const player = await getJson(this.storage, `players/${checkKey(playerKey)}.json`);
    return player && { key: playerKey, ...player };
  }

  async createPlayer(playerKey, { nowMs, photoPermission, email = null }) {
    const player = {
      createdAt: nowMs,
      ageConfirmedAt: nowMs,
      photoPermission: Boolean(photoPermission),
      photoPermissionAt: nowMs,
      email,
      emailAt: email ? nowMs : null,
    };
    // Tokens are random, so a clash would be a bug rather than a second rider
    if (!(await putJsonIfAbsent(this.storage, `players/${checkKey(playerKey)}.json`, player))) {
      throw new Error('player already exists');
    }
    return { key: playerKey, ...player };
  }

  async updatePlayer(playerKey, changes) {
    const current = await this.getPlayer(playerKey);
    if (!current) throw new Error('no such player');
    const { key, ...rest } = current;
    const next = { ...rest, ...changes };
    await putJson(this.storage, `players/${key}.json`, next);
    return { key, ...next };
  }

  setEmail(playerKey, email, nowMs) {
    return this.updatePlayer(playerKey, { email, emailAt: nowMs });
  }

  setPhotoPermission(playerKey, allowed, nowMs) {
    return this.updatePlayer(playerKey, { photoPermission: Boolean(allowed), photoPermissionAt: nowMs });
  }

  /** Every player's key. For the standings command only; never used while serving requests. */
  async listPlayerKeys() {
    const names = await this.storage.list('players/');
    return names.map((name) => name.slice('players/'.length, -'.json'.length)).filter((key) => KEY.test(key));
  }

  // Catches

  /**
   * What a player holds, as "vehicleId:kind". With realOnly, test catches are
   * left out (a real catch may replace one); otherwise the object names alone do.
   */
  async caughtKeys(playerKey, { realOnly = false } = {}) {
    if (realOnly) {
      const entries = await this.catchesFor(playerKey);
      return new Set(entries.filter((e) => !e.test).map((e) => `${e.vehicleId}:${e.kind}`));
    }
    const names = await this.storage.list(`catches/${checkKey(playerKey)}/`);
    const keys = new Set();
    for (const name of names) {
      const parsed = parseCatchId(name.split('/').pop().replace(/\.json$/, ''));
      if (parsed) keys.add(`${parsed.vehicleId}:${parsed.kind}`);
    }
    return keys;
  }

  /** A player's collection: a list of catches/{playerKey}/. */
  async catchesFor(playerKey) {
    const names = (await this.storage.list(`catches/${checkKey(playerKey)}/`)).filter((n) => n.endsWith('.json'));
    const entries = await Promise.all(names.map((name) => getJson(this.storage, name)));
    return entries.filter(Boolean).sort((a, b) => a.takenAt - b.takenAt);
  }

  /**
   * Add a catch. The catch object is written create-only first, so of two
   * racing requests for the same vehicle and kind exactly one wins, and only
   * the winner's photo is written. Returns null if the player already had it.
   *
   * The one exception: a real catch replaces a test catch (entry.test) of the
   * same vehicle and kind, so testing never blocks a real catch. The replace
   * is guarded by the test catch's version, so it can't overwrite anything else.
   */
  async addCatch(playerKey, entry, { full, thumb }) {
    const id = catchIdOf(entry.vehicleId, entry.kind);
    const name = `catches/${checkKey(playerKey)}/${id}.json`;
    const photo = `photos/${playerKey}/${id}.jpg`;
    const record = { ...entry, test: Boolean(entry.test), id, photo, thumb: photo.replace(/\.jpg$/, '-thumb.jpg') };
    if (!(await putJsonIfAbsent(this.storage, name, record))) {
      if (record.test) return null;
      const existing = await this.storage.getVersioned(name);
      if (!existing || !JSON.parse(existing.data.toString('utf8')).test) return null;
      if (!(await this.storage.replaceIf(name, JSON.stringify(record), existing.generation))) return null;
    }
    try {
      await this.storage.put(record.photo, full);
      await this.storage.put(record.thumb, thumb);
    } catch (error) {
      // Never leave a catch without its photo
      await this.storage.delete(`catches/${playerKey}/${id}.json`);
      throw error;
    }
    return record;
  }

  async getCatch(playerKey, catchId) {
    if (!parseCatchId(catchId)) return null;
    return getJson(this.storage, `catches/${checkKey(playerKey)}/${catchId}.json`);
  }

  /** Remove a catch and its photo (the standings command, after review). */
  async removeCatch(playerKey, catchId) {
    const entry = await this.getCatch(playerKey, catchId);
    if (!entry) return null;
    await this.storage.delete(`catches/${playerKey}/${catchId}.json`);
    await this.storage.delete(entry.photo);
    await this.storage.delete(entry.thumb);
    return entry;
  }

  /**
   * A stream of one of the player's own photos, or null: a catch's (by its
   * id, "9902-road") or a catch waiting on a choice (by its pending id).
   */
  async photoStream(playerKey, id, size = 'full') {
    const suffix = size === 'thumb' ? '-thumb.jpg' : '.jpg';
    if (parseCatchId(id)) return this.storage.readStream(`photos/${checkKey(playerKey)}/${id}${suffix}`);
    if (PENDING_ID.test(String(id))) return this.storage.readStream(`pending/${checkKey(playerKey)}/${id}${suffix}`);
    return null;
  }

  // Catches waiting on the rider's choice between several vehicles

  async addPending(playerKey, entry, { full, thumb }) {
    const id = randomBytes(8).toString('hex');
    const base = `pending/${checkKey(playerKey)}/${id}`;
    await this.storage.put(`${base}.jpg`, full);
    await this.storage.put(`${base}-thumb.jpg`, thumb);
    const record = { ...entry, id };
    await putJson(this.storage, `${base}.json`, record);
    return record;
  }

  async pendingFor(playerKey) {
    const names = (await this.storage.list(`pending/${checkKey(playerKey)}/`)).filter((n) => n.endsWith('.json'));
    const entries = await Promise.all(names.map((name) => getJson(this.storage, name)));
    return entries.filter(Boolean).sort((a, b) => a.submittedAt - b.submittedAt);
  }

  async getPending(playerKey, id) {
    if (!PENDING_ID.test(String(id))) return null;
    return getJson(this.storage, `pending/${checkKey(playerKey)}/${id}.json`);
  }

  async removePending(playerKey, id) {
    const base = `pending/${checkKey(playerKey)}/${id}`;
    await this.storage.delete(`${base}.json`);
    await this.storage.delete(`${base}.jpg`);
    await this.storage.delete(`${base}-thumb.jpg`);
  }

  /**
   * Settle a pending catch with the rider's choice: it becomes a catch, its
   * photo is copied under photos/, and the pending objects are deleted.
   * Returns the catch, or null if the player already had that vehicle and kind
   * (the pending objects are deleted either way).
   */
  async settlePending(playerKey, pending, choice) {
    const base = `pending/${checkKey(playerKey)}/${pending.id}`;
    const [full, thumb] = await Promise.all([this.storage.get(`${base}.jpg`), this.storage.get(`${base}-thumb.jpg`)]);
    if (!full || !thumb) throw new Error('the pending photo is missing');
    const { id, candidates, ...rest } = pending;
    const entry = await this.addCatch(
      playerKey,
      { ...rest, vehicleId: choice.vehicleId, kind: choice.kind, distanceM: choice.distanceM, routeId: choice.routeId ?? null },
      { full, thumb }
    );
    await this.removePending(playerKey, id);
    return entry;
  }

  // Standings

  getStandings() {
    return getJson(this.storage, 'standings/order.json');
  }

  /** Write the fixed order the first time. Returns false if it was already written. */
  createStandings(order) {
    return putJsonIfAbsent(this.storage, 'standings/order.json', order);
  }

  /** Rewrite the order after a reviewed catch was removed. */
  replaceStandings(order) {
    return putJson(this.storage, 'standings/order.json', order);
  }
}
