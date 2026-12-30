import { readdirSync } from "fs";
import { getDb } from "@/src/libs/db";
import type { TrackedShow } from "@/src/types/TrackedShow";
import type { TrackerAlert } from "@/src/types/TrackerAlert";
import { findLibraryByName, getLastEpisode } from "./library";
import { getNextEpisode } from "./library-utils";
import { readShows } from "./storage";

/** The episode a tracker is waiting for, and whether it was found. */
export type TrackerCheck = {
  season: number;
  episode: number;
  dismissedEpisode: number | null;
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

/**
 * Works out which episode a tracker is waiting for from what is in the
 * library, and forgets what was found once that episode has arrived.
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
    getDb()
      .prepare(
        `INSERT INTO tracker_checks (tracker_id, season, episode)
         SELECT id, ?, ? FROM trackers WHERE id = ?
         ON CONFLICT (tracker_id) DO UPDATE SET
           dismissed_episode = CASE WHEN season = excluded.season
             THEN dismissed_episode END,
           season = excluded.season, episode = excluded.episode,
           found_title = NULL, found_at = NULL, notified_at = NULL,
           error = NULL`,
      )
      .run(show.season, episode, show.id);
  }
  return (
    readCheck(show.id) ?? {
      season: show.season,
      episode,
      dismissedEpisode: null,
      foundTitle: null,
      foundAt: null,
      notifiedAt: null,
      error: null,
    }
  );
}

/**
 * Records what a search found. Ignored when the tracker was edited, removed
 * or moved on to another episode while the search was running.
 */
export function saveSearchResult(
  trackerId: string,
  { season, episode }: { season: number; episode: number },
  foundTitle: string | null,
): void {
  getDb()
    .prepare(
      `UPDATE tracker_checks SET found_title = ?, found_at = ?, error = NULL
       WHERE tracker_id = ? AND season = ? AND episode = ?`,
    )
    .run(
      foundTitle,
      foundTitle === null ? null : Date.now(),
      trackerId,
      season,
      episode,
    );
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

/** The show's episode that was found and is not in the library yet. */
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
  if (check.foundAt == null || check.foundTitle == null) return null;
  return {
    trackerId: show.id,
    title: show.title,
    season: check.season,
    episode: check.episode,
    foundTitle: check.foundTitle,
    foundAt: check.foundAt,
  };
}

/** Every episode that is waiting, latest first. */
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
 * Clears an alert and waits for the following episode instead. Returns false
 * when the tracker is no longer waiting for that episode.
 */
export function dismissAlert(
  trackerId: string,
  { season, episode }: { season: number; episode: number },
): boolean {
  const { changes } = getDb()
    .prepare(
      `UPDATE tracker_checks SET dismissed_episode = episode,
         episode = episode + 1,
         found_title = NULL, found_at = NULL, notified_at = NULL, error = NULL
       WHERE tracker_id = ? AND season = ? AND episode = ?`,
    )
    .run(trackerId, season, episode);
  return changes > 0;
}
