import uuid

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from jwt import PyJWKClient

from app.config import settings

security = HTTPBearer()

# PyJWKClient fetches and caches Supabase's public keys automatically.
# Works with both ES256 (new projects) and HS256 (legacy projects).
_jwks_client = PyJWKClient(settings.jwks_url, cache_keys=True)


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
) -> dict:
    token = credentials.credentials
    try:
        signing_key = _jwks_client.get_signing_key_from_jwt(token)
        payload = jwt.decode(
            token,
            signing_key.key,
            algorithms=["ES256", "HS256"],
            audience="authenticated",
        )
        return payload
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError as exc:
        raise HTTPException(status_code=401, detail=f"Invalid token: {exc}")


def current_user_id(user: dict = Depends(get_current_user)) -> uuid.UUID:
    return uuid.UUID(user["sub"])
