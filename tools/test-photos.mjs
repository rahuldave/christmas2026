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
      const fixture = Buffer.from(await page.evaluate(() => {
        const c = document.createElement('canvas'); c.width = 256; c.height = 180;
        const x = c.getContext('2d'); x.fillStyle = '#eee'; x.fillRect(0, 0, 256, 180);
        x.fillStyle = '#444'; x.fillRect(34, 20, 170, 140); x.fillStyle = '#fff'; x.font = '54px serif'; x.fillText('2026', 50, 110);
        return c.toDataURL('image/png').split(',')[1];
      }), 'base64');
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
        await box.locator('input').setInputFiles({ name: 'winter.png', mimeType: 'image/png', buffer: fixture });
        if (i === 0) {
          await page.waitForFunction(() => typeof window.releasePhotoDecode === 'function');
          await box.locator('select').selectOption('bubble');
          await page.evaluate(() => window.releasePhotoDecode());
        }
        await box.locator('[data-photo-status]').filter({ hasText: '4 KiB' }).waitFor();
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
      assert.equal(expected.photos[0].data.length, 5462);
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
      assert.equal(reset.card.photos, undefined); assert.equal(reset.card.music, 0); assert.equal(reset.opened, 0);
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
      results.push({ engine: name, checks: ['three default stock photos with credits', 'personal photo replacement', 'shape choice survives photo loading', 'restore stock photo', 'local crop and packing', 'three photo shapes', 'keyboard rotation', 'phone layout',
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
