// Break-glass administrator sign-in for when the identity provider is unavailable.
// Off unless ADMIN_PASSWORD_HASH (scrypt, made with scripts/hash-password.mjs) is set. The
// administrator is an ordinary, separate user ("local:admin") with its own lane — it cannot
// act as anyone else. Failed attempts are limited per client (signin-limiter.js).
// Successful sign-ins are logged.
import { createHash, scryptSync, timingSafeEqual } from 'node:crypto';
import { sessionEpoch, upsertUser } from '../store/users.js';
import { clientAddress, createSigninLimiter } from './signin-limiter.js';
import { HttpError, readJson, sendJson } from './util.js';

// "scrypt$<N>$<r>$<p>$<salt base64>$<hash base64>"
export function verifyPassword(stored, password) {
  const [scheme, n, r, p, salt, hash] = String(stored ?? '').split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const actual = scryptSync(String(password), Buffer.from(salt, 'base64'), expected.length, { N: Number(n), r: Number(r), p: Number(p), maxmem: 256 * 1024 * 1024 });
  return timingSafeEqual(expected, actual);
}

// Hashing first gives equal lengths for any input, which timingSafeEqual requires.
const sha256 = (s) => createHash('sha256').update(String(s ?? '')).digest();

export function createAdminRoutes({ db, signer, config, log }) {
  const limiter = createSigninLimiter();

  return [
    ['POST', '/auth/admin', async (req, res) => {
      if (!config.adminPasswordHash) throw new HttpError(404, 'Administrator sign-in is not enabled');
      const { username, password } = await readJson(req);
      // From here to fail() nothing may await: requests arriving together would otherwise all
      // pass the check before the first failure is counted. scryptSync is deliberate.
      const client = clientAddress(req, config.trustProxyHops);
      if (limiter.blocked(client)) throw new HttpError(429, 'Too many failed attempts. Try again in 15 minutes.');
      const nameOk = timingSafeEqual(sha256(username), sha256(config.adminUsername));
      const passOk = verifyPassword(config.adminPasswordHash, password ?? '');
      if (!nameOk || !passOk) {
        limiter.fail(client);
        log.warn('administrator sign-in failed');
        throw new HttpError(401, 'Wrong user name or password');
      }
      limiter.succeed(client);
      const user = upsertUser(db, 'local:admin', 'Administrator');
      log.info('administrator signed in (break-glass)');
      sendJson(res, 200, { ok: true }, { 'Set-Cookie': signer.sessionCookie(user.id, sessionEpoch(db, user.id)) });
    }, { write: true }],
  ];
}
