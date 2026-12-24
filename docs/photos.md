---
title: Put a small photo inside a present
---

Each present starts with a stock photo. The memory shows a winter cabin, the thank-you shows hot chocolate, and the wish shows a snowy Christmas tree. Open a present to try the photo shapes before making your own card.

You can replace any of the three pictures. The browser keeps the whole photo and its proportions, then shrinks its long side to at most 512 pixels. A smaller original stays at its existing pixel size. Larger originals lose pixel detail when shrunk. The saved copy has 256 gray shades and drops colour.

Use **Edit this card**, choose a photo below a present's message, and check its preview. Choose a shape, then press **Preview my card**. Open the present to turn the photo. Press **Share this card** to save the card and get its short link.

Preview does not upload photos. If you add a photo or change a stock picture's shape, the draft stays in this page until you share. Reloading before sharing loses that draft, so wait for the short link before closing the page. The saved link restores the card, its photos, and its music choice.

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

`index` is 0, 1, or 2. A photo entry in that position is used first. An empty position uses the matching stock picture. Each bundled picture is 341 by 512 pixels and needs about 227.3 KiB of encoded image text.

Unchanged stock choices need no photo bytes in a saved card. Changing a stock picture's shape copies that picture and its shape into the card. Sharing then stores those bytes, just as it does for a personal photo. **Use stock photo** removes that copy and restores the bundled picture and default shape.

Recipients load stock pictures from the app, without contacting Unsplash. The original photographs and credits are:

| Present | Photograph | Photographer |
|---|---|---|
| A memory | [Winter cabin](https://unsplash.com/photos/NAXCAsn7Ds0) | Lucas Larsson |
| A thank-you | [Hot chocolate](https://unsplash.com/photos/24GYjEtcgY0) | Nataliya Melnychuk |
| A wish | [Snowy Christmas tree](https://unsplash.com/photos/cWFcMmhnRFo) | Steven Cordes |

The small copies use the [Unsplash License](https://unsplash.com/license). The app shows a photographer link below each stock picture. `web/COPYING.txt` keeps the credits with the published files.

### `openGift` shows the picture and its credit

`openGift` in `web/app.js` chooses the photo before opening the present:

<!-- SNIPPET: web/app.js -->
```javascript
  const photo = giftPhoto(core.card.photos, i);
  const credit = STOCK_PHOTOS.find(stock => stock.data === photo.data);
  photoView.setPhoto(photo);
  $('gift-photo-credit').hidden = !credit;
  if (credit) { $('gift-photo-source').textContent = credit.artist + ' on Unsplash'; $('gift-photo-source').href = credit.url; }
```
<!-- END SNIPPET: web/app.js -->

Comparing `data` identifies a stock picture even when its shape has changed. `setPhoto` draws it. Only the bundled stock pictures use these credits.

### `updatePhotoEditor` shows proportions and saved size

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
  box.querySelector('[data-photo-status]').textContent = photo ? `${photo.width} × ${photo.height} pixels, 256 gray shades, ${(photo.data.length / 1024).toFixed(1)} KiB to save.` : 'Stock photo shown. Choose your own photo to replace it.';
  select.value = shown.shape;
  paintPhoto(canvas, shown);
}
```
<!-- END SNIPPET: web/app.js -->

`paintPhoto` sets the preview canvas to the photo's resized width and height:

<!-- SNIPPET: web/photos.js -->
```javascript
export function paintPhoto(canvas, photo) {
  canvas.width = photo.width; canvas.height = photo.height;
  const ctx = canvas.getContext('2d'), image = ctx.createImageData(photo.width, photo.height);
  const levels = unpackPhoto(photo);
  for (let i = 0; i < levels.length; i++) {
    image.data.fill(levels[i], i * 4, i * 4 + 3);
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return levels;
}
```
<!-- END SNIPPET: web/photos.js -->

Equal red, green, and blue values make gray. The last byte for each pixel sets full opacity. The stylesheet then fits that preview within a 144 by 144 pixel area:

<!-- SNIPPET: web/style.css -->
```css
.photo-editor canvas { max-width:144px; max-height:144px; width:auto; height:auto; border-radius:.25rem; }
```
<!-- END SNIPPET: web/style.css -->

The canvas keeps its own proportions; it is not stretched into a square. The status gives the stored pixel dimensions and encoded image size in KiB. A KiB is 1,024 bytes. `photo.data.length` counts the text bytes sent when the card is saved, rather than the raw pixel bytes.

The shape listener keeps the dimensions with the chosen pixels:

<!-- SNIPPET: web/app.js -->
```javascript
    listen(box.querySelector('select'), 'change', event => {
      const { data, width, height } = giftPhoto(draftPhotos, i);
      draftPhotos[i] = { data, width, height, shape: event.target.value };
      editorRevision++; updatePhotoEditor(i);
    });
```
<!-- END SNIPPET: web/app.js -->

Try a portrait and a landscape photo. Their previews should keep their different shapes. Changing the effect should leave the displayed width and height unchanged.

## Make the small copy

### `fitPhoto` keeps the whole image's proportions

`MAX_PHOTO_SIDE` sets the largest stored side. `fitPhoto` calculates the smaller dimensions:

<!-- SNIPPET: web/photo-data.js -->
```javascript
export const MAX_PHOTO_SIDE = 512;
export const PHOTO_SHAPES = Object.freeze(['relief', 'bubble', 'swirl']);

export function fitPhoto(width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) throw Error('The photo has an invalid size.');
  const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
```
<!-- END SNIPPET: web/photo-data.js -->

`Math.max(width, height)` finds the long side. The scale never exceeds 1, so the function does not enlarge a small original. It rounds each result to a whole pixel and keeps both sides at least one pixel wide.

The stored dimensions come from resizing the original:

| Original pixels | Stored pixels |
|---|---|
| 4000 by 3000 | 512 by 384 |
| 3000 by 4000 | 384 by 512 |
| 1600 by 900 | 512 by 288 |
| 4000 by 4000 | 512 by 512 |
| 80 by 60 | 80 by 60 |
| 1 by 4000 | 1 by 512 |

Whole-pixel rounding can change the ratio slightly. A very narrow photo still needs one pixel on its short side. Nothing is cropped to fill a square.

For a 4:3 or square photo, doubling both sides gives four times as many pixels. Each pixel still needs one byte. That extra detail uses four times the pixel storage, so the same space holds about a quarter as many cards.

### `readPhoto` draws the full photo into the smaller canvas

`readPhoto` asks the browser to decode the chosen file:

<!-- SNIPPET: web/photos.js -->
```javascript
export async function readPhoto(file) {
  if (file.size > 20 * 1024 * 1024) throw Error('Choose a photo smaller than 20 MB.');
  if (!file.type.startsWith('image/') || /svg/i.test(file.type)) throw Error('Choose a JPEG, PNG, WebP, or another photo your browser can open.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    try { await image.decode(); } catch { throw Error('This photo could not be read. Try a JPEG, PNG, or WebP copy.'); }
```
<!-- END SNIPPET: web/photos.js -->

The source file must fit the size limit and be an image the browser can open. A decoding error asks for a JPEG, PNG, or WebP copy.

The function then draws the entire image at the dimensions from `fitPhoto`:

<!-- SNIPPET: web/photos.js -->
```javascript
    const canvas = document.createElement('canvas');
    const { width, height } = fitPhoto(image.naturalWidth, image.naturalHeight);
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, width, height);
    const pixels = ctx.getImageData(0, 0, width, height).data;
    const levels = new Uint8Array(width * height);
```
<!-- END SNIPPET: web/photos.js -->

`drawImage(image, 0, 0, width, height)` uses the full image, without a source crop. The browser is asked for high-quality smoothing while shrinking it. The original file stays on your device.

The next loop converts colour into one of 256 brightness values:

<!-- SNIPPET: web/photos.js -->
```javascript
    for (let i = 0; i < levels.length; i++) {
      const alpha = pixels[i * 4 + 3] / 255;
      const gray = pixels[i * 4] * .2126 + pixels[i * 4 + 1] * .7152 + pixels[i * 4 + 2] * .0722;
      levels[i] = Math.round(gray * alpha + 255 * (1 - alpha));
    }
    return { data: packGrayPhoto(levels, width, height), width, height, shape: 'relief' };
  } finally { URL.revokeObjectURL(url); }
}
```
<!-- END SNIPPET: web/photos.js -->

Green has more influence on brightness than red or blue. `alpha` describes transparency. A transparent pixel becomes white, and rounding gives a value from 0 to 255. The returned object holds those pixels, their resized dimensions, and the default raised-postcard shape.

### Keep the latest shape when a photo finishes loading

You can choose a shape while the photo is loading. The code reads the current shape when it puts the finished image into the draft:

<!-- SNIPPET: web/app.js -->
```javascript
        const photo = await readPhoto(file);
        if (revision !== photoRevisions[i] || !$('editor-dialog').open) return;
        draftPhotos[i] = { ...photo, shape: box.querySelector('select').value };
        editorRevision++; updatePhotoEditor(i); $('editor-error').textContent = '';
```
<!-- END SNIPPET: web/app.js -->

Each file choice has a revision number. The check rejects an old result after you choose another file or reset the card. It also rejects a result if the editor is closed. Reading the selector after `readPhoto` finishes preserves a shape chosen during loading.

### `packGrayPhoto` stores one byte for each pixel

A byte has eight bits and can hold values from 0 to 255. `packGrayPhoto` requires exactly `width * height` valid brightness values:

<!-- SNIPPET: web/photo-data.js -->
```javascript
export function packGrayPhoto(pixels, width, height) {
  if (pixels.length !== photoPixels(width, height)) throw Error('The photo size does not match its pixels.');
  let raw = '';
  for (const value of pixels) {
    if (!Number.isInteger(value) || value < 0 || value > 255) throw Error('The photo has an invalid gray shade.');
    raw += String.fromCharCode(value);
  }
  return base64url(raw);
}
```
<!-- END SNIPPET: web/photo-data.js -->

The final line encodes the bytes as base64url text for JSON, a text format for lists and named values. Base64url uses URL-safe characters and adds about one third to the pixel byte count. The short link contains only a card ID, so it carries none of these image bytes.

| Stored photo | Raw pixel bytes | Encoded image text |
|---|---|---|
| 512 by 384, landscape 4:3 | 192 KiB | 256 KiB |
| 384 by 512, portrait 3:4 | 192 KiB | 256 KiB |
| 512 by 288, wide 16:9 | 144 KiB | 192 KiB |
| 512 by 512, square | 256 KiB | About 341.3 KiB |

The table counts one photo. The saved card also needs its words, settings, dimensions, shape names, and record information.



### `readPhotoData` checks the photo text

There is one supported photo format. It contains resized width and height, encoded pixels, and a shape. `readPhotoData` checks the dimensions and the exact text length:

<!-- SNIPPET: web/photo-data.js -->
```javascript
function readPhotoData(photo) {
  const count = photoPixels(photo.width, photo.height), data = photo.data;
  if (typeof data !== 'string' || data.length !== Math.ceil(count * 4 / 3) || !/^[A-Za-z0-9_-]+$/.test(data)) throw Error('The photo data is invalid.');
  // Unused bits in the last base64 character must be zero.
  const mask = count % 3 === 1 ? 15 : count % 3 === 2 ? 3 : 0;
  if ('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'.indexOf(data.at(-1)) & mask) throw Error('The photo data is invalid.');
  return data;
}
```
<!-- END SNIPPET: web/photo-data.js -->

`photoPixels` accepts only whole-number sides from 1 to 512. The text must use the expected characters. Base64 gives each character six bits. If the last character has unused bits, they must be zero. The mask selects those unused positions and rejects a nonzero value.

The helper returns the validated text without decoding the pixels. The browser needs the pixels as brightness numbers, so `unpackPhoto` makes that array:

<!-- SNIPPET: web/photo-data.js -->
```javascript
export function unpackPhoto(photo) {
  const raw = atob(readPhotoData(photo).replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(raw, value => value.charCodeAt(0));
}
```
<!-- END SNIPPET: web/photo-data.js -->

Each number is between 0 and 255. The server needs only the format checks, so its validator calls `readPhotoData` without making another pixel array:

<!-- SNIPPET: web/photo-data.js -->
```javascript
export function validatePhotos(value) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length !== 3) throw Error('Use one photo for each of the three presents.');
  const photos = value.map(photo => {
    if (photo === null) return null;
    if (!photo || typeof photo !== 'object' || !PHOTO_SHAPES.includes(photo.shape)) throw Error('Choose a photo shape.');
    readPhotoData(photo);
    return { data: photo.data, width: photo.width, height: photo.height, shape: photo.shape };
  });
  return photos.some(Boolean) ? photos : undefined;
}
```
<!-- END SNIPPET: web/photo-data.js -->

The validator keeps only the four supported photo fields. Its array has three positions, one per present. `null` uses that present's stock picture.

The saved copy contains no original file, filename, camera information, or location metadata. Metadata is information stored with a photograph; the picture itself may still show a person or place.


## Turn the photo into a shape

The browser bends the photo with a grid of small triangles. The grid controls the shape. A separate canvas holds the whole gray picture. The triangles draw pieces of that picture using its stored pixels.

### `setPhoto` prepares the full picture once

`createPhotoView` makes a canvas called `texture` that is kept out of the page:

<!-- SNIPPET: web/photos.js -->
```javascript
export function createPhotoView(root) {
  const canvas = root.querySelector('canvas'), ctx = canvas.getContext('2d');
  const texture = document.createElement('canvas');
  const turn = root.querySelector('input'), choice = root.querySelector('select');
  const events = new AbortController();
  let width, height, levels, vertices = [], triangles = [], yaw = -.24, drag = null, raf = 0;
  const on = (node, type, fn) => node.addEventListener(type, fn, { signal: events.signal });
  const request = () => { if (!raf && !root.hidden) raf = requestAnimationFrame(draw); };
```
<!-- END SNIPPET: web/photos.js -->

`setPhoto` paints the chosen photo onto that canvas and prepares the shape:

<!-- SNIPPET: web/photos.js -->
```javascript
    setPhoto(photo) {
      drag = null; root.hidden = !photo; delete canvas.dataset.photoReady;
      if (!photo) { levels = null; vertices = []; triangles = []; texture.width = texture.height = 1; cancelAnimationFrame(raf); raf = 0; return; }
      width = photo.width; height = photo.height; levels = paintPhoto(texture, photo);
      choice.value = photo.shape; yaw = -.24; turn.value = '-14'; geometry();
    },
    destroy() { cancelAnimationFrame(raf); events.abort(); observer.disconnect(); levels = null; vertices = []; triangles = []; texture.width = texture.height = 1; },
```
<!-- END SNIPPET: web/photos.js -->

`paintPhoto` returns the gray values while painting the full image. The viewer reuses that image when you turn it. A cleared photo hides the viewer and releases its picture and triangle data. `destroy` also removes listeners and stops pending drawing work.

### `geometry` builds a grid with the photo's proportions

The raised postcard and bubble use up to eight grid steps on each side. The swirl uses 24 columns and four rows:

<!-- SNIPPET: web/photos.js -->
```javascript
  function geometry() {
    vertices = []; triangles = [];
    const edge = Math.max(width, height), spanX = 1.8 * width / edge, spanY = 1.8 * height / edge;
    const swirl = choice.value === 'swirl';
    const columns = swirl ? 24 : Math.max(1, Math.round(8 * width / edge));
    const rows = swirl ? 4 : Math.max(1, Math.round(8 * height / edge));
    for (let y = 0; y <= rows; y++) for (let x = 0; x <= columns; x++) {
      const u = x / columns, v = y / rows;
      const q = levels[Math.round(v * (height - 1)) * width + Math.round(u * (width - 1))];
      let px = (u - .5) * spanX, py = (v - .5) * spanY, pz = (1 - q / 255) * .04;
```
<!-- END SNIPPET: web/photos.js -->

`spanX` and `spanY` keep the photo's width-to-height ratio. `columns` and `rows` divide that rectangle into small cells. A vertex is a triangle corner. `vertices` stores those corners, and `triangles` will group them.

`u` and `v` range from 0 to 1 across and down the image. `q` reads the brightness at a grid corner. The `px`, `py`, and `pz` values give that corner's left-right, up-down, and depth positions. The small depth of 0.04 raises darker areas into a gentle relief. It does not recover a person's real face shape.

The bubble bends the picture across the front part of a sphere:

<!-- SNIPPET: web/photos.js -->
```javascript
      if (choice.value === 'bubble') {
        const a = (u - .5) * 2.2 * width / edge, b = (v - .5) * 2.2 * height / edge, r = .95 + (1 - q / 255) * .018;
        px = Math.sin(a) * Math.cos(b) * r; py = Math.sin(b) * r; pz = (Math.cos(a) * Math.cos(b) - .7) * r;
      }
```
<!-- END SNIPPET: web/photos.js -->

The angles use the photo's proportions. The picture covers part of the sphere instead of wrapping all the way around it.

The swirl curls the same rectangle into a winding strip:

<!-- SNIPPET: web/photos.js -->
```javascript
      if (choice.value === 'swirl') {
        const a = (u - .5) * Math.PI * 3, r = (.35 + u * .3) * width / edge;
        px = Math.sin(a) * r; py = (v - .5) * spanY; pz = Math.cos(a) * r;
      }
      vertices.push({ x: px, y: py, z: pz, u: u * width, v: v * height });
```
<!-- END SNIPPET: web/photos.js -->

`py` keeps the vertical position, while `px` and `pz` bend the picture around the strip. The last line stores each corner's 3D position and its matching position on the full photo.

Each cell becomes two triangles:

<!-- SNIPPET: web/photos.js -->
```javascript
    for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
      const a = y * (columns + 1) + x, b = a + 1, c = a + columns + 1, d = c + 1;
      triangles.push([a, b, d], [a, d, c]);
    }
    request();
  }
```
<!-- END SNIPPET: web/photos.js -->

The raised postcard and bubble use at most 128 triangles. The swirl uses 192. Both grids use the whole stored image, up to 512 pixels along its long side. A coarser grid changes how smoothly the surface bends, while the image keeps all its stored pixels.

### `draw` turns the corners and orders the triangles

The viewer chooses a canvas size for the screen and rotates each corner:

<!-- SNIPPET: web/photos.js -->
```javascript
  function draw() {
    raf = 0;
    if (root.hidden || !levels) return;
    const box = canvas.getBoundingClientRect(), dpr = Math.min(3, Math.max(2, devicePixelRatio || 1));
    canvas.width = Math.max(1, Math.round(box.width * dpr)); canvas.height = Math.max(1, Math.round(box.height * dpr));
    ctx.fillStyle = '#e9e1cf'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'low';
    const scale = Math.min(canvas.width, canvas.height) * .36, sy = Math.sin(yaw), cy = Math.cos(yaw);
    const projected = vertices.map(p => {
      const x = p.x * cy + p.z * sy, y = p.y * .993 + (p.z * cy - p.x * sy) * .12;
      const z = (p.z * cy - p.x * sy) * .993 - p.y * .12, perspective = 3.6 / (3.6 - z);
      return { x: canvas.width / 2 + x * scale * perspective, y: canvas.height / 2 + y * scale * perspective, z, u: p.u, v: p.v };
    });
```
<!-- END SNIPPET: web/photos.js -->

`yaw` is the left-or-right turn. `sy` and `cy` are its sine and cosine. `perspective` makes a nearer corner appear slightly larger. The returned `x` and `y` are screen positions, while `u` and `v` still point to the photo.

The canvas uses between two and three drawing pixels per CSS pixel. A CSS pixel is the browser's layout unit. Shrinking the larger canvas into its visible area smooths the picture. The viewer uses a faster smoothing setting for repeated drawings; the original photo resize still uses `high`.

The triangles are ordered from farther to nearer:

<!-- SNIPPET: web/photos.js -->
```javascript
    const sorted = triangles.map(indices => indices.map(i => projected[i])).sort((a, b) =>
      (a[0].z + a[1].z + a[2].z) - (b[0].z + b[1].z + b[2].z));
    for (const triangle of sorted) drawTriangle(ctx, texture, triangle);
    canvas.dataset.photoReady = 'true';
```
<!-- END SNIPPET: web/photos.js -->

The comparison adds the three corner depths for each triangle. `drawTriangle` paints the pieces in that order.

### `drawTriangle` paints the matching photo piece

The function takes three corners with screen and photo positions. It calculates how to place that part of the photo on the canvas:

<!-- SNIPPET: web/photos.js -->
```javascript
function drawTriangle(ctx, texture, [a, b, c]) {
  const dx1 = b.x - a.x, dx2 = c.x - a.x, dy1 = b.y - a.y, dy2 = c.y - a.y;
  if (Math.abs(dx1 * dy2 - dx2 * dy1) < .005) return;
  const du1 = b.u - a.u, du2 = c.u - a.u, dv1 = b.v - a.v, dv2 = c.v - a.v;
  const determinant = du1 * dv2 - du2 * dv1;
  const xx = (dx1 * dv2 - dx2 * dv1) / determinant, xy = (dx2 * du1 - dx1 * du2) / determinant;
  const yx = (dy1 * dv2 - dy2 * dv1) / determinant, yy = (dy2 * du1 - dy1 * du2) / determinant;
```
<!-- END SNIPPET: web/photos.js -->

A triangle that covers almost no screen area is skipped. `xx`, `xy`, `yx`, and `yy` describe how to turn and stretch that piece of the image.

The function clips drawing to a triangle:

<!-- SNIPPET: web/photos.js -->
```javascript
  const centreX = (a.x + b.x + c.x) / 3, centreY = (a.y + b.y + c.y) / 3;
  ctx.save(); ctx.beginPath();
  for (const [i, p] of [a, b, c].entries()) {
    const distance = Math.max(1, Math.hypot(p.x - centreX, p.y - centreY));
    const x = p.x + (p.x - centreX) / distance * 1.8, y = p.y + (p.y - centreY) / distance * 1.8;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath(); ctx.clip();
```
<!-- END SNIPPET: web/photos.js -->

Each corner moves outward by 1.8 drawing pixels. That small overlap prevents thin unpainted lines between neighbouring pieces.

The remaining commands place the photo, draw it, and restore the previous drawing settings:

<!-- SNIPPET: web/photos.js -->
```javascript
  ctx.setTransform(xx, yx, xy, yy, a.x - xx * a.u - xy * a.v, a.y - yx * a.u - yy * a.v);
  ctx.drawImage(texture, 0, 0);
  ctx.restore();
}
```
<!-- END SNIPPET: web/photos.js -->

`clip` lets only the triangle's piece of the image show. Restoring the settings removes that clip and transformation before the next piece.

### Give the photo more room

The drawing area is 300 CSS pixels tall on a larger screen. At page widths up to 440 CSS pixels, it uses 33% of the visible page height, with a minimum of 220 and a maximum of 280 CSS pixels:

<!-- SNIPPET: web/style.css -->
```css
.gift-photo canvas { display:block; width:100%; height:300px; border-radius:.6rem; touch-action:pan-y; cursor:grab; }
```
<!-- END SNIPPET: web/style.css -->

<!-- SNIPPET: web/style.css -->
```css
@media (max-width:440px) { .gift-photo canvas { height:clamp(220px, 33dvh, 280px); } .photo-editor-actions button { width:100%; } }
```
<!-- END SNIPPET: web/style.css -->

The scale of 0.36 leaves room for the shape as it turns. A front-facing raised postcard has a long side of about 180 CSS pixels on a tall phone and 195 on a desktop. Short phone screens show a smaller picture.

A drawing area 210 CSS pixels tall would give a long side of about 135 CSS pixels at the same scale. The long side on a tall phone is about one third larger. The stored image still has at most 512 pixels on its long side, so the larger view adds no image bytes to a saved card.

These controls change the current view:

<!-- SNIPPET: web/photos.js -->
```javascript
  on(choice, 'change', geometry);
  on(turn, 'input', () => { yaw = Number(turn.value) * Math.PI / 180; request(); });
```
<!-- END SNIPPET: web/photos.js -->

Dragging or using **Turn** changes the angle. Choose the starting shape in the editor if you want to save it with the card. The viewer draws only after a control or available space changes. It has no automatic spin and uses the same Canvas drawing code on all three globe scene paths.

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
  const url = new URL(location.href); url.search = '?v=3'; url.hash = 'c=' + result.id;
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

The file holds a format version, a date, and the complete card. The ID is 22 characters long. The link looks like `https://rahuldave.com/christmas2026/?v=3#c=...`, with that ID after `#c=`. It stays below 100 characters on the published site.

The `v=3` query gives the page a separate URL for caching. It does not change the card ID after `#c=`.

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
if (size > MAX_SAVED_CARD_BYTES) throw Error('The saved card is too large.');
chunks.push(value);
```
<!-- END SNIPPET: web/card-service.js -->

The reader stops above 1,179,648 bytes, or 1152 KiB, before parsing the JSON.

Opening the link loads the common GitHub Pages app. The app asks the Worker for the named card, then restores its photos and choices. A bucket is a named storage area for files. This bucket is private, and the Worker has no list operation or public write to an existing ID.

Anyone with the link can read the saved card. The app does not encrypt the card data, and the service operator can read it. Each share saves a new file, so editing a card does not alter a link already sent.

A short link needs the service and its saved file to remain available. Older links containing `#card=` still work without that service. When saving is unavailable, a card using only unchanged stock pictures can use that older format. A card with `photos` entries keeps its local draft and shows the saving error.


## Bound storage growth

The browser and Worker share the saved-card byte limit:

<!-- SNIPPET: web/card-codec.js -->
```javascript
export const MAX_SAVED_CARD_BYTES = 1179648;
```
<!-- END SNIPPET: web/card-codec.js -->

1,179,648 bytes is 1152 KiB. The limit covers the whole saved record, including its version and date:

<!-- SNIPPET: worker/index.js -->
```javascript
    const record = JSON.stringify({ version: 1, createdAt: new Date().toISOString(), card });
    if (new TextEncoder().encode(record).length > MAX_SAVED_BYTES) return json({ error: 'The saved card is too large.' }, 400);
    const quota = env.CARD_QUOTA.get(env.CARD_QUOTA.idFromName('christmas2026'));
    const reservation = await quota.fetch('https://quota/reserve', { method: 'POST' });
    if (!reservation.ok) return json(await reservation.json(), 429);
```
<!-- END SNIPPET: worker/index.js -->

At most three photos fit in a card, one per present. Three maximum-size square photos and the allowed text fit within this record limit. The [tests](tests.md#test-photos-and-saved-cards) check that case with maximum-length Unicode messages.

For ordinary text, one decimal GB can hold roughly these numbers of cards:

| Photos stored in every card | Approximate cards per GB |
|---|---|
| Three 512 by 384 photos | 1,250 |
| Three 512 by 512 photos | 950 |

Here, a GB is one billion bytes. The 1152 KiB cap means that 847 maximum-size records fit in one GB, or 910 in one GiB. A GiB is 1,073,741,824 bytes. These figures count record data, not an account invoice or other storage.

A shared counter reserves one save before each R2 write. It permits at most 100 reservations per UTC day and 2,500 in total. UTC is the time zone used for those dates. A failed R2 write still consumes its reservation.

The counter checks and increments happen in one transaction, so they succeed together:

<!-- SNIPPET: worker/index.js -->
```javascript
    const error = this.storage.transactionSync(() => {
      const row = this.storage.sql.exec('SELECT day, today, total FROM quota WHERE id = 1').toArray()[0];
      const today = row?.day === day ? row.today : 0, total = row?.total || 0;
      if (total >= 2500) return 'Card storage is full. Please contact the site owner.';
      if (today >= 100) return 'Today\'s saving limit has been reached. Please try again tomorrow.';
      this.storage.sql.exec('INSERT OR REPLACE INTO quota (id, day, today, total) VALUES (1, ?, ?, ?)', day, today + 1, total + 1);
      return null;
    });
```
<!-- END SNIPPET: worker/index.js -->

Cloudflare calls the counter a Durable Object. It keeps its small count in SQLite, an embedded database. The card contents stay in R2. The counter makes one decision at a time across all server locations, so concurrent reservations cannot exceed the daily cap.

At 2,500 reservations and 1152 KiB per record, saved card files can use at most 2,949,120,000 bytes. The total is about 2.95 GB, or 2.75 GiB. This bound covers card files only. It does not cap request charges, other apps, or the account's invoice.

The service also limits repeated requests. See [Cloudflare's R2 pricing](https://developers.cloudflare.com/r2/pricing/) and [spending controls](https://developers.cloudflare.com/billing/manage/spend-management/).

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
export const MAX_PHOTO_SIDE = 512;
export const PHOTO_SHAPES = Object.freeze(['relief', 'bubble', 'swirl']);

export function fitPhoto(width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) throw Error('The photo has an invalid size.');
  const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function photoPixels(width, height) {
  if (![width, height].every(value => Number.isInteger(value) && value >= 1 && value <= MAX_PHOTO_SIDE)) throw Error('The photo must fit within 512 by 512 pixels.');
  return width * height;
}

function base64url(raw) {
  return btoa(raw).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function packGrayPhoto(pixels, width, height) {
  if (pixels.length !== photoPixels(width, height)) throw Error('The photo size does not match its pixels.');
  let raw = '';
  for (const value of pixels) {
    if (!Number.isInteger(value) || value < 0 || value > 255) throw Error('The photo has an invalid gray shade.');
    raw += String.fromCharCode(value);
  }
  return base64url(raw);
}

function readPhotoData(photo) {
  const count = photoPixels(photo.width, photo.height), data = photo.data;
  if (typeof data !== 'string' || data.length !== Math.ceil(count * 4 / 3) || !/^[A-Za-z0-9_-]+$/.test(data)) throw Error('The photo data is invalid.');
  // Unused bits in the last base64 character must be zero.
  const mask = count % 3 === 1 ? 15 : count % 3 === 2 ? 3 : 0;
  if ('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'.indexOf(data.at(-1)) & mask) throw Error('The photo data is invalid.');
  return data;
}

export function unpackPhoto(photo) {
  const raw = atob(readPhotoData(photo).replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(raw, value => value.charCodeAt(0));
}

export function validatePhotos(value) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length !== 3) throw Error('Use one photo for each of the three presents.');
  const photos = value.map(photo => {
    if (photo === null) return null;
    if (!photo || typeof photo !== 'object' || !PHOTO_SHAPES.includes(photo.shape)) throw Error('Choose a photo shape.');
    readPhotoData(photo);
    return { data: photo.data, width: photo.width, height: photo.height, shape: photo.shape };
  });
  return photos.some(Boolean) ? photos : undefined;
}
```
<!-- END SOURCE: web/photo-data.js -->

### web/photos.js

[Download web/photos.js](source/web/photos.js.txt).

<!-- SOURCE: web/photos.js -->
```javascript
import { fitPhoto, packGrayPhoto, unpackPhoto } from './photo-data.js?v=1.2.3';

export async function readPhoto(file) {
  if (file.size > 20 * 1024 * 1024) throw Error('Choose a photo smaller than 20 MB.');
  if (!file.type.startsWith('image/') || /svg/i.test(file.type)) throw Error('Choose a JPEG, PNG, WebP, or another photo your browser can open.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    try { await image.decode(); } catch { throw Error('This photo could not be read. Try a JPEG, PNG, or WebP copy.'); }
    const canvas = document.createElement('canvas');
    const { width, height } = fitPhoto(image.naturalWidth, image.naturalHeight);
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, width, height);
    const pixels = ctx.getImageData(0, 0, width, height).data;
    const levels = new Uint8Array(width * height);
    for (let i = 0; i < levels.length; i++) {
      const alpha = pixels[i * 4 + 3] / 255;
      const gray = pixels[i * 4] * .2126 + pixels[i * 4 + 1] * .7152 + pixels[i * 4 + 2] * .0722;
      levels[i] = Math.round(gray * alpha + 255 * (1 - alpha));
    }
    return { data: packGrayPhoto(levels, width, height), width, height, shape: 'relief' };
  } finally { URL.revokeObjectURL(url); }
}

export function paintPhoto(canvas, photo) {
  canvas.width = photo.width; canvas.height = photo.height;
  const ctx = canvas.getContext('2d'), image = ctx.createImageData(photo.width, photo.height);
  const levels = unpackPhoto(photo);
  for (let i = 0; i < levels.length; i++) {
    image.data.fill(levels[i], i * 4, i * 4 + 3);
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return levels;
}

function drawTriangle(ctx, texture, [a, b, c]) {
  const dx1 = b.x - a.x, dx2 = c.x - a.x, dy1 = b.y - a.y, dy2 = c.y - a.y;
  if (Math.abs(dx1 * dy2 - dx2 * dy1) < .005) return;
  const du1 = b.u - a.u, du2 = c.u - a.u, dv1 = b.v - a.v, dv2 = c.v - a.v;
  const determinant = du1 * dv2 - du2 * dv1;
  const xx = (dx1 * dv2 - dx2 * dv1) / determinant, xy = (dx2 * du1 - dx1 * du2) / determinant;
  const yx = (dy1 * dv2 - dy2 * dv1) / determinant, yy = (dy2 * du1 - dy1 * du2) / determinant;
  const centreX = (a.x + b.x + c.x) / 3, centreY = (a.y + b.y + c.y) / 3;
  ctx.save(); ctx.beginPath();
  for (const [i, p] of [a, b, c].entries()) {
    const distance = Math.max(1, Math.hypot(p.x - centreX, p.y - centreY));
    const x = p.x + (p.x - centreX) / distance * 1.8, y = p.y + (p.y - centreY) / distance * 1.8;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath(); ctx.clip();
  ctx.setTransform(xx, yx, xy, yy, a.x - xx * a.u - xy * a.v, a.y - yx * a.u - yy * a.v);
  ctx.drawImage(texture, 0, 0);
  ctx.restore();
}

export function createPhotoView(root) {
  const canvas = root.querySelector('canvas'), ctx = canvas.getContext('2d');
  const texture = document.createElement('canvas');
  const turn = root.querySelector('input'), choice = root.querySelector('select');
  const events = new AbortController();
  let width, height, levels, vertices = [], triangles = [], yaw = -.24, drag = null, raf = 0;
  const on = (node, type, fn) => node.addEventListener(type, fn, { signal: events.signal });
  const request = () => { if (!raf && !root.hidden) raf = requestAnimationFrame(draw); };
  function geometry() {
    vertices = []; triangles = [];
    const edge = Math.max(width, height), spanX = 1.8 * width / edge, spanY = 1.8 * height / edge;
    const swirl = choice.value === 'swirl';
    const columns = swirl ? 24 : Math.max(1, Math.round(8 * width / edge));
    const rows = swirl ? 4 : Math.max(1, Math.round(8 * height / edge));
    for (let y = 0; y <= rows; y++) for (let x = 0; x <= columns; x++) {
      const u = x / columns, v = y / rows;
      const q = levels[Math.round(v * (height - 1)) * width + Math.round(u * (width - 1))];
      let px = (u - .5) * spanX, py = (v - .5) * spanY, pz = (1 - q / 255) * .04;
      if (choice.value === 'bubble') {
        const a = (u - .5) * 2.2 * width / edge, b = (v - .5) * 2.2 * height / edge, r = .95 + (1 - q / 255) * .018;
        px = Math.sin(a) * Math.cos(b) * r; py = Math.sin(b) * r; pz = (Math.cos(a) * Math.cos(b) - .7) * r;
      }
      if (choice.value === 'swirl') {
        const a = (u - .5) * Math.PI * 3, r = (.35 + u * .3) * width / edge;
        px = Math.sin(a) * r; py = (v - .5) * spanY; pz = Math.cos(a) * r;
      }
      vertices.push({ x: px, y: py, z: pz, u: u * width, v: v * height });
    }
    for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
      const a = y * (columns + 1) + x, b = a + 1, c = a + columns + 1, d = c + 1;
      triangles.push([a, b, d], [a, d, c]);
    }
    request();
  }
  function draw() {
    raf = 0;
    if (root.hidden || !levels) return;
    const box = canvas.getBoundingClientRect(), dpr = Math.min(3, Math.max(2, devicePixelRatio || 1));
    canvas.width = Math.max(1, Math.round(box.width * dpr)); canvas.height = Math.max(1, Math.round(box.height * dpr));
    ctx.fillStyle = '#e9e1cf'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'low';
    const scale = Math.min(canvas.width, canvas.height) * .36, sy = Math.sin(yaw), cy = Math.cos(yaw);
    const projected = vertices.map(p => {
      const x = p.x * cy + p.z * sy, y = p.y * .993 + (p.z * cy - p.x * sy) * .12;
      const z = (p.z * cy - p.x * sy) * .993 - p.y * .12, perspective = 3.6 / (3.6 - z);
      return { x: canvas.width / 2 + x * scale * perspective, y: canvas.height / 2 + y * scale * perspective, z, u: p.u, v: p.v };
    });
    const sorted = triangles.map(indices => indices.map(i => projected[i])).sort((a, b) =>
      (a[0].z + a[1].z + a[2].z) - (b[0].z + b[1].z + b[2].z));
    for (const triangle of sorted) drawTriangle(ctx, texture, triangle);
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
      if (!photo) { levels = null; vertices = []; triangles = []; texture.width = texture.height = 1; cancelAnimationFrame(raf); raf = 0; return; }
      width = photo.width; height = photo.height; levels = paintPhoto(texture, photo);
      choice.value = photo.shape; yaw = -.24; turn.value = '-14'; geometry();
    },
    destroy() { cancelAnimationFrame(raf); events.abort(); observer.disconnect(); levels = null; vertices = []; triangles = []; texture.width = texture.height = 1; },
  };
}
```
<!-- END SOURCE: web/photos.js -->

### web/card-service.js

[Download web/card-service.js](source/web/card-service.js.txt).

<!-- SOURCE: web/card-service.js -->
```javascript
import { validateCard, MAX_SAVED_CARD_BYTES } from './card-codec.js?v=1.2.3';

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
      if (size > MAX_SAVED_CARD_BYTES) throw Error('The saved card is too large.');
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
  const url = new URL(location.href); url.search = '?v=3'; url.hash = 'c=' + result.id;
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
import { validateCard, MAX_SAVED_CARD_BYTES } from '../web/card-codec.js';
import { DurableObject } from 'cloudflare:workers';

const MAX_SAVED_BYTES = MAX_SAVED_CARD_BYTES;
const ID = /^[A-Za-z0-9_-]{22}$/;

async function readBody(request) {
  if (!request.body) throw Error('The card is empty.');
  const reader = request.body.getReader(), chunks = []; let count = 0;
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      count += value.byteLength;
      if (count > MAX_SAVED_BYTES) throw Error('The saved card must fit within 1152 KiB.');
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
    if (url.pathname === '/health' && request.method === 'GET') return json({ ok: true, version: '1.2.2' });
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
      if (total >= 2500) return 'Card storage is full. Please contact the site owner.';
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
