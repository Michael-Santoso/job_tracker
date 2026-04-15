"use client";

import { useState, useEffect, useRef } from "react";
import useSWR from "swr";
import Navbar from "@/components/Navbar";
import { getToken } from "@/lib/auth";
import {
  syncEmails,
  getEmailSyncStatus,
  fetchCycles,
  createCycle,
  updateCycle,
  deleteCycle,
  uploadResume,
  getResume,
  deleteResume,
  type EmailSyncChange,
  type EmailSyncStatus,
} from "@/lib/api";
import { useCycle } from "@/context/CycleContext";
import type { JobCycle } from "@/types";

const STATUS_LABELS: Record<string, string> = {
  saved: "Saved",
  applied: "Applied",
  interview: "Interview",
  offer: "Offer",
  closed: "Closed",
};

const STATUS_COLORS: Record<string, string> = {
  applied: "text-blue-700 bg-blue-50",
  interview: "text-amber-700 bg-amber-50",
  offer: "text-green-700 bg-green-50",
  closed: "text-red-700 bg-red-50",
};

export default function SettingsPage() {
  const [tokenCopied, setTokenCopied] = useState(false);
  const [syncStatus, setSyncStatus] = useState<EmailSyncStatus | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [lastChanges, setLastChanges] = useState<EmailSyncChange[] | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Resume state
  const { data: resumeData, mutate: mutateResume } = useSWR("resume", getResume);
  const [resumeUploading, setResumeUploading] = useState(false);
  const [resumeError, setResumeError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Cycle state
  const { data: cycles = [], mutate: mutateCycles } = useSWR("cycles", fetchCycles);
  const { setActiveCycle } = useCycle();
  const [showCycleForm, setShowCycleForm] = useState(false);
  const [editingCycle, setEditingCycle] = useState<JobCycle | null>(null);
  const [cycleForm, setCycleForm] = useState({ name: "", start_date: "", end_date: "" });
  const [cycleSaving, setCycleSaving] = useState(false);
  const [cycleError, setCycleError] = useState<string | null>(null);

  async function handleSaveCycle() {
    setCycleSaving(true);
    setCycleError(null);
    try {
      const body = {
        name: cycleForm.name,
        start_date: new Date(cycleForm.start_date).toISOString(),
        end_date: new Date(cycleForm.end_date).toISOString(),
      };
      if (editingCycle) {
        await updateCycle(editingCycle.id, body);
      } else {
        await createCycle(body);
      }
      await mutateCycles();
      setShowCycleForm(false);
      setEditingCycle(null);
      setCycleForm({ name: "", start_date: "", end_date: "" });
    } catch (e: unknown) {
      setCycleError(e instanceof Error ? e.message : "Failed to save");
    } finally {
      setCycleSaving(false);
    }
  }

  async function handleActivateCycle(c: JobCycle) {
    await setActiveCycle(c);
    await mutateCycles();
  }

  async function handleDeactivateCycle() {
    await setActiveCycle(null);
    await mutateCycles();
  }

  async function handleDeleteCycle(id: string) {
    if (!confirm("Delete this cycle?")) return;
    await deleteCycle(id);
    await mutateCycles();
  }

  useEffect(() => {
    getEmailSyncStatus().then(setSyncStatus).catch(() => null);
  }, []);

  async function copyToken() {
    const token = await getToken();
    if (!token) return;
    await navigator.clipboard.writeText(token);
    setTokenCopied(true);
    setTimeout(() => setTokenCopied(false), 2000);
  }

  async function handleSync() {
    setSyncing(true);
    setSyncError(null);
    setLastChanges(null);
    try {
      const result = await syncEmails();
      setLastChanges(result.changes);
      setSyncStatus((prev) => ({ connected: prev?.connected ?? true, last_synced_at: result.last_synced_at }));
    } catch (e: unknown) {
      setSyncError(e instanceof Error ? e.message : "Sync failed");
    } finally {
      setSyncing(false);
    }
  }

  async function handleResumeUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setResumeUploading(true);
    setResumeError(null);
    try {
      await uploadResume(file);
      await mutateResume();
    } catch (err: unknown) {
      setResumeError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setResumeUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleDeleteResume() {
    if (!confirm("Remove your resume?")) return;
    await deleteResume();
    await mutateResume();
  }

  function formatDate(iso: string | null | undefined) {
    if (!iso) return null;
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="mx-auto max-w-3xl px-4 py-8 space-y-6">
        <div className="mb-2">
          <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
          <p className="mt-1 text-sm text-gray-500">Manage your integrations and account</p>
        </div>

        {/* Google Integration */}
        <div className="card p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-blue-50 ring-1 ring-blue-100">
              <svg width="18" height="18" viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg">
                <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" fill="#4285F4"/>
                <path d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z" fill="#34A853"/>
                <path d="M3.964 10.706A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.706V4.962H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.038l3.007-2.332z" fill="#FBBC05"/>
                <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.962L3.964 7.294C4.672 5.163 6.656 3.58 9 3.58z" fill="#EA4335"/>
              </svg>
            </div>
            <div>
              <h2 className="font-semibold text-gray-900">Google Integration</h2>
              <p className="mt-1 text-sm text-gray-500">
                Google Calendar and Gmail access was granted when you signed in with Google.
                No separate setup needed.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-lg bg-green-50 px-3 py-2">
            <span className="h-2 w-2 rounded-full bg-green-500" />
            <span className="text-sm font-medium text-green-700">Calendar &amp; Gmail connected</span>
          </div>
        </div>

        {/* Resume */}
        <div className="card p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-violet-50 ring-1 ring-violet-100">
              <svg className="h-4 w-4 text-violet-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="font-semibold text-gray-900">Resume</h2>
              <p className="mt-1 text-sm text-gray-500">
                Upload your resume so AI-generated cover letters are personalised to your background.
                PDF or plain text accepted.
              </p>
            </div>
          </div>

          {resumeData?.resume_text ? (
            <div className="space-y-3">
              <div className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
                <p className="text-xs font-medium text-gray-500 mb-1">Uploaded resume (preview)</p>
                <p className="text-xs text-gray-700 leading-relaxed line-clamp-4 whitespace-pre-wrap">
                  {resumeData.resume_text.slice(0, 400)}{resumeData.resume_text.length > 400 ? "…" : ""}
                </p>
              </div>
              <div className="flex gap-2">
                <button onClick={() => fileInputRef.current?.click()} disabled={resumeUploading} className="btn-secondary text-xs">
                  {resumeUploading ? "Uploading…" : "Replace"}
                </button>
                <button onClick={handleDeleteResume} className="text-xs text-red-500 hover:text-red-700 transition-colors">
                  Remove
                </button>
              </div>
            </div>
          ) : (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-gray-200 py-8 text-center transition-colors hover:border-brand-400 hover:bg-brand-50/30"
            >
              <svg className="h-8 w-8 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
              </svg>
              <p className="text-sm font-medium text-gray-600">{resumeUploading ? "Uploading…" : "Upload resume"}</p>
              <p className="text-xs text-gray-400">PDF or plain text</p>
            </div>
          )}

          {resumeError && <p className="text-sm text-red-600">{resumeError}</p>}
          <input ref={fileInputRef} type="file" accept=".pdf,.txt,.md" className="hidden" onChange={handleResumeUpload} />
        </div>

        {/* Email Sync */}
        <div className="card p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-indigo-50 ring-1 ring-indigo-100">
              <svg className="h-4 w-4 text-indigo-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="font-semibold text-gray-900">Email Sync</h2>
              <p className="mt-1 text-sm text-gray-500">
                Scan your Gmail for job-related emails and automatically advance application
                statuses (interview invites, offers, rejections).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <button
              onClick={handleSync}
              disabled={syncing || syncStatus?.connected === false}
              className="btn-primary text-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {syncing ? "Scanning…" : "Sync now"}
            </button>
            {syncStatus?.last_synced_at && (
              <span className="text-xs text-gray-400">
                Last synced {formatDate(syncStatus.last_synced_at)}
              </span>
            )}
          </div>

          {syncError && (
            <p className="text-sm text-red-600">{syncError}</p>
          )}

          {lastChanges !== null && (
            <div className="space-y-2">
              {lastChanges.length === 0 ? (
                <p className="text-sm text-gray-400">No status changes detected.</p>
              ) : (
                <>
                  <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">
                    {lastChanges.length} status update{lastChanges.length !== 1 ? "s" : ""} applied
                  </p>
                  <ul className="space-y-2">
                    {lastChanges.map((c, i) => (
                      <li key={i} className="flex items-start gap-3 rounded-lg border border-gray-100 p-3">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-gray-900 truncate">
                            {c.title} <span className="font-normal text-gray-500">at {c.company}</span>
                          </p>
                          <p className="text-xs text-gray-400 truncate mt-0.5">{c.email_subject}</p>
                          {c.reason && (
                            <p className="text-xs text-gray-500 mt-0.5">{c.reason}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 text-xs">
                          <span className="text-gray-400">{STATUS_LABELS[c.old_status] ?? c.old_status}</span>
                          <span className="text-gray-300">→</span>
                          <span className={`rounded-full px-2 py-0.5 font-medium ${STATUS_COLORS[c.new_status] ?? "text-gray-700 bg-gray-100"}`}>
                            {STATUS_LABELS[c.new_status] ?? c.new_status}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </div>

        {/* Job Cycles */}
        <div id="cycles" className="card p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-brand-50 ring-1 ring-brand-100">
                <svg className="h-4 w-4 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
                </svg>
              </div>
              <div>
                <h2 className="font-semibold text-gray-900">Job Cycles</h2>
                <p className="mt-1 text-sm text-gray-500">
                  Define named time windows for your job searches. The active cycle scopes everything — Kanban, Timeline, and Insights.
                </p>
              </div>
            </div>
            <button onClick={() => setShowCycleForm(true)} className="btn-primary shrink-0 text-xs">
              + Add Cycle
            </button>
          </div>

          {/* Add form */}
          {showCycleForm && (
            <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 space-y-3">
              <p className="text-sm font-medium text-gray-800">{editingCycle ? "Edit Cycle" : "New Cycle"}</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-3">
                  <label className="label">Name</label>
                  <input className="input" placeholder="e.g. Summer Intern 2026" value={cycleForm.name} onChange={e => setCycleForm(f => ({...f, name: e.target.value}))} />
                </div>
                <div>
                  <label className="label">Start Date</label>
                  <input className="input" type="date" value={cycleForm.start_date} onChange={e => setCycleForm(f => ({...f, start_date: e.target.value}))} />
                </div>
                <div>
                  <label className="label">End Date</label>
                  <input className="input" type="date" value={cycleForm.end_date} onChange={e => setCycleForm(f => ({...f, end_date: e.target.value}))} />
                </div>
              </div>
              {cycleError && <p className="text-xs text-red-500">{cycleError}</p>}
              <div className="flex gap-2">
                <button onClick={handleSaveCycle} disabled={cycleSaving} className="btn-primary text-xs">{cycleSaving ? "Saving…" : "Save"}</button>
                <button onClick={() => { setShowCycleForm(false); setEditingCycle(null); setCycleError(null); }} className="btn-secondary text-xs">Cancel</button>
              </div>
            </div>
          )}

          {/* List */}
          <div className="space-y-2">
            {cycles.length === 0 && !showCycleForm && (
              <p className="text-sm text-gray-400">No cycles yet. Add one to start scoping your job search.</p>
            )}
            {cycles.map((c: JobCycle) => (
              <div key={c.id} className={`flex items-center gap-3 rounded-lg border p-3 transition-colors ${c.is_active ? "border-brand-200 bg-brand-50" : "border-gray-100 bg-white"}`}>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-gray-900 truncate">{c.name}</p>
                    {c.is_active && <span className="rounded-full bg-brand-100 px-2 py-0.5 text-[10px] font-semibold text-brand-700">Active</span>}
                  </div>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {new Date(c.start_date).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"})}
                    {" – "}
                    {new Date(c.end_date).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"})}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {!c.is_active && (
                    <button onClick={() => handleActivateCycle(c)} className="text-xs text-brand-600 hover:underline">Set Active</button>
                  )}
                  {c.is_active && (
                    <button onClick={handleDeactivateCycle} className="text-xs text-gray-500 hover:underline">Deactivate</button>
                  )}
                  <button onClick={() => { setEditingCycle(c); setCycleForm({name: c.name, start_date: c.start_date.slice(0,10), end_date: c.end_date.slice(0,10)}); setShowCycleForm(true); }} className="text-xs text-gray-400 hover:text-gray-700">Edit</button>
                  <button onClick={() => handleDeleteCycle(c.id)} className="text-xs text-red-400 hover:text-red-600">Delete</button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Chrome Extension */}
        <div className="card p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-gray-100 ring-1 ring-gray-200">
              <svg
                className="h-4 w-4 text-gray-600"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                />
              </svg>
            </div>
            <div>
              <h2 className="font-semibold text-gray-900">Chrome Extension</h2>
              <p className="mt-1 text-sm text-gray-500">
                Copy your auth token and paste it into the extension popup to link it to your account.
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-3">
            <button onClick={copyToken} className="btn-secondary self-start text-xs">
              {tokenCopied ? "Copied!" : "Copy auth token"}
            </button>
            <p className="text-xs text-gray-400">
              Extension API URL:{" "}
              <code className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-gray-600">
                {process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"}
              </code>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
