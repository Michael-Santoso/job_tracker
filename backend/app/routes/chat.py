"""
Chat agent routes — conversation-scoped.

POST /api/agent/chat/conversations              — create new conversation
GET  /api/agent/chat/conversations              — list all conversations (sidebar)
DELETE /api/agent/chat/conversations/{id}       — delete a conversation
POST /api/agent/chat/conversations/{id}/messages — send a message in a conversation
GET  /api/agent/chat/conversations/{id}/messages — get messages for a conversation
GET  /api/agent/chat/conversations/latest-message — last message across all convos (for kanban widget)
"""

import uuid
import logging
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, desc
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import current_user_id
from app.database import get_db
from app.orm_models import Conversation, ChatMessage
from app.agent.chat_agent import run_chat_agent

logger = logging.getLogger(__name__)
router = APIRouter()


# ── Schemas ────────────────────────────────────────────────────────────────

class ChatRequest(BaseModel):
    message: str


class ConversationResponse(BaseModel):
    id: str
    title: str
    last_message: str | None
    created_at: str
    updated_at: str


class ChatMessageResponse(BaseModel):
    id: str
    role: str
    content: str
    actions: list[dict[str, Any]] | None
    created_at: str


class ChatResponse(BaseModel):
    reply: str
    actions: list[dict[str, Any]]


class LatestMessageResponse(BaseModel):
    conversation_id: str | None
    content: str | None
    role: str | None
    created_at: str | None


# ── Conversation CRUD ──────────────────────────────────────────────────────

@router.post("/conversations", response_model=ConversationResponse)
async def create_conversation(
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    conv = Conversation(user_id=user_id, title="New conversation")
    db.add(conv)
    await db.flush()
    await db.refresh(conv)
    return ConversationResponse(
        id=str(conv.id),
        title=conv.title,
        last_message=None,
        created_at=conv.created_at.isoformat(),
        updated_at=conv.updated_at.isoformat(),
    )


@router.get("/conversations", response_model=list[ConversationResponse])
async def list_conversations(
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Conversation)
        .where(Conversation.user_id == user_id)
        .order_by(desc(Conversation.updated_at))
        .limit(50)
    )
    conversations = result.scalars().all()

    output = []
    for conv in conversations:
        # Get last message for preview
        last_msg_result = await db.execute(
            select(ChatMessage)
            .where(ChatMessage.conversation_id == conv.id)
            .order_by(desc(ChatMessage.created_at))
            .limit(1)
        )
        last_msg = last_msg_result.scalar_one_or_none()
        output.append(ConversationResponse(
            id=str(conv.id),
            title=conv.title,
            last_message=last_msg.content[:80] if last_msg else None,
            created_at=conv.created_at.isoformat(),
            updated_at=conv.updated_at.isoformat(),
        ))
    return output


@router.delete("/conversations/{conversation_id}")
async def delete_conversation(
    conversation_id: uuid.UUID,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Conversation).where(
            Conversation.id == conversation_id,
            Conversation.user_id == user_id,
        )
    )
    conv = result.scalar_one_or_none()
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    await db.delete(conv)
    return {"success": True}


# ── Messages ───────────────────────────────────────────────────────────────

@router.get("/conversations/{conversation_id}/messages", response_model=list[ChatMessageResponse])
async def get_messages(
    conversation_id: uuid.UUID,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    # Verify ownership
    conv_result = await db.execute(
        select(Conversation).where(
            Conversation.id == conversation_id,
            Conversation.user_id == user_id,
        )
    )
    if not conv_result.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Conversation not found")

    result = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.conversation_id == conversation_id)
        .order_by(ChatMessage.created_at.asc())
    )
    return [
        ChatMessageResponse(
            id=str(m.id),
            role=m.role,
            content=m.content,
            actions=m.actions,
            created_at=m.created_at.isoformat(),
        )
        for m in result.scalars().all()
    ]


@router.post("/conversations/{conversation_id}/messages", response_model=ChatResponse)
async def send_message(
    conversation_id: uuid.UUID,
    body: ChatRequest,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    # Verify ownership
    conv_result = await db.execute(
        select(Conversation).where(
            Conversation.id == conversation_id,
            Conversation.user_id == user_id,
        )
    )
    conv = conv_result.scalar_one_or_none()
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")

    # Load this conversation's history for context
    history_result = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.conversation_id == conversation_id)
        .order_by(ChatMessage.created_at.asc())
        .limit(20)
    )
    history = [{"role": m.role, "content": m.content} for m in history_result.scalars().all()]

    # Run agent
    reply, actions = await run_chat_agent(
        user_message=body.message,
        history=history,
        user_id=user_id,
        db=db,
    )

    # Persist messages
    db.add(ChatMessage(conversation_id=conversation_id, user_id=user_id, role="user", content=body.message))
    db.add(ChatMessage(conversation_id=conversation_id, user_id=user_id, role="assistant", content=reply, actions=actions or None))

    # Auto-title the conversation from the first user message
    if conv.title == "New conversation":
        conv.title = body.message[:60] + ("…" if len(body.message) > 60 else "")

    # Bump updated_at so it floats to top of sidebar
    from datetime import datetime, timezone
    conv.updated_at = datetime.now(timezone.utc)

    await db.flush()
    return ChatResponse(reply=reply, actions=actions)


# ── Kanban widget — latest message across all conversations ────────────────

@router.get("/latest-message", response_model=LatestMessageResponse)
async def latest_message(
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.user_id == user_id)
        .order_by(desc(ChatMessage.created_at))
        .limit(1)
    )
    msg = result.scalar_one_or_none()
    if not msg:
        return LatestMessageResponse(conversation_id=None, content=None, role=None, created_at=None)
    return LatestMessageResponse(
        conversation_id=str(msg.conversation_id),
        content=msg.content[:120] + ("…" if len(msg.content) > 120 else ""),
        role=msg.role,
        created_at=msg.created_at.isoformat(),
    )
