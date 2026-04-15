import asyncio
import base64
import logging
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import current_user_id
from app.database import get_db, AsyncSessionLocal
from app.models import ProcessScreenshotRequest
from app.agent.orchestrator import run_job_agent

router = APIRouter()
logger = logging.getLogger(__name__)

SCREENSHOTS_DIR = Path(__file__).parent.parent.parent / "screenshots"
SCREENSHOTS_DIR.mkdir(exist_ok=True)

# Keep strong references to background tasks so the GC doesn't kill them early
_running_tasks: set[asyncio.Task] = set()


async def _run_agent_background(
    screenshot_b64: str,
    url: str | None,
    user_id: uuid.UUID,
    user_background: str | None,
    initial_status: str,
    screenshot_url: str | None,
    page_text: str | None,
):
    logger.info("Agent started  — url=%s", url or "unknown")
    async with AsyncSessionLocal() as db:
        try:
            result = await run_job_agent(
                screenshot_b64=screenshot_b64,
                url=url,
                user_id=user_id,
                user_background=user_background,
                initial_status=initial_status,
                screenshot_url=screenshot_url,
                page_text=page_text,
                db=db,
            )
            await db.commit()
            logger.info("Agent finished — job_id=%s", result.get("job_id"))
        except Exception as exc:
            await db.rollback()
            logger.error("Agent failed   — %s", exc, exc_info=True)


@router.post("/process")
async def process_screenshot(
    body: ProcessScreenshotRequest,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    # Save screenshot to disk immediately
    screenshot_id = uuid.uuid4()
    screenshot_url: str | None = None
    try:
        (SCREENSHOTS_DIR / f"{screenshot_id}.png").write_bytes(
            base64.b64decode(body.screenshot)
        )
        screenshot_url = f"/screenshots/{screenshot_id}.png"
        logger.info("Screenshot saved — %s", screenshot_url)
    except Exception as exc:
        logger.warning("Could not save screenshot: %s", exc)

    # Create task and hold a reference so GC doesn't collect it before it finishes
    task = asyncio.create_task(_run_agent_background(
        screenshot_b64=body.screenshot,
        url=body.url,
        user_id=user_id,
        user_background=body.user_background,
        initial_status=body.initial_status,
        screenshot_url=screenshot_url,
        page_text=body.page_text,
    ))
    _running_tasks.add(task)
    task.add_done_callback(_running_tasks.discard)

    return {"status": "queued", "screenshot_url": screenshot_url}
