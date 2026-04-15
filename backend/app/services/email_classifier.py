"""
Classify Gmail emails against tracked job applications to detect status changes.

Uses Ollama (same client as the agent) to decide if an email from a known company
implies a status transition. Only forward transitions are applied:
  saved → applied → interview → offer → closed

For interview emails, also attempts to extract a confirmed date/time so the
caller can auto-create a calendar event. If no confirmed datetime is found
(e.g. "let's schedule a time"), `has_confirmed_datetime` will be False and
the caller should only create a notification, not a calendar event.
"""

import json
import logging

from openai import AsyncOpenAI

from app.config import settings

logger = logging.getLogger(__name__)

_client = AsyncOpenAI(
    base_url=settings.ollama_openai_base_url,
    api_key="ollama",
)

# Status order — higher index = further in pipeline
_STATUS_ORDER = {"saved": 0, "applied": 1, "interview": 2, "offer": 3, "closed": 4}


def _is_forward(current: str, new: str) -> bool:
    """Return True if new_status is a valid forward move from current_status."""
    return _STATUS_ORDER.get(new, -1) > _STATUS_ORDER.get(current, -1)


async def classify_emails(
    emails: list[dict],
    jobs: list[dict],  # [{id, company, title, status}]
) -> list[dict]:
    """
    Given a list of emails and a list of tracked jobs, return a list of
    detected status changes:
      [{job_id, company, title, old_status, new_status, email_subject, reason,
        has_confirmed_datetime, event_datetime, event_title}]

    - has_confirmed_datetime: True only when the email contains a specific
      confirmed date AND time for an interview (not just a scheduling request).
    - event_datetime: ISO 8601 string (UTC) if has_confirmed_datetime is True,
      else null.
    - event_title: suggested calendar event title, or null.

    Only returns changes where new_status is a valid forward transition.
    """
    if not emails or not jobs:
        return []

    # Build compact representations for the prompt
    jobs_text = "\n".join(
        f'- id={j["id"]} company="{j["company"]}" title="{j["title"]}" current_status={j["status"]}'
        for j in jobs
    )

    emails_text = "\n".join(
        f'[{i}] from="{e["from_addr"]}" subject="{e["subject"]}" snippet="{e["snippet"][:200]}" date="{e.get("date_str", "")}"'
        for i, e in enumerate(emails)
    )

    prompt = f"""You are analyzing job application emails. Given the tracked jobs and recent emails below, identify which emails indicate a job application status change.

Status values and what triggers them:
- "applied": confirmation that an application was received
- "interview": invitation to interview, scheduling a call/meeting, request for availability, online assessment invitation
- "offer": job offer, offer letter, compensation discussion
- "closed": rejection, position filled, application unsuccessful, no longer moving forward

Tracked jobs:
{jobs_text}

Recent emails (index, sender, subject, snippet, date):
{emails_text}

Instructions:
- Match emails to jobs by looking for the company name in the sender address or email subject/snippet.
- Only output a match if you are confident the email is about this specific job application.
- Only suggest status changes that are more advanced than the current status.
- If an email does not clearly indicate a status change, omit it.
- For "interview" emails: check if the email contains a CONFIRMED specific date and time (e.g. "your interview is on Monday 14 April at 2pm"). If the email only asks for availability or says "we'd like to schedule", set has_confirmed_datetime to false.
- event_datetime must be ISO 8601 format in UTC (e.g. "2025-04-14T14:00:00Z"). Use the email's date header to infer the year if needed.
- email type "assessment" should map to new_status "interview".

Respond with a JSON array only. Each item:
{{"job_id": "<id>", "new_status": "<applied|interview|offer|closed>", "email_index": <int>, "reason": "<one sentence>", "has_confirmed_datetime": <true|false>, "event_datetime": "<ISO8601 or null>", "event_title": "<e.g. Interview - Acme Corp or null>"}}

If there are no changes, respond with an empty array: []"""

    try:
        response = await _client.chat.completions.create(
            model=settings.ollama_text_model,
            messages=[{"role": "user", "content": prompt}],
            response_format={"type": "json_object"},
        )
        content = response.choices[0].message.content or "[]"
    except Exception as e:
        logger.error("Email classifier LLM call failed: %s", e)
        return []

    # The model may return {"changes": [...]} or just [...]
    try:
        parsed = json.loads(content)
    except json.JSONDecodeError:
        logger.error("Email classifier returned invalid JSON: %s", content[:300])
        return []

    if isinstance(parsed, dict):
        # Unwrap common envelope keys
        for key in ("changes", "results", "matches", "status_changes"):
            if isinstance(parsed.get(key), list):
                parsed = parsed[key]
                break
        else:
            parsed = [parsed] if parsed.get("job_id") else []

    if not isinstance(parsed, list):
        return []

    # Build a job lookup
    job_map = {j["id"]: j for j in jobs}

    results = []
    for item in parsed:
        job_id = str(item.get("job_id", ""))
        new_status = item.get("new_status", "")
        email_idx = item.get("email_index")
        reason = item.get("reason", "")
        has_confirmed_datetime = bool(item.get("has_confirmed_datetime", False))
        event_datetime = item.get("event_datetime") if has_confirmed_datetime else None
        event_title = item.get("event_title")

        if job_id not in job_map:
            continue
        if new_status not in _STATUS_ORDER:
            continue

        job = job_map[job_id]
        if not _is_forward(job["status"], new_status):
            continue

        email = emails[email_idx] if isinstance(email_idx, int) and 0 <= email_idx < len(emails) else {}

        results.append({
            "job_id": job_id,
            "company": job["company"],
            "title": job["title"],
            "old_status": job["status"],
            "new_status": new_status,
            "email_subject": email.get("subject", ""),
            "reason": reason,
            "has_confirmed_datetime": has_confirmed_datetime,
            "event_datetime": event_datetime,
            "event_title": event_title,
        })

    return results
