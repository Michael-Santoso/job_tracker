# ApplyPilot — Job Application Tracker

AI-powered job tracker with Gmail sync, Google Calendar, cover letter generation, and a Chrome extension for one-click job capture.

---

## Prerequisites

- [Node.js](https://nodejs.org/) 18+
- [Python](https://python.org/) 3.11+
- [Ollama](https://ollama.ai/) running locally
- A [Supabase](https://supabase.com/) project
- A [Google Cloud](https://console.cloud.google.com/) project with OAuth credentials

---

## 1. Backend

### Setup

```bash
cd backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
```

### Environment

Copy `.env.example` to `backend/.env` and fill in the values:

```
SUPABASE_URL=https://your-project.supabase.co
DATABASE_URL=postgresql+asyncpg://...
DIRECT_URL=postgresql+asyncpg://...

GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...

OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_TEXT_MODEL=llama3.1
OLLAMA_VISION_MODEL=llava

TAVILY_API_KEY=
FRONTEND_URL=http://localhost:3000
```

### Database

Run migrations in order in the Supabase SQL editor:

```
supabase/migrations/001_initial_schema.sql
supabase/migrations/002_gmail_sync.sql
supabase/migrations/003_status_history.sql
supabase/migrations/004_research_messages.sql
supabase/migrations/005_close_reason.sql
supabase/migrations/006_notifications.sql
supabase/migrations/007_resume_notes_events.sql
```

### Ollama models

```bash
ollama pull llama3.1
ollama pull llava
```

### Run

```bash
cd backend
python run_backend.py
python -m uvicorn main:app --reload
# API available at http://localhost:8000
```

---

## 2. Frontend

```bash
cd frontend
npm install
```

Create `frontend/.env.local`:

```
NEXT_PUBLIC_API_URL=http://localhost:8000
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
NEXT_PUBLIC_GOOGLE_CLIENT_ID=your-google-client-id
```

```bash
npm run dev
# App available at http://localhost:3000
```

---

## 3. Chrome Extension

1. Open Chrome and go to `chrome://extensions/`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked** and select the `extension/` folder
4. Click the extension icon on any job posting page to capture it
5. On first use, paste your auth token (from Settings → Copy auth token) into the extension popup

---

## Features

- **Kanban board** — drag-and-drop job tracking across Saved → Applied → Interview → Offer → Closed
- **Gmail sync** — auto-detects interview invites, offers, and rejections; advances status automatically
- **Google Calendar** — auto-creates events for confirmed interviews; manual event creation per job
- **Cover letters** — AI-generated on capture, regenerate anytime with your resume as context
- **Resume** — upload PDF or text in Settings; used for all cover letter generation
- **Research chat** — AI + web search for company research, taggable to specific jobs
- **Notes** — per-job notes tab
- **Notifications** — in-app alerts for interviews, offers, and key status changes
- **Chrome extension** — one-click job capture from any job posting
