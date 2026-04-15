import logging
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import current_user_id
from app.database import get_db
from app.orm_models import CalendarEvent, JobApplication, Notification, UserIntegration
from app.services.email_classifier import classify_emails
from app.services.gmail import fetch_recent_emails
from app.services.google_calendar import create_calendar_event

logger = logging.getLogger(__name__)
router = APIRouter()


class GoogleTokensRequest(BaseModel):
    access_token: str
    refresh_token: str | None = None
    expiry: datetime | None = None


@router.post("/google/tokens")
async def save_google_tokens(
    body: GoogleTokensRequest,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """
    Called by the frontend immediately after Google OAuth callback.
    Saves the Google provider tokens (access + refresh) so backend services
    (Calendar, Gmail) can use them without asking the user again.
    """
    now = datetime.now(timezone.utc)

    stmt = pg_insert(UserIntegration).values(
        user_id=user_id,
        google_access_token=body.access_token,
        google_refresh_token=body.refresh_token,
        google_token_expiry=body.expiry,
        gmail_last_synced_at=now,
    )
    stmt = stmt.on_conflict_do_update(
        index_elements=["user_id"],
        set_={
            "google_access_token": body.access_token,
            "google_refresh_token": body.refresh_token,
            "google_token_expiry": body.expiry,
            "gmail_last_synced_at": func.coalesce(
                UserIntegration.__table__.c.gmail_last_synced_at, now
            ),
        },
    )
    await db.execute(stmt)
    return {"success": True}


@router.get("/google/status")
async def google_status(
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(UserIntegration.google_access_token).where(
            UserIntegration.user_id == user_id
        )
    )
    token = result.scalar_one_or_none()
    return {"connected": bool(token)}


def _build_notification(change: dict) -> tuple[str, str, str]:
    """
    Return (type, title, body) for a detected status change.
    """
    company = change["company"]
    job_title = change["title"]
    new_status = change["new_status"]

    if new_status == "interview":
        if change.get("has_confirmed_datetime") and change.get("event_datetime"):
            # Confirmed time — calendar event will also be created
            notif_type = "interview_scheduled"
            title = f"Interview scheduled — {company}"
            body = f"{job_title} · Calendar event created"
        else:
            # Just a scheduling request
            notif_type = "interview_request"
            title = f"Interview request — {company}"
            body = f"{job_title} · {change.get('email_subject', '')}"
    elif new_status == "offer":
        notif_type = "offer"
        title = f"Offer received — {company}"
        body = f"{job_title} · {change.get('email_subject', '')}"
    elif new_status == "applied":
        notif_type = "applied"
        title = f"Application confirmed — {company}"
        body = f"{job_title}"
    else:
        notif_type = new_status
        title = f"Status update — {company}"
        body = f"{job_title} moved to {new_status}"

    return notif_type, title, body


@router.post("/email/sync")
async def sync_emails(
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """
    Read recent Gmail messages, match them to tracked jobs, and auto-advance
    statuses where the email clearly indicates a transition (interview invite,
    offer, rejection, etc.).

    For confirmed interview emails with a datetime: auto-creates a Google
    Calendar event and a persisted notification.
    For scheduling-request emails (no confirmed time): creates a notification only.
    Returns the list of changes made.
    """
    # Check Google is connected
    result = await db.execute(
        select(UserIntegration).where(UserIntegration.user_id == user_id)
    )
    integration = result.scalar_one_or_none()
    if not integration or not integration.google_access_token:
        raise HTTPException(status_code=400, detail="Google account not connected")

    # Fetch emails since last sync (or 30 days)
    since = integration.gmail_last_synced_at
    try:
        emails = await fetch_recent_emails(user_id, db, since=since)
    except Exception as e:
        logger.error("Gmail fetch failed for user %s: %s", user_id, e)
        raise HTTPException(status_code=502, detail=f"Gmail fetch failed: {e}")

    changes = []
    if emails:
        # Get all non-closed jobs for this user
        jobs_result = await db.execute(
            select(JobApplication).where(
                JobApplication.user_id == user_id,
                JobApplication.status != "closed",
            )
        )
        jobs = jobs_result.scalars().all()

        if jobs:
            job_dicts = [
                {"id": str(j.id), "company": j.company, "title": j.title, "status": j.status}
                for j in jobs
            ]
            try:
                changes = await classify_emails(emails, job_dicts)
            except Exception as e:
                logger.error("Email classification failed: %s", e)
                changes = []

            job_map = {str(j.id): j for j in jobs}
            for change in changes:
                job = job_map.get(change["job_id"])
                if not job:
                    continue

                # Apply status update
                job.status = change["new_status"]
                if change["new_status"] == "applied" and not job.applied_at:
                    job.applied_at = datetime.now(timezone.utc)

                # Create notification
                notif_type, notif_title, notif_body = _build_notification(change)
                db.add(Notification(
                    user_id=user_id,
                    job_id=job.id,
                    type=notif_type,
                    title=notif_title,
                    body=notif_body,
                ))

                # Auto-create calendar event only when interview has confirmed datetime
                if (
                    change["new_status"] == "interview"
                    and change.get("has_confirmed_datetime")
                    and change.get("event_datetime")
                ):
                    event_dt_str = change["event_datetime"]
                    try:
                        event_dt = datetime.fromisoformat(event_dt_str.replace("Z", "+00:00"))
                    except ValueError:
                        logger.warning("Could not parse event_datetime: %s", event_dt_str)
                        event_dt = None

                    if event_dt:
                        event_title = change.get("event_title") or f"Interview – {change['company']}"
                        cal_event = CalendarEvent(
                            job_id=job.id,
                            user_id=user_id,
                            title=event_title,
                            scheduled_at=event_dt,
                            description=f"Interview for {change['title']} at {change['company']}",
                            type="interview",
                        )
                        db.add(cal_event)

                        try:
                            gcal_result = await create_calendar_event(
                                user_id,
                                {
                                    "title": event_title,
                                    "scheduled_at": event_dt.isoformat(),
                                    "description": f"Interview for {change['title']} at {change['company']}",
                                },
                                db,
                            )
                            cal_event.google_event_id = gcal_result.get("id")
                        except Exception as e:
                            logger.warning(
                                "Google Calendar event creation failed for job %s: %s",
                                job.id, e,
                            )

            if changes:
                await db.flush()

    # Update last synced timestamp
    integration.gmail_last_synced_at = datetime.now(timezone.utc)
    await db.flush()

    return {
        "changes": changes,
        "emails_scanned": len(emails),
        "last_synced_at": integration.gmail_last_synced_at.isoformat(),
    }


@router.get("/email/sync-status")
async def email_sync_status(
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(
            UserIntegration.google_access_token,
            UserIntegration.gmail_last_synced_at,
        ).where(UserIntegration.user_id == user_id)
    )
    row = result.one_or_none()
    connected = bool(row and row.google_access_token)
    last_synced = row.gmail_last_synced_at.isoformat() if (row and row.gmail_last_synced_at) else None
    return {"connected": connected, "last_synced_at": last_synced}


@router.delete("/google")
async def google_disconnect(
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(UserIntegration).where(UserIntegration.user_id == user_id)
    )
    integration = result.scalar_one_or_none()
    if integration:
        integration.google_access_token = None
        integration.google_refresh_token = None
        integration.google_token_expiry = None
        await db.flush()
    return {"success": True}
