"""Conversation ingestion + normalisation.

Supports: pasted text (ChatGPT copy-paste / "User:" "Assistant:" transcripts), ChatGPT JSON exports,
generic {role, content} JSON, TXT, PDF, and public ChatGPT share links (best-effort, never bypassing access controls).
"""

from __future__ import annotations

import html
import io
import json
import re
from dataclasses import dataclass
from urllib.parse import urlparse

import httpx

from ..core.config import get_settings
from .schemas import Turn

ALLOWED_SHARE_HOSTS = {"chatgpt.com", "www.chatgpt.com", "chat.openai.com"}
SHARE_PATH = re.compile(r"^/share/(?:e/)?[0-9a-fA-F-]{16,64}/?$")
MAX_HTML_BYTES = 3_000_000

_MARKER = re.compile(
    r"^\s*(?:#{1,3}\s*)?\**\s*(You said|ChatGPT said|User|You|Me|Human|Candidate|Developer|Assistant|ChatGPT|AI|GPT|Bot)\s*\**\s*[:：]?\s*\**\s*$|"
    r"^\s*\**\s*(You said|ChatGPT said|User|You|Me|Human|Candidate|Developer|Assistant|ChatGPT|AI|GPT|Bot)\s*\**\s*[:：]\s*\**\s*(.+)$",
    re.IGNORECASE,
)
_USER_NAMES = {"you said", "user", "you", "me", "human", "candidate", "developer"}


@dataclass
class IngestResult:
    turns: list[Turn]
    status: str  # ok | empty | inaccessible | unparseable | unsupported
    message: str = ""
    raw_text: str = ""


def normalize_text(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n").replace(" ", " ")
    text = re.sub(r"[ \t]+\n", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def parse_text_transcript(text: str) -> list[Turn]:
    text = normalize_text(text)
    lines = text.split("\n")
    turns: list[tuple[str, list[str]]] = []
    cur_role: str | None = None
    cur: list[str] = []
    for line in lines:
        m = _MARKER.match(line)
        if m:
            name = (m.group(1) or m.group(2) or "").lower()
            inline = m.group(3) if m.lastindex and m.lastindex >= 3 else None
            if cur_role is not None:
                turns.append((cur_role, cur))
            cur_role = "user" if name in _USER_NAMES else "assistant"
            cur = [inline] if inline else []
        else:
            cur.append(line)
    if cur_role is not None:
        turns.append((cur_role, cur))
    if not turns:
        # No role markers: treat the whole text as the developer's notes (single user turn).
        return [Turn(index=0, role="user", text=text)] if text else []
    out: list[Turn] = []
    for role, body in turns:
        body_text = normalize_text("\n".join(body))
        if body_text:
            out.append(Turn(index=len(out), role=role, text=body_text))  # type: ignore[arg-type]
    return out


def _content_to_text(content) -> str:
    if content is None:
        return ""
    if isinstance(content, str):
        return content
    if isinstance(content, dict):
        parts = content.get("parts")
        if isinstance(parts, list):
            return "\n".join(_content_to_text(p) for p in parts if isinstance(p, (str, dict)) and (isinstance(p, str) or p.get("text")))
        return str(content.get("text", ""))
    if isinstance(content, list):
        return "\n".join(_content_to_text(c) for c in content)
    return str(content)


def _mapping_to_messages(mapping: dict, current: str | None = None) -> list[tuple[str, str]]:
    msgs: list[tuple[float, str, str]] = []
    if current and current in mapping:
        chain, node = [], current
        while node:
            chain.append(node)
            node = mapping.get(node, {}).get("parent")
        ids = list(reversed(chain))
        ordered = [mapping[i].get("message") for i in ids]
        return [(m["author"]["role"], _content_to_text(m.get("content"))) for m in ordered if m and m.get("author")]
    for node in mapping.values():
        m = node.get("message")
        if m and m.get("author"):
            msgs.append((m.get("create_time") or 0, m["author"]["role"], _content_to_text(m.get("content"))))
    msgs.sort(key=lambda x: x[0])
    return [(r, t) for _, r, t in msgs]


def parse_json_conversation(data) -> list[Turn]:
    pairs: list[tuple[str, str]] = []

    def handle_conv(conv: dict) -> None:
        if "mapping" in conv:
            pairs.extend(_mapping_to_messages(conv["mapping"], conv.get("current_node")))
        elif isinstance(conv.get("messages"), list):
            handle_list(conv["messages"])

    def handle_list(items: list) -> None:
        for it in items:
            if not isinstance(it, dict):
                continue
            role = it.get("role") or (it.get("author") or {}).get("role") or it.get("sender")
            if role is None:
                continue
            pairs.append((str(role), _content_to_text(it.get("content", it.get("text", it.get("message"))))))

    if isinstance(data, dict):
        handle_conv(data)
    elif isinstance(data, list):
        if data and isinstance(data[0], dict) and ("mapping" in data[0] or "messages" in data[0]):
            for conv in data:
                handle_conv(conv)
        else:
            handle_list(data)
    turns: list[Turn] = []
    for role, text in pairs:
        role = role.lower()
        if role not in ("user", "assistant", "human", "ai", "bot"):
            continue
        text = normalize_text(text)
        if text:
            turns.append(Turn(index=len(turns), role="user" if role in ("user", "human") else "assistant", text=text))
    return turns


def extract_pdf_text(data: bytes) -> str:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data))
    return "\n".join((p.extract_text() or "") for p in reader.pages)


def ingest_file(filename: str, data: bytes) -> IngestResult:
    name = (filename or "").lower()
    try:
        if name.endswith(".pdf"):
            text = extract_pdf_text(data)
            if not text.strip():
                return IngestResult([], "unparseable", "The PDF contains no extractable text (it may be a scanned image). Export as text or paste instead.")
            turns = parse_text_transcript(text)
            return IngestResult(turns, "ok" if turns else "empty", raw_text=normalize_text(text))
        if name.endswith(".json"):
            raw = data.decode("utf-8", errors="replace")
            turns = parse_json_conversation(json.loads(raw))
            if not turns:
                return IngestResult([], "unparseable", "JSON parsed, but no ChatGPT-style messages ({role, content} or mapping) were found.")
            return IngestResult(turns, "ok", raw_text="\n\n".join(f"{t.role}: {t.text}" for t in turns))
        if name.endswith((".txt", ".md", ".log")) or not name:
            text = data.decode("utf-8", errors="replace")
            turns = parse_text_transcript(text)
            return IngestResult(turns, "ok" if turns else "empty", raw_text=normalize_text(text))
    except json.JSONDecodeError as exc:
        return IngestResult([], "unparseable", f"Invalid JSON: {exc.msg}")
    except Exception as exc:  # noqa: BLE001
        return IngestResult([], "unparseable", f"Could not read file: {exc.__class__.__name__}")
    return IngestResult([], "unsupported", "Unsupported file type. Use TXT, JSON or PDF.")


def ingest_text(text: str) -> IngestResult:
    text = normalize_text(text)
    if text[:1] in "[{":
        try:
            turns = parse_json_conversation(json.loads(text))
            if turns:
                return IngestResult(turns, "ok", raw_text=text)
        except json.JSONDecodeError:
            pass
    turns = parse_text_transcript(text)
    return IngestResult(turns, "ok" if turns else "empty", raw_text=text)


def validate_share_url(url: str) -> tuple[bool, str]:
    try:
        p = urlparse(url.strip())
    except ValueError:
        return False, "That does not look like a valid URL."
    if p.scheme != "https":
        return False, "Only https:// ChatGPT share links are supported."
    if (p.hostname or "").lower() not in ALLOWED_SHARE_HOSTS:
        return False, "Only public chatgpt.com / chat.openai.com share links are supported."
    if not SHARE_PATH.match(p.path or ""):
        return False, "Expected a link like https://chatgpt.com/share/<id>."
    return True, ""


def _turns_from_share_html(page: str) -> list[Turn]:
    """Best-effort parse of embedded conversation data in a public share page. Formats change often; failure is expected & handled."""
    m = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', page, re.S)
    if m:
        try:
            data = json.loads(m.group(1))
            sr = data["props"]["pageProps"]["serverResponse"]["data"]
            turns = parse_json_conversation(sr)
            if turns:
                return turns
        except (KeyError, json.JSONDecodeError, TypeError):
            pass
    # Streamed (React Router) payloads embed escaped JSON strings; look for role/parts pairs.
    unescaped = html.unescape(page).replace('\\"', '"').replace("\\\\n", "\n").replace("\\n", "\n")
    found: list[tuple[str, str]] = []
    for mm in re.finditer(r'"role"\s*:\s*"(user|assistant)".{0,400}?"parts"\s*:\s*\[\s*"((?:[^"\\]|\\.){4,}?)"', unescaped, re.S):
        found.append((mm.group(1), mm.group(2)))
    return [Turn(index=i, role=r, text=normalize_text(t)) for i, (r, t) in enumerate(found)]  # type: ignore[arg-type]


async def fetch_share_link(url: str) -> IngestResult:
    s = get_settings()
    ok, msg = validate_share_url(url)
    if not ok:
        return IngestResult([], "unsupported", msg)
    if not s.chatgpt_link_fetch_enabled:
        return IngestResult([], "inaccessible", "Share-link retrieval is disabled on this deployment. Paste the conversation or upload an export instead.")
    host = urlparse(url).hostname
    try:
        async with httpx.AsyncClient(timeout=s.chatgpt_link_timeout_s, follow_redirects=False,
                                     headers={"User-Agent": "InterviewIntelligencePortal/1.0 (public-link reader)"}) as client:
            resp = await client.get(url)
            hops = 0
            while resp.is_redirect and hops < 3:  # follow redirects only to allow-listed hosts (SSRF guard)
                nxt = urlparse(str(resp.headers.get("location")))
                if nxt.hostname and nxt.hostname.lower() not in ALLOWED_SHARE_HOSTS:
                    return IngestResult([], "inaccessible", "The link redirected to an unsupported host.")
                resp = await client.get(resp.headers["location"] if nxt.hostname else f"https://{host}{resp.headers['location']}")
                hops += 1
    except (httpx.HTTPError, OSError) as exc:
        return IngestResult([], "inaccessible", f"Could not reach the link ({exc.__class__.__name__}). Paste the conversation or upload an export instead.")
    if resp.status_code in (401, 403, 404, 429):
        return IngestResult([], "inaccessible", f"The link is not publicly accessible (HTTP {resp.status_code}). Paste the conversation or upload an export instead.")
    if resp.status_code != 200 or len(resp.content) > MAX_HTML_BYTES:
        return IngestResult([], "inaccessible", f"Unexpected response (HTTP {resp.status_code}). Paste the conversation or upload an export instead.")
    turns = _turns_from_share_html(resp.text)
    if not turns:
        return IngestResult([], "unparseable", "The page was reachable but its conversation content could not be read automatically. Paste the conversation or upload an export instead.")
    return IngestResult(turns, "ok", raw_text="\n\n".join(f"{t.role}: {t.text}" for t in turns))
