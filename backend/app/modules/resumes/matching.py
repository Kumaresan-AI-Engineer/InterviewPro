"""Heuristic JD analysis (fallback), section-aware chunking, BM25 + RRF fusion with Qdrant dense hits, and the structured weighted score.

Dense retrieval and reranking live in vectorstore.py (FastEmbed + Qdrant). Cosine / BM25 / reranker scores are only used to
RETRIEVE; the reported compatibility is the explainable weighted score below (never a raw similarity).
"""

from __future__ import annotations

import math
import re
from collections import Counter, defaultdict

from .skills import find_skills, tokens

DEFAULT_WEIGHTS = {"skills": 0.40, "experience": 0.25, "responsibilities": 0.20, "keywords": 0.15}  # education is not scored


# ----------------------------------------------------------------------------- JD analysis
_GENERIC = set(
    "need needs want wants looking seeking ideal candidate candidates team teams company role roles position positions job jobs ability able strong excellent great good "
    "required requirement requirements preferred responsibilities responsibility qualifications qualification skills skill years year senior junior lead high based "
    "including include includes across within well also etc must should will would could able work working works build building built design designing develop developing "
    "write writing collaborate collaborating ensure ensuring manage managing maintain maintaining knowledge understanding solid proven demonstrated environment".split()
)
_PREFERRED = re.compile(r"(nice to have|preferred|good to have|bonus|plus)\b", re.I)


def analyze_jd(text: str) -> dict:
    lines = [ln.strip(" -•*\t") for ln in text.splitlines() if ln.strip()]
    required, preferred, resp = [], [], []
    in_pref = False
    for ln in lines:
        if _PREFERRED.search(ln) and len(ln) < 80:
            in_pref = True  # everything after a "nice to have / preferred" marker counts as preferred, including skills on the marker line
            preferred.extend(s for s in find_skills(ln.split(":", 1)[-1]) if s not in required and s not in preferred)
            continue
        sk = find_skills(ln)
        (preferred if in_pref else required).extend(s for s in sk if s not in required and s not in preferred)
        if len(ln.split()) >= 6 and re.match(r"(?i)(design|build|develop|implement|maintain|lead|own|collaborate|write|create|deploy|optimi[sz]e|work|manage|mentor|integrate|ensure|participate)", ln):
            resp.append(ln)
    yrs = [float(x) for x in re.findall(r"(\d{1,2})\s*\+?\s*(?:years|yrs)", text, re.I)]
    title = next((ln for ln in lines[:4] if len(ln.split()) <= 8), "")
    words = [t.strip(".") for t in tokens(text)]
    freq = Counter(t for t in words if len(t) > 3 and not t.isdigit() and t not in _GENERIC)
    skill_terms = {w for s in required + preferred for w in s.split()}
    order = {t: i for i, t in enumerate(dict.fromkeys(words))}
    extra = sorted((w for w in freq if w not in skill_terms), key=lambda w: (-freq[w], order[w]))[:12]  # most repeated, then first-mentioned
    from .stack import core
    required, preferred = core(required), core(preferred)  # main technologies only: FastAPI stays, Pydantic / SQLAlchemy / Alembic are dropped
    keywords = list(dict.fromkeys([*required, *preferred, *extra]))
    edu = re.findall(r"(?i)(b\.?tech|b\.?e\b|bachelor[^,.;\n]*|master[^,.;\n]*|m\.?tech|mca|b\.?sc|m\.?sc|phd)", text)
    return {"title": title, "required_skills": required, "preferred_skills": preferred, "min_years": min(yrs) if yrs else None,
            "responsibilities": resp[:12], "education": list(dict.fromkeys(e.strip() for e in edu))[:4], "keywords": keywords[:25]}


# ----------------------------------------------------------------------------- chunking (one chunk per role/project/section)
def chunk_resume(parsed, *, max_words: int = 220, overlap: int = 30) -> list[dict]:
    chunks: list[dict] = []

    def add(section: str, text: str, **meta) -> None:
        words = text.split()
        if not words:
            return
        step = max_words - overlap
        for i in range(0, len(words), step):
            piece = " ".join(words[i : i + max_words])
            head = " | ".join(x for x in (meta.get("title"), meta.get("company"), meta.get("dates")) if x)
            chunks.append({"section": section, "text": f"{head}\n{piece}".strip() if head else piece, **meta})
            if i + max_words >= len(words):
                break

    for sec in ("summary", "responsibilities", "skills", "education", "certifications"):
        if parsed.sections.get(sec):
            add(sec, parsed.sections[sec])
    for r in parsed.roles:  # never mix separate roles in one chunk
        add("experience", r["text"], title=r["title"], company=r["company"], dates=r["dates"])
    if parsed.sections.get("projects"):
        add("projects", parsed.sections["projects"])
    if not chunks:
        add("summary", parsed.text)
    for i, c in enumerate(chunks):
        c["chunk_index"] = i
    return chunks


# ----------------------------------------------------------------------------- retrieval (dense comes from Qdrant; BM25 here; fused by RRF)
def bm25_rank(query: str, docs: list[dict], k1: float = 1.5, b: float = 0.75) -> list[tuple[int, float]]:
    toks = [tokens(d["text"]) for d in docs]
    n, avg = len(docs), (sum(map(len, toks)) / max(1, len(docs))) or 1.0
    df: Counter[str] = Counter()
    for t in toks:
        df.update(set(t))
    q = list(dict.fromkeys(tokens(query)))
    scored = []
    for i, t in enumerate(toks):
        tf = Counter(t)
        s = 0.0
        for w in q:
            if w in tf:
                idf = math.log(1 + (n - df[w] + 0.5) / (df[w] + 0.5))
                s += idf * tf[w] * (k1 + 1) / (tf[w] + k1 * (1 - b + b * len(t) / avg))
        if s > 0:
            scored.append((i, s))
    return sorted(scored, key=lambda x: -x[1])


def rrf(rankings: list[list[str]], k: int = 60) -> list[tuple[str, float]]:
    score: dict[str, float] = defaultdict(float)
    for r in rankings:
        for pos, key in enumerate(r):
            score[key] += 1.0 / (k + pos + 1)
    return sorted(score.items(), key=lambda x: -x[1])


def fuse(dense_hits: list[dict], chunks: list[dict], jd_text: str, bm25_k: int = 50) -> list[dict]:
    """Qdrant dense hits (already top-K, access-filtered) + BM25 over the same scope -> RRF -> one entry per chunk key."""
    lex = [chunks[i] for i, _ in bm25_rank(jd_text, chunks)[:bm25_k]]
    by_key = {c["key"]: c for c in chunks}
    for h in dense_hits:
        by_key[h["key"]] = {**by_key.get(h["key"], {}), **h}
    sims = {h["key"]: h["sim"] for h in dense_hits}
    lex_keys = {c["key"] for c in lex}
    fused = rrf([[h["key"] for h in dense_hits], [c["key"] for c in lex]])
    return [{**by_key[k], "rrf": s, "sim": sims.get(k, 0.0), "in_dense": k in sims, "in_bm25": k in lex_keys} for k, s in fused]


# ----------------------------------------------------------------------------- structured score
def _has(term: str, text_low: str, skills: set[str]) -> bool:
    return term in skills or bool(re.search(rf"(?<![a-z0-9]){re.escape(term)}(?![a-z0-9])", text_low))


def _heuristic_resp(evidence: list[dict]) -> float:
    """No-LLM fallback: strongest retrieval evidence (cross-encoder score if available, else dense cosine). Calibration is a tuning knob."""
    ev = [c for c in evidence if c["section"] in ("experience", "projects")] or evidence
    if not ev:
        return 0.0
    rr = sorted((c["rerank"] for c in ev if "rerank" in c), reverse=True)[:3]
    if rr:
        return 1 / (1 + math.exp(-(sum(rr) / len(rr)) / 2))
    sims = sorted((c.get("sim", 0.0) for c in ev), reverse=True)[:3]
    return max(0.0, min(1.0, (sum(sims) / len(sims) - 0.45) / 0.25))


def score_resume(jd: dict, resume: dict, evidence: list[dict], agent: dict | None = None, weights: dict | None = None) -> dict:
    """Skills and keywords are exact-match arithmetic. Experience and responsibilities come from the Matching Agent (LLM) when available."""
    w = weights or DEFAULT_WEIGHTS
    text_low = resume["text"].lower()
    skills = set(resume.get("skills", []))
    req, pref = jd["required_skills"], jd["preferred_skills"]
    matched_req = [s for s in req if _has(s, text_low, skills)]
    matched_pref = [s for s in pref if _has(s, text_low, skills)]
    denom = len(req) + 0.5 * len(pref)
    s_skills = (len(matched_req) + 0.5 * len(matched_pref)) / denom if denom else 0.5

    need = jd.get("min_years")
    have = resume.get("years") or 0.0
    s_exp = agent["experience"] if agent else (min(1.0, have / need) if need else (0.7 if have else 0.3))
    s_resp = agent["responsibilities"] if agent else _heuristic_resp(evidence)

    kws = jd["keywords"]
    matched_kw = [k for k in kws if _has(k, text_low, skills)]
    s_kw = len(matched_kw) / len(kws) if kws else 0.0

    parts = {"skills": s_skills, "experience": s_exp, "responsibilities": s_resp, "keywords": s_kw}
    total = sum(parts[k] * w[k] for k in parts) / (sum(w[k] for k in parts) or 1)
    return {
        "score": round(total * 100),
        "breakdown": {k: {"score": round(v * 100), "weight": round(w[k] * 100)} for k, v in parts.items()},
        "scored_by": "llm" if agent else "heuristic",
        "reasons": (agent or {}).get("reasons", {}),
        "strengths": (agent or {}).get("strengths", []),
        "gaps": (agent or {}).get("gaps", []),
        "matched_skills": matched_req + matched_pref,
        "missing_skills": [s for s in req if s not in matched_req],
        "missing_preferred": [s for s in pref if s not in matched_pref],
        "matched_keywords": matched_kw,
        "experience": {"required_years": need, "candidate_years": round(have, 1)},
        "education_info": resume.get("sections", {}).get("education", "")[:200],  # shown only, never scored
    }


# ----------------------------------------------------------------------------- JD-aware ordering (no new facts)
TECH_LINE = re.compile(r"^\s*(technologies|technology|tech stack|tools|environment|stack)\s*[:\-]", re.I)
_LABEL = re.compile(r"^([A-Za-z0-9 &/+#.\-]{1,40}:\s*)(.+)$")


def want_terms(jd: dict) -> set[str]:
    return {t.lower() for t in [*jd["required_skills"], *jd["preferred_skills"], *jd["keywords"]] if t}


def _matches(text: str, want: set[str]) -> bool:
    low = text.lower()
    return any(re.search(rf"(?<![a-z0-9]){re.escape(w)}(?![a-z0-9])", low) for w in want)


def split_items(rest: str) -> list[str]:
    """Split on commas that are not inside brackets, so 'Next.js (React, SSR), Node.js' stays two items."""
    items, depth, cur = [], 0, []
    for ch in rest:
        if ch in "([{":
            depth += 1
        elif ch in ")]}":
            depth = max(0, depth - 1)
        if ch == "," and depth == 0:
            items.append("".join(cur).strip())
            cur = []
        else:
            cur.append(ch)
    items.append("".join(cur).strip())
    return [x for x in items if x]


def sort_items(line: str, want: set[str]) -> str:
    """Within ONE comma-separated line ('LANGUAGES: Python, HTML, ...'), move the items that match the JD to the front. Same items, same label, nothing added."""
    m = _LABEL.match(line)
    label, rest = (m.group(1), m.group(2)) if m and "," not in m.group(1) else ("", line)
    items = split_items(rest)
    if len(items) < 2:
        return line
    return label + ", ".join(sorted(items, key=lambda it: 0 if _matches(it, want) else 1))  # stable: relative order of the rest is kept


def sort_text_lines(text: str, want: set[str]) -> str:
    """Per line, so category headings and multi-line skill blocks keep their structure."""
    return "\n".join(sort_items(ln, want) if "," in ln else ln for ln in text.splitlines())


def jd_order(content: dict, jd: dict) -> dict:
    """Re-order EXISTING content by JD relevance: JD-matching technologies first (per line), and each role's most JD-relevant bullets first.
    Nothing is added, removed or reworded, so the draft stays fully supported by the source resume."""
    want = want_terms(jd)
    out = {**content, "sections": dict(content["sections"]), "roles": [dict(r) for r in content["roles"]]}
    if out["sections"].get("skills"):
        out["sections"]["skills"] = sort_text_lines(out["sections"]["skills"], want)
    for r in out["roles"]:
        lines = [ln for ln in r["text"].splitlines() if ln.strip()]
        tech = [sort_items(ln, want) for ln in lines if TECH_LINE.match(ln)]
        rest = [ln for ln in lines if not TECH_LINE.match(ln)]
        if len(rest) > 1:
            rest = sorted(rest, key=lambda ln: 0 if _matches(ln, want) else 1)
        r["text"] = "\n".join([*tech, *rest]) if lines else r["text"]
    return out


def canon_skill(x: str) -> str:
    from .skills import canon

    return canon(x.lower())


def keyword_suggestions(jd: dict, resume: dict) -> dict:
    """JD terms the resume does not show. SUGGESTIONS ONLY - never written into the draft (no invented skills)."""
    text_low = resume["text"].lower()
    skills = set(resume.get("skills", []))
    miss = lambda terms: [t for t in terms if not _has(t, text_low, skills)]  # noqa: E731
    return {"missing_required": miss(jd["required_skills"]), "missing_preferred": miss(jd["preferred_skills"]),
            "missing_keywords": [k for k in miss(jd["keywords"]) if k not in jd["required_skills"] and k not in jd["preferred_skills"]][:15],
            "already_present": [t for t in jd["required_skills"] + jd["preferred_skills"] if _has(t, text_low, skills)]}
