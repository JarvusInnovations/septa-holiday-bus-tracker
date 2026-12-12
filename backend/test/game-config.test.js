import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseGame, gameStatus, acceptsCatches, GAME_DEFAULTS } from '../lib/game-config.js';
import { parseFleet } from '../lib/fleet.js';

const BLOCK = {
  startsAt: '2026-12-14T12:00:00-05:00',
  endsAt: '2026-12-31T23:59:59-05:00',
  uploadsEndAt: '2027-01-03T23:59:59-05:00',
};

test('no game block means the game is off', () => {
  assert.equal(parseGame(undefined), null);
  assert.equal(parseFleet({ vehicles: [] }).game, null);
  assert.equal(gameStatus(null, Date.now()), 'off');
});

test('a game block gets every setting, with defaults for the ones left out', () => {
  const game = parseGame({ ...BLOCK, catchRadiusMeters: 200 });
  assert.equal(game.startsAt, Date.parse(BLOCK.startsAt));
  assert.equal(game.catchRadiusMeters, 200);
  assert.equal(game.maxAccuracyMeters, GAME_DEFAULTS.maxAccuracyMeters);
  assert.equal(game.windowBeforeSeconds, 180);
  assert.equal(game.windowAfterSeconds, 60);
  assert.equal(parseFleet({ vehicles: [], game: BLOCK }).game.endsAt, Date.parse(BLOCK.endsAt));
  assert.equal(game.displayStampLabel, 'Met at LOVE Park');
  assert.equal(parseGame({ ...BLOCK, displayStampLabel: 'Met at the depot' }).displayStampLabel, 'Met at the depot');
});

test('a null start date keeps the game off', () => {
  const game = parseGame({ ...BLOCK, startsAt: null });
  assert.equal(game.startsAt, null);
  assert.equal(gameStatus(game, Date.parse('2026-12-25T12:00:00-05:00')), 'off');
  assert.equal(acceptsCatches(game, Date.parse('2026-12-25T12:00:00-05:00')), false);
});

test('the game moves through its dates', () => {
  const game = parseGame(BLOCK);
  const at = (iso) => gameStatus(game, Date.parse(iso));
  assert.equal(at('2026-12-14T11:59:59-05:00'), 'upcoming');
  assert.equal(at('2026-12-14T12:00:00-05:00'), 'running');
  assert.equal(at('2026-12-31T23:59:59-05:00'), 'running');
  assert.equal(at('2027-01-01T00:00:00-05:00'), 'uploads');
  assert.equal(acceptsCatches(game, Date.parse('2027-01-02T00:00:00-05:00')), true);
  assert.equal(at('2027-01-04T00:00:00-05:00'), 'closed');
  assert.equal(acceptsCatches(game, Date.parse('2027-01-04T00:00:00-05:00')), false);
});

test('bad game settings are rejected', () => {
  assert.throws(() => parseGame('on'), /object/);
  assert.throws(() => parseGame({ ...BLOCK, endsAt: undefined }), /endsAt is required/);
  assert.throws(() => parseGame({ ...BLOCK, startsAt: 'TK' }), /offset/);
  // A time without its offset would be read in the server's own time zone
  assert.throws(() => parseGame({ ...BLOCK, endsAt: '2026-12-31T23:59:59' }), /offset/);
  assert.throws(() => parseGame({ ...BLOCK, startsAt: '2027-01-02T00:00:00Z' }), /before endsAt/);
  assert.throws(() => parseGame({ ...BLOCK, uploadsEndAt: '2026-12-30T00:00:00Z' }), /uploadsEndAt/);
  assert.throws(() => parseGame({ ...BLOCK, catchRadiusMeters: -5 }), /catchRadiusMeters/);
  assert.throws(() => parseGame({ ...BLOCK, prizes: '3' }), /prizes/);
  assert.throws(() => parseGame({ ...BLOCK, displayStampLabel: '' }), /displayStampLabel/);
});
