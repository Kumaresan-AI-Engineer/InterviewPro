"""Core-stack helpers: keep only the MAIN technologies of a stack, name the resume by role, and swap (not pile up) same-family technologies.

Deterministic on purpose - no LLM call, so it adds no latency and cannot be prompt-injected.
"""

from __future__ import annotations

import re

# Supporting libraries / practices. They are not the stack itself ("FastAPI" is; Pydantic, SQLAlchemy, Alembic are not), so JD keyword lists drop them.
SATELLITES = {
    "pydantic", "sqlalchemy", "alembic", "pytest", "httpx", "asyncio", "uvicorn", "gunicorn", "unit testing", "jwt", "oauth", "websocket", "nginx", "git", "bash",
    "html", "css", "agile", "scrum", "jira", "numpy", "pandas", "redux", "tailwind css", "linux", "data structures", "algorithms", "system design", "rest", "microservices",
}

_BACK_LANG = ["python", "java", "node.js", "go", "c#", "php", "ruby", "rust", "kotlin", "scala"]
_BACK_FW = ["fastapi", "django", "flask", "spring boot", "express", "nestjs"]
_FRONT = ["react", "next.js", "angular", "vue", "typescript", "javascript"]
_AI = {"machine learning", "deep learning", "nlp", "llm", "rag", "langchain", "langgraph", "openai", "pytorch", "tensorflow", "scikit-learn", "spark"}
_GENAI = {"llm", "rag", "langchain", "langgraph", "openai"}
FAMILIES = [set(_BACK_LANG), set(_BACK_FW), {"react", "next.js", "angular", "vue"}, {"postgresql", "mysql", "mongodb", "sqlite", "dynamodb", "cassandra"}]


def core(skills: list[str]) -> list[str]:
    """The skills minus supporting libraries, order kept. If nothing would be left, the list is returned unchanged."""
    kept = [s for s in skills if s.strip().lower() not in SATELLITES]
    return kept or skills


_PHRASE = re.compile(r"^(llms?|gpt|openai|rag|genai|generative ai)\s+(agents?|pipelines?|workflows?|chatbots?)$")


def atomize(skills: list[str]) -> list[str]:
    """Split a phrase into the technologies it names, so the candidate confirms stack items, not wording: 'llm agents' -> 'llm', 'agents'. Order kept, duplicates dropped."""
    out: list[str] = []
    for sk in skills:
        m = _PHRASE.match(sk.strip().lower())
        out += [m.group(1), m.group(2) if m.group(2).endswith("s") else m.group(2) + "s"] if m else [sk]
    return list(dict.fromkeys(out))


def role_title(jd_skills: list[str], jd_title: str = "") -> str:
    """Backend Developer / Full Stack Developer / AI Engineer / GenAI Frontend Developer, decided from the JD."""
    s = {x.lower() for x in jd_skills} | set(re.findall(r"[a-z0-9.+#]+", jd_title.lower()))
    t = jd_title.lower()
    back = len(s & set(_BACK_LANG + _BACK_FW))
    front = len(s & set(_FRONT))
    ai = len(s & _AI)
    genai = len(s & _GENAI)
    if "full stack" in t or "fullstack" in t or (back and front >= 2 and not ai):
        return "Full Stack Developer"
    if genai and front >= 2 and back == 0:
        return "GenAI Frontend Developer"
    if ai >= 2 or "ai engineer" in t or "ml engineer" in t or "machine learning" in t:
        return "AI Engineer"
    if front >= 2 and back == 0:
        return "Frontend Developer"
    return "Backend Developer" if back or "backend" in t or "back end" in t else ""


def stack_tail(jd_skills: list[str], resume_skills: set[str], limit: int = 3) -> str:
    """The main JD technologies the resume really has, e.g. 'Python, FastAPI' (never a technology the resume lacks)."""
    from .enhance import pretty

    return ", ".join(pretty(s) for s in [x for x in core(jd_skills) if x in resume_skills][:limit])


def family(skill: str) -> set[str] | None:
    return next((f for f in FAMILIES if skill.strip().lower() in f), None)


def swap_in(line: str, skill: str) -> str:
    """Put a candidate-confirmed ``skill`` into a Skills line. A same-family technology already there (Node.js when the JD wants Python) is REPLACED, not added to."""
    label, _, body = line.partition(":")
    items = [x.strip() for x in body.split(",") if x.strip()]
    fam = family(skill)
    if skill.lower() in {i.lower() for i in items}:
        return line
    if fam:
        old = [i for i, x in enumerate(items) if x.lower().replace("nodejs", "node.js") in fam]
        if old:
            items[old[0]] = skill
            items = [x for i, x in enumerate(items) if i == old[0] or i not in old]
            return f"{label}: {', '.join(items)}"
    return f"{label}: {', '.join([*items, skill])}"
