"use client";

import useSWR from "swr";
import { fetchTimeline } from "@/lib/api";
import OverallTimeline from "@/components/OverallTimeline";
import type { TimelineJob } from "@/types";
import { useCycle } from "@/context/CycleContext";

export default function TimelinePage() {
  const { startDate, endDate, cycleSuffix } = useCycle();
  const { data: jobs, isLoading } = useSWR<TimelineJob[]>(
    `timeline${cycleSuffix}`,
    () => fetchTimeline(startDate, endDate)
  );

  if (isLoading || !jobs) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Application Timeline</h1>
        <p className="mt-1 text-sm text-gray-500">
          {jobs.length} job application{jobs.length !== 1 ? "s" : ""} tracked
        </p>
      </div>
      <OverallTimeline jobs={jobs} />
    </div>
  );
}
