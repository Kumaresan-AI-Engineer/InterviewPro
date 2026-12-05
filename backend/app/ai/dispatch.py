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


_worker_cache: tuple[float, bool] = (0.0, False)


async def worker_available() -> bool:
    """True only if a Celery worker actually answers a ping. Redis being reachable is not enough: with no worker, queued jobs would wait forever."""
    global _worker_cache
    if time.time() - _worker_cache[0] < 15:
        return _worker_cache[1]

    def ping() -> bool:
        try:
            return bool(celery_app.control.inspect(timeout=1.0).ping())
        except Exception:  # noqa: BLE001
            return False

    ok = await asyncio.to_thread(ping)
    _worker_cache = (time.time(), ok)
    return ok


async def queue_mode() -> str:
    if _s.use_celery and db_state.mode == "mongodb" and await redis_available() and await worker_available():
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


# ----------------------------------------------------------------------------- resume jobs (Update/revision enhancement, approved-version indexing)
async def _run_resume_inprocess(kind: str, args: list) -> None:
    from ..modules.resumes import workflow

    await (workflow.run_enhance_job(*args) if kind == "enhance" else workflow.index_version(*args))


async def dispatch_resume_job(kind: str, args: list) -> str:
    """Celery when Redis + a persistent MongoDB are reachable; otherwise in-process. Indexing additionally needs a Qdrant SERVER
    (embedded local Qdrant is single-process, so a separate worker cannot open it)."""
    mode = await queue_mode()
    if mode == "celery" and not (kind == "index" and not _s.qdrant_url):
        try:
            celery_app.send_task(f"iip.resume_{kind}", args=args)
            return "celery"
        except Exception:  # noqa: BLE001
            log.warning("Celery dispatch failed for resume %s job; running in-process", kind)
    task = asyncio.create_task(_run_resume_inprocess(kind, args))
    _bg.add(task)
    task.add_done_callback(_bg.discard)
    return "inprocess"


def _worker_run(coro_factory):
    from ..core.db import init_db

    async def _go():
        state = await init_db()
        if state.mode != "mongodb":
            raise RuntimeError("Celery worker requires a reachable MongoDB (in-memory store is API-process only)")
        return await coro_factory()

    return asyncio.run(_go())


@celery_app.task(name="iip.resume_enhance", bind=True, max_retries=3, retry_backoff=True, retry_backoff_max=60, acks_late=True)
def resume_enhance_task(self, org_id: str, uid: str, job_id: str, payload: dict) -> None:
    from ..modules.resumes import workflow

    try:
        _worker_run(lambda: workflow.run_enhance_job(org_id, uid, job_id, payload))
    except (ConnectionError, TimeoutError) as e:  # transient infrastructure errors only; validation failures are recorded on the job, not retried
        raise self.retry(exc=e) from e


@celery_app.task(name="iip.resume_index", bind=True, max_retries=3, retry_backoff=True, retry_backoff_max=60, acks_late=True)
def resume_index_task(self, org_id: str, job_id: str) -> None:
    from ..modules.resumes import workflow

    try:
        _worker_run(lambda: workflow.index_version(org_id, job_id))
    except (ConnectionError, TimeoutError) as e:
        raise self.retry(exc=e) from e
