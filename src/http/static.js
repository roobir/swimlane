// Serves the built web UI (web/dist) — every JS, CSS, font and icon is local, nothing
// comes from a CDN. Hashed files under /assets/ are cached for a year; index.html is
// never cached and is returned for any other GET path so client-side routes work.
import fs from 'node:fs';
import path from 'node:path';
import { HttpError, SECURITY_HEADERS } from './util.js';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.json': 'application/json',
};

export function createStatic(webDir) {
  const root = path.resolve(webDir);
  const index = path.join(root, 'index.html');

  return function serveStatic(req, res, pathname) {
    let decoded;
    try { decoded = decodeURIComponent(pathname); } catch { decoded = '/'; }
    if (decoded.includes('\0')) throw new HttpError(400, 'Invalid path');
    let file = path.resolve(root, '.' + decoded);
    if (!file.startsWith(root + path.sep) && file !== root) file = index;
    let stat = fs.statSync(file, { throwIfNoEntry: false });
    if (!stat?.isFile()) {
      file = index;
      stat = fs.statSync(file, { throwIfNoEntry: false });
    }
    if (!stat?.isFile()) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
      res.end('The web UI is not built. Run `npm run build:web` (the container image does this).');
      return;
    }
    const immutable = file.startsWith(path.join(root, 'assets') + path.sep);
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-store',
      ...SECURITY_HEADERS,
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  };
}
