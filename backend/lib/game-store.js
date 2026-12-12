// Festibus Spotter's storage: one SQLite file and a photo directory, both on
// the game's persistent volume. Uses Node's built-in SQLite (node:sqlite), so
// there is no native database module to build.
//
// Only loaded when the fleet config has a game block, so a tracker without
// the game never opens a database.

import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, writeFileSync, renameSync, rmSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Where the game keeps its data. In the cluster this is the mounted volume.
export const GAME_DATA_DIR = process.env.GAME_DATA_DIR || path.join(__dirname, '..', 'data', 'game');

const MIGRATIONS = [
  `
  CREATE TABLE players (
    id INTEGER PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL,
    age_confirmed_at INTEGER NOT NULL,
    email TEXT,
    email_at INTEGER,
    photo_permission INTEGER NOT NULL,
    photo_permission_at INTEGER NOT NULL
  );

  -- One row per accepted photo. vehicle_id and kind are empty while the
  -- rider is choosing among several vehicles (listed in candidates, as JSON).
  -- kind is 'road' (counts toward the prizes) or 'display' (a display stamp).
  CREATE TABLE catches (
    id INTEGER PRIMARY KEY,
    player_id INTEGER NOT NULL REFERENCES players(id),
    vehicle_id TEXT,
    kind TEXT CHECK (kind IN ('road', 'display')),
    candidates TEXT,
    taken_at INTEGER NOT NULL,
    submitted_at INTEGER NOT NULL,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    location_source TEXT NOT NULL CHECK (location_source IN ('photo', 'browser')),
    accuracy_m REAL,
    distance_m REAL,
    route_id TEXT,
    photo_key TEXT NOT NULL
  );
  CREATE UNIQUE INDEX catches_one_per_vehicle ON catches (player_id, vehicle_id, kind) WHERE vehicle_id IS NOT NULL;
  CREATE INDEX catches_by_player ON catches (player_id);

  -- Position history. A row is a stay: the vehicle reported from this spot
  -- from first_at to last_at. Nothing new is stored while it doesn't move.
  CREATE TABLE positions (
    id INTEGER PRIMARY KEY,
    vehicle_id TEXT NOT NULL,
    first_at INTEGER NOT NULL,
    last_at INTEGER NOT NULL,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    on_trip INTEGER NOT NULL,
    route_id TEXT
  );
  CREATE INDEX positions_by_vehicle ON positions (vehicle_id, last_at);

  -- The fixed order, written once by the standings command
  CREATE TABLE standings (
    place INTEGER PRIMARY KEY,
    player_id INTEGER NOT NULL UNIQUE REFERENCES players(id),
    catches_counted INTEGER NOT NULL,
    draw REAL NOT NULL,
    fixed_at INTEGER NOT NULL
  );
  `,
];

const toStay = (row) => ({
  id: row.id,
  vehicleId: row.vehicle_id,
  firstAt: row.first_at,
  lastAt: row.last_at,
  latitude: row.latitude,
  longitude: row.longitude,
  onTrip: row.on_trip === 1,
  routeId: row.route_id,
});

const toPlayer = (row) =>
  row && {
    id: row.id,
    createdAt: row.created_at,
    email: row.email,
    photoPermission: row.photo_permission === 1,
  };

const toCatch = (row) =>
  row && {
    id: row.id,
    playerId: row.player_id,
    vehicleId: row.vehicle_id,
    kind: row.kind,
    candidates: row.candidates ? JSON.parse(row.candidates) : null,
    takenAt: row.taken_at,
    submittedAt: row.submitted_at,
    latitude: row.latitude,
    longitude: row.longitude,
    source: row.location_source,
    accuracyM: row.accuracy_m,
    distanceM: row.distance_m,
    routeId: row.route_id,
    photoKey: row.photo_key,
  };

export class GameStore {
  constructor(dir = GAME_DATA_DIR) {
    this.dir = dir;
    this.photoDir = path.join(dir, 'photos');
    mkdirSync(this.photoDir, { recursive: true });

    this.db = new DatabaseSync(path.join(dir, 'game.sqlite'));
    // WAL lets the standings command read while the server writes
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
    this.migrate();
    this.statements = new Map();
  }

  migrate() {
    const { user_version: version } = this.db.prepare('PRAGMA user_version').get();
    for (let i = version; i < MIGRATIONS.length; i++) {
      this.transaction(() => {
        this.db.exec(MIGRATIONS[i]);
        this.db.exec(`PRAGMA user_version = ${i + 1}`);
      });
    }
  }

  close() {
    this.db.close();
  }

  sql(text) {
    let statement = this.statements.get(text);
    if (!statement) {
      statement = this.db.prepare(text);
      this.statements.set(text, statement);
    }
    return statement;
  }

  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  // Position history

  /** The latest stay of each vehicle, by vehicle id. */
  lastStays() {
    const rows = this.sql(
      `SELECT p.* FROM positions p
       JOIN (SELECT vehicle_id, MAX(id) AS id FROM positions GROUP BY vehicle_id) latest ON latest.id = p.id`
    ).all();
    return new Map(rows.map((row) => [row.vehicle_id, toStay(row)]));
  }

  insertStay(stay) {
    const { lastInsertRowid } = this.sql(
      `INSERT INTO positions (vehicle_id, first_at, last_at, latitude, longitude, on_trip, route_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(stay.vehicleId, stay.firstAt, stay.lastAt, stay.latitude, stay.longitude, stay.onTrip ? 1 : 0, stay.routeId ?? null);
    return Number(lastInsertRowid);
  }

  extendStay(id, lastAt) {
    this.sql('UPDATE positions SET last_at = ? WHERE id = ?').run(lastAt, id);
  }

  /** Each vehicle's stays that touch [fromMs, toMs], oldest first. */
  staysBetween(vehicleIds, fromMs, toMs) {
    const tracks = new Map();
    const statement = this.sql(
      `SELECT * FROM positions WHERE vehicle_id = ? AND last_at >= ? AND first_at <= ? ORDER BY first_at, id`
    );
    for (const vehicleId of vehicleIds) {
      tracks.set(vehicleId, statement.all(vehicleId, fromMs, toMs).map(toStay));
    }
    return tracks;
  }

  // Players

  createPlayer({ tokenHash, nowMs, photoPermission, email = null }) {
    const { lastInsertRowid } = this.sql(
      `INSERT INTO players (token_hash, created_at, age_confirmed_at, email, email_at, photo_permission, photo_permission_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(tokenHash, nowMs, nowMs, email, email ? nowMs : null, photoPermission ? 1 : 0, nowMs);
    return this.player(Number(lastInsertRowid));
  }

  player(id) {
    return toPlayer(this.sql('SELECT * FROM players WHERE id = ?').get(id));
  }

  playerByTokenHash(tokenHash) {
    return toPlayer(this.sql('SELECT * FROM players WHERE token_hash = ?').get(tokenHash));
  }

  setEmail(playerId, email, nowMs) {
    this.sql('UPDATE players SET email = ?, email_at = ? WHERE id = ?').run(email, nowMs, playerId);
  }

  setPhotoPermission(playerId, allowed, nowMs) {
    this.sql('UPDATE players SET photo_permission = ?, photo_permission_at = ? WHERE id = ?').run(allowed ? 1 : 0, nowMs, playerId);
  }

  // Catches

  /** Add a catch. Returns null if the player already has this vehicle. */
  addCatch(entry) {
    try {
      const { lastInsertRowid } = this.sql(
        `INSERT INTO catches (player_id, vehicle_id, kind, candidates, taken_at, submitted_at, latitude, longitude,
                              location_source, accuracy_m, distance_m, route_id, photo_key)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        entry.playerId,
        entry.vehicleId ?? null,
        entry.vehicleId ? entry.kind : null,
        entry.candidates ? JSON.stringify(entry.candidates) : null,
        entry.takenAt,
        entry.submittedAt,
        entry.latitude,
        entry.longitude,
        entry.source,
        entry.accuracyM ?? null,
        entry.distanceM ?? null,
        entry.routeId ?? null,
        entry.photoKey
      );
      return this.catch(Number(lastInsertRowid));
    } catch (error) {
      if (/UNIQUE/.test(error.message)) return null;
      throw error;
    }
  }

  catch(id) {
    return toCatch(this.sql('SELECT * FROM catches WHERE id = ?').get(id));
  }

  catchesFor(playerId) {
    return this.sql('SELECT * FROM catches WHERE player_id = ? ORDER BY taken_at, id').all(playerId).map(toCatch);
  }

  /** What a player holds, as "vehicleId:kind" (e.g. "3230:display"). */
  caughtKeys(playerId) {
    const rows = this.sql('SELECT vehicle_id, kind FROM catches WHERE player_id = ? AND vehicle_id IS NOT NULL').all(playerId);
    return new Set(rows.map((row) => `${row.vehicle_id}:${row.kind}`));
  }

  /** Settle a catch the rider chose among several. Returns false if they already have that vehicle. */
  settleCatch(id, { vehicleId, kind, distanceM, routeId }) {
    try {
      this.sql('UPDATE catches SET vehicle_id = ?, kind = ?, candidates = NULL, distance_m = ?, route_id = ? WHERE id = ?').run(
        vehicleId,
        kind,
        distanceM ?? null,
        routeId ?? null,
        id
      );
      return true;
    } catch (error) {
      if (/UNIQUE/.test(error.message)) return false;
      throw error;
    }
  }

  removeCatch(id) {
    const entry = this.catch(id);
    if (!entry) return null;
    this.sql('DELETE FROM catches WHERE id = ?').run(id);
    this.removePhoto(entry.photoKey);
    return entry;
  }

  // Photos

  photoPath(key, size = 'full') {
    if (!/^[a-f0-9]{32}$/.test(key)) throw new Error('bad photo key');
    return path.join(this.photoDir, size === 'thumb' ? `${key}-thumb.jpg` : `${key}.jpg`);
  }

  savePhoto(key, full, thumb) {
    for (const [size, data] of [['full', full], ['thumb', thumb]]) {
      const target = this.photoPath(key, size);
      // Write then rename, so a crash never leaves half a photo
      writeFileSync(`${target}.tmp`, data);
      renameSync(`${target}.tmp`, target);
    }
  }

  removePhoto(key) {
    for (const size of ['full', 'thumb']) {
      const file = this.photoPath(key, size);
      if (existsSync(file)) rmSync(file);
    }
  }

  // Standings

  /** Players with an email address on file, and how many vehicles each caught on the road by the last catch day. */
  standingsEntries(endsAt) {
    return this.sql(
      `SELECT p.id AS player_id, COUNT(c.id) AS catches
       FROM players p
       LEFT JOIN catches c ON c.player_id = p.id AND c.vehicle_id IS NOT NULL AND c.kind = 'road' AND c.taken_at <= ?
       WHERE p.email IS NOT NULL AND p.email <> ''
       GROUP BY p.id`
    )
      .all(endsAt)
      .map((row) => ({ playerId: row.player_id, catches: row.catches }));
  }

  standings() {
    return this.sql(
      `SELECT s.place, s.player_id, s.catches_counted, s.draw, s.fixed_at, p.email
       FROM standings s JOIN players p ON p.id = s.player_id ORDER BY s.place`
    )
      .all()
      .map((row) => ({
        place: row.place,
        playerId: row.player_id,
        catches: row.catches_counted,
        draw: row.draw,
        fixedAt: row.fixed_at,
        email: row.email,
      }));
  }

  /** Replace the fixed order. */
  writeStandings(order, nowMs) {
    this.transaction(() => {
      this.sql('DELETE FROM standings').run();
      const insert = this.sql(
        'INSERT INTO standings (place, player_id, catches_counted, draw, fixed_at) VALUES (?, ?, ?, ?, ?)'
      );
      for (const row of order) insert.run(row.place, row.playerId, row.catches, row.draw, nowMs);
    });
  }
}
