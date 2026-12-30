import { randomUUID } from "crypto";
import { readFileSync } from "fs";
import { join } from "path";
import type { DatabaseSync } from "node:sqlite";
import { AUTH_DATA_PATH, TRACKERS_DATA_PATH } from "@/src/config";
import { log } from "@/src/libs/logger";
import type { TrackedShow } from "@/src/types/TrackedShow";

/**
 * Imports the JSON files Matcha used before it had a database. Each one is
 * imported once, then left as it is. A file that can't be read is reported
 * and tried again on the next start.
 */
export function importLegacyFiles(db: DatabaseSync): void {
  importOnce(db, "credentials", importCredentials);
  importOnce(db, "config", importConfig);
  importOnce(db, "trackers", importTrackers);
}

function importedKey(name: string) {
  return `imported:${name}`;
}

/** Marks a source as imported, so its file is ignored from now on. */
export function markImported(db: DatabaseSync, name: string): void {
  db.prepare(
    "INSERT INTO settings (key, value) VALUES (?, 'true') ON CONFLICT (key) DO NOTHING",
  ).run(importedKey(name));
}

function importOnce(
  db: DatabaseSync,
  name: string,
  importSource: (db: DatabaseSync) => boolean,
): void {
  const isImported = () =>
    db
      .prepare("SELECT 1 FROM settings WHERE key = ?")
      .get(importedKey(name)) !== undefined;
  if (isImported()) return;

  db.exec("BEGIN IMMEDIATE");
  try {
    if (!isImported() && importSource(db)) {
      markImported(db, name);
      log({ source: "db", message: `Imported ${name} into the database` });
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    log({
      source: "db",
      message: `Could not import ${name}, trying again on the next start`,
      data: err,
      level: "error",
    });
  }
}

/** Parsed JSON file, or undefined when there is no such file. */
function readJsonFile(path: string): unknown {
  let raw: string;
  try {
    raw = readFileSync(/* turbopackIgnore: true */ path, "utf-8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    // EISDIR: Docker creates a folder when the file it mounts is missing
    if (code === "ENOENT" || code === "EISDIR") return undefined;
    throw err;
  }
  return JSON.parse(raw);
}

function importCredentials(db: DatabaseSync): boolean {
  const data = readJsonFile(AUTH_DATA_PATH) as
    { username?: unknown; passwordHash?: unknown } | undefined;
  if (data === undefined) return false;
  if (
    typeof data?.username !== "string" ||
    typeof data.passwordHash !== "string"
  ) {
    throw new Error(`${AUTH_DATA_PATH} has no username and password hash`);
  }
  if (db.prepare("SELECT 1 FROM users").get() === undefined) {
    db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run(
      data.username,
      data.passwordHash,
    );
  }
  return true;
}

function importTrackers(db: DatabaseSync): boolean {
  const data = readJsonFile(TRACKERS_DATA_PATH);
  if (data === undefined) return false;
  if (!Array.isArray(data)) {
    throw new Error(`${TRACKERS_DATA_PATH} is not a list of trackers`);
  }
  const insert = db.prepare(
    `INSERT OR IGNORE INTO trackers
      (id, title, season, min_episode, additional_query, library, indexer, category)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const show of data as Partial<TrackedShow>[]) {
    insert.run(
      show.id ?? randomUUID(),
      show.title ?? "",
      show.season ?? 1,
      show.minEpisode ?? 1,
      show.additionalQuery || null,
      show.library ?? "",
      show.indexer || null,
      show.category || null,
    );
  }
  return true;
}

function splitList(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/** config.json, with the environment variables that used to override it. */
function importConfig(db: DatabaseSync): boolean {
  type LegacyConfig = {
    download_paths?: string[];
    libraries?: { name?: string; path?: string; type?: string }[];
    videos_ext?: string[];
  };
  const file = readJsonFile(
    join(/* turbopackIgnore: true */ process.cwd(), "config.json"),
  ) as LegacyConfig | undefined;
  const { DOWNLOAD_PATHS, LIBRARIES_JSON, VIDEOS_EXT } = process.env;
  if (file === undefined && !DOWNLOAD_PATHS && !LIBRARIES_JSON && !VIDEOS_EXT) {
    return false;
  }

  const downloadPaths = DOWNLOAD_PATHS
    ? splitList(DOWNLOAD_PATHS)
    : file?.download_paths;
  const videosExt = VIDEOS_EXT ? splitList(VIDEOS_EXT) : file?.videos_ext;
  const libraries: LegacyConfig["libraries"] = LIBRARIES_JSON
    ? JSON.parse(LIBRARIES_JSON)
    : file?.libraries;

  const setSetting = db.prepare(
    "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
  );
  if (downloadPaths) {
    setSetting.run("downloadPaths", JSON.stringify(downloadPaths));
  }
  if (videosExt) setSetting.run("videosExt", JSON.stringify(videosExt));

  const insertLibrary = db.prepare(
    "INSERT INTO libraries (id, name, path, type, position) VALUES (?, ?, ?, ?, ?)",
  );
  (libraries ?? []).forEach((library, position) => {
    const type = library.type ?? "";
    insertLibrary.run(
      randomUUID(),
      library.name ?? "",
      library.path ?? "",
      ["show", "movie"].includes(type) ? type : null,
      position,
    );
  });
  return true;
}
