// خادم ملفات ثابتة صغير. الفيديو لا يغادر متصفح المستخدم إطلاقاً.
import http from 'node:http';
import { execFile } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const mounts = [
  ['/vendor/', path.join(root, 'node_modules/@mediapipe/tasks-vision')],
  ['/models/', path.join(root, 'models')],
  ['/', path.join(root, 'public')],
];
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm', '.task': 'application/octet-stream', '.json': 'application/json',
  '.svg': 'image/svg+xml',
};

export const server = http.createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end();
    let url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (url === '/health') return res.writeHead(200).end('ok');
    if (url === '/') url = '/index.html';
    const [prefix, dir] = mounts.find(([p]) => url.startsWith(p));
    const file = path.join(dir, url.slice(prefix.length));
    if (!file.startsWith(dir + path.sep)) return res.writeHead(403).end();
    const info = await stat(file);
    if (!info.isFile()) throw new Error('not a file');
    res.writeHead(200, {
      'Content-Type': types[path.extname(file)] || 'application/octet-stream',
      'Content-Length': info.size,
      'Cache-Control': prefix === '/' ? 'no-cache' : 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      'Permissions-Policy': 'camera=(self)',
    });
    res.end(req.method === 'HEAD' ? undefined : await readFile(file));
  } catch {
    res.writeHead(404).end('not found');
  }
});

const port = process.env.PORT || 3000;
server.listen(port, () => {
  const url = `http://localhost:${port}`;
  console.log(`Local: ${url}`);
  if (process.env.npm_lifecycle_event === 'dev' && process.platform === 'darwin') {
    execFile('open', [url], () => {});
  }
});
