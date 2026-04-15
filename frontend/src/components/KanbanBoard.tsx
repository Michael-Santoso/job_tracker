"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  DragDropContext,
  Droppable,
  Draggable,
  type DropResult,
} from "@hello-pangea/dnd";
import useSWR, { mutate } from "swr";
import JobCard from "./JobCard";
import CloseReasonModal from "./CloseReasonModal";
import { fetchJobs, updateJobStatus, patchJob } from "@/lib/api";
import { KANBAN_COLUMNS, type JobApplication, type JobStatus } from "@/types";
import { useCycle } from "@/context/CycleContext";

// ── Constants ─────────────────────────────────────────────────────────────────

const STATUS_DOT: Record<string, string> = {
  saved: "bg-slate-400",
  applied: "bg-blue-400",
  interview: "bg-amber-400",
  offer: "bg-green-500",
  closed: "bg-red-400",
};

// ── Toast types ───────────────────────────────────────────────────────────────

interface Toast {
  id: string;
  title: string;
  company: string;
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function KanbanBoard() {
  const { startDate, endDate, cycleSuffix } = useCycle();
  const jobsKey = `jobs${cycleSuffix}`;
  const { data: jobs = [], isLoading } = useSWR<JobApplication[]>(
    jobsKey,
    () => fetchJobs(undefined, startDate, endDate),
    { refreshInterval: 8000 }
  );

  const [search, setSearch] = useState("");
  const [dragEnabled, setDragEnabled] = useState(false);

  // ── Close reason state ────────────────────────────────────────────────────
  const [pendingClose, setPendingClose] = useState<{ jobId: string; job: JobApplication } | null>(null);

  // ── Toast state ───────────────────────────────────────────────────────────
  const [toasts, setToasts] = useState<Toast[]>([]);
  const prevJobIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (isLoading || jobs.length === 0) return;

    if (prevJobIdsRef.current === null) {
      // First load — just record what we see, don't toast
      prevJobIdsRef.current = new Set(jobs.map((j) => j.id));
      return;
    }

    const newJobs = jobs.filter((j) => !prevJobIdsRef.current!.has(j.id));
    if (newJobs.length > 0) {
      newJobs.forEach((job) => {
        const id = Math.random().toString(36).slice(2);
        setToasts((t) => [...t, { id, title: job.title, company: job.company }]);
        setTimeout(() => setToasts((t) => t.filter((toast) => toast.id !== id)), 5000);
      });
    }
    prevJobIdsRef.current = new Set(jobs.map((j) => j.id));
  }, [jobs, isLoading]);

  // ── Drag end ──────────────────────────────────────────────────────────────
  const onDragEnd = useCallback(
    async (result: DropResult) => {
      if (!result.destination) return;
      const newStatus = result.destination.droppableId as JobStatus;
      const jobId = result.draggableId;
      const job = jobs.find((j) => j.id === jobId);
      if (!job || job.status === newStatus) return;

      // Intercept moves to "closed" — ask for a reason first
      if (newStatus === "closed") {
        setPendingClose({ jobId, job });
        return;
      }

      mutate(jobsKey, jobs.map((j) => (j.id === jobId ? { ...j, status: newStatus } : j)), false);
      try {
        await updateJobStatus(jobId, newStatus);
        mutate(jobsKey);
      } catch {
        mutate(jobsKey);
      }
    },
    [jobs]
  );

  // ── Close reason confirm ──────────────────────────────────────────────────
  async function handleCloseConfirm(reason: string) {
    if (!pendingClose) return;
    const { jobId } = pendingClose;
    mutate(
      jobsKey,
      jobs.map((j) => (j.id === jobId ? { ...j, status: "closed", close_reason: reason } : j)),
      false
    );
    setPendingClose(null);
    try {
      await patchJob(jobId, { status: "closed", close_reason: reason });
      mutate(jobsKey);
    } catch {
      mutate(jobsKey);
    }
  }

  // ── Loading ───────────────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-gray-400">
          <svg className="h-6 w-6 animate-spin text-brand-500" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          <span className="text-sm">Loading your pipeline...</span>
        </div>
      </div>
    );
  }

  const q = search.trim().toLowerCase();
  const filtered = jobs.filter((j) => {
    if (!q) return true;
    return (
      j.title.toLowerCase().includes(q) ||
      j.company.toLowerCase().includes(q) ||
      (j.location ?? "").toLowerCase().includes(q)
    );
  });

  const byStatus = (status: JobStatus) => filtered.filter((j) => j.status === status);
  const totalFiltered = filtered.length;
  const isFiltering = q !== "";
  const visibleColumns = KANBAN_COLUMNS;

  return (
    <>
      <div className="flex flex-col gap-4">
        {/* Search + filter bar */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <svg className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
            </svg>
            <input
              type="text"
              placeholder="Search title, company, location…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm text-gray-800 placeholder-gray-400 shadow-sm focus:border-brand-400 focus:outline-none focus:ring-1 focus:ring-brand-400"
            />
            {search && (
              <button onClick={() => setSearch("")} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600" aria-label="Clear search">
                ×
              </button>
            )}
          </div>

          <div className="flex-1" />

          <button
            onClick={() => setDragEnabled((v) => !v)}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
              dragEnabled
                ? "border-brand-400 bg-brand-50 text-brand-700"
                : "border-gray-200 bg-white text-gray-500 hover:border-gray-300 hover:text-gray-700"
            }`}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="5 9 2 12 5 15" /><polyline points="9 5 12 2 15 5" />
              <polyline points="15 19 12 22 9 19" /><polyline points="19 9 22 12 19 15" />
              <line x1="2" y1="12" x2="22" y2="12" /><line x1="12" y1="2" x2="12" y2="22" />
            </svg>
            {dragEnabled ? "Done editing" : "Edit"}
          </button>

          {isFiltering && (
            <span className="text-xs text-gray-400">
              {totalFiltered} {totalFiltered === 1 ? "job" : "jobs"} shown
            </span>
          )}
        </div>

        {/* Board */}
        <DragDropContext onDragEnd={onDragEnd}>
          <div className="flex gap-4 overflow-x-auto pb-4">
            {visibleColumns.map((col) => {
              const colJobs = byStatus(col.id);
              return (
                <div
                  key={col.id}
                  className={`flex w-72 flex-shrink-0 flex-col rounded-xl border-2 ${col.color}`}
                  style={{ maxHeight: "calc(100vh - 280px)", minHeight: "200px" }}
                >
                  <div className="flex items-center justify-between px-4 py-3 flex-shrink-0">
                    <div className="flex items-center gap-2">
                      <span className={`h-2 w-2 rounded-full ${STATUS_DOT[col.id] ?? "bg-gray-400"}`} />
                      <span className="text-sm font-semibold text-gray-700">{col.label}</span>
                    </div>
                    <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-gray-600 shadow-sm">
                      {colJobs.length}
                    </span>
                  </div>

                  <Droppable droppableId={col.id}>
                    {(provided, snapshot) => (
                      <div
                        ref={provided.innerRef}
                        {...provided.droppableProps}
                        className={`flex flex-1 flex-col gap-2 overflow-y-auto rounded-b-xl p-2 transition-colors ${snapshot.isDraggingOver ? "bg-white/60" : ""}`}
                        style={{ minHeight: "5rem" }}
                      >
                        {colJobs.length === 0 && !snapshot.isDraggingOver && (
                          <div className="flex flex-1 items-center justify-center py-6">
                            <p className="text-xs text-gray-400">{isFiltering ? "No matches" : "No jobs here"}</p>
                          </div>
                        )}
                        {colJobs.map((job, index) => (
                          <Draggable key={job.id} draggableId={job.id} index={index} isDragDisabled={!dragEnabled}>
                            {(prov) => (
                              <div
                                ref={prov.innerRef}
                                {...prov.draggableProps}
                                {...prov.dragHandleProps}
                                style={{ ...prov.draggableProps.style, cursor: dragEnabled ? "grab" : "default" }}
                              >
                                <JobCard job={job} />
                              </div>
                            )}
                          </Draggable>
                        ))}
                        {provided.placeholder}
                      </div>
                    )}
                  </Droppable>
                </div>
              );
            })}
          </div>
        </DragDropContext>
      </div>

      {/* Close reason modal */}
      {pendingClose && (
        <CloseReasonModal
          jobTitle={pendingClose.job.title}
          company={pendingClose.job.company}
          onConfirm={handleCloseConfirm}
          onCancel={() => setPendingClose(null)}
        />
      )}

      {/* Toast notifications */}
      <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="flex items-center gap-3 rounded-xl border border-green-100 bg-white px-4 py-3 shadow-lg animate-in slide-in-from-right-4"
          >
            <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-green-100">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#16a34a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </span>
            <div>
              <p className="text-xs font-semibold text-gray-900">{toast.title}</p>
              <p className="text-xs text-gray-400">{toast.company} added to pipeline</p>
            </div>
            <button
              onClick={() => setToasts((t) => t.filter((x) => x.id !== toast.id))}
              className="ml-1 text-gray-300 hover:text-gray-500"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
