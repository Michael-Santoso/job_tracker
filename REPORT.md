# ApplyPilot — PA-as-a-Service Report

## Requirement Recap

> *Explore the principle of Personal Assistant (PA)-as-a-Service and build a software platform where PA capabilities are decomposed into independent services — like scheduling, and task management — that communicate via well-defined RESTful API calls. Demonstrate novel use of different APIs using AI agents with illustrative examples.*

---

## 1. PA-as-a-Service: What We Built

ApplyPilot is a cloud-based Personal Assistant for job seekers. Its core principle: **the user should not need to manually manage their job search** — the assistant monitors, decides, and acts on their behalf across scheduling, email, research, and task management, while the user retains full control over what gets sent or submitted.

The PA handles:
- Capturing job postings from any webpage via a browser extension
- Monitoring Gmail for recruiter emails and updating application statuses automatically
- Scheduling follow-up and interview events in Google Calendar
- Researching companies via web search
- Drafting cover letters tailored to each job description and the user's resume
- Surfacing stale applications, upcoming deadlines, and action priorities on request
- Accepting natural language commands and acting through a conversational interface

---

## 2. Service Decomposition

PA capabilities are split into **independent services**, each with its own REST API surface. The FastAPI backend acts as the orchestrator; services are logically separated with distinct route prefixes, data ownership, and responsibilities.

| Service | Route Prefix | Responsibility |
|---|---|---|
| **Job Tracker** | `GET/POST/PATCH/DELETE /api/jobs` | Core application records — store, update, delete, status history |
| **Capture Agent** | `POST /api/agent/process` | Screenshot ingestion → OCR → AI extraction → job record creation |
| **Chat Agent** | `POST /api/agent/chat/conversations/{id}/messages` | Natural language PA interface — ReAct reasoning loop over all tools |
| **Email Service** | `POST /api/integrations/email/sync` | Gmail sync → LLM email classification → status auto-update |
| **Calendar Service** | Called internally via agent and email service | Google Calendar event creation, triggered by agent reasoning or email detection |
| **Research Service** | `POST /api/research/query` | Company Q&A via Tavily web search + LLM synthesis |
| **Insights Service** | `GET /api/insights/status-flow` | Pipeline analytics — status transition counts for Sankey visualisation |
| **Scheduling Service** | `GET/POST/PATCH/DELETE /api/cycles` | Job search cycle management — scoped time periods for dashboard filtering |
| **Notifications Service** | `GET/PATCH /api/notifications` | In-app notifications for email sync changes and status updates |
| **Settings Service** | `GET/POST/DELETE /api/settings/resume` | Resume upload and extraction — feeds into cover letter generation |

Each service:
- Has its own router file (`routes/jobs.py`, `routes/chat.py`, etc.)
- Communicates only through well-defined request/response schemas (Pydantic models)
- Is independently callable via HTTP — no direct Python cross-service imports at the business logic level
- Enforces per-user data isolation (`WHERE user_id = ?` on all queries)

---

## 3. AI Agent: Novel Use of APIs

### 3a. Dynamic ReAct Agent (Chat Interface)

The core of the PA is a **ReAct (Reason + Act) agent loop** — not a scripted pipeline. On every user message or email event, the agent:

1. Reads the message and available tool definitions
2. Reasons: *"What does the user need?"*
3. Emits a structured tool call
4. Receives the tool result
5. Reasons again with the updated context
6. Repeats up to 6 iterations until it can give a `FINAL_ANSWER`

This means the agent dynamically decides **which APIs to call and in what order**, based on the situation — not a fixed hardcoded sequence.

**Tools available to the agent:**

| Tool | API / Service Called |
|---|---|
| `get_jobs` | Internal DB (PostgreSQL via Supabase) |
| `update_job_status` | Internal DB + status history |
| `create_calendar_event` | **Google Calendar API** |
| `get_stale_applications` | Internal DB |
| `get_upcoming_deadlines` | Internal DB |
| `research_company` | **Tavily Search API** |
| `generate_cover_letter` | **Ollama LLM API** (local llama3.1) + Tavily for company context |
| `sync_gmail` | **Gmail API** → **Ollama LLM** for email classification |

### 3b. Email Listener (Passive, Automatic)

When Gmail is connected, the system syncs on page load and on demand:

1. **Gmail API** — batch fetches email metadata since last sync (single HTTP call, not N+1)
2. **Ollama LLM** — classifies each email against tracked jobs: interview invite? Offer? Rejection?
3. **Internal DB** — updates application status, records history entry
4. **Google Calendar API** — creates interview or deadline events automatically
5. **Notifications Service** — creates in-app notification for each detected change

No user action required. The PA detects and acts. The user sees what changed in the notification bell and chat thread.

### 3c. Job Capture Agent (Extension → Backend)

1. **Browser Extension** — captures full-page screenshot from any job posting page
2. **Ollama Vision/Text LLM** — cleans noise (navbars, ads) then extracts structured fields (title, company, salary, deadline, requirements) in JSON mode
3. **Tavily Search API** — researches the company in parallel
4. **Google Calendar API** — creates a follow-up reminder 7 days out
5. **Ollama LLM** — drafts a tailored cover letter using the job description + company research + uploaded resume

All five happen automatically from a single browser click.

### 3d. Cover Letter Generation

Cover letters are generated in two ways:
- **Automatically at capture time** — triggered by the extension, runs in background
- **On demand** — "Regenerate Cover Letter" button in the job detail page calls `POST /api/jobs/{id}/regenerate-cover-letter`, which reads the job description and the user's uploaded resume to produce a tailored draft

---

## 4. Illustrative Agent Examples

### Example 1 — "What should I work on today?"
```
User:      "What should I work on today?"

Agent →    get_stale_applications(days=7)
Result:    "Stripe SWE — 9 days inactive (applied)"
           "Shopify PM — 12 days inactive (applied)"

Agent →    get_upcoming_deadlines(days=7)
Result:    "Airbnb Backend — deadline 2026-04-14"

Agent →    FINAL_ANSWER:
"Here's your priority list:
1. Airbnb Backend — deadline in 4 days, consider following up
2. Shopify PM — 12 days with no update, worth a check-in
3. Stripe SWE — 9 days inactive"
```

### Example 2 — Email arrives: interview invite
```
[Auto-triggered on Gmail sync]

Gmail API → fetches emails since last sync (1 batch request)
Ollama   → classifies: "Stripe — interview invitation"
DB       → updates Stripe application: applied → interview
Calendar → creates event: "Interview: Stripe SWE — Tuesday Apr 15 2pm"
Notifs   → creates in-app notification: "Stripe moved to Interview"

Chat notification:
"Email sync detected 1 update:
• Stripe — applied → interview (email: 'Invitation to Interview')"
[action card shown in UI]
```

### Example 3 — "Prep me for my Google interview Thursday"
```
User:   "Help me prep for my Google interview Thursday"

Agent → get_jobs(company="Google")
Result: id=abc, "Software Engineer", Google, status=interview

Agent → research_company("Google")
Result: [Tavily summary: culture, values, recent news]

Agent → FINAL_ANSWER:
"Here's your Google prep brief:
- Role: Software Engineer
- Google's current focus areas: AI/ML infrastructure, Cloud...
- Known interview format: 4-5 technical rounds...
- Your requirements match: Python, distributed systems..."
```

### Example 4 — "Generate a cover letter for my Stripe application"
```
User:   "Generate a cover letter for my Stripe application"

Agent → get_jobs(company="Stripe")
Result: id=xyz, "Backend Engineer", Stripe

Agent → generate_cover_letter(job_id="xyz")
  → Tavily: researches Stripe culture/mission
  → Ollama: drafts cover letter using job description + research + resume
  → Saves to DB

Agent → FINAL_ANSWER:
"Cover letter drafted for Backend Engineer at Stripe.
You can review and edit it in the job detail page."
[action card: cover_letter_generated]
```

---

## 5. Full REST API Reference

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
PATCH  /api/research/messages/{id}/tag   Tag answer to a specific job

── Insights Service ─────────────────────────────────────────────────
GET    /api/insights/status-flow          Status transition counts (Sankey chart)

── Scheduling / Cycles Service ──────────────────────────────────────
GET    /api/cycles                        List job search cycles
POST   /api/cycles                        Create cycle
PATCH  /api/cycles/{id}                   Update cycle
DELETE /api/cycles/{id}                   Delete cycle
POST   /api/cycles/{id}/activate          Set active cycle (filters whole dashboard)
POST   /api/cycles/deactivate             Clear active cycle (show all time)
GET    /api/cycles/active                 Get currently active cycle
GET    /api/cycles/preferences            Get user preferences
PATCH  /api/cycles/preferences            Update user preferences

── Notifications ────────────────────────────────────────────────────
GET    /api/notifications                 List notifications (newest first, limit 50)
GET    /api/notifications/unread-count    Unread count
PATCH  /api/notifications/{id}/read      Mark as read
PATCH  /api/notifications/read-all       Mark all as read

── Settings ─────────────────────────────────────────────────────────
POST   /api/settings/resume               Upload resume (PDF/TXT), extract text
GET    /api/settings/resume               Get resume text
DELETE /api/settings/resume               Delete resume

── Auth ─────────────────────────────────────────────────────────────
GET    /api/auth/me                       Verify JWT, return user info
```

---

## 6. External APIs Used

| API | Role | Novel Usage |
|---|---|---|
| **Gmail API** | Email monitoring | Batch metadata fetch → LLM classification → auto-status update. Never sends email on user's behalf. First-connect timestamp prevents historical inbox scan. |
| **Google Calendar API** | Event creation | Auto-creates follow-up, interview, and deadline events triggered by agent reasoning or email detection — not just by user action. |
| **Tavily Search API** | Company research | Agent-invoked dynamically — only called when the agent judges research is relevant. Also used during cover letter generation to pull company context. |
| **Ollama (llama3.1 / llava)** | Local LLM | Runs locally — zero API cost. Used for screenshot extraction (JSON mode), email classification, cover letter generation, and ReAct agent reasoning. |

---

## 7. Tech Stack Summary

| Layer | Technology |
|---|---|
| Frontend | Next.js 14, Tailwind CSS, SWR, @hello-pangea/dnd |
| Backend | FastAPI (Python), async SQLAlchemy |
| Database | PostgreSQL via Supabase |
| Auth | Supabase Auth (Google OAuth) |
| AI / LLM | Ollama (llama3.1 text, llava vision) — runs locally |
| Email | Gmail API (Google OAuth) |
| Calendar | Google Calendar API |
| Web Search | Tavily API |
| Extension | Chrome Manifest V3 |

---

## 8. Design Principles

- **No email sending** — the PA observes and organises, never speaks on the user's behalf
- **No auto-application** — all submissions are user-initiated
- **Local AI** — Ollama keeps all LLM calls on-device; no data sent to a third-party model provider
- **Efficient API use** — Gmail uses batch requests + date-bounded queries; Tavily is called only when the agent deems research necessary
- **Per-user isolation** — every query is scoped to the authenticated user's ID
- **Graceful degradation** — Google Calendar is optional; events are saved locally if not connected
