// Sign-in routes. /auth/login starts OIDC (Radish or any OIDC identity provider);
// /auth/callback finishes it and sets the session cookie. POST /auth/logout ends every
// session of that person (session epoch). POST /auth/dev exists only when DEV_LOGIN=true
// (local development, demos and tests). State changes are POST + same-origin only.
import { endSessions, sessionEpoch, upsertUser } from '../store/users.js';
import { LOGIN_COOKIE, SESSION_COOKIE } from './session.js';
import { HttpError, readJson, redirect, sendJson } from './util.js';

export function createAuthRoutes({ db, oidc, signer, config, log }) {
  return [
    ['GET', '/auth/login', async (req, res) => {
      if (!oidc.enabled) {
        throw new HttpError(503, 'Sign-in is not configured: set OIDC_ISSUER and OIDC_CLIENT_ID');
      }
      try {
        const { url, state } = await oidc.start();
        redirect(res, url, { 'Set-Cookie': signer.loginCookie(state) });
      } catch (e) {
        log.warn('identity provider unreachable', { error: e.message });
        const hint = config.adminPasswordHash ? ' Use administrator sign-in below if this persists.' : '';
        redirect(res, `/?signin_error=${encodeURIComponent(`Single sign-on is unavailable right now.${hint}`)}`);
      }
    }],

    // Failures go back to the sign-in screen with a readable message instead of raw JSON.
    ['GET', '/auth/callback', async (req, res, { query }) => {
      const back = (message) => redirect(res, `/?signin_error=${encodeURIComponent(message)}`, { 'Set-Cookie': signer.clear(LOGIN_COOKIE) });
      if (query.get('error')) {
        log.warn('sign-in refused by the identity provider', { error: query.get('error') });
        return back(`The identity provider refused the sign-in (${query.get('error')}${query.get('error_description') ? `: ${query.get('error_description')}` : ''}).`);
      }
      try {
        const who = await oidc.finish({ code: query.get('code'), returnedState: query.get('state') }, signer.loginStateFrom(req));
        const user = upsertUser(db, `oidc:${who.subject}`, who.name);
        redirect(res, '/', { 'Set-Cookie': [signer.sessionCookie(user.id, sessionEpoch(db, user.id)), signer.clear(LOGIN_COOKIE)] });
      } catch (e) {
        log.warn('sign-in failed', { error: e.message });
        back(`Sign-in failed: ${e.message}`);
      }
    }],

    ['POST', '/auth/logout', async (req, res) => {
      const session = signer.sessionFrom(req);
      if (session?.uid) endSessions(db, session.uid);
      sendJson(res, 200, { ok: true }, { 'Set-Cookie': [signer.clear(SESSION_COOKIE), signer.clear(LOGIN_COOKIE)] });
    }, { write: true }],

    ['POST', '/auth/dev', async (req, res) => {
      if (!config.devLogin) throw new HttpError(404, 'Not found');
      const name = String((await readJson(req)).name ?? '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 40) || 'developer';
      const user = upsertUser(db, `dev:${name.toLowerCase()}`, name);
      sendJson(res, 200, { ok: true }, { 'Set-Cookie': signer.sessionCookie(user.id, sessionEpoch(db, user.id)) });
    }, { write: true }],
  ];
}
