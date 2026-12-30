import { NextResponse } from "next/server";
import { withHandler } from "@/src/libs/api/handler";
import {
  getPublicKey,
  parseSubscription,
  removeSubscription,
  saveSubscription,
} from "@/src/libs/notifications/push";

export type NotificationsResponse = {
  ok: boolean;
  publicKey: string;
  error?: string;
};

/** The key a browser needs to subscribe to this server's notifications. */
export const GET = withHandler("settings/notifications", async () =>
  NextResponse.json({ ok: true, publicKey: getPublicKey() }),
);

export const POST = withHandler(
  "settings/notifications",
  async (request: Request) => {
    const subscription = parseSubscription(await request.json());
    if (!subscription) {
      return NextResponse.json(
        { ok: false, error: "Invalid subscription" },
        { status: 400 },
      );
    }
    saveSubscription(subscription);
    return NextResponse.json({ ok: true });
  },
);

export const DELETE = withHandler(
  "settings/notifications",
  async (request: Request) => {
    const { endpoint } = await request.json();
    if (typeof endpoint === "string") removeSubscription(endpoint);
    return NextResponse.json({ ok: true });
  },
);
