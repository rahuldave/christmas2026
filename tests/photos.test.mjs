import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { packPhoto, unpackPhoto, validatePhotos, PHOTO_BYTES } from '../web/photo-data.js';
import { validateCard, encodeCard } from '../web/card-codec.js';
import { openBlood } from '../web/blood.js';
import { STOCK_PHOTOS, giftPhoto } from '../web/stock-photos.js';

const levels = Uint8Array.from({ length: 128 * 128 }, (_, i) => i % 4);
const photo = { data: packPhoto(levels), shape: 'relief' };

test('three licensed stock photos fill empty presents and personal photos take priority', () => {
  assert.equal(STOCK_PHOTOS.length, 3);
  assert.equal(new Set(STOCK_PHOTOS.map(photo => photo.data)).size, 3);
  STOCK_PHOTOS.forEach((stock, i) => {
    assert.equal(unpackPhoto(stock.data).length, 16384);
    assert.ok(Object.isFrozen(stock));
    assert.match(stock.url, /^https:\/\/unsplash\.com\/photos\//);
    assert.ok(stock.artist && stock.title);
    assert.equal(giftPhoto(undefined, i), stock);
    assert.equal(giftPhoto([null, null, null], i), stock);
  });
  assert.equal(giftPhoto([photo, null, null], 0), photo);
  assert.equal(giftPhoto([photo, null, null], 1), STOCK_PHOTOS[1]);
});

test('128 by 128 photos use exactly two bits per pixel and round trip', () => {
  assert.equal(PHOTO_BYTES, 4096);
  assert.equal(photo.data.length, 5462);
  assert.deepEqual(unpackPhoto(photo.data), levels);
  assert.throws(() => packPhoto(new Uint8Array(128)), /128/);
  assert.throws(() => packPhoto(new Uint8Array(16384).fill(4)), /shade/);
});
test('photo validation rejects partial, noncanonical, oversized, and unknown data', () => {
  for (const data of ['', photo.data + 'A', photo.data.slice(1), photo.data.slice(0, -1) + 'B', photo.data.replace(/./, '!')]) {
    assert.throws(() => validatePhotos([{ data, shape: 'relief' }, null, null]));
  }
  assert.throws(() => validatePhotos([photo]), /three/);
  assert.throws(() => validatePhotos([{ ...photo, shape: 'script' }, null, null]), /shape/);
  assert.equal(validatePhotos([null, null, null]), undefined);
});
test('Wasm keeps the words while its browser wrapper retains and resets photos', async () => {
  const core = await openBlood({ bytes: readFileSync(new URL('../web/app.wasm', import.meta.url)) });
  try {
    const original = core.card;
    const withPhoto = validateCard({ ...original, photos: [photo, null, { ...photo, shape: 'bubble' }] });
    core.setCard(withPhoto);
    assert.deepEqual(core.card, withPhoto);
    core.card.photos[0].shape = 'swirl';
    assert.equal(core.card.photos[0].shape, 'relief');
    await assert.rejects(encodeCard(withPhoto), /short link/);
    core.newCard();
    assert.equal(core.card.photos, undefined);
    assert.deepEqual(core.card, original);
  } finally { core.close(); }
});
