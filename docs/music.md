---
title: Choose and play a short Christmas tune
---

Each card can have one attached tune. A fresh card comes with **Jingle Bells**. The recipient uses the small **Play music** button to choose when to listen. Opening a card never starts sound by itself.

The downloads are MIDI files. MIDI stores which notes to play and when, rather than a recording. The browser reads those files and plays a quiet music-box sound.

Open the [card](https://rahuldave.com/christmas2026/) or your [local copy](run.md) and press **Play music**. Use **Edit this card** to choose **Silent Night** or **No music**. The editor has the preview and MIDI download. Choose **Preview my card**, then **Share this card**. Open the link in a fresh tab to check that playback still waits for **Play music**.

## Identify the scores

The notes come from these identified public-domain printed scores. They are short melody excerpts without accompaniment.

| Choice | Printed source and excerpt | Length and download |
|---|---|---|
| Jingle Bells | *Songs of Service* (1918), no. 139, printed page 226. James Pierpont; arrangement by Henry S. Sawyer, copyright 1911. First two chorus bars, repeated once. | About 9.23 seconds. [Download MIDI](https://rahuldave.com/christmas2026/music/jingle-bells.mid). |
| Silent Night | *Carols for Christmas Tide* (1859), edited by J. Freeman Young, no. 1, page 3. Melody by Franz Xaver Gruber. Opening two bars. | 8 seconds. [Download MIDI](https://rahuldave.com/christmas2026/music/silent-night.mid). |

Both excerpts use the top voice, meaning the uppermost melody line on the printed page. The Jingle Bells [catalogue entry](https://hymnary.org/hymn/SoS1918/139) and [score scan](https://hymnary.org/page/fetch/SoS1918/228/high/139) identify its edition. The Silent Night [source page](https://www.hymnsandcarolsofchristmas.com/Hymns_and_Carols/silent_night_holy_night.htm) and [1859 scan](https://www.hymnsandcarolsofchristmas.com/Hymns_and_Carols/Images/JF_Young/C-Tide-03-High.jpg) identify its edition.

`music/scores.json` keeps the source credit beside each transcription. For example:

<!-- SNIPPET: music/scores.json -->
```json
    "source": "Songs of Service (1918), no. 139, printed page 226. James Pierpont; arrangement by Henry S. Sawyer, copyright 1911.",
    "excerpt": "Top voice of the first two chorus bars, repeated once. No accompaniment.",
    "url": "https://hymnary.org/hymn/SoS1918/139",
    "scan": "https://hymnary.org/page/fetch/SoS1918/228/high/139",
    "year": 1918
```
<!-- END SNIPPET: music/scores.json -->

The same file records each note as a pair:

<!-- SNIPPET: music/scores.json -->
```json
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
```
<!-- END SNIPPET: music/scores.json -->

The first number in each pair is the MIDI pitch. The second is its length measured in quarter-note beats. The `bpm` field gives the number of those beats per minute. The complete score data, including both source credits, is at the end of this chapter.

## Keep the choice in the card

Blood stores a whole number for the choice:

<!-- SNIPPET: model.blood -->
```blood
    pub palette: u32
    pub snow: f32
    pub lights: bool
    pub seed: u32
    pub music: u32 = 0
```
<!-- END SNIPPET: model.blood -->

Zero is the field's fallback for a missing choice. New cards use a different starting value, set explicitly by `default_card`:

<!-- SNIPPET: model.blood -->
```blood
        palette: 0
        snow: 0.55
        lights: true
        seed: 26
        music: 1
    }
```
<!-- END SNIPPET: model.blood -->

The browser's matching table gives each choice its title and file:

<!-- SNIPPET: web/music.js -->
```javascript
export const TUNES = Object.freeze([
  { id: 0, title: 'No music', file: null },
  { id: 1, title: 'Jingle Bells', file: 'music/jingle-bells.mid' },
  { id: 2, title: 'Silent Night', file: 'music/silent-night.mid' },
]);
```
<!-- END SNIPPET: web/music.js -->

The [URL writer](sharing.md#encode-the-values) adds music as an optional eleventh value in the older link format. Old ten-value links stay silent. New short links retrieve the choice as part of the saved card. Neither format stores the MIDI file bytes or whether the sender was playing it.

Starting a fresh card stops playback and attaches Jingle Bells again. A selected song and sound actually playing are separate states.

The player lives in JavaScript because browser sound belongs to the page. Blood continues to store and validate the saved choice.

## Keep the card's music control small

The card shows one small playback button inside the paper letter, immediately after the greeting:

<!-- SNIPPET: web/index.html -->
```html
          <p class="greeting" id="greeting">May your Christmas be full of small joys, warm company, and a little wonder.</p>
          <div class="music-controls" id="music-controls" hidden>
            <button type="button" class="tool-button" id="play-music" aria-pressed="false" disabled>Play music</button>
          </div>
```
<!-- END SNIPPET: web/index.html -->

`updateMusic` names the attached tune for assistive software while keeping the visible label short:

<!-- SNIPPET: web/app.js -->
```javascript
function updateMusic() {
  if (!core || stopped) return;
  const tune = TUNES[core.card.music];
  const state = music.snapshot();
  $('music-controls').hidden = !tune.file;
  $('play-music').textContent = state.playing === tune.id && tune.file ? 'Ⅱ Stop music' : '♪ Play music';
  $('play-music').setAttribute('aria-label', (state.playing === tune.id && tune.file ? 'Stop ' : 'Play ') + tune.title);
  $('play-music').setAttribute('aria-pressed', String(state.playing === tune.id && !!tune.file));
  $('play-music').disabled = !appReady || state.loading;
  const preview = Number(form.elements.music.value), previewTune = TUNES[preview];
  $('midi-download').hidden = !previewTune.file;
  if (previewTune.file) $('midi-download').href = previewTune.file;
  $('preview-music').disabled = !preview || state.loading;
  $('preview-music').textContent = state.playing === preview && preview ? 'Stop music' : 'Preview music';
}
```
<!-- END SNIPPET: web/app.js -->

When the attached song is playing, the button says **Stop music**. Otherwise it says **Play music**. `aria-label` gives the full song name, and `aria-pressed` reports whether that song is playing. A card with **No music** hides this control.

Selection stays in the editor:

<!-- SNIPPET: web/index.html -->
```html
          <label>Christmas music<select name="music" id="music-choice">
            <option value="0">No music</option>
            <option value="1">Jingle Bells · short music box</option>
            <option value="2">Silent Night · short music box</option>
          </select></label>
          <button type="button" class="button button-paper" id="preview-music" disabled>Preview music</button>
          <a id="midi-download" class="midi-download" download hidden>Download MIDI</a>
          <p class="music-hint">The recipient taps Play to hear your tune. Music never starts by itself.</p>
```
<!-- END SNIPPET: web/index.html -->

The editor's **Preview music** plays its draft choice. **Download MIDI** follows that same draft, even before it is applied to the card. **Preview my card** applies the edited choice, and **Share this card** puts it in the link.

The card's playback button always passes its attached tune to `playMusic`. The helper starts that tune or stops it if it is already playing:

<!-- SNIPPET: web/app.js -->
```javascript
async function playMusic(choice) {
  try {
    if (music.snapshot().playing === choice) music.stop();
    else await music.play(choice);
  } catch (error) { report(error.message, true); }
}
```
<!-- END SNIPPET: web/app.js -->

No selection or card-opening code calls `play` by itself. Only an explicit playback request starts the player.


## Build the MIDI files

`tools/music.mjs` reads `music/scores.json` during `npm run build`. To rebuild only these files from the project root, run:

```sh
node --input-type=module -e 'import { buildMusic } from "./tools/music.mjs"; buildMusic(process.cwd())'
```

The writer checks the identified score year and prepares timing information:

<!-- SNIPPET: tools/music.mjs -->
```javascript
  for (const score of scores) {
    if (![1, 2].includes(score.id) || score.year > 1930) throw Error('Use an identified score at least 95 years old.');
    const tempo = Math.round(60000000 / score.bpm);
    const track = [...text(3, score.title), ...text(2, score.source + ' ' + score.url),
      0, 255, 81, 3, (tempo >> 16) & 255, (tempo >> 8) & 255, tempo & 255,
      0, 255, 88, 4, score.meter[0], Math.log2(score.meter[1]), 24, 8,
      0, 192, 10]; // General MIDI music box, channel 1.
```
<!-- END SNIPPET: tools/music.mjs -->

MIDI tempo uses microseconds per quarter note. The file also records the title, source, time signature, and General MIDI music-box instrument choice.

Each score note becomes a start and an end event:

<!-- SNIPPET: tools/music.mjs -->
```javascript
    for (const [pitch, beats] of score.notes) {
      if (!Number.isInteger(pitch) || pitch < 21 || pitch > 108 || !Number.isInteger(beats * 480) || beats <= 0) throw Error('Invalid score note.');
      track.push(0, 144, pitch, 72, ...vlq(beats * 480), 128, pitch, 0);
    }
    track.push(0, 255, 47, 0);
    const header = Buffer.from([77,84,104,100,0,0,0,6,0,0,0,1,1,224,77,84,114,107,0,0,0,0]);
    header.writeUInt32BE(track.length, 18);
    writeFileSync(join(root, 'web/music', score.file), Buffer.concat([header, Buffer.from(track)]));
```
<!-- END SNIPPET: tools/music.mjs -->

The MIDI file divides a quarter note into 480 ticks. Multiplying `beats` by 480 gives the event's duration. The check rejects pitches outside the chosen range and durations that do not fit an exact tick count.

The output uses Standard MIDI format 0, with one track holding the melody and timing information. The browser player uses its own music-box sound, so it does not need an external instrument file.

## Read and schedule the notes

`web/music.js` reads only the small, one-note-at-a-time files supplied with this app. It checks the header, format, track count, and byte limit:

<!-- SNIPPET: web/music.js -->
```javascript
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
```
<!-- END SNIPPET: web/music.js -->

The reader refuses files above 16,384 bytes, more than 256 notes, or more than 60 seconds. It also refuses overlapping notes, missing note endings, and unfinished tracks. It is not a general MIDI player.

A start event records the note. Its matching end event gives the duration:

<!-- SNIPPET: web/music.js -->
```javascript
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
```
<!-- END SNIPPET: web/music.js -->

The returned `notes` list contains pitch, start time, duration, and strength. `scheduleMidi` sends those times to the browser's audio clock:

<!-- SNIPPET: web/music.js -->
```javascript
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
```
<!-- END SNIPPET: web/music.js -->

An audio context is the browser object that manages sounds and their clock. `when` and `end` are positions on that clock. The gain envelope is the rise and fall in loudness, so each note starts softly and fades.

The sound uses a sine wave plus a quieter wave one octave above it:

<!-- SNIPPET: web/music.js -->
```javascript
    for (const [ratio, level] of [[1, 1], [2, 0.18]]) {
      const oscillator = context.createOscillator(), gain = context.createGain();
      oscillator.type = 'sine'; oscillator.frequency.value = frequency * ratio;
      gain.gain.value = level; oscillator.connect(gain); gain.connect(envelope);
      oscillator.start(when); oscillator.stop(end + 0.13);
      sources.push(oscillator); nodes.push(oscillator, gain);
    }
```
<!-- END SNIPPET: web/music.js -->

An oscillator produces a repeating wave. All pitches and durations still come from the MIDI file. The code chooses only the sound used to play them.

Stopping cancels sources and disconnects the sound objects:

<!-- SNIPPET: web/music.js -->
```javascript
  return () => {
    for (const source of sources) { try { source.stop(); } catch {} }
    for (const node of nodes) node.disconnect();
  };
```
<!-- END SNIPPET: web/music.js -->

This cleanup prevents an old preview from continuing under a new tune.

## Start only after a request

The player starts or resumes its audio context inside the click handler, before fetching a file:

<!-- SNIPPET: web/music.js -->
```javascript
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
```
<!-- END SNIPPET: web/music.js -->

Browsers such as iPhone Safari tie permission to play sound to a user action. Starting the audio context before the fetch keeps that connection to the click. The player does not try to bypass that rule.

Once the file arrives, it schedules the notes and sets an automatic stop:

<!-- SNIPPET: web/music.js -->
```javascript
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
```
<!-- END SNIPPET: web/music.js -->

`cache` keeps a tune already read. The player compares `request` with `token`. If the visitor clicks Stop during a download, that comparison prevents playback when the fetch finishes.

The error path makes the same comparison:

<!-- SNIPPET: web/music.js -->
```javascript
      } catch (error) {
        if (request !== token) return;
        stop(); throw error;
      }
```
<!-- END SNIPPET: web/music.js -->

An error from an older, cancelled play request is ignored. A failure from the current request stops that attempt and reaches the page's error message. Ignoring the old failure keeps it from interrupting a newer choice.


The stop function cancels pending playback too:

<!-- SNIPPET: web/music.js -->
```javascript
  function stop() {
    token++; clearTimeout(timer); cancel?.(); cancel = undefined;
    if (context?.state === 'running') context.suspend().catch(() => {});
    playing = 0; loading = false; onChange();
  }
```
<!-- END SNIPPET: web/music.js -->

The page calls it when the visitor stops playback, changes or saves a choice, closes the editor, changes cards, hides the page, or leaves. Final cleanup also closes the audio context.

Try starting a preview, then closing the editor. It should stop immediately. Open the shared link in another tab. The chosen tune should be available but silent until you press Play.

## Read the complete files

The excerpts above come from these files. Each listing below is the whole file used by the build. You can also download it as plain text.

### music/scores.json

[Download music/scores.json](source/music/scores.json.txt).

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

### tools/music.mjs

[Download tools/music.mjs](source/tools/music.mjs.txt).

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

### web/music.js

[Download web/music.js](source/web/music.js.txt).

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
```
<!-- END SOURCE: web/music.js -->
