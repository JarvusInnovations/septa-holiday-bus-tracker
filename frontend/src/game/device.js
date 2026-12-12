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
 * The browser's location, or null if it can't be had. Only called when the
 * rider taps Start or Catch; the game never tracks anyone in the background.
 */
export function currentPosition({ timeoutMs = 15000 } = {}) {
  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30000 }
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
