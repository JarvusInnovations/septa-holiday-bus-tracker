// Distances for short spans (a few kilometres), on a flat local plane.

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
