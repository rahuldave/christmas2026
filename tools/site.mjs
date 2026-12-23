import { copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webFiles } from './files.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const site = join(root, '_site');
const forbidden = new Set(['.blood', '.git', '.venv', 'node_modules', 'build', '__pycache__', '.agents']);
function inspect(dir) {
  let bytes = 0, files = 0;
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, item.name);
    if (forbidden.has(item.name) || lstatSync(path).isSymbolicLink()) throw Error(`Unexpected published path: ${path}`);
    if (item.isDirectory()) { const child = inspect(path); bytes += child.bytes; files += child.files; }
    else { bytes += statSync(path).size; files++; }
  }
  return { bytes, files };
}
// Only this project's generated _site directory is replaced.
if (lstatSafe(site)?.isSymbolicLink()) throw Error('The output directory must not be a symbolic link.');
rmSync(site, { recursive: true, force: true });
mkdirSync(site, { recursive: true });
for (const file of webFiles) {
  const from = join(root, 'web', file), to = join(site, file);
  if (!lstatSync(from).isFile()) throw Error(`Missing app file: ${file}`);
  mkdirSync(dirname(to), { recursive: true }); copyFileSync(from, to);
}
if (existsSync(join(root, 'web/verification.json'))) copyFileSync(join(root, 'web/verification.json'), join(site, 'verification.json'));
const guide = join(root, 'docs/_site');
if (!existsSync(join(guide, 'index.html'))) throw Error('The code guide is missing. Run npm run docs before assembling the website.');
inspect(guide);
cpSync(guide, join(site, 'learn'), { recursive: true });
const summary = inspect(site);
if (summary.bytes > 20 * 1024 * 1024) throw Error(`The website is unexpectedly large: ${summary.bytes} bytes.`);
console.log(`Website is ready: ${summary.files} files, ${(summary.bytes / 1024 / 1024).toFixed(2)} MiB. No compiler caches.`);
function lstatSafe(path) { try { return lstatSync(path); } catch { return null; } }
