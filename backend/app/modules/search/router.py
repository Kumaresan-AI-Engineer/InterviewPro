from __future__ import annotations

from fastapi import APIRouter, Query

from ...core.deps import CtxDep
from ...core.utils import serialize
from ..common import PUBLISHED, company_map
from .service import rank

router = APIRouter(prefix="/search", tags=["search"])


@router.get("")
async def global_search(ctx: CtxDep, q: str = Query(min_length=1, max_length=200), limit: int = Query(5, ge=1, le=20)):
    ql = q.lower()
    companies = [c for c in await ctx.repo("client_companies").find() if ql in f"{c['name']} {c.get('industry', '')}".lower()][:limit]
    devs = [d for d in await ctx.repo("developer_profiles").find() if ql in f"{d['name']} {d.get('designation', '')} {' '.join(d.get('skills', []))}".lower()][:limit]
    docs = await ctx.repo("interview_questions").find(dict(PUBLISHED))
    ranked, mode = await rank(q, docs, semantic=True)
    cmap = await company_map(ctx)
    return {
        "companies": [{"id": c["_id"], "name": c["name"], "industry": c.get("industry"), "color": c.get("color")} for c in companies],
        "developers": [{"id": d["_id"], "name": d["name"], "designation": d.get("designation"), "avatar_color": d.get("avatar_color")} for d in devs],
        "questions": [{**{k: v for k, v in serialize(d).items() if k in ("id", "question_text", "topic", "difficulty", "company_id")}, "company_name": cmap.get(d["company_id"], {}).get("name"), "match_score": d["match_score"]} for d in ranked[:limit]],
        "mode": mode,
    }
