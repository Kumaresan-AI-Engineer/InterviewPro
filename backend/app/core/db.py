"""MongoDB access layer.

* Uses real MongoDB (Motor) when reachable.
* Falls back to an in-memory, Mongo-compatible store (mongomock-motor) for zero-dependency local demos.
  The active mode is exposed via ``db_state.mode`` and surfaced in the UI so it is never hidden.
* ``OrgRepo`` is the ONLY data-access path used by business modules: it injects ``organization_id``
  into every filter / document, which enforces tenant isolation in one place.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any

from .config import get_settings
from .utils import new_id, now

log = logging.getLogger("iip.db")

COLLECTIONS = [
    "organizations",
    "users",
    "client_companies",
    "developer_profiles",
    "interview_sessions",
    "interview_rounds",
    "conversation_sources",
    "extraction_jobs",
    "interview_questions",
    "canonical_questions",
    "question_tags",
    "preparation_progress",
    "bookmarks",
    "mock_interviews",
    "mock_answers",
    "audit_logs",
]


@dataclass
class DBState:
    client: Any = None
    db: Any = None
    mode: str = "uninitialised"  # "mongodb" | "memory"
    detail: str = ""


db_state = DBState()


async def init_db() -> DBState:
    s = get_settings()
    try:
        from motor.motor_asyncio import AsyncIOMotorClient

        client = AsyncIOMotorClient(s.mongodb_uri, serverSelectionTimeoutMS=1500, tz_aware=True)
        await client.admin.command("ping")
        db_state.client, db_state.db = client, client[s.mongodb_db]
        db_state.mode, db_state.detail = "mongodb", f"{s.mongodb_db}"
        log.info("Connected to MongoDB database '%s'", s.mongodb_db)
    except Exception as exc:  # noqa: BLE001
        if s.require_mongodb:
            raise RuntimeError(f"MongoDB is required but unreachable: {exc}") from exc
        from mongomock_motor import AsyncMongoMockClient

        client = AsyncMongoMockClient()
        db_state.client, db_state.db = client, client[s.mongodb_db]
        db_state.mode = "memory"
        db_state.detail = "MongoDB unreachable - using in-memory store (data resets on restart)"
        log.warning("MongoDB unreachable (%s). Using in-memory demo store.", exc.__class__.__name__)
    await ensure_indexes(db_state.db)
    return db_state


async def ensure_indexes(db: Any) -> None:
    """Idempotent index creation. Every index leads with organization_id."""
    specs: dict[str, list[list[tuple[str, int]]]] = {
        "users": [[("organization_id", 1), ("email", 1)]],
        "client_companies": [[("organization_id", 1), ("slug", 1)]],
        "developer_profiles": [[("organization_id", 1), ("name", 1)]],
        "interview_sessions": [[("organization_id", 1), ("company_id", 1), ("developer_id", 1)]],
        "interview_rounds": [[("organization_id", 1), ("session_id", 1)]],
        "interview_questions": [
            [("organization_id", 1), ("company_id", 1), ("review_status", 1)],
            [("organization_id", 1), ("topic", 1)],
            [("organization_id", 1), ("session_id", 1), ("round_number", 1)],
        ],
        "canonical_questions": [[("organization_id", 1), ("topic", 1)]],
        "extraction_jobs": [[("organization_id", 1), ("created_at", -1)]],
        "bookmarks": [[("organization_id", 1), ("user_id", 1), ("question_id", 1)]],
        "preparation_progress": [[("organization_id", 1), ("user_id", 1), ("question_id", 1)]],
        "mock_interviews": [[("organization_id", 1), ("user_id", 1)]],
        "audit_logs": [[("organization_id", 1), ("created_at", -1)]],
    }
    for name, idx_list in specs.items():
        for keys in idx_list:
            try:
                await db[name].create_index(keys)
            except Exception:  # noqa: BLE001 - index creation must never block start-up
                log.debug("index creation skipped for %s", name)


def get_db() -> Any:
    if db_state.db is None:
        raise RuntimeError("Database not initialised")
    return db_state.db


class OrgRepo:
    """Tenant-scoped collection wrapper. Cannot read or write outside ``org_id``."""

    def __init__(self, name: str, org_id: str, db: Any | None = None):
        self.name = name
        self.org_id = org_id
        self.col = (db if db is not None else get_db())[name]

    def _q(self, q: dict | None = None) -> dict:
        merged = dict(q or {})
        merged["organization_id"] = self.org_id  # always last: callers cannot override
        return merged

    async def find(
        self,
        q: dict | None = None,
        *,
        sort: list[tuple[str, int]] | None = None,
        skip: int = 0,
        limit: int = 0,
        projection: dict | None = None,
    ) -> list[dict]:
        cur = self.col.find(self._q(q), projection)
        if sort:
            cur = cur.sort(sort)
        if skip:
            cur = cur.skip(skip)
        if limit:
            cur = cur.limit(limit)
        return await cur.to_list(length=limit or None)

    async def one(self, q: dict | None = None) -> dict | None:
        return await self.col.find_one(self._q(q))

    async def get(self, id_: str) -> dict | None:
        return await self.col.find_one(self._q({"_id": id_}))

    async def count(self, q: dict | None = None) -> int:
        return await self.col.count_documents(self._q(q))

    async def insert(self, doc: dict) -> dict:
        doc = dict(doc)
        doc.setdefault("_id", new_id())
        doc["organization_id"] = self.org_id
        doc.setdefault("created_at", now())
        await self.col.insert_one(doc)
        return doc

    async def insert_many(self, docs: list[dict]) -> list[dict]:
        out = []
        for d in docs:
            d = dict(d)
            d.setdefault("_id", new_id())
            d["organization_id"] = self.org_id
            d.setdefault("created_at", now())
            out.append(d)
        if out:
            await self.col.insert_many(out)
        return out

    async def update(self, id_: str, set_: dict | None = None, *, extra: dict | None = None) -> bool:
        upd: dict = dict(extra or {})
        if set_:
            upd["$set"] = {**set_, "updated_at": now()}
        res = await self.col.update_one(self._q({"_id": id_}), upd)
        return res.matched_count > 0

    async def update_many(self, q: dict, upd: dict) -> int:
        res = await self.col.update_many(self._q(q), upd)
        return res.modified_count

    async def upsert(self, q: dict, set_: dict) -> None:
        await self.col.update_one(
            self._q(q),
            {"$set": {**set_, "updated_at": now()}, "$setOnInsert": {"_id": new_id(), "created_at": now(), "organization_id": self.org_id}},
            upsert=True,
        )

    async def delete(self, id_: str) -> bool:
        res = await self.col.delete_one(self._q({"_id": id_}))
        return res.deleted_count > 0

    async def delete_many(self, q: dict) -> int:
        res = await self.col.delete_many(self._q(q))
        return res.deleted_count

    async def aggregate(self, pipeline: list[dict]) -> list[dict]:
        return await self.col.aggregate([{"$match": {"organization_id": self.org_id}}, *pipeline]).to_list(length=None)

    async def distinct(self, key: str, q: dict | None = None) -> list:
        return await self.col.distinct(key, self._q(q))
