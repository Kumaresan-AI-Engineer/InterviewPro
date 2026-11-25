"""Keyword + semantic ranking over tenant-scoped questions."""

from __future__ import annotations

import re

from ...ai.embeddings import _tokens, cosine, get_embedder

SEMANTIC_MIN = 0.12


def _kw_score(query: str, doc: dict) -> float:
    qt = set(_tokens(query))
    if not qt:
        return 0.0
    hay = set(_tokens(f"{doc.get('question_text', '')} {doc.get('topic', '')} {doc.get('improved_answer') or ''} {doc.get('original_answer') or ''}"))
    title = set(_tokens(doc.get("question_text", "")))
    return (len(qt & title) * 1.5 + len(qt & hay)) / (len(qt) * 2.5)


def keyword_match(query: str, doc: dict) -> bool:
    terms = [t for t in re.findall(r"[\w+#.$]+", query.lower()) if len(t) > 1]
    blob = f"{doc.get('question_text', '')} {doc.get('topic', '')} {doc.get('original_answer') or ''} {doc.get('improved_answer') or ''} {doc.get('job_role') or ''}".lower()
    if not terms:
        return True
    hits = sum(1 for t in terms if t in blob)
    # short queries need every term; longer natural-language queries need at least half (results are ranked by score)
    return hits >= (len(terms) if len(terms) <= 2 else -(-len(terms) // 2))


async def rank(query: str, docs: list[dict], *, semantic: bool) -> tuple[list[dict], str]:
    """Returns (ranked docs each with `match_score`, mode_used). Falls back to keyword when embeddings are missing/mismatched."""
    if not query.strip():
        return docs, "none"
    if semantic:
        emb = get_embedder()
        qv = (await emb.embed([query]))[0]
        comparable = [d for d in docs if d.get("embedding") and d.get("embedding_model") == emb.name]
        if comparable:
            scored = []
            for d in docs:
                cos = cosine(qv, d["embedding"]) if d.get("embedding") and d.get("embedding_model") == emb.name else 0.0
                kw = _kw_score(query, d)
                score = 0.7 * cos + 0.3 * min(1.0, kw)
                if cos >= SEMANTIC_MIN or kw > 0.2:
                    scored.append({**d, "match_score": round(score, 3), "match_cosine": round(cos, 3)})
            scored.sort(key=lambda x: x["match_score"], reverse=True)
            return scored, f"semantic:{emb.name}"
    matched = [{**d, "match_score": round(_kw_score(query, d), 3)} for d in docs if keyword_match(query, d)]
    matched.sort(key=lambda x: x["match_score"], reverse=True)
    return matched, "keyword"
