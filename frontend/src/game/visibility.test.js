import { test } from 'node:test';
import assert from 'node:assert/strict';
import { previewRequested, gameVisibility, PREVIEW_STORAGE_KEY } from './visibility.js';

function fakeSession() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) };
}

test('?spotter=preview turns preview on and is remembered for the visit', () => {
  const session = fakeSession();
  assert.equal(previewRequested('', session), false);
  assert.equal(previewRequested('?spotter=preview', session), true);
  assert.equal(session.getItem(PREVIEW_STORAGE_KEY), '1');
  // A later page in the same visit, without the parameter
  assert.equal(previewRequested('?test=false', session), true);
  // Another value does nothing
  assert.equal(previewRequested('?spotter=yes', fakeSession()), false);
});

test('without session storage the parameter still works on its own page', () => {
  const broken = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } };
  assert.equal(previewRequested('?spotter=preview', broken), true);
  assert.equal(previewRequested('', broken), false);
  assert.equal(previewRequested('?spotter=preview', null), true);
});

test('the game shows to everyone when public, to previewers when not, and never when off', () => {
  const on = (extra) => ({ status: 'running', public: false, ...extra });
  assert.equal(gameVisibility(on(), false), 'hidden');
  assert.equal(gameVisibility(on(), true), 'preview');
  assert.equal(gameVisibility(on({ public: true }), false), 'public');
  // When public the parameter does nothing
  assert.equal(gameVisibility(on({ public: true }), true), 'public');
  assert.equal(gameVisibility(on({ status: 'uploads' }), true), 'preview');
  assert.equal(gameVisibility(on({ status: 'closed', public: true }), false), 'public');
  for (const status of ['off', 'upcoming']) {
    assert.equal(gameVisibility({ status, public: true }, true), 'hidden');
  }
  assert.equal(gameVisibility(null, true), 'hidden');
});
