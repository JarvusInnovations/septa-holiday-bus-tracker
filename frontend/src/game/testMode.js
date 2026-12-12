// A tester's override, from ?spotter=test&bus=<vehicleId>&at=<lat>,<lon>: for
// this browser only, that one vehicle stands at the given spot on the map and
// in this rider's catch check. Catches made this way are test catches: shown,
// never counted. It is remembered for the visit, like the preview, until left.
// Public knowledge on purpose: it can't win anything.

export const TEST_STORAGE_KEY = 'festibus-spotter-test';

/** { vehicleId, latitude, longitude } from a query string, or null if absent or invalid. */
export function parseTestRequest(search) {
  const params = new URLSearchParams(search);
  if (params.get('spotter') !== 'test') return null;
  const vehicleId = (params.get('bus') ?? '').trim();
  const parts = (params.get('at') ?? '').split(',').map((p) => p.trim());
  if (!/^[A-Za-z0-9_.]{1,20}$/.test(vehicleId) || parts.length !== 2 || parts.some((p) => p === '')) return null;
  const [latitude, longitude] = parts.map(Number);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    return null;
  }
  return { vehicleId, latitude, longitude };
}

/** The test request for this visit: from the address now, or remembered from earlier in the visit. */
export function testRequested(search, session) {
  const asked = parseTestRequest(search);
  try {
    if (asked) {
      session?.setItem(TEST_STORAGE_KEY, JSON.stringify(asked));
      return asked;
    }
    const kept = session?.getItem(TEST_STORAGE_KEY);
    return kept ? JSON.parse(kept) : null;
  } catch {
    return asked;
  }
}

/** The override to use, once the vehicle is known to be in the fleet and the server allows tests. */
export function activeTest(request, vehicles, serverAllows) {
  if (!request || !serverAllows) return null;
  return vehicles.some((v) => v.id === request.vehicleId) ? request : null;
}

export function leaveTestMode(session) {
  try {
    session?.removeItem(TEST_STORAGE_KEY);
  } catch {
    // Nothing to do
  }
}
