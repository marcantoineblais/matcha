import { NextResponse } from "next/server";
import { withHandler } from "@/src/libs/api/handler";
import { dismissAlert } from "@/src/libs/trackers/alerts";

type RouteParams = { params: Promise<{ id: string }> };

/** Dismisses the alert for one episode, given as `?season=1&episode=5`. */
export const DELETE = withHandler(
  "trackers/alert",
  async (request: Request, { params }: RouteParams) => {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const season = parseInt(searchParams.get("season") ?? "", 10);
    const episode = parseInt(searchParams.get("episode") ?? "", 10);
    if (Number.isNaN(season) || Number.isNaN(episode)) {
      return NextResponse.json(
        { ok: false, error: "Season and episode are required" },
        { status: 400 },
      );
    }

    // Already gone is fine: the outcome is the one that was asked for
    dismissAlert(id, { season, episode });
    return NextResponse.json({ ok: true });
  },
);
