import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices, firefox, webkit } from 'playwright';
import { startServer } from './server.mjs';
import { encodeCard } from '../web/card-codec.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const flags = new Set(process.argv.slice(2));
const remote = process.argv.indexOf('--url');
const errors = [];
const report = { checks: [], engines: [], screenshots: [] };
mkdirSync(join(root, 'build'), { recursive: true });
let site, browser;
function check(value, message) { assert.ok(value, message); report.checks.push(message); }
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function ready(page, url) {
  if (page.url() !== 'about:blank') await page.goto('about:blank');
  const response = await page.goto(url);
  assert.equal(response.status(), 200);
  await page.waitForFunction(() => document.body.dataset.ready === 'true' || document.body.dataset.ready === 'error');
  assert.equal(await page.locator('body').getAttribute('data-ready'), 'true', await page.locator('#status').innerText());
  await page.waitForFunction(() => document.querySelector('#globe').dataset.ready === 'true');
}
async function screenshot(page, name, options = {}) {
  const path = join(root, 'build', name);
  await page.screenshot({ path, fullPage: true, ...options });
  report.screenshots.push(name);
}

async function compareGpu(page, base) {
  const reference = readFileSync(join(root, 'build/reference.rgba'));
  const actual = await page.evaluate(async base => {
    const { openBlood } = await import(new URL('blood.js', base));
    const core = await openBlood();
    const adapter = await navigator.gpu.requestAdapter();
    const device = await adapter.requestDevice();
    const bytes = await (await fetch(new URL('scene.wgsl', base))).text();
    const shader = device.createShaderModule({ code: bytes });
    const problems = (await shader.getCompilationInfo()).messages.filter(m => m.type === 'error');
    if (problems.length) throw Error(JSON.stringify(problems));
    const pipeline = await device.createRenderPipelineAsync({ layout: 'auto',
      vertex: { module: shader, entryPoint: 'shader_vs' },
      fragment: { module: shader, entryPoint: 'shader_fs', targets: [{ format: 'rgba8unorm' }] } });
    const frame = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const params = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const packed = core.frame(0, 8, 8, 1);
    device.queue.writeBuffer(frame, 0, packed.frame); device.queue.writeBuffer(params, 0, packed.params);
    const group = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
      { binding: 0, resource: { buffer: frame } }, { binding: 1, resource: { buffer: params } },
    ] });
    const texture = device.createTexture({ size: [8, 8], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const buffer = device.createBuffer({ size: 256 * 8, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({ colorAttachments: [{ view: texture.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
    pass.setPipeline(pipeline); pass.setBindGroup(0, group); pass.draw(3); pass.end();
    encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: 256 }, [8, 8]);
    device.queue.submit([encoder.finish()]);
    await buffer.mapAsync(GPUMapMode.READ);
    const data = new Uint8Array(buffer.getMappedRange());
    const pixels = [];
    for (let row = 0; row < 8; row++) pixels.push(...data.slice(row * 256, row * 256 + 32));
    buffer.unmap(); buffer.destroy(); texture.destroy(); frame.destroy(); params.destroy(); device.destroy(); core.close();
    return pixels;
  }, base);
  const differences = actual.map((value, i) => Math.abs(value - reference[i]));
  const mean = differences.reduce((a, b) => a + b, 0) / differences.length;
  const max = Math.max(...differences);
  check(mean < 3 && max < 30, `Actual GPU agrees with Blood CPU reference: mean ${mean.toFixed(3)}, max ${max}`);
  report.gpuReference = { mean, max, pixels: 64 };
}

async function savePicture(page, label) {
  let download;
  try {
    [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Save a picture' }).click(),
    ]);
  } catch (error) {
    report.failure = { picture: label, status: await page.locator('#status').innerText(),
      state: await page.evaluate(() => christmasApp.snapshot()) };
    console.error(JSON.stringify(report.failure, null, 2));
    await screenshot(page, 'picture-failure.png', { timeout: 10000 }).catch(() => {});
    throw error;
  }
  const path = join(root, `build/${label}-card.png`);
  await download.saveAs(path);
  const bytes = readFileSync(path);
  assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
  assert.equal(bytes.readUInt32BE(16), 1200); assert.ok(bytes.readUInt32BE(20) >= 1480);
  check(bytes.length > 30000, `${label} exports a rendered PNG card`);
}

try {
  const base = remote >= 0 ? process.argv[remote + 1]
    : (site = await startServer(join(root, flags.has('--web') ? 'web' : '_site'))).url;
  report.target = remote >= 0 ? base : 'local site at /christmas2026/';
  const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const args = process.platform === 'linux' ? ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--use-vulkan=swiftshader', '--enable-features=Vulkan', '--disable-vulkan-surface'] : [];
  const executablePath = flags.has('--bundled-chromium') ? undefined
    : process.env.BROWSER_EXECUTABLE || (existsSync(chrome) ? chrome : undefined);
  const browserOptions = { headless: true,
    ...(executablePath ? { executablePath } : { channel: 'chromium' }), args };
  browser = await chromium.launch(browserOptions);
  const context = await browser.newContext({ viewport: { width: 1440, height: 1180 }, reducedMotion: 'reduce', acceptDownloads: true });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (['warning', 'error', 'info'].includes(message.type())) console.log(`Browser ${message.type()}: ${message.text()}`); });
  await ready(page, base);
  const first = await page.evaluate(() => christmasApp.snapshot());
  report.engines.push({ engine: 'chromium', version: browser.version(), renderer: first.renderer, graphics: process.platform === 'linux' ? 'SwiftShader (software)' : 'browser default' });
  await screenshot(page, 'desktop.png');
  if (flags.has('--update-preview')) {
    await page.screenshot({ path: join(root, 'web/preview.png'), clip: { x: 130, y: 390, width: 1200, height: 630 } });
  }
  if (flags.has('--require-webgpu') || process.platform === 'darwin') check(first.renderer === 'webgpu', 'Native Chrome uses the real WebGPU scene');
  check(first.paused, 'Reduced motion starts with snow paused');
  if (flags.has('--quick')) { console.log(JSON.stringify(report, null, 2)); }
  else {
    if (first.renderer === 'webgpu' && remote < 0) await compareGpu(page, base);
    const initialYaw = first.yaw;
    const box = await page.locator('#globe').boundingBox();
    await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.45);
    await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.50, { steps: 8 }); await page.mouse.up();
    check(Math.abs((await page.evaluate(() => christmasApp.snapshot().yaw)) - initialYaw) > 0.2, 'Dragging turns the actual Blood camera');
    await page.getByRole('button', { name: 'Reset the view' }).click();
    check(Math.abs((await page.evaluate(() => christmasApp.snapshot().yaw)) - initialYaw) < 1e-5, 'Reset restores the camera');
    await page.locator('#globe').focus(); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('+');
    check((await page.evaluate(() => christmasApp.snapshot().zoom)) > 1, 'Keyboard controls turn and zoom the globe');
    await page.getByRole('button', { name: 'Reset the view' }).click();
    const gift = await page.evaluate(() => christmasApp.giftPoint(0));
    await page.mouse.click(box.x + gift[0], box.y + gift[1]);
    await page.getByRole('dialog', { name: 'A memory' }).waitFor({ state: 'visible' });
    check((await page.evaluate(() => christmasApp.snapshot().opened)) === 1, 'Clicking a 3D present opens its message');
    await page.getByRole('button', { name: 'Back to the globe' }).click();
    await page.getByRole('button', { name: 'Shake the snow' }).click();
    check(!(await page.evaluate(() => christmasApp.snapshot().paused)), 'Shake starts the snowfall');
    await pause(160);
    await page.getByRole('button', { name: 'Pause snow' }).click();
    const time = await page.evaluate(() => christmasApp.snapshot().time);
    await pause(160);
    check((await page.evaluate(() => christmasApp.snapshot().time)) === time, 'Pause freezes the scene clock');

    await page.getByRole('button', { name: 'Make it yours' }).click();
    const editor = page.locator('#editor-dialog');
    await editor.getByLabel('To', { exact: true }).fill('Mira 🎄');
    await editor.getByLabel('From', { exact: true }).fill('Rahul');
    await editor.getByLabel('Your Christmas greeting').fill('A quiet Christmas, warm company, and a beautiful year ahead.');
    await editor.getByLabel('A memory', { exact: true }).fill('Our walk through the first snow.\nAnd the tea afterwards.');
    await editor.getByLabel('A thank-you', { exact: true }).fill('Thank you for being there.');
    await editor.getByLabel('A wish', { exact: true }).fill('More days together in 2027.');
    await editor.locator('input[name="palette"][value="2"]').check();
    await editor.getByLabel('A little snow, or a lot?').focus(); await page.keyboard.press('End');
    await editor.getByLabel('Keep the lights on').uncheck();
    await editor.getByRole('button', { name: 'Preview my card' }).click();
    await editor.waitFor({ state: 'hidden' });
    assert.equal(await page.locator('#recipient').innerText(), 'Mira 🎄');
    const card = await page.evaluate(() => christmasApp.snapshot().card);
    check(card.palette === 2 && card.lights === false && card.snow === 1, 'Editor changes messages, theme, snow and lights in Blood');
    await page.getByRole('button', { name: 'Share this card' }).click();
    await page.locator('#share-dialog').waitFor({ state: 'visible' });
    const link = await page.locator('#share-url').inputValue();
    check(link.startsWith(base + '#card='), 'Share link preserves the GitHub Pages project path');
    await page.getByRole('button', { name: 'Copy the link' }).click();
    await page.getByRole('button', { name: 'Link copied' }).waitFor({ state: 'visible' });
    check((await page.evaluate(() => navigator.clipboard.readText())) === link, 'Copy button writes the actual card link');
    await page.getByRole('button', { name: 'Close sharing' }).click();
    await screenshot(page, 'edited-card.png');
    await savePicture(page, 'webgpu');
    const recipient = await context.newPage();
    recipient.on('pageerror', error => errors.push(error.message));
    await ready(recipient, link);
    assert.equal(await recipient.locator('#recipient').innerText(), 'Mira 🎄');
    for (let i = 0; i < 3; i++) {
      await recipient.locator(`[data-gift="${i}"]`).click();
      assert.equal(await recipient.locator('#gift-message').innerText(), card[['memory', 'thanks', 'wish'][i]]);
      await recipient.getByRole('button', { name: 'Back to the globe' }).click();
    }
    check((await recipient.evaluate(() => christmasApp.snapshot().opened)) === 7, 'A fresh recipient opens every message from the URL');
    await recipient.close();

    const simple = await context.newPage(); simple.on('pageerror', error => errors.push(error.message));
    await ready(simple, base + '?view=simple' + new URL(link).hash);
    check((await simple.evaluate(() => christmasApp.snapshot().renderer)) === 'simple', 'Canvas fallback runs with real Blood Wasm');
    await simple.locator('[data-gift="2"]').click();
    assert.equal(await simple.locator('#gift-message').innerText(), card.wish);
    await simple.getByRole('button', { name: 'Back to the globe' }).click();
    await screenshot(simple, 'simple-scene.png');
    await savePicture(simple, 'simple');
    await simple.close();

    const longCard = { ...card, recipient: '🎄'.repeat(64), sender: '星'.repeat(64), greeting: '雪'.repeat(280) };
    const longPage = await context.newPage();
    await ready(longPage, base + await encodeCard(longCard));
    await savePicture(longPage, 'long-text');
    check(readFileSync(join(root, 'build/long-text-card.png')).readUInt32BE(20) > 1480,
      'Picture layout grows to include maximum-length Unicode names and greeting');
    await longPage.close();

    const unsafe = { ...card, greeting: '<img src=x onerror="window.cardInjected=true">', memory: '<script>alert(1)</script>' };
    await ready(page, base + await encodeCard(unsafe));
    assert.equal(await page.locator('#greeting').innerText(), unsafe.greeting);
    assert.equal(await page.locator('#greeting img').count(), 0);
    check(!(await page.evaluate(() => window.cardInjected)), 'Shared messages are displayed as text, including HTML-shaped input');
    await ready(page, base + '#card=2z.incomplete');
    check((await page.locator('#status').innerText()).includes('could not be read'), 'Malformed card links show a useful message');
    check((await page.evaluate(() => christmasApp.snapshot().errors.length)) === 0, 'No uncaptured GPU errors');
    const switchButton = page.locator('#simple-view');
    const switchCard = await page.evaluate(() => christmasApp.snapshot().card);
    let manuallySwitched = false;
    if ((await page.evaluate(() => christmasApp.snapshot().renderer)) !== 'simple') {
      try {
        await switchButton.click({ timeout: 3000 });
        manuallySwitched = true;
      } catch (error) {
        // The driver can finish an automatic fallback between this check and the click.
        if ((await page.evaluate(() => christmasApp.snapshot().renderer)) !== 'simple') {
          report.switchFailure = { status: await page.locator('#status').innerText(),
            state: await page.evaluate(() => christmasApp.snapshot()) };
          console.error(JSON.stringify(report.switchFailure, null, 2));
          await screenshot(page, 'switch-failure.png', { timeout: 10000 }).catch(() => {});
          throw error;
        }
      }
    }
    await page.waitForFunction(() => christmasApp.snapshot().renderer === 'simple');
    assert.ok(await switchButton.isDisabled());
    report.manualCanvasSwitch = manuallySwitched;
    check(true, manuallySwitched
      ? 'A running 3D scene can switch to Canvas and release its resources'
      : 'Automatic Canvas fallback leaves the card usable and disables a second switch');
    await page.locator('[data-gift="0"]').click();
    assert.equal(await page.locator('#gift-message').innerText(), switchCard.memory);
    await page.getByRole('button', { name: 'Back to the globe' }).click();
    assert.deepEqual(await page.evaluate(() => christmasApp.snapshot().card), switchCard);
    check(true, 'Canvas controls open presents after a graphics switch and preserve the whole card');

    const lossPage = await context.newPage();
    lossPage.on('pageerror', error => errors.push(error.message));
    await lossPage.addInitScript(() => {
      if (typeof GPUAdapter === 'undefined') return;
      const request = GPUAdapter.prototype.requestDevice;
      GPUAdapter.prototype.requestDevice = async function (...args) {
        const device = await request.apply(this, args);
        window.pictureTestDevice = device;
        return device;
      };
    });
    await ready(lossPage, link);
    if ((await lossPage.evaluate(() => christmasApp.snapshot().renderer)) === 'webgpu') {
      await lossPage.evaluate(() => {
        const device = window.pictureTestDevice;
        device.queue.onSubmittedWorkDone = () => {
          device.destroy();
          return Promise.reject(Error('Forced device loss during picture export'));
        };
      });
      await savePicture(lossPage, 'recovered');
      assert.deepEqual(await lossPage.evaluate(() => christmasApp.snapshot().card), card);
      check((await lossPage.evaluate(() => christmasApp.snapshot().renderer)) === 'webgl',
        'A GPU lost during picture export retries with the same 3D scene in WebGL and preserves every message');
      report.pictureLossRecovery = true;
    }
    await lossPage.close();

    const lab = await context.newPage(); lab.on('pageerror', error => errors.push(error.message));
    await lab.goto(base + 'lab/');
    await lab.waitForFunction(() => document.body.dataset.ready === 'true');
    await lab.getByLabel('Turn the globe').focus(); await lab.keyboard.press('End');
    await lab.getByLabel('Snowfall').focus(); await lab.keyboard.press('Home');
    await lab.getByLabel('Lights', { exact: true }).uncheck();
    const labState = await lab.evaluate(() => christmasLab.snapshot());
    check(Math.abs(Math.abs(labState.yaw) - Math.PI) < 0.001 && labState.snow === 0 && !labState.lights,
      'The guide lab controls the real Blood camera, snow and lights');
    await lab.getByRole('button', { name: 'Resume snow' }).click();
    check(!(await lab.evaluate(() => christmasLab.snapshot().paused)), 'The guide lab resumes the same scene clock');
    await lab.close();
    if (!flags.has('--web')) {
      const guide = await context.newPage();
      guide.on('pageerror', error => errors.push(error.message));
      const missing = [];
      guide.on('response', response => { if (response.status() >= 400) missing.push(`${response.status()} ${response.url()}`); });
      const pages = readdirSync(join(root, '_site/learn')).filter(name => name.endsWith('.html'));
      for (const name of pages) {
        const response = await guide.goto(base + 'learn/' + name);
        assert.equal(response.status(), 200);
        check((await guide.locator('h1').first().innerText()).length > 0, `Code guide page opens: ${name}`);
      }
      await guide.goto(base + 'learn/');
      await guide.evaluate(() => document.fonts.ready);
      await guide.locator('iframe').scrollIntoViewIfNeeded();
      const embedded = guide.frameLocator('iframe');
      await embedded.locator('body[data-ready="true"]').waitFor();
      await embedded.getByLabel('Lights', { exact: true }).uncheck();
      const labFrame = guide.frames().find(frame => frame.url().includes('/lab/'));
      check(!(await labFrame.evaluate(() => christmasLab.snapshot().lights)), 'The guide embeds and controls the real compiled Blood scene');
      await screenshot(guide, 'code-guide.png');
      assert.deepEqual(missing, [], 'Missing guide resources');
      await guide.close();
    }
    await context.close();
    await browser.close();
    browser = await chromium.launch({ ...browserOptions, args: process.platform === 'linux' ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [] });

    const mobileContext = await browser.newContext({ ...devices['Pixel 7'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
    const control = await mobileContext.newPage();
    await control.setContent('<button id="control">Tap me</button><output id="count">0</output><script>document.querySelector("button").addEventListener("click", () => document.querySelector("output").textContent = "1")</script>');
    await control.locator('#control').tap();
    check(await control.locator('#count').innerText() === '1', 'Phone touch input activates a standard HTML button');
    await control.close();
    const mobile = await mobileContext.newPage(); mobile.on('pageerror', error => errors.push(error.message));
    await mobile.addInitScript(() => {
      if (typeof GPUAdapter === 'undefined') return;
      const request = GPUAdapter.prototype.requestDevice;
      GPUAdapter.prototype.requestDevice = async function (...args) {
        const device = await request.apply(this, args);
        window.phoneTestDevice = device;
        return device;
      };
    });
    await ready(mobile, base);
    report.phone = { renderer: await mobile.evaluate(() => christmasApp.snapshot().renderer), browser: browser.version(),
      viewport: { width: 390, height: 844 }, nativeTouchGestures: true };
    await mobile.evaluate(() => {
      window.touchTrace = [];
      for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'touchstart', 'touchend', 'click']) {
        document.addEventListener(type, event => {
          const touch = event.changedTouches?.[0];
          window.touchTrace.push({ type, target: event.target.closest('[data-gift]')?.dataset.gift || event.target.id || event.target.tagName,
            x: touch?.clientX ?? event.clientX, y: touch?.clientY ?? event.clientY,
            pointer: event.pointerId, primary: event.isPrimary, pointerType: event.pointerType,
            touches: event.touches?.length, trusted: event.isTrusted, prevented: event.defaultPrevented });
          if (window.touchTrace.length > 100) window.touchTrace.shift();
        }, true);
      }
    });
    check(await mobile.getByRole('button', { name: 'Make it yours' }).isVisible(), 'Phone layout keeps the card editor available');
    check(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Phone layout has no horizontal overflow');
    await mobile.bringToFront();
    try {
      await touchTap(mobile.getByRole('button', { name: 'Make it yours' }));
      await mobile.locator('#editor-dialog').waitFor({ state: 'visible' });
      await touchTap(mobile.getByRole('button', { name: 'Close the card editor' }));
      await mobile.locator('#editor-dialog').waitFor({ state: 'hidden' });
      check(true, 'Native phone taps open and close the editor before any drag');
    } catch (error) {
      console.error(JSON.stringify(await mobile.evaluate(() => ({ phase: 'before-drag', trace: window.touchTrace,
        maxTouchPoints: navigator.maxTouchPoints, focused: document.hasFocus(),
        activation: { active: navigator.userActivation.isActive, ever: navigator.userActivation.hasBeenActive },
        visibility: document.visibilityState })), null, 2));
      throw error;
    }
    const touch = await mobileContext.newCDPSession(mobile);
    await mobile.locator('#globe').scrollIntoViewIfNeeded();
    const mobileBox = await mobile.locator('#globe').boundingBox();
    const beforeTouch = await mobile.evaluate(() => christmasApp.snapshot().yaw);
    const tx = mobileBox.x + mobileBox.width * 0.42, ty = mobileBox.y + mobileBox.height * 0.45;
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tx, y: ty }] });
    for (let i = 1; i <= 8; i++) {
      await pause(35);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: tx + i * 9, y: ty }] });
      if (i === 4 && (await mobile.evaluate(() => christmasApp.snapshot().renderer)) === 'webgpu') {
        await mobile.evaluate(() => window.phoneTestDevice.destroy());
        await mobile.waitForFunction(() => christmasApp.snapshot().renderer === 'webgl'
          && document.querySelector('#globe').dataset.ready === 'true');
        check((await mobile.locator('#globe').evaluate(canvas => getComputedStyle(canvas).touchAction)) === 'pan-y',
          'GPU loss during a phone drag releases capture and restores normal touch scrolling');
        report.phoneLossRecovery = true;
      }
    }
    await pause(120);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    check(Math.abs((await mobile.evaluate(() => christmasApp.snapshot().yaw)) - beforeTouch) > 0.2, 'Touch dragging turns the globe');
    await mobile.bringToFront();
    await screenshot(mobile, 'mobile-after-drag.png', { fullPage: false });
    async function touchTap(locator) {
      await locator.tap();
    }
    try {
      await touchTap(mobile.locator('[data-gift="1"]'));
      await mobile.getByRole('dialog', { name: 'A thank-you' }).waitFor({ state: 'visible' });
    } catch (error) {
      report.touchFailure = await mobile.evaluate(() => ({
        state: christmasApp.snapshot(), scrollY, trace: window.touchTrace,
        viewport: { scale: visualViewport.scale, offsetTop: visualViewport.offsetTop, offsetLeft: visualViewport.offsetLeft, width: innerWidth, height: innerHeight },
        dialogs: [...document.querySelectorAll('dialog[open]')].map(node => ({ id: node.id, text: node.innerText })),
        gifts: [...document.querySelectorAll('[data-gift]')].map(node => ({ gift: node.dataset.gift, rect: node.getBoundingClientRect().toJSON() })),
      }));
      console.error(JSON.stringify(report.touchFailure, null, 2));
      await screenshot(mobile, 'touch-failure.png', { timeout: 10000 }).catch(() => {});
      throw error;
    }
    check(true, 'Touch opens the presents');
    await touchTap(mobile.getByRole('button', { name: 'Back to the globe' }));
    await mobile.waitForFunction(() => document.activeElement?.dataset.gift === '1');
    check(true, 'Closing a present restores focus to the button that opened it');
    await screenshot(mobile, 'mobile.png');
    await touch.detach();
    await mobileContext.close();
    await browser.close(); browser = null;

    if (!flags.has('--chromium-only')) {
      for (const [name, engine] of [['firefox', firefox], ['webkit', webkit]]) {
        browser = await engine.launch({ headless: !(name === 'firefox' && process.platform === 'linux' && process.env.DISPLAY),
          ...(name === 'firefox' && process.platform === 'linux' ? { firefoxUserPrefs: { 'webgl.force-enabled': true, 'webgl.disabled': false } } : {}) });
        const page = await browser.newPage({ viewport: { width: 1200, height: 1000 }, reducedMotion: 'reduce' });
        page.on('pageerror', error => errors.push(`${name}: ${error.message}`));
        await ready(page, base + new URL(link).hash);
        const defaultRenderer = await page.evaluate(() => christmasApp.snapshot().renderer);
        assert.equal(await page.locator('#recipient').innerText(), 'Mira 🎄');
        await page.locator('[data-gift="0"]').click();
        assert.equal(await page.locator('#gift-message').innerText(), card.memory);
        await page.getByRole('button', { name: 'Back to the globe' }).click();
        await page.getByRole('button', { name: 'Make it yours' }).click();
        await page.locator('#editor-dialog').getByLabel('To', { exact: true }).fill('Another friend');
        await page.getByRole('button', { name: 'Preview my card' }).click();
        await page.locator('#editor-dialog').waitFor({ state: 'hidden' });
        assert.equal(await page.locator('#recipient').innerText(), 'Another friend');
        await ready(page, base + '?view=simple' + new URL(link).hash);
        await page.locator('[data-gift="2"]').click();
        assert.equal(await page.locator('#gift-message').innerText(), card.wish);
        await page.getByRole('button', { name: 'Back to the globe' }).click();
        report.engines.push({ engine: name, version: browser.version(), renderer: defaultRenderer, fallback: true });
        check(true, `${name} default and simple scenes load shared cards, open gifts and edit a new card`);
        await browser.close(); browser = null;
      }
    }
    assert.deepEqual(errors, []);
    report.errors = errors;
    console.log(`Passed ${report.checks.length} browser checks.`);
  }
} finally {
  writeFileSync(join(root, 'build/browser-results.json'), JSON.stringify(report, null, 2) + '\n');
  await browser?.close();
  await site?.close();
}
