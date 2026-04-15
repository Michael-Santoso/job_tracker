"""
Backfill job_status_history for jobs missing complete history.
Run from the backend/ directory: python backfill_history.py
"""
import asyncio
import random
import uuid
from datetime import datetime, timezone, timedelta

from sqlalchemy import select, delete
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession
from sqlalchemy.orm import sessionmaker

# Import from app — adjust path as needed
import sys, os
sys.path.insert(0, os.path.dirname(__file__))

from app.orm_models import JobApplication, JobStatusHistory

STATUS_ORDER = ["saved", "applied", "interview", "offer", "closed"]


def rand_days(min_d: int, max_d: int) -> timedelta:
    return timedelta(days=random.randint(min_d, max_d), hours=random.randint(0, 23))


async def backfill(database_url: str):
    engine = create_async_engine(database_url, echo=False)
    AsyncSessionLocal = sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    async with AsyncSessionLocal() as session:
        jobs_result = await session.execute(select(JobApplication).order_by(JobApplication.created_at))
        jobs = jobs_result.scalars().all()

        backfilled = 0
        skipped = 0

        for job in jobs:
            current_status = job.status
            if current_status not in STATUS_ORDER:
                skipped += 1
                continue

            current_idx = STATUS_ORDER.index(current_status)
            statuses_reached = STATUS_ORDER[: current_idx + 1]

            # Check existing history
            hist_result = await session.execute(
                select(JobStatusHistory)
                .where(JobStatusHistory.job_id == job.id)
                .order_by(JobStatusHistory.changed_at)
            )
            existing = hist_result.scalars().all()
            existing_to_statuses = {h.to_status for h in existing}

            # If all statuses are already recorded, skip
            if all(s in existing_to_statuses for s in statuses_reached):
                skipped += 1
                continue

            # Delete existing incomplete history and regenerate
            await session.execute(delete(JobStatusHistory).where(JobStatusHistory.job_id == job.id))

            now = datetime.now(timezone.utc)

            # Build timestamps for each status
            # Make timestamps timezone-aware
            created_at = job.created_at
            if created_at.tzinfo is None:
                created_at = created_at.replace(tzinfo=timezone.utc)

            timestamps: dict[str, datetime] = {}
            timestamps["saved"] = created_at

            if "applied" in statuses_reached:
                if job.applied_at:
                    t = job.applied_at
                    if t.tzinfo is None:
                        t = t.replace(tzinfo=timezone.utc)
                    timestamps["applied"] = t
                else:
                    timestamps["applied"] = timestamps["saved"] + rand_days(1, 5)

            if "interview" in statuses_reached:
                base = timestamps.get("applied", timestamps["saved"])
                timestamps["interview"] = base + rand_days(5, 14)

            if "offer" in statuses_reached:
                base = timestamps.get("interview", timestamps.get("applied", timestamps["saved"]))
                timestamps["offer"] = base + rand_days(7, 21)

            if "closed" in statuses_reached:
                prev = [s for s in statuses_reached if s != "closed"]
                base = timestamps.get(prev[-1]) if prev else timestamps["saved"]
                timestamps["closed"] = base + rand_days(1, 7)

            # Clamp all timestamps to not exceed now
            for s in statuses_reached:
                if timestamps[s] > now:
                    timestamps[s] = now - timedelta(hours=random.randint(1, 12))

            # Ensure ordering is strictly ascending
            for i in range(1, len(statuses_reached)):
                s = statuses_reached[i]
                prev_s = statuses_reached[i - 1]
                if timestamps[s] <= timestamps[prev_s]:
                    timestamps[s] = timestamps[prev_s] + timedelta(hours=random.randint(2, 24))
                    if timestamps[s] > now:
                        timestamps[s] = now - timedelta(hours=random.randint(0, 3))

            # Insert history entries
            prev_status = None
            for s in statuses_reached:
                entry = JobStatusHistory(
                    id=uuid.uuid4(),
                    job_id=job.id,
                    user_id=job.user_id,
                    from_status=prev_status,
                    to_status=s,
                    changed_at=timestamps[s],
                )
                session.add(entry)
                prev_status = s

            backfilled += 1

        await session.commit()
        print(f"Done. Backfilled: {backfilled}, Already complete: {skipped}")


if __name__ == "__main__":
    # Read database URL from app config
    from app.config import settings
    asyncio.run(backfill(settings.database_url))
