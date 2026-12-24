---
title: Keep the card usable with a simpler scene
---

The simpler scene is a Canvas 2D illustration in `web/simple-scene.js`. Canvas 2D is the browser's set of commands for drawing flat shapes. WebGPU and WebGL 2 are the browser's two 3D drawing interfaces used by this app. If both fail, or the visitor chooses **Simpler scene**, the app draws this illustration.

The illustration differs from the 3D shader. The messages, opened presents, snow amount, lights, and Blood scene remain available.

Run the [local site](run.md) with `?view=simple` to try it. You can still edit the card, open all three presents, and save a picture.

## Draw the illustration

The drawing function reads Blood's current scene values:

<!-- SNIPPET: web/simple-scene.js -->
```javascript
export function drawSimpleScene(ctx, core, width, height) {
  const s = core.snapshot();
  const cx = width * 0.5, cy = height * 0.46;
  const r = Math.min(height * 0.39, width * 0.41) * s.zoom;
  const ground = cy + r * 0.67;
  const parallax = Math.sin(s.yaw) * r * 0.10;
  ctx.clearRect(0, 0, width, height);
  const bg = ctx.createRadialGradient(cx, cy, 5, cx, cy, height * 0.75);
  bg.addColorStop(0, '#273a44'); bg.addColorStop(1, '#101f2c');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, width, height);
```
<!-- END SNIPPET: web/simple-scene.js -->

`cx` and `cy` put the globe near the middle of the canvas. `r` chooses its size from the available width and height. The camera's zoom changes that size.

`parallax` moves the cabin and tree a little as the camera turns. The small offset gives the flat drawing a gentle movement without reproducing a 3D camera.

The globe clips the drawing to a circle:

<!-- SNIPPET: web/simple-scene.js -->
```javascript
  ellipse(ctx, cx, cy + r * 1.08, r * 1.13, r * 0.10, '#09121b');
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  const glass = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
  glass.addColorStop(0, '#78959b22'); glass.addColorStop(0.5, '#405b6c08'); glass.addColorStop(1, '#88a8b028');
  ctx.fillStyle = glass; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ellipse(ctx, cx, ground, r * 0.91, r * 0.23, '#dce7e6');
```
<!-- END SNIPPET: web/simple-scene.js -->

`save` remembers the current drawing settings. `clip` stops later shapes from appearing outside the circle. After drawing the contents, `restore` removes that restriction so the rim and base can be painted.

The cabin uses rectangles and lines. Its window reads the same light setting as the shader:

<!-- SNIPPET: web/simple-scene.js -->
```javascript
  ctx.fillStyle = s.lights ? '#f8c272' : '#433c39';
  if (s.lights) { ctx.shadowColor = '#ffc475'; ctx.shadowBlur = r * 0.10; }
  ctx.fillRect(hx - r * 0.13, hy + r * 0.10, r * 0.25, r * 0.16);
  ctx.shadowBlur = 0;
```
<!-- END SNIPPET: web/simple-scene.js -->

Try turning the lights off in the editor. The window becomes dark and its glow disappears. The tree is drawn from three filled shapes, then decorated with small lights and a star.

## Use Blood for present and snow positions

The illustration gets present positions from the compiled program:

<!-- SNIPPET: web/simple-scene.js -->
```javascript
  for (let i = 0; i < 3; i++) {
    const p = core.giftPoint(i, width, height);
    gift(ctx, p[0], p[1], r * 0.13, ['#a84c53', '#c99f56', themes[s.palette]][i], !!(s.opened & (1 << i)));
  }
```
<!-- END SNIPPET: web/simple-scene.js -->

`giftPoint` maps each present's 3D centre to the canvas. `opened` records which presents have been read, using the same three on-or-off bits as the model and page. The drawing helper changes a present's appearance once its bit is on.

The snow positions also come from Blood:

<!-- SNIPPET: web/simple-scene.js -->
```javascript
  const count = Math.round(s.snow * 88);
  for (let i = 0; i < count; i++) {
    const p = core.snowPoint(i);
    const x = cx + (p[0] * 2 - 1) * r, y = cy + (p[1] * 2 - 1) * r;
    ctx.globalAlpha = 0.35 + (i % 3) * 0.2;
    ellipse(ctx, x, y, r * (0.004 + (i % 3) * 0.002), r * (0.004 + (i % 3) * 0.002), '#ecf5f5');
  }
```
<!-- END SNIPPET: web/simple-scene.js -->

`count` grows with the snow amount. Each `snowPoint` returns a repeatable pair of numbers, which the illustration maps into the globe. Pausing stops the Blood clock, so the flakes stop moving here too.

The final rim and reflections are strokes over the illustration:

<!-- SNIPPET: web/simple-scene.js -->
```javascript
  const rim = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  rim.addColorStop(0, '#d7eef388'); rim.addColorStop(0.3, '#8eb4c329'); rim.addColorStop(0.7, '#496c8022'); rim.addColorStop(1, '#b9d9e275');
  ctx.strokeStyle = rim; ctx.lineWidth = r * 0.009;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#e9f8fa44'; ctx.lineWidth = r * 0.032; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.89, Math.PI * 1.07, Math.PI * 1.35); ctx.stroke();
  ctx.strokeStyle = '#d4eef322'; ctx.lineWidth = r * 0.012;
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.94, -0.5, 0.3); ctx.stroke();
```
<!-- END SNIPPET: web/simple-scene.js -->

A gradient changes the stroke's colour along its length. Different widths make a fine outer rim and broader glass reflections.

Try shaking the globe, pausing, and reading a present. The drawing remains an illustration, while the interactions still use the same Blood model. The HTML present buttons also remain available beside the greeting.

## Read the complete files

The excerpts above come from these files. Each listing below is the whole file used by the build. You can also download it as plain text.

### web/simple-scene.js

[Download web/simple-scene.js](source/web/simple-scene.js.txt).

<!-- SOURCE: web/simple-scene.js -->
```javascript
const themes = ['#24594a', '#354f43', '#345c6d'];

function ellipse(ctx, x, y, rx, ry, fill) {
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill();
}
function star(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5;
    const radius = i % 2 ? r * 0.42 : r;
    const px = x + Math.cos(a) * radius, py = y + Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fill();
}
function gift(ctx, x, y, r, color, opened) {
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.fillRect(-r, -r * 0.7, r * 2, r * 1.4);
  ctx.fillStyle = '#ead2a0'; ctx.fillRect(-r * 0.12, -r * 0.77, r * 0.24, r * 1.48);
  ctx.fillRect(-r * 1.06, -r * 0.45, r * 2.12, r * 0.16);
  ctx.strokeStyle = '#f6d991'; ctx.lineWidth = r * 0.12;
  ctx.beginPath(); ctx.ellipse(-r * 0.24, -r * 0.87, r * 0.30, r * 0.16, 0.5, 0, Math.PI * 2);
  ctx.ellipse(r * 0.24, -r * 0.87, r * 0.30, r * 0.16, -0.5, 0, Math.PI * 2); ctx.stroke();
  if (opened) { ctx.fillStyle = '#fff4cf'; star(ctx, r * 0.5, -r * 0.1, r * 0.24); }
  ctx.restore();
}

export function drawSimpleScene(ctx, core, width, height) {
  const s = core.snapshot();
  const cx = width * 0.5, cy = height * 0.46;
  const r = Math.min(height * 0.39, width * 0.41) * s.zoom;
  const ground = cy + r * 0.67;
  const parallax = Math.sin(s.yaw) * r * 0.10;
  ctx.clearRect(0, 0, width, height);
  const bg = ctx.createRadialGradient(cx, cy, 5, cx, cy, height * 0.75);
  bg.addColorStop(0, '#273a44'); bg.addColorStop(1, '#101f2c');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 45; i++) {
    const x = ((i * 0.6180339) % 1) * width, y = ((i * 0.7548777) % 1) * height;
    ctx.globalAlpha = 0.15 + (i % 4) * 0.09;
    ellipse(ctx, x, y, 0.9, 0.9, '#f2e6c8');
  }
  ctx.globalAlpha = 1;
  ellipse(ctx, cx, cy + r * 1.08, r * 1.13, r * 0.10, '#09121b');
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  const glass = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
  glass.addColorStop(0, '#78959b22'); glass.addColorStop(0.5, '#405b6c08'); glass.addColorStop(1, '#88a8b028');
  ctx.fillStyle = glass; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ellipse(ctx, cx, ground, r * 0.91, r * 0.23, '#dce7e6');
  ellipse(ctx, cx - r * 0.25, ground, r * 0.48, r * 0.09, '#bcced0');
  const hx = cx + r * 0.30 + parallax, hy = ground - r * 0.36;
  ctx.fillStyle = '#624032'; ctx.fillRect(hx - r * 0.23, hy, r * 0.46, r * 0.36);
  ctx.fillStyle = '#d9e6e6';
  ctx.beginPath(); ctx.moveTo(hx - r * 0.31, hy + r * 0.035); ctx.lineTo(hx, hy - r * 0.25);
  ctx.lineTo(hx + r * 0.31, hy + r * 0.035); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#715044'; ctx.fillRect(hx + r * 0.12, hy - r * 0.28, r * 0.065, r * 0.20);
  ctx.fillStyle = s.lights ? '#f8c272' : '#433c39';
  if (s.lights) { ctx.shadowColor = '#ffc475'; ctx.shadowBlur = r * 0.10; }
  ctx.fillRect(hx - r * 0.13, hy + r * 0.10, r * 0.25, r * 0.16);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#6b4b36'; ctx.fillRect(hx - r * 0.018, hy + r * 0.10, r * 0.025, r * 0.16);
  ctx.fillRect(hx - r * 0.13, hy + r * 0.17, r * 0.25, r * 0.02);
  const tx = cx - r * 0.30 - parallax, ty = ground - r * 0.06;
  ctx.fillStyle = '#71513b'; ctx.fillRect(tx - r * 0.045, ty - r * 0.14, r * 0.09, r * 0.17);
  for (let tier = 0; tier < 3; tier++) {
    const top = ty - r * (0.73 + tier * 0.30), bottom = ty - r * tier * 0.29;
    const half = r * (0.48 - tier * 0.11);
    const pine = ctx.createLinearGradient(tx - half, top, tx + half, bottom);
    pine.addColorStop(0, themes[s.palette]); pine.addColorStop(1, '#163b33');
    ctx.fillStyle = pine; ctx.beginPath(); ctx.moveTo(tx, top); ctx.lineTo(tx + half, bottom);
    ctx.quadraticCurveTo(tx, bottom + r * 0.06, tx - half, bottom); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#b2c9bd'; ctx.lineWidth = r * 0.017;
    ctx.beginPath(); ctx.moveTo(tx - half * 0.84, bottom - r * 0.03);
    ctx.quadraticCurveTo(tx - half * 0.2, bottom + r * 0.02, tx + half * 0.35, bottom - r * 0.01); ctx.stroke();
  }
  if (s.lights) {
    ctx.shadowColor = '#f6b548'; ctx.shadowBlur = r * 0.06;
    for (let i = 0; i < 20; i++) {
      const level = i / 20, a = i * 2.4;
      const x = tx + Math.sin(a) * r * (0.39 - level * 0.31);
      const y = ty - r * (0.05 + level * 1.13);
      ellipse(ctx, x, y, r * 0.011, r * 0.011, i % 4 === 0 ? '#d78267' : '#ffe3a0');
    }
    ctx.shadowBlur = r * 0.10;
  }
  ctx.fillStyle = '#f2cd76'; star(ctx, tx, ty - r * 1.35, r * 0.09); ctx.shadowBlur = 0;
  for (let i = 0; i < 3; i++) {
    const p = core.giftPoint(i, width, height);
    gift(ctx, p[0], p[1], r * 0.13, ['#a84c53', '#c99f56', themes[s.palette]][i], !!(s.opened & (1 << i)));
  }
  const count = Math.round(s.snow * 88);
  for (let i = 0; i < count; i++) {
    const p = core.snowPoint(i);
    const x = cx + (p[0] * 2 - 1) * r, y = cy + (p[1] * 2 - 1) * r;
    ctx.globalAlpha = 0.35 + (i % 3) * 0.2;
    ellipse(ctx, x, y, r * (0.004 + (i % 3) * 0.002), r * (0.004 + (i % 3) * 0.002), '#ecf5f5');
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  const rim = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  rim.addColorStop(0, '#d7eef388'); rim.addColorStop(0.3, '#8eb4c329'); rim.addColorStop(0.7, '#496c8022'); rim.addColorStop(1, '#b9d9e275');
  ctx.strokeStyle = rim; ctx.lineWidth = r * 0.009;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#e9f8fa44'; ctx.lineWidth = r * 0.032; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.89, Math.PI * 1.07, Math.PI * 1.35); ctx.stroke();
  ctx.strokeStyle = '#d4eef322'; ctx.lineWidth = r * 0.012;
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.94, -0.5, 0.3); ctx.stroke();
  const by = cy + r * 0.89;
  ctx.fillStyle = '#65462f'; ctx.fillRect(cx - r * 0.83, by, r * 1.66, r * 0.17);
  ellipse(ctx, cx, by + r * 0.17, r * 0.83, r * 0.10, '#493222');
  ellipse(ctx, cx, by, r * 0.83, r * 0.13, '#967349');
  ellipse(ctx, cx, by - r * 0.025, r * 0.82, r * 0.12, '#b59a65');
  ctx.fillStyle = '#e5c887'; ctx.font = `${Math.max(9, r * 0.043)}px Georgia`; ctx.textAlign = 'center';
  ctx.fillText('CHRISTMAS 2026', cx, by + r * 0.10);
}
```
<!-- END SOURCE: web/simple-scene.js -->
