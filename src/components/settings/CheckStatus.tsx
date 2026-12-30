"use client";

import RelativeTime from "@/src/components/ui/RelativeTime";
import { useTrackerAlerts } from "@/src/providers/tracker-alerts-provider";
import Button from "../ui/Button";

/** When the last episode check ran, what it could not search, and a retry. */
export default function CheckStatus() {
  const { isChecking, lastCheckedAt, failures, checkNow } = useTrackerAlerts();

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-text-muted">
          {isChecking ? (
            "Checking now…"
          ) : lastCheckedAt ? (
            <>
              Last check: <RelativeTime timestamp={lastCheckedAt} />
            </>
          ) : (
            "Not checked yet"
          )}
        </p>
        <Button
          type="button"
          color="default"
          isLoading={isChecking}
          onClick={checkNow}
        >
          Check now
        </Button>
      </div>
      {failures.length > 0 && !isChecking && (
        <ul className="text-sm text-warning">
          {failures.map(({ title, error }) => (
            <li key={title} className="break-words">
              {title}: {error}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
