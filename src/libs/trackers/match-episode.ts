/**
 * Decides whether a search result is a given episode of a show. Indexers
 * return loosely related results (other seasons, spin-offs, season packs), so
 * both the title and the episode number have to match.
 */

type EpisodeQuery = { title: string; season: number; episode: number };

// S01E05, S01E05E06, S01E05-E07, S01E05-07
const SEASON_EPISODE_RE =
  /(?<![\p{L}\p{N}])s(\d{1,3})[\s._-]*e(\d{1,4})(?:[\s._]*-?[\s._]*e(\d{1,4})|-(\d{1,3})(?![\p{L}\p{N}]))?/iu;
// 1x05
const CROSS_RE = /(?<![\p{L}\p{N}])(\d{1,2})x(\d{2,3})(?!\d)/iu;
// "Show - 05", "Show S2 - 05": usual for anime
const DASH_RE =
  /(?:\s+s(?:eason\s*)?(\d{1,2}))?\s+-\s+(\d{2,4})(?:v\d)?(?=\s|$|\[|\()/iu;

// What release names add after a show's title
const TITLE_SUFFIX_RE = /\s+(?:(?:19|20)\d{2}|us|uk|au|ca|nz)$/i;

/** Letters and digits only, so punctuation and spacing don't matter. */
function normalizeTitle(title: string): string {
  let result = title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/['’`]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .toLowerCase();
  while (TITLE_SUFFIX_RE.test(result)) {
    result = result.replace(TITLE_SUFFIX_RE, "");
  }
  return result.replace(/^the /, "").replaceAll(" ", "");
}

type ParsedRelease = {
  title: string;
  season: number;
  firstEpisode: number;
  lastEpisode: number;
};

function parseRelease(name: string): ParsedRelease | null {
  const cleaned = name.replace(/^\s*www\.\S+\s*-?\s*/i, "");

  const match = cleaned.match(SEASON_EPISODE_RE) ?? cleaned.match(CROSS_RE);
  if (match) {
    const firstEpisode = parseInt(match[2], 10);
    const lastEpisode = parseInt(match[3] ?? match[4] ?? match[2], 10);
    return {
      title: cleaned.slice(0, match.index),
      season: parseInt(match[1], 10),
      firstEpisode,
      lastEpisode: Math.max(firstEpisode, lastEpisode),
    };
  }

  const dash = cleaned.match(DASH_RE);
  if (!dash) return null;
  const episode = parseInt(dash[2], 10);
  return {
    title: cleaned.slice(0, dash.index),
    season: dash[1] ? parseInt(dash[1], 10) : 1,
    firstEpisode: episode,
    lastEpisode: episode,
  };
}

export function matchesEpisode(
  releaseName: string,
  { title, season, episode }: EpisodeQuery,
): boolean {
  const release = parseRelease(releaseName);
  if (!release || release.season !== season) return false;
  if (episode < release.firstEpisode || episode > release.lastEpisode) {
    return false;
  }

  const expected = normalizeTitle(title);
  // Releases can carry a group ("[Group] Show") or both titles of a show
  // ("Original / English", "Original (English)")
  const withoutTags = release.title.replace(/\[[^\]]*\]/g, " ");
  const candidates = [
    withoutTags,
    withoutTags.replace(/\([^)]*\)/g, " "),
    ...withoutTags.split(/[/|()]/),
  ];
  return candidates.some((candidate) => normalizeTitle(candidate) === expected);
}
