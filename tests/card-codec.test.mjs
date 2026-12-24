import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeCard, decodeCard, shareURL, validateCard, MAX_HASH_CHARS } from '../web/card-codec.js';

const example = () => ({ recipient: 'Mira 🎄', sender: 'Rahul', greeting: 'Happy Christmas!\nHave a beautiful year.',
  memory: 'A walk in the snow.', thanks: 'Thank you for the warm company.', wish: 'More days together.',
  palette: 2, snow: 0.7, lights: false, seed: 26, music: 0 });

for (const compress of [false, true]) {
  test(`share link round trip, compression ${compress}`, async () => {
    const card = example();
    const hash = await encodeCard(card, { compress });
    assert.ok(hash.startsWith('#card=1'));
    assert.ok(hash.length < MAX_HASH_CHARS);
    assert.deepEqual(await decodeCard(hash), card);
  });
}
test('empty address starts a new card', async () => {
  assert.equal(await decodeCard(''), null);
  assert.equal(await decodeCard('#'), null);
});
test('version, malformed data and incomplete links are refused', async () => {
  for (const hash of ['#hello', '#card=2z.abc', '#card=1j.a', '#card=1j.!!!!', '#card=1z.aaaa']) {
    await assert.rejects(() => decodeCard(hash));
  }
  await assert.rejects(() => decodeCard('#card=' + 'a'.repeat(8001)));
});
test('a compressed card cannot expand beyond the byte limit', async () => {
  const packed = await new Response(new Blob(['x'.repeat(100000)]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
  const encoded = Buffer.from(packed).toString('base64url');
  await assert.rejects(() => decodeCard(`#card=1z.${encoded}`), /too large/);
});
test('invalid settings and overlong text are refused', () => {
  for (const change of [{ palette: 3 }, { snow: NaN }, { snow: -1 }, { lights: 1 }, { seed: 65536 }, { music: 3 }, { music: -1 }, { music: '1' },
    { sender: '' }, { recipient: 'x'.repeat(65) }, { memory: 'x'.repeat(241) }, { greeting: '\u0000' }]) {
    assert.throws(() => validateCard({ ...example(), ...change }));
  }
});
test('Unicode limits count characters and normalize text', () => {
  assert.equal(validateCard({ ...example(), recipient: '🎄'.repeat(64) }).recipient.length, 128);
  assert.equal(validateCard({ ...example(), recipient: 'e\u0301' }).recipient, 'é');
});
test('HTML-shaped messages stay literal text through the link', async () => {
  const card = { ...example(), greeting: '<img src=x onerror=alert(1)> & "quotes"' };
  assert.deepEqual(await decodeCard(await encodeCard(card)), card);
});
test('an edited card creates a different immutable link', async () => {
  const original = example();
  const first = await encodeCard(original);
  const second = await encodeCard({ ...original, wish: 'A different wish.' });
  assert.notEqual(first, second);
  assert.equal((await decodeCard(first)).wish, original.wish);
});
test('sharing removes local view options and preserves a GitHub Pages project path', async () => {
  const link = new URL(await shareURL(example(), 'https://rahuldave.com/christmas2026/?view=simple#old'));
  assert.equal(link.pathname, '/christmas2026/');
  assert.equal(link.search, '');
  assert.deepEqual(await decodeCard(link.hash), example());
});

test('music choices round trip and old ten-field card links remain silent', async () => {
  for (const music of [1, 2]) {
    const card = { ...example(), music };
    for (const compress of [false, true]) assert.deepEqual(await decodeCard(await encodeCard(card, { compress })), card);
  }
  const legacy = ['Mira', 'Rahul', 'A greeting', 'Memory', 'Thanks', 'Wish', 0, 0.55, 1, 26];
  const hash = '#card=1j.' + Buffer.from(JSON.stringify(legacy)).toString('base64url');
  assert.equal((await decodeCard(hash)).music, 0);
  const missing = example(); delete missing.music;
  assert.equal(validateCard(missing).music, 0);
});
