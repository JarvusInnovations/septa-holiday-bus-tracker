import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runPhotoCheck, isChecking } from './photoCheck.js';

const PHOTO = { name: 'bus.jpg' };
const HERE = { latitude: 39.9542, longitude: -75.1656, accuracy: 12 };
const CAUGHT = { result: 'caught', catch: { vehicleId: '3230' } };

/** A promise settled by hand, to hold a step open for as long as a test likes. */
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const ticks = async (n = 10) => {
  for (let i = 0; i < n; i += 1) await Promise.resolve();
};

/** The screens a check puts up, in order, with its steps faked. */
function harness(overrides = {}) {
  const shown = [];
  let current = true;
  const steps = {
    show: (outcome) => shown.push(outcome),
    isCurrent: () => current,
    starting: () => null,
    readPhotoLocation: async () => true,
    locationPermission: async () => 'prompt',
    browserLocation: async () => ({ position: HERE }),
    submit: async () => CAUGHT,
    ...overrides,
  };
  return {
    steps,
    shown,
    states: () => shown.map((o) => o.state),
    supersede: () => {
      current = false;
    },
  };
}

test('the checking screen goes up the moment the photo is chosen, before anything is read or sent', () => {
  const h = harness({ readPhotoLocation: () => new Promise(() => {}) });
  runPhotoCheck(PHOTO, h.steps);
  // Synchronously, in the same turn as the pick
  assert.deepEqual(h.states(), ['checking']);
});

test('a slow upload keeps the checking screen up until the result replaces it', async () => {
  const upload = deferred();
  const h = harness({ submit: () => upload.promise });
  const done = runPhotoCheck(PHOTO, h.steps);
  await ticks(50);
  assert.deepEqual(h.states(), ['checking']);
  assert.ok(isChecking(h.shown.at(-1)));
  upload.resolve(CAUGHT);
  await done;
  assert.deepEqual(h.states(), ['checking', 'done']);
  assert.equal(h.shown.at(-1).data, CAUGHT);
});

test('a choice between vehicles replaces the checking screen', async () => {
  const choose = { result: 'choose', candidates: [{ vehicleId: '3230' }, { vehicleId: '3252' }] };
  const h = harness({ submit: async () => choose });
  await runPhotoCheck(PHOTO, h.steps);
  assert.deepEqual(h.states(), ['checking', 'done']);
  assert.equal(h.shown.at(-1).data.result, 'choose');
});

test('a failed request ends the wait with an error', async () => {
  const h = harness({
    submit: async () => {
      throw new Error('The game can’t be reached right now. Try again soon.');
    },
  });
  await runPhotoCheck(PHOTO, h.steps);
  assert.deepEqual(h.states(), ['checking', 'error']);
  assert.match(h.shown.at(-1).message, /can.t be reached/);
});

test('a request that times out ends the wait with an error', async () => {
  const h = harness({
    submit: async () => {
      throw new DOMException('signal timed out', 'TimeoutError');
    },
  });
  await runPhotoCheck(PHOTO, h.steps);
  assert.deepEqual(h.states(), ['checking', 'error']);
});

test('an error with no message still ends the wait', async () => {
  const h = harness({
    submit: async () => {
      throw new Error('');
    },
  });
  await runPhotoCheck(PHOTO, h.steps);
  assert.deepEqual(h.shown.at(-1), { state: 'error', message: 'Something went wrong. Try again.' });
});

test('a player that could not be created ends the wait with an error', async () => {
  const h = harness({ starting: () => Promise.reject(new Error("Couldn't start. Try again.")) });
  await runPhotoCheck(PHOTO, h.steps);
  assert.deepEqual(h.states(), ['checking', 'error']);
});

test('the check waits for the player to be created, still on the checking screen', async () => {
  const start = deferred();
  let sent = false;
  const h = harness({
    starting: () => start.promise,
    submit: async () => {
      sent = true;
      return CAUGHT;
    },
  });
  const done = runPhotoCheck(PHOTO, h.steps);
  await ticks(20);
  assert.equal(sent, false);
  assert.deepEqual(h.states(), ['checking']);
  start.resolve();
  await done;
  assert.deepEqual(h.states(), ['checking', 'done']);
});

test('a photo without a location: the location screen while the browser asks, then checking again until the result', async () => {
  const reading = deferred();
  const upload = deferred();
  const h = harness({
    readPhotoLocation: async () => false,
    browserLocation: () => reading.promise,
    submit: () => upload.promise,
  });
  const done = runPhotoCheck(PHOTO, h.steps);
  await ticks(20);
  assert.deepEqual(h.states(), ['checking', 'locating']);
  reading.resolve({ position: HERE });
  await ticks(20);
  assert.deepEqual(h.states(), ['checking', 'locating', 'checking']);
  upload.resolve(CAUGHT);
  await done;
  assert.deepEqual(h.states(), ['checking', 'locating', 'checking', 'done']);
});

test('location already allowed: read quietly, and the checking screen stays up throughout', async () => {
  const h = harness({ readPhotoLocation: async () => false, locationPermission: async () => 'granted' });
  await runPhotoCheck(PHOTO, h.steps);
  assert.deepEqual(h.states(), ['checking', 'checking', 'done']);
});

test('no location to be had ends the wait with the location problem', async () => {
  const h = harness({ readPhotoLocation: async () => false, browserLocation: async () => ({ failure: 'denied' }) });
  await runPhotoCheck(PHOTO, h.steps);
  assert.deepEqual(h.states(), ['checking', 'locating', 'location_failed']);
  assert.equal(h.shown.at(-1).reason, 'denied');
});

test('when the server finds no location in the photo, the phone is asked and the wait goes on', async () => {
  const sent = [];
  const h = harness({
    submit: async (photo, position) => {
      sent.push(position);
      return position ? CAUGHT : { result: 'no_location' };
    },
  });
  await runPhotoCheck(PHOTO, h.steps);
  assert.deepEqual(sent, [null, HERE]);
  assert.deepEqual(h.states(), ['checking', 'locating', 'checking', 'done']);
});

test('a check that another has replaced puts nothing more on screen', async () => {
  const upload = deferred();
  const h = harness({ submit: () => upload.promise });
  const done = runPhotoCheck(PHOTO, h.steps);
  await ticks(20);
  h.supersede();
  upload.resolve(CAUGHT);
  await done;
  assert.deepEqual(h.states(), ['checking']);
  // Nor an error from it
  const failing = harness({
    submit: async () => {
      throw new Error('late');
    },
  });
  failing.supersede();
  await runPhotoCheck(PHOTO, failing.steps);
  assert.deepEqual(failing.states(), ['checking']);
});

test('every check that is not replaced ends on something other than the checking screen', async () => {
  const fail = async () => {
    throw new Error('x');
  };
  const cases = [
    {},
    { submit: fail },
    { starting: () => Promise.reject(new Error('x')) },
    { readPhotoLocation: async () => false },
    { readPhotoLocation: async () => false, locationPermission: async () => 'granted' },
    { readPhotoLocation: async () => false, browserLocation: async () => ({ failure: 'timeout' }) },
    { submit: async () => ({ result: 'no_location' }) },
    { submit: async () => ({ result: 'none', nearest: null }) },
    { readPhotoLocation: fail },
    { locationPermission: fail, readPhotoLocation: async () => false },
  ];
  for (const [i, overrides] of cases.entries()) {
    const h = harness(overrides);
    await runPhotoCheck(PHOTO, h.steps);
    assert.equal(h.states()[0], 'checking', `case ${i}`);
    assert.ok(!isChecking(h.shown.at(-1)), `case ${i} ended on ${h.states().join(' > ')}`);
  }
});

test('only the checking screen counts as checking', () => {
  assert.equal(isChecking({ state: 'checking' }), true);
  for (const state of ['locating', 'done', 'error', 'location_failed']) assert.equal(isChecking({ state }), false);
  assert.equal(isChecking(null), false);
});
