---
title: Save the scene and greeting as a PNG
---

**Save a picture** downloads the current scene above a paper greeting. `web/picture.js` arranges the captured image, recipient, greeting, and signature on a new canvas, then writes a PNG image file. A canvas is an HTML drawing area.

The picture does not contain the messages or photos inside the presents, or any music. To send the complete interactive card, use its share link too.

Run the [local site](run.md), turn the globe, and save a picture. Its scene should match the view you chose.

## Capture the current scene

The exporter first asks the selected drawing code, called the renderer, for an image:

<!-- SNIPPET: web/picture.js -->
```javascript
export async function makePicture(renderer, card) {
  const image = await renderer.capture(performance.now() / 1000);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1200; canvas.height = 1480;
    const ctx = canvas.getContext('2d');
```
<!-- END SNIPPET: web/picture.js -->

`capture` redraws at the current time and returns an independent image. WebGPU and WebGL 2 are two browser drawing interfaces. WebGPU capture copies the pixels before waiting. WebGL 2 captures the same 3D scene from its preserved canvas. The simpler method captures its illustration.

If capture fails, the [page's retry loop](page.md#share-and-save) tries the next drawing method. It keeps the card fields. There are at most three attempts, and a failed WebGPU capture tries WebGL 2 before the illustration.

The export is 1200 pixels wide. Its height starts at 1480 pixels and grows when the letter needs more room.

## Lay out the letter

The code measures text before drawing the paper:

<!-- SNIPPET: web/picture.js -->
```javascript
    ctx.font = 'italic 28px Georgia';
    const names = wrap(ctx, `For ${card.recipient},`, 900);
    ctx.font = '38px Georgia';
    let lines = wrap(ctx, card.greeting || 'Wishing you a peaceful Christmas.', 900);
    const fontSize = lines.length > 6 ? 30 : 38;
    ctx.font = `${fontSize}px Georgia`;
    lines = wrap(ctx, card.greeting || 'Wishing you a peaceful Christmas.', 900);
    ctx.font = 'italic 25px Georgia';
    const signature = wrap(ctx, `With love, ${card.sender}`, 900);
    const contentHeight = names.length * 36 + lines.length * (fontSize + 8) + signature.length * 34 + 120;
    const paperHeight = Math.max(465, contentHeight);
    canvas.height = 900 + paperHeight + 115;
```
<!-- END SNIPPET: web/picture.js -->

`wrap` returns lines that fit within 900 pixels. The greeting uses a smaller font when it needs more than six lines. `contentHeight` adds the space needed for the names, greeting, and signature. The paper and whole canvas grow to fit.

Explicit line breaks become separate paragraphs:

<!-- SNIPPET: web/picture.js -->
```javascript
export function wrap(ctx, text, width) {
  const lines = [];
  for (const paragraph of text.split('\n')) {
    if (!paragraph) { lines.push(''); continue; }
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word;
      if (ctx.measureText(candidate).width <= width) { line = candidate; continue; }
      if (line) { lines.push(line); line = ''; }
```
<!-- END SNIPPET: web/picture.js -->

`measureText` gives the width in the selected font. A blank paragraph stays as a blank line. Words move to a new line when the next word would be too wide.

For a single long word, the function uses the browser's text segmenter when available:

<!-- SNIPPET: web/picture.js -->
```javascript
      const characters = segmenter ? Array.from(segmenter.segment(word), part => part.segment) : [word];
      for (const char of characters) {
        if (ctx.measureText(line + char).width > width && line) { lines.push(line); line = ''; }
        line += char;
      }
    }
    lines.push(line);
```
<!-- END SNIPPET: web/picture.js -->

A code point is one numbered value in Unicode text. A grapheme is a group of code points displayed as one character, such as a combined emoji. Keeping each grapheme together prevents half an emoji from moving to a separate line. If `Intl.Segmenter` is unavailable, the function keeps the word whole.

The finished lines are drawn with a maximum width of 900 pixels:

<!-- SNIPPET: web/picture.js -->
```javascript
    for (const line of names) { ctx.fillText(line, 150, y, 900); y += 36; }
    y += 22;
    ctx.fillStyle = '#384139'; ctx.font = `${fontSize}px Georgia`;
    for (const line of lines) { ctx.fillText(line, 150, y, 900); y += fontSize + 8; }
    y = Math.max(y + 32, 900 + paperHeight - signature.length * 34 - 28);
    ctx.font = 'italic 25px Georgia'; ctx.fillStyle = '#536b59';
    for (const line of signature) { ctx.fillText(line, 150, y, 900); y += 34; }
```
<!-- END SNIPPET: web/picture.js -->

That final width also keeps an unusually wide, unsplit word inside the paper. Changing the canvas height resets its drawing settings, so the code sets each font again before use.

The scene image is scaled to fit above the letter:

<!-- SNIPPET: web/picture.js -->
```javascript
    ctx.fillStyle = '#12232f'; ctx.fillRect(0, 0, 1200, canvas.height);
    const scale = Math.min(1200 / image.width, 920 / image.height);
    ctx.drawImage(image, (1200 - image.width * scale) / 2, 0, image.width * scale, image.height * scale);
    ctx.fillStyle = '#f1ebdc'; ctx.fillRect(90, 900, 1020, paperHeight);
    ctx.strokeStyle = '#bdb198'; ctx.strokeRect(105, 915, 990, paperHeight - 30);
```
<!-- END SNIPPET: web/picture.js -->

`Math.min` chooses the smaller scale needed to fit both available dimensions. The image is centred horizontally. The paper begins at vertical position 900.

Finally, the canvas becomes a PNG blob, a browser object holding file bytes:

<!-- SNIPPET: web/picture.js -->
```javascript
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw Error('The picture could not be saved.');
    return blob;
  } finally { image.close(); }
}
```
<!-- END SNIPPET: web/picture.js -->

`toBlob` makes the downloadable file bytes. `finally` closes the captured image whether export succeeds or fails.

Try a greeting with a blank line, a long word, and a combined emoji. The downloaded card should keep the paragraph break, place the full text inside the paper, and grow taller if needed.

## Read the complete files

The excerpts above come from these files. Each listing below is the whole file used by the build. You can also download it as plain text.

### web/picture.js

[Download web/picture.js](source/web/picture.js.txt).

<!-- SOURCE: web/picture.js -->
```javascript
const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

export function wrap(ctx, text, width) {
  const lines = [];
  for (const paragraph of text.split('\n')) {
    if (!paragraph) { lines.push(''); continue; }
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word;
      if (ctx.measureText(candidate).width <= width) { line = candidate; continue; }
      if (line) { lines.push(line); line = ''; }
      const characters = segmenter ? Array.from(segmenter.segment(word), part => part.segment) : [word];
      for (const char of characters) {
        if (ctx.measureText(line + char).width > width && line) { lines.push(line); line = ''; }
        line += char;
      }
    }
    lines.push(line);
  }
  return lines;
}

export async function makePicture(renderer, card) {
  const image = await renderer.capture(performance.now() / 1000);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1200; canvas.height = 1480;
    const ctx = canvas.getContext('2d');
    ctx.font = 'italic 28px Georgia';
    const names = wrap(ctx, `For ${card.recipient},`, 900);
    ctx.font = '38px Georgia';
    let lines = wrap(ctx, card.greeting || 'Wishing you a peaceful Christmas.', 900);
    const fontSize = lines.length > 6 ? 30 : 38;
    ctx.font = `${fontSize}px Georgia`;
    lines = wrap(ctx, card.greeting || 'Wishing you a peaceful Christmas.', 900);
    ctx.font = 'italic 25px Georgia';
    const signature = wrap(ctx, `With love, ${card.sender}`, 900);
    const contentHeight = names.length * 36 + lines.length * (fontSize + 8) + signature.length * 34 + 120;
    const paperHeight = Math.max(465, contentHeight);
    canvas.height = 900 + paperHeight + 115;
    // Changing canvas height resets its drawing state, so set each font again below.
    ctx.fillStyle = '#12232f'; ctx.fillRect(0, 0, 1200, canvas.height);
    const scale = Math.min(1200 / image.width, 920 / image.height);
    ctx.drawImage(image, (1200 - image.width * scale) / 2, 0, image.width * scale, image.height * scale);
    ctx.fillStyle = '#f1ebdc'; ctx.fillRect(90, 900, 1020, paperHeight);
    ctx.strokeStyle = '#bdb198'; ctx.strokeRect(105, 915, 990, paperHeight - 30);
    ctx.fillStyle = '#58664f'; ctx.font = 'italic 28px Georgia';
    let y = 965;
    for (const line of names) { ctx.fillText(line, 150, y, 900); y += 36; }
    y += 22;
    ctx.fillStyle = '#384139'; ctx.font = `${fontSize}px Georgia`;
    for (const line of lines) { ctx.fillText(line, 150, y, 900); y += fontSize + 8; }
    y = Math.max(y + 32, 900 + paperHeight - signature.length * 34 - 28);
    ctx.font = 'italic 25px Georgia'; ctx.fillStyle = '#536b59';
    for (const line of signature) { ctx.fillText(line, 150, y, 900); y += 34; }
    ctx.fillStyle = '#d6b879'; ctx.font = '17px Georgia'; ctx.textAlign = 'center';
    ctx.fillText('A LITTLE CHRISTMAS, JUST FOR YOU. 2026.', 600, canvas.height - 55);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw Error('The picture could not be saved.');
    return blob;
  } finally { image.close(); }
}
```
<!-- END SOURCE: web/picture.js -->
