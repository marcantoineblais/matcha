import {
  markNotified,
  readAlerts,
  readUnnotifiedAlerts,
} from "@/src/libs/trackers/alerts";
import { formatEpisode } from "@/src/libs/trackers/library-utils";
import type { TrackerAlert } from "@/src/types/TrackerAlert";
import { sendPush, type PushMessage } from "./push";

function buildMessage(alerts: TrackerAlert[], badgeCount: number): PushMessage {
  if (alerts.length === 1) {
    const [{ trackerId, title, season, episode }] = alerts;
    return {
      title,
      body: `${formatEpisode(season, episode)} may be available`,
      url: `/trackers?show=${encodeURIComponent(trackerId)}`,
      tag: `episode-${trackerId}`,
      badgeCount,
    };
  }
  return {
    title: `${alerts.length} new episodes may be available`,
    body: alerts
      .map(
        ({ title, season, episode }) =>
          `${title} ${formatEpisode(season, episode)}`,
      )
      .join("\n"),
    url: "/trackers",
    tag: "episodes",
    badgeCount,
  };
}

/**
 * Sends one notification for the episodes found since the last one. Each
 * episode is only ever announced once, unless no device could be reached.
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
