from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date, timedelta

from fastapi import APIRouter

from ...core.deps import CtxDep
from ..common import PUBLISHED, company_map, developer_map, session_visibility

router = APIRouter(tags=["analytics"])

DIFF_ORDER = ["Easy", "Medium", "Hard"]


def _month(d: str | None) -> str:
    return (d or "")[:7]


def _months_back(n: int) -> list[str]:
    today, out = date.today().replace(day=1), []
    for i in range(n - 1, -1, -1):
        y, m = today.year, today.month - i
        while m <= 0:
            m += 12
            y -= 1
        out.append(f"{y:04d}-{m:02d}")
    return out


def _month_range(date_from: str | None, date_to: str | None) -> list[str]:
    if not date_from and not date_to:
        return _months_back(12)
    end = _month(date_to) or _months_back(1)[0]
    if date_from:
        start = _month(date_from)
    else:
        y, m = int(end[:4]), int(end[5:7]) - 11
        while m <= 0:
            m, y = m + 12, y - 1
        start = f"{y:04d}-{m:02d}"
    out, y, m = [], int(start[:4]), int(start[5:7])
    while f"{y:04d}-{m:02d}" <= end and len(out) < 60:
        out.append(f"{y:04d}-{m:02d}")
        m += 1
        if m > 12:
            m, y = 1, y + 1
    return out


async def _timeline(sessions: list[dict], qs: list[dict], months: list[str]) -> list[dict]:
    s_by, q_by = Counter(_month(s.get("interview_date")) for s in sessions), Counter(_month(q.get("interview_date")) for q in qs)
    return [{"month": m, "interviews": s_by[m], "questions": q_by[m]} for m in months]


@router.get("/analytics/overview")
async def overview(ctx: CtxDep, date_from: str | None = None, date_to: str | None = None, company_id: str | None = None):
    qf: dict = {**PUBLISHED}
    sf: dict = {**session_visibility(ctx)}
    if company_id:
        qf["company_id"], sf["company_id"] = company_id, company_id
    rng = {k: v for k, v in (("$gte", date_from), ("$lte", date_to)) if v}
    if rng:
        qf["interview_date"], sf["interview_date"] = rng, rng
    qs = await ctx.repo("interview_questions").find(qf, projection={"embedding": 0})
    sessions = await ctx.repo("interview_sessions").find(sf, projection={"company_id": 1, "interview_date": 1, "job_role": 1, "developer_id": 1})
    companies = await company_map(ctx)
    top: dict[str, dict] = {}
    for q in qs:
        t = top.setdefault(q["canonical_id"], {"question": q["question_text"], "topic": q["topic"], "count": 0, "companies": set()})
        t["count"] += 1
        t["companies"].add(q["company_id"])
    months = _month_range(date_from, date_to)
    return {
        "totals": {"questions": len(qs), "interviews": len(sessions), "developers": len({s["developer_id"] for s in sessions}), "companies": len({s["company_id"] for s in sessions})},
        "by_topic": [{"name": k, "value": v} for k, v in Counter(q["topic"] for q in qs).most_common()],
        "by_difficulty": [{"name": d, "value": c} for d in DIFF_ORDER for c in [sum(1 for q in qs if q["difficulty"] == d)]],
        "by_round": [{"name": k or "Technical", "value": v} for k, v in Counter(q.get("round_type") for q in qs).most_common()],
        "top_questions": [{"question": t["question"], "topic": t["topic"], "count": t["count"], "companies": len(t["companies"])} for t in sorted(top.values(), key=lambda x: (x["count"], len(x["companies"])), reverse=True)[:10]],
        "by_company": [{"name": companies[c]["name"], "value": n, "color": companies[c].get("color")} for c, n in Counter(q["company_id"] for q in qs).most_common() if c in companies],
        "timeline": await _timeline(sessions, qs, months),
        "by_role": [{"name": k, "value": v} for k, v in Counter((s.get("job_role") or "Unknown") for s in sessions).most_common(8)],
        "difficulty_by_topic": [{"name": t, **{d: sum(1 for q in qs if q["topic"] == t and q["difficulty"] == d) for d in DIFF_ORDER}} for t, _ in Counter(q["topic"] for q in qs).most_common(8)],
    }


@router.get("/dashboard")
async def dashboard(ctx: CtxDep):
    companies, devs = await company_map(ctx), await developer_map(ctx)
    sessions = await ctx.repo("interview_sessions").find(session_visibility(ctx), sort=[("interview_date", -1)])
    qs = await ctx.repo("interview_questions").find(dict(PUBLISHED), projection={"embedding": 0})
    cutoff = (date.today() - timedelta(days=30)).isoformat()
    prev_cutoff = (date.today() - timedelta(days=60)).isoformat()

    def delta(cur: int, prev: int) -> int:
        return cur - prev

    new_s = [s for s in sessions if (s.get("interview_date") or "") >= cutoff]
    prev_s = [s for s in sessions if prev_cutoff <= (s.get("interview_date") or "") < cutoff]
    new_q = [q for q in qs if (q.get("interview_date") or "") >= cutoff]
    prev_q = [q for q in qs if prev_cutoff <= (q.get("interview_date") or "") < cutoff]
    by_company_q, by_company_s = Counter(q["company_id"] for q in qs), Counter(s["company_id"] for s in sessions)
    dev_by_company: dict[str, set] = defaultdict(set)
    for s in sessions:
        dev_by_company[s["company_id"]].add(s["developer_id"])
    freq: dict[str, dict] = {}
    for q in qs:
        f = freq.setdefault(q["canonical_id"], {"canonical_id": q["canonical_id"], "question_id": q["_id"], "text": q["question_text"], "topic": q["topic"], "difficulty": q["difficulty"], "occurrences": 0, "companies": set()})
        f["occurrences"] += 1
        f["companies"].add(q["company_id"])
    jobs = await ctx.repo("extraction_jobs").find({} if ctx.can_review else {"created_by": ctx.uid}, sort=[("created_at", -1)], limit=6)
    job_sessions = {s["_id"]: s for s in await ctx.repo("interview_sessions").find({"_id": {"$in": [j["session_id"] for j in jobs]}})} if jobs else {}
    return {
        "stats": {
            "companies": {"value": len(companies), "delta": 0},
            "developers": {"value": len({s["developer_id"] for s in sessions}), "delta": len({s["developer_id"] for s in new_s})},
            "interviews": {"value": len(sessions), "delta": delta(len(new_s), len(prev_s))},
            "questions": {"value": len(qs), "delta": delta(len(new_q), len(prev_q))},
        },
        "recent_submissions": [{"job_id": j["_id"], "status": j["status"], "created_at": j["created_at"].isoformat(), "company": {"id": j["company_id"], "name": companies.get(j["company_id"], {}).get("name"), "color": companies.get(j["company_id"], {}).get("color")},
                                "developer": devs.get(j["developer_id"], {}).get("name"), "job_role": job_sessions.get(j["session_id"], {}).get("job_role"), "questions": (j.get("stats") or {}).get("total_questions"), "mode": j.get("mode")} for j in jobs],
        "frequent_questions": [{**{k: v for k, v in f.items() if k != "companies"}, "companies": len(f["companies"])} for f in sorted(freq.values(), key=lambda x: (x["occurrences"], len(x["companies"])), reverse=True)[:6]],
        "popular_companies": [{"id": c, "name": companies[c]["name"], "industry": companies[c].get("industry"), "color": companies[c].get("color"), "questions": n, "attempts": by_company_s[c], "developers": len(dev_by_company[c])}
                              for c, n in by_company_q.most_common(5) if c in companies],
        "topic_distribution": [{"name": k, "value": v} for k, v in Counter(q["topic"] for q in qs).most_common(8)],
        "timeline": await _timeline(sessions, qs, _months_back(12)),
        "recent_activity": [{"session_id": s["_id"], "developer": {"id": s["developer_id"], "name": devs.get(s["developer_id"], {}).get("name"), "avatar_color": devs.get(s["developer_id"], {}).get("avatar_color")},
                             "company": {"id": s["company_id"], "name": companies.get(s["company_id"], {}).get("name"), "color": companies.get(s["company_id"], {}).get("color")},
                             "job_role": s.get("job_role"), "interview_date": s.get("interview_date"), "status": s.get("status"), "attempt_number": s["attempt_number"]} for s in sessions[:6]],
    }
