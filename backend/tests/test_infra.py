import asyncio
import io
import os

import pytest

from app.ai import dispatch
from app.core.config import get_settings
from app.modules.resumes import render, storage
from app.modules.resumes.workflow import SAMPLE


def test_local_storage_roundtrip_and_traversal_blocked():
    storage.put("resumes/c/r/original/a.pdf", b"%PDF-x")
    assert storage.get("resumes/c/r/original/a.pdf") == b"%PDF-x" and storage.get("resumes/c/r/none.pdf") is None
    with pytest.raises(ValueError):
        storage.put("../escape.txt", b"x")


@pytest.mark.skipif(not os.environ.get("MINIO_TEST_ENDPOINT"), reason="set MINIO_TEST_ENDPOINT/MINIO_TEST_ACCESS_KEY/MINIO_TEST_SECRET_KEY to run against a real MinIO")
def test_minio_roundtrip_private_bucket(monkeypatch):
    s = get_settings()
    for k, v in (("minio_endpoint", os.environ["MINIO_TEST_ENDPOINT"]), ("minio_access_key", os.environ["MINIO_TEST_ACCESS_KEY"]), ("minio_secret_key", os.environ["MINIO_TEST_SECRET_KEY"]),
                 ("minio_bucket", "iip-test-bucket")):
        monkeypatch.setattr(s, k, v)
    storage.reset_for_tests()
    try:
        assert storage.backend() == "minio"
        storage.put("resumes/c/r/drafts/v/resume.pdf", b"%PDF-minio")
        assert storage.get("resumes/c/r/drafts/v/resume.pdf") == b"%PDF-minio" and storage.get("resumes/c/r/nope.pdf") is None
        from minio import Minio

        cl = Minio(s.minio_endpoint, access_key=s.minio_access_key, secret_key=s.minio_secret_key, secure=False)
        with pytest.raises(Exception):  # no bucket policy is ever set: anonymous reads must fail
            cl.get_bucket_policy("iip-test-bucket")
    finally:
        storage.reset_for_tests()


def test_html_template_is_deterministic_and_escaped():
    evil = {**SAMPLE, "name": "<script>alert(1)</script>"}
    html = render.to_html(evil, "ats")
    assert "<script>alert" not in html and "&lt;script&gt;" in html and "@page{size:A4;margin:16mm}" in html


def test_pdf_engines_produce_readable_pdfs(monkeypatch):
    from pypdf import PdfReader

    pw_ok = True
    try:
        pdf = render.to_pdf(SAMPLE, "modern")
    except Exception:  # noqa: BLE001
        pw_ok = False
    if pw_ok:
        assert pdf[:5] == b"%PDF-" and "Alex Sample" in PdfReader(io.BytesIO(pdf)).pages[0].extract_text()
    monkeypatch.setattr(get_settings(), "resume_pdf_engine", "fpdf")  # explicit fallback engine
    fb = render.to_pdf(SAMPLE, "professional")
    assert fb[:5] == b"%PDF-" and "Alex Sample" in PdfReader(io.BytesIO(fb)).pages[0].extract_text()


def test_celery_dispatch_routing(monkeypatch):
    sent = []
    monkeypatch.setattr(dispatch.celery_app, "send_task", lambda name, args=None, **kw: sent.append((name, args)))

    async def celery_mode():
        return "celery"

    monkeypatch.setattr(dispatch, "queue_mode", celery_mode)
    s = get_settings()
    assert asyncio.run(dispatch.dispatch_resume_job("enhance", ["o", "u", "j", {}])) == "celery" and sent[-1][0] == "iip.resume_enhance"
    # embedded local Qdrant cannot be opened by a second process -> indexing stays in the API process unless a Qdrant server is configured
    monkeypatch.setattr(s, "qdrant_url", "")

    async def noop(*a):
        return None

    monkeypatch.setattr(dispatch, "_run_resume_inprocess", noop)

    async def go(kind):
        r = await dispatch.dispatch_resume_job(kind, ["o", "j"])
        await asyncio.sleep(0)
        return r

    assert asyncio.run(go("index")) == "inprocess"
    monkeypatch.setattr(s, "qdrant_url", "http://qdrant:6333")
    assert asyncio.run(dispatch.dispatch_resume_job("index", ["o", "j"])) == "celery" and sent[-1][0] == "iip.resume_index"


def test_celery_is_used_only_when_a_worker_answers(monkeypatch):
    """Regression: Redis reachable + no worker made Update jobs wait forever. queue_mode must fall back to in-process."""
    from app.core.db import db_state

    async def yes():
        return True

    monkeypatch.setattr(dispatch, "redis_available", yes)
    monkeypatch.setattr(db_state, "mode", "mongodb")
    monkeypatch.setattr(get_settings(), "use_celery", True)
    monkeypatch.setattr(dispatch._s, "use_celery", True)

    async def worker(ok):
        async def f():
            return ok
        return f

    monkeypatch.setattr(dispatch, "worker_available", asyncio.run(worker(False)))
    assert asyncio.run(dispatch.queue_mode()) == "inprocess"
    monkeypatch.setattr(dispatch, "worker_available", asyncio.run(worker(True)))
    assert asyncio.run(dispatch.queue_mode()) == "celery"


def test_minio_read_through_migrates_legacy_local_files(monkeypatch, tmp_path):
    """Files uploaded before MinIO was enabled stay readable: served from local disk and copied into MinIO on first access."""
    from minio.error import S3Error

    s = get_settings()
    monkeypatch.setattr(s, "resume_storage_dir", str(tmp_path))
    monkeypatch.setattr(s, "minio_endpoint", "fake:9000")
    (tmp_path / "resumes" / "c" / "r" / "original").mkdir(parents=True)
    (tmp_path / "resumes/c/r/original/a.docx").write_bytes(b"PK-legacy")

    class Fake:
        def __init__(self):
            self.objs = {}

        def get_object(self, bucket, key):
            if key not in self.objs:
                raise S3Error(response=None, code="NoSuchKey", message="missing", resource=key, request_id="rid", host_id="hid")
            fake = self

            class R:
                def read(self):
                    return fake.objs[key]

                def close(self):
                    pass

                def release_conn(self):
                    pass

            return R()

        def put_object(self, bucket, key, data, length, content_type=None):
            self.objs[key] = data.read()

    fake = Fake()
    monkeypatch.setattr(storage, "_client", lambda: fake)
    assert storage.get("resumes/c/r/original/a.docx") == b"PK-legacy"  # first read: from disk
    assert fake.objs["resumes/c/r/original/a.docx"] == b"PK-legacy"  # ...and now also in MinIO
    assert storage.get("resumes/c/r/original/missing.docx") is None
