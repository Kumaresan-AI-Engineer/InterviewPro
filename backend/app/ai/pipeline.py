"""LangGraph extraction workflow.

ingest -> normalize -> analyze -> extract_questions -> match_answers -> classify_topics -> classify_difficulty
       -> classify_rounds -> detect_duplicates -> validate -> (human_review?) -> persist -> embeddings

Every node updates the ``extraction_jobs`` document so the UI can show real progress.
Nothing is auto-published: all extracted questions land as ``pending`` / ``needs_review`` for a human reviewer.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import TypedDict

from langgraph.graph import END, START, StateGraph
from pydantic import ValidationError

from ..core.config import get_settings
from ..core.db import OrgRepo
from ..core.utils import new_id, now
from .embeddings import Embedder, cosine, get_embedder
from .ingest import IngestResult, fetch_share_link, ingest_text
from .providers import LLMProvider, get_provider
from .schemas import RawExtractedQuestion, Turn, ValidatedQuestion
from .taxonomy import (
    classify_difficulty,
    classify_round_type,
    classify_topic,
    is_coding_question,
    normalize_difficulty,
    normalize_topic,
)

log = logging.getLogger("iip.pipeline")

# UI-facing stages (order matters; "uploading" is completed at submission time).
UI_STAGES = [
    ("uploading", "Uploading"),
    ("reading", "Reading conversation"),
    ("extracting", "Extracting questions"),
    ("matching", "Matching answers"),
    ("classifying", "Classifying topics"),
    ("duplicates", "Detecting duplicates"),
    ("validating", "Validating results"),
    ("completed", "Completed"),
]
NODE_STAGE = {
    "ingest": "reading", "normalize": "reading", "analyze": "reading", "extract_questions": "extracting", "match_answers": "matching",
    "classify_topics": "classifying", "classify_difficulty": "classifying", "classify_rounds": "classifying", "detect_duplicates": "duplicates",
    "validate": "validating", "human_review": "validating", "persist": "validating", "embeddings": "validating",
}


class IngestError(Exception):
    def __init__(self, status: str, message: str):
        super().__init__(message)
        self.status, self.message = status, message


class State(TypedDict, total=False):
    turns: list[Turn]
    raw_questions: list[RawExtractedQuestion]
    detected_rounds: list[dict]
    items: list[dict]  # working dicts, progressively enriched
    vectors: list[list[float]]
    valid: list[dict]
    dropped: list[dict]
    needs_review: int
    notes: str | None


@dataclass
class Runner:
    org_id: str
    job_id: str
    provider: LLMProvider
    embedder: Embedder
    job: dict
    source: dict
    session: dict
    node_log: list[dict] = field(default_factory=list)
    stage_state: dict[str, dict] = field(default_factory=dict)

    @property
    def jobs(self) -> OrgRepo:
        return OrgRepo("extraction_jobs", self.org_id)

    async def mark(self, node: str, phase: str, detail: str = "") -> None:
        stage = NODE_STAGE[node]
        st = self.stage_state.setdefault(stage, {"key": stage, "label": dict(UI_STAGES)[stage], "status": "pending", "started_at": None, "finished_at": None})
        if phase == "start":
            if st["status"] == "pending":
                st["status"], st["started_at"] = "running", now().isoformat()
        else:
            self.node_log.append({"node": node, "detail": detail, "at": now().isoformat()})
        done_stages = [k for k, v in self.stage_state.items() if v["status"] == "done"]
        await self.jobs.update(self.job_id, {"stage": stage, "stages": list(self.stage_state.values()), "node_log": self.node_log, "progress": round(100 * (len(done_stages) + 1) / len(UI_STAGES))})

    async def finish_stage_if_last(self, node: str) -> None:
        # a stage is done when its last node completes
        last_of = {"reading": "analyze", "extracting": "extract_questions", "matching": "match_answers", "classifying": "classify_rounds", "duplicates": "detect_duplicates"}
        stage = NODE_STAGE[node]
        if last_of.get(stage) == node:
            self.stage_state[stage]["status"], self.stage_state[stage]["finished_at"] = "done", now().isoformat()


def traced(runner: Runner, name: str, fn: Callable[[State], Awaitable[dict]]):
    async def wrapper(state: State) -> dict:
        await runner.mark(name, "start")
        t0 = time.perf_counter()
        out = await fn(state)
        await runner.finish_stage_if_last(name)
        await runner.mark(name, "end", detail=f"{(time.perf_counter() - t0) * 1000:.0f} ms")
        return out

    return wrapper


def build_graph(r: Runner):
    s = get_settings()

    async def ingest(state: State) -> dict:
        src = r.source
        if src["kind"] == "chatgpt_link":
            res: IngestResult = await fetch_share_link(src["url"])
            await OrgRepo("conversation_sources", r.org_id).update(src["_id"], {"fetch_status": res.status, "fetch_message": res.message, "raw_text": res.raw_text})
        else:
            res = ingest_text(src.get("raw_text", ""))
        if res.status != "ok" or not res.turns:
            raise IngestError(res.status if res.status != "ok" else "empty", res.message or "No readable conversation content was found.")
        return {"turns": res.turns}

    async def normalize(state: State) -> dict:
        turns = [t for t in state["turns"] if t.text.strip()]
        turns = [Turn(index=i, role=t.role, text=t.text.strip()) for i, t in enumerate(turns)]
        return {"turns": turns}

    async def analyze(state: State) -> dict:
        turns = state["turns"]
        if not any(t.role == "user" for t in turns):
            raise IngestError("unparseable", "The conversation has no developer messages to analyse.")
        return {}

    async def extract_questions(state: State) -> dict:
        raw = await r.provider.extract_questions(state["turns"])
        return {"raw_questions": raw.questions, "detected_rounds": raw.detected_rounds, "notes": raw.notes}

    async def match_answers(state: State) -> dict:
        items = []
        for q in state["raw_questions"]:
            d = q.model_dump()
            orig, imp = (d.get("original_answer") or "").strip() or None, (d.get("improved_answer") or "").strip() or None
            if orig and imp and orig.lower() == imp.lower():
                imp = None  # an "improved" answer identical to the original adds nothing
            d["original_answer"], d["improved_answer"] = orig, imp  # original is NEVER replaced by the improved answer
            items.append(d)
        return {"items": items}

    async def classify_topics(state: State) -> dict:
        for it in state["items"]:
            topic = normalize_topic(it.get("topic"))
            kw_conf = None
            if not topic:
                topic, kw_conf = classify_topic(f"{it['question_text']} {it.get('improved_answer') or ''}")
            it["topic"] = topic
            if kw_conf is not None:
                it["confidence"] = round(min(it.get("confidence") or 0.6, 0.4 + kw_conf * 0.6), 2)
        return {"items": state["items"]}

    async def classify_difficulty_node(state: State) -> dict:
        for it in state["items"]:
            it["difficulty"] = normalize_difficulty(it.get("difficulty")) or classify_difficulty(it["question_text"], it["topic"])
            if it.get("is_coding") is None:
                it["is_coding"] = is_coding_question(it["question_text"], it["topic"])
        return {"items": state["items"]}

    async def classify_rounds(state: State) -> dict:
        names = {int(d.get("number", 0)): (d.get("name") or "") for d in state.get("detected_rounds", []) if d.get("number")}
        for it in state["items"]:
            it["round_number"] = int(it.get("round_number") or 1)
            if it.get("round_name"):
                names.setdefault(it["round_number"], it["round_name"])
        for n in {it["round_number"] for it in state["items"]}:
            names.setdefault(n, "")
        out = []
        for n in sorted(names):
            qtext = " ".join(i["question_text"] for i in state["items"] if i["round_number"] == n)
            nm = names[n] or ""
            out.append({"number": n, "name": nm or f"{classify_round_type(qtext)} Round", "type": classify_round_type(f"{nm} {qtext}")})
        return {"detected_rounds": out}

    async def detect_duplicates(state: State) -> dict:
        items = state["items"]
        if not items:
            return {"vectors": []}
        vectors = await r.embedder.embed([i["question_text"] for i in items])
        canon = await OrgRepo("canonical_questions", r.org_id).find({"embedding_model": r.embedder.name}, projection={"text": 1, "embedding": 1})
        pool = [(c["_id"], c["embedding"], False) for c in canon if c.get("embedding")]
        for it, vec in zip(items, vectors, strict=False):
            best_id, best_sim = None, 0.0
            for cid, cvec, _new in pool:
                sim = cosine(vec, cvec)
                if sim > best_sim:
                    best_id, best_sim = cid, sim
            if best_id and best_sim >= s.duplicate_threshold:
                it["canonical_id"], it["is_duplicate"], it["similarity"] = best_id, True, round(best_sim, 3)
            else:
                cid = new_id()
                it.update(canonical_id=cid, is_duplicate=False, similarity=None, new_canonical=True)
                pool.append((cid, vec, True))
        return {"items": items, "vectors": vectors}

    async def validate(state: State) -> dict:
        valid, dropped, needs = [], [], 0
        for it, vec in zip(state["items"], state.get("vectors") or [[]] * len(state["items"]), strict=False):
            try:
                vq = ValidatedQuestion(
                    question_text=it["question_text"].strip(), original_answer=it.get("original_answer"), improved_answer=it.get("improved_answer"),
                    topic=it["topic"], difficulty=it["difficulty"], round_number=it["round_number"], kind=it.get("kind", "reported"),
                    is_coding=bool(it.get("is_coding")), follow_ups=[f for f in it.get("follow_ups", [])][:8],
                    confidence=max(0.0, min(1.0, float(it.get("confidence") or 0.5))), source_ref=it.get("source_ref") or {},
                )
            except ValidationError as exc:
                dropped.append({"question": it.get("question_text", "")[:120], "reason": exc.errors()[0]["msg"]})
                continue
            d = vq.model_dump()
            flags = []
            if vq.confidence < s.review_confidence_threshold:
                flags.append("low_confidence")
            if vq.kind == "reported" and not vq.original_answer and not vq.improved_answer:
                flags.append("no_answer_found")
            d.update(canonical_id=it["canonical_id"], is_duplicate=it["is_duplicate"], similarity=it.get("similarity"), new_canonical=it.get("new_canonical", False),
                     review_flags=flags, review_status="needs_review" if flags else "pending", _vec=vec)
            needs += bool(flags)
            valid.append(d)
        # drop exact in-batch repeats (same text) so one conversation does not double count
        seen, uniq = set(), []
        for d in valid:
            key = (d["question_text"].lower(), d["round_number"])
            if key in seen:
                dropped.append({"question": d["question_text"][:120], "reason": "duplicate within the same conversation"})
                continue
            seen.add(key)
            uniq.append(d)
        return {"valid": uniq, "dropped": dropped, "needs_review": needs}

    def route_after_validate(state: State) -> str:
        return "human_review" if state.get("needs_review") else "persist"

    async def human_review(state: State) -> dict:
        await r.jobs.update(r.job_id, {"requires_review": True})
        return {}

    async def persist(state: State) -> dict:
        qrepo, rrepo = OrgRepo("interview_questions", r.org_id), OrgRepo("interview_rounds", r.org_id)
        await qrepo.delete_many({"job_id": r.job_id})  # idempotent re-runs
        await rrepo.delete_many({"session_id": r.session["_id"], "source": "extraction"})
        existing_rounds = {x["round_number"] for x in await rrepo.find({"session_id": r.session["_id"]})}
        rounds = state.get("detected_rounds", [])
        used = {d["round_number"] for d in state["valid"]}
        for rd in rounds:
            if rd["number"] in used and rd["number"] not in existing_rounds:
                await rrepo.insert({
                    "session_id": r.session["_id"], "company_id": r.session["company_id"], "developer_id": r.session["developer_id"],
                    "round_number": rd["number"], "name": rd["name"], "type": rd["type"], "source": "extraction",
                })
        canon = OrgRepo("canonical_questions", r.org_id)
        counters: dict[int, int] = {}
        rinfo = {rd["number"]: rd for rd in rounds}
        docs = []
        for d in state["valid"]:
            counters[d["round_number"]] = counters.get(d["round_number"], 0) + 1
            vec = d.pop("_vec", None)
            if d.pop("new_canonical", False):
                await canon.insert({"_id": d["canonical_id"], "text": d["question_text"], "topic": d["topic"], "difficulty": d["difficulty"],
                                    "embedding": vec, "embedding_model": r.embedder.name})
            docs.append({
                **d, "number": counters[d["round_number"]], "round_name": rinfo.get(d["round_number"], {}).get("name", f"Round {d['round_number']}"),
                "round_type": rinfo.get(d["round_number"], {}).get("type", "Technical"), "session_id": r.session["_id"], "company_id": r.session["company_id"],
                "developer_id": r.session["developer_id"], "job_role": r.session.get("job_role"), "job_id": r.job_id, "source_id": r.source["_id"],
                "submitted_by": r.job.get("created_by"), "interview_date": r.session.get("interview_date"), "bookmark_count": 0,
                "extraction_mode": "demo-heuristic" if r.provider.is_demo else "llm",
            })
        inserted = await qrepo.insert_many(docs)
        total_rounds = len({d["round_number"] for d in state["valid"]}) or r.session.get("rounds_count", 0)
        await OrgRepo("interview_sessions", r.org_id).update(r.session["_id"], {"rounds_count": max(total_rounds, r.session.get("rounds_count") or 0), "extraction_status": "needs_review"})
        return {"valid": [{**v, "_id": i["_id"]} for v, i in zip(state["valid"], inserted, strict=False)]}

    async def embeddings(state: State) -> dict:
        qrepo = OrgRepo("interview_questions", r.org_id)
        vecs = state.get("vectors") or []
        by_text = {}
        for it, v in zip(state["items"], vecs, strict=False):
            by_text[(it["question_text"].strip(), it["round_number"])] = v
        for d in state["valid"]:
            v = by_text.get((d["question_text"], d["round_number"]))
            if v:
                await qrepo.update(d["_id"], {"embedding": v, "embedding_model": r.embedder.name})
        return {}

    g = StateGraph(State)
    for name, fn in [
        ("ingest", ingest), ("normalize", normalize), ("analyze", analyze), ("extract_questions", extract_questions), ("match_answers", match_answers),
        ("classify_topics", classify_topics), ("classify_difficulty", classify_difficulty_node), ("classify_rounds", classify_rounds),
        ("detect_duplicates", detect_duplicates), ("validate", validate), ("human_review", human_review), ("persist", persist), ("embeddings", embeddings),
    ]:
        g.add_node(name, traced(r, name, fn))
    chain = ["ingest", "normalize", "analyze", "extract_questions", "match_answers", "classify_topics", "classify_difficulty", "classify_rounds", "detect_duplicates", "validate"]
    g.add_edge(START, chain[0])
    for a, b in zip(chain, chain[1:], strict=False):
        g.add_edge(a, b)
    g.add_conditional_edges("validate", route_after_validate, {"human_review": "human_review", "persist": "persist"})
    g.add_edge("human_review", "persist")
    g.add_edge("persist", "embeddings")
    g.add_edge("embeddings", END)
    return g.compile()


async def run_extraction(org_id: str, job_id: str) -> dict:
    """Entry point used by Celery tasks and the in-process fallback runner."""
    jobs = OrgRepo("extraction_jobs", org_id)
    job = await jobs.get(job_id)
    if not job:
        raise ValueError("job not found")
    source = await OrgRepo("conversation_sources", org_id).get(job["source_id"])
    session = await OrgRepo("interview_sessions", org_id).get(job["session_id"])
    provider, embedder = get_provider(), get_embedder()
    runner = Runner(org_id=org_id, job_id=job_id, provider=provider, embedder=embedder, job=job, source=source, session=session)
    runner.stage_state["uploading"] = {"key": "uploading", "label": "Uploading", "status": "done", "started_at": job["created_at"].isoformat(), "finished_at": now().isoformat()}
    await jobs.update(job_id, {
        "status": "running", "started_at": now(), "provider": provider.name, "model": provider.model, "embedding_model": embedder.name,
        "mode": "demo-heuristic" if provider.is_demo else "llm",
        "ai_disclosure": ("DEMO MODE - rule-based extraction was used; no LLM was called." if provider.is_demo else f"Extracted with {provider.name}:{provider.model}."),
    })
    try:
        graph = build_graph(runner)
        final: State = await graph.ainvoke({})
        for st in runner.stage_state.values():
            st["status"], st["finished_at"] = "done", st.get("finished_at") or now().isoformat()
        runner.stage_state["completed"] = {"key": "completed", "label": "Completed", "status": "done", "started_at": now().isoformat(), "finished_at": now().isoformat()}
        valid = final.get("valid", [])
        stats = {
            "total_questions": len(valid), "reported": sum(1 for v in valid if v["kind"] == "reported"), "practice": sum(1 for v in valid if v["kind"] == "practice"),
            "rounds": len({v["round_number"] for v in valid}), "topics": sorted({v["topic"] for v in valid}), "duplicates": sum(1 for v in valid if v["is_duplicate"]),
            "needs_review": final.get("needs_review", 0), "dropped": final.get("dropped", []),
        }
        status = "completed" if valid else "completed_empty"
        await jobs.update(job_id, {"status": status, "stage": "completed", "progress": 100, "stages": list(runner.stage_state.values()), "stats": stats, "finished_at": now(), "error": None,
                                   "warning": None if valid else "The conversation was read, but no interview questions were detected."})
        return stats
    except IngestError as exc:
        await jobs.update(job_id, {"status": "failed", "ai_disclosure": "No extraction was performed: the conversation could not be read.", "error": exc.message, "error_code": exc.status, "needs_fallback": exc.status in {"inaccessible", "unparseable", "unsupported", "empty"}, "finished_at": now()})
        await OrgRepo("interview_sessions", org_id).update(session["_id"], {"extraction_status": "failed"})
        return {"error": exc.message}
    except Exception as exc:  # noqa: BLE001
        log.exception("extraction failed")
        await jobs.update(job_id, {"status": "failed", "error": f"Extraction failed: {exc.__class__.__name__}: {exc}"[:400], "finished_at": now()})
        await OrgRepo("interview_sessions", org_id).update(session["_id"], {"extraction_status": "failed"})
        return {"error": str(exc)}

