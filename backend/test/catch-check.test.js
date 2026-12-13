import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkCatch,
  catchKind,
  catchLocation,
  closestApproach,
  distanceMeters,
  distanceToSegmentMeters,
} from '../lib/catch-check.js';
import { parseGame } from '../lib/game-config.js';
import { parseFleet } from '../lib/fleet.js';

// A rider standing at City Hall. Offsets are in metres east and north of it.
const HERE = { latitude: 39.9526, longitude: -75.1652 };
const M_PER_DEG_LAT = 111194.9;
const at = (east, north) => ({
  latitude: HERE.latitude + north / M_PER_DEG_LAT,
  longitude: HERE.longitude + east / (M_PER_DEG_LAT * Math.cos((HERE.latitude * Math.PI) / 180)),
});

const GAME = parseGame({
  startsAt: '2026-12-14T12:00:00-05:00',
  endsAt: '2026-12-31T23:59:59-05:00',
  uploadsEndAt: '2027-01-03T23:59:59-05:00',
});
const T = Date.parse('2026-12-22T18:00:00-05:00');
const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;

/** A stay: the vehicle reported at one spot from firstAt to lastAt. */
const stay = (east, north, firstAt, lastAt = firstAt, extra = {}) => ({
  ...at(east, north),
  firstAt,
  lastAt,
  onTrip: true,
  routeId: '47',
  ...extra,
});

const rider = (east = 0, north = 0, extra = {}) => ({
  ...at(east, north),
  accuracyM: 10,
  takenAtMs: T,
  source: 'photo',
  ...extra,
});

const FLEET = parseFleet({ vehicles: [{ id: '9027' }, { id: '9000' }, { id: '3230' }] }).vehicles;

function check({ location = rider(), nowMs = T + 30 * SEC, tracks = {}, caught = [], game = GAME, vehicles = FLEET } = {}) {
  return checkCatch({
    location,
    nowMs,
    game,
    vehicles,
    tracks: new Map(Object.entries(tracks)),
    caught: new Set(caught.map((c) => (c.includes(':') ? c : `${c}:road`))),
  });
}

test('distances are right to within a metre at this scale', () => {
  assert.ok(Math.abs(distanceMeters(HERE, at(150, 0)) - 150) < 1);
  assert.ok(Math.abs(distanceMeters(HERE, at(0, -400)) - 400) < 1);
  // The closest point of a line passing 100 m north of the rider
  assert.ok(Math.abs(distanceToSegmentMeters(HERE, at(-500, 100), at(500, 100)) - 100) < 1);
  // A line that ends before it gets level with the rider: measured to its end
  assert.ok(Math.abs(distanceToSegmentMeters(HERE, at(-500, 0), at(-300, 0)) - 300) < 1);
  // A line of no length is a point
  assert.ok(Math.abs(distanceToSegmentMeters(HERE, at(30, 40), at(30, 40)) - 50) < 1);
});

test('a vehicle parked next to the rider and still reporting is caught', () => {
  const result = check({ tracks: { 9027: [stay(40, 0, T - HOUR, T + 20 * SEC, { onTrip: false })] } });
  assert.deepEqual(result, { result: 'caught', vehicleId: '9027', kind: 'road', distanceM: 40, routeId: null });
});

test('a vehicle on a trip is caught with its route', () => {
  const result = check({ tracks: { 9000: [stay(100, 0, T - 30 * SEC, T)] } });
  assert.deepEqual(result, { result: 'caught', vehicleId: '9000', kind: 'road', distanceM: 100, routeId: '47' });
});

test('the radius is 150 m, measured inclusively', () => {
  assert.equal(check({ tracks: { 9027: [stay(150, 0, T - 10 * SEC)] } }).result, 'caught');
  const missed = check({ tracks: { 9027: [stay(151, 0, T - 10 * SEC)] } });
  assert.deepEqual(missed, { result: 'none', nearest: { vehicleId: '9027', distanceM: 151 }, radiusM: 150 });
});

test('the radius is a setting', () => {
  const wide = { ...GAME, catchRadiusMeters: 300 };
  assert.equal(check({ game: wide, tracks: { 9027: [stay(250, 0, T - 10 * SEC)] } }).result, 'caught');
});

test('a bus that drove past between two reports is caught by its track, not its points', () => {
  // Reported 600 m west, then 600 m east, 90 seconds apart: it passed 50 m north of the rider
  const tracks = { 3230: [stay(-600, 50, T - 2 * MIN), stay(600, 50, T - 30 * SEC)] };
  const result = check({ tracks });
  assert.equal(result.result, 'caught');
  assert.equal(result.distanceM, 50);
});

test('only the part of the track inside the window counts', () => {
  // Drove past the rider 4 to 3.5 minutes before the photo: outside the 3-minute window
  const passedEarlier = { 3230: [stay(-600, 0, T - 4 * MIN), stay(600, 0, T - 3.5 * MIN), stay(1200, 0, T - 2 * MIN)] };
  const result = check({ tracks: passedEarlier });
  assert.equal(result.result, 'none');
  // At the window's start it was a third of the way between the last two reports
  assert.equal(result.nearest.distanceM, 800);

  // The same pass a minute later is inside the window
  const shifted = { 3230: [stay(-600, 0, T - 3 * MIN), stay(600, 0, T - 2.5 * MIN), stay(1200, 0, T - MIN)] };
  assert.equal(check({ tracks: shifted }).result, 'caught');
});

test('the window runs from 3 minutes before the photo to 1 minute after', () => {
  const arrivesAfter = (ms) => ({ 9027: [stay(2000, 0, T - HOUR, T - HOUR), stay(0, 0, T + ms, T + ms + 5 * MIN)] });
  // It reached the rider 50 seconds after the photo: still in the window
  assert.equal(check({ nowMs: T + 2 * MIN, tracks: arrivesAfter(50 * SEC) }).result, 'caught');
  // 70 seconds after: not
  assert.equal(check({ nowMs: T + 2 * MIN, tracks: arrivesAfter(70 * SEC) }).result, 'none');

  // Beside the rider until some time before the photo, then 3 km away a minute later
  const leftAt = (ms) => ({ 9027: [stay(0, 0, T - HOUR, T - ms), stay(3000, 0, T - ms + MIN)] });
  assert.equal(check({ tracks: leftAt(170 * SEC) }).result, 'caught');
  assert.equal(check({ tracks: leftAt(200 * SEC) }).result, 'none');
});

test('the window is a setting', () => {
  const tracks = { 9027: [stay(0, 0, T - 5 * MIN, T - 4 * MIN), stay(5000, 0, T - 3.5 * MIN)] };
  assert.equal(check({ tracks }).result, 'none');
  assert.equal(check({ tracks, game: { ...GAME, windowBeforeSeconds: 300 } }).result, 'caught');
});

test('a vehicle that stopped reporting while parked is caught where it was last seen, for 18 hours', () => {
  const parked = (stoppedAgo) => ({ 3230: [stay(20, 0, T - stoppedAgo - HOUR, T - stoppedAgo, { onTrip: false })] });
  assert.equal(check({ tracks: parked(2 * HOUR) }).result, 'caught');
  assert.equal(check({ tracks: parked(17.9 * HOUR) }).result, 'caught');
  const tooLong = check({ tracks: parked(18.5 * HOUR) });
  assert.deepEqual(tooLong, { result: 'none', nearest: null, radiusM: 150 });
});

test('a vehicle that stopped reporting on a trip is not caught where it was last seen', () => {
  const tracks = { 3230: [stay(20, 0, T - 2 * HOUR, T - HOUR)] };
  assert.deepEqual(check({ tracks }), { result: 'none', nearest: null, radiusM: 150 });
  // Positions lag, so one that went quiet a minute ago is still where it was
  const justNow = { 3230: [stay(20, 0, T - 10 * MIN, T - MIN)] };
  assert.equal(check({ tracks: justNow }).result, 'caught');
});

test('a parked vehicle that later drove off is not held after it moved', () => {
  // Parked here until an hour before, then reported 5 km away (a long gap in between)
  const tracks = { 3230: [stay(0, 0, T - 5 * HOUR, T - 3 * HOUR, { onTrip: false }), stay(5000, 0, T - HOUR, T)] };
  const result = check({ tracks });
  assert.equal(result.result, 'none');
  assert.equal(result.nearest.distanceM, 5000);
});

test('two vehicles side by side: the rider chooses, nearest first', () => {
  const tracks = {
    9027: [stay(60, 0, T - MIN, T)],
    9000: [stay(-30, 0, T - MIN, T)],
    3230: [stay(900, 0, T - MIN, T)],
  };
  assert.deepEqual(check({ tracks }), {
    result: 'choose',
    candidates: [
      { vehicleId: '9000', kind: 'road', distanceM: 30, routeId: '47' },
      { vehicleId: '9027', kind: 'road', distanceM: 60, routeId: '47' },
    ],
  });
});

test('vehicles already caught are left out of the choice', () => {
  const tracks = { 9027: [stay(60, 0, T - MIN, T)], 9000: [stay(-30, 0, T - MIN, T)] };
  assert.deepEqual(check({ tracks, caught: ['9000'] }), {
    result: 'caught',
    vehicleId: '9027',
    kind: 'road',
    distanceM: 60,
    routeId: '47',
  });
  assert.deepEqual(check({ tracks, caught: ['9000', '9027'] }), { result: 'already_caught', vehicleId: '9000', kind: 'road' });
});

test('one catch per vehicle per player', () => {
  const tracks = { 9027: [stay(10, 0, T - MIN, T)] };
  assert.deepEqual(check({ tracks, caught: ['9027'] }), { result: 'already_caught', vehicleId: '9027', kind: 'road' });
  assert.equal(check({ tracks, caught: ['9000'] }).result, 'caught');
});

test('vehicles outside this year\'s fleet are never matched', () => {
  const tracks = { 4627: [stay(5, 0, T - MIN, T)] };
  assert.deepEqual(check({ tracks }), { result: 'none', nearest: null, radiusM: 150 });
});

test('a miss reports the nearest vehicle and how far it was', () => {
  const tracks = { 9027: [stay(1200, 0, T - MIN, T)], 9000: [stay(0, 400, T - MIN, T)] };
  assert.deepEqual(check({ tracks }), {
    result: 'none',
    nearest: { vehicleId: '9000', distanceM: 400 },
    radiusM: 150,
  });
});

test('a location less accurate than 100 m is rejected', () => {
  const tracks = { 9027: [stay(10, 0, T - MIN, T)] };
  assert.equal(check({ tracks, location: rider(0, 0, { accuracyM: 100 }) }).result, 'caught');
  assert.deepEqual(check({ tracks, location: rider(0, 0, { accuracyM: 240.4 }) }), {
    result: 'inaccurate',
    accuracyM: 240,
    limitM: 100,
  });
  // A photo that doesn't say how accurate it is gets the benefit of the doubt
  assert.equal(check({ tracks, location: rider(0, 0, { accuracyM: null }) }).result, 'caught');
});

test('a catch with no location cannot be checked', () => {
  assert.deepEqual(check({ location: null }), { result: 'no_location' });
});

test('the photo must be taken inside the game\'s dates and not in the future', () => {
  const tracks = { 9027: [stay(10, 0, GAME.startsAt - HOUR, GAME.uploadsEndAt)] };
  const takenAt = (iso, nowIso = '2027-01-02T12:00:00-05:00') =>
    check({ tracks, nowMs: Date.parse(nowIso), location: rider(0, 0, { takenAtMs: Date.parse(iso) }) }).result;

  assert.equal(takenAt('2026-12-14T11:59:00-05:00'), 'too_early');
  assert.equal(takenAt('2026-12-14T12:01:00-05:00'), 'caught');
  // Taken on the last night and added over the weekend
  assert.equal(takenAt('2026-12-31T23:30:00-05:00'), 'caught');
  assert.equal(takenAt('2027-01-01T00:10:00-05:00'), 'too_late');
  // A photo dated after now: a wrong clock, or an edited photo
  assert.equal(takenAt('2026-12-22T18:10:00-05:00', '2026-12-22T18:00:00-05:00'), 'in_future');
  // A phone clock a minute ahead is allowed for
  assert.equal(takenAt('2026-12-22T18:01:00-05:00', '2026-12-22T18:00:00-05:00'), 'caught');
});

test('no catches before the game starts or after entries close', () => {
  const tracks = { 9027: [stay(10, 0, T - MIN, T)] };
  assert.deepEqual(check({ tracks, nowMs: GAME.startsAt - 1 }), { result: 'closed' });
  assert.deepEqual(check({ tracks, nowMs: GAME.uploadsEndAt + 1 }), { result: 'closed' });
  assert.deepEqual(check({ tracks, game: { ...GAME, startsAt: null } }), { result: 'closed' });
  assert.deepEqual(check({ tracks, game: null }), { result: 'closed' });
});

test('a photo with its own location and time counts by those', () => {
  const photo = { ...at(10, 0), accuracyM: 5, takenAtMs: T - HOUR };
  const browser = { ...at(900, 0), accuracyM: 20 };
  assert.deepEqual(catchLocation(photo, browser, T), { ...at(10, 0), accuracyM: 5, takenAtMs: T - HOUR, source: 'photo' });
});

test('otherwise the browser\'s location counts, as of now', () => {
  const browser = { ...at(900, 0), accuracyM: 20 };
  const expected = { ...at(900, 0), accuracyM: 20, takenAtMs: T, source: 'browser' };
  // No location in the photo at all
  assert.deepEqual(catchLocation(null, browser, T), expected);
  // A location but no time: can't be checked against the right moment
  assert.deepEqual(catchLocation({ ...at(10, 0), takenAtMs: null }, browser, T), expected);
  // A time but no location (a photo taken in an iPhone's page camera keeps neither, but be safe)
  assert.deepEqual(catchLocation({ latitude: null, longitude: null, takenAtMs: T }, browser, T), expected);
  // Null Island is a missing location, not a real one
  assert.deepEqual(catchLocation({ latitude: 0, longitude: 0, takenAtMs: T }, browser, T), expected);
  // A browser reading with no accuracy
  assert.equal(catchLocation(null, at(0, 0), T).accuracyM, null);
});

test('with neither, there is nothing to check', () => {
  assert.equal(catchLocation(null, null, T), null);
  assert.equal(catchLocation({ takenAtMs: T }, { latitude: 'x', longitude: 2 }, T), null);
});

test('the closest approach knows the route of a vehicle on a trip, and none when parked', () => {
  const settings = GAME;
  const onTrip = closestApproach([stay(30, 40, T, T)], HERE, T - MIN, T + MIN, settings);
  assert.ok(Math.abs(onTrip.distanceM - 50) < 0.5);
  assert.equal(onTrip.routeId, '47');
  assert.equal(closestApproach([stay(30, 40, T, T, { onTrip: false })], HERE, T - MIN, T + MIN, settings).routeId, null);
  assert.equal(closestApproach([], HERE, T - MIN, T + MIN, settings), null);
});

// Display stamps and display positions. T is December 22; the display tests
// run on December 12, while the buses stand at LOVE Park.
const D = Date.parse('2026-12-12T14:00:00-05:00');
const LOVE = at(0, 100);
const DISPLAY_FLEET = parseFleet({
  vehicles: [
    { id: '9027' },
    {
      id: '3230',
      ridesFrom: '2026-12-21',
      display: { lat: LOVE.latitude, lon: LOVE.longitude, from: '2026-12-12', until: '2026-12-13' },
    },
  ],
}).vehicles;
const DISPLAY_GAME = { ...GAME, startsAt: Date.parse('2026-12-12T10:00:00-05:00') };
const checkDisplay = (tracks, takenAt = D, caught = []) =>
  checkCatch({
    location: rider(0, 0, { takenAtMs: takenAt }),
    nowMs: takenAt + 30 * SEC,
    game: DISPLAY_GAME,
    vehicles: DISPLAY_FLEET,
    tracks: new Map(Object.entries(tracks)),
    caught: new Set(caught),
  });

test('a photo of a vehicle before its ridesFrom date is a display stamp; from that date, a road catch', () => {
  const bus = DISPLAY_FLEET[1];
  assert.equal(catchKind(bus, Date.parse('2026-12-20T23:59:00-05:00')), 'display');
  assert.equal(catchKind(bus, Date.parse('2026-12-21T00:00:00-05:00')), 'road');
  // The trolleys are in service already: road catches from the start
  assert.equal(catchKind(DISPLAY_FLEET[0], D), 'road');

  // A bus parked on December 15, away from its display, reporting: a stamp
  const parked = { 3230: [stay(20, 0, Date.parse('2026-12-15T13:00:00-05:00'), Date.parse('2026-12-15T15:00:00-05:00'), { onTrip: false })] };
  const dec15 = Date.parse('2026-12-15T14:00:00-05:00');
  assert.deepEqual(checkDisplay(parked, dec15), { result: 'caught', vehicleId: '3230', kind: 'display', distanceM: 20, routeId: null });
});

test('a rider can hold a display stamp and a road catch for one vehicle, one of each', () => {
  const near = (t) => ({ 3230: [stay(20, 0, t - HOUR, t + MIN, { onTrip: false })] });
  const dec15 = Date.parse('2026-12-15T14:00:00-05:00');
  assert.deepEqual(checkDisplay(near(dec15), dec15, ['3230:display']), { result: 'already_caught', vehicleId: '3230', kind: 'display' });
  // On the road after December 21, holding only the stamp
  assert.equal(checkDisplay(near(T), T, ['3230:display']).kind, 'road');
  assert.equal(checkDisplay(near(T), T, ['3230:display']).result, 'caught');
  assert.equal(checkDisplay(near(T), T, ['3230:display', '3230:road']).result, 'already_caught');
});

test('in the display window and reporting near the display position: checked at the display position', () => {
  // Reporting 150 m south of the rider, 250 m from its display spot (inside the 300 m radius)
  const tracks = { 3230: [stay(0, -150, D - HOUR, D + MIN, { onTrip: false })] };
  assert.deepEqual(checkDisplay(tracks), { result: 'caught', vehicleId: '3230', kind: 'display', distanceM: 100, routeId: null });
});

test('in the display window but reporting from far away: checked on its real track', () => {
  // Driving in, 2 km away: not snapped, so not caught from LOVE Park
  const tracks = { 3230: [stay(2000, 0, D - MIN, D + MIN)] };
  assert.deepEqual(checkDisplay(tracks), { result: 'none', nearest: { vehicleId: '3230', distanceM: 2000 }, radiusM: 150 });
});

test('in the display window and silent: checked at the display position', () => {
  // Never reported, or last reported long ago somewhere else
  assert.equal(checkDisplay({}).result, 'caught');
  assert.equal(checkDisplay({}).distanceM, 100);
  const longAgo = { 3230: [stay(5000, 0, D - 10 * HOUR, D - 9 * HOUR)] };
  assert.equal(checkDisplay(longAgo).distanceM, 100);
});

test('outside the display window nothing snaps, however close the bus is', () => {
  const dec14 = Date.parse('2026-12-14T14:00:00-05:00');
  // Reporting right at the display spot on December 14: checked on its real track
  const nearSpot = { 3230: [stay(0, 100, dec14 - HOUR, dec14 + MIN, { onTrip: false })] };
  assert.equal(checkDisplay(nearSpot, dec14).distanceM, 100);
  // Silent on December 14: nowhere, so nothing to catch
  assert.deepEqual(checkDisplay({}, dec14), { result: 'none', nearest: null, radiusM: 150 });
});

test('with display hours, a photo outside them is checked on the real track, at night as on any day', () => {
  const sunday = at(0, 300);
  const fleet = parseFleet({
    vehicles: [
      {
        id: '3230',
        ridesFrom: '2026-12-21',
        display: {
          lat: LOVE.latitude,
          lon: LOVE.longitude,
          from: '2026-12-12',
          until: '2026-12-13',
          hours: [
            { date: '2026-12-12', from: '11:00', until: '19:00' },
            { date: '2026-12-13', from: '11:00', until: '15:00', lat: sunday.latitude, lon: sunday.longitude },
          ],
        },
      },
    ],
  }).vehicles;
  const checkAt = (tracks, takenAt) =>
    checkCatch({
      location: rider(0, 0, { takenAtMs: takenAt }),
      nowMs: takenAt + 30 * SEC,
      game: DISPLAY_GAME,
      vehicles: fleet,
      tracks: new Map(Object.entries(tracks)),
      caught: new Set(),
    });
  const sat = (time) => Date.parse(`2026-12-12T${time}:00-05:00`);

  // Inside Saturday's hours, silent: checked at the LOVE Park spot, a stamp
  assert.deepEqual(checkAt({}, sat('18:59')), { result: 'caught', vehicleId: '3230', kind: 'display', distanceM: 100, routeId: null });
  // A minute before and a minute after, and at night: the silent bus is nowhere, so nothing matches
  for (const t of [sat('10:59'), sat('19:00'), sat('19:01'), sat('22:30')]) {
    assert.deepEqual(checkAt({}, t), { result: 'none', nearest: null, radiusM: 150 });
  }
  // At night, a bus that drove home and reports from its depot is checked there
  const night = sat('22:30');
  const home = { 3230: [stay(8000, 0, night - HOUR, night + MIN, { onTrip: false })] };
  assert.deepEqual(checkAt(home, night), { result: 'none', nearest: { vehicleId: '3230', distanceM: 8000 }, radiusM: 150 });
  // Sunday's window uses Sunday's spot, 300 m north of the rider: too far to catch from here
  const sun = Date.parse('2026-12-13T12:00:00-05:00');
  assert.deepEqual(checkAt({}, sun), { result: 'none', nearest: { vehicleId: '3230', distanceM: 300 }, radiusM: 150 });
});
