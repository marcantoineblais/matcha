import { randomUUID } from "crypto";
import { getDb, transaction } from "@/src/libs/db";
import type { TrackedShow } from "@/src/types/TrackedShow";

type TrackerInput = Omit<TrackedShow, "id" | "minEpisode"> & {
  minEpisode?: number | null;
};

function toShow(row: Record<string, unknown>): TrackedShow {
  return {
    id: row.id as string,
    title: row.title as string,
    season: row.season as number,
    minEpisode: row.min_episode as number,
    additionalQuery: (row.additional_query as string | null) ?? undefined,
    library: row.library as string,
    indexer: (row.indexer as string | null) ?? undefined,
    category: (row.category as string | null) ?? undefined,
  };
}

function toColumns(show: TrackerInput) {
  return [
    show.title,
    show.season,
    show.minEpisode ?? 1,
    show.additionalQuery || null,
    show.library,
    show.indexer || null,
    show.category || null,
  ];
}

export function readShows(): TrackedShow[] {
  return getDb()
    .prepare("SELECT * FROM trackers ORDER BY rowid")
    .all()
    .map(toShow);
}

export function readShowById(id: string): TrackedShow | null {
  const row = getDb().prepare("SELECT * FROM trackers WHERE id = ?").get(id);
  return row ? toShow(row) : null;
}

export function addShow(show: TrackerInput): TrackedShow {
  const id = randomUUID();
  getDb()
    .prepare(
      `INSERT INTO trackers
        (id, title, season, min_episode, additional_query, library, indexer, category)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, ...toColumns(show));
  return readShowById(id)!;
}

export function updateShow(id: string, show: TrackerInput): TrackedShow | null {
  return transaction((db) => {
    const before = readShowById(id);
    if (!before) return null;
    db.prepare(
      `UPDATE trackers SET title = ?, season = ?, min_episode = ?,
        additional_query = ?, library = ?, indexer = ?, category = ?
       WHERE id = ?`,
    ).run(...toColumns(show), id);

    const after = readShowById(id)!;
    // What was found (or dismissed) was for the old search: start over
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      db.prepare("DELETE FROM tracker_checks WHERE tracker_id = ?").run(id);
    }
    return after;
  });
}

export function removeShow(id: string): boolean {
  return (
    getDb().prepare("DELETE FROM trackers WHERE id = ?").run(id).changes > 0
  );
}
