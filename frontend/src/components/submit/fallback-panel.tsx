"use client";

import { useRef, useState } from "react";
import { FileUp, Loader2, RotateCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { errMsg } from "@/lib/mutations";
import { parseConversation, jsonToTranscript, MAX_UPLOAD_MB } from "./conversation";
import { ConversationEditor } from "./conversation-input";

/** Paste / upload fallback: supply the conversation text yourself, then re-run extraction on the same submission. */
export function FallbackPanel({ onSubmit, pending, title = "Paste the conversation instead" }: { onSubmit: (text: string) => Promise<unknown>; pending: boolean; title?: string }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | undefined>();
  const fileRef = useRef<HTMLInputElement>(null);

  const loadFile = async (f?: File) => {
    if (!f) return;
    const name = f.name.toLowerCase();
    if (name.endsWith(".pdf")) return setError("PDFs can't be read in the browser here. Open the PDF and copy its text, or start a new submission and upload the PDF there.");
    if (!/\.(txt|md|json)$/.test(name)) return setError("Upload a TXT or JSON file, or paste the text.");
    if (f.size > MAX_UPLOAD_MB * 1024 * 1024) return setError(`File is too large (limit ${MAX_UPLOAD_MB} MB).`);
    const raw = await f.text();
    const t = name.endsWith(".json") ? jsonToTranscript(raw) : raw;
    if (!t) return setError("We couldn't recognise the structure of this JSON file. Paste the conversation text instead.");
    setError(undefined);
    setText(t);
    toast.success(`Loaded ${f.name}`, { description: "Check the preview, then re-run extraction." });
  };

  const run = async () => {
    if (!parseConversation(text).turns.length) return setError("Paste the conversation text, or load a file first.");
    setError(undefined);
    try {
      await onSubmit(text);
    } catch (e) {
      setError(errMsg(e));
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border bg-card p-4 shadow-card sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">{title}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">Open the chat in ChatGPT, copy it, and paste it below, or load a TXT / JSON export. Extraction re-runs on this same submission.</p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}><FileUp /> Load TXT / JSON file</Button>
        <input ref={fileRef} type="file" className="sr-only" tabIndex={-1} accept=".txt,.md,.json" onChange={(e) => { void loadFile(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      <ConversationEditor id="fallback-text" value={text} onChange={(v) => { setText(v); setError(undefined); }} error={error} />
      <div className="flex justify-end">
        <Button type="button" onClick={run} disabled={pending}>{pending ? <><Loader2 className="animate-spin" /> Starting…</> : <><RotateCw /> Re-run extraction</>}</Button>
      </div>
    </div>
  );
}
