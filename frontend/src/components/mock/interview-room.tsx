"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, CheckCheck, Code2, Eye, EyeOff, FlagTriangleRight, FlaskConical, Send, Sparkles, Timer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DifficultyBadge, TopicBadge } from "@/components/common/badges";
import { ConfirmDialog } from "@/components/common/controls";
import { errMsg } from "@/lib/mutations";
import { useCompleteMock, useSaveAnswer } from "@/lib/queries-prep";
import type { MockInterview } from "@/lib/types";
import { cn } from "@/lib/utils";

const draftKey = (id: string, i: number) => `iip-mock-draft:${id}:${i}`;
const read = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* storage unavailable */ } };
const words = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);
const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

/** Deliberately dark in both themes: the interview room should feel distinct from the rest of the app. */
const ROOM_BG = "bg-[linear-gradient(135deg,oklch(0.2_0.05_272),oklch(0.27_0.11_282)_55%,oklch(0.3_0.1_300))]";

export function InterviewRoom({ mock }: { mock: MockInterview }) {
  const id = mock.id;
  const total = mock.questions.length;
  const save = useSaveAnswer(id);
  const complete = useCompleteMock(id);

  const saved = useMemo(() => new Map((mock.answers ?? []).map((a) => [a.index, a.answer])), [mock.answers]);
  const [idx, setIdx] = useState(() => {
    const first = mock.questions.findIndex((q) => !(mock.answers ?? []).some((a) => a.index === q.index));
    return first === -1 ? 0 : first;
  });
  const [drafts, setDrafts] = useState<Record<number, string>>(() => {
    const out: Record<number, string> = {};
    for (const q of mock.questions) out[q.index] = read(draftKey(id, q.index)) ?? (mock.answers ?? []).find((a) => a.index === q.index)?.answer ?? "";
    return out;
  });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [showTimer, setShowTimer] = useState(true);
  const [startedAt] = useState(() => {
    const k = `iip-mock-start:${id}`;
    const v = Number(read(k));
    if (v > 0) return v;
    const now = Date.now();
    write(k, String(now));
    return now;
  });
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const elapsed = Math.max(0, Math.floor((now - startedAt) / 1000));

  const q = mock.questions[idx];
  const draft = drafts[q.index] ?? "";
  const savedText = saved.get(q.index) ?? "";
  const answered = saved.has(q.index) && savedText.length > 0;
  const dirty = draft.trim() !== savedText.trim();
  const isLast = idx === total - 1;
  const answeredCount = mock.questions.filter((x) => saved.has(x.index)).length;
  const unsavedDrafts = mock.questions.filter((x) => (drafts[x.index] ?? "").trim() && (drafts[x.index] ?? "").trim() !== (saved.get(x.index) ?? "").trim());
  const taRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const t = setTimeout(() => taRef.current?.focus({ preventScroll: true }), 900);
    return () => clearTimeout(t);
  }, [idx]);

  const setDraft = (v: string) => {
    setDrafts((d) => ({ ...d, [q.index]: v }));
    write(draftKey(id, q.index), v || null);
  };
  const go = (i: number) => setIdx(Math.max(0, Math.min(total - 1, i)));

  const submit = () => {
    const text = draft.trim();
    if (!text || save.isPending) return;
    save.mutate({ index: q.index, answer: text }, {
      onSuccess: () => toast.success("Answer saved", { description: `Question ${idx + 1} of ${total}` }),
      onError: (e) => toast.error(errMsg(e, "Could not save your answer")),
    });
  };

  const finish = async () => {
    try {
      for (const x of unsavedDrafts) await save.mutateAsync({ index: x.index, answer: (drafts[x.index] ?? "").trim() });
      await complete.mutateAsync();
      mock.questions.forEach((x) => write(draftKey(id, x.index), null));
      write(`iip-mock-start:${id}`, null);
      toast.success("Interview complete", { description: "Your results are ready." });
    } catch (e) {
      toast.error(errMsg(e, "Could not finish the interview"));
    }
  };
  const unansweredCount = total - mock.questions.filter((x) => saved.has(x.index) || unsavedDrafts.some((u) => u.index === x.index)).length;
  const requestFinish = () => (unansweredCount > 0 || unsavedDrafts.length > 0 ? setConfirmOpen(true) : void finish());

  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 py-6 sm:px-6 lg:px-8">
      <div className="overflow-hidden rounded-3xl border shadow-pop">
        {/* ---------------------------------------------------------------- stage */}
        <header className={cn("relative overflow-hidden p-5 text-white sm:p-8", ROOM_BG)}>
          <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full bg-[oklch(0.65_0.2_290/0.25)] blur-3xl" />
          <div aria-hidden className="pointer-events-none absolute -bottom-32 -left-16 size-72 rounded-full bg-[oklch(0.65_0.14_235/0.2)] blur-3xl" />

          <div className="relative flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-white/60">Mock interview · {mock.difficulty}{mock.round_type ? ` · ${mock.round_type}` : ""}</p>
              <h1 className="mt-0.5 truncate text-base font-semibold sm:text-lg">{mock.job_role} <span className="font-normal text-white/65">at {mock.company_name}</span></h1>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setShowTimer((s) => !s)} aria-label={showTimer ? "Hide timer" : "Show timer"} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 text-sm tabular-nums text-white/90 backdrop-blur transition-colors hover:bg-white/15">
                <Timer className="size-4" />{showTimer ? clock(elapsed) : "Timer"}{showTimer ? <EyeOff className="size-3.5 text-white/50" /> : <Eye className="size-3.5 text-white/50" />}
              </button>
              <Button onClick={requestFinish} disabled={complete.isPending} className="h-9 border border-white/20 bg-white text-[oklch(0.25_0.08_275)] hover:bg-white/90">
                <FlagTriangleRight /> {complete.isPending ? "Scoring…" : "Finish interview"}
              </Button>
            </div>
          </div>

          {/* segmented progress */}
          <div className="relative mt-6">
            <div className="mb-2 flex items-center justify-between text-xs text-white/70">
              <span className="font-medium text-white">Question {idx + 1} of {total}</span>
              <span className="tabular-nums">{answeredCount} answered</span>
            </div>
            <div className="flex gap-1.5" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={answeredCount} aria-label="Interview progress">
              {mock.questions.map((x, i) => (
                <span key={x.index} className={cn("h-1.5 flex-1 rounded-full transition-colors duration-300", saved.has(x.index) ? "bg-[oklch(0.78_0.15_160)]" : i === idx ? "bg-white" : "bg-white/20")} />
              ))}
            </div>
          </div>

          {/* interviewer */}
          <div className="relative mt-7 flex items-start gap-3.5 sm:gap-4">
            <div className="relative mt-1 shrink-0">
              <div className="grid size-11 place-items-center rounded-full bg-[linear-gradient(145deg,oklch(0.72_0.17_290),oklch(0.55_0.2_270))] shadow-lg ring-2 ring-white/20 sm:size-12"><Sparkles className="size-5" /></div>
              <span className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full bg-[oklch(0.78_0.15_160)] ring-2 ring-[oklch(0.24_0.08_275)]" aria-hidden />
            </div>
            <div className="min-w-0 flex-1">
              <p className="mb-1.5 text-xs text-white/65">Mock interviewer <span className="text-white/40">· practice question {idx + 1}</span></p>
              <div key={q.index} className="relative rounded-2xl rounded-tl-md border border-white/15 bg-white/10 px-4 py-4 backdrop-blur-sm sm:px-5 sm:py-5">
                <motion.div aria-hidden className="pointer-events-none absolute left-4 top-4 flex gap-1.5 sm:left-5 sm:top-5" initial={{ opacity: 1 }} animate={{ opacity: [1, 1, 0] }} transition={{ duration: 0.85, times: [0, 0.85, 1] }}>
                  {[0, 1, 2].map((d) => <motion.span key={d} className="size-2 rounded-full bg-white/80" animate={{ y: [0, -4, 0] }} transition={{ duration: 0.6, repeat: 1, delay: d * 0.12 }} />)}
                </motion.div>
                <motion.p initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, delay: 0.8 }} className="text-lg font-medium leading-snug text-balance sm:text-xl">{q.text}</motion.p>
                <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
                  <TopicBadge topic={q.topic} />
                  <DifficultyBadge difficulty={q.difficulty} />
                  {q.round_type && <span className="inline-flex items-center gap-1 rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] font-medium text-white/80 ring-1 ring-inset ring-white/15">{q.round_type === "Coding" && <Code2 className="size-3" />}{q.round_type}</span>}
                </div>
              </div>
            </div>
          </div>

          {/* honesty banner: always visible */}
          <p className="relative mt-5 flex items-start gap-2 rounded-xl border border-amber-300/30 bg-amber-300/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-100" role="note">
            <FlaskConical className="mt-0.5 size-3.5 shrink-0" />
            <span><b>Practice mode.</b> {mock.origin_note}</span>
          </p>
        </header>

        {/* ---------------------------------------------------------------- answer */}
        <div className="bg-card p-5 sm:p-8">
          <div className="mb-2 flex items-center justify-between gap-2">
            <label htmlFor="mock-answer" className="text-sm font-semibold">Your answer</label>
            <span className={cn("inline-flex items-center gap-1 text-xs", !dirty && answered ? "text-success" : dirty ? "text-warning" : "text-muted-foreground")} aria-live="polite">
              {!dirty && answered ? <><Check className="size-3.5" /> Saved</> : dirty ? "Unsaved changes · draft kept on this device" : "Not answered yet"}
            </span>
          </div>
          <Textarea
            id="mock-answer"
            ref={taRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); submit(); } }}
            placeholder="Talk through your answer as you would in the interview: approach, trade-offs, an example…"
            maxLength={8000}
            className="min-h-[220px] resize-y bg-background p-4 text-[15px] leading-relaxed md:text-[15px]"
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="tabular-nums">{words(draft)} words · {draft.length}/8000</span>
            <span className="hidden sm:inline"><kbd className="rounded border bg-muted px-1.5 py-0.5 font-sans text-[11px]">Ctrl/⌘</kbd> + <kbd className="rounded border bg-muted px-1.5 py-0.5 font-sans text-[11px]">Enter</kbd> to submit</span>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <Button variant="outline" size="lg" className="h-10" onClick={() => go(idx - 1)} disabled={idx === 0}><ArrowLeft /> Previous</Button>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {dirty || !answered ? (
                <>
                  {!isLast && <Button variant="ghost" size="lg" className="h-10" onClick={() => go(idx + 1)}>{draft.trim() ? "Next, keep draft" : "Skip"}<ArrowRight /></Button>}
                  <Button size="lg" className="h-10 px-4" onClick={submit} disabled={!draft.trim() || save.isPending}><Send /> {save.isPending ? "Saving…" : "Submit answer"}</Button>
                </>
              ) : isLast ? (
                <Button size="lg" className="h-10 px-4" onClick={requestFinish} disabled={complete.isPending}><CheckCheck /> Finish interview</Button>
              ) : (
                <Button size="lg" className="h-10 px-4" onClick={() => go(idx + 1)}>Next question <ArrowRight /></Button>
              )}
            </div>
          </div>

          {/* navigator */}
          <nav aria-label="Question navigator" className="mt-7 border-t pt-5">
            <div className="flex flex-wrap items-center gap-2">
              {mock.questions.map((x, i) => {
                const isAns = saved.has(x.index);
                const hasDraft = unsavedDrafts.some((u) => u.index === x.index);
                return (
                  <button
                    key={x.index}
                    type="button"
                    onClick={() => go(i)}
                    aria-label={`Question ${i + 1}${isAns ? ", answered" : hasDraft ? ", draft not submitted" : ", not answered"}`}
                    aria-current={i === idx ? "step" : undefined}
                    className={cn(
                      "relative grid size-10 place-items-center rounded-xl border text-sm font-medium tabular-nums transition-all",
                      isAns ? "border-success/40 bg-success/10 text-success" : "bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground",
                      i === idx && "border-primary ring-2 ring-primary/30 text-foreground",
                    )}
                  >
                    {isAns ? <Check className="size-4" /> : i + 1}
                    {hasDraft && <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-warning ring-2 ring-card" aria-hidden />}
                  </button>
                );
              })}
            </div>
            <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-success" /> Answered</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-warning" /> Draft not submitted</span>
              <span>Reference answers are hidden until you finish.</span>
            </p>
          </nav>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Finish this interview?"
        description={
          <>
            {unansweredCount > 0 && <>You have <b>{unansweredCount}</b> unanswered question{unansweredCount > 1 ? "s" : ""}; they will score 0. </>}
            {unsavedDrafts.length > 0 && <>Unsubmitted drafts ({unsavedDrafts.length}) will be saved and scored. </>}
            You can&apos;t change your answers after finishing.
          </>
        }
        confirmLabel="Finish & see results"
        loading={complete.isPending}
        onConfirm={finish}
      />
    </div>
  );
}
