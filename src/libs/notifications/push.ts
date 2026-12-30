import {
  generateVAPIDKeys,
  sendNotification,
  type PushSubscription,
} from "web-push";
import { APP_URL } from "@/src/config";
import { getDb } from "@/src/libs/db";
import { log } from "@/src/libs/logger";
import { getSetting, setSetting } from "@/src/libs/settings/storage";

const VAPID_KEY = "vapidKeys";
/** How long a phone that is off can still receive a notification. */
const TTL_SECONDS = 24 * 60 * 60;
const SEND_TIMEOUT_MS = 15_000;

/** Read by public/sw.js. */
export type PushMessage = {
  title: string;
  body: string;
  /** Page to open when the notification is tapped. */
  url: string;
  /** A notification replaces the one with the same tag. */
  tag: string;
  /** Number for the app's icon; left alone when absent. */
  badgeCount?: number;
};

type VapidKeys = { publicKey: string; privateKey: string };

/** Keys that identify this server to the push services, created once. */
function getVapidKeys(): VapidKeys {
  const stored = getSetting<VapidKeys>(VAPID_KEY);
  if (stored) return stored;
  const keys = generateVAPIDKeys();
  setSetting(VAPID_KEY, keys);
  return keys;
}

export function getPublicKey(): string {
  return getVapidKeys().publicKey;
}

/** Push services ask for a way to reach whoever runs the server. */
function getSubject(): string {
  return APP_URL.startsWith("https://") ? APP_URL : "mailto:admin@example.com";
}

export function parseSubscription(data: unknown): PushSubscription | null {
  const { endpoint, keys } = (data ?? {}) as Partial<PushSubscription>;
  if (typeof endpoint !== "string" || !endpoint.startsWith("https://")) {
    return null;
  }
  if (typeof keys?.p256dh !== "string" || typeof keys.auth !== "string") {
    return null;
  }
  return { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

export function saveSubscription({ endpoint, keys }: PushSubscription): void {
  getDb()
    .prepare(
      `INSERT INTO push_subscriptions (endpoint, p256dh, auth, created_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT (endpoint) DO UPDATE SET
         p256dh = excluded.p256dh, auth = excluded.auth`,
    )
    .run(endpoint, keys.p256dh, keys.auth, Date.now());
}

export function removeSubscription(endpoint: string): void {
  getDb()
    .prepare("DELETE FROM push_subscriptions WHERE endpoint = ?")
    .run(endpoint);
}

function readSubscriptions(): PushSubscription[] {
  return getDb()
    .prepare("SELECT endpoint, p256dh, auth FROM push_subscriptions")
    .all()
    .map((row) => ({
      endpoint: row.endpoint as string,
      keys: { p256dh: row.p256dh as string, auth: row.auth as string },
    }));
}

/**
 * Sends a message to every device, or only to `endpoint`. Devices that
 * unsubscribed are forgotten. `failed` counts the ones worth trying again.
 */
export async function sendPush(
  message: PushMessage,
  endpoint?: string,
): Promise<{ sent: number; failed: number }> {
  const subscriptions = readSubscriptions().filter(
    (subscription) => !endpoint || subscription.endpoint === endpoint,
  );
  let sent = 0;
  let failed = 0;

  await Promise.all(
    subscriptions.map(async (subscription) => {
      try {
        await sendNotification(subscription, JSON.stringify(message), {
          vapidDetails: { subject: getSubject(), ...getVapidKeys() },
          TTL: TTL_SECONDS,
          timeout: SEND_TIMEOUT_MS,
        });
        sent++;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          removeSubscription(subscription.endpoint);
          return;
        }
        failed++;
        log({
          source: "notifications",
          // Not the error itself: it holds the device's private address
          message: `Could not send a notification: ${status ?? (err as Error).message}`,
          level: "error",
        });
      }
    }),
  );
  return { sent, failed };
}
