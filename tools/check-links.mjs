import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '_site');
const base = new URL('https://rahuldave.com/christmas2026/');
const failures = [];
const checked = new Set();
const unescape = s => s.replaceAll('&amp;', '&').replaceAll('&#39;', "'").replaceAll('&quot;', '"');
function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(item => {
    const path = join(dir, item.name);
    return item.isDirectory() ? walk(path) : [path];
  });
}
for (const file of walk(root).filter(p => p.endsWith('.html') || p.endsWith('.css'))) {
  const relative = file.slice(root.length + 1).split('\\').join('/');
  const source = readFileSync(file, 'utf8');
  const values = file.endsWith('.html')
    ? [...source.matchAll(/\b(?:href|src)=["']([^"']+)["']/g)].map(m => m[1])
    : [...source.matchAll(/url\(\s*["']?([^"')\s]+)["']?\s*\)|@import\s+["']([^"']+)["']/g)].map(m => m[1] || m[2]);
  for (const value of values) {
    if (/^(?:data:|mailto:|tel:|javascript:)/.test(value)) continue;
    let url;
    try { url = new URL(unescape(value), new URL(relative, base)); } catch { failures.push(`${relative}: bad URL ${value}`); continue; }
    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) continue;
    if (checked.has(url.href)) continue;
    checked.add(url.href);
    try {
      let target = resolve(root, decodeURIComponent(url.pathname.slice(base.pathname.length)));
      if (!target.startsWith(root + '/') && target !== root) throw Error('outside site');
      if (statSync(target).isDirectory()) target = join(target, 'index.html');
      if (!statSync(target).isFile()) throw Error('not a file');
      if (url.hash && target.endsWith('.html')) {
        const id = decodeURIComponent(url.hash.slice(1));
        const text = readFileSync(target, 'utf8');
        if (!text.includes(`id="${id}"`) && !text.includes(`name="${id}"`)) throw Error(`missing anchor ${id}`);
      }
    } catch (error) { failures.push(`${relative}: ${value} (${error.message})`); }
  }
}
if (failures.length) throw Error(failures.join('\n'));
console.log(`Checked ${checked.size} internal page, source, image, script, style and anchor links.`);
