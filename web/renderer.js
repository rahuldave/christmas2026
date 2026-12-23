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
