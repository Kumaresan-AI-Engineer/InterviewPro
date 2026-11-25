import json

import pytest

from app.ai.embeddings import cosine, hash_embed
from app.ai.ingest import ingest_file, ingest_text, parse_json_conversation, validate_share_url
from app.ai.providers import LLMProvider
from app.ai.schemas import ValidatedQuestion
from app.ai.taxonomy import classify_difficulty, classify_topic


@pytest.mark.parametrize(
    "url,ok",
    [
        ("https://chatgpt.com/share/0123456789abcdef0123", True),
        ("https://chat.openai.com/share/01234567-89ab-cdef-0123-456789abcdef", True),
        ("http://chatgpt.com/share/0123456789abcdef0123", False),  # not https
        ("https://evil.example/share/0123456789abcdef0123", False),  # host not allow-listed
        ("https://chatgpt.com.evil.example/share/0123456789abcdef0123", False),  # look-alike host
        ("https://chatgpt.com/c/0123456789abcdef0123", False),  # private conversation URL, not a share link
        ("https://127.0.0.1/share/0123456789abcdef0123", False),  # SSRF attempt
    ],
)
def test_share_url_validation(url, ok):
    assert validate_share_url(url)[0] is ok


def test_chatgpt_export_mapping_is_ordered_by_current_node():
    export = [{
        "current_node": "c",
        "mapping": {
            "a": {"parent": None, "message": {"author": {"role": "system"}, "content": {"parts": ["ignored"]}}},
            "b": {"parent": "a", "message": {"author": {"role": "user"}, "content": {"parts": ["They asked: What is RAG?"]}}},
            "c": {"parent": "b", "message": {"author": {"role": "assistant"}, "content": {"parts": ["Retrieval augmented generation."]}}},
        },
    }]
    turns = parse_json_conversation(export)
    assert [t.role for t in turns] == ["user", "assistant"]
    assert "RAG" in turns[0].text


def test_file_ingest_errors_are_explicit():
    assert ingest_file("x.json", b"{not json").status == "unparseable"
    assert ingest_file("x.json", b"[]").status == "unparseable"
    assert ingest_file("x.exe", b"MZ").status == "unsupported"
    ok = ingest_file("notes.txt", b"You said:\nhello?\nChatGPT said:\nhi")
    assert ok.status == "ok" and [t.role for t in ok.turns] == ["user", "assistant"]


def test_plain_text_without_markers_becomes_single_note():
    res = ingest_text("Round 1: they asked me: \"What is a decorator in Python?\" I said it wraps a function.")
    assert len(res.turns) == 1 and res.turns[0].role == "user"


def test_embeddings_capture_paraphrases_and_synonyms():
    a = hash_embed("What is the GIL in Python?")
    b = hash_embed("Explain the Global Interpreter Lock in Python")
    c = hash_embed("Design a URL shortener")
    assert cosine(a, a) == pytest.approx(1.0, abs=1e-6)
    assert cosine(hash_embed("What is a large language model?"), hash_embed("Explain LLMs")) > cosine(a, c)
    assert cosine(a, c) < 0.3
    assert cosine(a, b) > cosine(a, c)


def test_classifiers():
    assert classify_topic("How does FastAPI dependency injection work with Depends?")[0] == "FastAPI"
    assert classify_topic("Explain the aggregation pipeline in MongoDB")[0] == "MongoDB"
    assert classify_difficulty("Design a distributed rate limiter at scale", "System Design") == "Hard"
    assert classify_difficulty("What is a tuple?", "Python") == "Easy"


def test_validated_question_rejects_bad_llm_output():
    with pytest.raises(ValueError):
        ValidatedQuestion(question_text="short", topic="Python", difficulty="Easy", round_number=1, confidence=0.5)  # too short
    with pytest.raises(ValueError):
        ValidatedQuestion(question_text="What is Python used for in industry?", topic="Cooking", difficulty="Easy", round_number=1, confidence=0.5)
    with pytest.raises(ValueError):
        ValidatedQuestion(question_text="What is Python used for in industry?", topic="Python", difficulty="Easy", round_number=1, confidence=1.7)


class FakeLLM(LLMProvider):
    """Stands in for a real model to exercise the LLM extraction + validation path without network access."""

    name, model, is_demo = "fake", "fake-1", False

    def __init__(self, payloads: list[str]):
        self.payloads, self.calls = payloads, 0

    async def _complete(self, system: str, user: str, max_tokens: int = 6000) -> str:
        out = self.payloads[min(self.calls, len(self.payloads) - 1)]
        self.calls += 1
        return out


@pytest.mark.asyncio
async def test_llm_provider_parses_fenced_json_and_retries_once():
    good = {"questions": [{"question_text": "What is the CAP theorem?", "original_answer": "Pick two", "improved_answer": "Better", "topic": "system design",
                           "difficulty": "hard", "round_number": 2, "kind": "Reported", "confidence": 0.9, "source_ref": {"turn_index": 1, "excerpt": "x"}}],
            "detected_rounds": [{"number": 2, "name": "System Design"}]}
    llm = FakeLLM(["this is not json at all", "```json\n" + json.dumps(good) + "\n```"])
    from app.ai.schemas import Turn

    raw = await llm.extract_questions([Turn(index=0, role="user", text="They asked about CAP theorem")])
    assert llm.calls == 2  # first malformed response retried once
    assert raw.questions[0].question_text.startswith("What is the CAP")
    vq = ValidatedQuestion(**{**raw.questions[0].model_dump(exclude={"round_name", "is_coding"}), "topic": "System Design", "difficulty": "Hard"})
    assert vq.kind == "reported" and vq.topic == "System Design"


@pytest.mark.asyncio
async def test_llm_provider_fails_loudly_when_output_stays_invalid():
    from app.ai.schemas import Turn

    with pytest.raises(RuntimeError):
        await FakeLLM(["nope", "still nope"]).extract_questions([Turn(index=0, role="user", text="x")])
