import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fitPhoto, packGrayPhoto, unpackPhoto, validatePhotos, MAX_PHOTO_SIDE } from '../web/photo-data.js';
import { validateCard, encodeCard } from '../web/card-codec.js';
import { openBlood } from '../web/blood.js';
import { STOCK_PHOTOS, giftPhoto } from '../web/stock-photos.js';

const pixels = Uint8Array.from({ length: 512 * 384 }, (_, i) => i % 256);
const photo = { data: packGrayPhoto(pixels, 512, 384), width: 512, height: 384, shape: 'relief' };

test('three licensed stock photos keep their portrait shape and fill empty presents', () => {
  assert.equal(STOCK_PHOTOS.length, 3);
  assert.equal(new Set(STOCK_PHOTOS.map(photo => photo.data)).size, 3);
  STOCK_PHOTOS.forEach((stock, i) => {
    assert.deepEqual([stock.width, stock.height], [341, 512]);
    assert.equal(unpackPhoto(stock).length, stock.width * stock.height);
    assert.ok(Object.isFrozen(stock));
    assert.match(stock.url, /^https:\/\/unsplash\.com\/photos\//);
    assert.ok(stock.artist && stock.title);
    assert.equal(giftPhoto(undefined, i), stock);
    assert.equal(giftPhoto([null, null, null], i), stock);
  });
  assert.equal(giftPhoto([photo, null, null], 0), photo);
  assert.equal(giftPhoto([photo, null, null], 1), STOCK_PHOTOS[1]);
});

test('the resize fits portrait, landscape, square, and narrow photos without enlarging them', () => {
  assert.equal(MAX_PHOTO_SIDE, 512);
  for (const [input, output] of [
    [[4000, 3000], [512, 384]], [[3000, 4000], [384, 512]],
    [[4000, 4000], [512, 512]], [[6000, 2000], [512, 171]],
    [[1, 4000], [1, 512]], [[4000, 1], [512, 1]], [[80, 60], [80, 60]], [[1, 1], [1, 1]],
  ]) assert.deepEqual(Object.values(fitPhoto(...input)), output);
  for (const input of [[0, 100], [-1, 10], [1.5, 4], [NaN, 4], [4, Infinity]]) assert.throws(() => fitPhoto(...input), /size/);
});

test('one byte per pixel preserves all 256 gray shades at each supported shape', () => {
  for (const [width, height] of [[512, 384], [384, 512], [512, 512], [512, 1], [1, 512], [1, 1], [31, 23]]) {
    const pixels = Uint8Array.from({ length: width * height }, (_, i) => i % 256);
    const data = packGrayPhoto(pixels, width, height);
    assert.equal(data.length, Math.ceil(width * height * 4 / 3));
    assert.deepEqual(unpackPhoto({ data, width, height }), pixels);
  }
  assert.throws(() => packGrayPhoto([0], 512, 384), /match/);
  assert.throws(() => packGrayPhoto(Array(512 * 384).fill(256), 512, 384), /shade/);
  assert.throws(() => packGrayPhoto([NaN], 1, 1), /shade/);
});

test('photo validation bounds dimensions, requires exact pixels, and strips metadata', () => {
  for (const changed of [
    { data: '' }, { data: photo.data + 'A' }, { data: photo.data.slice(1) },
    { data: photo.data.replace(/./, '!') }, { width: 513 }, { height: 0 }, { width: 1.5 },
    { width: '512' }, { width: undefined }, { height: undefined }, { shape: 'script' },
  ]) assert.throws(() => validatePhotos([{ ...photo, ...changed }, null, null]));
  assert.throws(() => unpackPhoto({ width: 1, height: 1, data: 'AB' }), /invalid/);
  assert.throws(() => unpackPhoto({ width: 2, height: 1, data: 'AAB' }), /invalid/);
  assert.throws(() => validatePhotos([photo]), /three/);
  assert.equal(validatePhotos([null, null, null]), undefined);
  assert.deepEqual(validatePhotos([{ ...photo, filename: 'private.jpg', gps: 'private' }, null, null]), [photo, null, null]);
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
