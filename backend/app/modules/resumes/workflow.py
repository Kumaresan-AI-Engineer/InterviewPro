"""Resume workflow: templates (incl. custom default upload), Update/enhance jobs, revisions, approval, approved-index jobs."""

from __future__ import annotations

import asyncio
import io
import logging
import re
import time
import zipfile
from typing import Literal

from fastapi import APIRouter, File, HTTPException, Query, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field

from ...ai.dispatch import dispatch_resume_job
from ...ai.resolver import provider_for
from ...core.deps import CtxDep
from ...core.utils import new_id, now, serialize
from . import enhance, indexer, parsing, render, storage, template_profile
from .router import _resume_or_404, _version

log = logging.getLogger("iip.resumes")
router = APIRouter(tags=["resumes"])
_bg: set[asyncio.Task] = set()
SAMPLE = {"name": "Alex Sample", "headline": "Backend Developer", "email": "alex@example.com",
          "sections": {"summary": "Backend developer focused on reliable APIs.", "skills": "Python, FastAPI, PostgreSQL, Docker", "education": "B.E Computer Science, 2016"},
          "roles": [{"title": "Backend Developer", "company": "Acme", "dates": "2019 - Present", "text": "Built REST APIs.\nImproved deployment pipelines."}]}


# ----------------------------------------------------------------------------- templates
def _spec_from_docx(data: bytes) -> dict:
    import docx

    with zipfile.ZipFile(io.BytesIO(data)) as z:
        names = [n.lower() for n in z.namelist()]
        if any("vbaproject" in n or n.endswith(".bin") or n.startswith("word/activex") for n in names):
            raise HTTPException(400, "Templates with macros or embedded binaries are not allowed")
    d = docx.Document(io.BytesIO(data))
    sec = d.sections[0]
    st = d.styles["Normal"]
    font = st.font.name or "Calibri"
    size = float(st.font.size.pt) if st.font.size else 11.0
    margin = round(sec.left_margin / 36000, 1) if sec.left_margin else 18.0  # EMU -> mm
    page = "Letter" if sec.page_width and abs(sec.page_width.inches - 8.5) < 0.1 else "A4"
    return {"font": font, "size": size, "head": round(size + 2, 1), "margin_mm": max(8.0, min(35.0, margin)), "page": page, "accent": (30, 41, 59)}


def _spec_from_html(text: str) -> dict:
    if re.search(r"<\s*script|javascript:|\son\w+\s*=|<\s*iframe|<\s*object|<\s*embed", text, re.I):
        raise HTTPException(400, "Templates must not contain scripts or embedded objects")
    fam = re.search(r"font-family\s*:\s*['\"]?([A-Za-z ]+)", text, re.I)
    sz = re.search(r"font-size\s*:\s*([\d.]+)\s*(pt|px)", text, re.I)
    mg = re.search(r"margin\s*:\s*([\d.]+)\s*(mm|cm|pt|px)", text, re.I)
    size = float(sz.group(1)) * (0.75 if sz.group(2) == "px" else 1) if sz else 11.0
    mm = float(mg.group(1)) * {"mm": 1, "cm": 10, "pt": 0.3528, "px": 0.2646}[mg.group(2)] if mg else 18.0
    return {"font": fam.group(1).strip() if fam else "Arial", "size": round(size, 1), "head": round(size + 2, 1), "margin_mm": max(8.0, min(35.0, round(mm, 1))), "page": "A4", "accent": (30, 41, 59)}


def _pdf_font(family: str) -> str:
    f = family.lower()
    if "times" in f or ("serif" in f and "sans" not in f):
        return "Times"
    return "Courier" if "courier" in f or "mono" in f else "Helvetica"


async def resolve_template(ctx, key: str | None) -> tuple[dict | str, str]:
    """-> (template spec or built-in name, label). None -> the org's default template, else 'modern'."""
    if key in render.TEMPLATES:
        return key, key  # type: ignore[return-value]
    repo = ctx.repo("resume_templates")
    row = await repo.one({"_id": key}) if key else await repo.one({"default_for": ctx.uid})  # the default is per user
    if not row:
        if key:
            raise HTTPException(404, "Template not found")
        return "modern", "modern"
    spec = dict(row["spec"])
    if row.get("ext") == "docx":  # reproduce the uploaded file itself: its header image, styles, numbering and margins
        data = await storage.aget(row["file_key"])
        if data:
            spec["_docx"], spec["profile"] = data, template_profile.extract_profile(data)
    return spec, row["name"]


@router.get("/templates")
async def list_templates(ctx: CtxDep):
    rows = await ctx.repo("resume_templates").find(sort=[("created_at", 1)])
    has_default = any(ctx.uid in r.get("default_for", []) for r in rows)
    builtins = [{"id": k, "name": k.capitalize() if k != "ats" else "ATS-friendly", "builtin": True, "is_default": (k == "modern" and not has_default), "spec": v} for k, v in render.TEMPLATES.items()]
    custom = [serialize({k: v for k, v in r.items() if k not in ("file_key", "default_for")}) | {"is_default": ctx.uid in r.get("default_for", [])} for r in rows]
    return {"items": builtins + custom}


@router.post("/templates/upload", status_code=201)
async def upload_template(ctx: CtxDep, file: UploadFile = File(...)):
    data = await file.read()
    ext = parsing.validate_upload(file.filename or "", data, ("docx", "html"))
    if ext == "docx":
        spec = _spec_from_docx(data)
    else:
        try:
            spec = _spec_from_html(data.decode("utf-8"))
        except UnicodeDecodeError as e:
            raise HTTPException(400, "HTML template must be UTF-8") from e
    spec["pdf_font"] = _pdf_font(spec["font"])
    tid = new_id()
    key = f"templates/{tid}/{re.sub(r'[^A-Za-z0-9._-]', '_', file.filename or 'template.' + ext)}"
    await storage.aput(key, data)
    row = await ctx.repo("resume_templates").insert({"_id": tid, "name": (file.filename or "Custom").rsplit(".", 1)[0], "ext": ext, "file_key": key, "spec": spec, "default_for": [], "uploaded_by": ctx.uid})
    await ctx.audit("template.upload", "template", tid)
    return serialize({k: v for k, v in row.items() if k not in ("file_key", "default_for")}) | {"is_default": False}


@router.get("/templates/{template_id}/preview")
async def template_preview(ctx: CtxDep, template_id: str):
    spec, _ = await resolve_template(ctx, template_id)
    pdf = await asyncio.to_thread(render.to_pdf, SAMPLE, spec, "TEMPLATE PREVIEW - SAMPLE DATA")
    return Response(pdf, media_type="application/pdf", headers={"Cache-Control": "private, no-store"})


@router.put("/templates/{template_id}/default")
async def set_default_template(ctx: CtxDep, template_id: str):
    """Sets the caller's own default template (per user, so one person's choice never changes anyone else's drafts)."""
    repo = ctx.repo("resume_templates")
    if template_id not in render.TEMPLATES and not await repo.get(template_id):
        raise HTTPException(404, "Template not found")
    await repo.update_many({}, {"$pull": {"default_for": ctx.uid}})
    if template_id not in render.TEMPLATES:
        await repo.update(template_id, None, extra={"$addToSet": {"default_for": ctx.uid}})
    await ctx.audit("template.default", "template", template_id)
    return {"default": template_id}


# ----------------------------------------------------------------------------- jobs
@router.get("/jobs/{job_id}/status")
async def job_status(ctx: CtxDep, job_id: str, wait: int = Query(0, ge=0, le=30)):
    """``wait`` = long-poll: hold the request (up to that many seconds) until the job leaves queued/running, so a client needs ~1 call, not one per second."""
    q = {"_id": job_id} if ctx.can_review else {"_id": job_id, "requested_by": ctx.uid}
    deadline = time.monotonic() + wait
    while True:
        j = await ctx.repo("resume_jobs").one(q)
        if not j:
            raise HTTPException(404, "Job not found")
        if j["status"] == "queued" and (now() - j["created_at"].replace(tzinfo=j["created_at"].tzinfo or now().tzinfo)).total_seconds() > 90:
            msg = "No worker picked this job up within 90 s. Start the Celery worker, or set USE_CELERY=false so jobs run inside the API."
            await ctx.repo("resume_jobs").update(job_id, {"status": "failed", "error": msg})  # safety net: never leave the page waiting forever
            j = {**j, "status": "failed", "error": msg}
        if j["status"] in ("succeeded", "failed") or time.monotonic() >= deadline:
            return serialize(j)
        await asyncio.sleep(0.5)


# ----------------------------------------------------------------------------- Update / enhance
class ConfirmedSkill(BaseModel):
    """A skill the CANDIDATE states they have really used (a user-provided fact), optionally in specific projects/roles (indexes into the resume's roles)."""
    skill: str = Field(min_length=1, max_length=60)
    roles: list[int] = Field(default_factory=list, max_length=30)


class EnhanceIn(BaseModel):
    jd_id: str
    template: str | None = None  # built-in name, custom template id, or None = org default
    source_version_id: str | None = None  # start from an instant/enhanced draft instead of the original upload
    tailor: bool = True
    improve_summary: bool = True
    optimize_skills: bool = True
    enhance_experience: bool = True
    confirmed_skills: list[ConfirmedSkill] = Field(default_factory=list, max_length=80)


class RevisionIn(BaseModel):
    version_id: str
    instructions: str = Field(min_length=3, max_length=2000)


def _source_for(resume: dict) -> dict:
    resume = parsing.current(resume)
    c = render.content_from_resume(resume)
    c["text"] = resume["text"]
    return c


async def run_enhance_job(org_id: str, uid: str, job_id: str, payload: dict) -> None:
    """Runs one Update/revision job. Self-contained (loads everything from the DB by id) so it can run in a Celery worker or in-process."""
    from ...core.db import OrgRepo
    from ...core.deps import Ctx

    jobs = OrgRepo("resume_jobs", org_id)
    job = await jobs.get(job_id)
    if not job or job["status"] == "succeeded":  # idempotent: a redelivered task never creates a second version
        return
    await jobs.update(job_id, {"status": "running"})
    try:
        resume = await OrgRepo("resumes", org_id).get(payload["resume_id"])
        jd = await OrgRepo("job_descriptions", org_id).get(payload["jd_id"])
        user = await OrgRepo("users", org_id).get(uid)
        body, previous, instructions, parent = payload["body"], payload.get("previous"), payload.get("instructions"), payload.get("parent")
        provider = await provider_for(org_id, uid)  # the key saved in Settings (user, then organisation), else the server environment
        template, tlabel = await resolve_template(Ctx(user=user, org_id=org_id), body.get("template"))
        opts = {k: body.get(k, True) for k in ("improve_summary", "optimize_skills", "enhance_experience")}
        if not body.get("tailor", True):
            opts = {k: False for k in opts}
        st = await enhance.run_enhancement({"source": _source_for(resume), "jd": jd["analysis"], "options": opts, "instructions": instructions, "previous": previous,
                                            "template": template, "provider": provider, "confirmed": body.get("confirmed_skills") or []})
        if st.get("error") or not st.get("files"):
            await jobs.update(job_id, {"status": "failed", "error": st.get("error") or "Enhancement failed", "trace": st.get("trace", [])})
            return
        vid = new_id()
        base = f"resumes/{resume['candidate_id']}/{resume['_id']}/enhanced/{vid}"
        await storage.aput(f"{base}/resume.pdf", st["files"]["pdf"])
        await storage.aput(f"{base}/resume.docx", st["files"]["docx"])
        n = await OrgRepo("resume_versions", org_id).count({"resume_id": resume["_id"], "kind": "enhanced"})
        await OrgRepo("resume_versions", org_id).insert({
            "_id": vid, "resume_id": resume["_id"], "candidate_id": resume["candidate_id"], "kind": "enhanced", "status": "draft", "ext": "pdf", "file_key": f"{base}/resume.pdf",
            "files": {"pdf": f"{base}/resume.pdf", "docx": f"{base}/resume.docx"}, "template": tlabel, "template_key": body.get("template"), "content": st["draft"], "jd_id": jd["_id"],
            "parent_version_id": parent, "revision": n + 1, "instructions": instructions, "model": provider.model, "attempts": st.get("attempt"),
            "label": f"JD-tailored draft v{n + 1}", "created_by": uid, "confirmed_skills": body.get("confirmed_skills") or [],
        })
        await jobs.update(job_id, {"status": "succeeded", "version_id": vid, "trace": st.get("trace", [])})
    except Exception as e:  # noqa: BLE001
        log.exception("enhancement job failed")
        await jobs.update(job_id, {"status": "failed", "error": f"{e.__class__.__name__}: {str(e)[:200]}"})


async def _start(ctx, resume_id: str, jd_id: str, body: dict, previous: dict | None, instructions: str | None, parent: str | None) -> dict:
    await _resume_or_404(ctx, resume_id)  # access check
    prov = await provider_for(ctx.org_id, ctx.uid)
    if prov.is_demo:
        raise HTTPException(503, "Enhancement needs an LLM. Set LLM_PROVIDER=openai and OPENAI_API_KEY in backend/.env, then restart the API.")
    jd = await ctx.repo("job_descriptions").one({"_id": jd_id})
    if not jd:
        raise HTTPException(404, "Job description not found")
    if body.get("template") and body["template"] not in render.TEMPLATES:
        await resolve_template(ctx, body["template"])  # 404 early on an unknown id
    job = await ctx.repo("resume_jobs").insert({"_id": new_id(), "kind": "enhance", "status": "queued", "resume_id": resume_id, "requested_by": ctx.uid})
    await ctx.audit("resume.update", "resume", resume_id, {"job": job["_id"], "jd": jd_id})
    payload = {"resume_id": resume_id, "jd_id": jd_id, "body": body, "previous": previous, "instructions": instructions, "parent": parent}
    runner = await dispatch_resume_job("enhance", [ctx.org_id, ctx.uid, job["_id"], payload])
    await ctx.repo("resume_jobs").update(job["_id"], {"runner": runner})
    return {"job_id": job["_id"], "status": "queued", "runner": runner}


@router.post("/resumes/{resume_id}/enhance", status_code=202)
async def enhance_resume(ctx: CtxDep, resume_id: str, body: EnhanceIn):
    """The Update button. Always creates a NEW version; the original and any instant draft are never modified."""
    prev = None
    if body.source_version_id:
        v = await _version(ctx, await _resume_or_404(ctx, resume_id), body.source_version_id)
        prev = v.get("content")
    return await _start(ctx, resume_id, body.jd_id, body.model_dump(), prev, None, body.source_version_id)


@router.post("/resumes/{resume_id}/request-revision", status_code=202)
async def request_revision(ctx: CtxDep, resume_id: str, body: RevisionIn):
    r = await _resume_or_404(ctx, resume_id)
    v = await _version(ctx, r, body.version_id)
    if v["kind"] != "enhanced" or not v.get("jd_id"):
        raise HTTPException(400, "Only JD-enhanced drafts can be revised")
    if v["status"] == "draft":
        await ctx.repo("resume_versions").update(v["_id"], {"status": "revision_requested"})
    opts = {"jd_id": v["jd_id"], "template": v.get("template_key"), "confirmed_skills": v.get("confirmed_skills") or []}
    await ctx.audit("resume.revision_requested", "resume", resume_id, {"version": v["_id"]})
    return await _start(ctx, resume_id, v["jd_id"], opts, v["content"], body.instructions, v["_id"])


# ----------------------------------------------------------------------------- approval + approved indexing
class ApproveIn(BaseModel):
    version_id: str


async def index_version(org_id: str, job_id: str) -> None:
    """Idempotent approved-index job: re-running replaces the version's chunks, never duplicates them."""
    from ...core.db import OrgRepo

    jobs = OrgRepo("indexing_jobs", org_id)
    job = await jobs.get(job_id)
    if not job:
        return
    for attempt in range(1, 4):
        try:
            await jobs.update(job_id, {"status": "running", "attempts": attempt})
            v = await OrgRepo("resume_versions", org_id).get(job["version_id"])
            if not v or v["status"] != "approved":
                await jobs.update(job_id, {"status": "skipped", "error": "version no longer approved"})
                return
            c = v["content"]
            resume = await OrgRepo("resumes", org_id).get(v["resume_id"])
            n = await indexer.index_chunks(org_id, resume=resume, version_id=v["_id"], approval_status="approved", sections=c["sections"], roles=c["roles"],
                                           text="\n".join(c["sections"].values()))  # FastEmbed -> Qdrant, idempotent by chunk key
            await jobs.update(job_id, {"status": "done", "chunks": n, "vector_store": "qdrant"})
            return
        except Exception as e:  # noqa: BLE001
            log.warning("indexing attempt %s failed: %s", attempt, e)
            await jobs.update(job_id, {"status": "retrying" if attempt < 3 else "failed", "error": f"{e.__class__.__name__}"})
            await asyncio.sleep(0.2 * 2 ** attempt)


@router.post("/resumes/{resume_id}/approve")
async def approve(ctx: CtxDep, resume_id: str, body: ApproveIn):
    r = await _resume_or_404(ctx, resume_id)
    v = await _version(ctx, r, body.version_id)
    if v["kind"] not in ("enhanced", "instant"):
        raise HTTPException(400, "Only drafts can be approved")
    if v["status"] == "approved":
        raise HTTPException(409, "Already approved")
    vers = ctx.repo("resume_versions")
    prev = await vers.find({"resume_id": resume_id, "status": "approved"})
    for p in prev:  # a newly approved version supersedes the previous one in the production index
        await vers.update(p["_id"], {"status": "superseded"})
        await indexer.remove_version(ctx.org_id, p["_id"])
    base = f"resumes/{r['candidate_id']}/{resume_id}/approved/{v['_id']}"
    files = {}
    for fmt in ("pdf", "docx"):
        data = await storage.aget(v["files"][fmt])
        if data is None:
            raise HTTPException(409, f"Draft {fmt.upper()} file is missing")
        await storage.aput(f"{base}/resume.{fmt}", data)
        files[fmt] = f"{base}/resume.{fmt}"
    await vers.update(v["_id"], {"status": "approved", "files": files, "file_key": files["pdf"], "approved_by": ctx.uid, "approved_at": now(), "label": f"Approved - {v.get('label', '')}"})
    await ctx.repo("resumes").update(resume_id, {"approved_version_id": v["_id"], "approved_content": v["content"]})
    job = await ctx.repo("indexing_jobs").insert({"_id": new_id(), "version_id": v["_id"], "resume_id": resume_id, "status": "queued", "owner_user_id": r["owner_user_id"], "idempotency_key": f"index:{v['_id']}"})
    runner = await dispatch_resume_job("index", [ctx.org_id, job["_id"]])
    await ctx.repo("indexing_jobs").update(job["_id"], {"runner": runner})
    await ctx.audit("resume.approve", "resume", resume_id, {"version": v["_id"]})
    return {"status": "approved", "version_id": v["_id"], "indexing_job_id": job["_id"]}


@router.get("/indexing-jobs/{job_id}")
async def indexing_status(ctx: CtxDep, job_id: str):
    j = await ctx.repo("indexing_jobs").one({"_id": job_id})
    if not j:
        raise HTTPException(404, "Job not found")
    await _resume_or_404(ctx, j["resume_id"])
    return serialize(j)


Format = Literal["pdf", "docx"]
