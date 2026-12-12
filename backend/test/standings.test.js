import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { rankStandings, describeCut, countedCatches, tallyCatches } from '../lib/standings.js';
import { createStorage, putJson } from '../lib/storage/index.js';

const entriesOf = (counts) => counts.map((catches, index) => ({ playerId: index + 1, catches }));
const drawsOf = (values) => new Map(values.map((draw, index) => [index + 1, draw]));

test('riders are ranked by catches, most first', () => {
  const order = rankStandings(entriesOf([3, 9, 5]), drawsOf([0.1, 0.2, 0.3]));
  assert.deepEqual(
    order.map((e) => [e.place, e.playerId, e.catches]),
    [[1, 2, 9], [2, 3, 5], [3, 1, 3]]
  );
});

test('within a tie the random draw sets the order', () => {
  const order = rankStandings(entriesOf([8, 8, 8]), drawsOf([0.7, 0.2, 0.5]));
  assert.deepEqual(order.map((e) => e.playerId), [2, 3, 1]);
  // The same draws give the same order every time it is worked out again
  assert.deepEqual(rankStandings(entriesOf([8, 8, 8]), drawsOf([0.7, 0.2, 0.5])), order);
  // A different draw, a different order
  assert.deepEqual(rankStandings(entriesOf([8, 8, 8]), drawsOf([0.1, 0.2, 0.5])).map((e) => e.playerId), [1, 2, 3]);
});

test('riders with no catches are not ranked', () => {
  assert.deepEqual(rankStandings(entriesOf([0, 2]), drawsOf([0.1, 0.2])).map((e) => e.playerId), [2]);
  assert.deepEqual(rankStandings([], new Map()), []);
});

test('every ranked rider needs a draw', () => {
  assert.throws(() => rankStandings(entriesOf([2]), new Map()), /no draw/);
});

test("the spec's example: one rider with 9 wins, 2 prizes are drawn among ten with 8", () => {
  const counts = [8, 8, 8, 9, 8, 8, 8, 8, 8, 8, 8, 4];
  const draws = drawsOf(counts.map((_, i) => ((i * 7) % 12) / 12));
  const order = rankStandings(entriesOf(counts), draws);
  const { winners, tie } = describeCut(order, 3);
  assert.equal(winners[0].playerId, 4);
  assert.deepEqual(winners.map((w) => w.catches), [9, 8, 8]);
  assert.deepEqual(tie, { catches: 8, tied: 10, places: 2 });
  // The line behind the winners carries on in the drawn order, then by catches
  assert.equal(order.at(-1).catches, 4);
  assert.equal(order.length, 12);
});

test('no tie across the cut, or fewer riders than prizes', () => {
  assert.equal(describeCut(rankStandings(entriesOf([5, 4, 3, 2]), drawsOf([0, 0, 0, 0])), 3).tie, null);
  const few = describeCut(rankStandings(entriesOf([2, 2]), drawsOf([0.3, 0.1])), 3);
  assert.equal(few.winners.length, 2);
  assert.equal(few.tie, null);
});

test('only real road catches by the last catch day count; stamps and test catches never do', () => {
  const ends = 1000;
  const catches = [
    { kind: 'road', takenAt: 10 },
    { kind: 'road', takenAt: 20, test: false },
    { kind: 'road', takenAt: 30, test: true },
    { kind: 'display', takenAt: 40 },
    { kind: 'road', takenAt: 2000 },
    null,
  ];
  assert.equal(countedCatches(catches, ends), 2);
});

test('the tally reads every player\'s catches from storage and loses none', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'festibus-tally-'));
  const storage = await createStorage({ GAME_DATA_DIR: dir });
  const a = 'a'.repeat(64);
  const b = 'b'.repeat(64);
  const vehicles = ['9027', '9000', '3230', '3252', '3273', '3416', '3019', '3184'];
  for (const v of vehicles) await putJson(storage, `catches/${a}/${v}-road.json`, { kind: 'road', takenAt: 10 });
  await putJson(storage, `catches/${b}/9027-road.json`, { kind: 'road', takenAt: 10, test: true });
  await putJson(storage, `catches/${b}/9000-road.json`, { kind: 'road', takenAt: 10 });
  await putJson(storage, `catches/${b}/3230-display.json`, { kind: 'display', takenAt: 10 });
  await putJson(storage, `catches/${'c'.repeat(64)}/9027-road.json`, { kind: 'road', takenAt: 10 });
  const counts = await tallyCatches(storage, [a, b], 1000);
  assert.deepEqual([...counts], [[a, 8], [b, 1]]);
  rmSync(dir, { recursive: true, force: true });
});
