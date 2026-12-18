from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date
from typing import Literal

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field, field_validator

from ...ai.dispatch import dispatch_extraction
from ...ai.ingest import ingest_file, ingest_text, validate_share_url
from ...ai.pipeline import UI_STAGES
import random

from ...ai.sample import ALL_SAMPLES
from ...core.config import get_settings
from ...core.deps import CtxDep
from ...core.utils import new_id, now, serialize
from ..common import company_map, developer_map, recount_session, shape_question

router = APIRouter(prefix="/submissions", tags=["submissions"])

Status = Literal["selected", "rejected", "in_progress", "offer_declined", "pending"]


class SubmissionIn(BaseModel):
    company_id: str
    job_role: str = Field(min_length=2, max_length=80)
    interview_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    experience_level: str = Field(min_length=2, max_length=40)
    rounds_count: int | None = Field(default=None, ge=1, le=15)
    status: Status = "pending"
    method: Literal["link", "paste"]
    url: str | None = None
    text: str | None = Field(default=None, max_length=400_000)
    developer_id: str | None = None

    @field_validator("interview_date")
    @classmethod
    def _not_future(cls, v: str) -> str:
        if date.fromisoformat(v) > date.today():
            raise ValueError("Interview date cannot be in the future")
        return v


@router.get("/sample-conversation")
async def sample_conversation(ctx: CtxDep):
    return {"text": random.choice(ALL_SAMPLES), "note": "Synthetic sample conversation for trying the extraction flow."}


async def _developer_for(ctx, developer_id: str | None) -> dict:
    devs = ctx.repo("developer_profiles")
    if developer_id and developer_id != ctx.user.get("developer_id"):
        if not ctx.can_review:
            raise HTTPException(403, "Only reviewers can submit on behalf of another developer")
        d = await devs.get(developer_id)
        if not d:
            raise HTTPException(404, "Developer not found")
        return d
    if ctx.user.get("developer_id"):
        d = await devs.get(ctx.user["developer_id"])
        if d:
            return d
    d = await devs.insert({"name": ctx.user["name"], "email": ctx.user["email"], "designation": ctx.user.get("designation") or "Software Engineer", "experience_years": 0,
                           "skills": [], "avatar_color": ctx.user.get("avatar_color", "#6366f1"), "user_id": ctx.uid})
    await ctx.repo("users").update(ctx.uid, {"developer_id": d["_id"]})
    return d


async def _create(ctx, meta: SubmissionIn, kind: str, raw_text: str | None, filename: str | None) -> dict:
    company = await ctx.repo("client_companies").get(meta.company_id)
    if not company:
        raise HTTPException(404, "Client company not found")
    dev = await _developer_for(ctx, meta.developer_id)
    attempt = await ctx.repo("interview_sessions").count({"developer_id": dev["_id"], "company_id": company["_id"]}) + 1
    session = await ctx.repo("interview_sessions").insert({
        "company_id": company["_id"], "developer_id": dev["_id"], "owner_user_id": ctx.uid, "attempt_number": attempt, "job_role": meta.job_role.strip(),
        "interview_date": meta.interview_date, "experience_level": meta.experience_level, "status": meta.status, "rounds_count": meta.rounds_count or 0,
        "published_count": 0, "question_count": 0, "extraction_status": "processing",
    })
    source = await ctx.repo("conversation_sources").insert({
        "session_id": session["_id"], "submitter_id": ctx.uid, "kind": kind, "url": meta.url if kind == "chatgpt_link" else None, "filename": filename,
        "raw_text": raw_text or "", "char_count": len(raw_text or ""), "fetch_status": "pending" if kind == "chatgpt_link" else "provided",
    })
    await ctx.repo("interview_sessions").update(session["_id"], {"source_id": source["_id"]})
    job = await ctx.repo("extraction_jobs").insert({
        "session_id": session["_id"], "source_id": source["_id"], "company_id": company["_id"], "developer_id": dev["_id"], "created_by": ctx.uid,
        "status": "queued", "stage": "uploading", "progress": 5, "method": kind,
        "stages": [{"key": "uploading", "label": "Uploading", "status": "done", "started_at": now().isoformat(), "finished_at": now().isoformat()}],
    })
    await ctx.audit("submission.created", "extraction_job", job["_id"], {"company": company["name"], "method": kind})
    runner = await dispatch_extraction(ctx.org_id, job["_id"])
    await ctx.repo("extraction_jobs").update(job["_id"], {"runner": runner})
    return {"job_id": job["_id"], "session_id": session["_id"], "source_id": source["_id"], "runner": runner}


@router.post("", status_code=202)
async def create_submission(body: SubmissionIn, ctx: CtxDep):
    if body.method == "link":
        ok, msg = validate_share_url(body.url or "")
        if not ok:
            raise HTTPException(422, msg)
        return await _create(ctx, body, "chatgpt_link", None, None)
    res = ingest_text(body.text or "")
    if res.status != "ok" or not res.turns:
        raise HTTPException(422, "The pasted conversation is empty or unreadable.")
    return await _create(ctx, body, "paste", res.raw_text, None)


@router.post("/upload", status_code=202)
async def upload_submission(
    ctx: CtxDep, file: UploadFile = File(...), company_id: str = Form(...), job_role: str = Form(...), interview_date: str = Form(...), experience_level: str = Form(...),
    rounds_count: int | None = Form(None), status: Status = Form("pending"), developer_id: str | None = Form(None),
):
    s = get_settings()
    data = await file.read(s.max_upload_mb * 1024 * 1024 + 1)
    if len(data) > s.max_upload_mb * 1024 * 1024:
        raise HTTPException(413, f"File too large (max {s.max_upload_mb} MB)")
    name = (file.filename or "upload").lower()
    if not name.endswith((".txt", ".json", ".pdf", ".md")):
        raise HTTPException(415, "Unsupported file type. Upload TXT, JSON or PDF.")
    try:
        meta = SubmissionIn(company_id=company_id, job_role=job_role, interview_date=interview_date, experience_level=experience_level, rounds_count=rounds_count,
                            status=status, method="paste", developer_id=developer_id)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    res = ingest_file(file.filename or "upload", data)
    if res.status != "ok" or not res.turns:
        raise HTTPException(422, res.message or "No readable conversation content in this file.")
    return await _create(ctx, meta, "file", res.raw_text, file.filename)


def _job_view(job: dict, session: dict | None, company: dict | None) -> dict:
    out = serialize(job)
    out["stage_labels"] = [{"key": k, "label": label} for k, label in UI_STAGES]
    out["session"] = serialize(session) if session else None
    out["company"] = {"id": company["_id"], "name": company["name"], "color": company.get("color")} if company else None
    return out


async def _job_or_404(ctx, job_id: str) -> dict:
    job = await ctx.repo("extraction_jobs").get(job_id)
    if not job or (not ctx.can_review and job.get("created_by") != ctx.uid):
        raise HTTPException(404, "Submission not found")
    return job


@router.get("")
async def list_submissions(ctx: CtxDep, mine: bool = True, limit: int = 20):
    q = {} if (ctx.can_review and not mine) else {"created_by": ctx.uid}
    jobs = await ctx.repo("extraction_jobs").find(q, sort=[("created_at", -1)], limit=limit)
    companies, devs = await company_map(ctx), await developer_map(ctx)
    sessions = {s["_id"]: s for s in await ctx.repo("interview_sessions").find({"_id": {"$in": [j["session_id"] for j in jobs]}})} if jobs else {}
    out = []
    for j in jobs:
        v = _job_view(j, sessions.get(j["session_id"]), companies.get(j["company_id"]))
        v["developer"] = {"id": j["developer_id"], "name": devs.get(j["developer_id"], {}).get("name")}
        out.append(v)
    return {"items": out}


@router.get("/jobs/{job_id}")
async def get_job(job_id: str, ctx: CtxDep):
    job = await _job_or_404(ctx, job_id)
    return _job_view(job, await ctx.repo("interview_sessions").get(job["session_id"]), await ctx.repo("client_companies").get(job["company_id"]))


@router.get("/jobs/{job_id}/results")
async def job_results(job_id: str, ctx: CtxDep):
    job = await _job_or_404(ctx, job_id)
    companies, devs = await company_map(ctx), await developer_map(ctx)
    session = await ctx.repo("interview_sessions").get(job["session_id"])
    source = await ctx.repo("conversation_sources").get(job["source_id"])
    qs = await ctx.repo("interview_questions").find({"job_id": job_id}, sort=[("round_number", 1), ("number", 1)], projection={"embedding": 0})
    rounds = await ctx.repo("interview_rounds").find({"session_id": job["session_id"]}, sort=[("round_number", 1)])
    shaped = [shape_question(q, companies, devs, sessions={session["_id"]: session}) for q in qs]
    by_round = defaultdict(list)
    for q in shaped:
        by_round[q["round_number"]].append(q)
    status_counts = Counter(q["review_status"] for q in shaped)
    reported = [q for q in shaped if q["kind"] == "reported"]
    stats = {
        "total_questions": len(shaped), "reported": len(reported), "practice": len(shaped) - len(reported),
        "rounds": len(by_round), "topics": sorted({q["topic"] for q in shaped}), "duplicates": sum(1 for q in shaped if q.get("is_duplicate")),
        "needs_review": sum(1 for q in shaped if q["review_status"] == "needs_review" or q.get("review_flags")), "by_status": dict(status_counts),
        "published": status_counts.get("published", 0), "approved": status_counts.get("approved", 0), "rejected": status_counts.get("rejected", 0),
        "pending": status_counts.get("pending", 0) + status_counts.get("needs_review", 0),
    }
    return {
        "job": _job_view(job, session, companies.get(job["company_id"])), "session": serialize(session), "company": serialize(companies.get(job["company_id"])),
        "developer": serialize(devs.get(job["developer_id"])), "source": {"kind": source["kind"], "url": source.get("url"), "filename": source.get("filename"), "fetch_status": source.get("fetch_status"), "char_count": source.get("char_count")},
        "rounds": [{**serialize(r), "questions": by_round.get(r["round_number"], [])} for r in rounds], "questions": shaped, "stats": stats, "can_review": ctx.can_review,
    }


class PublishIn(BaseModel):
    question_ids: list[str] | None = None  # default: every non-rejected, reported question in the job


@router.post("/jobs/{job_id}/publish")
async def publish_job(job_id: str, body: PublishIn, ctx: CtxDep):
    if not ctx.can_review:
        raise HTTPException(403, "Only reviewers can publish questions")
    job = await _job_or_404(ctx, job_id)
    repo = ctx.repo("interview_questions")
    q: dict = {"job_id": job_id, "kind": "reported", "review_status": {"$in": ["pending", "needs_review", "approved"]}}
    if body.question_ids:
        q["_id"] = {"$in": body.question_ids}
    targets = [x for x in await repo.find(q, projection={"original_answer": 1, "improved_answer": 1}) if x.get("original_answer") or x.get("improved_answer")]
    for t in targets:
        await repo.update(t["_id"], {"review_status": "published", "reviewed_by": ctx.uid})
    await recount_session(ctx, job["session_id"])
    await ctx.audit("submission.published", "extraction_job", job_id, {"count": len(targets)})
    return {"published": len(targets)}


@router.delete("/jobs/{job_id}", status_code=204)
async def discard_job(job_id: str, ctx: CtxDep):
    job = await _job_or_404(ctx, job_id)
    sid = job["session_id"]
    session = await ctx.repo("interview_sessions").get(sid)
    if session and session.get("published_count", 0) > 0 and not ctx.can_review:
        raise HTTPException(403, "Published interview records can only be removed by a reviewer")
    for col in ("interview_questions", "interview_rounds", "conversation_sources", "extraction_jobs"):
        await ctx.repo(col).delete_many({"session_id": sid})
    await ctx.repo("interview_sessions").delete(sid)
    await ctx.audit("submission.discarded", "extraction_job", job_id)


@router.post("/jobs/{job_id}/retry", status_code=202)
async def retry_job(job_id: str, ctx: CtxDep):
    job = await _job_or_404(ctx, job_id)
    if job["status"] not in ("failed", "completed_empty"):
        raise HTTPException(409, "Only failed jobs can be retried")
    await ctx.repo("extraction_jobs").update(job_id, {"status": "queued", "stage": "uploading", "progress": 5, "error": None, "warning": None, "needs_fallback": False})
    await ctx.repo("interview_sessions").update(job["session_id"], {"extraction_status": "processing"})
    return {"job_id": job_id, "runner": await dispatch_extraction(ctx.org_id, job_id)}


@router.post("/jobs/{job_id}/replace-source", status_code=202)
async def replace_source(job_id: str, body: dict, ctx: CtxDep):
    """Fallback path when a ChatGPT share link is not accessible: supply the pasted conversation and re-run extraction."""
    job = await _job_or_404(ctx, job_id)
    res = ingest_text(str(body.get("text", "")))
    if res.status != "ok" or not res.turns:
        raise HTTPException(422, "The pasted conversation is empty or unreadable.")
    await ctx.repo("conversation_sources").update(job["source_id"], {"kind": "paste", "raw_text": res.raw_text, "char_count": len(res.raw_text), "fetch_status": "provided"})
    await ctx.repo("extraction_jobs").update(job_id, {"status": "queued", "stage": "uploading", "progress": 5, "error": None, "needs_fallback": False, "method": "paste"})
    return {"job_id": job_id, "runner": await dispatch_extraction(ctx.org_id, job_id)}


_ = new_id
