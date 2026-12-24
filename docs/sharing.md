---
title: Put the card in a share link
---

`web/card-codec.js` stores a card after `#` in its URL. That part is called the fragment. A browser does not send the fragment in the HTTP request for the page. The app reads it after the page opens.

For example, a card link has this form:

```text
https://rahuldave.com/christmas2026/#card=1z.ENCODED_CARD
```

The link contains the messages. Anyone with the full link can read them. The text is encoded and may be compressed, but it is not encrypted. Browser history, the clipboard, and the service through which you send the link can keep copies.

## Validate the card

`validateCard` checks text types, character limits, required names, colour choices, snow amount, lights, seed, and music choice. It normalizes Unicode text and removes unknown fields by constructing a new object. A missing music choice becomes 0 for no music.

Normalization gives equivalent written characters one consistent representation. For example, an accented letter can be stored as one character or as a letter followed by an accent. The link writer uses the normalized form.

The validation limits match the Blood model. The JSON text passed into Blood also has a limit of 8,192 bytes.

## Encode the values

`compact` puts the fields into an array with a fixed order. It rounds the snow setting to two decimal places, which matches the editor's steps. JSON converts that array to text, and a UTF-8 encoder converts the text to bytes.

| Array position | Value |
|---|---|
| 0, 1 | Recipient and sender |
| 2 | Greeting |
| 3, 4, 5 | Memory, thank-you, and wish |
| 6, 7 | Palette and snow amount |
| 8 | Lights, as 0 or 1 |
| 9 | Scene seed |
| 10, when present | Music choice, 1 or 2 |

With no music, the array keeps its ten-value format. A selected tune adds an eleventh value. The decoder accepts both lengths, so existing ten-value links remain valid and silent. The link stores the music number, not the MIDI file or whether playback is running.

The encoder tries the browser's Deflate compression. It keeps the compressed form only when it saves space. Base64url then represents the bytes with characters suitable for a URL.

The prefix `1j` means version 1 with plain JSON bytes. The prefix `1z` means version 1 with compressed bytes. The complete fragment is limited to 8,000 characters.

## Read the link

`decodeCard` checks the version and encoded text before reading the card. If the bytes are compressed, `readBounded` limits the expanded output to 8,192 bytes. The limit stops a short compressed input from expanding into an arbitrarily large card.

The decoder reads UTF-8, parses JSON, expands the fixed array into named fields, and validates the result. The page then passes the card to Blood, where it is checked again.

`shareURL` keeps the website path and replaces the fragment. It removes temporary view options, such as `?view=webgl` and `?view=simple`, from the shared link.

## Keep each sent link unchanged

A link is a copy of the card's values at the time it is made. Editing your card produces another fragment. A recipient who opens the earlier link still sees the earlier card.

The link does not hold the camera angle, pause state, or opened presents. Each recipient starts with the default view and closed presents. Those choices stay inside the current Blood scene.

## Read the codec

A codec is code that encodes and decodes data. [Download card-codec.js](source/web/card-codec.js.txt).

<!-- SOURCE: web/card-codec.js -->
```javascript
export const MAX_CARD_BYTES = 8192;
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
