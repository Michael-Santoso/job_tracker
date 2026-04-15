import asyncio
import uuid
from datetime import datetime, timedelta, timezone

from google.oauth2.credentials import Credentials
from google.auth.transport.requests import Request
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
        raise ValueError("Gmail not connected for this user")

    creds = Credentials(
        token=integration.google_access_token,
        refresh_token=integration.google_refresh_token,
        token_uri="https://oauth2.googleapis.com/token",
        client_id=settings.google_client_id,
        client_secret=settings.google_client_secret,
    )

    if creds.expired and creds.refresh_token:
        creds.refresh(Request())
        integration.google_access_token = creds.token
        if creds.expiry:
            integration.google_token_expiry = creds.expiry.replace(tzinfo=timezone.utc)
        await db.flush()

    return creds


def _fetch_emails_sync(creds: Credentials, since: datetime) -> list[dict]:
    """
    Blocking Gmail fetch — run in a thread pool via asyncio.
    Fetches emails since `since` using a single batch HTTP request
    for all metadata, avoiding N+1 API calls.
    """
    service = build("gmail", "v1", credentials=creds, cache_discovery=False)

    after_epoch = int(since.timestamp())
    query = f"after:{after_epoch}"

    list_result = service.users().messages().list(
        userId="me", q=query, maxResults=50
    ).execute()

    messages = list_result.get("messages", [])
    if not messages:
        return []

    # Batch all metadata fetches into one HTTP request
    results: dict[str, dict] = {}

    def _callback(request_id: str, response, exception):
        if exception is None and response:
            results[request_id] = response

    batch = service.new_batch_http_request(callback=_callback)
    for msg in messages:
        batch.add(
            service.users().messages().get(
                userId="me",
                id=msg["id"],
                format="metadata",
                metadataHeaders=["Subject", "From", "Date"],
            ),
            request_id=msg["id"],
        )
    batch.execute()

    emails = []
    for msg_id, msg_data in results.items():
        headers = {
            h["name"]: h["value"]
            for h in msg_data.get("payload", {}).get("headers", [])
        }
        emails.append({
            "message_id": msg_id,
            "subject": headers.get("Subject", ""),
            "from_addr": headers.get("From", ""),
            "snippet": msg_data.get("snippet", ""),
            "date_str": headers.get("Date", ""),
        })

    return emails


async def fetch_recent_emails(
    user_id: uuid.UUID,
    db: AsyncSession,
    since: datetime | None = None,
) -> list[dict]:
    """
    Fetch emails from Gmail since `since`.

    `since` is always set to `gmail_last_synced_at` by the caller.
    For new users, `gmail_last_synced_at` is stamped at the moment they
    connect Gmail — so we never scan historical inbox, only new arrivals.

    All metadata is fetched in one batch request (no N+1).
    """
    creds = await _get_credentials(user_id, db)

    if since is None:
        # Fallback safety: only look back 24 hours if somehow since is missing
        since = datetime.now(timezone.utc) - timedelta(hours=24)

    return await asyncio.get_event_loop().run_in_executor(
        None, _fetch_emails_sync, creds, since
    )
