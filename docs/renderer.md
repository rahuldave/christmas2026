---
title: Run the shader in the browser
---

`web/renderer.js` chooses how to draw the scene. It tries WebGPU, then WebGL 2, then a separate Canvas illustration. WebGPU and WebGL 2 are browser graphics interfaces. Both run the same scene, camera, lights, colours, and snow calculations.

The drawing code gets settings from compiled Blood through `core.frame(...)`. It does not keep a second JavaScript camera. Use the [local run commands](run.md) to try each method.

## Set up the drawing pipeline

WebGPU first needs a graphics adapter and device. The adapter selects graphics hardware, and the device sends it work.

<!-- SNIPPET: web/renderer.js -->
```javascript
  if (!simple && !webgl && navigator.gpu) {
    try {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'low-power' });
      if (!adapter) throw Error('No graphics adapter');
      device = await adapter.requestDevice();
      const response = await fetch(new URL('scene.wgsl?v=1.1.1', import.meta.url));
      if (!response.ok) throw Error('Shader missing');
      const code = await response.text();
      const shader = device.createShaderModule({ code });
```
<!-- END SNIPPET: web/renderer.js -->

A shader calculates pixel colours. This shader comes from the assembled `web/scene.wgsl` file made by Blood. The next lines check its compilation messages before attempting to draw.

A pipeline tells WebGPU which shader functions to call and what kind of drawing to do:

<!-- SNIPPET: web/renderer.js -->
```javascript
      const pipeline = await device.createRenderPipelineAsync({ layout: 'auto',
        vertex: { module: shader, entryPoint: 'shader_vs' },
        fragment: { module: shader, entryPoint: 'shader_fs', targets: [{ format }] },
        primitive: { topology: 'triangle-list' } });
      const frame = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      const params = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      const bindGroup = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: frame } }, { binding: 1, resource: { buffer: params } },
      ] });
```
<!-- END SNIPPET: web/renderer.js -->

`shader_vs` prepares a triangle that covers the canvas. `shader_fs` calculates the pixels. A buffer is an area reserved for bytes. The two 32-byte buffers hold frame values and scene settings. The bind group connects them to shader input slots 0 and 1.

`UNIFORM` means these values stay the same for all pixels in one drawing. `COPY_DST` permits JavaScript to copy new bytes into the buffer. Both flags belong to the WebGPU interface.

The canvas, the page's drawing area, is then configured for WebGPU:

<!-- SNIPPET: web/renderer.js -->
```javascript
      const context = canvas.getContext('webgpu');
      if (!context) throw Error('No graphics context');
      context.configure({ device, format, alphaMode: 'opaque', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
```
<!-- END SNIPPET: web/renderer.js -->

`opaque` means the canvas has no transparent background. `COPY_SRC` also lets the picture exporter copy its pixels.

## Draw one frame

The draw call asks Blood for the current values, then uploads both buffers:

<!-- SNIPPET: web/renderer.js -->
```javascript
        draw(now) {
          if (destroyed) return;
          const size = dimensions(canvas);
          const packed = core.frame(now, size.width, size.height, size.dpr);
          device.queue.writeBuffer(frame, 0, packed.frame);
          device.queue.writeBuffer(params, 0, packed.params);
```
<!-- END SNIPPET: web/renderer.js -->

`dimensions` chooses a drawing size from the visible canvas:

<!-- SNIPPET: web/renderer.js -->
```javascript
function dimensions(canvas) {
  const { width, height } = canvas.getBoundingClientRect();
  const scale = Math.min(devicePixelRatio || 1, 1.5, 1400 / Math.max(width, 1), 1200 / Math.max(height, 1));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  return { width: w, height: h, dpr: scale };
}
```
<!-- END SNIPPET: web/renderer.js -->

`devicePixelRatio` describes the screen's pixel density. The limits avoid drawing a needlessly large image on a dense phone screen. They cap the scale at 1.5 and the drawing size at 1400 by 1200 pixels.

The remaining draw commands use the prepared pipeline:

<!-- SNIPPET: web/renderer.js -->
```javascript
          const encoder = device.createCommandEncoder();
          const pass = encoder.beginRenderPass({ colorAttachments: [{ view: context.getCurrentTexture().createView(),
            clearValue: { r: 0.02, g: 0.04, b: 0.06, a: 1 }, loadOp: 'clear', storeOp: 'store' }] });
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, bindGroup);
          pass.draw(3);
          pass.end();
          device.queue.submit([encoder.finish()]);
```
<!-- END SNIPPET: web/renderer.js -->

A render pass is one set of drawing commands for an image. `pass.draw(3)` draws three vertices, or one large triangle. The shader calculates the winter scene across that triangle. `submit` sends the completed commands to the device.

## Handle failure and release resources

A browser can lose access to its graphics device. The renderer reports that event to the page:

<!-- SNIPPET: web/renderer.js -->
```javascript
      let destroyed = false;
      const validationErrors = [];
      device.addEventListener('uncapturederror', event => { validationErrors.push(event.error.message); onLost(event.error); });
      device.lost.then(info => { if (!destroyed) onLost(Error(info.message)); });
```
<!-- END SNIPPET: web/renderer.js -->

The page then tries the next drawing method while keeping the same Blood scene. Failure to start WebGPU is recorded in `diagnostics`:

<!-- SNIPPET: web/renderer.js -->
```javascript
    } catch (error) {
      device?.destroy();
      diagnostics.push('WebGPU: ' + error.message);
    }
  }
  if (!simple && !webgl && !navigator.gpu) diagnostics.push('WebGPU is unavailable in this browser.');
```
<!-- END SNIPPET: web/renderer.js -->

A canvas cannot change drawing interfaces after one has claimed it. The renderer replaces it with a fresh canvas before trying WebGL 2:

<!-- SNIPPET: web/renderer.js -->
```javascript
  function freshCanvas() {
    const fresh = canvas.cloneNode(false);
    fresh.classList.remove('dragging');
    delete fresh.dataset.ready;
    delete fresh.dataset.renderer;
    canvas.replaceWith(fresh);
    canvas = fresh;
  }
  // A canvas cannot change its drawing API after a context has claimed it.
  freshCanvas();
  if (!simple) {
    try {
      const renderer = await createWebGLRenderer(canvas, core, { dimensions, onLost });
      return { ...renderer, diagnostics };
    } catch (error) {
      diagnostics.push('WebGL 2: ' + error.message);
      freshCanvas();
    }
```
<!-- END SNIPPET: web/renderer.js -->

`cloneNode(false)` copies the element and its attributes without children. Temporary drawing and dragging markers are removed. The page attaches new input listeners to the replacement canvas.

If WebGL 2 fails too, the code opens a 2D context and uses the [illustration](fallback.md). **Simpler scene** requests that illustration directly.

When a renderer is finished, it releases its resources:

<!-- SNIPPET: web/renderer.js -->
```javascript
        destroy() {
          if (destroyed) return;
          destroyed = true;
          frame.destroy(); params.destroy(); context.unconfigure(); device.destroy();
        },
```
<!-- END SNIPPET: web/renderer.js -->

The `destroyed` check makes repeated cleanup harmless. Keeping old devices and buffers alive would waste memory, especially after a graphics switch.

## Capture the pixels before waiting

The PNG exporter needs a copy of the current picture. WebGPU capture draws a frame and submits a copy before waiting for the device:

<!-- SNIPPET: web/renderer.js -->
```javascript
        async capture(now) {
          this.draw(now);
          // Copy before the browser presents and clears its canvas texture.
          const width = canvas.width, height = canvas.height;
          const stride = Math.ceil(width * 4 / 256) * 256;
          const buffer = device.createBuffer({ size: stride * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
          try {
            const encoder = device.createCommandEncoder();
            encoder.copyTextureToBuffer({ texture: context.getCurrentTexture() },
              { buffer, bytesPerRow: stride, rowsPerImage: height }, [width, height]);
            device.queue.submit([encoder.finish()]);
            await device.queue.onSubmittedWorkDone();
            await buffer.mapAsync(GPUMapMode.READ);
```
<!-- END SNIPPET: web/renderer.js -->

The texture is the image held by the graphics device. The browser can present and clear it while JavaScript waits for the device to finish. Copying first preserves the picture instead of sometimes downloading blank pixels.

WebGPU requires copied rows to use a multiple of 256 bytes. `stride` rounds up to that boundary. The capture code removes the padding:

<!-- SNIPPET: web/renderer.js -->
```javascript
            const mapped = new Uint8Array(buffer.getMappedRange());
            const rgba = new Uint8ClampedArray(width * height * 4);
            for (let y = 0; y < height; y++) {
              const row = mapped.subarray(y * stride, y * stride + width * 4);
              rgba.set(row, y * width * 4);
            }
            if (format === 'bgra8unorm') {
              for (let i = 0; i < rgba.length; i += 4) { const red = rgba[i]; rgba[i] = rgba[i + 2]; rgba[i + 2] = red; }
            }
            buffer.unmap();
            return createImageBitmap(new ImageData(rgba, width, height));
```
<!-- END SNIPPET: web/renderer.js -->

Some canvas formats store blue before red. The swap restores the red-green-blue order expected by `ImageData`. `createImageBitmap` makes the independent image returned to the [picture exporter](pictures.md).

The temporary graphics buffer is destroyed in `finally` even if capture fails. The page can then retry through the next drawing method.

## Keep the 3D scene in WebGL 2

A sender and recipient saw different artwork because one browser drew the 3D shader while another showed the flat illustration. WebGL 2 gives the app a second way to run the same 3D scene.

`web/webgl-renderer.js` loads the translated shader:

<!-- SNIPPET: web/webgl-renderer.js -->
```javascript
export async function createWebGLRenderer(canvas, core, { dimensions, onLost }) {
  const response = await fetch(new URL('scene-gl.json?v=1.1.1', import.meta.url));
  if (!response.ok) throw Error('The compatible 3D shader could not load.');
  const source = await response.json();
  const gl = canvas.getContext('webgl2', { alpha: false, depth: false, antialias: false,
    preserveDrawingBuffer: true, powerPreference: 'low-power' });
  if (!gl) throw Error('WebGL 2 is unavailable.');
```
<!-- END SNIPPET: web/webgl-renderer.js -->

The `gl` context is the browser object that manages WebGL drawing. The `preserveDrawingBuffer` option keeps the drawn pixels available for a picture download. It does not turn the scene into an illustration.

The file contains shader code and descriptions of its input blocks. The renderer verifies that each input is one of the expected 32-byte blocks:

<!-- SNIPPET: web/webgl-renderer.js -->
```javascript
    for (const [name, binding] of Object.entries(source.fragment.reflection.uniforms)) {
      const block = gl.getUniformBlockIndex(program, name);
      if (binding.group !== 0 || ![0, 1].includes(binding.binding) || block === gl.INVALID_INDEX
        || gl.getActiveUniformBlockParameter(program, block, gl.UNIFORM_BLOCK_DATA_SIZE) !== 32) {
        throw Error('The compatible shader has an unexpected uniform layout.');
      }
      const buffer = gl.createBuffer();
      buffers[binding.binding] = buffer;
      gl.bindBuffer(gl.UNIFORM_BUFFER, buffer);
      gl.bufferData(gl.UNIFORM_BUFFER, 32, gl.DYNAMIC_DRAW);
      gl.uniformBlockBinding(program, block, binding.binding);
      gl.bindBufferBase(gl.UNIFORM_BUFFER, binding.binding, buffer);
```
<!-- END SNIPPET: web/webgl-renderer.js -->

If the input layout changes unexpectedly, startup fails with an error instead of drawing with the wrong bytes. Both required buffers must be present.

The draw function uploads the same Blood values:

<!-- SNIPPET: web/webgl-renderer.js -->
```javascript
      draw(now) {
        if (destroyed || gl.isContextLost()) throw Error('The compatible 3D drawing context closed.');
        const size = dimensions(canvas);
        const packed = core.frame(now, size.width, size.height, size.dpr);
        gl.viewport(0, 0, size.width, size.height);
        gl.useProgram(program);
        for (const [i, bytes] of [packed.frame, packed.params].entries()) {
          gl.bindBuffer(gl.UNIFORM_BUFFER, buffers[i]);
          gl.bufferSubData(gl.UNIFORM_BUFFER, 0, bytes);
          gl.bindBufferBase(gl.UNIFORM_BUFFER, i, buffers[i]);
        }
        gl.drawArrays(gl.TRIANGLES, 0, 3);
```
<!-- END SNIPPET: web/webgl-renderer.js -->

WebGL uses different function names, but it still draws one triangle and runs the same scene calculations. Capture redraws immediately before copying the canvas:

<!-- SNIPPET: web/webgl-renderer.js -->
```javascript
      async capture(now) { this.draw(now); return createImageBitmap(canvas); },
      destroy,
    };
  } catch (error) { destroy(); throw error; }
```
<!-- END SNIPPET: web/webgl-renderer.js -->

`destroy` removes listeners and deletes the WebGL resources. A lost WebGL context leads to the illustration as the final available method.

Open `?view=webgl` to test this path. Open `?view=simple` to compare the separate illustration. In a shared URL, keep that option before `#`.

## Compare the browser and Mac paths

The browser receives `web/scene.wgsl` for WebGPU and `web/scene-gl.json` for WebGL 2. A native Blood host could use the generated `web/scene.metal` with Metal. This project prepares that Metal source but ships a browser app.

The [tests](tests.md#compare-the-3d-paths-and-test-music) compare real WebGPU and WebGL output for several scene settings. They also compare each with Blood's CPU reference image. Numerical and driver differences remain possible, so these checks do not promise identical pixels on every device.

## Try the scene controls

The [standalone lab](https://rahuldave.com/christmas2026/lab/) uses the same compiled Blood program, stored as WebAssembly (Wasm), and renderer. It is also embedded on the [guide's first page](index.md).

Its HTML gives the drawing area a name and description:

<!-- SNIPPET: web/lab/index.html -->
```html
  <canvas id="lab-scene" width="800" height="550" role="img" aria-label="The live Christmas snow globe shader"></canvas>
  <form id="lab-controls"><label>Turn the globe<input id="lab-yaw" type="range" min="-180" max="180" value="-9" step="1"></label><label>Snowfall<input id="lab-snow" type="range" min="0" max="100" value="55"></label><label class="check"><input id="lab-lights" type="checkbox" checked>Lights</label><button type="button" id="lab-motion">Pause snow</button></form>
  <p id="lab-status" role="status">Loading the compiled Blood scene...</p>
```
<!-- END SNIPPET: web/lab/index.html -->

The controls have ordinary labels. The status paragraph announces when the compiled scene is ready. `web/lab/lab.css` sets their sizes, spacing, and keyboard focus outline. Its full listing is below.

`web/lab/lab.js` opens Blood and the renderer:

<!-- SNIPPET: web/lab/lab.js -->
```javascript
async function start() {
  core = await openBlood({ reduced: matchMedia('(prefers-reduced-motion: reduce)').matches });
  renderer = await createRenderer($('lab-scene'), core, { onLost: fallback });
  $('lab-status').textContent = 'These controls change the scene through the compiled Blood program.';
  document.body.dataset.ready = 'true';
```
<!-- END SNIPPET: web/lab/lab.js -->

The snow and light controls call the Blood model:

<!-- SNIPPET: web/lab/lab.js -->
```javascript
  $('lab-snow').addEventListener('input', event => {
    core.setCard({ ...core.card, snow: Number(event.target.value) / 100 }); request();
  }, { signal: listeners.signal });
  $('lab-lights').addEventListener('change', () => { core.action(4); request(); }, { signal: listeners.signal });
  $('lab-motion').addEventListener('click', () => { core.action(2); request(); }, { signal: listeners.signal });
```
<!-- END SNIPPET: web/lab/lab.js -->

Try setting snowfall to zero and switching the lights off. The changed settings enter Blood and appear on the next drawing. **Pause snow** calls action 2, the same action used by the card.

The lab cleans up when the page leaves permanently:

<!-- SNIPPET: web/lab/lab.js -->
```javascript
  window.addEventListener('pagehide', event => {
    cancelAnimationFrame(frame); frame = 0;
    if (!event.persisted) { listeners.abort(); renderer.destroy(); core.close(); }
  }, { signal: listeners.signal });
  window.addEventListener('pageshow', event => { if (event.persisted) request(); }, { signal: listeners.signal });
```
<!-- END SNIPPET: web/lab/lab.js -->

`event.persisted` means the browser saved the page for its Back button. In that case it keeps the scene, then requests a fresh drawing when the page returns.

## Read the complete files

The excerpts above come from these files. Each listing below is the whole file used by the build. You can also download it as plain text.

### web/webgl-renderer.js

[Download web/webgl-renderer.js](source/web/webgl-renderer.js.txt).

<!-- SOURCE: web/webgl-renderer.js -->
```javascript
export async function createWebGLRenderer(canvas, core, { dimensions, onLost }) {
  const response = await fetch(new URL('scene-gl.json?v=1.1.1', import.meta.url));
  if (!response.ok) throw Error('The compatible 3D shader could not load.');
  const source = await response.json();
  const gl = canvas.getContext('webgl2', { alpha: false, depth: false, antialias: false,
    preserveDrawingBuffer: true, powerPreference: 'low-power' });
  if (!gl) throw Error('WebGL 2 is unavailable.');
  let program, destroyed = false;
  const shaders = [], buffers = [];
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    canvas.removeEventListener('webglcontextlost', lost);
    for (const buffer of buffers) if (buffer) gl.deleteBuffer(buffer);
    for (const shader of shaders) gl.deleteShader(shader);
    if (program) gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  function lost(event) {
    event.preventDefault();
    if (!destroyed) onLost(Error('The compatible 3D drawing context was lost.'));
  }
  function compile(type, code) {
    const shader = gl.createShader(type);
    shaders.push(shader);
    gl.shaderSource(shader, code); gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  try {
    program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, source.vertex.code));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, source.fragment.code));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    for (const [name, binding] of Object.entries(source.fragment.reflection.uniforms)) {
      const block = gl.getUniformBlockIndex(program, name);
      if (binding.group !== 0 || ![0, 1].includes(binding.binding) || block === gl.INVALID_INDEX
        || gl.getActiveUniformBlockParameter(program, block, gl.UNIFORM_BLOCK_DATA_SIZE) !== 32) {
        throw Error('The compatible shader has an unexpected uniform layout.');
      }
      const buffer = gl.createBuffer();
      buffers[binding.binding] = buffer;
      gl.bindBuffer(gl.UNIFORM_BUFFER, buffer);
      gl.bufferData(gl.UNIFORM_BUFFER, 32, gl.DYNAMIC_DRAW);
      gl.uniformBlockBinding(program, block, binding.binding);
      gl.bindBufferBase(gl.UNIFORM_BUFFER, binding.binding, buffer);
    }
    if (buffers.length !== 2 || !buffers[0] || !buffers[1]) throw Error('The compatible shader is missing its Blood settings.');
    canvas.addEventListener('webglcontextlost', lost);
    return {
      kind: 'webgl', canvas, validationErrors: [],
      draw(now) {
        if (destroyed || gl.isContextLost()) throw Error('The compatible 3D drawing context closed.');
        const size = dimensions(canvas);
        const packed = core.frame(now, size.width, size.height, size.dpr);
        gl.viewport(0, 0, size.width, size.height);
        gl.useProgram(program);
        for (const [i, bytes] of [packed.frame, packed.params].entries()) {
          gl.bindBuffer(gl.UNIFORM_BUFFER, buffers[i]);
          gl.bufferSubData(gl.UNIFORM_BUFFER, 0, bytes);
          gl.bindBufferBase(gl.UNIFORM_BUFFER, i, buffers[i]);
        }
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
      async capture(now) { this.draw(now); return createImageBitmap(canvas); },
      destroy,
    };
  } catch (error) { destroy(); throw error; }
}
```
<!-- END SOURCE: web/webgl-renderer.js -->

### web/renderer.js

[Download web/renderer.js](source/web/renderer.js.txt).

<!-- SOURCE: web/renderer.js -->
```javascript
import { drawSimpleScene } from './simple-scene.js?v=1.1.1';
import { createWebGLRenderer } from './webgl-renderer.js?v=1.1.1';

function dimensions(canvas) {
  const { width, height } = canvas.getBoundingClientRect();
  const scale = Math.min(devicePixelRatio || 1, 1.5, 1400 / Math.max(width, 1), 1200 / Math.max(height, 1));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  return { width: w, height: h, dpr: scale };
}

export async function createRenderer(canvas, core, { simple = false, webgl = false, onLost = () => {} } = {}) {
  let device;
  const diagnostics = [];
  if (!simple && !webgl && navigator.gpu) {
    try {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'low-power' });
      if (!adapter) throw Error('No graphics adapter');
      device = await adapter.requestDevice();
      const response = await fetch(new URL('scene.wgsl?v=1.1.1', import.meta.url));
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
      context.configure({ device, format, alphaMode: 'opaque', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
      let destroyed = false;
      const validationErrors = [];
      device.addEventListener('uncapturederror', event => { validationErrors.push(event.error.message); onLost(event.error); });
      device.lost.then(info => { if (!destroyed) onLost(Error(info.message)); });
      return {
        kind: 'webgpu', canvas, validationErrors, diagnostics,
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
          // Copy before the browser presents and clears its canvas texture.
          const width = canvas.width, height = canvas.height;
          const stride = Math.ceil(width * 4 / 256) * 256;
          const buffer = device.createBuffer({ size: stride * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
          try {
            const encoder = device.createCommandEncoder();
            encoder.copyTextureToBuffer({ texture: context.getCurrentTexture() },
              { buffer, bytesPerRow: stride, rowsPerImage: height }, [width, height]);
            device.queue.submit([encoder.finish()]);
            await device.queue.onSubmittedWorkDone();
            await buffer.mapAsync(GPUMapMode.READ);
            const mapped = new Uint8Array(buffer.getMappedRange());
            const rgba = new Uint8ClampedArray(width * height * 4);
            for (let y = 0; y < height; y++) {
              const row = mapped.subarray(y * stride, y * stride + width * 4);
              rgba.set(row, y * width * 4);
            }
            if (format === 'bgra8unorm') {
              for (let i = 0; i < rgba.length; i += 4) { const red = rgba[i]; rgba[i] = rgba[i + 2]; rgba[i + 2] = red; }
            }
            buffer.unmap();
            return createImageBitmap(new ImageData(rgba, width, height));
          } finally { buffer.destroy(); }
        },
        destroy() {
          if (destroyed) return;
          destroyed = true;
          frame.destroy(); params.destroy(); context.unconfigure(); device.destroy();
        },
      };
    } catch (error) {
      device?.destroy();
      diagnostics.push('WebGPU: ' + error.message);
    }
  }
  if (!simple && !webgl && !navigator.gpu) diagnostics.push('WebGPU is unavailable in this browser.');
  function freshCanvas() {
    const fresh = canvas.cloneNode(false);
    fresh.classList.remove('dragging');
    delete fresh.dataset.ready;
    delete fresh.dataset.renderer;
    canvas.replaceWith(fresh);
    canvas = fresh;
  }
  // A canvas cannot change its drawing API after a context has claimed it.
  freshCanvas();
  if (!simple) {
    try {
      const renderer = await createWebGLRenderer(canvas, core, { dimensions, onLost });
      return { ...renderer, diagnostics };
    } catch (error) {
      diagnostics.push('WebGL 2: ' + error.message);
      freshCanvas();
    }
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('Your browser could not open a drawing canvas.');
  return {
    kind: 'simple', canvas, validationErrors: [], diagnostics,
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

### web/lab/index.html

[Download web/lab/index.html](source/web/lab/index.html.txt).

<!-- SOURCE: web/lab/index.html -->
```html
<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#12232f"><title>Try the Christmas shader</title><link rel="icon" href="../favicon.svg"><link rel="stylesheet" href="lab.css?v=1.1.1"><script type="module" src="lab.js?v=1.1.1"></script></head>
<body>
  <canvas id="lab-scene" width="800" height="550" role="img" aria-label="The live Christmas snow globe shader"></canvas>
  <form id="lab-controls"><label>Turn the globe<input id="lab-yaw" type="range" min="-180" max="180" value="-9" step="1"></label><label>Snowfall<input id="lab-snow" type="range" min="0" max="100" value="55"></label><label class="check"><input id="lab-lights" type="checkbox" checked>Lights</label><button type="button" id="lab-motion">Pause snow</button></form>
  <p id="lab-status" role="status">Loading the compiled Blood scene...</p>
</body></html>
```
<!-- END SOURCE: web/lab/index.html -->

### web/lab/lab.js

[Download web/lab/lab.js](source/web/lab/lab.js.txt).

<!-- SOURCE: web/lab/lab.js -->
```javascript
import { openBlood } from '../blood.js?v=1.1.1';
import { createRenderer } from '../renderer.js?v=1.1.1';

const $ = id => document.getElementById(id);
let core, renderer, frame = 0, last = 0;
const listeners = new AbortController();
let switching;
async function fallback() {
  if (!renderer || renderer.kind === 'simple') return;
  if (switching) return switching;
  switching = (async () => {
    const canvas = renderer.canvas, simple = renderer.kind === 'webgl';
    renderer.destroy();
    renderer = await createRenderer(canvas, core, { webgl: true, simple, onLost: fallback });
    request();
  })().finally(() => { switching = null; });
  return switching;
}
function draw(now) {
  frame = 0;
  if (now - last >= 30 || core.snapshot().paused) {
    try { renderer.draw(now / 1000); last = now; }
    catch (error) { if (renderer.kind !== 'simple') fallback(); else $('lab-status').textContent = error.message; }
  }
  $('lab-motion').textContent = core.snapshot().paused ? 'Resume snow' : 'Pause snow';
  if (!core.snapshot().paused) request();
}
function request() { if (!frame) frame = requestAnimationFrame(draw); }
async function start() {
  core = await openBlood({ reduced: matchMedia('(prefers-reduced-motion: reduce)').matches });
  renderer = await createRenderer($('lab-scene'), core, { onLost: fallback });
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
  window.christmasLab = Object.freeze({ snapshot: () => core.snapshot(), get renderer() { return renderer.kind; } });
  request();
}
start().catch(error => { $('lab-status').textContent = error.message; renderer?.destroy(); core?.close(); });
```
<!-- END SOURCE: web/lab/lab.js -->

### web/lab/lab.css

[Download web/lab/lab.css](source/web/lab/lab.css.txt).

<!-- SOURCE: web/lab/lab.css -->
```css
:root { color-scheme: dark; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #ddd9c9; background: #12232f; }
* { box-sizing: border-box; }body { margin: 0; }canvas { width: 100%; height: 420px; display: block; }form { padding: 14px 22px; display: flex; align-items: center; justify-content: center; gap: 25px; flex-wrap: wrap; }label { font-size: 12px; }input[type=range] { display: block; accent-color: #d6b879; margin-top: 10px; width: 160px; }.check { display: flex; align-items: center; gap: 7px; }input[type=checkbox] { accent-color: #d6b879; }button { font: inherit; font-size: 12px; background: transparent; border: 1px solid #71808a; color: inherit; padding: 10px 13px; cursor: pointer; }input:focus-visible,button:focus-visible { outline: 2px solid #d6b879; outline-offset: 3px; }p { text-align: center; font-size: 11px; color: #a9b8bd; padding: 0 15px; }@media(max-width:500px) {canvas {height: 340px;}form {gap: 15px;}input[type=range] {width: 130px;}}@media(prefers-reduced-motion:reduce) {* {scroll-behavior:auto;}}
```
<!-- END SOURCE: web/lab/lab.css -->
