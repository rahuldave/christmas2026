import assert from 'node:assert/strict';
import { chromium, firefox, webkit, devices } from 'playwright';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './server.mjs';
import { encodeCard, decodeCard } from '../web/card-codec.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const remote = process.argv.indexOf('--url');
const report = { checks: [], engines: [], pixels: [], audio: [] };
const errors = [];
const check = (value, message) => { assert.ok(value, message); report.checks.push(message); };
const card = { recipient: 'Mira', sender: 'Rahul', greeting: 'The same little Christmas, on your phone.',
  memory: 'A winter walk.', thanks: 'Thank you for this year.', wish: 'More days together.',
  palette: 2, snow: 0.7, lights: true, seed: 26, music: 1 };
let site, browser;
async function ready(page, url) {
  await page.goto(url);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  await page.waitForFunction(() => document.querySelector('#globe').dataset.ready === 'true');
}
async function compareReference(page, base, name) {
  const pixels = await page.evaluate(async base => {
    const { openBlood } = await import(new URL('blood.js', base));
    const { createWebGLRenderer } = await import(new URL('webgl-renderer.js', base));
    const core = await openBlood({ reduced: true });
    const canvas = document.createElement('canvas'); canvas.width = 8; canvas.height = 8;
    const renderer = await createWebGLRenderer(canvas, core, { dimensions: () => ({ width: 8, height: 8, dpr: 1 }), onLost: () => {} });
    try {
      renderer.draw(0);
      const gl = canvas.getContext('webgl2'), bytes = new Uint8Array(256);
      gl.readPixels(0, 0, 8, 8, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      const flipped = [];
      for (let y = 7; y >= 0; y--) flipped.push(...bytes.slice(y * 32, (y + 1) * 32));
      const image = await renderer.capture(0);
      const target = document.createElement('canvas'); target.width = 8; target.height = 8;
      const ctx = target.getContext('2d'); ctx.drawImage(image, 0, 0); image.close();
      const captured = ctx.getImageData(0, 0, 8, 8).data;
      if (flipped.some((value, i) => value !== captured[i])) throw Error('WebGL image capture differs from its rendered pixels.');
      return flipped;
    } finally { renderer.destroy(); core.close(); }
  }, base);
  if (remote >= 0) return;
  const reference = readFileSync(join(root, 'build/reference.rgba'));
  const diff = pixels.map((value, i) => Math.abs(value - reference[i]));
  const mean = diff.reduce((a, b) => a + b, 0) / diff.length, max = Math.max(...diff);
  check(mean < 3 && max < 30, name + ' WebGL agrees with the Blood CPU reference');
  report.pixels.push({ engine: name, comparison: 'CPU', mean, max, pixels: 64 });
}
async function compareScenes(page, base) {
  if ((await page.evaluate(() => christmasApp.snapshot().renderer)) !== 'webgpu') return;
  const results = await page.evaluate(async base => {
    const { openBlood } = await import(new URL('blood.js', base));
    const { createRenderer } = await import(new URL('renderer.js', base));
    const core = await openBlood({ reduced: true });
    const canvases = [document.createElement('canvas'), document.createElement('canvas')];
    for (const canvas of canvases) {
      canvas.style.cssText = 'position:fixed;left:0;top:0;width:128px;height:96px';
      document.body.append(canvas);
    }
    let gpu, gl;
    try {
      gpu = await createRenderer(canvases[0], core);
      gl = await createRenderer(canvases[1], core, { webgl: true });
      if (gpu.kind !== 'webgpu' || gl.kind !== 'webgl') throw Error('Both real 3D renderers are required for comparison.');
      const results = [];
      for (const [palette, lights, yaw, pitch] of [[0, true, -0.16, 0.23], [1, true, -0.8, 0.4], [2, false, 0.6, 0.7]]) {
        core.setCard({ ...core.card, palette, lights });
        const state = core.snapshot(); core.drag((state.yaw - yaw) / 4.5, (pitch - state.pitch) / 2);
        const images = [], previews = [];
        for (const renderer of [gpu, gl]) {
          const bitmap = await renderer.capture(0);
          const target = document.createElement('canvas'); target.width = bitmap.width; target.height = bitmap.height;
          const ctx = target.getContext('2d'); ctx.drawImage(bitmap, 0, 0); bitmap.close();
          images.push(ctx.getImageData(0, 0, target.width, target.height).data);
          previews.push(target.toDataURL());
        }
        let total = 0, bad = 0, max = 0;
        for (let i = 0; i < images[0].length; i++) {
          const d = Math.abs(images[0][i] - images[1][i]); total += d; if (d > 24) bad++; max = Math.max(max, d);
        }
        results.push({ palette, lights, yaw, pitch, mean: total / images[0].length, max, badFraction: bad / images[0].length, pixels: 128 * 96, previews });
      }
      return results;
    } finally {
      gpu?.destroy(); gl?.destroy(); core.close();
      for (const renderer of [gpu, gl]) renderer?.canvas.remove();
    }
  }, base);
  for (const result of results) {
    const previews = result.previews; delete result.previews;
    console.log('Scene comparison', JSON.stringify(result));
    if (result.mean >= 1.5 || result.badFraction >= 0.01) {
      for (const [i, data] of previews.entries()) writeFileSync(join(root, 'build/compare-' + result.palette + '-' + i + '.png'), Buffer.from(data.split(',')[1], 'base64'));
    }
    report.pixels.push({ engine: 'chromium', comparison: 'WebGPU vs WebGL', ...result });
    check(result.mean < 1.5 && result.badFraction < 0.01, 'WebGPU and WebGL keep the same artwork for palette ' + result.palette);
  }
}
async function musicChecks(page, name, base) {
  check((await page.evaluate(() => christmasApp.snapshot().music)).state === 'not-started', name + ' waits for the recipient before starting audio');
  await page.bringToFront();
  check(await page.locator('#music-controls').isVisible() && await page.locator('select:visible').count() === 0,
    name + ' presents one attached tune with a discreet play control, not a home chooser');
  await page.getByRole('button', { name: 'Edit this card' }).click();
  await page.getByLabel('Christmas music').selectOption('2');
  check(await page.locator('#midi-download').getAttribute('href') === 'music/silent-night.mid', name + ' editor MIDI download follows the draft tune');
  await page.getByRole('button', { name: 'Preview music', exact: true }).click();
  try {
    await page.waitForFunction(() => christmasApp.snapshot().music.playing === 2 && christmasApp.snapshot().music.state === 'running',
      null, { polling: 50, timeout: 15000 });
  } catch (error) {
    console.error(name + ' audio startup: ' + JSON.stringify(await page.evaluate(() => ({
      music: christmasApp.snapshot().music, status: document.getElementById('status').textContent,
      visible: document.visibilityState, focused: document.hasFocus(),
      activation: navigator.userActivation ? { active: navigator.userActivation.isActive, ever: navigator.userActivation.hasBeenActive } : null,
    }))));
    throw error;
  }
  await page.locator('#preview-music').click();
  check((await page.evaluate(() => christmasApp.snapshot().music)).playing === 0, name + ' previews and stops the selected MIDI tune');
  await page.getByRole('button', { name: 'Preview my card' }).click();
  await page.locator('#editor-dialog').waitFor({ state: 'hidden' });
  check((await decodeCard(new URL(page.url()).hash)).music === 2, name + ' saves the music choice in the shared URL');
  await page.getByRole('button', { name: 'Play Silent Night', exact: true }).click();
  await page.waitForFunction(() => christmasApp.snapshot().music.playing === 2, null, { polling: 50 });
  await page.locator('#play-music').click();
  check((await page.evaluate(() => christmasApp.snapshot().music)).playing === 0, name + ' recipient can play and stop the tune');
  const response = await page.request.get(base + 'music/silent-night.mid');
  check(response.ok() && (await response.body()).subarray(0, 4).toString() === 'MThd', name + ' offers a real downloadable MIDI file');
  const rendered = await page.evaluate(async base => {
    const { TUNES, readMidi, scheduleMidi } = await import(new URL('music.js', base));
    const results = [];
    for (const tune of TUNES.filter(tune => tune.file)) {
      const midi = readMidi(await (await fetch(new URL(tune.file, base))).arrayBuffer());
      const rate = 22050, frames = Math.ceil((midi.duration + 0.3) * rate);
      const offline = new OfflineAudioContext(1, frames, rate);
      scheduleMidi(offline, midi, offline.destination, 0);
      const audio = await offline.startRendering(), samples = audio.getChannelData(0);
      let energy = 0, peak = 0;
      for (const sample of samples) { energy += sample * sample; peak = Math.max(peak, Math.abs(sample)); }
      results.push({ id: tune.id, duration: midi.duration, rms: Math.sqrt(energy / samples.length), peak, rate,
        samples: Array.from(samples) });
    }
    return results;
  }, base);
  for (const audio of rendered) {
    check(audio.rms > 0.005 && audio.peak > 0.03 && audio.peak < 1, name + ' renders audible, unclipped MIDI notes for tune ' + audio.id);
    if (name === 'chromium') {
      const bytes = Buffer.alloc(44 + audio.samples.length * 2);
      bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8); bytes.writeUInt32LE(16, 16);
      bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22); bytes.writeUInt32LE(audio.rate, 24);
      bytes.writeUInt32LE(audio.rate * 2, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34);
      bytes.write('data', 36); bytes.writeUInt32LE(bytes.length - 44, 40);
      audio.samples.forEach((sample, i) => bytes.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample)) * 32767), 44 + i * 2));
      writeFileSync(join(root, 'build/music-check-' + audio.id + '.wav'), bytes);
    }
    delete audio.samples; report.audio.push({ engine: name, ...audio });
  }
  if (name === 'chromium') {
    await page.getByRole('button', { name: 'Play Silent Night', exact: true }).click();
    await page.waitForFunction(() => christmasApp.snapshot().music.playing === 2, null, { polling: 50 });
    await page.waitForFunction(() => christmasApp.snapshot().music.playing === 0, null, { polling: 50, timeout: 15000 });
    check(true, 'The short MIDI excerpt stops by itself');
  }
  await page.getByRole('button', { name: 'Edit this card' }).click();
  await page.getByLabel('Christmas music').selectOption('0');
  check(await page.locator('#preview-music').isDisabled() && await page.locator('#midi-download').isHidden(), name + ' No music disables preview and hides the editor download');
  await page.getByRole('button', { name: 'Preview my card' }).click();
  await page.locator('#editor-dialog').waitFor({ state: 'hidden' });
  check(await page.locator('#music-controls').isHidden() && (await page.evaluate(() => christmasApp.snapshot().music)).playing === 0,
    name + ' an explicitly quiet card keeps its home page silent');
}
try {
  const base = remote >= 0 ? process.argv[remote + 1] : (site = await startServer(join(root, process.argv.includes('--web') ? 'web' : '_site'))).url;
  report.target = remote >= 0 ? base : 'local site at /christmas2026/';
  const hash = await encodeCard(card);
  for (const [name, engine] of [['chromium', chromium], ['firefox', firefox], ['webkit', webkit]]) {
    const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
    const options = name === 'chromium' ? {
      ...(existsSync(chrome) ? { executablePath: chrome } : { channel: 'chromium' }),
      args: process.platform === 'linux' ? ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--use-vulkan=swiftshader', '--enable-features=Vulkan', '--disable-vulkan-surface'] : [],
    } : {};
    browser = await engine.launch({ headless: !(name === 'firefox' && process.platform === 'linux' && process.env.DISPLAY), ...options,
      ...(name === 'firefox' && process.platform === 'linux' ? { firefoxUserPrefs: { 'webgl.force-enabled': true, 'webgl.disabled': false } } : {}) });
    try {
    const context = await browser.newContext({ reducedMotion: 'reduce',
      ...(name === 'webkit' ? { ...devices['iPhone 11'], deviceScaleFactor: 2 } : { viewport: { width: 1000, height: 1000 } }) });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(name + ': ' + error.message));
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'gpu', { configurable: true, value: undefined });
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        const result = get.call(this, kind, ...args); if (kind === 'webgl2' && result && this.id === 'globe') window.compatibilityGL = result;
        return result;
      };
    });
    await ready(page, base + hash);
    assert.deepEqual(await page.evaluate(() => christmasApp.snapshot().card), card);
    const initial = await page.evaluate(() => christmasApp.snapshot());
    const engineResult = { engine: name, version: browser.version(), renderer: initial.renderer,
      graphics: process.platform === 'linux' ? (name === 'chromium' ? 'SwiftShader (software)' : 'Mesa software; virtual display for Firefox') : 'browser default',
      diagnostics: initial.diagnostics, music: false,
      device: name === 'webkit' ? 'iPhone 11 browser emulation; no physical phone' : 'desktop' };
    report.engines.push(engineResult);
    console.log(name + ' renderer startup: ' + JSON.stringify(engineResult));
    check(initial.renderer === 'webgl', name + ' keeps the real 3D scene when WebGPU is unavailable: ' + JSON.stringify(initial.diagnostics));
    await compareReference(page, base, name);
    await page.screenshot({ path: join(root, 'build/compatible-' + name + '.png'), fullPage: true });
    await page.locator('[data-gift="0"]').click();
    assert.equal(await page.locator('#gift-message').innerText(), card.memory);
    await page.getByRole('button', { name: 'Back to the globe' }).click();
    await musicChecks(page, name, base);
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 20000 }),
      page.locator('#save-picture').click(),
    ]);
    const picture = join(root, 'build/compatible-' + name + '-card.png');
    await download.saveAs(picture);
    const png = readFileSync(picture);
    check(png.subarray(1, 4).toString() === 'PNG' && png.readUInt32BE(16) === 1200 && png.length > 30000,
      name + ' downloads a complete PNG from the compatible 3D scene');
    check((await page.evaluate(() => christmasApp.snapshot().renderer)) === 'webgl',
      name + ' keeps the same 3D renderer after picture export');
    if (name === 'chromium') {
      const clean = await context.newPage();
      await ready(clean, base + hash); await compareScenes(clean, base); await clean.close();
      await page.bringToFront();
      const before = await page.evaluate(() => christmasApp.snapshot().card);
      await page.locator('#globe').scrollIntoViewIfNeeded();
      const visible = await page.locator('#globe').boundingBox();
      await page.mouse.move(visible.x + visible.width / 2, visible.y + visible.height / 2);
      await page.mouse.down();
      await page.evaluate(() => window.compatibilityGL.getExtension('WEBGL_lose_context').loseContext());
      await page.waitForFunction(() => christmasApp.snapshot().renderer === 'simple' && document.querySelector('#globe').dataset.ready === 'true');
      await page.mouse.up();
      check((await page.locator('#globe').evaluate(canvas => getComputedStyle(canvas).touchAction)) === 'pan-y', 'WebGL context loss releases an active pointer before the final fallback');
      assert.deepEqual(await page.evaluate(() => christmasApp.snapshot().card), before);
      await page.locator('[data-gift="2"]').click();
      assert.equal(await page.locator('#gift-message').innerText(), card.wish);
      await page.getByRole('button', { name: 'Back to the globe' }).click();
      check(true, 'WebGL context loss keeps every card field and usable presents');
      const failure = await context.newPage();
      await failure.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: {
        requestAdapter: async () => { throw Error('Forced adapter refusal'); },
      } }));
      await ready(failure, base + hash);
      check((await failure.evaluate(() => christmasApp.snapshot().renderer)) === 'webgl', 'A WebGPU startup failure also keeps the same 3D artwork');
      check((await failure.evaluate(() => christmasApp.snapshot().diagnostics)).some(value => value.includes('Forced adapter refusal')), 'Graphics diagnostics retain the actual startup failure');
      await failure.close();
    }
    engineResult.music = true;
    console.log(name + ' passed compatible 3D and MIDI checks.');
    await context.close();
    } catch (error) {
      errors.push(name + ': ' + error.stack);
      console.error(name + ' compatibility failure: ' + error.stack);
    } finally { await browser.close(); browser = null; }
  }
  assert.deepEqual(errors, []);
  report.errors = errors;
  console.log('Passed ' + report.checks.length + ' compatibility and music checks.');
} finally {
  report.errors = errors;
  writeFileSync(join(root, 'build/compatibility-results.json'), JSON.stringify(report, null, 2) + '\n');
  await browser?.close(); await site?.close();
}
