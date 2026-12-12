#!/usr/bin/env node
// Festibus Spotter's standings, run by a person after entries close:
//
//   node bin/standings.js                       fix the order once (or print it if already fixed)
//   node bin/standings.js --remove-catch KEY/ID remove a catch whose photo doesn't show the vehicle,
//                                               then work the order out again (same draws)
//   node bin/standings.js --again               work the order out again (same draws within ties)
//   node bin/standings.js --force               run before entries close (for a trial only)
//
// KEY/ID is a catch as printed below, e.g. 3f9a...e1/9902-road. Reads the
// game settings from the fleet config (FLEET_FILE) and the game's objects
// from GAME_BUCKET or GAME_DATA_DIR, like the server. This is the one place
// that looks across players: it lists players/ and catches/.
//
// The order is written once, create-only, to standings/order.json. A removed
// catch is deleted with its photos, recorded in the order's "removed" list,
// and the order is rewritten in place with the same draws, so a tie is never
// reshuffled. Sends no email: a person reviews the winners' photos and emails
// them by hand.

import { randomInt } from 'node:crypto';
import { getFleet } from '../lib/fleet.js';
import { createStorage, getJson } from '../lib/storage/index.js';
import { GameStore, parseCatchId } from '../lib/game-store.js';
import { rankStandings, describeCut, countedCatches } from '../lib/standings.js';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const removeIndex = args.indexOf('--remove-catch');
const removeArg = removeIndex >= 0 ? String(args[removeIndex + 1] ?? '') : null;

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const game = getFleet().game;
if (!game) fail('The fleet config has no game block, so there are no standings.');
if (Date.now() <= game.uploadsEndAt && !flag('--force')) {
  fail(`Entries close ${new Date(game.uploadsEndAt).toISOString()}. Run this after that (or pass --force for a trial).`);
}

let removing = null;
if (removeArg != null) {
  const [playerKey, catchId] = removeArg.split('/');
  if (!/^[a-f0-9]{64}$/.test(playerKey ?? '') || !parseCatchId(catchId)) {
    fail('Give the catch to remove as printed: --remove-catch <player key>/<vehicle>-<kind>');
  }
  removing = { playerKey, catchId };
}

const storage = await createStorage();
const store = new GameStore(storage);
const short = (key) => key.slice(0, 12);

/** Riders with an email on file, and how many vehicles each caught on the road by the last catch day. */
async function entries() {
  const keys = await store.listPlayerKeys();
  const players = new Map();
  await Promise.all(
    keys.map(async (key) => {
      const player = await store.getPlayer(key);
      if (player?.email) players.set(key, player);
    })
  );
  const counts = new Map([...players.keys()].map((key) => [key, 0]));
  const names = (await storage.list('catches/')).filter((name) => name.endsWith('-road.json'));
  await Promise.all(
    names.map(async (name) => {
      const key = name.split('/')[1];
      if (!players.has(key)) return;
      // Test catches never count, like display stamps
      counts.set(key, counts.get(key) + countedCatches([await getJson(storage, name)], game.endsAt));
    })
  );
  return { players, list: [...counts].map(([playerKey, catches]) => ({ playerId: playerKey, catches })) };
}

let recorded = await store.getStandings();
let again = flag('--again');

if (removing) {
  const removed = await store.removeCatch(removing.playerKey, removing.catchId);
  if (!removed) fail(`There is no catch ${removeArg}.`);
  console.log(`Removed catch ${short(removing.playerKey)}/${removing.catchId} and its photos.`);
  if (recorded) {
    recorded.removed = [...(recorded.removed ?? []), { catch: removeArg, removedAt: new Date().toISOString() }];
  }
  again = true;
}

if (recorded && !again) {
  console.log(`The order was fixed ${recorded.fixedAt}. Showing it as recorded.\n`);
} else {
  // Draws already made are kept, so working the order out again never reshuffles a tie
  const draws = new Map((recorded?.order ?? []).map((row) => [row.playerKey, row.draw]));
  const { players, list } = await entries();
  for (const entry of list) {
    if (!draws.has(entry.playerId)) draws.set(entry.playerId, randomInt(0, 2 ** 48 - 1) / 2 ** 48);
  }
  const order = rankStandings(list, draws).map((row) => ({
    place: row.place,
    playerKey: row.playerId,
    catches: row.catches,
    draw: row.draw,
    email: players.get(row.playerId).email,
  }));
  const nowIso = new Date().toISOString();
  if (recorded) {
    recorded = { ...recorded, revisedAt: nowIso, order };
    await store.replaceStandings(recorded);
    console.log(`Worked the order of ${order.length} riders out again.\n`);
  } else {
    recorded = { fixedAt: nowIso, revisedAt: null, removed: [], order };
    if (!(await store.createStandings(recorded))) fail('Someone fixed the order a moment ago. Run this again to see it.');
    console.log(`Fixed the order of ${order.length} riders.\n`);
  }
}

const order = recorded.order;
const { winners, tie } = describeCut(order, game.prizes);
for (const row of order) {
  const mark = row.place <= game.prizes ? 'WINNER' : '';
  console.log(
    `${String(row.place).padStart(4)}  ${String(row.catches).padStart(2)} caught  player ${short(row.playerKey)}  ${row.email.padEnd(36)} ${mark}`
  );
}
if (tie) {
  console.log(`\n${tie.tied} riders were tied with ${tie.catches}; the draw gave ${tie.places} of them a prize.`);
}
for (const removed of recorded.removed ?? []) console.log(`Removed after review: ${removed.catch} (${removed.removedAt})`);

if (winners.length > 0) {
  console.log(`\nWinners' photos to review (road catches by the last catch day):`);
  for (const winner of winners) {
    console.log(`\n  Place ${winner.place}, ${winner.email}`);
    for (const entry of await store.catchesFor(winner.playerKey)) {
      if (entry.kind !== 'road' || entry.test || entry.takenAt > game.endsAt) continue;
      console.log(`    catch ${winner.playerKey}/${entry.id}  ${new Date(entry.takenAt).toISOString()}  ${entry.photo}`);
    }
  }
  console.log(
    `\nEmail each winner by hand. A winner has ${game.winnerReplyDays} days to reply; if not, the prize goes to the next place.`
  );
}
