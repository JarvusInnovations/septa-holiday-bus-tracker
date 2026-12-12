// Players in Festibus Spotter have no account: the browser holds a random
// secret token, and the server keeps only its hash.

import { randomBytes, createHash } from 'node:crypto';

export function newToken() {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

/** The token from an "Authorization: Bearer ..." header, or null. */
export function tokenFromHeader(header) {
  const match = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(String(header ?? '').trim());
  return match ? match[1] : null;
}

/**
 * A cleaned-up email address, or null if it doesn't look like one. This only
 * checks the form; version 1 never sends mail to it.
 */
export function normalizeEmail(raw) {
  if (typeof raw !== 'string') return null;
  const email = raw.trim().toLowerCase();
  if (email.length > 254) return null;
  return /^[^\s@<>()[\]\\,;:"]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$/.test(email)
    ? email
    : null;
}
