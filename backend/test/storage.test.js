// The storage contract: every backend behaves the same. Runs against the
// local-directory backend always, and against a real bucket only when
// GAME_TEST_BUCKET is set (with credentials in GOOGLE_APPLICATION_CREDENTIALS):
//
//   GAME_TEST_BUCKET=my-test-bucket npm test
//
// Against a bucket, everything is written under a random prefix and removed after.

import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { createStorage, getJson, putJson, putJsonIfAbsent, StorageNotConfiguredError } from '../lib/storage/index.js';

async function readAll(stream) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function contract(label, open) {
  describe(`storage contract: ${label}`, () => {
    let storage;
    let cleanup;
    // A fresh prefix per run, so a shared bucket never sees two runs collide
    const p = `contract-${randomBytes(4).toString('hex')}`;

    before(async () => {
      ({ storage, cleanup } = await open());
    });

    after(async () => {
      for (const name of await storage.list(`${p}/`)) await storage.delete(name);
      await cleanup?.();
    });

    test('get of a missing object is null', async () => {
      assert.equal(await storage.get(`${p}/nothing.json`), null);
      assert.equal(await getJson(storage, `${p}/nothing.json`), null);
    });

    test('put then get, and put replaces', async () => {
      await putJson(storage, `${p}/players/a.json`, { n: 1 });
      assert.deepEqual(await getJson(storage, `${p}/players/a.json`), { n: 1 });
      await putJson(storage, `${p}/players/a.json`, { n: 2 });
      assert.deepEqual(await getJson(storage, `${p}/players/a.json`), { n: 2 });
    });

    test('putIfAbsent writes once and never replaces', async () => {
      assert.equal(await putJsonIfAbsent(storage, `${p}/catches/k/9027-road.json`, { first: true }), true);
      assert.equal(await putJsonIfAbsent(storage, `${p}/catches/k/9027-road.json`, { first: false }), false);
      assert.deepEqual(await getJson(storage, `${p}/catches/k/9027-road.json`), { first: true });
    });

    test('of several racing create-only writes, exactly one wins', async () => {
      const results = await Promise.all(
        Array.from({ length: 6 }, (_, i) => putJsonIfAbsent(storage, `${p}/race/one.json`, { i }))
      );
      assert.equal(results.filter(Boolean).length, 1);
      const winner = results.indexOf(true);
      assert.deepEqual(await getJson(storage, `${p}/race/one.json`), { i: winner });
    });

    test('list returns names under a prefix, sorted, and only those', async () => {
      await storage.put(`${p}/list/k1/b.json`, '{}');
      await storage.put(`${p}/list/k1/a.json`, '{}');
      await storage.put(`${p}/list/k10/c.json`, '{}');
      await storage.put(`${p}/list/k2/d.json`, '{}');
      assert.deepEqual(await storage.list(`${p}/list/k1/`), [`${p}/list/k1/a.json`, `${p}/list/k1/b.json`]);
      // A prefix that is not a whole folder name still matches by prefix
      assert.deepEqual(await storage.list(`${p}/list/k1`), [
        `${p}/list/k1/a.json`,
        `${p}/list/k1/b.json`,
        `${p}/list/k10/c.json`,
      ]);
      assert.deepEqual(await storage.list(`${p}/nowhere/`), []);
    });

    test('delete removes, and deleting a missing object is fine', async () => {
      await storage.put(`${p}/gone.json`, '{}');
      await storage.delete(`${p}/gone.json`);
      assert.equal(await storage.get(`${p}/gone.json`), null);
      await storage.delete(`${p}/gone.json`);
    });

    test('replaceIf writes only over the version that was read', async () => {
      await putJson(storage, `${p}/guarded.json`, { v: 1 });
      const first = await storage.getVersioned(`${p}/guarded.json`);
      assert.deepEqual(JSON.parse(first.data), { v: 1 });
      assert.equal(await storage.replaceIf(`${p}/guarded.json`, JSON.stringify({ v: 2 }), first.generation), true);
      assert.deepEqual(await getJson(storage, `${p}/guarded.json`), { v: 2 });
      // The version read before the change is now stale
      assert.equal(await storage.replaceIf(`${p}/guarded.json`, JSON.stringify({ v: 3 }), first.generation), false);
      assert.deepEqual(await getJson(storage, `${p}/guarded.json`), { v: 2 });
      // Of two racing replaces over the same version, exactly one wins
      const second = await storage.getVersioned(`${p}/guarded.json`);
      const results = await Promise.all(
        [4, 5, 6].map((v) => storage.replaceIf(`${p}/guarded.json`, JSON.stringify({ v }), second.generation))
      );
      assert.equal(results.filter(Boolean).length, 1);
      assert.equal(await storage.getVersioned(`${p}/missing.json`), null);
      assert.equal(await storage.replaceIf(`${p}/missing.json`, '{}', second.generation), false);
    });

    test('binary objects round-trip, and can be read as a stream', async () => {
      const bytes = randomBytes(4096);
      await storage.put(`${p}/photos/k/9027-road.jpg`, bytes);
      assert.deepEqual(await storage.get(`${p}/photos/k/9027-road.jpg`), bytes);
      assert.deepEqual(await readAll(await storage.readStream(`${p}/photos/k/9027-road.jpg`)), bytes);
      assert.equal(await storage.readStream(`${p}/photos/k/missing.jpg`), null);
    });
  });
}

contract('local directory', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'festibus-storage-'));
  return { storage: await createStorage({ GAME_DATA_DIR: dir }), cleanup: () => rmSync(dir, { recursive: true, force: true }) };
});

if (process.env.GAME_TEST_BUCKET) {
  contract(`bucket ${process.env.GAME_TEST_BUCKET}`, async () => ({
    storage: await createStorage({ GAME_BUCKET: process.env.GAME_TEST_BUCKET }),
  }));
} else {
  test('storage contract: bucket', { skip: 'set GAME_TEST_BUCKET to run against a real bucket' }, () => {});
}

test('the local directory refuses names that would leave it', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'festibus-storage-'));
  const storage = await createStorage({ GAME_DATA_DIR: dir });
  await assert.rejects(storage.put('../escape.json', '{}'), /bad object name/);
  await assert.rejects(storage.get('/etc/passwd'), /bad object name/);
  await assert.rejects(storage.put('a//b.json', '{}'), /bad object name/);
  rmSync(dir, { recursive: true, force: true });
});

test('with neither GAME_BUCKET nor GAME_DATA_DIR, there is a clear error', async () => {
  await assert.rejects(createStorage({}), StorageNotConfiguredError);
  await assert.rejects(createStorage({}), /GAME_BUCKET/);
});
