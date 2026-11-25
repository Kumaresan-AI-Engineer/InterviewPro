"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, Check, FileQuestion, Loader2, LockKeyhole, RotateCw, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format";
import type { ExtractionJob } from "@/lib/types";
import { isTerminal } from "@/lib/queries-submit";
import { CompanyLogo } from "@/components/common/identity";
import { ModeBadge } from "@/components/common/badges";
import { FallbackPanel } from "./fallback-panel";

export const STAGE_MS = 480;
const FALLBACK_LABELS = [
  ["uploading", "Uploading"], ["reading", "Reading conversation"], ["extracting", "Extracting questions"], ["matching", "Matching answers"],
  ["classifying", "Classifying topics"], ["duplicates", "Detecting duplicates"], ["validating", "Validating results"], ["completed", "Completed"],
];

/** How many stages the backend has truly completed. */
function trueDone(job: ExtractionJob, labels: { key: string }[]): number {
  if (job.status === "completed" || job.status === "completed_empty") return labels.length;
  if (job.status === "queued") return 1; // "uploading" is finished when the job record is created
  const done = labels.filter((l) => job.stages?.find((s) => s.key === l.key)?.status === "done").length;
  return Math.max(1, done);
}

/**
 * The demo pipeline finishes in milliseconds. This replays the *true* stage progression at a readable pace (>= STAGE_MS per stage).
 * It never shows a stage the backend did not report; it only delays how fast the checklist advances.
 */
export function usePacedStages(job: ExtractionJob | undefined, replay: boolean) {
  const labels = job?.stage_labels?.length ? job.stage_labels : FALLBACK_LABELS.map(([key, label]) => ({ key, label }));
  const N = labels.length;
  const [shown, setShown] = useState<number | null>(null);
  const [settled, setSettled] = useState(false);
  const [mountedAt] = useState(() => Date.now());
  const target = job ? trueDone(job, labels) : 0;
  const terminal = !!job && isTerminal(job.status);

  // First observation: replay the stages unless this job finished long ago (e.g. reopened from the list).
  if (job && shown === null) {
    const age = mountedAt - new Date(job.created_at).getTime();
    setShown(terminal && age > 20_000 && !replay ? target : 1);
  }
  const ready = shown !== null;
  useEffect(() => {
    if (!ready) return;
    const t = setInterval(() => setShown((s) => (s !== null && s < target ? s + 1 : s)), STAGE_MS);
    return () => clearInterval(t);
  }, [ready, target]);
  const done = ready && shown >= N && terminal;
  useEffect(() => {
    if (!done) return;
    const old = mountedAt - new Date(job!.created_at).getTime() > 20_000 && !replay;
    const t = setTimeout(() => setSettled(true), old ? 0 : 520);
    return () => clearTimeout(t);
  }, [done]); // eslint-disable-line react-hooks/exhaustive-deps

  return { labels, N, shown: shown ?? 1, ready, caughtUp: ready && shown >= target, settled };
}

/* ───────────────────────── processing view ───────────────────────── */

function Ring({ value, label, sub }: { value: number; label: string; sub: string }) {
  const r = 70, c = 2 * Math.PI * r;
  return (
    <div className="relative grid size-44 shrink-0 place-items-center sm:size-48">
      <div className="absolute inset-3 rounded-full bg-primary/10 blur-2xl" aria-hidden />
      <svg viewBox="0 0 160 160" className="relative size-full -rotate-90" role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} aria-label="Extraction progress">
        <circle cx="80" cy="80" r={r} fill="none" strokeWidth="9" className="stroke-muted" />
        <motion.circle cx="80" cy="80" r={r} fill="none" strokeWidth="9" strokeLinecap="round" className="stroke-primary" strokeDasharray={c} initial={false} animate={{ strokeDashoffset: c * (1 - value / 100) }} transition={{ duration: 0.45, ease: "easeOut" }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <p className="text-4xl font-semibold tabular-nums tracking-tight">{Math.round(value)}<span className="text-xl text-muted-foreground">%</span></p>
          <p className="mt-0.5 max-w-[8rem] text-xs font-medium text-foreground/80">{label}</p>
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{sub}</p>
        </div>
      </div>
    </div>
  );
}

export function JobMeta({ job }: { job: ExtractionJob }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <CompanyLogo name={job.company?.name ?? "?"} color={job.company?.color} size={40} />
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{job.company?.name ?? "Submission"}</p>
        <p className="truncate text-xs text-muted-foreground">{job.session?.job_role} · {formatDate(job.session?.interview_date)}</p>
      </div>
    </div>
  );
}

export function Disclosure({ job, brief }: { job: ExtractionJob; brief?: boolean }) {
  if (!job.mode && !job.ai_disclosure) return null;
  if (brief) return <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><ModeBadge mode={job.mode} /><span>No extraction output was produced for this run.</span></div>;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <ModeBadge mode={job.mode} />
      {job.ai_disclosure && <span className="text-pretty">{job.ai_disclosure}</span>}
    </div>
  );
}

export function ProcessingView({ job, pace, failedAt }: { job: ExtractionJob; pace: ReturnType<typeof usePacedStages>; failedAt?: number }) {
  const { labels, N, shown } = pace;
  const pct = failedAt !== undefined ? (failedAt / N) * 100 : Math.min(100, (shown / N) * 100);
  const currentIdx = Math.min(shown, N - 1);
  return (
    <div className="mx-auto max-w-4xl">
      <div className="surface overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 sm:px-7">
          <JobMeta job={job} />
          <Disclosure job={job} />
        </div>
        <div className="grid items-center gap-8 p-6 sm:p-8 md:grid-cols-[auto_1fr]">
          <div className="mx-auto"><Ring value={pct} label={shown >= N ? "All done" : labels[currentIdx].label} sub={shown >= N ? "Opening review" : `Step ${currentIdx + 1} of ${N}`} /></div>
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Extracting questions from your conversation</h2>
            <p className="mt-1 text-sm text-muted-foreground">This usually takes a few seconds. You can leave this page. The submission keeps processing and shows up in &ldquo;My submissions&rdquo;.</p>
            <ol className="mt-5 grid gap-1 sm:grid-cols-2" aria-live="polite">
              {labels.map((l, i) => {
                const done = i < shown;
                const running = i === shown && shown < N;
                return (
                  <motion.li key={l.key} initial={false} animate={{ opacity: done || running ? 1 : 0.5 }} className={cn("flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm transition-colors", running && "bg-accent")}>
                    <span className={cn("grid size-5 shrink-0 place-items-center rounded-full text-[10px] transition-colors", done ? "bg-success text-white" : running ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                      {done ? <Check className="size-3" /> : running ? <Loader2 className="size-3 animate-spin" /> : i + 1}
                    </span>
                    <span className={cn(done && "text-foreground/80", running && "font-medium text-accent-foreground")}>{l.label}</span>
                  </motion.li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── failure / empty ───────────────────────── */

export function ProblemView({ job, pace, onRetry, onDiscard, onReplace, retrying, replacing }: {
  job: ExtractionJob; pace: ReturnType<typeof usePacedStages>; onRetry: () => void; onDiscard: () => void; onReplace: (t: string) => Promise<unknown>; retrying: boolean; replacing: boolean;
}) {
  const empty = job.status === "completed_empty";
  const link = job.method === "chatgpt_link";
  const failedAt = trueDone(job, pace.labels);
  const failedLabel = pace.labels[Math.min(failedAt, pace.N - 1)]?.label;
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="surface overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 sm:px-7">
          <JobMeta job={job} />
          <Disclosure job={job} brief={job.status === "failed"} />
        </div>
        <div className="flex flex-col gap-5 p-6 sm:flex-row sm:p-8">
          <div className={cn("grid size-12 shrink-0 place-items-center rounded-2xl", empty ? "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300" : "bg-destructive/10 text-destructive")}>
            {empty ? <FileQuestion className="size-5" /> : link ? <LockKeyhole className="size-5" /> : <AlertTriangle className="size-5" />}
          </div>
          <div className="min-w-0 flex-1 space-y-3">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">
                {empty ? "We couldn't find any interview questions" : link && job.needs_fallback ? "We couldn't read that ChatGPT link" : "Extraction didn't complete"}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground text-pretty">
                {empty
                  ? "The conversation was read, but no interview questions were detected. This can happen when the text is very short or the questions aren't phrased as questions. You can paste a fuller version below, retry, or discard this submission."
                  : link && job.needs_fallback
                    ? "Share links only work when the conversation is publicly accessible, and ChatGPT often blocks automated readers. We don't bypass access controls, and we haven't read any of your conversation. Paste the text or upload a file below and we'll continue from there."
                    : "Something went wrong while processing this submission."}
              </p>
            </div>
            {(job.error || job.warning) && (
              <p className="rounded-lg border bg-muted/40 px-3 py-2 text-xs text-muted-foreground"><span className="font-semibold text-foreground">Details: </span>{job.error ?? job.warning}{!empty && failedLabel ? ` (stopped at “${failedLabel}”)` : ""}</p>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <Button variant="outline" onClick={onRetry} disabled={retrying}>{retrying ? <Loader2 className="animate-spin" /> : <RotateCw />} Retry</Button>
              <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={onDiscard}><Trash2 /> Discard submission</Button>
            </div>
          </div>
        </div>
      </div>
      {(job.needs_fallback || empty || !link) && <FallbackPanel onSubmit={onReplace} pending={replacing} title={link && job.needs_fallback ? "Paste or upload the conversation instead" : "Provide the conversation text"} />}
      <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground"><ShieldCheck className="size-3.5" /> Your conversation is only used to extract interview Q&amp;A and is checked by a reviewer before anything is published.</p>
    </div>
  );
}
