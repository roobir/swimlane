// Minimal OpenID Connect relying party with node:crypto only: discovery, PKCE (S256),
// code exchange and ID-token verification (RS256/ES256 via the issuer's JWKS; iss, aud,
// exp and nonce checked). Discovery and JWKS are cached; an unknown `kid` refreshes JWKS
// once so key rotation works without a restart.
import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto';

const b64url = (buf) => Buffer.from(buf).toString('base64url');
const fetchJson = async (url, init = {}) => {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(10000) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${url} answered HTTP ${res.status}${body.error ? `: ${body.error} ${body.error_description ?? ''}` : ''}`);
  return body;
};

export function verifyIdToken(idToken, keys, { issuer, clientId, nonce, at = Date.now() }) {
  const parts = String(idToken).split('.');
  if (parts.length !== 3) throw new Error('ID token is not a JWT');
  const [h, p, s] = parts;
  const header = JSON.parse(Buffer.from(h, 'base64url').toString('utf8'));
  const claims = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
  const jwk = keys.find((k) => k.kid === header.kid) ?? (keys.length === 1 && !header.kid ? keys[0] : null);
  if (!jwk) throw Object.assign(new Error(`No signing key '${header.kid}' in the issuer's JWKS`), { unknownKid: true });
  const algs = { RS256: { hash: 'sha256' }, ES256: { hash: 'sha256', dsaEncoding: 'ieee-p1363' } };
  const alg = algs[header.alg];
  if (!alg) throw new Error(`Unsupported ID token algorithm '${header.alg}' (RS256 or ES256 expected)`);
  const key = createPublicKey({ key: jwk, format: 'jwk' });
  const ok = verify(alg.hash, Buffer.from(`${h}.${p}`), alg.dsaEncoding ? { key, dsaEncoding: alg.dsaEncoding } : key, Buffer.from(s, 'base64url'));
  if (!ok) throw new Error('ID token signature is invalid');
  if (claims.iss !== issuer) throw new Error(`ID token issuer '${claims.iss}' is not '${issuer}'`);
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(clientId)) throw new Error('ID token audience does not include this client');
  if (!(claims.exp * 1000 > at - 60000)) throw new Error('ID token has expired');
  if (claims.nbf !== undefined && claims.nbf * 1000 > at + 60000) throw new Error('ID token is not valid yet');
  if (claims.nonce !== nonce) throw new Error('ID token nonce does not match the login request');
  if (typeof claims.sub !== 'string' || !claims.sub) throw new Error('ID token has no subject (sub)');
  return claims;
}

export function createOidcClient(config) {
  const { issuer, clientId, clientSecret, scopes } = config.oidc;
  const redirectUri = `${config.publicUrl}/auth/callback`;
  let discovery = null;
  let jwks = null;

  // The issuer in the discovery document is the one ID tokens carry. Some providers end it
  // with a slash (Authentik, Auth0), so it may differ from OIDC_ISSUER by that slash only.
  const meta = async () => {
    if (discovery) return discovery;
    const found = await fetchJson(`${issuer}/.well-known/openid-configuration`);
    if (String(found.issuer ?? '').replace(/\/$/, '') !== issuer) {
      throw new Error(`The discovery document names issuer '${found.issuer}', but OIDC_ISSUER is '${issuer}'`);
    }
    discovery = found;
    return discovery;
  };
  const keys = async (refresh = false) => {
    if (!jwks || refresh) jwks = (await fetchJson((await meta()).jwks_uri)).keys ?? [];
    return jwks;
  };

  return {
    enabled: Boolean(issuer && clientId),

    // Returns { url, state } — state (state, nonce, verifier) goes into the login cookie.
    async start() {
      const state = { state: b64url(randomBytes(16)), nonce: b64url(randomBytes(16)), verifier: b64url(randomBytes(32)) };
      const challenge = b64url(createHash('sha256').update(state.verifier).digest());
      const url = new URL((await meta()).authorization_endpoint);
      url.search = new URLSearchParams({
        response_type: 'code', client_id: clientId, redirect_uri: redirectUri, scope: scopes,
        state: state.state, nonce: state.nonce, code_challenge: challenge, code_challenge_method: 'S256',
      }).toString();
      return { url: url.toString(), state };
    },

    // Exchanges the code and returns { subject, name } from a verified ID token.
    async finish({ code, returnedState }, saved) {
      if (!saved || returnedState !== saved.state) {
        throw Object.assign(new Error('Login state does not match (expired or opened in another tab)'), { signinError: 'expired' });
      }
      const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: saved.verifier });
      const headers = { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' };
      if (clientSecret) headers.Authorization = `Basic ${Buffer.from(`${encodeURIComponent(clientId)}:${encodeURIComponent(clientSecret)}`).toString('base64')}`;
      else body.set('client_id', clientId);
      const tokens = await fetchJson((await meta()).token_endpoint, { method: 'POST', headers, body });
      const opts = { issuer: (await meta()).issuer, clientId, nonce: saved.nonce };
      let claims;
      try {
        claims = verifyIdToken(tokens.id_token, await keys(), opts);
      } catch (e) {
        if (!e.unknownKid) throw e;
        claims = verifyIdToken(tokens.id_token, await keys(true), opts);
      }
      return { subject: claims.sub, name: claims.name || claims.preferred_username || 'engineer' };
    },
  };
}
