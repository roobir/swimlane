// Personal access tokens for the MCP endpoint. A token is "swl_" + 32 random bytes
// (base62-ish base64url without -/_), shown once at creation; only its SHA-256 hash is
// stored. There is deliberately no last_used_at column: token use is not tracked.
// Revoking deletes the row.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { now } from './db.js';

const PREFIX = 'swl_';
const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const newSecret = () => PREFIX + randomBytes(48).toString('base64url').replace(/[-_]/g, '').slice(0, 43);

const publicToken = (row) => ({
  id: row.id, label: row.label, prefix: row.prefix, created_at: row.created_at, expires_at: row.expires_at,
});

export function issueToken(db, ownerId, label, expiresInDays) {
  const cleanLabel = String(label ?? '').trim().slice(0, 40) || 'default';
  const days = Number(expiresInDays);
  const expiresAt = days > 0 ? new Date(Date.now() + days * 86400000).toISOString() : null;
  const token = newSecret();
  const id = randomUUID();
  db.prepare(`INSERT INTO access_tokens (id, owner_id, label, token_hash, prefix, created_at, expires_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(id, ownerId, cleanLabel, sha256(token), token.slice(0, 8), now(), expiresAt);
  return { token, ...publicToken(db.prepare('SELECT * FROM access_tokens WHERE id = ?').get(id)) };
}

export const listTokens = (db, ownerId) => db.prepare(
  'SELECT * FROM access_tokens WHERE owner_id = ? ORDER BY created_at DESC',
).all(ownerId).map(publicToken);

// Returns true when a token was deleted; owners can only delete their own.
export function revokeToken(db, ownerId, id) {
  return db.prepare('DELETE FROM access_tokens WHERE id = ? AND owner_id = ?').run(id, ownerId).changes > 0;
}

// Resolves a presented bearer token to its owner's user id, or null.
export function verifyToken(db, presented) {
  if (typeof presented !== 'string' || !presented.startsWith(PREFIX) || presented.length > 100) return null;
  const row = db.prepare('SELECT owner_id, expires_at FROM access_tokens WHERE token_hash = ?').get(sha256(presented));
  if (!row) return null;
  if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) return null;
  return row.owner_id;
}
