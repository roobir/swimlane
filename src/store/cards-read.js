// Read side of cards: the shared board and one engineer's active ambient cards.
// Expired ambient cards (unpinned, untouched for AMBIENT_TTL_HOURS) are filtered here as
// well as deleted by the sweeper, so they never show between sweeps.

export const cutoff = (ttlHours, at = Date.now()) => new Date(at - ttlHours * 3600 * 1000).toISOString();

const NOT_EXPIRED = "NOT (c.origin = 'ambient' AND c.pinned = 0 AND c.updated_at < ?)";

// The public shape of a card. The workstream key (often "repo:branch") is only shown to
// the card's owner.
export function publicCard(row, viewerId, ttlHours) {
  const ambient = row.origin === 'ambient';
  return {
    id: row.id,
    owner_id: row.owner_id,
    owner_name: row.owner_name,
    origin: row.origin,
    workstream_key: row.owner_id === viewerId ? row.workstream_key : null,
    stage: row.stage,
    title: row.title,
    summary: row.summary,
    blocker_note: row.blocker_note,
    timebox_date: row.timebox_date,
    expected_output: row.expected_output,
    outcome: row.outcome,
    pinned: Boolean(row.pinned),
    rank: row.rank,
    updated_at: row.updated_at,
    expires_at: ambient && !row.pinned
      ? new Date(Date.parse(row.updated_at) + ttlHours * 3600 * 1000).toISOString() : null,
  };
}

export function getCardRow(db, id) {
  return db.prepare(`SELECT c.*, u.display_name AS owner_name FROM cards c
                     JOIN users u ON u.id = c.owner_id WHERE c.id = ?`).get(id);
}

export function listBoard(db, viewerId, ttlHours) {
  return db.prepare(`SELECT c.*, u.display_name AS owner_name FROM cards c
                     JOIN users u ON u.id = c.owner_id
                     WHERE ${NOT_EXPIRED} ORDER BY c.stage, c.rank`)
    .all(cutoff(ttlHours)).map((row) => publicCard(row, viewerId, ttlHours));
}

export function listMyActive(db, ownerId, ttlHours) {
  return db.prepare(`SELECT c.*, u.display_name AS owner_name FROM cards c
                     JOIN users u ON u.id = c.owner_id
                     WHERE c.owner_id = ? AND c.stage <> 'done' AND ${NOT_EXPIRED}
                     ORDER BY c.updated_at DESC`)
    .all(ownerId, cutoff(ttlHours)).map((row) => publicCard(row, ownerId, ttlHours));
}

export function findByKey(db, ownerId, key) {
  return db.prepare('SELECT * FROM cards WHERE owner_id = ? AND workstream_key = ?').get(ownerId, key);
}

// The highest rank in a stage, so new cards go to the bottom of the column.
export function lastRank(db, stage) {
  return db.prepare('SELECT MAX(rank) AS r FROM cards WHERE stage = ?').get(stage)?.r ?? null;
}

// Deletes expired ambient cards for real (no soft delete). Returns their ids.
export function sweepExpired(db, ttlHours, at = Date.now()) {
  return db.prepare("DELETE FROM cards WHERE origin = 'ambient' AND pinned = 0 AND updated_at < ? RETURNING id")
    .all(cutoff(ttlHours, at)).map((row) => row.id);
}
