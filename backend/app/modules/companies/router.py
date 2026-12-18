from __future__ import annotations

from collections import Counter, defaultdict

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field, HttpUrl

from ...core.deps import AdminDep, CtxDep, ReviewerDep
from ...core.utils import paginate, serialize, slugify
from ..common import PUBLISHED, developer_map, session_visibility

router = APIRouter(prefix="/companies", tags=["companies"])

PALETTE = ["#4f46e5", "#7c3aed", "#0284c7", "#0d9488", "#d97706", "#db2777", "#475569", "#059669"]


class CompanyIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    industry: str = Field(min_length=2, max_length=60)
    website: HttpUrl | None = None
    description: str | None = Field(default=None, max_length=600)
    headquarters: str | None = Field(default=None, max_length=80)
    size: str | None = Field(default=None, max_length=40)
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")


class CompanyPatch(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    industry: str | None = Field(default=None, min_length=2, max_length=60)
    website: HttpUrl | None = None
    description: str | None = Field(default=None, max_length=600)
    headquarters: str | None = Field(default=None, max_length=80)
    size: str | None = Field(default=None, max_length=40)
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")


async def company_stats(ctx) -> dict[str, dict]:
    sessions = await ctx.repo("interview_sessions").find(session_visibility(ctx), projection={"company_id": 1, "developer_id": 1, "interview_date": 1})
    qs = await ctx.repo("interview_questions").find(dict(PUBLISHED), projection={"company_id": 1, "topic": 1})
    devs = await developer_map(ctx)
    stats: dict[str, dict] = defaultdict(lambda: {"developers": set(), "attempts": 0, "questions": 0, "last_date": None, "last_dev": None, "topics": Counter()})
    for s in sessions:
        st = stats[s["company_id"]]
        st["developers"].add(s["developer_id"])
        st["attempts"] += 1
        if not st["last_date"] or (s.get("interview_date") or "") > st["last_date"]:
            st["last_date"], st["last_dev"] = s.get("interview_date"), (devs.get(s["developer_id"]) or {}).get("name")
    for q in qs:
        st = stats[q["company_id"]]
        st["questions"] += 1
        st["topics"][q["topic"]] += 1
    return {
        cid: {"developers": len(v["developers"]), "attempts": v["attempts"], "questions": v["questions"], "last_interview_date": v["last_date"],
              "last_developer": v["last_dev"], "top_topics": [t for t, _ in v["topics"].most_common(3)]}
        for cid, v in stats.items()
    }


def _empty_stats() -> dict:
    return {"developers": 0, "attempts": 0, "questions": 0, "last_interview_date": None, "last_developer": None, "top_topics": []}


@router.get("")
async def list_companies(
    ctx: CtxDep, q: str | None = None, industry: str | None = None, sort: str = "activity", page: int = Query(1, ge=1), page_size: int = Query(24, ge=1, le=100),
):
    docs = await ctx.repo("client_companies").find()
    stats = await company_stats(ctx)
    items = []
    for c in docs:
        if q and q.lower() not in f"{c['name']} {c.get('industry', '')}".lower():
            continue
        if industry and c.get("industry") != industry:
            continue
        items.append({**serialize(c), "stats": stats.get(c["_id"], _empty_stats())})
    keys = {
        "activity": lambda i: i["stats"]["last_interview_date"] or "",
        "name": lambda i: i["name"].lower(),
        "developers": lambda i: i["stats"]["developers"],
        "questions": lambda i: i["stats"]["questions"],
        "attempts": lambda i: i["stats"]["attempts"],
    }
    items.sort(key=keys.get(sort, keys["activity"]), reverse=sort != "name")
    total = len(items)
    start = (page - 1) * page_size
    industries = sorted({c.get("industry") for c in docs if c.get("industry")})
    return {"items": items[start : start + page_size], "industries": industries, **paginate(total, page, page_size)}


@router.post("", status_code=201)
async def create_company(body: CompanyIn, ctx: CtxDep):  # any signed-in user, so a missing client never blocks a submission
    repo = ctx.repo("client_companies")
    slug = slugify(body.name)
    if await repo.one({"slug": slug}):
        raise HTTPException(409, "A client company with this name already exists")
    count = await repo.count()
    data = body.model_dump(mode="json", exclude_none=True)
    doc = await repo.insert({**data, "slug": slug, "color": data.get("color") or PALETTE[count % len(PALETTE)], "created_by": ctx.uid})
    await ctx.audit("company.created", "company", doc["_id"], {"name": doc["name"]})
    return {**serialize(doc), "stats": _empty_stats()}


@router.get("/{company_id}")
async def get_company(company_id: str, ctx: CtxDep):
    c = await ctx.repo("client_companies").get(company_id)
    if not c:
        raise HTTPException(404, "Company not found")
    stats = await company_stats(ctx)
    qs = await ctx.repo("interview_questions").find({**PUBLISHED, "company_id": company_id}, projection={"topic": 1, "difficulty": 1, "round_type": 1})
    return {
        **serialize(c), "stats": stats.get(company_id, _empty_stats()),
        "topic_breakdown": [{"topic": t, "count": n} for t, n in Counter(q["topic"] for q in qs).most_common()],
        "difficulty_breakdown": [{"difficulty": t, "count": n} for t, n in Counter(q["difficulty"] for q in qs).most_common()],
    }


@router.patch("/{company_id}")
async def update_company(company_id: str, body: CompanyPatch, ctx: ReviewerDep):
    changes = body.model_dump(mode="json", exclude_none=True)
    if "name" in changes:
        changes["slug"] = slugify(changes["name"])
    if not await ctx.repo("client_companies").update(company_id, changes):
        raise HTTPException(404, "Company not found")
    await ctx.audit("company.updated", "company", company_id, changes)
    return await get_company(company_id, ctx)


@router.delete("/{company_id}", status_code=204)
async def delete_company(company_id: str, ctx: AdminDep, force: bool = False):
    if not await ctx.repo("client_companies").get(company_id):
        raise HTTPException(404, "Company not found")
    sessions = await ctx.repo("interview_sessions").count({"company_id": company_id})
    if sessions and not force:
        raise HTTPException(409, f"This company has {sessions} interview attempt(s). Delete with force=true to remove all related records.")
    for col in ("interview_questions", "interview_rounds", "interview_sessions"):
        await ctx.repo(col).delete_many({"company_id": company_id})
    await ctx.repo("client_companies").delete(company_id)
    await ctx.audit("company.deleted", "company", company_id, {"cascade": sessions})


@router.get("/{company_id}/graph")
async def company_graph(company_id: str, ctx: CtxDep):
    """Company -> developers -> attempts -> rounds (with question counts). Rendered with React Flow on the client."""
    company = await ctx.repo("client_companies").get(company_id)
    if not company:
        raise HTTPException(404, "Company not found")
    sessions = await ctx.repo("interview_sessions").find({"company_id": company_id, **session_visibility(ctx)}, sort=[("interview_date", 1)])
    rounds = await ctx.repo("interview_rounds").find({"company_id": company_id})
    qs = await ctx.repo("interview_questions").find({"company_id": company_id, "kind": "reported", **({} if ctx.can_review else {"review_status": "published"})},
                                                    projection={"session_id": 1, "round_number": 1, "topic": 1})
    devs = await developer_map(ctx)
    q_by_round = Counter((q["session_id"], q["round_number"]) for q in qs)
    q_by_session = Counter(q["session_id"] for q in qs)
    rounds_by_session = defaultdict(list)
    for r in sorted(rounds, key=lambda r: r["round_number"]):
        rounds_by_session[r["session_id"]].append(r)
    by_dev: dict[str, list] = defaultdict(list)
    for s in sessions:
        by_dev[s["developer_id"]].append(s)
    out = []
    for dev_id, sess in by_dev.items():
        d = devs.get(dev_id)
        if not d:
            continue
        attempts = []
        for s in sess:
            attempts.append({
                "id": s["_id"], "attempt_number": s["attempt_number"], "job_role": s.get("job_role"), "interview_date": s.get("interview_date"), "status": s.get("status"),
                "question_count": q_by_session[s["_id"]],
                "rounds": [{"id": r["_id"], "round_number": r["round_number"], "name": r["name"], "type": r.get("type"), "question_count": q_by_round[(s["_id"], r["round_number"])]} for r in rounds_by_session[s["_id"]]],
            })
        out.append({
            "developer": {"id": d["_id"], "name": d["name"], "designation": d.get("designation"), "experience_years": d.get("experience_years"), "avatar_color": d.get("avatar_color"), "skills": d.get("skills", [])[:4]},
            "attempts": attempts, "total_questions": sum(a["question_count"] for a in attempts), "total_rounds": sum(len(a["rounds"]) for a in attempts),
            "last_interview_date": max((a["interview_date"] or "" for a in attempts), default=None), "latest_role": attempts[-1]["job_role"] if attempts else None,
        })
    out.sort(key=lambda x: x["last_interview_date"] or "", reverse=True)
    stats = (await company_stats(ctx)).get(company_id, _empty_stats())
    return {"company": {**serialize(company), "stats": stats}, "developers": out}

