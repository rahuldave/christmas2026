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
