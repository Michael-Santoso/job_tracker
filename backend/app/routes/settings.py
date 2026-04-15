import io
import uuid

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import current_user_id
from app.database import get_db
from app.orm_models import UserPreference

router = APIRouter()


def _extract_pdf_text(data: bytes) -> str:
    try:
        from pypdf import PdfReader
        reader = PdfReader(io.BytesIO(data))
        pages = [page.extract_text() or "" for page in reader.pages]
        return "\n".join(pages).strip()
    except Exception as e:
        raise HTTPException(status_code=422, detail=f"Could not read PDF: {e}")


@router.post("/resume")
async def upload_resume(
    file: UploadFile = File(...),
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    data = await file.read()
    filename = (file.filename or "").lower()

    if filename.endswith(".pdf"):
        text = _extract_pdf_text(data)
    elif filename.endswith((".txt", ".md")):
        text = data.decode("utf-8", errors="replace").strip()
    else:
        # Try UTF-8 decode as a fallback for plain text
        try:
            text = data.decode("utf-8").strip()
        except UnicodeDecodeError:
            raise HTTPException(status_code=422, detail="Unsupported file type. Upload a PDF or plain text file.")

    if not text:
        raise HTTPException(status_code=422, detail="Could not extract any text from the file.")

    stmt = pg_insert(UserPreference).values(user_id=user_id, resume_text=text)
    stmt = stmt.on_conflict_do_update(
        index_elements=["user_id"],
        set_={"resume_text": text},
    )
    await db.execute(stmt)
    await db.flush()

    return {"success": True, "preview": text[:300]}


@router.get("/resume")
async def get_resume(
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(UserPreference.resume_text).where(UserPreference.user_id == user_id)
    )
    text = result.scalar_one_or_none()
    return {"resume_text": text}


@router.delete("/resume")
async def delete_resume(
    user_id: uuid.UUID = Depends(current_user_id),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(UserPreference).where(UserPreference.user_id == user_id)
    )
    pref = result.scalar_one_or_none()
    if pref:
        pref.resume_text = None
        await db.flush()
    return {"success": True}
