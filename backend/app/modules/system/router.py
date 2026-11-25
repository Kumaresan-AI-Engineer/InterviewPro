from __future__ import annotations

from fastapi import APIRouter

from ...ai.dispatch import queue_mode
from ...ai.embeddings import get_embedder
from ...ai.providers import provider_status
from ...ai.taxonomy import DIFFICULTIES, EXPERIENCE_LEVELS, ROUND_TYPES, STATUSES, TOPICS
from ...core.config import get_settings
from ...core.db import db_state
from ...core.deps import CtxDep

router = APIRouter(prefix="/system", tags=["system"])


@router.get("/status")
async def status():
    s = get_settings()
    emb = get_embedder()
    return {
        "app": s.app_name, "environment": s.environment,
        "database": {"mode": db_state.mode, "persistent": db_state.mode == "mongodb", "detail": db_state.detail},
        "queue": {"mode": await queue_mode()},
        "llm": provider_status(),
        "embeddings": {"model": emb.name, "demo_mode": emb.is_demo},
        "sso": {"configured": s.sso_configured, "provider_name": s.sso_provider_name},
    }


@router.get("/taxonomy")
async def taxonomy(ctx: CtxDep):
    return {"topics": TOPICS, "difficulties": DIFFICULTIES, "round_types": ROUND_TYPES, "statuses": STATUSES, "experience_levels": EXPERIENCE_LEVELS}


@router.get("/notifications")
async def notifications(ctx: CtxDep, limit: int = 12):
    logs = await ctx.repo("audit_logs").find({"action": {"$in": ["submission.created", "submission.published", "question.publish", "question.reject", "company.created"]}},
                                              sort=[("created_at", -1)], limit=limit)
    labels = {
        "submission.created": ("New interview submitted", "/submit"),
        "submission.published": ("Questions published", "/questions"),
        "question.publish": ("A question was published", "/questions"),
        "question.reject": ("A question was rejected", "/questions"),
        "company.created": ("New client company added", "/companies"),
    }
    items = []
    for log in logs:
        title, href = labels[log["action"]]
        meta = log.get("meta") or {}
        body = meta.get("company") or meta.get("name") or (f"{meta['count']} questions" if meta.get("count") else "")
        href = f"/submit/{log['entity_id']}" if log["action"] == "submission.created" else href
        items.append({"id": log["_id"], "title": title, "body": f"{log.get('actor_name', 'Someone')} - {body}".strip(" -"), "created_at": log["created_at"].isoformat(), "href": href})
    return {"items": items}
