"use client";

import { AnimatePresence, motion } from "framer-motion";
import { twMerge } from "tailwind-merge";
import { springTransition } from "@/src/libs/motion";
import { useTrackerAlerts } from "@/src/providers/tracker-alerts-provider";

/** Number of episodes waiting; nothing when there are none. */
export default function AlertBadge({ className }: { className?: string }) {
  const count = useTrackerAlerts().alerts.length;

  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.span
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          exit={{ scale: 0 }}
          transition={springTransition}
          className={twMerge(
            "min-w-4.5 h-4.5 px-1 rounded-full bg-sakura text-background text-[11px] leading-4.5 font-bold text-center tabular-nums",
            className,
          )}
        >
          {count}
          <span className="sr-only">
            {" "}
            episode{count > 1 ? "s" : ""} to check
          </span>
        </motion.span>
      )}
    </AnimatePresence>
  );
}
