from __future__ import annotations

import random
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from ...ai.providers import get_provider
from ...ai.schemas import AnswerEvaluation
from ...core.deps import CtxDep
from ...core.utils import now, serialize
from ..common import PUBLISHED

router = APIRouter(prefix="/mock-interviews", tags=["mock_interviews"])

ORIGIN_NOTE = "Mock practice question drawn from historical patterns. It is NOT a recorded interview question."


class MockCreate(BaseModel):
    company_id: str
    job_role: str = Field(min_length=2, max_length=80)
    difficulty: Literal["Easy", "Medium", "Hard", "Mixed"] = "Mixed"
    round_type: str | None = None  # Screening | Technical | Coding | System Design | Managerial | HR
    question_count: int = Field(default=5, ge=1, le=15)


class AnswerIn(BaseModel):
    index: int = Field(ge=0)
    answer: str = Field(min_length=1, max_length=8000)


def _public(m: dict, *, reveal: bool) -> dict:
    out = serialize(m)
    out["origin_note"] = ORIGIN_NOTE
    qs = []
    for q in out.get("questions", []):
        q = dict(q)
        if not reveal:
            q.pop("reference_answer", None)
        qs.append(q)
    out["questions"] = qs
    return out


@router.post("", status_code=201)
async def create_mock(body: MockCreate, ctx: CtxDep):
    company = await ctx.repo("client_companies").get(body.company_id)
    if not company:
        raise HTTPException(404, "Company not found")
    base: dict = {**PUBLISHED}
    if body.difficulty != "Mixed":
        base["difficulty"] = body.difficulty
    if body.round_type:
        base["round_type"] = body.round_type
    rows = await ctx.repo("interview_questions").find({**base, "company_id": body.company_id}, projection={"embedding": 0})
    role_terms = [t for t in body.job_role.lower().split() if len(t) > 2]
    rows.sort(key=lambda r: (-sum(t in (r.get("job_role") or "").lower() for t in role_terms), random.random()))
    seen, picked = set(), []
    for r in rows:  # one question per canonical so a mock never asks the same thing twice
        if r["canonical_id"] not in seen:
            seen.add(r["canonical_id"])
            picked.append(r)
    scope = "company"
    if len(picked) < body.question_count:  # top up from the organisation-wide bank, same filters
        extra = await ctx.repo("interview_questions").find({**base, "company_id": {"$ne": body.company_id}}, projection={"embedding": 0})
        random.shuffle(extra)
        for r in extra:
            if r["canonical_id"] not in seen and len(picked) < body.question_count:
                seen.add(r["canonical_id"])
                picked.append(r)
                scope = "company+org"
    picked = picked[: body.question_count]
    if not picked:
        raise HTTPException(422, "No historical questions match these filters yet. Try a different difficulty or round.")
    random.shuffle(picked)
    questions = [{"index": i, "text": r["question_text"], "topic": r["topic"], "difficulty": r["difficulty"], "round_type": r.get("round_type"), "origin": "mock_practice",
                  "source_question_id": r["_id"], "reference_answer": r.get("improved_answer") or r.get("original_answer")} for i, r in enumerate(picked)]
    m = await ctx.repo("mock_interviews").insert({
        "user_id": ctx.uid, "company_id": company["_id"], "company_name": company["name"], "job_role": body.job_role, "difficulty": body.difficulty, "round_type": body.round_type,
        "question_count": len(questions), "requested_count": body.question_count, "scope": scope, "questions": questions, "status": "in_progress", "answered": 0,
    })
    return _public(m, reveal=False)


@router.get("")
async def list_mocks(ctx: CtxDep):
    rows = await ctx.repo("mock_interviews").find({"user_id": ctx.uid}, sort=[("created_at", -1)], limit=30)
    return {"items": [{**{k: v for k, v in serialize(m).items() if k not in ("questions", "evaluation")}, "overall": (m.get("evaluation") or {}).get("overall_score")} for m in rows]}


async def _mine(ctx, mock_id: str) -> dict:
    m = await ctx.repo("mock_interviews").one({"_id": mock_id, "user_id": ctx.uid})
    if not m:
        raise HTTPException(404, "Mock interview not found")
    return m


@router.get("/{mock_id}")
async def get_mock(mock_id: str, ctx: CtxDep):
    m = await _mine(ctx, mock_id)
    answers = await ctx.repo("mock_answers").find({"mock_id": mock_id}, sort=[("index", 1)])
    out = _public(m, reveal=m["status"] == "completed")
    out["answers"] = [{"index": a["index"], "answer": a["answer"]} for a in answers]
    return out


@router.put("/{mock_id}/answer")
async def save_answer(mock_id: str, body: AnswerIn, ctx: CtxDep):
    m = await _mine(ctx, mock_id)
    if m["status"] != "in_progress":
        raise HTTPException(409, "This mock interview is already completed")
    if body.index >= len(m["questions"]):
        raise HTTPException(422, "Question index out of range")
    await ctx.repo("mock_answers").upsert({"mock_id": mock_id, "index": body.index}, {"answer": body.answer.strip(), "user_id": ctx.uid})
    answered = await ctx.repo("mock_answers").count({"mock_id": mock_id})
    await ctx.repo("mock_interviews").update(mock_id, {"answered": answered})
    return {"saved": True, "answered": answered, "total": len(m["questions"])}


@router.post("/{mock_id}/complete")
async def complete_mock(mock_id: str, ctx: CtxDep):
    m = await _mine(ctx, mock_id)
    if m["status"] == "completed":
        return await get_mock(mock_id, ctx)
    provider = get_provider()
    answers = {a["index"]: a for a in await ctx.repo("mock_answers").find({"mock_id": mock_id})}
    per_q, evals = [], []
    for q in m["questions"]:
        a = answers.get(q["index"])
        if a and a["answer"].strip():
            try:
                ev = await provider.evaluate_answer(q["text"], q.get("reference_answer"), a["answer"])
            except Exception:  # noqa: BLE001 - LLM failure must not lose the session; fall back to the heuristic grader
                from ...ai.providers import DemoProvider

                ev = await DemoProvider().evaluate_answer(q["text"], q.get("reference_answer"), a["answer"])
            evals.append(ev)
            score = round((ev.technical_correctness + ev.completeness + ev.explanation_quality + ev.problem_solving) / 4, 1)
            await ctx.repo("mock_answers").update(a["_id"], {"evaluation": ev.model_dump(), "score": score})
            per_q.append({"index": q["index"], "text": q["text"], "topic": q["topic"], "difficulty": q["difficulty"], "answer": a["answer"], "reference_answer": q.get("reference_answer"),
                          "score": score, "evaluation": ev.model_dump()})
        else:
            blank = AnswerEvaluation(technical_correctness=0, completeness=0, explanation_quality=0, problem_solving=0, feedback="No answer was submitted for this question.", suggestions=["Attempt every question, even with a partial answer."])
            per_q.append({"index": q["index"], "text": q["text"], "topic": q["topic"], "difficulty": q["difficulty"], "answer": "", "reference_answer": q.get("reference_answer"), "score": 0, "evaluation": blank.model_dump()})
    n = len(m["questions"])

    def avg(attr: str) -> float:
        return round(sum(getattr(e, attr) for e in evals) / n, 1) if n else 0

    dims = {"technical_correctness": avg("technical_correctness"), "completeness": avg("completeness"), "explanation_quality": avg("explanation_quality"), "problem_solving": avg("problem_solving")}
    overall = round(sum(dims.values()) / 4 * 10)
    weakest = sorted({q["topic"] for q in per_q if q["score"] < 5})
    suggestions = []
    for e in evals:
        for s in e.suggestions:
            if s not in suggestions:
                suggestions.append(s)
    evaluation = {
        "overall_score": overall, "dimensions": dims, "per_question": per_q, "weak_topics": weakest, "suggestions": suggestions[:6], "answered": len(evals), "total": n,
        "mode": "llm" if not provider.is_demo else "demo-heuristic",
        "overall_feedback": (f"You answered {len(evals)} of {n} questions with an overall score of {overall}/100. " + (f"Focus next on: {', '.join(weakest)}." if weakest else "Solid performance across topics.")),
        "disclosure": "Scores were produced by a transparent keyword/structure heuristic (demo mode), not an LLM." if provider.is_demo else f"Scored by {provider.name}:{provider.model}.",
    }
    await ctx.repo("mock_interviews").update(mock_id, {"status": "completed", "completed_at": now(), "evaluation": evaluation})
    return await get_mock(mock_id, ctx)


@router.delete("/{mock_id}", status_code=204)
async def delete_mock(mock_id: str, ctx: CtxDep):
    await _mine(ctx, mock_id)
    await ctx.repo("mock_answers").delete_many({"mock_id": mock_id})
    await ctx.repo("mock_interviews").delete(mock_id)
