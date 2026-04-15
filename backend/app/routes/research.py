import asyncio
import logging
import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from openai import AsyncOpenAI
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import current_user_id
from app.config import settings
from app.database import get_db
from app.models import ResearchMessageResponse, ResearchQueryRequest, ResearchTagRequest
from app.orm_models import JobApplication, ResearchMessage
from app.services.web_search import search_web

logger = logging.getLogger(__name__)
router = APIRouter()

_client = AsyncOpenAI(base_url=settings.ollama_openai_base_url, api_key="ollama")


async def _ask_llm(question: str, context: str | None = None) -> str:
    prompt = question
    if context:
        prompt = f"Context:\n{context}\n\nQuestion: {question}"
    try:
        resp = await _client.chat.completions.create(
            model=settings.ollama_text_model,
            messages=[
                {"role": "system", "content": "You are a helpful research assistant for job seekers. Be concise and factual."},
                {"role": "user", "content": prompt},
            ],
        )
        return resp.choices[0].message.content or "No response."
    except Exception as e:
        logger.warning("LLM research failed: %s", e)
        return f"LLM unavailable: {e}"


# ── Query ─────────────────────────────────────────────────────────────────────

@router.post("/query", response_model=ResearchMessageResponse)
async def research_query(
    body: ResearchQueryRequest,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    # Validate job_id belongs to user if provided
    job_context: str | None = None
    if body.job_id:
        result = await db.execute(
            select(JobApplication).where(
                JobApplication.id == body.job_id,
                JobApplication.user_id == user_id,
            )
        )
        job = result.scalar_one_or_none()
        if not job:
            raise HTTPException(status_code=404, detail="Job not found")
        job_context = f"Job: {job.title} at {job.company} ({job.location or 'unknown location'})"
        if job.description:
            job_context += f"\n\nDescription summary:\n{job.description[:800]}"

    source = body.source
    answer: str

    if source == "web":
        web = await asyncio.to_thread(search_web, body.question)
        answer = web

    elif source == "llm":
        answer = await _ask_llm(body.question, job_context)

    else:  # "both" — web-informed LLM response
        web = await asyncio.to_thread(search_web, body.question)
        combined_context = f"{job_context or ''}\n\nWeb search results:\n{web}".strip()
        answer = await _ask_llm(
            f"Based on the web search results provided, answer this question: {body.question}",
            combined_context,
        )

    msg = ResearchMessage(
        job_id=body.job_id,
        user_id=user_id,
        question=body.question,
        answer=answer,
        source=source,
    )
    db.add(msg)
    await db.flush()
    await db.refresh(msg)
    return msg


# ── List messages ─────────────────────────────────────────────────────────────

@router.get("/messages", response_model=List[ResearchMessageResponse])
async def list_messages(
    job_id: Optional[uuid.UUID] = None,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    q = select(ResearchMessage).where(ResearchMessage.user_id == user_id)
    if job_id:
        q = q.where(ResearchMessage.job_id == job_id)
    else:
        q = q.where(ResearchMessage.job_id.is_(None))  # general/untagged only
    q = q.order_by(ResearchMessage.created_at.asc())
    result = await db.execute(q)
    return result.scalars().all()


# ── Tag a general message to a job ────────────────────────────────────────────

@router.patch("/messages/{message_id}/tag", response_model=ResearchMessageResponse)
async def tag_message(
    message_id: uuid.UUID,
    body: ResearchTagRequest,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(ResearchMessage).where(
            ResearchMessage.id == message_id,
            ResearchMessage.user_id == user_id,
        )
    )
    msg = result.scalar_one_or_none()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")

    # Validate the target job belongs to user
    job_result = await db.execute(
        select(JobApplication).where(
            JobApplication.id == body.job_id,
            JobApplication.user_id == user_id,
        )
    )
    if not job_result.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Job not found")

    msg.job_id = body.job_id
    await db.flush()
    await db.refresh(msg)
    return msg
