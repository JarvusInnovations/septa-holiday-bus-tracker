// Photo data for Festibus Spotter: read where and when a photo was taken from
// its EXIF data, and make the copy that is stored: turned upright, resized,
// and with all of its metadata (location included) left out.

import exifr from 'exifr';
import sharp from 'sharp';
import { zonedTimeToMs } from './time.js';

const IMAGE_FORMATS = new Set(['jpeg', 'png', 'webp', 'heif', 'avif', 'tiff', 'gif']);

function toDegrees(dms, ref) {
  if (!Array.isArray(dms) || dms.length === 0 || !dms.every(Number.isFinite)) return null;
  const [d, m = 0, s = 0] = dms;
  const value = d + m / 60 + s / 3600;
  return ref === 'S' || ref === 'W' ? -value : value;
}

/** "2026:12:22 18:00:05" -> [2026, 12, 22, 18, 0, 5] */
function dateParts(text) {
  const match = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(String(text ?? ''));
  return match ? match.slice(1).map(Number) : null;
}

/** "-05:00" -> -300 minutes */
function offsetMinutes(text) {
  const match = /^([+-])(\d{2}):?(\d{2})$/.exec(String(text ?? '').trim());
  if (!match) return null;
  return (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3]));
}

/**
 * When a photo was taken, from its raw EXIF tags. The capture time with its
 * offset when the camera wrote one; otherwise the GPS time, which is in UTC;
 * otherwise the capture time read as Philadelphia time.
 */
export function photoTime(tags) {
  const taken = dateParts(tags.DateTimeOriginal ?? tags.CreateDate);
  const offset = offsetMinutes(tags.OffsetTimeOriginal ?? tags.OffsetTime);
  if (taken && offset != null) {
    const [y, mo, d, h, mi, s] = taken;
    return Date.UTC(y, mo - 1, d, h, mi, s) - offset * 60 * 1000;
  }

  const gpsDate = /^(\d{4}):(\d{2}):(\d{2})$/.exec(String(tags.GPSDateStamp ?? ''));
  const gpsTime = tags.GPSTimeStamp;
  if (gpsDate && Array.isArray(gpsTime) && gpsTime.length === 3 && gpsTime.every(Number.isFinite)) {
    const [h, mi, s] = gpsTime;
    return Date.UTC(Number(gpsDate[1]), Number(gpsDate[2]) - 1, Number(gpsDate[3]), h, mi, Math.floor(s));
  }

  if (taken) return zonedTimeToMs(...taken);
  return null;
}

/**
 * Location, accuracy and time from a photo's raw EXIF tags. Missing parts are null.
 */
export function photoMetaFromTags(tags) {
  if (!tags) return { latitude: null, longitude: null, accuracyM: null, takenAtMs: null };
  const latitude = toDegrees(tags.GPSLatitude, tags.GPSLatitudeRef);
  const longitude = toDegrees(tags.GPSLongitude, tags.GPSLongitudeRef);
  const accuracyM = Number.isFinite(tags.GPSHPositioningError) ? tags.GPSHPositioningError : null;
  return { latitude, longitude, accuracyM, takenAtMs: photoTime(tags) };
}

/** Read a photo's location and time. Never throws: a photo with no readable data gives nulls. */
export async function readPhotoMeta(buffer) {
  let tags = null;
  try {
    tags = await exifr.parse(buffer, {
      tiff: true,
      exif: true,
      gps: true,
      ifd1: false,
      interop: false,
      xmp: false,
      icc: false,
      iptc: false,
      jfif: false,
      ihdr: false,
      reviveValues: false,
      translateValues: false,
      mergeOutput: true,
    });
  } catch {
    tags = null;
  }
  return photoMetaFromTags(tags);
}

/**
 * Whether the upload is an image we can read. Resolves to false for anything else.
 */
export async function isImage(buffer) {
  try {
    const { format } = await sharp(buffer).metadata();
    return IMAGE_FORMATS.has(format);
  } catch {
    return false;
  }
}

/**
 * The copies that are stored: the photo, upright, at most `longSide` pixels
 * on its long side, and a small square thumbnail. sharp writes no metadata
 * unless asked, so neither copy carries the photo's location or time.
 */
export async function preparePhoto(buffer, { photoLongSidePixels, thumbnailPixels }) {
  const upright = sharp(buffer, { failOn: 'error' }).rotate();
  const full = await upright
    .clone()
    .resize({ width: photoLongSidePixels, height: photoLongSidePixels, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 82 })
    .toBuffer();
  const thumb = await upright
    .clone()
    .resize({ width: thumbnailPixels, height: thumbnailPixels, fit: 'cover' })
    .jpeg({ quality: 75 })
    .toBuffer();
  return { full, thumb };
}
