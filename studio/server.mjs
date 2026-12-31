// Local static server for the dashboard. Only listens on this machine.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 4646);
const mounts = { '/model/': 'model', '/three/': 'node_modules/three', '/mediabunny/': 'node_modules/mediabunny/dist/bundles', '/': 'web' };
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wav': 'audio/wav', '.css': 'text/css', '.json': 'application/json' };

http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  if (url === '/') url = '/index.html';
  const mount = Object.keys(mounts).find((m) => url.startsWith(m));
  const base = path.join(root, mounts[mount]);
  const file = path.join(base, url.slice(mount.length));
  if (!file.startsWith(base + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end('Not found'); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`Duck Studio: http://localhost:${port}`));
