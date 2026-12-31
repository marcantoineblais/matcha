import "dotenv/config";
import http from "http";
import express from "express";
import { processFilesJob } from "@/src/libs/files/processFiles";
import {
  connectProgressReporter,
  type ProgressReporter,
} from "@/src/libs/socket/progressReporter";

const app = express();
app.use(express.json({ limit: "50mb" }));

let isTransferActive = false;

app.post(
  "/process-files",
  async (req: express.Request, res: express.Response) => {
    if (isTransferActive) {
      return res
        .status(409)
        .json({ error: "A file transfer is already in progress" });
    }

    const { files, downloadPaths, videosExt } = req.body;
    if (!Array.isArray(files)) {
      return res.status(400).json({ error: "Invalid files array" });
    }
    if (!Array.isArray(downloadPaths) || !Array.isArray(videosExt)) {
      return res.status(400).json({ error: "Invalid transfer settings" });
    }

    // Held until the job is over, whatever happens to the connection: a second
    // transfer must never start while files are still being copied.
    isTransferActive = true;
    const socketUrl = process.env.SOCKET_SERVER_URL || "ws://localhost:3001";
    let reporter: ProgressReporter;
    try {
      reporter = await connectProgressReporter(socketUrl.replace(/\/$/, ""));
    } catch (error) {
      console.error("WebSocket connection failed", error);
      isTransferActive = false;
      return res.status(500).json({
        error: "The websocket connection could not be established.",
      });
    }

    // The transfer runs in the background so the HTTP response is not blocked.
    res.json({ ok: true });
    try {
      await processFilesJob(files, reporter, { downloadPaths, videosExt });
    } catch (error) {
      console.error("Error during file transfer", error);
    } finally {
      await reporter.close();
      isTransferActive = false;
    }
  },
);

const port = parseInt(process.env.FILE_SERVER_PORT || "3002", 10);
const server = http.createServer(app);
server.listen(port, () => {
  console.log(
    `File server listening on port ${port} (FILE_SERVER_URL=${process.env.FILE_SERVER_URL || "not set"})`,
  );
});
