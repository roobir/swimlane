// The demo world for the README animations: the real Swimlane server in-process with a
// throw-away database, a team of invented engineers, a mix of team and Claude-synced
// (ambient) cards, and helpers to act as Claude (MCP calls) while a scene is recorded.
// Sign-in shows SSO and the break-glass form; scenes run as "Priya" via a minted session.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes, scryptSync } from 'node:crypto';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createLogger } from '../src/log.js';
import { createSigner } from '../src/http/session.js';
import { issueToken } from '../src/store/tokens.js';
import { sessionEpoch, upsertUser } from '../src/store/users.js';

const salt = randomBytes(16);
const ADMIN_HASH = `scrypt$16384$8$1$${salt.toString('base64')}$${scryptSync('Demo-Admin-Pass-1', salt, 32, { N: 16384, r: 8, p: 1 }).toString('base64')}`;

const TEAM = [
  ['priya', 'Priya Raman'], ['marcus', 'Marcus Chen'], ['sofia', 'Sofia Alves'], ['daniel', 'Daniel Okafor'],
];

// [who, kind, data]: kind "mcp" = synced by that person's Claude, "team" = made in the board.
const CARDS = [
  ['priya', 'mcp', { workstream_key: 'payments-api:retry', stage: 'building', title: 'Retry logic for payment webhooks', summary: 'Idempotent retries with backoff for settlement callbacks' }],
  ['priya', 'team', { title: 'ADR: event schema versioning', stage: 'backlog' }],
  ['marcus', 'mcp', { workstream_key: 'waf-policy', stage: 'blocked', title: 'WAF policy for the onboarding portal', summary: 'Policy ready, waiting for the change window', blocker: 'Change approval for Thursday' }],
  ['marcus', 'mcp', { workstream_key: 'fw-upgrade', stage: 'testing', title: 'Firewall OS upgrade dry run in the lab', summary: 'Checking HA failover and commit times' }],
  ['sofia', 'mcp', { workstream_key: 'egress-ip', stage: 'exploring', title: 'Stable egress IPs for the payments namespace', summary: 'Compare EgressIP and an egress gateway', expected_output: 'adr', timebox_date: '2027-01-15' }],
  ['sofia', 'team', { title: 'Rotate staging TLS certificates', stage: 'done' }],
  ['daniel', 'mcp', { workstream_key: 'search-indexer', stage: 'building', title: 'Incremental search indexer', summary: 'Index only changed documents to cut nightly load' }],
  ['daniel', 'team', { title: 'Spike: vector search for the knowledge base', stage: 'exploring', expected_output: 'spike' }],
];

// Added by the compact-cards scene, where a fuller board shows the difference.
const BUSY_CARDS = [
  ['priya', 'mcp', { workstream_key: 'ledger-export', stage: 'building', title: 'Nightly ledger export', summary: 'Stream the export instead of building it in memory' }],
  ['marcus', 'mcp', { workstream_key: 'cert-automation', stage: 'building', title: 'Certificate renewal automation', summary: 'Renew and reload without a restart' }],
  ['daniel', 'mcp', { workstream_key: 'cache-tuning', stage: 'building', title: 'Cache tuning for product pages', summary: 'Shorter lifetimes for prices, longer for images' }],
  ['sofia', 'mcp', { workstream_key: 'log-retention', stage: 'exploring', title: 'Log retention options', summary: 'Compare cost and search speed', expected_output: 'adr' }],
  ['sofia', 'mcp', { workstream_key: 'backup-drill', stage: 'testing', title: 'Restore drill for the orders database', summary: 'Timing a full restore in staging' }],
  ['priya', 'team', { title: 'Tidy up the release checklist', stage: 'backlog' }],
  ['daniel', 'team', { title: 'Accessibility review of the checkout', stage: 'backlog' }],
];

export async function startWorld({ port = 18181 } = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swimlane-demo-'));
  const base = `http://127.0.0.1:${port}`;
  const config = loadConfig({
    host: '127.0.0.1', port, dataDir, publicUrl: base, secureCookies: false, sessionSecret: 'demo-session-secret',
    oidc: { issuer: 'https://sso.example.com', clientId: 'swimlane', clientSecret: '', scopes: 'openid profile' },
    adminPasswordHash: ADMIN_HASH, devLogin: false,
  });
  const app = createApp(config, createLogger({ quiet: true }));
  await app.start();
  const signer = createSigner(config);

  const people = {};
  for (const [key, name] of TEAM) {
    const user = upsertUser(app.db, `oidc:${key}`, name);
    const cookie = signer.sessionCookie(user.id, sessionEpoch(app.db, user.id)).split(';')[0];
    people[key] = { ...user, cookie, token: issueToken(app.db, user.id, 'demo', 30).token };
  }

  const mcp = (who, name, args) => fetch(`${base}/mcp`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${people[who].token}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  }).then((r) => r.json());
  const rest = (who, method, p, body) => fetch(`${base}${p}`, {
    method, headers: { Cookie: people[who].cookie, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }).then((r) => r.json());

  const addCards = async (cards) => {
    for (const [who, kind, data] of cards) {
      if (kind === 'mcp') await mcp(who, 'board_sync_focus', data);
      else await rest(who, 'POST', '/api/cards', data);
    }
  };
  await addCards(CARDS);

  return {
    base, people, mcp, rest, addBusyCards: () => addCards(BUSY_CARDS),
    cookieFor: (who) => ({ name: 'swl_session', value: decodeURIComponent(people[who].cookie.split('=')[1]), url: base }),
    stop: async () => { await app.stop(); fs.rmSync(dataDir, { recursive: true, force: true }); },
  };
}
