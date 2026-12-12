import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTestRequest, testRequested, activeTest, leaveTestMode, TEST_STORAGE_KEY } from './testMode.js';

function fakeSession() {
  const data = new Map();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  };
}

test('a test request names one vehicle and where it stands', () => {
  assert.deepEqual(parseTestRequest('?spotter=test&bus=3230&at=39.97,-75.2'), {
    vehicleId: '3230',
    latitude: 39.97,
    longitude: -75.2,
  });
  assert.deepEqual(parseTestRequest('?spotter=test&bus=3230&at=%2039.97%20,%20-75.2'), {
    vehicleId: '3230',
    latitude: 39.97,
    longitude: -75.2,
  });
});

test('anything invalid is ignored as a whole', () => {
  for (const search of [
    '',
    '?spotter=preview&bus=3230&at=39.97,-75.2',
    '?spotter=test&at=39.97,-75.2',
    '?spotter=test&bus=3230',
    '?spotter=test&bus=3230&at=39.97',
    '?spotter=test&bus=3230&at=95,-75.2',
    '?spotter=test&bus=3230&at=39.97,-190',
    '?spotter=test&bus=3230&at=north,east',
    '?spotter=test&bus=32/30&at=39.97,-75.2',
    '?spotter=test&bus=3230&at=39.97,-75.2,3',
  ]) {
    assert.equal(parseTestRequest(search), null, search);
  }
});

test('the request is remembered for the visit, and leaving forgets it', () => {
  const session = fakeSession();
  const request = testRequested('?spotter=test&bus=3230&at=39.97,-75.2', session);
  assert.equal(request.vehicleId, '3230');
  assert.deepEqual(testRequested('', session), request);
  leaveTestMode(session);
  assert.equal(session.getItem(TEST_STORAGE_KEY), null);
  assert.equal(testRequested('', session), null);
});

test('only a fleet vehicle, and only when the server allows tests', () => {
  const request = { vehicleId: '3230', latitude: 39.97, longitude: -75.2 };
  const vehicles = [{ id: '3230' }, { id: '9027' }];
  assert.equal(activeTest(request, vehicles, true), request);
  assert.equal(activeTest(request, vehicles, false), null);
  assert.equal(activeTest({ ...request, vehicleId: '4627' }, vehicles, true), null);
  assert.equal(activeTest(null, vehicles, true), null);
});
