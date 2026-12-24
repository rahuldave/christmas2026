import { translate, nagaVersion } from 'naga-wasm';

// WebGPU fragment positions start at the top; OpenGL positions start at the bottom.
export function translateScene(source) {
  const call = 'shade(pos.xy / frame.resolution, pos.xy)';
  if (source.split(call).length !== 3) throw Error('The Blood shader entry points changed. Check the WebGL coordinate conversion.');
  const point = 'vec2f(pos.x, frame.resolution.y - pos.y)';
  const compatible = source.replaceAll(call, 'shade(' + point + ' / frame.resolution, ' + point + ')');
  const stages = {};
  for (const stage of ['vertex', 'fragment']) {
    stages[stage] = translate({ from: 'wgsl', to: 'glsl', source: compatible,
      writeOptions: { version: '300 es', stage, entryPoint: stage === 'vertex' ? 'shader_vs' : 'shader_fs' } });
  }
  return { translator: 'naga-wasm 31.1.0 (Naga ' + nagaVersion + ')', ...stages };
}
