# Auth is now fully handled by Supabase on the frontend.
# This module only exposes a /me endpoint for session validation.

import uuid
from fastapi import APIRouter, Depends
from app.auth import get_current_user

router = APIRouter()


@router.get("/me")
def me(user: dict = Depends(get_current_user)):
    """Returns the current user's claims — useful for the frontend to validate a token."""
    return {"user_id": user["sub"], "email": user.get("email")}
