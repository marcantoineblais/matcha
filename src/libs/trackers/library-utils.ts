export type LastEpisode = {
  season: number;
  /** Highest episode found in the library, or null when none (0 is valid). */
  episode: number | null;
};

export function pad2(n: number): string {
  return n.toString().padStart(2, "0");
}

/** "S01E05" */
export function formatEpisode(season: number, episode: number): string {
  return `S${pad2(season)}E${pad2(episode)}`;
}

/** "S01E05", or "S01E05–E07" for several */
export function formatEpisodeRange({
  season,
  episode,
  lastEpisode,
}: {
  season: number;
  episode: number;
  lastEpisode: number;
}): string {
  const first = formatEpisode(season, episode);
  return lastEpisode > episode ? `${first}–E${pad2(lastEpisode)}` : first;
}

/** The episode to look for, given the last one in the library. */
export function getNextEpisode(
  minEpisode: number,
  lastEpisode: number | null | undefined,
): number {
  return Math.max(minEpisode, lastEpisode != null ? lastEpisode + 1 : 0);
}

export function formatSeasonPath(season: number): string {
  if (season === 0) return "Specials";
  return `Season ${pad2(season)}`;
}

export function formatSearchQuery({
  title,
  season,
  episode,
  additionalQuery,
}: {
  title: string;
  season: number;
  episode: number;
  additionalQuery?: string;
}): string {
  const base = `${title} ${formatEpisode(season, episode)}`;
  return additionalQuery ? `${base} ${additionalQuery}` : base;
}
