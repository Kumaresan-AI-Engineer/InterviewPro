"""Vector index for resume chunks: FastEmbed embeddings stored in Qdrant (embedded local mode by default, or a Qdrant server via QDRANT_URL).

* Dense retrieval and the access filter run INSIDE Qdrant (payload: org, candidate, resume, version, section, approval status, owner).
* Mongo keeps the chunk text (for BM25 + display) but NOT the vectors - Qdrant is the single vector store.
* Point ids are deterministic (uuid5 of the chunk key) so re-indexing is an idempotent upsert, never a duplicate.
* Reranking is a separate cross-encoder (FastEmbed's ONNX reranker) and is independent of the embedding model.
"""

from __future__ import annotations

import asyncio
import logging
import re
import threading
import uuid
from typing import Any

from ...ai.embeddings import hash_embed
from ...core.config import get_settings

log = logging.getLogger("iip.vectors")
_lock = threading.Lock()  # embedded Qdrant and ONNX sessions are used from worker threads; serialise access
_client: Any = None
_embedder: Any = None
_reranker: Any = None
_ready: set[str] = set()


class FastEmbedder:
    def __init__(self, model: str):
        self.name, self.dim, self.is_demo, self._model_name, self._model = model, 384, False, model, None

    def _load(self):
        if self._model is None:
            from fastembed import TextEmbedding

            self._model = TextEmbedding(self._model_name)
            self.dim = len(next(iter(self._model.embed(["dim probe"]))))
        return self._model

    def _embed(self, texts: list[str], query: bool) -> list[list[float]]:
        with _lock:
            m = self._load()
            it = m.query_embed(texts) if query else m.embed(texts)
            return [v.tolist() for v in it]

    async def embed(self, texts: list[str], query: bool = False) -> list[list[float]]:
        return await asyncio.to_thread(self._embed, texts, query)


class HashEmbedder:
    """Offline lexical fallback. Labelled demo everywhere it is reported; used by tests so they do not download models."""

    name, dim, is_demo = "demo-hash-1024", 1024, True

    async def embed(self, texts: list[str], query: bool = False) -> list[list[float]]:
        return [hash_embed(t) for t in texts]


def get_embedder():
    global _embedder
    if _embedder is None:
        s = get_settings()
        _embedder = HashEmbedder() if s.resume_embedder == "hash" else FastEmbedder(s.resume_embedding_model)
    return _embedder


def _collection() -> str:
    return "resume_chunks__" + re.sub(r"[^a-z0-9]+", "_", get_embedder().name.lower()).strip("_")


def _qdrant():
    global _client
    if _client is None:
        from qdrant_client import QdrantClient

        s = get_settings()
        _client = QdrantClient(url=s.qdrant_url, api_key=s.qdrant_api_key or None) if s.qdrant_url else QdrantClient(path=s.qdrant_path)
    return _client


def reset_for_tests(path: str | None = None) -> None:
    global _client, _embedder, _reranker
    _ready.clear()
    _client = _embedder = _reranker = None
    if path:
        get_settings().qdrant_path = path


def point_id(key: str) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_URL, key))


def _ensure(dim: int) -> str:
    from qdrant_client import models

    name = _collection()
    if name not in _ready:
        c = _qdrant()
        if not c.collection_exists(name):
            c.create_collection(name, vectors_config=models.VectorParams(size=dim, distance=models.Distance.COSINE))
            if get_settings().qdrant_url:  # payload indexes only matter on a Qdrant server; embedded local mode ignores them
                for f in ("org", "candidate_id", "resume_id", "version_id", "owner_user_id", "approval_status"):
                    c.create_payload_index(name, f, models.PayloadSchemaType.KEYWORD)
        _ready.add(name)
    return name


def _filter(org: str, candidate_ids: list[str] | None = None, owner: str | None = None, **eq: str):
    from qdrant_client import models

    must = [models.FieldCondition(key="org", match=models.MatchValue(value=org))]
    if candidate_ids is not None:
        must.append(models.FieldCondition(key="candidate_id", match=models.MatchAny(any=candidate_ids)))
    if owner:
        must.append(models.FieldCondition(key="owner_user_id", match=models.MatchValue(value=owner)))
    must += [models.FieldCondition(key=k, match=models.MatchValue(value=v)) for k, v in eq.items()]
    return models.Filter(must=must)


EMBED_BATCH = 4  # chunks embedded + upserted per step; also the granularity of the upload progress bar


async def upsert_chunks(org: str, chunks: list[dict], on_progress=None) -> int:
    """chunks: dicts with key, text, section, resume_id, candidate_id, owner_user_id, version_id, approval_status, (title, company, dates).
    on_progress(done, total) is called after every batch."""
    if not chunks:
        return 0
    done = 0
    for i in range(0, len(chunks), EMBED_BATCH):
        batch = chunks[i : i + EMBED_BATCH]
        done += await _upsert_batch(org, batch)
        if on_progress:
            on_progress(done, len(chunks))
    return done


async def _upsert_batch(org: str, chunks: list[dict]) -> int:
    from qdrant_client import models

    emb = get_embedder()
    vecs = await emb.embed([c["text"] for c in chunks])

    def run() -> int:
        with _lock:
            col = _ensure(emb.dim)
            pts = [models.PointStruct(id=point_id(c["key"]), vector=v, payload={
                "org": org, "key": c["key"], "candidate_id": c["candidate_id"], "resume_id": c["resume_id"], "version_id": c["version_id"], "section_type": c["section"],
                "chunk_index": c.get("chunk_index", 0), "approval_status": c.get("approval_status", "source"), "owner_user_id": c["owner_user_id"],
                "job_title": c.get("title", ""), "company": c.get("company", ""), "dates": c.get("dates", ""), "text": c["text"]}) for c, v in zip(chunks, vecs, strict=True)]
            _qdrant().upsert(col, pts, wait=True)
            return len(pts)

    return await asyncio.to_thread(run)


async def delete_where(org: str, **eq: str) -> None:
    from qdrant_client import models

    def run() -> None:
        with _lock:
            col = _ensure(get_embedder().dim)
            _qdrant().delete(col, models.FilterSelector(filter=_filter(org, **eq)), wait=True)

    await asyncio.to_thread(run)


async def count(org: str) -> int:
    def run() -> int:
        with _lock:
            col = _ensure(get_embedder().dim)
            return _qdrant().count(col, count_filter=_filter(org), exact=True).count

    return await asyncio.to_thread(run)


async def dense_search(org: str, query: str, *, candidate_ids: list[str] | None, owner: str | None, limit: int) -> list[dict]:
    qv = (await get_embedder().embed([query[:6000]], query=True))[0]

    def run() -> list[dict]:
        with _lock:
            col = _ensure(get_embedder().dim)
            res = _qdrant().query_points(col, query=qv, query_filter=_filter(org, candidate_ids, owner), limit=limit, with_payload=True)
            return [{**p.payload, "sim": float(p.score)} for p in res.points]

    return await asyncio.to_thread(run)


async def rerank(query: str, hits: list[dict], top_k: int) -> tuple[list[dict], str]:
    """Cross-encoder rerank of a bounded shortlist. Returns (hits, model name | 'none')."""
    s = get_settings()
    if not s.resume_reranker_model or s.resume_embedder == "hash" or not hits:
        return hits, "none"

    def run() -> list[float]:
        global _reranker
        with _lock:
            if _reranker is None:
                from fastembed.rerank.cross_encoder import TextCrossEncoder

                try:
                    _reranker = TextCrossEncoder(s.resume_reranker_model)
                except Exception as e:  # noqa: BLE001 - e.g. the big model could not be downloaded: degrade to the lighter one instead of losing reranking
                    log.warning("reranker %s failed to load (%s); falling back to BAAI/bge-reranker-base", s.resume_reranker_model, e.__class__.__name__)
                    _reranker = TextCrossEncoder("BAAI/bge-reranker-base")
            return [float(x) for x in _reranker.rerank(query[: s.rerank_query_chars], [h["text"][: s.rerank_chunk_chars] for h in hits[:top_k]])]

    try:
        scores = await asyncio.to_thread(run)
    except Exception as e:  # noqa: BLE001 - a missing reranker must not take search down
        log.warning("reranker unavailable (%s); continuing without it", e.__class__.__name__)
        return hits, "none"
    head = sorted(({**h, "rerank": sc} for h, sc in zip(hits[:top_k], scores, strict=True)), key=lambda x: -x["rerank"])
    return head + hits[top_k:], s.resume_reranker_model


def warm_up() -> None:
    """Load the embedding model, the reranker and Chromium once (called in a background thread at API start) so the first user request is not the one that pays for it."""
    import logging
    import time

    t = time.perf_counter()
    try:
        emb = get_embedder()
        if hasattr(emb, "_embed"):
            emb._embed(["warm up"], False)
        s = get_settings()
        if s.resume_reranker_model and s.resume_embedder != "hash":
            from asyncio import run

            run(rerank("warm up", [{"text": "warm up"}], 1))
        if s.resume_pdf_engine == "playwright":
            from . import render

            render.to_pdf({"name": "Warm Up", "headline": "", "email": "", "sections": {"summary": "warm up"}, "roles": []}, "modern", None)
        logging.getLogger("iip.vectors").info("warm-up finished in %.1fs", time.perf_counter() - t)
    except Exception as e:  # noqa: BLE001 - warm-up is best effort
        logging.getLogger("iip.vectors").warning("warm-up skipped (%s)", e.__class__.__name__)
