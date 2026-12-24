---
title: Put a small photo inside a present
---

Each present starts with a stock photo, so you can try turning the pictures before making your own card. The memory shows a winter cabin, the thank-you shows hot chocolate, and the wish shows a snowy Christmas tree.

You can replace each stock photo with your own. The editor crops your photo to a square, resizes it to 128 by 128 pixels, and keeps four gray shades. Your original photo stays on your device.

Use **Edit this card**, choose a photo below a present's message, and check its small preview. Choose a shape, then press **Preview my card**. Open the present to turn the photo. Press **Share this card** to save the card and get its short link.

Preview does not upload photos. Uploaded pictures and stock pictures with changed shapes stay in the current page as draft choices until **Share this card** saves them. Reloading before sharing loses those choices. Wait for the short link before closing the page. The saved link restores the complete card, including its photos and music choice. Unchanged stock pictures come with the app and need no photo data in the card.

## Choose the photo for a present

### `giftPhoto` chooses a personal photo or the stock photo

`web/stock-photos.js` holds the three small stock photos and their credits. `giftPhoto` chooses the picture for one present:

<!-- SNIPPET: web/stock-photos.js -->
```javascript
export function giftPhoto(photos, index) {
  return photos?.[index] || STOCK_PHOTOS[index];
}
```
<!-- END SNIPPET: web/stock-photos.js -->

`index` is 0, 1, or 2. If that slot has a personal photo, the function returns it. If the slot is empty, it returns the matching stock photo. The default card therefore shows all three pictures without an upload.

The stock photos are bundled with the app. A recipient does not need to contact Unsplash to see them. The original photographs and credits are:

| Present | Photograph | Photographer |
|---|---|---|
| A memory | [Winter cabin](https://unsplash.com/photos/NAXCAsn7Ds0) | Lucas Larsson |
| A thank-you | [Hot chocolate](https://unsplash.com/photos/24GYjEtcgY0) | Nataliya Melnychuk |
| A wish | [Snowy Christmas tree](https://unsplash.com/photos/cWFcMmhnRFo) | Steven Cordes |

The small copies use the [Unsplash License](https://unsplash.com/license). The app also shows a photographer link below each stock photo. `web/COPYING.txt` keeps the credits with the published files.

### `openGift` shows the picture and its credit

The present-opening function in `web/app.js` chooses the photo before opening the dialog:

<!-- SNIPPET: web/app.js -->
```javascript
  const photo = giftPhoto(core.card.photos, i);
  const credit = STOCK_PHOTOS.find(stock => stock.data === photo.data);
  photoView.setPhoto(photo);
  $('gift-photo-credit').hidden = !credit;
  if (credit) { $('gift-photo-source').textContent = credit.artist + ' on Unsplash'; $('gift-photo-source').href = credit.url; }
```
<!-- END SNIPPET: web/app.js -->

The data comparison identifies a stock picture even when its shape has changed. `setPhoto` draws the selected image. Only the bundled stock pictures use these credits.

### `updatePhotoEditor` previews the picture you will use

The editor uses the same choice as the opened present:

<!-- SNIPPET: web/app.js -->
```javascript
function updatePhotoEditor(i) {
  const box = form.querySelector(`[data-photo-editor="${i}"]`), photo = draftPhotos[i];
  const shown = giftPhoto(draftPhotos, i);
  const canvas = box.querySelector('canvas'), select = box.querySelector('select');
  canvas.hidden = false; select.disabled = false;
  box.querySelector('button').disabled = !photo;
  box.querySelector('input').value = '';
  box.querySelector('[data-photo-status]').textContent = photo ? '128 × 128 pixels, four gray shades, 4 KiB.' : 'Stock photo shown. Choose your own photo to replace it.';
  select.value = shown.shape;
  paintPhoto(canvas, shown);
}
```
<!-- END SNIPPET: web/app.js -->

`paintPhoto` draws the small square preview. The shape control works for either kind of image. **Use stock photo** clears the draft's photo for that present and restores its default stock picture and shape.

The shape-change listener copies the chosen picture and its new shape into the draft:

<!-- SNIPPET: web/app.js -->
```javascript
    listen(box.querySelector('select'), 'change', event => {
      draftPhotos[i] = { data: giftPhoto(draftPhotos, i).data, shape: event.target.value };
      editorRevision++; updatePhotoEditor(i);
    });
```
<!-- END SNIPPET: web/app.js -->

Changing a stock picture's shape in the editor puts that picture and shape in the draft. **Share this card** saves them with the card. Keeping the stock choice unchanged needs no photo bytes in the saved card. In both cases, recipients see the picture you chose.

## Make the small copy

### Keep the latest shape when a photo finishes loading

Reading a photo takes time. You can choose a shape while the image is still loading. The code reads the current shape when it puts the finished image into the draft:

<!-- SNIPPET: web/app.js -->
```javascript
        const photo = await readPhoto(file);
        if (revision !== photoRevisions[i] || !$('editor-dialog').open) return;
        draftPhotos[i] = { ...photo, shape: box.querySelector('select').value };
        editorRevision++; updatePhotoEditor(i); $('editor-error').textContent = '';
```
<!-- END SNIPPET: web/app.js -->

Each file choice has a revision number. The check rejects an old result after you choose another file or reset the card. It also rejects a result if the editor is closed. Reading the shape selector after `readPhoto` finishes preserves a shape choice made during loading.

### `readPhoto` crops and converts the image

`web/photos.js` draws the centre square of the photo into a smaller canvas. A canvas is a drawing area in the browser:

<!-- SNIPPET: web/photos.js -->
```javascript
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = PHOTO_SIDE;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    ctx.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, PHOTO_SIDE, PHOTO_SIDE);
```
<!-- END SNIPPET: web/photos.js -->

`PHOTO_SIDE` is 128. The source square is centred in the original photo. The editor shows the result before sharing so the sender can check the crop.

The next loop changes colour into brightness and chooses one of four shades:

<!-- SNIPPET: web/photos.js -->
```javascript
    for (let i = 0; i < levels.length; i++) {
      const alpha = pixels[i * 4 + 3] / 255;
      const gray = pixels[i * 4] * .2126 + pixels[i * 4 + 1] * .7152 + pixels[i * 4 + 2] * .0722;
      levels[i] = Math.round((gray * alpha + 255 * (1 - alpha)) / 85);
    }
```
<!-- END SNIPPET: web/photos.js -->

The weights give green more influence than red or blue when finding brightness. `alpha` describes transparency. A transparent pixel becomes white. Dividing by 85 and rounding gives shade numbers 0, 1, 2, and 3.

The program stores each pixel's shade in two bits. A byte has eight bits, so four pixels fit in one byte:

<!-- SNIPPET: web/photo-data.js -->
```javascript
export function packPhoto(levels) {
  if (levels.length !== PHOTO_SIDE * PHOTO_SIDE) throw Error('The photo must be 128 by 128 pixels.');
  const bytes = new Uint8Array(PHOTO_BYTES);
  for (let i = 0; i < levels.length; i++) {
    if (!Number.isInteger(levels[i]) || levels[i] < 0 || levels[i] > 3) throw Error('The photo has an invalid gray shade.');
    bytes[i >> 2] |= levels[i] << (6 - (i % 4) * 2);
  }
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
```
<!-- END SNIPPET: web/photo-data.js -->

The 16,384 pixels use 4,096 bytes, or 4 KiB. `i >> 2` chooses the byte for a group of four pixels. The left shift puts each shade in its own two-bit position. The `return` line writes those bytes as 5,462 URL-safe text characters so they can sit inside a JSON file. JSON is a text format for lists and named values.

The file contains no original file name, camera or location metadata, or full-size photo. Metadata is information stored with a photograph; the small image itself may still show a place or a person.

## Turn the photo into a shape

The raised postcard gives darker pixels a little more depth:

<!-- SNIPPET: web/photos.js -->
```javascript
      const u = x / 127, v = y / 127, q = levels[y * PHOTO_SIDE + x];
      let px = (u - .5) * 1.8, py = (v - .5) * 1.8, pz = (3 - q) * .075;
```
<!-- END SNIPPET: web/photos.js -->

`px` and `py` place the pixel across and down the picture. `pz` places it nearer to or farther from the viewer. The effect is a shallow relief made from brightness. It does not recover a person's real face shape.

The bubble wraps the same pixels around a sphere:

<!-- SNIPPET: web/photos.js -->
```javascript
      if (choice.value === 'bubble') {
        const a = (u - .5) * Math.PI * 2, b = (v - .5) * Math.PI, r = .83 + (3 - q) * .018;
        px = Math.sin(a) * Math.cos(b) * r; py = Math.sin(b) * r; pz = Math.cos(a) * Math.cos(b) * r;
      }
```
<!-- END SNIPPET: web/photos.js -->

`a` goes around the sphere, `b` goes from top to bottom, and `r` is its radius. The swirl uses a winding strip instead. Every shape uses the same photo data. If a photo is already in the card's `photos` list, changing its shape adds no image data.

The drawing step sorts the transformed points by depth before painting them:

<!-- SNIPPET: web/photos.js -->
```javascript
const sorted = points.map(p => ({ x: p.x * cy + p.z * sy, y: p.y * .993 + (p.z * cy - p.x * sy) * .12,
  z: (p.z * cy - p.x * sy) * .993 - p.y * .12, q: p.q })).sort((a, b) => a.z - b.z);
for (const p of sorted) {
  const perspective = 3.6 / (3.6 - p.z), size = scale * .018 * perspective;
  ctx.fillStyle = ['#202020', '#666666', '#aaaaaa', '#ffffff'][p.q];
  ctx.fillRect(canvas.width / 2 + p.x * scale * perspective - size / 2, canvas.height / 2 + p.y * scale * perspective - size / 2, size, size);
}
```
<!-- END SNIPPET: web/photos.js -->

Dragging or using **Turn** changes the angle. The viewer sorts the points by depth and draws the nearer ones last. It draws only when a control or the available space changes. It has no automatic spin and uses the same Canvas drawing code on all three scene paths.

## Keep photos beside the Blood model

Blood stores the words and snow globe settings. The browser wrapper keeps the photos beside them, because the globe shader does not need photo bytes:

<!-- SNIPPET: web/blood.js -->
```javascript
      const { photos: nextPhotos, ...words } = card;
      const bytes = new TextEncoder().encode(JSON.stringify(words));
```
<!-- END SNIPPET: web/blood.js -->

Only `words`, the object containing the text and scene settings, crosses into Wasm. After Blood accepts the card, the wrapper saves `nextPhotos`. Reading the card joins them again. Starting a fresh card clears both parts. In Rust, a wrapper can likewise keep browser resources beside a smaller structure that crosses a Wasm boundary.

## Save the card under a short ID

`web/card-service.js` sends the complete card only when the sender presses **Share this card**:

<!-- SNIPPET: web/card-service.js -->
```javascript
export async function saveCard(value, { signal } = {}) {
  const card = validateCard(value);
  const result = await requestJSON('cards', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(card) }, signal);
  if (!CARD_ID.test(result.id)) throw Error('The card service returned an invalid link.');
  const url = new URL(location.href); url.search = ''; url.hash = 'c=' + result.id;
  return url.href;
}
```
<!-- END SNIPPET: web/card-service.js -->

`requestJSON` makes that web request. It uses its own controller for a 15-second timeout and also listens for cancellation from the page:

<!-- SNIPPET: web/card-service.js -->
```javascript
async function requestJSON(path, options, signal) {
  const controller = new AbortController(); let timedOut = false;
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) abort();
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 15000);
  try {
    const response = await fetch(new URL(path, endpoint), { ...options, credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal });
    return await responseJSON(response);
  } catch (error) {
    if (timedOut) throw Error('The card service took too long. Please try again.');
    throw error;
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
}
```
<!-- END SNIPPET: web/card-service.js -->

Cancelling stops the browser from waiting for the result. It does not delete a card the Worker has already saved.

`fetch` makes a web request. `POST` sends a new card to the Cloudflare Worker, a small server program. The Worker validates the words, settings, and exact photo format before it writes a file into R2, Cloudflare's file storage.

The Worker chooses a random ID and uses it in the file's name:

<!-- SNIPPET: worker/index.js -->
```javascript
    const id = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
    try { await env.CARDS.put('cards/' + id + '.json', record, { httpMetadata: { contentType: 'application/json' } }); }
```
<!-- END SNIPPET: worker/index.js -->

The file holds a format version, a date, and the complete card. The ID is 22 characters long. The link looks like `https://rahuldave.com/christmas2026/#c=...`, with that ID after `#c=`. It stays below 100 characters on the published site.

`loadCard` reads the ID and asks for the matching record:

<!-- SNIPPET: web/card-service.js -->
```javascript
export async function loadCard(hash, { signal } = {}) {
  const params = new URLSearchParams(hash.replace(/^#/, '')), id = params.get('c');
  if (!id || !CARD_ID.test(id) || Array.from(params).length !== 1) throw Error('The short card link is incomplete.');
  const result = await requestJSON('cards/' + id, {}, signal);
  if (result.version !== 1) throw Error('This saved card version is not supported.');
  return validateCard(result.card);
}
```
<!-- END SNIPPET: web/card-service.js -->

It accepts only the expected saved format version, then validates the returned card again. The same request helper lets the page cancel an obsolete read. Its response reader also bounds the bytes it accepts:

<!-- SNIPPET: web/card-service.js -->
```javascript
size += value.byteLength;
if (size > 32768) throw Error('The saved card is too large.');
chunks.push(value);
```
<!-- END SNIPPET: web/card-service.js -->

The reader stops above 32,768 bytes before parsing the JSON.

Opening the link loads the common GitHub Pages app. The app asks the Worker for the named card, then restores its photos and choices. A bucket is a named storage area for files. This bucket is private, and the Worker has no list operation or public write to an existing ID.

Anyone with the link can read the saved card. The app does not encrypt the card data, and the service operator can read it. Each share saves a new file, so editing a card does not alter a link already sent.

A short link needs the service and its saved file to remain available. Older links containing `#card=` still work without that service. When saving is unavailable, a card without photos can use that older format. A card with photos keeps its local draft and shows the saving error.

## Bound storage growth

Each saved record, including its format version and date, must fit within 32 KiB. A shared counter reserves one save before each R2 write. It permits at most 100 reservations per UTC day and 10,000 in total. UTC is the time zone used for those dates. A failed R2 write still consumes its reservation.

The reservation checks and increments happen in one transaction, so they succeed together:

<!-- SNIPPET: worker/index.js -->
```javascript
const error = this.storage.transactionSync(() => {
  const row = this.storage.sql.exec('SELECT day, today, total FROM quota WHERE id = 1').toArray()[0];
  const today = row?.day === day ? row.today : 0, total = row?.total || 0;
  if (total >= 10000) return 'Card storage is full. Please contact the site owner.';
  if (today >= 100) return 'Today\'s saving limit has been reached. Please try again tomorrow.';
  this.storage.sql.exec('INSERT OR REPLACE INTO quota (id, day, today, total) VALUES (1, ?, ?, ?)', day, today + 1, total + 1);
  return null;
});
```
<!-- END SNIPPET: worker/index.js -->

Cloudflare calls the counter a Durable Object. It keeps its small count in SQLite, an embedded database. The card contents stay in R2. The counter makes one decision at a time across all server locations, so concurrent reservations cannot exceed the daily cap.

The total cap bounds saved card files to 312.5 MiB. It does not cap the account's invoice, request charges, or storage used by other apps. The service also limits repeated requests. See [Cloudflare's R2 pricing](https://developers.cloudflare.com/r2/pricing/) and [spending controls](https://developers.cloudflare.com/billing/manage/spend-management/).

## Run and deploy your own service

Get the [repository](https://github.com/rahuldave/christmas2026) and run `npm ci`. For local uploads, start the Worker in a separate terminal:

```sh
npx wrangler dev --config worker/wrangler.jsonc --port 8787 --var ALLOWED_ORIGINS:http://127.0.0.1:4173
```

Build the app with the [run commands](run.md), then start it with `node tools/serve.mjs`. On localhost, the app uses the local Worker at port 8787. The command above permits the app at port 4173. If you choose another app port, change `ALLOWED_ORIGINS` to match it.

An origin is the site's address before its path, including a port when present. For this local app, it is `http://127.0.0.1:4173`.

Before deploying your own copy, change the account and bucket in `worker/wrangler.jsonc`. Set your published app's origin in the Worker's `ALLOWED_ORIGINS`, and its Worker address in `web/card-service.js`. Then run:

```sh
npx wrangler login --device
npx wrangler r2 bucket create YOUR_BUCKET_NAME
npx wrangler deploy --config worker/wrangler.jsonc
```

The bucket stays private. Do not turn on its public development address. The repository contains no login token, and the GitHub Pages build does not deploy the Worker. Deploy it with your own Wrangler login after reviewing its settings.

Run `node --test tests/photos.test.mjs tests/worker.test.mjs` for format and server tests. Run `node tools/test-photos.mjs` for the sender and recipient flow in Chromium, Firefox, and WebKit. Those tests use local R2 storage and a real local Worker runtime, then close their servers.

## Read the complete files

### web/stock-photos.js

[Download web/stock-photos.js](source/web/stock-photos.js.txt). The file contains the packed pictures, their credits, and `giftPhoto`.

### web/photo-data.js

[Download web/photo-data.js](source/web/photo-data.js.txt).

<!-- SOURCE: web/photo-data.js -->
```javascript
export const PHOTO_SIDE = 128;
export const PHOTO_BYTES = PHOTO_SIDE * PHOTO_SIDE / 4;
export const PHOTO_SHAPES = Object.freeze(['relief', 'bubble', 'swirl']);

export function packPhoto(levels) {
  if (levels.length !== PHOTO_SIDE * PHOTO_SIDE) throw Error('The photo must be 128 by 128 pixels.');
  const bytes = new Uint8Array(PHOTO_BYTES);
  for (let i = 0; i < levels.length; i++) {
    if (!Number.isInteger(levels[i]) || levels[i] < 0 || levels[i] > 3) throw Error('The photo has an invalid gray shade.');
    bytes[i >> 2] |= levels[i] << (6 - (i % 4) * 2);
  }
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function unpackPhoto(data) {
  if (typeof data !== 'string' || data.length !== 5462 || !/^[A-Za-z0-9_-]+$/.test(data)) throw Error('The photo data is invalid.');
  const raw = atob(data.replaceAll('-', '+').replaceAll('_', '/'));
  if (raw.length !== PHOTO_BYTES || !/[AQgw]$/.test(data)) throw Error('The photo data is invalid.');
  return Uint8Array.from({ length: PHOTO_SIDE * PHOTO_SIDE }, (_, i) => (raw.charCodeAt(i >> 2) >> (6 - (i % 4) * 2)) & 3);
}

export function validatePhotos(value) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length !== 3) throw Error('Use one photo for each of the three presents.');
  const photos = value.map(photo => {
    if (photo === null) return null;
    if (!photo || typeof photo !== 'object' || !PHOTO_SHAPES.includes(photo.shape)) throw Error('Choose a photo shape.');
    unpackPhoto(photo.data);
    return { data: photo.data, shape: photo.shape };
  });
  return photos.some(Boolean) ? photos : undefined;
}
```
<!-- END SOURCE: web/photo-data.js -->

### web/photos.js

[Download web/photos.js](source/web/photos.js.txt).

<!-- SOURCE: web/photos.js -->
```javascript
import { PHOTO_SIDE, packPhoto, unpackPhoto } from './photo-data.js?v=1.2.0';

export async function readPhoto(file) {
  if (file.size > 20 * 1024 * 1024) throw Error('Choose a photo smaller than 20 MB.');
  if (!file.type.startsWith('image/') || /svg/i.test(file.type)) throw Error('Choose a JPEG, PNG, WebP, or another photo your browser can open.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    try { await image.decode(); } catch { throw Error('This photo could not be read. Try a JPEG, PNG, or WebP copy.'); }
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = PHOTO_SIDE;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    ctx.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, PHOTO_SIDE, PHOTO_SIDE);
    const pixels = ctx.getImageData(0, 0, PHOTO_SIDE, PHOTO_SIDE).data;
    const levels = new Uint8Array(PHOTO_SIDE * PHOTO_SIDE);
    for (let i = 0; i < levels.length; i++) {
      const alpha = pixels[i * 4 + 3] / 255;
      const gray = pixels[i * 4] * .2126 + pixels[i * 4 + 1] * .7152 + pixels[i * 4 + 2] * .0722;
      levels[i] = Math.round((gray * alpha + 255 * (1 - alpha)) / 85);
    }
    return { data: packPhoto(levels), shape: 'relief' };
  } finally { URL.revokeObjectURL(url); }
}

export function paintPhoto(canvas, photo) {
  canvas.width = canvas.height = PHOTO_SIDE;
  const ctx = canvas.getContext('2d'), image = ctx.createImageData(PHOTO_SIDE, PHOTO_SIDE);
  const levels = unpackPhoto(photo.data);
  for (let i = 0; i < levels.length; i++) {
    image.data.fill(levels[i] * 85, i * 4, i * 4 + 3);
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
}

export function createPhotoView(root) {
  const canvas = root.querySelector('canvas'), ctx = canvas.getContext('2d');
  const turn = root.querySelector('input'), choice = root.querySelector('select');
  const events = new AbortController();
  let levels, points = [], yaw = -.24, drag = null, raf = 0;
  const on = (node, type, fn) => node.addEventListener(type, fn, { signal: events.signal });
  const request = () => { if (!raf && !root.hidden) raf = requestAnimationFrame(draw); };
  function geometry() {
    points = [];
    for (let y = 0; y < PHOTO_SIDE; y++) for (let x = 0; x < PHOTO_SIDE; x++) {
      const u = x / 127, v = y / 127, q = levels[y * PHOTO_SIDE + x];
      let px = (u - .5) * 1.8, py = (v - .5) * 1.8, pz = (3 - q) * .075;
      if (choice.value === 'bubble') {
        const a = (u - .5) * Math.PI * 2, b = (v - .5) * Math.PI, r = .83 + (3 - q) * .018;
        px = Math.sin(a) * Math.cos(b) * r; py = Math.sin(b) * r; pz = Math.cos(a) * Math.cos(b) * r;
      }
      if (choice.value === 'swirl') {
        const a = u * Math.PI * 5 + v * Math.PI, r = .24 + v * .6;
        px = Math.cos(a) * r; py = (v - .5) * 1.9; pz = Math.sin(a) * r;
      }
      points.push({ x: px, y: py, z: pz, q });
    }
    request();
  }
  function draw() {
    raf = 0;
    if (root.hidden || !levels) return;
    const box = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.max(1, Math.round(box.width * dpr)); canvas.height = Math.max(1, Math.round(box.height * dpr));
    ctx.fillStyle = '#e9e1cf'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    const scale = Math.min(canvas.width, canvas.height) * .36, sy = Math.sin(yaw), cy = Math.cos(yaw);
    const sorted = points.map(p => ({ x: p.x * cy + p.z * sy, y: p.y * .993 + (p.z * cy - p.x * sy) * .12,
      z: (p.z * cy - p.x * sy) * .993 - p.y * .12, q: p.q })).sort((a, b) => a.z - b.z);
    for (const p of sorted) {
      const perspective = 3.6 / (3.6 - p.z), size = scale * .018 * perspective;
      ctx.fillStyle = ['#202020', '#666666', '#aaaaaa', '#ffffff'][p.q];
      ctx.fillRect(canvas.width / 2 + p.x * scale * perspective - size / 2, canvas.height / 2 + p.y * scale * perspective - size / 2, size, size);
    }
    canvas.dataset.photoReady = 'true';
  }
  on(choice, 'change', geometry);
  on(turn, 'input', () => { yaw = Number(turn.value) * Math.PI / 180; request(); });
  on(canvas, 'pointerdown', e => { if (e.button !== 0 || drag) return; drag = { id: e.pointerId, x: e.clientX, yaw }; canvas.setPointerCapture(e.pointerId); });
  on(canvas, 'pointermove', e => {
    if (!drag || drag.id !== e.pointerId) return;
    yaw = drag.yaw + (e.clientX - drag.x) / 150; yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    turn.value = Math.round(yaw * 180 / Math.PI); request();
  });
  const release = e => { if (drag?.id === e.pointerId) { drag = null; if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId); } };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) on(canvas, type, release);
  const observer = new ResizeObserver(request); observer.observe(canvas);
  return {
    setPhoto(photo) {
      drag = null; root.hidden = !photo; delete canvas.dataset.photoReady;
      if (!photo) { levels = null; points = []; cancelAnimationFrame(raf); raf = 0; return; }
      levels = unpackPhoto(photo.data); choice.value = photo.shape; yaw = -.24; turn.value = '-14'; geometry();
    },
    destroy() { cancelAnimationFrame(raf); events.abort(); observer.disconnect(); levels = null; points = []; },
  };
}
```
<!-- END SOURCE: web/photos.js -->

### web/card-service.js

[Download web/card-service.js](source/web/card-service.js.txt).

<!-- SOURCE: web/card-service.js -->
```javascript
import { validateCard } from './card-codec.js?v=1.2.0';

export const SERVICE_URL = 'https://christmas2026.before-the-war-worker.workers.dev/';
export const CARD_ID = /^[A-Za-z0-9_-]{22}$/;
const local = typeof location !== 'undefined' && ['127.0.0.1', 'localhost'].includes(location.hostname);
const endpoint = local ? 'http://127.0.0.1:8787/' : SERVICE_URL;

async function responseJSON(response) {
  const reader = response.body?.getReader();
  if (!reader) throw Error('The card service returned an empty response.');
  const chunks = []; let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > 32768) throw Error('The saved card is too large.');
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  let result;
  try { result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { throw Error('The card service returned an unreadable response.'); }
  if (!response.ok) throw Error(result.error || 'The card could not be saved. Try again later.');
  return result;
}

async function requestJSON(path, options, signal) {
  const controller = new AbortController(); let timedOut = false;
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) abort();
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 15000);
  try {
    const response = await fetch(new URL(path, endpoint), { ...options, credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal });
    return await responseJSON(response);
  } catch (error) {
    if (timedOut) throw Error('The card service took too long. Please try again.');
    throw error;
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
}

export async function saveCard(value, { signal } = {}) {
  const card = validateCard(value);
  const result = await requestJSON('cards', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(card) }, signal);
  if (!CARD_ID.test(result.id)) throw Error('The card service returned an invalid link.');
  const url = new URL(location.href); url.search = ''; url.hash = 'c=' + result.id;
  return url.href;
}

export async function loadCard(hash, { signal } = {}) {
  const params = new URLSearchParams(hash.replace(/^#/, '')), id = params.get('c');
  if (!id || !CARD_ID.test(id) || Array.from(params).length !== 1) throw Error('The short card link is incomplete.');
  const result = await requestJSON('cards/' + id, {}, signal);
  if (result.version !== 1) throw Error('This saved card version is not supported.');
  return validateCard(result.card);
}
```
<!-- END SOURCE: web/card-service.js -->

### worker/index.js

[Download worker/index.js](source/worker/index.js.txt).

<!-- SOURCE: worker/index.js -->
```javascript
import { validateCard } from '../web/card-codec.js';
import { DurableObject } from 'cloudflare:workers';

const MAX_SAVED_BYTES = 32768;
const ID = /^[A-Za-z0-9_-]{22}$/;

async function readBody(request) {
  if (!request.body) throw Error('The card is empty.');
  const reader = request.body.getReader(), chunks = []; let count = 0;
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      count += value.byteLength;
      if (count > MAX_SAVED_BYTES) throw Error('The saved card must be smaller than 32 KiB.');
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  const bytes = new Uint8Array(count); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), origin = request.headers.get('Origin');
    const allowed = (env.ALLOWED_ORIGINS || 'https://rahuldave.com,https://rahuldave.github.io').split(',');
    const cors = origin && allowed.includes(origin) ? origin : null;
    const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer', Vary: 'Origin' };
    if (cors) Object.assign(headers, { 'Access-Control-Allow-Origin': cors, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' });
    const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers });
    if (origin && !cors) return json({ error: 'Open the Christmas card site to use this service.' }, 403);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (url.pathname === '/health' && request.method === 'GET') return json({ ok: true, version: '1.2.0' });
    const match = /^\/cards\/([^/]+)$/.exec(url.pathname);
    if (request.method === 'GET' && match && ID.test(match[1])) {
      if (!(await env.READ_LIMIT.limit({ key: 'reads' })).success) return json({ error: 'Too many card requests. Please try again in a minute.' }, 429);
      const object = await env.CARDS.get('cards/' + match[1] + '.json');
      if (!object) return json({ error: 'That card could not be found. Check the complete link.' }, 404);
      return new Response(await object.text(), { headers });
    }
    if (url.pathname !== '/cards' || request.method !== 'POST') return json({ error: 'Not found.' }, 404);
    if (!cors) return json({ error: 'Save cards from the Christmas card site.' }, 403);
    if (!(await env.WRITE_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') || 'local' })).success) {
      return json({ error: 'Please wait a minute before saving another card.' }, 429);
    }
    if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') return json({ error: 'Send a card as JSON.' }, 415);
    let card;
    try { card = validateCard(await readBody(request)); }
    catch (error) { return json({ error: error instanceof SyntaxError ? 'The card data is invalid.' : error.message }, 400); }
    const record = JSON.stringify({ version: 1, createdAt: new Date().toISOString(), card });
    if (new TextEncoder().encode(record).length > MAX_SAVED_BYTES) return json({ error: 'The saved card is too large.' }, 400);
    const quota = env.CARD_QUOTA.get(env.CARD_QUOTA.idFromName('christmas2026'));
    const reservation = await quota.fetch('https://quota/reserve', { method: 'POST' });
    if (!reservation.ok) return json(await reservation.json(), 429);
    const id = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
    try { await env.CARDS.put('cards/' + id + '.json', record, { httpMetadata: { contentType: 'application/json' } }); }
    catch { return json({ error: 'The card could not be saved. Please try again later.' }, 503); }
    return json({ id }, 201);
  },
};

// One small counter serializes reservations across all Cloudflare locations.
// A failed R2 write still consumes a reservation, so a failure cannot loosen the cap.
export class CardQuota extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.storage = ctx.storage;
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS quota (id INTEGER PRIMARY KEY CHECK (id = 1), day TEXT NOT NULL, today INTEGER NOT NULL, total INTEGER NOT NULL)');
  }
  async fetch() {
    const day = new Date().toISOString().slice(0, 10);
    const error = this.storage.transactionSync(() => {
      const row = this.storage.sql.exec('SELECT day, today, total FROM quota WHERE id = 1').toArray()[0];
      const today = row?.day === day ? row.today : 0, total = row?.total || 0;
      if (total >= 10000) return 'Card storage is full. Please contact the site owner.';
      if (today >= 100) return 'Today\'s saving limit has been reached. Please try again tomorrow.';
      this.storage.sql.exec('INSERT OR REPLACE INTO quota (id, day, today, total) VALUES (1, ?, ?, ?)', day, today + 1, total + 1);
      return null;
    });
    return error ? Response.json({ error }, { status: 429 }) : new Response(null, { status: 204 });
  }
}
```
<!-- END SOURCE: worker/index.js -->

### worker/wrangler.jsonc

[Download worker/wrangler.jsonc](source/worker/wrangler.jsonc.txt).

<!-- SOURCE: worker/wrangler.jsonc -->
```text
{
  "name": "christmas2026",
  "main": "index.js",
  "account_id": "43b7fd4c70ecf1d5034f0f78164e2605",
  "compatibility_date": "2026-12-01",
  "workers_dev": true,
  "preview_urls": false,
  "r2_buckets": [{ "binding": "CARDS", "bucket_name": "christmas2026-cards" }],
  "durable_objects": { "bindings": [{ "name": "CARD_QUOTA", "class_name": "CardQuota" }] },
  "migrations": [{ "tag": "v1", "new_sqlite_classes": ["CardQuota"] }],
  "ratelimits": [
    { "name": "WRITE_LIMIT", "namespace_id": "2026122401", "simple": { "limit": 5, "period": 60 } },
    { "name": "READ_LIMIT", "namespace_id": "2026122402", "simple": { "limit": 1000, "period": 60 } }
  ],
  "observability": { "enabled": false }
}
```
<!-- END SOURCE: worker/wrangler.jsonc -->
