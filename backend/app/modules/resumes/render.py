"""Deterministic resume rendering: structured content -> DOCX (python-docx) and PDF (HTML/CSS -> Playwright Chromium, fpdf2 fallback).

The layout lives entirely in ``TEMPLATES``; content comes from verified parsed data only (nothing is invented).
"""

from __future__ import annotations

import re

import io

TEMPLATES = {
    "modern": {"font": "Calibri", "pdf_font": "Helvetica", "size": 10.5, "head": 13, "margin_mm": 18, "accent": (79, 70, 229)},
    "professional": {"font": "Times New Roman", "pdf_font": "Times", "size": 11, "head": 12, "margin_mm": 20, "accent": (30, 41, 59)},
    "ats": {"font": "Arial", "pdf_font": "Helvetica", "size": 10, "head": 11, "margin_mm": 16, "accent": (0, 0, 0)},
}

def spec(template: str | dict | None) -> dict:
    """Built-in template name, or a stored custom template spec (font, size, head, margin_mm, accent, pdf_font, page)."""
    if isinstance(template, dict):
        return {**TEMPLATES["modern"], **template}
    return TEMPLATES.get(template or "modern", TEMPLATES["modern"])


ORDER = ["summary", "responsibilities", "skills", "education", "certifications", "experience", "projects"]  # projects (the project blocks) come last
TITLES = {"summary": "Summary", "responsibilities": "Responsibilities", "skills": "Skills", "experience": "Experience", "projects": "Projects", "education": "Education", "certifications": "Certifications"}
BANNER = "DRAFT - INSTANT VERSION"
BULLET_SECTIONS = ("responsibilities", "experience", "projects")


def content_from_resume(resume: dict) -> dict:
    secs = dict(resume.get("sections", {}))
    if resume.get("skills") and not secs.get("skills"):
        secs["skills"] = ", ".join(resume["skills"])
    return {"name": resume.get("candidate_name", ""), "headline": resume.get("headline", ""), "email": resume.get("email") or "", "sections": secs,
            "roles": resume.get("roles", [])}


def missing_for_instant(content: dict) -> list[str]:
    miss = []
    if not content["name"]:
        miss.append("candidate name")
    if not content["sections"].get("skills") and not content["roles"]:
        miss.append("skills or work experience")
    return miss


def _safe(s: str) -> str:
    return s.replace("•", "-").replace("–", "-").replace("—", "-").replace("’", "'").replace("“", '"').replace("”", '"').encode("latin-1", "replace").decode("latin-1")


def _blocks(content: dict, sec: str) -> list[tuple[str, str]]:
    """[(bold line, body)] for a section, grouping each role/project on its own."""
    if sec == "experience" and content["roles"]:
        return [(" - ".join(x for x in (r["title"], r["company"]) if x) + (f"  ({r['dates']})" if r["dates"] else ""), r["text"] if r["text"] != r["title"] else "") for r in content["roles"]]
    body = content["sections"].get(sec, "")
    return [("", body)] if body else []


def to_docx(content: dict, template: str | dict = "modern", banner: str | None = BANNER) -> bytes:
    import docx
    from docx.shared import Mm, Pt, RGBColor

    t = spec(template)
    if t.get("_docx"):  # uploaded DOCX template: build from the template file itself (header image, styles, numbering, margins)
        from . import template_profile

        return template_profile.build_docx(content, t["_docx"], banner)
    d = docx.Document()
    for s in d.sections:
        s.left_margin = s.right_margin = s.top_margin = s.bottom_margin = Mm(t["margin_mm"])
    st = d.styles["Normal"]
    st.font.name, st.font.size = t["font"], Pt(t["size"])
    if banner:
        p = d.add_paragraph()
        r = p.add_run(banner)
        r.bold, r.font.size, r.font.color.rgb = True, Pt(9), RGBColor(0xB4, 0x53, 0x09)
    h = d.add_paragraph()
    r = h.add_run(content["name"])
    r.bold, r.font.size = True, Pt(20)
    sub = " | ".join(x for x in (content["headline"], content["email"]) if x)
    if sub:
        d.add_paragraph(sub)
    for sec in ORDER:
        blocks = _blocks(content, sec)
        if not blocks:
            continue
        hp = d.add_paragraph()
        hr = hp.add_run(TITLES[sec].upper())
        hr.bold, hr.font.size, hr.font.color.rgb = True, Pt(t["head"]), RGBColor(*t["accent"])
        for title, body in blocks:
            if title:
                tp = d.add_paragraph()
                tp.paragraph_format.keep_with_next = True
                tp.add_run(title).bold = True
            for ln in (body or "").splitlines():
                if ln.strip():
                    d.add_paragraph(ln.strip().lstrip("-•* "), style="List Bullet" if sec in BULLET_SECTIONS else None)
    buf = io.BytesIO()
    d.save(buf)
    return buf.getvalue()


def to_pdf_fpdf(content: dict, template: str | dict = "modern", banner: str | None = BANNER) -> bytes:
    from fpdf import FPDF

    t = spec(template)
    pdf = FPDF(format=t.get("page", "A4"))
    pdf.set_margins(t["margin_mm"], t["margin_mm"], t["margin_mm"])
    pdf.set_auto_page_break(True, margin=t["margin_mm"])
    pdf.add_page()
    fam, w = t["pdf_font"], pdf.w - 2 * t["margin_mm"]
    if banner:
        pdf.set_font(fam, "B", 9)
        pdf.set_text_color(180, 83, 9)
        pdf.multi_cell(w, 5, _safe(banner), new_x="LMARGIN", new_y="NEXT")
    pdf.set_text_color(0, 0, 0)
    pdf.set_font(fam, "B", 20)
    pdf.multi_cell(w, 9, _safe(content["name"]), new_x="LMARGIN", new_y="NEXT")
    sub = " | ".join(x for x in (content["headline"], content["email"]) if x)
    if sub:
        pdf.set_font(fam, "", t["size"])
        pdf.multi_cell(w, 5, _safe(sub), new_x="LMARGIN", new_y="NEXT")
    for sec in ORDER:
        blocks = _blocks(content, sec)
        if not blocks:
            continue
        pdf.ln(3)
        pdf.set_font(fam, "B", t["head"])
        pdf.set_text_color(*t["accent"])
        pdf.multi_cell(w, 6, TITLES[sec].upper(), new_x="LMARGIN", new_y="NEXT")
        pdf.set_text_color(0, 0, 0)
        for title, body in blocks:
            if title:
                pdf.set_font(fam, "B", t["size"])
                pdf.multi_cell(w, 5.5, _safe(title), new_x="LMARGIN", new_y="NEXT")
            pdf.set_font(fam, "", t["size"])
            for ln in (body or "").splitlines():
                if ln.strip():
                    bullet = "- " if sec in BULLET_SECTIONS else ""
                    pdf.multi_cell(w, 5, _safe(bullet + ln.strip().lstrip("-•* ")), new_x="LMARGIN", new_y="NEXT")
    return bytes(pdf.output())


# ----------------------------------------------------------------------------- HTML/CSS -> PDF (Playwright)
_FALLBACK = {"Calibri": "Calibri, 'Segoe UI', Arial, sans-serif", "Times New Roman": "'Times New Roman', Times, serif", "Arial": "Arial, Helvetica, sans-serif"}


def to_html(content: dict, template: str | dict = "modern", banner: str | None = BANNER) -> str:
    """Deterministic layout: every margin, font, size, spacing and page-break rule comes from the template spec - never from the LLM."""
    import html as h

    t = spec(template)
    if t.get("_docx") and t.get("profile"):
        return _to_html_profile(content, t, banner)
    ac = "rgb(%d,%d,%d)" % tuple(t["accent"])
    fam = _FALLBACK.get(t["font"], f"'{t['font']}', Arial, sans-serif")
    css = (f"@page{{size:{t.get('page', 'A4')};margin:{t['margin_mm']}mm}}"
           f"*{{box-sizing:border-box}}body{{font-family:{fam};font-size:{t['size']}pt;line-height:1.35;color:#111;margin:0}}"
           f"h1{{font-size:20pt;margin:0 0 2pt}}.sub{{margin:0 0 6pt;color:#333}}.banner{{color:#b45309;font-weight:700;font-size:9pt;margin-bottom:6pt}}"
           f"h2{{font-size:{t['head']}pt;color:{ac};text-transform:uppercase;letter-spacing:.04em;border-bottom:1px solid {ac};padding-bottom:1pt;margin:12pt 0 4pt;break-after:avoid}}"
           f".blk{{break-inside:avoid;margin-bottom:5pt}}.ttl{{font-weight:700;margin:0}}ul{{margin:2pt 0 0 14pt;padding:0}}li{{margin:0 0 1.5pt}}p{{margin:0 0 3pt}}")
    out = [f"<!doctype html><html><head><meta charset='utf-8'><style>{css}</style></head><body>"]
    if banner:
        out.append(f"<div class='banner'>{h.escape(banner)}</div>")
    out.append(f"<h1>{h.escape(content['name'])}</h1>")
    sub = " | ".join(x for x in (content["headline"], content["email"]) if x)
    if sub:
        out.append(f"<p class='sub'>{h.escape(sub)}</p>")
    for sec in ORDER:
        blocks = _blocks(content, sec)
        if not blocks:
            continue
        out.append(f"<h2>{TITLES[sec]}</h2>")
        for title, body in blocks:
            lines = [ln.strip().lstrip("-•* ") for ln in (body or "").splitlines() if ln.strip()]
            inner = f"<p class='ttl'>{h.escape(title)}</p>" if title else ""
            if sec == "experience" and any(_LABEL.match(ln) for ln in lines):
                inner = _project_html(title, lines, content)
            elif sec in BULLET_SECTIONS:
                inner += "<ul>" + "".join(f"<li>{_em(x, content)}</li>" for x in lines) + "</ul>" if lines else ""
            else:
                inner += "".join(f"<p>{_em(x, content) if sec != 'skills' else h.escape(x)}</p>" for x in lines)
            out.append(f"<div class='blk'>{inner}</div>")
    out.append("</body></html>")
    return "".join(out)


_LABEL = re.compile(r"^(Technologies|Tech Stack|Team Size|Project Management Tool|Responsibilities|Description|Role)\s*:\s*(.*)$", re.I)
_META = {"technologies", "tech stack", "team size", "project management tool", "role"}


def _project_html(title: str, lines: list[str], content: dict) -> str:
    """A project laid out like a hand-written resume: Project Name, Technologies / Team Size / Tool, Responsibilities (bullets), Description (paragraph)."""
    import html as h

    if title and not re.match(r"(?i)(project|recent)", title):
        title = "Project Name: " + title
    out = [f"<p class='ttl'>{h.escape(title)}</p>"] if title else []
    mode, buf = "resp", []

    def flush() -> None:
        if buf:
            out.append("<ul>" + "".join(f"<li>{_em(x, content)}</li>" for x in buf) + "</ul>" if mode == "resp" else "".join(f"<p>{_em(x, content)}</p>" for x in buf))
            buf.clear()

    for ln in lines:
        m = _LABEL.match(ln)
        if m:
            flush()
            key, rest = m.group(1).lower(), m.group(2).strip()
            if key in _META:
                out.append(f"<p><b>{h.escape(m.group(1).title())}:</b> {h.escape(rest)}</p>")
            else:
                out.append(f"<p class='lbl'><b>{h.escape(m.group(1).title())}:</b></p>")
                mode = "resp" if key == "responsibilities" else "desc"
                if rest:
                    buf.append(rest)
        else:
            buf.append(ln)
    flush()
    return "".join(out)


def _em(text: str, content: dict) -> str:
    """HTML-escape a line and bold the JD keywords listed in content['highlight'] (whole-word, case-insensitive)."""
    import html as h
    import re

    out = h.escape(text)
    terms = sorted({t for t in content.get("highlight") or [] if isinstance(t, str) and len(t) > 1}, key=len, reverse=True)
    if not terms:
        return out
    pat = re.compile(r"(?<![\w])(" + "|".join(re.escape(h.escape(t)) for t in terms) + r")(?![\w])", re.I)
    return pat.sub(lambda m: f"<b>{m.group(1)}</b>", out)


_pw_pool = None
_pw_state: dict = {}


def _pw_worker(html: str, opts: dict | None = None) -> bytes:
    """Runs on the single dedicated Playwright thread (sync Playwright objects are thread-bound); the Chromium instance is reused."""
    if "browser" not in _pw_state:
        from playwright.sync_api import sync_playwright

        _pw_state["pw"] = sync_playwright().start()
        import os

        # Chromium refuses to start as root inside a container without --no-sandbox (the Docker image sets PLAYWRIGHT_NO_SANDBOX=1)
        _pw_state["browser"] = _pw_state["pw"].chromium.launch(args=["--no-sandbox"] if os.environ.get("PLAYWRIGHT_NO_SANDBOX") else [])
    page = _pw_state["browser"].new_page()
    try:
        page.set_content(html, wait_until="load")
        return page.pdf(**(opts or {"prefer_css_page_size": True, "print_background": True}))
    finally:
        page.close()


def to_pdf(content: dict, template: str | dict = "modern", banner: str | None = BANNER) -> bytes:
    """Playwright (HTML/CSS) by default; falls back to fpdf2 if Chromium is not installed or RESUME_PDF_ENGINE=fpdf."""
    global _pw_pool
    from ...core.config import get_settings

    if get_settings().resume_pdf_engine == "fpdf":
        return to_pdf_fpdf(content, template, banner)
    try:
        if _pw_pool is None:
            from concurrent.futures import ThreadPoolExecutor

            _pw_pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="playwright")
        t = spec(template)
        opts = None
        if t.get("_docx") and t.get("profile"):
            from . import template_profile

            opts = template_profile.pdf_options(t["profile"], t["_docx"])
        return _pw_pool.submit(_pw_worker, to_html(content, template, banner), opts).result(timeout=60)
    except Exception as e:  # noqa: BLE001 - e.g. browser not installed: the resume must still be producible
        import logging

        logging.getLogger("iip.render").warning("Playwright PDF unavailable (%s); using fpdf2 fallback", e.__class__.__name__)
        return to_pdf_fpdf(content, template, banner)


def _to_html_profile(content: dict, t: dict, banner: str | None) -> str:
    import html as h

    from . import template_profile as tp

    labels = t["profile"].get("labels", {})
    out = [f"<!doctype html><html><head><meta charset='utf-8'><style>{tp.css_only(t['profile'])}</style></head><body>"]
    if banner:
        out.append(f"<div class='banner'>{h.escape(banner)}</div>")
    out.append(f"<h1 class='name'>{h.escape(content['name'])}</h1>")
    sub = " | ".join(x for x in (content["headline"], content["email"]) if x)
    if sub:
        out.append(f"<p class='sub'>{h.escape(sub)}</p>")
    brk = t["profile"].get("breaks", {"before": {}, "between_roles": False})
    started = False
    for sec in ORDER:
        blocks = _blocks(content, sec)
        if not blocks:
            continue
        out.append(f"<h2{' class=pb' if started and brk['before'].get(sec) else ''}>{h.escape(labels.get(sec, TITLES[sec]))}</h2>")
        started = True
        for bi, (title, body) in enumerate(blocks):
            lines = [ln.strip().lstrip("-\u2022* ") for ln in (body or "").splitlines() if ln.strip()]
            inner = f"<p class='ttl'>{h.escape(title)}</p>" if title else ""
            if sec == "experience" and any(_LABEL.match(ln) for ln in lines):
                inner = _project_html(title, lines, content)
            elif sec in BULLET_SECTIONS:
                inner += "<ul>" + "".join(f"<li>{_em(x, content)}</li>" for x in lines) + "</ul>" if lines else ""
            else:
                inner += "".join(f"<p>{_em(x, content) if sec != 'skills' else h.escape(x)}</p>" for x in lines)
            cls = ("blk" if title else "") + (" pb" if title and bi > 0 and brk["between_roles"] else "")
            out.append(f"<div class='{cls.strip()}'>{inner}</div>")  # only role blocks are kept together; long text sections may flow across pages
    out.append("</body></html>")
    return "".join(out)
