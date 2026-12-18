"""Search & Matching harness (LangGraph) - one graph for name / JD / name+JD search.

  intent -> resolve_candidate --(no JD or name unresolved)--> finish
                              \\-> retrieve (Qdrant dense + BM25, RRF) -> rerank (cross-encoder) -> match (Matching Agent + arithmetic) -> finish

Agents (LLM): Intent, Matching (JD Analysis runs when the JD is stored). Everything else - identity resolution, retrieval, fusion, scoring
arithmetic, thresholds - is deterministic. This group never rewrites resumes.
"""

from __future__ import annotations

import difflib
import re
from collections import defaultdict
from typing import Any, TypedDict

from langgraph.graph import END, START, StateGraph

from ...core.config import get_settings
from . import agents, indexer, matching, vectorstore


class S(TypedDict, total=False):
    ctx: Any
    provider: Any
    name: str
    candidate_id: str | None
    jd: dict | None
    threshold: float
    resumes: list[dict]
    by_cand: dict
    scope: list[str]
    mode: str
    status: str
    message: str | None
    candidates: list[dict]
    hits: list[dict]
    reranker: str
    results: list[dict]
    below: list[dict]
    trace: list[dict]
    intent_by: str | None


def _norm(s: str) -> str:
    return re.sub(r"[^a-z ]", "", s.lower()).strip()


def resolve_name(name: str, cands: list[dict]) -> list[dict]:
    """Exact -> normalised -> token/prefix -> tightly controlled fuzzy. Never embeddings (identity is not a semantic question)."""
    n = _norm(name)
    for pred in (lambda c: c["name"].lower() == name.strip().lower(), lambda c: c["name_norm"] == n,
                 lambda c: all(t in c["name_norm"].split() or any(w.startswith(t) for w in c["name_norm"].split()) for t in n.split())):
        hit = [c for c in cands if pred(c)]
        if hit:
            return hit
    return [c for c in cands if difflib.SequenceMatcher(None, n, c["name_norm"]).ratio() >= 0.88]


def _t(st: S, step: str, **kw) -> list[dict]:
    return [*st.get("trace", []), {"step": step, **kw}]


def card(r: dict, public) -> dict:
    return {"resume": public(r), "original_version_id": "original"}


def build(public, scoring_view):
    async def intent(st: S) -> dict:
        name = (st.get("name") or "").strip()
        if name and agents.looks_like_sentence(name):  # "Find Selva's resume for this JD" -> "Selva"
            r = await agents.intent_agent(st["provider"], name)
            return {"name": r["name"] or "", "intent_by": r["by"], "trace": _t(st, "intent", by=r["by"], name=r["name"])}
        return {"intent_by": None, "trace": _t(st, "intent", by="none")}

    async def resolve(st: S) -> dict:
        ctx = st["ctx"]
        resumes = await ctx.repo("resumes").find({} if ctx.can_review else {"owner_user_id": ctx.uid})
        by_cand: dict[str, list[dict]] = defaultdict(list)
        for r in resumes:
            by_cand[r["candidate_id"]].append(r)
        out: dict = {"resumes": resumes, "by_cand": by_cand, "scope": list(by_cand), "status": "ok"}
        name, cid = st.get("name", ""), st.get("candidate_id")
        if name or cid:
            cands = await ctx.repo("resume_candidates").find({"_id": {"$in": list(by_cand)}})
            found = [c for c in cands if c["_id"] == cid] if cid else resolve_name(name, cands)
            if not found:
                return {**out, "status": "no_candidate", "message": f"No candidate found matching '{name}'", "results": [], "trace": _t(st, "resolve", found=0)}
            if len(found) > 1:
                return {**out, "status": "ambiguous", "message": "Several candidates share this name - pick one", "results": [], "trace": _t(st, "resolve", found=len(found)),
                        "candidates": [{"id": c["_id"], "name": c["name"], "headline": c.get("headline"), "email": c.get("email"), "resumes": len(by_cand[c["_id"]])} for c in found]}
            out["scope"] = [found[0]["_id"]]
        return {**out, "trace": _t(st, "resolve", scope=len(out["scope"]))}

    def after_resolve(st: S) -> str:
        return "retrieve" if st["status"] == "ok" and st.get("jd") else "finish"

    async def retrieve(st: S) -> dict:
        ctx, s = st["ctx"], get_settings()
        await indexer.ensure_indexed(ctx.org_id)
        whole_repo = st["mode"] == "jd"
        owner = None if ctx.can_review else ctx.uid
        dense = await vectorstore.dense_search(ctx.org_id, st["jd"]["text"], candidate_ids=None if whole_repo else st["scope"], owner=owner, limit=s.dense_top_k)
        chunks = await ctx.repo("resume_chunks").find({} if whole_repo else {"candidate_id": {"$in": st["scope"]}})
        if owner:
            chunks = [c for c in chunks if c["owner_user_id"] == owner]
        hits = matching.fuse(dense, chunks, st["jd"]["text"], s.bm25_top_k)
        return {"hits": hits, "trace": _t(st, "retrieve", dense=len(dense), bm25_pool=len(chunks), fused=len(hits))}

    async def rerank(st: S) -> dict:
        hits, model = await vectorstore.rerank(st["jd"]["text"], st["hits"], get_settings().rerank_top_k)
        return {"hits": hits, "reranker": model, "trace": _t(st, "rerank", model=model)}

    async def match(st: S) -> dict:
        jd, mode, thr = st["jd"], st["mode"], st["threshold"]
        ev: dict[str, list[dict]] = defaultdict(list)
        for h in st["hits"]:
            ev[h["resume_id"]].append(h)
        pool = [r for r in st["resumes"] if r["candidate_id"] in st["scope"]]
        if mode == "jd":  # whole repository: shortlist the resumes whose chunks ranked best (strongest evidence, not a sum over chunks)
            order = {rid: i for i, rid in enumerate(dict.fromkeys(h["resume_id"] for h in st["hits"]))}
            pool = sorted((r for r in pool if r["_id"] in order), key=lambda r: order[r["_id"]])[: get_settings().match_top_k]
        views = [scoring_view(r) for r in pool]
        agent_out = await agents.match_many(st["provider"], jd["analysis"], [(v, ev.get(v["_id"], [])) for v in views])
        best: dict[str, dict] = {}
        for r, v, ag in zip(pool, views, agent_out, strict=True):
            sc = matching.score_resume(jd["analysis"], v, ev.get(r["_id"], []), ag)
            row = {**card(r, public), "match": sc, "evidence": [{"section": h["section"], "text": h["text"][:220], "approved": h.get("approval_status") == "approved"} for h in ev.get(r["_id"], [])[:3]]}
            cur = best.get(r["candidate_id"])
            if not cur or sc["score"] > cur["match"]["score"]:
                best[r["candidate_id"]] = row
        scored = sorted(best.values(), key=lambda x: -x["match"]["score"])
        if mode == "name+jd":
            res, below = [{**x, "matched": x["match"]["score"] >= thr * 100} for x in scored], []
        else:  # JD-only: matches at/above threshold; the closest misses are returned separately so the UI can offer Instant
            res = [{**x, "matched": True} for x in scored if x["match"]["score"] >= thr * 100]
            below = [{**x, "matched": False} for x in scored if x["match"]["score"] < thr * 100][:10]
        return {"results": res, "below": below, "trace": _t(st, "match", candidates=len(scored), by="llm" if any(agent_out) else "heuristic")}

    async def finish(st: S) -> dict:
        if st["status"] != "ok" or st.get("jd"):
            return {}
        res = [{**card(r, public), "matched": None} for c in st["scope"] for r in st["by_cand"][c][:1]]  # name-only: no JD, no threshold
        return {"results": res, "below": []}

    g = StateGraph(S)
    for n, f in (("intent", intent), ("resolve", resolve), ("retrieve", retrieve), ("rerank", rerank), ("match", match), ("finish", finish)):
        g.add_node(n, f)
    g.add_edge(START, "intent")
    g.add_edge("intent", "resolve")
    g.add_conditional_edges("resolve", after_resolve, {"retrieve": "retrieve", "finish": "finish"})
    g.add_edge("retrieve", "rerank")
    g.add_edge("rerank", "match")
    g.add_edge("match", "finish")
    g.add_edge("finish", END)
    return g.compile()
