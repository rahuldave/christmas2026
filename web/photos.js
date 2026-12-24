import { fitPhoto, packGrayPhoto, unpackPhoto } from './photo-data.js?v=1.2.4';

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
