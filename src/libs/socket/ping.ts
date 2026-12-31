import { PING, PONG, type PongMessage } from "./messages";

const PONG_TIMEOUT_MS = 4000;

/**
 * Asks the socket server for an answer. A connection can look open long after
 * it died (phone asleep, other network), so only an answer proves it works.
 * Returns null without one.
 */
export function ping(ws: WebSocket): Promise<PongMessage | null> {
  if (ws.readyState !== WebSocket.OPEN) return Promise.resolve(null);

  return new Promise((resolve) => {
    function finish(pong: PongMessage | null) {
      clearTimeout(timeoutId);
      ws.removeEventListener("message", handleMessage);
      ws.removeEventListener("close", handleClose);
      resolve(pong);
    }
    function handleMessage(event: MessageEvent) {
      try {
        const data = JSON.parse(event.data);
        if (data.type === PONG) finish(data);
      } catch {
        // Not for us
      }
    }
    const handleClose = () => finish(null);
    const timeoutId = setTimeout(() => finish(null), PONG_TIMEOUT_MS);

    ws.addEventListener("message", handleMessage);
    ws.addEventListener("close", handleClose);
    ws.send(JSON.stringify({ type: PING }));
  });
}
