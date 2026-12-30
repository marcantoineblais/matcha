/** An episode that is waiting: found by a check, not in the library yet. */
export type TrackerAlert = {
  trackerId: string;
  title: string;
  season: number;
  episode: number;
  /** Name of the release that was found. */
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
