import fs from "fs/promises";
import path from "path";
import type { ProgressReporter } from "@/src/libs/socket/progressReporter";
import { formatNumber } from "@/src/libs/files/formatNumber";
import { createFilename } from "@/src/libs/files/createFilename";
import { removeTorrentsForFile } from "@/src/libs/qbit/removeTorrents";
import { cleanupTransferredFolders } from "@/src/libs/files/cleanupFolders";
import {
  sendProgress,
  sendTransferStarted,
  sendTransferCompleted,
} from "@/src/libs/socket/transferProgress";
import type { FileProgress } from "@/src/libs/socket/transferProgress";
import type { MediaFile } from "@/src/types/MediaFile";

const PROGRESS_POLL_MS = 500;

/** Sent with each job: the file server has no access to the settings. */
export type TransferConfig = {
  downloadPaths: string[];
  videosExt: string[];
};

export interface TransferError {
  file: MediaFile;
  message: string;
}

// --- File transfer ---
async function copyFileWithProgress({
  file,
  updatedPath,
  errors,
  reporter,
  progress,
  downloadPaths,
}: {
  file: MediaFile;
  updatedPath: string;
  errors: TransferError[];
  reporter: ProgressReporter;
  progress: FileProgress;
  downloadPaths: string[];
}): Promise<void> {
  try {
    const destDir = path.dirname(updatedPath);
    try {
      await fs.access(destDir);
    } catch {
      await fs.mkdir(destDir, { recursive: true });
    }

    const stat = await fs.stat(file.path);
    const fileSize = stat.size;

    sendProgress({
      reporter,
      payload: {
        ...progress,
        currentFileBytesTransferred: 0,
        currentFileSize: fileSize,
        errors,
      },
    });

    // Use fs.copyFile which delegates to the OS native copy
    // (CopyFileW on Windows, copy_file_range on Linux). This avoids the
    // userspace read→write streaming loop that saturates SMB.
    //
    // Progress contract: `totalBytesTransferred` only counts files that are
    // already done; the client adds `currentFileBytesTransferred` on top.
    let isCopying = true;
    const progressInterval = setInterval(async () => {
      try {
        const destStat = await fs.stat(updatedPath);
        // A stat started before the copy finished can resolve after it:
        // don't send that stale (smaller) value after the final update.
        if (!isCopying) return;
        sendProgress({
          reporter,
          payload: {
            ...progress,
            currentFileBytesTransferred: Math.min(destStat.size, fileSize),
            currentFileSize: fileSize,
            errors,
          },
        });
      } catch {
        // dest file may not exist yet — ignore
      }
    }, PROGRESS_POLL_MS);

    try {
      await fs.copyFile(file.path, updatedPath);
    } finally {
      isCopying = false;
      clearInterval(progressInterval);
    }

    await removeTorrentsForFile(file.path, downloadPaths);
    await fs.unlink(file.path);

    sendProgress({
      reporter,
      payload: {
        ...progress,
        currentFileBytesTransferred: fileSize,
        currentFileSize: fileSize,
        errors,
      },
    });
  } catch (error: unknown) {
    let message = "Unknown error";
    if (error instanceof Error) {
      message = error.message;
    }
    errors.push({ file, message });
  }
}

// --- Main job ---

function buildDestinationPath(file: MediaFile): string | null {
  const filename = createFilename(file.mediaInfo);
  const basepath = file.library?.path;
  const type = file.library?.type;
  const season = file.mediaInfo?.season;
  const year = file.mediaInfo?.year;
  let folderName = file.mediaInfo?.title;
  if (year && folderName) folderName = `${folderName} (${year})`;

  if (!filename || !basepath) return null;

  if (type === undefined || type === null) {
    return path.join(basepath, filename + file.ext);
  }

  if (!folderName) return null;

  if (type === "show") {
    return path.join(
      basepath,
      folderName,
      // Season 0 (and unknown seasons) go in "Specials", which Mochi reads as season 0
      season ? `Season ${formatNumber(season)}` : "Specials",
      filename + file.ext,
    );
  }

  return path.join(basepath, folderName, filename + file.ext);
}

export async function processFilesJob(
  files: MediaFile[],
  reporter: ProgressReporter,
  { downloadPaths, videosExt }: TransferConfig,
): Promise<void> {
  const errors: TransferError[] = [];
  const filesToProcess: {
    file: MediaFile;
    updatedPath: string;
    filename: string;
    fileSize: number;
  }[] = [];
  let totalSize = 0;

  for (const file of files) {
    const updatedPath = buildDestinationPath(file);
    const filename = createFilename(file.mediaInfo);

    if (!updatedPath || !filename) {
      errors.push({
        file,
        message: !updatedPath
          ? "Could not determine destination path (check library and title)"
          : "Could not build filename",
      });
      continue;
    }

    try {
      const stat = await fs.stat(file.path);
      totalSize += stat.size;
      filesToProcess.push({ file, updatedPath, filename, fileSize: stat.size });
    } catch (err) {
      errors.push({
        file,
        message:
          err instanceof Error ? err.message : "File not found or inaccessible",
      });
    }
  }

  sendTransferStarted({
    reporter,
    totalFiles: filesToProcess.length,
    totalSize,
    errors,
  });

  const transferredFolders = new Set<string>();
  let totalBytesTransferred = 0;

  for (let i = 0; i < filesToProcess.length; i++) {
    const { file, updatedPath, filename, fileSize } = filesToProcess[i];

    const errorCountBefore = errors.length;
    await copyFileWithProgress({
      file,
      updatedPath,
      errors,
      reporter,
      progress: {
        currentFile: filename,
        processedFiles: i,
        totalFiles: filesToProcess.length,
        totalBytesTransferred,
        totalSize,
      },
      downloadPaths,
    });

    const transferSucceeded = errors.length === errorCountBefore;
    if (transferSucceeded) {
      transferredFolders.add(path.dirname(file.path));
    }

    totalBytesTransferred += fileSize;
  }

  await cleanupTransferredFolders({
    transferredFolders,
    videosExt,
    downloadRoots: downloadPaths,
  });

  sendTransferCompleted({
    reporter,
    totalFiles: filesToProcess.length,
    totalSize,
    errors,
  });
}
