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
