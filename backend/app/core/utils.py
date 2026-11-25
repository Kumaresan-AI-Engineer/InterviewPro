from __future__ import annotations

import re
import uuid
from datetime import UTC, datetime
from typing import Any

HIDDEN_FIELDS = {"password_hash", "embedding", "raw_text", "organization_id"}


def new_id() -> str:
    return uuid.uuid4().hex


def now() -> datetime:
    return datetime.now(UTC)


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def serialize(doc: Any, *, keep: set[str] | None = None) -> Any:
    """Mongo doc -> JSON-friendly dict ( `_id` -> `id`, hide secrets/embeddings )."""
    keep = keep or set()
    if isinstance(doc, list):
        return [serialize(d, keep=keep) for d in doc]
    if not isinstance(doc, dict):
        return doc
    out: dict[str, Any] = {}
    for k, v in doc.items():
        if k in HIDDEN_FIELDS and k not in keep:
            continue
        if k == "_id":
            out["id"] = v
        elif isinstance(v, datetime):
            out[k] = (v if v.tzinfo else v.replace(tzinfo=UTC)).isoformat()
        elif isinstance(v, (dict, list)):
            out[k] = serialize(v, keep=keep)
        else:
            out[k] = v
    return out


def paginate(total: int, page: int, page_size: int) -> dict:
    return {"total": total, "page": page, "page_size": page_size, "pages": max(1, -(-total // page_size))}


def initials(name: str) -> str:
    parts = [p for p in re.split(r"\s+", name.strip()) if p]
    return "".join(p[0] for p in parts[:2]).upper() or "?"
