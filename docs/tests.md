---
title: Test the compiled app and its website
---

The project tests Blood logic, compiled WebAssembly exports, link handling, and the running website. The browser tests use the built app, not a JavaScript replacement for the Blood model.

Run the complete verification from the project root:

```sh
npm run verify
```

## Run Blood tests without cached verdicts

`tools/verify.mjs` sets `BLOOD_NO_VERDICT_CACHE=1` for the native Blood tests. It then runs `blood check` and `blood lint`, builds the native shader preparation program, and compiles the Wasm module.

The model tests cover text limits, Unicode, invalid numbers, camera movement, clock changes, pause, shake, gift flags, projection, picking, particle positions, buffer lengths, and music choices. They also exercise the exported handle functions and shader layout.

<!-- SOURCE: model_tests.blood -->
```blood
namespace christmas

test "default card is valid" {
    let c = default_card()
    assert valid_card(c)
    assert c.lights
    assert c.palette == 0
    assert c.music == 0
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
    assert scene_pick(h, 1.0, 1.0, 100.0, 100.0) == 0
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

## Execute the Wasm exports in Node.js

`tests/wasm.test.mjs` instantiates `web/app.wasm`. It checks that the module has no imports and matches its build record. It reads and updates card text, inspects packed graphics bytes, moves the camera, and picks projected presents.

The memory test runs repeated frames after a warm-up period and checks that the Wasm memory does not keep growing. It also changes the card during that run.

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

## Test the link format

`tests/card-codec.test.mjs` checks plain and compressed links, Unicode, malformed input, unsupported versions, text limits, and the GitHub Pages path. It also checks a compressed input that would expand beyond the byte limit.

The tests keep HTML-shaped messages as text. They also confirm that editing a card creates a new link while the first link still contains the original message.

The music checks keep old ten-value links valid and silent. New links with a tune retain its choice, and invalid music values are rejected.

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

## Test picture text layout

`tests/picture.test.mjs` checks paragraph breaks, long words, combined emoji, and accented letters. The `wrap` function keeps the code points that form one visible character together when it splits a long word.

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

## Check the MIDI files

`tests/music.test.mjs` reads each generated MIDI file and compares its pitches with `music/scores.json`. It checks total duration, continuous note timing, and the link between each choice and its download. Damaged headers, oversized files, missing note endings, and unfinished tracks must fail.

[Download music.test.mjs](source/tests/music.test.mjs.txt).

<!-- SOURCE: tests/music.test.mjs -->
```javascript
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readMidi, TUNES } from '../web/music.js';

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
```
<!-- END SOURCE: tests/music.test.mjs -->

## Drive the website in browser engines

`tools/test-browser.mjs` opens the local site at `/christmas2026/`. It turns the globe with pointer and keyboard input and opens a present in the 3D view. It then changes the card, copies its link, and opens that link in a fresh page.

The recipient page reads all three messages from the link. The tests also exercise the explicit Canvas 2D illustration, a phone-sized touch viewport, reduced motion, and PNG downloads. Firefox and WebKit run the shared-card and editor flow with their available 3D path, then test the illustration explicitly.

When WebGPU is available, the suite renders an 8 by 8 image on the graphics card. It reads the pixels back and compares them with Blood's CPU reference image. The comparison uses the same shader, settings, seed, and time.

With WebGPU available, the suite deliberately stops the graphics device while PNG capture waits for its work to finish. It then checks the downloaded PNG and the switch to WebGL 2. It also confirms that every card field matches its value before capture.

When the phone view uses WebGPU, the test stops its graphics device after four of eight touch moves. It checks that the replacement canvas uses `touch-action: pan-y`, the CSS setting that permits vertical page scrolling. It then finishes the gesture, opens a present by touch, and taps **Back to the globe** to close the message.

The Mac browser checks require the real WebGPU drawing path. The verified local run used Google Chrome; the [setup page](run.md#run-the-checks) explains how to reproduce it. A small image comparison cannot prove that every pixel matches at every resolution. Screenshots and interaction checks cover the larger scene too.

The browser suite saves `build/browser-results.json` and screenshots under `build/`. The full verification publishes a report as `verification.json` beside the app. The report identifies the tested browser engines and operating system.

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
```
<!-- END SOURCE: tools/test-browser.mjs -->

## Compare the 3D paths and test music

`tools/test-compatibility.mjs` disables WebGPU before opening the card in Chromium, Firefox, and WebKit. It checks that WebGL 2 draws the 3D scene and preserves the shared card. It also tests a refused WebGPU adapter and a lost WebGL context.

Each engine renders an 8 by 8 WebGL image for comparison with Blood's CPU reference. The test reverses the rows returned by WebGL before comparing them. In a Chromium page with both 3D paths available, it compares complete 128 by 96 images for three camera, palette, and lighting setups.

A channel is one of a pixel's red, green, blue, or opacity values, each from 0 to 255. At 128 by 96 pixels, the average size of the channel differences must be below 1.5. Fewer than 1% of values may differ by more than 24. The 8 by 8 CPU comparison requires an average difference below 3 and a maximum below 30.

The limits allow small numerical differences between graphics implementations. They do not prove that every pixel matches on every device.

The music checks confirm that opening a card leaves audio unstarted. They exercise preview, Stop, recipient playback, shared choices, MIDI downloads, and automatic stopping. An offline audio context renders each excerpt into samples without using the speakers. The tests check that the samples contain a signal and stay below the clipping level.

After building the local site, run this suite on its own with `node tools/test-compatibility.mjs`. `npm run verify` runs it too. Results go to `build/compatibility-results.json` and the published verification record. Local audio checks are written under `build/`; they are not website assets.

[Download test-compatibility.mjs](source/tools/test-compatibility.mjs.txt).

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
  await page.getByRole('button', { name: 'Make it yours' }).click();
  await page.getByLabel('Christmas music').selectOption('2');
  await page.getByRole('button', { name: 'Preview music', exact: true }).click();
  await page.waitForFunction(() => christmasApp.snapshot().music.playing === 2 && christmasApp.snapshot().music.state === 'running');
  await page.locator('#preview-music').click();
  check((await page.evaluate(() => christmasApp.snapshot().music)).playing === 0, name + ' previews and stops the selected MIDI tune');
  await page.getByRole('button', { name: 'Preview my card' }).click();
  await page.locator('#editor-dialog').waitFor({ state: 'hidden' });
  check((await decodeCard(new URL(page.url()).hash)).music === 2, name + ' saves the music choice in the shared URL');
  await page.getByRole('button', { name: 'Play Silent Night', exact: true }).click();
  await page.waitForFunction(() => christmasApp.snapshot().music.playing === 2);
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
    await page.waitForFunction(() => christmasApp.snapshot().music.playing === 2);
    await page.waitForFunction(() => christmasApp.snapshot().music.playing === 0, null, { timeout: 15000 });
    check(true, 'The short MIDI excerpt stops by itself');
  }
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

## Check the guide and publishing inputs

The verification renders Smalldocs in strict mode, assembles the website, and checks its internal links. It refuses compiler caches and symbolic links in the site output. The GitHub workflow repeats the checks on Ubuntu 24.04 before deployment.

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
const browsers = JSON.parse(readFileSync(root + '/build/browser-results.json'));
const build = JSON.parse(readFileSync(root + '/web/build.json'));
writeFileSync(root + '/web/verification.json', JSON.stringify({
  checkedAt: new Date().toISOString(), platform: `${platform()} ${release()} ${arch()}`,
  compiler: build.compiler, wasm: build.wasm, blood: ['fresh native tests', 'check', 'lint', 'native preparation program', 'Wasm build'],
  javascript: 'node --test tests/*.test.mjs', browsers,
  compatibility: JSON.parse(readFileSync(root + '/build/compatibility-results.json')),
}, null, 2) + '\n');
run('node', ['tools/site.mjs'], root);
run('node', ['tools/check-links.mjs'], root);
```
<!-- END SOURCE: tools/verify.mjs -->

## Know the scope of a result

Linux CI renders the scene on the CPU. Chromium uses SwiftShader, and Firefox opens a window on a temporary virtual display with Mesa. These test settings do not change the published app or the visitor's browser settings.

The local browser checks use Chrome on the Mac plus Playwright's Firefox and WebKit engines. The touch check uses a phone-sized browser context. The compatibility suite also uses WebKit with iPhone 11 emulation. No physical iPhone was connected for these runs. Browser emulation does not test that phone's graphics driver or speaker.

The generated Metal source is prepared and checked by Blood's emitter. The project does not build a native Mac window or claim native Metal runtime coverage. The shipped app is the browser version.

A browser check can fail even after Blood accepts a shader. During development, WebGPU rejected a variable named `target`, which WGSL reserves. The shader now uses `look_at`. That failure is why the suite compiles and runs the actual graphics program.
