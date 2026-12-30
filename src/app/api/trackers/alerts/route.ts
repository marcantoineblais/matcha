import { NextResponse } from "next/server";
import { withHandler } from "@/src/libs/api/handler";
import { readAlerts, readFailures } from "@/src/libs/trackers/alerts";
import { getLastCheckedAt, isChecking } from "@/src/libs/trackers/checker";
import type { TrackerAlertsStatus } from "@/src/types/TrackerAlert";

export type TrackerAlertsResponse = TrackerAlertsStatus & {
  ok: boolean;
  error?: string;
};

export const GET = withHandler("trackers/alerts", async () => {
  const alerts = await readAlerts();
  return NextResponse.json({
    ok: true,
    alerts,
    isChecking: isChecking(),
    lastCheckedAt: getLastCheckedAt(),
    failures: readFailures(),
  } satisfies TrackerAlertsResponse);
});
