import { NextResponse } from "next/server";
import { withHandler } from "@/src/libs/api/handler";
import { dismissAlert } from "@/src/libs/trackers/alerts";

type RouteParams = { params: Promise<{ id: string }> };

/**
 * Settles waiting episodes, given as `?season=1&episode=5`, with
 * `&lastEpisode=7` for several.
 */
export const DELETE = withHandler(
  "trackers/alert",
  async (request: Request, { params }: RouteParams) => {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const season = parseInt(searchParams.get("season") ?? "", 10);
    const episode = parseInt(searchParams.get("episode") ?? "", 10);
    const lastEpisode = parseInt(
      searchParams.get("lastEpisode") ?? String(episode),
      10,
    );
    if ([season, episode, lastEpisode].some(Number.isNaN)) {
      return NextResponse.json(
        { ok: false, error: "Season and episode are required" },
        { status: 400 },
      );
    }

    // Already gone is fine: the outcome is the one that was asked for
    dismissAlert(id, { season, episode, lastEpisode });
    return NextResponse.json({ ok: true });
  },
);
