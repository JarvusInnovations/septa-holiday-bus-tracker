// The zoom to show a selected vehicle at, when other vehicles stand close by
// (the buses at LOVE Park are 11 to 16 meters apart, so at the usual zoom
// their markers and theme tags pile up). It is the least zoom, from the one
// the map would use anyway, at which the selected vehicle's marker and tag no
// longer overlap any close neighbor's on screen.

// Neighbors farther than this don't decide the zoom
export const NEIGHBOR_METERS = 150;
const STEP = 0.25;
// Clear space between two markers' boxes, in pixels
const PADDING = 4;

const EARTH_CIRCUMFERENCE_M = 40075016.686;
const TILE_SIZE = 512;

/** Meters per screen pixel at a latitude and zoom (512-pixel tiles, as maplibre uses). */
export function metersPerPixel(latitude, zoom) {
  return (EARTH_CIRCUMFERENCE_M * Math.cos((latitude * Math.PI) / 180)) / (TILE_SIZE * 2 ** zoom);
}

/** How far a neighbor is, in meters east and north. */
function offsetMeters(from, to) {
  const lat = (from[1] * Math.PI) / 180;
  return {
    east: (to[0] - from[0]) * 111320 * Math.cos(lat),
    north: (to[1] - from[1]) * 110574,
  };
}

/**
 * The on-screen box a vehicle's marker takes up, around its point, in pixels
 * (y down): its icon, and its theme tag off the icon's top right when it has one.
 * Matches the layers in App.jsx and tags.js at zoom 13 and above.
 *
 * @param {number|null} tagWidth - the tag's width in pixels, or null for no tag
 */
export function markerBox(tagWidth) {
  const icon = { left: -16, right: 16, top: -41, bottom: 0 };
  if (!tagWidth) return icon;
  return { left: icon.left, right: Math.max(icon.right, 7 + tagWidth), top: -50, bottom: 0 };
}

function overlaps(a, b, dx, dy) {
  return (
    a.left - PADDING < b.right + dx &&
    b.left + dx < a.right + PADDING &&
    a.top - PADDING < b.bottom + dy &&
    b.top + dy < a.bottom + PADDING
  );
}

/**
 * @param {object} options
 * @param {object} options.selected - { coordinates: [lon, lat], box }
 * @param {object[]} options.others - the other vehicles on the map: { coordinates, box }
 * @param {number} options.baseZoom - the zoom the map would use anyway
 * @param {number} options.maxZoom
 * @returns {number|null} the zoom to use, or null when no vehicle is close by (keep today's zoom)
 */
export function spreadZoom({ selected, others, baseZoom, maxZoom }) {
  const near = others
    .map((other) => ({ ...other, offset: offsetMeters(selected.coordinates, other.coordinates) }))
    .filter((other) => Math.hypot(other.offset.east, other.offset.north) <= NEIGHBOR_METERS);
  if (near.length === 0) return null;

  const latitude = selected.coordinates[1];
  for (let zoom = baseZoom; zoom < maxZoom; zoom += STEP) {
    const mpp = metersPerPixel(latitude, zoom);
    const clear = near.every(
      (other) => !overlaps(selected.box, other.box, other.offset.east / mpp, -other.offset.north / mpp)
    );
    if (clear) return zoom;
  }
  return maxZoom;
}
