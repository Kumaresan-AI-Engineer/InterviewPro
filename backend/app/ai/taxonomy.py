"""Controlled vocabularies + deterministic classifiers shared by the demo provider and the LLM-output normaliser."""

from __future__ import annotations

import re

TOPICS: list[str] = [
    "Python",
    "FastAPI",
    "Django",
    "Machine Learning",
    "Deep Learning",
    "LangChain",
    "LangGraph",
    "RAG",
    "LLM",
    "Generative AI",
    "SQL",
    "MongoDB",
    "System Design",
    "Data Structures and Algorithms",
    "DevOps",
    "Cloud Computing",
    "Behavioral",
]
DIFFICULTIES = ["Easy", "Medium", "Hard"]
ROUND_TYPES = ["Screening", "Technical", "Coding", "System Design", "Managerial", "HR"]
STATUSES = ["selected", "rejected", "in_progress", "offer_declined", "pending"]
EXPERIENCE_LEVELS = ["Fresher (0-1 yrs)", "Junior (1-3 yrs)", "Mid (3-5 yrs)", "Senior (5-8 yrs)", "Lead (8+ yrs)"]

TOPIC_KEYWORDS: dict[str, list[str]] = {
    "FastAPI": ["fastapi", "pydantic", "uvicorn", "starlette", "depends(", "dependency injection", "apirouter", "openapi"],
    "Django": ["django", "orm", "queryset", "middleware", "drf", "django rest", "migrations", "select_related", "prefetch_related"],
    "LangGraph": ["langgraph", "stategraph", "state graph", "checkpointer", "conditional edge", "agent graph"],
    "LangChain": ["langchain", "lcel", "runnable", "chain", "output parser", "prompt template", "memory buffer", "tool calling"],
    "RAG": ["rag", "retrieval", "vector store", "vector database", "chunking", "reranker", "re-rank", "embedding", "faiss", "pinecone", "hybrid search"],
    "LLM": ["llm", "large language model", "prompt engineering", "fine-tun", "lora", "hallucination", "token", "context window", "temperature", "transformer"],
    "Generative AI": ["generative ai", "genai", "diffusion", "gan", "guardrail", "agentic", "ai agent", "multimodal"],
    "Deep Learning": ["neural network", "cnn", "rnn", "lstm", "backpropagation", "gradient", "dropout", "batch norm", "attention", "pytorch", "tensorflow", "vanishing"],
    "Machine Learning": ["overfitting", "regularization", "random forest", "gradient boosting", "xgboost", "cross-validation", "bias-variance", "precision", "recall", "f1", "feature engineering", "logistic regression", "classification", "svm"],
    "SQL": ["sql", "join", "index", "window function", "group by", "normalization", "transaction", "acid", "query", "postgres", "mysql", "cte"],
    "MongoDB": ["mongodb", "mongo", "aggregation pipeline", "sharding", "replica set", "document database", "nosql", "$lookup"],
    "System Design": ["system design", "scalab", "load balancer", "cache", "caching", "microservice", "message queue", "kafka", "rate limit", "design a", "high availability", "cap theorem", "sharding"],
    "Data Structures and Algorithms": ["array", "linked list", "binary tree", "graph", "dynamic programming", "sorting", "binary search", "heap", "stack", "queue", "hash map", "time complexity", "two pointer", "leetcode", "anagram", "lru"],
    "DevOps": ["docker", "kubernetes", "k8s", "ci/cd", "jenkins", "github actions", "terraform", "helm", "pipeline", "container", "observability", "prometheus"],
    "Cloud Computing": ["aws", "azure", "gcp", "s3", "ec2", "lambda", "serverless", "iam", "vpc", "cloud", "cloudfront", "autoscaling"],
    "Behavioral": ["tell me about yourself", "strength", "weakness", "conflict", "why do you want", "challenge", "team", "deadline", "leadership", "notice period", "salary", "career"],
    "Python": ["python", "decorator", "generator", "gil", "list comprehension", "asyncio", "mro", "dunder", "pep8", "lambda", "tuple", "mutable", "iterator", "context manager", "metaclass"],
}

# Order matters when scores tie: more specific stacks first.
_PRIORITY = ["LangGraph", "LangChain", "RAG", "FastAPI", "Django", "MongoDB", "Deep Learning", "Machine Learning", "LLM", "Generative AI",
             "System Design", "DevOps", "Cloud Computing", "SQL", "Data Structures and Algorithms", "Behavioral", "Python"]


def normalize_topic(raw: str | None) -> str | None:
    if not raw:
        return None
    r = raw.strip().lower()
    for t in TOPICS:
        if t.lower() == r:
            return t
    aliases = {
        "dsa": "Data Structures and Algorithms", "algorithms": "Data Structures and Algorithms", "data structures": "Data Structures and Algorithms",
        "ml": "Machine Learning", "dl": "Deep Learning", "genai": "Generative AI", "gen ai": "Generative AI", "generative ai": "Generative AI",
        "mongo": "MongoDB", "mongo db": "MongoDB", "cloud": "Cloud Computing", "aws": "Cloud Computing", "hr": "Behavioral",
        "behavioural": "Behavioral", "devops/ci-cd": "DevOps", "design": "System Design", "postgres": "SQL", "database": "SQL",
    }
    return aliases.get(r)


def normalize_difficulty(raw: str | None) -> str | None:
    if not raw:
        return None
    r = raw.strip().lower()
    return {"easy": "Easy", "medium": "Medium", "moderate": "Medium", "hard": "Hard", "difficult": "Hard", "beginner": "Easy", "advanced": "Hard"}.get(r)


def classify_topic(text: str) -> tuple[str, float]:
    """Keyword scoring. Returns (topic, confidence 0-1)."""
    low = text.lower()
    best, best_score, second = "Python", 0.0, 0.0
    for topic in _PRIORITY:
        score = 0.0
        for kw in TOPIC_KEYWORDS.get(topic, []):
            if kw in low:
                # whole-word hits for short tokens avoid e.g. "orm" in "information"
                if len(kw) <= 4 and not re.search(rf"\b{re.escape(kw)}\b", low):
                    continue
                score += 1.0 + (0.5 if len(kw) > 8 else 0)
        if score > best_score:
            best, second, best_score = topic, best_score, score
        elif score > second:
            second = score
    if best_score == 0:
        return "Python", 0.3
    conf = min(0.95, 0.5 + 0.12 * best_score - 0.05 * second)
    return best, max(0.35, conf)


_HARD = ["design a", "distributed", "consisten", "scalab", "dynamic programming", "optimi", "trade-off", "tradeoff", "internals", "how would you build",
         "production", "architecture", "lru", "concurrency", "sharding", "fine-tun", "evaluate", "at scale", "million"]
_EASY = ["what is", "what are", "define", "difference between", "explain what", "name ", "list ", "tell me about yourself", "which keyword"]


def classify_difficulty(text: str, topic: str | None = None) -> str:
    low = text.lower()
    if topic == "System Design" or any(k in low for k in _HARD):
        return "Hard"
    if topic == "Behavioral":
        return "Easy"
    if any(k in low for k in _EASY) and len(low) < 140:
        return "Easy"
    return "Medium"


_CODING = ["write a function", "write a program", "write code", "implement", "leetcode", "algorithm", "code to", "program to", "reverse a", "find the", "given an array",
           "given a string", "linked list", "binary tree", "write a query", "write an sql", "write a sql", "return the", "time complexity"]


def is_coding_question(text: str, topic: str | None = None) -> bool:
    low = text.lower()
    return topic == "Data Structures and Algorithms" or any(k in low for k in _CODING)


def classify_round_type(text: str) -> str:
    low = text.lower()
    if any(k in low for k in ["system design", "architecture", "hld", "lld"]):
        return "System Design"
    if any(k in low for k in ["coding", "machine coding", "dsa", "live coding", "assignment", "leetcode"]):
        return "Coding"
    if any(k in low for k in ["hr", "culture", "behavio"]):
        return "HR"
    if any(k in low for k in ["manager", "managerial", "director", "hiring manager"]):
        return "Managerial"
    if any(k in low for k in ["screen", "telephonic", "phone", "recruiter", "online test"]):
        return "Screening"
    return "Technical"
