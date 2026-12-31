import { setTimeout as sleep } from "node:timers/promises";
import { WebSocket } from "ws";
import { FILE_SERVER_HELLO } from "./messages";

const CONNECT_TIMEOUT_MS = 5000;
const RETRY_MS = 1000;
/** How long to wait for the connection to report the end of a transfer. */
const CLOSE_TIMEOUT_MS = 10_000;

export type ProgressReporter = {
  send: (message: string) => void;
  close: () => Promise<void>;
};

/**
 * Connects the file server to the socket server for one transfer. Rejects when
 * the first connection fails. After that it reconnects by itself, and sends the
 * latest progress again, since the copy goes on without it.
 */
export async function connectProgressReporter(
  url: string,
): Promise<ProgressReporter> {
  let socket: WebSocket | null = null;
  let lastMessage: string | null = null;
  let isClosed = false;

  function connect() {
    return new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(url, { handshakeTimeout: CONNECT_TIMEOUT_MS });
      ws.on("open", () => {
        if (isClosed) return ws.close();
        socket = ws;
        ws.send(JSON.stringify({ type: FILE_SERVER_HELLO }));
        if (lastMessage !== null) ws.send(lastMessage);
        resolve();
      });
      ws.on("error", reject);
      ws.on("close", () => {
        reject(new Error("The websocket connection was closed"));
        if (socket !== ws) return;
        socket = null;
        if (!isClosed) void reconnect();
      });
    });
  }

  async function reconnect() {
    console.error("WebSocket connection lost during a transfer, reconnecting");
    while (!isClosed) {
      await sleep(RETRY_MS);
      try {
        return await connect();
      } catch {
        // Try again
      }
    }
  }

  await connect();

  return {
    send(message) {
      lastMessage = message;
      if (socket?.readyState === WebSocket.OPEN) socket.send(message);
    },
    async close() {
      const deadline = Date.now() + CLOSE_TIMEOUT_MS;
      while (!socket && Date.now() < deadline) await sleep(100);
      isClosed = true;
      socket?.close();
    },
  };
}
