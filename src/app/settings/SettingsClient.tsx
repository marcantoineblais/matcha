"use client";

import { useRef, useState } from "react";
import { faPlus, faTrash } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { motion } from "framer-motion";
import type { SaveSettingsResponse } from "@/src/app/api/settings/route";
import CheckStatus from "@/src/components/settings/CheckStatus";
import NotificationSettings from "@/src/components/settings/NotificationSettings";
import SettingsSection from "@/src/components/settings/SettingsSection";
import Button from "@/src/components/ui/Button";
import CheckboxInput from "@/src/components/ui/CheckboxInput";
import IconButton from "@/src/components/ui/IconButton";
import Input from "@/src/components/ui/Input";
import PageHeader from "@/src/components/ui/PageHeader";
import SelectInput from "@/src/components/ui/SelectInput";
import { CHECK_INTERVAL_OPTIONS } from "@/src/config";
import useFetch from "@/src/hooks/use-fetch";
import useValidation from "@/src/hooks/use-validation";
import { FetchError } from "@/src/libs/fetch-error";
import { fadeInUp } from "@/src/libs/motion";
import {
  parseExtensions,
  validateSettings,
} from "@/src/libs/validation/settings-validations";
import { useToast } from "@/src/providers/ToastProvider";
import type {
  AppSettings,
  LibraryType,
  SettingsLibrary,
} from "@/src/types/AppSettings";

/** Rows need a key that stays the same while the others change. */
type FolderRow = { key: string; path: string };

type FormData = Omit<AppSettings, "downloadPaths" | "videosExt"> & {
  downloadPaths: FolderRow[];
  videosExt: string;
};

const LIBRARY_TYPES: { label: string; value: LibraryType | "other" }[] = [
  { label: "Shows", value: "show" },
  { label: "Movies", value: "movie" },
  { label: "Other", value: "other" },
];

function formatInterval(minutes: number): string {
  if (minutes < 60) return `Every ${minutes} minutes`;
  if (minutes === 60) return "Every hour";
  if (minutes === 1440) return "Once a day";
  return `Every ${minutes / 60} hours`;
}

const INTERVALS = CHECK_INTERVAL_OPTIONS.map((minutes) => ({
  label: formatInterval(minutes),
  value: minutes,
}));

function toFormData(settings: AppSettings): FormData {
  return {
    ...settings,
    downloadPaths: settings.downloadPaths.map((path, i) => ({
      key: `saved-${i}`,
      path,
    })),
    videosExt: settings.videosExt.join(", "),
  };
}

function toSettings(formData: FormData): AppSettings {
  return {
    ...formData,
    downloadPaths: formData.downloadPaths.map(({ path }) => path),
    videosExt: parseExtensions(formData.videosExt),
  };
}

const removeButtonClassName =
  "shrink-0 size-10 rounded-full flex justify-center items-center hover:bg-danger/10";

export default function SettingsClient({
  initialSettings,
  initialMissingFolders,
}: {
  initialSettings: AppSettings;
  initialMissingFolders: string[];
}) {
  const { fetchData } = useFetch();
  const toast = useToast();
  const { validate, errorMessage, setErrors } = useValidation(validateSettings);
  const [formData, setFormData] = useState(() => toFormData(initialSettings));
  const [savedSettings, setSavedSettings] = useState(initialSettings);
  const [missingFolders, setMissingFolders] = useState(initialMissingFolders);
  const [isSaving, setIsSaving] = useState(false);
  const newRowCount = useRef(0);

  const hasChanges =
    JSON.stringify(toSettings(formData)) !== JSON.stringify(savedSettings);

  function update(changes: Partial<FormData>) {
    setFormData((prev) => ({ ...prev, ...changes }));
  }

  function createKey() {
    newRowCount.current += 1;
    return `new-${newRowCount.current}`;
  }

  // Errors are listed by position, which changes when a row is removed
  function removeRow(changes: Partial<FormData>) {
    setErrors({});
    update(changes);
  }

  function updateLibrary(id: string, changes: Partial<SettingsLibrary>) {
    update({
      libraries: formData.libraries.map((library) =>
        library.id === id ? { ...library, ...changes } : library,
      ),
    });
  }

  function missingMessage(path: string) {
    return missingFolders.includes(path.trim())
      ? "Matcha can't open this folder"
      : "";
  }

  async function handleSubmit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const settings = toSettings(formData);
    if (validate(settings)) return;

    try {
      const { data } = await fetchData<SaveSettingsResponse>("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
        setIsLoading: setIsSaving,
      });
      if (!data.settings) return;
      setSavedSettings(data.settings);
      setFormData(toFormData(data.settings));
      setMissingFolders(data.missingFolders ?? []);
      toast.success("Settings saved");
    } catch (err) {
      if (!(err instanceof FetchError)) return;
      const { errors } = err.data as SaveSettingsResponse;
      if (errors) setErrors(errors);
    }
  }

  return (
    <main className="h-full w-full overflow-y-auto">
      <div className="container-main flex flex-col gap-4 px-4 py-6">
        <PageHeader title="Settings" />

        <form
          id="settings"
          onSubmit={handleSubmit}
          noValidate
          className="flex flex-col gap-4"
        >
          <SettingsSection
            title="Download folders"
            description="Where finished downloads arrive. In Docker, a folder also has to be mounted in the compose file."
          >
            {formData.downloadPaths.map(({ key, path }, i) => (
              <div key={key} className="flex gap-2">
                <Input
                  id={`downloadPath-${key}`}
                  className="grow"
                  placeholder="/mnt/downloads"
                  value={path}
                  error={
                    errorMessage(`downloadPaths.${i}`) || missingMessage(path)
                  }
                  onChange={(value) =>
                    update({
                      downloadPaths: formData.downloadPaths.map((row) =>
                        row.key === key ? { key, path: value } : row,
                      ),
                    })
                  }
                />
                <IconButton
                  color="danger"
                  icon={faTrash}
                  ariaLabel={`Remove folder ${path}`}
                  className={removeButtonClassName}
                  onClick={() =>
                    removeRow({
                      downloadPaths: formData.downloadPaths.filter(
                        (row) => row.key !== key,
                      ),
                    })
                  }
                />
              </div>
            ))}
            <Button
              type="button"
              color="default"
              onClick={() =>
                update({
                  downloadPaths: [
                    ...formData.downloadPaths,
                    { key: createKey(), path: "" },
                  ],
                })
              }
            >
              <FontAwesomeIcon icon={faPlus} className="text-xs" />
              Add folder
            </Button>
            <Input
              id="videosExt"
              label="Video file extensions"
              placeholder=".mp4, .mkv"
              value={formData.videosExt}
              error={errorMessage("videosExt")}
              onChange={(videosExt) => update({ videosExt })}
            />
          </SettingsSection>

          <SettingsSection
            title="Libraries"
            description="Where files are moved. Shows get a folder per season, movies a folder each, and other files are moved as they are."
          >
            {formData.libraries.map(({ id, name, path, type }, i) => (
              <div
                key={id}
                className="flex flex-col gap-2 border-b border-border pb-3"
              >
                <div className="flex gap-2">
                  <Input
                    id={`libraryName-${id}`}
                    label="Name"
                    className="grow min-w-0"
                    value={name}
                    error={errorMessage(`libraries.${i}.name`)}
                    onChange={(value) => updateLibrary(id, { name: value })}
                  />
                  <SelectInput
                    id={`libraryType-${id}`}
                    label="Type"
                    className="w-32 min-w-0 shrink-0"
                    options={LIBRARY_TYPES}
                    value={
                      new Set<LibraryType | "other" | undefined>([
                        type ?? "other",
                      ])
                    }
                    error={errorMessage(`libraries.${i}.type`)}
                    onChange={(value) => {
                      const [selected] = [...value];
                      // Empty when the current type is picked again
                      if (!selected) return;
                      updateLibrary(id, {
                        type: selected === "other" ? null : selected,
                      });
                    }}
                  />
                </div>
                <div className="flex gap-2">
                  <Input
                    id={`libraryPath-${id}`}
                    label="Folder"
                    className="grow"
                    placeholder="/mnt/media/shows"
                    value={path}
                    error={
                      errorMessage(`libraries.${i}.path`) ||
                      missingMessage(path)
                    }
                    onChange={(value) => updateLibrary(id, { path: value })}
                  />
                  <IconButton
                    color="danger"
                    icon={faTrash}
                    ariaLabel={`Remove library ${name}`}
                    className={`${removeButtonClassName} mt-5`}
                    onClick={() =>
                      removeRow({
                        libraries: formData.libraries.filter(
                          (library) => library.id !== id,
                        ),
                      })
                    }
                  />
                </div>
              </div>
            ))}
            {errorMessage("libraries") && (
              <p className="text-sm text-danger" role="alert">
                {errorMessage("libraries")}
              </p>
            )}
            <Button
              type="button"
              color="default"
              onClick={() =>
                update({
                  libraries: [
                    ...formData.libraries,
                    { id: createKey(), name: "", path: "", type: "show" },
                  ],
                })
              }
            >
              <FontAwesomeIcon icon={faPlus} className="text-xs" />
              Add library
            </Button>
          </SettingsSection>

          <SettingsSection
            title="New episodes"
            description="Searches your trackers in the background for the next episode of each show."
          >
            <CheckboxInput
              id="checksEnabled"
              label="Check automatically"
              checked={formData.checksEnabled}
              onChange={(checksEnabled) => update({ checksEnabled })}
            />
            <SelectInput
              id="checkInterval"
              label="How often"
              options={INTERVALS}
              value={new Set([formData.checkIntervalMinutes])}
              isDisabled={!formData.checksEnabled}
              error={errorMessage("checkIntervalMinutes")}
              onChange={(value) => {
                const [minutes] = [...value];
                if (minutes) update({ checkIntervalMinutes: minutes });
              }}
            />
            <CheckStatus />
          </SettingsSection>
        </form>

        <NotificationSettings />

        {hasChanges && (
          <motion.div {...fadeInUp} className="sticky bottom-4 flex">
            <Button
              type="submit"
              form="settings"
              className="grow"
              isLoading={isSaving}
            >
              Save changes
            </Button>
          </motion.div>
        )}
      </div>
    </main>
  );
}
