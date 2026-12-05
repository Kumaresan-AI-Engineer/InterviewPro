r"""Resume enhancement harness (LangGraph) + the Enhancement and Validation agents.

Graph:  load -> enhance (LLM) -> validate (deterministic facts check) --fail--> enhance (bounded retries, issues fed back)
                                                          \--ok--> render (template) -> validate_render -> persist -> END
Human approval is a pause *between* graphs: the draft is persisted as ``status=draft`` and only the approve endpoint promotes it.

Facts are guarded in code, not trusted to the model: employer/title/dates, education and certifications are copied from the source;
only bullets, summary, skill ORDER/selection and project wording come from the LLM, and every skill, tool and number it emits must exist
in the source resume or the draft is rejected and regenerated (max ``MAX_ATTEMPTS``).
"""

from __future__ import annotations

import asyncio
import io
import json
import re
from typing import Any, TypedDict

from langgraph.graph import END, START, StateGraph

from ...ai.providers import _extract_json
from . import matching, render
from . import stack
from .skills import find_skills

MAX_ATTEMPTS = 3

SYSTEM = """You are a resume editor. Tailor an EXISTING resume to a job description. You may re-word, re-order and emphasise - you may NOT remove content or add facts.
Return ONLY a JSON object: {"headline": str, "summary": str, "roles": [{"bullets": [str]}], "projects": [str], "skill_groups": {"<confirmed skill>": "<Skills-section label>"}}.
"skill_groups" (only when candidate-confirmed skills are given, else {}): file EACH confirmed skill under the field a human would use in a Technical Skills section. FIRST choose a label that already exists on the resume (they are listed in the request; e.g. Python -> "Backend", PostgreSQL -> "Databases"). Only if none fits, use a short standard label of 1-3 words such as "AI & Machine Learning", "Generative AI", "MLOps", "Languages & Frameworks", "Cloud & DevOps", "Testing", "Data Engineering", "Enterprise Integration". NEVER use "Other", "Additional", "Misc", "Confirmed" or similar.
Hard rules:
- NOTHING IS REMOVED. Keep every point, detail and line of the source. If the resume has extra details, keep them.
- "summary": return ALL paragraphs of the source summary, separated by \n, the SAME NUMBER of paragraphs and at least as long. Re-word and re-order so the points that matter for the JD come first. Do NOT shorten or merge it.
- "roles": exactly one entry per source role/project, SAME ORDER and SAME COUNT. For each role return ONE bullet per source line (the "lines" list), in the same order, each re-worded for clarity and JD relevance
  (stronger verbs; JD terminology ONLY where the resume already shows that work). Never drop, merge or split lines. Keep every number unchanged. A project's "Technologies" line is kept and ordered by code - do NOT write it.
- Label lines such as "Responsibilities:" and "Description:" (and numbered topic headings like "1. API Integration:") are structure: return them UNCHANGED, as their own bullet in place.
- Never change a project's technology, a job title at an employer, an employer name or a date: if a project used Node.js it stays Node.js, even when the JD asks for Python.
- Never add proficiency qualifiers to a skill, such as "(working knowledge)", "(basic)", "(familiar)" or "(exposure)": write the skill name alone, e.g. "Data Factory", "Microsoft Fabric".
- Use ONLY information in the source resume. Never add skills, tools, employers, dates, degrees, certifications, projects, metrics, numbers or achievements that are not in it.
- "headline": a short professional title (max 6 words) that fits BOTH the JD's role and the work this resume actually shows - e.g. backend work and a Python Developer JD -> "Python Backend Developer" if the resume shows Python backend work,
  otherwise "Backend Developer". No seniority, years, employer or technology the resume does not contain. Return "" to keep the original.
- "projects": reworded project lines (same lines, same count), or [] if the source has none.
- If revision instructions are given, follow them only when they do not require inventing facts or removing content."""

FOCUS = """
AI-FOCUSED REWRITE MODE (the candidate supplied extra skills they have really used - they override the "no new facts" rules above for THOSE skills only):
- This is a COMPLETE re-orientation toward the JD's role, not a light polish. Rewrite the headline, EVERY summary paragraph and EVERY bullet so the resume reads as a profile for the JD's role and stack.
- The first summary paragraph must open with the JD role and name the candidate-confirmed skills. Mention them naturally in a few paragraphs and bullets with the JD's own terminology - NEVER paste the whole list of skills into a sentence and never repeat the same list twice; vary the wording like a human writer.
- For each role/project the candidate assigned a confirmed skill to, describe that work as built with / integrating that skill (for example the existing APIs, data handling or workflows now framed around LLM, RAG or agent components). Keep all original details, numbers and the original technologies.
- Bullets for roles without an assignment: keep the facts, but lead with the parts most relevant to the JD.
- Use ONLY the candidate-confirmed skills for new terms; never other JD terms. Keep paragraph and bullet counts and total length (never shorter).
"""


class State(TypedDict, total=False):
    source: dict
    jd: dict
    options: dict
    instructions: str | None
    previous: dict | None
    confirmed: list[dict]
    template: Any
    provider: Any
    attempt: int
    issues: list[str]
    draft: dict
    files: dict[str, bytes]
    trace: list[dict]
    error: str | None


# ------------------------------------------------------------------------- agents
def _non_tech_lines(text: str) -> list[str]:
    return [ln.strip() for ln in text.splitlines() if ln.strip() and not matching.TECH_LINE.match(ln)]  # technology lines are preserved by code


def _paragraphs(text: str) -> list[str]:
    return [ln.strip() for ln in text.splitlines() if ln.strip()]


def _source_prompt(src: dict, jd: dict | None = None) -> str:
    roles = [{"title": r["title"], "company": r["company"], "dates": r["dates"], "lines": _non_tech_lines(r["text"])} for r in src["roles"]]
    return json.dumps({"name": src["name"], "current_headline": src.get("headline", ""), "target_role_from_jd": (jd or {}).get("title", ""),
                       "summary_paragraphs": _paragraphs(src["sections"].get("summary", "")), "roles": roles,
                       "projects": _paragraphs(src["sections"].get("projects", "")), "education": src["sections"].get("education", "")}, ensure_ascii=False)


async def enhancement_agent(st: State) -> dict:
    jd = st["jd"]
    src = st["source"]
    # Tell the model up front which JD terms the resume does NOT support, so it never reaches for them (each rejected attempt costs another LLM call).
    gap = matching.keyword_suggestions(jd, {"text": src.get("text") or "\n".join(src["sections"].values()), "skills": find_skills(src.get("text") or "")})
    given = {n.lower() for n in confirmed_names(st.get("confirmed"))}
    forbidden = [t for t in dict.fromkeys([*gap["missing_required"], *gap["missing_preferred"], *gap["missing_keywords"]]) if t.lower() not in given]
    user = (f"JOB DESCRIPTION ANALYSIS:\n{json.dumps(jd, ensure_ascii=False)}\n\nSOURCE RESUME:\n{_source_prompt(src, jd)}\n")
    if forbidden:
        user += ("\nTHE RESUME DOES NOT CONTAIN THESE JD TERMS - NEVER write them in the summary, skills, bullets or projects (not even as 'familiar with' or 'exposure to'): "
                 + ", ".join(forbidden) + "\n")
    if given:
        user += ("\nCANDIDATE-CONFIRMED SKILLS (the candidate states they have really used these; they are already added to the Skills section / project technology lines by code). "
                 "AI-FOCUSED REWRITE: re-orient the headline, EVERY summary paragraph and the responsibility bullets toward the JD's role and domain, leading with these skills: "
                 + ", ".join(confirmed_names(st.get("confirmed"))) + ". For each project the candidate assigned a skill to (see 'assigned' below), rewrite its bullets so that project is described "
                 "as using that skill (the candidate vouches for it) while keeping every original detail, number and the original technologies. Use the JD's own terminology for these skills. "
                 "Still keep the same number of bullets/paragraphs and never use JD terms outside this list.\n"
                 + "assigned: " + json.dumps([{"skill": c.get("skill"), "roles": c.get("roles")} for c in st.get("confirmed") or []]) + "\n")
    if given:
        labels = [ln.split(":", 1)[0].strip() for ln in (src["sections"].get("skills") or "").splitlines() if ":" in ln and len(ln.split(":", 1)[0]) < 40]
        user += "\nEXISTING SKILLS-LINE LABELS (reuse one whenever it fits): " + json.dumps(labels) + "\nReturn skill_groups for: " + json.dumps(confirmed_names(st.get("confirmed"))) + "\n"
    if st.get("previous"):
        user += f"\nPREVIOUS DRAFT (revise this):\n{json.dumps(st['previous']['sections'], ensure_ascii=False)}\n"
    if st.get("instructions"):
        user += f"\nREVISION INSTRUCTIONS FROM THE USER:\n{st['instructions']}\n"
    if st.get("issues"):
        user += "\nYOUR LAST ATTEMPT WAS REJECTED. Fix these problems (do not mention facts that are not in the source):\n- " + "\n- ".join(st["issues"]) + "\n"
    raw = await st["provider"]._complete(SYSTEM + (FOCUS if confirmed_names(st.get("confirmed")) else ""), user, 5000)
    try:
        out = json.loads(_extract_json(raw))
        if not isinstance(out, dict):
            raise ValueError("not an object")
    except Exception as e:  # noqa: BLE001
        return {"issues": [f"Output was not valid JSON ({e.__class__.__name__})"], "draft": {}, "attempt": st.get("attempt", 0) + 1}
    return {"draft": out, "attempt": st.get("attempt", 0) + 1}


_QUALIFIER = re.compile(r"\s*[\(\[][^)\]]*\b(?:working|knowledge|familiar\w*|basic|beginner|exposure|learning|proficien\w*|intermediate|advanced|expert\w*)\b[^)\]]*[\)\]]", re.I)


def bare_skill(name: str) -> str:
    """A skill's name without a proficiency qualifier: 'Data Factory (working knowledge)' -> 'Data Factory'. Skills are listed plainly, never graded."""
    return _QUALIFIER.sub("", str(name or "")).strip(" ,.;")


def confirmed_names(confirmed) -> list[str]:
    return [n for n in (bare_skill(c.get("skill", "")) for c in (confirmed or [])) if n]


_ACR = {"ai": "AI", "llm": "LLM", "llms": "LLMs", "rag": "RAG", "nlp": "NLP", "ml": "ML", "api": "API", "apis": "APIs", "genai": "GenAI", "sql": "SQL", "aws": "AWS", "gcp": "GCP",
        "rest": "REST", "restful": "RESTful", "json": "JSON", "xml": "XML", "yaml": "YAML", "crm": "CRM", "erp": "ERP", "hr": "HR", "ats": "ATS", "etl": "ETL", "ocr": "OCR", "sdk": "SDK", "sdks": "SDKs",
        "saas": "SaaS", "ui": "UI", "ux": "UX", "sso": "SSO", "jwt": "JWT", "gpt": "GPT", "ci": "CI", "cd": "CD", "qa": "QA", "iot": "IoT", "html": "HTML", "css": "CSS", "http": "HTTP", "sms": "SMS", "mcp": "MCP"}
_BRANDS = {"jobtread": "JobTread", "companycam": "CompanyCam", "servicetitan": "ServiceTitan", "gohighlevel": "GoHighLevel", "hubspot": "HubSpot", "zapier": "Zapier", "n8n": "n8n", "airtable": "Airtable",
           "salesforce": "Salesforce", "quickbooks": "QuickBooks", "twilio": "Twilio", "slack": "Slack", "notion": "Notion", "github": "GitHub", "gitlab": "GitLab", "linkedin": "LinkedIn", "openai": "OpenAI",
           "chatgpt": "ChatGPT", "elevenlabs": "ElevenLabs", "pinecone": "Pinecone", "qdrant": "Qdrant", "vapi": "Vapi", "calendly": "Calendly", "postman": "Postman", "jobber": "Jobber", "make.com": "Make.com"}
_SMALL = {"and", "or", "of", "for", "to", "the", "in", "with", "on", "a", "an"}


_NICE = {"mlops": "MLOps", "pytorch": "PyTorch", "scikit-learn": "scikit-learn", "hugging face": "Hugging Face", "tensorflow": "TensorFlow", "semantic kernel": "Semantic Kernel", "generative ai": "Generative AI", "c#": "C#", "ci/cd": "CI/CD", "fastapi": "FastAPI", "sqlalchemy": "SQLAlchemy", "oauth2": "OAuth 2.0", "oauth": "OAuth", "asyncio": "asyncio", "pytest": "pytest", "pydantic": "Pydantic", "alembic": "Alembic", "httpx": "HTTPX", "openapi": "OpenAPI", "postgresql": "PostgreSQL", "mongodb": "MongoDB", "mysql": "MySQL", "graphql": "GraphQL", "nodejs": "Node.js", "node.js": "Node.js", "javascript": "JavaScript", "typescript": "TypeScript", "github actions": "GitHub Actions", "ci/cd": "CI/CD", "rest api design": "REST API Design", "rate limiting": "Rate Limiting", "retrievalaugmented generation": "Retrieval-Augmented Generation", "retrieval augmented generation": "Retrieval-Augmented Generation", "rag": "RAG",
         "agent erp": "ERP AI Agents", "agent hr": "HR AI Agents", "microsoft dynamics": "Microsoft Dynamics 365", "ai agents": "AI Agents", "agentic ai": "Agentic AI",
         "large language models": "Large Language Models (LLM)", "llm": "Large Language Models (LLM)", "langgraph": "LangGraph", "langchain": "LangChain", "openai": "OpenAI"}
NOT_SKILLS = stack.SATELLITES | {"coding", "consulting", "training", "functional consulting", "functional", "domain", "remote", "experience", "profile", "profiles"}


def pretty(name: str) -> str:
    """Display form of a skill: 'retrievalaugmented generation' -> 'Retrieval-Augmented Generation', 'agent erp' -> 'ERP AI Agents'; mixed-case input is kept."""
    n = name.strip()
    if n.lower() in _NICE:
        return _NICE[n.lower()]
    if n != n.lower() and n != n.title():  # deliberately mixed case ('LangChain', 'REST APIs') is kept as written
        return n
    words = n.lower().split()
    return " ".join(_ACR.get(w) or _BRANDS.get(w) or (w if i and w in _SMALL else w.capitalize()) for i, w in enumerate(words))


_CATS = [  # (key, label for a new line, regex a skill matches, regex an EXISTING Skills line label matches) - first match wins
    ("ml", "AI Profile", r"\b(machine learning|scikit|pytorch|tensorflow|keras|hugging|mlops|model|classification|regression|recommendation|anomaly|predictive|nlp|natural language|semantic kernel|computer vision|deep learning|data science|feature|training)", r"machine|ml|data science"),
    ("ai", "AI Profile", r"\b(ai|llms?|language model|agent|agentic|rag|retrieval|langgraph|langchain|prompt|embedding|genai|generative|machine learning|ml|nlp|transformer|copilot|mcp)", r"Bai|llm|machine"),
    ("third", "Third-Party Integration", r"\b(openai|payment|gateway|stripe|razorpay|paypal|twilio|sendgrid|webhook|oauth|sso|integration)", r"integration|third"),
    ("enterprise", "Enterprise Platforms", r"\b(dynamics|salesforce|sap|crm|erp|servicenow|power platform|sharepoint|workday)", r"enterprise|platform"),
    ("db", "Databases", r"\b(sql|postgres|postgresql|mysql|mongo|mongodb|redis|database|databases|query|orm|vector|milvus|qdrant|pinecone|migrations|alembic|sqlalchemy|connection pooling)", r"database|orm|data"),
    ("cloud", "Cloud & DevOps", r"\b(aws|azure|gcp|docker|kubernetes|terraform|ci/cd|jenkins|github actions)", r"cloud|devops|deploy"),
    ("front", "Frontend", r"\b(react|angular|vue|next|tailwind|css|html|redux|typescript|javascript)", r"front|ui"),
    ("lang", "Languages & Frameworks", r"\b(c#|c\+\+|java|go|golang|ruby|rust|kotlin|swift|php|scala|entity framework|ef core|asp|dotnet|oop|object.?oriented)", r"language|framework"),
    ("back", "Backend", r"\b(python|fastapi|django|flask|pydantic|httpx|asyncio|pytest|celery|uvicorn|rest|openapi|rate limiting|node|express|spring|java|net|graphql|grpc|microservices|api|apis)", r"back|server"),
]
_CATS = [(k, lab, re.compile(p.replace("B", chr(92) + "b", 1), re.I), re.compile(q, re.I)) for k, lab, p, q in _CATS]
_CAT_ORDER = [k for k, *_ in _CATS]


def skill_topic(name: str) -> str:
    """The category a skill belongs to ('ai', 'db', 'back', ...), or 'other'."""
    return next((k for k, _lab, pat, _ex in _CATS if pat.search(name)), "core")


_BAD_LABEL = re.compile(r"(?i)other|additional|misc|general|confirmed|extra|various")


def _norm_label(x: str) -> str:
    return re.sub(r"[^a-z]", "", x.lower().replace("and", "").replace("&", ""))


def _clean_label(x) -> str | None:
    x = str(x or "").strip().strip(":")
    return x if x and len(x.split()) <= 4 and len(x) <= 40 and not _BAD_LABEL.search(x) else None


def _add_confirmed(sections: dict, roles: list[dict], confirmed, groups: dict | None = None) -> None:
    """Skills the CANDIDATE confirmed (user-provided facts), filed under the right Skills field: the model's own 'skill_groups' label (checked: short, never
    'Other/Additional'), else a code category. A matching existing line is extended (Python -> 'Backend: ...'); otherwise a new, correctly named line is added."""
    names = [pretty(n) for n in confirmed_names(confirmed)]
    if not names:
        return
    lines = (sections.get("skills") or "").splitlines()
    have = {x.strip().lower() for x in re.split(r"[," + chr(10) + ":]", sections.get("skills") or "")}
    given = {str(k).strip().lower(): v for k, v in (groups or {}).items()} if isinstance(groups, dict) else {}
    fresh: dict[str, list[str]] = {}
    for raw, n in zip(confirmed_names(confirmed), names, strict=False):
        if n.lower() in have:
            continue
        have.add(n.lower())
        key = skill_topic(n)
        label = _clean_label(given.get(raw.lower()) or given.get(n.lower())) or next((lab for k, lab, *_ in _CATS if k == key), "Core Competencies")
        at = next((i for i, ln in enumerate(lines) if ":" in ln and _norm_label(ln.split(":", 1)[0]) == _norm_label(label)), None)
        if at is None and not _clean_label(given.get(raw.lower())):  # no model label: fall back to the code category's existing line
            at = next((i for i, ln in enumerate(lines) if ":" in ln and any(k == key and ex.search(ln.split(":", 1)[0]) for k, _l, _p, ex in _CATS)), None)
        if at is not None:
            lines[at] = stack.swap_in(lines[at].rstrip().rstrip(","), n)  # same-family technology (Node.js -> Python) is replaced, not piled on
        else:
            fresh.setdefault(label, []).append(n)
    for label, items in fresh.items():
        lines.append(f"{label}: {', '.join(items)}")
    sections["skills"] = chr(10).join(lines)
    for c in confirmed or []:
        name = pretty(bare_skill(c.get("skill", "")))
        for idx in c.get("roles") or []:
            if not name or not isinstance(idx, int) or not 0 <= idx < len(roles):
                continue
            lines = roles[idx]["text"].splitlines()
            at = next((i for i, ln in enumerate(lines) if matching.TECH_LINE.match(ln)), None)
            if at is None:
                roles[idx]["text"] = "\n".join([f"Technologies: {name}", *lines])
            elif name.lower() not in lines[at].lower():
                lines[at] = f"{lines[at].rstrip()}, {name}"
                roles[idx]["text"] = "\n".join(lines)


def _headline_ok(src: dict, h, extra: set[str] | None = None) -> bool:
    """A tailored headline must be short, number-free and mention only technologies the resume has."""
    if not isinstance(h, str) or not h.strip() or "|" in h or len(h.split()) > 8 or re.search(r"\d", h):
        return False
    src_skills = set(find_skills((src.get("text") or "\n".join(src["sections"].values())))) | (extra or set())
    return all(sk in src_skills for sk in find_skills(h))


def assemble(src: dict, out: dict, options: dict, jd: dict | None = None, confirmed=None) -> dict:
    """Merge LLM output into the source structure. Identity fields and untouched sections always come from the source.
    Skills and technology lines are NEVER written by the model: they are the source's own items, re-ordered by JD relevance in code."""
    sections = dict(src["sections"])
    roles = [dict(r) for r in src["roles"]]
    want = matching.want_terms(jd) if jd else set()
    if options.get("improve_summary", True) and isinstance(out.get("summary"), str) and out["summary"].strip():
        sections["summary"] = "\n".join(ln.strip() for ln in out["summary"].splitlines() if ln.strip())
    headline = src["headline"]
    extra = {n.lower() for n in confirmed_names(confirmed)} | set(find_skills(" ".join(confirmed_names(confirmed))))
    if options.get("improve_summary", True):
        jd_sk = [*(jd or {}).get("required_skills", []), *(jd or {}).get("preferred_skills", [])]
        role = stack.role_title(jd_sk, (jd or {}).get("title", ""))
        if role:  # "<Role> | <the resume's own years part> | <main JD stack the resume really has>"
            rest = headline.split("|", 1)[1].strip() if "|" in headline else ""
            tail = stack.stack_tail(jd_sk, set(find_skills(src.get("text") or chr(10).join(src["sections"].values()))) | {n.lower() for n in confirmed_names(confirmed)})
            headline = " | ".join(x for x in (role, rest, "" if tail.lower() in rest.lower() else tail) if x)
        elif _headline_ok(src, out.get("headline"), extra):
            rest = headline.split("|", 1)[1].strip() if "|" in headline else ""
            headline = f"{out['headline'].strip()} | {rest}" if rest else out["headline"].strip()
    if options.get("enhance_experience", True) and isinstance(out.get("roles"), list) and len(out["roles"]) == len(roles):
        for r, o in zip(roles, out["roles"], strict=False):
            b = [str(x).strip() for x in (o.get("bullets") or []) if str(x).strip()] if isinstance(o, dict) else []
            if b:
                tech = [ln for ln in r["text"].splitlines() if matching.TECH_LINE.match(ln)]  # the project's real technologies, kept verbatim
                r["text"] = "\n".join([*tech, *b])
    if options.get("enhance_experience", True) and isinstance(out.get("projects"), list) and out["projects"] and sections.get("projects"):
        sections["projects"] = "\n".join(str(x).strip() for x in out["projects"] if str(x).strip())
    _add_confirmed(sections, roles, confirmed, out.get("skill_groups"))
    if options.get("optimize_skills", True) and want:
        if sections.get("skills"):
            sections["skills"] = matching.sort_text_lines(sections["skills"], want)
        for r in roles:  # in each project the technologies the JD asks for come first (same technologies, nothing swapped)
            r["text"] = "\n".join(matching.sort_items(ln, want) if matching.TECH_LINE.match(ln) else ln for ln in r["text"].splitlines())
    highlight = sorted({*confirmed_names(confirmed), *(t for t in want if isinstance(t, str) and t.lower() in {s.lower() for s in find_skills(src.get("text") or "")} | extra)}, key=str.lower)
    return {"name": src["name"], "headline": headline, "email": src["email"], "sections": sections, "roles": roles, "highlight": highlight}


_NUM = re.compile(r"\d+(?:[.,]\d+)?\s?%?")


def validation_agent(src: dict, out: dict, options: dict, confirmed=None) -> list[str]:
    """Deterministic checks. Returns a list of problems; empty means the draft is factually supported and complete."""
    issues: list[str] = []
    if not isinstance(out.get("roles"), list) or (src["roles"] and options.get("enhance_experience", True) and len(out["roles"]) != len(src["roles"])):
        issues.append(f"'roles' must contain exactly {len(src['roles'])} entries in the source order")
    if options.get("improve_summary", True) and isinstance(out.get("summary"), str):
        src_p, new_p = _paragraphs(src["sections"].get("summary", "")), _paragraphs(out["summary"])
        if src_p and (len(new_p) < len(src_p) or len(" ".join(new_p)) < 0.85 * len(" ".join(src_p))):
            issues.append(f"The summary must keep all {len(src_p)} paragraphs and not be shortened ({len(' '.join(new_p))} characters vs {len(' '.join(src_p))} in the source)")
    if options.get("enhance_experience", True) and isinstance(out.get("roles"), list) and len(out["roles"]) == len(src["roles"]):
        for n, (r, o) in enumerate(zip(src["roles"], out["roles"], strict=False), 1):
            lines = _non_tech_lines(r["text"])
            b = [str(x).strip() for x in (o.get("bullets") or []) if str(x).strip()] if isinstance(o, dict) else []
            if lines and (len(b) < len(lines) or sum(map(len, b)) < 0.8 * sum(map(len, lines))):
                issues.append(f"Role {n} ({r['title'][:40]}): return one bullet for each of the {len(lines)} source lines and keep all details (you returned {len(b)}); nothing may be removed")
    cn = [n.lower() for n in confirmed_names(confirmed)]
    if cn and options.get("improve_summary", True) and not any(n in str(out.get("summary", "")).lower() or n in str(out.get("headline", "")).lower() for n in cn):
        issues.append("AI-focused rewrite: the headline/summary must use the candidate-confirmed skills (" + ", ".join(cn[:6]) + ") and open with the JD's role")
    new = assemble(src, out, options, None, confirmed)
    src_text = (src.get("text") or "\n".join(src["sections"].values())).lower()
    src_skills = set(find_skills(src_text)) | {n.lower() for n in confirmed_names(confirmed)} | set(find_skills(" ".join(confirmed_names(confirmed))))  # confirmed = user-provided facts
    new_text = "\n".join([new["headline"], new["sections"].get("summary", ""), new["sections"].get("skills", ""), new["sections"].get("projects", ""), *[r["text"] for r in new["roles"]]])
    for sk in find_skills(new_text):
        if sk not in src_skills:
            issues.append(f"Unsupported skill/tool '{sk}' is not in the source resume")
    src_nums = {re.sub(r"\s", "", n).replace(",", ".") for n in _NUM.findall(src_text + " " + " ".join(confirmed_names(confirmed)))}
    new_text = re.sub(r"(?m)^\s*\d{1,2}[.)]\s+", "", new_text)  # list numbering ("2. Topic") is structure, not a claimed figure
    for n in _NUM.findall(new_text):
        if re.sub(r"\s", "", n).replace(",", ".") not in src_nums:
            issues.append(f"Figure '{n.strip()}' does not appear in the source resume - do not write numbers, versions, years or list numbers that are not in the source")
    if not new["name"]:
        issues.append("Candidate name is missing")
    if not (new["sections"].get("skills") or new["roles"]):
        issues.append("Resume has neither skills nor experience")
    return list(dict.fromkeys(issues))


def render_integrity(content: dict, template: Any) -> tuple[dict[str, bytes], list[str]]:
    docx_b, pdf_b = render.to_docx(content, template, banner=None), render.to_pdf(content, template, banner=None)
    issues: list[str] = []
    try:
        import docx
        from pypdf import PdfReader

        d = docx.Document(io.BytesIO(docx_b))
        if not any(p.text.strip() for p in d.paragraphs):
            issues.append("DOCX is empty")
        rd = PdfReader(io.BytesIO(pdf_b))
        if len(rd.pages) == 0 or not (rd.pages[0].extract_text() or "").strip():
            issues.append("PDF has no readable text")
        limit = 12 if isinstance(template, dict) and template.get("profile") else 3  # a branded template may put each topic on its own page
        if len(rd.pages) > limit:
            issues.append(f"Resume overflows to {len(rd.pages)} pages (max {limit})")
        if content["name"].split()[0].lower() not in (rd.pages[0].extract_text() or "").lower():
            issues.append("PDF header is clipped or missing the candidate name")
    except Exception as e:  # noqa: BLE001
        issues.append(f"Generated files failed integrity check: {e.__class__.__name__}")
    return {"docx": docx_b, "pdf": pdf_b}, issues


# ------------------------------------------------------------------------- graph
def build_graph():
    async def enhance_node(st: State) -> dict:
        r = await enhancement_agent(st)
        return {**r, "trace": [*st.get("trace", []), {"step": "enhance", "attempt": r["attempt"]}]}

    async def validate_node(st: State) -> dict:
        if st.get("issues") and not st.get("draft"):  # unparsable output
            return {"trace": [*st.get("trace", []), {"step": "validate", "ok": False, "issues": st["issues"]}]}
        issues = validation_agent(st["source"], st["draft"], st["options"], st.get("confirmed"))
        return {"issues": issues, "trace": [*st.get("trace", []), {"step": "validate", "ok": not issues, "issues": issues}]}

    async def render_node(st: State) -> dict:
        content = assemble(st["source"], st["draft"], st["options"], st["jd"], st.get("confirmed"))
        files, issues = await asyncio.to_thread(render_integrity, content, st["template"])
        tr = [*st.get("trace", []), {"step": "render", "ok": not issues, "issues": issues}]
        return {"draft": content, "files": files, "issues": issues, "trace": tr, "error": "; ".join(issues) or None}

    def after_validate(st: State) -> str:
        if not st.get("issues"):
            return "render"
        return "enhance" if st.get("attempt", 0) < MAX_ATTEMPTS else "fail"

    async def fail_node(st: State) -> dict:
        return {"error": "Validation failed after retries: " + "; ".join(st.get("issues", [])[:5])}

    g = StateGraph(State)
    g.add_node("enhance", enhance_node)
    g.add_node("validate", validate_node)
    g.add_node("render", render_node)
    g.add_node("fail", fail_node)
    g.add_edge(START, "enhance")
    g.add_edge("enhance", "validate")
    g.add_conditional_edges("validate", after_validate, {"render": "render", "enhance": "enhance", "fail": "fail"})
    g.add_edge("render", END)
    g.add_edge("fail", END)
    return g.compile()


_graph = None


async def run_enhancement(state: State) -> State:
    global _graph
    _graph = _graph or build_graph()
    return await _graph.ainvoke({**state, "attempt": 0, "issues": [], "trace": []})
