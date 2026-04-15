import logging
import uuid
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from openai import AsyncOpenAI

logger = logging.getLogger(__name__)
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import current_user_id
from app.config import settings
from app.database import get_db
from app.models import (
    AiDraftResponse,
    CalendarEventResponse,
    CreateCalendarEventRequest,
    CreateJobRequest,
    CreateNoteRequest,
    JobApplicationResponse,
    JobApplicationDetailResponse,
    NoteResponse,
    StatusHistoryEntryResponse,
    TimelineJobResponse,
    UpdateJobRequest,
)
from app.orm_models import AiDraft, CalendarEvent, JobApplication, JobStatusHistory, Note, UserPreference
from app.services.google_calendar import create_calendar_event

router = APIRouter()
_llm = AsyncOpenAI(base_url=settings.ollama_openai_base_url, api_key="ollama")


@router.get("", response_model=List[JobApplicationResponse])
async def list_jobs(
    status: Optional[str] = None,
    start_date: Optional[datetime] = None,
    end_date: Optional[datetime] = None,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    q = select(JobApplication).where(JobApplication.user_id == user_id)
    if status:
        q = q.where(JobApplication.status == status)
    if end_date:
        # Include jobs created before cycle end that are still active OR created within the cycle
        from sqlalchemy import or_, and_
        q = q.where(JobApplication.created_at <= end_date)
        if start_date:
            q = q.where(
                or_(
                    JobApplication.created_at >= start_date,
                    JobApplication.status != "closed",
                )
            )
    q = q.order_by(JobApplication.created_at.desc())
    result = await db.execute(q)
    return result.scalars().all()


@router.post("", response_model=JobApplicationResponse)
async def create_job(
    body: CreateJobRequest,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    job = JobApplication(**body.model_dump(exclude_none=True), user_id=user_id)
    db.add(job)
    await db.flush()
    db.add(JobStatusHistory(job_id=job.id, user_id=user_id, from_status=None, to_status=job.status))
    await db.flush()
    await db.refresh(job)
    return job


@router.get("/check-url")
async def check_url_exists(
    url: str,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(JobApplication).where(
            JobApplication.user_id == user_id,
            JobApplication.job_url == url,
        )
    )
    exists = result.scalar_one_or_none() is not None
    return {"exists": exists}


@router.get("/timeline", response_model=List[TimelineJobResponse])
async def get_timeline(
    start_date: Optional[datetime] = None,
    end_date: Optional[datetime] = None,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    q = select(JobApplication).where(JobApplication.user_id == user_id).order_by(JobApplication.created_at)
    if end_date:
        from sqlalchemy import or_
        q = q.where(JobApplication.created_at <= end_date)
        if start_date:
            q = q.where(
                or_(
                    JobApplication.created_at >= start_date,
                    JobApplication.status != "closed",
                )
            )
    jobs_result = await db.execute(q)
    jobs = jobs_result.scalars().all()

    hist_result = await db.execute(
        select(JobStatusHistory)
        .where(JobStatusHistory.user_id == user_id)
        .order_by(JobStatusHistory.changed_at)
    )
    all_history = hist_result.scalars().all()

    history_by_job: dict[str, list] = {}
    for h in all_history:
        key = str(h.job_id)
        history_by_job.setdefault(key, []).append(h)

    output = []
    for job in jobs:
        item = TimelineJobResponse.model_validate(job)
        item.status_history = [
            StatusHistoryEntryResponse.model_validate(h)
            for h in history_by_job.get(str(job.id), [])
        ]
        output.append(item)
    return output


@router.get("/{job_id}", response_model=JobApplicationDetailResponse)
async def get_job(
    job_id: uuid.UUID,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(JobApplication).where(
            JobApplication.id == job_id, JobApplication.user_id == user_id
        )
    )
    job = result.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    history_result = await db.execute(
        select(JobStatusHistory)
        .where(JobStatusHistory.job_id == job_id)
        .order_by(JobStatusHistory.changed_at)
    )
    history = history_result.scalars().all()

    detail = JobApplicationDetailResponse.model_validate(job)
    detail.status_history = [StatusHistoryEntryResponse.model_validate(h) for h in history]
    return detail


@router.patch("/{job_id}", response_model=JobApplicationResponse)
async def update_job(
    job_id: uuid.UUID,
    body: UpdateJobRequest,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(JobApplication).where(
            JobApplication.id == job_id, JobApplication.user_id == user_id
        )
    )
    job = result.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    data = body.model_dump(exclude_none=True)
    prev_status = job.status
    if data.get("status") == "applied" and not job.applied_at:
        data["applied_at"] = datetime.now(timezone.utc)
    data["updated_at"] = datetime.now(timezone.utc)

    for key, value in data.items():
        setattr(job, key, value)

    if data.get("status") and data["status"] != prev_status:
        db.add(JobStatusHistory(job_id=job.id, user_id=user_id, from_status=prev_status, to_status=data["status"]))

    await db.flush()
    await db.refresh(job)
    return job


@router.delete("/{job_id}")
async def delete_job(
    job_id: uuid.UUID,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(JobApplication).where(
            JobApplication.id == job_id, JobApplication.user_id == user_id
        )
    )
    job = result.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    await db.delete(job)
    return {"success": True}


@router.get("/{job_id}/drafts", response_model=List[AiDraftResponse])
async def list_drafts(
    job_id: uuid.UUID,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(AiDraft)
        .where(AiDraft.job_id == job_id, AiDraft.user_id == user_id)
        .order_by(AiDraft.created_at.desc())
    )
    return result.scalars().all()


@router.patch("/drafts/{draft_id}", response_model=AiDraftResponse)
async def update_draft(
    draft_id: uuid.UUID,
    body: dict,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(AiDraft).where(AiDraft.id == draft_id, AiDraft.user_id == user_id)
    )
    draft = result.scalar_one_or_none()
    if not draft:
        raise HTTPException(status_code=404, detail="Draft not found")
    for key, value in body.items():
        setattr(draft, key, value)
    draft.updated_at = datetime.now(timezone.utc)
    await db.flush()
    await db.refresh(draft)
    return draft


# ── Notes ─────────────────────────────────────────────────────────────────────

@router.put("/{job_id}/note", response_model=NoteResponse)
async def upsert_note(
    job_id: uuid.UUID,
    body: CreateNoteRequest,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """Create or replace the single note for a job."""
    result = await db.execute(
        select(JobApplication).where(JobApplication.id == job_id, JobApplication.user_id == user_id)
    )
    if not result.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Job not found")

    note_result = await db.execute(
        select(Note).where(Note.job_id == job_id, Note.user_id == user_id)
    )
    note = note_result.scalars().first()

    if note:
        note.content = body.content
        note.updated_at = datetime.now(timezone.utc)
    else:
        note = Note(job_id=job_id, user_id=user_id, content=body.content)
        db.add(note)

    await db.flush()
    await db.refresh(note)
    return note


# ── Calendar events ───────────────────────────────────────────────────────────

@router.post("/{job_id}/events", response_model=CalendarEventResponse)
async def create_event(
    job_id: uuid.UUID,
    body: CreateCalendarEventRequest,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(JobApplication).where(JobApplication.id == job_id, JobApplication.user_id == user_id)
    )
    if not result.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Job not found")

    event = CalendarEvent(
        job_id=job_id,
        user_id=user_id,
        title=body.title,
        scheduled_at=body.scheduled_at,
        type=body.type,
        description=body.description or "",
    )
    db.add(event)
    await db.flush()

    try:
        gcal = await create_calendar_event(
            user_id,
            {
                "title": body.title,
                "scheduled_at": body.scheduled_at.isoformat(),
                "description": body.description or "",
            },
            db,
        )
        event.google_event_id = gcal.get("id")
    except Exception as exc:
        logger.warning("Google Calendar event creation skipped: %s", exc)

    await db.flush()
    await db.refresh(event)
    return event


# ── Cover letter regeneration ─────────────────────────────────────────────────

@router.post("/{job_id}/regenerate-cover-letter", response_model=AiDraftResponse)
async def regenerate_cover_letter(
    job_id: uuid.UUID,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    job_result = await db.execute(
        select(JobApplication).where(JobApplication.id == job_id, JobApplication.user_id == user_id)
    )
    job = job_result.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    # Fetch resume if available
    pref_result = await db.execute(
        select(UserPreference).where(UserPreference.user_id == user_id)
    )
    pref = pref_result.scalar_one_or_none()
    resume_text = pref.resume_text if pref else None

    job_context = f"Role: {job.title}\nCompany: {job.company}"
    if job.location:
        job_context += f"\nLocation: {job.location}"
    if job.description:
        job_context += f"\n\nJob description:\n{job.description[:2000]}"
    if job.requirements:
        job_context += f"\n\nRequirements:\n" + "\n".join(f"- {r}" for r in job.requirements[:20])

    resume_section = f"\n\nCandidate resume:\n{resume_text[:3000]}" if resume_text else ""

    prompt = (
        f"Write a professional cover letter for this job application.\n\n"
        f"{job_context}{resume_section}\n\n"
        "Write the full cover letter only — no preamble, no explanation."
    )

    try:
        resp = await _llm.chat.completions.create(
            model=settings.ollama_text_model,
            messages=[{"role": "user", "content": prompt}],
        )
        content = resp.choices[0].message.content or ""
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"LLM unavailable: {e}")

    # Upsert cover letter draft
    draft_result = await db.execute(
        select(AiDraft).where(
            AiDraft.job_id == job_id,
            AiDraft.user_id == user_id,
            AiDraft.type == "cover_letter",
        )
    )
    draft = draft_result.scalar_one_or_none()
    if draft:
        draft.content = content
        draft.updated_at = datetime.now(timezone.utc)
    else:
        draft = AiDraft(job_id=job_id, user_id=user_id, type="cover_letter", content=content)
        db.add(draft)

    await db.flush()
    await db.refresh(draft)
    return draft
