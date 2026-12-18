"""LLM agents for Resume Intelligence. Each agent calls the configured provider (OpenAI) and falls back to the deterministic
heuristic only when no LLM is configured or the call fails - and every result says which one produced it (``by``).

Agents here REASON; arithmetic (weights, thresholds), retrieval, rendering and storage stay deterministic code.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re

from ...ai.providers import _extract_json
from . import matching
from .skills import SKILLS, canon

log = logging.getLogger("iip.agents")


async def _json(provider, system: str, user: str, max_tokens: int = 2000) -> dict | None:
    if provider.is_demo:
        return None
    for _ in range(2):  # one retry on malformed JSON / transient error
        try:
            out = json.loads(_extract_json(await provider._complete(system, user, max_tokens)))
            if isinstance(out, dict):
                return out
        except Exception as e:  # noqa: BLE001
            log.warning("agent call failed: %s", e.__class__.__name__)
    return None


def _strs(v, limit: int = 40) -> list[str]:
    return [str(x).strip().lower() for x in v if str(x).strip()][:limit] if isinstance(v, list) else []


# ----------------------------------------------------------------------------- JD Analysis Agent
JD_SYSTEM = """You analyse a job description for resume matching. Return ONLY JSON:
{"title": str, "required_skills": [str], "preferred_skills": [str], "min_years": number|null, "responsibilities": [str],
 "education": [str], "keywords": [str]}
- required_skills / preferred_skills: ONLY the main technologies of each stack (lowercase, canonical names, e.g. "postgresql" not "postgres"). One technology, tool, platform, framework or language per item - NEVER a phrase: write "llm" and "agents" as two items, not "llm agents"; use "make.com" for the Make automation platform. Use cases, domains and activities (resume screening, ai interviews, scheduling) are NOT skills: put them in keywords. For Python/FastAPI list "python" and "fastapi" - NOT their supporting libraries (pydantic, sqlalchemy, alembic, pytest, httpx...). For ML roles list the model families (classification, regression, ...) and the main ML framework.
- responsibilities: up to 10 short duty statements taken from the JD.
- keywords: up to 20 important domain terms and tools a recruiter would search for (include the skills). No filler words."""


async def jd_analysis_agent(provider, text: str) -> dict:
    out = await _json(provider, JD_SYSTEM, text[:12000])
    base = matching.analyze_jd(text)  # always computed: it is the fallback AND a cross-check for the LLM output
    if not out:
        return {**base, "analysis_by": "heuristic"}
    from .stack import atomize, core
    req = atomize(core(_strs(out.get("required_skills"))))  # main stack only, supporting libraries dropped
    pref = [s for s in atomize(core(_strs(out.get("preferred_skills")))) if s not in req]
    kws = list(dict.fromkeys([*req, *pref, *core(_strs(out.get("keywords"), 25))]))[:30]
    yrs = out.get("min_years")
    return {"title": str(out.get("title") or base["title"])[:120], "required_skills": req or base["required_skills"], "preferred_skills": pref,
            "min_years": float(yrs) if isinstance(yrs, (int, float)) else base["min_years"],
            "responsibilities": [str(x) for x in (out.get("responsibilities") or [])][:12] or base["responsibilities"],
            "education": [str(x) for x in (out.get("education") or [])][:4] or base["education"], "keywords": kws or base["keywords"], "analysis_by": "llm"}


# ----------------------------------------------------------------------------- Intent Detection Agent
INTENT_SYSTEM = """Extract the search intent from a recruiter's message. Return ONLY JSON: {"candidate_name": str|null, "wants_jd_match": bool}.
candidate_name is the person's name if one is mentioned (e.g. "Find Selva's resume" -> "Selva"), else null."""
_FILLER = re.compile(r"\b(find|search|show|get|fetch|look\s*up|please|resume|cv|profile|for|of|the|me|a|an|this|that|jd|job|description|matching|match|developer|candidate)\b|'s\b", re.I)


def looks_like_sentence(q: str) -> bool:
    return len(q.split()) >= 4 or bool(re.search(r"\b(find|show|search|resume|cv|for)\b", q, re.I))


async def intent_agent(provider, text: str) -> dict:
    out = await _json(provider, INTENT_SYSTEM, text[:500], 200)
    if out is not None:
        name = out.get("candidate_name")
        return {"name": str(name).strip() if name else None, "by": "llm"}
    cleaned = re.sub(r"\s+", " ", _FILLER.sub(" ", text)).strip(" .,'\"")
    return {"name": cleaned or None, "by": "heuristic"}


# ----------------------------------------------------------------------------- Matching Agent (experience + responsibilities judgement)
MATCH_SYSTEM = """You evaluate how well ONE candidate's resume evidence fits a job description. Return ONLY JSON:
{"experience": {"score": 0-100, "reason": str}, "responsibilities": {"score": 0-100, "reason": str}, "strengths": [str], "gaps": [str]}
- experience: relevance of years, seniority and domain vs the JD (use the candidate_years given; do not guess other numbers).
- responsibilities: do the resume's described duties show comparable work to the JD responsibilities?
- Judge ONLY from the evidence given. Be strict: no evidence means a low score. Keep each reason under 25 words."""


async def matching_agent(provider, jd: dict, resume: dict, evidence: list[dict]) -> dict | None:
    ev = [{"section": e["section"], "text": e["text"][:700]} for e in evidence[:6]]
    user = json.dumps({"jd": {k: jd[k] for k in ("title", "min_years", "responsibilities", "required_skills")}, "candidate_years": resume.get("years"),
                       "resume_skills": resume.get("skills", [])[:30], "evidence": ev}, ensure_ascii=False)
    out = await _json(provider, MATCH_SYSTEM, user, 700)
    if not out:
        return None
    try:
        clamp = lambda v: max(0.0, min(100.0, float(v))) / 100  # noqa: E731
        return {"experience": clamp(out["experience"]["score"]), "responsibilities": clamp(out["responsibilities"]["score"]),
                "reasons": {"experience": str(out["experience"].get("reason", ""))[:200], "responsibilities": str(out["responsibilities"].get("reason", ""))[:200]},
                "strengths": [str(x) for x in out.get("strengths", [])][:4], "gaps": [str(x) for x in out.get("gaps", [])][:4]}
    except (KeyError, TypeError, ValueError):
        return None


async def match_many(provider, jd: dict, items: list[tuple[dict, list[dict]]], concurrency: int = 5) -> list[dict | None]:
    sem = asyncio.Semaphore(concurrency)

    async def one(r: dict, ev: list[dict]):
        async with sem:
            return await matching_agent(provider, jd, r, ev)

    return await asyncio.gather(*[one(r, ev) for r, ev in items])


# ----------------------------------------------------------------------------- Instant Resume Agent (keyword selection only)
INSTANT_SYSTEM = """You help prepare a quick resume draft for a job description. Given the JD analysis and the candidate's current skills,
return ONLY JSON: {"keywords_to_add": [str]} - up to 8 TECHNICAL keywords from the JD (technologies, tools, frameworks, platforms, methods, certifications)
that are NOT already in the candidate's skills and that a recruiter scanning for this role would search for. Use the JD's own wording.
Do NOT include soft skills (collaboration, communication), generic phrases (clean code, industry trends, troubleshooting) or job-title words."""


async def instant_keyword_agent(provider, jd: dict, resume: dict) -> list[str] | None:
    have = {s.lower() for s in resume.get("skills", [])} | {w for w in re.findall(r"[a-z0-9+#.]+", resume["text"].lower())}
    out = await _json(provider, INSTANT_SYSTEM, json.dumps({"jd": {k: jd[k] for k in ("title", "required_skills", "preferred_skills", "keywords")}, "candidate_skills": resume.get("skills", [])}), 400)
    if not out:
        return None
    jd_terms = set(jd["required_skills"]) | set(jd["preferred_skills"])
    # precision over recall: only recognised technologies (skill vocabulary) or skills the JD itself lists - the model's soft-skill phrases are dropped
    return [k for k in _strs(out.get("keywords_to_add"), 12) if k not in have and (canon(k) in SKILLS or k in jd_terms or k in {s_.lower() for s_ in SKILLS})][:8]


def display_keyword(k: str) -> str:
    c = canon(k)
    return c.upper() if len(c) <= 3 or c in {"sql", "aws", "gcp", "llm", "rag", "nlp", "jwt", "grpc", "css", "html"} else (c.title() if c in SKILLS else c)
