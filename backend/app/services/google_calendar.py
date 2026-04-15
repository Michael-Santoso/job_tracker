import uuid

from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.orm_models import UserIntegration


async def _get_credentials(user_id: uuid.UUID, db: AsyncSession) -> Credentials:
    result = await db.execute(
        select(UserIntegration).where(UserIntegration.user_id == user_id)
    )
    integration = result.scalar_one_or_none()
    if not integration or not integration.google_access_token:
        raise ValueError("Google Calendar not connected for this user")

    return Credentials(
        token=integration.google_access_token,
        refresh_token=integration.google_refresh_token,
        token_uri="https://oauth2.googleapis.com/token",
        client_id=settings.google_client_id,
        client_secret=settings.google_client_secret,
    )


async def create_calendar_event(
    user_id: uuid.UUID, event_inputs: dict, db: AsyncSession
) -> dict:
    creds = await _get_credentials(user_id, db)
    service = build("calendar", "v3", credentials=creds, cache_discovery=False)

    scheduled_at = event_inputs["scheduled_at"]
    event = {
        "summary": event_inputs["title"],
        "description": event_inputs.get("description", ""),
        "start": {"dateTime": scheduled_at, "timeZone": "UTC"},
        "end": {"dateTime": scheduled_at, "timeZone": "UTC"},
        "reminders": {"useDefault": True},
    }

    return service.events().insert(calendarId="primary", body=event).execute()
