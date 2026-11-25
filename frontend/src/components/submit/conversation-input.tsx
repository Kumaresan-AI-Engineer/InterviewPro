"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Bot, Eraser, FileText, FileUp, Loader2, MessagesSquare, Sparkles, UploadCloud, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useSampleConversation } from "@/lib/queries-submit";
import { errMsg } from "@/lib/mutations";
import { ACCEPTED_EXT, MAX_UPLOAD_MB, fileSize, parseConversation, validateFile } from "./conversation";

/* ───────────────────────── Preview ───────────────────────── */

export function ConversationPreview({ text, className, maxHeight = 420 }: { text: string; className?: string; maxHeight?: number }) {
  const parsed = useMemo(() => parseConversation(text), [text]);
  return (
    <div className={cn("flex min-h-0 flex-col overflow-hidden rounded-xl border bg-muted/30", className)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b bg-card/60 px-3.5 py-2.5">
        <span className="flex items-center gap-1.5 text-xs font-semibold"><MessagesSquare className="size-3.5 text-primary" /> Conversation preview</span>
        <span className="text-[11px] text-muted-foreground tabular-nums">
          {parsed.turns.length} {parsed.turns.length === 1 ? "turn" : "turns"} · {parsed.users} you · {parsed.assistants} ChatGPT · {parsed.chars.toLocaleString()} chars
        </span>
      </div>
      <div className="no-scrollbar space-y-2.5 overflow-y-auto p-3.5" style={{ maxHeight }} aria-live="polite">
        {parsed.turns.length === 0 ? (
          <div className="grid place-items-center gap-2 px-4 py-12 text-center">
            <div className="grid size-10 place-items-center rounded-xl bg-accent text-accent-foreground"><MessagesSquare className="size-4" /></div>
            <p className="text-sm font-medium">Nothing to preview yet</p>
            <p className="max-w-xs text-xs text-muted-foreground">Paste your conversation on the left. We detect &ldquo;You said:&rdquo; / &ldquo;ChatGPT said:&rdquo; markers and show each message here.</p>
          </div>
        ) : (
          <>
            {!parsed.hasMarkers && (
              <p className="rounded-lg border border-amber-200/80 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-400/20 dark:bg-amber-500/10 dark:text-amber-200">
                No speaker markers detected, so this is treated as a single note from you. For best results include &ldquo;You said:&rdquo; and &ldquo;ChatGPT said:&rdquo; lines.
              </p>
            )}
            {parsed.turns.map((t) => (
              <div key={t.index} className={cn("flex gap-2", t.role === "user" ? "flex-row" : "flex-row-reverse")}>
                <span className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-full", t.role === "user" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground ring-1 ring-border")}>
                  {t.role === "user" ? <UserRound className="size-3" /> : <Bot className="size-3" />}
                </span>
                <div className={cn("min-w-0 max-w-[88%] rounded-2xl px-3 py-2 text-[12.5px] leading-relaxed", t.role === "user" ? "rounded-tl-sm bg-card ring-1 ring-primary/20" : "rounded-tr-sm bg-card ring-1 ring-border")}>
                  <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{t.role === "user" ? "You" : "ChatGPT"} · #{t.index + 1}</p>
                  <p className="line-clamp-6 whitespace-pre-wrap break-words text-foreground/90">{t.text}</p>
                </div>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

/* ───────────────────────── Paste editor ───────────────────────── */

export function ConversationEditor({ value, onChange, error, rows = 12, id = "conversation-text" }: { value: string; onChange: (v: string) => void; error?: string; rows?: number; id?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const sample = useSampleConversation();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 280), 560)}px`;
  }, [value]);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor={id} className="text-xs font-medium">Conversation text</label>
          <div className="flex items-center gap-1.5">
            <Button
              type="button" variant="outline" size="sm" disabled={sample.isPending}
              onClick={() => sample.mutate(undefined, { onSuccess: (d) => { onChange(d.text); toast.success("Sample conversation loaded", { description: "Synthetic demo transcript. Not a real interview." }); }, onError: (e) => toast.error(errMsg(e)) })}
            >
              {sample.isPending ? <Loader2 className="animate-spin" /> : <Sparkles />} Use sample conversation
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={!value} onClick={() => onChange("")}><Eraser /> Clear</Button>
          </div>
        </div>
        <textarea
          ref={ref}
          id={id}
          rows={rows}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          spellCheck={false}
          aria-invalid={!!error}
          aria-describedby={`${id}-help`}
          placeholder={"You said:\nThe first question they asked me was: \"…\"\n\nChatGPT said:\n…"}
          className={cn(
            "block w-full resize-none rounded-xl border border-input bg-card p-3.5 font-mono text-[12.5px] leading-relaxed shadow-card outline-none transition-colors placeholder:text-muted-foreground/70 hover:border-ring/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 dark:bg-input/30",
            error && "border-destructive/60",
          )}
          style={{ minHeight: 280 }}
        />
        {error ? <p className="text-xs text-destructive" role="alert">{error}</p> : <p id={`${id}-help`} className="text-xs text-muted-foreground">Copy the whole chat from ChatGPT and paste it here. Markers such as &ldquo;You said:&rdquo; and &ldquo;ChatGPT said:&rdquo; are detected automatically.</p>}
      </div>
      <ConversationPreview text={value} maxHeight={520} className="min-h-[280px]" />
    </div>
  );
}

/* ───────────────────────── File drop zone ───────────────────────── */

export function FileDrop({ file, onFile, error, compact }: { file: File | null; onFile: (f: File | null) => void; error?: string; compact?: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [localError, setLocalError] = useState<string | undefined>();
  const [previewOf, setPreviewOf] = useState<{ file: File; text: string } | null>(null);
  const preview = previewOf && previewOf.file === file ? previewOf.text : null;

  useEffect(() => {
    if (!file || !/\.(txt|md|json)$/i.test(file.name)) return;
    let cancelled = false;
    file.slice(0, 2400).text().then((t) => { if (!cancelled) setPreviewOf({ file, text: t.split("\n").slice(0, 12).join("\n") }); }).catch(() => {});
    return () => { cancelled = true; };
  }, [file]);

  const take = (f?: File | null) => {
    if (!f) return;
    const err = validateFile(f);
    setLocalError(err ?? undefined);
    if (!err) onFile(f);
  };
  const shownError = localError ?? error;

  return (
    <div className="space-y-3">
      {!file ? (
        <div
          role="button"
          tabIndex={0}
          aria-label="Upload a conversation file. Drop a file here or press Enter to browse."
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inputRef.current?.click(); } }}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files?.[0]); }}
          className={cn(
            "group relative grid cursor-pointer place-items-center overflow-hidden rounded-2xl border-2 border-dashed px-6 text-center outline-none transition-all focus-visible:ring-3 focus-visible:ring-ring/40",
            compact ? "py-8" : "py-14",
            over ? "scale-[1.01] border-primary bg-accent" : "bg-card/60 hover:border-primary/50 hover:bg-accent/40",
            shownError && !over && "border-destructive/50",
          )}
        >
          <div className="bg-dots pointer-events-none absolute inset-0 opacity-40 [mask-image:radial-gradient(closest-side,black,transparent)]" />
          <div className="relative flex flex-col items-center gap-2.5">
            <div className={cn("grid size-12 place-items-center rounded-2xl bg-accent text-accent-foreground ring-1 ring-primary/10 transition-transform", over && "-translate-y-1 scale-110")}>
              <UploadCloud className="size-5" />
            </div>
            <p className="text-sm font-semibold">{over ? "Release to upload" : "Drag & drop your conversation file"}</p>
            <p className="text-xs text-muted-foreground">or <span className="font-medium text-primary underline-offset-2 group-hover:underline">browse your computer</span> · TXT, JSON or PDF · up to {MAX_UPLOAD_MB} MB</p>
          </div>
          <input ref={inputRef} type="file" className="sr-only" tabIndex={-1} accept={ACCEPTED_EXT.join(",")} onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
          <div className="flex items-center gap-3 p-3.5">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground"><FileText className="size-4.5" /></div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{file.name}</p>
              <p className="text-xs text-muted-foreground">{fileSize(file.size)} · {file.name.split(".").pop()?.toUpperCase()}</p>
            </div>
            <Button type="button" variant="ghost" size="sm" onClick={() => { setLocalError(undefined); onFile(null); }} aria-label={`Remove ${file.name}`}><X /> Remove</Button>
          </div>
          {preview ? (
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words border-t bg-muted/30 p-3.5 font-mono text-[11.5px] leading-relaxed text-foreground/80">{preview}{file.size > 2400 ? "\n…" : ""}</pre>
          ) : (
            <p className="flex items-center gap-1.5 border-t bg-muted/30 px-3.5 py-2.5 text-xs text-muted-foreground"><FileUp className="size-3.5" /> {file.name.toLowerCase().endsWith(".pdf") ? "PDF text is read on the server. No preview here." : "Reading preview…"}</p>
          )}
        </div>
      )}
      {shownError && <p className="text-xs text-destructive" role="alert">{shownError}</p>}
    </div>
  );
}
