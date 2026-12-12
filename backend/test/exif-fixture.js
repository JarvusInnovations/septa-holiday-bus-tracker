// Builds real JPEG photos with GPS and capture-time EXIF data, the way phone
// cameras write them, for tests and for trying the game by hand:
//
//   node test/exif-fixture.js out.jpg --lat 39.9542 --lon -75.1656 --taken "2026:12:22 18:00:05" --offset -05:00

import sharp from 'sharp';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const BYTE = 1;
const ASCII = 2;
const LONG = 4;
const RATIONAL = 5;

function encode(type, values) {
  if (type === ASCII) return Buffer.from(`${values}\0`, 'latin1');
  if (type === BYTE) return Buffer.from(values);
  if (type === LONG) {
    const buf = Buffer.alloc(4 * values.length);
    values.forEach((v, i) => buf.writeUInt32LE(v, i * 4));
    return buf;
  }
  // RATIONAL: each value is [numerator, denominator]
  const buf = Buffer.alloc(8 * values.length);
  values.forEach(([n, d], i) => {
    buf.writeUInt32LE(n, i * 8);
    buf.writeUInt32LE(d, i * 8 + 4);
  });
  return buf;
}

function count(type, values) {
  return type === ASCII ? String(values).length + 1 : values.length;
}

/** One IFD placed at `start` in the TIFF block, with its out-of-line values after it. */
function ifd(entries, start) {
  const sorted = [...entries].sort((a, b) => a.tag - b.tag);
  const headSize = 2 + sorted.length * 12 + 4;
  const head = Buffer.alloc(headSize);
  const data = [];
  let dataOffset = start + headSize;
  head.writeUInt16LE(sorted.length, 0);
  sorted.forEach(({ tag, type, values }, i) => {
    const bytes = encode(type, values);
    const p = 2 + i * 12;
    head.writeUInt16LE(tag, p);
    head.writeUInt16LE(type, p + 2);
    head.writeUInt32LE(count(type, values), p + 4);
    if (bytes.length <= 4) {
      bytes.copy(head, p + 8);
    } else {
      head.writeUInt32LE(dataOffset, p + 8);
      data.push(bytes);
      dataOffset += bytes.length;
      if (bytes.length % 2) {
        data.push(Buffer.alloc(1));
        dataOffset += 1;
      }
    }
  });
  return Buffer.concat([head, ...data]);
}

const dms = (deg) => {
  const abs = Math.abs(deg);
  const d = Math.floor(abs);
  const m = Math.floor((abs - d) * 60);
  const s = Math.round(((abs - d) * 60 - m) * 60 * 10000);
  return [[d, 1], [m, 1], [s, 10000]];
};

/**
 * An EXIF APP1 segment.
 *
 * @param {object} tags
 * @param {number} [tags.latitude]
 * @param {number} [tags.longitude]
 * @param {number} [tags.accuracyM] - GPSHPositioningError
 * @param {string} [tags.taken] - DateTimeOriginal, "YYYY:MM:DD HH:MM:SS"
 * @param {string} [tags.offset] - OffsetTimeOriginal, "-05:00"
 * @param {string} [tags.gpsDate] - GPSDateStamp, "YYYY:MM:DD" (UTC)
 * @param {number[]} [tags.gpsTime] - GPSTimeStamp, [h, m, s] (UTC)
 */
export function exifSegment(tags) {
  const exifEntries = [];
  if (tags.taken) exifEntries.push({ tag: 0x9003, type: ASCII, values: tags.taken });
  if (tags.offset) exifEntries.push({ tag: 0x9011, type: ASCII, values: tags.offset });

  const gpsEntries = [];
  if (tags.latitude != null) {
    gpsEntries.push(
      { tag: 0x0000, type: BYTE, values: [2, 3, 0, 0] },
      { tag: 0x0001, type: ASCII, values: tags.latitude < 0 ? 'S' : 'N' },
      { tag: 0x0002, type: RATIONAL, values: dms(tags.latitude) },
      { tag: 0x0003, type: ASCII, values: tags.longitude < 0 ? 'W' : 'E' },
      { tag: 0x0004, type: RATIONAL, values: dms(tags.longitude) }
    );
  }
  if (tags.gpsTime) gpsEntries.push({ tag: 0x0007, type: RATIONAL, values: tags.gpsTime.map((v) => [v, 1]) });
  if (tags.gpsDate) gpsEntries.push({ tag: 0x001d, type: ASCII, values: tags.gpsDate });
  if (tags.accuracyM != null) {
    gpsEntries.push({ tag: 0x001f, type: RATIONAL, values: [[Math.round(tags.accuracyM * 100), 100]] });
  }

  // IFD0 holds only the pointers to the Exif and GPS IFDs
  const ifd0Count = (exifEntries.length ? 1 : 0) + (gpsEntries.length ? 1 : 0);
  const ifd0Size = 2 + ifd0Count * 12 + 4;
  const exifStart = 8 + ifd0Size;
  const exifIfd = exifEntries.length ? ifd(exifEntries, exifStart) : Buffer.alloc(0);
  const gpsStart = exifStart + exifIfd.length;
  const gpsIfd = gpsEntries.length ? ifd(gpsEntries, gpsStart) : Buffer.alloc(0);

  const pointers = [];
  if (exifEntries.length) pointers.push({ tag: 0x8769, type: LONG, values: [exifStart] });
  if (gpsEntries.length) pointers.push({ tag: 0x8825, type: LONG, values: [gpsStart] });
  const ifd0 = ifd(pointers, 8);

  const header = Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00]);
  const tiff = Buffer.concat([header, ifd0, exifIfd, gpsIfd]);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const length = Buffer.alloc(2);
  length.writeUInt16BE(body.length + 2);
  return Buffer.concat([Buffer.from([0xff, 0xe1]), length, body]);
}

/** A real JPEG (a festive gradient, 2400x1800 by default) carrying the given EXIF tags. */
export async function makePhoto(tags = null, { width = 2400, height = 1800 } = {}) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#c41e3a"/><stop offset="1" stop-color="#228b22"/></linearGradient></defs>
    <rect width="100%" height="100%" fill="url(#g)"/>
    <rect x="${width * 0.2}" y="${height * 0.35}" width="${width * 0.6}" height="${height * 0.3}" rx="40" fill="#ffe14d"/>
    <circle cx="${width * 0.32}" cy="${height * 0.68}" r="${height * 0.06}" fill="#222"/>
    <circle cx="${width * 0.68}" cy="${height * 0.68}" r="${height * 0.06}" fill="#222"/>
  </svg>`;
  const jpeg = await sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer();
  if (!tags) return jpeg;
  // Right after the start-of-image marker, where cameras put it
  return Buffer.concat([jpeg.subarray(0, 2), exifSegment(tags), jpeg.subarray(2)]);
}

// Command line: write a photo to a file
// (the test runner also loads this file, with no output path given)
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href && process.argv[2]) {
  const [out, ...args] = process.argv.slice(2);
  const opts = {};
  for (let i = 0; i < args.length; i += 2) opts[args[i].replace(/^--/, '')] = args[i + 1];
  const tags =
    Object.keys(opts).length === 0
      ? null
      : {
          latitude: opts.lat != null ? Number(opts.lat) : undefined,
          longitude: opts.lon != null ? Number(opts.lon) : undefined,
          accuracyM: opts.accuracy != null ? Number(opts.accuracy) : undefined,
          taken: opts.taken,
          offset: opts.offset,
          gpsDate: opts.gpsDate,
          gpsTime: opts.gpsTime ? opts.gpsTime.split(':').map(Number) : undefined,
        };
  writeFileSync(out, await makePhoto(tags));
  console.log(`Wrote ${out}`);
}
