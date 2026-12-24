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
