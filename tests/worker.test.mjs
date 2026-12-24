import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { workerRuntime } from '../tools/worker-runtime.mjs';
import { packPhoto } from '../web/photo-data.js';
import { openBlood } from '../web/blood.js';

test('saved cards work through the actual Worker, R2, and SQLite quota runtime', async t => {
  const worker = await workerRuntime();
  const core = await openBlood({ bytes: readFileSync(new URL('../web/app.wasm', import.meta.url)) });
  const card = { ...core.card, photos: [{ data: packPhoto(new Uint8Array(16384).fill(2)), shape: 'bubble' }, null, null] };
  core.close();
  const send = (value, headers = {}) => worker.dispatchFetch('https://card.test/cards', { method: 'POST',
    headers: { Origin: 'https://rahuldave.com', 'Content-Type': 'application/json', ...headers }, body: typeof value === 'string' ? value : JSON.stringify(value) });
  try {
    await t.test('a short ID retrieves a complete immutable card; editing creates another ID', async () => {
      const first = await send(card); assert.equal(first.status, 201);
      const { id } = await first.json(); assert.match(id, /^[A-Za-z0-9_-]{22}$/);
      assert.ok(('https://rahuldave.com/christmas2026/#c=' + id).length < 100);
      const next = await send({ ...card, greeting: 'Another Christmas', originalFilename: 'must-not-be-saved.jpg' });
      const nextID = (await next.json()).id; assert.notEqual(id, nextID);
      const loaded = await worker.dispatchFetch('https://card.test/cards/' + id, { headers: { Origin: 'https://rahuldave.com' } });
      assert.equal(loaded.headers.get('Access-Control-Allow-Origin'), 'https://rahuldave.com');
      assert.equal(loaded.headers.get('Cache-Control'), 'no-store');
      const record = await loaded.json(); assert.equal(record.version, 1); assert.deepEqual(record.card, card);
      const bucket = await worker.getR2Bucket('CARDS');
      assert.ok(!(await (await bucket.get('cards/' + nextID + '.json')).text()).includes('must-not-be-saved'));
      assert.equal((await worker.dispatchFetch('https://card.test/cards/' + 'A'.repeat(22))).status, 404);
      assert.equal((await worker.dispatchFetch('https://card.test/cards/../../')).status, 404);
    });
    await t.test('malformed, oversized, or foreign uploads never reach R2', async () => {
      const before = (await (await worker.getR2Bucket('CARDS')).list()).objects.length;
      assert.equal((await send(card, { Origin: 'https://other.test' })).status, 403);
      assert.equal((await worker.dispatchFetch('https://card.test/cards', { method: 'POST', body: JSON.stringify(card) })).status, 403);
      assert.equal((await send(card, { 'Content-Type': 'text/plain' })).status, 415);
      assert.equal((await send('{broken')).status, 400);
      assert.equal((await send(' '.repeat(32769))).status, 400);
      assert.equal((await send({ ...card, photos: [{ data: 'too short', shape: 'bubble' }, null, null] })).status, 400);
      assert.equal((await send({ ...card, greeting: 'x'.repeat(281) })).status, 400);
      assert.equal((await (await worker.getR2Bucket('CARDS')).list()).objects.length, before);
    });
    await t.test('the shared counter permits only 100 concurrent reservations per day', async () => {
      const namespace = await worker.getDurableObjectNamespace('CARD_QUOTA');
      const counter = namespace.get(namespace.idFromName('concurrent-quota-test'));
      const responses = await Promise.all(Array.from({ length: 110 }, () => counter.fetch('https://quota/reserve', { method: 'POST' })));
      assert.equal(responses.filter(r => r.status === 204).length, 100);
      assert.equal(responses.filter(r => r.status === 429).length, 10);
    });
  } finally { await worker.dispose(); }
});
