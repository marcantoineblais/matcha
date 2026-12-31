import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { WebSocket } from "ws";

/**
 * Runs the real file and socket servers on temporary folders. The stand-in for
 * qBittorrent holds a transfer open: it is asked about each file once copied,
 * before the original is deleted.
 */
const root = mkdtempSync(join(tmpdir(), "matcha-transfer-"));
const downloads = join(root, "downloads");
const movies = join(root, "movies");
const project = resolve(import.meta.dirname, "..");
const tsx = pathToFileURL(
  join(project, "node_modules/tsx/dist/loader.mjs"),
).href;

let isHeld = false;
let heldRequests: (() => void)[] = [];
let askedCount = 0;
const qbittorrent = http.createServer((_, res) => {
  askedCount++;
  const answer = () => res.writeHead(404).end();
  if (isHeld) heldRequests.push(answer);
  else answer();
});

let socketPort: number;
let filePort: number;
let socketServer: ChildProcess;
let fileServer: ChildProcess;
let pages: WebSocket[] = [];

async function getFreePort() {
  const server = http.createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, "close");
  return port;
}

async function startServer(name: string) {
  const child = spawn(
    process.execPath,
    ["--import", tsx, join(project, "servers", `${name}.ts`)],
    {
      // Away from the project, so its .env isn't loaded
      cwd: root,
      env: {
        ...process.env,
        TSX_TSCONFIG_PATH: join(project, "tsconfig.json"),
        SOCKET_SERVER_PORT: String(socketPort),
        SOCKET_SERVER_URL: `ws://127.0.0.1:${socketPort}`,
        FILE_SERVER_PORT: String(filePort),
        QBIT_URL: `http://127.0.0.1:${(qbittorrent.address() as AddressInfo).port}`,
      },
      stdio: ["ignore", "pipe", "ignore"],
    },
  );
  await once(child.stdout!, "data");
  child.stdout!.resume();
  return child;
}

async function stopServer(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill();
  await once(child, "exit");
}

async function waitFor(isDone: () => boolean, what: string) {
  const deadline = Date.now() + 8000;
  while (!isDone()) {
    if (Date.now() > deadline) assert.fail(`Timed out waiting for ${what}`);
    await sleep(20);
  }
}

function release() {
  isHeld = false;
  heldRequests.forEach((answer) => answer());
  heldRequests = [];
}

function addDownload(title: string) {
  const path = join(downloads, `${title}.mkv`);
  writeFileSync(path, title);
  return {
    id: 1,
    path,
    name: title,
    ext: ".mkv",
    mediaInfo: { title },
    library: { name: "Movies", path: movies, type: "movie" },
  };
}

async function transfer(...files: unknown[]) {
  const response = await fetch(`http://127.0.0.1:${filePort}/process-files`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      files,
      downloadPaths: [downloads],
      videosExt: [".mkv"],
    }),
  });
  return response.status;
}

async function openPage() {
  const ws = new WebSocket(`ws://127.0.0.1:${socketPort}`);
  pages.push(ws);
  const messages: any[] = [];
  ws.on("message", (message) => messages.push(JSON.parse(message.toString())));
  await once(ws, "open");
  return {
    messages,
    async ping() {
      const count = messages.filter(({ type }) => type === "pong").length;
      ws.send(JSON.stringify({ type: "ping" }));
      const getPongs = () => messages.filter(({ type }) => type === "pong");
      await waitFor(() => getPongs().length > count, "a pong");
      return getPongs().at(-1);
    },
  };
}

const isMoved = (title: string) =>
  existsSync(join(movies, title, `${title}.mkv`)) &&
  !existsSync(join(downloads, `${title}.mkv`));

before(async () => {
  mkdirSync(downloads);
  mkdirSync(movies);
  qbittorrent.listen(0, "127.0.0.1");
  await once(qbittorrent, "listening");
});

beforeEach(async () => {
  askedCount = 0;
  [socketPort, filePort] = [await getFreePort(), await getFreePort()];
  [socketServer, fileServer] = await Promise.all([
    startServer("socket-server"),
    startServer("file-server"),
  ]);
});

afterEach(async () => {
  release();
  pages.forEach((ws) => ws.terminate());
  pages = [];
  await Promise.all([stopServer(socketServer), stopServer(fileServer)]);
});

after(() => {
  qbittorrent.close();
  qbittorrent.closeAllConnections();
  rmSync(root, { recursive: true, force: true });
});

test("moves the files and tells the page when it starts and ends", async () => {
  const page = await openPage();
  assert.deepEqual(await page.ping(), {
    type: "pong",
    isTransferring: false,
    lastFinishedAt: null,
  });

  assert.equal(await transfer(addDownload("Alien")), 200);
  await waitFor(() => page.messages.some((m) => m.isCompleted), "the end");
  assert.ok(isMoved("Alien"));

  const pong = await page.ping();
  assert.equal(pong.isTransferring, false);
  assert.equal(typeof pong.lastFinishedAt, "number");
});

test("transfers nothing when the socket server is down", async () => {
  await stopServer(socketServer);
  const file = addDownload("Brazil");
  assert.equal(await transfer(file), 500);
  assert.ok(existsSync(file.path));
  assert.ok(!existsSync(join(movies, "Brazil")));

  // And it isn't stuck: it works once the server is back
  socketServer = await startServer("socket-server");
  assert.equal(await transfer(file), 200);
  await waitFor(() => isMoved("Brazil"), "the file");
});

test("starts one transfer when asked twice at the same time", async () => {
  isHeld = true;
  const file = addDownload("Casino");
  const statuses = await Promise.all([transfer(file), transfer(file)]);
  assert.deepEqual(statuses.sort(), [200, 409]);
});

test("refuses a second transfer after losing the connection mid-copy", async () => {
  isHeld = true;
  const file = addDownload("Dune");
  assert.equal(await transfer(file), 200);
  await waitFor(() => heldRequests.length > 0, "the copy");

  await stopServer(socketServer);
  await sleep(300);
  assert.equal(await transfer(file), 409);

  // Someone opening the page after the server is back sees it running
  socketServer = await startServer("socket-server");
  const page = await openPage();
  await waitFor(() => page.messages.some((m) => m.totalFiles === 1), "status");
  assert.equal((await page.ping()).isTransferring, true);
  assert.equal(await transfer(file), 409);

  release();
  await waitFor(() => page.messages.some((m) => m.isCompleted), "the end");
  assert.ok(isMoved("Dune"));
  assert.deepEqual(readdirSync(join(movies, "Dune")), ["Dune.mkv"]);
  assert.equal(askedCount, 1);

  // The lock is released once it is over
  const next = addDownload("Eraserhead");
  const deadline = Date.now() + 5000;
  let status = await transfer(next);
  while (status === 409 && Date.now() < deadline) {
    await sleep(50);
    status = await transfer(next);
  }
  assert.equal(status, 200);
});
