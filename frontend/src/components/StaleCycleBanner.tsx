"use client";

import { useState } from "react";
import { useCycle } from "@/context/CycleContext";
import { useRouter } from "next/navigation";

export default function StaleCycleBanner() {
  const { activeCycle, isStale, setActiveCycle } = useCycle();
  const [dismissed, setDismissed] = useState(false);
  const router = useRouter();

  if (!isStale || !activeCycle || dismissed) return null;

  const endFormatted = new Date(activeCycle.end_date).toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric",
  });

  return (
    <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm">
      <div className="flex items-center gap-2 text-amber-800">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-amber-500">
          <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
        </svg>
        <span>
          You&apos;re viewing <span className="font-semibold">{activeCycle.name}</span> which ended {endFormatted}. New applications may not be visible.
        </span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={() => { setActiveCycle(null); }}
          className="rounded-md bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-200 transition-colors"
        >
          View All Time
        </button>
        <button
          onClick={() => router.push("/settings#cycles")}
          className="rounded-md bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-200 transition-colors"
        >
          Change Cycle
        </button>
        <button
          onClick={() => setDismissed(true)}
          className="text-amber-500 hover:text-amber-700"
          aria-label="Dismiss"
        >
          ×
        </button>
      </div>
    </div>
  );
}
