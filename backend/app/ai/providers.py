"""LLM provider abstraction.

The extraction workflow only talks to ``LLMProvider``. Swap providers via LLM_PROVIDER without touching the graph.

* ``DemoProvider``   - rule-based, deterministic, no network. Always labelled "demo" in job metadata & UI.
* ``OpenAIProvider`` / ``AnthropicProvider`` - real LLM calls (JSON output, validated by Pydantic downstream).
"""

from __future__ import annotations

import re
from abc import ABC, abstractmethod

import httpx

from ..core.config import get_settings
from .heuristics import extract_demo
from .schemas import AnswerEvaluation, RawExtraction, Turn
from .taxonomy import TOPICS

EXTRACTION_SYSTEM = f"""You extract structured interview data from a developer's conversation with ChatGPT about a job interview they attended.
Return ONLY a JSON object: {{"questions":[...],"detected_rounds":[{{"number":int,"name":str}}],"notes":str}}.
Each question: {{"question_text","original_answer","improved_answer","topic","difficulty","round_number","round_name","kind","is_coding","follow_ups","confidence","source_ref":{{"turn_index":int,"excerpt":str}}}}.
Rules:
- kind="reported" ONLY for questions the developer says the interviewer actually asked. kind="practice" for questions ChatGPT generated or the developer asked ChatGPT to invent. Developer prompts to ChatGPT are NOT questions.
- original_answer = what the developer says they answered (null if absent). NEVER replace it with the improved answer.
- improved_answer = the better answer given by ChatGPT or written by you, concise and technically correct.
- topic must be one of: {', '.join(TOPICS)}. difficulty one of Easy|Medium|Hard. confidence 0-1 (your certainty it is a real, correctly extracted interview question).
- Do not invent questions that are not in the conversation. Keep wording faithful."""

EVAL_SYSTEM = """You are a strict but fair technical interviewer. Score the candidate's answer. Return ONLY JSON:
{"technical_correctness":0-10,"completeness":0-10,"explanation_quality":0-10,"problem_solving":0-10,"feedback":str,"suggestions":[str]}"""


def _extract_json(text: str) -> str:
    text = text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text, flags=re.S)
    start, end = text.find("{"), text.rfind("}")
    return text[start : end + 1] if start != -1 and end != -1 else text


class LLMProvider(ABC):
    name: str
    model: str
    is_demo: bool = False

    @abstractmethod
    async def _complete(self, system: str, user: str, max_tokens: int = 6000) -> str: ...

    async def extract_questions(self, turns: list[Turn]) -> RawExtraction:
        convo = "\n\n".join(f"[turn {t.index}] {t.role.upper()}:\n{t.text}" for t in turns)
        chunks = [convo[i : i + 24000] for i in range(0, len(convo), 24000)] or [""]
        merged = RawExtraction()
        for chunk in chunks:
            last_err: Exception | None = None
            for _attempt in range(2):
                try:
                    raw = await self._complete(EXTRACTION_SYSTEM, chunk)
                    part = RawExtraction.model_validate_json(_extract_json(raw))
                    merged.questions.extend(part.questions)
                    merged.detected_rounds.extend(part.detected_rounds)
                    merged.notes = part.notes or merged.notes
                    last_err = None
                    break
                except Exception as exc:  # noqa: BLE001 - retry once on malformed JSON
                    last_err = exc
            if last_err:
                raise RuntimeError(f"LLM returned unparseable extraction output: {last_err.__class__.__name__}") from last_err
        return merged

    async def evaluate_answer(self, question: str, reference: str | None, answer: str) -> AnswerEvaluation:
        user = f"Question: {question}\nReference (may be null): {reference}\nCandidate answer: {answer}"
        raw = await self._complete(EVAL_SYSTEM, user, 1200)
        ev = AnswerEvaluation.model_validate_json(_extract_json(raw))
        ev.mode = "llm"
        return ev


class DemoProvider(LLMProvider):
    name, model, is_demo = "demo", "rule-based-heuristics", True

    async def _complete(self, system: str, user: str, max_tokens: int = 0) -> str:  # pragma: no cover
        raise NotImplementedError("DemoProvider does not call an LLM")

    async def extract_questions(self, turns: list[Turn]) -> RawExtraction:
        return extract_demo(turns)

    async def evaluate_answer(self, question: str, reference: str | None, answer: str) -> AnswerEvaluation:
        """Transparent heuristic: keyword coverage vs the reference answer + structure/length signals."""
        ans_words = re.findall(r"[a-z0-9_+#]+", answer.lower())
        ref_words = {w for w in re.findall(r"[a-z0-9_+#]+", (reference or question).lower()) if len(w) > 3}
        coverage = len(ref_words & set(ans_words)) / max(1, len(ref_words)) if ref_words else 0.4
        length_score = min(1.0, len(ans_words) / 70)
        structure = 0.15 if re.search(r"\n|\d[.)]|first|second|because|for example|e\.g\.|trade-?off", answer.lower()) else 0.0
        tc = round(min(10, 2 + coverage * 9))
        comp = round(min(10, 1 + length_score * 5 + coverage * 4))
        expl = round(min(10, 2 + length_score * 4 + structure * 20 + coverage * 2))
        ps = round(min(10, 2 + coverage * 5 + structure * 20 + length_score * 2))
        sugg = []
        if len(ans_words) < 35:
            sugg.append("Expand your answer: define the concept, explain how it works, then give a concrete example.")
        if coverage < 0.4:
            missing = sorted(ref_words - set(ans_words))[:6]
            if missing:
                sugg.append("Cover key terms you did not mention: " + ", ".join(missing) + ".")
        if not structure:
            sugg.append("Structure the answer (definition -> mechanism -> trade-offs -> example).")
        if not sugg:
            sugg.append("Strong coverage. Add one production trade-off or edge case to stand out.")
        return AnswerEvaluation(
            technical_correctness=tc, completeness=comp, explanation_quality=expl, problem_solving=ps,
            feedback="Heuristic (demo) evaluation based on keyword coverage against historical answers and answer structure. Configure an LLM provider for model-based grading.",
            suggestions=sugg, mode="demo-heuristic",
        )


class OpenAIProvider(LLMProvider):
    name = "openai"

    def __init__(self, api_key: str | None = None, base_url: str | None = None, model: str | None = None) -> None:
        """No arguments = the server environment; the arguments carry a key saved in Settings (see ai/resolver.py)."""
        self._s = get_settings()
        self._api_key = api_key if api_key is not None else self._s.openai_api_key
        self._base_url = (base_url or self._s.openai_base_url).rstrip("/")
        self.model = model or self._s.openai_model

    def _payload(self, system: str, user: str, max_tokens: int) -> dict:
        msgs = [{"role": "system", "content": system}, {"role": "user", "content": user}]
        if re.search(r"(^|/)(gpt-[5-9]|o\d)", self.model):  # reasoning-era models: no temperature, max_completion_tokens, low reasoning effort keeps agent calls fast and cheap
            return {"model": self.model, "response_format": {"type": "json_object"}, "max_completion_tokens": max_tokens + 2000, "reasoning_effort": "low", "messages": msgs}
        return {"model": self.model, "temperature": 0, "response_format": {"type": "json_object"}, "max_tokens": max_tokens, "messages": msgs}

    async def _complete(self, system: str, user: str, max_tokens: int = 6000) -> str:
        async with httpx.AsyncClient(timeout=120) as c:
            r = await c.post(
                f"{self._base_url}/chat/completions",
                headers={"Authorization": f"Bearer {self._api_key}"},
                json=self._payload(system, user, max_tokens),
            )
            r.raise_for_status()
            return r.json()["choices"][0]["message"]["content"]


class AnthropicProvider(LLMProvider):
    name = "anthropic"

    def __init__(self) -> None:
        self._s = get_settings()
        self.model = self._s.anthropic_model

    async def _complete(self, system: str, user: str, max_tokens: int = 6000) -> str:
        async with httpx.AsyncClient(timeout=120) as c:
            r = await c.post(
                "https://api.anthropic.com/v1/messages",
                headers={"x-api-key": self._s.anthropic_api_key, "anthropic-version": "2023-06-01"},
                json={"model": self.model, "max_tokens": max_tokens, "temperature": 0, "system": system,
                      "messages": [{"role": "user", "content": user}]},
            )
            r.raise_for_status()
            return "".join(b.get("text", "") for b in r.json()["content"])


def get_provider() -> LLMProvider:
    s = get_settings()
    if s.llm_provider == "openai" and s.openai_api_key:
        return OpenAIProvider()
    if s.llm_provider == "anthropic" and s.anthropic_api_key:
        return AnthropicProvider()
    return DemoProvider()


def provider_status() -> dict:
    p = get_provider()
    s = get_settings()
    return {
        "provider": p.name, "model": p.model, "demo_mode": p.is_demo,
        "requested": s.llm_provider,
        "note": "Demo mode: rule-based extraction, no LLM called." if p.is_demo else "Live LLM extraction enabled.",
    }

