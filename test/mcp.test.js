// MCP endpoint: token isolation, pause behaviour, idempotent upserts, redaction on MCP
// writes, close/discard, and transport-level checks (401, Origin).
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

const sync = (who, args) => mcpCall(ctx.base, who.token, 'board_sync_focus', { stage: 'building', title: 'Retry logic', ...args });

test('50 syncs on one workstream_key keep exactly one card', async () => {
  for (let i = 0; i < 50; i++) await sync(alice, { workstream_key: 'billing:retry', summary: `step ${i}` });
  const rows = ctx.app.db.prepare("SELECT * FROM cards WHERE workstream_key = 'billing:retry'").all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].summary, 'step 49');
});

test('a token only ever acts on its own user', async () => {
  await sync(alice, { workstream_key: 'shared-key', title: 'Alice work' });
  await sync(bob, { workstream_key: 'shared-key', title: 'Bob work' });
  const rows = ctx.app.db.prepare("SELECT owner_id, title FROM cards WHERE workstream_key = 'shared-key' ORDER BY title").all();
  assert.deepEqual(rows.map((r) => [r.owner_id, r.title]), [[alice.me.id, 'Alice work'], [bob.me.id, 'Bob work']]);
  const bobView = await mcpCall(ctx.base, bob.token, 'board_get_my_active');
  assert.ok(!bobView.text.includes('Alice work'));
  const closed = await mcpCall(ctx.base, bob.token, 'board_close_focus', { workstream_key: 'billing:retry', discard: true });
  assert.match(closed.text, /No card of yours/);
  assert.equal(ctx.app.db.prepare("SELECT COUNT(*) AS n FROM cards WHERE workstream_key = 'billing:retry'").get().n, 1);
});

test('extra arguments cannot redirect a write to another user', async () => {
  const res = await mcpCall(ctx.base, bob.token, 'board_sync_focus', {
    workstream_key: 'sneaky', stage: 'building', title: 'x', assignee: alice.me.id, owner_id: alice.me.id,
  });
  const row = ctx.app.db.prepare("SELECT owner_id FROM cards WHERE workstream_key = 'sneaky'").get();
  assert.ok(!row || row.owner_id === bob.me.id, res.text);
});

test('MCP writes are redacted server-side', async () => {
  const res = await sync(alice, { workstream_key: 'redact-me', title: 'Debug 10.1.2.3', summary: 'password=hunter2 and `ls -la`' });
  assert.match(res.text, /Removed before saving: .*ip/);
  const row = ctx.app.db.prepare("SELECT title, summary FROM cards WHERE workstream_key = 'redact-me'").get();
  assert.equal(row.title, 'Debug [ip removed]');
  assert.ok(!/hunter2|ls -la/.test(row.summary));
});

test('paused sync is a successful no-op', async () => {
  await alice.json('/api/me', { method: 'PATCH', body: { sync_paused: true } });
  const res = await sync(alice, { workstream_key: 'while-paused' });
  assert.equal(res.status, 200);
  assert.equal(res.isError, false);
  assert.match(res.text, /paused/);
  assert.equal(ctx.app.db.prepare("SELECT COUNT(*) AS n FROM cards WHERE workstream_key = 'while-paused'").get().n, 0);
  await alice.json('/api/me', { method: 'PATCH', body: { sync_paused: false } });
  await sync(alice, { workstream_key: 'while-paused' });
  assert.equal(ctx.app.db.prepare("SELECT COUNT(*) AS n FROM cards WHERE workstream_key = 'while-paused'").get().n, 1);
});

test('close marks done; discard hard-deletes', async () => {
  await sync(alice, { workstream_key: 'to-close' });
  await mcpCall(ctx.base, alice.token, 'board_close_focus', { workstream_key: 'to-close', outcome: 'Shipped' });
  assert.equal(ctx.app.db.prepare("SELECT stage FROM cards WHERE workstream_key = 'to-close'").get().stage, 'done');
  await sync(alice, { workstream_key: 'spike' });
  await mcpCall(ctx.base, alice.token, 'board_close_focus', { workstream_key: 'spike', discard: true });
  assert.equal(ctx.app.db.prepare("SELECT COUNT(*) AS n FROM cards WHERE workstream_key = 'spike'").get().n, 0);
});

test('omitted optional fields keep their value; expired cards are not revived', async () => {
  await sync(alice, { workstream_key: 'keep-summary', summary: 'Original intent' });
  await sync(alice, { workstream_key: 'keep-summary', stage: 'testing' });
  const row = ctx.app.db.prepare("SELECT stage, summary FROM cards WHERE workstream_key = 'keep-summary'").get();
  assert.deepEqual({ ...row }, { stage: 'testing', summary: 'Original intent' });
  const old = new Date(Date.now() - 80 * 3600 * 1000).toISOString();
  ctx.app.db.prepare("UPDATE cards SET updated_at = ?, summary = 'stale' WHERE workstream_key = 'keep-summary'").run(old);
  await sync(alice, { workstream_key: 'keep-summary' });
  const fresh = ctx.app.db.prepare("SELECT summary, created_at FROM cards WHERE workstream_key = 'keep-summary'").get();
  assert.equal(fresh.summary, '');
  assert.ok(Date.parse(fresh.created_at) > Date.now() - 60000);
});

test('invalid input is a tool error, not a crash', async () => {
  const res = await sync(alice, { workstream_key: 'Bad Key With Spaces' });
  assert.equal(res.isError, true);
  const long = await sync(alice, { workstream_key: 'long-title', title: 'x'.repeat(120) });
  assert.equal(long.isError, true);
});

test('transport checks: token required, foreign Origin refused', async () => {
  assert.equal((await mcpCall(ctx.base, null, 'board_get_my_active')).status, 401);
  assert.equal((await mcpCall(ctx.base, 'swl_wrong', 'board_get_my_active')).status, 401);
  assert.equal((await mcpCall(ctx.base, alice.token, 'board_get_my_active', {}, { Origin: 'https://evil.example' })).status, 403);
});
