import { CHECK_INTERVAL_OPTIONS } from "@/src/config";
import type { AppSettings } from "@/src/types/AppSettings";

// "/mnt/media", "E:/Anime" or "\\server\share"
const ABSOLUTE_PATH_RE = /^(\/|[a-z]:[\\/]|\\\\)/i;

function validatePath(path: unknown): string | null {
  if (typeof path !== "string" || !path.trim()) return "Folder is required";
  if (!ABSOLUTE_PATH_RE.test(path.trim())) {
    return "Use a full path, like /mnt/media/shows";
  }
  return null;
}

/** "mkv, .mp4" → [".mkv", ".mp4"] */
export function parseExtensions(value: string): string[] {
  const extensions = value
    .split(/[\s,]+/)
    .map((ext) => ext.replace(/^\.*/, "."))
    .filter((ext) => ext.length > 1);
  return [...new Set(extensions)];
}

/** Errors by field, e.g. `libraries.0.name`. Empty when everything is valid. */
export function validateSettings(data: unknown): Record<string, string> {
  const settings = (data ?? {}) as Partial<AppSettings>;
  const errors: Record<string, string> = {};

  if (!Array.isArray(settings.downloadPaths)) {
    errors.downloadPaths = "Download folders are required";
  } else {
    settings.downloadPaths.forEach((path, i) => {
      const error = validatePath(path);
      if (error) errors[`downloadPaths.${i}`] = error;
    });
  }

  if (!Array.isArray(settings.libraries)) {
    errors.libraries = "Libraries are required";
  } else {
    // Trackers refer to their library by name, so each needs its own
    const names = new Set<string>();
    settings.libraries.forEach((library, i) => {
      const name = typeof library?.name === "string" ? library.name.trim() : "";
      if (!name) errors[`libraries.${i}.name`] = "Name is required";
      else if (names.has(name)) {
        errors[`libraries.${i}.name`] = "Another library has this name";
      }
      names.add(name);

      const pathError = validatePath(library?.path);
      if (pathError) errors[`libraries.${i}.path`] = pathError;

      if (library?.type != null && !["show", "movie"].includes(library.type)) {
        errors[`libraries.${i}.type`] = "Unknown library type";
      }
    });
  }

  if (
    !Array.isArray(settings.videosExt) ||
    settings.videosExt.length === 0 ||
    settings.videosExt.some((ext) => typeof ext !== "string")
  ) {
    errors.videosExt = "At least one file extension is required";
  }

  if (typeof settings.checksEnabled !== "boolean") {
    errors.checksEnabled = "Choose whether to check for new episodes";
  }
  if (!CHECK_INTERVAL_OPTIONS.includes(settings.checkIntervalMinutes ?? 0)) {
    errors.checkIntervalMinutes = "Choose how often to check";
  }

  return errors;
}
