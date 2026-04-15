export type JobStatus = "saved" | "applied" | "interview" | "offer" | "closed";

export interface StatusHistoryEntry {
  id: string;
  from_status: string | null;
  to_status: string;
  changed_at: string;
}

export interface JobApplication {
  id: string;
  user_id: string;
  title: string;
  company: string;
  location?: string;
  salary_min?: number;
  salary_max?: number;
  salary_currency?: string;
  job_url?: string;
  description?: string;
  requirements?: string[];
  status: JobStatus;
  close_reason?: string;
  screenshot_url?: string;
  applied_at?: string;
  deadline?: string;
  created_at: string;
  updated_at: string;
  ai_drafts?: AiDraft[];
  calendar_events?: CalendarEvent[];
  notes?: Note[];
  status_history?: StatusHistoryEntry[];
}

export interface AiDraft {
  id: string;
  job_id: string;
  user_id: string;
  type: "cover_letter" | "email" | "notes";
  content: string;
  created_at: string;
  updated_at: string;
}

export interface CalendarEvent {
  id: string;
  job_id: string;
  user_id: string;
  google_event_id?: string;
  title: string;
  scheduled_at: string;
  type: "follow_up" | "interview" | "deadline";
}

export interface Note {
  id: string;
  job_id: string;
  content: string;
  created_at: string;
  updated_at: string;
}

export type ResearchSource = "llm" | "web" | "both";

export interface ResearchMessage {
  id: string;
  job_id: string | null;
  user_id: string;
  question: string;
  answer: string;
  source: ResearchSource;
  created_at: string;
}

export interface TimelineJob {
  id: string;
  title: string;
  company: string;
  status: JobStatus;
  created_at: string;
  updated_at: string;
  deadline?: string;
  applied_at?: string;
  status_history: StatusHistoryEntry[];
}

export interface JobCycle {
  id: string;
  user_id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
  created_at: string;
}

export interface UserPreference {
  active_cycle_id: string | null;
  last_viewed_page: string | null;
}

export const KANBAN_COLUMNS: { id: JobStatus; label: string; color: string }[] = [
  { id: "saved", label: "Saved", color: "bg-slate-100 border-slate-300" },
  { id: "applied", label: "Applied", color: "bg-blue-50 border-blue-300" },
  { id: "interview", label: "Interview", color: "bg-amber-50 border-amber-300" },
  { id: "offer", label: "Offer", color: "bg-green-50 border-green-300" },
  { id: "closed", label: "Closed", color: "bg-red-50 border-red-300" },
];
