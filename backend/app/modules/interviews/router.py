from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from ...core.deps import CtxDep
from ...core.utils import paginate, serialize
from ..common import bookmark_ids, company_map, developer_map, session_visibility, shape_question

router = APIRouter(prefix="/interviews", tags=["interviews"])


class InterviewPatch(BaseModel):
    job_role: str | None = Field(default=None, min_length=2, max_length=80)
    interview_date: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    experience_level: str | None = None
    status: Literal["selected", "rejected", "in_progress", "offer_declined", "pending"] | None = None


@router.get("")
async def list_interviews(ctx: CtxDep, company_id: str | None = None, developer_id: str | None = None, mine: bool = False,
                          page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100)):
    q: dict = {**session_visibility(ctx)}
    if company_id:
        q["company_id"] = company_id
    if developer_id:
        q["developer_id"] = developer_id
    if mine:
        q["owner_user_id"] = ctx.uid
    repo = ctx.repo("interview_sessions")
    total = await repo.count(q)
    rows = await repo.find(q, sort=[("interview_date", -1)], skip=(page - 1) * page_size, limit=page_size)
    companies, devs = await company_map(ctx), await developer_map(ctx)
    items = [{**serialize(s), "company": {"id": s["company_id"], "name": companies.get(s["company_id"], {}).get("name"), "color": companies.get(s["company_id"], {}).get("color")},
              "developer": {"id": s["developer_id"], "name": devs.get(s["developer_id"], {}).get("name"), "avatar_color": devs.get(s["developer_id"], {}).get("avatar_color")}} for s in rows]
    return {"items": items, **paginate(total, page, page_size)}


@router.get("/{session_id}")
async def get_interview(session_id: str, ctx: CtxDep):
    s = await ctx.repo("interview_sessions").one({"_id": session_id, **session_visibility(ctx)})
    if not s:
        raise HTTPException(404, "Interview not found")
    companies, devs, bms = await company_map(ctx), await developer_map(ctx), await bookmark_ids(ctx)
    rounds = await ctx.repo("interview_rounds").find({"session_id": session_id}, sort=[("round_number", 1)])
    qvis = {} if ctx.can_review else {"$or": [{"review_status": "published"}, {"submitted_by": ctx.uid}]}
    qs = await ctx.repo("interview_questions").find({"session_id": session_id, **qvis}, sort=[("round_number", 1), ("number", 1)], projection={"embedding": 0})
    shaped = [shape_question(q, companies, devs, bookmarks=bms) for q in qs]
    return {
        **serialize(s), "company": serialize(companies.get(s["company_id"])), "developer": serialize(devs.get(s["developer_id"])),
        "rounds": [{**serialize(r), "questions": [q for q in shaped if q["round_number"] == r["round_number"]]} for r in rounds],
    }


@router.patch("/{session_id}")
async def update_interview(session_id: str, body: InterviewPatch, ctx: CtxDep):
    s = await ctx.repo("interview_sessions").get(session_id)
    if not s:
        raise HTTPException(404, "Interview not found")
    if not ctx.can_review and s.get("owner_user_id") != ctx.uid:
        raise HTTPException(403, "Only the submitter or a reviewer can edit this interview")
    await ctx.repo("interview_sessions").update(session_id, body.model_dump(exclude_none=True))
    await ctx.audit("interview.updated", "interview", session_id, body.model_dump(exclude_none=True))
    return await get_interview(session_id, ctx)


@router.delete("/{session_id}", status_code=204)
async def delete_interview(session_id: str, ctx: CtxDep):
    s = await ctx.repo("interview_sessions").get(session_id)
    if not s:
        raise HTTPException(404, "Interview not found")
    if not ctx.can_review and s.get("owner_user_id") != ctx.uid:
        raise HTTPException(403, "Only the submitter or a reviewer can delete this interview")
    if s.get("published_count", 0) > 0 and not ctx.can_review:
        raise HTTPException(403, "Published interview records can only be removed by a reviewer")
    for col in ("interview_questions", "interview_rounds", "conversation_sources", "extraction_jobs"):
        await ctx.repo(col).delete_many({"session_id": session_id})
    await ctx.repo("interview_sessions").delete(session_id)
    await ctx.audit("interview.deleted", "interview", session_id)
