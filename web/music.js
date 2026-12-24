export const TUNES = Object.freeze([
  { id: 0, title: 'No music', file: null },
  { id: 1, title: 'Jingle Bells', file: 'music/jingle-bells.mid' },
  { id: 2, title: 'Silent Night', file: 'music/silent-night.mid' },
]);

// Read the bounded, monophonic Standard MIDI files shipped with this card.
export function readMidi(input) {
  const bytes = new Uint8Array(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fail = () => { throw Error('The Christmas tune could not be read.'); };
  if (bytes.length < 26 || bytes.length > 16384) fail();
  const tag = at => String.fromCharCode(...bytes.slice(at, at + 4));
  if (tag(0) !== 'MThd' || view.getUint32(4) !== 6 || view.getUint16(8) !== 0
    || view.getUint16(10) !== 1 || tag(14) !== 'MTrk' || view.getUint32(18) !== bytes.length - 22) fail();
  const division = view.getUint16(12);
  if (!division || division & 32768) fail();
  let at = 22, seconds = 0, tempo = 500000, running = 0, ended = false;
  const notes = [], active = new Map();
  function byte() { if (at >= bytes.length) fail(); return bytes[at++]; }
  function vlq() {
    let n = 0;
    for (let i = 0; i < 4; i++) { const b = byte(); n = n * 128 + (b & 127); if (!(b & 128)) return n; }
    fail();
  }
  while (at < bytes.length) {
    seconds += vlq() * tempo / division / 1000000;
    if (seconds > 60) fail();
    let status = byte();
    if (status < 128) { if (!running) fail(); at--; status = running; }
    if (status === 255) {
      const type = byte(), size = vlq(), start = at;
      if (at + size > bytes.length) fail();
      at += size;
      if (type === 81) {
        if (size !== 3) fail();
        tempo = bytes[start] * 65536 + bytes[start + 1] * 256 + bytes[start + 2];
        if (!tempo) fail();
      }
      if (type === 47) { if (size || at !== bytes.length || active.size) fail(); ended = true; break; }
      continue;
    }
    if (status < 128 || status >= 240) fail();
    running = status;
    const kind = status >> 4, a = byte(), b = [12, 13].includes(kind) ? 0 : byte();
    if (a > 127 || b > 127) fail();
    if (kind === 9 && b) {
      if (active.size || notes.length >= 256) fail();
      active.set(a, { note: a, start: seconds, velocity: b / 127 });
    } else if (kind === 8 || (kind === 9 && !b)) {
      const note = active.get(a);
      if (!note || seconds <= note.start) fail();
      notes.push({ ...note, duration: seconds - note.start }); active.delete(a);
    } else if (kind !== 12) fail();
  }
  if (!ended || !notes.length) fail();
  return { notes, duration: seconds };
}

// A quiet music-box voice. Every pitch and duration comes from the MIDI file.
export function scheduleMidi(context, midi, destination = context.destination, start = context.currentTime + 0.04, volume = 0.15) {
  const nodes = [], sources = [];
  for (const note of midi.notes) {
    const when = start + note.start, end = when + note.duration;
    const frequency = 440 * 2 ** ((note.note - 69) / 12);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, when);
    envelope.gain.linearRampToValueAtTime(volume * note.velocity, when + 0.008);
    envelope.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume * note.velocity * 0.15), end);
    envelope.gain.linearRampToValueAtTime(0, end + 0.12);
    envelope.connect(destination); nodes.push(envelope);
    for (const [ratio, level] of [[1, 1], [2, 0.18]]) {
      const oscillator = context.createOscillator(), gain = context.createGain();
      oscillator.type = 'sine'; oscillator.frequency.value = frequency * ratio;
      gain.gain.value = level; oscillator.connect(gain); gain.connect(envelope);
      oscillator.start(when); oscillator.stop(end + 0.13);
      sources.push(oscillator); nodes.push(oscillator, gain);
    }
  }
  return () => {
    for (const source of sources) { try { source.stop(); } catch {} }
    for (const node of nodes) node.disconnect();
  };
}

export function createMusicPlayer(onChange = () => {}) {
  let context, token = 0, playing = 0, loading = false, cancel, timer;
  const cache = new Map();
  function stop() {
    token++; clearTimeout(timer); cancel?.(); cancel = undefined;
    if (context?.state === 'running') context.suspend().catch(() => {});
    playing = 0; loading = false; onChange();
  }
  return {
    snapshot: () => ({ playing, loading, state: context?.state || 'not-started' }),
    async play(id) {
      const tune = TUNES.find(tune => tune.id === id && tune.file);
      if (!tune) { stop(); return; }
      stop();
      const request = token;
      // Start/resume the context within the user's click, before fetching the score.
      const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Audio) throw Error('This browser cannot play the Christmas tune.');
      context ||= new Audio();
      const resumed = context.resume();
      loading = true; onChange();
      try {
        let midi = cache.get(id);
        if (!midi) {
          const response = await fetch(new URL(tune.file + '?v=1.2.4', import.meta.url));
          if (!response.ok) throw Error('The Christmas tune could not load.');
          midi = readMidi(await response.arrayBuffer()); cache.set(id, midi);
        }
        await resumed;
        if (request !== token) return;
        cancel = scheduleMidi(context, midi);
        playing = id; loading = false; onChange();
        timer = setTimeout(stop, (midi.duration + 0.3) * 1000);
      } catch (error) {
        if (request !== token) return;
        stop(); throw error;
      }
    },
    stop,
    close() { stop(); if (context && context.state !== 'closed') return context.close(); },
  };
}
