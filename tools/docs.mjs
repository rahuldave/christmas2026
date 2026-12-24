import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sourceFiles } from './files.mjs';
import { checkSnippets } from './snippets.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const docs = join(root, 'docs');
const check = process.argv.includes('--check');
let changed = 0, snippets = 0;
const sourceCache = new Map();
function readSource(file) {
  if (!sourceFiles.includes(file)) throw Error('Unlisted snippet source: ' + file);
  if (!sourceCache.has(file)) sourceCache.set(file, readFileSync(join(root, file), 'utf8'));
  return sourceCache.get(file);
}
for (const entry of readdirSync(docs)) {
  if (!entry.endsWith('.md')) continue;
  const path = join(docs, entry);
  const before = readFileSync(path, 'utf8');
  try { snippets += checkSnippets(before, readSource); }
  catch (error) { throw Error(entry + ': ' + error.message); }
  const after = before.replace(/<!-- SOURCE: ([^\n]+) -->[\s\S]*?<!-- END SOURCE: \1 -->/g, (_match, file) => {
    if (!sourceFiles.includes(file)) throw Error(`Unlisted source in ${entry}: ${file}`);
    const language = { '.blood': 'blood', '.js': 'javascript', '.mjs': 'javascript', '.wgsl': 'wgsl',
      '.json': 'json', '.yml': 'yaml', '.sh': 'sh', '.css': 'css', '.html': 'html', '.svg': 'xml' }[extname(file)] || 'text';
    const source = readFileSync(join(root, file), 'utf8').trimEnd();
    return `<!-- SOURCE: ${file} -->\n\`\`\`${language}\n${source}\n\`\`\`\n<!-- END SOURCE: ${file} -->`;
  });
  if (before !== after) {
    if (check) throw Error(`Source listings need a refresh: ${entry}. Run node tools/docs.mjs.`);
    writeFileSync(path, after); changed++;
  }
}
if (!check) {
  for (const file of sourceFiles) {
    const path = join(docs, 'source', file + '.txt');
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, readFileSync(join(root, file)));
  }
}
console.log(`Source listings ${check ? 'checked' : 'synchronized'}; ${changed} pages updated.`);

console.log('Checked ' + snippets + ' nearby code snippets against their source files.');
