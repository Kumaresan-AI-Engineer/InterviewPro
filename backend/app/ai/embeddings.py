"""Embedding provider abstraction + in-process vector search.

* ``HashEmbedder`` (demo): deterministic feature-hashing over normalised unigrams/bigrams with a small domain synonym map.
  It is a lexical-semantic approximation, NOT a neural embedding - the UI labels it as such.
* ``OpenAIEmbedder``: real embeddings when OPENAI_API_KEY + EMBEDDING_PROVIDER=openai.

Vectors are stored on questions together with ``embedding_model``; search only compares like with like.
For MongoDB Atlas deployments, swap ``cosine_search`` for a ``$vectorSearch`` stage (see README).
"""

from __future__ import annotations

import math
import re
import zlib
from abc import ABC, abstractmethod

import httpx

from ..core.config import get_settings

_STOP = set("a an the of to in on for and or is are was were be do does did what why how which when who with by from at as it this that you your can could would should explain describe tell me about between".split())
_SYN = {
    "retrieval augmented generation": "rag", "global interpreter lock": "gil", "dependency injection": "depends", "retrieval-augmented": "rag", "large language model": "llm", "large language models": "llm", "llms": "llm",
    "kubernetes": "k8s", "postgres": "sql", "postgresql": "sql", "mysql": "sql", "nosql": "mongodb", "mongo": "mongodb", "dbs": "database",
    "js": "javascript", "ml": "machine learning", "dl": "deep learning", "genai": "generative ai", "k8": "k8s", "vectordb": "vector database",
    "microservices": "microservice", "decorators": "decorator", "generators": "generator", "indexes": "index", "indices": "index", "joins": "join",
    "embeddings": "embedding", "agents": "agent", "chains": "chain", "tokens": "token", "caches": "cache", "caching": "cache", "queues": "queue",
    "overfit": "overfitting", "tuples": "tuple", "lists": "list", "threads": "thread", "threading": "thread", "async": "asyncio",
}
# Domain concept expansion: a token also contributes related concept tokens (down-weighted). Gives the demo embedder a
# little "semantic" reach without pretending to be a neural model.
_EXPAND = {
    "retrieval": ["rag", "vector", "embedding", "chunking"], "rag": ["retrieval", "vector", "embedding", "chunking"], "vector": ["embedding", "retrieval"],
    "embedding": ["vector", "retrieval"], "chunking": ["rag", "retrieval"], "chunk": ["rag", "retrieval", "chunking"], "hallucination": ["rag", "llm", "grounding"],
    "hallucinations": ["rag", "llm", "grounding"], "llm": ["prompt", "token", "model"], "prompt": ["llm"], "agent": ["langgraph", "langchain", "tool"],
    "langgraph": ["agent", "graph", "state"], "langchain": ["chain", "agent", "llm"], "docker": ["container", "image", "devops"], "k8s": ["container", "devops", "deployment"],
    "ci": ["pipeline", "devops"], "cd": ["pipeline", "devops"], "aws": ["cloud", "iam"], "lambda": ["serverless", "cloud"], "cache": ["redis", "latency"],
    "shortener": ["url", "hash"], "scale": ["distributed", "scalability"], "index": ["query", "performance", "database"], "join": ["query", "database"],
    "transaction": ["acid", "database"], "mongodb": ["document", "aggregation", "database"], "overfitting": ["regularization", "variance", "generalization"],
    "gradient": ["backpropagation", "training"], "transformer": ["attention", "llm"], "attention": ["transformer"], "decorator": ["function", "wrapper"],
    "generator": ["yield", "iterator"], "gil": ["thread", "concurrency"], "asyncio": ["concurrency", "event"], "fastapi": ["pydantic", "api", "dependency"],
    "pydantic": ["validation", "fastapi"], "django": ["orm", "queryset"], "orm": ["queryset", "query", "django"],
}
_GENERIC = {"design", "system", "work", "build", "use", "using", "application", "app"}  # carry little topical signal on their own
DIM = 1024  # wide enough that hash collisions add little noise


def _tokens(text: str) -> list[str]:
    low = text.lower()
    for k, v in _SYN.items():
        if " " in k or "-" in k:
            low = low.replace(k, v)
    words = [_SYN.get(w, w) for w in re.findall(r"[a-z0-9_+#]+", low)]
    return [w for w in words if w not in _STOP and len(w) > 1]


def hash_embed(text: str) -> list[float]:
    toks = _tokens(text)
    vec = [0.0] * DIM
    feats = toks + [f"{a}_{b}" for a, b in zip(toks, toks[1:], strict=False)]
    weighted = [(f, (0.35 if f in _GENERIC else 1.0) if "_" not in f else 0.7) for f in feats]
    for tok in toks:
        weighted.extend((x, 0.6) for x in _EXPAND.get(tok, []))
    for f, w in weighted:
        h = zlib.crc32(f.encode())
        idx = h % DIM
        sign = 1.0 if (h >> 16) & 1 else -1.0
        vec[idx] += sign * w
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [v / norm for v in vec]


def cosine(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    return sum(x * y for x, y in zip(a, b, strict=False))  # vectors are L2-normalised


class Embedder(ABC):
    name: str
    is_demo: bool

    @abstractmethod
    async def embed(self, texts: list[str]) -> list[list[float]]: ...


class HashEmbedder(Embedder):
    name, is_demo = "demo-hash-1024", True

    async def embed(self, texts: list[str]) -> list[list[float]]:
        return [hash_embed(t) for t in texts]


class OpenAIEmbedder(Embedder):
    is_demo = False

    def __init__(self) -> None:
        s = get_settings()
        self.name = s.openai_embedding_model
        self._s = s

    async def embed(self, texts: list[str]) -> list[list[float]]:
        async with httpx.AsyncClient(timeout=30) as c:
            r = await c.post(
                f"{self._s.openai_base_url}/embeddings",
                headers={"Authorization": f"Bearer {self._s.openai_api_key}"},
                json={"model": self.name, "input": texts},
            )
            r.raise_for_status()
            data = sorted(r.json()["data"], key=lambda d: d["index"])
            out = []
            for d in data:
                v = d["embedding"]
                n = math.sqrt(sum(x * x for x in v)) or 1.0
                out.append([x / n for x in v])
            return out


def get_embedder() -> Embedder:
    s = get_settings()
    if s.embedding_provider == "openai" and s.openai_api_key:
        return OpenAIEmbedder()
    return HashEmbedder()
