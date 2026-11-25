"""Background execution of extraction jobs.

Celery (Redis broker) is used when Redis AND a persistent MongoDB are reachable (a Celery worker is a separate process,
so it cannot share the in-memory demo store). Otherwise jobs run in-process via asyncio and the API reports ``runner: "inprocess"``.
"""

from __future__ import annotations

import asyncio
import logging
import time

from celery import Celery

from ..core.config import get_settings
from ..core.db import db_state
from .pipeline import run_extraction

log = logging.getLogger("iip.dispatch")
_s = get_settings()

celery_app = Celery("iip", broker=_s.redis_url, backend=_s.redis_url)
celery_app.conf.update(task_serializer="json", result_serializer="json", accept_content=["json"], task_track_started=True, task_time_limit=600)

_bg: set[asyncio.Task] = set()
_redis_cache: tuple[float, bool] = (0.0, False)


async def redis_available() -> bool:
    global _redis_cache
    if time.time() - _redis_cache[0] < 30:
        return _redis_cache[1]
    ok = False
    try:
        import redis.asyncio as aioredis

        client = aioredis.from_url(_s.redis_url, socket_connect_timeout=1, socket_timeout=1)
        ok = bool(await client.ping())
        await client.aclose()
    except Exception:  # noqa: BLE001
        ok = False
    _redis_cache = (time.time(), ok)
    return ok


async def queue_mode() -> str:
    if _s.use_celery and db_state.mode == "mongodb" and await redis_available():
        return "celery"
    return "inprocess"


async def dispatch_extraction(org_id: str, job_id: str) -> str:
    mode = await queue_mode()
    if mode == "celery":
        try:
            celery_app.send_task("iip.run_extraction", args=[org_id, job_id])
            return "celery"
        except Exception:  # noqa: BLE001
            log.warning("Celery dispatch failed; running in-process")
    task = asyncio.create_task(run_extraction(org_id, job_id))
    _bg.add(task)
    task.add_done_callback(_bg.discard)
    return "inprocess"


@celery_app.task(name="iip.run_extraction")
def run_extraction_task(org_id: str, job_id: str) -> dict:
    from ..core.db import init_db

    async def _go() -> dict:
        state = await init_db()
        if state.mode != "mongodb":
            raise RuntimeError("Celery worker requires a reachable MongoDB (in-memory store is API-process only)")
        return await run_extraction(org_id, job_id)

    return asyncio.run(_go())
