import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseGame } from './game-config.js';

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
