import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newToken, hashToken, tokenFromHeader, normalizeEmail } from '../lib/players.js';
import { RateLimiter } from '../lib/rate-limit.js';

test('tokens are random and only their hash is kept', () => {
  const a = newToken();
  const b = newToken();
  assert.notEqual(a, b);
  assert.ok(a.length >= 40);
  assert.equal(hashToken(a), hashToken(a));
  assert.notEqual(hashToken(a), a);
  assert.equal(tokenFromHeader(`Bearer ${a}`), a);
  assert.equal(tokenFromHeader(a), null);
  assert.equal(tokenFromHeader('Bearer short'), null);
  assert.equal(tokenFromHeader(undefined), null);
});

test('email addresses are checked for their form and tidied', () => {
  assert.equal(normalizeEmail('  Rider@Example.COM '), 'rider@example.com');
  assert.equal(normalizeEmail('first.last+festibus@mail.example.org'), 'first.last+festibus@mail.example.org');
  for (const bad of ['', 'rider', 'rider@', '@example.com', 'rider@example', 'a b@example.com', 'rider@exa_mple.com', null, 42]) {
    assert.equal(normalizeEmail(bad), null, String(bad));
  }
  assert.equal(normalizeEmail(`${'a'.repeat(250)}@example.com`), null);
});

test('the rate limiter allows a number of requests per key per window', () => {
  const limiter = new RateLimiter(60000);
  const t = 1000000;
  assert.equal(limiter.hit('a', 2, t), true);
  assert.equal(limiter.hit('a', 2, t + 1), true);
  assert.equal(limiter.hit('a', 2, t + 2), false);
  assert.equal(limiter.hit('b', 2, t + 2), true);
  assert.equal(limiter.retryAfterSeconds('a', t + 30000), 30);
  assert.equal(limiter.hit('a', 2, t + 60000), true);
});
