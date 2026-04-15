"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import type { TimelineJob, JobStatus } from "@/types";

const STATUS_COLORS: Record<string, string> = {
  saved:     "bg-slate-300",
  applied:   "bg-blue-400",
  interview: "bg-amber-400",
  offer:     "bg-green-400",
  closed:    "bg-red-300",
};

const STATUS_DOT_COLORS: Record<string, string> = {
  saved:     "bg-slate-400",
  applied:   "bg-blue-500",
  interview: "bg-amber-500",
  offer:     "bg-green-500",
  closed:    "bg-red-400",
};

const STATUS_ORDER: JobStatus[] = ["saved", "applied", "interview", "offer", "closed"];
const STATUS_LABELS: Record<string, string> = {
  saved:     "Saved",
  applied:   "Applied",
  interview: "Interview",
  offer:     "Offer",
  closed:    "Closed",
};

type SortKey = "date" | "company" | "status";
type SortDir = "asc" | "desc";

function formatMonth(d: Date): string {
  return d.toLocaleDateString(undefined, { month: "short", year: "2-digit" }).replace(", ", " '");
}

function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function addMonths(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

function fmtDate(d: Date): string {
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export default function OverallTimeline({ jobs }: { jobs: TimelineJob[] }) {
  const [activeFilter, setActiveFilter] = useState<JobStatus | "all">("all");
  const [sort, setSort] = useState<SortKey>("date");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [search, setSearch] = useState("");

  const today = useMemo(() => new Date(), []);

  // Compute date range from all jobs
  const { rangeStart, rangeEnd, totalMs, months } = useMemo(() => {
    if (jobs.length === 0) {
      const s = startOfMonth(today);
      const e = addMonths(today, 2);
      const ms = e.getTime() - s.getTime();
      const mo: Date[] = [];
      let cur = new Date(s);
      while (cur <= e) { mo.push(new Date(cur)); cur = addMonths(cur, 1); }
      return { rangeStart: s, rangeEnd: e, totalMs: ms, months: mo };
    }

    let minCreated = new Date(jobs[0].created_at);
    let maxEnd = today;

    for (const job of jobs) {
      const created = new Date(job.created_at);
      if (created < minCreated) minCreated = created;

      let end = today;
      if (job.deadline) {
        end = new Date(job.deadline);
      } else if (job.status === "closed" && job.updated_at) {
        end = new Date(job.updated_at);
      }
      if (end > maxEnd) maxEnd = end;
    }

    const rangeStart = startOfMonth(minCreated);
    const rangeEnd = addMonths(maxEnd, 1);
    const totalMs = rangeEnd.getTime() - rangeStart.getTime();

    const months: Date[] = [];
    let cur = new Date(rangeStart);
    while (cur <= rangeEnd) {
      months.push(new Date(cur));
      cur = addMonths(cur, 1);
    }

    return { rangeStart, rangeEnd, totalMs, months };
  }, [jobs, today]);

  // Counts per status for filter chips
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: jobs.length };
    for (const s of STATUS_ORDER) {
      c[s] = jobs.filter((j) => j.status === s).length;
    }
    return c;
  }, [jobs]);

  function handleSortClick(key: SortKey) {
    if (sort === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSort(key);
      setSortDir("asc");
    }
  }

  // Filter + sort
  const filteredSortedJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = activeFilter === "all" ? [...jobs] : jobs.filter((j) => j.status === activeFilter);
    if (q) {
      list = list.filter(
        (j) =>
          j.company.toLowerCase().includes(q) ||
          j.title.toLowerCase().includes(q)
      );
    }
    list.sort((a, b) => {
      let cmp = 0;
      if (sort === "date") cmp = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      else if (sort === "company") cmp = a.company.localeCompare(b.company);
      else if (sort === "status") cmp = STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status);
      return sortDir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [jobs, activeFilter, sort, sortDir, search]);

  // Build segments for a job
  function buildSegments(job: TimelineJob) {
    const history = job.status_history;

    // Fallback: no history — single bar from created_at to today
    if (!history || history.length === 0) {
      const start = new Date(job.created_at);
      const end = today;
      const left = Math.min(100, Math.max(0, (start.getTime() - rangeStart.getTime()) / totalMs * 100));
      const width = Math.max(0.3, (end.getTime() - start.getTime()) / totalMs * 100);
      return [{
        color: STATUS_COLORS[job.status] ?? "bg-slate-300",
        left,
        width: Math.min(width, 100 - left),
        title: `${STATUS_LABELS[job.status] ?? job.status}: ${fmtDate(start)} – ${fmtDate(end)}`,
      }];
    }

    return history.map((entry, i) => {
      const segStart = new Date(entry.changed_at);
      const segEnd = i < history.length - 1
        ? new Date(history[i + 1].changed_at)
        : today;

      const left = Math.min(100, Math.max(0, (segStart.getTime() - rangeStart.getTime()) / totalMs * 100));
      const width = Math.max(0.3, (segEnd.getTime() - segStart.getTime()) / totalMs * 100);
      const color = STATUS_COLORS[entry.to_status] ?? "bg-slate-300";

      return {
        color,
        left,
        width: Math.min(width, 100 - left),
        title: `${STATUS_LABELS[entry.to_status] ?? entry.to_status}: ${fmtDate(segStart)} – ${fmtDate(segEnd)}`,
      };
    });
  }

  const todayPct = Math.min(100, Math.max(0, (today.getTime() - rangeStart.getTime()) / totalMs * 100));

  if (jobs.length === 0) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-12 text-center">
        <p className="text-sm font-medium text-gray-500">No job applications yet.</p>
        <p className="mt-1 text-xs text-gray-400">Add your first job to see the timeline.</p>
      </div>
    );
  }

  const SORT_LABELS: Record<SortKey, string> = {
    date: "Date Added",
    company: "Company",
    status: "Status",
  };

  return (
    <div className="space-y-4">
      {/* Search bar */}
      <div className="relative max-w-sm">
        <svg className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
        </svg>
        <input
          type="text"
          placeholder="Search company or title…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-8 text-sm text-gray-800 placeholder-gray-400 shadow-sm focus:border-brand-400 focus:outline-none focus:ring-1 focus:ring-brand-400"
        />
        {search && (
          <button onClick={() => setSearch("")} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
            ×
          </button>
        )}
      </div>

      {/* Filter chips + sort */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(["all", ...STATUS_ORDER] as const).map((s) => (
            <button
              key={s}
              onClick={() => setActiveFilter(s)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors border ${
                activeFilter === s
                  ? "bg-brand-600 border-brand-600 text-white"
                  : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
              }`}
            >
              {s === "all" ? "All" : STATUS_LABELS[s]} ({counts[s]})
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 text-xs text-gray-500">
          <span className="mr-1 font-medium">Sort:</span>
          {(["date", "company", "status"] as SortKey[]).map((key) => (
            <button
              key={key}
              onClick={() => handleSortClick(key)}
              className={`flex items-center gap-0.5 rounded px-2 py-1 transition-colors ${
                sort === key
                  ? "bg-gray-100 font-semibold text-gray-800"
                  : "text-gray-500 hover:bg-gray-50"
              }`}
            >
              {SORT_LABELS[key]}
              {sort === key && (
                <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor" className="shrink-0">
                  {sortDir === "asc"
                    ? <path d="M5 2 L8.5 7 L1.5 7 Z" />
                    : <path d="M5 8 L1.5 3 L8.5 3 Z" />}
                </svg>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-gray-500">
        {STATUS_ORDER.map((s) => (
          <div key={s} className="flex items-center gap-1.5">
            <div className={`h-2.5 w-2.5 rounded-sm ${STATUS_COLORS[s]}`} />
            <span>{STATUS_LABELS[s]}</span>
          </div>
        ))}
        <div className="flex items-center gap-1.5">
          <div className="h-3 w-px bg-red-500" />
          <span>Today</span>
        </div>
      </div>

      {/* Chart card */}
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        {/* Sticky month header */}
        <div className="sticky top-0 z-20 flex border-b border-gray-200 bg-gray-50">
          <div className="w-56 shrink-0 border-r border-gray-100 px-3 py-2 text-xs font-semibold text-gray-500">
            Job
          </div>
          <div className="relative flex-1 h-8 min-w-0">
            {months.map((month, i) => {
              const pct = (month.getTime() - rangeStart.getTime()) / totalMs * 100;
              if (pct < 0 || pct > 100) return null;
              return (
                <div
                  key={i}
                  className="absolute top-0 h-full flex items-center"
                  style={{ left: `${pct}%` }}
                >
                  <div className="h-full w-px bg-gray-200" />
                  <span className="ml-1 text-[10px] font-medium text-gray-400 whitespace-nowrap">
                    {formatMonth(month)}
                  </span>
                </div>
              );
            })}
            {/* Today line in header */}
            <div
              className="absolute top-0 h-full w-px bg-red-400 z-10"
              style={{ left: `${todayPct}%` }}
            />
          </div>
        </div>

        {/* Scrollable rows */}
        <div className="max-h-[62vh] overflow-y-auto">
          {filteredSortedJobs.length === 0 ? (
            <div className="py-8 text-center text-sm text-gray-400">
              No jobs match this filter.
            </div>
          ) : (
            filteredSortedJobs.map((job, i) => {
              const segments = buildSegments(job);
              return (
                <div
                  key={job.id}
                  className={`flex border-b border-gray-50 hover:bg-blue-50/30 transition-colors ${
                    i % 2 === 1 ? "bg-gray-50/40" : ""
                  }`}
                >
                  {/* Left: job info */}
                  <Link
                    href={`/jobs/${job.id}`}
                    className="w-56 shrink-0 border-r border-gray-100 px-3 py-1.5 min-w-0 hover:bg-blue-50/50"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT_COLORS[job.status]}`}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-[11px] font-semibold text-gray-800 leading-tight">
                          {job.company}
                        </p>
                        <p className="truncate text-[10px] text-gray-400 leading-tight">
                          {job.title}
                        </p>
                      </div>
                    </div>
                  </Link>

                  {/* Right: bar area */}
                  <div className="relative flex-1 h-8 min-w-0">
                    {/* Month grid lines */}
                    {months.map((month, mi) => {
                      const pct = (month.getTime() - rangeStart.getTime()) / totalMs * 100;
                      if (pct < 0 || pct > 100) return null;
                      return (
                        <div
                          key={mi}
                          className="absolute top-0 h-full w-px bg-gray-100"
                          style={{ left: `${pct}%` }}
                        />
                      );
                    })}

                    {/* Today line */}
                    <div
                      className="absolute top-0 h-full w-px bg-red-400 z-10"
                      style={{ left: `${todayPct}%` }}
                    />

                    {/* Segmented job bars */}
                    {segments.map((seg, si) => (
                      <div
                        key={si}
                        className={`absolute top-1.5 h-5 ${seg.color} opacity-80`}
                        style={{
                          left: `${seg.left}%`,
                          width: `${seg.width}%`,
                          // Round left edge of first segment, right edge of last segment
                          borderRadius: si === 0 && si === segments.length - 1
                            ? "2px"
                            : si === 0
                            ? "2px 0 0 2px"
                            : si === segments.length - 1
                            ? "0 2px 2px 0"
                            : "0",
                        }}
                        title={seg.title}
                      />
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
