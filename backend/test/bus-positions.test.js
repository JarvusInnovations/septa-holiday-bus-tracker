import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { buildModeData } from '../lib/bus-positions.js';
import { parseFleet } from '../lib/fleet.js';
import { loadFixtures, LAT, lonAt } from './fixtures.js';

const NOW = Date.parse('2026-12-10T18:03:00-05:00');
const { vehicles: FLEET } = parseFleet({
  vehicles: [
    { id: '3019', district: 'Callowhill', name: 'Santa Paws' },
    { id: '9027', district: 'Elmwood' },
    { id: '4627', district: 'Germantown' },
  ],
});

const live = (busId, extra = {}) => ({
  busId,
  latitude: LAT,
  longitude: lonAt(3),
  timestamp: NOW / 1000 - 15,
  tripId: null,
  routeId: null,
  startDate: null,
  currentStopSequence: null,
  ...extra,
});
const reportingOf = (...vehicles) => new Map(vehicles.map((v) => [v.busId, v]));
const byId = (data, id) => data.vehicles.find((v) => v.id === id);
const marker = (data, id) => data.buses.features.find((f) => f.properties.busId === id);

beforeEach(loadFixtures);

test('a vehicle on a trip is in service, with its route and destination', () => {
  const data = buildModeData(
    FLEET,
    reportingOf(live('3019', { tripId: 'T1', routeId: '47', startDate: '20261210', currentStopSequence: 2 })),
    NOW
  );
  assert.deepEqual(byId(data, '3019'), {
    id: '3019',
    type: 'bus',
    district: 'Callowhill',
    name: 'Santa Paws',
    color: FLEET[0].color,
    tag: null,
    status: 'in_service',
    routeId: '47',
    destination: 'Back to A',
    lastSeen: null,
    ridesFrom: null,
    promo: null,
  });
  assert.equal(marker(data, '3019').properties.vehicleType, 'bus');
  assert.ok(data.routes.features.length > 0);
});

test('a vehicle reporting without a trip is parked and still on the map', () => {
  const data = buildModeData(FLEET, reportingOf(live('9027')), NOW);
  assert.equal(byId(data, '9027').status, 'parked');
  assert.equal(byId(data, '9027').routeId, null);
  assert.deepEqual(marker(data, '9027').geometry.coordinates, [lonAt(3), LAT]);
  assert.equal(marker(data, '9027').properties.vehicleType, 'trolley');
  assert.equal(data.routes.features.length, 0);
});

test('routes are shown by the name riders know', () => {
  const data = buildModeData(FLEET, reportingOf(live('3019', { tripId: 'T3', routeId: 'N1_BUS' })), NOW);
  assert.equal(byId(data, '3019').routeId, 'N1');
});

test('a vehicle on a trip the schedule does not know is still in service', () => {
  const data = buildModeData(FLEET, reportingOf(live('3019', { tripId: 'mystery', routeId: '23' })), NOW);
  assert.equal(byId(data, '3019').status, 'in_service');
  assert.equal(byId(data, '3019').routeId, '23');
  assert.equal(byId(data, '3019').destination, null);
});

test('a vehicle never seen is listed but has no marker', () => {
  const data = buildModeData(FLEET, reportingOf(), NOW);
  assert.deepEqual(data.vehicles.map((v) => v.status), ['not_reporting', 'not_reporting', 'not_reporting']);
  assert.equal(data.buses.features.length, 0);
});

test('a vehicle that stops reporting stays on the map where it was last seen', () => {
  const memory = new Map();
  buildModeData(FLEET, reportingOf(live('4627')), NOW, memory);

  // Two hours later it has dropped out of the feed (switched off on display)
  const later = buildModeData(FLEET, reportingOf(), NOW + 2 * 3600 * 1000, memory);
  assert.equal(byId(later, '4627').status, 'last_seen');
  assert.equal(byId(later, '4627').lastSeen, '6:02 PM');
  assert.deepEqual(marker(later, '4627').geometry.coordinates, [lonAt(3), LAT]);

  // The next day it is forgotten
  const nextDay = buildModeData(FLEET, reportingOf(), NOW + 24 * 3600 * 1000, memory);
  assert.equal(byId(nextDay, '4627').status, 'not_reporting');
  assert.equal(marker(nextDay, '4627'), undefined);
});

test('an old position still in the feed is shown as last seen, with no route', () => {
  const data = buildModeData(
    FLEET,
    reportingOf(live('3019', { tripId: 'T1', startDate: '20261210', currentStopSequence: 2, timestamp: NOW / 1000 - 20 * 60 })),
    NOW
  );
  assert.equal(byId(data, '3019').status, 'last_seen');
  assert.equal(byId(data, '3019').lastSeen, '5:43 PM');
  assert.equal(byId(data, '3019').routeId, null);
  assert.equal(data.routes.features.length, 0);
});

test('a vehicle that comes back is live again', () => {
  const memory = new Map();
  buildModeData(FLEET, reportingOf(live('4627')), NOW, memory);
  buildModeData(FLEET, reportingOf(), NOW + 3600 * 1000, memory);
  const back = buildModeData(
    FLEET,
    reportingOf(live('4627', { timestamp: (NOW + 2 * 3600 * 1000) / 1000 })),
    NOW + 2 * 3600 * 1000,
    memory
  );
  assert.equal(byId(back, '4627').status, 'parked');
  assert.equal(byId(back, '4627').lastSeen, null);
});

test('a vehicle says when it starts carrying riders, until that day comes', () => {
  const { vehicles: fleet } = parseFleet({
    vehicles: [{ id: '3019', ridesFrom: '2026-12-21' }, { id: '9027' }],
  });
  const lateOn20th = Date.parse('2026-12-20T23:59:00-05:00');
  const reporting = reportingOf(live('3019', { timestamp: lateOn20th / 1000 }));

  // Late on the 20th in Philadelphia, already the 21st in UTC
  const before = buildModeData(fleet, reporting, lateOn20th);
  assert.equal(byId(before, '3019').ridesFrom, '2026-12-21');
  assert.equal(byId(before, '3019').status, 'parked');
  assert.equal(marker(before, '3019').properties.ridesFrom, '2026-12-21');
  assert.equal(byId(before, '9027').ridesFrom, null);

  const after = buildModeData(fleet, reporting, Date.parse('2026-12-21T00:01:00-05:00'));
  assert.equal(byId(after, '3019').ridesFrom, null);
});

test('a promo reaches the vehicle list but not the map features', () => {
  const promo = { text: 'Rawr!', linkText: 'Learn more', url: 'https://example.org/' };
  const { vehicles: fleet } = parseFleet({ vehicles: [{ id: '3019', promo }, { id: '9027' }] });
  const data = buildModeData(fleet, reportingOf(live('3019'), live('9027')), NOW);
  assert.deepEqual(byId(data, '3019').promo, promo);
  assert.equal(byId(data, '9027').promo, null);
  assert.equal('promo' in marker(data, '3019').properties, false);
});

test('vehicles outside the fleet are ignored', () => {
  const data = buildModeData(FLEET, reportingOf(live('7777', { tripId: 'T1' })), NOW);
  assert.equal(data.buses.features.length, 0);
  assert.equal(data.vehicles.length, 3);
});

test('a vehicle on display is shown at its display position when silent or close by, and only in its window', () => {
  // Display spots 100 m north of where test vehicles report, and 1 km north
  const near = { lat: LAT + 100 / 111195, lon: lonAt(3) };
  const far = { lat: LAT + 1000 / 111195, lon: lonAt(3) };
  const { vehicles: fleet } = parseFleet({
    vehicles: [
      { id: '3230', ridesFrom: '2026-12-21', display: { ...near, from: '2026-12-10', until: '2026-12-10' } },
      { id: '3252', ridesFrom: '2026-12-21', display: { ...far, from: '2026-12-10' } },
      { id: '3273', ridesFrom: '2026-12-21', display: { ...far, from: '2026-12-10' } },
      { id: '3184', display: { ...near, until: '2026-12-09' } },
    ],
  });
  // 3230 reports near its spot; 3252 reports far from its spot; 3273 is silent; 3184's display has ended
  const data = buildModeData(fleet, reportingOf(live('3230'), live('3252'), live('3184')), NOW);

  assert.equal(byId(data, '3230').status, 'parked');
  assert.deepEqual(marker(data, '3230').geometry.coordinates, [near.lon, near.lat]);
  assert.equal(byId(data, '3230').ridesFrom, '2026-12-21');

  assert.deepEqual(marker(data, '3252').geometry.coordinates, [lonAt(3), LAT]);

  assert.equal(byId(data, '3273').status, 'parked');
  assert.deepEqual(marker(data, '3273').geometry.coordinates, [far.lon, far.lat]);

  assert.deepEqual(marker(data, '3184').geometry.coordinates, [lonAt(3), LAT]);

  // The next day 3230's display is over and it is shown where it reports
  const nextDay = buildModeData(fleet, reportingOf(live('3230', { timestamp: NOW / 1000 + 86400 })), NOW + 24 * 3600 * 1000);
  assert.deepEqual(marker(nextDay, '3230').geometry.coordinates, [lonAt(3), LAT]);
});

test('a display with hours places the vehicle only inside them; outside, the map shows what the feed says', () => {
  // NOW is 6:03 pm on December 10. Display spot 100 m north of where test vehicles report
  const spot = { lat: LAT + 100 / 111195, lon: lonAt(3) };
  const sunday = { lat: LAT + 200 / 111195, lon: lonAt(3) };
  const hours = [
    { date: '2026-12-10', from: '11:00', until: '18:00' },
    { date: '2026-12-11', from: '11:00', until: '15:00', ...sunday },
  ];
  const { vehicles: fleet } = parseFleet({
    vehicles: [
      { id: '3230', ridesFrom: '2026-12-21', display: { ...spot, hours } },
      { id: '3273', ridesFrom: '2026-12-21', display: { ...spot, hours } },
    ],
  });
  const at = (iso) => Date.parse(iso);

  // Inside the window: reporting close by, and silent, both stand at the spot
  const inside = at('2026-12-10T17:59:00-05:00');
  const during = buildModeData(fleet, reportingOf(live('3230', { timestamp: inside / 1000 - 15 })), inside);
  assert.deepEqual(marker(during, '3230').geometry.coordinates, [spot.lon, spot.lat]);
  assert.equal(byId(during, '3273').status, 'parked');
  assert.deepEqual(marker(during, '3273').geometry.coordinates, [spot.lon, spot.lat]);

  // One minute after the window closes: the reporting bus is where it reports,
  // and the silent bus is not reporting, with no marker, as with no display at all
  const after = buildModeData(fleet, reportingOf(live('3230')), NOW);
  assert.deepEqual(marker(after, '3230').geometry.coordinates, [lonAt(3), LAT]);
  assert.equal(byId(after, '3273').status, 'not_reporting');
  assert.equal(marker(after, '3273'), undefined);

  // One minute before the window opens: the same
  const before = at('2026-12-10T10:59:00-05:00');
  const early = buildModeData(fleet, reportingOf(live('3230', { timestamp: before / 1000 - 15 })), before);
  assert.deepEqual(marker(early, '3230').geometry.coordinates, [lonAt(3), LAT]);
  assert.equal(marker(early, '3273'), undefined);

  // The next day's window has its own spot
  const nextDay = at('2026-12-11T12:00:00-05:00');
  const second = buildModeData(fleet, new Map(), nextDay);
  assert.deepEqual(marker(second, '3273').geometry.coordinates, [sunday.lon, sunday.lat]);
});
