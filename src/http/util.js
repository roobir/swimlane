// Small HTTP helpers: JSON responses with security headers, bounded JSON body parsing,
// cookie reading and the same-origin check that guards every state-changing API call.

export const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; "
    + "connect-src 'self'; font-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function sendJson(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY_HEADERS, ...headers });
  res.end(JSON.stringify(body));
}

export function redirect(res, location, headers = {}) {
  res.writeHead(302, { Location: location, 'Cache-Control': 'no-store', ...SECURITY_HEADERS, ...headers });
  res.end();
}

// Reads and parses a JSON body; undefined when there is none. An oversized body is discarded
// while it arrives so the client can still read the 413; past HARD_LIMIT the socket is cut.
const HARD_LIMIT = 1024 * 1024;
export function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size <= limit) { chunks.push(c); return; }
      chunks.length = 0;
      reject(new HttpError(413, 'Request body too large'));
      if (size > HARD_LIMIT) req.destroy();
    });
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined); } catch { reject(new HttpError(400, 'Invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

// REST bodies are always JSON objects (an empty body counts as {}).
export async function readJson(req, limit = 32 * 1024) {
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) {
    req.resume();
    throw new HttpError(415, 'Send the body as application/json');
  }
  const parsed = await readBody(req, limit);
  const body = parsed === undefined ? {} : parsed;
  if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Send a JSON object');
  return body;
}

export function readCookie(req, name) {
  const pair = String(req.headers.cookie ?? '').split(';').map((c) => c.trim()).find((c) => c.startsWith(`${name}=`));
  if (!pair) return '';
  try { return decodeURIComponent(pair.slice(name.length + 1)); } catch { return ''; }
}

// Browsers send Sec-Fetch-Site on every request (pages cannot forge it); it decides when
// present. Origin is the fallback for older clients and must equal PUBLIC_URL's origin —
// never compared with Host/X-Forwarded-Host, which a client can set.
export function isSameOrigin(req, publicUrl) {
  const site = req.headers['sec-fetch-site'];
  if (site) return site === 'same-origin';
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(publicUrl).origin;
  } catch {
    return false;
  }
}
