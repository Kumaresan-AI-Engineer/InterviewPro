"""Which LLM credentials apply to a request: the user's own saved key, else the organisation's, else the server environment."""

from __future__ import annotations

from ..core.config import get_settings
from ..core.db import OrgRepo
from ..core.secrets import decrypt
from .providers import LLMProvider, OpenAIProvider, get_provider


async def saved_config(org_id: str, user_id: str | None) -> tuple[dict | None, str | None]:
    """(settings row, 'personal' | 'organization') for the first scope that has a usable key."""
    repo = OrgRepo("ai_settings", org_id)
    for scope, q in (("personal", {"scope": "user", "owner_user_id": user_id}), ("organization", {"scope": "org"})):
        if scope == "personal" and not user_id:
            continue
        row = await repo.one(q)
        if row and row.get("api_key_enc") and decrypt(row["api_key_enc"]):
            return row, scope
    return None, None


async def provider_for(org_id: str, user_id: str | None = None) -> LLMProvider:
    row, _ = await saved_config(org_id, user_id)
    if not row:
        return get_provider()  # server environment (OPENAI_API_KEY ...) or demo mode
    s = get_settings()
    return OpenAIProvider(api_key=decrypt(row["api_key_enc"]), base_url=row.get("base_url") or s.openai_base_url, model=row.get("model") or s.openai_model)
