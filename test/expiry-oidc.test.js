// Ambient expiry (hard delete after the TTL, pinned and team cards kept) and OIDC ID-token
// verification (signature, issuer, audience, nonce, expiry) with locally generated keys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { openDb } from '../src/store/db.js';
import { insertCard, setPinned } from '../src/store/cards-write.js';
import { listBoard, sweepExpired } from '../src/store/cards-read.js';
import { upsertUser } from '../src/store/users.js';
import { verifyIdToken } from '../src/http/oidc-client.js';

test('expired ambient cards are deleted; pinned and team cards stay', () => {
  const db = openDb(':memory:');
  const user = upsertUser(db, 'dev:x', 'x');
  const old = insertCard(db, user.id, 'ambient', 'old', { stage: 'building', title: 'old' });
  const pinned = insertCard(db, user.id, 'ambient', 'pinned', { stage: 'building', title: 'pinned' });
  const team = insertCard(db, user.id, 'team', null, { stage: 'backlog', title: 'team' });
  setPinned(db, user.id, pinned, true);
  const longAgo = new Date(Date.now() - 73 * 3600 * 1000).toISOString();
  db.prepare('UPDATE cards SET updated_at = ?').run(longAgo);
  assert.deepEqual(listBoard(db, user.id, 72).map((c) => c.title).sort(), ['pinned', 'team']);
  assert.deepEqual(sweepExpired(db, 72), [old]);
  const left = db.prepare('SELECT id FROM cards').all().map((r) => r.id).sort();
  assert.deepEqual(left, [pinned, team].sort());
  assert.ok(!left.includes(old));
});

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function makeToken(alg, privateKey, claims, kid = 'k1') {
  const head = b64({ alg, kid, typ: 'JWT' });
  const body = b64(claims);
  const opts = alg === 'ES256' ? { key: privateKey, dsaEncoding: 'ieee-p1363' } : privateKey;
  return `${head}.${body}.${sign('sha256', Buffer.from(`${head}.${body}`), opts).toString('base64url')}`;
}

for (const [alg, type, params] of [['RS256', 'rsa', { modulusLength: 2048 }], ['ES256', 'ec', { namedCurve: 'P-256' }]]) {
  test(`verifies ${alg} ID tokens and rejects bad claims`, () => {
    const { privateKey, publicKey } = generateKeyPairSync(type, params);
    const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1' };
    const base = { iss: 'https://idp.example', aud: 'swimlane', sub: 'u1', nonce: 'n1', exp: Math.floor(Date.now() / 1000) + 300 };
    const opts = { issuer: 'https://idp.example', clientId: 'swimlane', nonce: 'n1' };
    assert.equal(verifyIdToken(makeToken(alg, privateKey, base), [jwk], opts).sub, 'u1');
    assert.throws(() => verifyIdToken(makeToken(alg, privateKey, { ...base, nonce: 'other' }), [jwk], opts), /nonce/);
    assert.throws(() => verifyIdToken(makeToken(alg, privateKey, { ...base, aud: 'someone-else' }), [jwk], opts), /audience/);
    assert.throws(() => verifyIdToken(makeToken(alg, privateKey, { ...base, iss: 'https://evil' }), [jwk], opts), /issuer/);
    assert.throws(() => verifyIdToken(makeToken(alg, privateKey, { ...base, exp: 1 }), [jwk], opts), /expired/);
    assert.throws(() => verifyIdToken(makeToken(alg, privateKey, { ...base, sub: undefined }), [jwk], opts), /no subject/);
    assert.throws(() => verifyIdToken(makeToken(alg, privateKey, { ...base, nbf: Math.floor(Date.now() / 1000) + 3600 }), [jwk], opts), /not valid yet/);
    const other = generateKeyPairSync(type, params).privateKey;
    assert.throws(() => verifyIdToken(makeToken(alg, other, base), [jwk], opts), /signature/);
    assert.throws(() => verifyIdToken(makeToken(alg, privateKey, base, 'unknown'), [jwk], opts), /No signing key/);
  });
}
