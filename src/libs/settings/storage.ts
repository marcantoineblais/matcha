import { randomUUID } from "crypto";
import { statSync } from "fs";
import { DEFAULT_CHECK_INTERVAL_MINUTES } from "@/src/config";
import { getDb, transaction } from "@/src/libs/db";
import { markImported } from "@/src/libs/db/import-legacy";
import type {
  AppSettings,
  LibraryType,
  SettingsLibrary,
} from "@/src/types/AppSettings";

export function getSetting<T>(key: string): T | undefined {
  const row = getDb()
    .prepare("SELECT value FROM settings WHERE key = ?")
    .get(key);
  return row ? (JSON.parse(row.value as string) as T) : undefined;
}

export function setSetting(key: string, value: unknown): void {
  getDb()
    .prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)")
    .run(key, JSON.stringify(value));
}

export function readLibraries(): SettingsLibrary[] {
  return getDb()
    .prepare("SELECT id, name, path, type FROM libraries ORDER BY position")
    .all()
    .map((row) => ({
      id: row.id as string,
      name: row.name as string,
      path: row.path as string,
      type: row.type as LibraryType | null,
    }));
}

export function readSettings(): AppSettings {
  return {
    downloadPaths: getSetting<string[]>("downloadPaths") ?? [],
    libraries: readLibraries(),
    videosExt: getSetting<string[]>("videosExt") ?? [".mp4", ".mkv"],
    checksEnabled: getSetting<boolean>("checksEnabled") ?? true,
    checkIntervalMinutes:
      getSetting<number>("checkIntervalMinutes") ??
      DEFAULT_CHECK_INTERVAL_MINUTES,
  };
}

/**
 * Saves settings that passed `validateSettings`. Returns errors by field when
 * a change would break a tracker, in which case nothing is saved.
 */
export function saveSettings(settings: AppSettings): Record<string, string> {
  return transaction((db) => {
    const current = readLibraries();
    const next = settings.libraries.map((library) => ({
      id: current.some(({ id }) => id === library.id)
        ? library.id
        : randomUUID(),
      name: library.name.trim(),
      path: library.path.trim(),
      type: library.type ?? null,
    }));
    const trackers = db.prepare("SELECT id, library FROM trackers").all() as {
      id: string;
      library: string;
    }[];
    const errors: Record<string, string> = {};
    const renames: { trackerId: string; library: string }[] = [];

    for (const library of current) {
      const users = trackers.filter((t) => t.library === library.name);
      if (users.length === 0) continue;
      const count = `${users.length} tracker${users.length > 1 ? "s use" : " uses"}`;

      const index = next.findIndex(({ id }) => id === library.id);
      if (index === -1) {
        errors.libraries = `${count} the "${library.name}" library: remove or edit them first`;
      } else if (library.type === "show" && next[index].type !== "show") {
        errors[`libraries.${index}.type`] = `${count} this library for shows`;
      } else if (next[index].name !== library.name) {
        users.forEach((tracker) =>
          renames.push({ trackerId: tracker.id, library: next[index].name }),
        );
      }
    }
    if (Object.keys(errors).length > 0) return errors;

    const updateTracker = db.prepare(
      "UPDATE trackers SET library = ? WHERE id = ?",
    );
    renames.forEach(({ trackerId, library }) =>
      updateTracker.run(library, trackerId),
    );

    db.exec("DELETE FROM libraries");
    const insertLibrary = db.prepare(
      "INSERT INTO libraries (id, name, path, type, position) VALUES (?, ?, ?, ?, ?)",
    );
    next.forEach(({ id, name, path, type }, position) =>
      insertLibrary.run(id, name, path, type, position),
    );

    setSetting(
      "downloadPaths",
      settings.downloadPaths.map((path) => path.trim()),
    );
    setSetting("videosExt", settings.videosExt);
    setSetting("checksEnabled", settings.checksEnabled);
    setSetting("checkIntervalMinutes", settings.checkIntervalMinutes);
    // An old config.json must not come back over what was just saved
    markImported(db, "config");
    return {};
  });
}

function isFolder(path: string): boolean {
  try {
    return statSync(/* turbopackIgnore: true */ path).isDirectory();
  } catch {
    return false;
  }
}

/** Configured folders the server can't open (a typo, or not mounted). */
export function findMissingFolders(settings: AppSettings): string[] {
  const paths = [
    ...settings.downloadPaths,
    ...settings.libraries.map((library) => library.path),
  ];
  return [...new Set(paths)].filter((path) => path && !isFolder(path));
}
