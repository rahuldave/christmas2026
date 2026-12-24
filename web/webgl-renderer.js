export async function createWebGLRenderer(canvas, core, { dimensions, onLost }) {
  const response = await fetch(new URL('scene-gl.json?v=1.2.4', import.meta.url));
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
