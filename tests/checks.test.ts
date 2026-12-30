import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import type * as Alerts from "@/src/libs/trackers/alerts";
import type * as Checker from "@/src/libs/trackers/checker";
import type * as Db from "@/src/libs/db";
import type * as Settings from "@/src/libs/settings/storage";
import type * as Storage from "@/src/libs/trackers/storage";

/**
 * Runs the real import, checks and alerts against a temporary database, a
 * temporary library and a stand-in for Jackett.
 */
const root = mkdtempSync(join(tmpdir(), "matcha-test-"));
const showsPath = join(root, "shows");
const seasonPath = join(showsPath, "Severance", "Season 02");
const originalCwd = process.cwd();

let releases: string[] = [];
let searches: string[] = [];
const jackett = http.createServer((req, res) => {
  searches.push(new URL(req.url!, "http://localhost").searchParams.get("q")!);
  const items = releases.map((title) => `<item><title>${title}</title></item>`);
  res.end(`<rss><channel>${items.join("")}</channel></rss>`);
});

let alerts: typeof Alerts;
let checker: typeof Checker;
let db: typeof Db;
let settings: typeof Settings;
let storage: typeof Storage;

function addEpisode(episode: string) {
  mkdirSync(seasonPath, { recursive: true });
  writeFileSync(join(seasonPath, `Severance - S02E${episode}.mkv`), "");
}

const getShow = () => storage.readShowById("severance")!;

before(async () => {
  await new Promise<void>((resolve) => jackett.listen(0, "127.0.0.1", resolve));
  const { port } = jackett.address() as AddressInfo;

  mkdirSync(showsPath);
  writeFileSync(
    join(root, "config.json"),
    JSON.stringify({
      download_paths: [join(root, "downloads")],
      libraries: [
        { name: "Shows", path: showsPath, type: "show" },
        { name: "Books", path: join(root, "books") },
      ],
      videos_ext: [".mkv"],
    }),
  );
  writeFileSync(
    join(root, "shows.json"),
    JSON.stringify([
      {
        id: "severance",
        title: "Severance",
        season: 2,
        minEpisode: 1,
        library: "Shows",
      },
    ]),
  );
  writeFileSync(
    join(root, "credentials.json"),
    JSON.stringify({ username: "someone", passwordHash: "hash" }),
  );

  // config.json is read from the working directory
  process.chdir(root);
  Object.assign(process.env, {
    DATABASE_PATH: join(root, "db", "matcha.db"),
    SHOWS_DATA_PATH: join(root, "shows.json"),
    AUTH_DATA_PATH: join(root, "credentials.json"),
    JACKETT_URL: `http://127.0.0.1:${port}`,
    JACKETT_API_KEY: "test",
  });
  for (const name of ["DOWNLOAD_PATHS", "LIBRARIES_JSON", "VIDEOS_EXT"]) {
    delete process.env[name];
  }
  // After the environment is set: src/config.ts reads it when it loads
  db = await import("@/src/libs/db");
  settings = await import("@/src/libs/settings/storage");
  storage = await import("@/src/libs/trackers/storage");
  alerts = await import("@/src/libs/trackers/alerts");
  checker = await import("@/src/libs/trackers/checker");
});

after(() => {
  jackett.close();
  db.getDb().close();
  process.chdir(originalCwd);
  rmSync(root, { recursive: true, force: true });
});

beforeEach(() => {
  releases = [];
  searches = [];
  rmSync(join(showsPath, "Severance"), { recursive: true, force: true });
  addEpisode("04");
  db.getDb().exec("DELETE FROM tracker_checks; DELETE FROM push_subscriptions");
});

test("imports the JSON files once", () => {
  assert.deepEqual(
    settings.readLibraries().map(({ name, type }) => [name, type]),
    [
      ["Shows", "show"],
      ["Books", null],
    ],
  );
  assert.deepEqual(settings.readSettings().videosExt, [".mkv"]);
  assert.equal(getShow().title, "Severance");
  assert.equal(
    db.getDb().prepare("SELECT username FROM users").get()?.username,
    "someone",
  );
});

test("finds the next episode, and stops searching once it is found", async () => {
  await checker.runChecks();
  assert.deepEqual(searches, ["Severance S02E05"]);
  assert.deepEqual(await alerts.readAlerts(), []);

  releases = ["Severance.S02E04.1080p", "Severance.S02E05.1080p"];
  await checker.runChecks();
  const [alert] = await alerts.readAlerts();
  assert.equal(alert.episode, 5);
  assert.equal(alert.foundTitle, "Severance.S02E05.1080p");

  await checker.runChecks();
  assert.equal(searches.length, 2);
});

test("announces an episode only once", async () => {
  releases = ["Severance.S02E05.1080p"];
  await checker.runChecks();
  assert.equal((await alerts.readAlerts()).length, 1);
  assert.equal((await alerts.readUnnotifiedAlerts()).length, 0);
});

test("clears the alert when the episode reaches the library", async () => {
  releases = ["Severance.S02E05.1080p"];
  await checker.runChecks();
  addEpisode("05");
  assert.deepEqual(await alerts.readAlerts(), []);
  await checker.runChecks();
  assert.equal(searches.at(-1), "Severance S02E06");
});

test("dismissing waits for the following episode", async () => {
  releases = ["Severance.S02E05.1080p"];
  await checker.runChecks();
  assert.equal(
    alerts.dismissAlert("severance", { season: 2, episode: 4 }),
    false,
  );
  assert.equal(
    alerts.dismissAlert("severance", { season: 2, episode: 5 }),
    true,
  );
  assert.deepEqual(await alerts.readAlerts(), []);
  await checker.runChecks();
  assert.equal(searches.at(-1), "Severance S02E06");
});

test("editing a tracker starts over, saving it unchanged doesn't", async () => {
  releases = ["Severance.S02E05.1080p"];
  await checker.runChecks();
  storage.updateShow("severance", getShow());
  assert.equal((await alerts.readAlerts()).length, 1);
  storage.updateShow("severance", { ...getShow(), additionalQuery: "1080p" });
  assert.equal((await alerts.readAlerts()).length, 0);
  storage.updateShow("severance", { ...getShow(), additionalQuery: "" });
});

test("a library that disappears doesn't restart from the first episode", async () => {
  await checker.runChecks();
  rmSync(join(showsPath, "Severance"), { recursive: true });
  assert.equal((await alerts.syncCheck(getShow())).episode, 5);

  rmSync(showsPath, { recursive: true });
  await checker.runChecks();
  assert.equal(alerts.readFailures().length, 1);
  assert.equal(searches.length, 1);
});

test("settings: renaming a library follows, breaking a tracker is refused", () => {
  const current = settings.readSettings();
  const [shows, books] = current.libraries;

  assert.ok(
    settings.saveSettings({ ...current, libraries: [books] }).libraries,
  );
  assert.ok(
    settings.saveSettings({
      ...current,
      libraries: [{ ...shows, type: "movie" }, books],
    })["libraries.0.type"],
  );
  assert.equal(settings.readLibraries().length, 2);

  const renamed = { ...current, libraries: [{ ...shows, name: "TV" }, books] };
  assert.deepEqual(settings.saveSettings(renamed), {});
  assert.equal(getShow().library, "TV");
  assert.equal(settings.readLibraries()[0].id, shows.id);
});
