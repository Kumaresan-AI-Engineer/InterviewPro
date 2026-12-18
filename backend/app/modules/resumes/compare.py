"""Git-style comparison of the uploaded resume vs a generated version.

Both sides are turned into the same list of blocks (header, one per section, one per role/project) and diffed line by line; lines that were re-worded
are paired up and diffed word by word, so the UI can mark exactly which words were removed (red) and added (green), like a Git diff.
"""

from __future__ import annotations

import difflib
import re

from .render import ORDER, TITLES

_TOKENS = re.compile(r"\s+|\S+")
_PAIR_MIN_RATIO = 0.35  # re-worded lines must still look alike to be shown as one 'changed' line; otherwise they are a removal + an addition


def _lines(text: str | None) -> list[str]:
    return [ln.strip() for ln in (text or "").splitlines() if ln.strip()]


def blocks(content: dict) -> list[dict]:
    """[{key, section, label, title, lines}] in document order."""
    out = [{"key": "header", "section": "header", "label": "Header", "title": "", "lines": [x for x in (content.get("name"), content.get("headline"), content.get("email")) if x]}]
    for sec in ORDER:
        if sec == "experience" and content.get("roles"):
            for i, r in enumerate(content["roles"]):
                head = " - ".join(x for x in (r.get("title"), r.get("company")) if x) + (f" ({r['dates']})" if r.get("dates") else "")
                out.append({"key": f"experience:{i}", "section": sec, "label": TITLES[sec], "title": head, "lines": _lines(r.get("text"))})
        else:
            ln = _lines(content["sections"].get(sec))
            if ln:
                out.append({"key": sec, "section": sec, "label": TITLES[sec], "title": "", "lines": ln})
    return out


def _words(old: str, new: str) -> tuple[list[dict], list[dict]]:
    a, b = _TOKENS.findall(old), _TOKENS.findall(new)
    sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
    left, right = [], []
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        if op == "equal":
            left += [{"t": t, "op": "eq"} for t in a[i1:i2]]
            right += [{"t": t, "op": "eq"} for t in b[j1:j2]]
        else:
            left += [{"t": t, "op": "del"} for t in a[i1:i2]]
            right += [{"t": t, "op": "ins"} for t in b[j1:j2]]
    return left, right


def diff_lines(old: list[str], new: list[str]) -> list[dict]:
    rows: list[dict] = []
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, old, new, autojunk=False).get_opcodes():
        if op == "equal":
            rows += [{"kind": "same", "text": t} for t in old[i1:i2]]
        elif op == "delete":
            rows += [{"kind": "removed", "text": t} for t in old[i1:i2]]
        elif op == "insert":
            rows += [{"kind": "added", "text": t} for t in new[j1:j2]]
        else:  # replace: pair lines that still look alike as 'changed', the rest are plain removals / additions
            a, b = old[i1:i2], new[j1:j2]
            used: set[int] = set()
            pairs: dict[int, int] = {}
            for x, ta in enumerate(a):
                best, score = None, _PAIR_MIN_RATIO
                for y, tb in enumerate(b):
                    if y in used:
                        continue
                    r = difflib.SequenceMatcher(None, ta, tb, autojunk=False).ratio()
                    if r > score:
                        best, score = y, r
                if best is not None:
                    pairs[x] = best
                    used.add(best)
            emitted_new: set[int] = set()
            for x, ta in enumerate(a):
                if x in pairs:
                    y = pairs[x]
                    for yy in range(len(b)):  # additions that precede the paired line keep their place
                        if yy < y and yy not in used and yy not in emitted_new:
                            rows.append({"kind": "added", "text": b[yy]})
                            emitted_new.add(yy)
                    left, right = _words(ta, b[y])
                    rows.append({"kind": "changed", "old": left, "new": right})
                    emitted_new.add(y)
                else:
                    rows.append({"kind": "removed", "text": ta})
            rows += [{"kind": "added", "text": b[yy]} for yy in range(len(b)) if yy not in emitted_new]
    return rows


def compare(old: dict, new: dict) -> dict:
    ob, nb = {b["key"]: b for b in blocks(old)}, {b["key"]: b for b in blocks(new)}
    order = [b["key"] for b in blocks(new)] + [k for k in ob if k not in nb]
    out, total = [], {"added": 0, "removed": 0, "changed": 0, "same": 0}
    for k in order:
        o, n = ob.get(k), nb.get(k)
        rows = diff_lines(o["lines"] if o else [], n["lines"] if n else [])
        st = {kk: sum(1 for r in rows if r["kind"] == kk) for kk in total}
        for kk in total:
            total[kk] += st[kk]
        ref = n or o
        title = (n or o)["title"]
        if o and n and o["title"] != n["title"]:
            title = n["title"]
        out.append({"key": k, "label": ref["label"], "title": title, "status": "unchanged" if not (st["added"] or st["removed"] or st["changed"]) else ("new" if not o else "removed" if not n else "modified"),
                    "stats": st, "rows": rows})
    return {"stats": total, "blocks": out}
