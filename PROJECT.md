# ApplyPilot — Job Search Personal Assistant

> A browser extension + cloud backend that helps users track internship and job applications from screenshots of job pages.

---

## Project Concept

A cloud-based personal assistant for job seekers that captures job postings from user screenshots, extracts relevant information, creates structured application records, and coordinates calendar, email, and task services to support the full application lifecycle.

**Why this approach is strong:**
- No scraping dependence — the user explicitly captures the page, so the system processes user-provided content only
- No unethical auto-application — the assistant is supportive (store, organize, remind, prepare), not deceptive
- AI-guided multi-service orchestration, not just text generation

---

## System Architecture

```
Browser Extension
      │
      ▼
Capture Service → OCR / Screenshot Processing
      │
      ▼
Job Parsing Service (AI)
      │
      ▼
Application Tracker (Supabase DB)
      │
      ├──► Calendar Service (Google Calendar)
      ├──► Email Service (Gmail)
      ├──► Research Service (Tavily)
      └──► Chat Agent (ReAct loop)
```

### Services

| Service | Responsibility |
|---|---|
| Capture Service | Browser extension sends screenshot + URL to backend |
| OCR / Parsing Service | Extracts text from screenshot; AI parses into structured fields |
| Application Tracker | Stores and manages all job application records and status |
| Calendar Service | Deadline reminders, interview scheduling, triggered by agent or email |
| Email Service | Syncs Gmail, detects recruiter emails, drafts follow-ups |
| Research Service | Company Q&A via Tavily web search + LLM synthesis |
| Chat Agent | ReAct reasoning loop — decides which tools to call and in what order |
| Insights Service | Status transition analytics (Sankey chart) |
| Scheduling Service | Job search cycle management |
| Notifications Service | In-app notifications for email sync and status changes |

---

## Built Features

### Browser Extension
- [x] Full-page screenshot capture from any job posting page
- [x] Sends screenshot + URL to backend for AI processing
- [x] Auto-creates a structured job record in the tracker
- [x] Auth token pairing with the web app

### Dashboard (/)
- [x] Kanban board: Saved → Applied → Interview → Offer → Closed
- [x] Drag-and-drop status updates with optimistic UI + revert on error
- [x] Per-column card counts
- [x] Auto-refresh every 8 seconds
- [x] Search bar — filter by title, company, location
- [x] Fixed-height columns with per-column scroll (100–200+ jobs)
- [x] Assistant widget — shows latest message, links to chat
- [x] Stale cycle banner warning
- [x] Add Job modal (manual entry)

### Job Detail Page (/jobs/[id])
- [x] Overview tab — description, requirements, screenshot, salary, location, URL link
- [x] Cover Letter tab — AI-generated draft with rich text editing and save
- [x] Research/Notes tab — editable note with save
- [x] Calendar tab — lists linked events with Google Calendar sync status
- [x] Add calendar event form (title, date, type)
- [x] Edit job fields modal
- [x] Delete job
- [x] Regenerate cover letter button (calls AI with job description + resume)

### Chat Assistant (/assistant)
- [x] Multi-conversation sidebar (create, delete, select)
- [x] ReAct agent loop — reasons over tools, calls APIs, returns synthesized answer
- [x] Inline action cards (status updates, calendar events, cover letter generation)
- [x] Suggested prompts on empty state
- [x] Persistent conversation history

### Research (/research)
- [x] Q&A interface with three modes: web search, LLM only, hybrid
- [x] Tag answers to specific jobs for later reference
- [x] Full research history

### Insights (/insights)
- [x] Sankey diagram of status flow (Saved → Applied → Interview → Offer / Closed)
- [x] Stats cards: Total tracked, Interviews, Interview rate %, Offers

### Timeline (/timeline)
- [x] Per-job status history visualization
- [x] Overall timeline across all jobs

### Email Integration
- [x] Gmail sync — batch fetches emails, classifies with LLM, auto-updates statuses
- [x] Auto-creates Google Calendar events on interview detection
- [x] First-connect timestamp prevents historical inbox scan
- [x] Sync status indicator + manual sync trigger

### Notifications
- [x] In-app notification bell with unread count
- [x] Notifications created on email sync status changes
- [x] Mark as read / mark all read

### Settings (/settings)
- [x] Google OAuth integration (Calendar + Gmail)
- [x] Resume upload (PDF/TXT) — text extracted and stored for cover letter generation
- [x] Email sync configuration + manual trigger
- [x] Job cycle management (create, activate, deactivate, delete)
- [x] Chrome extension auth token copy + API URL display

### Auth
- [x] Supabase authentication (Google OAuth login)
- [x] Per-user data isolation on all queries

---

## REST API

```
── Job Tracker ──────────────────────────────────────────────────────
GET    /api/jobs                          List jobs (filter: status, date range, cycle)
POST   /api/jobs                          Create job manually
GET    /api/jobs/{id}                     Get job detail with drafts, events, notes
PATCH  /api/jobs/{id}                     Update job fields or status
DELETE /api/jobs/{id}                     Delete job
GET    /api/jobs/check-url                Duplicate capture check
GET    /api/jobs/timeline                 Status history for all jobs
GET    /api/jobs/{id}/drafts              List AI drafts for a job
PATCH  /api/jobs/drafts/{id}              Update draft content
PUT    /api/jobs/{id}/note                Create or replace job note
POST   /api/jobs/{id}/events              Create calendar event
POST   /api/jobs/{id}/regenerate-cover-letter  Regenerate cover letter with AI

── Capture Agent ────────────────────────────────────────────────────
POST   /api/agent/process                 Screenshot → AI extract → job record

── Chat Agent ───────────────────────────────────────────────────────
POST   /api/agent/chat/conversations                     Create conversation
GET    /api/agent/chat/conversations                     List conversations
DELETE /api/agent/chat/conversations/{id}                Delete conversation
GET    /api/agent/chat/conversations/{id}/messages       Get message history
POST   /api/agent/chat/conversations/{id}/messages       Send message → agent responds
GET    /api/agent/chat/latest-message                    Latest message (dashboard widget)

── Email Service ────────────────────────────────────────────────────
POST   /api/integrations/email/sync       Trigger Gmail sync → classify → update statuses
GET    /api/integrations/email/sync-status Connected status + last sync timestamp

── Google Integration ───────────────────────────────────────────────
POST   /api/integrations/google/tokens    Save OAuth tokens on connect
GET    /api/integrations/google/status    Check if Google connected
DELETE /api/integrations/google           Disconnect

── Research Service ─────────────────────────────────────────────────
POST   /api/research/query                Ask question (web / LLM / hybrid)
GET    /api/research/messages             Fetch research history
PATCH  /api/research/messages/{id}/tag   Tag answer to a job

── Insights Service ─────────────────────────────────────────────────
GET    /api/insights/status-flow          Status transition counts (Sankey chart)

── Scheduling / Cycles Service ──────────────────────────────────────
GET    /api/cycles                        List job search cycles
POST   /api/cycles                        Create cycle
PATCH  /api/cycles/{id}                   Update cycle
DELETE /api/cycles/{id}                   Delete cycle
POST   /api/cycles/{id}/activate          Set active cycle
POST   /api/cycles/deactivate             Clear active cycle
GET    /api/cycles/active                 Get currently active cycle
GET    /api/cycles/preferences            Get user preferences
PATCH  /api/cycles/preferences            Update user preferences (resume text, etc.)

── Notifications ────────────────────────────────────────────────────
GET    /api/notifications                 List notifications (limit 50)
GET    /api/notifications/unread-count    Unread count
PATCH  /api/notifications/{id}/read      Mark as read
PATCH  /api/notifications/read-all       Mark all as read

── Settings ─────────────────────────────────────────────────────────
POST   /api/settings/resume               Upload resume (PDF/TXT)
GET    /api/settings/resume               Get resume text
DELETE /api/settings/resume               Delete resume

── Auth ─────────────────────────────────────────────────────────────
GET    /api/auth/me                       Verify JWT, return user info
```

---

## Application Statuses

| Status | Meaning |
|---|---|
| `saved` | Captured but not yet applied |
| `applied` | Application submitted |
| `interview` | Interview scheduled or in progress |
| `offer` | Offer received |
| `closed` | Rejected, withdrawn, or expired |

---

## Known Limitations

- Screenshot extraction may fail on image-heavy pages or unusual layouts
- Pages with JavaScript-rendered content may be partially captured
- Email sync relies on LLM keyword matching — nuanced rejections may not always be detected
- Calendar sync requires Google OAuth setup per user
- No push notifications — notifications are in-app only

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 14, Tailwind CSS, SWR, @hello-pangea/dnd |
| Auth | Supabase Auth (Google OAuth) |
| Database | Supabase (PostgreSQL), async SQLAlchemy |
| Backend | FastAPI (Python) |
| AI / LLM | Ollama (llama3.1 text, llava vision) — runs locally |
| Email | Gmail API |
| Calendar | Google Calendar API |
| Web Search | Tavily API |
| Extension | Chrome Extension (Manifest V3) |
