"""Resume Intelligence: upload, unified search (name / JD / name+JD), JD upload, downloads, instant drafts, versions."""

from __future__ import annotations

import asyncio
import json
import re
from urllib.parse import quote
from typing import Literal

from fastapi import APIRouter, File, HTTPException, Query, UploadFile
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel, Field

from ...core.config import get_settings
from ...core.deps import CtxDep
from ...core.utils import new_id, serialize
from ...ai.resolver import provider_for
from . import agents, compare, indexer, matching, parsing, render, search_graph, storage, vectorstore

router = APIRouter(tags=["resumes"])
RESUME_EXT, JD_EXT = ("pdf", "docx"), ("pdf", "docx", "txt")
MIME = {"pdf": "application/pdf", "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "txt": "text/plain"}


def _norm(s: str) -> str:
    return re.sub(r"[^a-z ]", "", s.lower()).strip()


def _visible(ctx) -> dict:
    """Candidate-level access: reviewers/admins see every resume; employees only the ones they uploaded."""
    return {} if ctx.can_review else {"owner_user_id": ctx.uid}


async def _resume_or_404(ctx, resume_id: str) -> dict:
    r = await ctx.repo("resumes").one({"_id": resume_id, **_visible(ctx)})
    if not r:
        raise HTTPException(404, "Resume not found")  # same answer for 'missing' and 'not yours': no existence leak
    return r


def _scoring_view(r: dict) -> dict:
    """Production search uses the approved version's content once one exists; the original upload is never modified."""
    a = r.get("approved_content")
    if not a:
        return r
    text = "\n".join([a["name"], a["headline"], *a["sections"].values(), *[x["text"] for x in a["roles"]]])
    from .skills import find_skills

    return {**r, "text": text, "sections": a["sections"], "roles": a["roles"], "skills": find_skills(text)}


def _public(r: dict) -> dict:
    return serialize({k: v for k, v in r.items() if k not in ("text", "file_key", "sections", "roles")})


# --------------------------------------------------------------------------------- upload
async def _do_upload(ctx, filename: str, data: bytes, report) -> dict:
    """The whole upload pipeline. report(stage, pct) is called as it advances (percentages are real: embedding progress is per batch of chunks)."""
    report("Checking the file", 3)
    ext = parsing.validate_upload(filename, data, RESUME_EXT)
    report("Reading the document", 10)
    p = parsing.parse_resume(parsing.extract_text(ext, data))
    if len(p.text.strip()) < 40:
        raise HTTPException(422, "No readable text found in this file (scanned image PDFs are not supported yet)")
    report("Understanding sections, roles and skills", 20)
    rid = new_id()
    name = p.name or (filename or "Unknown").rsplit(".", 1)[0]
    cands = ctx.repo("resume_candidates")
    existing = await cands.one({"name_norm": _norm(name), **({"email": p.email} if p.email else {})})
    cand = existing or await cands.insert({"name": name, "name_norm": _norm(name), "email": p.email, "headline": p.headline})
    key = f"resumes/{cand['_id']}/{rid}/original/{re.sub(r'[^A-Za-z0-9._-]', '_', filename or 'resume.' + ext)}"
    report("Saving the original file", 30)
    await storage.aput(key, data)
    resume = await ctx.repo("resumes").insert({
        "_id": rid, "candidate_id": cand["_id"], "candidate_name": cand["name"], "owner_user_id": ctx.uid, "filename": filename, "ext": ext, "file_key": key,
        "text": p.text, "parser_v": parsing.PARSER_VERSION, "sections": p.sections, "roles": p.roles, "skills": p.skills, "years": round(p.years, 1), "email": p.email, "headline": p.headline,
    })
    ver = await ctx.repo("resume_versions").insert({"_id": new_id(), "resume_id": rid, "candidate_id": cand["_id"], "kind": "original", "status": "source", "ext": ext,
                                                   "file_key": key, "label": "Original upload"})
    report("Embedding for search", 40)
    n = await indexer.index_chunks(ctx.org_id, resume=resume, version_id=ver["_id"], approval_status="source", sections=p.sections, roles=p.roles, text=p.text,
                                   on_progress=lambda done, total: report(f"Embedding for search ({done}/{total} sections)", 40 + round(55 * done / total)))  # FastEmbed -> Qdrant
    await ctx.audit("resume.upload", "resume", rid)
    report("Done", 100)
    return {**_public(resume), "chunks": n, "indexed": "qdrant"}


@router.post("/resumes/upload", status_code=201)
async def upload_resume(ctx: CtxDep, file: UploadFile = File(...), stream: bool = Query(False)):
    """Plain call -> the created resume. With ?stream=true the response is newline-delimited JSON: {"stage","pct"} lines while it works,
    then {"done": true, "resume": {...}} (or {"error": "...", "status": 4xx}), so the UI can show a real progress percentage."""
    data = await file.read()
    if not stream:
        return await _do_upload(ctx, file.filename or "", data, lambda *_: None)

    q: asyncio.Queue = asyncio.Queue()
    task = asyncio.create_task(_do_upload(ctx, file.filename or "", data, lambda stage, pct: q.put_nowait({"stage": stage, "pct": pct})))
    task.add_done_callback(lambda _: q.put_nowait(None))

    async def lines():
        while (item := await q.get()) is not None:
            yield json.dumps(item) + "\n"
        try:
            yield json.dumps({"done": True, "pct": 100, "resume": task.result()}) + "\n"
        except HTTPException as e:
            yield json.dumps({"error": e.detail, "status": e.status_code}) + "\n"
        except Exception:  # noqa: BLE001
            yield json.dumps({"error": "The resume could not be processed.", "status": 500}) + "\n"

    return StreamingResponse(lines(), media_type="application/x-ndjson", status_code=200, headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})


@router.post("/resumes/{resume_id}/reparse")
async def reparse(ctx: CtxDep, resume_id: str):
    """Re-run the section/role parser on the stored text (after parser improvements) and re-index the original's chunks. The file itself is untouched."""
    r = await _resume_or_404(ctx, resume_id)
    p = parsing.parse_resume(r["text"])
    await ctx.repo("resumes").update(resume_id, {"parser_v": parsing.PARSER_VERSION, "sections": p.sections, "roles": p.roles, "skills": p.skills, "years": round(p.years, 1), "headline": p.headline or r.get("headline", "")})
    orig = await _version(ctx, r, "original")
    n = await indexer.index_chunks(ctx.org_id, resume=r, version_id=orig["_id"], approval_status="source", sections=p.sections, roles=p.roles, text=p.text)
    await ctx.audit("resume.reparse", "resume", resume_id)
    return {"sections": list(p.sections), "roles": len(p.roles), "chunks": n}


@router.get("/resumes/{resume_id}/skill-gap")
async def skill_gap(ctx: CtxDep, resume_id: str, jd_id: str = Query(...)):
    """JD requirements this resume does not show, plus its projects/roles - so the candidate can CONFIRM the skills they really have before Update."""
    r = await _resume_or_404(ctx, resume_id)
    jd = await ctx.repo("job_descriptions").one({"_id": jd_id})
    if not jd:
        raise HTTPException(404, "Job description not found")
    cur = parsing.current(r)
    gap = matching.keyword_suggestions(jd["analysis"], cur)
    from .enhance import NOT_SKILLS, pretty
    from .stack import atomize

    def nice(items: list[str]) -> list[str]:  # readable names, generic words dropped, duplicates (e.g. "LLM" / "Large Language Models") merged
        return list(dict.fromkeys(pretty(x) for x in atomize(items) if x.strip().lower() not in NOT_SKILLS))

    return {"jd_title": jd["analysis"].get("title"), "missing_required": nice(gap["missing_required"]), "missing_preferred": nice(gap["missing_preferred"]), "present": gap["already_present"],
            "roles": [{"index": i, "title": " - ".join(x for x in (ro.get("title"), ro.get("company")) if x) or f"Project {i + 1}"} for i, ro in enumerate(cur["roles"])]}


@router.get("/resume-drafts")
async def list_drafts(ctx: CtxDep):
    """The 'Instant Drafts' tab: instant drafts of the resumes this user may see, newest first."""
    resumes = {r["_id"]: r for r in await ctx.repo("resumes").find(_visible(ctx))}
    vers = await ctx.repo("resume_versions").find({"kind": "instant", "resume_id": {"$in": list(resumes)}}, sort=[("created_at", -1)], limit=100) if resumes else []
    jd_ids = [v["jd_id"] for v in vers if v.get("jd_id")]
    jds = {j["_id"]: j for j in await ctx.repo("job_descriptions").find({"_id": {"$in": jd_ids}})} if jd_ids else {}
    items = []
    for v in vers:
        r = resumes[v["resume_id"]]
        items.append({"id": v["_id"], "resume_id": r["_id"], "candidate_name": r["candidate_name"], "headline": r.get("headline"), "template": v.get("template"), "status": v["status"],
                      "jd_id": v.get("jd_id"), "jd_title": (jds.get(v.get("jd_id"), {}).get("analysis") or {}).get("title"), "added_keywords": v.get("added_keywords") or [],
                      "created_at": v["created_at"]})
    return {"items": serialize(items)}


@router.get("/resumes")
async def list_resumes(ctx: CtxDep, q: str | None = None):
    rows = await ctx.repo("resumes").find(_visible(ctx), sort=[("created_at", -1)])
    items = [r for r in rows if not q or _norm(q) in _norm(r["candidate_name"])]
    return {"items": [_public(r) for r in items]}


# --------------------------------------------------------------------------------- JD upload / analysis
class JDText(BaseModel):
    text: str = Field(min_length=20, max_length=40000)


async def _store_jd(ctx, text: str, filename: str | None) -> dict:
    analysis = await agents.jd_analysis_agent(await provider_for(ctx.org_id, ctx.uid), text)  # JD Analysis Agent (LLM); heuristic fallback is labelled analysis_by
    return await ctx.repo("job_descriptions").insert({"_id": new_id(), "text": text, "filename": filename, "analysis": analysis, "owner_user_id": ctx.uid})


@router.get("/jd")
async def list_jds(ctx: CtxDep):
    """Job descriptions this user already saved (uploaded or pasted), newest first - for the 'Use saved JD' picker."""
    rows = await ctx.repo("job_descriptions").find({} if ctx.can_review else {"owner_user_id": ctx.uid}, sort=[("created_at", -1)], limit=30)
    return {"items": serialize([{"id": r["_id"], "title": (r.get("analysis") or {}).get("title") or "Untitled", "filename": r.get("filename"), "preview": " ".join(r["text"].split())[:110],
                                 "skills": ((r.get("analysis") or {}).get("required_skills") or [])[:6], "created_at": r["created_at"]} for r in rows])}


@router.get("/jd/{jd_id}")
async def get_jd(ctx: CtxDep, jd_id: str):
    """A saved job description with its full text (so the UI can show it instead of an empty box)."""
    row = await ctx.repo("job_descriptions").one({"_id": jd_id, **({} if ctx.can_review else {"owner_user_id": ctx.uid})})
    if not row:
        raise HTTPException(404, "Job description not found")
    return serialize({"id": row["_id"], "title": (row.get("analysis") or {}).get("title") or "Untitled", "filename": row.get("filename"), "text": row["text"], "analysis": row.get("analysis")})


@router.post("/jd/upload", status_code=201)
async def upload_jd(ctx: CtxDep, file: UploadFile = File(...)):
    data = await file.read()
    ext = parsing.validate_upload(file.filename or "", data, JD_EXT)
    text = parsing.extract_text(ext, data)
    if len(text.strip()) < 20:
        raise HTTPException(422, "No readable text found in the JD")
    return serialize(await _store_jd(ctx, text, file.filename))


@router.post("/jd/analyze", status_code=201)
async def analyze_jd_text(ctx: CtxDep, body: JDText):
    return serialize(await _store_jd(ctx, body.text, None))


# --------------------------------------------------------------------------------- unified search
class SearchIn(BaseModel):
    name: str | None = Field(default=None, max_length=120)  # a name, or a free-text request like "Find Selva's resume" (Intent Agent extracts the name)
    candidate_id: str | None = None  # set after the user disambiguates a duplicate name
    jd_id: str | None = None
    jd_text: str | None = Field(default=None, max_length=40000)
    threshold: float | None = Field(default=None, ge=0, le=1)


@router.post("/resumes/search")
async def search(ctx: CtxDep, body: SearchIn):
    s = get_settings()
    name = (body.name or "").strip()
    if not (name or body.candidate_id or body.jd_id or (body.jd_text or "").strip()):
        raise HTTPException(422, "Provide a candidate name, a job description, or both")
    jd = None
    if body.jd_id:
        row = await ctx.repo("job_descriptions").one({"_id": body.jd_id, **_visible(ctx)})
        if not row:
            raise HTTPException(404, "Job description not found")
        jd = {"id": row["_id"], "text": row["text"], "analysis": row["analysis"]}
    elif (body.jd_text or "").strip():
        row = await _store_jd(ctx, body.jd_text.strip(), None)
        jd = {"id": row["_id"], "text": row["text"], "analysis": row["analysis"]}
    threshold = body.threshold if body.threshold is not None else s.resume_match_threshold
    mode = "name+jd" if (name or body.candidate_id) and jd else "name" if (name or body.candidate_id) else "jd"

    st = await _graph().ainvoke({"ctx": ctx, "provider": await provider_for(ctx.org_id, ctx.uid), "name": name, "candidate_id": body.candidate_id, "jd": jd, "threshold": threshold, "mode": mode, "trace": []})
    await ctx.audit("resume.search", "resume", meta={"mode": mode, "results": len(st.get("results", []))})
    out = {"mode": mode, "status": st["status"], "message": st.get("message"), "jd": jd and {"id": jd["id"], **jd["analysis"]}, "results": st.get("results", []),
           "trace": [t["step"] for t in st.get("trace", [])]}
    if st["status"] == "ambiguous":
        out["candidates"] = st["candidates"]
    if st["status"] == "ok":
        emb = vectorstore.get_embedder()
        out |= {"threshold": round(threshold * 100), "reranker": st.get("reranker", "none"), "embedding": emb.name + (" (demo, lexical)" if emb.is_demo else ""),
                "vector_store": "qdrant", "below_threshold": st.get("below", [])}
    return out


_compiled = None


def _graph():
    global _compiled
    if _compiled is None:
        _compiled = search_graph.build(_public, _scoring_view)
    return _compiled


# --------------------------------------------------------------------------------- versions / downloads
_GENERIC_TITLE = re.compile(r"\b(senior|junior|lead|principal|staff|sr\.?|jr\.?|developer|engineer|programmer|specialist|consultant|analyst)\b", re.I)


def _stack_of(title: str) -> str:
    """'Senior Python Developer (3-4 Years) - Remote' -> 'Python'; 'AI Engineer' -> 'AI'."""
    t = re.sub(r"\(.*?\)", " ", title.split("|")[0])
    t = re.split(r"\s[-\u2013\u2014]\s", t)[0]
    t = re.sub(r"\b(remote|hybrid|onsite|on-site|full[- ]time|contract|urgent|opening|hiring|required|requirement|for)\b", " ", t, flags=re.I)
    stack = re.sub(r"\s+", " ", _GENERIC_TITLE.sub(" ", t)).strip()
    return " ".join(stack.split()[:4]) or t.strip()


def download_name(resume: dict, version: dict, jd_title: str | None = None) -> str:
    """Every download is named  Name_Stack_5+  (e.g. Nitish_Bharadwaj_B_AI_5+): candidate, stack, and years of experience.
    The stack comes from the JD's role for an Instant draft (it was made FOR that JD) and from the version's headline otherwise."""
    content = version.get("content") or {}
    headline = (content.get("headline") or resume.get("headline") or "").split("|")[0]
    stack = (_stack_of(jd_title) if version.get("kind") == "instant" and jd_title else "") or re.sub(r"\s+", " ", _GENERIC_TITLE.sub(" ", headline)).strip() or headline.strip()
    years = int(resume.get("years") or 0)
    parts = [re.sub(r"\s+", "_", resume["candidate_name"].strip()), stack, f"{years}+" if years else ""]
    return re.sub(r"[^A-Za-z0-9 _+().-]", "", "_".join(x for x in parts if x)).strip() or "resume"




async def _version(ctx, resume: dict, vid: str) -> dict:
    q = {"kind": "original"} if vid == "original" else {"_id": vid}  # 'original' is a stable alias for the uploaded source file
    v = await ctx.repo("resume_versions").one({**q, "resume_id": resume["_id"]})
    if not v:
        raise HTTPException(404, "Version not found")
    return v


@router.get("/resumes/{resume_id}/versions")
async def versions(ctx: CtxDep, resume_id: str):
    r = await _resume_or_404(ctx, resume_id)
    rows = await ctx.repo("resume_versions").find({"resume_id": r["_id"]}, sort=[("created_at", 1)])
    return {"items": [serialize({k: v for k, v in x.items() if k != "file_key"}) for x in rows]}


@router.get("/resumes/{resume_id}/versions/{version_id}/download")
async def download(ctx: CtxDep, resume_id: str, version_id: str, format: Literal["original", "pdf", "docx"] = Query("original")):
    r = await _resume_or_404(ctx, resume_id)
    v = await _version(ctx, r, version_id)
    fmt = v["ext"] if format == "original" else format
    key = v["file_key"] if fmt == v["ext"] else (v.get("files") or {}).get(fmt)
    data = await storage.aget(key) if key else None
    if data is None:
        raise HTTPException(404, f"This version has no {fmt.upper()} file")
    await ctx.audit("resume.download", "resume", resume_id, {"version": version_id, "format": fmt})
    jd = await ctx.repo("job_descriptions").one({"_id": v["jd_id"]}) if v["kind"] == "instant" and v.get("jd_id") else None
    name = download_name(parsing.current(r), v, ((jd or {}).get("analysis") or {}).get("title"))
    fname = f"{name}.{fmt}"
    cd = f'attachment; filename="{fname}"; filename*=UTF-8' + "''" + quote(fname)  # plain + RFC 5987 (accents, spaces)
    return Response(data, media_type=MIME[fmt], headers={"Content-Disposition": cd, "Cache-Control": "private, no-store"})


@router.get("/resumes/{resume_id}/versions/{version_id}/diff")
async def version_diff(ctx: CtxDep, resume_id: str, version_id: str):
    """What changed between the uploaded resume and a generated version (Git-style: removed / added / changed lines, word-level inside changed lines)."""
    r = await _resume_or_404(ctx, resume_id)
    v = await _version(ctx, r, version_id)
    if v["kind"] == "original" or not v.get("content"):
        raise HTTPException(400, "Pick a generated version (Instant or Update) to compare with the upload")
    await ctx.audit("resume.compare", "resume", resume_id, {"version": v["_id"]})
    old = render.content_from_resume(parsing.current(r))
    return {"base": {"label": "Uploaded", "filename": r["filename"]}, "version": {"id": v["_id"], "kind": v["kind"], "label": v.get("label"), "status": v["status"]}, **compare.compare(old, v["content"])}


@router.get("/resumes/{resume_id}/versions/{version_id}/preview")
async def preview(ctx: CtxDep, resume_id: str, version_id: str):
    r = await _resume_or_404(ctx, resume_id)
    v = await _version(ctx, r, version_id)
    await ctx.audit("resume.view", "resume", resume_id, {"version": version_id})
    if v["kind"] == "original":
        return {"kind": "original", "banner": None, "content": render.content_from_resume(r), "text": r["text"]}
    return {"kind": v["kind"], "banner": render.BANNER if v["kind"] == "instant" else None, "content": v.get("content"), "template": v.get("template")}


class InstantIn(BaseModel):
    jd_id: str = Field(min_length=1)  # Instant always uses a job description
    template: str | None = None  # built-in name, custom template id, or None = the organisation default


@router.post("/resumes/{resume_id}/instant-generate", status_code=201)
async def instant_generate(ctx: CtxDep, resume_id: str, body: InstantIn):
    r = await _resume_or_404(ctx, resume_id)
    from .workflow import resolve_template  # local import: workflow imports this module

    template, tlabel = await resolve_template(ctx, body.template)
    jd = await ctx.repo("job_descriptions").one({"_id": body.jd_id})
    if not jd:
        raise HTTPException(404, "Job description not found")
    content = render.content_from_resume(parsing.current(r))  # verified, previously parsed data only - nothing is invented
    miss = render.missing_for_instant(content)
    suggestions = matching.keyword_suggestions(jd["analysis"], _scoring_view(r))  # shown beside the draft; applied only by Update
    content = matching.jd_order(content, jd["analysis"])
    # Instant Resume Agent (LLM) picks the JD keywords to add; without an LLM the deterministic JD-skill gap is used. Added keywords are flagged in the response.
    picked = await agents.instant_keyword_agent(await provider_for(ctx.org_id, ctx.uid), jd["analysis"], _scoring_view(r))
    by = "llm" if picked is not None else "heuristic"
    added = [agents.display_keyword(k) for k in (picked if picked is not None else suggestions["missing_required"] + suggestions["missing_preferred"])]
    if added:
        content["sections"]["skills"] = ", ".join(x for x in (content["sections"].get("skills", ""), ", ".join(added)) if x)
    extra = [] if picked is not None else suggestions["missing_keywords"][:8]  # heuristic mode only: other JD terms on a separate "Keywords:" line
    if extra:
        sk = content["sections"].get("skills", "")
        content["sections"]["skills"] = (sk + "\nKeywords: " if sk else "Keywords: ") + ", ".join(extra)
        added = [*added, *extra]
    if miss:
        raise HTTPException(422, {"message": "Not enough verified candidate information to create a draft", "missing": miss})
    vid = new_id()
    base = f"resumes/{r['candidate_id']}/{r['_id']}/drafts/{vid}"
    await storage.aput(f"{base}/resume.docx", await asyncio.to_thread(render.to_docx, content, template, None))
    await storage.aput(f"{base}/resume.pdf", await asyncio.to_thread(render.to_pdf, content, template, None))
    v = await ctx.repo("resume_versions").insert({"_id": vid, "resume_id": r["_id"], "candidate_id": r["candidate_id"], "kind": "instant", "status": "draft", "ext": "pdf",
                                                  "file_key": f"{base}/resume.pdf", "files": {"pdf": f"{base}/resume.pdf", "docx": f"{base}/resume.docx"},
                                                  "template": tlabel, "content": content, "jd_id": body.jd_id, "keyword_suggestions": suggestions, "added_keywords": added, "keywords_by": by, "label": "DRAFT - INSTANT VERSION"})
    await ctx.audit("resume.instant", "resume", resume_id, {"version": vid})
    return serialize({k: x for k, x in v.items() if k not in ("file_key", "files", "content")})
