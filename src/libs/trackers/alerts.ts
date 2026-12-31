import { readdirSync } from "fs";
import { getDb } from "@/src/libs/db";
import type { TrackedShow } from "@/src/types/TrackedShow";
import type { TrackerAlert } from "@/src/types/TrackerAlert";
import { findLibraryByName, getLastEpisode } from "./library";
import { getNextEpisode } from "./library-utils";
import { readShows } from "./storage";

/**
 * The episode a tracker is waiting for, and the ones found from there on:
 * every episode from `episode` to `lastFoundEpisode`.
 */
export type TrackerCheck = {
  season: number;
  episode: number;
  dismissedEpisode: number | null;
  lastFoundEpisode: number | null;
  foundTitle: string | null;
  foundAt: number | null;
  notifiedAt: number | null;
  error: string | null;
};

function readCheck(trackerId: string): TrackerCheck | null {
  const row = getDb()
    .prepare("SELECT * FROM tracker_checks WHERE tracker_id = ?")
    .get(trackerId);
  if (!row) return null;
  return {
    season: row.season as number,
    episode: row.episode as number,
    dismissedEpisode: row.dismissed_episode as number | null,
    lastFoundEpisode: row.last_found_episode as number | null,
    foundTitle: row.found_title as string | null,
    foundAt: row.found_at as number | null,
    notifiedAt: row.notified_at as number | null,
    error: row.error as string | null,
  };
}

function isFolderEmpty(path: string): boolean {
  try {
    return readdirSync(/* turbopackIgnore: true */ path).length === 0;
  } catch {
    throw new Error(`Matcha can't open ${path}`);
  }
}

function forgetFound(trackerId: string): void {
  getDb()
    .prepare(
      `UPDATE tracker_checks SET last_found_episode = NULL,
         found_title = NULL, found_at = NULL, notified_at = NULL
       WHERE tracker_id = ?`,
    )
    .run(trackerId);
}

/**
 * Works out which episode a tracker is waiting for from what is in the
 * library, and forgets what was found once those episodes have arrived.
 * Throws when the library can't be read, leaving the tracker as it was.
 */
export async function syncCheck(show: TrackedShow): Promise<TrackerCheck> {
  const library = findLibraryByName(show.library);
  if (!library?.path) throw new Error(`Library "${show.library}" not found`);
  const isLibraryEmpty = isFolderEmpty(library.path);
  const { episode: lastEpisode } = await getLastEpisode(
    show.title,
    library.path,
    show.season,
  );

  const check = readCheck(show.id);
  const isSameSeason = check?.season === show.season;
  let episode = Math.max(
    getNextEpisode(show.minEpisode, lastEpisode),
    isSameSeason && check.dismissedEpisode != null
      ? check.dismissedEpisode + 1
      : 0,
  );
  // A drive that isn't mounted looks like an empty folder: don't go back to
  // the first episode because of it.
  if (isLibraryEmpty && isSameSeason)
    episode = Math.max(episode, check.episode);

  if (!check || !isSameSeason || check.episode !== episode) {
    // Some of the episodes found may have arrived, with others still waiting
    const isStillWaiting =
      isSameSeason &&
      episode > check.episode &&
      episode <= (check.lastFoundEpisode ?? -1);
    if (!isStillWaiting) forgetFound(show.id);
    getDb()
      .prepare(
        `INSERT INTO tracker_checks (tracker_id, season, episode)
         SELECT id, ?, ? FROM trackers WHERE id = ?
         ON CONFLICT (tracker_id) DO UPDATE SET
           dismissed_episode = CASE WHEN season = excluded.season
             THEN dismissed_episode END,
           season = excluded.season, episode = excluded.episode,
           error = NULL`,
      )
      .run(show.season, episode, show.id);
  }
  return (
    readCheck(show.id) ?? {
      season: show.season,
      episode,
      dismissedEpisode: null,
      lastFoundEpisode: null,
      foundTitle: null,
      foundAt: null,
      notifiedAt: null,
      error: null,
    }
  );
}

/**
 * Records that the next episode was found. Returns false, and changes nothing,
 * when it no longer follows the ones that are waiting: the tracker was edited,
 * removed, or moved on while the search was running.
 */
export function saveFoundEpisode(
  trackerId: string,
  { season, episode }: { season: number; episode: number },
  foundTitle: string,
): boolean {
  const { changes } = getDb()
    .prepare(
      `UPDATE tracker_checks SET last_found_episode = ?, found_title = ?,
         found_at = COALESCE(found_at, ?), error = NULL
       WHERE tracker_id = ? AND season = ?
         AND COALESCE(last_found_episode + 1, episode) = ?`,
    )
    .run(episode, foundTitle, Date.now(), trackerId, season, episode);
  return changes > 0;
}

export function clearCheckError(trackerId: string): void {
  getDb()
    .prepare("UPDATE tracker_checks SET error = NULL WHERE tracker_id = ?")
    .run(trackerId);
}

/** Keeps the reason a tracker could not be checked, to show in Settings. */
export function saveCheckError(show: TrackedShow, error: string): void {
  getDb()
    .prepare(
      `INSERT INTO tracker_checks (tracker_id, season, episode, error)
       SELECT id, ?, ?, ? FROM trackers WHERE id = ?
       ON CONFLICT (tracker_id) DO UPDATE SET error = excluded.error`,
    )
    .run(show.season, show.minEpisode, error, show.id);
}

export function readFailures(): { title: string; error: string }[] {
  return getDb()
    .prepare(
      `SELECT title, error FROM tracker_checks
       JOIN trackers ON trackers.id = tracker_id
       WHERE error IS NOT NULL ORDER BY title`,
    )
    .all()
    .map((row) => ({ title: row.title as string, error: row.error as string }));
}

/** The show's episodes that were found and are not in the library yet. */
export async function readAlert(
  show: TrackedShow,
): Promise<TrackerAlert | null> {
  let check = readCheck(show.id);
  if (check?.foundAt == null) return null;
  try {
    check = await syncCheck(show);
  } catch {
    // Library unavailable: keep showing what was found
  }
  const { foundAt, foundTitle, lastFoundEpisode } = check;
  if (foundAt == null || foundTitle == null || lastFoundEpisode == null) {
    return null;
  }
  return {
    trackerId: show.id,
    title: show.title,
    season: check.season,
    episode: check.episode,
    lastEpisode: lastFoundEpisode,
    foundTitle,
    foundAt,
  };
}

/** Every show with episodes waiting, latest first. */
export async function readAlerts(): Promise<TrackerAlert[]> {
  const alerts = await Promise.all(readShows().map(readAlert));
  return alerts
    .filter((alert) => alert !== null)
    .sort((a, b) => b.foundAt - a.foundAt);
}

/** Alerts no phone has been told about yet. */
export async function readUnnotifiedAlerts(): Promise<TrackerAlert[]> {
  return (await readAlerts()).filter(
    (alert) => readCheck(alert.trackerId)?.notifiedAt == null,
  );
}

export function markNotified(alerts: TrackerAlert[]): void {
  const update = getDb().prepare(
    `UPDATE tracker_checks SET notified_at = ?
     WHERE tracker_id = ? AND season = ? AND episode = ?`,
  );
  for (const { trackerId, season, episode } of alerts) {
    update.run(Date.now(), trackerId, season, episode);
  }
}

/**
 * Settles the waiting episodes from `episode` to `lastEpisode`, then waits for
 * the following one. Later ones that were found too stay, without a new
 * notification. Returns false when the tracker isn't waiting for `episode`.
 */
export function dismissAlert(
  trackerId: string,
  {
    season,
    episode,
    lastEpisode,
  }: { season: number; episode: number; lastEpisode: number },
): boolean {
  const check = readCheck(trackerId);
  if (check?.season !== season || check.episode !== episode) return false;
  if (lastEpisode < episode) return false;

  if ((check.lastFoundEpisode ?? -1) <= lastEpisode) forgetFound(trackerId);
  getDb()
    .prepare(
      `UPDATE tracker_checks SET dismissed_episode = ?, episode = ?, error = NULL
       WHERE tracker_id = ?`,
    )
    .run(lastEpisode, lastEpisode + 1, trackerId);
  return true;
}
