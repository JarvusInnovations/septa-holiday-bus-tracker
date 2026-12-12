// Position history for Festibus Spotter: every reported position of each
// Festibus, kept for the season so a photo added later can be checked against
// where the vehicles were when it was taken.
//
// Each row is a stay: one spot the vehicle reported from, from its first to
// its last report there. While a vehicle sits still, its stay's last time is
// moved on and nothing new is stored.

import { distanceMeters } from './catch-check.js';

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

/**
 * Records each poll's fleet positions into the game store. Keeps each
 * vehicle's latest stay in memory so a poll costs no reads.
 */
export class PositionRecorder {
  constructor(store) {
    this.store = store;
    this.last = store.lastStays();
  }

  /**
   * @param {object[]} reports - { vehicleId, at, latitude, longitude, onTrip, routeId }
   */
  record(reports) {
    if (reports.length === 0) return;
    this.store.transaction(() => {
      for (const report of reports) {
        const last = this.last.get(report.vehicleId);
        const action = planRecord(last, report);
        if (action === 'extend') {
          this.store.extendStay(last.id, report.at);
          last.lastAt = report.at;
        } else if (action === 'insert') {
          const stay = {
            vehicleId: report.vehicleId,
            firstAt: report.at,
            lastAt: report.at,
            latitude: report.latitude,
            longitude: report.longitude,
            onTrip: report.onTrip,
            routeId: report.routeId ?? null,
          };
          stay.id = this.store.insertStay(stay);
          this.last.set(report.vehicleId, stay);
        }
      }
    });
  }

  /** Each vehicle's last known position, for the map's last-seen markers after a restart. */
  lastSeen() {
    return [...this.last.values()].map((stay) => ({
      vehicleId: stay.vehicleId,
      latitude: stay.latitude,
      longitude: stay.longitude,
      seenAtMs: stay.lastAt,
    }));
  }
}
