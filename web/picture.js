const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

export function wrap(ctx, text, width) {
  const lines = [];
  for (const paragraph of text.split('\n')) {
    if (!paragraph) { lines.push(''); continue; }
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word;
      if (ctx.measureText(candidate).width <= width) { line = candidate; continue; }
      if (line) { lines.push(line); line = ''; }
      const characters = segmenter ? Array.from(segmenter.segment(word), part => part.segment) : [word];
      for (const char of characters) {
        if (ctx.measureText(line + char).width > width && line) { lines.push(line); line = ''; }
        line += char;
      }
    }
    lines.push(line);
  }
  return lines;
}

export async function makePicture(renderer, card) {
  const image = await renderer.capture(performance.now() / 1000);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1200; canvas.height = 1480;
    const ctx = canvas.getContext('2d');
    ctx.font = 'italic 28px Georgia';
    const names = wrap(ctx, `For ${card.recipient},`, 900);
    ctx.font = '38px Georgia';
    let lines = wrap(ctx, card.greeting || 'Wishing you a peaceful Christmas.', 900);
    const fontSize = lines.length > 6 ? 30 : 38;
    ctx.font = `${fontSize}px Georgia`;
    lines = wrap(ctx, card.greeting || 'Wishing you a peaceful Christmas.', 900);
    ctx.font = 'italic 25px Georgia';
    const signature = wrap(ctx, `With love, ${card.sender}`, 900);
    const contentHeight = names.length * 36 + lines.length * (fontSize + 8) + signature.length * 34 + 120;
    const paperHeight = Math.max(465, contentHeight);
    canvas.height = 900 + paperHeight + 115;
    // Changing canvas height resets its drawing state, so set each font again below.
    ctx.fillStyle = '#12232f'; ctx.fillRect(0, 0, 1200, canvas.height);
    const scale = Math.min(1200 / image.width, 920 / image.height);
    ctx.drawImage(image, (1200 - image.width * scale) / 2, 0, image.width * scale, image.height * scale);
    ctx.fillStyle = '#f1ebdc'; ctx.fillRect(90, 900, 1020, paperHeight);
    ctx.strokeStyle = '#bdb198'; ctx.strokeRect(105, 915, 990, paperHeight - 30);
    ctx.fillStyle = '#58664f'; ctx.font = 'italic 28px Georgia';
    let y = 965;
    for (const line of names) { ctx.fillText(line, 150, y, 900); y += 36; }
    y += 22;
    ctx.fillStyle = '#384139'; ctx.font = `${fontSize}px Georgia`;
    for (const line of lines) { ctx.fillText(line, 150, y, 900); y += fontSize + 8; }
    y = Math.max(y + 32, 900 + paperHeight - signature.length * 34 - 28);
    ctx.font = 'italic 25px Georgia'; ctx.fillStyle = '#536b59';
    for (const line of signature) { ctx.fillText(line, 150, y, 900); y += 34; }
    ctx.fillStyle = '#d6b879'; ctx.font = '17px Georgia'; ctx.textAlign = 'center';
    ctx.fillText('A LITTLE CHRISTMAS, JUST FOR YOU. 2026.', 600, canvas.height - 55);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw Error('The picture could not be saved.');
    return blob;
  } finally { image.close(); }
}
