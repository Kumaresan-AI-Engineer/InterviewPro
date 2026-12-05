"""Private object storage for resume files.

* MinIO (S3-compatible, private bucket) when ``MINIO_ENDPOINT`` is set - the production backend.
* Local disk under ``RESUME_STORAGE_DIR`` otherwise (zero-dependency demo mode).

Both use the same key layout (``resumes/{candidate}/{resume}/original|drafts|enhanced|approved/...``). Files are never served by path or public URL:
every download goes through an authorised API route that resolves a key owned by the caller's org.
"""

from __future__ import annotations

import asyncio
import io
import logging
from pathlib import Path

from ...core.config import get_settings

log = logging.getLogger("iip.storage")
_minio = None
_bucket_ready = False

_TYPES = {"pdf": "application/pdf", "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "html": "text/html", "txt": "text/plain"}


def backend() -> str:
    return "minio" if get_settings().minio_endpoint else "local"


# ------------------------------------------------------------------ MinIO
def _client():
    global _minio, _bucket_ready
    s = get_settings()
    if _minio is None:
        from minio import Minio

        _minio = Minio(s.minio_endpoint, access_key=s.minio_access_key, secret_key=s.minio_secret_key, secure=s.minio_secure)
    if not _bucket_ready:
        if not _minio.bucket_exists(s.minio_bucket):
            _minio.make_bucket(s.minio_bucket)  # buckets are private by default; no public policy is ever applied
        _bucket_ready = True
    return _minio


def reset_for_tests() -> None:
    global _minio, _bucket_ready
    _minio, _bucket_ready = None, False


# ------------------------------------------------------------------ local disk
def _root() -> Path:
    p = Path(get_settings().resume_storage_dir).resolve()
    p.mkdir(parents=True, exist_ok=True)
    return p


def _path(key: str) -> Path:
    p = (_root() / key).resolve()
    if _root() not in p.parents:  # blocks ../ traversal
        raise ValueError("invalid storage key")
    return p


def _migrate_from_local(key: str) -> bytes | None:
    """Read-through migration: a file uploaded before MinIO was enabled still sits on local disk. Serve it and copy it into MinIO so it is only read from disk once."""
    p = _path(key)
    if not p.is_file():
        return None
    data = p.read_bytes()
    try:
        put(key, data)
        log.info("migrated %s from local disk into MinIO", key)
    except Exception as e:  # noqa: BLE001 - serving the file matters more than the copy
        log.warning("could not copy %s into MinIO (%s)", key, e.__class__.__name__)
    return data


# ------------------------------------------------------------------ public API
def put(key: str, data: bytes) -> None:
    if backend() == "minio":
        ext = key.rsplit(".", 1)[-1].lower()
        _client().put_object(get_settings().minio_bucket, key, io.BytesIO(data), len(data), content_type=_TYPES.get(ext, "application/octet-stream"))
        return
    p = _path(key)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(data)


def get(key: str) -> bytes | None:
    if backend() == "minio":
        from minio.error import S3Error

        try:
            r = _client().get_object(get_settings().minio_bucket, key)
        except S3Error as e:
            if e.code in ("NoSuchKey", "NoSuchObject"):
                return _migrate_from_local(key)
            raise
        try:
            return r.read()
        finally:
            r.close()
            r.release_conn()
    p = _path(key)
    return p.read_bytes() if p.is_file() else None


async def aput(key: str, data: bytes) -> None:
    await asyncio.to_thread(put, key, data)


async def aget(key: str) -> bytes | None:
    return await asyncio.to_thread(get, key)
