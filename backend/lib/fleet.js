import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseGame } from './game-config.js';
import { localDateString, zonedTimeToMs } from './time.js';
import { distanceMeters } from './geo.js';

// A vehicle reporting from farther than this from its display position is
// taken to be somewhere else (driving in, driving home), and is not snapped
export const DISPLAY_RADIUS_METERS = 300;

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// The decorated fleet lives in one JSON file, the single source for both the
// tracker and the list shown in the sidebar. Set FLEET_FILE to point at a
// different copy (e.g. a mounted ConfigMap) to change the fleet without a
// rebuild; edits are picked up without a restart.
const FLEET_FILE = process.env.FLEET_FILE || path.join(__dirname, '..', 'config', 'fleet.json');

// Marker colors, handed out in order to vehicles that don't specify one
export const VEHICLE_COLORS = [
  '#e53935', '#43a047', '#1e88e5', '#fdd835', '#8e24aa',
  '#00897b', '#f4511e', '#c2185b', '#78909c', '#7cb342',
  '#26c6da',
];

const EMPTY_FLEET = { vehicles: [], notice: null, video: null, game: null };

let cached = EMPTY_FLEET;
let cachedMtimeMs = null;

/** SEPTA trolley numbers are in the 9000s; everything else we track is a bus. */
export function guessVehicleType(id) {
  return String(id).startsWith('9') ? 'trolley' : 'bus';
}

/**
 * An "about the Festibuses" video, given as a Vimeo link. The frontend
 * offers it on the coming soon notice.
 */
function parseVideo(raw) {
  if (!raw) return null;

  const url = typeof raw === 'string' ? raw : raw.url;
  const match = /^https:\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d+)/.exec(url || '');
  if (!match) {
    throw new Error('fleet video must be a Vimeo link like https://vimeo.com/123456789');
  }

  return {
    url: `https://vimeo.com/${match[1]}`,
    embedUrl: `https://player.vimeo.com/video/${match[1]}`,
    title: (typeof raw === 'object' && raw.title) || 'Meet the Festibuses',
  };
}

/**
 * The first day a vehicle carries riders, for one that is decorated and
 * tracked before it enters service (e.g. buses on display before their
 * first day out). Given as YYYY-MM-DD, in Philadelphia time.
 */
function parseRidesFrom(raw, id) {
  if (raw == null || raw === '') return null;

  const value = String(raw);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const date = match && new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (!match || date.getUTCMonth() !== Number(match[2]) - 1 || date.getUTCDate() !== Number(match[3])) {
    throw new Error(`fleet vehicle ${id} has an invalid ridesFrom date "${value}" (use YYYY-MM-DD)`);
  }
  return value;
}

function parseDate(raw, what) {
  const value = String(raw);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const date = match && new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (!match || date.getUTCMonth() !== Number(match[2]) - 1 || date.getUTCDate() !== Number(match[3])) {
    throw new Error(`${what} "${value}" is not a date (use YYYY-MM-DD)`);
  }
  return value;
}

function validLatLon(lat, lon) {
  return typeof lat === 'number' && typeof lon === 'number' && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
}

function parseClock(raw, what) {
  const value = String(raw);
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) {
    throw new Error(`${what} "${value}" is not a time of day (use HH:MM, 24-hour)`);
  }
  return [Number(match[1]), Number(match[2])];
}

/**
 * One window of display hours: a Philadelphia date and wall-clock times,
 * from included, until excluded, with an optional position of its own.
 */
function parseHoursWindow(raw, id, index) {
  const what = `fleet vehicle ${id} display hours[${index}]`;
  if (raw == null || typeof raw !== 'object') throw new Error(`${what} is not an object with date, from and until`);
  const date = parseDate(raw.date, `${what} date`);
  const [year, month, day] = date.split('-').map(Number);
  const [fromH, fromM] = parseClock(raw.from, `${what} from`);
  const [untilH, untilM] = parseClock(raw.until, `${what} until`);
  const startMs = zonedTimeToMs(year, month, day, fromH, fromM);
  const endMs = zonedTimeToMs(year, month, day, untilH, untilM);
  if (!(endMs > startMs)) throw new Error(`${what} until ${raw.until} is not after from ${raw.from}`);
  const window = { date, from: String(raw.from), until: String(raw.until), startMs, endMs, latitude: null, longitude: null };
  if (raw.lat != null || raw.lon != null) {
    if (!validLatLon(raw.lat, raw.lon)) throw new Error(`${what} has a position without a valid lat and lon`);
    window.latitude = raw.lat;
    window.longitude = raw.lon;
  }
  return window;
}

/**
 * Where a vehicle stands on display, such as a bus parked at LOVE Park, and
 * when it is there: Philadelphia dates (both included; either may be left
 * out) and, optionally, hours (windows of wall-clock time on given dates,
 * each of which may carry its own position). See snapToDisplay for when it
 * is used.
 */
function parseDisplay(raw, id) {
  if (raw == null) return null;
  const { lat, lon } = raw;
  if (!validLatLon(lat, lon)) {
    throw new Error(`fleet vehicle ${id} has a display position without a valid lat and lon`);
  }
  const from = raw.from == null ? null : parseDate(raw.from, `fleet vehicle ${id} display from`);
  const until = raw.until == null ? null : parseDate(raw.until, `fleet vehicle ${id} display until`);
  if (from && until && from > until) {
    throw new Error(`fleet vehicle ${id} has a display position that ends before it starts`);
  }
  const radius = raw.radius ?? DISPLAY_RADIUS_METERS;
  if (typeof radius !== 'number' || !(radius > 0)) {
    throw new Error(`fleet vehicle ${id} has a display radius that is not a positive number of meters`);
  }
  let hours = null;
  if (raw.hours != null) {
    if (!Array.isArray(raw.hours) || raw.hours.length === 0) {
      throw new Error(`fleet vehicle ${id} has display hours that are not a list of windows`);
    }
    hours = raw.hours.map((w, i) => parseHoursWindow(w, id, i));
  }
  return { latitude: lat, longitude: lon, from, until, hours, radiusMeters: radius };
}

/**
 * A vehicle's display position if it is active at a moment, else null. With
 * hours, it is active only inside one of its windows (and inside its dates,
 * when those are given too), and a window's own position replaces the
 * block's.
 */
export function activeDisplay(vehicle, ms) {
  const display = vehicle?.display;
  if (!display) return null;
  const day = localDateString(ms);
  if (display.from && day < display.from.replaceAll('-', '')) return null;
  if (display.until && day > display.until.replaceAll('-', '')) return null;
  if (!display.hours) return display;
  const window = display.hours.find((w) => ms >= w.startMs && ms < w.endMs);
  if (!window) return null;
  if (window.latitude == null) return display;
  return { ...display, latitude: window.latitude, longitude: window.longitude };
}

/**
 * The display position a vehicle snaps to at a moment, or null. It snaps only
 * when both hold: the display is active (activeDisplay), and the vehicle
 * is either not reporting a current position or reporting one within the
 * display's radius. A vehicle reporting from farther away is where it says.
 *
 * @param {object} vehicle - a fleet vehicle
 * @param {number} ms
 * @param {object|null} latest - its current reported position, or null if it isn't reporting one
 */
export function snapToDisplay(vehicle, ms, latest) {
  const display = activeDisplay(vehicle, ms);
  if (!display) return null;
  if (latest && distanceMeters(latest, display) > display.radiusMeters) return null;
  return display;
}

/**
 * Validate and normalize fleet config.
 *
 * @param {object} raw - parsed fleet.json
 * @returns {{vehicles: object[], notice: object|null, video: object|null, game: object|null}}
 */
export function parseFleet(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.vehicles)) {
    throw new Error('fleet config must be an object with a "vehicles" array');
  }

  const seen = new Set();
  const vehicles = raw.vehicles.map((entry, index) => {
    const id = entry?.id != null ? String(entry.id).trim() : '';
    if (!id) {
      throw new Error(`fleet vehicle #${index + 1} has no id`);
    }
    if (seen.has(id)) {
      throw new Error(`fleet vehicle ${id} is listed twice`);
    }
    seen.add(id);

    const type = entry.type || guessVehicleType(id);
    if (type !== 'bus' && type !== 'trolley') {
      throw new Error(`fleet vehicle ${id} has unknown type "${type}"`);
    }

    return {
      id,
      type,
      district: entry.district || null,
      // The decoration theme; may not be announced yet
      name: entry.name || null,
      color: entry.color || VEHICLE_COLORS[index % VEHICLE_COLORS.length],
      // Theme name tag shown beside the vehicle, in the theme's own colors
      tag: parseTag(entry.tag, id),
      ridesFrom: parseRidesFrom(entry.ridesFrom, id),
      // A friendly plug shown with the vehicle's card, if it has one
      promo: parsePromo(entry.promo, id),
      display: parseDisplay(entry.display, id),
    };
  });

  let notice = null;
  if (raw.notice) {
    const text = typeof raw.notice === 'string' ? raw.notice : raw.notice.text;
    if (text) {
      notice = {
        text: String(text),
        startsAt: raw.notice.startsAt ? Date.parse(raw.notice.startsAt) : null,
        endsAt: raw.notice.endsAt ? Date.parse(raw.notice.endsAt) : null,
      };
      if (Number.isNaN(notice.startsAt) || Number.isNaN(notice.endsAt)) {
        throw new Error('fleet notice has an invalid startsAt or endsAt date');
      }
    }
  }

  // Festibus Spotter, the photo game; null (off) when there is no game block
  return { vehicles, notice, video: parseVideo(raw.video), game: parseGame(raw.game) };
}

const HEX = /^#[0-9a-f]{6}$/i;

function parseTag(tag, id) {
  if (tag == null) return null;
  const text = typeof tag?.text === 'string' ? tag.text.trim() : '';
  if (!text || text.length > 24) {
    throw new Error(`fleet vehicle ${id} has a tag with no text, or text over 24 characters`);
  }
  const colors = { bg: tag.bg, fg: tag.fg, border: tag.border ?? tag.fg, stripes: tag.stripes ?? null };
  for (const [key, value] of Object.entries(colors)) {
    if (value == null && key === 'stripes') continue;
    if (typeof value !== 'string' || !HEX.test(value)) {
      throw new Error(`fleet vehicle ${id} has an invalid tag ${key} color "${value}" (use #rrggbb)`);
    }
  }
  return { text, ...colors };
}

/**
 * A short plug for a good cause, said by a little character beside the
 * vehicle's card: { text, linkText, url }. The link must be https.
 */
function parsePromo(promo, id) {
  if (promo == null) return null;
  const text = typeof promo?.text === 'string' ? promo.text.trim() : '';
  const linkText = typeof promo?.linkText === 'string' ? promo.linkText.trim() : '';
  if (!text || text.length > 160 || !linkText || linkText.length > 40) {
    throw new Error(`fleet vehicle ${id} has a promo without text (up to 160 characters) and linkText (up to 40)`);
  }
  let url;
  try {
    url = new URL(promo.url);
  } catch {
    url = null;
  }
  if (!url || url.protocol !== 'https:') {
    throw new Error(`fleet vehicle ${id} has a promo with an invalid url "${promo.url}" (use an https:// link)`);
  }
  return { text, linkText, url: url.href };
}

/** The notice text to show right now, if one is set and currently in effect. */
export function activeNotice(fleet, nowMs) {
  const notice = fleet.notice;
  if (!notice) return null;
  if (notice.startsAt != null && nowMs < notice.startsAt) return null;
  if (notice.endsAt != null && nowMs > notice.endsAt) return null;
  return notice.text;
}

/**
 * The current fleet. Re-reads the file when it changes; if an edit is
 * invalid the last good fleet stays in effect.
 */
export function getFleet() {
  try {
    const { mtimeMs } = statSync(FLEET_FILE);
    if (mtimeMs !== cachedMtimeMs) {
      cachedMtimeMs = mtimeMs;
      cached = parseFleet(JSON.parse(readFileSync(FLEET_FILE, 'utf-8')));
      console.log(`[Fleet] Loaded ${cached.vehicles.length} vehicles from ${FLEET_FILE}`);
    }
  } catch (error) {
    console.error(`[Fleet] Could not load ${FLEET_FILE}: ${error.message}`);
  }
  return cached;
}
