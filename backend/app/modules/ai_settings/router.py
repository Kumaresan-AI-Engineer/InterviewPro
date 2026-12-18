"""Settings -> AI provider: the API key (and base URL / model) is entered in the UI, stored ENCRYPTED, and used by the agents.

Scopes: ``me`` (any user, applies to that user's requests) and ``org`` (admins, applies to everyone without a personal key).
The key is write-only: it is never returned, only a masked hint.
"""

from __future__ import annotations

import time
from typing import Literal

import httpx
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from ...ai import resolver
from ...ai.providers import OpenAIProvider
from ...core.config import get_settings
from ...core.deps import CtxDep
from ...core.secrets import decrypt, encrypt, hint
from ...core.utils import new_id

router = APIRouter(prefix="/settings/ai", tags=["settings"])
Scope = Literal["me", "org"]


class AiIn(BaseModel):
    scope: Scope = "me"
    base_url: str | None = Field(default=None, max_length=300, pattern=r"^https?://\S+$")
    model: str | None = Field(default=None, max_length=120)
    api_key: str | None = Field(default=None, max_length=500)  # omitted = keep the stored key


def _q(ctx, scope: Scope) -> dict:
    return {"scope": "user", "owner_user_id": ctx.uid} if scope == "me" else {"scope": "org"}


def _view(row: dict | None) -> dict:
    if not row:
        return {"configured": False}
    key = decrypt(row["api_key_enc"]) if row.get("api_key_enc") else None
    return {"configured": bool(key), "key_hint": hint(key) if key else None, "base_url": row.get("base_url"), "model": row.get("model"), "updated_at": row.get("updated_at") or row.get("created_at"),
            "unreadable": bool(row.get("api_key_enc")) and key is None}  # the encryption secret changed: enter the key again


def _guard(ctx, scope: Scope) -> None:
    if scope == "org" and not ctx.is_admin:
        raise HTTPException(403, "Only an administrator can change the organisation-wide key")


@router.get("")
async def get_ai(ctx: CtxDep):
    repo = ctx.repo("ai_settings")
    mine, org = await repo.one(_q(ctx, "me")), await repo.one(_q(ctx, "org"))
    row, source = await resolver.saved_config(ctx.org_id, ctx.uid)
    s = get_settings()
    env_live = bool(s.openai_api_key) and s.llm_provider == "openai"
    return {"personal": _view(mine), "organization": _view(org) | {"editable": ctx.is_admin}, "defaults": {"base_url": s.openai_base_url, "model": s.openai_model},
            "effective": {"source": source or ("environment" if env_live else "none"), "base_url": (row or {}).get("base_url") or s.openai_base_url, "model": (row or {}).get("model") or s.openai_model}}


@router.put("")
async def save_ai(ctx: CtxDep, body: AiIn):
    _guard(ctx, body.scope)
    repo = ctx.repo("ai_settings")
    cur = await repo.one(_q(ctx, body.scope))
    key = body.api_key.strip() if body.api_key else None
    if not key and not (cur and cur.get("api_key_enc")):
        raise HTTPException(422, "Enter the API key")
    doc = {"base_url": (body.base_url or "").rstrip("/") or None, "model": (body.model or "").strip() or None, "updated_by": ctx.uid}
    if key:
        doc["api_key_enc"] = encrypt(key)
    if cur:
        await repo.update(cur["_id"], doc)
    else:
        await repo.insert({"_id": new_id(), **_q(ctx, body.scope), **doc, "api_key_enc": doc["api_key_enc"]})
    await ctx.audit("settings.ai.save", "ai_settings", None, {"scope": body.scope, "key_changed": bool(key)})  # the key itself is never logged
    return await get_ai(ctx)


@router.delete("")
async def delete_ai(ctx: CtxDep, scope: Scope = Query("me")):
    _guard(ctx, scope)
    await ctx.repo("ai_settings").delete_many(_q(ctx, scope))
    await ctx.audit("settings.ai.delete", "ai_settings", None, {"scope": scope})
    return await get_ai(ctx)


@router.post("/test")
async def test_ai(ctx: CtxDep, body: AiIn):
    """One tiny completion with the values from the form (or the stored key if the form's key is empty). Nothing is saved."""
    _guard(ctx, body.scope)
    s = get_settings()
    key = body.api_key.strip() if body.api_key else None
    stored = await ctx.repo("ai_settings").one(_q(ctx, body.scope))
    if not key and stored and stored.get("api_key_enc"):
        key = decrypt(stored["api_key_enc"])
    if not key:
        raise HTTPException(422, "Enter the API key to test it")
    p = OpenAIProvider(api_key=key, base_url=(body.base_url or (stored or {}).get("base_url") or s.openai_base_url).rstrip("/"), model=body.model or (stored or {}).get("model") or s.openai_model)
    t = time.perf_counter()
    try:
        await p._complete('Reply with JSON {"ok": true}', "ping", 20)
    except httpx.HTTPStatusError as e:
        msg = {401: "The provider rejected the key (401). Check the key and the base URL.", 403: "The key is not allowed to use this model (403).", 404: "Model or base URL not found (404).", 429: "Rate limited (429)."}.get(e.response.status_code, f"The provider returned {e.response.status_code}.")
        return {"ok": False, "message": msg}
    except httpx.HTTPError as e:
        return {"ok": False, "message": f"Could not reach {p._base_url}: {e.__class__.__name__}"}
    return {"ok": True, "message": f"Connected - model {p.model} answered in {round(time.perf_counter() - t, 1)} s", "model": p.model, "latency_s": round(time.perf_counter() - t, 1)}

