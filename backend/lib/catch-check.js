// The catch check for Festibus Spotter: given where and when a photo was
// taken, and where each Festibus was around that time, decide which vehicle
// (if any) the rider caught. A pure function, so it can be tested with a
// recorded track and no phone.
//
// A vehicle's track is a list of stays, oldest first, as kept by the
// position history: { firstAt, lastAt, latitude, longitude, onTrip, routeId }.
// A stay is one spot where the vehicle reported from firstAt to lastAt.
// Between two stays reported close together the vehicle is taken to have
// driven in a straight line. After a stay with no report for a while, the
// vehicle stopped reporting: it is held where it was for a short while, or,
// when it was parked, for as long as the map shows it as last seen.

const EARTH_RADIUS_M = 6371008.8;
const RAD = Math.PI / 180;

/** Metres east and north of an origin, for short distances. */
function toPlane(origin, point) {
  return {
    x: (point.longitude - origin.longitude) * RAD * Math.cos(origin.latitude * RAD) * EARTH_RADIUS_M,
    y: (point.latitude - origin.latitude) * RAD * EARTH_RADIUS_M,
  };
}

/** Distance in metres between two points. */
export function distanceMeters(a, b) {
  const { x, y } = toPlane(a, b);
  return Math.hypot(x, y);
}

/** Distance in metres from a point to the straight line between a and b. */
export function distanceToSegmentMeters(point, a, b) {
  const p = { x: 0, y: 0 };
  const pa = toPlane(point, a);
  const pb = toPlane(point, b);
  const dx = pb.x - pa.x;
  const dy = pb.y - pa.y;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - pa.x) * dx + (p.y - pa.y) * dy) / lengthSq));
  return Math.hypot(pa.x + t * dx, pa.y + t * dy);
}

function lerp(a, b, t) {
  return {
    latitude: a.latitude + (b.latitude - a.latitude) * t,
    longitude: a.longitude + (b.longitude - a.longitude) * t,
  };
}

/**
 * Where a vehicle was during [fromMs, toMs]: a list of points (where it
 * stood) and segments (stretches it drove), each with the stay it came from.
 */
export function trackPieces(stays, fromMs, toMs, settings) {
  const gapMs = settings.reportGapSeconds * 1000;
  const parkedHoldMs = settings.lastSeenParkedHours * 3600 * 1000;
  const pieces = [];
  const overlaps = (start, end) => start <= toMs && end >= fromMs;

  stays.forEach((stay, index) => {
    if (overlaps(stay.firstAt, stay.lastAt)) {
      pieces.push({ type: 'point', at: stay, stay });
    }

    const next = stays[index + 1];
    if (next && next.firstAt - stay.lastAt <= gapMs) {
      // Drove from this stay to the next: keep the part of the line inside the window
      const start = Math.max(fromMs, stay.lastAt);
      const end = Math.min(toMs, next.firstAt);
      if (start <= end && next.firstAt > stay.lastAt) {
        const span = next.firstAt - stay.lastAt;
        pieces.push({
          type: 'segment',
          from: lerp(stay, next, (start - stay.lastAt) / span),
          to: lerp(stay, next, (end - stay.lastAt) / span),
          stay: stay.onTrip ? stay : next,
        });
      }
      return;
    }

    // Stopped reporting. Positions lag, so it is held where it was for a
    // while; a parked vehicle is probably still there for much longer.
    const holdMs = stay.onTrip ? gapMs : parkedHoldMs;
    const holdEnd = Math.min(stay.lastAt + holdMs, next ? next.firstAt : Infinity);
    if (overlaps(stay.lastAt, holdEnd)) {
      pieces.push({ type: 'point', at: stay, stay });
    }
  });

  return pieces;
}

/** The closest a vehicle came to a point over the window, or null if it was nowhere. */
export function closestApproach(stays, point, fromMs, toMs, settings) {
  let best = null;
  for (const piece of trackPieces(stays, fromMs, toMs, settings)) {
    const distance =
      piece.type === 'point'
        ? distanceMeters(point, piece.at)
        : distanceToSegmentMeters(point, piece.from, piece.to);
    if (!best || distance < best.distanceM) {
      best = { distanceM: distance, routeId: piece.stay.onTrip ? piece.stay.routeId ?? null : null };
    }
  }
  return best;
}

/**
 * Where and when a photo counts from. The photo's own location and time
 * when it has both; otherwise the browser's location, and now.
 *
 * @param {object|null} photo - { latitude, longitude, accuracyM, takenAtMs } read from the photo
 * @param {object|null} browser - { latitude, longitude, accuracyM } from the browser
 * @param {number} nowMs
 * @returns {object|null} { latitude, longitude, accuracyM, takenAtMs, source } or null when there is no location
 */
export function catchLocation(photo, browser, nowMs) {
  const valid = (p) =>
    p != null &&
    Number.isFinite(p.latitude) &&
    Number.isFinite(p.longitude) &&
    Math.abs(p.latitude) <= 90 &&
    Math.abs(p.longitude) <= 180 &&
    (p.latitude !== 0 || p.longitude !== 0);

  if (valid(photo) && Number.isFinite(photo.takenAtMs)) {
    return {
      latitude: photo.latitude,
      longitude: photo.longitude,
      accuracyM: Number.isFinite(photo.accuracyM) ? photo.accuracyM : null,
      takenAtMs: photo.takenAtMs,
      source: 'photo',
    };
  }
  if (valid(browser)) {
    return {
      latitude: browser.latitude,
      longitude: browser.longitude,
      accuracyM: Number.isFinite(browser.accuracyM) ? browser.accuracyM : null,
      takenAtMs: nowMs,
      source: 'browser',
    };
  }
  return null;
}

/**
 * Check a catch.
 *
 * @param {object} input
 * @param {object|null} input.location - from catchLocation()
 * @param {number} input.nowMs
 * @param {object} input.game - parsed game settings
 * @param {string[]} input.vehicleIds - this year's fleet
 * @param {Map<string, object[]>} input.tracks - each vehicle's stays around the photo's time
 * @param {Set<string>} input.caught - vehicles this rider has already caught
 * @returns {object} one of:
 *   { result: 'closed' }                       the game isn't taking catches
 *   { result: 'no_location' }                  nothing to check against
 *   { result: 'inaccurate', accuracyM, limitM }
 *   { result: 'too_early' }                    taken before the game started
 *   { result: 'too_late' }                     taken after the last catch day
 *   { result: 'in_future' }                    taken after now (a clock is wrong)
 *   { result: 'none', nearest, radiusM }       nothing close enough; nearest may be null
 *   { result: 'already_caught', vehicleId }    only vehicles already caught were close
 *   { result: 'caught', vehicleId, distanceM, routeId }
 *   { result: 'choose', candidates: [{ vehicleId, distanceM, routeId }] }
 */
export function checkCatch({ location, nowMs, game, vehicleIds, tracks, caught = new Set() }) {
  if (!game || game.startsAt == null || nowMs < game.startsAt || nowMs > game.uploadsEndAt) {
    return { result: 'closed' };
  }
  if (!location) return { result: 'no_location' };

  if (location.accuracyM != null && location.accuracyM > game.maxAccuracyMeters) {
    return { result: 'inaccurate', accuracyM: Math.round(location.accuracyM), limitM: game.maxAccuracyMeters };
  }

  const at = location.takenAtMs;
  if (at > nowMs + game.futureToleranceSeconds * 1000) return { result: 'in_future' };
  if (at < game.startsAt) return { result: 'too_early' };
  if (at > game.endsAt) return { result: 'too_late' };

  const fromMs = at - game.windowBeforeSeconds * 1000;
  const toMs = at + game.windowAfterSeconds * 1000;

  const approaches = [];
  for (const vehicleId of vehicleIds) {
    const closest = closestApproach(tracks.get(vehicleId) ?? [], location, fromMs, toMs, game);
    if (closest) approaches.push({ vehicleId, distanceM: Math.round(closest.distanceM), routeId: closest.routeId });
  }
  approaches.sort((a, b) => a.distanceM - b.distanceM);

  const matches = approaches.filter((a) => a.distanceM <= game.catchRadiusMeters);
  if (matches.length === 0) {
    const nearest = approaches[0] ? { vehicleId: approaches[0].vehicleId, distanceM: approaches[0].distanceM } : null;
    return { result: 'none', nearest, radiusM: game.catchRadiusMeters };
  }

  const fresh = matches.filter((m) => !caught.has(m.vehicleId));
  if (fresh.length === 0) return { result: 'already_caught', vehicleId: matches[0].vehicleId };
  if (fresh.length === 1) return { result: 'caught', ...fresh[0] };
  return { result: 'choose', candidates: fresh };
}
