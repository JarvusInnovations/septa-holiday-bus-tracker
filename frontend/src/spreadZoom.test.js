import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spreadZoom, markerBox, metersPerPixel } from './spreadZoom.js';

const LOVE = [-75.1653, 39.9543];
// A point some meters east and north of another
const at = ([lon, lat], east, north) => [lon + east / (111320 * Math.cos((lat * Math.PI) / 180)), lat + north / 110574];
const TAG = markerBox(110);
const vehicle = (coordinates, box = TAG) => ({ coordinates, box });

test('meters per pixel halve with each zoom level', () => {
  const a = metersPerPixel(39.95, 15);
  assert.ok(Math.abs(a / metersPerPixel(39.95, 16) - 2) < 1e-9);
  // About 1.83 m per pixel at zoom 15 in Philadelphia (maplibre's zoom uses 512-pixel tiles)
  assert.ok(Math.abs(a - 1.83) < 0.02, `got ${a}`);
});

test('with no vehicle within 150 m, the zoom is left alone', () => {
  const result = spreadZoom({ selected: vehicle(LOVE), others: [vehicle(at(LOVE, 400, 0))], baseZoom: 14, maxZoom: 22 });
  assert.equal(result, null);
});

test('buses 12 m apart along a curb get a zoom at which their markers and tags are clear of each other', () => {
  const others = [vehicle(at(LOVE, 12, 0)), vehicle(at(LOVE, -12, 0))];
  const zoom = spreadZoom({ selected: vehicle(LOVE), others, baseZoom: 14, maxZoom: 22 });
  assert.ok(zoom > 14 && zoom < 22, `got ${zoom}`);
  // At that zoom, the neighbor to the east is past the selected tag's right edge
  const px = 12 / metersPerPixel(LOVE[1], zoom);
  assert.ok(px - 16 >= TAG.right, `${px} px apart`);
  // A quarter level less is not enough
  const tighter = 12 / metersPerPixel(LOVE[1], zoom - 0.25);
  assert.ok(tighter - 16 < TAG.right + 4);
});

test('a neighbor straight south only needs the markers stacked clear, which takes less zoom', () => {
  const beside = spreadZoom({ selected: vehicle(LOVE), others: [vehicle(at(LOVE, 12, 0))], baseZoom: 14, maxZoom: 22 });
  const below = spreadZoom({ selected: vehicle(LOVE), others: [vehicle(at(LOVE, 0, -12))], baseZoom: 14, maxZoom: 22 });
  assert.ok(below < beside, `${below} vs ${beside}`);
});

test('never less than the zoom the map would use anyway, and never past the maximum', () => {
  const others = [vehicle(at(LOVE, 12, 0))];
  assert.equal(spreadZoom({ selected: vehicle(LOVE), others, baseZoom: 21, maxZoom: 22 }), 21);
  // Two vehicles at the same spot can never be separated: the maximum is the best there is
  assert.equal(spreadZoom({ selected: vehicle(LOVE), others: [vehicle(LOVE)], baseZoom: 14, maxZoom: 19 }), 19);
});

test('a marker without a tag takes only its icon', () => {
  assert.deepEqual(markerBox(null), { left: -16, right: 16, top: -41, bottom: 0 });
  assert.equal(markerBox(110).right, 117);
});
