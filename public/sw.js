/* Matcha's service worker: shows notifications, nothing else. It doesn't
   cache anything, so the app always loads from the server. */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);

function getWindows() {
  return self.clients.matchAll({ type: "window", includeUncontrolled: true });
}

// The message is a PushMessage (src/libs/notifications/push.ts)
self.addEventListener("push", (event) => {
  const message = event.data?.json() ?? {};

  async function show() {
    await self.registration.showNotification(message.title ?? "Matcha", {
      body: message.body,
      tag: message.tag,
      // Alert again when it replaces one that is still on screen
      renotify: Boolean(message.tag),
      icon: "/icon-192.png",
      data: { url: message.url ?? "/trackers" },
    });
    if (message.badgeCount !== undefined) {
      await self.navigator.setAppBadge?.(message.badgeCount).catch(() => {});
    }
    // Pages that are open update their count right away
    for (const client of await getWindows()) {
      client.postMessage({ type: "alerts-changed" });
    }
  }

  event.waitUntil(show());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data.url, self.location.origin).href;

  // Browsers allow a single focus() or openWindow() per tap. A window that isn't
  // on screen may be an old browser tab, or one the phone has suspended: only
  // openWindow() brings the installed app back from there.
  async function open() {
    const visible = (await getWindows()).find(
      (client) => client.visibilityState === "visible",
    );
    const client = await visible?.navigate(url).catch(() => null);
    return client ? client.focus() : self.clients.openWindow(url);
  }

  event.waitUntil(open());
});
