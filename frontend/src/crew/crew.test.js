import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { leaderboardHtml, updatedText, vehicleNumber } from './leaderboard.js';
import { qrSvg, SITE_URL } from './siteQr.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const frontend = path.join(here, '..', '..');
const crewHtml = readFileSync(path.join(frontend, 'crew.html'), 'utf8');

const TALLY = {
  status: 'running',
  updatedAt: '2026-12-13T16:42:00.000Z',
  total: 5,
  vehicles: [
    { id: '3230', name: 'Star Wars', type: 'bus', road: 0, stamps: 2, count: 2 },
    { id: '3252', name: 'Bluey', type: 'bus', road: 0, stamps: 2, count: 2 },
    { id: '9027', name: 'Home Alone', type: 'trolley', road: 1, stamps: 0, count: 1 },
    { id: '3416', name: null, type: 'bus', road: 0, stamps: 0, count: 0 },
  ],
};

const rowsOf = (html) => [...html.matchAll(/<tr><td class="crew-rank">(\d+)<\/td><td>(.*?)<\/td><td class="crew-count">(\d+)<\/td><\/tr>/g)];

test('the tally lists each Festibus with its name, number and count, most first, and a total', () => {
  const html = leaderboardHtml(TALLY);
  const rows = rowsOf(html);
  assert.deepEqual(
    rows.map((r) => [r[1], r[3]]),
    [['1', '2'], ['1', '2'], ['3', '1'], ['4', '0']]
  );
  assert.match(rows[0][2], /<strong>Star Wars<\/strong> <span class="crew-muted">Bus 3230<\/span>/);
  assert.match(rows[2][2], /Trolley 9027/);
  // A vehicle with no name shows its number alone
  assert.equal(rows[3][2], '<span class="crew-muted">Bus 3416</span>');
  assert.match(html, /<tfoot><tr><td><\/td><th>Total<\/th><td class="crew-count">5<\/td><\/tr><\/tfoot>/);
});

test('names from the API are escaped', () => {
  const html = leaderboardHtml({ ...TALLY, vehicles: [{ id: '1', name: '<img src=x onerror=alert(1)>', type: 'bus', count: 1 }] });
  assert.ok(!html.includes('<img'));
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test('with no game running, the tally says so', () => {
  assert.match(leaderboardHtml({ status: 'off' }), /not running/);
  assert.match(leaderboardHtml(null), /not running/);
});

test('the update time is shown in Philadelphia, am/pm', () => {
  assert.equal(updatedText(TALLY.updatedAt), 'Updated 11:42 am');
  assert.equal(updatedText('2026-12-13T23:05:00.000Z'), 'Updated 6:05 pm');
  assert.equal(updatedText(null), '');
  assert.equal(vehicleNumber({ id: '9000', type: 'trolley' }), 'Trolley 9000');
});

test('the QR code is black on white with a quiet zone, and encodes the site', async () => {
  assert.equal(SITE_URL, 'https://festibuses.septa.mobi/');
  const svg = await qrSvg(SITE_URL);
  const modules = QRCode.create(SITE_URL, { errorCorrectionLevel: 'M' }).modules.size;
  // Four modules of quiet zone on each side
  assert.match(svg, new RegExp(`viewBox="0 0 ${modules + 8} ${modules + 8}"`));
  assert.match(svg, /<path fill="#ffffff" d="M0 0h\d+v\d+H0z"\/>/);
  assert.match(svg, /stroke="#000000"/);
  // The first dark module is at the quiet zone's edge
  assert.match(svg, /d="M4 4\.5h7/);
  assert.match(svg, /aria-label="QR code for https:\/\/festibuses\.septa\.mobi\/"/);
});

test('the crew page is not for search engines, and draws its QR code at build time', () => {
  assert.match(crewHtml, /<meta name="robots" content="noindex, nofollow" \/>/);
  assert.equal(crewHtml.match(/<!--site-qr-->/g).length, 2);
  assert.ok(!/<img|googletagmanager|https?:\/\/(?!festibuses)/.test(crewHtml.replace(/<!--.*?-->/g, '')));
  assert.match(crewHtml, /<script type="module" src="\/src\/crew\/main\.js"><\/script>/);
});

test('the cheat sheet carries the game\'s facts as the rules state them', () => {
  for (const fact of [
    'The three riders who catch the most win a SEPTA Store gift card.',
    'I am 18 or older',
    'Start and take a photo',
    '150 meters',
    'until the buses start carrying riders on December 21',
    '"Met at LOVE Park" stamp',
    'does not count toward the prizes',
    'The trolleys are already carrying riders, so they count from the start.',
    '3 SEPTA Store gift cards, one per winner.',
    'Thursday, December 31, 11:59 pm',
    'Sunday, January 3, 11:59 pm',
    'Monday, January 4',
    'SEPTA employees and their immediate family members are not eligible.',
    '"SEPTA may use my photos"',
    'Festibus Spotter is run by the team behind the unofficial Festibus Tracker. SEPTA supplies the prizes and gets them to the winners.',
  ]) {
    assert.ok(crewHtml.includes(fact), fact);
  }
});

test('nothing on the site links to the crew page', () => {
  const files = [path.join(frontend, 'index.html')];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) {
        if (name !== 'crew') walk(full);
      } else if (/\.(jsx?|css|html)$/.test(name)) files.push(full);
    }
  };
  walk(path.join(frontend, 'src'));
  for (const file of files) assert.ok(!/["'`(/]crew\b/.test(readFileSync(file, 'utf8')), file);
});
