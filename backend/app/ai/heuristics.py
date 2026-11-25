"""Deterministic, rule-based extraction used by the *demo* provider (no LLM involved).

It parses the REAL submitted conversation - it does not return canned data - but it is a heuristic,
so results are labelled "demo-heuristic" everywhere and confidence scores are conservative.
"""

from __future__ import annotations

import re

from .schemas import RawExtractedQuestion, RawExtraction, SourceRef, Turn
from .taxonomy import classify_round_type

_ROUND_RE = re.compile(
    r"(?:\bround\s*(?P<n>\d+|one|two|three|four|five|final)\b|\b(?P<ord>first|second|third|fourth|fifth|final)\s+round\b)[\s:\-–—,.)]*(?P<name>[A-Za-z][A-Za-z /&-]{0,40})?",
    re.IGNORECASE,
)
_WORD_NUM = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "first": 1, "second": 2, "third": 3, "fourth": 4, "fifth": 5, "final": 99}
_PROMPT_CUES = re.compile(r"\b(give me|suggest|generate|create|mock|practice question|can you (?:ask|quiz|give)|quiz me|more questions|similar questions)\b", re.I)
_ASKED_CUES = re.compile(r"\b(asked|interviewer|question was|they wanted|follow[- ]?up|cross[- ]?question|was asked|next question|then asked|q\d*[:.)])", re.I)
_ANSWER_CUE = re.compile(r"(?:^|\n|\.\s+|\s)(?:my answer(?: was)?|i answered|i said|i told them|i replied|my response(?: was)?|answer|ans|a)\s*[:\-–]\s*|(?:^|\s)(?:i answered|i said|i told them|i replied|my answer was)\s+(?:that\s+)?", re.I)
_Q_LINE = re.compile(r"^\s*(?:[-*•]|\d+[.)]|q\d*[:.)])?\s*(.+\?)\s*$", re.I)
_Q_PREFIX = re.compile(r"^\s*(?:q\d*\s*[:.)-]\s*|\d+[.)]\s*|[-*•]\s*)", re.I)
_FOLLOWUP_CUE = re.compile(r"follow[- ]?up|cross[- ]?question|then (?:they|he|she) asked|and then|as a follow", re.I)
_CHATTER = re.compile(r"^(?:great|nice|good|awesome|sure|absolutely|of course|here'?s|here is|that'?s a)\b[^\n]{0,80}\n+", re.I)
_IMPERATIVE = re.compile(r"^\s*(?:write|implement|design|find|given|reverse|create|build|explain|describe|solve|code|print|merge|check|return|count|sort)\b", re.I)
_LEAD_SAID = re.compile(r"^(?:i\s+(?:said|answered|told them|replied)\s+(?:that\s+)?)", re.I)
_STOP = set("a an the of to in on for and or is are was were be do does did what why how which when who with by from at as it this that you your can could would should".split())


def _tok(s: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9_+#.]+", s.lower()) if w not in _STOP and len(w) > 2}


def _jaccard(a: set[str], b: set[str]) -> float:
    return len(a & b) / len(a | b) if a and b else 0.0


def _clean_q(q: str) -> str:
    q = _Q_PREFIX.sub("", q).strip().strip('"“”\'`*_ ')
    q = re.sub(r"^(?:they asked(?: me)?|the question was|he asked|she asked|asked me|then they asked(?: me)?|next question)\s*[:,\-–]?\s*", "", q, flags=re.I)
    q = q.strip().strip('"“”\'`*_ ')
    return q[:1].upper() + q[1:] if q else q


def _clean_answer(a: str, limit: int = 1800) -> str:
    a = _CHATTER.sub("", a.strip())
    a = re.sub(r"\n{3,}", "\n\n", a).strip()
    return a[:limit].rstrip()


def _split_blocks(text: str) -> list[str]:
    parts = re.split(r"\n(?=\s*(?:#{1,4}\s|\*\*[^\n]{3,}\*\*\s*\n|\d+[.)]\s+\*\*|Q\d+[:.)]|\*\*Q\d))", text)
    return [p.strip() for p in parts if p.strip()]


def _detect_round(text: str) -> tuple[int | None, str | None]:
    m = _ROUND_RE.search(text)
    if not m:
        return None, None
    raw = (m.group("n") or m.group("ord") or "").lower()
    num = int(raw) if raw.isdigit() else _WORD_NUM.get(raw)
    name = (m.group("name") or "").strip(" -–—:,.")
    # trim trailing sentence noise from the heading name
    name = re.split(r"\b(?:they|we|i|the|and|was|were|where|which|with)\b", name, maxsplit=1, flags=re.I)[0].strip(" -–—:,.") or None
    return (None if num == 99 else num), name


def _questions_in(text: str) -> list[tuple[str, int, int]]:
    """Return [(question, start, end)] for question-like lines/sentences in a turn."""
    out: list[tuple[str, int, int]] = []
    pos = 0
    for line in text.split("\n"):
        start = pos
        pos += len(line) + 1
        stripped = line.strip()
        if not stripped:
            continue
        # quoted questions inside prose: They asked me: "What is X?"
        quoted = [
            qm for qm in re.finditer(r'["“]([^"“”]{12,300})["”]', stripped)
            if qm.group(1).rstrip().endswith("?") or _IMPERATIVE.match(qm.group(1))
        ]
        for qm in quoted:
            out.append((_clean_q(qm.group(1)), start + qm.start(), start + qm.end()))
        if quoted:
            continue
        m = _Q_LINE.match(stripped)
        if m:
            q = m.group(1)
            # split prose "... asked me: <question>?" into the question part
            if ":" in q and _ASKED_CUES.search(q.split(":", 1)[0]):
                q = q.split(":", 1)[1]
            elif len(q) > 220:
                sentences = re.split(r"(?<=[.!])\s+", q)
                q = next((x for x in reversed(sentences) if x.endswith("?")), q)
            q = _clean_q(q)
            if len(q) >= 12:
                out.append((q, start, start + len(line)))
    return out


def extract_demo(turns: list[Turn]) -> RawExtraction:
    questions: list[RawExtractedQuestion] = []
    rounds_seen: dict[int, str] = {}
    current_round, current_round_name = 1, None
    last_main: RawExtractedQuestion | None = None

    for ti, turn in enumerate(turns):
        if turn.role == "user":
            rn, rname = _detect_round(turn.text)
            if rn:
                current_round, current_round_name = rn, rname
                rounds_seen.setdefault(rn, rname or "")
            if _PROMPT_CUES.search(turn.text) and not _ASKED_CUES.search(turn.text):
                continue  # developer prompt asking ChatGPT for content: not an interview question
            qs = _questions_in(turn.text)
            if not qs:
                continue
            reply = next((t for t in turns[ti + 1 :] if t.role == "assistant"), None)
            blocks = _split_blocks(reply.text) if reply else []
            asked_ctx = bool(_ASKED_CUES.search(turn.text)) or current_round_name is not None or rn is not None
            for qi, (q, s, e) in enumerate(qs):
                pre = turn.text[max(0, s - 60) : s]
                is_followup = bool(_FOLLOWUP_CUE.search(pre)) and last_main is not None
                if is_followup and last_main is not None:
                    last_main.follow_ups.append(q)  # recorded on the parent AND kept as its own question (it has its own answer)
                nxt_start = qs[qi + 1][1] if qi + 1 < len(qs) else len(turn.text)
                tail = turn.text[e:nxt_start]
                orig = None
                am = _ANSWER_CUE.search(tail)
                if am:
                    cand = tail[am.end() :].strip()
                    cand = re.split(r"\n\s*\n|(?<=[.!])\s+(?:Then|Next|After that|Follow)", cand, maxsplit=1)[0]
                    cand = _LEAD_SAID.sub("", cand.strip())
                    if len(cand) > 12:
                        orig = cand[:1500]
                improved = None
                if reply:
                    if len(qs) == 1:
                        improved = _clean_answer(reply.text)
                    elif blocks:
                        qt = _tok(q)
                        scored = sorted(((_jaccard(qt, _tok(b[:300])), i) for i, b in enumerate(blocks)), reverse=True)
                        if scored and scored[0][0] >= 0.12:
                            improved = _clean_answer(blocks[scored[0][1]])
                rn_for_q = current_round
                conf = 0.5 + (0.15 if asked_ctx else 0) + (0.15 if improved else 0) + (0.1 if orig else 0)
                rq = RawExtractedQuestion(
                    question_text=q, original_answer=orig, improved_answer=improved, round_number=rn_for_q, round_name=current_round_name,
                    kind="reported", confidence=min(conf, 0.92), source_ref=SourceRef(turn_index=ti, excerpt=turn.text[max(0, s) : s + 160].strip()),
                )
                questions.append(rq)
                if not is_followup:
                    last_main = rq
                rounds_seen.setdefault(rn_for_q, current_round_name or "")
        else:  # assistant turn: look for ChatGPT-generated practice questions after a developer prompt
            prev = turns[ti - 1] if ti > 0 else None
            if prev and prev.role == "user" and _PROMPT_CUES.search(prev.text):
                for q, s, _e in _questions_in(turn.text)[:12]:
                    questions.append(RawExtractedQuestion(
                        question_text=q, round_number=current_round, kind="practice", confidence=0.4,
                        source_ref=SourceRef(turn_index=ti, excerpt=turn.text[s : s + 160].strip()),
                    ))

    detected = [{"number": n, "name": rounds_seen[n] or ""} for n in sorted(rounds_seen)]
    for d in detected:
        if not d["name"]:
            d["name"] = classify_round_type(" ".join(q.question_text for q in questions if q.round_number == d["number"])) + " Round"
    return RawExtraction(questions=questions, detected_rounds=detected,
                         notes="Rule-based extraction (demo mode). Configure an LLM provider for model-based extraction.")
