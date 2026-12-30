"use client";

import { faXmark } from "@fortawesome/free-solid-svg-icons";
import { AnimatePresence, motion } from "framer-motion";
import { twJoin } from "tailwind-merge";
import { fadeTransition } from "@/src/libs/motion";
import { formatEpisode } from "@/src/libs/trackers/library-utils";
import type { TrackerAlert } from "@/src/types/TrackerAlert";
import Chip from "../ui/Chip";
import IconButton from "../ui/IconButton";
import SectionLabel from "../ui/SectionLabel";

type WaitingEpisodesProps = {
  alerts: TrackerAlert[];
  selectedId: string;
  onSelect: (alert: TrackerAlert) => void;
  onDismiss: (alert: TrackerAlert) => void;
};

/** Shows with an episode to check, found by the background checks. */
export default function WaitingEpisodes({
  alerts,
  selectedId,
  onSelect,
  onDismiss,
}: WaitingEpisodesProps) {
  return (
    <AnimatePresence initial={false}>
      {alerts.length > 0 && (
        <motion.section
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={fadeTransition}
          aria-label="Episodes to check"
          className="card shrink-0 p-3"
        >
          <SectionLabel as="p" className="mb-1.5 px-1">
            To check
          </SectionLabel>
          <ul className="max-h-36 overflow-y-auto">
            {alerts.map((alert) => (
              <li
                key={alert.trackerId}
                className={twJoin(
                  "flex items-center gap-1 rounded-xl transition-colors duration-200 hover:bg-surface-hover",
                  alert.trackerId === selectedId && "bg-primary/10",
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelect(alert)}
                  title={alert.foundTitle}
                  className="min-w-0 grow h-10 pl-2 flex items-center gap-2 rounded-xl text-left text-sm font-medium cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-ring"
                >
                  <span className="truncate">{alert.title}</span>
                  <Chip color="primary" mono className="shrink-0">
                    {formatEpisode(alert.season, alert.episode)}
                  </Chip>
                </button>
                <IconButton
                  icon={faXmark}
                  ariaLabel={`Dismiss ${alert.title} ${formatEpisode(alert.season, alert.episode)}`}
                  onClick={() => onDismiss(alert)}
                  className="size-10 shrink-0 flex items-center justify-center"
                />
              </li>
            ))}
          </ul>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
