import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function workerRuntime(origin = 'https://rahuldave.com') {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const bundle = await build({ entryPoints: [resolve(root, 'worker/index.js')], bundle: true, write: false, format: 'esm', platform: 'browser', external: ['cloudflare:workers'] });
  const worker = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2026-12-01',
    bindings: { ALLOWED_ORIGINS: origin }, r2Buckets: ['CARDS'],
    durableObjects: { CARD_QUOTA: { className: 'CardQuota', useSQLite: true } },
    ratelimits: {
      WRITE_LIMIT: { namespace_id: '2026122401', simple: { limit: 1000, period: 60 } },
      READ_LIMIT: { namespace_id: '2026122402', simple: { limit: 1000, period: 60 } },
    },
  }));
  try { await worker.ready; }
  catch (error) { await worker.dispose(); throw error; }
  return worker;
}
