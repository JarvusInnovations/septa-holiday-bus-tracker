import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFleet, activeNotice, activeDisplay, snapToDisplay, VEHICLE_COLORS } from '../lib/fleet.js';

test('an empty fleet is valid (coming soon mode)', () => {
  assert.deepEqual(parseFleet({ vehicles: [], notice: null }), { vehicles: [], notice: null, video: null, game: null });
});

test('vehicles get a type, color and null theme by default', () => {
  const { vehicles } = parseFleet({
    vehicles: [
      { id: 3416, district: 'Allegheny' },
      { id: '9027', district: 'Elmwood', name: 'Home Alone', color: '#123456' },
      { id: '4627', type: 'bus' },
    ],
  });
  assert.deepEqual(vehicles[0], {
    id: '3416', type: 'bus', district: 'Allegheny', name: null, color: VEHICLE_COLORS[0], tag: null, ridesFrom: null, promo: null, display: null,
  });
  assert.equal(vehicles[1].type, 'trolley');
  assert.equal(vehicles[1].name, 'Home Alone');
  assert.equal(vehicles[1].color, '#123456');
  assert.equal(vehicles[2].district, null);
});

test('bad fleet config is rejected', () => {
  assert.throws(() => parseFleet(null), /vehicles/);
  assert.throws(() => parseFleet({ vehicles: 'nope' }), /vehicles/);
  assert.throws(() => parseFleet({ vehicles: [{ district: 'Comly' }] }), /no id/);
  assert.throws(() => parseFleet({ vehicles: [{ id: '1' }, { id: 1 }] }), /listed twice/);
  assert.throws(() => parseFleet({ vehicles: [{ id: '1', type: 'sleigh' }] }), /unknown type/);
  assert.throws(() => parseFleet({ vehicles: [], notice: { text: 'x', endsAt: 'soon' } }), /invalid/);
  assert.throws(() => parseFleet({ vehicles: [{ id: '1', ridesFrom: 'Dec 21' }] }), /ridesFrom/);
  assert.throws(() => parseFleet({ vehicles: [{ id: '1', ridesFrom: '2026-02-30' }] }), /ridesFrom/);
  assert.equal(parseFleet({ vehicles: [{ id: '1', ridesFrom: '2026-12-21' }] }).vehicles[0].ridesFrom, '2026-12-21');
});

test('a notice only shows inside its date window', () => {
  const fleet = parseFleet({
    vehicles: [],
    notice: {
      text: 'See them all at Love Park tonight',
      startsAt: '2026-12-05T12:00:00-05:00',
      endsAt: '2026-12-05T21:00:00-05:00',
    },
  });
  assert.equal(activeNotice(fleet, Date.parse('2026-12-05T11:00:00-05:00')), null);
  assert.equal(activeNotice(fleet, Date.parse('2026-12-05T18:00:00-05:00')), 'See them all at Love Park tonight');
  assert.equal(activeNotice(fleet, Date.parse('2026-12-05T22:00:00-05:00')), null);

  // A plain string or a notice without dates always shows
  assert.equal(activeNotice(parseFleet({ vehicles: [], notice: 'Hello' }), 0), 'Hello');
  assert.equal(activeNotice(parseFleet({ vehicles: [] }), 0), null);
});

test('a video is given as a Vimeo link', () => {
  const expected = {
    url: 'https://vimeo.com/1144887498',
    embedUrl: 'https://player.vimeo.com/video/1144887498',
    title: 'Meet the Festibuses',
  };
  assert.deepEqual(parseFleet({ vehicles: [], video: 'https://vimeo.com/1144887498?share=copy' }).video, expected);
  assert.deepEqual(
    parseFleet({ vehicles: [], video: { url: 'https://player.vimeo.com/video/1144887498', title: 'Last year' } }).video,
    { ...expected, title: 'Last year' }
  );
  assert.throws(() => parseFleet({ vehicles: [], video: 'https://example.com/clip.mp4' }), /Vimeo/);
  assert.throws(() => parseFleet({ vehicles: [], video: { title: 'No link' } }), /Vimeo/);
});

test('a vehicle can carry a theme name tag in its own colors', () => {
  const { vehicles } = parseFleet({
    vehicles: [{ id: '3252', tag: { text: 'Bluey', bg: '#8dd0f5', fg: '#1d3c78' } }],
  });
  assert.deepEqual(vehicles[0].tag, { text: 'Bluey', bg: '#8dd0f5', fg: '#1d3c78', border: '#1d3c78', stripes: null });
  assert.throws(() => parseFleet({ vehicles: [{ id: '1', tag: { text: 'X', bg: 'blue', fg: '#000000' } }] }), /invalid tag bg/);
  assert.throws(() => parseFleet({ vehicles: [{ id: '1', tag: { bg: '#000000', fg: '#000000' } }] }), /tag with no text/);
});

test('a vehicle can carry a promo with an https link', () => {
  const promo = { text: 'Rawr! Visit the museum.', linkText: 'Learn more', url: 'https://example.org' };
  const { vehicles } = parseFleet({ vehicles: [{ id: '3273', promo }] });
  assert.deepEqual(vehicles[0].promo, { ...promo, url: 'https://example.org/' });
  assert.throws(() => parseFleet({ vehicles: [{ id: '1', promo: { ...promo, url: 'http://example.org' } }] }), /promo with an invalid url/);
  assert.throws(() => parseFleet({ vehicles: [{ id: '1', promo: { ...promo, url: 'javascript:alert(1)' } }] }), /promo with an invalid url/);
  assert.throws(() => parseFleet({ vehicles: [{ id: '1', promo: { ...promo, text: '' } }] }), /promo without text/);
  assert.throws(() => parseFleet({ vehicles: [{ id: '1', promo: { ...promo, linkText: undefined } }] }), /promo without text/);
  assert.throws(() => parseFleet({ vehicles: [{ id: '1', promo: { ...promo, text: 'x'.repeat(161) } }] }), /promo without text/);
});

test('a vehicle can have a display position, active on its dates', () => {
  const { vehicles } = parseFleet({
    vehicles: [
      { id: '3230', display: { lat: 39.9542, lon: -75.1656, from: '2026-12-12', until: '2026-12-13' } },
      { id: '3252', display: { lat: 39.95, lon: -75.16 } },
      { id: '3273' },
    ],
  });
  assert.deepEqual(vehicles[0].display, {
    latitude: 39.9542, longitude: -75.1656, from: '2026-12-12', until: '2026-12-13', hours: null, radiusMeters: 300,
  });
  const at = (iso) => activeDisplay(vehicles[0], Date.parse(iso));
  assert.equal(at('2026-12-11T23:59:00-05:00'), null);
  assert.equal(at('2026-12-12T00:00:00-05:00'), vehicles[0].display);
  // The end date counts in Philadelphia time, all day
  assert.equal(at('2026-12-13T23:59:00-05:00'), vehicles[0].display);
  assert.equal(at('2026-12-14T00:00:00-05:00'), null);
  // With no dates it is always active; with no display block, never
  assert.equal(activeDisplay(vehicles[1], Date.parse('2027-06-01T12:00:00Z')), vehicles[1].display);
  assert.equal(activeDisplay(vehicles[2], Date.now()), null);

  assert.throws(() => parseFleet({ vehicles: [{ id: '1', display: { lat: 39.95 } }] }), /lat and lon/);
  assert.throws(() => parseFleet({ vehicles: [{ id: '1', display: { lat: 1, lon: 1, radius: 0 } }] }), /radius/);
  assert.equal(parseFleet({ vehicles: [{ id: '1', display: { lat: 1, lon: 1, radius: 50 } }] }).vehicles[0].display.radiusMeters, 50);
  assert.throws(() => parseFleet({ vehicles: [{ id: '1', display: { lat: '39.9', lon: -75.1 } }] }), /lat and lon/);
  assert.throws(() => parseFleet({ vehicles: [{ id: '1', display: { lat: 1, lon: 1, from: 'Dec 12' } }] }), /not a date/);
  assert.throws(
    () => parseFleet({ vehicles: [{ id: '1', display: { lat: 1, lon: 1, from: '2026-12-13', until: '2026-12-12' } }] }),
    /ends before/
  );
});

test('a vehicle snaps to its display position only in its window, and only when silent or close by', () => {
  const [bus] = parseFleet({
    vehicles: [{ id: '3230', display: { lat: 39.9542, lon: -75.1656, from: '2026-12-12', until: '2026-12-13' } }],
  }).vehicles;
  const inWindow = Date.parse('2026-12-12T14:00:00-05:00');
  const near = { latitude: 39.9542 + 250 / 111195, longitude: -75.1656 };
  const far = { latitude: 39.9542 + 350 / 111195, longitude: -75.1656 };
  assert.equal(snapToDisplay(bus, inWindow, near), bus.display);
  assert.equal(snapToDisplay(bus, inWindow, far), null);
  assert.equal(snapToDisplay(bus, inWindow, null), bus.display);
  assert.equal(snapToDisplay(bus, Date.parse('2026-12-14T14:00:00-05:00'), { latitude: 39.9542, longitude: -75.1656 }), null);
});

// Display hours: the committed shape for the LOVE Park weekend
const HOURS_SPOT = { lat: 39.9542, lon: -75.1656 };
const SUNDAY_SPOT = { lat: 39.9539, lon: -75.1651 };
const hoursBus = (display) => parseFleet({ vehicles: [{ id: '3230', display }] }).vehicles[0];
const WEEKEND = {
  ...HOURS_SPOT,
  from: '2026-12-12',
  until: '2026-12-13',
  hours: [
    { date: '2026-12-12', from: '11:00', until: '19:00' },
    { date: '2026-12-13', from: '11:00', until: '15:00', ...SUNDAY_SPOT },
  ],
};
const ms = (iso) => Date.parse(iso);

test('with hours, a display is active only inside one of its windows', () => {
  const bus = hoursBus(WEEKEND);
  const at = (iso) => activeDisplay(bus, ms(iso));
  // Inside Saturday's window, at the block's position
  assert.equal(at('2026-12-12T11:00:00-05:00').latitude, HOURS_SPOT.lat);
  assert.equal(at('2026-12-12T14:00:00-05:00').longitude, HOURS_SPOT.lon);
  assert.equal(at('2026-12-12T18:59:00-05:00').latitude, HOURS_SPOT.lat);
  // One minute before and one minute after: inactive (until is excluded)
  assert.equal(at('2026-12-12T10:59:00-05:00'), null);
  assert.equal(at('2026-12-12T19:00:00-05:00'), null);
  assert.equal(at('2026-12-12T19:01:00-05:00'), null);
  // Overnight, inside the block's dates but outside the hours
  assert.equal(at('2026-12-12T23:30:00-05:00'), null);
  assert.equal(at('2026-12-13T08:00:00-05:00'), null);
  // A date with no window, inside and outside the block's dates
  assert.equal(at('2026-12-14T14:00:00-05:00'), null);
  assert.equal(at('2026-12-11T14:00:00-05:00'), null);
});

test('a window\'s own position replaces the block\'s for that window only', () => {
  const bus = hoursBus(WEEKEND);
  const sunday = activeDisplay(bus, ms('2026-12-13T12:00:00-05:00'));
  assert.equal(sunday.latitude, SUNDAY_SPOT.lat);
  assert.equal(sunday.longitude, SUNDAY_SPOT.lon);
  assert.equal(sunday.radiusMeters, 300);
  assert.equal(activeDisplay(bus, ms('2026-12-13T10:59:00-05:00')), null);
  assert.equal(activeDisplay(bus, ms('2026-12-13T15:00:00-05:00')), null);
  // Saturday keeps the block's position, and the block itself is untouched
  assert.equal(activeDisplay(bus, ms('2026-12-12T12:00:00-05:00')).latitude, HOURS_SPOT.lat);
  assert.equal(bus.display.latitude, HOURS_SPOT.lat);
  // The snap radius is measured from the window's position
  const nearSunday = { latitude: SUNDAY_SPOT.lat + 250 / 111195, longitude: SUNDAY_SPOT.lon };
  const farSunday = { latitude: SUNDAY_SPOT.lat + 350 / 111195, longitude: SUNDAY_SPOT.lon };
  assert.equal(snapToDisplay(bus, ms('2026-12-13T12:00:00-05:00'), nearSunday).latitude, SUNDAY_SPOT.lat);
  assert.equal(snapToDisplay(bus, ms('2026-12-13T12:00:00-05:00'), farSunday), null);
});

test('with hours, the block\'s dates are optional, and when given both must hold', () => {
  const noDates = hoursBus({ ...HOURS_SPOT, hours: [{ date: '2026-12-12', from: '11:00', until: '19:00' }] });
  assert.notEqual(activeDisplay(noDates, ms('2026-12-12T12:00:00-05:00')), null);
  assert.equal(activeDisplay(noDates, ms('2026-12-12T20:00:00-05:00')), null);
  // A window outside the block's dates never applies
  const clipped = hoursBus({ ...HOURS_SPOT, from: '2026-12-13', hours: [{ date: '2026-12-12', from: '11:00', until: '19:00' }] });
  assert.equal(activeDisplay(clipped, ms('2026-12-12T12:00:00-05:00')), null);
});

test('a snap outside the hours never happens, silent or close by', () => {
  const bus = hoursBus(WEEKEND);
  const night = ms('2026-12-12T22:00:00-05:00');
  assert.equal(snapToDisplay(bus, night, null), null);
  assert.equal(snapToDisplay(bus, night, { latitude: HOURS_SPOT.lat, longitude: HOURS_SPOT.lon }), null);
  assert.notEqual(snapToDisplay(bus, ms('2026-12-12T18:00:00-05:00'), null), null);
});

test('hours are wall-clock in Philadelphia, across a clock change', () => {
  // March 8, 2026: clocks go forward at 2 am, so 1:00 to 4:00 is two real hours
  const bus = hoursBus({ ...HOURS_SPOT, hours: [{ date: '2026-03-08', from: '01:00', until: '04:00' }] });
  assert.notEqual(activeDisplay(bus, ms('2026-03-08T01:00:00-05:00')), null);
  assert.notEqual(activeDisplay(bus, ms('2026-03-08T03:59:00-04:00')), null);
  assert.equal(activeDisplay(bus, ms('2026-03-08T04:00:00-04:00')), null);
  assert.equal(bus.display.hours[0].endMs - bus.display.hours[0].startMs, 2 * 3600 * 1000);
});

test('display hours are checked when the fleet loads', () => {
  const load = (hours) => () => parseFleet({ vehicles: [{ id: '9', display: { ...HOURS_SPOT, hours } }] });
  const win = (extra) => [{ date: '2026-12-12', from: '11:00', until: '19:00', ...extra }];
  assert.throws(load([]), /fleet vehicle 9 has display hours that are not a list/);
  assert.throws(load({ date: '2026-12-12' }), /not a list/);
  assert.throws(load(['11:00-19:00']), /hours\[0\] is not an object/);
  assert.throws(load(win({ date: '2026-12-32' })), /hours\[0\] date "2026-12-32" is not a date/);
  assert.throws(load(win({ date: 'Dec 12' })), /not a date/);
  assert.throws(load(win({ date: undefined })), /not a date/);
  assert.throws(load(win({ from: '11am' })), /hours\[0\] from "11am" is not a time of day/);
  assert.throws(load(win({ from: '9:00' })), /is not a time of day/);
  assert.throws(load(win({ until: '24:00' })), /hours\[0\] until "24:00" is not a time of day/);
  assert.throws(load(win({ until: '19:60' })), /is not a time of day/);
  assert.throws(load(win({ until: '11:00' })), /hours\[0\] until 11:00 is not after from 11:00/);
  assert.throws(load(win({ from: '19:00', until: '11:00' })), /is not after/);
  assert.throws(load([...win(), ...win({ lat: 39.95 })]), /hours\[1\] has a position without a valid lat and lon/);
  assert.throws(load(win({ lat: 95, lon: -75 })), /valid lat and lon/);
  // The committed fleet loads
  assert.doesNotThrow(load(WEEKEND.hours));
});
