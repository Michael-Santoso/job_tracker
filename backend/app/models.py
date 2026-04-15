import uuid
from datetime import datetime
from enum import Enum
from typing import List, Optional

from pydantic import BaseModel, ConfigDict


# ── Enums ────────────────────────────────────────────────────────────────────

class JobStatus(str, Enum):
    saved = "saved"
    applied = "applied"
    interview = "interview"
    offer = "offer"
    closed = "closed"


# ── Request schemas ───────────────────────────────────────────────────────────

class CreateJobRequest(BaseModel):
    title: str
    company: str
    location: Optional[str] = None
    salary_min: Optional[int] = None
    salary_max: Optional[int] = None
    salary_currency: Optional[str] = "USD"
    job_url: Optional[str] = None
    description: Optional[str] = None
    requirements: Optional[List[str]] = []
    status: JobStatus = JobStatus.saved
    deadline: Optional[datetime] = None


class UpdateJobRequest(BaseModel):
    title: Optional[str] = None
    company: Optional[str] = None
    location: Optional[str] = None
    job_url: Optional[str] = None
    salary_min: Optional[int] = None
    salary_max: Optional[int] = None
    salary_currency: Optional[str] = None
    description: Optional[str] = None
    requirements: Optional[List[str]] = None
    status: Optional[JobStatus] = None
    close_reason: Optional[str] = None
    applied_at: Optional[datetime] = None
    deadline: Optional[datetime] = None


class ProcessScreenshotRequest(BaseModel):
    screenshot: str  # base64-encoded PNG (no data URI prefix)
    url: Optional[str] = None
    user_background: Optional[str] = None
    initial_status: str = "saved"  # "saved" or "applied"
    page_text: Optional[str] = None  # full DOM text, more reliable than OCR for scrollable pages


# ── Response schemas (from_attributes=True works with SQLAlchemy ORM objects) ─

class AiDraftResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    job_id: uuid.UUID
    user_id: uuid.UUID
    type: str
    content: str
    created_at: datetime
    updated_at: datetime


class CalendarEventResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    job_id: uuid.UUID
    user_id: uuid.UUID
    google_event_id: Optional[str] = None
    title: str
    scheduled_at: datetime
    description: Optional[str] = None
    type: str
    created_at: datetime


class NoteResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    job_id: uuid.UUID
    content: str
    created_at: datetime
    updated_at: datetime


class ResearchMessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    job_id: Optional[uuid.UUID] = None
    user_id: uuid.UUID
    question: str
    answer: str
    source: str
    created_at: datetime


class ResearchQueryRequest(BaseModel):
    question: str
    job_id: Optional[uuid.UUID] = None
    source: str = "llm"  # 'llm' | 'web' | 'both'


class ResearchTagRequest(BaseModel):
    job_id: uuid.UUID


class JobApplicationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    user_id: uuid.UUID
    title: str
    company: str
    location: Optional[str] = None
    salary_min: Optional[int] = None
    salary_max: Optional[int] = None
    salary_currency: Optional[str] = None
    job_url: Optional[str] = None
    description: Optional[str] = None
    requirements: Optional[List[str]] = []
    status: str
    close_reason: Optional[str] = None
    screenshot_url: Optional[str] = None
    applied_at: Optional[datetime] = None
    deadline: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    ai_drafts: List[AiDraftResponse] = []
    calendar_events: List[CalendarEventResponse] = []
    notes: List[NoteResponse] = []


class StatusHistoryEntryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    from_status: Optional[str]
    to_status: str
    changed_at: datetime


class JobApplicationDetailResponse(JobApplicationResponse):
    status_history: List[StatusHistoryEntryResponse] = []


class TimelineJobResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    title: str
    company: str
    status: str
    created_at: datetime
    updated_at: datetime
    deadline: Optional[datetime] = None
    applied_at: Optional[datetime] = None
    status_history: List[StatusHistoryEntryResponse] = []


# ── Job Cycles ────────────────────────────────────────────────────────────────

class CreateCycleRequest(BaseModel):
    name: str
    start_date: datetime
    end_date: datetime

class UpdateCycleRequest(BaseModel):
    name: Optional[str] = None
    start_date: Optional[datetime] = None
    end_date: Optional[datetime] = None

class CycleResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    user_id: uuid.UUID
    name: str
    start_date: datetime
    end_date: datetime
    is_active: bool
    created_at: datetime

class UserPreferenceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    active_cycle_id: Optional[uuid.UUID] = None
    last_viewed_page: Optional[str] = None


class CreateNoteRequest(BaseModel):
    content: str


class CreateCalendarEventRequest(BaseModel):
    title: str
    scheduled_at: datetime
    type: str = "interview"  # interview | follow_up | deadline
    description: Optional[str] = None
