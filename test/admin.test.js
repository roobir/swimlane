// Break-glass administrator sign-in: disabled without a hash, wrong passwords refused,
// lockout after five failures from one client, and a successful sign-in is an ordinary,
// separate "Administrator" user.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';
import { startTestApp } from './helpers.js';
import { verifyPassword } from '../src/http/auth-admin.js';

const makeHash = (password) => {
  const salt = randomBytes(16);
  return `scrypt$16384$8$1$${salt.toString('base64')}$${scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1 }).toString('base64')}`;
};
const HASH = makeHash('correct horse battery staple');

const post = (base, body, ip = '198.51.100.1') => fetch(`${base}/auth/admin`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin', 'X-Forwarded-For': ip },
  body: JSON.stringify(body),
});

test('verifyPassword accepts only the right password', () => {
  assert.equal(verifyPassword(HASH, 'correct horse battery staple'), true);
  assert.equal(verifyPassword(HASH, 'wrong'), false);
  assert.equal(verifyPassword('plain-text', 'plain-text'), false);
});

test('administrator sign-in is off without ADMIN_PASSWORD_HASH', async () => {
  const ctx = await startTestApp({ adminPasswordHash: '' });
  try {
    assert.equal((await post(ctx.base, { username: 'admin', password: 'x' })).status, 404);
    assert.equal((await (await fetch(`${ctx.base}/api/auth-options`)).json()).admin, false);
  } finally { await ctx.stop(); }
});

test('wrong credentials, lockout, then a working break-glass session', async () => {
  const ctx = await startTestApp({ adminPasswordHash: HASH, adminUsername: 'admin', devLogin: false });
  try {
    assert.equal((await (await fetch(`${ctx.base}/api/auth-options`)).json()).admin, true);
    assert.equal((await post(ctx.base, { username: 'root', password: 'correct horse battery staple' })).status, 401);
    for (let i = 0; i < 4; i++) assert.equal((await post(ctx.base, { username: 'admin', password: 'nope' })).status, 401);
    assert.equal((await post(ctx.base, { username: 'admin', password: 'correct horse battery staple' })).status, 429);
    const other = await post(ctx.base, { username: 'admin', password: 'correct horse battery staple' }, '198.51.100.2');
    assert.equal(other.status, 200);
    const cookie = other.headers.get('set-cookie').split(';')[0];
    const me = await (await fetch(`${ctx.base}/api/me`, { headers: { Cookie: cookie } })).json();
    assert.equal(me.user.display_name, 'Administrator');
    const crossSite = await fetch(`${ctx.base}/auth/admin`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site' }, body: '{}',
    });
    assert.equal(crossSite.status, 403);
  } finally { await ctx.stop(); }
});
