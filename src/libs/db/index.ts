import { mkdirSync } from "fs";
import { dirname } from "path";
import { DatabaseSync } from "node:sqlite";
import { DATABASE_PATH } from "@/src/config";
import { importLegacyFiles } from "./import-legacy";
import { migrate } from "./migrations";

// On globalThis because Next bundles routes, the proxy and the startup hook
// separately, and reloads modules in dev: they should share one connection.
const globalForDb = globalThis as unknown as { matchaDb?: DatabaseSync };

function openDatabase(): DatabaseSync {
  mkdirSync(/* turbopackIgnore: true */ dirname(DATABASE_PATH), {
    recursive: true,
  });
  const db = new DatabaseSync(DATABASE_PATH);
  try {
    db.exec("PRAGMA busy_timeout = 5000");
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("PRAGMA foreign_keys = ON");
    migrate(db);
    importLegacyFiles(db);
    return db;
  } catch (err) {
    db.close();
    throw err;
  }
}

/** The app's SQLite database, opened (and created) on first use. */
export function getDb(): DatabaseSync {
  globalForDb.matchaDb ??= openDatabase();
  return globalForDb.matchaDb;
}

/** Runs `fn` in a transaction: all of its changes are saved, or none. */
export function transaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn(db);
    db.exec("COMMIT");
    return result;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
