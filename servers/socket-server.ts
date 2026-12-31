import "dotenv/config";
import { WebSocketServer, WebSocket } from "ws";
import {
  FILE_SERVER_HELLO,
  PING,
  PONG,
  type PongMessage,
} from "@/src/libs/socket/messages";

/** Time the file server has to reconnect before its transfer counts as lost. */
const RECONNECT_GRACE_MS = 10_000;

const port = parseInt(process.env.SOCKET_SERVER_PORT || "3001", 10);
const wss = new WebSocketServer({ port, host: "0.0.0.0" });
let fileServer: WebSocket | null = null;
/** Latest progress, null when no transfer is running. */
let lastStatus: string | null = null;
let lastFinishedAt: number | null = null;
let abortTimeout: NodeJS.Timeout | undefined;

function broadcast(message: string) {
  wss.clients.forEach((client) => {
    if (client !== fileServer) client.send(message);
  });
}

function endTransfer() {
  lastStatus = null;
  lastFinishedAt = Date.now();
}

wss.on("connection", (client) => {
  console.log("New client connected");

  if (lastStatus) client.send(lastStatus);

  client.on("message", (raw) => {
    const message = raw.toString();
    let data;
    try {
      data = JSON.parse(message);
    } catch {
      return;
    }

    if (data?.type === PING) {
      const pong: PongMessage = {
        type: PONG,
        isTransferring: lastStatus !== null,
        lastFinishedAt,
      };
      client.send(JSON.stringify(pong));
      return;
    }

    if (data?.type === FILE_SERVER_HELLO) {
      clearTimeout(abortTimeout);
      fileServer = client;
      return;
    }

    if (client !== fileServer) return;
    if (data?.isCompleted) endTransfer();
    else lastStatus = message;
    broadcast(message);
  });

  client.on("error", (error) => console.error("Client error", error));

  client.on("close", () => {
    console.log("Client has disconnected");
    if (client !== fileServer) return;
    fileServer = null;
    if (lastStatus === null) return;

    console.error("File server disconnected during a transfer");
    abortTimeout = setTimeout(() => {
      endTransfer();
      broadcast(
        JSON.stringify({
          error: "Transfer aborted: server connection lost.",
        }),
      );
    }, RECONNECT_GRACE_MS);
  });
});

wss.on("listening", () => {
  console.log(`WebSocket server listening on port ${port}`);
});
