import uuid
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import current_user_id
from app.database import get_db
from app.models import (
    CreateCycleRequest, UpdateCycleRequest, CycleResponse,
    UserPreferenceResponse,
)
from app.orm_models import JobCycle, UserPreference

router = APIRouter()


async def get_or_create_preferences(user_id: uuid.UUID, db: AsyncSession) -> UserPreference:
    result = await db.execute(
        select(UserPreference).where(UserPreference.user_id == user_id)
    )
    pref = result.scalar_one_or_none()
    if not pref:
        pref = UserPreference(user_id=user_id)
        db.add(pref)
        await db.flush()
        await db.refresh(pref)
    return pref


@router.get("/preferences", response_model=UserPreferenceResponse)
async def get_preferences(
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    pref = await get_or_create_preferences(user_id, db)
    return pref


@router.patch("/preferences", response_model=UserPreferenceResponse)
async def update_preferences(
    body: dict,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    pref = await get_or_create_preferences(user_id, db)
    for k, v in body.items():
        if hasattr(pref, k):
            setattr(pref, k, v)
    pref.updated_at = datetime.now(timezone.utc)
    await db.flush()
    await db.refresh(pref)
    return pref


@router.get("/active", response_model=Optional[CycleResponse])
async def get_active_cycle(
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(JobCycle).where(JobCycle.user_id == user_id, JobCycle.is_active == True)
    )
    return result.scalar_one_or_none()


@router.post("/deactivate", response_model=UserPreferenceResponse)
async def deactivate_cycle(
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    # Deactivate all cycles
    all_cycles = await db.execute(
        select(JobCycle).where(JobCycle.user_id == user_id)
    )
    for c in all_cycles.scalars().all():
        c.is_active = False

    pref = await get_or_create_preferences(user_id, db)
    pref.active_cycle_id = None
    pref.updated_at = datetime.now(timezone.utc)
    await db.flush()
    await db.refresh(pref)
    return pref


@router.get("", response_model=List[CycleResponse])
async def list_cycles(
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(JobCycle)
        .where(JobCycle.user_id == user_id)
        .order_by(JobCycle.start_date.desc())
    )
    return result.scalars().all()


@router.post("", response_model=CycleResponse)
async def create_cycle(
    body: CreateCycleRequest,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    cycle = JobCycle(
        user_id=user_id,
        name=body.name,
        start_date=body.start_date,
        end_date=body.end_date,
        is_active=False,
    )
    db.add(cycle)
    await db.flush()
    await db.refresh(cycle)
    return cycle


@router.patch("/{cycle_id}", response_model=CycleResponse)
async def update_cycle(
    cycle_id: uuid.UUID,
    body: UpdateCycleRequest,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(JobCycle).where(JobCycle.id == cycle_id, JobCycle.user_id == user_id)
    )
    cycle = result.scalar_one_or_none()
    if not cycle:
        raise HTTPException(status_code=404, detail="Cycle not found")
    data = body.model_dump(exclude_none=True)
    for k, v in data.items():
        setattr(cycle, k, v)
    await db.flush()
    await db.refresh(cycle)
    return cycle


@router.delete("/{cycle_id}")
async def delete_cycle(
    cycle_id: uuid.UUID,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(JobCycle).where(JobCycle.id == cycle_id, JobCycle.user_id == user_id)
    )
    cycle = result.scalar_one_or_none()
    if not cycle:
        raise HTTPException(status_code=404, detail="Cycle not found")
    # If this was the active cycle, clear it from preferences
    pref = await get_or_create_preferences(user_id, db)
    if pref.active_cycle_id == cycle_id:
        pref.active_cycle_id = None
        pref.updated_at = datetime.now(timezone.utc)
    await db.delete(cycle)
    return {"success": True}


@router.post("/{cycle_id}/activate", response_model=CycleResponse)
async def activate_cycle(
    cycle_id: uuid.UUID,
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(JobCycle).where(JobCycle.id == cycle_id, JobCycle.user_id == user_id)
    )
    cycle = result.scalar_one_or_none()
    if not cycle:
        raise HTTPException(status_code=404, detail="Cycle not found")

    # Deactivate all cycles for this user
    all_cycles = await db.execute(
        select(JobCycle).where(JobCycle.user_id == user_id)
    )
    for c in all_cycles.scalars().all():
        c.is_active = False

    cycle.is_active = True

    # Update preferences
    pref = await get_or_create_preferences(user_id, db)
    pref.active_cycle_id = cycle_id
    pref.updated_at = datetime.now(timezone.utc)

    await db.flush()
    await db.refresh(cycle)
    return cycle
