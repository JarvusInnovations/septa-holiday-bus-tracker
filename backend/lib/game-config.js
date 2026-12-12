// Settings for Festibus Spotter, the photo game. The game is switched on by a
// "game" block in the fleet config; without one the tracker behaves as it
// always has. Every number the catch check uses is a setting with a default
// here, so it can be tuned once real catches come in.

export const DEFAULT_STAMP_LABEL = 'Met at LOVE Park';

export const GAME_DEFAULTS = {
  // A vehicle within this distance of the rider, over the window, is a match
  catchRadiusMeters: 150,
  // A location reading less accurate than this is rejected
  maxAccuracyMeters: 100,
  // The window around the photo's time that the vehicle's track is checked over
  windowBeforeSeconds: 180,
  windowAfterSeconds: 60,
  // Reports further apart than this mean the vehicle stopped reporting in
  // between, rather than drove from one to the next
  reportGapSeconds: 300,
  // How long a vehicle that stopped reporting while parked is still catchable
  // where it was last seen (matches the map's last-seen time)
  lastSeenParkedHours: 18,
  // Allowance for a phone's clock running a little ahead of the server's
  futureToleranceSeconds: 120,
  maxPhotoMegabytes: 15,
  photoLongSidePixels: 1600,
  thumbnailPixels: 240,
  // Winners per the rules, and the days each has to reply (the reply is
  // handled by hand; the number is printed by the standings command)
  prizes: 3,
  winnerReplyDays: 3,
  // Requests per player and per network address, per 10 minutes
  catchesPerPlayer: 30,
  catchesPerAddress: 60,
  // Other game requests (start, choose, save, permission) per 10 minutes
  updatesPerPlayer: 60,
  updatesPerAddress: 120,
  // New players per network address, per hour
  startsPerAddress: 20,
  // Reads (the collection and photos) per network address, per 10 minutes
  readsPerAddress: 600,
};

function parseTime(value, name, { optional = false } = {}) {
  if (value == null || value === '') {
    if (optional) return null;
    throw new Error(`game ${name} is required`);
  }
  const ms = Date.parse(value);
  if (Number.isNaN(ms) || !/[zZ]|[+-]\d\d:?\d\d$/.test(String(value))) {
    throw new Error(`game ${name} must be a date and time with its offset, like 2026-12-31T23:59:59-05:00`);
  }
  return ms;
}

/**
 * Validate the "game" block of the fleet config.
 *
 * @param {object|undefined} raw
 * @returns {object|null} null when there is no game block (the game is off)
 */
export function parseGame(raw) {
  if (raw == null) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('game must be an object');
  }

  const game = {
    // null keeps the game off until a person sets it at launch
    startsAt: parseTime(raw.startsAt, 'startsAt', { optional: true }),
    endsAt: parseTime(raw.endsAt, 'endsAt'),
    uploadsEndAt: parseTime(raw.uploadsEndAt, 'uploadsEndAt'),
  };

  // The mark a display stamp puts on a vehicle's row and card
  const label = raw.displayStampLabel ?? DEFAULT_STAMP_LABEL;
  if (typeof label !== 'string' || !label.trim() || label.length > 40) {
    throw new Error('game displayStampLabel must be text of up to 40 characters');
  }
  game.displayStampLabel = label.trim();

  for (const [key, fallback] of Object.entries(GAME_DEFAULTS)) {
    const value = raw[key] ?? fallback;
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
      throw new Error(`game ${key} must be a positive number`);
    }
    game[key] = value;
  }

  if (game.startsAt != null && game.startsAt >= game.endsAt) {
    throw new Error('game startsAt must be before endsAt');
  }
  if (game.uploadsEndAt < game.endsAt) {
    throw new Error('game uploadsEndAt must not be before endsAt');
  }

  return game;
}

/**
 * Where the game stands at a moment:
 *   off      - no game block, or no start date set yet
 *   upcoming - set to start later
 *   running  - catches count
 *   uploads  - the last catch day has passed, but photos taken in time can still be added
 *   closed   - entries are closed
 */
export function gameStatus(game, nowMs) {
  if (!game || game.startsAt == null) return 'off';
  if (nowMs < game.startsAt) return 'upcoming';
  if (nowMs <= game.endsAt) return 'running';
  if (nowMs <= game.uploadsEndAt) return 'uploads';
  return 'closed';
}

/** Whether catches can be submitted at all right now. */
export function acceptsCatches(game, nowMs) {
  const status = gameStatus(game, nowMs);
  return status === 'running' || status === 'uploads';
}
