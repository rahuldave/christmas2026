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
