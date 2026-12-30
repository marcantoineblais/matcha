import { findMissingFolders, readSettings } from "@/src/libs/settings/storage";
import SettingsClient from "./SettingsClient";

export const dynamic = "force-dynamic";

export default function SettingsPage() {
  const settings = readSettings();

  return (
    <SettingsClient
      initialSettings={settings}
      initialMissingFolders={findMissingFolders(settings)}
    />
  );
}
