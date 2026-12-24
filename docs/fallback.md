---
title: Draw the simpler scene
---

`web/simple-scene.js` draws a two-dimensional snow globe with the browser's Canvas 2D drawing commands. The card uses it when both WebGPU and WebGL 2 fail or when the visitor chooses **Simpler scene**. It runs the compiled Blood program for card and scene state.

The simpler scene has the same greeting, presents, editing, sharing, picture download, and optional music. Its drawing is an illustration with small changes in position when the camera turns. It does not reproduce the three-dimensional lighting and perspective of the WebGPU or WebGL 2 picture.

## Draw the illustration

`drawSimpleScene` reads a snapshot from Blood, then draws the background, snow island, cabin, tree, presents, snow, glass, and base. Drawing order decides which shape covers another shape.

The helper `ellipse` fills an oval. `star` constructs a star from ten points, and `gift` draws a present with a ribbon and bow. The tree uses overlapping triangles. Colour gradients give the illustration some depth.

The cabin windows glow when the card's lights setting is on. The palette chooses tree and present colours. Opened presents get a small star.

## Use Blood for present and snow positions

`core` is the wrapper returned by `openBlood` in [`web/blood.js`](wasm.md#allocate-memory-once). The illustration uses `core.giftPoint` for present positions and `core.snowPoint` for particle positions. Those functions call the compiled Wasm exports, so the illustration shares the app's camera, time, pause, and shake state.

The present buttons beside the greeting work in all drawing paths. The visitor does not need to click a small shape inside the globe.

## Read the drawing code

[Download simple-scene.js](source/web/simple-scene.js.txt).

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
