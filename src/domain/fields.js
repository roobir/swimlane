// Field rules for card input, shared by the REST API and the MCP tools. Every text field
// goes through clean(): Unicode normalisation, control characters out, redaction, whitespace
// collapsed, then a length rule. Titles that are too long are rejected (so a model
// rephrases); summaries and notes are truncated. Errors are ValidationErrors (HTTP 400).
import { STAGES } from '../config.js';

export const LIMITS = { title: 80, summary: 200, blocker_note: 200, outcome: 120, workstream_key: 120, display_name: 60 };
export const OUTPUTS = ['poc', 'adr', 'spike', 'feasibility'];
export const AMBIENT_STAGES = ['exploring', 'building', 'testing', 'blocked'];
export { STAGES };

export class ValidationError extends Error {
  constructor(message) { super(message); this.status = 400; }
}

// Control and invisible formatting characters (C0/C1 controls, zero-width, bidi
// overrides, line/paragraph separators), built from code points to keep the source ASCII.
const RANGES = [[0x00, 0x08], [0x0b, 0x1f], [0x7f, 0x9f], [0x200b, 0x200f], [0x2028, 0x202e], [0x2060, 0x206f]];
const hex4 = (n) => n.toString(16).padStart(4, '0');
const CONTROL = new RegExp(`[${RANGES.map(([a, b]) => `\\u${hex4(a)}-\\u${hex4(b)}`).join('')}]`, 'g');

// Returns { value, fired } where fired lists the redaction rule types that matched.
export function clean(redact, field, input, { truncate = true, required = false } = {}) {
  const raw = String(input ?? '').normalize('NFKC').replace(CONTROL, ' ');
  const { text, fired } = redact(raw);
  let value = text.replace(/\s+/g, ' ').trim();
  if (required && !value) throw new ValidationError(`${field} is required`);
  const max = LIMITS[field];
  if (value.length > max) {
    if (!truncate) throw new ValidationError(`${field} must be at most ${max} characters after redaction (got ${value.length}); shorten it`);
    value = value.slice(0, max - 1).trimEnd() + '…';
  }
  return { value, fired };
}

export function stage(value, allowed = STAGES) {
  if (!allowed.includes(value)) throw new ValidationError(`stage must be one of: ${allowed.join(', ')}`);
  return value;
}

export function expectedOutput(value) {
  if (value === undefined || value === null || value === '') return null;
  if (!OUTPUTS.includes(value)) throw new ValidationError(`expected_output must be one of: ${OUTPUTS.join(', ')}`);
  return value;
}

export function timeboxDate(value) {
  if (value === undefined || value === null || value === '') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new ValidationError('timebox_date must be a date like 2027-01-31');
  }
  return value;
}

// Workstream keys are handles such as "repo:branch" or "topic-slug". They must not carry
// anything the redactor would remove (an IP, a token), so a key that trips it is rejected.
export function workstreamKey(redact, value) {
  const key = String(value ?? '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9:/._-]{0,119}$/.test(key)) {
    throw new ValidationError('workstream_key must be 1-120 chars of a-z 0-9 : / . _ - (e.g. "billing-api:feature-x")');
  }
  if (redact(key).fired.length) throw new ValidationError('workstream_key looks like it contains sensitive data; use a neutral handle');
  return key;
}
