import { NextResponse } from "next/server";
import { withHandler } from "@/src/libs/api/handler";
import {
  findMissingFolders,
  readSettings,
  saveSettings,
} from "@/src/libs/settings/storage";
import { validateSettings } from "@/src/libs/validation/settings-validations";
import type { AppSettings } from "@/src/types/AppSettings";

export type SaveSettingsResponse = {
  ok: boolean;
  settings?: AppSettings;
  missingFolders?: string[];
  errors?: Record<string, string>;
  error?: string;
};

export const PUT = withHandler("settings", async (request: Request) => {
  const body = await request.json();
  let errors = validateSettings(body);
  if (Object.keys(errors).length === 0) {
    errors = saveSettings(body as AppSettings);
  }
  if (Object.keys(errors).length > 0) {
    return NextResponse.json(
      { ok: false, error: "Some settings need a change", errors },
      { status: 400 },
    );
  }

  const settings = readSettings();
  return NextResponse.json({
    ok: true,
    settings,
    missingFolders: findMissingFolders(settings),
  });
});
