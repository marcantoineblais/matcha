import {
  markNotified,
  readAlerts,
  readUnnotifiedAlerts,
} from "@/src/libs/trackers/alerts";
import { formatEpisodeRange } from "@/src/libs/trackers/library-utils";
import type { TrackerAlert } from "@/src/types/TrackerAlert";
import { sendPush, type PushMessage } from "./push";

function buildMessage(alerts: TrackerAlert[], badgeCount: number): PushMessage {
  if (alerts.length === 1) {
    const [alert] = alerts;
    return {
      title: alert.title,
      body: `${formatEpisodeRange(alert)} may be available`,
      url: `/trackers?show=${encodeURIComponent(alert.trackerId)}`,
      tag: `episode-${alert.trackerId}`,
      badgeCount,
    };
  }
  const episodeCount = alerts.reduce(
    (count, { episode, lastEpisode }) => count + lastEpisode - episode + 1,
    0,
  );
  return {
    title: `${episodeCount} new episodes may be available`,
    body: alerts
      .map((alert) => `${alert.title} ${formatEpisodeRange(alert)}`)
      .join("\n"),
    url: "/trackers",
    tag: "episodes",
    badgeCount,
  };
}

/**
 * Sends one notification for the shows with new episodes. A show is announced
 * again only once its waiting episodes were dealt with, unless no device could
 * be reached. Until then, new ones just add to what is waiting.
 */
export async function notifyNewEpisodes(): Promise<void> {
  const newAlerts = await readUnnotifiedAlerts();
  if (newAlerts.length === 0) return;

  const waitingCount = (await readAlerts()).length;
  const { sent, failed } = await sendPush(
    buildMessage(newAlerts, waitingCount),
  );
  if (sent > 0 || failed === 0) markNotified(newAlerts);
}
