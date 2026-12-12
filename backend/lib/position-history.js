// Position history for Festibus Spotter: every reported position of each
// Festibus, kept for the season so a photo added later can be checked against
// where the vehicles were when it was taken.
//
// Each record is a stay: one spot the vehicle reported from, from its first
// to its last report there. While a vehicle sits still, its stay's last time
// is moved on and nothing new is added.
//
// The history lives in memory, which is the primary copy. Changed hours are
// written to storage about once a minute and on shutdown, one object per
// vehicle per UTC hour (the hour a stay began):
//
//   positions/{vehicleId}/{YYYY-MM-DD}T{HH}.jsonl     one stay per line
//
// On startup the recent hours are read back (enough for the catch window and
// the 18-hour last-seen rule); an older hour is read when a photo's time
// needs it. A crash can lose up to a minute of history.

import { distanceMeters } from './geo.js';

// Closer than this to the last stay counts as not having moved (GPS jitter)
export const MIN_MOVE_METERS = 10;

/**
 * What to do with a vehicle's new report, given its latest stay.
 *
 * @param {object|undefined} last - { firstAt, lastAt, latitude, longitude, onTrip, routeId }
 * @param {object} report - { at, latitude, longitude, onTrip, routeId }
 * @returns {'skip'|'extend'|'insert'}
 */
export function planRecord(last, report) {
  if (!last) return 'insert';
  // The feed repeats a report until the vehicle sends a new one
  if (report.at <= last.lastAt) return 'skip';
  const still =
    distanceMeters(last, report) < MIN_MOVE_METERS &&
    last.onTrip === report.onTrip &&
    (last.routeId ?? null) === (report.routeId ?? null);
  return still ? 'extend' : 'insert';
}

const HOUR_MS = 3600 * 1000;

/** The UTC hour a moment falls in, as used in object names: "2026-12-22T23". */
export function hourKey(ms) {
  return new Date(Math.floor(ms / HOUR_MS) * HOUR_MS).toISOString().slice(0, 13);
}

const hourStart = (key) => Date.parse(`${key}:00:00Z`);
const objectName = (vehicleId, hour) => `positions/${vehicleId}/${hour}.jsonl`;
const STAY_FIELDS = ['firstAt', 'lastAt', 'latitude', 'longitude', 'onTrip', 'routeId'];

/**
 * Each Festibus's stays, in memory, kept in step with hourly objects in storage.
 */
export class PositionHistory {
  /**
   * @param {object} storage - see lib/storage
   * @param {object} [options]
   * @param {number} [options.recentHours] - hours read on startup and kept in memory
   */
  constructor(storage, { recentHours = 20 } = {}) {
    this.storage = storage;
    this.recentHours = recentHours;
    // vehicleId -> stays, oldest first
    this.stays = new Map();
    // "vehicleId/hour" -> 'stored' (in storage only) or 'loaded' (in memory)
    this.hours = new Map();
    this.dirty = new Set();
    this.timer = null;
  }

  /** Read what storage holds: which hours exist, and the recent ones. */
  async load(nowMs = Date.now()) {
    const names = await this.storage.list('positions/');
    const latest = new Map();
    for (const name of names) {
      const match = /^positions\/([^/]+)\/(\d{4}-\d{2}-\d{2}T\d{2})\.jsonl$/.exec(name);
      if (!match) continue;
      const [, vehicleId, hour] = match;
      this.hours.set(`${vehicleId}/${hour}`, 'stored');
      if (!latest.has(vehicleId) || hour > latest.get(vehicleId)) latest.set(vehicleId, hour);
    }
    const since = hourKey(nowMs - this.recentHours * HOUR_MS);
    const wanted = [...this.hours.keys()].filter((key) => key.split('/')[1] >= since);
    // Each vehicle's latest stay, however old, so a new report knows whether it moved
    for (const [vehicleId, hour] of latest) wanted.push(`${vehicleId}/${hour}`);
    await Promise.all([...new Set(wanted)].map((key) => this.loadHour(...key.split('/'))));
  }

  async loadHour(vehicleId, hour) {
    const key = `${vehicleId}/${hour}`;
    if (this.hours.get(key) !== 'stored') return;
    const data = await this.storage.get(objectName(vehicleId, hour));
    // Someone may have loaded it meanwhile
    if (this.hours.get(key) !== 'stored') return;
    const loaded = data
      ? data
          .toString('utf8')
          .split('\n')
          .filter(Boolean)
          .map((line) => JSON.parse(line))
      : [];
    this.merge(vehicleId, loaded);
    this.hours.set(key, 'loaded');
  }

  merge(vehicleId, incoming) {
    const stays = this.stays.get(vehicleId) ?? [];
    const known = new Set(stays.map((stay) => stay.firstAt));
    for (const stay of incoming) {
      if (!known.has(stay.firstAt)) stays.push({ vehicleId, ...stay });
    }
    stays.sort((a, b) => a.firstAt - b.firstAt);
    this.stays.set(vehicleId, stays);
  }

  /**
   * Record one poll's reports: { vehicleId, at, latitude, longitude, onTrip, routeId }.
   */
  record(reports) {
    for (const report of reports) {
      const stays = this.stays.get(report.vehicleId) ?? [];
      const last = stays.at(-1);
      const action = planRecord(last, report);
      if (action === 'skip') continue;
      let stay = last;
      if (action === 'extend') {
        last.lastAt = report.at;
      } else {
        stay = { vehicleId: report.vehicleId, firstAt: report.at, lastAt: report.at };
        for (const field of ['latitude', 'longitude', 'onTrip']) stay[field] = report[field];
        stay.routeId = report.routeId ?? null;
        stays.push(stay);
        this.stays.set(report.vehicleId, stays);
      }
      const key = `${report.vehicleId}/${hourKey(stay.firstAt)}`;
      this.hours.set(key, 'loaded');
      this.dirty.add(key);
    }
  }

  /** Write every changed hour, whole. A failed write stays changed and is tried again. */
  async flush() {
    const keys = [...this.dirty];
    this.dirty.clear();
    await Promise.all(
      keys.map(async (key) => {
        const [vehicleId, hour] = key.split('/');
        const from = hourStart(hour);
        const lines = (this.stays.get(vehicleId) ?? [])
          .filter((stay) => stay.firstAt >= from && stay.firstAt < from + HOUR_MS)
          .map((stay) => JSON.stringify(Object.fromEntries(STAY_FIELDS.map((f) => [f, stay[f]]))));
        try {
          await this.storage.put(objectName(vehicleId, hour), `${lines.join('\n')}\n`);
        } catch (error) {
          this.dirty.add(key);
          console.error(`[Game] Could not save position history ${key}: ${error.message}`);
        }
      })
    );
  }

  /** Let go of old hours that are safely stored; they are read again if a photo needs them. */
  prune(nowMs = Date.now()) {
    const keepFrom = hourKey(nowMs - (this.recentHours + 1) * HOUR_MS);
    for (const [key, state] of this.hours) {
      const [vehicleId, hour] = key.split('/');
      if (state !== 'loaded' || hour >= keepFrom || this.dirty.has(key)) continue;
      const stays = this.stays.get(vehicleId) ?? [];
      const last = stays.at(-1);
      const from = hourStart(hour);
      // Never the vehicle's latest stay
      const kept = stays.filter((s) => s === last || s.firstAt < from || s.firstAt >= from + HOUR_MS);
      if (last && hourKey(last.firstAt) === hour) continue;
      this.stays.set(vehicleId, kept);
      this.hours.set(key, 'stored');
    }
  }

  /** Each vehicle's stays that touch [fromMs, toMs], reading older hours from storage as needed. */
  async staysBetween(vehicleIds, fromMs, toMs) {
    const loads = [];
    for (const vehicleId of vehicleIds) {
      // A stay that touches the range may have begun up to an hour before it
      for (let t = fromMs - HOUR_MS; t <= toMs + HOUR_MS; t += HOUR_MS) loads.push(this.loadHour(vehicleId, hourKey(t)));
    }
    await Promise.all(loads);
    const tracks = new Map();
    for (const vehicleId of vehicleIds) {
      tracks.set(
        vehicleId,
        (this.stays.get(vehicleId) ?? []).filter((stay) => stay.lastAt >= fromMs && stay.firstAt <= toMs)
      );
    }
    return tracks;
  }

  /** Each vehicle's last known position, for the map's last-seen markers after a restart. */
  lastSeen() {
    const seen = [];
    for (const [vehicleId, stays] of this.stays) {
      const last = stays.at(-1);
      if (last) seen.push({ vehicleId, latitude: last.latitude, longitude: last.longitude, seenAtMs: last.lastAt });
    }
    return seen;
  }

  /** Flush about once a minute until stopped. */
  start(intervalMs = 60 * 1000) {
    this.timer = setInterval(async () => {
      await this.flush();
      this.prune();
    }, intervalMs);
    this.timer.unref();
  }

  async stop() {
    clearInterval(this.timer);
    this.timer = null;
    await this.flush();
  }
}
