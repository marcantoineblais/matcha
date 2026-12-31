import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const source = readFileSync(
  process.env.SW_PATH ?? join(import.meta.dirname, "../public/sw.js"),
  "utf8",
);
const URL_TO_OPEN = "https://matcha.test/trackers?show=a";

type Page = { visibilityState: "visible" | "hidden"; canNavigate?: boolean };

/**
 * Taps a notification with these pages open. Like browsers do, only one
 * window can be focused or opened, and only a visible page can be relied on:
 * focusing a hidden one doesn't bring the installed app to the screen.
 */
async function tap(pages: Page[]) {
  let hasInteracted = false;
  const shown: string[] = [];
  function interact(what: string) {
    if (hasInteracted) throw new Error("Not allowed to use a window");
    hasInteracted = true;
    shown.push(what);
  }
  const clients = pages.map(({ visibilityState, canNavigate = true }) => {
    const client = {
      visibilityState,
      focus: async () => (interact(`focus ${visibilityState}`), client),
      navigate: async (url: string) => {
        if (!canNavigate) throw new TypeError("This page is not controlled");
        shown.push(`navigate ${url}`);
        return client;
      },
    };
    return client;
  });

  const handlers: Record<string, (event: unknown) => void> = {};
  runInNewContext(source, {
    URL,
    self: {
      location: { origin: "https://matcha.test" },
      addEventListener: (type: string, handler: () => void) =>
        (handlers[type] = handler),
      clients: {
        matchAll: async () => clients,
        openWindow: async (url: string) => interact(`open ${url}`),
      },
    },
  });

  let work: Promise<unknown> | undefined;
  handlers.notificationclick({
    notification: { close() {}, data: { url: "/trackers?show=a" } },
    waitUntil: (promise: Promise<unknown>) => (work = promise),
  });
  await work;
  return shown;
}

test("opens the app when it is closed", async () => {
  assert.deepEqual(await tap([]), [`open ${URL_TO_OPEN}`]);
});

test("opens the app when only a page in the background is left", async () => {
  assert.deepEqual(await tap([{ visibilityState: "hidden" }]), [
    `open ${URL_TO_OPEN}`,
  ]);
});

test("uses the page that is on screen", async () => {
  assert.deepEqual(
    await tap([{ visibilityState: "hidden" }, { visibilityState: "visible" }]),
    [`navigate ${URL_TO_OPEN}`, "focus visible"],
  );
});

test("opens the app when the page on screen can't be used", async () => {
  assert.deepEqual(
    await tap([{ visibilityState: "visible", canNavigate: false }]),
    [`open ${URL_TO_OPEN}`],
  );
});
