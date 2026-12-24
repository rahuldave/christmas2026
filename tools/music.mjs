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
