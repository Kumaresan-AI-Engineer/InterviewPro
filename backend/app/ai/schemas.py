"""Pydantic v2 models. ALL extraction output (LLM or heuristic) is validated through these before persistence."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator

from .taxonomy import DIFFICULTIES, TOPICS, normalize_difficulty, normalize_topic

Topic = Literal[tuple(TOPICS)]  # type: ignore[valid-type]
Difficulty = Literal["Easy", "Medium", "Hard"]
QuestionKind = Literal["reported", "practice"]  # reported = actually asked in the interview; practice = ChatGPT-generated


class Turn(BaseModel):
    index: int
    role: Literal["user", "assistant"]
    text: str


class SourceRef(BaseModel):
    turn_index: int = 0
    excerpt: str = ""


class RawExtractedQuestion(BaseModel):
    """Lenient shape produced by an LLM / heuristic parser before classification and validation."""

    question_text: str
    original_answer: str | None = None
    improved_answer: str | None = None
    topic: str | None = None
    difficulty: str | None = None
    round_number: int | None = None
    round_name: str | None = None
    kind: str = "reported"
    is_coding: bool | None = None
    follow_ups: list[str] = Field(default_factory=list)
    confidence: float | None = None
    source_ref: SourceRef | None = None

    @field_validator("kind", mode="before")
    @classmethod
    def _kind(cls, v: str) -> str:
        v = (v or "reported").lower()
        return "practice" if v.startswith("prac") or "generated" in v else "reported"


class RawExtraction(BaseModel):
    questions: list[RawExtractedQuestion] = Field(default_factory=list)
    detected_rounds: list[dict] = Field(default_factory=list)  # [{"number": 1, "name": "Technical Screening"}]
    notes: str | None = None


class ValidatedQuestion(BaseModel):
    """Strict shape that is allowed into MongoDB."""

    question_text: str = Field(min_length=8, max_length=1500)
    original_answer: str | None = Field(default=None, max_length=8000)
    improved_answer: str | None = Field(default=None, max_length=8000)
    topic: Topic
    difficulty: Difficulty
    round_number: int = Field(ge=1, le=20)
    kind: QuestionKind = "reported"
    is_coding: bool = False
    follow_ups: list[str] = Field(default_factory=list, max_length=8)
    confidence: float = Field(ge=0, le=1)
    source_ref: SourceRef = Field(default_factory=SourceRef)

    @field_validator("topic", mode="before")
    @classmethod
    def _topic(cls, v):
        return normalize_topic(v) or v

    @field_validator("difficulty", mode="before")
    @classmethod
    def _diff(cls, v):
        return normalize_difficulty(v) or v


class AnswerEvaluation(BaseModel):
    technical_correctness: int = Field(ge=0, le=10)
    completeness: int = Field(ge=0, le=10)
    explanation_quality: int = Field(ge=0, le=10)
    problem_solving: int = Field(ge=0, le=10)
    feedback: str
    suggestions: list[str] = Field(default_factory=list)
    mode: Literal["demo-heuristic", "llm"] = "demo-heuristic"


assert set(DIFFICULTIES) == {"Easy", "Medium", "Hard"}
