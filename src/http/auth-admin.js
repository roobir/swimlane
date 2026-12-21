// Break-glass administrator sign-in for when the identity provider is unavailable.
// Off unless ADMIN_PASSWORD_HASH (scrypt, made with scripts/hash-password.mjs) is set. The
// administrator is an ordinary, separate user ("local:admin") with its own lane — it cannot
// act as anyone else. Five failures from one client lock it out for 15 minutes; 50 failures
// in total lock the form for everyone for 15 minutes. Successful sign-ins are logged.
import { scryptSync, timingSafeEqual } from 'node:crypto';
import { sessionEpoch, upsertUser } from '../store/users.js';
import { HttpError, readJson, sendJson } from './util.js';

const PER_CLIENT = 5;
const GLOBAL = 50;
const WINDOW_MS = 15 * 60 * 1000;

// "scrypt$<N>$<r>$<p>$<salt base64>$<hash base64>"
export function verifyPassword(stored, password) {
  const [scheme, n, r, p, salt, hash] = String(stored ?? '').split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const actual = scryptSync(String(password), Buffer.from(salt, 'base64'), expected.length, { N: Number(n), r: Number(r), p: Number(p), maxmem: 256 * 1024 * 1024 });
  return timingSafeEqual(expected, actual);
}

const clientKey = (req) => String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() || req.socket.remoteAddress || '?';

export function createAdminRoutes({ db, signer, config, log }) {
  const failures = new Map(); // client → { count, since }
  let total = { count: 0, since: Date.now() };

  const locked = (key) => {
    const now = Date.now();
    if (now - total.since > WINDOW_MS) total = { count: 0, since: now };
    const f = failures.get(key);
    if (f && now - f.since > WINDOW_MS) failures.delete(key);
    return total.count >= GLOBAL || (failures.get(key)?.count ?? 0) >= PER_CLIENT;
  };
  const fail = (key) => {
    const f = failures.get(key) ?? { count: 0, since: Date.now() };
    failures.set(key, { ...f, count: f.count + 1 });
    total.count += 1;
  };

  return [
    ['POST', '/auth/admin', async (req, res) => {
      if (!config.adminPasswordHash) throw new HttpError(404, 'Administrator sign-in is not enabled');
      const key = clientKey(req);
      if (locked(key)) throw new HttpError(429, 'Too many failed attempts. Try again in 15 minutes.');
      const { username, password } = await readJson(req);
      const nameOk = timingSafeEqual(Buffer.from(String(username ?? '').padEnd(64).slice(0, 64)), Buffer.from(config.adminUsername.padEnd(64).slice(0, 64)));
      const passOk = verifyPassword(config.adminPasswordHash, password ?? '');
      if (!nameOk || !passOk) {
        fail(key);
        log.warn('administrator sign-in failed');
        throw new HttpError(401, 'Wrong user name or password');
      }
      failures.delete(key);
      const user = upsertUser(db, 'local:admin', 'Administrator');
      log.info('administrator signed in (break-glass)');
      sendJson(res, 200, { ok: true }, { 'Set-Cookie': signer.sessionCookie(user.id, sessionEpoch(db, user.id)) });
    }, { write: true }],
  ];
}
