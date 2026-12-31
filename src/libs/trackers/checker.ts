import { setTimeout as sleep } from "node:timers/promises";
import { searchJackett } from "@/src/libs/downloads/jackett";
import { log } from "@/src/libs/logger";
import { notifyNewEpisodes } from "@/src/libs/notifications/episodes";
import {
  getSetting,
  readSettings,
  setSetting,
} from "@/src/libs/settings/storage";
import type { TrackedShow } from "@/src/types/TrackedShow";
import {
  clearCheckError,
  saveCheckError,
  saveFoundEpisode,
  syncCheck,
} from "./alerts";
import { formatSearchQuery } from "./library-utils";
import { matchesEpisode } from "./match-episode";
import { readShows } from "./storage";

const LAST_CHECK_KEY = "lastCheckedAt";
const TICK_MS = 30_000;
/** Pause between two searches, to go easy on the indexers. */
const SEARCH_PAUSE_MS = 3000;
/** Jackett can take a while when an indexer is behind FlareSolverr. */
const SEARCH_TIMEOUT_MS = 90_000;
/** For one show in one check. The next check goes on from there. */
const MAX_EPISODES = 50;

// On globalThis for the same reason as the database connection: the startup
// hook and the routes must see the same state.
const checker = ((
  globalThis as unknown as {
    matchaChecker?: { isRunning: boolean; timer?: NodeJS.Timeout };
  }
).matchaChecker ??= { isRunning: false });

export function isChecking(): boolean {
  return checker.isRunning;
}

export function getLastCheckedAt(): number | null {
  return getSetting<number>(LAST_CHECK_KEY) ?? null;
}

/** Returns the name of a release of that episode, or null without one. */
async function findRelease(
  show: TrackedShow,
  { season, episode }: { season: number; episode: number },
): Promise<string | null> {
  const { title, additionalQuery, indexer, category } = show;
  const { items } = await searchJackett(
    formatSearchQuery({ title, season, episode, additionalQuery }),
    indexer?.toLowerCase() ?? "",
    { cat: category, signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS) },
  );
  const found = items.find((item) =>
    matchesEpisode(String(item.title), { title, season, episode }),
  );
  return found ? String(found.title) : null;
}

/**
 * Searches one episode after the other until one isn't out, so episodes
 * released together are announced together.
 */
async function checkShow(show: TrackedShow, pauseMs: number): Promise<void> {
  const check = await syncCheck(show);
  const { season } = check;
  const firstEpisode =
    check.lastFoundEpisode != null ? check.lastFoundEpisode + 1 : check.episode;

  for (let i = 0; i < MAX_EPISODES; i++) {
    if (i > 0) await sleep(pauseMs);
    const wanted = { season, episode: firstEpisode + i };
    const release = await findRelease(show, wanted);
    if (release === null) return clearCheckError(show.id);
    if (!saveFoundEpisode(show.id, wanted, release)) return;
  }
}

/** Looks for new episodes of every tracker, then notifies once for all. */
export async function runChecks(pauseMs = SEARCH_PAUSE_MS): Promise<void> {
  if (checker.isRunning) return;
  checker.isRunning = true;
  try {
    setSetting(LAST_CHECK_KEY, Date.now());
    for (const [index, show] of readShows().entries()) {
      if (index > 0) await sleep(pauseMs);
      try {
        await checkShow(show, pauseMs);
      } catch (err) {
        const message = err instanceof Error ? err.message : "Check failed";
        saveCheckError(show, message);
        log({
          source: "trackers/checker",
          message: `Could not check ${show.title}: ${message}`,
          level: "warn",
        });
      }
    }
    await notifyNewEpisodes();
  } catch (err) {
    log({
      source: "trackers/checker",
      message: "Episode check failed",
      data: err,
      level: "error",
    });
  } finally {
    checker.isRunning = false;
  }
}

function runIfDue() {
  try {
    const { checksEnabled, checkIntervalMinutes } = readSettings();
    if (!checksEnabled) return;
    const elapsed = Date.now() - (getLastCheckedAt() ?? 0);
    // Negative when the clock was set back: check rather than wait for it
    if (elapsed >= 0 && elapsed < checkIntervalMinutes * 60_000) return;
    void runChecks();
  } catch (err) {
    log({
      source: "trackers/checker",
      message: "Could not read the check settings",
      data: err,
      level: "error",
    });
  }
}

/**
 * Starts the background checks. The time of the last one is stored, so
 * restarting the app doesn't search again before it is due.
 */
export function startChecker(): void {
  clearInterval(checker.timer);
  checker.timer = setInterval(runIfDue, TICK_MS);
  checker.timer.unref();
}
