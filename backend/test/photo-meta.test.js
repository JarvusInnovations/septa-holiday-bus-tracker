import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import exifr from 'exifr';
import { readPhotoMeta, photoTime, preparePhoto, isImage } from '../lib/photo-meta.js';
import { makePhoto } from './exif-fixture.js';

const SIZES = { photoLongSidePixels: 1600, thumbnailPixels: 240 };
const near = (a, b, tolerance = 1e-5) => Math.abs(a - b) < tolerance;

test('a phone photo gives its location, accuracy and capture time', async () => {
  const photo = await makePhoto({
    latitude: 39.9542,
    longitude: -75.1656,
    accuracyM: 8.5,
    taken: '2026:12:22 18:00:05',
    offset: '-05:00',
  });
  const meta = await readPhotoMeta(photo);
  assert.ok(near(meta.latitude, 39.9542), `latitude ${meta.latitude}`);
  assert.ok(near(meta.longitude, -75.1656), `longitude ${meta.longitude}`);
  assert.equal(meta.accuracyM, 8.5);
  assert.equal(meta.takenAtMs, Date.parse('2026-12-22T18:00:05-05:00'));
});

test('southern and eastern coordinates keep their signs', async () => {
  const meta = await readPhotoMeta(await makePhoto({ latitude: -33.8568, longitude: 151.2153, taken: '2026:12:22 18:00:05' }));
  assert.ok(near(meta.latitude, -33.8568));
  assert.ok(near(meta.longitude, 151.2153));
});

test('a photo with no EXIF data gives nothing', async () => {
  assert.deepEqual(await readPhotoMeta(await makePhoto(null)), {
    latitude: null,
    longitude: null,
    accuracyM: null,
    takenAtMs: null,
  });
  // Not even a photo
  assert.deepEqual(await readPhotoMeta(Buffer.from('hello')), {
    latitude: null,
    longitude: null,
    accuracyM: null,
    takenAtMs: null,
  });
});

test('capture time: with its offset, else GPS time, else Philadelphia time', () => {
  assert.equal(
    photoTime({ DateTimeOriginal: '2026:12:22 18:00:05', OffsetTimeOriginal: '-05:00', GPSDateStamp: '2026:12:22', GPSTimeStamp: [1, 2, 3] }),
    Date.parse('2026-12-22T18:00:05-05:00')
  );
  assert.equal(
    photoTime({ DateTimeOriginal: '2026:12:22 18:00:05', GPSDateStamp: '2026:12:22', GPSTimeStamp: [23, 0, 1.5] }),
    Date.parse('2026-12-22T23:00:01Z')
  );
  assert.equal(photoTime({ DateTimeOriginal: '2026:12:22 18:00:05' }), Date.parse('2026-12-22T18:00:05-05:00'));
  assert.equal(photoTime({ DateTimeOriginal: 'garbage' }), null);
  assert.equal(photoTime({}), null);
});

test('the stored copy is resized, upright, and carries no location or time', async () => {
  const photo = await makePhoto({
    latitude: 39.9542,
    longitude: -75.1656,
    taken: '2026:12:22 18:00:05',
    offset: '-05:00',
  });
  const { full, thumb } = await preparePhoto(photo, SIZES);

  const fullInfo = await sharp(full).metadata();
  assert.equal(fullInfo.format, 'jpeg');
  assert.equal(Math.max(fullInfo.width, fullInfo.height), 1600);
  assert.equal(fullInfo.exif, undefined);
  const thumbInfo = await sharp(thumb).metadata();
  assert.deepEqual([thumbInfo.width, thumbInfo.height], [240, 240]);

  assert.equal(await exifr.gps(full).catch(() => undefined), undefined);
  assert.deepEqual(await readPhotoMeta(full), { latitude: null, longitude: null, accuracyM: null, takenAtMs: null });
});

test('a small photo is not enlarged', async () => {
  const { full } = await preparePhoto(await makePhoto(null, { width: 800, height: 600 }), SIZES);
  const { width, height } = await sharp(full).metadata();
  assert.deepEqual([width, height], [800, 600]);
});

test('only images are accepted', async () => {
  assert.equal(await isImage(await makePhoto(null, { width: 100, height: 100 })), true);
  assert.equal(await isImage(Buffer.from('<html>not a photo</html>')), false);
});
