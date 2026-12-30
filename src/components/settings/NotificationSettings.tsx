"use client";

import usePushNotifications, {
  type PushState,
} from "@/src/hooks/use-push-notifications";
import Button from "../ui/Button";
import SettingsSection from "./SettingsSection";

const EXPLANATIONS: Partial<Record<PushState, string>> = {
  blocked:
    "Notifications are blocked. Allow them for Matcha in this device's settings, then reopen the app.",
  insecure: "Notifications need Matcha to be opened over HTTPS.",
  "needs-install":
    "On iPhone and iPad, add Matcha to the home screen first (Share → Add to Home Screen), then turn them on from there. Needs iOS 16.4 or later.",
  unsupported: "This browser doesn't support notifications.",
};

export default function NotificationSettings() {
  const { state, isBusy, enable, disable, sendTest } = usePushNotifications();
  const explanation = EXPLANATIONS[state];

  return (
    <SettingsSection
      title="Notifications on this device"
      description="One notification when a new episode may be available."
    >
      {explanation ? (
        <p className="text-sm text-text-secondary">{explanation}</p>
      ) : (
        <div className="flex gap-2">
          {state === "on" ? (
            <>
              <Button color="default" isDisabled={isBusy} onClick={sendTest}>
                Send a test
              </Button>
              <Button color="default" isDisabled={isBusy} onClick={disable}>
                Turn off
              </Button>
            </>
          ) : (
            <Button
              isDisabled={state === "loading"}
              isLoading={isBusy}
              onClick={enable}
            >
              Turn on
            </Button>
          )}
        </div>
      )}
    </SettingsSection>
  );
}
