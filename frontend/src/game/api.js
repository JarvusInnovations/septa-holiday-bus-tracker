// Talking to the Festibus Spotter API. The game lives next to the map data,
// so its address is worked out from the same setting.

const MAP_DATA_API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api/map-data';
export const GAME_API_URL = MAP_DATA_API_URL.replace(/\/map-data\/?$/, '/game');

const TOKEN_KEY = 'festibus-spotter-token';

// Storage can be unavailable (some private browsing modes); the game then
// lasts as long as the page does
export function loadToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveToken(token) {
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    // Nothing to do
  }
}

export class GameApiError extends Error {
  constructor(status, body) {
    super(body?.message || `HTTP ${status}`);
    this.status = status;
    this.code = body?.error ?? null;
  }
}

async function request(path, { token, method = 'GET', json, body, timeoutMs = 20000 } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (json !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch(`${GAME_API_URL}${path}`, {
    method,
    headers,
    body: json !== undefined ? JSON.stringify(json) : body,
    cache: 'no-store',
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new GameApiError(response.status, data);
  return data;
}

export const fetchGame = (token) => request('', { token });

export const startGame = (fields) => request('/start', { method: 'POST', json: fields });

export function submitCatch(token, file, position, testOverride = null) {
  const form = new FormData();
  if (testOverride) {
    // A tester's override: this request's check only, and the catch is a test catch
    form.append('testBus', testOverride.vehicleId);
    form.append('testLat', String(testOverride.latitude));
    form.append('testLon', String(testOverride.longitude));
  }
  if (position) {
    form.append('latitude', String(position.latitude));
    form.append('longitude', String(position.longitude));
    if (position.accuracy != null) form.append('accuracy', String(position.accuracy));
  }
  form.append('photo', file);
  // Photos from a slow phone connection can take a while
  return request('/catches', { token, method: 'POST', body: form, timeoutMs: 120000 });
}

export const chooseVehicle = (token, catchId, vehicleId) =>
  request(`/catches/${catchId}/choose`, { token, method: 'POST', json: { vehicleId } });

/** Give up a catch that is waiting on a choice; its photo is deleted. */
export const giveUpChoice = (token, catchId) => request(`/catches/${catchId}`, { token, method: 'DELETE' });

export const saveEmail = (token, email) => request('/save', { token, method: 'POST', json: { email } });

export const setPhotoPermission = (token, photoPermission) =>
  request('/permission', { token, method: 'POST', json: { photoPermission } });

/** One of the rider's photos, as a blob (photos need the token, so no plain <img src>). */
export async function fetchPhoto(token, catchId, size = 'full') {
  const response = await fetch(`${GAME_API_URL}/photos/${catchId}${size === 'thumb' ? '?size=thumb' : ''}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new GameApiError(response.status, null);
  return response.blob();
}
