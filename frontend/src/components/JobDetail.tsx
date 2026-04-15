"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { fetchJob, deleteJob, upsertNote, createJobEvent, type CreateEventBody } from "@/lib/api";
import CoverLetterEditor from "./CoverLetterEditor";
import ResearchChat from "./ResearchChat";
import EditJobModal from "./EditJobModal";
import JobTimeline from "./JobTimeline";
import { closeReasonLabel } from "./CloseReasonModal";
import type { JobApplication } from "@/types";
import { KANBAN_COLUMNS } from "@/types";

type Tab = "overview" | "cover-letter" | "research" | "events" | "notes" | "timeline";

export default function JobDetail({ jobId }: { jobId: string }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("overview");
  const [editOpen, setEditOpen] = useState(false);

  // Notes state
  const [noteContent, setNoteContent] = useState<string | null>(null);
  const [noteSaving, setNoteSaving] = useState(false);
  const [noteLastSaved, setNoteLastSaved] = useState<string | null>(null);

  // Add event state
  const [showEventForm, setShowEventForm] = useState(false);
  const [eventForm, setEventForm] = useState({ title: "", date: "", time: "", type: "interview" as "interview" | "follow_up" | "deadline" });
  const [eventSaving, setEventSaving] = useState(false);
  const [eventError, setEventError] = useState("");

  const { data: job, mutate } = useSWR<JobApplication>(`job-${jobId}`, () => fetchJob(jobId), {
    onSuccess: (data) => {
      // Initialise note content from fetched job (only once)
      if (noteContent === null && data.notes?.length) {
        setNoteContent(data.notes[0].content);
        setNoteLastSaved(data.notes[0].updated_at);
      } else if (noteContent === null) {
        setNoteContent("");
      }
    },
  });

  if (!job) return <div className="p-8 text-gray-400">Loading…</div>;

  const coverLetter = job.ai_drafts?.find((d) => d.type === "cover_letter");
  const statusColor = KANBAN_COLUMNS.find((c) => c.id === job.status)?.color ?? "";

  async function handleDelete() {
    if (!job) return;
    if (!confirm("Delete this job application?")) return;
    await deleteJob(job.id);
    router.push("/");
  }

  async function handleSaveNote() {
    if (noteContent === null) return;
    setNoteSaving(true);
    try {
      const saved = await upsertNote(jobId, noteContent);
      setNoteLastSaved(saved.updated_at);
    } finally {
      setNoteSaving(false);
    }
  }

  async function handleAddEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!eventForm.title || !eventForm.date || !eventForm.time) return;
    setEventSaving(true);
    setEventError("");
    try {
      const scheduled_at = new Date(`${eventForm.date}T${eventForm.time}:00`).toISOString();
      const body: CreateEventBody = { title: eventForm.title, scheduled_at, type: eventForm.type };
      await createJobEvent(jobId, body);
      await mutate();
      setShowEventForm(false);
      setEventForm({ title: "", date: "", time: "", type: "interview" });
    } catch {
      setEventError("Failed to create event. Try again.");
    } finally {
      setEventSaving(false);
    }
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: "overview", label: "Overview" },
    { id: "timeline", label: "Timeline" },
    { id: "cover-letter", label: "Cover Letter" },
    { id: "notes", label: "Notes" },
    { id: "research", label: "Research" },
    { id: "events", label: "Calendar" },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Header */}
      <div className="card p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-brand-600">{job.company}</p>
            <h1 className="mt-0.5 text-2xl font-bold text-gray-900">{job.title}</h1>
            {job.location && <p className="mt-1 text-sm text-gray-500">{job.location}</p>}
            {job.salary_min && (
              <p className="mt-1 text-sm font-medium text-green-700">
                ${job.salary_min.toLocaleString()}
                {job.salary_max ? ` – $${job.salary_max.toLocaleString()}` : "+"}{" "}
                {job.salary_currency ?? "USD"}
              </p>
            )}
          </div>
          <div className="flex flex-col items-end gap-2">
            <span
              className={`rounded-full border px-3 py-1 text-xs font-semibold capitalize ${statusColor}`}
            >
              {job.status}
            </span>
            {job.close_reason && (
              <span className="rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-500">
                {closeReasonLabel(job.close_reason)}
              </span>
            )}
            {job.job_url && (
              <a
                href={job.job_url}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-brand-600 hover:underline"
              >
                View posting ↗
              </a>
            )}
            <button onClick={() => setEditOpen(true)} className="text-xs text-brand-600 hover:underline">
              Edit
            </button>
            <button onClick={handleDelete} className="text-xs text-red-500 hover:underline">
              Delete
            </button>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-gray-200">
        <nav className="flex gap-6">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`pb-3 text-sm font-medium transition-colors ${
                tab === t.id
                  ? "border-b-2 border-brand-600 text-brand-600"
                  : "text-gray-500 hover:text-gray-700"
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab content */}
      <div className="card p-6">
        {tab === "overview" && (
          <div className="space-y-6">
            {job.screenshot_url && (
              <div>
                <h3 className="mb-2 font-semibold text-gray-900">Screenshot</h3>
                <a
                  href={`${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"}${job.screenshot_url}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <img
                    src={`${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"}${job.screenshot_url}`}
                    alt="Job posting screenshot"
                    className="w-full rounded-lg border border-gray-200 shadow-sm hover:opacity-90 transition-opacity"
                  />
                </a>
              </div>
            )}
            {job.description && (
              <div>
                <h3 className="mb-2 font-semibold text-gray-900">Description</h3>
                <p className="whitespace-pre-wrap text-sm text-gray-700">{job.description}</p>
              </div>
            )}
            {job.requirements && job.requirements.length > 0 && (
              <div>
                <h3 className="mb-2 font-semibold text-gray-900">Requirements</h3>
                <ul className="space-y-1">
                  {job.requirements.map((r, i) => (
                    <li key={i} className="flex gap-2 text-sm text-gray-700">
                      <span className="text-brand-500">•</span> {r}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {tab === "timeline" && <JobTimeline job={job} />}

        {tab === "cover-letter" && (
          coverLetter ? (
            <CoverLetterEditor draft={coverLetter} jobId={jobId} onSave={() => mutate()} />
          ) : (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <p className="text-sm text-gray-400">No cover letter drafted yet.</p>
              <button
                onClick={async () => {
                  try {
                    await import("@/lib/api").then(m => m.regenerateCoverLetter(jobId));
                    mutate();
                  } catch { /* silent */ }
                }}
                className="btn-primary text-xs"
              >
                Generate cover letter
              </button>
            </div>
          )
        )}

        {tab === "research" && (
          <div style={{ minHeight: "460px", display: "flex", flexDirection: "column" }}>
            <ResearchChat
              jobId={job.id}
              jobTitle={job.title}
              jobCompany={job.company}
            />
          </div>
        )}

        {tab === "notes" && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-gray-900">Notes</h3>
              <button
                onClick={handleSaveNote}
                disabled={noteSaving}
                className="btn-primary text-xs px-3 py-1.5"
              >
                {noteSaving ? "Saving…" : "Save"}
              </button>
            </div>
            <textarea
              value={noteContent ?? ""}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Add notes about this job, interview prep, contacts, anything…"
              rows={14}
              className="w-full resize-y rounded-lg border border-gray-200 p-3 text-sm leading-relaxed text-gray-800 placeholder-gray-300 outline-none focus:border-brand-400 focus:ring-1 focus:ring-brand-400"
            />
            {noteLastSaved && (
              <p className="text-xs text-gray-400">
                Last saved {new Date(noteLastSaved).toLocaleString()}
              </p>
            )}
          </div>
        )}

        {tab === "events" && (
          <div className="space-y-4">
            {/* Event list */}
            <div className="space-y-2">
              {job.calendar_events?.length ? (
                job.calendar_events.map((ev) => (
                  <div key={ev.id} className="flex items-center gap-3 rounded-lg border border-gray-100 bg-gray-50 p-3">
                    <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md bg-white border border-gray-200">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-brand-600">
                        <rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
                      </svg>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 truncate">{ev.title}</p>
                      <p className="text-xs text-gray-500">
                        {new Date(ev.scheduled_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
                        <span className="mx-1.5 text-gray-300">·</span>
                        <span className="capitalize">{ev.type.replace("_", " ")}</span>
                      </p>
                    </div>
                    {ev.google_event_id && (
                      <span className="shrink-0 rounded-full bg-green-50 px-2 py-0.5 text-[10px] font-medium text-green-700">Synced</span>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-sm text-gray-400">No calendar events yet.</p>
              )}
            </div>

            {/* Add event button / inline form */}
            {!showEventForm ? (
              <button
                onClick={() => setShowEventForm(true)}
                className="flex items-center gap-2 rounded-lg border border-dashed border-gray-300 px-4 py-2.5 text-sm text-gray-500 transition-colors hover:border-brand-400 hover:text-brand-600 w-full"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                </svg>
                Add event
              </button>
            ) : (
              <form onSubmit={handleAddEvent} className="rounded-xl border border-gray-200 bg-gray-50 p-4 space-y-3">
                <p className="text-sm font-semibold text-gray-800">New event</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="label">Title</label>
                    <input
                      className="input"
                      placeholder="e.g. Technical Interview"
                      value={eventForm.title}
                      onChange={(e) => setEventForm((f) => ({ ...f, title: e.target.value }))}
                      required
                    />
                  </div>
                  <div>
                    <label className="label">Date</label>
                    <input
                      className="input"
                      type="date"
                      value={eventForm.date}
                      onChange={(e) => setEventForm((f) => ({ ...f, date: e.target.value }))}
                      required
                    />
                  </div>
                  <div>
                    <label className="label">Time</label>
                    <input
                      className="input"
                      type="time"
                      value={eventForm.time}
                      onChange={(e) => setEventForm((f) => ({ ...f, time: e.target.value }))}
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="label">Type</label>
                    <select
                      className="input"
                      value={eventForm.type}
                      onChange={(e) => setEventForm((f) => ({ ...f, type: e.target.value as typeof f.type }))}
                    >
                      <option value="interview">Interview</option>
                      <option value="follow_up">Follow-up</option>
                      <option value="deadline">Deadline</option>
                    </select>
                  </div>
                </div>
                {eventError && <p className="text-xs text-red-500">{eventError}</p>}
                <div className="flex gap-2 pt-1">
                  <button type="submit" disabled={eventSaving} className="btn-primary text-xs">
                    {eventSaving ? "Saving…" : "Add to calendar"}
                  </button>
                  <button type="button" onClick={() => { setShowEventForm(false); setEventError(""); }} className="btn-secondary text-xs">
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>

      {editOpen && (
        <EditJobModal
          job={job}
          onClose={() => setEditOpen(false)}
          onSaved={() => mutate()}
        />
      )}
    </div>
  );
}
