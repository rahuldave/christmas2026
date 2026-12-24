import { run, toolchain } from './toolchain.mjs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';
import { platform, release, arch } from 'node:os';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { blood } = toolchain();
run('node', ['tools/build.mjs', '--source-only'], root);
run(blood, ['pkg', 'fetch'], root);
run(blood, ['test', '--engine', 'native'], root, { ...process.env, BLOOD_NO_VERDICT_CACHE: '1' });
run(blood, ['check'], root);
run(blood, ['lint'], root);
run('node', ['tools/build.mjs'], root);
run('npm', ['test'], root);
run('npm', ['run', 'docs'], root);
run('node', ['tools/site.mjs'], root);
run('node', ['tools/test-compatibility.mjs'], root);
run('node', ['tools/test-browser.mjs'], root);
run('node', ['tools/test-photos.mjs'], root);
const browsers = JSON.parse(readFileSync(root + '/build/browser-results.json'));
const build = JSON.parse(readFileSync(root + '/web/build.json'));
writeFileSync(root + '/web/verification.json', JSON.stringify({
  checkedAt: new Date().toISOString(), platform: `${platform()} ${release()} ${arch()}`,
  compiler: build.compiler, wasm: build.wasm, blood: ['fresh native tests', 'check', 'lint', 'native preparation program', 'Wasm build'],
  javascript: 'node --test tests/*.test.mjs', browsers,
  compatibility: JSON.parse(readFileSync(root + '/build/compatibility-results.json')),
  photos: JSON.parse(readFileSync(root + '/build/photo-results.json')),
}, null, 2) + '\n');
run('node', ['tools/site.mjs'], root);
run('node', ['tools/check-links.mjs'], root);
