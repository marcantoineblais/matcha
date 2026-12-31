/**
 * Episodes of a show that are waiting: found by a check, not in the library
 * yet. They follow each other, from `episode` to `lastEpisode`.
 */
export type TrackerAlert = {
  trackerId: string;
  title: string;
  season: number;
  episode: number;
  lastEpisode: number;
  /** Name of a release found for the last one. */
  foundTitle: string;
  foundAt: number;
};

export type TrackerAlertsStatus = {
  alerts: TrackerAlert[];
  isChecking: boolean;
  lastCheckedAt: number | null;
  /** Trackers the last check could not search. */
  failures: { title: string; error: string }[];
};
