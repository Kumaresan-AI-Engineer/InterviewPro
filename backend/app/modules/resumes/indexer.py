"""Chunk -> Mongo (text, for BM25/display) + Qdrant (vectors). Idempotent: chunk keys are deterministic, so re-indexing upserts."""

from __future__ import annotations

import logging
from types import SimpleNamespace

from ...core.db import OrgRepo
from . import matching, vectorstore

log = logging.getLogger("iip.index")


async def index_chunks(org_id: str, *, resume: dict, version_id: str, approval_status: str, sections: dict, roles: list[dict], text: str, on_progress=None) -> int:
    parsed = SimpleNamespace(sections=sections, roles=roles, text=text)
    raw = matching.chunk_resume(parsed)
    chunks = [{**c, "key": f"{version_id}:{c['chunk_index']}", "resume_id": resume["_id"], "candidate_id": resume["candidate_id"], "version_id": version_id,
               "approval_status": approval_status, "owner_user_id": resume["owner_user_id"]} for c in raw]
    repo = OrgRepo("resume_chunks", org_id)
    await repo.delete_many({"version_id": version_id})
    await vectorstore.delete_where(org_id, version_id=version_id)
    await repo.insert_many(chunks)  # text + metadata only; vectors live in Qdrant
    await vectorstore.upsert_chunks(org_id, chunks, on_progress)
    return len(chunks)


async def remove_version(org_id: str, version_id: str) -> None:
    await OrgRepo("resume_chunks", org_id).delete_many({"version_id": version_id})
    await vectorstore.delete_where(org_id, version_id=version_id)


async def ensure_indexed(org_id: str) -> int:
    """Self-heal: if Qdrant has fewer points than Mongo has chunks (new embedding model, wiped vector store, pre-Qdrant uploads), re-embed and upsert."""
    repo = OrgRepo("resume_chunks", org_id)
    n_mongo = await repo.count()
    if n_mongo == 0 or await vectorstore.count(org_id) >= n_mongo:
        return 0
    rows = await repo.find()
    await _migrate_legacy(org_id, repo, rows)
    rows = [r for r in rows if r.get("text") and r.get("key")]
    done = 0
    for i in range(0, len(rows), 64):
        done += await vectorstore.upsert_chunks(org_id, rows[i : i + 64])
    log.info("re-indexed %s chunks into Qdrant", done)
    return done


async def _migrate_legacy(org_id: str, repo: OrgRepo, rows: list[dict]) -> None:
    """Chunks stored before the Qdrant index existed have no key/version_id and carry an old in-Mongo vector. Give them the new identity, drop the old vector."""
    legacy = [r for r in rows if "key" not in r or "version_id" not in r]
    if not legacy:
        return
    originals = {v["resume_id"]: v["_id"] for v in await OrgRepo("resume_versions", org_id).find({"kind": "original"})}
    for r in legacy:
        vid = originals.get(r.get("resume_id"), r.get("resume_id"))
        upd = {"version_id": vid, "key": f"{vid}:{r.get('chunk_index', 0)}", "approval_status": r.get("approval_status", "source")}
        await repo.update(r["_id"], upd, extra={"$unset": {"embedding": ""}})
        r.update(upd)
        r.pop("embedding", None)
    log.info("migrated %s legacy chunks to the Qdrant index format", len(legacy))
