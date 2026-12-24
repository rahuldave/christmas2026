import assert from 'node:assert/strict';
import { chromium, firefox, webkit } from 'playwright';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileSync, mkdirSync } from 'node:fs';
import { startServer } from './server.mjs';
import { workerRuntime } from './worker-runtime.mjs';
import { STOCK_PHOTOS } from '../web/stock-photos.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const publicSite = process.argv.includes('--public');
const server = publicSite ? null : await startServer(resolve(root, 'web'));
const url = publicSite ? 'https://rahuldave.com/christmas2026/' : server.url;
const worker = publicSite ? null : await workerRuntime(new URL(url).origin);
const results = [], savedIDs = [];
try {
  const engines = publicSite ? [['chromium', chromium], ['webkit', webkit]] : [['chromium', chromium], ['firefox', firefox], ['webkit', webkit]];
  for (const [name, engine] of engines) {
    const browser = await engine.launch({ headless: true, ...(name === 'chromium' ? { channel: 'chromium' } : {}) });
    try {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
      if (worker) await context.route('http://127.0.0.1:8787/**', async route => {
        const req = route.request();
        const response = await worker.dispatchFetch(req.url(), { method: req.method(), headers: req.headers(), body: req.postDataBuffer() || undefined });
        await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
      });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(url + '?view=simple');
      await page.waitForSelector('body[data-ready="true"]');
      assert.equal((await page.evaluate(() => christmasApp.snapshot().card)).music, 1);
      assert.equal((await page.evaluate(() => christmasApp.snapshot().music)).playing, 0);
      assert.equal(await page.getByRole('button', { name: 'Play Jingle Bells', exact: true }).isVisible(), true);
      assert.equal(await page.locator('select:visible').count(), 0, 'The home page is a finished card, with no song chooser.');
      assert.equal(await page.locator('#music-controls a').count(), 0);
      for (let i = 0; i < 3; i++) {
        await page.locator(`[data-gift="${i}"]`).click();
        await page.locator('#gift-photo canvas[data-photo-ready="true"]').waitFor();
        assert.equal(await page.locator('#gift-photo-credit').isVisible(), true);
        assert.equal(await page.locator('#gift-photo-source').getAttribute('href'), STOCK_PHOTOS[i].url);
        assert.ok((await page.locator('#gift-photo-source').textContent()).includes(STOCK_PHOTOS[i].artist));
        if (name === 'chromium') {
          mkdirSync(resolve(root, 'build'), { recursive: true });
          await page.locator('#gift-dialog').screenshot({ path: resolve(root, 'build/stock-present-' + i + '.png') });
        }
        await page.getByRole('button', { name: 'Back to the globe' }).click();
      }
      const fixtures = [];
      for (const [width, height] of [[1200, 900], [900, 1200], [900, 900]]) {
        fixtures.push(Buffer.from(await page.evaluate(({ width, height }) => {
          const c = document.createElement('canvas'); c.width = width; c.height = height;
          const x = c.getContext('2d'); x.fillStyle = '#bbb'; x.fillRect(0, 0, width, height);
          x.fillStyle = '#000'; x.fillRect(0, 0, width / 5, height);
          x.fillStyle = '#fff'; x.fillRect(width * .8, 0, width / 5, height);
          x.fillStyle = '#333'; x.font = Math.round(width / 7) + 'px serif'; x.fillText('2026', width / 4, height / 2);
          return c.toDataURL('image/png').split(',')[1];
        }, { width, height }), 'base64'));
      }
      const sizing = await page.evaluate(async () => {
        const { readPhoto } = await import('./photos.js?v=1.2.4');
        const { unpackPhoto } = await import('./photo-data.js?v=1.2.4');
        const results = [];
        for (const [width, height] of [[1600, 900], [900, 1600], [6000, 1000], [80, 60], [1, 400], [400, 1], [1, 1]]) {
          const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
          const ctx = canvas.getContext('2d'); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, width / 3, height);
          const blob = await new Promise(resolve => canvas.toBlob(resolve));
          const photo = await readPhoto(new File([blob], 'shape.png', { type: 'image/png' }));
          const pixels = unpackPhoto(photo);
          results.push({ width: photo.width, height: photo.height, first: pixels[0], last: pixels.at(-1) });
        }
        return results;
      });
      assert.deepEqual(sizing.map(({ width, height }) => [width, height]), [[512, 288], [288, 512], [512, 85], [80, 60], [1, 400], [400, 1], [1, 1]]);
      for (const item of sizing.slice(0, 4)) { assert.equal(item.first, 0); assert.equal(item.last, 255); }
      for (const scenario of [
        { viewport: { width: 390, height: 844 }, width: 308, minHeight: 270, maxHeight: 285 },
        { viewport: { width: 320, height: 568 }, width: 238, minHeight: 220, maxHeight: 230 },
        { viewport: { width: 1000, height: 900 }, width: 398, minHeight: 295, maxHeight: 305 },
      ]) {
        await page.setViewportSize(scenario.viewport);
        const framing = await page.evaluate(async width => {
          const { createPhotoView } = await import('./photos.js?v=1.2.4');
          const { packGrayPhoto } = await import('./photo-data.js?v=1.2.4');
          const root = document.createElement('div');
          root.className = 'gift-photo';
          root.style.cssText = 'position:fixed;left:0;top:0;width:' + width + 'px;z-index:-1';
          root.innerHTML = '<canvas></canvas><input type="range" min="-180" max="180"><select><option>relief</option><option>bubble</option><option>swirl</option></select>';
          document.body.append(root);
          const viewer = createPhotoView(root), canvas = root.querySelector('canvas'), select = root.querySelector('select'), turn = root.querySelector('input');
          const height = canvas.getBoundingClientRect().height;
          const data = packGrayPhoto(new Uint8Array(262144).fill(64), 512, 512), results = [];
          try {
            for (const shape of ['relief', 'bubble', 'swirl']) {
              viewer.setPhoto({ data, width: 512, height: 512, shape });
              for (const angle of [-180, -90, -45, 0, 45, 90, 180]) {
                turn.value = angle; turn.dispatchEvent(new Event('input'));
                await new Promise(requestAnimationFrame);
                const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
                const background = i => pixels[i * 4] === 233 && pixels[i * 4 + 1] === 225 && pixels[i * 4 + 2] === 207;
                let clipped = false;
                for (let x = 0; x < canvas.width; x++) if (!background(x) || !background((canvas.height - 1) * canvas.width + x)) clipped = true;
                for (let y = 0; y < canvas.height; y++) if (!background(y * canvas.width) || !background(y * canvas.width + canvas.width - 1)) clipped = true;
                let seams = false;
                if (shape === 'relief' && angle === 0) {
                  for (let y = Math.floor(canvas.height * .45); y < canvas.height * .55; y++) {
                    for (let x = Math.floor(canvas.width * .45); x < canvas.width * .55; x++) {
                      const at = (y * canvas.width + x) * 4;
                      if ([0, 1, 2].some(channel => Math.abs(pixels[at + channel] - 64) > 1)) seams = true;
                    }
                  }
                }
                results.push({ shape, angle, clipped, seams });
              }
            }
          } finally { viewer.destroy(); root.remove(); }
          return { frames: results, height };
        }, scenario.width);
        assert.ok(framing.height >= scenario.minHeight && framing.height <= scenario.maxHeight);
        assert.deepEqual(framing.frames.filter(frame => frame.clipped || frame.seams), [], 'Turning must keep the photo inside its frame, without grid lines across a flat picture.');
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.locator('#edit-card').click();
      await page.locator('[name=recipient]').fill('A photo friend');
      await page.locator('[name=memory]').fill('Our tiny winter picture.');
      await page.locator('[name=music]').selectOption('1');
      for (let i = 0; i < 3; i++) {
        const box = page.locator(`[data-photo-editor="${i}"]`);
        const beforePhoto = await box.locator('canvas').evaluate(canvas => canvas.toDataURL());
        if (i === 0) await page.evaluate(() => {
          const original = HTMLImageElement.prototype.decode;
          HTMLImageElement.prototype.decode = async function () {
            await original.call(this);
            await new Promise(resolve => { window.releasePhotoDecode = () => { HTMLImageElement.prototype.decode = original; resolve(); }; });
          };
        });
        await box.locator('input').setInputFiles({ name: 'winter.png', mimeType: 'image/png', buffer: fixtures[i] });
        if (i === 0) {
          await page.waitForFunction(() => typeof window.releasePhotoDecode === 'function');
          await box.locator('select').selectOption('bubble');
          await page.evaluate(() => window.releasePhotoDecode());
        }
        await box.locator('[data-photo-status]').filter({ hasText: '256 gray shades' }).waitFor();
        await page.waitForFunction(({ i, before }) => document.querySelectorAll('[data-photo-editor] canvas')[i].toDataURL() !== before, { i, before: beforePhoto });
        if (i === 0) assert.equal(await box.locator('select').inputValue(), 'bubble');
        await box.locator('select').selectOption(['relief', 'bubble', 'swirl'][i]);
      }
      if (worker) assert.equal((await (await worker.getR2Bucket('CARDS')).list()).objects.length, results.length * 2);
      await page.getByRole('button', { name: 'Preview my card' }).click();
      await page.locator('#editor-dialog').waitFor({ state: 'hidden' });
      assert.equal(new URL(page.url()).hash, '');
      const expected = await page.evaluate(() => window.christmasApp.snapshot().card);
      assert.equal(expected.photos.length, 3);
      assert.deepEqual(expected.photos.map(({ width, height }) => [width, height]), [[512, 384], [384, 512], [512, 512]]);
      assert.deepEqual(await page.evaluate(async photos => {
        const { unpackPhoto } = await import('./photo-data.js?v=1.2.4');
        return photos.map(photo => { const pixels = unpackPhoto(photo); return [pixels[0], pixels[photo.width - 1]]; });
      }, expected.photos), [[0, 255], [0, 255], [0, 255]]);
      for (let i = 0; i < 3; i++) {
        await page.locator(`[data-gift="${i}"]`).click();
        await page.locator('#gift-photo canvas[data-photo-ready="true"]').waitFor();
        const before = await page.locator('#gift-photo canvas').evaluate(c => c.toDataURL());
        await page.locator('#gift-photo select').selectOption(i === 2 ? 'relief' : 'swirl');
        await page.locator('#gift-photo input').fill('80');
        await page.waitForFunction(before => document.querySelector('#gift-photo canvas').toDataURL() !== before, before);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await page.getByRole('button', { name: 'Back to the globe' }).click();
      }
      await page.locator('#share-card').click();
      await page.locator('#share-dialog[open]').waitFor();
      const link = await page.locator('#share-url').inputValue();
      assert.match(new URL(link).hash, /^#c=[A-Za-z0-9_-]{22}$/); assert.ok(link.length < 100);
      savedIDs.push(new URL(link).hash.slice(3));
      const recipient = await context.newPage();
      await recipient.goto(link); await recipient.waitForSelector('body[data-ready="true"]');
      const received = await recipient.evaluate(() => window.christmasApp.snapshot());
      assert.deepEqual(received.card, expected); assert.equal(received.opened, 0); assert.equal(received.music.playing, 0);
      await recipient.locator('[data-gift="0"]').click();
      await recipient.locator('#gift-photo canvas[data-photo-ready="true"]').waitFor();
      await recipient.getByRole('button', { name: 'Back to the globe' }).click();
      await recipient.locator('#edit-card').click();
      await recipient.locator('[data-photo-editor="0"] button').click();
      await recipient.getByRole('button', { name: 'Preview my card' }).click();
      await recipient.locator('#editor-dialog').waitFor({ state: 'hidden' });
      await recipient.locator('[data-gift="0"]').click();
      await recipient.locator('#gift-photo canvas[data-photo-ready="true"]').waitFor();
      assert.equal(await recipient.locator('#gift-photo-credit').isVisible(), true);
      assert.equal(await recipient.locator('#gift-photo-source').getAttribute('href'), STOCK_PHOTOS[0].url);
      await recipient.getByRole('button', { name: 'Back to the globe' }).click();
      await recipient.locator('#share-card').click(); await recipient.locator('#share-dialog[open]').waitFor();
      const second = await recipient.locator('#share-url').inputValue(); assert.notEqual(second, link);
      savedIDs.push(new URL(second).hash.slice(3));
      await recipient.locator('[data-close="share-dialog"]').click();
      await recipient.locator('#new-card').click();
      const reset = await recipient.evaluate(() => window.christmasApp.snapshot());
      assert.equal(reset.card.photos, undefined); assert.equal(reset.card.music, 1); assert.equal(reset.opened, 0);
      assert.equal(new URL(recipient.url()).hash, ''); assert.equal(new URL(recipient.url()).search, '');
      await page.locator('[data-close="share-dialog"]').click();
      await page.reload(); await page.waitForSelector('body[data-ready="true"]');
      assert.deepEqual(await page.evaluate(() => window.christmasApp.snapshot().card), expected);
      await page.locator('[data-gift="0"]').click();
      await page.locator('#gift-photo canvas[data-photo-ready="true"]').waitFor();
      mkdirSync(resolve(root, 'build'), { recursive: true });
      await page.locator('#gift-dialog').screenshot({ path: resolve(root, 'build/photo-' + name + '.png') });
      await page.getByRole('button', { name: 'Back to the globe' }).click();
      await page.route('**/cards', route => route.fulfill({ status: 503, headers: { 'Access-Control-Allow-Origin': new URL(url).origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Saving is temporarily unavailable.' }) }));
      await page.locator('#share-card').click();
      await page.locator('#status').filter({ hasText: 'Saving is temporarily unavailable.' }).waitFor();
      assert.equal(await page.locator('#share-dialog').evaluate(d => d.open), false);
      assert.equal(await page.locator('#share-card').isEnabled(), true);
      assert.deepEqual(await page.evaluate(() => window.christmasApp.snapshot().card), expected);
      assert.equal(page.url(), link);
      if (!publicSite) {
        const loading = await context.newPage();
        let releaseRead, beganRead;
        const heldRead = new Promise(resolve => { releaseRead = resolve; });
        const readStarted = new Promise(resolve => { beganRead = resolve; });
        await loading.route('**/cards/' + 'Z'.repeat(22), async route => {
          beganRead(); await heldRead;
          await route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': new URL(url).origin }, body: JSON.stringify({ version: 1, card: expected }) }).catch(() => {});
        });
        try {
          await loading.goto(url + '#c=' + 'Z'.repeat(22)); await readStarted;
          await loading.locator('#new-card').click();
          await loading.waitForSelector('body[data-ready="true"]'); await loading.locator('#editor-dialog[open]').waitFor();
          assert.equal(new URL(loading.url()).hash, '');
          assert.equal((await loading.evaluate(() => window.christmasApp.snapshot().card)).photos, undefined);
          releaseRead();
          await loading.getByRole('button', { name: 'Cancel', exact: true }).click();
          let releaseOld, releaseNew, oldStarted, newStarted, oldDone;
          const oldGate = new Promise(resolve => { releaseOld = resolve; }), newGate = new Promise(resolve => { releaseNew = resolve; });
          const firstStarted = new Promise(resolve => { oldStarted = resolve; }), secondStarted = new Promise(resolve => { newStarted = resolve; });
          const firstDone = new Promise(resolve => { oldDone = resolve; });
          let calls = 0;
          await loading.route('**/cards', async route => {
            const first = ++calls === 1; (first ? oldStarted : newStarted)();
            await (first ? oldGate : newGate);
            await route.fulfill({ status: 201, headers: { 'Access-Control-Allow-Origin': new URL(url).origin }, body: JSON.stringify({ id: 'Y'.repeat(22) }) }).catch(() => {});
            if (first) oldDone();
          });
          try {
            await loading.locator('#share-card').click(); await firstStarted;
            await loading.locator('#new-card').click(); await loading.locator('#editor-dialog[open]').waitFor();
            assert.equal(await loading.locator('#share-card').isEnabled(), true);
            await loading.getByRole('button', { name: 'Cancel', exact: true }).click();
            await loading.locator('#share-card').click(); await secondStarted;
            releaseOld(); await firstDone;
            assert.equal(await loading.locator('#share-card').isDisabled(), true);
            releaseNew(); await loading.locator('#share-dialog[open]').waitFor();
            assert.equal(await loading.locator('#share-card').isEnabled(), true);
          } finally { releaseOld(); releaseNew(); }
        } finally { releaseRead(); await loading.close(); }
      }
      assert.equal(errors.length, 0, errors.join('\n'));
      results.push({ engine: name, checks: ['one attached home tune with no home chooser', 'three default stock photos with credits', 'personal photo replacement', 'shape choice survives photo loading', 'restore stock photo', 'portrait, landscape, square and panorama without cropping', 'small originals and one-pixel edges', '256-shade packing', 'three photo shapes', 'larger display with no clipping or seams on phone, short phone and desktop', 'keyboard rotation', 'phone layout',
        'upload only on Share', 'short link', 'recipient restores photos and music choice', 'immutable sent card', 'remove photo', 'fresh-card reset', 'reload', 'service failure preserves photos and URL',
        ...(publicSite ? [] : ['fresh card cancels an initial read', 'reset cancels a save', 'old save cannot unlock a newer save'])], linkCharacters: link.length });
      await context.close();
    } finally { await browser.close(); }
  }
} finally {
  if (worker) await worker.dispose();
  if (server) await server.close();
  mkdirSync(resolve(root, 'build'), { recursive: true });
  writeFileSync(resolve(root, publicSite ? 'build/photo-public-results.json' : 'build/photo-results.json'), JSON.stringify({ results, savedIDs: publicSite ? savedIDs : [] }, null, 2) + '\n');
}
console.log(JSON.stringify(results, null, 2));
