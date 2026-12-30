import { NextResponse } from "next/server";
import { withHandler } from "@/src/libs/api/handler";
import { runChecks } from "@/src/libs/trackers/checker";

/** Starts a check of every tracker and returns without waiting for it. */
export const POST = withHandler("trackers/alerts/check", async () => {
  void runChecks();
  return NextResponse.json({ ok: true }, { status: 202 });
});
