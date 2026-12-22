// Engineers, created on first sign-in from the identity provider's subject (OIDC `sub`).
// The display name follows the identity provider and cannot be edited here, so nobody can take
// a colleague's name. Besides it only the "pause MCP sync" switch, a colour theme and a card
// style are kept — no email, no groups, no last-seen time.
import { randomUUID } from 'node:crypto';
import { displayName as cleanName } from '../domain/fields.js';
import { now } from './db.js';

const publicUser = (row) => row && ({
  id: row.id, display_name: row.display_name, sync_paused: Boolean(row.sync_paused), theme: row.theme, density: row.density,
});

export function upsertUser(db, subject, displayName) {
  const sub = String(subject ?? '').trim();
  if (!sub) throw new Error('Cannot sign in: the identity provider returned no subject');
  const name = cleanName(displayName);
  const existing = db.prepare('SELECT * FROM users WHERE subject = ?').get(sub);
  if (existing) {
    if (existing.display_name !== name) db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(name, existing.id);
    return publicUser({ ...existing, display_name: name });
  }
  const id = randomUUID();
  db.prepare('INSERT INTO users (id, subject, display_name, created_at) VALUES (?, ?, ?, ?)').run(id, sub, name, now());
  return publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
}

export const getUser = (db, id) => publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id));

// Sessions carry the epoch they were issued in; signing out bumps it, which ends every
// session of that person without keeping a session table.
export const sessionEpoch = (db, id) => db.prepare('SELECT session_epoch AS e FROM users WHERE id = ?').get(id)?.e;
export const endSessions = (db, id) => db.prepare('UPDATE users SET session_epoch = session_epoch + 1 WHERE id = ?').run(id);

export const listUsers = (db) => db.prepare('SELECT * FROM users ORDER BY display_name COLLATE NOCASE').all().map(publicUser);

// Appearance settings and their allowed values; the first is the default.
export const APPEARANCE = { theme: ['system', 'light', 'dark'], density: ['standard', 'compact'] };

export function updateUser(db, id, { sync_paused, ...appearance }) {
  const chosen = Object.entries(APPEARANCE).filter(([setting]) => appearance[setting] !== undefined);
  for (const [setting, allowed] of chosen) {
    if (!allowed.includes(appearance[setting])) throw Object.assign(new Error(`${setting} must be one of: ${allowed.join(', ')}`), { status: 400 });
  }
  for (const [setting] of chosen) db.prepare(`UPDATE users SET ${setting} = ? WHERE id = ?`).run(appearance[setting], id);
  if (sync_paused !== undefined) {
    db.prepare('UPDATE users SET sync_paused = ? WHERE id = ?').run(sync_paused ? 1 : 0, id);
  }
  return getUser(db, id);
}
