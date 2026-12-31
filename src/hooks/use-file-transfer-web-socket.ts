"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useConfig } from "../providers/config-provider-client";
import { log } from "@/src/libs/logger";
import { PONG, type PongMessage } from "@/src/libs/socket/messages";
import { ping } from "@/src/libs/socket/ping";
import { useToast } from "../providers/ToastProvider";

export interface TransferStatus {
  currentFile: string;
  processedFiles: number;
  totalFiles: number;
  currentFileBytesTransferred?: number;
  currentFileSize?: number;
  totalBytesTransferred?: number;
  totalSize?: number;
}

/** "lost" once a connection failed, until the next one works. */
export type TransferConnection = "connecting" | "connected" | "lost";

const RETRY_MS = 2000;
const CONNECT_TIMEOUT_MS = 8000;
const HEARTBEAT_MS = 20_000;
/** Time to read the end of a transfer before going back to the list. */
const FINISH_DELAY_MS = 2000;

/**
 * Follows the transfers over a connection that repairs itself. A transfer
 * should only be started when `checkConnection` says the server is ready.
 */
export function useFileTransferWebSocket(
  onFilesRefreshed: () => Promise<void>,
) {
  const { socketServerUrl } = useConfig();
  const toast = useToast();
  const [connection, setConnection] =
    useState<TransferConnection>("connecting");
  const [transferStatus, setTransferStatus] = useState<TransferStatus | null>(
    null,
  );
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!socketServerUrl) {
      log({
        source: "useFileTransferWebSocket",
        message: "SOCKET_SERVER_URL is not set",
        level: "error",
      });
      return;
    }

    let retryId: ReturnType<typeof setTimeout> | undefined;
    let finishId: ReturnType<typeof setTimeout> | undefined;
    let isShowingTransfer = false;
    /** From the last answer. Undefined when the next one sets the baseline. */
    let lastFinishedAt: number | null | undefined;

    function backToList() {
      clearTimeout(finishId);
      finishId = undefined;
      isShowingTransfer = false;
      setTransferStatus(null);
      onFilesRefreshed().catch(() => {
        // Already reported by useFetch
      });
    }

    function handleMessage(message: string) {
      let data;
      try {
        data = JSON.parse(message);
      } catch {
        return;
      }
      if (data.type === PONG) return;

      if (data.totalFiles && data.processedFiles !== undefined) {
        clearTimeout(finishId);
        finishId = undefined;
        isShowingTransfer = true;
        setTransferStatus({
          currentFile: data.currentFile,
          processedFiles: data.processedFiles,
          totalFiles: data.totalFiles,
          currentFileBytesTransferred: data.currentFileBytesTransferred,
          currentFileSize: data.currentFileSize,
          totalBytesTransferred: data.totalBytesTransferred,
          totalSize: data.totalSize,
        });
      }

      if (!data.isCompleted && !data.error) return;

      // This page saw it end: only a later one counts as missed
      lastFinishedAt = undefined;
      clearTimeout(finishId);
      finishId = setTimeout(backToList, FINISH_DELAY_MS);

      if (data.error) {
        toast.error("File transfer failed");
        return;
      }
      const transferErrors: { message: string }[] = data.errors ?? [];
      if (transferErrors.length > 0) {
        const description =
          transferErrors.length === 1
            ? transferErrors[0].message
            : `${transferErrors.length} file(s) had errors. First: ${transferErrors[0].message}`;
        toast.warning("Transfer completed with errors\n" + description);
      }
    }

    /** Catches up with what happened while this page wasn't connected. */
    function catchUp(pong: PongMessage) {
      const hasMissedTransfer =
        lastFinishedAt !== undefined && pong.lastFinishedAt !== lastFinishedAt;
      lastFinishedAt = pong.lastFinishedAt;
      if (pong.isTransferring || finishId !== undefined) return;
      // Refreshing drops the edits made in the list, so only when needed
      if (isShowingTransfer || hasMissedTransfer) backToList();
    }

    async function check(ws: WebSocket) {
      const pong = await ping(ws);
      if (wsRef.current !== ws) return;
      if (!pong) return handleLost(ws);
      setConnection("connected");
      catchUp(pong);
    }

    function handleLost(ws: WebSocket) {
      if (wsRef.current !== ws) return;
      wsRef.current = null;
      ws.close();
      setConnection("lost");
      clearTimeout(retryId);
      retryId = setTimeout(connect, RETRY_MS);
    }

    function connect() {
      clearTimeout(retryId);
      const previous = wsRef.current;
      const ws = new WebSocket(socketServerUrl);
      // From here on, events of the previous connection are ignored
      wsRef.current = ws;
      previous?.close();

      ws.onopen = () => void check(ws);
      ws.onmessage = (event) => {
        if (wsRef.current === ws) handleMessage(event.data);
      };
      ws.onclose = () => handleLost(ws);
      setTimeout(() => {
        if (ws.readyState === WebSocket.CONNECTING) handleLost(ws);
      }, CONNECT_TIMEOUT_MS);
    }

    connect();

    const heartbeatId = setInterval(() => {
      const ws = wsRef.current;
      if (ws?.readyState === WebSocket.OPEN) void check(ws);
    }, HEARTBEAT_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState !== "visible") return;
      setConnection((prev) => (prev === "connected" ? "connecting" : prev));
      connect();
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      clearInterval(heartbeatId);
      clearTimeout(retryId);
      clearTimeout(finishId);
      const ws = wsRef.current;
      wsRef.current = null;
      ws?.close();
    };
  }, [onFilesRefreshed, socketServerUrl, toast]);

  /** Asks the server right now, to call before starting a transfer. */
  const checkConnection = useCallback(async () => {
    const ws = wsRef.current;
    const pong = ws && (await ping(ws));
    if (!pong) return "offline";
    return pong.isTransferring ? "busy" : "ready";
  }, []);

  return {
    connection,
    transferStatus,
    isTransferInProgress: transferStatus !== null,
    checkConnection,
  };
}
