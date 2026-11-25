from __future__ import annotations

from collections import Counter, defaultdict

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from ...core.deps import CtxDep
from ..common import PUBLISHED, bookmark_ids, company_map, developer_map, shape_question

router = APIRouter(tags=["preparation"])

# Foundation-first study order; topics are bucketed so the plan builds on prerequisites.
TIERS = {
    "Python": 1, "SQL": 1, "Data Structures and Algorithms": 1, "Behavioral": 5,
    "MongoDB": 2, "FastAPI": 2, "Django": 2, "Machine Learning": 2,
    "Deep Learning": 3, "LLM": 3, "RAG": 3, "LangChain": 4, "LangGraph": 4, "Generative AI": 4,
    "System Design": 4, "DevOps": 4, "Cloud Computing": 4,
}
HOURS_PER_QUESTION = 0.4


class GuideIn(BaseModel):
    company_id: str
    job_role: str | None = Field(default=None, max_length=80)


class ProgressIn(BaseModel):
    completed: bool | None = None
    note: str | None = Field(default=None, max_length=2000)
    company_id: str | None = None


class BookmarkIn(BaseModel):
    question_id: str


def _group(rows: list[dict]) -> list[dict]:
    g: dict[str, dict] = {}
    for r in rows:
        x = g.setdefault(r["canonical_id"], {"canonical_id": r["canonical_id"], "question_id": r["_id"], "text": r["question_text"], "topic": r["topic"], "difficulty": r["difficulty"], "occurrences": 0, "rounds": set(), "is_coding": r.get("is_coding"), "ids": []})
        x["occurrences"] += 1
        x["ids"].append(r["_id"])
        x["rounds"].add(r.get("round_type") or "Technical")
    out = sorted(g.values(), key=lambda x: x["occurrences"], reverse=True)
    for x in out:
        x["rounds"] = sorted(x["rounds"])
    return out


@router.post("/preparation/guide")
async def preparation_guide(body: GuideIn, ctx: CtxDep):
    company = await ctx.repo("client_companies").get(body.company_id)
    if not company:
        raise HTTPException(404, "Company not found")
    rows = await ctx.repo("interview_questions").find({**PUBLISHED, "company_id": body.company_id}, projection={"embedding": 0})
    role_match = True
    if body.job_role:
        role_terms = [t for t in body.job_role.lower().split() if len(t) > 2]
        filtered = [r for r in rows if any(t in (r.get("job_role") or "").lower() for t in role_terms)]
        if len(filtered) >= 6:
            rows = filtered
        else:
            role_match = False  # not enough role-specific history: fall back to company-wide data and say so
    if not rows:
        return {"company": {"id": company["_id"], "name": company["name"], "color": company.get("color")}, "empty": True, "total_questions": 0, "role_match": role_match}
    progress = {p["question_id"]: p for p in await ctx.repo("preparation_progress").find({"user_id": ctx.uid})}
    bms = await bookmark_ids(ctx)
    groups = _group(rows)
    # representative question per canonical -> progress keyed by that id
    for g in groups:
        ps = [progress[i] for i in g["ids"] if i in progress]
        g.update(completed=any(p.get("completed") for p in ps), bookmarked=any(i in bms for i in g["ids"]), note=next((p["note"] for p in ps if p.get("note")), None))
        del g["ids"]
    topics = Counter(r["topic"] for r in rows)
    total = sum(topics.values())
    topic_list = [{"topic": t, "count": n, "share": round(n / total, 3), "priority": "High" if n / total >= 0.15 else ("Medium" if n / total >= 0.07 else "Low")} for t, n in topics.most_common()]
    rounds = Counter(r.get("round_type") or "Technical" for r in rows)
    sessions = len({r["session_id"] for r in rows})
    steps = []
    for t in sorted(topics, key=lambda t: (TIERS.get(t, 3), -topics[t])):
        n = len({r["canonical_id"] for r in rows if r["topic"] == t})
        steps.append({"topic": t, "question_count": n, "est_hours": round(max(1, n * HOURS_PER_QUESTION), 1), "tier": TIERS.get(t, 3),
                      "why": "Appears in " + f"{round(100 * topics[t] / total)}% of reported questions for {company['name']}."})
    for i, s in enumerate(steps, 1):
        s["order"] = i
    coding = [g for g in groups if g["is_coding"] and g["topic"] != "System Design"][:8]
    design = [g for g in groups if g["topic"] == "System Design"][:6]
    done = sum(1 for g in groups if g["completed"])
    return {
        "company": {"id": company["_id"], "name": company["name"], "color": company.get("color"), "industry": company.get("industry")},
        "job_role": body.job_role, "role_match": role_match, "empty": False, "basis": {"questions": len(rows), "interviews": sessions, "unique_questions": len(groups)},
        "method": "Aggregated from published historical interview records (frequency, round and topic statistics). Not LLM-generated.",
        "frequent_questions": groups[:12], "topics": topic_list, "rounds": [{"type": t, "count": n, "share": round(n / total, 3)} for t, n in rounds.most_common()],
        "coding_problems": coding, "system_design": design, "recommended_order": steps, "progress": {"completed": done, "total": len(groups), "percent": round(100 * done / len(groups))},
    }


@router.get("/preparation/progress")
async def get_progress(ctx: CtxDep, company_id: str | None = None):
    qfilter = {**PUBLISHED, **({"company_id": company_id} if company_id else {})}
    rows = await ctx.repo("interview_questions").find(qfilter, projection={"embedding": 0})
    prog = {p["question_id"]: p for p in await ctx.repo("preparation_progress").find({"user_id": ctx.uid})}
    by_topic: dict[str, dict] = defaultdict(lambda: {"total": 0, "completed": 0})
    canon: dict[str, dict] = {}  # progress is tracked per unique (canonical) question, not per historical occurrence
    for r in rows:
        c = canon.setdefault(r["canonical_id"], {"topic": r["topic"], "done": False})
        c["done"] = c["done"] or bool(prog.get(r["_id"], {}).get("completed"))
    for c in canon.values():
        by_topic[c["topic"]]["total"] += 1
        by_topic[c["topic"]]["completed"] += c["done"]
    # blend completion with mock-interview scores per topic to find weak areas
    mocks = await ctx.repo("mock_interviews").find({"user_id": ctx.uid, "status": "completed"})
    scores: dict[str, list[float]] = defaultdict(list)
    for m in mocks:
        for qa in (m.get("evaluation") or {}).get("per_question", []):
            if qa.get("topic") and qa.get("score") is not None:
                scores[qa["topic"]].append(qa["score"])
    topics = []
    for t, v in by_topic.items():
        completion = v["completed"] / v["total"] if v["total"] else 0
        mock_avg = sum(scores[t]) / len(scores[t]) / 10 if scores.get(t) else None
        strength = completion if mock_avg is None else 0.5 * completion + 0.5 * mock_avg
        topics.append({"topic": t, **v, "percent": round(100 * completion), "mock_score": round(mock_avg * 10, 1) if mock_avg is not None else None, "strength": round(strength, 3)})
    topics.sort(key=lambda x: x["strength"])
    total, completed = sum(v["total"] for v in by_topic.values()), sum(v["completed"] for v in by_topic.values())
    return {
        "summary": {"total": total, "completed": completed, "percent": round(100 * completed / total) if total else 0, "bookmarks": len(await bookmark_ids(ctx))},
        "topics": topics, "weak_topics": [t["topic"] for t in topics if t["total"] >= 2][:3],
        "items": [{"question_id": k, "completed": v.get("completed", False), "note": v.get("note")} for k, v in prog.items()],
    }


@router.put("/preparation/progress/{question_id}")
async def update_progress(question_id: str, body: ProgressIn, ctx: CtxDep):
    q = await ctx.repo("interview_questions").get(question_id)
    if not q or q.get("review_status") != "published":
        raise HTTPException(404, "Question not found")
    changes = body.model_dump(exclude_none=True, exclude={"company_id"})
    await ctx.repo("preparation_progress").upsert({"user_id": ctx.uid, "question_id": question_id}, {**changes, "company_id": q["company_id"], "topic": q["topic"]})
    p = await ctx.repo("preparation_progress").one({"user_id": ctx.uid, "question_id": question_id})
    return {"question_id": question_id, "completed": bool(p.get("completed")), "note": p.get("note")}


@router.get("/preparation/notes")
async def my_notes(ctx: CtxDep):
    notes = await ctx.repo("preparation_progress").find({"user_id": ctx.uid, "note": {"$nin": [None, ""]}}, sort=[("updated_at", -1)])
    qs = {q["_id"]: q for q in await ctx.repo("interview_questions").find({"_id": {"$in": [n["question_id"] for n in notes]}}, projection={"question_text": 1, "difficulty": 1, "company_id": 1})} if notes else {}
    return {"items": [{"question_id": n["question_id"], "note": n["note"], "topic": n.get("topic"), "question_text": qs.get(n["question_id"], {}).get("question_text"),
                       "difficulty": qs.get(n["question_id"], {}).get("difficulty"), "company_id": qs.get(n["question_id"], {}).get("company_id")} for n in notes]}


@router.get("/bookmarks")
async def list_bookmarks(ctx: CtxDep):
    ids = list(await bookmark_ids(ctx))
    rows = await ctx.repo("interview_questions").find({"_id": {"$in": ids}, "review_status": "published"}, projection={"embedding": 0}) if ids else []
    companies, devs = await company_map(ctx), await developer_map(ctx)
    return {"items": [shape_question(r, companies, devs, bookmarks=set(ids)) for r in rows]}


@router.post("/bookmarks", status_code=201)
async def add_bookmark(body: BookmarkIn, ctx: CtxDep):
    q = await ctx.repo("interview_questions").get(body.question_id)
    if not q or (q.get("review_status") != "published" and not ctx.can_review):
        raise HTTPException(404, "Question not found")
    await ctx.repo("bookmarks").upsert({"user_id": ctx.uid, "question_id": body.question_id}, {"company_id": q["company_id"]})
    return {"question_id": body.question_id, "bookmarked": True}


@router.delete("/bookmarks/{question_id}")
async def remove_bookmark(question_id: str, ctx: CtxDep):
    await ctx.repo("bookmarks").delete_many({"user_id": ctx.uid, "question_id": question_id})
    return {"question_id": question_id, "bookmarked": False}
