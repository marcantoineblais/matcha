import { readSettings } from "@/src/libs/settings/storage";
import type { ConfigFile } from "@/src/types/ConfigFile";

/** Folders and file types to work with, from the Settings page. */
export function readConfig(): ConfigFile {
  const { downloadPaths, libraries, videosExt } = readSettings();
  return {
    downloadPaths,
    libraries: libraries.map(({ name, path, type }) => ({
      name,
      path,
      type: type ?? undefined,
    })),
    videosExt,
  };
}
