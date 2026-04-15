"""
AI agent orchestrator — powered by Ollama.

Three-phase direct approach (no tool-calling API — llama3.1 ignores it):
  Phase 1 — Text cleaning: strip LinkedIn nav/sidebar noise from DOM text.
  Phase 2 — Job extraction: ask LLM for a compact JSON object with job fields.
  Phase 3 — Side tasks: research company (web search), create calendar event,
             draft cover letter — each as a separate focused LLM call.
"""

import json
import logging
import re
import uuid
from datetime import datetime, timedelta, timezone

from openai import AsyncOpenAI
from sqlalchemy import update

from app.config import settings
from app.orm_models import AiDraft, CalendarEvent, JobApplication, JobStatusHistory
from app.services.google_calendar import create_calendar_event
from app.services.web_search import search_web
from sqlalchemy.ext.asyncio import AsyncSession

logger = logging.getLogger(__name__)

# Ollama exposes an OpenAI-compatible API at /v1
_client = AsyncOpenAI(
    base_url=settings.ollama_openai_base_url,
    api_key="ollama",
)

# ---------------------------------------------------------------------------
# JSON helpers
# ---------------------------------------------------------------------------

def _extract_first_json_object(text: str) -> dict | None:
    """Pull the first valid JSON object out of arbitrary LLM text output.
    Handles braces inside strings correctly."""
    depth = 0
    start = None
    in_string = False
    escaped = False

    for i, ch in enumerate(text):
        if escaped:
            escaped = False
            continue
        if ch == "\\" and in_string:
            escaped = True
            continue
        if ch == '"':
            in_string = not in_string
            continue
        if in_string:
            continue
        if ch == "{":
            if depth == 0:
                start = i
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0 and start is not None:
                chunk = text[start : i + 1]
                # Fix common LLM JSON mistakes
                chunk = _fix_json(chunk)
                try:
                    return json.loads(chunk)
                except json.JSONDecodeError as e:
                    logger.debug("JSON parse failed: %s | chunk[:300]: %s", e, chunk[:300])
                start = None
    return None


def _fix_json(chunk: str) -> str:
    """Fix common LLM JSON mistakes while respecting string boundaries."""
    result = []
    in_string = False
    escaped = False
    i = 0
    while i < len(text := chunk):
        ch = text[i]
        if escaped:
            result.append(ch)
            escaped = False
            i += 1
            continue
        if ch == "\\" and in_string:
            result.append(ch)
            escaped = True
            i += 1
            continue
        if ch == '"':
            result.append(ch)
            in_string = not in_string
            i += 1
            continue
        if in_string:
            # Escape bare control characters inside strings
            if ord(ch) < 32:
                if ch == "\n":
                    result.append("\\n")
                elif ch == "\r":
                    result.append("\\r")
                elif ch == "\t":
                    result.append("\\t")
                else:
                    result.append(f"\\u{ord(ch):04x}")
            else:
                result.append(ch)
            i += 1
            continue
        # Outside strings: strip // line comments and /* block comments */
        if ch == "/" and i + 1 < len(text):
            if text[i + 1] == "/":
                while i < len(text) and text[i] != "\n":
                    i += 1
                continue
            if text[i + 1] == "*":
                i += 2
                while i < len(text) - 1:
                    if text[i] == "*" and text[i + 1] == "/":
                        i += 2
                        break
                    i += 1
                continue
        result.append(ch)
        i += 1

    out = "".join(result)
    # Remove trailing commas before } or ]
    out = re.sub(r",\s*([}\]])", r"\1", out)
    # Replace Python literals
    out = re.sub(r"\bNone\b", "null", out)
    out = re.sub(r"\bTrue\b", "true", out)
    out = re.sub(r"\bFalse\b", "false", out)
    return out


# ---------------------------------------------------------------------------
# Phase 1 — text cleaning
# ---------------------------------------------------------------------------

async def _clean_page_text(raw_text: str, url: str | None) -> str:
    """Strip LinkedIn nav/sidebar noise; return clean job-posting summary."""
    response = await _client.chat.completions.create(
        model=settings.ollama_text_model,
        messages=[{
            "role": "user",
            "content": (
                "Extract only the job posting details from the text below. "
                "Include: job title, company, location, salary, description, requirements, and deadline. "
                "Ignore navigation menus, sidebars, ads, and anything unrelated to this specific job.\n\n"
                f"URL: {url or 'unknown'}\n\n"
                f"Raw page text:\n{raw_text[:20000]}"
            ),
        }],
    )
    return response.choices[0].message.content or raw_text[:4000]


async def _describe_screenshot(screenshot_b64: str, url: str | None) -> str:
    """Fallback Phase 1: vision model screenshot → text."""
    response = await _client.chat.completions.create(
        model=settings.ollama_vision_model,
        messages=[{
            "role": "user",
            "content": [
                {
                    "type": "image_url",
                    "image_url": {"url": f"data:image/png;base64,{screenshot_b64}"},
                },
                {
                    "type": "text",
                    "text": (
                        f"Screenshot of job posting (URL: {url or 'unknown'}).\n"
                        "Describe ALL visible info: title, company, location, salary, "
                        "description, requirements, deadline."
                    ),
                },
            ],
        }],
    )
    return response.choices[0].message.content or ""


# ---------------------------------------------------------------------------
# Phase 2 — structured job extraction (no tool-calling API)
# ---------------------------------------------------------------------------

def _recover_truncated_json(content: str) -> dict | None:
    """Try to salvage a JSON object that was cut off before its closing brace.
    Handles: missing closing brace, partial last line, key-with-no-value."""
    start = content.find("{")
    if start == -1:
        return None
    fragment = content[start:].rstrip()

    # Keep dropping trailing lines until the fragment ends with a complete JSON token
    # (a closed string, null/true/false, digit, or closing bracket/brace).
    complete_endings = ('"', "null", "true", "false", "]", "}")
    lines = fragment.split("\n")
    while lines:
        last = lines[-1].rstrip().rstrip(",")
        if any(last.endswith(e) for e in complete_endings) or last[-1:].isdigit():
            break
        lines = lines[:-1]

    if not lines:
        return None

    fragment = "\n".join(lines).rstrip().rstrip(",")

    def _try_close(text: str) -> dict | None:
        depth_brace = text.count("{") - text.count("}")
        depth_bracket = text.count("[") - text.count("]")
        if depth_brace <= 0:
            return None
        candidate = text + "]" * max(depth_bracket, 0) + "}" * depth_brace
        for attempt in [candidate, _fix_json(candidate)]:
            try:
                obj = json.loads(attempt)
                if isinstance(obj, dict):
                    return obj
            except (json.JSONDecodeError, Exception):
                pass
        return None

    return _try_close(fragment)


async def _extract_job_info(job_text: str, url: str | None) -> dict:
    """Extract job fields using Ollama's JSON mode (response_format).
    The model is forced to emit valid, complete JSON — no parsing hacks needed."""
    prompt = (
        "Extract job posting information and return a JSON object with these keys "
        "(use null for missing values, deadline must be YYYY-MM-DD or null):\n"
        "title, company, location, description, requirements (array of strings), "
        "salary_min (number or null), salary_max (number or null), "
        f"salary_currency (string or null), deadline (date or null), job_url.\n\n"
        f"job_url: {url or ''}\n\n"
        f"Job posting:\n{job_text[:2500]}"
    )
    response = await _client.chat.completions.create(
        model=settings.ollama_text_model,
        messages=[{"role": "user", "content": prompt}],
        response_format={"type": "json_object"},  # forces valid JSON output always
    )
    content = response.choices[0].message.content or ""
    logger.info("Extraction response (first 500): %s", content[:500])
    try:
        obj = json.loads(content)
        return obj if isinstance(obj, dict) else {}
    except json.JSONDecodeError as e:
        logger.error("JSON decode failed even with json_object mode: %s | %s", e, content[:300])
        return {}


def _sanitize_job_info(info: dict, url: str | None) -> dict:
    """Normalize/sanitize extracted job fields before DB insert."""
    # Field aliases
    for alias, canonical in [("job_title", "title"), ("company_name", "company"), ("url", "job_url")]:
        if alias in info and canonical not in info:
            info[canonical] = info.pop(alias)
        elif alias in info:
            info.pop(alias)

    # Whitelist
    valid = {
        "title", "company", "location", "salary_min", "salary_max",
        "salary_currency", "job_url", "description", "requirements",
        "applied_at", "deadline",
    }
    info = {k: v for k, v in info.items() if k in valid}

    # job_url fallback
    if not info.get("job_url") and url:
        info["job_url"] = url

    # Datetime fields — must be parseable ISO, else None
    for field in ("deadline", "applied_at"):
        val = info.get(field)
        if not val:
            info[field] = None
        else:
            try:
                datetime.fromisoformat(str(val).replace("Z", "+00:00"))
            except (ValueError, TypeError):
                info[field] = None

    # Integer fields
    for field in ("salary_min", "salary_max"):
        if not info.get(field):
            info[field] = None

    # Empty string currency → None
    if info.get("salary_currency") == "" or info.get("salary_currency") in ("null", "Not specified", "not specified"):
        info["salary_currency"] = None

    # Description must be a plain string
    desc = info.get("description")
    if isinstance(desc, list):
        info["description"] = "\n".join(str(d) for d in desc) if desc else None

    # Requirements must be a list of strings
    req = info.get("requirements")
    if not isinstance(req, list):
        info["requirements"] = [str(req)] if req else []

    return info


# ---------------------------------------------------------------------------
# Phase 3 — side tasks
# ---------------------------------------------------------------------------

async def _draft_cover_letter_text(job_text: str, company_summary: str, company: str, title: str, resume_text: str | None = None) -> str:
    """Ask LLM to write a cover letter; return plain text (not JSON)."""
    resume_section = f"\n\nCandidate resume:\n{resume_text[:3000]}" if resume_text else ""
    response = await _client.chat.completions.create(
        model=settings.ollama_text_model,
        messages=[{
            "role": "user",
            "content": (
                f"Write a professional cover letter for this job application.\n\n"
                f"Role: {title}\nCompany: {company}\n\n"
                f"Job details:\n{job_text[:2000]}\n\n"
                f"Company research:\n{company_summary[:1000]}"
                f"{resume_section}\n\n"
                "Write the full cover letter only — no preamble, no explanation."
            ),
        }],
    )
    return response.choices[0].message.content or ""


# ---------------------------------------------------------------------------
# Main entry point
# ---------------------------------------------------------------------------

async def run_job_agent(
    screenshot_b64: str,
    url: str | None,
    user_id: uuid.UUID,
    user_background: str | None,
    db: AsyncSession,
    initial_status: str = "saved",
    screenshot_url: str | None = None,
    page_text: str | None = None,
) -> dict:
    follow_up_dt = datetime.now(timezone.utc) + timedelta(days=7)
    follow_up_iso = follow_up_dt.strftime("%Y-%m-%dT09:00:00+00:00")

    # ── Phase 1: get clean job text ───────────────────────────────────────────
    _page_text_useful = page_text and len(page_text.strip()) >= 200
    if _page_text_useful:
        job_text = await _clean_page_text(page_text, url)
    else:
        job_text = await _describe_screenshot(screenshot_b64, url)
    logger.info("Phase 1 result (500): %s", job_text[:500])

    # ── Phase 2: extract structured job info ──────────────────────────────────
    raw_info = await _extract_job_info(job_text, url)
    if not raw_info.get("title") or not raw_info.get("company"):
        logger.error("Extraction failed — missing title or company. raw: %s", raw_info)
        return {"status": "failed", "error": "could not extract job info"}

    info = _sanitize_job_info(raw_info, url)
    logger.info("Saving job: title=%s company=%s", info.get("title"), info.get("company"))

    job = JobApplication(**info, user_id=user_id, status=initial_status)
    db.add(job)
    await db.flush()
    db.add(JobStatusHistory(job_id=job.id, user_id=user_id, from_status=None, to_status=initial_status))
    await db.flush()
    await db.refresh(job)
    job_id = job.id
    logger.info("Job saved — id=%s", job_id)

    # Attach pre-saved screenshot
    if screenshot_url:
        await db.execute(
            update(JobApplication)
            .where(JobApplication.id == job_id)
            .values(screenshot_url=screenshot_url)
        )

    # ── Phase 3a: research company ────────────────────────────────────────────
    company = info.get("company", "")
    title = info.get("title", "")
    try:
        import asyncio as _asyncio
        company_summary = await _asyncio.to_thread(search_web, f"{company} {title} company culture mission values")
    except Exception:
        company_summary = ""

    # ── Phase 3b: calendar reminder ───────────────────────────────────────────
    try:
        event = CalendarEvent(
            job_id=job_id,
            user_id=user_id,
            title=f"Follow up: {title} at {company}",
            scheduled_at=follow_up_dt,
            type="follow_up",
            description=f"Follow up on your application for {title} at {company}.",
        )
        db.add(event)
        await db.flush()
        await db.refresh(event)
        try:
            gcal = await create_calendar_event(
                user_id,
                {
                    "title": event.title,
                    "scheduled_at": follow_up_iso,
                    "event_type": "follow_up",
                    "description": event.description,
                },
                db,
            )
            event.google_event_id = gcal["id"]
        except Exception:
            pass  # Google Calendar not connected — that's fine
    except Exception as e:
        logger.warning("Calendar event creation failed: %s", e)

    # ── Phase 3c: draft cover letter ──────────────────────────────────────────
    try:
        from sqlalchemy import select as _select
        from app.orm_models import UserPreference as _UserPreference
        _pref = await db.execute(_select(_UserPreference).where(_UserPreference.user_id == user_id))
        _pref = _pref.scalar_one_or_none()
        resume_text = _pref.resume_text if _pref else None
        cover_letter_text = await _draft_cover_letter_text(job_text, company_summary, company, title, resume_text)
        if cover_letter_text:
            draft = AiDraft(
                job_id=job_id,
                user_id=user_id,
                type="cover_letter",
                content=cover_letter_text,
            )
            db.add(draft)
            await db.flush()
    except Exception as e:
        logger.warning("Cover letter drafting failed: %s", e)

    logger.info("Agent completed — job_id=%s", job_id)
    return {"job_id": str(job_id), "status": "completed"}
