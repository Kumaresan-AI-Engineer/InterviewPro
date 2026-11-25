from __future__ import annotations

from datetime import timedelta

import bcrypt
from jose import JWTError, jwt

from .config import get_settings
from .utils import now


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode()[:72], bcrypt.gensalt(rounds=12)).decode()


def verify_password(password: str, hashed: str | None) -> bool:
    if not hashed:
        return False
    try:
        return bcrypt.checkpw(password.encode()[:72], hashed.encode())
    except ValueError:
        return False


def create_access_token(user_id: str, org_id: str, role: str, remember: bool = False) -> tuple[str, int]:
    s = get_settings()
    minutes = s.jwt_expire_minutes_remember if remember else s.jwt_expire_minutes
    exp = now() + timedelta(minutes=minutes)
    token = jwt.encode(
        {"sub": user_id, "org": org_id, "role": role, "exp": exp},
        s.jwt_secret,
        algorithm=s.jwt_algorithm,
    )
    return token, minutes * 60


def decode_token(token: str) -> dict | None:
    s = get_settings()
    try:
        return jwt.decode(token, s.jwt_secret, algorithms=[s.jwt_algorithm])
    except JWTError:
        return None
