import { openBlood } from '../blood.js';
import { createRenderer } from '../renderer.js';

const $ = id => document.getElementById(id);
let core, renderer, frame = 0, last = 0;
const listeners = new AbortController();
function draw(now) {
  frame = 0;
  if (now - last >= 30 || core.snapshot().paused) { renderer.draw(now / 1000); last = now; }
  $('lab-motion').textContent = core.snapshot().paused ? 'Resume snow' : 'Pause snow';
  if (!core.snapshot().paused) request();
}
function request() { if (!frame) frame = requestAnimationFrame(draw); }
async function start() {
  core = await openBlood({ reduced: matchMedia('(prefers-reduced-motion: reduce)').matches });
  renderer = await createRenderer($('lab-scene'), core);
  $('lab-status').textContent = 'These controls change the scene through the compiled Blood program.';
  document.body.dataset.ready = 'true';
  $('lab-yaw').addEventListener('input', event => {
    const angle = Number(event.target.value) * Math.PI / 180;
    const delta = ((core.snapshot().yaw - angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    core.drag(delta / 4.5, 0); request();
  }, { signal: listeners.signal });
  $('lab-snow').addEventListener('input', event => {
    core.setCard({ ...core.card, snow: Number(event.target.value) / 100 }); request();
  }, { signal: listeners.signal });
  $('lab-lights').addEventListener('change', () => { core.action(4); request(); }, { signal: listeners.signal });
  $('lab-motion').addEventListener('click', () => { core.action(2); request(); }, { signal: listeners.signal });
  window.addEventListener('resize', request, { signal: listeners.signal });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancelAnimationFrame(frame); frame = 0; } else request();
  }, { signal: listeners.signal });
  window.addEventListener('pagehide', event => {
    cancelAnimationFrame(frame); frame = 0;
    if (!event.persisted) { listeners.abort(); renderer.destroy(); core.close(); }
  }, { signal: listeners.signal });
  window.addEventListener('pageshow', event => { if (event.persisted) request(); }, { signal: listeners.signal });
  window.christmasLab = Object.freeze({ snapshot: () => core.snapshot(), renderer: renderer.kind });
  request();
}
start().catch(error => { $('lab-status').textContent = error.message; renderer?.destroy(); core?.close(); });
