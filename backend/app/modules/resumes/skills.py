"""Skill vocabulary + helpers shared by resume parsing and JD analysis (deterministic, no LLM)."""

from __future__ import annotations

import re

SKILLS = [
    "python", "java", "javascript", "typescript", "go", "golang", "rust", "c++", "c#", "php", "ruby", "kotlin", "swift", "scala", "sql", "bash",
    "fastapi", "django", "flask", "spring boot", "spring", "node.js", "nodejs", "express", "nestjs", "react", "next.js", "angular", "vue", "redux", "tailwind css", "html", "css",
    "postgresql", "postgres", "mysql", "mongodb", "redis", "elasticsearch", "cassandra", "dynamodb", "sqlite", "qdrant", "pinecone", "kafka", "rabbitmq", "celery",
    "docker", "kubernetes", "terraform", "ansible", "jenkins", "github actions", "gitlab ci", "ci/cd", "aws", "azure", "gcp", "linux", "nginx",
    "rest", "rest api", "graphql", "grpc", "microservices", "websocket", "oauth", "jwt", "sqlalchemy", "alembic", "pydantic", "pytest", "unit testing",
    "machine learning", "deep learning", "nlp", "llm", "rag", "langchain", "langgraph", "openai", "pytorch", "tensorflow", "pandas", "numpy", "scikit-learn", "spark",
    "git", "agile", "scrum", "jira", "system design", "data structures", "algorithms", "playwright", "selenium", "minio", "s3",
]
_ALIAS = {"postgres": "postgresql", "nodejs": "node.js", "golang": "go", "rest api": "rest", "spring": "spring boot"}
_STOP = set(
    "a an the of to in on for and or is are was were be with by from at as it this that you your our we will can must should have has "
    "experience years year work working strong good knowledge skills ability etc using use plus".split()
)


def canon(skill: str) -> str:
    return _ALIAS.get(skill, skill)


def find_skills(text: str) -> list[str]:
    low = " " + re.sub(r"[^a-z0-9+#./ ]", " ", text.lower()) + " "
    found: list[str] = []
    for s in SKILLS:
        if re.search(rf"(?<![a-z0-9]){re.escape(s)}(?![a-z0-9])", low):
            c = canon(s)
            if c not in found:
                found.append(c)
    return found


def tokens(text: str) -> list[str]:
    return [w for w in re.findall(r"[a-z0-9+#.]+", text.lower()) if len(w) > 1 and w not in _STOP]
