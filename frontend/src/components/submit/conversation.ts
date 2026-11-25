// Client-side helpers for conversation text: share-link validation and a transcript parser that mirrors the server's role markers.

export interface Turn { index: number; role: "user" | "assistant"; text: string }
export interface ParsedConversation { turns: Turn[]; users: number; assistants: number; chars: number; words: number; hasMarkers: boolean }

const MARKER = /^\s*(?:#{1,3}\s*)?\**\s*(You said|ChatGPT said|User|You|Me|Human|Candidate|Developer|Assistant|ChatGPT|AI|GPT|Bot)\s*\**\s*[:：]?\s*\**\s*$|^\s*\**\s*(You said|ChatGPT said|User|You|Me|Human|Candidate|Developer|Assistant|ChatGPT|AI|GPT|Bot)\s*\**\s*[:：]\s*\**\s*(.+)$/i;
const USER_NAMES = new Set(["you said", "user", "you", "me", "human", "candidate", "developer"]);

export function parseConversation(raw: string): ParsedConversation {
  const text = raw.replace(/\r\n?/g, "\n").trim();
  const chars = text.length;
  const words = text ? text.split(/\s+/).length : 0;
  if (!text) return { turns: [], users: 0, assistants: 0, chars, words, hasMarkers: false };
  const acc: { role: "user" | "assistant"; lines: string[] }[] = [];
  let cur: { role: "user" | "assistant"; lines: string[] } | null = null;
  for (const line of text.split("\n")) {
    const m = MARKER.exec(line);
    if (m) {
      const name = (m[1] ?? m[2] ?? "").toLowerCase();
      cur = { role: USER_NAMES.has(name) ? "user" : "assistant", lines: m[3] ? [m[3]] : [] };
      acc.push(cur);
    } else if (cur) cur.lines.push(line);
  }
  if (!acc.length) return { turns: [{ index: 0, role: "user", text }], users: 1, assistants: 0, chars, words, hasMarkers: false };
  const turns = acc.map((t) => ({ role: t.role, text: t.lines.join("\n").trim() })).filter((t) => t.text).map((t, index) => ({ index, ...t }));
  return { turns, users: turns.filter((t) => t.role === "user").length, assistants: turns.filter((t) => t.role === "assistant").length, chars, words, hasMarkers: true };
}

const SHARE_HOSTS = new Set(["chatgpt.com", "www.chatgpt.com", "chat.openai.com"]);
const SHARE_PATH = /^\/share\/(?:e\/)?[0-9a-fA-F-]{16,64}\/?$/;

/** Mirrors the backend check. Returns an error message, or null when the link is acceptable. */
export function validateShareUrl(input: string): string | null {
  const v = input.trim();
  if (!v) return "Paste the public share link of your ChatGPT conversation.";
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    return "That does not look like a valid URL.";
  }
  if (u.protocol !== "https:") return "Only https:// ChatGPT share links are supported.";
  if (!SHARE_HOSTS.has(u.hostname.toLowerCase())) return "Only public chatgpt.com / chat.openai.com share links are supported.";
  if (!SHARE_PATH.test(u.pathname)) return "Expected a link like https://chatgpt.com/share/<id>.";
  return null;
}

export const MAX_UPLOAD_MB = 8;
export const ACCEPTED_EXT = [".txt", ".json", ".pdf", ".md"];

export function validateFile(f: File): string | null {
  const name = f.name.toLowerCase();
  if (!ACCEPTED_EXT.some((e) => name.endsWith(e))) return "Unsupported file type. Upload a TXT, JSON or PDF file.";
  if (f.size > MAX_UPLOAD_MB * 1024 * 1024) return `File is too large (${(f.size / 1048576).toFixed(1)} MB). The limit is ${MAX_UPLOAD_MB} MB.`;
  if (f.size === 0) return "This file is empty.";
  return null;
}

export const fileSize = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);

export const STATUS_OPTIONS: { value: string; label: string; hint: string }[] = [
  { value: "selected", label: "Selected", hint: "Got an offer or moved forward" },
  { value: "rejected", label: "Not selected", hint: "Did not clear the process" },
  { value: "in_progress", label: "In progress", hint: "More rounds to go" },
  { value: "pending", label: "Awaiting result", hint: "Waiting to hear back" },
  { value: "offer_declined", label: "Offer declined", hint: "Received an offer, declined" },
];

/** Best-effort conversion of a JSON chat export (array/obj of {role, content}) into "You said / ChatGPT said" text. Returns null if the shape is not recognised. */
export function jsonToTranscript(raw: string): string | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  const asText = (c: unknown): string => {
    if (typeof c === "string") return c;
    if (Array.isArray(c)) return c.map(asText).filter(Boolean).join("\n");
    if (c && typeof c === "object") {
      const o = c as Record<string, unknown>;
      return asText(o.text ?? o.parts ?? o.content ?? "");
    }
    return "";
  };
  let msgs: unknown[] | null = null;
  if (Array.isArray(data)) msgs = data;
  else if (data && typeof data === "object") {
    const o = data as Record<string, unknown>;
    if (Array.isArray(o.messages)) msgs = o.messages;
    else if (o.mapping && typeof o.mapping === "object") msgs = Object.values(o.mapping as object).map((n) => (n as { message?: unknown }).message).filter(Boolean);
  }
  if (!msgs) return null;
  const out: string[] = [];
  for (const m of msgs) {
    if (!m || typeof m !== "object") continue;
    const o = m as Record<string, unknown>;
    const role = String((o.author as { role?: string } | undefined)?.role ?? o.role ?? "").toLowerCase();
    const text = asText(o.content ?? o.text).trim();
    if (!text || (role !== "user" && role !== "assistant")) continue;
    out.push(`${role === "user" ? "You said:" : "ChatGPT said:"}\n${text}`);
  }
  return out.length ? out.join("\n\n") : null;
}
