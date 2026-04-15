import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import current_user_id
from app.database import get_db
from app.orm_models import JobStatusHistory

router = APIRouter()


class Transition(BaseModel):
    from_status: Optional[str]
    to_status: str
    count: int


class StatusFlowResponse(BaseModel):
    transitions: List[Transition]


@router.get("/status-flow", response_model=StatusFlowResponse)
async def get_status_flow(
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(
            JobStatusHistory.from_status,
            JobStatusHistory.to_status,
            func.count().label("count"),
        )
        .where(JobStatusHistory.user_id == user_id)
        .group_by(JobStatusHistory.from_status, JobStatusHistory.to_status)
    )
    transitions = [
        Transition(from_status=row.from_status, to_status=row.to_status, count=row.count)
        for row in result.all()
    ]
    return StatusFlowResponse(transitions=transitions)
