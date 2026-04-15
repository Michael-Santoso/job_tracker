import { getToken } from "@/lib/auth";
import type { JobApplication, JobStatus, AiDraft, TimelineJob, JobCycle, UserPreference } from "@/types";

async function authHeader(): Promise<Record<string, string>> {
  const token = await getToken();
  if (!token) throw new Error("Not authenticated");
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

// ── Jobs ─────────────────────────────────────────────────────────────────────

export async function fetchJobs(status?: JobStatus, startDate?: string, endDate?: string): Promise<JobApplication[]> {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (startDate) params.set("start_date", startDate);
  if (endDate) params.set("end_date", endDate);
  const url = `${BASE}/api/jobs${params.toString() ? "?" + params.toString() : ""}`;
  const res = await fetch(url, { headers: await authHeader() });
  if (!res.ok) throw new Error("Failed to fetch jobs");
  return res.json();
}

export async function fetchJob(id: string): Promise<JobApplication> {
  const res = await fetch(`${BASE}/api/jobs/${id}`, { headers: await authHeader() });
  if (!res.ok) throw new Error("Failed to fetch job");
  return res.json();
}

export async function updateJobStatus(id: string, status: JobStatus): Promise<JobApplication> {
  const res = await fetch(`${BASE}/api/jobs/${id}`, {
    method: "PATCH",
    headers: await authHeader(),
    body: JSON.stringify({ status }),
  });
  if (!res.ok) throw new Error("Failed to update job");
  return res.json();
}

export interface PatchJobBody {
  title?: string;
  company?: string;
  location?: string;
  job_url?: string;
  salary_min?: number | null;
  salary_max?: number | null;
  salary_currency?: string;
  description?: string;
  deadline?: string | null;
  status?: string;
  close_reason?: string;
}

export async function patchJob(
  id: string,
  data: PatchJobBody
): Promise<JobApplication> {
  const res = await fetch(`${BASE}/api/jobs/${id}`, {
    method: "PATCH",
    headers: await authHeader(),
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error("Failed to update job");
  return res.json();
}

export async function deleteJob(id: string): Promise<void> {
  await fetch(`${BASE}/api/jobs/${id}`, { method: "DELETE", headers: await authHeader() });
}

export async function updateDraft(draftId: string, content: string): Promise<AiDraft> {
  const res = await fetch(`${BASE}/api/jobs/drafts/${draftId}`, {
    method: "PATCH",
    headers: await authHeader(),
    body: JSON.stringify({ content }),
  });
  if (!res.ok) throw new Error("Failed to update draft");
  return res.json();
}

export interface EmailSyncChange {
  job_id: string;
  company: string;
  title: string;
  old_status: string;
  new_status: string;
  email_subject: string;
  reason: string;
}

export interface EmailSyncResult {
  changes: EmailSyncChange[];
  emails_scanned: number;
  last_synced_at: string;
}

export interface EmailSyncStatus {
  connected: boolean;
  last_synced_at: string | null;
}

export async function syncEmails(): Promise<EmailSyncResult> {
  const res = await fetch(`${BASE}/api/integrations/email/sync`, {
    method: "POST",
    headers: await authHeader(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail ?? "Email sync failed");
  }
  return res.json();
}

export async function getEmailSyncStatus(): Promise<EmailSyncStatus> {
  const res = await fetch(`${BASE}/api/integrations/email/sync-status`, {
    headers: await authHeader(),
  });
  if (!res.ok) throw new Error("Failed to fetch sync status");
  return res.json();
}

// ── Jobs (create) ─────────────────────────────────────────────────────────────

export interface CreateJobBody {
  title: string;
  company: string;
  location?: string;
  status?: string;
  job_url?: string;
  description?: string;
  salary_min?: number;
  salary_max?: number;
  salary_currency?: string;
}

export async function createJob(body: CreateJobBody): Promise<JobApplication> {
  const res = await fetch(`${BASE}/api/jobs`, {
    method: "POST",
    headers: await authHeader(),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error("Failed to create job");
  return res.json();
}

// ── Research ──────────────────────────────────────────────────────────────────

import type { ResearchMessage, ResearchSource } from "@/types";

export async function queryResearch(
  question: string,
  source: ResearchSource,
  jobId?: string
): Promise<ResearchMessage> {
  const res = await fetch(`${BASE}/api/research/query`, {
    method: "POST",
    headers: await authHeader(),
    body: JSON.stringify({ question, source, job_id: jobId ?? null }),
  });
  if (!res.ok) throw new Error("Research query failed");
  return res.json();
}

export async function fetchResearchMessages(jobId?: string): Promise<ResearchMessage[]> {
  const url = jobId
    ? `${BASE}/api/research/messages?job_id=${jobId}`
    : `${BASE}/api/research/messages`;
  const res = await fetch(url, { headers: await authHeader() });
  if (!res.ok) throw new Error("Failed to fetch research messages");
  return res.json();
}

export async function tagResearchMessage(messageId: string, jobId: string): Promise<ResearchMessage> {
  const res = await fetch(`${BASE}/api/research/messages/${messageId}/tag`, {
    method: "PATCH",
    headers: await authHeader(),
    body: JSON.stringify({ job_id: jobId }),
  });
  if (!res.ok) throw new Error("Failed to tag message");
  return res.json();
}

export async function fetchTimeline(startDate?: string, endDate?: string): Promise<TimelineJob[]> {
  const params = new URLSearchParams();
  if (startDate) params.set("start_date", startDate);
  if (endDate) params.set("end_date", endDate);
  const url = `${BASE}/api/jobs/timeline${params.toString() ? "?" + params.toString() : ""}`;
  const res = await fetch(url, { headers: await authHeader() });
  if (!res.ok) throw new Error("Failed to fetch timeline");
  return res.json();
}

// ── Insights ──────────────────────────────────────────────────────────────────

export interface StatusTransition {
  from_status: string | null;
  to_status: string;
  count: number;
}

export interface StatusFlowData {
  transitions: StatusTransition[];
}

export async function fetchStatusFlow(): Promise<StatusFlowData> {
  const res = await fetch(`${BASE}/api/insights/status-flow`, {
    headers: await authHeader(),
  });
  if (!res.ok) throw new Error("Failed to fetch status flow");
  return res.json();
}

// ── Chat Agent ────────────────────────────────────────────────────────────────

export interface ChatAction {
  type: string;
  job_id?: string;
  company?: string;
  title?: string;
  old_status?: string;
  new_status?: string;
  event_type?: string;
  scheduled_at?: string;
  source?: string;
  email_subject?: string;
}

export interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  actions: ChatAction[] | null;
  created_at: string;
}

export interface ConversationItem {
  id: string;
  title: string;
  last_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface ChatResult {
  reply: string;
  actions: ChatAction[];
}

export interface LatestMessage {
  conversation_id: string | null;
  content: string | null;
  role: string | null;
  created_at: string | null;
}

export async function createConversation(): Promise<ConversationItem> {
  const res = await fetch(`${BASE}/api/agent/chat/conversations`, {
    method: "POST",
    headers: await authHeader(),
  });
  if (!res.ok) throw new Error("Failed to create conversation");
  return res.json();
}

export async function listConversations(): Promise<ConversationItem[]> {
  const res = await fetch(`${BASE}/api/agent/chat/conversations`, {
    headers: await authHeader(),
  });
  if (!res.ok) throw new Error("Failed to list conversations");
  return res.json();
}

export async function deleteConversation(id: string): Promise<void> {
  await fetch(`${BASE}/api/agent/chat/conversations/${id}`, {
    method: "DELETE",
    headers: await authHeader(),
  });
}

export async function getConversationMessages(conversationId: string): Promise<ChatMessageItem[]> {
  const res = await fetch(`${BASE}/api/agent/chat/conversations/${conversationId}/messages`, {
    headers: await authHeader(),
  });
  if (!res.ok) throw new Error("Failed to fetch messages");
  return res.json();
}

export async function sendChatMessage(conversationId: string, message: string): Promise<ChatResult> {
  const res = await fetch(`${BASE}/api/agent/chat/conversations/${conversationId}/messages`, {
    method: "POST",
    headers: await authHeader(),
    body: JSON.stringify({ message }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail ?? "Chat request failed");
  }
  return res.json();
}

export async function fetchLatestMessage(): Promise<LatestMessage> {
  const res = await fetch(`${BASE}/api/agent/chat/latest-message`, {
    headers: await authHeader(),
  });
  if (!res.ok) throw new Error("Failed to fetch latest message");
  return res.json();
}

export async function processScreenshot(
  screenshot: string,
  url: string,
  userBackground?: string
): Promise<{ job_id: string }> {
  const res = await fetch(`${BASE}/api/agent/process`, {
    method: "POST",
    headers: await authHeader(),
    body: JSON.stringify({ screenshot, url, user_background: userBackground }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail ?? "Agent processing failed");
  }
  return res.json();
}

// ── Cycles ────────────────────────────────────────────────────────────────────

export async function fetchCycles(): Promise<JobCycle[]> {
  const res = await fetch(`${BASE}/api/cycles`, { headers: await authHeader() });
  if (!res.ok) throw new Error("Failed to fetch cycles");
  return res.json();
}

export async function createCycle(body: { name: string; start_date: string; end_date: string }): Promise<JobCycle> {
  const res = await fetch(`${BASE}/api/cycles`, {
    method: "POST",
    headers: await authHeader(),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error("Failed to create cycle");
  return res.json();
}

export async function updateCycle(id: string, body: { name?: string; start_date?: string; end_date?: string }): Promise<JobCycle> {
  const res = await fetch(`${BASE}/api/cycles/${id}`, {
    method: "PATCH",
    headers: await authHeader(),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error("Failed to update cycle");
  return res.json();
}

export async function deleteCycle(id: string): Promise<void> {
  await fetch(`${BASE}/api/cycles/${id}`, { method: "DELETE", headers: await authHeader() });
}

export async function activateCycle(id: string): Promise<JobCycle> {
  const res = await fetch(`${BASE}/api/cycles/${id}/activate`, {
    method: "POST",
    headers: await authHeader(),
  });
  if (!res.ok) throw new Error("Failed to activate cycle");
  return res.json();
}

export async function deactivateCycle(): Promise<void> {
  await fetch(`${BASE}/api/cycles/deactivate`, { method: "POST", headers: await authHeader() });
}

export async function fetchActiveCycle(): Promise<JobCycle | null> {
  const res = await fetch(`${BASE}/api/cycles/active`, { headers: await authHeader() });
  if (!res.ok) return null;
  return res.json();
}

// ── Notes ─────────────────────────────────────────────────────────────────────

export async function upsertNote(jobId: string, content: string): Promise<{ id: string; content: string; updated_at: string }> {
  const res = await fetch(`${BASE}/api/jobs/${jobId}/note`, {
    method: "PUT",
    headers: await authHeader(),
    body: JSON.stringify({ content }),
  });
  if (!res.ok) throw new Error("Failed to save note");
  return res.json();
}

// ── Calendar events ───────────────────────────────────────────────────────────

export interface CreateEventBody {
  title: string;
  scheduled_at: string; // ISO
  type: "interview" | "follow_up" | "deadline";
  description?: string;
}

export async function createJobEvent(jobId: string, body: CreateEventBody) {
  const res = await fetch(`${BASE}/api/jobs/${jobId}/events`, {
    method: "POST",
    headers: await authHeader(),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error("Failed to create event");
  return res.json();
}

// ── Cover letter regeneration ─────────────────────────────────────────────────

export async function regenerateCoverLetter(jobId: string): Promise<import("@/types").AiDraft> {
  const res = await fetch(`${BASE}/api/jobs/${jobId}/regenerate-cover-letter`, {
    method: "POST",
    headers: await authHeader(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail ?? "Regeneration failed");
  }
  return res.json();
}

// ── Resume ────────────────────────────────────────────────────────────────────

export async function uploadResume(file: File): Promise<{ preview: string }> {
  const token = await import("@/lib/auth").then(m => m.getToken());
  if (!token) throw new Error("Not authenticated");
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${BASE}/api/settings/resume`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail ?? "Upload failed");
  }
  return res.json();
}

export async function getResume(): Promise<{ resume_text: string | null }> {
  const res = await fetch(`${BASE}/api/settings/resume`, { headers: await authHeader() });
  if (!res.ok) return { resume_text: null };
  return res.json();
}

export async function deleteResume(): Promise<void> {
  await fetch(`${BASE}/api/settings/resume`, { method: "DELETE", headers: await authHeader() });
}

// ── Notifications ─────────────────────────────────────────────────────────────

export interface AppNotification {
  id: string;
  job_id: string | null;
  type: string;
  title: string;
  body: string;
  read: boolean;
  created_at: string;
}

export async function fetchNotifications(): Promise<AppNotification[]> {
  const res = await fetch(`${BASE}/api/notifications`, { headers: await authHeader() });
  if (!res.ok) throw new Error("Failed to fetch notifications");
  return res.json();
}

export async function fetchUnreadCount(): Promise<number> {
  const res = await fetch(`${BASE}/api/notifications/unread-count`, { headers: await authHeader() });
  if (!res.ok) return 0;
  const data = await res.json();
  return data.count ?? 0;
}

export async function markNotificationRead(id: string): Promise<void> {
  await fetch(`${BASE}/api/notifications/${id}/read`, {
    method: "PATCH",
    headers: await authHeader(),
  });
}

export async function markAllNotificationsRead(): Promise<void> {
  await fetch(`${BASE}/api/notifications/read-all`, {
    method: "PATCH",
    headers: await authHeader(),
  });
}

