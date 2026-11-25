from __future__ import annotations

from collections import Counter, defaultdict

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, EmailStr, Field

from ...core.deps import AdminDep, CtxDep, ReviewerDep
from ...core.utils import paginate, serialize
from ..common import PUBLISHED, bookmark_ids, company_map, session_visibility, shape_question

router = APIRouter(prefix="/developers", tags=["developers"])


class DeveloperIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: EmailStr | None = None
    designation: str = Field(default="Software Engineer", max_length=80)
    experience_years: float = Field(default=0, ge=0, le=50)
    skills: list[str] = Field(default_factory=list, max_length=20)
    bio: str | None = Field(default=None, max_length=500)
    location: str | None = Field(default=None, max_length=80)
    avatar_color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")


class DeveloperPatch(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    designation: str | None = Field(default=None, max_length=80)
    experience_years: float | None = Field(default=None, ge=0, le=50)
    skills: list[str] | None = Field(default=None, max_length=20)
    bio: str | None = Field(default=None, max_length=500)
    location: str | None = Field(default=None, max_length=80)


async def developer_stats(ctx) -> dict[str, dict]:
    sessions = await ctx.repo("interview_sessions").find(session_visibility(ctx), projection={"developer_id": 1, "company_id": 1, "interview_date": 1})
    qs = await ctx.repo("interview_questions").find(dict(PUBLISHED), projection={"developer_id": 1})
    qcount = Counter(q["developer_id"] for q in qs)
    st: dict[str, dict] = defaultdict(lambda: {"interviews": 0, "companies": set(), "last": None})
    for s in sessions:
        d = st[s["developer_id"]]
        d["interviews"] += 1
        d["companies"].add(s["company_id"])
        if not d["last"] or (s.get("interview_date") or "") > d["last"]:
            d["last"] = s.get("interview_date")
    return {k: {"interviews": v["interviews"], "companies": len(v["companies"]), "company_ids": sorted(v["companies"]), "questions": qcount[k], "last_interview_date": v["last"]} for k, v in st.items()}


_EMPTY = {"interviews": 0, "companies": 0, "company_ids": [], "questions": 0, "last_interview_date": None}


@router.get("")
async def list_developers(ctx: CtxDep, q: str | None = None, company_id: str | None = None, skill: str | None = None, sort: str = "recent",
                          page: int = Query(1, ge=1), page_size: int = Query(24, ge=1, le=100)):
    devs, stats, companies = await ctx.repo("developer_profiles").find(), await developer_stats(ctx), await company_map(ctx)
    items = []
    for d in devs:
        s = stats.get(d["_id"], _EMPTY)
        if q and q.lower() not in f"{d['name']} {d.get('designation', '')} {' '.join(d.get('skills', []))}".lower():
            continue
        if company_id and company_id not in s["company_ids"]:
            continue
        if skill and skill.lower() not in [x.lower() for x in d.get("skills", [])]:
            continue
        items.append({**serialize(d), "stats": {k: v for k, v in s.items() if k != "company_ids"},
                      "companies": [{"id": c, "name": companies[c]["name"], "color": companies[c].get("color")} for c in s["company_ids"] if c in companies]})
    keys = {"recent": lambda i: i["stats"]["last_interview_date"] or "", "name": lambda i: i["name"].lower(), "interviews": lambda i: i["stats"]["interviews"], "questions": lambda i: i["stats"]["questions"]}
    items.sort(key=keys.get(sort, keys["recent"]), reverse=sort != "name")
    total, start = len(items), (page - 1) * page_size
    all_skills = sorted({s for d in devs for s in d.get("skills", [])})
    return {"items": items[start : start + page_size], "skills": all_skills, **paginate(total, page, page_size)}


@router.post("", status_code=201)
async def create_developer(body: DeveloperIn, ctx: ReviewerDep):
    palette = ["#6366f1", "#8b5cf6", "#0ea5e9", "#14b8a6", "#f59e0b", "#ec4899", "#10b981", "#f97316"]
    repo = ctx.repo("developer_profiles")
    doc = await repo.insert({**body.model_dump(exclude_none=True), "avatar_color": body.avatar_color or palette[await repo.count() % len(palette)]})
    await ctx.audit("developer.created", "developer", doc["_id"], {"name": doc["name"]})
    return serialize(doc)


@router.get("/{developer_id}")
async def get_developer(developer_id: str, ctx: CtxDep):
    d = await ctx.repo("developer_profiles").get(developer_id)
    if not d:
        raise HTTPException(404, "Developer not found")
    stats = (await developer_stats(ctx)).get(developer_id, _EMPTY)
    companies = await company_map(ctx)
    sessions = await ctx.repo("interview_sessions").find({"developer_id": developer_id, **session_visibility(ctx)}, sort=[("interview_date", -1)])
    per_company = Counter(s["company_id"] for s in sessions)
    topics = Counter(q["topic"] for q in await ctx.repo("interview_questions").find({**PUBLISHED, "developer_id": developer_id}, projection={"topic": 1}))
    activity = [{"session_id": s["_id"], "company": {"id": s["company_id"], "name": companies.get(s["company_id"], {}).get("name"), "color": companies.get(s["company_id"], {}).get("color")},
                 "job_role": s.get("job_role"), "interview_date": s.get("interview_date"), "status": s.get("status"), "attempt_number": s["attempt_number"]} for s in sessions[:6]]
    return {
        **serialize(d), "stats": {k: v for k, v in stats.items() if k != "company_ids"},
        "companies": [{"id": c, "name": companies[c]["name"], "color": companies[c].get("color"), "industry": companies[c].get("industry"), "attempts": n} for c, n in per_company.most_common() if c in companies],
        "top_topics": [{"topic": t, "count": n} for t, n in topics.most_common(5)], "recent_activity": activity,
    }


@router.patch("/{developer_id}")
async def update_developer(developer_id: str, body: DeveloperPatch, ctx: CtxDep):
    d = await ctx.repo("developer_profiles").get(developer_id)
    if not d:
        raise HTTPException(404, "Developer not found")
    if not ctx.can_review and ctx.user.get("developer_id") != developer_id:
        raise HTTPException(403, "You can only edit your own profile")
    await ctx.repo("developer_profiles").update(developer_id, body.model_dump(exclude_none=True))
    return await get_developer(developer_id, ctx)


@router.delete("/{developer_id}", status_code=204)
async def delete_developer(developer_id: str, ctx: AdminDep):
    if not await ctx.repo("developer_profiles").get(developer_id):
        raise HTTPException(404, "Developer not found")
    if await ctx.repo("interview_sessions").count({"developer_id": developer_id}):
        raise HTTPException(409, "This developer has interview records. Remove those first.")
    await ctx.repo("developer_profiles").delete(developer_id)
    await ctx.audit("developer.deleted", "developer", developer_id)


@router.get("/{developer_id}/history")
async def developer_history(developer_id: str, ctx: CtxDep, company_id: str | None = None):
    """Every interview attempt (separately), each with rounds, each round with its questions."""
    if not await ctx.repo("developer_profiles").get(developer_id):
        raise HTTPException(404, "Developer not found")
    q: dict = {"developer_id": developer_id, **session_visibility(ctx)}
    if company_id:
        q["company_id"] = company_id
    sessions = await ctx.repo("interview_sessions").find(q, sort=[("company_id", 1), ("attempt_number", 1)])
    sids = [s["_id"] for s in sessions]
    rounds = await ctx.repo("interview_rounds").find({"session_id": {"$in": sids}}) if sids else []
    qvis = {} if ctx.can_review else {"$or": [{"review_status": "published"}, {"submitted_by": ctx.uid}]}
    questions = await ctx.repo("interview_questions").find({"session_id": {"$in": sids}, **qvis}, sort=[("round_number", 1), ("number", 1)], projection={"embedding": 0}) if sids else []
    sources = {s["_id"]: s for s in await ctx.repo("conversation_sources").find({"session_id": {"$in": sids}}, projection={"raw_text": 0})} if sids else {}
    companies, devs, bms = await company_map(ctx), {developer_id: await ctx.repo("developer_profiles").get(developer_id)}, await bookmark_ids(ctx)
    qs_by = defaultdict(list)
    for qd in questions:
        qs_by[(qd["session_id"], qd["round_number"])].append(shape_question(qd, companies, devs, bookmarks=bms))
    rounds_by = defaultdict(list)
    for r in sorted(rounds, key=lambda r: r["round_number"]):
        rounds_by[r["session_id"]].append({**serialize(r), "questions": qs_by[(r["session_id"], r["round_number"])]})
    out = []
    for s in sessions:
        src = sources.get(s.get("source_id"))
        c = companies.get(s["company_id"], {})
        out.append({
            **serialize(s), "company": {"id": c.get("_id"), "name": c.get("name"), "color": c.get("color"), "industry": c.get("industry")}, "rounds": rounds_by[s["_id"]],
            "source": ({"kind": src["kind"], "url": src.get("url"), "filename": src.get("filename"), "fetch_status": src.get("fetch_status")} if src else None),
            "question_total": sum(1 for r in rounds_by[s["_id"]] for q in r["questions"] if q.get("kind") == "reported"),
        })
    return {"developer_id": developer_id, "sessions": out}


_ = PUBLISHED
