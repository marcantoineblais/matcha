import { NextResponse } from "next/server";
import { withHandler } from "@/src/libs/api/handler";
import { sendPush } from "@/src/libs/notifications/push";

/** Sends a test notification to the device that asks for it. */
export const POST = withHandler(
  "settings/notifications/test",
  async (request: Request) => {
    const { endpoint } = await request.json();
    if (typeof endpoint !== "string" || !endpoint) {
      return NextResponse.json(
        { ok: false, error: "This device is not subscribed" },
        { status: 400 },
      );
    }
    const { sent } = await sendPush(
      {
        title: "Matcha",
        body: "Notifications work on this device",
        url: "/settings",
        tag: "test",
      },
      endpoint,
    );
    if (sent === 0) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "The notification could not be sent. Turn them off and on again.",
        },
        { status: 502 },
      );
    }
    return NextResponse.json({ ok: true });
  },
);
