import { photoHasOwnLocation, geoFailure, LOCATION_OPTIONS, WAIT_LIMIT_MS } from './locationPlan';

// What kind of phone the rider has, because the photo step differs a little:
// an Android camera photo keeps its location, so the Catch button opens the
// camera directly; an iPhone drops the location from a photo taken in the
// page but keeps it in a library photo, so it gets the usual picker.

export function phoneKind() {
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iphone';
  if (/Android/.test(ua)) return 'android';
  return 'other';
}

/**
 * Whether a photo carries its own location and time. Reads the photo in the
 * browser; if it can't be read, says no, and the phone's location is asked.
 */
export async function readPhotoLocation(file) {
  try {
    const { default: exifr } = await import('exifr/dist/lite.esm.mjs');
    const tags = await exifr.parse(file, { tiff: true, exif: true, gps: true, xmp: false, icc: false, iptc: false, jfif: false });
    return photoHasOwnLocation(tags);
  } catch {
    return false;
  }
}

/** 'granted', 'prompt' or 'denied' for location on this site, or undefined where the browser won't say. */
export async function locationPermission() {
  try {
    return (await navigator.permissions.query({ name: 'geolocation' })).state;
  } catch {
    return undefined;
  }
}

/**
 * A fresh reading of the phone's location. Only called after a photo that has
 * no location of its own, never during the tap that opens the camera.
 * Resolves to { position } or { failure: 'denied' | 'timeout' | 'unavailable' }.
 */
export function browserLocation({ waitLimitMs = WAIT_LIMIT_MS } = {}) {
  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve({ failure: 'unavailable' });
      return;
    }
    // A prompt left unanswered never times out by itself
    const guard = setTimeout(() => resolve({ failure: 'timeout' }), waitLimitMs);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        clearTimeout(guard);
        resolve({
          position: {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: position.coords.accuracy,
          },
        });
      },
      (error) => {
        clearTimeout(guard);
        resolve({ failure: geoFailure(error) });
      },
      LOCATION_OPTIONS
    );
  });
}

/** "400 m", "1.2 km" */
export function formatDistance(meters) {
  if (meters < 1000) return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

const whenFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

/** "Dec 22, 6:00 PM", in Philadelphia time */
export function formatWhen(iso) {
  return whenFormat.format(new Date(iso));
}
