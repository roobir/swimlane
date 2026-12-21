// REST API: card lifecycle, owner-only changes, cross-site refusal, real hard deletion,
// token revocation, and the privacy statement matching the actual schema.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mcpCall, signIn, startTestApp } from './helpers.js';

let ctx;
let alice;
let bob;
before(async () => {
  ctx = await startTestApp();
  alice = await signIn(ctx.base, 'alice');
  bob = await signIn(ctx.base, 'bob');
});
after(() => ctx.stop());

test('create, edit, move and read the board', async () => {
  const a = (await alice.json('/api/cards', { method: 'POST', body: { title: 'First', stage: 'exploring', expected_output: 'spike', timebox_date: '2027-01-31' } })).body.card;
  const b = (await alice.json('/api/cards', { method: 'POST', body: { title: 'Second', stage: 'exploring' } })).body.card;
  assert.ok(a.rank < b.rank);
  await alice.json(`/api/cards/${b.id}/move`, { method: 'POST', body: { stage: 'exploring', after_id: a.id } });
  const board = (await bob.json('/api/board')).body;
  const order = board.cards.filter((c) => c.stage === 'exploring').map((c) => c.title);
  assert.deepEqual(order, ['Second', 'First']);
  const edited = await alice.json(`/api/cards/${a.id}`, { method: 'PATCH', body: { stage: 'blocked', blocker_note: 'waiting for firewall change' } });
  assert.equal(edited.body.card.stage, 'blocked');
});

test('only the owner can change or delete a card', async () => {
  const card = (await alice.json('/api/cards', { method: 'POST', body: { title: 'Mine' } })).body.card;
  assert.equal((await bob.json(`/api/cards/${card.id}`, { method: 'PATCH', body: { title: 'Hijacked' } })).status, 404);
  assert.equal((await bob.api(`/api/cards/${card.id}`, { method: 'DELETE' })).status, 404);
  const owner = (await bob.json('/api/cards', { method: 'POST', body: { title: 'x', owner_id: alice.me.id } })).body.card;
  assert.equal(owner.owner_id, bob.me.id);
});

test('cross-site writes are refused', async () => {
  const res = await alice.api('/api/cards', { method: 'POST', body: { title: 'csrf' }, headers: { 'Sec-Fetch-Site': 'cross-site' } });
  assert.equal(res.status, 403);
});

test('delete is a hard delete with no copies', async () => {
  const card = (await alice.json('/api/cards', { method: 'POST', body: { title: 'Delete me' } })).body.card;
  assert.equal((await alice.api(`/api/cards/${card.id}`, { method: 'DELETE' })).status, 204);
  const tables = ctx.app.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name);
  for (const table of tables) {
    const rows = ctx.app.db.prepare(`SELECT * FROM ${table}`).all();
    assert.ok(!JSON.stringify(rows).includes('Delete me'), `found remains in ${table}`);
  }
});

test('ambient cards can be pinned and promoted by their owner', async () => {
  await mcpCall(ctx.base, alice.token, 'board_sync_focus', { workstream_key: 'keep-me', stage: 'testing', title: 'Keep me' });
  const card = (await alice.json('/api/board')).body.cards.find((c) => c.workstream_key === 'keep-me');
  assert.ok(card.expires_at);
  assert.equal((await alice.json(`/api/cards/${card.id}/pin`, { method: 'POST', body: { pinned: true } })).body.card.expires_at, null);
  const promoted = (await alice.json(`/api/cards/${card.id}/promote`, { method: 'POST', body: {} })).body.card;
  assert.equal(promoted.origin, 'team');
  assert.equal((await bob.json('/api/board')).body.cards.find((c) => c.id === card.id).workstream_key, null);
});

test('revoked tokens stop working immediately', async () => {
  const issued = (await alice.json('/api/tokens', { method: 'POST', body: { label: 'temp' } })).body;
  assert.equal((await mcpCall(ctx.base, issued.token, 'board_get_my_active')).status, 200);
  assert.equal((await alice.api(`/api/tokens/${issued.id}`, { method: 'DELETE' })).status, 204);
  assert.equal((await mcpCall(ctx.base, issued.token, 'board_get_my_active')).status, 401);
  assert.equal(ctx.app.db.prepare('SELECT COUNT(*) AS n FROM access_tokens WHERE id = ?').get(issued.id).n, 0);
});

test('privacy statement lists exactly the stored card columns', async () => {
  const statement = (await alice.json('/api/privacy')).body;
  const columns = ctx.app.db.prepare('PRAGMA table_info(cards)').all().map((c) => c.name).sort();
  assert.deepEqual(statement.stored_per_card.map((f) => f.field).sort(), columns);
  const tokenColumns = ctx.app.db.prepare('PRAGMA table_info(access_tokens)').all().map((c) => c.name);
  assert.ok(!tokenColumns.some((c) => /used|seen|count/.test(c)));
});

test('signing out ends every session of that person; sign-in changes are POST + same-origin', async () => {
  const carol = await signIn(ctx.base, 'carol');
  const second = await signIn(ctx.base, 'carol');
  assert.equal((await carol.api('/auth/logout', { method: 'POST', body: {} })).status, 200);
  assert.equal((await carol.api('/api/board')).status, 401);
  assert.equal((await second.api('/api/board')).status, 401);
  assert.equal((await fetch(`${ctx.base}/auth/dev?name=x`)).status, 404);
  const crossSite = await fetch(`${ctx.base}/auth/dev`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site' }, body: '{"name":"x"}' });
  assert.equal(crossSite.status, 403);
});

test('the colour theme is a per-person setting', async () => {
  assert.equal((await alice.json('/api/me')).body.user.theme, 'system');
  assert.equal((await alice.json('/api/me', { method: 'PATCH', body: { theme: 'dark' } })).body.user.theme, 'dark');
  assert.equal((await bob.json('/api/me')).body.user.theme, 'system');
  assert.equal((await alice.json('/api/me', { method: 'PATCH', body: { theme: 'neon' } })).status, 400);
});

test('unauthenticated API calls are refused', async () => {
  assert.equal((await fetch(`${ctx.base}/api/board`)).status, 401);
});
