import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spotterMark, withSpotterMarks } from './mapMarks.js';

const feature = (busId) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { busId } });
const buses = { type: 'FeatureCollection', features: ['9027', '3230', '3252', '3273'].map(feature) };

test('a mark for each kind of holding, and both together', () => {
  assert.equal(spotterMark(undefined), null);
  assert.equal(spotterMark({}), null);
  assert.equal(spotterMark({ road: {} }), 'road');
  assert.equal(spotterMark({ display: {} }), 'display');
  assert.equal(spotterMark({ road: {}, display: {} }), 'both');
});

test("vehicles get the rider's marks; others are left as they are", () => {
  const holdings = new Map([
    ['9027', { road: {} }],
    ['3230', { display: {} }],
    ['3252', { road: {}, display: {} }],
  ]);
  const marked = withSpotterMarks(buses, holdings);
  assert.deepEqual(
    marked.features.map((f) => f.properties.spotterMark ?? null),
    ['road', 'display', 'both', null]
  );
  // The original data is not changed
  assert.equal(buses.features[0].properties.spotterMark, undefined);
  // The unmarked vehicle keeps its own object
  assert.equal(marked.features[3], buses.features[3]);
});

test('with nothing held, or no rider, the data passes through untouched', () => {
  assert.equal(withSpotterMarks(buses, null), buses);
  assert.equal(withSpotterMarks(buses, new Map()), buses);
  assert.equal(withSpotterMarks(null, new Map([['9027', { road: {} }]])), null);
});
