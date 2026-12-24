import { drawSimpleScene } from './simple-scene.js?v=1.2.4';
import { createWebGLRenderer } from './webgl-renderer.js?v=1.2.4';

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
      const response = await fetch(new URL('scene.wgsl?v=1.2.4', import.meta.url));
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
