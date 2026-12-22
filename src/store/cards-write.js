// Write side of cards. Callers pass values that domain/cards.js has already cleaned and
// validated. Every change is scoped to the owner in the SQL itself (WHERE owner_id = ?),
// so a bug higher up cannot let one engineer change another's card. Deletes are real
// DELETEs: there is no soft-delete column and no history table.
import { randomUUID } from 'node:crypto';
import { now } from './db.js';
import { between } from '../domain/rank.js';
import { lastRank } from './cards-read.js';

const COLUMNS = ['stage', 'title', 'summary', 'blocker_note', 'timebox_date', 'expected_output', 'outcome'];

export function insertCard(db, ownerId, origin, key, values) {
  const id = randomUUID();
  const at = now();
  db.prepare(`INSERT INTO cards (id, owner_id, origin, workstream_key, stage, title, summary, blocker_note,
                                 timebox_date, expected_output, outcome, pinned, rank, updated_at, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`)
    .run(id, ownerId, origin, key, values.stage, values.title, values.summary ?? '', values.stage === 'blocked' ? values.blocker_note ?? null : null,
      values.timebox_date ?? null, values.expected_output ?? null, values.stage === 'done' ? values.outcome ?? null : null,
      between(lastRank(db, values.stage), null), at, at);
  return id;
}

// A blocker note exists only while blocked and an outcome only when done (docs/PRIVACY.md), so
// both are cleared as soon as a card is in another stage.
const clearedIn = (stage) => ({ ...(stage !== 'blocked' && { blocker_note: null }), ...(stage !== 'done' && { outcome: null }) });

// Updates the given columns of the owner's card. A stage change moves the card to the
// bottom of its new column. Returns false when the card is not the owner's (or missing).
export function updateCard(db, ownerId, id, changes) {
  const current = db.prepare('SELECT stage FROM cards WHERE id = ? AND owner_id = ?').get(id, ownerId);
  if (!current) return false;
  const values = { ...changes, ...clearedIn(changes.stage ?? current.stage) };
  const sets = [];
  const args = [];
  for (const col of COLUMNS) {
    if (values[col] !== undefined) { sets.push(`${col} = ?`); args.push(values[col]); }
  }
  if (values.stage !== undefined && values.stage !== current.stage) {
    sets.push('rank = ?');
    args.push(between(lastRank(db, values.stage), null));
  }
  sets.push('updated_at = ?');
  args.push(now());
  db.prepare(`UPDATE cards SET ${sets.join(', ')} WHERE id = ? AND owner_id = ?`).run(...args, id, ownerId);
  return true;
}

// Places the owner's card in `stage` between the neighbour cards (by id) above and below.
export function moveCard(db, ownerId, id, stage, beforeId, afterId) {
  const card = db.prepare('SELECT id FROM cards WHERE id = ? AND owner_id = ?').get(id, ownerId);
  if (!card) return false;
  const rankOf = (cardId) => {
    if (!cardId) return null;
    const row = db.prepare('SELECT rank, stage FROM cards WHERE id = ?').get(cardId);
    if (!row || row.stage !== stage) {
      throw Object.assign(new Error('Neighbour card not found in the target column; refresh the board'), { status: 409 });
    }
    return row.rank;
  };
  const lower = rankOf(beforeId);
  const upper = rankOf(afterId);
  const rank = lower !== null && upper !== null && lower >= upper ? between(lower, null) : between(lower, upper);
  db.prepare(`UPDATE cards SET stage = ?, rank = ?, updated_at = ?,
                blocker_note = CASE WHEN ? = 'blocked' THEN blocker_note END,
                outcome = CASE WHEN ? = 'done' THEN outcome END
              WHERE id = ? AND owner_id = ?`).run(stage, rank, now(), stage, stage, id, ownerId);
  return true;
}

export function setPinned(db, ownerId, id, pinned) {
  return db.prepare('UPDATE cards SET pinned = ?, updated_at = ? WHERE id = ? AND owner_id = ?')
    .run(pinned ? 1 : 0, now(), id, ownerId).changes > 0;
}

// Ambient → team card: it stops expiring and is no longer bound to a workstream key.
export function promote(db, ownerId, id) {
  return db.prepare(`UPDATE cards SET origin = 'team', workstream_key = NULL, pinned = 0, updated_at = ?
                     WHERE id = ? AND owner_id = ?`).run(now(), id, ownerId).changes > 0;
}

export function deleteCard(db, ownerId, id) {
  return db.prepare('DELETE FROM cards WHERE id = ? AND owner_id = ?').run(id, ownerId).changes > 0;
}
