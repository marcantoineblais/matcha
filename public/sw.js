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

  async function open() {
    const [client] = await getWindows();
    if (!client) return self.clients.openWindow(url);
    await client.focus();
    return client.navigate(url).catch(() => self.clients.openWindow(url));
  }

  event.waitUntil(open());
});
