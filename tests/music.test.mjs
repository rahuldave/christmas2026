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
