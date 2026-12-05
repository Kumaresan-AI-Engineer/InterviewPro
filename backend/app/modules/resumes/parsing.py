"""Resume / JD file validation + text extraction + section-aware parsing (deterministic)."""

from __future__ import annotations

import io
import re
from dataclasses import dataclass, field
from datetime import date

from fastapi import HTTPException

from .skills import find_skills

MAX_BYTES = 10 * 1024 * 1024
PARSER_VERSION = 3  # bump when the section/role parser improves; older resumes are re-parsed from their stored text on use
HEADINGS = {
    "summary": ["summary", "professional summary", "profile", "objective", "career objective", "about me"],
    "responsibilities": ["responsibilities", "key responsibilities", "roles and responsibilities", "roles & responsibilities"],
    "skills": ["skills", "technical skills", "key skills", "core competencies", "technologies"],
    "experience": ["experience", "work experience", "professional experience", "employment history", "employment", "work history"],
    "projects": ["projects", "personal projects", "key projects", "academic projects"],
    "education": ["education", "academic background", "qualifications", "academics"],
    "certifications": ["certifications", "certificates", "licenses", "courses"],
}
_HEAD_LOOKUP = {h: sec for sec, hs in HEADINGS.items() for h in hs}
_MON = r"(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+"
_DATE = re.compile(rf"(?:{_MON})?(?:19|20)\d{{2}}\s*(?:-|–|—|to)\s*(?:(?:{_MON})?(?:19|20)\d{{2}}|present|current|now)", re.I)
_EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")


@dataclass
class Parsed:
    text: str
    name: str = ""
    email: str | None = None
    headline: str = ""
    years: float = 0.0
    sections: dict[str, str] = field(default_factory=dict)
    skills: list[str] = field(default_factory=list)
    roles: list[dict] = field(default_factory=list)  # {title, company, dates, text}


def validate_upload(filename: str, data: bytes, allowed: tuple[str, ...]) -> str:
    ext = (filename.rsplit(".", 1)[-1] if "." in filename else "").lower()
    if ext not in allowed:
        raise HTTPException(415, f"Unsupported file type. Allowed: {', '.join(allowed)}")
    if not data:
        raise HTTPException(400, "Empty file")
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "File too large (max 10 MB)")
    magic_ok = {"pdf": data[:5] == b"%PDF-", "docx": data[:2] == b"PK", "txt": b"\x00" not in data[:2048], "html": b"\x00" not in data[:2048]}
    if not magic_ok.get(ext, False):
        raise HTTPException(400, f"File content does not look like a valid .{ext}")
    return ext


def extract_text(ext: str, data: bytes) -> str:
    try:
        if ext == "pdf":
            from pypdf import PdfReader

            return "\n".join((p.extract_text() or "") for p in PdfReader(io.BytesIO(data)).pages)
        if ext == "docx":
            import docx

            d = docx.Document(io.BytesIO(data))
            parts = [p.text for p in d.paragraphs]
            for t in d.tables:
                parts += [" | ".join(c.text for c in r.cells) for r in t.rows]
            return "\n".join(parts)
        return data.decode("utf-8", errors="ignore")
    except Exception as e:  # noqa: BLE001
        raise HTTPException(422, f"Could not read the file: {e.__class__.__name__}") from e


def _heading_of(line: str) -> str | None:
    key = re.sub(r"[^a-z ]", "", line.lower()).strip()
    if len(line) >= 40:
        return None
    if key in _HEAD_LOOKUP:
        return _HEAD_LOOKUP[key]
    if key.endswith("professional experience") or key in ("recent experience", "recent work experience", "relevant experience"):
        return "experience"  # e.g. "RECENT PROFESSIONAL EXPERIENCE:"
    return None


def split_sections(text: str) -> tuple[list[str], dict[str, list[str]]]:
    head: list[str] = []
    secs: dict[str, list[str]] = {}
    cur: str | None = None
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        h = _heading_of(line)
        if h == "responsibilities" and (cur in ("experience", "projects") or "responsibilities" in secs):
            h = None  # a per-project "Responsibilities:" label inside Work Experience is content, not a new top-level section
        if h:
            cur = h
            secs.setdefault(cur, [])
        elif cur:
            secs[cur].append(line)
        else:
            head.append(line)
    return head, secs


def years_from(text: str) -> float:
    explicit = max((float(x) for x in re.findall(r"(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years|yrs)", text, re.I)), default=0.0)
    if explicit:
        return min(explicit, 45.0)
    total, cur = 0.0, date.today().year
    for mt in _DATE.finditer(text):
        yrs = [int(y) for y in re.findall(r"(?:19|20)\d{2}", mt.group(0))]
        end = cur if re.search(r"present|current|now", mt.group(0), re.I) or len(yrs) < 2 else yrs[1]
        total += max(0, end - yrs[0])
    return min(total, 45.0)


def split_roles(lines: list[str]) -> list[dict]:
    """One role = a header line (with a date range) plus the bullets that follow, until the next header."""
    roles: list[dict] = []
    for ln in lines:
        pj = re.match(r"(?i)project(?:\s+name)?\s*[:\-]\s*(.+)", ln)
        if pj and len(ln) < 140:  # "Project Name: X" starts its own block, like a dated role does
            roles.append({"title": pj.group(1).strip(), "company": "", "dates": "", "lines": []})
            continue
        m = _DATE.search(ln)
        if m and len(ln) < 140:
            title = _DATE.sub("", ln).strip(" -–—|,()")
            parts = [p.strip() for p in re.split(r"\s+(?:at|@|\||-|–|—)\s+|,", title, maxsplit=1) if p.strip()]
            roles.append({"title": parts[0] if parts else title, "company": parts[1] if len(parts) > 1 else "", "dates": m.group(0), "lines": []})
        elif roles:
            roles[-1]["lines"].append(ln)
        else:
            roles.append({"title": "", "company": "", "dates": "", "lines": [ln]})
    return [{"title": r["title"], "company": r["company"], "dates": r["dates"], "text": "\n".join(r["lines"]).strip() or r["title"]} for r in roles]


def parse_resume(text: str) -> Parsed:
    head, secs = split_sections(text)
    # "Project Name: X" blocks that sit under a Responsibilities heading are projects, not general responsibilities
    proj_lines: list[str] = []
    resp = secs.get("responsibilities", [])
    first = next((i for i, ln in enumerate(resp) if re.match(r"(?i)project\s+name\s*[:\-]", ln)), None)
    if first is not None:
        proj_lines, secs["responsibilities"] = resp[first:], resp[:first]
    sections = {k: "\n".join(v).strip() for k, v in secs.items() if v}
    name = next((ln for ln in head if 2 <= len(ln.split()) <= 5 and not _EMAIL.search(ln) and re.fullmatch(r"[A-Za-z .'-]+", ln)), head[0] if head else "")
    m = _EMAIL.search(text)
    headline = next((ln for ln in head if ln != name and not _EMAIL.search(ln) and len(ln) < 80 and not re.search(r"\d{5,}", ln)), "")
    return Parsed(
        text=text,
        name=name.strip().title() if name.isupper() else name.strip(),
        email=m.group(0) if m else None,
        headline=headline,
        years=years_from(text),
        sections=sections,
        skills=find_skills(sections.get("skills", "") + "\n" + text),
        roles=split_roles(proj_lines) + split_roles(secs.get("experience", [])),
    )


def current(resume: dict) -> dict:
    """The resume with sections/roles/skills from the CURRENT parser (in memory only; the stored record and its file are untouched)."""
    if resume.get("parser_v") == PARSER_VERSION:
        return resume
    p = parse_resume(resume["text"])
    return {**resume, "sections": p.sections, "roles": p.roles, "skills": p.skills, "years": round(p.years, 1), "parser_v": PARSER_VERSION}
