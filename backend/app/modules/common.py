"""Cross-module helpers: visibility rules, lookups, response shaping."""

from __future__ import annotations

from collections import defaultdict
from typing import Any

from ..core.deps import Ctx
from ..core.utils import serialize

PUBLISHED = {"review_status": "published", "kind": "reported"}
Q_PROJECTION = {"embedding": 0}


def session_visibility(ctx: Ctx) -> dict:
    """Sessions are visible to everyone once they have published questions; owners and reviewers always see theirs/all."""
    if ctx.can_review:
        return {}
    return {"$or": [{"published_count": {"$gt": 0}}, {"owner_user_id": ctx.uid}]}


def question_visibility(ctx: Ctx, include_unpublished: bool = False) -> dict:
    if include_unpublished and ctx.can_review:
        return {}
    return dict(PUBLISHED)


async def company_map(ctx: Ctx) -> dict[str, dict]:
    return {c["_id"]: c for c in await ctx.repo("client_companies").find()}


async def developer_map(ctx: Ctx) -> dict[str, dict]:
    return {d["_id"]: d for d in await ctx.repo("developer_profiles").find()}


async def occurrence_map(ctx: Ctx) -> dict[str, dict]:
    """canonical_id -> {count, company_ids} over PUBLISHED reported questions."""
    rows = await ctx.repo("interview_questions").find(dict(PUBLISHED), projection={"canonical_id": 1, "company_id": 1, "developer_id": 1})
    occ: dict[str, dict] = defaultdict(lambda: {"count": 0, "companies": set(), "developers": set()})
    for r in rows:
        o = occ[r.get("canonical_id")]
        o["count"] += 1
        o["companies"].add(r["company_id"])
        o["developers"].add(r["developer_id"])
    return occ


async def bookmark_ids(ctx: Ctx) -> set[str]:
    return {b["question_id"] for b in await ctx.repo("bookmarks").find({"user_id": ctx.uid})}


def shape_question(q: dict, companies: dict, developers: dict, *, bookmarks: set[str] | None = None, occ: dict | None = None, sessions: dict | None = None) -> dict:
    out = serialize(q)
    c = companies.get(q.get("company_id")) or {}
    d = developers.get(q.get("developer_id")) or {}
    out["company"] = {"id": c.get("_id"), "name": c.get("name"), "color": c.get("color"), "slug": c.get("slug")}
    out["developer"] = {"id": d.get("_id"), "name": d.get("name"), "avatar_color": d.get("avatar_color")}
    if bookmarks is not None:
        out["bookmarked"] = q["_id"] in bookmarks
    if occ is not None:
        o = occ.get(q.get("canonical_id"))
        out["occurrences"] = o["count"] if o else 0
        out["occurrence_companies"] = len(o["companies"]) if o else 0
    if sessions is not None:
        s = sessions.get(q.get("session_id")) or {}
        out["attempt_number"] = s.get("attempt_number")
    return out


async def recount_session(ctx: Ctx, session_id: str) -> None:
    qs = await ctx.repo("interview_questions").find({"session_id": session_id}, projection={"review_status": 1, "kind": 1})
    published = sum(1 for q in qs if q.get("review_status") == "published" and q.get("kind") == "reported")
    needs = sum(1 for q in qs if q.get("review_status") in ("pending", "needs_review"))
    status = "published" if published and not needs else ("needs_review" if needs else ("published" if published else "rejected"))
    await ctx.repo("interview_sessions").update(session_id, {"published_count": published, "question_count": len(qs), "extraction_status": status})


def ensure(cond: bool, status: int, msg: str) -> None:
    from fastapi import HTTPException

    if not cond:
        raise HTTPException(status, msg)


def pick(d: dict, keys: list[str]) -> dict[str, Any]:
    return {k: d[k] for k in keys if k in d}
