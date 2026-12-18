"""Reversible encryption for secrets stored in the database (API keys). A key must be sent to the provider, so it can be encrypted but not hashed.

The Fernet key comes from ``SETTINGS_ENCRYPTION_KEY`` if set (recommended in production), otherwise it is derived from ``JWT_SECRET``.
Changing that secret makes stored keys unreadable (they must be entered again) - decrypt() then returns None instead of raising.
"""

from __future__ import annotations

import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken

from .config import get_settings


def _fernet() -> Fernet:
    s = get_settings()
    raw = (s.settings_encryption_key or s.jwt_secret).encode()
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(b"iip-settings:" + raw).digest()))


def encrypt(plain: str) -> str:
    return _fernet().encrypt(plain.encode()).decode()


def decrypt(token: str) -> str | None:
    try:
        return _fernet().decrypt(token.encode()).decode()
    except (InvalidToken, ValueError):
        return None


def hint(plain: str) -> str:
    """'yk_live_••••7enw' - enough to recognise a key, never enough to use it."""
    return plain if len(plain) <= 8 else f"{plain[:7]}••••{plain[-4:]}"
