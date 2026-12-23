---
title: Send the scene to WebGPU
---

`web/renderer.js` connects the shader to the browser's graphics card through WebGPU. Blood already packs the scene settings into bytes. The renderer uploads those bytes and asks the shader to draw.

## Set up the drawing pipeline

`createRenderer` requests a graphics adapter and device. The adapter represents an available graphics implementation. The device is the object through which the page creates graphics resources.

The renderer loads the assembled `scene.wgsl` file and asks WebGPU to compile it. It reads the compiler messages before creating the drawing pipeline. A pipeline connects the shader entry points, output colour format, and drawing rules.

The pipeline uses `shader_vs` and `shader_fs`, which Blood adds to the authored shader. It creates two 32-byte buffers and a bind group. A bind group connects numbered shader bindings to the buffers that supply their data.

## Draw one frame

`dimensions` measures the canvas in the page and chooses a pixel size. It limits the display scale to 1.5, width to 1,400 pixels, and height to 1,200 pixels. Those limits reduce the work on large or dense displays.

`draw` calls the compiled Blood `scene_frame` function. It uploads the returned frame and parameter bytes, then draws one triangle that covers the canvas. The fragment shader runs for the covered pixels and calculates the scene.

The source code's `pass.draw(3)` asks for three vertices. Those vertices cover the canvas, so the shader can draw the whole picture without a separate object mesh. A mesh is a collection of triangles used to describe a shape.

## Handle failure and release resources

If WebGPU is missing or shader setup fails, `createRenderer` returns the Canvas 2D renderer. It replaces the canvas because a browser canvas cannot switch graphics context types after one context claims it.

The renderer also watches for a lost graphics device and uncaptured graphics errors. The card page can then switch to the simpler scene. `destroy` releases the buffers, canvas configuration, and device.

`capture` draws a fresh frame and waits for the graphics work to finish. It returns an image of the canvas to the [picture exporter](pictures.md).

## Compare the browser and Mac paths

The website's WebGPU drawing path uses JavaScript on every platform. A native Mac application would use a native host and Metal. Blood's shader package can generate Metal source for its supported shader subset, but the host connection still needs code.

The browser connection would also be necessary for a Rust program compiled to WebAssembly. The graphics API belongs to the browser. Wasm holds app state and calculates values, while the browser sends work to the graphics card.

## Read the renderer

[Download renderer.js](source/web/renderer.js.txt).

<!-- SOURCE: web/renderer.js -->
```javascript
import { drawSimpleScene } from './simple-scene.js';

function dimensions(canvas) {
  const { width, height } = canvas.getBoundingClientRect();
  const scale = Math.min(devicePixelRatio || 1, 1.5, 1400 / Math.max(width, 1), 1200 / Math.max(height, 1));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  return { width: w, height: h, dpr: scale };
}

export async function createRenderer(canvas, core, { simple = false, onLost = () => {} } = {}) {
  let device;
  if (!simple && navigator.gpu) {
    try {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'low-power' });
      if (!adapter) throw Error('No graphics adapter');
      device = await adapter.requestDevice();
      const response = await fetch(new URL('scene.wgsl', import.meta.url));
      if (!response.ok) throw Error('Shader missing');
      const code = await response.text();
      const shader = device.createShaderModule({ code });
      const info = await shader.getCompilationInfo();
      const errors = info.messages.filter(m => m.type === 'error');
      if (errors.length) throw Error(errors.map(m => `${m.lineNum}: ${m.message}`).join('\n'));
      const format = navigator.gpu.getPreferredCanvasFormat();
      const pipeline = await device.createRenderPipelineAsync({ layout: 'auto',
        vertex: { module: shader, entryPoint: 'shader_vs' },
        fragment: { module: shader, entryPoint: 'shader_fs', targets: [{ format }] },
        primitive: { topology: 'triangle-list' } });
      const frame = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      const params = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      const bindGroup = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: frame } }, { binding: 1, resource: { buffer: params } },
      ] });
      const context = canvas.getContext('webgpu');
      if (!context) throw Error('No graphics context');
      context.configure({ device, format, alphaMode: 'opaque' });
      let destroyed = false;
      const validationErrors = [];
      device.addEventListener('uncapturederror', event => { validationErrors.push(event.error.message); onLost(event.error); });
      device.lost.then(info => { if (!destroyed) onLost(Error(info.message)); });
      return {
        kind: 'webgpu', canvas, validationErrors,
        draw(now) {
          if (destroyed) return;
          const size = dimensions(canvas);
          const packed = core.frame(now, size.width, size.height, size.dpr);
          device.queue.writeBuffer(frame, 0, packed.frame);
          device.queue.writeBuffer(params, 0, packed.params);
          const encoder = device.createCommandEncoder();
          const pass = encoder.beginRenderPass({ colorAttachments: [{ view: context.getCurrentTexture().createView(),
            clearValue: { r: 0.02, g: 0.04, b: 0.06, a: 1 }, loadOp: 'clear', storeOp: 'store' }] });
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, bindGroup);
          pass.draw(3);
          pass.end();
          device.queue.submit([encoder.finish()]);
        },
        async capture(now) {
          this.draw(now);
          await device.queue.onSubmittedWorkDone();
          return createImageBitmap(canvas);
        },
        destroy() {
          if (destroyed) return;
          destroyed = true;
          frame.destroy(); params.destroy(); context.unconfigure(); device.destroy();
        },
      };
    } catch (error) {
      device?.destroy();
      console.info('Using the simpler scene:', error.message);
    }
  }
  // A canvas cannot switch context types after WebGPU has claimed it.
  const fresh = canvas.cloneNode(false);
  fresh.classList.remove('dragging');
  delete fresh.dataset.ready;
  delete fresh.dataset.renderer;
  canvas.replaceWith(fresh);
  canvas = fresh;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('Your browser could not open a drawing canvas.');
  return {
    kind: 'simple', canvas, validationErrors: [],
    draw(now) {
      const size = dimensions(canvas);
      core.frame(now, size.width, size.height, size.dpr);
      drawSimpleScene(ctx, core, size.width, size.height);
    },
    async capture(now) { this.draw(now); return createImageBitmap(canvas); },
    destroy() {},
  };
}
```
<!-- END SOURCE: web/renderer.js -->

## Try the scene controls

The guide's live example is a separate page under `web/lab/`. It imports the same Blood wrapper and renderer as the card. It loads the same compiled Wasm module and assembled shader.

The angle slider changes Blood's camera through `drag`. The snow slider updates the card's snow amount, and the lights control applies a Blood action. The motion button toggles pause. The page releases its graphics and Wasm state when it closes.

<iframe class="shader-lab" src="../lab/" title="Change the live Christmas shader settings" loading="lazy"></iframe>

The example's HTML declares the controls, its JavaScript connects the events, and its CSS sets the size and layout. The source files are below.

<!-- SOURCE: web/lab/index.html -->
```html
<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#12232f"><title>Try the Christmas shader</title><link rel="icon" href="../favicon.svg"><link rel="stylesheet" href="lab.css"><script type="module" src="lab.js"></script></head>
<body>
  <canvas id="lab-scene" width="800" height="550" role="img" aria-label="The live Christmas snow globe shader"></canvas>
  <form id="lab-controls"><label>Turn the globe<input id="lab-yaw" type="range" min="-180" max="180" value="-9" step="1"></label><label>Snowfall<input id="lab-snow" type="range" min="0" max="100" value="55"></label><label class="check"><input id="lab-lights" type="checkbox" checked>Lights</label><button type="button" id="lab-motion">Pause snow</button></form>
  <p id="lab-status" role="status">Loading the compiled Blood scene...</p>
</body></html>
```
<!-- END SOURCE: web/lab/index.html -->

<!-- SOURCE: web/lab/lab.js -->
```javascript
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
```
<!-- END SOURCE: web/lab/lab.js -->

<!-- SOURCE: web/lab/lab.css -->
```css
:root { color-scheme: dark; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #ddd9c9; background: #12232f; }
* { box-sizing: border-box; }body { margin: 0; }canvas { width: 100%; height: 420px; display: block; }form { padding: 14px 22px; display: flex; align-items: center; justify-content: center; gap: 25px; flex-wrap: wrap; }label { font-size: 12px; }input[type=range] { display: block; accent-color: #d6b879; margin-top: 10px; width: 160px; }.check { display: flex; align-items: center; gap: 7px; }input[type=checkbox] { accent-color: #d6b879; }button { font: inherit; font-size: 12px; background: transparent; border: 1px solid #71808a; color: inherit; padding: 10px 13px; cursor: pointer; }input:focus-visible,button:focus-visible { outline: 2px solid #d6b879; outline-offset: 3px; }p { text-align: center; font-size: 11px; color: #a9b8bd; padding: 0 15px; }@media(max-width:500px) {canvas {height: 340px;}form {gap: 15px;}input[type=range] {width: 130px;}}@media(prefers-reduced-motion:reduce) {* {scroll-behavior:auto;}}
```
<!-- END SOURCE: web/lab/lab.css -->
