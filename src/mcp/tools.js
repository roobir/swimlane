// The three MCP tools. The caller's user id comes only from the bearer token
// (extra.authInfo.extra.userId); no tool has a user/assignee parameter, so a model can
// never write to someone else's lane. Paused users get a successful no-op so their
// Claude session never errors.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { AMBIENT_STAGES, OUTPUTS } from '../domain/fields.js';

const INSTRUCTIONS = `Swimlane engineering workboard. Record high-level INTENT only, at meaningful stage
changes (started exploring, building, testing, blocked, done) — never per prompt. Never send code,
file paths, hostnames, IP addresses, credentials, customer data or prompt text. If the user says
"keep this off the board", do not call board_sync_focus. Use one stable workstream_key per piece of
work (e.g. "billing-api:feature-retry" or a topic slug) so updates replace the same card.`;

const PAUSED = 'Board sync is paused by its owner; nothing was stored.';
const text = (value) => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] });
const redactedNote = (fired) => (fired?.length ? ` Removed before saving: ${fired.join(', ')} — leave such details out next time.` : '');

const brief = (c) => c && ({ workstream_key: c.workstream_key, stage: c.stage, title: c.title, summary: c.summary, pinned: c.pinned, expires_at: c.expires_at });

export function buildMcpServer({ cards, getUser, version }) {
  const server = new McpServer({ name: 'swimlane', version }, { instructions: INSTRUCTIONS });
  const userOf = (extra) => extra?.authInfo?.extra?.userId;

  server.registerTool('board_get_my_active', {
    title: 'My active workstreams',
    description: 'List your own open cards on the team board with their workstream_key handles. Read-only.',
    inputSchema: {},
    annotations: { readOnlyHint: true },
  }, async (_args, extra) => {
    const userId = userOf(extra);
    if (getUser(userId)?.sync_paused) return text(PAUSED);
    return text({ cards: cards.myActive(userId).map(brief) });
  });

  server.registerTool('board_sync_focus', {
    title: 'Sync my current focus',
    description: 'Create or update (idempotently, by workstream_key) your card for one piece of work: stage plus a short intent title and summary. Call it when the stage changes, not per prompt.',
    inputSchema: {
      workstream_key: z.string().min(1).max(120).describe('Stable handle: a-z 0-9 : / . _ - e.g. "billing-api:feature-retry"'),
      stage: z.enum(AMBIENT_STAGES).describe('exploring | building | testing | blocked'),
      title: z.string().min(1).max(200).describe('What you are doing, ≤ 80 characters after redaction'),
      summary: z.string().max(1000).optional().describe('One sentence of intent, ≤ 200 characters; no code or details'),
      blocker: z.string().max(1000).optional().describe('Only when stage is blocked: what you are waiting for'),
      timebox_date: z.string().optional().describe('Exploring only: planned end date, YYYY-MM-DD'),
      expected_output: z.enum(OUTPUTS).optional().describe('Exploring only: poc | adr | spike | feasibility'),
    },
  }, async (args, extra) => {
    const result = cards.syncFocus(userOf(extra), args);
    if (result.action === 'paused') return text(PAUSED);
    return text(`Card ${result.action}: [${result.card.stage}] ${result.card.title}.${redactedNote(result.redacted)}`);
  });

  server.registerTool('board_close_focus', {
    title: 'Close a workstream',
    description: 'Mark your card for a workstream_key as done with a one-line outcome, or delete it (discard: true) if it was a throwaway spike.',
    inputSchema: {
      workstream_key: z.string().min(1).max(120),
      outcome: z.string().max(500).optional().describe('One line, ≤ 120 characters'),
      discard: z.boolean().optional().describe('true = delete the card permanently instead of marking it done'),
    },
    annotations: { destructiveHint: true },
  }, async (args, extra) => {
    const result = cards.closeFocus(userOf(extra), args);
    const messages = {
      paused: PAUSED,
      'not-found': `No card of yours has workstream_key "${args.workstream_key}"; nothing changed.`,
      deleted: 'Card deleted permanently.',
      done: `Card marked done.${redactedNote(result.redacted)}`,
    };
    return text(messages[result.action]);
  });

  return server;
}
