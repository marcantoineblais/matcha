import type { ProgressReporter } from "./progressReporter";
import type { TransferError } from "@/src/libs/files/processFiles";

export interface ProgressPayload {
  currentFile: string;
  processedFiles: number;
  totalFiles: number;
  /** Bytes copied so far for the file in progress. */
  currentFileBytesTransferred?: number;
  currentFileSize?: number;
  /** Bytes of the files already completed (excludes the current file). */
  totalBytesTransferred: number;
  totalSize: number;
  errors: TransferError[];
  isCompleted?: boolean;
}

export interface FileProgress {
  processedFiles: number;
  totalFiles: number;
  currentFile: string;
  totalBytesTransferred: number;
  totalSize: number;
}

export function sendProgress({
  reporter,
  payload,
}: {
  reporter: ProgressReporter;
  payload: ProgressPayload;
}): void {
  try {
    reporter.send(JSON.stringify(payload));
  } catch {}
}

export function sendTransferStarted({
  reporter,
  totalFiles,
  totalSize,
  errors,
}: {
  reporter: ProgressReporter;
  totalFiles: number;
  totalSize: number;
  errors: TransferError[];
}): void {
  try {
    reporter.send(
      JSON.stringify({
        currentFile: "Process started",
        processedFiles: 0,
        totalFiles,
        totalBytesTransferred: 0,
        totalSize,
        errors,
      }),
    );
  } catch {}
}

export function sendTransferCompleted({
  reporter,
  totalFiles,
  totalSize,
  errors,
}: {
  reporter: ProgressReporter;
  totalFiles: number;
  totalSize: number;
  errors: TransferError[];
}): void {
  try {
    reporter.send(
      JSON.stringify({
        currentFile: "Files transfer completed",
        processedFiles: totalFiles,
        totalFiles,
        currentFileBytesTransferred: 0,
        totalBytesTransferred: totalSize,
        totalSize,
        isCompleted: true,
        errors,
      }),
    );
  } catch {}
}
