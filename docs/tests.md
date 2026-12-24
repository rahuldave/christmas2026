---
title: Test the compiled app and its website
---

The tests run Blood code, call the compiled WebAssembly (Wasm) file, and operate the website. Wasm is compiled code that a browser can run. They check inputs, visible results, and failures such as losing graphics access while saving a picture.

From the project root, run:

```sh
npm run verify
```

For installation and the Linux helper command, use [Run the checks](run.md#run-the-checks). The verification starts temporary browser servers and closes them when done.

## Run Blood tests without cached verdicts

`tools/verify.mjs` refreshes the shader constant and runs fresh Blood tests:

<!-- SNIPPET: tools/verify.mjs -->
```javascript
run('node', ['tools/build.mjs', '--source-only'], root);
run(blood, ['pkg', 'fetch'], root);
run(blood, ['test', '--engine', 'native'], root, { ...process.env, BLOOD_NO_VERDICT_CACHE: '1' });
run(blood, ['check'], root);
run(blood, ['lint'], root);
run('node', ['tools/build.mjs'], root);
run('npm', ['test'], root);
```
<!-- END SNIPPET: tools/verify.mjs -->

`BLOOD_NO_VERDICT_CACHE=1` prevents Blood from reusing an earlier pass result. `--engine native` runs the tests as programs for the build computer. Verification then checks and lints Blood, builds and runs shader preparation, compiles Wasm, and runs the JavaScript tests.

The default-card test checks the attached song:

<!-- SNIPPET: model_tests.blood -->
```blood
test "default card is valid" {
    let c = default_card()
    assert valid_card(c)
    assert c.lights
    assert c.palette == 0
    assert c.music == 1
}
```
<!-- END SNIPPET: model_tests.blood -->

`music == 1` means Jingle Bells is attached. It does not mean the player is running; browser tests check that separately.

A Blood test states an input and checks the expected result. Here is a small test from `model_tests.blood`:

<!-- SNIPPET: model_tests.blood -->
```blood
test "card text limits count Unicode characters" {
    assert text_fits("雪🎄", 2)
    assert !text_fits("雪🎄", 1)
    let c = default_card()
    c.recipient = "  "
    assert !valid_card(c)
    c.recipient = "雪"
    assert valid_card(c)
    c.greeting = std.text.join(["a" for _i in 0..281], "")
    assert !valid_card(c)
}
```
<!-- END SNIPPET: model_tests.blood -->

`assert` fails the test if its condition is false. The first two checks show that these two Unicode code points fit a limit of two but not one. A blank recipient and a 281-character greeting must fail validation.

Another test checks a paused clock:

<!-- SNIPPET: model_tests.blood -->
```blood
test "pause stops time and shake decay" {
    let s = Scene.new(true)?
    s.shake = 0.8
    s.advance(0.0)
    s.advance(0.1)
    assert s.time == 0.0 && s.shake == 0.8
    assert s.act(2, 0.0)
    s.advance(0.2)
    assert s.time > 0.09 && s.shake < 0.8
}
```
<!-- END SNIPPET: model_tests.blood -->

`Scene.new(true)` starts paused. Advancing time must leave both animation time and shake unchanged. Action 2 resumes it. The next step must move time forward and reduce the shake.

The remaining model tests cover invalid numbers, camera limits, backwards timestamps, shake, zoom, opened presents, and fresh-card resets. They also check clicks, canvas positions, particles, scene handles, output lengths, the byte layout for drawing settings, and music choices. Full source is below.

## Execute the Wasm exports in Node.js

Native tests do not prove that the browser build works. `tests/wasm.test.mjs` opens `web/app.wasm` through the same wrapper used by the page:

<!-- SNIPPET: tests/wasm.test.mjs -->
```javascript
const bytes = readFileSync(new URL('../web/app.wasm', import.meta.url));
const open = options => openBlood({ bytes, ...options });
```
<!-- END SNIPPET: tests/wasm.test.mjs -->

It first checks that the module is valid and matches the build record. It must have no imports, meaning it needs no services from the page. It also checks the recorded input fingerprints and generated WebGL shader.

This test writes Unicode text and music choices into the real compiled module:

<!-- SNIPPET: tests/wasm.test.mjs -->
```javascript
test('Wasm owns the card and round trips Unicode messages', async () => {
  const core = await open();
  try {
    assert.equal(core.card.recipient, 'You');
    const card = { ...core.card, recipient: 'Mira 🎄', memory: 'A walk in the snow.\n谢谢。', lights: false, palette: 2, music: 2 };
    core.setCard(card);
    assert.deepEqual(core.card, card);
    assert.equal(core.snapshot().lights, false);
    assert.equal(core.snapshot().palette, 2);
  } finally { core.close(); }
});
```
<!-- END SNIPPET: tests/wasm.test.mjs -->

Reading `core.card` must return the same values. The scene snapshot must also reflect the new lights and palette. `finally` closes the scene even if a check fails.

The drawing test examines actual bytes rather than only their length:

<!-- SNIPPET: tests/wasm.test.mjs -->
```javascript
    const { frame, params } = core.frame(1, 900, 700, 1.5);
    assert.equal(frame.length, 32); assert.equal(params.length, 32);
    const f = new DataView(frame.buffer), p = new DataView(params.buffer);
    assert.equal(f.getFloat32(0, true), 900); assert.equal(f.getFloat32(4, true), 700);
    assert.equal(f.getFloat32(12, true), 1.5); assert.equal(f.getFloat32(24, true), 26);
    assert.ok(Math.abs(p.getFloat32(0, true) + 0.16) < 1e-6);
    assert.equal(p.getUint32(20, true), 1);
    assert.equal(p.getUint32(24, true), 0);
```
<!-- END SNIPPET: tests/wasm.test.mjs -->

`DataView` reads numbers at byte positions. These checks confirm the expected width, height, pixel density, seed, camera angle, lights, and palette. Both graphics buffers must be 32 bytes.

The memory test warms up the module, then draws many more frames:

<!-- SNIPPET: tests/wasm.test.mjs -->
```javascript
    for (let i = 0; i < 100; i++) core.frame(i / 30, 800, 600);
    const warmed = core.memoryBytes;
    for (let i = 100; i < 1500; i++) {
      core.frame(i / 30, 800, 600);
      if (i % 100 === 0) core.setCard(core.card);
    }
    assert.ok(core.memoryBytes <= warmed + 65536, `${warmed} grew to ${core.memoryBytes}`);
  } finally { core.close(); }
```
<!-- END SNIPPET: tests/wasm.test.mjs -->

It changes the card repeatedly too. Memory may grow by at most one 65,536-byte Wasm page after warm-up. Separate tests exercise drag, pause, shake, reset, and picking projected presents.


A reset test changes the card and moves the scene, then calls `newCard()`:

<!-- SNIPPET: tests/wasm.test.mjs -->
```javascript
      const originalCard = core.card, originalScene = core.snapshot();
      core.setCard({ ...originalCard, recipient: 'Received name', memory: 'Private message', music: 2, palette: 2 });
      core.drag(0.2, 0.1); core.action(5); core.action(1);
      core.frame(1, 800, 600); core.frame(1.1, 800, 600);
      core.newCard();
      assert.deepEqual(core.card, originalCard);
      assert.deepEqual(core.snapshot(), originalScene);
      assert.equal(core.frame(2, 800, 600).params.length, 32);
      for (let i = 0; i < 10; i++) core.newCard();
      const warmed = core.memoryBytes;
      for (let i = 0; i < 40; i++) core.newCard();
      assert.ok(core.memoryBytes <= warmed + 65536, `${warmed} grew to ${core.memoryBytes}`);
```
<!-- END SNIPPET: tests/wasm.test.mjs -->

The complete card and scene must match their original defaults, including the reduced-motion setting. Repeated resets must also keep memory within one extra 65,536-byte Wasm page after warm-up.

## Test the link format

`tests/card-codec.test.mjs` checks that writing and reading a card preserves its values with compression both enabled and disabled. It also checks Unicode, malformed data, unsupported versions, text limits, and the GitHub Pages path.

A compressed input must not expand past the byte limit:

<!-- SNIPPET: tests/card-codec.test.mjs -->
```javascript
test('a compressed card cannot expand beyond the byte limit', async () => {
  const packed = await new Response(new Blob(['x'.repeat(100000)]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
  const encoded = Buffer.from(packed).toString('base64url');
  await assert.rejects(() => decodeCard(`#card=1z.${encoded}`), /too large/);
});
```
<!-- END SNIPPET: tests/card-codec.test.mjs -->

The input compresses 100,000 characters into a small payload. Reading it must reject the result as too large.

Old links must remain readable and silent:

<!-- SNIPPET: tests/card-codec.test.mjs -->
```javascript
  const legacy = ['Mira', 'Rahul', 'A greeting', 'Memory', 'Thanks', 'Wish', 0, 0.55, 1, 26];
  const hash = '#card=1j.' + Buffer.from(JSON.stringify(legacy)).toString('base64url');
  assert.equal((await decodeCard(hash)).music, 0);
  const missing = example(); delete missing.music;
  assert.equal(validateCard(missing).music, 0);
```
<!-- END SNIPPET: tests/card-codec.test.mjs -->

Other checks keep HTML-shaped messages as text, preserve the first sent link after later edits, and retain the selected tune in new links.


## Test photos and saved cards

`tests/photos.test.mjs` checks that photos keep their proportions without cropping or enlarging a small original:

<!-- SNIPPET: tests/photos.test.mjs -->
```javascript
test('the resize fits portrait, landscape, square, and narrow photos without enlarging them', () => {
  assert.equal(MAX_PHOTO_SIDE, 512);
  for (const [input, output] of [
    [[4000, 3000], [512, 384]], [[3000, 4000], [384, 512]],
    [[4000, 4000], [512, 512]], [[6000, 2000], [512, 171]],
    [[1, 4000], [1, 512]], [[4000, 1], [512, 1]], [[80, 60], [80, 60]], [[1, 1], [1, 1]],
  ]) assert.deepEqual(Object.values(fitPhoto(...input)), output);
  for (const input of [[0, 100], [-1, 10], [1.5, 4], [NaN, 4], [4, Infinity]]) assert.throws(() => fitPhoto(...input), /size/);
});
```
<!-- END SNIPPET: tests/photos.test.mjs -->

The cases include portraits, landscapes, squares, very narrow images, and a one-pixel image. The expected dimensions show both the 512-pixel maximum and whole-pixel rounding.

Another test writes every gray shade, then reads the bytes back:

<!-- SNIPPET: tests/photos.test.mjs -->
```javascript
test('one byte per pixel preserves all 256 gray shades at each supported shape', () => {
  for (const [width, height] of [[512, 384], [384, 512], [512, 512], [512, 1], [1, 512], [1, 1], [31, 23]]) {
    const pixels = Uint8Array.from({ length: width * height }, (_, i) => i % 256);
    const data = packGrayPhoto(pixels, width, height);
    assert.equal(data.length, Math.ceil(width * height * 4 / 3));
    assert.deepEqual(unpackPhoto({ data, width, height }), pixels);
  }
  assert.throws(() => packGrayPhoto([0], 512, 384), /match/);
  assert.throws(() => packGrayPhoto(Array(512 * 384).fill(256), 512, 384), /shade/);
  assert.throws(() => packGrayPhoto([NaN], 1, 1), /shade/);
});
```
<!-- END SNIPPET: tests/photos.test.mjs -->

There is one photo format with explicit dimensions. The bytes and encoded text must have the exact expected lengths. Other cases reject damaged data, unsupported shapes, invalid dimensions, and the wrong number of photo positions. `null` in one of the three positions means that present uses its stock picture.

The wrapper test loads compiled Wasm, saves words with photos, and reads the joined card. Reset must clear the card's `photos` entries and restore Blood's defaults. Bundled stock pictures remain available. The older text-only URL writer must reject a photo card instead of silently omitting its images.

`tests/worker.test.mjs` uses the Worker with local R2 storage and the shared SQLite counter. It saves and retrieves a complete card, gives a later edit another ID, and rejects invalid requests before they create files.

The largest photo case uses three 512 by 512 images and maximum-length Unicode text:

<!-- SNIPPET: tests/worker.test.mjs -->
```javascript
    await t.test('three full-grayscale photos and maximum text fit the bounded saved format', async () => {
      const data = packGrayPhoto(Uint8Array.from({ length: 262144 }, (_, i) => i % 256), 512, 512);
      const larger = { ...card, recipient: '🙂'.repeat(64), sender: '🙂'.repeat(64), greeting: '🙂'.repeat(280),
        memory: '🙂'.repeat(240), thanks: '🙂'.repeat(240), wish: '🙂'.repeat(240),
        photos: ['relief', 'bubble', 'swirl'].map(shape => ({ data, width: 512, height: 512, shape })) };
      const bytes = new TextEncoder().encode(JSON.stringify(larger)).length;
      assert.ok(bytes > 1048576 && bytes < MAX_SAVED_CARD_BYTES);
      const response = await send(larger); assert.equal(response.status, 201);
      const { id } = await response.json();
      const opened = await worker.dispatchFetch('https://card.test/cards/' + id);
      const body = await opened.text(); assert.ok(new TextEncoder().encode(body).length <= MAX_SAVED_CARD_BYTES);
      assert.deepEqual(JSON.parse(body).card, larger);
```
<!-- END SNIPPET: tests/worker.test.mjs -->

The server must accept that card, return it unchanged, and keep the saved record within the 1152 KiB limit.

A separate test asks for 110 reservations together:

<!-- SNIPPET: tests/worker.test.mjs -->
```javascript
      const responses = await Promise.all(Array.from({ length: 110 }, () => counter.fetch('https://quota/reserve', { method: 'POST' })));
      assert.equal(responses.filter(r => r.status === 204).length, 100);
      assert.equal(responses.filter(r => r.status === 429).length, 10);
```
<!-- END SNIPPET: tests/worker.test.mjs -->

Status 204 means the counter accepted a reservation. Status 429 means it refused one. The test requires 100 accepted requests and ten refusals. Simultaneous requests cannot each assume space remains. The check exercises the shared daily counter rather than only the page's button state.

`tools/worker-runtime.mjs` combines the Worker modules with esbuild and starts Miniflare, the local Worker runtime. It supplies R2 storage, the SQLite counter, and request limits. The tests close that runtime when they finish.

`tools/test-photos.mjs` operates sender and recipient pages in Chromium, Firefox, and WebKit. It uses generated patterns rather than personal images. The loader checks portrait, landscape, panorama, small, and one-pixel inputs.

The browser tests then share a landscape, portrait, and square together. A black strip on the left and white strip on the right must survive:

<!-- SNIPPET: tools/test-photos.mjs -->
```javascript
      assert.deepEqual(expected.photos.map(({ width, height }) => [width, height]), [[512, 384], [384, 512], [512, 512]]);
      assert.deepEqual(await page.evaluate(async photos => {
        const { unpackPhoto } = await import('./photo-data.js?v=1.2.4');
        return photos.map(photo => { const pixels = unpackPhoto(photo); return [pixels[0], pixels[photo.width - 1]]; });
      }, expected.photos), [[0, 255], [0, 255], [0, 255]]);
```
<!-- END SNIPPET: tools/test-photos.mjs -->

The received dimensions and edge values must match the sender's. The check catches cropping that would remove those strips.

Preview must create no stored card. After sharing, a fresh recipient reads the complete saved card:

<!-- SNIPPET: tools/test-photos.mjs -->
```javascript
      const received = await recipient.evaluate(() => window.christmasApp.snapshot());
      assert.deepEqual(received.card, expected); assert.equal(received.opened, 0); assert.equal(received.music.playing, 0);
      await recipient.locator('[data-gift="0"]').click();
      await recipient.locator('#gift-photo canvas[data-photo-ready="true"]').waitFor();
```
<!-- END SNIPPET: tools/test-photos.mjs -->

Before opening presents, the photo suite also checks the finished card's music control:

<!-- SNIPPET: tools/test-photos.mjs -->
```javascript
      assert.equal((await page.evaluate(() => christmasApp.snapshot().card)).music, 1);
      assert.equal((await page.evaluate(() => christmasApp.snapshot().music)).playing, 0);
      assert.equal(await page.getByRole('button', { name: 'Play Jingle Bells', exact: true }).isVisible(), true);
      assert.equal(await page.locator('select:visible').count(), 0, 'The home page is a finished card, with no song chooser.');
      assert.equal(await page.locator('#music-controls a').count(), 0);
```
<!-- END SNIPPET: tools/test-photos.mjs -->

Jingle Bells must be attached while playback is stopped. The card's playback area must show one **Play music** button, without a selector or download link. The recipient likewise starts with closed presents and music stopped. The suite also turns each photo shape, restores a stock photo, resets to a fresh card, and reloads a saved card.

The framing check uses the app's real photo styles on a phone, a short phone, and a desktop. It draws a maximum-size square in each shape at seven angles, including both edge-on views:

<!-- SNIPPET: tools/test-photos.mjs -->
```javascript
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
```
<!-- END SNIPPET: tools/test-photos.mjs -->

The outer rows and columns must contain only the background colour. Photo pixels there set `clipped` to true.

The front-facing flat picture also checks the middle for lines between triangle pieces:

<!-- SNIPPET: tools/test-photos.mjs -->
```javascript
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
```
<!-- END SNIPPET: tools/test-photos.mjs -->

That photo has the same gray value everywhere. A middle pixel more than one shade away from 64 sets `seams` to true. Both checks must stay false:

<!-- SNIPPET: tools/test-photos.mjs -->
```javascript
      assert.deepEqual(framing.frames.filter(frame => frame.clipped || frame.seams), [], 'Turning must keep the photo inside its frame, without grid lines across a flat picture.');
```
<!-- END SNIPPET: tools/test-photos.mjs -->

If saving fails, the existing photos and address must remain intact, and Share must become usable again. Timing checks hold an incoming response while **Make your own** starts a fresh card. Another check holds two save responses and releases the older one first:

<!-- SNIPPET: tools/test-photos.mjs -->
```javascript
releaseOld(); await firstDone;
assert.equal(await loading.locator('#share-card').isDisabled(), true);
releaseNew(); await loading.locator('#share-dialog[open]').waitFor();
```
<!-- END SNIPPET: tools/test-photos.mjs -->

Share must stay disabled while the newer save is pending. An old response must not restore a previous card, replace its address, or enable the button. These checks use controlled local responses instead of consuming public save slots.

Run the local checks from the project root:

```sh
node --test tests/photos.test.mjs tests/worker.test.mjs
node tools/test-photos.mjs
```

The local browser run covers all three engines. The public smoke run uses Chromium and WebKit to stay within the production save rate. These tests check browser behaviour, not a physical phone.

## Test picture text layout

`tests/picture.test.mjs` gives the wrapping function a simple width measurement so line breaks are predictable:

<!-- SNIPPET: tests/picture.test.mjs -->
```javascript
const context = { measureText: text => ({ width: Array.from(text).length * 10 }) };
test('picture wrapping preserves paragraphs and splits long words', () => {
  assert.deepEqual(wrap(context, 'A quiet day\n\nSnow', 80), ['A quiet', 'day', '', 'Snow']);
  assert.deepEqual(wrap(context, 'abcdefghij', 40), ['abcd', 'efgh', 'ij']);
});
```
<!-- END SNIPPET: tests/picture.test.mjs -->

The expected list keeps the empty paragraph. It splits an overlong word into pieces that fit.

A second test checks combined emoji and accented letters:

<!-- SNIPPET: tests/picture.test.mjs -->
```javascript
test('picture wrapping keeps combined emoji and accents together', () => {
  const family = '👨‍👩‍👧‍👦';
  assert.deepEqual(wrap(context, family + family, 80), [family, family]);
  assert.deepEqual(wrap(context, 'e\u0301e\u0301', 20), ['e\u0301', 'e\u0301']);
});
```
<!-- END SNIPPET: tests/picture.test.mjs -->

The layout tests check text wrapping in isolation. The browser suite separately downloads actual PNG files, checks their dimensions, and saves examples for inspection.

## Check the MIDI files

`tests/music.test.mjs` reads each generated file and compares it with the identified score data:

<!-- SNIPPET: tests/music.test.mjs -->
```javascript
  test(score.title + ' is a real, bounded MIDI transcription of its old score', () => {
    const bytes = readFileSync(new URL('../web/music/' + score.file, import.meta.url));
    assert.equal(bytes.subarray(0, 4).toString(), 'MThd');
    const midi = readMidi(bytes);
    assert.deepEqual(midi.notes.map(note => note.note), score.notes.map(note => note[0]));
    const expected = score.notes.reduce((sum, note) => sum + note[1], 0) * 60 / score.bpm;
    assert.ok(Math.abs(midi.duration - expected) < 0.0001);
    assert.ok(midi.duration >= 7.99 && midi.duration < 12);
    assert.ok(score.year <= 1930);
    assert.equal(TUNES[score.id].file, 'music/' + score.file);
```
<!-- END SNIPPET: tests/music.test.mjs -->

`MThd` is the MIDI header. The pitch sequence must match the score, and the total duration must match its beat lengths and tempo. The tune table must point to that file.

Further checks require continuous timing and reject damaged headers, oversized input, missing note endings, and unfinished tracks. The tests read and check the generated MIDI bytes.

A playback test holds a file request, stops the tune, then lets the failed response arrive:

<!-- SNIPPET: tests/music.test.mjs -->
```javascript
    const playing = canceled.play(1);
    canceled.stop();
    release({ ok: false });
    await assert.doesNotReject(playing);
    assert.equal(canceled.snapshot().playing, 0);
    assert.equal(canceled.snapshot().loading, false);
    globalThis.fetch = async () => ({ ok: false });
    const current = createMusicPlayer();
    try { await assert.rejects(current.play(1), /could not load/); }
    finally { await current.close(); }
```
<!-- END SNIPPET: tests/music.test.mjs -->

The stopped attempt must finish without reporting an error. A failure from the current attempt must still reject with a useful message. The test uses a small replacement for the audio context, the browser object that manages sound. The test produces no sound.


## Drive the website in browser engines

`tools/test-browser.mjs` uses Playwright to click, type, drag, and download from the built website. It opens the shared link in a fresh recipient page:

<!-- SNIPPET: tools/test-browser.mjs -->
```javascript
    await screenshot(page, 'edited-card.png');
    await savePicture(page, 'webgpu');
    const recipient = await context.newPage();
    recipient.on('pageerror', error => errors.push(error.message));
```
<!-- END SNIPPET: tools/test-browser.mjs -->

Keyboard navigation must keep that link intact through a reload:

<!-- SNIPPET: tools/test-browser.mjs -->
```javascript
    await ready(recipient, link);
    assert.equal(await recipient.locator('#recipient').innerText(), 'Mira 🎄');
    await recipient.locator('#skip-card').focus();
    await recipient.keyboard.press('Enter');
    assert.equal(recipient.url(), link);
    assert.equal(await recipient.evaluate(() => document.activeElement.id), 'card-letter');
    await recipient.reload(); await recipient.locator('body[data-ready="true"]').waitFor();
```
<!-- END SNIPPET: tools/test-browser.mjs -->

The recipient then opens the presents and starts a fresh card:

<!-- SNIPPET: tools/test-browser.mjs -->
```javascript
    assert.deepEqual(await recipient.evaluate(() => christmasApp.snapshot().card), card);
    check(true, 'Keyboard skip focuses the greeting and preserves the card link through reload');
    for (let i = 0; i < 3; i++) {
      await recipient.locator(`[data-gift="${i}"]`).click();
      assert.equal(await recipient.locator('#gift-message').innerText(), card[['memory', 'thanks', 'wish'][i]]);
      await recipient.getByRole('button', { name: 'Back to the globe' }).click();
    }
    check((await recipient.evaluate(() => christmasApp.snapshot().opened)) === 7, 'A fresh recipient opens every message from the URL');
    await checkNewCard(recipient, base, first.card, 'Chromium');
    await ready(recipient, link);
    assert.deepEqual(await recipient.evaluate(() => christmasApp.snapshot().card), card);
```
<!-- END SNIPPET: tools/test-browser.mjs -->

Before resetting, each present must show the message read from the link, and the opened flags must reach 7. The same link is opened again after the reset to confirm its original card is unchanged.


The `checkNewCard` helper tests the two editor actions separately:

<!-- SNIPPET: tools/test-browser.mjs -->
```javascript
  await activate(page.getByRole('button', { name: 'Edit this card' }));
  assert.equal(await page.locator('#editor-dialog').getByLabel('To', { exact: true }).inputValue(), received.recipient);
  assert.equal(page.url(), originalURL);
  await activate(page.getByRole('button', { name: 'Close the card editor' }));
  await activate(page.getByRole('button', { name: 'Make your own' }));
  const fresh = await page.evaluate(() => christmasApp.snapshot());
  assert.deepEqual(fresh.card, defaults);
  assert.equal(fresh.opened, 0); assert.equal(fresh.shake, 0); assert.equal(fresh.music.playing, 0);
  assert.equal(fresh.paused, await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches));
  assert.ok(Math.abs(fresh.yaw + 0.16) < 1e-6 && Math.abs(fresh.pitch - 0.23) < 1e-6 && fresh.zoom === 1);
  assert.equal(page.url(), new URL(base).origin + new URL(base).pathname);
  assert.equal(await page.locator('#editor-dialog').getByLabel('To', { exact: true }).inputValue(), defaults.recipient);
  check(true, label + ' Make your own clears the URL and received data; Edit this card keeps them');
  await activate(page.getByRole('button', { name: 'Close the card editor' }));
  await page.reload(); await page.locator('body[data-ready="true"]').waitFor();
  assert.deepEqual(await page.evaluate(() => christmasApp.snapshot().card), defaults);
  check(true, label + ' reload after starting a new card cannot restore the received messages');
```
<!-- END SNIPPET: tools/test-browser.mjs -->

**Edit this card** must keep the received values and address. **Make your own** must restore all defaults, stop music, reset the camera and presents, and clear the fragment and query. Reloading after closing the editor must keep that fresh card. The helper runs on desktop Chrome, phone touch input, Firefox, and WebKit.


The browser suite also holds link work until after a fresh card starts:

<!-- SNIPPET: tools/test-browser.mjs -->
```javascript
      if (operation === 'preview') await page.getByRole('button', { name: 'Close the card editor' }).click();
      await page.getByRole('button', { name: 'Make your own' }).click();
      await page.evaluate(name => cardStreams[name].release(), stream);
      await page.waitForFunction(name => cardStreams[name].flushed, stream);
      await page.waitForTimeout(100);
      assert.equal(page.url(), new URL(base).origin + new URL(base).pathname);
      assert.deepEqual(await page.evaluate(() => christmasApp.snapshot().card), defaults);
      assert.equal(await page.locator('#editor-dialog').getByLabel('To', { exact: true }).inputValue(), defaults.recipient);
      assert.equal(await page.locator('#share-dialog').evaluate(dialog => dialog.open), false);
      assert.equal(await page.locator('#share-url').inputValue(), '');
      check(true, 'A delayed ' + operation + ' cannot restore old messages or a URL after Make your own');
```
<!-- END SNIPPET: tools/test-browser.mjs -->

The same check runs for sharing, previewing, and decoding a compressed link. The delayed work must leave the default card, base address, empty share field, and fresh editor unchanged.

Another branch types a new name while preview is still waiting:

<!-- SNIPPET: tools/test-browser.mjs -->
```javascript
      if (operation === 'edited-preview') {
        await page.locator('#editor-dialog').getByLabel('To', { exact: true }).fill('Newer typed name');
        await page.evaluate(name => cardStreams[name].release(), stream);
        await page.waitForFunction(name => cardStreams[name].flushed, stream);
        await page.waitForFunction(() => document.getElementById('editor-error').textContent.includes('draft changed'));
        assert.equal(page.url(), base + hash);
        assert.deepEqual(await page.evaluate(() => christmasApp.snapshot().card), received);
        assert.equal(await page.locator('#editor-dialog').evaluate(dialog => dialog.open), true);
        assert.equal(await page.locator('#editor-dialog').getByLabel('To', { exact: true }).inputValue(), 'Newer typed name');
        check(true, 'Typing during a pending preview keeps the latest draft and the current card intact');
```
<!-- END SNIPPET: tools/test-browser.mjs -->

The editor must keep the newer name and ask for another preview. The previous card and address must stay unchanged until that newer draft is saved.

A separate check clears the fragment directly:

<!-- SNIPPET: tools/test-browser.mjs -->
```javascript
    await page.evaluate(() => { location.hash = ''; });
    await page.waitForFunction(() => christmasApp.snapshot().card.recipient === 'You');
    assert.deepEqual(await page.evaluate(() => christmasApp.snapshot().card), defaults);
    assert.equal(new URL(page.url()).hash, '');
    check(true, 'Clearing the fragment directly resets the visible card too');
```
<!-- END SNIPPET: tools/test-browser.mjs -->

The visible card must return to its defaults too.

The suite separately delays `app.js` and `app.wasm` to test the skip button before either file has finished loading:

<!-- SNIPPET: tools/test-browser.mjs -->
```javascript
  for (const asset of ['app.js', 'app.wasm']) {
    const loading = await context.newPage();
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    try {
      await loading.route('**/' + asset + '*', async route => { await gate; await route.continue(); });
      const requested = loading.waitForRequest('**/' + asset + '*');
      await loading.goto(base + hash, { waitUntil: 'commit' });
      await requested;
      await loading.locator('#skip-card').focus(); await loading.keyboard.press('Enter');
      assert.equal(loading.url(), base + hash);
      if (asset === 'app.wasm') assert.equal(await loading.evaluate(() => document.activeElement.id), 'card-letter');
      release();
      await loading.locator('body[data-ready="true"]').waitFor();
      assert.equal(await loading.evaluate(() => christmasApp.snapshot().card.recipient), card.recipient);
      check(true, 'Keyboard skip preserves the personal URL while ' + asset + ' is still loading');
    } finally { release(); await loading.close(); }
  }
```
<!-- END SNIPPET: tools/test-browser.mjs -->

`gate` is the test's waiting point. The request handler waits there before allowing the delayed file through. After Enter, the address must still hold the same card. When JavaScript is ready but Wasm is waiting, the letter must also have focus. The test releases the delayed file and checks that the same recipient loads.

The suite also tests keyboard controls, editor changes, clipboard copying, the explicit illustration, reduced motion, and phone-sized touch input. It checks long Unicode greetings in PNG downloads and prevents horizontal page overflow.

On a WebGPU run, it deliberately loses the device while picture capture waits:

<!-- SNIPPET: tools/test-browser.mjs -->
```javascript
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
```
<!-- END SNIPPET: tools/test-browser.mjs -->

The download must recover through WebGL 2 and preserve every card field. This tests the failure that could otherwise replace a 3D picture with a blank or different image.

Another touch test loses the graphics device during a drag. It checks that the replacement canvas permits vertical scrolling, then finishes the gesture and opens a present by touch. Closing a present must restore focus to its opener.

When WebGPU is available, the suite draws an 8 by 8 image and compares it with Blood's CPU reference:

<!-- SNIPPET: tools/test-browser.mjs -->
```javascript
  const differences = actual.map((value, i) => Math.abs(value - reference[i]));
  const mean = differences.reduce((a, b) => a + b, 0) / differences.length;
  const max = Math.max(...differences);
  check(mean < 3 && max < 30, `Actual GPU agrees with Blood CPU reference: mean ${mean.toFixed(3)}, max ${max}`);
  report.gpuReference = { mean, max, pixels: 64 };
```
<!-- END SNIPPET: tools/test-browser.mjs -->

`mean` is the average absolute byte difference. The `max` value is the largest. A small reference image catches shader or layout mistakes but cannot prove every pixel at every size.

The Mac checks require real WebGPU. The verified local setup uses Google Chrome. The [setup instructions](run.md#run-the-checks) describe that choice.

## Compare the 3D paths and test music

`tools/test-compatibility.mjs` disables WebGPU before opening the card in Chromium, Firefox, and WebKit. WebGPU and WebGL 2 are browser graphics interfaces. Each engine must keep the 3D scene through WebGL 2:

<!-- SNIPPET: tools/test-compatibility.mjs -->
```javascript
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
```
<!-- END SNIPPET: tools/test-compatibility.mjs -->

The suite also checks a refused WebGPU adapter and a lost WebGL context. A startup failure must be recorded in diagnostics, rather than hidden behind a misleading success.

Each engine compares an 8 by 8 WebGL image with the CPU reference. WebGL returns rows from the bottom, so the test reverses them before comparing. It also checks that capturing the image returns those same pixels.

In a Chromium page with both methods available, three 128 by 96 scenes vary the camera, palette, and lights. This check enforces the comparison limits:

<!-- SNIPPET: tools/test-compatibility.mjs -->
```javascript
  for (const result of results) {
    const previews = result.previews; delete result.previews;
    console.log('Scene comparison', JSON.stringify(result));
    if (result.mean >= 1.5 || result.badFraction >= 0.01) {
      for (const [i, data] of previews.entries()) writeFileSync(join(root, 'build/compare-' + result.palette + '-' + i + '.png'), Buffer.from(data.split(',')[1], 'base64'));
    }
    report.pixels.push({ engine: 'chromium', comparison: 'WebGPU vs WebGL', ...result });
    check(result.mean < 1.5 && result.badFraction < 0.01, 'WebGPU and WebGL keep the same artwork for palette ' + result.palette);
  }
```
<!-- END SNIPPET: tools/test-compatibility.mjs -->

A channel is one pixel's red, green, blue, or opacity value, from 0 to 255. The average channel difference must stay below 1.5. Fewer than 1% may differ by more than 24. The tiny CPU comparison requires an average below 3 and a maximum below 30.

These limits permit small differences in numerical calculations between graphics implementations. They do not promise identical output on every device.


Music checks begin with the attached tune stopped and one small playback control on the card. Changing the editor draft must update its MIDI download:

<!-- SNIPPET: tools/test-compatibility.mjs -->
```javascript
  check((await page.evaluate(() => christmasApp.snapshot().music)).state === 'not-started', name + ' waits for the recipient before starting audio');
  await page.bringToFront();
  check(await page.locator('#music-controls').isVisible() && await page.locator('select:visible').count() === 0,
    name + ' presents one attached tune with a discreet play control, not a home chooser');
  await page.getByRole('button', { name: 'Edit this card' }).click();
  await page.getByLabel('Christmas music').selectOption('2');
  check(await page.locator('#midi-download').getAttribute('href') === 'music/silent-night.mid', name + ' editor MIDI download follows the draft tune');
  await page.getByRole('button', { name: 'Preview music', exact: true }).click();
```
<!-- END SNIPPET: tools/test-compatibility.mjs -->

After applying Silent Night, the card's playback button must play and stop that attached tune:

<!-- SNIPPET: tools/test-compatibility.mjs -->
```javascript
  await page.getByRole('button', { name: 'Play Silent Night', exact: true }).click();
  await page.waitForFunction(() => christmasApp.snapshot().music.playing === 2, null, { polling: 50 });
  await page.locator('#play-music').click();
  check((await page.evaluate(() => christmasApp.snapshot().music)).playing === 0, name + ' recipient can play and stop the tune');
```
<!-- END SNIPPET: tools/test-compatibility.mjs -->

The **No music** case checks both editor and card:

<!-- SNIPPET: tools/test-compatibility.mjs -->
```javascript
  await page.getByRole('button', { name: 'Edit this card' }).click();
  await page.getByLabel('Christmas music').selectOption('0');
  check(await page.locator('#preview-music').isDisabled() && await page.locator('#midi-download').isHidden(), name + ' No music disables preview and hides the editor download');
  await page.getByRole('button', { name: 'Preview my card' }).click();
  await page.locator('#editor-dialog').waitFor({ state: 'hidden' });
  check(await page.locator('#music-controls').isHidden() && (await page.evaluate(() => christmasApp.snapshot().music)).playing === 0,
    name + ' an explicitly quiet card keeps its home page silent');
```
<!-- END SNIPPET: tools/test-compatibility.mjs -->

Preview must be disabled and the editor download hidden. Applying that choice must hide the card's playback control and leave playback stopped.

The sound calculation is also checked without speakers:

<!-- SNIPPET: tools/test-compatibility.mjs -->
```javascript
    for (const tune of TUNES.filter(tune => tune.file)) {
      const midi = readMidi(await (await fetch(new URL(tune.file, base))).arrayBuffer());
      const rate = 22050, frames = Math.ceil((midi.duration + 0.3) * rate);
      const offline = new OfflineAudioContext(1, frames, rate);
      scheduleMidi(offline, midi, offline.destination, 0);
      const audio = await offline.startRendering(), samples = audio.getChannelData(0);
      let energy = 0, peak = 0;
      for (const sample of samples) { energy += sample * sample; peak = Math.max(peak, Math.abs(sample)); }
      results.push({ id: tune.id, duration: midi.duration, rms: Math.sqrt(energy / samples.length), peak, rate,
```
<!-- END SNIPPET: tools/test-compatibility.mjs -->

`OfflineAudioContext` calculates samples into memory instead of sending them to an audio device. The test measures average signal strength and peak level to confirm that the tune is present. It must stay below clipping, the level where sound would be cut off.

The compatibility suite also downloads a PNG in every engine and confirms that the renderer stays on WebGL 2:

<!-- SNIPPET: tools/test-compatibility.mjs -->
```javascript
    await compareReference(page, base, name);
    await page.screenshot({ path: join(root, 'build/compatible-' + name + '.png'), fullPage: true });
    await page.locator('[data-gift="0"]').click();
    assert.equal(await page.locator('#gift-message').innerText(), card.memory);
    await page.getByRole('button', { name: 'Back to the globe' }).click();
    await musicChecks(page, name, base);
    const [download] = await Promise.all([
```
<!-- END SNIPPET: tools/test-compatibility.mjs -->

After building the site, run this suite alone with:

```sh
node tools/test-compatibility.mjs
```

`npm run verify` runs this suite as part of its full sequence.

## Check the guide and publishing inputs

`tests/snippets.test.mjs` tests the helper that checks nearby examples. Invented values and gaps must fail:

<!-- SNIPPET: tests/snippets.test.mjs -->
```javascript
test('a changed value or an invented gap cannot silently leave a stale teaching snippet', () => {
  assert.throws(() => checkSnippets(block('pub music: u32 = 7'), read), /no longer matches/);
  assert.throws(() => checkSnippets(block('pub struct Card {\n...\n}'), read), /no longer matches/);
});
```
<!-- END SNIPPET: tests/snippets.test.mjs -->

Other checks cover allowed paths, broken markers, empty snippets, common indentation, and preserved indentation within YAML. A whole-file listing can display the helper's source without being mistaken for another teaching excerpt.

Verification then builds the guide and site, and runs all three browser suites:

<!-- SNIPPET: tools/verify.mjs -->
```javascript
run('npm', ['run', 'docs'], root);
run('node', ['tools/site.mjs'], root);
run('node', ['tools/test-compatibility.mjs'], root);
run('node', ['tools/test-browser.mjs'], root);
```
<!-- END SNIPPET: tools/verify.mjs -->

The strict Smalldocs build refuses missing local links and assets. The site assembler refuses caches and symbolic links. A final scan checks rendered resource and anchor links.

## Know the scope of a result

The saved reports identify the operating system, browser engines, checks, and drawing methods for one run:

<!-- SNIPPET: tools/verify.mjs -->
```javascript
const browsers = JSON.parse(readFileSync(root + '/build/browser-results.json'));
const build = JSON.parse(readFileSync(root + '/web/build.json'));
writeFileSync(root + '/web/verification.json', JSON.stringify({
  checkedAt: new Date().toISOString(), platform: `${platform()} ${release()} ${arch()}`,
  compiler: build.compiler, wasm: build.wasm, blood: ['fresh native tests', 'check', 'lint', 'native preparation program', 'Wasm build'],
  javascript: 'node --test tests/*.test.mjs', browsers,
  compatibility: JSON.parse(readFileSync(root + '/build/compatibility-results.json')),
  photos: JSON.parse(readFileSync(root + '/build/photo-results.json')),
}, null, 2) + '\n');
```
<!-- END SNIPPET: tools/verify.mjs -->

Local reports are `build/browser-results.json` and `build/compatibility-results.json`. Screenshots, exported pictures, and audio checks stay under ignored `build/`. The combined `web/verification.json` is published beside the app.

Linux uses CPU graphics. Chromium uses SwiftShader, and Firefox uses Mesa on a virtual display. The private audio output in `tools/test-linux.sh` lets browser audio start without a physical sound device. Its [build explanation](build.md#give-linux-tests-a-screen-and-sound-output) includes the script and cleanup.

The local browser checks use Chrome on the Mac plus Playwright's Firefox and WebKit engines. The touch tests use phone-sized browser contexts. The compatibility suite also uses WebKit with iPhone 11 emulation.

No physical iPhone was connected for these runs. Emulation does not check that phone's graphics driver or speaker. The published report records what a completed verification tested.

Blood prepares and emits Metal source, but this project does not run a native Mac window. The tests do not run Metal on the Mac. The shipped app is the browser version.

A shader can also pass Blood checks and fail in the browser. During development, WebGPU rejected a variable named `target` because WGSL reserves that word. The source now uses `look_at`. Running the actual drawing program catches failures a source-only check cannot.

## Read the complete files

The excerpts above come from these files. Each listing below is the whole file used by the build. You can also download it as plain text.

### model_tests.blood

[Download model_tests.blood](source/model_tests.blood.txt).

<!-- SOURCE: model_tests.blood -->
```blood
namespace christmas

test "default card is valid" {
    let c = default_card()
    assert valid_card(c)
    assert c.lights
    assert c.palette == 0
    assert c.music == 1
}

test "card text limits count Unicode characters" {
    assert text_fits("雪🎄", 2)
    assert !text_fits("雪🎄", 1)
    let c = default_card()
    c.recipient = "  "
    assert !valid_card(c)
    c.recipient = "雪"
    assert valid_card(c)
    c.greeting = std.text.join(["a" for _i in 0..281], "")
    assert !valid_card(c)
}

test "card choices reject invalid numbers" {
    let c = default_card()
    c.palette = 3
    assert !valid_card(c)
    c.palette = 1
    c.snow = std.f32.NAN
    assert !valid_card(c)
    c.snow = 1.01
    assert !valid_card(c)
    c.snow = 0.0
    c.seed = 65536
    assert !valid_card(c)
    c.seed = 65535
    assert valid_card(c)
}

test "drag wraps yaw and limits pitch" {
    let s = Scene.new(false)?
    for _i in 0..50 { s.drag(0.9, 1.0) }
    assert s.yaw >= -std.f32.PI && s.yaw <= std.f32.PI
    assert s.pitch == 0.75
    s.drag(0.0, -1.0)
    assert s.pitch == 0.08
    let yaw = s.yaw
    s.drag(std.f32.NAN, 0.3)
    assert s.yaw == yaw
}

test "clock ignores backwards and non finite timestamps" {
    let s = Scene.new(false)?
    s.advance(10.0)
    assert s.time == 0.0
    s.advance(10.05)
    let first = s.time
    assert first > 0.04 && first < 0.06
    s.advance(9.0)
    s.advance(std.f32.NAN)
    assert s.time == first
    s.advance(100.0)
    assert s.time < 0.16
}

test "pause stops time and shake decay" {
    let s = Scene.new(true)?
    s.shake = 0.8
    s.advance(0.0)
    s.advance(0.1)
    assert s.time == 0.0 && s.shake == 0.8
    assert s.act(2, 0.0)
    s.advance(0.2)
    assert s.time > 0.09 && s.shake < 0.8
}

test "shake is an explicit request for motion" {
    let s = Scene.new(true)?
    assert s.act(1, 0.0)
    assert s.shake == 1.0 && !s.paused
    s.advance(0.0)
    for i in 1..61 { s.advance(i.to_f32() * 0.1) }
    assert s.shake == 0.0
}

test "gift actions are independent and idempotent" {
    let s = Scene.new(false)?
    assert s.act(5, 0.0)
    assert s.act(5, 0.0)
    assert s.opened == 1
    assert s.act(7, 0.0)
    assert s.opened == 5
    assert s.act(6, 0.0)
    assert s.opened == 7
    assert !s.act(99, 0.0)
}

test "zoom and reset keep a usable view" {
    let s = Scene.new(false)?
    assert s.act(8, 100.0)
    assert s.zoom == 1.3
    assert s.act(8, -100.0)
    assert s.zoom == 0.8
    assert !s.act(8, std.f32.NAN)
    s.drag(0.2, 0.2)
    assert s.act(3, 0.0)
    assert s.yaw == -0.16 && s.pitch == 0.23 && s.zoom == 1.0
}

test "camera basis is orthonormal" {
    let c = camera(-0.16, 0.23, 1.0)
    assert (c.forward.length() - 1.0).abs() < 0.00001
    assert (c.up.length() - 1.0).abs() < 0.00001
    assert c.forward.dot(c.right).abs() < 0.00001
    assert c.right.dot(c.up).abs() < 0.00001
}

test "ray box handles a parallel ray" {
    let size = math.Vec3.splat(1.0)
    let center = math.Vec3.ZERO
    assert box_hit(math.Vec3.new(0.0, 0.0, 3.0), math.Vec3.NEG_Z, center, size) == 2.0
    assert box_hit(math.Vec3.new(3.0, 0.0, 3.0), math.Vec3.NEG_Z, center, size) == 100.0
}

test "gift projection and picking agree" {
    let s = Scene.new(false)?
    for i in 0u32..3u32 {
        let p = project(s, i, 900.0, 700.0)
        assert pick(s, p.x, p.y, 900.0, 700.0) == i + 1
    }
    assert pick(s, -1.0, 10.0, 900.0, 700.0) == 0
    assert pick(s, 450.0, 350.0, 0.0, 700.0) == 0
    assert pick(s, std.f32.NAN, 1.0, 900.0, 700.0) == 0
}

test "particles stay finite and repeat for one seed" {
    for i in 0u32..96u32 {
        let p = snow_position(i, 12.0, 0.7, 26)
        assert p.is_finite()
        assert p.y >= 0.0 && p.y < 1.0
        assert p == snow_position(i, 12.0, 0.7, 26)
    }
}

test "tree blocks a present on the far side" {
    let s = Scene.new(false)?
    s.yaw = std.f32.PI
    let p = project(s, 0, 900.0, 700.0)
    assert pick(s, p.x, p.y, 900.0, 700.0) == 0
}

test "scene shader has the agreed data layout" {
    let s = Scene.new(false)?
    assert s.shader.schema.params.len() == 8
    assert s.shader.schema.size == 32
    assert shader.pack_params(s.shader.schema, s.param_values()).len() == 32
    assert s.shader.wgsl.contains("fn shader_fs")
    assert s.shader.msl()?.contains("shader_fs")
}

test "card JSON round trip keeps all messages" {
    let a = default_card()
    a.recipient = "世界 🎄"
    a.memory = "A snowy walk.\nAnd a warm drink."
    let b = std.json.decode<Card>(std.json.encode(a))?
    assert b.recipient == a.recipient && b.memory == a.memory && b.wish == a.wish
    assert valid_card(b)
}

test "exported handles reject closed cards" {
    let h = open_card(false)
    assert h != 0
    assert scene_action(h, 5, 0.0)
    assert close_card(h)
    assert !close_card(h)
    assert !scene_action(h, 1, 0.0)
    assert !scene_drag(h, 0.2, 0.1)
    assert !reset_card(h, true)
    assert scene_pick(h, 1.0, 1.0, 100.0, 100.0) == 0
}

test "reset starts a fresh card and keeps the prepared shader" {
    for reduced in [false, true] {
        let h = open_card(false)
        assert h != 0
        defer { let _ = close_card(h) }
        let card = default_card()
        card.recipient = "Received name"
        card.memory = "Private message"
        card.music = 2
        assert set_card(h, std.bytes.of_str(std.json.encode(card))) == 0
        assert scene_action(h, 5, 0.0)
        assert scene_action(h, 1, 0.0)
        assert scene_drag(h, 0.2, 0.1)
        assert reset_card(h, reduced)
        let .Some(s) = std.hot.try_box_take<Scene>(h) else { assert false; return }
        defer { std.hot.box_put<Scene>(h, move s) }
        assert s.card.recipient == "You" && s.card.music == 1
        assert s.card.memory == default_card().memory
        assert s.opened == 0 && s.time == 0.0 && s.last == -1.0 && s.shake == 0.0
        assert s.yaw == -0.16 && s.pitch == 0.23 && s.zoom == 1.0
        assert s.paused == reduced
        assert s.shader.schema.size == 32 && s.shader.wgsl.contains("fn shader_fs")
    }
}

test "invalid card input leaves the current card intact" {
    let h = open_card(false)
    defer { let _ = close_card(h) }
    let bad = std.bytes.of_str("{broken}")
    assert set_card(h, bad) == 1
    let c = default_card()
    c.palette = 4
    assert set_card(h, std.bytes.of_str(std.json.encode(c))) == 1
    c.palette = 2
    assert set_card(h, std.bytes.of_str(std.json.encode(c))) == 0
}

test "short output buffers are refused" {
    let h = open_card(false)
    defer { let _ = close_card(h) }
    let bytes: Vec<u8> = [0u8 for _i in 0..8]
    let empty: Vec<u8> = []
    let floats: Vec<f32> = [0.0 for _i in 0..2]
    assert scene_frame(h, 1.0, 100, 100, 1.0, mut bytes, mut empty) == 3
    assert scene_snapshot(h, mut floats) == 0
    assert read_card(h, mut bytes) == 0
}

test "music choices are bounded and survive JSON" {
    let card = default_card()
    for choice in 0u32..3u32 {
        card.music = choice
        assert valid_card(card)
        let text = std.json.encode(card)
        let again = std.json.decode<Card>(text)?
        assert again.music == choice
    }
    card.music = 3
    assert !valid_card(card)
}
```
<!-- END SOURCE: model_tests.blood -->

### tests/wasm.test.mjs

[Download tests/wasm.test.mjs](source/tests/wasm.test.mjs.txt).

<!-- SOURCE: tests/wasm.test.mjs -->
```javascript
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { openBlood } from '../web/blood.js';

const bytes = readFileSync(new URL('../web/app.wasm', import.meta.url));
const open = options => openBlood({ bytes, ...options });

test('published Wasm has no imports and matches its build record', () => {
  assert.ok(WebAssembly.validate(bytes));
  assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(bytes)), []);
  const manifest = JSON.parse(readFileSync(new URL('../web/build.json', import.meta.url)));
  assert.equal(manifest.wasm.sha256, createHash('sha256').update(bytes).digest('hex'));
  assert.equal(manifest.wasm.bytes, bytes.length);
  assert.equal(manifest.webgl.sha256, createHash('sha256').update(readFileSync(new URL('../web/scene-gl.json', import.meta.url))).digest('hex'));
  for (const input of manifest.inputs) {
    const source = readFileSync(new URL('../' + input.path, import.meta.url));
    assert.equal(input.sha256, createHash('sha256').update(source).digest('hex'), `Stale Wasm input: ${input.path}`);
  }
});
test('Wasm owns the card and round trips Unicode messages', async () => {
  const core = await open();
  try {
    assert.equal(core.card.recipient, 'You');
    const card = { ...core.card, recipient: 'Mira 🎄', memory: 'A walk in the snow.\n谢谢。', lights: false, palette: 2, music: 2 };
    core.setCard(card);
    assert.deepEqual(core.card, card);
    assert.equal(core.snapshot().lights, false);
    assert.equal(core.snapshot().palette, 2);
  } finally { core.close(); }
});
test('real Wasm packs the frame and shader settings into 32 byte buffers', async () => {
  const core = await open();
  try {
    const { frame, params } = core.frame(1, 900, 700, 1.5);
    assert.equal(frame.length, 32); assert.equal(params.length, 32);
    const f = new DataView(frame.buffer), p = new DataView(params.buffer);
    assert.equal(f.getFloat32(0, true), 900); assert.equal(f.getFloat32(4, true), 700);
    assert.equal(f.getFloat32(12, true), 1.5); assert.equal(f.getFloat32(24, true), 26);
    assert.ok(Math.abs(p.getFloat32(0, true) + 0.16) < 1e-6);
    assert.equal(p.getUint32(20, true), 1);
    assert.equal(p.getUint32(24, true), 0);
    core.action(7);
    const next = core.frame(1.05, 900, 700);
    assert.equal(new DataView(next.params.buffer).getUint32(28, true), 4);
  } finally { core.close(); }
});
test('real Wasm handles drag, pause, shake and reset', async () => {
  const core = await open({ reduced: true });
  try {
    core.frame(0, 800, 600); core.frame(0.1, 800, 600);
    assert.equal(core.snapshot().time, 0);
    core.drag(0.1, 0.1);
    assert.ok(core.snapshot().yaw < -0.5);
    core.action(1); core.frame(0.2, 800, 600);
    assert.equal(core.snapshot().paused, false);
    assert.ok(core.snapshot().shake < 1);
    core.action(3);
    assert.ok(Math.abs(core.snapshot().yaw + 0.16) < 1e-6);
    assert.equal(core.action(999), false);
  } finally { core.close(); }
});
test('real Wasm projects clickable presents', async () => {
  const core = await open();
  try {
    for (let i = 0; i < 3; i++) {
      const point = core.giftPoint(i, 900, 700);
      assert.equal(core.pick(point[0], point[1], 900, 700), i + 1);
    }
    assert.equal(core.pick(-1, 1, 900, 700), 0);
    assert.equal(core.giftPoint(3, 900, 700), null);
  } finally { core.close(); }
});
test('a new card resets the real Blood scene and respects reduced motion', async () => {
  for (const reduced of [false, true]) {
    const core = await open({ reduced });
    try {
      const originalCard = core.card, originalScene = core.snapshot();
      core.setCard({ ...originalCard, recipient: 'Received name', memory: 'Private message', music: 2, palette: 2 });
      core.drag(0.2, 0.1); core.action(5); core.action(1);
      core.frame(1, 800, 600); core.frame(1.1, 800, 600);
      core.newCard();
      assert.deepEqual(core.card, originalCard);
      assert.deepEqual(core.snapshot(), originalScene);
      assert.equal(core.frame(2, 800, 600).params.length, 32);
      for (let i = 0; i < 10; i++) core.newCard();
      const warmed = core.memoryBytes;
      for (let i = 0; i < 40; i++) core.newCard();
      assert.ok(core.memoryBytes <= warmed + 65536, `${warmed} grew to ${core.memoryBytes}`);
    } finally { core.close(); }
    assert.throws(() => core.newCard(), /closed/);
  }
});
test('repeated Wasm frames do not grow memory without a bound', async () => {
  const core = await open();
  try {
    for (let i = 0; i < 100; i++) core.frame(i / 30, 800, 600);
    const warmed = core.memoryBytes;
    for (let i = 100; i < 1500; i++) {
      core.frame(i / 30, 800, 600);
      if (i % 100 === 0) core.setCard(core.card);
    }
    assert.ok(core.memoryBytes <= warmed + 65536, `${warmed} grew to ${core.memoryBytes}`);
  } finally { core.close(); }
  assert.throws(() => core.snapshot(), /closed/);
  core.close();
});
```
<!-- END SOURCE: tests/wasm.test.mjs -->

### tests/card-codec.test.mjs

[Download tests/card-codec.test.mjs](source/tests/card-codec.test.mjs.txt).

<!-- SOURCE: tests/card-codec.test.mjs -->
```javascript
import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeCard, decodeCard, shareURL, validateCard, MAX_HASH_CHARS } from '../web/card-codec.js';

const example = () => ({ recipient: 'Mira 🎄', sender: 'Rahul', greeting: 'Happy Christmas!\nHave a beautiful year.',
  memory: 'A walk in the snow.', thanks: 'Thank you for the warm company.', wish: 'More days together.',
  palette: 2, snow: 0.7, lights: false, seed: 26, music: 0 });

for (const compress of [false, true]) {
  test(`share link round trip, compression ${compress}`, async () => {
    const card = example();
    const hash = await encodeCard(card, { compress });
    assert.ok(hash.startsWith('#card=1'));
    assert.ok(hash.length < MAX_HASH_CHARS);
    assert.deepEqual(await decodeCard(hash), card);
  });
}
test('empty address starts a new card', async () => {
  assert.equal(await decodeCard(''), null);
  assert.equal(await decodeCard('#'), null);
});
test('version, malformed data and incomplete links are refused', async () => {
  for (const hash of ['#hello', '#card=2z.abc', '#card=1j.a', '#card=1j.!!!!', '#card=1z.aaaa']) {
    await assert.rejects(() => decodeCard(hash));
  }
  await assert.rejects(() => decodeCard('#card=' + 'a'.repeat(8001)));
});
test('a compressed card cannot expand beyond the byte limit', async () => {
  const packed = await new Response(new Blob(['x'.repeat(100000)]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
  const encoded = Buffer.from(packed).toString('base64url');
  await assert.rejects(() => decodeCard(`#card=1z.${encoded}`), /too large/);
});
test('invalid settings and overlong text are refused', () => {
  for (const change of [{ palette: 3 }, { snow: NaN }, { snow: -1 }, { lights: 1 }, { seed: 65536 }, { music: 3 }, { music: -1 }, { music: '1' },
    { sender: '' }, { recipient: 'x'.repeat(65) }, { memory: 'x'.repeat(241) }, { greeting: '\u0000' }]) {
    assert.throws(() => validateCard({ ...example(), ...change }));
  }
});
test('Unicode limits count characters and normalize text', () => {
  assert.equal(validateCard({ ...example(), recipient: '🎄'.repeat(64) }).recipient.length, 128);
  assert.equal(validateCard({ ...example(), recipient: 'e\u0301' }).recipient, 'é');
});
test('HTML-shaped messages stay literal text through the link', async () => {
  const card = { ...example(), greeting: '<img src=x onerror=alert(1)> & "quotes"' };
  assert.deepEqual(await decodeCard(await encodeCard(card)), card);
});
test('an edited card creates a different immutable link', async () => {
  const original = example();
  const first = await encodeCard(original);
  const second = await encodeCard({ ...original, wish: 'A different wish.' });
  assert.notEqual(first, second);
  assert.equal((await decodeCard(first)).wish, original.wish);
});
test('sharing removes local view options and preserves a GitHub Pages project path', async () => {
  const link = new URL(await shareURL(example(), 'https://rahuldave.com/christmas2026/?view=simple#old'));
  assert.equal(link.pathname, '/christmas2026/');
  assert.equal(link.search, '');
  assert.deepEqual(await decodeCard(link.hash), example());
});

test('music choices round trip and old ten-field card links remain silent', async () => {
  for (const music of [1, 2]) {
    const card = { ...example(), music };
    for (const compress of [false, true]) assert.deepEqual(await decodeCard(await encodeCard(card, { compress })), card);
  }
  const legacy = ['Mira', 'Rahul', 'A greeting', 'Memory', 'Thanks', 'Wish', 0, 0.55, 1, 26];
  const hash = '#card=1j.' + Buffer.from(JSON.stringify(legacy)).toString('base64url');
  assert.equal((await decodeCard(hash)).music, 0);
  const missing = example(); delete missing.music;
  assert.equal(validateCard(missing).music, 0);
});
```
<!-- END SOURCE: tests/card-codec.test.mjs -->

### tests/picture.test.mjs

[Download tests/picture.test.mjs](source/tests/picture.test.mjs.txt).

<!-- SOURCE: tests/picture.test.mjs -->
```javascript
import test from 'node:test';
import assert from 'node:assert/strict';
import { wrap } from '../web/picture.js';

const context = { measureText: text => ({ width: Array.from(text).length * 10 }) };
test('picture wrapping preserves paragraphs and splits long words', () => {
  assert.deepEqual(wrap(context, 'A quiet day\n\nSnow', 80), ['A quiet', 'day', '', 'Snow']);
  assert.deepEqual(wrap(context, 'abcdefghij', 40), ['abcd', 'efgh', 'ij']);
});
test('picture wrapping keeps combined emoji and accents together', () => {
  const family = '👨‍👩‍👧‍👦';
  assert.deepEqual(wrap(context, family + family, 80), [family, family]);
  assert.deepEqual(wrap(context, 'e\u0301e\u0301', 20), ['e\u0301', 'e\u0301']);
});
```
<!-- END SOURCE: tests/picture.test.mjs -->

### tests/music.test.mjs

[Download tests/music.test.mjs](source/tests/music.test.mjs.txt).

<!-- SOURCE: tests/music.test.mjs -->
```javascript
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readMidi, TUNES, createMusicPlayer } from '../web/music.js';

const scores = JSON.parse(readFileSync(new URL('../music/scores.json', import.meta.url)));
for (const score of scores) {
  test(score.title + ' is a real, bounded MIDI transcription of its old score', () => {
    const bytes = readFileSync(new URL('../web/music/' + score.file, import.meta.url));
    assert.equal(bytes.subarray(0, 4).toString(), 'MThd');
    const midi = readMidi(bytes);
    assert.deepEqual(midi.notes.map(note => note.note), score.notes.map(note => note[0]));
    const expected = score.notes.reduce((sum, note) => sum + note[1], 0) * 60 / score.bpm;
    assert.ok(Math.abs(midi.duration - expected) < 0.0001);
    assert.ok(midi.duration >= 7.99 && midi.duration < 12);
    assert.ok(score.year <= 1930);
    assert.equal(TUNES[score.id].file, 'music/' + score.file);
    for (let i = 1; i < midi.notes.length; i++) {
      assert.ok(Math.abs(midi.notes[i].start - midi.notes[i - 1].start - midi.notes[i - 1].duration) < 0.0001);
    }
  });
}
test('damaged, oversized and unfinished MIDI tracks are refused', () => {
  const good = readFileSync(new URL('../web/music/jingle-bells.mid', import.meta.url));
  for (const bad of [new Uint8Array(), good.subarray(0, good.length - 1), new Uint8Array(17000)]) {
    assert.throws(() => readMidi(bad), /could not be read/);
  }
  for (const mutate of [
    bytes => { bytes[0] = 0; },
    bytes => { bytes[12] = 128; },
    bytes => { bytes[13] = 0; bytes[12] = 0; },
    bytes => { bytes[bytes.length - 2] = 46; },
    bytes => { bytes[bytes.indexOf(144, 22) + 2] = 0; },
  ]) { const bytes = Uint8Array.from(good); mutate(bytes); assert.throws(() => readMidi(bytes)); }
});

test('canceled tune failures stay silent while current failures are reported', async () => {
  const originalFetch = globalThis.fetch, originalAudio = globalThis.AudioContext;
  class Audio {
    state = 'suspended';
    resume() { this.state = 'running'; return Promise.resolve(); }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
    close() { this.state = 'closed'; return Promise.resolve(); }
  }
  globalThis.AudioContext = Audio;
  let release;
  globalThis.fetch = () => new Promise(resolve => { release = resolve; });
  const canceled = createMusicPlayer();
  try {
    const playing = canceled.play(1);
    canceled.stop();
    release({ ok: false });
    await assert.doesNotReject(playing);
    assert.equal(canceled.snapshot().playing, 0);
    assert.equal(canceled.snapshot().loading, false);
    globalThis.fetch = async () => ({ ok: false });
    const current = createMusicPlayer();
    try { await assert.rejects(current.play(1), /could not load/); }
    finally { await current.close(); }
  } finally {
    await canceled.close();
    globalThis.fetch = originalFetch;
    if (originalAudio === undefined) delete globalThis.AudioContext; else globalThis.AudioContext = originalAudio;
  }
});
```
<!-- END SOURCE: tests/music.test.mjs -->

### tests/snippets.test.mjs

[Download tests/snippets.test.mjs](source/tests/snippets.test.mjs.txt).

<!-- SOURCE: tests/snippets.test.mjs -->
```javascript
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSnippets } from '../tools/snippets.mjs';

const fence = String.fromCharCode(96).repeat(3);
const source = 'namespace christmas\n\npub struct Card {\n    pub recipient: str\n    pub music: u32 = 0\n}\n';
function block(code, file = 'model.blood') {
  return ['<!-- SNIPPET: ' + file + ' -->', fence + 'blood', code, fence, '<!-- END SNIPPET: ' + file + ' -->'].join('\n');
}
function read(file) {
  if (file !== 'model.blood') throw Error('Unlisted source: ' + file);
  return source;
}
test('nearby snippets use contiguous source lines and may remove indentation', () => {
  const a = block('pub struct Card {\n    pub recipient: str\n    pub music: u32 = 0\n}');
  const b = block('pub recipient: str\npub music: u32 = 0');
  assert.equal(checkSnippets(a + '\n\nAn explanation.\n\n' + b, read), 2);
});
test('a changed value or an invented gap cannot silently leave a stale teaching snippet', () => {
  assert.throws(() => checkSnippets(block('pub music: u32 = 7'), read), /no longer matches/);
  assert.throws(() => checkSnippets(block('pub struct Card {\n...\n}'), read), /no longer matches/);
});
test('snippet paths and malformed markers fail before publication', () => {
  assert.throws(() => checkSnippets(block('secret', '../private.txt'), read), /Unlisted source/);
  assert.throws(() => checkSnippets(block('pub music: u32 = 0').replace('END SNIPPET: model.blood', 'END SNIPPET: other.blood'), read), /unmatched/);
  assert.throws(() => checkSnippets('<!-- END SNIPPET: model.blood -->', read), /unmatched/);
  assert.throws(() => checkSnippets(block(''), read), /empty/);
});
test('full source listings may show the checker markers without treating them as teaching excerpts', () => {
  const listing = ['<!-- SOURCE: tools/docs.mjs -->', fence + 'javascript',
    '<!-- SNIPPET: not-a-real-source -->', fence, '<!-- END SOURCE: tools/docs.mjs -->'].join('\n');
  assert.equal(checkSnippets(listing, () => { throw Error('Should not read a full listing'); }), 0);
});

test('relative indentation is preserved, including in configuration snippets', () => {
  const yaml = 'website:\n  sidebar:\n    contents:\n      - index.md\n';
  const good = block('sidebar:\n  contents:\n    - index.md', 'docs/_smalldocs.yml');
  const bad = block('sidebar:\ncontents:\n- index.md', 'docs/_smalldocs.yml');
  assert.equal(checkSnippets(good, () => yaml), 1);
  assert.throws(() => checkSnippets(bad, () => yaml), /no longer matches/);
  assert.equal(checkSnippets(block('pub recipient: str'), () => '\tpub recipient: str'), 1);
});
```
<!-- END SOURCE: tests/snippets.test.mjs -->

### tools/test-browser.mjs

[Download tools/test-browser.mjs](source/tools/test-browser.mjs.txt).

<!-- SOURCE: tools/test-browser.mjs -->
```javascript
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

async function checkNewCard(page, base, defaults, label, touch = false) {
  const received = await page.evaluate(() => christmasApp.snapshot().card);
  const originalURL = page.url();
  const activate = locator => touch ? locator.tap() : locator.click();
  await activate(page.getByRole('button', { name: 'Edit this card' }));
  assert.equal(await page.locator('#editor-dialog').getByLabel('To', { exact: true }).inputValue(), received.recipient);
  assert.equal(page.url(), originalURL);
  await activate(page.getByRole('button', { name: 'Close the card editor' }));
  await activate(page.getByRole('button', { name: 'Make your own' }));
  const fresh = await page.evaluate(() => christmasApp.snapshot());
  assert.deepEqual(fresh.card, defaults);
  assert.equal(fresh.opened, 0); assert.equal(fresh.shake, 0); assert.equal(fresh.music.playing, 0);
  assert.equal(fresh.paused, await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches));
  assert.ok(Math.abs(fresh.yaw + 0.16) < 1e-6 && Math.abs(fresh.pitch - 0.23) < 1e-6 && fresh.zoom === 1);
  assert.equal(page.url(), new URL(base).origin + new URL(base).pathname);
  assert.equal(await page.locator('#editor-dialog').getByLabel('To', { exact: true }).inputValue(), defaults.recipient);
  check(true, label + ' Make your own clears the URL and received data; Edit this card keeps them');
  await activate(page.getByRole('button', { name: 'Close the card editor' }));
  await page.reload(); await page.locator('body[data-ready="true"]').waitFor();
  assert.deepEqual(await page.evaluate(() => christmasApp.snapshot().card), defaults);
  check(true, label + ' reload after starting a new card cannot restore the received messages');
}

async function checkPendingCardWork(context, base, card, defaults) {
  const received = { ...card, greeting: 'A warm Christmas. '.repeat(12) };
  const hash = await encodeCard(received);
  assert.ok(hash.startsWith('#card=1z.'));
  for (const asset of ['app.js', 'app.wasm']) {
    const loading = await context.newPage();
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    try {
      await loading.route('**/' + asset + '*', async route => { await gate; await route.continue(); });
      const requested = loading.waitForRequest('**/' + asset + '*');
      await loading.goto(base + hash, { waitUntil: 'commit' });
      await requested;
      await loading.locator('#skip-card').focus(); await loading.keyboard.press('Enter');
      assert.equal(loading.url(), base + hash);
      if (asset === 'app.wasm') assert.equal(await loading.evaluate(() => document.activeElement.id), 'card-letter');
      release();
      await loading.locator('body[data-ready="true"]').waitFor();
      assert.equal(await loading.evaluate(() => christmasApp.snapshot().card.recipient), card.recipient);
      check(true, 'Keyboard skip preserves the personal URL while ' + asset + ' is still loading');
    } finally { release(); await loading.close(); }
  }
  for (const operation of ['share', 'preview', 'decode', 'edited-preview']) {
    const page = await context.newPage();
    try {
      await page.addInitScript(() => {
        window.cardStreams = {};
        for (const name of ['CompressionStream', 'DecompressionStream']) {
          const Native = window[name];
          let release;
          const gate = new Promise(resolve => { release = resolve; });
          const state = { holding: false, held: false, flushed: false, release() { state.holding = false; release(); } };
          window.cardStreams[name] = state;
          window[name] = class {
            constructor(format) {
              const stream = new Native(format);
              return { writable: stream.writable, readable: stream.readable.pipeThrough(new TransformStream({
                async transform(chunk, controller) {
                  if (state.holding) { state.held = true; await gate; }
                  controller.enqueue(chunk);
                },
                flush() { state.flushed = true; },
              })) };
            }
          };
        }
      });
      await ready(page, base + hash);
      const stream = operation === 'decode' ? 'DecompressionStream' : 'CompressionStream';
      await page.evaluate(name => { cardStreams[name].holding = true; cardStreams[name].flushed = false; }, stream);
      if (operation === 'decode') {
        await page.evaluate(next => { location.hash = next; }, await encodeCard({ ...card, greeting: 'A different Christmas. '.repeat(10) }));
      } else if (operation === 'share') {
        await page.getByRole('button', { name: 'Share this card' }).click();
      } else {
        await page.getByRole('button', { name: 'Edit this card' }).click();
        await page.locator('#editor-dialog').getByLabel('To', { exact: true }).fill('An unsaved recipient');
        await page.getByRole('button', { name: 'Preview my card' }).click();
      }
      await page.waitForFunction(name => cardStreams[name].held, stream);
      if (operation === 'edited-preview') {
        await page.locator('#editor-dialog').getByLabel('To', { exact: true }).fill('Newer typed name');
        await page.evaluate(name => cardStreams[name].release(), stream);
        await page.waitForFunction(name => cardStreams[name].flushed, stream);
        await page.waitForFunction(() => document.getElementById('editor-error').textContent.includes('draft changed'));
        assert.equal(page.url(), base + hash);
        assert.deepEqual(await page.evaluate(() => christmasApp.snapshot().card), received);
        assert.equal(await page.locator('#editor-dialog').evaluate(dialog => dialog.open), true);
        assert.equal(await page.locator('#editor-dialog').getByLabel('To', { exact: true }).inputValue(), 'Newer typed name');
        check(true, 'Typing during a pending preview keeps the latest draft and the current card intact');
        continue;
      }
      if (operation === 'preview') await page.getByRole('button', { name: 'Close the card editor' }).click();
      await page.getByRole('button', { name: 'Make your own' }).click();
      await page.evaluate(name => cardStreams[name].release(), stream);
      await page.waitForFunction(name => cardStreams[name].flushed, stream);
      await page.waitForTimeout(100);
      assert.equal(page.url(), new URL(base).origin + new URL(base).pathname);
      assert.deepEqual(await page.evaluate(() => christmasApp.snapshot().card), defaults);
      assert.equal(await page.locator('#editor-dialog').getByLabel('To', { exact: true }).inputValue(), defaults.recipient);
      assert.equal(await page.locator('#share-dialog').evaluate(dialog => dialog.open), false);
      assert.equal(await page.locator('#share-url').inputValue(), '');
      check(true, 'A delayed ' + operation + ' cannot restore old messages or a URL after Make your own');
    } finally { await page.close(); }
  }
  const page = await context.newPage();
  try {
    await ready(page, base + hash);
    await page.evaluate(() => { location.hash = ''; });
    await page.waitForFunction(() => christmasApp.snapshot().card.recipient === 'You');
    assert.deepEqual(await page.evaluate(() => christmasApp.snapshot().card), defaults);
    assert.equal(new URL(page.url()).hash, '');
    check(true, 'Clearing the fragment directly resets the visible card too');
  } finally { await page.close(); }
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

    await page.getByRole('button', { name: 'Make your own' }).click();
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
    await recipient.locator('#skip-card').focus();
    await recipient.keyboard.press('Enter');
    assert.equal(recipient.url(), link);
    assert.equal(await recipient.evaluate(() => document.activeElement.id), 'card-letter');
    await recipient.reload(); await recipient.locator('body[data-ready="true"]').waitFor();
    assert.deepEqual(await recipient.evaluate(() => christmasApp.snapshot().card), card);
    check(true, 'Keyboard skip focuses the greeting and preserves the card link through reload');
    for (let i = 0; i < 3; i++) {
      await recipient.locator(`[data-gift="${i}"]`).click();
      assert.equal(await recipient.locator('#gift-message').innerText(), card[['memory', 'thanks', 'wish'][i]]);
      await recipient.getByRole('button', { name: 'Back to the globe' }).click();
    }
    check((await recipient.evaluate(() => christmasApp.snapshot().opened)) === 7, 'A fresh recipient opens every message from the URL');
    await checkNewCard(recipient, base, first.card, 'Chromium');
    await ready(recipient, link);
    assert.deepEqual(await recipient.evaluate(() => christmasApp.snapshot().card), card);
    check(true, 'Starting a new card leaves the original shared link unchanged');
    await recipient.close();
    await checkPendingCardWork(context, base, card, first.card);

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
    check(await mobile.getByRole('button', { name: 'Make your own' }).isVisible(), 'Phone layout keeps the card editor available');
    check(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Phone layout has no horizontal overflow');
    await mobile.bringToFront();
    try {
      await touchTap(mobile.getByRole('button', { name: 'Edit this card' }));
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
    await checkNewCard(mobile, base, first.card, 'Phone touch', true);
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
        await page.getByRole('button', { name: 'Edit this card' }).click();
        await page.locator('#editor-dialog').getByLabel('To', { exact: true }).fill('Another friend');
        await page.getByRole('button', { name: 'Preview my card' }).click();
        await page.locator('#editor-dialog').waitFor({ state: 'hidden' });
        assert.equal(await page.locator('#recipient').innerText(), 'Another friend');
        await checkNewCard(page, base, first.card, name);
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
```
<!-- END SOURCE: tools/test-browser.mjs -->

### tools/test-compatibility.mjs

[Download tools/test-compatibility.mjs](source/tools/test-compatibility.mjs.txt).

<!-- SOURCE: tools/test-compatibility.mjs -->
```javascript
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
```
<!-- END SOURCE: tools/test-compatibility.mjs -->

### tests/photos.test.mjs

[Download tests/photos.test.mjs](source/tests/photos.test.mjs.txt).

<!-- SOURCE: tests/photos.test.mjs -->
```javascript
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fitPhoto, packGrayPhoto, unpackPhoto, validatePhotos, MAX_PHOTO_SIDE } from '../web/photo-data.js';
import { validateCard, encodeCard } from '../web/card-codec.js';
import { openBlood } from '../web/blood.js';
import { STOCK_PHOTOS, giftPhoto } from '../web/stock-photos.js';

const pixels = Uint8Array.from({ length: 512 * 384 }, (_, i) => i % 256);
const photo = { data: packGrayPhoto(pixels, 512, 384), width: 512, height: 384, shape: 'relief' };

test('three licensed stock photos keep their portrait shape and fill empty presents', () => {
  assert.equal(STOCK_PHOTOS.length, 3);
  assert.equal(new Set(STOCK_PHOTOS.map(photo => photo.data)).size, 3);
  STOCK_PHOTOS.forEach((stock, i) => {
    assert.deepEqual([stock.width, stock.height], [341, 512]);
    assert.equal(unpackPhoto(stock).length, stock.width * stock.height);
    assert.ok(Object.isFrozen(stock));
    assert.match(stock.url, /^https:\/\/unsplash\.com\/photos\//);
    assert.ok(stock.artist && stock.title);
    assert.equal(giftPhoto(undefined, i), stock);
    assert.equal(giftPhoto([null, null, null], i), stock);
  });
  assert.equal(giftPhoto([photo, null, null], 0), photo);
  assert.equal(giftPhoto([photo, null, null], 1), STOCK_PHOTOS[1]);
});

test('the resize fits portrait, landscape, square, and narrow photos without enlarging them', () => {
  assert.equal(MAX_PHOTO_SIDE, 512);
  for (const [input, output] of [
    [[4000, 3000], [512, 384]], [[3000, 4000], [384, 512]],
    [[4000, 4000], [512, 512]], [[6000, 2000], [512, 171]],
    [[1, 4000], [1, 512]], [[4000, 1], [512, 1]], [[80, 60], [80, 60]], [[1, 1], [1, 1]],
  ]) assert.deepEqual(Object.values(fitPhoto(...input)), output);
  for (const input of [[0, 100], [-1, 10], [1.5, 4], [NaN, 4], [4, Infinity]]) assert.throws(() => fitPhoto(...input), /size/);
});

test('one byte per pixel preserves all 256 gray shades at each supported shape', () => {
  for (const [width, height] of [[512, 384], [384, 512], [512, 512], [512, 1], [1, 512], [1, 1], [31, 23]]) {
    const pixels = Uint8Array.from({ length: width * height }, (_, i) => i % 256);
    const data = packGrayPhoto(pixels, width, height);
    assert.equal(data.length, Math.ceil(width * height * 4 / 3));
    assert.deepEqual(unpackPhoto({ data, width, height }), pixels);
  }
  assert.throws(() => packGrayPhoto([0], 512, 384), /match/);
  assert.throws(() => packGrayPhoto(Array(512 * 384).fill(256), 512, 384), /shade/);
  assert.throws(() => packGrayPhoto([NaN], 1, 1), /shade/);
});

test('photo validation bounds dimensions, requires exact pixels, and strips metadata', () => {
  for (const changed of [
    { data: '' }, { data: photo.data + 'A' }, { data: photo.data.slice(1) },
    { data: photo.data.replace(/./, '!') }, { width: 513 }, { height: 0 }, { width: 1.5 },
    { width: '512' }, { width: undefined }, { height: undefined }, { shape: 'script' },
  ]) assert.throws(() => validatePhotos([{ ...photo, ...changed }, null, null]));
  assert.throws(() => unpackPhoto({ width: 1, height: 1, data: 'AB' }), /invalid/);
  assert.throws(() => unpackPhoto({ width: 2, height: 1, data: 'AAB' }), /invalid/);
  assert.throws(() => validatePhotos([photo]), /three/);
  assert.equal(validatePhotos([null, null, null]), undefined);
  assert.deepEqual(validatePhotos([{ ...photo, filename: 'private.jpg', gps: 'private' }, null, null]), [photo, null, null]);
});

test('Wasm keeps the words while its browser wrapper retains and resets photos', async () => {
  const core = await openBlood({ bytes: readFileSync(new URL('../web/app.wasm', import.meta.url)) });
  try {
    const original = core.card;
    const withPhoto = validateCard({ ...original, photos: [photo, null, { ...photo, shape: 'bubble' }] });
    core.setCard(withPhoto);
    assert.deepEqual(core.card, withPhoto);
    core.card.photos[0].shape = 'swirl';
    assert.equal(core.card.photos[0].shape, 'relief');
    await assert.rejects(encodeCard(withPhoto), /short link/);
    core.newCard();
    assert.equal(core.card.photos, undefined);
    assert.deepEqual(core.card, original);
  } finally { core.close(); }
});
```
<!-- END SOURCE: tests/photos.test.mjs -->

### tests/worker.test.mjs

[Download tests/worker.test.mjs](source/tests/worker.test.mjs.txt).

<!-- SOURCE: tests/worker.test.mjs -->
```javascript
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { workerRuntime } from '../tools/worker-runtime.mjs';
import { packGrayPhoto } from '../web/photo-data.js';
import { MAX_SAVED_CARD_BYTES } from '../web/card-codec.js';
import { openBlood } from '../web/blood.js';

test('saved cards work through the actual Worker, R2, and SQLite quota runtime', async t => {
  const worker = await workerRuntime();
  const core = await openBlood({ bytes: readFileSync(new URL('../web/app.wasm', import.meta.url)) });
  const card = { ...core.card, photos: [{ data: packGrayPhoto(new Uint8Array(512 * 384).fill(170), 512, 384), width: 512, height: 384, shape: 'bubble' }, null, null] };
  core.close();
  const send = (value, headers = {}) => worker.dispatchFetch('https://card.test/cards', { method: 'POST',
    headers: { Origin: 'https://rahuldave.com', 'Content-Type': 'application/json', ...headers }, body: typeof value === 'string' ? value : JSON.stringify(value) });
  try {
    await t.test('a short ID retrieves a complete immutable card; editing creates another ID', async () => {
      const first = await send(card); assert.equal(first.status, 201);
      const { id } = await first.json(); assert.match(id, /^[A-Za-z0-9_-]{22}$/);
      assert.ok(('https://rahuldave.com/christmas2026/?v=2#c=' + id).length < 100);
      const next = await send({ ...card, greeting: 'Another Christmas', originalFilename: 'must-not-be-saved.jpg' });
      const nextID = (await next.json()).id; assert.notEqual(id, nextID);
      const loaded = await worker.dispatchFetch('https://card.test/cards/' + id, { headers: { Origin: 'https://rahuldave.com' } });
      assert.equal(loaded.headers.get('Access-Control-Allow-Origin'), 'https://rahuldave.com');
      assert.equal(loaded.headers.get('Cache-Control'), 'no-store');
      const record = await loaded.json(); assert.equal(record.version, 1); assert.deepEqual(record.card, card);
      const bucket = await worker.getR2Bucket('CARDS');
      assert.ok(!(await (await bucket.get('cards/' + nextID + '.json')).text()).includes('must-not-be-saved'));
      assert.equal((await worker.dispatchFetch('https://card.test/cards/' + 'A'.repeat(22))).status, 404);
      assert.equal((await worker.dispatchFetch('https://card.test/cards/../../')).status, 404);
    });
    await t.test('malformed, oversized, or foreign uploads never reach R2', async () => {
      const before = (await (await worker.getR2Bucket('CARDS')).list()).objects.length;
      assert.equal((await send(card, { Origin: 'https://other.test' })).status, 403);
      assert.equal((await worker.dispatchFetch('https://card.test/cards', { method: 'POST', body: JSON.stringify(card) })).status, 403);
      assert.equal((await send(card, { 'Content-Type': 'text/plain' })).status, 415);
      assert.equal((await send('{broken')).status, 400);
      assert.equal((await send(' '.repeat(MAX_SAVED_CARD_BYTES + 1))).status, 400);
      assert.equal((await send({ ...card, photos: [{ data: 'too short', shape: 'bubble' }, null, null] })).status, 400);
      assert.equal((await send({ ...card, greeting: 'x'.repeat(281) })).status, 400);
      assert.equal((await (await worker.getR2Bucket('CARDS')).list()).objects.length, before);
    });
    await t.test('three full-grayscale photos and maximum text fit the bounded saved format', async () => {
      const data = packGrayPhoto(Uint8Array.from({ length: 262144 }, (_, i) => i % 256), 512, 512);
      const larger = { ...card, recipient: '🙂'.repeat(64), sender: '🙂'.repeat(64), greeting: '🙂'.repeat(280),
        memory: '🙂'.repeat(240), thanks: '🙂'.repeat(240), wish: '🙂'.repeat(240),
        photos: ['relief', 'bubble', 'swirl'].map(shape => ({ data, width: 512, height: 512, shape })) };
      const bytes = new TextEncoder().encode(JSON.stringify(larger)).length;
      assert.ok(bytes > 1048576 && bytes < MAX_SAVED_CARD_BYTES);
      const response = await send(larger); assert.equal(response.status, 201);
      const { id } = await response.json();
      const opened = await worker.dispatchFetch('https://card.test/cards/' + id);
      const body = await opened.text(); assert.ok(new TextEncoder().encode(body).length <= MAX_SAVED_CARD_BYTES);
      assert.deepEqual(JSON.parse(body).card, larger);
    });
    await t.test('the shared counter permits only 100 concurrent reservations per day', async () => {
      const namespace = await worker.getDurableObjectNamespace('CARD_QUOTA');
      const counter = namespace.get(namespace.idFromName('concurrent-quota-test'));
      const responses = await Promise.all(Array.from({ length: 110 }, () => counter.fetch('https://quota/reserve', { method: 'POST' })));
      assert.equal(responses.filter(r => r.status === 204).length, 100);
      assert.equal(responses.filter(r => r.status === 429).length, 10);
    });
  } finally { await worker.dispose(); }
});
```
<!-- END SOURCE: tests/worker.test.mjs -->

### tools/worker-runtime.mjs

[Download tools/worker-runtime.mjs](source/tools/worker-runtime.mjs.txt).

<!-- SOURCE: tools/worker-runtime.mjs -->
```javascript
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function workerRuntime(origin = 'https://rahuldave.com') {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const bundle = await build({ entryPoints: [resolve(root, 'worker/index.js')], bundle: true, write: false, format: 'esm', platform: 'browser', external: ['cloudflare:workers'] });
  const worker = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2026-12-01',
    bindings: { ALLOWED_ORIGINS: origin }, r2Buckets: ['CARDS'],
    durableObjects: { CARD_QUOTA: { className: 'CardQuota', useSQLite: true } },
    ratelimits: {
      WRITE_LIMIT: { namespace_id: '2026122401', simple: { limit: 1000, period: 60 } },
      READ_LIMIT: { namespace_id: '2026122402', simple: { limit: 1000, period: 60 } },
    },
  }));
  try { await worker.ready; }
  catch (error) { await worker.dispose(); throw error; }
  return worker;
}
```
<!-- END SOURCE: tools/worker-runtime.mjs -->

### tools/test-photos.mjs

[Download tools/test-photos.mjs](source/tools/test-photos.mjs.txt).

<!-- SOURCE: tools/test-photos.mjs -->
```javascript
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
```
<!-- END SOURCE: tools/test-photos.mjs -->

### tools/verify.mjs

[Download tools/verify.mjs](source/tools/verify.mjs.txt).

<!-- SOURCE: tools/verify.mjs -->
```javascript
import { run, toolchain } from './toolchain.mjs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';
import { platform, release, arch } from 'node:os';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { blood } = toolchain();
run('node', ['tools/build.mjs', '--source-only'], root);
run(blood, ['pkg', 'fetch'], root);
run(blood, ['test', '--engine', 'native'], root, { ...process.env, BLOOD_NO_VERDICT_CACHE: '1' });
run(blood, ['check'], root);
run(blood, ['lint'], root);
run('node', ['tools/build.mjs'], root);
run('npm', ['test'], root);
run('npm', ['run', 'docs'], root);
run('node', ['tools/site.mjs'], root);
run('node', ['tools/test-compatibility.mjs'], root);
run('node', ['tools/test-browser.mjs'], root);
run('node', ['tools/test-photos.mjs'], root);
const browsers = JSON.parse(readFileSync(root + '/build/browser-results.json'));
const build = JSON.parse(readFileSync(root + '/web/build.json'));
writeFileSync(root + '/web/verification.json', JSON.stringify({
  checkedAt: new Date().toISOString(), platform: `${platform()} ${release()} ${arch()}`,
  compiler: build.compiler, wasm: build.wasm, blood: ['fresh native tests', 'check', 'lint', 'native preparation program', 'Wasm build'],
  javascript: 'node --test tests/*.test.mjs', browsers,
  compatibility: JSON.parse(readFileSync(root + '/build/compatibility-results.json')),
  photos: JSON.parse(readFileSync(root + '/build/photo-results.json')),
}, null, 2) + '\n');
run('node', ['tools/site.mjs'], root);
run('node', ['tools/check-links.mjs'], root);
```
<!-- END SOURCE: tools/verify.mjs -->
