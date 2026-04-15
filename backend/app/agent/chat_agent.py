"""
Chat agent — dynamic ReAct loop for the PA interface.

The agent receives a natural language message from the user, reasons about what
to do, calls tools (DB queries, status updates, calendar events, web search),
and returns a plain-text reply plus a list of actions it took.

Tool-calling is prompt-based (not OpenAI function-calling) because llama3.1
ignores the functions API. The model is instructed to emit:

    TOOL_CALL: {"name": "...", "args": {...}}

or when done:

    FINAL_ANSWER: <reply text>

Max 6 iterations to prevent runaway loops.
"""

from __future__ import annotations

import json
import logging
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from openai import AsyncOpenAI
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.orm_models import (
    AiDraft,
    CalendarEvent,
    JobApplication,
    JobStatusHistory,
    UserIntegration,
    UserPreference,
)
from app.services.google_calendar import create_calendar_event
from app.services.web_search import search_web
from app.services.gmail import fetch_recent_emails
from app.services.email_classifier import classify_emails

logger = logging.getLogger(__name__)

_client = AsyncOpenAI(
    base_url=settings.ollama_openai_base_url,
    api_key="ollama",
)

_STATUS_ORDER = {"saved": 0, "applied": 1, "interview": 2, "offer": 3, "closed": 4}

MAX_ITERATIONS = 6

# ---------------------------------------------------------------------------
# Tool definitions (shown to LLM in system prompt)
# ---------------------------------------------------------------------------

TOOLS_SPEC = """
You have access to these tools. Call one at a time.

1. get_jobs
   - args: status (optional: saved|applied|interview|offer|closed), company (optional string)
   - returns: list of matching job applications

2. update_job_status
   - args: job_id (string), new_status (saved|applied|interview|offer|closed)
   - returns: confirmation with old and new status

3. create_calendar_event
   - args: job_id (string), event_type (follow_up|interview|deadline), scheduled_at (ISO 8601 datetime), title (string)
   - returns: confirmation

4. get_stale_applications
   - args: days (integer, default 7)
   - returns: list of jobs with no status change for that many days

5. get_upcoming_deadlines
   - args: days (integer, default 7)
   - returns: list of jobs with deadlines within that many days

6. research_company
   - args: company_name (string)
   - returns: summary from web search

7. generate_cover_letter
   - args: job_id (string)
   - returns: confirmation that a new cover letter was drafted

8. sync_gmail
   - args: (none)
   - returns: list of status changes detected from email
"""

SYSTEM_PROMPT = f"""You are ApplyPilot, a personal assistant for job seekers.
You help users track applications, update statuses, add calendar events, research companies, and stay on top of their job search.

{TOOLS_SPEC}

IMPORTANT RULES:
- Never send emails on behalf of the user.
- Only suggest forward status transitions (e.g. saved → applied, not interview → applied).
- When you need to call a tool, output EXACTLY:
  TOOL_CALL: {{"name": "<tool>", "args": {{...}}}}
- When you have enough information to reply, output EXACTLY:
  FINAL_ANSWER: <your reply>
- Do not output anything else on the same line as TOOL_CALL or FINAL_ANSWER.
- Be concise. After taking actions, confirm what you did briefly.
- Today's date is {{today}}.
"""


# ---------------------------------------------------------------------------
# Individual tool implementations
# ---------------------------------------------------------------------------

async def _tool_get_jobs(args: dict, user_id: uuid.UUID, db: AsyncSession) -> str:
    q = select(JobApplication).where(JobApplication.user_id == user_id)
    if args.get("status"):
        q = q.where(JobApplication.status == args["status"])
    if args.get("company"):
        company = args["company"].lower()
        q = q.where(JobApplication.company.ilike(f"%{company}%"))
    q = q.order_by(JobApplication.created_at.desc()).limit(20)
    result = await db.execute(q)
    jobs = result.scalars().all()
    if not jobs:
        return "No matching jobs found."
    lines = []
    for j in jobs:
        deadline = j.deadline.strftime("%Y-%m-%d") if j.deadline else "no deadline"
        lines.append(f'- id={j.id} | "{j.title}" at {j.company} | status={j.status} | deadline={deadline}')
    return "\n".join(lines)


async def _tool_update_job_status(
    args: dict, user_id: uuid.UUID, db: AsyncSession, actions: list
) -> str:
    job_id_str = args.get("job_id", "")
    new_status = args.get("new_status", "")
    if new_status not in _STATUS_ORDER:
        return f"Invalid status '{new_status}'. Must be one of: saved, applied, interview, offer, closed."
    try:
        job_id = uuid.UUID(str(job_id_str))
    except ValueError:
        return f"Invalid job_id '{job_id_str}'."

    result = await db.execute(
        select(JobApplication).where(
            JobApplication.id == job_id, JobApplication.user_id == user_id
        )
    )
    job = result.scalar_one_or_none()
    if not job:
        return f"Job {job_id} not found."

    old_status = job.status
    if _STATUS_ORDER.get(new_status, -1) <= _STATUS_ORDER.get(old_status, -1):
        return f"Cannot move '{job.title}' from '{old_status}' to '{new_status}' — not a forward transition."

    job.status = new_status
    if new_status == "applied" and not job.applied_at:
        job.applied_at = datetime.now(timezone.utc)
    job.updated_at = datetime.now(timezone.utc)
    db.add(JobStatusHistory(job_id=job.id, user_id=user_id, from_status=old_status, to_status=new_status))
    await db.flush()

    actions.append({
        "type": "status_updated",
        "job_id": str(job.id),
        "company": job.company,
        "title": job.title,
        "old_status": old_status,
        "new_status": new_status,
    })
    return f"Updated '{job.title}' at {job.company} from '{old_status}' to '{new_status}'."


async def _tool_create_calendar_event(
    args: dict, user_id: uuid.UUID, db: AsyncSession, actions: list
) -> str:
    job_id_str = args.get("job_id", "")
    event_type = args.get("event_type", "follow_up")
    scheduled_at_str = args.get("scheduled_at", "")
    title = args.get("title", "")

    try:
        job_id = uuid.UUID(str(job_id_str))
    except ValueError:
        return f"Invalid job_id '{job_id_str}'."

    try:
        scheduled_at = datetime.fromisoformat(scheduled_at_str.replace("Z", "+00:00"))
    except (ValueError, AttributeError):
        return f"Invalid scheduled_at '{scheduled_at_str}'. Use ISO 8601 format."

    result = await db.execute(
        select(JobApplication).where(
            JobApplication.id == job_id, JobApplication.user_id == user_id
        )
    )
    job = result.scalar_one_or_none()
    if not job:
        return f"Job {job_id} not found."

    if not title:
        title = f"{event_type.replace('_', ' ').title()}: {job.title} at {job.company}"

    event = CalendarEvent(
        job_id=job_id,
        user_id=user_id,
        title=title,
        scheduled_at=scheduled_at,
        type=event_type,
        description=f"Created by ApplyPilot assistant for {job.title} at {job.company}.",
    )
    db.add(event)
    await db.flush()
    await db.refresh(event)

    try:
        gcal = await create_calendar_event(
            user_id,
            {
                "title": title,
                "scheduled_at": scheduled_at.isoformat(),
                "event_type": event_type,
                "description": event.description,
            },
            db,
        )
        event.google_event_id = gcal.get("id")
    except Exception:
        pass  # Google Calendar not connected — that's fine

    actions.append({
        "type": "calendar_event_created",
        "job_id": str(job_id),
        "company": job.company,
        "title": title,
        "event_type": event_type,
        "scheduled_at": scheduled_at.isoformat(),
    })
    return f"Calendar event '{title}' created for {scheduled_at.strftime('%Y-%m-%d %H:%M UTC')}."


async def _tool_get_stale_applications(args: dict, user_id: uuid.UUID, db: AsyncSession) -> str:
    days = int(args.get("days", 7))
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    result = await db.execute(
        select(JobApplication).where(
            JobApplication.user_id == user_id,
            JobApplication.status.in_(["applied", "interview"]),
            JobApplication.updated_at < cutoff,
        ).order_by(JobApplication.updated_at)
    )
    jobs = result.scalars().all()
    if not jobs:
        return f"No stale applications (inactive for {days}+ days)."
    lines = [f"Stale applications (no update in {days}+ days):"]
    for j in jobs:
        age = (datetime.now(timezone.utc) - j.updated_at.replace(tzinfo=timezone.utc)).days
        lines.append(f'- id={j.id} | "{j.title}" at {j.company} | status={j.status} | {age} days inactive')
    return "\n".join(lines)


async def _tool_get_upcoming_deadlines(args: dict, user_id: uuid.UUID, db: AsyncSession) -> str:
    days = int(args.get("days", 7))
    now = datetime.now(timezone.utc)
    cutoff = now + timedelta(days=days)
    result = await db.execute(
        select(JobApplication).where(
            JobApplication.user_id == user_id,
            JobApplication.deadline.isnot(None),
            JobApplication.deadline >= now,
            JobApplication.deadline <= cutoff,
            JobApplication.status != "closed",
        ).order_by(JobApplication.deadline)
    )
    jobs = result.scalars().all()
    if not jobs:
        return f"No deadlines in the next {days} days."
    lines = [f"Upcoming deadlines (next {days} days):"]
    for j in jobs:
        dl = j.deadline.strftime("%Y-%m-%d")
        lines.append(f'- id={j.id} | "{j.title}" at {j.company} | deadline={dl} | status={j.status}')
    return "\n".join(lines)


async def _tool_research_company(args: dict) -> str:
    company = args.get("company_name", "")
    if not company:
        return "No company name provided."
    try:
        summary = search_web(f"{company} company culture mission values jobs")
        return summary or "No results found."
    except Exception as e:
        return f"Search failed: {e}"


async def _tool_generate_cover_letter(
    args: dict, user_id: uuid.UUID, db: AsyncSession, actions: list
) -> str:
    job_id_str = args.get("job_id", "")
    try:
        job_id = uuid.UUID(str(job_id_str))
    except ValueError:
        return f"Invalid job_id '{job_id_str}'."

    result = await db.execute(
        select(JobApplication).where(
            JobApplication.id == job_id, JobApplication.user_id == user_id
        )
    )
    job = result.scalar_one_or_none()
    if not job:
        return f"Job {job_id} not found."

    job_text = f"Title: {job.title}\nCompany: {job.company}\nLocation: {job.location or ''}\nDescription: {job.description or ''}"
    try:
        company_summary = search_web(f"{job.company} company culture mission")
    except Exception:
        company_summary = ""

    pref_result = await db.execute(select(UserPreference).where(UserPreference.user_id == user_id))
    pref = pref_result.scalar_one_or_none()
    resume_text = pref.resume_text if pref else None
    resume_section = f"\n\nCandidate resume:\n{resume_text[:3000]}" if resume_text else ""

    response = await _client.chat.completions.create(
        model=settings.ollama_text_model,
        messages=[{
            "role": "user",
            "content": (
                f"Write a professional cover letter for this job application.\n\n"
                f"Role: {job.title}\nCompany: {job.company}\n\n"
                f"Job details:\n{job_text[:2000]}\n\n"
                f"Company research:\n{company_summary[:500]}"
                f"{resume_section}\n\n"
                "Write the full cover letter only — no preamble, no explanation."
            ),
        }],
    )
    cover_letter_text = response.choices[0].message.content or ""
    if not cover_letter_text:
        return "Failed to generate cover letter."

    # Remove old cover letter drafts and insert new one
    existing = await db.execute(
        select(AiDraft).where(
            AiDraft.job_id == job_id,
            AiDraft.user_id == user_id,
            AiDraft.type == "cover_letter",
        )
    )
    for old in existing.scalars().all():
        await db.delete(old)

    draft = AiDraft(job_id=job_id, user_id=user_id, type="cover_letter", content=cover_letter_text)
    db.add(draft)
    await db.flush()

    actions.append({
        "type": "cover_letter_generated",
        "job_id": str(job_id),
        "company": job.company,
        "title": job.title,
    })
    return f"Cover letter generated for '{job.title}' at {job.company}."


async def _tool_sync_gmail(
    user_id: uuid.UUID, db: AsyncSession, actions: list
) -> str:
    result = await db.execute(
        select(UserIntegration).where(UserIntegration.user_id == user_id)
    )
    integration = result.scalar_one_or_none()
    if not integration or not integration.google_access_token:
        return "Google account not connected. Connect it in Settings to enable Gmail sync."

    since = integration.gmail_last_synced_at
    try:
        emails = await fetch_recent_emails(user_id, db, since=since)
    except Exception as e:
        return f"Gmail fetch failed: {e}"

    if not emails:
        integration.gmail_last_synced_at = datetime.now(timezone.utc)
        await db.flush()
        return "Gmail synced — no new relevant emails found."

    jobs_result = await db.execute(
        select(JobApplication).where(
            JobApplication.user_id == user_id,
            JobApplication.status != "closed",
        )
    )
    jobs = jobs_result.scalars().all()
    if not jobs:
        return "Gmail synced — no active jobs to match emails against."

    job_dicts = [{"id": str(j.id), "company": j.company, "title": j.title, "status": j.status} for j in jobs]
    try:
        changes = await classify_emails(emails, job_dicts)
    except Exception as e:
        return f"Email classification failed: {e}"

    job_map = {str(j.id): j for j in jobs}
    applied_changes = []
    for change in changes:
        job = job_map.get(change["job_id"])
        if job:
            old = job.status
            job.status = change["new_status"]
            if change["new_status"] == "applied" and not job.applied_at:
                job.applied_at = datetime.now(timezone.utc)
            db.add(JobStatusHistory(
                job_id=job.id, user_id=user_id,
                from_status=old, to_status=change["new_status"],
            ))
            actions.append({
                "type": "status_updated",
                "job_id": change["job_id"],
                "company": change["company"],
                "title": change["title"],
                "old_status": old,
                "new_status": change["new_status"],
                "source": "email",
                "email_subject": change.get("email_subject", ""),
            })
            applied_changes.append(
                f"- {change['company']}: {old} → {change['new_status']} (email: {change.get('email_subject', '')})"
            )

    if applied_changes:
        await db.flush()

    integration.gmail_last_synced_at = datetime.now(timezone.utc)
    await db.flush()

    if not applied_changes:
        return f"Gmail synced — {len(emails)} emails scanned, no status changes detected."
    return "Gmail synced — status changes detected:\n" + "\n".join(applied_changes)


# ---------------------------------------------------------------------------
# Tool dispatcher
# ---------------------------------------------------------------------------

async def _dispatch_tool(
    name: str,
    args: dict,
    user_id: uuid.UUID,
    db: AsyncSession,
    actions: list,
) -> str:
    try:
        if name == "get_jobs":
            return await _tool_get_jobs(args, user_id, db)
        elif name == "update_job_status":
            return await _tool_update_job_status(args, user_id, db, actions)
        elif name == "create_calendar_event":
            return await _tool_create_calendar_event(args, user_id, db, actions)
        elif name == "get_stale_applications":
            return await _tool_get_stale_applications(args, user_id, db)
        elif name == "get_upcoming_deadlines":
            return await _tool_get_upcoming_deadlines(args, user_id, db)
        elif name == "research_company":
            return await _tool_research_company(args)
        elif name == "generate_cover_letter":
            return await _tool_generate_cover_letter(args, user_id, db, actions)
        elif name == "sync_gmail":
            return await _tool_sync_gmail(user_id, db, actions)
        else:
            return f"Unknown tool '{name}'."
    except Exception as e:
        logger.error("Tool '%s' raised: %s", name, e, exc_info=True)
        return f"Tool '{name}' failed: {e}"


# ---------------------------------------------------------------------------
# ReAct loop
# ---------------------------------------------------------------------------

def _parse_llm_output(text: str) -> tuple[str, str | None, dict | None]:
    """
    Returns (kind, tool_name, tool_args) where kind is 'tool_call' | 'final_answer' | 'unknown'.
    """
    tool_match = re.search(r"TOOL_CALL:\s*(\{.*\})", text, re.DOTALL)
    if tool_match:
        try:
            payload = json.loads(tool_match.group(1))
            return "tool_call", payload.get("name"), payload.get("args", {})
        except json.JSONDecodeError:
            pass

    answer_match = re.search(r"FINAL_ANSWER:\s*(.*)", text, re.DOTALL)
    if answer_match:
        return "final_answer", None, None

    return "unknown", None, None


def _extract_final_answer(text: str) -> str:
    match = re.search(r"FINAL_ANSWER:\s*(.*)", text, re.DOTALL)
    if match:
        return match.group(1).strip()
    return text.strip()


async def run_chat_agent(
    user_message: str,
    history: list[dict],  # [{"role": "user"|"assistant", "content": str}]
    user_id: uuid.UUID,
    db: AsyncSession,
) -> tuple[str, list[dict]]:
    """
    Run the ReAct agent. Returns (reply_text, actions_taken).
    """
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    system = SYSTEM_PROMPT.replace("{today}", today)

    messages: list[dict[str, Any]] = [{"role": "system", "content": system}]

    # Include recent history (last 10 turns)
    for msg in history[-10:]:
        messages.append({"role": msg["role"], "content": msg["content"]})

    messages.append({"role": "user", "content": user_message})

    actions: list[dict] = []
    final_reply = "I wasn't able to complete that request. Please try again."

    for iteration in range(MAX_ITERATIONS):
        response = await _client.chat.completions.create(
            model=settings.ollama_text_model,
            messages=messages,
        )
        llm_text = response.choices[0].message.content or ""
        logger.info("Agent iteration %d output: %s", iteration, llm_text[:300])

        kind, tool_name, tool_args = _parse_llm_output(llm_text)

        if kind == "tool_call" and tool_name:
            tool_result = await _dispatch_tool(tool_name, tool_args or {}, user_id, db, actions)
            logger.info("Tool '%s' result: %s", tool_name, tool_result[:200])
            # Feed result back into the conversation
            messages.append({"role": "assistant", "content": llm_text})
            messages.append({"role": "user", "content": f"Tool result for {tool_name}:\n{tool_result}"})

        elif kind == "final_answer":
            final_reply = _extract_final_answer(llm_text)
            break

        else:
            # LLM didn't follow format — treat the whole response as a final answer
            final_reply = llm_text.strip()
            break

    return final_reply, actions
