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

test("a tester's moved vehicle stands at the test spot, in this data only, with a TEST mark", () => {
  const testing = { vehicleId: '3230', latitude: 39.97, longitude: -75.2 };
  const marked = withSpotterMarks(buses, null, testing, []);
  const moved = marked.features.find((f) => f.properties.busId === '3230');
  assert.deepEqual(moved.geometry.coordinates, [-75.2, 39.97]);
  assert.equal(moved.properties.spotterTest, true);
  // The others, and the original data, are as they were
  assert.equal(marked.features[0], buses.features[0]);
  assert.deepEqual(buses.features[1].geometry.coordinates, [0, 0]);
});

test('a moved vehicle that is not on the map is added at its test spot', () => {
  const testing = { vehicleId: '3416', latitude: 39.97, longitude: -75.2 };
  const vehicles = [{ id: '3416', type: 'bus', color: '#ffe14d', tag: { text: 'SpongeBob' } }];
  const added = withSpotterMarks(buses, null, testing, vehicles).features.at(-1);
  assert.equal(added.properties.busId, '3416');
  assert.equal(added.properties.tagText, 'SpongeBob');
  assert.deepEqual(added.geometry.coordinates, [-75.2, 39.97]);
});

test('a test catch is marked TEST too', () => {
  const marked = withSpotterMarks(buses, new Map([['9027', { road: { test: true } }]]));
  assert.equal(marked.features[0].properties.spotterMark, 'road');
  assert.equal(marked.features[0].properties.spotterTest, true);
});
