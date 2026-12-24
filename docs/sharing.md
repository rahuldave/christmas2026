---
title: Share a card with a link
---

New shares send a card to a Cloudflare Worker, the small server program that saves it in R2, Cloudflare's file storage. The short link carries a random card ID after `#c=`. The [photo and short-link chapter](photos.md#save-the-card-under-a-short-id) follows that request and the private saved file.

Anyone with the complete link can read its messages and photos. The app does not encrypt the card data, and the service operator can read saved cards. Browser history, a clipboard, or a messaging service may also keep copies.

Older cards store their words and choices after `#card=` in the URL. That part is called the fragment. `web/card-codec.js` still reads those links. If a card has no entries in its `photos` list and cannot use the saving service, it writes that format too. The rest of this chapter explains the format and the validation shared by both kinds of link.

A browser does not send a fragment in its initial request for the page. For a short link, the app then sends the ID to the Worker to retrieve the saved card. For an older link, it reads the words directly from the fragment.

Unchanged stock photos come with the app and need no entries in a card's `photos` list. Uploading a picture or changing a stock picture's shape creates an entry in that list. Those entries need the saving service and are not put into the older link format.

## Validate the card

The browser checks text before encoding it:

<!-- SNIPPET: web/card-codec.js -->
```javascript
export function validateCard(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('The card has an invalid format.');
  const card = {};
  for (const [key, limit] of Object.entries(TEXT_LIMITS)) {
    if (typeof value[key] !== 'string') throw Error(`The card is missing ${key}.`);
    const text = value[key].normalize('NFC');
    if (Array.from(text).length > limit) throw Error(`Keep ${key} to ${limit} characters.`);
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)) throw Error('The card contains an unsupported text character.');
    card[key] = text;
  }
  if (!card.recipient.trim() || !card.sender.trim()) throw Error('Add a name for the recipient and sender.');
```
<!-- END SNIPPET: web/card-codec.js -->

The result is a new `card` object. Each named field must contain text, fit its limit, and avoid unsupported control characters. NFC normalization puts equivalent Unicode spellings into a common form, such as two ways to write an accented letter.

The number checks follow:

<!-- SNIPPET: web/card-codec.js -->
```javascript
  if (!Number.isInteger(value.palette) || value.palette < 0 || value.palette > 2) throw Error('Choose one of the three colour themes.');
  if (!Number.isFinite(value.snow) || value.snow < 0 || value.snow > 1) throw Error('The snowfall setting is invalid.');
  if (typeof value.lights !== 'boolean') throw Error('The lights setting is invalid.');
  if (!Number.isInteger(value.seed) || value.seed < 0 || value.seed > 65535) throw Error('The scene seed is invalid.');
  const music = value.music === undefined ? 0 : value.music;
  if (!Number.isInteger(music) || music < 0 || music > 2) throw Error('Choose one of the Christmas tunes, or no music.');
  Object.assign(card, { music, palette: value.palette, snow: value.snow, lights: value.lights, seed: value.seed });
  const photos = validatePhotos(value.photos);
  if (photos) card.photos = photos;
  return card;
```
<!-- END SNIPPET: web/card-codec.js -->

`palette`, `seed`, and `music` must be whole numbers within their ranges. `snow` must be finite and between zero and one. `lights` must be `true` or `false`, so the number 1 is not accepted in the named card object.

A missing music field means silence. This preserves older cards created before music was added. Blood repeats its own [card checks](model.md#check-input-before-storing-it) after the wrapper copies a card into the compiled browser program.

## Encode the values

`compact` replaces the named object with a shorter ordered list:

<!-- SNIPPET: web/card-codec.js -->
```javascript
function compact(card) {
  const values = [card.recipient, card.sender, card.greeting, card.memory, card.thanks, card.wish,
    card.palette, Math.round(card.snow * 100) / 100, card.lights ? 1 : 0, card.seed];
  if (card.music) values.push(card.music);
  return values;
}
```
<!-- END SNIPPET: web/card-codec.js -->

Positions 0 through 5 hold the six text fields. Positions 6 through 9 hold theme, snow, lights, and seed. Music adds an eleventh value only when a tune is selected. Snow is rounded to two decimal places, matching the editor's whole-percent slider.

JSON is a text format for lists and named values. The list becomes JSON text, then UTF-8 bytes that represent that text:

<!-- SNIPPET: web/card-codec.js -->
```javascript
export async function encodeCard(value, { compress = true } = {}) {
  const card = validateCard(value);
  if (card.photos) throw Error('Use Share this card to save your photos and get a short link.');
  const raw = new TextEncoder().encode(JSON.stringify(compact(card)));
  if (raw.length > MAX_CARD_BYTES) throw Error('The card is too large.');
  let bytes = raw;
  let kind = 'j';
  if (compress && typeof CompressionStream !== 'undefined') {
    const packed = await readBounded(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate')), MAX_CARD_BYTES);
    if (packed.length + 8 < raw.length) { bytes = packed; kind = 'z'; }
```
<!-- END SNIPPET: web/card-codec.js -->

`1j` will mean plain JSON bytes. If the browser can compress them and save enough space, `kind` becomes `z` for a compression method called Deflate.

The bytes are written with base64url:

<!-- SNIPPET: web/card-codec.js -->
```javascript
function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
```
<!-- END SNIPPET: web/card-codec.js -->

Base64url represents bytes using characters that fit safely in this part of a link. Replacing plus and slash, and removing trailing equals signs, gives that URL-friendly form. Anyone with the link can reverse that spelling to read the card.

The final fragment includes its format version:

<!-- SNIPPET: web/card-codec.js -->
```javascript
  const hash = `#card=1${kind}.${base64url(bytes)}`;
  if (hash.length > MAX_HASH_CHARS) throw Error('The link is too long. Shorten a message and try again.');
  return hash;
```
<!-- END SNIPPET: web/card-codec.js -->

A fragment begins with `#card=1j.` or `#card=1z.`. Version 1 tells the reader which format to expect. The complete fragment cannot exceed 8000 characters, and the raw card cannot exceed 8192 bytes.

## Read the link

The reader first checks the fragment length, token, and version:

<!-- SNIPPET: web/card-codec.js -->
```javascript
export async function decodeCard(hash) {
  if (!hash || hash === '#') return null;
  if (hash.length > MAX_HASH_CHARS) throw Error('The card link is too long.');
  const token = new URLSearchParams(hash.replace(/^#/, '')).get('card');
  if (!token) throw Error('The card link is incomplete.');
  const match = /^(1[jz])\.(.+)$/.exec(token);
  if (!match || !['1j', '1z'].includes(match[1])) throw Error('This version of the card link is not supported.');
  let bytes = unbase64url(match[2]);
```
<!-- END SNIPPET: web/card-codec.js -->

An empty fragment means a new card. Other incomplete or unsupported fragments produce a readable error.

A compressed link is expanded through a reader with a size limit:

<!-- SNIPPET: web/card-codec.js -->
```javascript
  if (match[1] === '1z') {
    if (typeof DecompressionStream === 'undefined') throw Error('Update your browser to read this compressed card.');
    bytes = await readBounded(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')), MAX_CARD_BYTES);
  }
  if (bytes.length > MAX_CARD_BYTES) throw Error('The card is too large.');
  return expand(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
```
<!-- END SNIPPET: web/card-codec.js -->

The reader counts bytes while they arrive:

<!-- SNIPPET: web/card-codec.js -->
```javascript
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) throw Error('The card is too large.');
      parts.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); }
```
<!-- END SNIPPET: web/card-codec.js -->

Counting bytes stops a small compressed input from expanding without limit. Both plain and expanded cards must fit the 8192-byte limit before JSON is decoded.

`expand` restores the named fields and validates them:

<!-- SNIPPET: web/card-codec.js -->
```javascript
function expand(a) {
  if (!Array.isArray(a) || ![10, 11].includes(a.length) || (a[8] !== 0 && a[8] !== 1)) throw Error('The card has an invalid format.');
  return validateCard({ recipient: a[0], sender: a[1], greeting: a[2], memory: a[3], thanks: a[4], wish: a[5],
    palette: a[6], snow: a[7], lights: a[8] === 1, seed: a[9], music: a.length === 11 ? a[10] : 0 });
}
```
<!-- END SNIPPET: web/card-codec.js -->

The old ten-value format still works and gets music zero. The eleven-value format reads its last value as the tune choice. Neither the MIDI bytes nor the current playing state goes into the link.

## Keep each sent link unchanged

`shareURL` keeps the website address and replaces the fragment:

<!-- SNIPPET: web/card-codec.js -->
```javascript
export async function shareURL(card, base = location.href) {
  const url = new URL(base);
  url.search = '';
  url.hash = await encodeCard(card);
  return url.href;
}
```
<!-- END SNIPPET: web/card-codec.js -->

It clears local query options such as `?view=simple` so the recipient gets the normal choice of drawing method. The GitHub Pages path, `/christmas2026/`, remains part of the address.

**Make your own** clears the card from the current address and starts with defaults. It does not change a link already sent. To revise the open card, use **Edit this card** in the footer. The [page chapter](page.md#start-your-own-card) shows the code for those actions.

A sent link identifies a copy of the card at that moment. A short link names the saved file; the older format contains the words and choices itself. Editing the card makes a different link. It cannot change one already sent. Camera angles, pause, and opened presents stay local and are not sent.

Try saving two different wishes. Open both copied links. Each should still show its own wish, while both recipients begin with unopened presents and music stopped.

## Read the complete files

The excerpts above come from these files. Each listing below is the whole file used by the build. You can also download it as plain text.

### web/card-codec.js

[Download web/card-codec.js](source/web/card-codec.js.txt).

<!-- SOURCE: web/card-codec.js -->
```javascript
import { validatePhotos } from './photo-data.js?v=1.2.4';

export const MAX_CARD_BYTES = 8192;
export const MAX_SAVED_CARD_BYTES = 1179648;
export const MAX_HASH_CHARS = 8000;
export const TEXT_LIMITS = Object.freeze({ recipient: 64, sender: 64, greeting: 280, memory: 240, thanks: 240, wish: 240 });

export function validateCard(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('The card has an invalid format.');
  const card = {};
  for (const [key, limit] of Object.entries(TEXT_LIMITS)) {
    if (typeof value[key] !== 'string') throw Error(`The card is missing ${key}.`);
    const text = value[key].normalize('NFC');
    if (Array.from(text).length > limit) throw Error(`Keep ${key} to ${limit} characters.`);
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)) throw Error('The card contains an unsupported text character.');
    card[key] = text;
  }
  if (!card.recipient.trim() || !card.sender.trim()) throw Error('Add a name for the recipient and sender.');
  if (!Number.isInteger(value.palette) || value.palette < 0 || value.palette > 2) throw Error('Choose one of the three colour themes.');
  if (!Number.isFinite(value.snow) || value.snow < 0 || value.snow > 1) throw Error('The snowfall setting is invalid.');
  if (typeof value.lights !== 'boolean') throw Error('The lights setting is invalid.');
  if (!Number.isInteger(value.seed) || value.seed < 0 || value.seed > 65535) throw Error('The scene seed is invalid.');
  const music = value.music === undefined ? 0 : value.music;
  if (!Number.isInteger(music) || music < 0 || music > 2) throw Error('Choose one of the Christmas tunes, or no music.');
  Object.assign(card, { music, palette: value.palette, snow: value.snow, lights: value.lights, seed: value.seed });
  const photos = validatePhotos(value.photos);
  if (photos) card.photos = photos;
  return card;
}

function compact(card) {
  const values = [card.recipient, card.sender, card.greeting, card.memory, card.thanks, card.wish,
    card.palette, Math.round(card.snow * 100) / 100, card.lights ? 1 : 0, card.seed];
  if (card.music) values.push(card.music);
  return values;
}
function expand(a) {
  if (!Array.isArray(a) || ![10, 11].includes(a.length) || (a[8] !== 0 && a[8] !== 1)) throw Error('The card has an invalid format.');
  return validateCard({ recipient: a[0], sender: a[1], greeting: a[2], memory: a[3], thanks: a[4], wish: a[5],
    palette: a[6], snow: a[7], lights: a[8] === 1, seed: a[9], music: a.length === 11 ? a[10] : 0 });
}
function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
function unbase64url(text) {
  if (!/^[A-Za-z0-9_-]+$/.test(text) || text.length % 4 === 1) throw Error('The card link is incomplete.');
  return Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
}
async function readBounded(stream, max) {
  const reader = stream.getReader();
  const parts = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) throw Error('The card is too large.');
      parts.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  const result = new Uint8Array(size);
  let at = 0;
  for (const part of parts) { result.set(part, at); at += part.length; }
  return result;
}

export async function encodeCard(value, { compress = true } = {}) {
  const card = validateCard(value);
  if (card.photos) throw Error('Use Share this card to save your photos and get a short link.');
  const raw = new TextEncoder().encode(JSON.stringify(compact(card)));
  if (raw.length > MAX_CARD_BYTES) throw Error('The card is too large.');
  let bytes = raw;
  let kind = 'j';
  if (compress && typeof CompressionStream !== 'undefined') {
    const packed = await readBounded(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate')), MAX_CARD_BYTES);
    if (packed.length + 8 < raw.length) { bytes = packed; kind = 'z'; }
  }
  const hash = `#card=1${kind}.${base64url(bytes)}`;
  if (hash.length > MAX_HASH_CHARS) throw Error('The link is too long. Shorten a message and try again.');
  return hash;
}

export async function decodeCard(hash) {
  if (!hash || hash === '#') return null;
  if (hash.length > MAX_HASH_CHARS) throw Error('The card link is too long.');
  const token = new URLSearchParams(hash.replace(/^#/, '')).get('card');
  if (!token) throw Error('The card link is incomplete.');
  const match = /^(1[jz])\.(.+)$/.exec(token);
  if (!match || !['1j', '1z'].includes(match[1])) throw Error('This version of the card link is not supported.');
  let bytes = unbase64url(match[2]);
  if (match[1] === '1z') {
    if (typeof DecompressionStream === 'undefined') throw Error('Update your browser to read this compressed card.');
    bytes = await readBounded(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')), MAX_CARD_BYTES);
  }
  if (bytes.length > MAX_CARD_BYTES) throw Error('The card is too large.');
  return expand(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
}

export async function shareURL(card, base = location.href) {
  const url = new URL(base);
  url.search = '';
  url.hash = await encodeCard(card);
  return url.href;
}
```
<!-- END SOURCE: web/card-codec.js -->
