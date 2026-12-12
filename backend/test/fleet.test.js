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
    latitude: 39.9542, longitude: -75.1656, from: '2026-12-12', until: '2026-12-13', radiusMeters: 300,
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
