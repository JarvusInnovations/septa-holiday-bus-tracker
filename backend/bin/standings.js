#!/usr/bin/env node
// Festibus Spotter's standings, run by a person after entries close:
//
//   node bin/standings.js                    fix the order once (or print it if already fixed)
//   node bin/standings.js --remove-catch 42  remove a catch whose photo doesn't show the vehicle,
//                                            then work the order out again
//   node bin/standings.js --again            work the order out again (same draws within ties)
//   node bin/standings.js --force            run before entries close (for a trial only)
//
// Reads the game settings from the fleet config (FLEET_FILE) and the game's
// data from GAME_DATA_DIR, like the server. Sends no email: a person reviews
// the winners' photos and emails them by hand.

import { randomInt } from 'node:crypto';
import { getFleet } from '../lib/fleet.js';
import { GameStore } from '../lib/game-store.js';
import { rankStandings, describeCut } from '../lib/standings.js';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const removeIndex = args.indexOf('--remove-catch');
const removeId = removeIndex >= 0 ? Number(args[removeIndex + 1]) : null;

const game = getFleet().game;
if (!game) {
  console.error('The fleet config has no game block, so there are no standings.');
  process.exit(1);
}
if (Date.now() <= game.uploadsEndAt && !flag('--force')) {
  console.error(`Entries close ${new Date(game.uploadsEndAt).toISOString()}. Run this after that (or pass --force for a trial).`);
  process.exit(1);
}
if (removeIndex >= 0 && !Number.isInteger(removeId)) {
  console.error('Give the id of the catch to remove: --remove-catch 42');
  process.exit(1);
}

const store = new GameStore();
let again = flag('--again');

if (removeId != null) {
  const removed = store.removeCatch(removeId);
  if (!removed) {
    console.error(`There is no catch ${removeId}.`);
    process.exit(1);
  }
  console.log(`Removed catch ${removeId} (player ${removed.playerId}, vehicle ${removed.vehicleId}).`);
  again = true;
}

let order = store.standings();
if (order.length > 0 && !again) {
  console.log(`The order was fixed ${new Date(order[0].fixedAt).toISOString()}. Showing it as recorded.\n`);
} else {
  // Draws already made are kept, so working the order out again never reshuffles a tie
  const draws = new Map(order.map((row) => [row.playerId, row.draw]));
  const entries = store.standingsEntries(game.endsAt);
  for (const entry of entries) {
    if (!draws.has(entry.playerId)) draws.set(entry.playerId, randomInt(0, 2 ** 48 - 1) / 2 ** 48);
  }
  store.writeStandings(rankStandings(entries, draws), Date.now());
  order = store.standings();
  console.log(`Fixed the order of ${order.length} riders.\n`);
}

const { winners, tie } = describeCut(order, game.prizes);
for (const row of order) {
  const mark = row.place <= game.prizes ? 'WINNER' : '';
  console.log(
    `${String(row.place).padStart(4)}  ${String(row.catches).padStart(2)} caught  player ${String(row.playerId).padEnd(6)} ${row.email.padEnd(36)} ${mark}`
  );
}
if (tie) {
  console.log(`\n${tie.tied} riders were tied with ${tie.catches}; the draw gave ${tie.places} of them a prize.`);
}

if (winners.length > 0) {
  console.log(`\nWinners' photos to review (road catches by the last catch day):`);
  for (const winner of winners) {
    console.log(`\n  Place ${winner.place}, ${winner.email}`);
    for (const entry of store.catchesFor(winner.playerId)) {
      if (entry.kind !== 'road' || !entry.vehicleId || entry.takenAt > game.endsAt) continue;
      console.log(`    catch ${entry.id}  vehicle ${entry.vehicleId}  ${new Date(entry.takenAt).toISOString()}  ${store.photoPath(entry.photoKey)}`);
    }
  }
  console.log(
    `\nEmail each winner by hand. A winner has ${game.winnerReplyDays} days to reply; if not, the prize goes to the next place.`
  );
}

store.close();
