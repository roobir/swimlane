// Regression tests for the board side: live streams end with the session, expired cards are
// announced and never revived, notes cleared on leaving a stage, token lifetimes, input limits,
// malformed requests, and the compact card setting.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mcpCall, signIn, startTestApp } from './helpers.js';
import { verifyToken } from '../src/store/tokens.js';

let ctx;
let alice;
let bob;
before(async () => {
  ctx = await startTestApp({ maxTokenDays: 100 });
  alice = await signIn(ctx.base, 'alice');
  bob = await signIn(ctx.base, 'bob');
});
after(() => ctx.stop());

const add = async (who, body) => (await who.json('/api/cards', { method: 'POST', body })).body.card;
const status = async (who, path, method, body) => (await who.api(path, { method, body })).status;

// Collects a live stream; `until(text)` resolves once the text has arrived, `ended` when closed.
async function openStream(who) {
  const res = await who.api('/api/events');
  let received = '';
  const reader = res.body.getReader();
  const ended = (async () => { for (;;) { const { done, value } = await reader.read(); if (done) return received; received += Buffer.from(value).toString(); } })();
  const until = async (text) => { while (!received.includes(text)) await new Promise((r) => { setTimeout(r, 5); }); };
  return { ended, until, cancel: () => reader.cancel() };
}

test('a live stream ends at sign-out without delivering anything more', { timeout: 5000 }, async () => {
  const carol = await signIn(ctx.base, 'carol');
  const stream = await openStream(carol);
  await add(bob, { title: 'Before sign-out' });
  await stream.until('Before sign-out');
  await carol.api('/auth/logout', { method: 'POST', body: {} });
  await add(bob, { title: 'After sign-out' });
  assert.ok(!(await stream.ended).includes('After sign-out'));
});

test('expired cards are announced to open boards and cannot be revived', { timeout: 5000 }, async () => {
  const sync = (key) => mcpCall(ctx.base, alice.token, 'board_sync_focus', { workstream_key: key, stage: 'building', title: key });
  await sync('expiring');
  const id = ctx.app.db.prepare("SELECT id FROM cards WHERE workstream_key = 'expiring'").get().id;
  const stream = await openStream(bob);
  ctx.app.db.prepare("UPDATE cards SET updated_at = '2020-01-01T00:00:00.000Z' WHERE id = ?").run(id);
  assert.equal(await status(alice, `/api/cards/${id}/pin`, 'POST', { pinned: true }), 404);
  await stream.until(`{"type":"card.delete","id":"${id}"}`);
  await stream.cancel();
});

test('blocker notes and outcomes are removed when the card leaves that stage', async () => {
  const card = await add(alice, { title: 'Note', stage: 'blocked', blocker_note: 'waiting' });
  assert.equal(card.blocker_note, 'waiting');
  const moved = (await alice.json(`/api/cards/${card.id}/move`, { method: 'POST', body: { stage: 'done' } })).body.card;
  assert.equal(moved.blocker_note, null);
  const closed = (await alice.json(`/api/cards/${card.id}`, { method: 'PATCH', body: { outcome: 'Shipped' } })).body.card;
  assert.equal(closed.outcome, 'Shipped');
  const reopened = (await alice.json(`/api/cards/${card.id}`, { method: 'PATCH', body: { stage: 'building', blocker_note: 'stray' } })).body.card;
  assert.deepEqual([reopened.outcome, reopened.blocker_note], [null, null]);
});

test('tokens always expire, also those issued without a lifetime', async () => {
  for (const days of [0, 101, 1.5, '30']) assert.equal(await status(alice, '/api/tokens', 'POST', { expires_in_days: days }), 400, String(days));
  const { id, token } = (await alice.json('/api/tokens', { method: 'POST', body: { label: 'old' } })).body;
  const issuedDaysAgo = (days) => ctx.app.db.prepare('UPDATE access_tokens SET expires_at = NULL, created_at = ? WHERE id = ?').run(new Date(Date.now() - days * 86400000).toISOString(), id);
  issuedDaysAgo(99);
  assert.equal(verifyToken(ctx.app.db, token, 100), alice.me.id);
  assert.ok((await alice.json('/api/tokens')).body.tokens.find((t) => t.id === id).expires_at);
  issuedDaysAgo(101);
  assert.equal((await mcpCall(ctx.base, token, 'board_get_my_active')).status, 401);
});

test('very long text is refused before redaction runs', async () => {
  const started = performance.now();
  assert.equal(await status(alice, '/api/cards', 'POST', { title: 'a.'.repeat(16000) }), 400);
  assert.equal(await status(alice, '/api/cards', 'POST', { title: 'x', summary: '\ufdfa'.repeat(1900) }), 400);
  assert.ok(performance.now() - started < 500, 'must not spend time in the redaction patterns');
});

test('malformed requests get a 4xx answer, not a server error', async () => {
  const raw = (path) => new Promise((resolve, reject) => { http.get(`${ctx.base}${path}`, { path }, (r) => { r.resume(); resolve(r.statusCode); }).on('error', reject); });
  const nullBody = await alice.api('/api/me', { method: 'PATCH', headers: { 'Content-Type': 'application/json' } });
  assert.equal(nullBody.status, 200, 'no body means no change');
  const literalNull = await fetch(`${ctx.base}/auth/dev`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin' }, body: 'null' });
  assert.equal(literalNull.status, 400);
  assert.equal(await status(alice, '/api/cards', 'POST', { title: 'x', timebox_date: ['2027-01-31'] }), 400);
  assert.equal(await status(alice, '/api/cards', 'POST', { title: 'x', timebox_date: '2027-02-31' }), 400);
  assert.equal(await status(alice, '/api/cards', 'POST', { title: { a: 1 } }), 400);
  assert.equal(await status(alice, '/api/cards', 'POST', { title: 'x'.repeat(200000) }), 413);
  assert.equal(await raw('/%00'), 400);
  assert.equal(await raw('//'), 400);
});

test('names cannot be changed here; the card style is a per-person setting', async () => {
  assert.equal(await status(bob, '/api/me', 'PATCH', { display_name: 'alice' }), 400);
  assert.equal((await bob.json('/api/me')).body.user.density, 'standard');
  assert.equal((await bob.json('/api/me', { method: 'PATCH', body: { density: 'compact' } })).body.user.density, 'compact');
  assert.equal((await alice.json('/api/me')).body.user.density, 'standard');
  assert.equal(await status(bob, '/api/me', 'PATCH', { density: 'tiny' }), 400);
});
