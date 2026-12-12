import { test } from 'node:test';
import assert from 'node:assert/strict';
import { photoHasOwnLocation, locationStep, geoFailure, LOCATION_OPTIONS } from './locationPlan.js';

const gps = { latitude: 39.9542, longitude: -75.1656 };

test('a photo with its own location and time needs nothing from the phone', () => {
  assert.equal(photoHasOwnLocation({ ...gps, DateTimeOriginal: '2026:12:12 14:00:00' }), true);
  assert.equal(photoHasOwnLocation({ ...gps, CreateDate: new Date() }), true);
  assert.equal(photoHasOwnLocation({ ...gps, GPSDateStamp: '2026:12:12', GPSTimeStamp: [19, 0, 0] }), true);
  assert.equal(locationStep(true, 'prompt'), 'none');
  assert.equal(locationStep(true, 'denied'), 'none');
});

test('a photo without a location, or without a time, needs the phone', () => {
  assert.equal(photoHasOwnLocation(undefined), false);
  assert.equal(photoHasOwnLocation({ DateTimeOriginal: '2026:12:12 14:00:00' }), false);
  assert.equal(photoHasOwnLocation(gps), false);
  assert.equal(photoHasOwnLocation({ latitude: 0, longitude: 0, DateTimeOriginal: 'x' }), false);
  assert.equal(photoHasOwnLocation({ latitude: 95, longitude: 10, DateTimeOriginal: 'x' }), false);
  assert.equal(photoHasOwnLocation({ ...gps, GPSDateStamp: '2026:12:12' }), false);
});

test('already allowed: a silent reading; otherwise say why and ask', () => {
  assert.equal(locationStep(false, 'granted'), 'silent');
  assert.equal(locationStep(false, 'prompt'), 'explain');
  assert.equal(locationStep(false, 'denied'), 'explain');
  // Browsers without the Permissions API
  assert.equal(locationStep(false, undefined), 'explain');
});

test('a fresh, accurate reading', () => {
  assert.deepEqual(LOCATION_OPTIONS, { enableHighAccuracy: true, timeout: 20000, maximumAge: 5000 });
});

test('geolocation errors by their codes', () => {
  assert.equal(geoFailure({ code: 1 }), 'denied');
  assert.equal(geoFailure({ code: 2 }), 'unavailable');
  assert.equal(geoFailure({ code: 3 }), 'timeout');
  assert.equal(geoFailure(undefined), 'unavailable');
});
