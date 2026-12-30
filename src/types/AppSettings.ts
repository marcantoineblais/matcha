export type LibraryType = "show" | "movie";

export type SettingsLibrary = {
  id: string;
  name: string;
  path: string;
  /** Null for a library whose files are moved as they are, without folders. */
  type: LibraryType | null;
};

export type AppSettings = {
  downloadPaths: string[];
  libraries: SettingsLibrary[];
  videosExt: string[];
  checksEnabled: boolean;
  checkIntervalMinutes: number;
};
