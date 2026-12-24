---
title: Build and publish the website
---

The build produces the app's WebAssembly (Wasm) file, shader files, two MIDI files, and code guide. It then copies an explicit list of app files into the website folder. Compiler stores and package caches stay outside the published site.

## Select the tools

`tools/toolchain.mjs` finds Blood, checks for version 0.0.19, and selects a Wasm compiler and linker. The linker joins the compiled parts into the final module. The script checks Clang's major version and its target list.

The optional variables `BLOOD_BIN`, `BLOOD_CC`, and `BLOOD_WASM_LD` select explicit tool paths. The script also looks in common Homebrew paths, versioned Linux paths, and an installed Rust toolchain.

[Download toolchain.mjs](source/tools/toolchain.mjs.txt).

<!-- SOURCE: tools/toolchain.mjs -->
```javascript
import { accessSync, constants } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';

export function executable(path) {
  try { accessSync(path, constants.X_OK); return true; } catch { return false; }
}
export function which(name) {
  return (process.env.PATH || '').split(':').map(p => join(p, name)).find(executable);
}
export function output(command, args) {
  if (!command) return '';
  const r = spawnSync(command, args, { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : '';
}
export function run(command, args, cwd, env = process.env) {
  const r = spawnSync(command, args, { cwd, env, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  if (r.error) throw r.error;
  if (r.status !== 0) throw Error(`${command} ${args.join(' ')} exited ${r.status}`);
  return r.stdout;
}
export function toolchain() {
  const blood = process.env.BLOOD_BIN || which('blood') || join(homedir(), '.blood/bin/blood');
  const version = output(blood, ['--version']);
  if (!version.startsWith('blood 0.0.19 ')) throw Error(`Blood 0.0.19 is required; found ${version || 'none'}.`);
  const resolve = p => p && (p.includes('/') ? p : which(p));
  const candidates = [process.env.BLOOD_CC, '/opt/homebrew/opt/llvm/bin/clang', '/usr/local/opt/llvm/bin/clang',
    ...[23, 22, 21, 20].map(n => which(`clang-${n}`)), which('clang')];
  const cc = candidates.map(resolve).find(p => executable(p)
    && Number(output(p, ['--version']).match(/clang version (\d+)/)?.[1]) >= 20
    && /wasm32/.test(output(p, ['--print-targets'])));
  const rustc = which('rustc');
  const sysroot = output(rustc, ['--print', 'sysroot']);
  const host = output(rustc, ['-vV']).match(/^host: (.+)$/m)?.[1];
  const rustLinker = sysroot && host ? join(sysroot, 'lib/rustlib', host, 'bin/gcc-ld/wasm-ld') : '';
  const linker = [process.env.BLOOD_WASM_LD, which('wasm-ld'), '/opt/homebrew/opt/lld/bin/wasm-ld', rustLinker]
    .map(resolve).find(executable);
  if (!cc || !linker) throw Error('Install LLVM Clang 20+ with wasm32 support and wasm-ld. Set BLOOD_CC and BLOOD_WASM_LD when needed.');
  return { blood, version, cc, linker, env: { ...process.env, BLOOD_CC: cc, BLOOD_WASM_LD: linker } };
}
```
<!-- END SOURCE: tools/toolchain.mjs -->

## Compile the app and prepare the shader

`tools/build.mjs` copies the authored shader into a Blood string constant. It writes that constant to `generated/scene.blood`, so the native preparation program and Wasm program use the same shader source. The preparation program, [`main.blood`](shader.md#prepare-the-browser-and-metal-versions), writes the browser shader, Metal shader, controls description, and a small CPU reference image.

The script fetches the locked packages, builds and runs `christmas.main`, and compiles the app to Wasm. It also builds the MIDI files and translates the assembled shader for WebGL 2. It validates the Wasm module and rejects any imports. It writes compiler details, export names, translator version, and output hashes to `web/build.json`.

The `--source-only` option refreshes the generated constant before Blood tests. The `--wasm-only` option skips the native preparation program and is intended for work that does not change the shader. A full verification always runs the preparation program.

[Download build.mjs](source/tools/build.mjs.txt).

<!-- SOURCE: tools/build.mjs -->
```javascript
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { toolchain, run, output } from './toolchain.mjs';
import { translateScene } from './shader-gl.mjs';
import { buildMusic } from './music.mjs';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { blood, version, cc, linker, env } = toolchain();
for (const name of ['build', 'web', 'generated']) mkdirSync(join(root, name), { recursive: true });
const source = readFileSync(join(root, 'scene.wgsl'), 'utf8');
const sha = value => createHash('sha256').update(value).digest('hex');
if (process.argv.includes('--wasm-only')) {
  let previous;
  try { previous = JSON.parse(readFileSync(join(root, 'web/build.json'))); } catch {}
  if (previous?.shader.sha256 !== sha(source)) throw Error('The shader changed. Run a full build before using --wasm-only.');
}
const generated = `// Generated by tools/build.mjs from scene.wgsl.\nnamespace christmas\n\npub const SCENE_SOURCE: str = ${JSON.stringify(source)}\n`;
const path = join(root, 'generated/scene.blood');
let old;
try { old = readFileSync(path, 'utf8'); } catch {}
if (old !== generated) writeFileSync(path, generated);
if (process.argv.includes('--source-only')) process.exit(0);
run(blood, ['pkg', 'fetch'], root);
if (!process.argv.includes('--wasm-only')) {
  run(blood, ['build', 'christmas.main', '-o', 'build/prepare-scene'], root);
  run(join(root, 'build/prepare-scene'), [], root);
}
buildMusic(root);
const gl = translateScene(readFileSync(join(root, 'web/scene.wgsl'), 'utf8'));
writeFileSync(join(root, 'web/scene-gl.json'), JSON.stringify(gl, null, 2) + '\n');
run(blood, ['build', 'christmas', '--target', 'wasm32-unknown-unknown', '--emit', 'cdylib', '-o', 'web/app.wasm'], root, env);
const bytes = readFileSync(join(root, 'web/app.wasm'));
if (!WebAssembly.validate(bytes)) throw Error('Blood produced invalid Wasm.');
const module = new WebAssembly.Module(bytes);
const imports = WebAssembly.Module.imports(module);
if (imports.length) throw Error(`The card must run without imports: ${JSON.stringify(imports)}`);
const manifest = { compiler: version, target: 'wasm32-unknown-unknown',
  clang: output(cc, ['--version']).split('\n')[0], linker: output(linker, ['--version']),
  wasm: { bytes: bytes.length, sha256: sha(bytes) },
  webgl: { sha256: sha(readFileSync(join(root, 'web/scene-gl.json'))), translator: gl.translator },
  shader: { bytes: Buffer.byteLength(source), sha256: sha(source) },
  inputs: ['package.blood', 'package.lock', 'model.blood', 'browser.blood', 'main.blood', 'generated/scene.blood', 'scene.wgsl', 'tools/shader-gl.mjs', 'tools/music.mjs', 'music/scores.json', 'package-lock.json']
    .map(path => ({ path, sha256: sha(readFileSync(join(root, path))) })),
  exports: WebAssembly.Module.exports(module).map(e => e.name) };
writeFileSync(join(root, 'web/build.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`Built ${bytes.length} bytes of Blood Wasm, with no imports.`);
```
<!-- END SOURCE: tools/build.mjs -->

## Translate the shader for WebGL 2

`tools/shader-gl.mjs` uses `naga-wasm` 31.1.0 with Naga 31.0.1. The versions are pinned through npm. The translator converts Blood's assembled WGSL into GLSL ES 3.00, the shader language accepted by WebGL 2. Visitors load the generated shader code; they do not run the translator.

WebGPU measures fragment positions from the top of the image, while OpenGL measures them from the bottom. `translateScene` converts the vertical pixel coordinate passed to `shade`. The generated `shader_fs` and `shader_fs_pm` fragment functions each contain one matching call. The helper requires exactly two matches. Any other count stops the build.

The result is `web/scene-gl.json`, with a vertex program, fragment program, and descriptions of their input blocks. The browser uses those descriptions to connect the same two 32-byte Blood buffers. The original scene calculations stay in the shader.

[Download shader-gl.mjs](source/tools/shader-gl.mjs.txt).

<!-- SOURCE: tools/shader-gl.mjs -->
```javascript
import { translate, nagaVersion } from 'naga-wasm';

// WebGPU fragment positions start at the top; OpenGL positions start at the bottom.
export function translateScene(source) {
  const call = 'shade(pos.xy / frame.resolution, pos.xy)';
  if (source.split(call).length !== 3) throw Error('The Blood shader entry points changed. Check the WebGL coordinate conversion.');
  const point = 'vec2f(pos.x, frame.resolution.y - pos.y)';
  const compatible = source.replaceAll(call, 'shade(' + point + ' / frame.resolution, ' + point + ')');
  const stages = {};
  for (const stage of ['vertex', 'fragment']) {
    stages[stage] = translate({ from: 'wgsl', to: 'glsl', source: compatible,
      writeOptions: { version: '300 es', stage, entryPoint: stage === 'vertex' ? 'shader_vs' : 'shader_fs' } });
  }
  return { translator: 'naga-wasm 31.1.0 (Naga ' + nagaVersion + ')', ...stages };
}
```
<!-- END SOURCE: tools/shader-gl.mjs -->

`buildMusic` writes the MIDI files from the identified old scores. The [music page](music.md#build-the-midi-files) explains that step and includes its source.

## Keep the guide's source blocks current

`tools/docs.mjs` replaces marked regions in the Markdown pages with the source used by the build. Each region names a file from `tools/files.mjs`. The script refuses unlisted paths.

It also creates plain text downloads under `docs/source/`. Those copies have a `.txt` ending, so opening an HTML source download does not run it as an app. The `--check` option fails if a source listing is stale and leaves the listing unchanged.

[Download docs.mjs](source/tools/docs.mjs.txt).

<!-- SOURCE: tools/docs.mjs -->
```javascript
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sourceFiles } from './files.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const docs = join(root, 'docs');
const check = process.argv.includes('--check');
let changed = 0;
for (const entry of readdirSync(docs)) {
  if (!entry.endsWith('.md')) continue;
  const path = join(docs, entry);
  const before = readFileSync(path, 'utf8');
  const after = before.replace(/<!-- SOURCE: ([^\n]+) -->[\s\S]*?<!-- END SOURCE: \1 -->/g, (_match, file) => {
    if (!sourceFiles.includes(file)) throw Error(`Unlisted source in ${entry}: ${file}`);
    const language = { '.blood': 'blood', '.js': 'javascript', '.mjs': 'javascript', '.wgsl': 'wgsl',
      '.json': 'json', '.yml': 'yaml', '.css': 'css', '.html': 'html', '.svg': 'xml' }[extname(file)] || 'text';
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
```
<!-- END SOURCE: tools/docs.mjs -->

Smalldocs reads `docs/_smalldocs.yml`. It uses the Folio theme, the navigation below, and a small stylesheet that matches the card. The verification uses strict mode. The strict build fails on unresolved local links and missing assets.

<!-- SOURCE: docs/_smalldocs.yml -->
```yaml
project:
  type: website
  output-dir: _site
  render:
    - index.md
    - run.md
    - model.md
    - wasm.md
    - shader.md
    - renderer.md
    - fallback.md
    - page.md
    - sharing.md
    - music.md
    - pictures.md
    - build.md
    - tests.md
    - reference.md
  pre-render:
    - node ../tools/docs.mjs
  resources:
    - "assets/**"
    - "source/**"

website:
  title: A little Christmas
  description: Learn how a Blood program, WebAssembly, and a shader make a Christmas card that travels in a link.
  site-url: https://rahuldave.com/christmas2026/learn/
  favicon: assets/globe.svg
  repo-url: https://github.com/rahuldave/christmas2026
  page-navigation: true
  navbar:
    left:
      - href: index.md
        text: The code guide
      - href: https://rahuldave.com/christmas2026/
        text: Open the card
  sidebar:
    style: floating
    contents:
      - index.md
      - run.md
      - model.md
      - wasm.md
      - shader.md
      - renderer.md
      - fallback.md
      - page.md
      - sharing.md
      - music.md
      - pictures.md
      - build.md
      - tests.md
      - reference.md
  page-footer:
    left: Blood 0.0.19
    right: Built with Smalldocs

theme: folio
toc: true
code-copy: true
css: assets/guide.css
```
<!-- END SOURCE: docs/_smalldocs.yml -->

<!-- SOURCE: docs/assets/guide.css -->
```css
:root { --sd-accent: #d6b879; --sd-accent-hover: #ead4a5; --sd-bg: #142630; --sd-link-color: #d6b879; }
.shader-lab { display: block; width: 100%; height: 570px; border: 1px solid #687b8066; border-radius: 3px; margin: 25px 0 12px; background: #12232f; }
pre { max-height: 700px; overflow: auto; }code { font-variant-ligatures: none; }@media(max-width:500px) {.shader-lab { height: 580px; }}
```
<!-- END SOURCE: docs/assets/guide.css -->

## Assemble a clean site

`tools/files.mjs` lists the app files to publish and the source files to offer as downloads. `tools/site.mjs` copies those app files and the rendered guide into `_site/`. It refuses symbolic links, cache directories, and a site larger than 20 MiB.

Runtime URLs carry the release query `?v=1.1.0` for browser code, styles, Wasm, shaders, and MIDI. The query gives each release a different asset URL. It helps avoid a cached Wasm module beside newer code with a different set of `Card` fields. Update the release value together in entry pages, module imports, and asset requests.

The site limit helps catch compiler caches copied into the website by mistake. It is not a limit on the size of a personal card. The URL reader has its own smaller [fragment and byte limits](sharing.md).

<!-- SOURCE: tools/files.mjs -->
```javascript
export const webFiles = [
  'index.html', 'app.js', 'blood.js', 'card-codec.js', 'renderer.js', 'simple-scene.js', 'picture.js',
  'webgl-renderer.js', 'scene-gl.json', 'music.js', 'music/jingle-bells.mid', 'music/silent-night.mid', 'style.css', 'icons.css', 'favicon.svg', 'app.wasm', 'scene.wgsl', 'scene.metal', 'shader.json', 'build.json',
  'preview.png', 'COPYING.txt', 'lab/index.html', 'lab/lab.js', 'lab/lab.css',
];
export const sourceFiles = [
  'package.blood', 'package.lock', 'blood-version', 'model.blood', 'browser.blood', 'main.blood', 'model_tests.blood',
  'scene.wgsl', 'generated/scene.blood', 'package.json',
  'web/index.html', 'web/app.js', 'web/blood.js', 'web/card-codec.js', 'web/renderer.js',
  'web/music.js', 'music/scores.json', 'tools/music.mjs', 'web/webgl-renderer.js', 'web/simple-scene.js', 'web/picture.js', 'web/style.css', 'web/icons.css', 'web/favicon.svg',
  'web/lab/index.html', 'web/lab/lab.js', 'web/lab/lab.css',
  'tools/shader-gl.mjs', 'tools/toolchain.mjs', 'tools/build.mjs', 'tools/verify.mjs', 'tools/files.mjs', 'tools/docs.mjs',
  'tools/site.mjs', 'tools/server.mjs', 'tools/serve.mjs', 'tools/test-browser.mjs', 'tools/test-compatibility.mjs', 'tools/check-links.mjs',
  'tests/music.test.mjs', 'tests/wasm.test.mjs', 'tests/card-codec.test.mjs', 'tests/picture.test.mjs', 'docs/_smalldocs.yml', 'docs/assets/guide.css',
  '.github/workflows/pages.yml',
];
```
<!-- END SOURCE: tools/files.mjs -->

<!-- SOURCE: tools/site.mjs -->
```javascript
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
```
<!-- END SOURCE: tools/site.mjs -->

## Serve and check the local files

`tools/server.mjs` starts a local HTTP server under `/christmas2026/`. That path matches the GitHub Pages project path. The server supplies the Wasm content type, rejects paths outside the site, and has a close function for tests.

`tools/serve.mjs` is the command line entry point. It closes the server on Control+C. `tools/check-links.mjs` checks the rendered HTML and CSS for internal page, source, image, style, script, and anchor links.

<!-- SOURCE: tools/server.mjs -->
```javascript
import { createServer } from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';

export async function startServer(dir, { port = 0, prefix = '/christmas2026/' } = {}) {
  const root = resolve(dir);
  const server = createServer((request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      if (!pathname.startsWith(prefix)) { response.writeHead(404); response.end('Not found'); return; }
      let path = resolve(root, pathname.slice(prefix.length));
      if (path !== root && !path.startsWith(root + sep)) throw Error('Invalid path');
      if (statSync(path).isDirectory()) path = join(path, 'index.html');
      const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
        '.wasm': 'application/wasm', '.mid': 'audio/midi', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png',
        '.json': 'application/json', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain', '.md': 'text/plain', '.blood': 'text/plain', '.wgsl': 'text/plain', '.metal': 'text/plain' }[extname(path)];
      response.writeHead(200, { 'Content-Type': mime || 'application/octet-stream', 'Cache-Control': 'no-store' });
      response.end(request.method === 'HEAD' ? undefined : readFileSync(path));
    } catch { response.writeHead(404); response.end('Not found'); }
  });
  await new Promise(resolve => server.listen(port, '127.0.0.1', resolve));
  return { server, url: `http://127.0.0.1:${server.address().port}${prefix}`,
    close: () => new Promise((resolve, reject) => { server.closeAllConnections(); server.close(error => error ? reject(error) : resolve()); }) };
}
```
<!-- END SOURCE: tools/server.mjs -->

<!-- SOURCE: tools/serve.mjs -->
```javascript
import { startServer } from './server.mjs';
const dir = process.argv[2] || '_site';
const port = Number(process.env.PORT || 4173);
const site = await startServer(dir, { port });
console.log(`Christmas card: ${site.url}`);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => { await site.close(); process.exit(0); });
```
<!-- END SOURCE: tools/serve.mjs -->

<!-- SOURCE: tools/check-links.mjs -->
```javascript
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
```
<!-- END SOURCE: tools/check-links.mjs -->

## Publish after verification

The GitHub Actions workflow verifies a push to `main`, uploads the selected website, and deploys it with GitHub Pages. A pull request runs verification without publishing. The deployment depends on the verification job succeeding.

Enable GitHub Pages with **GitHub Actions** as the publishing source in the repository settings. The workflow does not create a server or a database for the app.

[Read the workflow on GitHub](https://github.com/rahuldave/christmas2026/actions).

<!-- SOURCE: .github/workflows/pages.yml -->
```yaml
name: Verify and publish Christmas

on:
  push:
    branches: [main]
  pull_request:
  workflow_dispatch:

permissions:
  contents: read

concurrency:
  group: christmas-pages-${{ github.ref }}
  cancel-in-progress: true

jobs:
  verify:
    runs-on: ubuntu-24.04
    timeout-minutes: 30
    env:
      BLOOD_CC: /usr/bin/clang-20
      BLOOD_WASM_LD: /usr/bin/wasm-ld-20
      BLOOD_NO_VERDICT_CACHE: "1"
      LIBGL_ALWAYS_SOFTWARE: "1"
    steps:
      - uses: actions/checkout@v7.0.1
      - uses: actions/setup-node@v7.2.0
        with:
          node-version: "22"
          cache: npm
      - uses: astral-sh/setup-uv@v10.4.2
      - name: Use Ubuntu's primary package mirror
        run: |
          for source in /etc/apt/apt-mirrors.txt /etc/apt/sources.list /etc/apt/sources.list.d/*.list /etc/apt/sources.list.d/*.sources; do
            if [ -f "$source" ]; then
              sudo sed -i -E 's|https?://azure.archive.ubuntu.com/ubuntu|https://archive.ubuntu.com/ubuntu|g' "$source"
            fi
          done
      - name: Install LLVM 20
        timeout-minutes: 8
        run: |
          curl -fsSL https://apt.llvm.org/llvm.sh -o /tmp/install-llvm.sh
          sudo bash /tmp/install-llvm.sh 20
          sudo apt-get install -y mesa-vulkan-drivers libgl1-mesa-dri xvfb xauth
      - name: Install Blood 0.0.19
        run: |
          curl -fsSL https://raw.githubusercontent.com/anomalyco/blood/v0.0.19/tools/install/install.sh -o /tmp/install-blood.sh
          sh /tmp/install-blood.sh --version 0.0.19
          echo "$HOME/.blood/bin" >> "$GITHUB_PATH"
      - run: npm ci
      - name: Install browser engines and system libraries
        timeout-minutes: 8
        run: npx playwright install --with-deps --no-shell chromium firefox webkit
      - name: Verify Blood, shaders, Wasm, browsers, guide and links
        run: xvfb-run -a --server-args="-screen 0 1920x1600x24" npm run verify
      - uses: actions/upload-artifact@v7.0.2
        if: always()
        with:
          name: christmas-verification
          path: |
            build/browser-results.json
            build/compatibility-results.json
            web/verification.json
            build/*.png
          retention-days: 7
      - uses: actions/upload-pages-artifact@v4
        if: github.event_name != 'pull_request'
        with:
          path: _site

  deploy:
    if: github.event_name != 'pull_request'
    needs: verify
    runs-on: ubuntu-24.04
    permissions:
      pages: write
      id-token: write
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - name: Publish the verified website
        id: deployment
        uses: actions/deploy-pages@v4
```
<!-- END SOURCE: .github/workflows/pages.yml -->
