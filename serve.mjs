/* ============================================================
 * GeoPWA — serve.mjs
 * Servidor estático sin dependencias para previsualizar dist/.
 * Uso:  node serve.mjs [--port 8080] [--dir dist]
 * Nota: la geolocalización requiere HTTPS o localhost.
 * ============================================================ */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { networkInterfaces } from 'node:os';

const ROOT = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const arg = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const PORT = Number(arg('--port', process.env.PORT || 8080));
const DIR = arg('--dir', 'dist');
const BASE = join(ROOT, DIR);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

const server = createServer(async (req, res) => {
  try {
    let urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (urlPath === '/') urlPath = '/index.html';
    const filePath = normalize(join(BASE, urlPath));
    if (!filePath.startsWith(BASE)) { res.writeHead(403).end('Forbidden'); return; }

    const info = await stat(filePath).catch(() => null);
    if (!info || !info.isFile()) { res.writeHead(404).end('Not found'); return; }

    const body = await readFile(filePath);
    res.writeHead(200, {
      'Content-Type': MIME[extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(body);
  } catch (e) {
    res.writeHead(500).end('Server error');
  }
});

server.listen(PORT, () => {
  console.log(`\n\x1b[32mGeoPWA dev server\x1b[0m sirviendo \x1b[36m${DIR}/\x1b[0m`);
  console.log(`  Local:   \x1b[1mhttp://localhost:${PORT}\x1b[0m`);
  for (const [name, nets] of Object.entries(networkInterfaces())) {
    for (const net of nets || []) {
      if (net.family === 'IPv4' && !net.internal) {
        console.log(`  Red ${name}: \x1b[1mhttp://${net.address}:${PORT}\x1b[0m (HTTP)`);
      }
    }
  }
  console.log('\n  La geolocalización en móvil requiere HTTPS (localhost o GitHub Pages).\n');
});