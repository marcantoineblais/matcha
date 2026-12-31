import type { DatabaseSync } from "node:sqlite";

/**
 * Schema changes, in order. The database stores how many have been applied
 * (`user_version`), so only append to this list: never edit or remove one
 * that has been released.
 */
const MIGRATIONS = [
  `
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL
  ) STRICT;

  -- One JSON value per key
  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  ) STRICT;

  CREATE TABLE libraries (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    path TEXT NOT NULL,
    type TEXT CHECK (type IN ('show', 'movie')),
    position INTEGER NOT NULL
  ) STRICT;

  CREATE TABLE trackers (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    season INTEGER NOT NULL,
    min_episode INTEGER NOT NULL,
    additional_query TEXT,
    library TEXT NOT NULL,
    indexer TEXT,
    category TEXT
  ) STRICT;

  -- The episode each tracker is waiting for, and whether it was found.
  -- Times are in milliseconds.
  CREATE TABLE tracker_checks (
    tracker_id TEXT PRIMARY KEY REFERENCES trackers (id) ON DELETE CASCADE,
    season INTEGER NOT NULL,
    episode INTEGER NOT NULL,
    dismissed_episode INTEGER,
    found_title TEXT,
    found_at INTEGER,
    notified_at INTEGER,
    error TEXT
  ) STRICT;

  CREATE TABLE push_subscriptions (
    endpoint TEXT PRIMARY KEY,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at INTEGER NOT NULL
  ) STRICT;
  `,
  `
  -- Several episodes can be waiting: from \`episode\` to this one
  ALTER TABLE tracker_checks ADD COLUMN last_found_episode INTEGER;
  UPDATE tracker_checks SET last_found_episode = episode
    WHERE found_at IS NOT NULL;
  `,
];

function getVersion(db: DatabaseSync): number {
  const row = db.prepare("PRAGMA user_version").get();
  return Number(row?.user_version ?? 0);
}

export function migrate(db: DatabaseSync): void {
  if (getVersion(db) >= MIGRATIONS.length) return;

  // Take the write lock first, then read the version again: another process
  // may have migrated in the meantime.
  db.exec("BEGIN IMMEDIATE");
  try {
    for (let version = getVersion(db); version < MIGRATIONS.length; version++) {
      db.exec(MIGRATIONS[version]);
      db.exec(`PRAGMA user_version = ${version + 1}`);
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
