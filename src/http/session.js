// Signed cookies: the user session after sign-in, and the short-lived OIDC login state
// (state, nonce, PKCE verifier). Both are "<base64url JSON>.<HMAC-SHA256>" with
// SESSION_SECRET, so no server-side session table is needed and nothing about sign-in
// activity is stored. SameSite=Lax so the cookie survives the redirect back from the IdP;
// writes are additionally guarded by the same-origin check.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { readCookie } from './util.js';

export const SESSION_COOKIE = 'swl_session';
export const LOGIN_COOKIE = 'swl_login';

export function createSigner(config) {
  const mac = (data) => createHmac('sha256', config.sessionSecret).update(data).digest('base64url');

  const seal = (payload) => {
    const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
    return `${data}.${mac(data)}`;
  };

  const open = (value) => {
    const [data, sig] = String(value ?? '').split('.');
    if (!data || !sig) return null;
    const expected = Buffer.from(mac(data));
    const given = Buffer.from(sig);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    try {
      const payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
      return payload.exp && payload.exp > Date.now() ? payload : null;
    } catch {
      return null;
    }
  };

  const cookie = (name, value, maxAgeSeconds) => `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}`
    + (config.secureCookies ? '; Secure' : '');

  return {
    seal,
    open,
    sessionCookie: (userId, epoch) => cookie(SESSION_COOKIE, seal({ uid: userId, ep: epoch, exp: Date.now() + config.sessionHours * 3600000 }), config.sessionHours * 3600),
    loginCookie: (state) => cookie(LOGIN_COOKIE, seal({ ...state, exp: Date.now() + 10 * 60000 }), 600),
    clear: (name) => cookie(name, '', 0),
    sessionFrom: (req) => open(readCookie(req, SESSION_COOKIE)),
    loginStateFrom: (req) => open(readCookie(req, LOGIN_COOKIE)),
  };
}
