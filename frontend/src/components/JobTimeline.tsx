"use client";

import type { JobApplication, StatusHistoryEntry } from "@/types";

interface Step {
  id: string;
  label: string;
  bg: string;
  border: string;
}

const STEPS: Step[] = [
  { id: "saved",     label: "Saved",     bg: "bg-slate-500",  border: "border-slate-500" },
  { id: "applied",   label: "Applied",   bg: "bg-blue-500",   border: "border-blue-500" },
  { id: "interview", label: "Interview", bg: "bg-amber-500",  border: "border-amber-500" },
  { id: "offer",     label: "Offer",     bg: "bg-green-500",  border: "border-green-500" },
  { id: "closed",    label: "Closed",    bg: "bg-red-500",    border: "border-red-500" },
];

const STATUS_ORDER = ["saved", "applied", "interview", "offer", "closed"];

function daysBetween(a: Date, b: Date): number {
  return Math.round(Math.abs(b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
}

function formatDuration(days: number): string {
  if (days === 0) return "< 1 day";
  if (days === 1) return "1 day";
  if (days < 14) return `${days} days`;
  const weeks = Math.round(days / 7);
  return `${weeks} week${weeks > 1 ? "s" : ""}`;
}

function fmtShort(d: Date): string {
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export default function JobTimeline({ job }: { job: JobApplication }) {
  const history = job.status_history ?? [];
  const today = new Date();

  function wasReached(status: string): boolean {
    if (history.length > 0) {
      return history.some((h) => h.to_status === status);
    }
    return STATUS_ORDER.indexOf(status) <= STATUS_ORDER.indexOf(job.status);
  }

  function getHistoryEntry(status: string): StatusHistoryEntry | undefined {
    return history.find((h) => h.to_status === status);
  }

  const isCurrent = (status: string) => job.status === status;

  return (
    <div className="overflow-x-auto py-2">
      <div className="flex items-start min-w-[500px]">
        {STEPS.map((step, index) => {
          const reached = wasReached(step.id);
          const current = isCurrent(step.id);
          const entry = getHistoryEntry(step.id);
          const isLast = index === STEPS.length - 1;
          const nextReached = !isLast && wasReached(STEPS[index + 1].id);

          // Compute date range and duration for this node
          let dateRangeText = "\u2013";
          let durationText = "";

          if (reached && entry) {
            const entryDate = new Date(entry.changed_at);
            const entryIndex = history.indexOf(entry);
            const nextEntry = entryIndex >= 0 && entryIndex < history.length - 1
              ? history[entryIndex + 1]
              : undefined;

            if (current) {
              // Current status: from entry date to today
              const days = daysBetween(entryDate, today);
              dateRangeText = `${fmtShort(entryDate)} \u2013 today`;
              durationText = `${formatDuration(days)} so far`;
            } else if (nextEntry) {
              // Completed status with a known next transition
              const endDate = new Date(nextEntry.changed_at);
              const days = daysBetween(entryDate, endDate);
              dateRangeText = `${fmtShort(entryDate)} \u2013 ${fmtShort(endDate)}`;
              durationText = formatDuration(days);
            } else {
              // Reached but no next entry (edge case)
              dateRangeText = fmtShort(entryDate);
            }
          }

          return (
            <div key={step.id} className="flex items-start flex-1 min-w-0">
              {/* Node + label column */}
              <div className="flex flex-col items-center gap-1">
                {/* Circle */}
                <div
                  className={[
                    "flex h-8 w-8 items-center justify-center rounded-full border-2 shrink-0 transition-all",
                    reached
                      ? `${step.bg} border-transparent text-white`
                      : "bg-white border-gray-200 text-gray-300",
                    current ? "ring-4 ring-offset-1 ring-gray-300 scale-110" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {reached && !current ? (
                    /* Checkmark */
                    <svg
                      className="h-4 w-4"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  ) : current ? (
                    /* Filled dot for current */
                    <div className="h-3 w-3 rounded-full bg-white opacity-90" />
                  ) : (
                    /* Step number */
                    <span className="text-[11px] font-semibold text-gray-400">
                      {index + 1}
                    </span>
                  )}
                </div>

                {/* Label */}
                <span
                  className={`text-xs font-semibold leading-tight text-center ${
                    reached ? "text-gray-800" : "text-gray-400"
                  }`}
                >
                  {step.label}
                </span>

                {/* Date range */}
                <span className="text-[10px] text-gray-400 text-center leading-tight whitespace-nowrap">
                  {dateRangeText}
                </span>

                {/* Duration */}
                {durationText && (
                  <span className="text-[10px] text-gray-300 text-center leading-tight">
                    {durationText}
                  </span>
                )}
              </div>

              {/* Connector line (not after last node) */}
              {!isLast && (
                <div
                  className={`flex-1 h-0.5 mx-2 mt-4 ${
                    reached && nextReached ? "bg-gray-400" : "bg-gray-200"
                  }`}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
