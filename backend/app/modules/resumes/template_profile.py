"""Uploaded DOCX template -> layout profile + a DOCX/HTML builder that reproduces it.

A custom DOCX template is a real, branded document (letterhead image in the header, its own fonts, heading colours, justified body, numbered bullets,
asymmetric margins). Instead of guessing a few numbers from it, we:

* DOCX output: open the template file itself, drop its body, and fill it with clones of its own paragraphs (title / headline / heading / body / role / bullet),
  so styles, numbering, header image, page size and margins are the template's - not re-created.
* PDF output: the same profile drives the HTML/CSS (fonts, colours, margins, justification, letterhead image repeated on every page) rendered by Playwright.

Only text is replaced. Content still comes from verified resume data.
"""

from __future__ import annotations

import base64
import copy
import io
import re
import zipfile
from functools import lru_cache

import docx
from docx.oxml.ns import qn

EMU_IN = 914400
SECTION_KEYS = {"summary": "summary", "responsibilit": "responsibilities", "skill": "skills", "experience": "experience", "project": "projects", "education": "education", "certif": "certifications"}
_ACCENT = "1e293b"


def _twip_in(v) -> float:
    return round(int(v) / 1440, 3) if v is not None else 0.0


def _first_text_run(p):
    return next((r for r in p.runs if r.text.strip()), p.runs[0] if p.runs else None)


def _run_color(run) -> str | None:
    try:
        return str(run.font.color.rgb).lower() if run is not None and run.font.color and run.font.color.type else None
    except Exception:  # noqa: BLE001
        return None


def _doc_defaults(d) -> tuple[str, float]:
    el = d.styles.element
    fonts = el.find(".//" + qn("w:docDefaults") + "//" + qn("w:rFonts"))
    sz = el.find(".//" + qn("w:docDefaults") + "//" + qn("w:sz"))
    font = (fonts.get(qn("w:ascii")) if fonts is not None else None) or "Calibri"
    size = int(sz.get(qn("w:val"))) / 2 if sz is not None else 11.0
    return font, size


def _style_font(d, name: str):
    try:
        st = d.styles[name]
    except KeyError:
        return None, None
    return st.font.name, (st.font.size.pt if st.font.size else None)


def _is_bullet(p) -> bool:
    return p._p.pPr is not None and p._p.pPr.numPr is not None and len(p.text.strip()) > 15


def find_prototypes(d) -> dict:
    """Pick one representative paragraph per role from the template."""
    P = [p for p in d.paragraphs]
    proto: dict = {}
    for p in P:
        sn = p.style.name if p.style is not None else ""
        t = p.text.strip()
        if not t:
            continue
        if "title" not in proto and sn == "Title":
            proto["title"] = p
        elif "heading" not in proto and sn.startswith("Heading 1"):
            proto["heading"] = p
        elif "bullet" not in proto and _is_bullet(p):
            proto["bullet"] = p
        elif "body" not in proto and p.alignment == 3 and len(t) > 40:
            proto["body"] = p
    if "title" not in proto:  # first non-empty paragraph is the name block
        proto["title"] = next((p for p in P if p.text.strip()), None)
    ti = P.index(proto["title"]) if proto.get("title") is not None and proto["title"] in P else -1
    if ti >= 0:
        proto["headline"] = next((p for p in P[ti + 1 : ti + 4] if p.text.strip() and not p.style.name.startswith("Heading")), None)
    for p in P:  # role line: a Normal paragraph that starts with a bold run (e.g. "Project Name: X")
        r = p.runs[0] if p.runs else None
        if r is not None and r.bold and p.text.strip() and not p.style.name.startswith(("Heading", "Title")) and not _is_bullet(p) and p.alignment != 3:
            proto["role"] = p
            break
    return {k: v for k, v in proto.items() if v is not None}


def header_image(data: bytes) -> tuple[bytes, str, dict] | None:
    """(image bytes, mime, {w_in, h_in, y_in}) of the first picture in the default header, if any."""
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        names = z.namelist()
        hdr = next((n for n in names if re.fullmatch(r"word/header\d*\.xml", n)), None)
        if not hdr:
            return None
        xml = z.read(hdr).decode("utf-8").lstrip("﻿")
        rels = z.read(hdr.replace("word/", "word/_rels/") + ".rels").decode("utf-8") if hdr.replace("word/", "word/_rels/") + ".rels" in names else ""
        emb = re.search(r'r:embed="([^"]+)"', xml)
        if not emb:
            return None
        tgt = re.search(rf'Id="{re.escape(emb.group(1))}"[^>]*Target="([^"]+)"|Target="([^"]+)"[^>]*Id="{re.escape(emb.group(1))}"', rels)
        target = (tgt.group(1) or tgt.group(2)) if tgt else None
        if not target or "word/" + target not in names:
            return None
        ext = re.search(r'<wp:extent cx="(\d+)" cy="(\d+)"', xml)
        off = re.search(r"<wp:positionV[^>]*>\s*<wp:posOffset>(-?\d+)</wp:posOffset>", xml)
        mime = "image/png" if target.lower().endswith("png") else "image/jpeg"
        box = {"w_in": round(int(ext.group(1)) / EMU_IN, 3) if ext else 8.5, "h_in": round(int(ext.group(2)) / EMU_IN, 3) if ext else 1.5,
               "y_in": round(int(off.group(1)) / EMU_IN, 3) if off else 0.0}
        return z.read("word/" + target), mime, box


@lru_cache(maxsize=32)
def extract_profile(data: bytes) -> dict:
    """JSON-safe layout profile of a DOCX template."""
    d = docx.Document(io.BytesIO(data))
    sec = d.sections[0]
    dfont, dsize = _doc_defaults(d)
    pr = find_prototypes(d)

    def font_of(p, style_name: str) -> tuple[str, float]:
        r = _first_text_run(p) if p is not None else None
        f = (r.font.name if r is not None else None) or _style_font(d, style_name)[0] or dfont
        s = (r.font.size.pt if r is not None and r.font.size else None) or _style_font(d, style_name)[1] or dsize
        return f, float(s)

    title, headline, heading, body = pr.get("title"), pr.get("headline"), pr.get("heading"), pr.get("body")
    tf, ts = font_of(title, "Title")
    hf, hs = font_of(heading, "Heading 1")
    bf, bs = font_of(body, "Normal")
    ind = title.paragraph_format.left_indent if title is not None else None
    hl_text = headline.text if headline is not None else ""
    img = header_image(data)
    return {
        "page": {"w_in": round(sec.page_width.inches, 3), "h_in": round(sec.page_height.inches, 3)},
        "margins_in": {"top": round(sec.top_margin.inches, 3), "right": round(sec.right_margin.inches, 3), "bottom": round(sec.bottom_margin.inches, 3), "left": round(sec.left_margin.inches, 3)},
        "body": {"font": bf, "size": bs, "justify": body is not None},
        "title": {"font": tf, "size": ts, "color": _run_color(_first_text_run(title)) if title is not None else None, "bold": True, "indent_in": round(ind / EMU_IN, 3) if ind else 0.0},
        "headline": {"size": font_of(headline, "Normal")[1] if headline is not None else bs, "lead_spaces": len(hl_text) - len(hl_text.lstrip())},
        "heading": {"font": hf, "size": hs, "color": _run_color(_first_text_run(heading)) if heading is not None else None},
        "labels": _labels(d),
        "breaks": _breaks(d),
        "header_image": img[2] if img else None,
        "prototypes": sorted(pr),
    }


def _is_role_line(p) -> bool:
    r = p.runs[0] if p.runs else None
    return bool(r is not None and r.bold and p.text.strip() and not p.style.name.startswith(("Heading", "Title")) and not _is_bullet(p) and p.alignment != 3)


def _breaks(d) -> dict:
    """Where the template starts a new page: before which section headings, and between role/project blocks.
    A paragraph that carries a section break (sectPr) or an explicit page break makes the next heading/role start a page."""
    before: dict[str, bool] = {}
    between_roles, roles_seen, pend = False, 0, False
    for p in d.paragraphs:
        x = p._p.xml
        own_break = "pageBreakBefore" in x
        txt = p.text.strip()
        if p.style is not None and p.style.name.startswith("Heading 1") and txt:
            low = txt.lower()
            sec = next((v for k, v in SECTION_KEYS.items() if k in low), None)
            if sec and sec not in before:
                before[sec] = pend or own_break
            pend = False
        elif _is_role_line(p):
            if roles_seen > 0 and (pend or own_break):
                between_roles = True
            roles_seen += 1
            pend = False
        if 'w:type="page"' in x or (p._p.pPr is not None and p._p.pPr.sectPr is not None):
            pend = True
    return {"before": before, "between_roles": between_roles}


def _labels(d) -> dict[str, str]:
    out: dict[str, str] = {}
    for p in d.paragraphs:
        if p.style is not None and p.style.name.startswith("Heading 1") and p.text.strip():
            low = p.text.lower()
            for k, sec in SECTION_KEYS.items():
                if k in low and sec not in out:
                    out[sec] = p.text.strip()
    return out


# --------------------------------------------------------------------------- DOCX from the template file
def _clear_runs(p_el):
    for ch in list(p_el):
        if ch.tag != qn("w:pPr"):
            p_el.remove(ch)


def _clone(proto, parts: list[tuple[str, object]], size_pt: float | None = None, bold: bool | None = None):
    """Deep-copy a template paragraph (keeps pPr: style, numbering, indent, spacing, justification) and replace its text.
    parts = [(text, run-to-copy-rPr-from)]."""
    el = copy.deepcopy(proto._p)
    _clear_runs(el)
    for text, src in parts:
        r = el.makeelement(qn("w:r"), {})
        if src is not None and src._r.rPr is not None:
            r.append(copy.deepcopy(src._r.rPr))
        t = r.makeelement(qn("w:t"), {})
        t.text = text
        t.set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
        r.append(t)
        el.append(r)
    return el


def build_docx(content: dict, data: bytes, banner: str | None) -> bytes:
    d = docx.Document(io.BytesIO(data))
    pr = find_prototypes(d)
    prof = extract_profile(data)
    body = d.element.body
    first = next(body.iter(qn("w:sectPr")))  # templates often end in a second, header-less section: keep the first one (header image, page size, margins)
    sect = copy.deepcopy(first)
    for ch in list(body):
        body.remove(ch)
    body.append(sect)

    def add(el):
        sect.addprevious(el)

    def plain(proto, text, after: int | None = None, new_page: bool = False):
        el = _clone(proto, [(text, _first_text_run(proto))])
        ppr = el.find(qn("w:pPr"))
        if ppr is None:
            ppr = el.makeelement(qn("w:pPr"), {})
            el.insert(0, ppr)
        if after is not None:
            sp = ppr.find(qn("w:spacing"))
            if sp is None:
                sp = ppr.makeelement(qn("w:spacing"), {})
                ppr.append(sp)
            sp.set(qn("w:after"), str(after))
        if new_page and ppr.find(qn("w:pageBreakBefore")) is None:
            ppr.insert(1 if ppr.find(qn("w:pStyle")) is not None else 0, ppr.makeelement(qn("w:pageBreakBefore"), {}))  # schema order: pStyle, keepNext, keepLines, pageBreakBefore
        return el

    if banner and "body" in pr:
        el = plain(pr["body"], banner)
        for rr in el.findall(qn("w:r")):
            rpr = rr.find(qn("w:rPr"))
            if rpr is None:
                rpr = rr.makeelement(qn("w:rPr"), {})
                rr.insert(0, rpr)
            for tag, val in (("w:b", None), ("w:color", "B45309"), ("w:sz", "18")):
                e = rpr.makeelement(qn(tag), {})
                if val:
                    e.set(qn("w:val"), val)
                rpr.append(e)
        add(el)
    if "title" in pr:
        add(plain(pr["title"], " " + content["name"]))
    else:
        p0 = d.add_paragraph()
        add(_clone(p0, [(content["name"], None)]))
        body.remove(p0._p) if p0._p.getparent() is body else None
    sub = " | ".join(x for x in (content["headline"], content["email"]) if x)
    if sub and "headline" in pr:
        p = pr["headline"]
        runs = [r for r in p.runs]
        lead = runs[0] if runs else None
        txt = next((r for r in runs if r.text.strip()), lead)
        add(_clone(p, [(" " * max(1, prof["headline"]["lead_spaces"]), lead), (sub, txt)]))

    from .render import BULLET_SECTIONS, ORDER, TITLES, _blocks

    brk = prof.get("breaks", {"before": {}, "between_roles": False})
    started = False  # nothing before the first section needs a page break (the title block sits on page 1)
    for sec in ORDER:
        blocks = _blocks(content, sec)
        if not blocks:
            continue
        label = prof["labels"].get(sec, TITLES[sec])
        if "heading" in pr:
            add(plain(pr["heading"], label, 80, new_page=started and brk["before"].get(sec, False)))
        started = True
        for bi, (title, text) in enumerate(blocks):
            if title and "role" in pr:
                add(plain(pr["role"], title, new_page=bi > 0 and brk["between_roles"]))
            lines = [ln.strip().lstrip("-•* ") for ln in (text or "").splitlines() if ln.strip()]
            for ln in lines:
                if sec in BULLET_SECTIONS and "bullet" in pr:
                    add(plain(pr["bullet"], ln, 60))
                elif "body" in pr:
                    add(plain(pr["body"], ln, 120))
    out = io.BytesIO()
    d.save(out)
    return out.getvalue()


# --------------------------------------------------------------------------- HTML/CSS that mirrors the profile (Playwright PDF)
def css_only(prof: dict) -> str:
    pg = prof["page"]
    tf, hf, bf = prof["title"], prof["heading"], prof["body"]
    acc = "#" + (tf.get("color") or hf.get("color") or _ACCENT)
    hacc = "#" + (hf.get("color") or tf.get("color") or _ACCENT)
    fam = lambda f: f"'{f}', Georgia, 'Times New Roman', serif"  # noqa: E731
    lead_in = min(prof["headline"]["lead_spaces"] * 0.22 * prof["headline"]["size"] / 72, 5.0)
    return (f"@page{{size:{pg['w_in']}in {pg['h_in']}in}}*{{box-sizing:border-box}}"
            f"body{{font-family:{fam(bf['font'])};font-size:{bf['size']}pt;line-height:1.38;color:#111;margin:0;{'text-align:justify;' if bf['justify'] else ''}}}"
            f"h1.name{{font-family:{fam(tf['font'])};font-size:{tf['size']}pt;color:{acc};margin:0 0 2pt {tf['indent_in']}in;text-align:left}}"
            f".sub{{margin:0 0 14pt {round(lead_in, 2)}in;font-size:{prof['headline']['size']}pt;text-align:left}}.banner{{color:#b45309;font-weight:700;font-size:9pt;margin-bottom:6pt;text-align:left}}"
            f"h2{{font-family:{fam(hf['font'])};font-size:{hf['size']}pt;font-weight:400;color:{hacc};margin:14pt 0 5pt;break-after:avoid;text-align:left}}"
            f".blk{{break-inside:avoid;margin-bottom:5pt}}.pb{{break-before:page}}.ttl{{font-weight:700;margin:6pt 0 2pt;text-align:left}}"
            f"ul{{margin:3pt 0 0 .25in;padding:0;list-style:disc}}li{{margin:0 0 4pt;padding-left:.1in;text-align:justify}}p{{margin:0 0 5pt}}")


def pdf_options(prof: dict, data: bytes) -> dict:
    """Playwright page.pdf() options: the template's page size and margins, plus its letterhead image as a header repeated on every page."""
    m, pg, hdr = prof["margins_in"], prof["page"], prof.get("header_image")
    top = max(m["top"], (hdr["y_in"] + hdr["h_in"] + 0.2) if hdr else m["top"])
    opts = {"width": f"{pg['w_in']}in", "height": f"{pg['h_in']}in", "prefer_css_page_size": False, "print_background": True,
            "margin": {"top": f"{top}in", "right": f"{m['right']}in", "bottom": f"{max(m['bottom'], 0.5)}in", "left": f"{m['left']}in"}}
    h = header_image(data) if hdr else None
    if h:  # Chromium offsets header content by ~0.21in; subtract it so the image lands exactly where the template places it
        tpl = (f"<div style='width:100%;margin:0;padding:0;font-size:1px'><img src='data:{h[1]};base64,{base64.b64encode(h[0]).decode()}' "
               f"style='display:block;width:{hdr['w_in']}in;height:{hdr['h_in']}in;margin:{round(hdr['y_in'] - 0.208, 3)}in 0 0 0'></div>")
        opts |= {"display_header_footer": True, "header_template": tpl, "footer_template": "<span></span>"}
    return opts


__all__ = ["extract_profile", "build_docx", "css_only", "pdf_options", "find_prototypes", "header_image"]
