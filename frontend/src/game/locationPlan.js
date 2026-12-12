// When to ask for the phone's location: only after a photo that has no
// location of its own. The camera comes first; asking for location in the
// same tap made the two prompts collide on a real phone, and the picker can't
// wait for the answer because browsers open it only during a tap.

// A fresh, accurate reading: it stands in for where the photo was taken a
// moment ago. timeout counts from when location is allowed.
export const LOCATION_OPTIONS = { enableHighAccuracy: true, timeout: 20000, maximumAge: 5000 };

// A prompt left unanswered never times out on its own; give up waiting after this
export const WAIT_LIMIT_MS = 60000;

const valid = (lat, lon) =>
  Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat !== 0 || lon !== 0);

/**
 * Whether a photo carries its own location and time (from its EXIF tags, as
 * read by exifr), which is what the server checks a catch by first.
 */
export function photoHasOwnLocation(tags) {
  if (!tags || !valid(tags.latitude, tags.longitude)) return false;
  const time = tags.DateTimeOriginal ?? tags.CreateDate ?? (tags.GPSDateStamp && tags.GPSTimeStamp);
  return Boolean(time);
}

/**
 * What to do about location for a photo:
 *   'none'    - the photo has its own location; never ask
 *   'silent'  - location is already allowed; take a reading with no extra screen
 *   'explain' - say why, then ask (the browser shows its prompt)
 */
export function locationStep(ownLocation, permission) {
  if (ownLocation) return 'none';
  return permission === 'granted' ? 'silent' : 'explain';
}

/** A geolocation error as one of 'denied', 'timeout' or 'unavailable'. */
export function geoFailure(error) {
  if (error?.code === 1) return 'denied';
  if (error?.code === 3) return 'timeout';
  return 'unavailable';
}
