// SQLite storage on Node's built-in node:sqlite (no native modules, so the scratch image
// stays pure JS). The file is /data/workboard.db on a PVC; one replica only.
//
// The schema is the privacy contract: there are no tables or columns for request logs,
// card history, token usage times or per-user counters. See docs/PRIVACY.md.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id           TEXT PRIMARY KEY,
  subject      TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  sync_paused  INTEGER NOT NULL DEFAULT 0,
  session_epoch INTEGER NOT NULL DEFAULT 0,  -- bumped on sign-out: ends every session of that person
  theme        TEXT NOT NULL DEFAULT 'system' CHECK (theme IN ('system','light','dark')),
  density      TEXT NOT NULL DEFAULT 'standard' CHECK (density IN ('standard','compact')),  -- card style
  created_at   TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cards (
  id              TEXT PRIMARY KEY,
  owner_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  origin          TEXT NOT NULL CHECK (origin IN ('team','ambient')),
  workstream_key  TEXT,
  stage           TEXT NOT NULL CHECK (stage IN ('backlog','exploring','building','testing','blocked','done')),
  title           TEXT NOT NULL,
  summary         TEXT NOT NULL DEFAULT '',
  blocker_note    TEXT,
  timebox_date    TEXT,
  expected_output TEXT CHECK (expected_output IN ('poc','adr','spike','feasibility')),
  outcome         TEXT,
  pinned          INTEGER NOT NULL DEFAULT 0,
  rank            TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  created_at      TEXT NOT NULL,
  UNIQUE (owner_id, workstream_key)
);
CREATE INDEX IF NOT EXISTS cards_stage_rank ON cards (stage, rank);
CREATE TABLE IF NOT EXISTS access_tokens (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label       TEXT NOT NULL,
  token_hash  TEXT NOT NULL UNIQUE,
  prefix      TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  expires_at  TEXT
);
`;

export const now = () => new Date().toISOString();

// dataDir ':memory:' gives an in-memory database (tests).
export function openDb(dataDir) {
  let file = ':memory:';
  if (dataDir !== ':memory:') {
    fs.mkdirSync(dataDir, { recursive: true });
    file = path.join(dataDir, 'workboard.db');
  }
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  // secure_delete overwrites deleted rows with zeros, so a hard delete leaves no readable
  // remains in the database file's free pages.
  db.exec('PRAGMA secure_delete = ON;');
  db.exec(SCHEMA);
  // Columns added after the first 0.1.0 development builds.
  const userColumns = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!userColumns.includes('session_epoch')) db.exec('ALTER TABLE users ADD COLUMN session_epoch INTEGER NOT NULL DEFAULT 0');
  if (!userColumns.includes('theme')) db.exec("ALTER TABLE users ADD COLUMN theme TEXT NOT NULL DEFAULT 'system'");
  if (!userColumns.includes('density')) db.exec("ALTER TABLE users ADD COLUMN density TEXT NOT NULL DEFAULT 'standard'");
  // 0.1.0 kept blocker notes and outcomes after a card left Blocked or Done; remove those left over.
  db.exec("UPDATE cards SET blocker_note = NULL WHERE stage <> 'blocked' AND blocker_note IS NOT NULL");
  db.exec("UPDATE cards SET outcome = NULL WHERE stage <> 'done' AND outcome IS NOT NULL");
  return db;
}

// Runs fn inside a transaction; rolls back on any error and rethrows it.
export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
