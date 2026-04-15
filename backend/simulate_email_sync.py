"""
Simulate receiving two emails for a saved job:
  1. "Thank you for applying" → status: applied
  2. "Interview invite in 2 weeks" (with confirmed datetime) → status: interview + calendar event

Run from the backend directory:
    python simulate_email_sync.py

Or target a specific job:
    python simulate_email_sync.py --job-id <uuid>
"""

import asyncio
import argparse
import sys
from datetime import datetime, timedelta, timezone

# Make sure imports resolve from backend/
sys.path.insert(0, ".")

from sqlalchemy import select
from app.database import AsyncSessionLocal
from app.orm_models import CalendarEvent, JobApplication, JobStatusHistory, Notification
from app.services.email_classifier import classify_emails


def _two_weeks_from_now() -> str:
    dt = datetime.now(timezone.utc) + timedelta(weeks=2)
    # Set to 10:00 AM
    dt = dt.replace(hour=10, minute=0, second=0, microsecond=0)
    return dt.strftime("%a, %d %b %Y %H:%M:%S +0000")


def _two_weeks_iso() -> str:
    dt = datetime.now(timezone.utc) + timedelta(weeks=2)
    return dt.replace(hour=10, minute=0, second=0, microsecond=0).isoformat()


async def run(job_id_filter: str | None):
    async with AsyncSessionLocal() as db:

        # ── Find a saved job ──────────────────────────────────────────────────
        q = select(JobApplication).where(JobApplication.status == "saved")
        if job_id_filter:
            import uuid
            q = q.where(JobApplication.id == uuid.UUID(job_id_filter))
        q = q.order_by(JobApplication.created_at.desc()).limit(1)

        result = await db.execute(q)
        job = result.scalar_one_or_none()

        if not job:
            print("No saved job found. Add a job in Saved status first.")
            return

        print(f"\nTarget job: '{job.title}' at '{job.company}' (id={job.id})")
        print(f"    Current status: {job.status}\n")

        interview_dt_str = _two_weeks_iso()
        interview_date_human = (datetime.now(timezone.utc) + timedelta(weeks=2)).strftime("%A, %d %B %Y at 10:00 AM")

        # ── Two fake emails ───────────────────────────────────────────────────
        fake_emails = [
            {
                "message_id": "fake-001",
                "subject": f"Thank you for applying to {job.company}",
                "from_addr": f"careers@{job.company.lower().replace(' ', '')}.com",
                "snippet": (
                    f"Dear Candidate, thank you for submitting your application for the "
                    f"{job.title} position at {job.company}. We have received your application "
                    f"and will be reviewing it shortly."
                ),
                "date_str": datetime.now(timezone.utc).strftime("%a, %d %b %Y %H:%M:%S +0000"),
            },
            {
                "message_id": "fake-002",
                "subject": f"Interview Invitation – {job.title} at {job.company}",
                "from_addr": f"recruiting@{job.company.lower().replace(' ', '')}.com",
                "snippet": (
                    f"Hi, we are pleased to invite you for an interview for the {job.title} role "
                    f"at {job.company}. Your interview is confirmed for {interview_date_human} "
                    f"via video call. Please confirm your attendance by replying to this email."
                ),
                "date_str": _two_weeks_from_now(),
            },
        ]

        job_dicts = [{"id": str(job.id), "company": job.company, "title": job.title, "status": job.status}]

        print("Simulating email classification...\n")
        for i, e in enumerate(fake_emails):
            print(f"  [{i}] {e['subject']}")
            print(f"       From: {e['from_addr']}")
            print(f"       Snippet: {e['snippet'][:100]}...")
            print()

        changes = await classify_emails(fake_emails, job_dicts)

        if not changes:
            print("Classifier returned no changes. The LLM may not have matched the emails to the job.")
            print("Try again or check that Ollama is running.\n")
            return

        print(f"Classifier detected {len(changes)} change(s):\n")

        for change in changes:
            print(f"  → {change['old_status']} → {change['new_status']}")
            print(f"     Reason: {change['reason']}")
            if change.get("has_confirmed_datetime"):
                print(f"     Confirmed datetime: {change.get('event_datetime')}")
            print()

        # ── Apply changes ─────────────────────────────────────────────────────
        print("Applying changes to database...\n")

        for change in changes:
            if change["job_id"] != str(job.id):
                continue

            old_status = job.status
            job.status = change["new_status"]
            if change["new_status"] == "applied" and not job.applied_at:
                job.applied_at = datetime.now(timezone.utc)

            db.add(JobStatusHistory(
                job_id=job.id,
                user_id=job.user_id,
                from_status=old_status,
                to_status=change["new_status"],
            ))

            # Notification
            if change["new_status"] == "interview" and change.get("has_confirmed_datetime"):
                notif_type, title, body = "interview_scheduled", f"Interview scheduled — {job.company}", f"{job.title} · Calendar event created"
            elif change["new_status"] == "interview":
                notif_type, title, body = "interview_request", f"Interview request — {job.company}", job.title
            elif change["new_status"] == "offer":
                notif_type, title, body = "offer", f"Offer received — {job.company}", job.title
            elif change["new_status"] == "applied":
                notif_type, title, body = "applied", f"Application confirmed — {job.company}", job.title
            else:
                notif_type, title, body = change["new_status"], f"Status update — {job.company}", job.title

            db.add(Notification(
                user_id=job.user_id,
                job_id=job.id,
                type=notif_type,
                title=title,
                body=body,
            ))
            print(f"  Notification created: '{title}'")

            # Calendar event for confirmed interview
            if (
                change["new_status"] == "interview"
                and change.get("has_confirmed_datetime")
                and change.get("event_datetime")
            ):
                try:
                    event_dt = datetime.fromisoformat(change["event_datetime"].replace("Z", "+00:00"))
                except ValueError:
                    event_dt = datetime.now(timezone.utc) + timedelta(weeks=2)
                    event_dt = event_dt.replace(hour=10, minute=0, second=0, microsecond=0)

                event_title = change.get("event_title") or f"Interview – {job.company}"
                cal = CalendarEvent(
                    job_id=job.id,
                    user_id=job.user_id,
                    title=event_title,
                    scheduled_at=event_dt,
                    description=f"Interview for {job.title} at {job.company}",
                    type="interview",
                )
                db.add(cal)
                print(f"  Calendar event created: '{event_title}' on {event_dt.strftime('%A %d %B %Y at %H:%M UTC')}")

        await db.commit()
        print(f"\nDone. Reload the app and check '{job.company}' — status should now be '{job.status}'.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--job-id", help="Specific job UUID to target (optional)")
    args = parser.parse_args()
    asyncio.run(run(args.job_id))
