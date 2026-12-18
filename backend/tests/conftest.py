import os

os.environ.setdefault("MONGODB_URI", "mongodb://127.0.0.1:1")  # unreachable -> in-memory store
os.environ["LLM_PROVIDER"] = "demo"
os.environ["EMBEDDING_PROVIDER"] = "demo"
os.environ["USE_CELERY"] = "false"
os.environ["SEED_ON_STARTUP"] = "true"
os.environ["RESUME_WARMUP"] = "false"
os.environ["RESUME_EMBEDDER"] = "hash"  # tests never download the FastEmbed model; the real model is covered by a separate opt-in test
import tempfile  # noqa: E402

os.environ["QDRANT_PATH"] = tempfile.mkdtemp(prefix="qdrant_test_")
os.environ["RESUME_STORAGE_DIR"] = tempfile.mkdtemp(prefix="resume_store_test_")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import create_app  # noqa: E402

PW = "Demo@12345"


@pytest.fixture(scope="session")
def client():
    with TestClient(create_app()) as c:
        yield c


def _login(client, email: str) -> dict:
    r = client.post("/api/v1/auth/login", json={"email": email, "password": PW})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture(scope="session")
def employee(client):
    return _login(client, "priya.nair@northwind.example")


@pytest.fixture(scope="session")
def reviewer(client):
    return _login(client, "rohan.iyer@northwind.example")


@pytest.fixture(scope="session")
def admin(client):
    return _login(client, "ananya.rao@northwind.example")
