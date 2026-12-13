// How many catches each vehicle has, across all players, for the crew page.
// Counts only: nothing about who made them leaves this module.
//
// Catch objects are create-only (catches/{playerKey}/{vehicleId}-{kind}.json),
// so a real catch, once read, never changes and is remembered by its name. A
// test catch can still be replaced by a real one, so it is read again each
// time. Results are cached for a short while and shared by concurrent
// requests, so a crowd of phones costs one listing per cache period.

import { getJson } from './storage/index.js';
import { parseCatchId } from './game-store.js';

export const TALLY_CACHE_MS = 30 * 1000;
const READ_CONCURRENCY = 16;

/** Run fn over items, at most `limit` at a time. */
async function eachLimited(items, limit, fn) {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++];
      await fn(item);
    }
  });
  await Promise.all(workers);
}

/**
 * The tally from catch records, one per vehicle in the fleet, most first.
 * Test catches never count; stamps (display) and road catches both do, and
 * are also given apart.
 *
 * @param {object[]} records - { vehicleId, kind, test }
 * @param {object[]} vehicles - the fleet's vehicles
 */
export function tallyByVehicle(records, vehicles) {
  const counts = new Map(vehicles.map((v) => [v.id, { road: 0, stamps: 0 }]));
  for (const record of records) {
    if (!record || record.test) continue;
    const count = counts.get(record.vehicleId);
    if (!count) continue;
    if (record.kind === 'road') count.road += 1;
    else if (record.kind === 'display') count.stamps += 1;
  }
  const rows = vehicles.map((v, order) => {
    const { road, stamps } = counts.get(v.id);
    return { id: v.id, name: v.name ?? null, type: v.type, road, stamps, count: road + stamps, order };
  });
  rows.sort((a, b) => b.count - a.count || a.order - b.order);
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  return { vehicles: rows.map(({ order, ...row }) => row), total };
}

export class CrewTally {
  /**
   * @param {object} storage - the game's storage
   * @param {object} [options]
   * @param {number} [options.ttlMs] - how long a result is served before counting again
   */
  constructor(storage, { ttlMs = TALLY_CACHE_MS } = {}) {
    this.storage = storage;
    this.ttlMs = ttlMs;
    this.known = new Map(); // object name -> { vehicleId, kind, test: false }
    this.cached = null; // { atMs, fleet, result }
    this.running = null;
  }

  /** The tally for a fleet at a moment: { updatedAt, total, vehicles }. */
  async get(fleet, nowMs) {
    if (this.cached && this.cached.fleet === fleet && nowMs - this.cached.atMs < this.ttlMs) return this.cached.result;
    if (!this.running) {
      this.running = this.count(fleet, nowMs).finally(() => {
        this.running = null;
      });
    }
    return this.running;
  }

  async count(fleet, nowMs) {
    const names = (await this.storage.list('catches/')).filter((name) => name.endsWith('.json'));
    const records = [];
    const toRead = [];
    for (const name of names) {
      const parsed = parseCatchId(name.split('/').pop().replace(/\.json$/, ''));
      if (!parsed) continue;
      const known = this.known.get(name);
      if (known) records.push(known);
      else toRead.push(name);
    }
    await eachLimited(toRead, READ_CONCURRENCY, async (name) => {
      const entry = await getJson(this.storage, name);
      if (!entry) return;
      const record = { vehicleId: String(entry.vehicleId), kind: entry.kind, test: Boolean(entry.test) };
      if (!record.test) this.known.set(name, record);
      records.push(record);
    });
    const result = { updatedAt: new Date(nowMs).toISOString(), ...tallyByVehicle(records, fleet.vehicles) };
    this.cached = { atMs: nowMs, fleet, result };
    return result;
  }
}
