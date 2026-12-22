// Regression tests for the sign-in side: the break-glass limiter (simultaneous requests, forged
// X-Forwarded-For, no lockout of the real administrator), startup configuration checks, issuer
// matching in OIDC discovery, sign-in error codes, and names that follow the provider.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { generateKeyPairSync, randomBytes, scryptSync, sign } from 'node:crypto';
import { startTestApp } from './helpers.js';
import { configProblems } from '../src/config-check.js';
import { loadConfig } from '../src/config.js';
import { createOidcClient } from '../src/http/oidc-client.js';
import { clientAddress, createSigninLimiter } from '../src/http/signin-limiter.js';
import { openDb } from '../src/store/db.js';
import { upsertUser } from '../src/store/users.js';

const salt = randomBytes(16);
const HASH = `scrypt$1024$8$1$${salt.toString('base64')}$${scryptSync('right-password', salt, 32, { N: 1024, r: 8, p: 1 }).toString('base64')}`;

// Sends only the headers, waits, then sends the body: how a client parks many requests.
function parkedLogin(port, password, release) {
  const body = JSON.stringify({ username: 'admin', password });
  return new Promise((resolve, reject) => {
    let answer = '';
    const socket = net.connect(port, '127.0.0.1', async () => {
      socket.write(`POST /auth/admin HTTP/1.1\r\nHost: x\r\nConnection: close\r\nSec-Fetch-Site: same-origin\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\n\r\n`);
      await release;
      socket.write(body);
    });
    socket.on('data', (c) => { answer += c; }).on('error', reject).on('close', () => resolve(Number(answer.slice(9, 12))));
  });
}

test('requests parked before their body cannot get past the limit', async () => {
  const ctx = await startTestApp({ adminPasswordHash: HASH });
  try {
    const release = new Promise((r) => { setTimeout(r, 200); });
    const port = Number(new URL(ctx.base).port);
    const statuses = await Promise.all(Array.from({ length: 30 }, (_, i) => parkedLogin(port, `guess-${i}`, release)));
    assert.equal(statuses.filter((s) => s === 401).length, 5);
    assert.equal(statuses.filter((s) => s === 429).length, 25);
  } finally { await ctx.stop(); }
});

test('many failures never lock out a client that has not failed', () => {
  let at = 0;
  const limiter = createSigninLimiter({ clock: () => at });
  for (let i = 0; i < 60; i++) limiter.fail(`attacker-${i}`);
  assert.equal(limiter.blocked('administrator'), false);
  limiter.fail('administrator');
  assert.equal(limiter.blocked('administrator'), true, 'one failure is enough while under attack');
  at += 16 * 60 * 1000;
  assert.equal(limiter.blocked('administrator'), false);
});

test('only addresses added by trusted proxies are believed', () => {
  const req = (xff) => ({ headers: { 'x-forwarded-for': xff }, socket: { remoteAddress: '10.0.0.9' } });
  assert.equal(clientAddress(req('forged, 203.0.113.7'), 1), '203.0.113.7');
  assert.equal(clientAddress(req('forged, 203.0.113.7, 10.0.0.1'), 2), '203.0.113.7');
  assert.equal(clientAddress(req('forged'), 0), '10.0.0.9');
  assert.equal(clientAddress(req('only-one'), 2), '10.0.0.9');
});

test('a non-ASCII user name is a normal failure', async () => {
  const ctx = await startTestApp({ adminPasswordHash: HASH });
  try {
    const res = await fetch(`${ctx.base}/auth/admin`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin' }, body: '{"username":"é","password":"x"}' });
    assert.equal(res.status, 401);
  } finally { await ctx.stop(); }
});

test('unsafe configuration is refused at startup', () => {
  const good = { ...loadConfig({ sessionSecret: 'x'.repeat(32) }), publicUrl: 'https://swimlane.example.com', devLogin: false };
  assert.deepEqual(configProblems(good), []);
  assert.deepEqual(configProblems({ ...good, devLogin: true, publicUrl: 'http://localhost:8080', adminPasswordHash: HASH }), []);
  assert.match(configProblems({ ...good, devLogin: true })[0], /DEV_LOGIN/);
  assert.match(configProblems({ ...good, sessionSecret: 'short' })[0], /SESSION_SECRET/);
  assert.match(configProblems({ ...good, adminPasswordHash: 'plain' })[0], /ADMIN_PASSWORD_HASH/);
  assert.match(configProblems({ ...good, maxTokenDays: 0 })[0], /MAX_TOKEN_DAYS/);
  assert.match(configProblems({ ...good, trustProxyHops: NaN })[0], /TRUST_PROXY_HOPS/);
});

test('sign-in works when the issuer ends with a slash; another issuer is refused', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  let issuer;
  let nonce;
  const encode = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const idToken = () => {
    const data = `${encode({ alg: 'RS256', kid: 'k1' })}.${encode({ iss: issuer, aud: 'c', sub: 'u1', name: 'Ada', nonce, exp: Date.now() / 1000 + 300 })}`;
    return `${data}.${sign('sha256', Buffer.from(data), privateKey).toString('base64url')}`;
  };
  const idp = http.createServer((req, res) => {
    const url = `http://${req.headers.host}`;
    const answers = {
      '/.well-known/openid-configuration': () => ({ issuer, authorization_endpoint: `${url}/authorize`, token_endpoint: `${url}/token`, jwks_uri: `${url}/keys` }),
      '/keys': () => ({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1' }] }),
      '/token': () => ({ id_token: idToken() }),
    };
    res.end(JSON.stringify(answers[req.url]()));
  });
  await new Promise((r) => { idp.listen(0, '127.0.0.1', r); });
  const url = `http://127.0.0.1:${idp.address().port}`;
  const client = () => createOidcClient({ publicUrl: 'https://s.example', oidc: { issuer: url, clientId: 'c', clientSecret: '', scopes: 'openid' } });
  try {
    issuer = `${url}/`;
    const oidc = client();
    const { state } = await oidc.start();
    nonce = state.nonce;
    assert.deepEqual(await oidc.finish({ code: 'x', returnedState: state.state }, state), { subject: 'u1', name: 'Ada' });
    issuer = 'https://someone-else.example';
    await assert.rejects(client().start(), /names issuer/);
  } finally { idp.close(); }
});

test('a failed sign-in returns a code, never text from the request', async () => {
  const ctx = await startTestApp();
  try {
    const callback = async (query) => (await fetch(`${ctx.base}/auth/callback?${query}`, { redirect: 'manual' })).headers.get('location');
    assert.equal(await callback('error=x&error_description=Call+555-0100'), '/?signin_error=refused');
    assert.equal(await callback('code=x&state=y'), '/?signin_error=expired');
  } finally { await ctx.stop(); }
});

test('names follow the identity provider and are cleaned', () => {
  const db = openDb(':memory:');
  const first = upsertUser(db, 'oidc:1', 'Ada \u202eLovelace');
  assert.equal(first.display_name, 'Ada Lovelace');
  const renamed = upsertUser(db, 'oidc:1', 'ada.king@corp.example');
  assert.deepEqual([renamed.id, renamed.display_name], [first.id, 'ada.king']);
});
