---
title: Choose and play Christmas music
---

The card can carry a short **Jingle Bells** or **Silent Night** excerpt. Music is off by default. In the editor, choose a tune and use **Preview music** to listen. The button becomes **Stop music** while it plays.

After **Preview my card** saves the choice, the recipient sees a Play button and a **Download MIDI** link. Playback starts only after a tap or click. Opening a card never starts music by itself. A hidden or closed page stops the tune.

MIDI stores note and timing instructions. The browser turns those instructions into a quiet music box sound through Web Audio. The app uses no recordings. Music is not included in a downloaded PNG.

## Identify the scores

The excerpts come from identified public-domain printed editions, each more than 95 years old. `music/scores.json` records the source, scan URL, tempo, and notes.

The top voice is the uppermost musical line in the printed score.

| Choice | Tune | MIDI duration |
|---|---|---|
| 0 | No music | No file |
| 1 | Jingle Bells | About 9.23 seconds |
| 2 | Silent Night | About 8 seconds |

**Jingle Bells** uses *Songs of Service* (1918), number 139, printed page 226. The melody is by James Pierpont, in Henry S. Sawyer's arrangement dated 1911. The excerpt is the top voice of the first two chorus bars, repeated once, without accompaniment. [Read the catalogue entry](https://hymnary.org/hymn/SoS1918/139) or [the printed score](https://hymnary.org/page/fetch/SoS1918/228/high/139).

**Silent Night** uses *Carols for Christmas Tide* (1859), edited by J. Freeman Young, number 1, page 3. The melody is by Franz Xaver Gruber. The excerpt is the top voice of the opening two bars, without accompaniment. [Read the source entry](https://www.hymnsandcarolsofchristmas.com/Hymns_and_Carols/silent_night_holy_night.htm) or [the 1859 score page](https://www.hymnsandcarolsofchristmas.com/Hymns_and_Carols/Images/JF_Young/C-Tide-03-High.jpg).

You can [download Jingle Bells as MIDI](https://rahuldave.com/christmas2026/music/jingle-bells.mid) or [download Silent Night as MIDI](https://rahuldave.com/christmas2026/music/silent-night.mid).

[Download scores.json](source/music/scores.json.txt).

<!-- SOURCE: music/scores.json -->
```json
[
  {
    "id": 1,
    "file": "jingle-bells.mid",
    "title": "Jingle Bells",
    "bpm": 104,
    "meter": [
      4,
      4
    ],
    "notes": [
      [
        71,
        0.5
      ],
      [
        71,
        0.5
      ],
      [
        71,
        1
      ],
      [
        71,
        0.5
      ],
      [
        71,
        0.5
      ],
      [
        71,
        1
      ],
      [
        71,
        0.5
      ],
      [
        74,
        0.5
      ],
      [
        67,
        0.75
      ],
      [
        69,
        0.25
      ],
      [
        71,
        2
      ],
      [
        71,
        0.5
      ],
      [
        71,
        0.5
      ],
      [
        71,
        1
      ],
      [
        71,
        0.5
      ],
      [
        71,
        0.5
      ],
      [
        71,
        1
      ],
      [
        71,
        0.5
      ],
      [
        74,
        0.5
      ],
      [
        67,
        0.75
      ],
      [
        69,
        0.25
      ],
      [
        71,
        2
      ]
    ],
    "source": "Songs of Service (1918), no. 139, printed page 226. James Pierpont; arrangement by Henry S. Sawyer, copyright 1911.",
    "excerpt": "Top voice of the first two chorus bars, repeated once. No accompaniment.",
    "url": "https://hymnary.org/hymn/SoS1918/139",
    "scan": "https://hymnary.org/page/fetch/SoS1918/228/high/139",
    "year": 1918
  },
  {
    "id": 2,
    "file": "silent-night.mid",
    "title": "Silent Night",
    "bpm": 45,
    "meter": [
      6,
      8
    ],
    "notes": [
      [
        67,
        0.75
      ],
      [
        69,
        0.25
      ],
      [
        67,
        0.5
      ],
      [
        64,
        1.5
      ],
      [
        67,
        0.75
      ],
      [
        69,
        0.25
      ],
      [
        67,
        0.5
      ],
      [
        64,
        1.5
      ]
    ],
    "source": "Carols for Christmas Tide (1859), edited by J. Freeman Young, no. 1, page 3. Melody by Franz Xaver Gruber.",
    "excerpt": "Top voice of the opening two bars. No accompaniment.",
    "url": "https://www.hymnsandcarolsofchristmas.com/Hymns_and_Carols/silent_night_holy_night.htm",
    "scan": "https://www.hymnsandcarolsofchristmas.com/Hymns_and_Carols/Images/JF_Young/C-Tide-03-High.jpg",
    "year": 1859
  }
]
```
<!-- END SOURCE: music/scores.json -->

## Keep the choice in the card

Blood stores the choice in `Card.music`. The [URL encoder](sharing.md) appends it as an optional eleventh value only when a tune is selected. Existing ten-value links still work and select no music. The choice is saved; the current playing or stopped state is not.

The link contains the card's messages and music number. Anyone with the full link can read them. Encoding and compression do not encrypt the text. The MIDI files come from the same website as the card and do not contain the personal messages.

## Build the MIDI files

After [installing the project tools](run.md), run this from the project root:

```sh
npm run build
```

`tools/build.mjs` calls `buildMusic` from `tools/music.mjs`. The helper reads the score records and writes `web/music/jingle-bells.mid` and `web/music/silent-night.mid`. The site assembler includes both files.

Each output is a Standard MIDI format 0 file, with one track and 480 timing ticks per quarter note. A tick is the unit used to place an event on the file's timeline. Each score entry supplies a MIDI pitch number and a duration in quarter-note beats.

The writer adds the title, source credit, tempo, time signature, and music box instrument choice. It then writes a note-on event and a note-off event for each note. Its variable-length number encoding uses more bytes for larger time intervals. The track ends with an explicit end event.

The writer checks the two choice numbers and requires source dates from 1930 or earlier. It accepts MIDI pitches from 21 through 108. Durations must be positive and fit a whole number of timing ticks.

[Download music.mjs](source/tools/music.mjs.txt).

<!-- SOURCE: tools/music.mjs -->
```javascript
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

// These are transcriptions of identified public-domain scores, not new compositions.
export function buildMusic(root) {
  const scores = JSON.parse(readFileSync(join(root, 'music/scores.json')));
  const vlq = value => {
    const bytes = [value & 127];
    while ((value = Math.floor(value / 128))) bytes.unshift((value & 127) | 128);
    return bytes;
  };
  const text = (type, value) => { const bytes = [...Buffer.from(value)]; return [0, 255, type, ...vlq(bytes.length), ...bytes]; };
  mkdirSync(join(root, 'web/music'), { recursive: true });
  for (const score of scores) {
    if (![1, 2].includes(score.id) || score.year > 1930) throw Error('Use an identified score at least 95 years old.');
    const tempo = Math.round(60000000 / score.bpm);
    const track = [...text(3, score.title), ...text(2, score.source + ' ' + score.url),
      0, 255, 81, 3, (tempo >> 16) & 255, (tempo >> 8) & 255, tempo & 255,
      0, 255, 88, 4, score.meter[0], Math.log2(score.meter[1]), 24, 8,
      0, 192, 10]; // General MIDI music box, channel 1.
    for (const [pitch, beats] of score.notes) {
      if (!Number.isInteger(pitch) || pitch < 21 || pitch > 108 || !Number.isInteger(beats * 480) || beats <= 0) throw Error('Invalid score note.');
      track.push(0, 144, pitch, 72, ...vlq(beats * 480), 128, pitch, 0);
    }
    track.push(0, 255, 47, 0);
    const header = Buffer.from([77,84,104,100,0,0,0,6,0,0,0,1,1,224,77,84,114,107,0,0,0,0]);
    header.writeUInt32BE(track.length, 18);
    writeFileSync(join(root, 'web/music', score.file), Buffer.concat([header, Buffer.from(track)]));
  }
}
```
<!-- END SOURCE: tools/music.mjs -->

## Read and schedule the notes

`readMidi` in `web/music.js` reads the single-track melody files produced by the build. It checks the header and track length, then converts timed note events into start times and durations in seconds. It accepts at most 16,384 bytes, 256 notes, and 60 seconds. Overlapping notes and unfinished notes are rejected.

An audio context is the browser object used to create sounds and schedule when they play. `scheduleMidi` turns each MIDI pitch into a frequency. It creates a sine tone at the note's frequency and a quieter sine tone at twice that frequency. A gain control raises and lowers the volume around each note. Each note's pitch and duration come from the selected MIDI file.

The function schedules notes against the audio context's clock, so JavaScript timers do not set individual note times. It returns a cleanup function that stops scheduled sounds and disconnects their nodes.

## Start only after a request

`createMusicPlayer` opens or resumes the audio context inside the visitor's click handler, before fetching the MIDI. It caches decoded files for later requests. `TUNES` maps the three choice numbers to their labels and download paths.

A request counter prevents a pending MIDI load from starting playback after **Stop**. Stopping changes the counter and cancels scheduled sounds. Closing the player also closes its audio context. A timer stops the short excerpt after it finishes.

The [page controller](page.md#choose-and-play-music) connects these methods to the editor and recipient controls. It stops playback when the tune changes, a new card opens, or the page becomes hidden. Returning to the page does not resume music automatically.

[Download music.js](source/web/music.js.txt).

<!-- SOURCE: web/music.js -->
```javascript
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
          const response = await fetch(new URL(tune.file + '?v=1.1.0', import.meta.url));
          if (!response.ok) throw Error('The Christmas tune could not load.');
          midi = readMidi(await response.arrayBuffer()); cache.set(id, midi);
        }
        await resumed;
        if (request !== token) return;
        cancel = scheduleMidi(context, midi);
        playing = id; loading = false; onChange();
        timer = setTimeout(stop, (midi.duration + 0.3) * 1000);
      } catch (error) { if (request === token) stop(); throw error; }
    },
    stop,
    close() { stop(); if (context && context.state !== 'closed') return context.close(); },
  };
}
```
<!-- END SOURCE: web/music.js -->

The [testing page](tests.md#check-the-midi-files) covers note-by-note checks, malformed files, browser controls, and rendered audio samples.
