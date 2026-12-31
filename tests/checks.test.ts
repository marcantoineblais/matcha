import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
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
let failingSearch: string | null = null;
const jackett = http.createServer((req, res) => {
  const search = new URL(req.url!, "http://localhost").searchParams.get("q")!;
  searches.push(search);
  if (search === failingSearch) return void res.writeHead(500).end();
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
  failingSearch = null;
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

test("finds the next episode", async () => {
  await checker.runChecks(0);
  assert.deepEqual(searches, ["Severance S02E05"]);
  assert.deepEqual(await alerts.readAlerts(), []);

  releases = ["Severance.S02E04.1080p", "Severance.S02E05.1080p"];
  await checker.runChecks(0);
  const [alert] = await alerts.readAlerts();
  assert.equal(alert.episode, 5);
  assert.equal(alert.lastEpisode, 5);
  assert.equal(alert.foundTitle, "Severance.S02E05.1080p");
});

test("finds every episode released at once, up to the first missing one", async () => {
  releases = ["05", "06", "07", "09"].map((e) => `Severance.S02E${e}.1080p`);
  await checker.runChecks(0);
  assert.deepEqual(
    searches.map((search) => search.slice(-3)),
    ["E05", "E06", "E07", "E08"],
  );
  const found = await alerts.readAlerts();
  assert.equal(found.length, 1);
  assert.deepEqual([found[0].episode, found[0].lastEpisode], [5, 7]);
});

test("adds later episodes without announcing the show again", async () => {
  releases = ["Severance.S02E05.1080p"];
  await checker.runChecks(0);
  assert.equal((await alerts.readUnnotifiedAlerts()).length, 0);

  releases.push("Severance.S02E06.1080p");
  await checker.runChecks(0);
  // Goes on after what is already waiting
  assert.deepEqual(searches.slice(2), ["Severance S02E06", "Severance S02E07"]);
  assert.equal((await alerts.readAlerts())[0].lastEpisode, 6);
  assert.equal((await alerts.readUnnotifiedAlerts()).length, 0);
});

test("keeps what was found when a later search fails", async () => {
  releases = ["Severance.S02E05.1080p"];
  failingSearch = "Severance S02E06";
  await checker.runChecks(0);
  assert.equal((await alerts.readAlerts())[0].lastEpisode, 5);
  assert.equal(alerts.readFailures().length, 1);

  failingSearch = null;
  await checker.runChecks(0);
  assert.equal(alerts.readFailures().length, 0);
});

test("clears the alert as the episodes reach the library", async () => {
  releases = ["Severance.S02E05.1080p", "Severance.S02E06.1080p"];
  await checker.runChecks(0);
  addEpisode("05");
  const [alert] = await alerts.readAlerts();
  assert.deepEqual([alert.episode, alert.lastEpisode], [6, 6]);
  assert.equal((await alerts.readUnnotifiedAlerts()).length, 0);

  addEpisode("06");
  assert.deepEqual(await alerts.readAlerts(), []);
  await checker.runChecks(0);
  assert.equal(searches.at(-1), "Severance S02E07");
});

test("dismissing waits for the following episode", async () => {
  releases = ["05", "06", "07"].map((e) => `Severance.S02E${e}.1080p`);
  await checker.runChecks(0);
  const dismiss = (episode: number, lastEpisode: number) =>
    alerts.dismissAlert("severance", { season: 2, episode, lastEpisode });
  assert.equal(dismiss(4, 4), false);

  // Only the first one, as a download does
  assert.equal(dismiss(5, 5), true);
  const [alert] = await alerts.readAlerts();
  assert.deepEqual([alert.episode, alert.lastEpisode], [6, 7]);
  assert.equal((await alerts.readUnnotifiedAlerts()).length, 0);

  assert.equal(dismiss(6, 7), true);
  assert.deepEqual(await alerts.readAlerts(), []);
  await checker.runChecks(0);
  assert.equal(searches.at(-1), "Severance S02E08");

  // Once dealt with, a new episode is announced again
  releases.push("Severance.S02E08.1080p");
  db.getDb().exec(
    "INSERT INTO push_subscriptions VALUES ('https://127.0.0.1:1/', 'x', 'x', 0)",
  );
  await checker.runChecks(0);
  assert.equal((await alerts.readUnnotifiedAlerts()).length, 1);
});

test("upgrades a database with an episode already waiting", async () => {
  const { migrate } = await import("@/src/libs/db/migrations");
  const old = new DatabaseSync(":memory:");
  migrate(old);
  old.exec(`
    ALTER TABLE tracker_checks DROP COLUMN last_found_episode;
    PRAGMA user_version = 1;
    INSERT INTO trackers (id, title, season, min_episode, library)
      VALUES ('a', 'A', 1, 1, 'Shows'), ('b', 'B', 1, 1, 'Shows');
    INSERT INTO tracker_checks (tracker_id, season, episode, found_title, found_at)
      VALUES ('a', 1, 3, 'A.S01E03', 1), ('b', 1, 2, NULL, NULL);
  `);
  migrate(old);
  assert.deepEqual(
    old
      .prepare("SELECT last_found_episode AS e FROM tracker_checks")
      .all()
      .map(({ e }) => e),
    [3, null],
  );
  old.close();
});

test("editing a tracker starts over, saving it unchanged doesn't", async () => {
  releases = ["Severance.S02E05.1080p"];
  await checker.runChecks(0);
  storage.updateShow("severance", getShow());
  assert.equal((await alerts.readAlerts()).length, 1);
  storage.updateShow("severance", { ...getShow(), additionalQuery: "1080p" });
  assert.equal((await alerts.readAlerts()).length, 0);
  storage.updateShow("severance", { ...getShow(), additionalQuery: "" });
});

test("a library that disappears doesn't restart from the first episode", async () => {
  await checker.runChecks(0);
  rmSync(join(showsPath, "Severance"), { recursive: true });
  assert.equal((await alerts.syncCheck(getShow())).episode, 5);

  rmSync(showsPath, { recursive: true });
  await checker.runChecks(0);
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
