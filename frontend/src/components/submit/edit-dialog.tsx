"use client";

import { useState } from "react";
import { Loader2, MessageSquareQuote, ShieldAlert, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { errMsg } from "@/lib/mutations";
import { useTaxonomy } from "@/lib/queries";
import { useReviewActions, type QuestionEdit } from "@/lib/queries-submit";
import type { Difficulty, Question } from "@/lib/types";
import { Field, NativeSelect } from "@/components/common/controls";

const areaCls =
  "block w-full resize-y rounded-lg border border-input bg-card p-3 text-[13px] leading-relaxed shadow-card outline-none transition-colors placeholder:text-muted-foreground hover:border-ring/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 dark:bg-input/30";

export function EditQuestionDialog({ q, jobId, rounds, onClose }: { q: Question | null; jobId: string; rounds: { round_number: number; name: string }[]; onClose: () => void }) {
  return (
    <Dialog open={!!q} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        {q && <Form key={q.id} q={q} jobId={jobId} rounds={rounds} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function Form({ q, jobId, rounds, onClose }: { q: Question; jobId: string; rounds: { round_number: number; name: string }[]; onClose: () => void }) {
  const tax = useTaxonomy();
  const { edit } = useReviewActions(jobId);
  const [f, setF] = useState({
    question_text: q.question_text, topic: q.topic, difficulty: q.difficulty as Difficulty, round_number: q.round_number, is_coding: q.is_coding,
    original_answer: q.original_answer ?? "", improved_answer: q.improved_answer ?? "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const origChanged = f.original_answer !== (q.original_answer ?? "");

  const save = () => {
    const e: Record<string, string> = {};
    if (f.question_text.trim().length < 8) e.question_text = "The question needs at least 8 characters.";
    if (f.question_text.length > 1500) e.question_text = "Keep the question under 1,500 characters.";
    if (f.original_answer.length > 8000) e.original_answer = "Keep answers under 8,000 characters.";
    if (f.improved_answer.length > 8000) e.improved_answer = "Keep answers under 8,000 characters.";
    setErrors(e);
    if (Object.keys(e).length) return;
    const changes: Omit<QuestionEdit, "id"> = {};
    if (f.question_text.trim() !== q.question_text) changes.question_text = f.question_text.trim();
    if (f.topic !== q.topic) changes.topic = f.topic;
    if (f.difficulty !== q.difficulty) changes.difficulty = f.difficulty;
    if (f.round_number !== q.round_number) changes.round_number = f.round_number;
    if (f.is_coding !== q.is_coding) changes.is_coding = f.is_coding;
    if (origChanged) changes.original_answer = f.original_answer;
    if (f.improved_answer !== (q.improved_answer ?? "")) changes.improved_answer = f.improved_answer;
    if (!Object.keys(changes).length) { toast.info("No changes to save"); return onClose(); }
    edit.mutate({ id: q.id, ...changes }, { onSuccess: () => { toast.success("Question updated", { description: "The edit was recorded in the audit log." }); onClose(); }, onError: (err) => toast.error(errMsg(err)) });
  };

  const topics = tax.data?.topics ?? [q.topic];
  const roundOpts = Array.from(new Set([...rounds.map((r) => r.round_number), q.round_number])).sort((a, b) => a - b).map((n) => ({ value: String(n), label: rounds.find((r) => r.round_number === n)?.name ? `Round ${n} · ${rounds.find((r) => r.round_number === n)!.name}` : `Round ${n}` }));

  return (
    <>
      <DialogHeader>
        <DialogTitle className="text-base">Edit question</DialogTitle>
        <DialogDescription>Correct what the extractor got wrong. Your original extraction is kept for the audit trail.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-4">
        <Field label="Question" htmlFor="eq-text" error={errors.question_text}>
          <textarea id="eq-text" rows={3} className={areaCls} value={f.question_text} onChange={(e) => setF({ ...f, question_text: e.target.value })} aria-invalid={!!errors.question_text} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Topic" htmlFor="eq-topic"><NativeSelect id="eq-topic" value={f.topic} onChange={(v) => setF({ ...f, topic: v })} options={topics} /></Field>
          <Field label="Round" htmlFor="eq-round"><NativeSelect id="eq-round" value={String(f.round_number)} onChange={(v) => setF({ ...f, round_number: Number(v) })} options={roundOpts} /></Field>
          <div className="space-y-1.5">
            <p className="text-xs font-medium">Difficulty</p>
            <div role="radiogroup" aria-label="Difficulty" className="inline-flex h-9 w-full rounded-lg border bg-muted/60 p-0.5">
              {(tax.data?.difficulties ?? ["Easy", "Medium", "Hard"]).map((d) => (
                <button key={d} type="button" role="radio" aria-checked={f.difficulty === d} onClick={() => setF({ ...f, difficulty: d })}
                  className={cn("flex-1 rounded-md text-xs font-medium transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring/50", f.difficulty === d ? "bg-card text-foreground shadow-card" : "text-muted-foreground hover:text-foreground")}>{d}</button>
              ))}
            </div>
          </div>
        </div>
        <label className="flex items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2.5 text-sm">
          <span><span className="font-medium">Coding question</span><span className="block text-xs text-muted-foreground">Requires writing code or solving an algorithmic problem.</span></span>
          <Switch checked={f.is_coding} onCheckedChange={(v) => setF({ ...f, is_coding: v })} aria-label="Coding question" />
        </label>

        <div className="space-y-1.5">
          <label htmlFor="eq-orig" className="flex items-center gap-1.5 text-xs font-semibold"><MessageSquareQuote className="size-3.5 text-muted-foreground" /> Original answer <span className="font-normal text-muted-foreground">· what the developer actually said</span></label>
          <textarea id="eq-orig" rows={4} className={areaCls} value={f.original_answer} onChange={(e) => setF({ ...f, original_answer: e.target.value })} placeholder="No original answer was reported." aria-invalid={!!errors.original_answer} />
          {errors.original_answer && <p className="text-xs text-destructive" role="alert">{errors.original_answer}</p>}
        </div>
        {origChanged && (
          <p className="-mt-2 flex gap-2 rounded-lg border border-amber-200/80 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-400/20 dark:bg-amber-500/10 dark:text-amber-200" role="status">
            <ShieldAlert className="mt-0.5 size-3.5 shrink-0" /> <span>You&apos;re editing the developer&apos;s <b>original</b> answer. This is recorded in the audit log. Only fix transcription mistakes; put improvements in the AI-improved answer below.</span>
          </p>
        )}
        <div className="space-y-1.5">
          <label htmlFor="eq-imp" className="flex items-center gap-1.5 text-xs font-semibold text-accent-foreground"><Sparkles className="size-3.5" /> AI-improved answer <span className="font-normal text-muted-foreground">· suggestion, kept separate</span></label>
          <textarea id="eq-imp" rows={4} className={areaCls} value={f.improved_answer} onChange={(e) => setF({ ...f, improved_answer: e.target.value })} placeholder="No improved answer yet." aria-invalid={!!errors.improved_answer} />
          {errors.improved_answer && <p className="text-xs text-destructive" role="alert">{errors.improved_answer}</p>}
        </div>
      </div>
      <DialogFooter className="-mx-4 -mb-4 gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onClose} disabled={edit.isPending}>Cancel</Button>
        <Button type="button" onClick={save} disabled={edit.isPending}>{edit.isPending ? <><Loader2 className="animate-spin" /> Saving…</> : "Save changes"}</Button>
      </DialogFooter>
    </>
  );
}
