// Keep short teaching excerpts tied to the real program, without replacing them with whole files.
export function checkSnippets(markdown, readSource) {
  const text = markdown.replace(/^<!-- SOURCE: ([^\r\n]+) -->[\s\S]*?^<!-- END SOURCE: \1 -->/gm, '');
  const lines = value => {
    const result = value.split(/\r?\n/);
    while (result.length && !result[0].trim()) result.shift();
    while (result.length && !result.at(-1).trim()) result.pop();
    return result;
  };
  const dedent = value => {
    const used = value.filter(line => line.trim());
    const margin = used.length ? Math.min(...used.map(line => line.match(/^[ \t]*/)[0].length)) : 0;
    return value.map(line => line.slice(margin).trimEnd()).join('\n');
  };
  const pattern = /^<!-- SNIPPET: ([^\r\n]+) -->\s*\x60{3}[^\r\n]*\r?\n([\s\S]*?)\r?\n\x60{3}\s*<!-- END SNIPPET: \1 -->/gm;
  const openings = [...text.matchAll(/^<!-- SNIPPET:/gm)].length;
  const endings = [...text.matchAll(/^<!-- END SNIPPET:/gm)].length;
  let count = 0;
  for (const match of text.matchAll(pattern)) {
    const file = match[1], excerpt = lines(match[2]);
    if (!excerpt.length) throw Error('An empty code snippet names ' + file + '.');
    const source = readSource(file).split(/\r?\n/);
    const expected = dedent(excerpt);
    const found = source.some((line, at) => line.trim() === excerpt[0].trim()
      && dedent(source.slice(at, at + excerpt.length)) === expected);
    if (!found) {
      throw Error('A nearby code snippet no longer matches ' + file + '. Update the excerpt beside its explanation.');
    }
    count++;
  }
  if (count !== openings || count !== endings) throw Error('A SNIPPET block has an unmatched marker or code fence.');
  return count;
}
