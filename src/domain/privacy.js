// The privacy statement shown by the UI's "How this protects your privacy" modal and served
// at GET /api/privacy. It is generated from the same limits the server enforces, and the
// tests check that it lists exactly the columns of the cards table, so the modal cannot
// drift from what is really stored.
import { LIMITS } from './fields.js';

export function privacyStatement({ ttlHours, redactEmails, redactDomains }) {
  return {
    stored_per_card: [
      { field: 'id', note: 'random identifier' },
      { field: 'owner_id', note: 'who owns the card' },
      { field: 'origin', note: '"team" (made in the board) or "ambient" (synced from Claude)' },
      { field: 'workstream_key', note: 'your handle such as repo:branch; shown only to you' },
      { field: 'stage', note: 'backlog, exploring, building, testing, blocked or done' },
      { field: 'title', note: `at most ${LIMITS.title} characters, after redaction` },
      { field: 'summary', note: `at most ${LIMITS.summary} characters, after redaction` },
      { field: 'blocker_note', note: `at most ${LIMITS.blocker_note} characters, only when blocked` },
      { field: 'timebox_date', note: 'optional end date for exploring' },
      { field: 'expected_output', note: 'optional: poc, adr, spike or feasibility' },
      { field: 'outcome', note: `at most ${LIMITS.outcome} characters, when closed` },
      { field: 'pinned', note: 'whether you chose to keep an ambient card' },
      { field: 'rank', note: 'position in its column' },
      { field: 'updated_at', note: 'last change only (overwritten, never a history) — drives the 3-day staleness dot and expiry' },
      { field: 'created_at', note: 'when the card was made' },
    ],
    stored_per_person: ['display name (from the identity provider)', 'identity-provider subject (an opaque id)', 'MCP sync paused yes/no', 'colour theme (system, light or dark)', 'card style (standard or compact)', 'hashes of your access tokens with label and expiry'],
    never_collected: [
      'prompts, chat transcripts or Claude responses',
      'code, diffs, file paths or terminal output',
      'how many prompts or tool calls you make, or when',
      'time spent, active hours, keystrokes or heartbeats',
      'card history or previous versions (edits overwrite)',
      'when your access tokens are used',
      'productivity scores, leaderboards or manager-only views',
    ],
    redaction: [
      'code blocks and inline code', 'private keys and certificates', 'passwords, tokens, API keys and Bearer/Basic credentials',
      'URLs with embedded credentials', 'IPv4 and IPv6 addresses', 'IBANs and payment card numbers', 'long random-looking strings',
      ...(redactEmails ? ['email addresses'] : []),
      ...(redactDomains.length ? [`host names under: ${redactDomains.join(', ')}`] : []),
    ],
    ambient_cards: `Cards synced from Claude are deleted for good ${ttlHours} hours after their last change unless you pin or promote them.`,
    your_controls: ['pause MCP sync (Claude keeps working; nothing is stored)', 'edit any of your cards', 'pin or promote an ambient card', 'delete a card permanently (no copy is kept)', 'revoke access tokens'],
    backups: 'The database file is included in normal platform volume backups; deleted cards disappear from backups as they rotate.',
  };
}
