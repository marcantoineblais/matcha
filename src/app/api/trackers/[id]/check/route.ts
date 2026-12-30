import { NextResponse } from "next/server";
import { readShowById } from "@/src/libs/trackers/storage";
import { findLibraryByName, getLastEpisode } from "@/src/libs/trackers/library";
import {
  getNextEpisode,
  type LastEpisode,
} from "@/src/libs/trackers/library-utils";
import { readAlert } from "@/src/libs/trackers/alerts";
import { withHandler } from "@/src/libs/api/handler";

export type CheckTrackerResponse = {
  ok: boolean;
  lastEpisode?: LastEpisode;
  /** The episode to search: the one that is waiting, or the next one. */
  nextEpisode?: number;
  error?: string;
};

type RouteParams = { params: Promise<{ id: string }> };

export const GET = withHandler(
  "trackers/check",
  async (_request: Request, { params }: RouteParams) => {
    const { id } = await params;
    const show = readShowById(id);
    if (!show) {
      return NextResponse.json(
        { ok: false, error: "Tracker not found" },
        { status: 404 },
      );
    }

    const library = findLibraryByName(show.library);
    if (!library?.path) {
      return NextResponse.json(
        { ok: false, error: `Library "${show.library}" not found` },
        { status: 404 },
      );
    }

    const lastEpisode = await getLastEpisode(
      show.title,
      library.path,
      show.season ?? 1,
    );
    const alert = await readAlert(show);
    const nextEpisode =
      alert?.episode ?? getNextEpisode(show.minEpisode, lastEpisode.episode);
    return NextResponse.json({ ok: true, lastEpisode, nextEpisode });
  },
);
