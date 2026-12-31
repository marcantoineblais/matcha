"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import type { TrackerAlertsResponse } from "@/src/app/api/trackers/alerts/route";
import useFetch from "@/src/hooks/use-fetch";
import type {
  TrackerAlert,
  TrackerAlertsStatus,
} from "@/src/types/TrackerAlert";

const REFRESH_MS = 60_000;
/** While a check runs, to show what it finds as it goes. */
const CHECKING_REFRESH_MS = 3000;
const SIGNED_OUT_PATHS = ["/login", "/setup"];

const EMPTY_STATUS: TrackerAlertsStatus = {
  alerts: [],
  isChecking: false,
  lastCheckedAt: null,
  failures: [],
};

type TrackerAlertsContextValue = TrackerAlertsStatus & {
  refresh: () => Promise<void>;
  checkNow: () => Promise<void>;
  /** Returns whether it worked. */
  dismiss: (alert: TrackerAlert) => Promise<boolean>;
};

const TrackerAlertsContext = createContext<TrackerAlertsContextValue | null>(
  null,
);

/** Episodes waiting for the user, kept up to date while the app is open. */
export default function TrackerAlertsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { fetchData } = useFetch();
  const isSignedIn = !SIGNED_OUT_PATHS.includes(usePathname());
  const [status, setStatus] = useState(EMPTY_STATUS);
  const { alerts, isChecking } = status;

  // Plain fetch: useFetch logs every response, too much for polling
  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/trackers/alerts");
      if (!response.ok) return;
      const data: TrackerAlertsResponse = await response.json();
      setStatus({
        alerts: data.alerts,
        isChecking: data.isChecking,
        lastCheckedAt: data.lastCheckedAt,
        failures: data.failures,
      });
    } catch {
      // Offline: keep the last count and try again later
    }
  }, []);

  useEffect(() => {
    if (!isSignedIn) return;
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    refreshIfVisible();
    const id = setInterval(
      refreshIfVisible,
      isChecking ? CHECKING_REFRESH_MS : REFRESH_MS,
    );
    document.addEventListener("visibilitychange", refreshIfVisible);
    // Sent by the service worker when a notification arrives
    const serviceWorker = navigator.serviceWorker as
      ServiceWorkerContainer | undefined;
    serviceWorker?.addEventListener("message", refresh);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", refreshIfVisible);
      serviceWorker?.removeEventListener("message", refresh);
    };
  }, [isSignedIn, isChecking, refresh]);

  // The number on the installed app's icon, where the phone supports it
  const hasLoaded = status !== EMPTY_STATUS;
  useEffect(() => {
    if (!hasLoaded) return;
    navigator.setAppBadge?.(alerts.length).catch(() => {});
  }, [hasLoaded, alerts.length]);

  const checkNow = useCallback(async () => {
    try {
      await fetchData("/api/trackers/alerts/check", { method: "POST" });
      await refresh();
    } catch {
      /* useFetch shows error toast */
    }
  }, [fetchData, refresh]);

  const dismiss = useCallback(
    async ({ trackerId, season, episode, lastEpisode }: TrackerAlert) => {
      try {
        await fetchData(
          `/api/trackers/${trackerId}/alert?season=${season}&episode=${episode}&lastEpisode=${lastEpisode}`,
          { method: "DELETE" },
        );
        await refresh();
        return true;
      } catch {
        /* useFetch shows error toast */
        return false;
      }
    },
    [fetchData, refresh],
  );

  const value = useMemo(
    () => ({ ...status, refresh, checkNow, dismiss }),
    [status, refresh, checkNow, dismiss],
  );

  return (
    <TrackerAlertsContext.Provider value={value}>
      {children}
    </TrackerAlertsContext.Provider>
  );
}

export function useTrackerAlerts() {
  const context = useContext(TrackerAlertsContext);
  if (context === null) {
    throw new Error(
      "useTrackerAlerts must be used within a TrackerAlertsProvider",
    );
  }
  return context;
}
