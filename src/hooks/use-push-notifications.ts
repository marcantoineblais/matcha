"use client";

import { useCallback, useEffect, useState } from "react";
import type { NotificationsResponse } from "@/src/app/api/settings/notifications/route";
import useFetch from "@/src/hooks/use-fetch";
import { useToast } from "@/src/providers/ToastProvider";

const API_URL = "/api/settings/notifications";

export type PushState =
  | "loading"
  | "on"
  | "off"
  /** Refused in the browser: only its own settings can allow them again. */
  | "blocked"
  /** Browsers only allow notifications over HTTPS. */
  | "insecure"
  /** iPhone and iPad only allow them once the app is on the home screen. */
  | "needs-install"
  | "unsupported";

function getUnavailableState(): PushState | null {
  if (!window.isSecureContext) return "insecure";
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    const isApple =
      /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      // iPads present themselves as Macs
      (navigator.userAgent.includes("Mac") && navigator.maxTouchPoints > 1);
    return isApple ? "needs-install" : "unsupported";
  }
  if (Notification.permission === "denied") return "blocked";
  return null;
}

/** Whether a subscription was made with this server's key. */
function hasKey(subscription: PushSubscription, publicKey: string): boolean {
  const key = subscription.options.applicationServerKey;
  if (!key) return false;
  const encoded = btoa(String.fromCharCode(...new Uint8Array(key)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
  return encoded === publicKey;
}

/** Turns notifications on and off for this device. */
export default function usePushNotifications() {
  const { fetchData } = useFetch();
  const toast = useToast();
  const [state, setState] = useState<PushState>("loading");
  const [isBusy, setIsBusy] = useState(false);

  const send = useCallback(
    (method: string, body: unknown, url = API_URL) =>
      fetchData(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    [fetchData],
  );

  useEffect(() => {
    async function loadState() {
      const unavailable = getUnavailableState();
      if (unavailable) return setState(unavailable);
      try {
        const registration = await navigator.serviceWorker.getRegistration();
        const subscription = await registration?.pushManager.getSubscription();
        if (!subscription) return setState("off");

        const { data } = await fetchData<NotificationsResponse>(API_URL);
        if (!hasKey(subscription, data.publicKey)) return setState("off");
        // The server may have forgotten this device: remind it
        await send("POST", subscription);
        setState("on");
      } catch {
        setState("off");
      }
    }
    void loadState();
  }, [fetchData, send]);

  const enable = useCallback(async () => {
    setIsBusy(true);
    try {
      // First, while the browser still sees this as an answer to the tap
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "blocked" : "off");
        return;
      }
      const { data } = await fetchData<NotificationsResponse>(API_URL);
      await navigator.serviceWorker.register("/sw.js");
      const { pushManager } = await navigator.serviceWorker.ready;
      // One made with another key would make subscribing fail
      await (await pushManager.getSubscription())?.unsubscribe();
      const subscription = await pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: data.publicKey,
      });
      await send("POST", subscription);
      setState("on");
      toast.success("Notifications are on");
    } catch (err) {
      // useFetch already shows its own errors
      if (err instanceof DOMException) {
        toast.error(`Could not turn on notifications: ${err.message}`);
      }
    } finally {
      setIsBusy(false);
    }
  }, [fetchData, send, toast]);

  const disable = useCallback(async () => {
    setIsBusy(true);
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await send("DELETE", { endpoint: subscription.endpoint });
        await subscription.unsubscribe();
      }
      setState("off");
    } catch {
      /* useFetch shows error toast */
    } finally {
      setIsBusy(false);
    }
  }, [send]);

  const sendTest = useCallback(async () => {
    setIsBusy(true);
    try {
      const { pushManager } = await navigator.serviceWorker.ready;
      const subscription = await pushManager.getSubscription();
      await send(
        "POST",
        { endpoint: subscription?.endpoint },
        `${API_URL}/test`,
      );
      toast.success("Test sent");
    } catch {
      /* useFetch shows error toast */
    } finally {
      setIsBusy(false);
    }
  }, [send, toast]);

  return { state, isBusy, enable, disable, sendTest };
}
