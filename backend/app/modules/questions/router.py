from __future__ import annotations

from collections import defaultdict
from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from ...ai.embeddings import cosine, get_embedder
from ...core.deps import CtxDep, ReviewerDep
from ...core.utils import paginate
from ..common import PUBLISHED, bookmark_ids, company_map, developer_map, occurrence_map, recount_session, shape_question
from ..search.service import rank

router = APIRouter(prefix="/questions", tags=["questions"])

DIFF_ORDER = {"Easy": 0, "Medium": 1, "Hard": 2}
Action = Literal["approve", "reject", "publish", "unpublish", "needs_review"]


class QuestionPatch(BaseModel):
    question_text: str | None = Field(default=None, min_length=8, max_length=1500)
    original_answer: str | None = Field(default=None, max_length=8000)
    improved_answer: str | None = Field(default=None, max_length=8000)
    topic: str | None = None
    difficulty: Literal["Easy", "Medium", "Hard"] | None = None
    round_number: int | None = Field(default=None, ge=1, le=20)
    is_coding: bool | None = None


class ReviewIn(BaseModel):
    action: Action
    note: str | None = Field(default=None, max_length=500)


class BulkReviewIn(BaseModel):
    ids: list[str] = Field(min_length=1, max_length=200)
    action: Action


def _filters(ctx, company_id, topic, difficulty, round_type, job_role, developer_id, kind, status, is_coding) -> dict:
    q: dict = {}
    if ctx.can_review and status:
        if status != "all":
            q["review_status"] = status
    else:
        q.update(PUBLISHED)  # everyone else only ever sees published, reported interview questions
    if kind and ctx.can_review:
        q["kind"] = kind
    if company_id:
        q["company_id"] = company_id
    if topic:
        q["topic"] = {"$in": [t for t in topic.split(",") if t]}
    if difficulty:
        q["difficulty"] = {"$in": [t for t in difficulty.split(",") if t]}
    if round_type:
        q["round_type"] = round_type
    if job_role:
        q["job_role"] = {"$regex": job_role.replace("\\", ""), "$options": "i"}
    if developer_id:
        q["developer_id"] = developer_id
    if is_coding is not None:
        q["is_coding"] = is_coding
    return q


@router.get("")
async def list_questions(
    ctx: CtxDep, q: str | None = None, semantic: bool = False, company_id: str | None = None, topic: str | None = None, difficulty: str | None = None,
    round_type: str | None = Query(None, alias="round"), job_role: str | None = None, developer_id: str | None = None, kind: str | None = None,
    status: str | None = None, is_coding: bool | None = None, bookmarked: bool = False, sort: str = "relevance",
    page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100),
):
    query = _filters(ctx, company_id, topic, difficulty, round_type, job_role, developer_id, kind, status, is_coding)
    bms = await bookmark_ids(ctx)
    if bookmarked:
        query["_id"] = {"$in": list(bms)}
    docs = await ctx.repo("interview_questions").find(query, projection=None if (q and semantic) else {"embedding": 0})
    mode = "none"
    if q:
        docs, mode = await rank(q, docs, semantic=semantic)
    occ = await occurrence_map(ctx)
    if sort == "frequent":
        docs.sort(key=lambda d: (occ.get(d.get("canonical_id"), {"count": 0})["count"], d.get("created_at")), reverse=True)
    elif sort == "recent" or (sort == "relevance" and not q):
        docs.sort(key=lambda d: (d.get("interview_date") or "", d.get("created_at")), reverse=True)
    elif sort == "difficulty":
        docs.sort(key=lambda d: DIFF_ORDER.get(d["difficulty"], 1), reverse=True)
    total, start = len(docs), (page - 1) * page_size
    window = docs[start : start + page_size]
    companies, devs = await company_map(ctx), await developer_map(ctx)
    sessions = {s["_id"]: s for s in await ctx.repo("interview_sessions").find({"_id": {"$in": list({d["session_id"] for d in window})}}, projection={"attempt_number": 1})} if window else {}
    items = []
    for d in window:
        item = shape_question(d, companies, devs, bookmarks=bms, occ=occ, sessions=sessions)
        if "match_score" in d:
            item["match_score"] = d["match_score"]
        items.append(item)
    facets = defaultdict(lambda: defaultdict(int))
    for d in docs:
        facets["topic"][d["topic"]] += 1
        facets["difficulty"][d["difficulty"]] += 1
    return {"items": items, "search_mode": mode, "facets": {k: dict(v) for k, v in facets.items()}, **paginate(total, page, page_size)}


@router.get("/frequent")
async def frequent_questions(ctx: CtxDep, company_id: str | None = None, topic: str | None = None, limit: int = Query(8, ge=1, le=50)):
    q: dict = dict(PUBLISHED)
    if company_id:
        q["company_id"] = company_id
    if topic:
        q["topic"] = topic
    rows = await ctx.repo("interview_questions").find(q, projection={"embedding": 0})
    companies, bms = await company_map(ctx), await bookmark_ids(ctx)
    groups: dict[str, dict] = {}
    for r in rows:
        g = groups.setdefault(r["canonical_id"], {"canonical_id": r["canonical_id"], "text": r["question_text"], "topic": r["topic"], "difficulty": r["difficulty"], "occurrences": 0, "company_ids": set(), "sample_question_id": r["_id"]})
        g["occurrences"] += 1
        g["company_ids"].add(r["company_id"])
    out = sorted(groups.values(), key=lambda g: (g["occurrences"], len(g["company_ids"])), reverse=True)[:limit]
    return {"items": [{**{k: v for k, v in g.items() if k != "company_ids"}, "bookmarked": g["sample_question_id"] in bms,
                       "companies": [{"id": c, "name": companies[c]["name"], "color": companies[c].get("color")} for c in sorted(g["company_ids"]) if c in companies]} for g in out]}


@router.post("/bulk-review")
async def bulk_review(body: BulkReviewIn, ctx: ReviewerDep):
    done, skipped = 0, []
    for qid in body.ids:
        try:
            await _apply_review(ctx, qid, body.action, None)
            done += 1
        except HTTPException as e:
            skipped.append({"id": qid, "reason": e.detail})
    return {"updated": done, "skipped": skipped}


@router.get("/{question_id}")
async def get_question(question_id: str, ctx: CtxDep):
    doc = await ctx.repo("interview_questions").get(question_id)
    if not doc or (not ctx.can_review and doc.get("review_status") != "published" and doc.get("submitted_by") != ctx.uid):
        raise HTTPException(404, "Question not found")
    companies, devs, bms, occ = await company_map(ctx), await developer_map(ctx), await bookmark_ids(ctx), await occurrence_map(ctx)
    sess = await ctx.repo("interview_sessions").get(doc["session_id"])
    out = shape_question(doc, companies, devs, bookmarks=bms, occ=occ, sessions={doc["session_id"]: sess or {}})
    out["session"] = {"id": doc["session_id"], "job_role": (sess or {}).get("job_role"), "interview_date": (sess or {}).get("interview_date"), "attempt_number": (sess or {}).get("attempt_number")}
    # every historical occurrence of the same canonical question (kept separate, never merged away)
    same = await ctx.repo("interview_questions").find({**PUBLISHED, "canonical_id": doc["canonical_id"]}, projection={"embedding": 0})
    sess_map = {s["_id"]: s for s in await ctx.repo("interview_sessions").find({"_id": {"$in": [x["session_id"] for x in same]}})} if same else {}
    out["occurrence_list"] = [{"question_id": x["_id"], "company": {"id": x["company_id"], "name": companies.get(x["company_id"], {}).get("name"), "color": companies.get(x["company_id"], {}).get("color")},
                               "developer": {"id": x["developer_id"], "name": devs.get(x["developer_id"], {}).get("name")}, "interview_date": x.get("interview_date"),
                               "round_name": x.get("round_name"), "attempt_number": sess_map.get(x["session_id"], {}).get("attempt_number")} for x in same]
    out["similar"] = await _similar(ctx, doc, companies, devs, bms, occ)
    return out


async def _similar(ctx, doc: dict, companies, devs, bms, occ, limit: int = 5) -> list[dict]:
    emb = get_embedder()
    if not doc.get("embedding") or doc.get("embedding_model") != emb.name:
        return []
    pool = await ctx.repo("interview_questions").find({**PUBLISHED, "canonical_id": {"$ne": doc["canonical_id"]}})
    scored = [(cosine(doc["embedding"], p["embedding"]), p) for p in pool if p.get("embedding") and p.get("embedding_model") == doc["embedding_model"]]
    scored = sorted([x for x in scored if x[0] >= 0.35], key=lambda x: x[0], reverse=True)[:limit]
    return [{**shape_question({k: v for k, v in p.items() if k != "embedding"}, companies, devs, bookmarks=bms, occ=occ), "similarity": round(s, 3)} for s, p in scored]


@router.patch("/{question_id}")
async def edit_question(question_id: str, body: QuestionPatch, ctx: ReviewerDep):
    repo = ctx.repo("interview_questions")
    doc = await repo.get(question_id)
    if not doc:
        raise HTTPException(404, "Question not found")
    changes = body.model_dump(exclude_none=True)
    from ...ai.taxonomy import TOPICS

    if "topic" in changes and changes["topic"] not in TOPICS:
        raise HTTPException(422, f"Unknown topic. Use one of: {', '.join(TOPICS)}")
    if "round_number" in changes:
        r = await ctx.repo("interview_rounds").one({"session_id": doc["session_id"], "round_number": changes["round_number"]})
        changes["round_name"], changes["round_type"] = (r["name"], r.get("type")) if r else (f"Round {changes['round_number']}", "Technical")
    if "extracted_snapshot" not in doc:  # keep what the extractor produced so edits are always auditable and reversible
        changes["extracted_snapshot"] = {k: doc.get(k) for k in ("question_text", "original_answer", "improved_answer", "topic", "difficulty", "round_number")}
    changes.update(edited=True, edited_by=ctx.uid)
    await repo.update(question_id, changes)
    await ctx.audit("question.edited", "question", question_id, {k: v for k, v in changes.items() if k != "extracted_snapshot"})
    return await get_question(question_id, ctx)


async def _apply_review(ctx, question_id: str, action: str, note: str | None) -> dict:
    repo = ctx.repo("interview_questions")
    doc = await repo.get(question_id)
    if not doc:
        raise HTTPException(404, "Question not found")
    if action == "publish" and doc.get("kind") == "practice":
        raise HTTPException(400, "ChatGPT-generated practice questions cannot be published as historical interview records.")
    if action == "publish" and not (doc.get("original_answer") or doc.get("improved_answer")):
        raise HTTPException(400, "A question needs at least one answer before it can be published.")
    status = {"approve": "approved", "reject": "rejected", "publish": "published", "unpublish": "approved", "needs_review": "needs_review"}[action]
    await repo.update(question_id, {"review_status": status, "reviewed_by": ctx.uid, "review_note": note})
    await recount_session(ctx, doc["session_id"])
    await ctx.audit(f"question.{action}", "question", question_id, {"company_id": doc["company_id"], "note": note})
    return {"id": question_id, "review_status": status}


@router.post("/{question_id}/review")
async def review_question(question_id: str, body: ReviewIn, ctx: ReviewerDep):
    return await _apply_review(ctx, question_id, body.action, body.note)
