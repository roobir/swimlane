// Engineers, created on first sign-in from the identity provider's subject (OIDC `sub`).
// Only a display name, the "pause MCP sync" switch and a colour theme are kept — no email, no groups,
// no last-seen time.
import { randomUUID } from 'node:crypto';
import { now } from './db.js';

const publicUser = (row) => row && ({
  id: row.id, display_name: row.display_name, sync_paused: Boolean(row.sync_paused), theme: row.theme ?? 'system',
});

export function upsertUser(db, subject, displayName) {
  const sub = String(subject ?? '').trim();
  if (!sub) throw new Error('Cannot sign in: the identity provider returned no subject');
  const name = String(displayName ?? '').trim().slice(0, 60) || 'engineer';
  const existing = db.prepare('SELECT * FROM users WHERE subject = ?').get(sub);
  if (existing) return publicUser(existing);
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

export const THEMES = ['system', 'light', 'dark'];

export function updateUser(db, id, { display_name, sync_paused, theme }) {
  if (display_name !== undefined) {
    const name = String(display_name).trim().slice(0, 60);
    if (!name) throw Object.assign(new Error('display_name cannot be empty'), { status: 400 });
    db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(name, id);
  }
  if (theme !== undefined) {
    if (!THEMES.includes(theme)) throw Object.assign(new Error(`theme must be one of: ${THEMES.join(', ')}`), { status: 400 });
    db.prepare('UPDATE users SET theme = ? WHERE id = ?').run(theme, id);
  }
  if (sync_paused !== undefined) {
    db.prepare('UPDATE users SET sync_paused = ? WHERE id = ?').run(sync_paused ? 1 : 0, id);
  }
  return getUser(db, id);
}
