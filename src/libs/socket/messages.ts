/** Sent by the file server, so the socket server knows who reports progress. */
export const FILE_SERVER_HELLO = "file-server";
/** Sent by the page, to know that the connection works and what is going on. */
export const PING = "ping";
export const PONG = "pong";

export type PongMessage = {
  type: typeof PONG;
  isTransferring: boolean;
  /** When the last transfer ended, to notice one that ended while away. */
  lastFinishedAt: number | null;
};
