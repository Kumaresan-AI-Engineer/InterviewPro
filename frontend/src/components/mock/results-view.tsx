"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ChevronDown, Lightbulb, MessageSquareQuote, RotateCcw, ShieldCheck, Sparkles, Target } from "lucide-react";
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer } from "recharts";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DifficultyBadge, ModeBadge, Pill, TopicBadge } from "@/components/common/badges";
import { SectionCard } from "@/components/common/page";
import { formatDate } from "@/lib/format";
import { errMsg } from "@/lib/mutations";
import { useCreateMock } from "@/lib/queries-prep";
import type { MockEvaluation, MockInterview } from "@/lib/types";
import { cn } from "@/lib/utils";
import { scoreTone } from "./history-list";
import { ScoreRing } from "./score-ring";

const DIMS = [
  { key: "technical_correctness", label: "Technical correctness", short: "Correctness", color: "var(--chart-1)" },
  { key: "completeness", label: "Answer completeness", short: "Completeness", color: "var(--chart-2)" },
  { key: "explanation_quality", label: "Explanation quality", short: "Explanation", color: "var(--chart-3)" },
  { key: "problem_solving", label: "Problem-solving approach", short: "Problem solving", color: "var(--chart-4)" },
] as const;

const ringColor = (s: number) => (s >= 70 ? "var(--success)" : s >= 45 ? "var(--warning)" : "var(--destructive)");
const qTone = (s: number) => (s >= 7 ? "text-success" : s >= 4.5 ? "text-warning" : "text-destructive");

function Disclosure({ ev }: { ev: MockEvaluation }) {
  const demo = ev.mode === "demo-heuristic";
  return (
    <div role="note" className={cn("flex items-start gap-3 rounded-2xl border px-4 py-3.5", demo ? "border-amber-300/70 bg-amber-50 text-amber-950 dark:border-amber-400/25 dark:bg-amber-500/10 dark:text-amber-100" : "border-emerald-300/60 bg-emerald-50 text-emerald-950 dark:border-emerald-400/25 dark:bg-emerald-500/10 dark:text-emerald-100")}>
      <span className={cn("mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg", demo ? "bg-amber-200/70 dark:bg-amber-400/20" : "bg-emerald-200/70 dark:bg-emerald-400/20")}>{demo ? <ShieldCheck className="size-4" /> : <Sparkles className="size-4" />}</span>
      <div className="min-w-0 text-sm">
        <p className="flex flex-wrap items-center gap-2 font-semibold">
          {demo ? "Scored by a transparent keyword/structure heuristic — not an LLM" : "Scored by a language model"}
          {demo ? <ModeBadge mode={ev.mode} /> : <Pill tone="emerald"><Sparkles className="size-3" /> LLM-evaluated</Pill>}
        </p>
        <p className="mt-1 text-[13px] opacity-85">{ev.disclosure}{demo && " Treat the numbers as a rough practice signal about coverage and structure, not a judgement of technical accuracy."}</p>
      </div>
    </div>
  );
}

function Review({ r, open, onToggle }: { r: MockEvaluation["per_question"][number]; open: boolean; onToggle: () => void }) {
  const skipped = !r.answer;
  return (
    <li className="surface overflow-hidden">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-start gap-3 p-4 text-left hover:bg-muted/30">
        <span className="mt-0.5 grid h-6 min-w-8 shrink-0 place-items-center rounded-md bg-accent px-1.5 text-[11px] font-semibold tabular-nums text-accent-foreground">Q{r.index + 1}</span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-medium leading-snug text-pretty">{r.text}</p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5"><TopicBadge topic={r.topic} /><DifficultyBadge difficulty={r.difficulty} />{skipped && <Pill tone="slate">Skipped</Pill>}</div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className={cn("text-lg font-semibold tabular-nums", qTone(r.score))}>{r.score}<span className="text-xs font-normal text-muted-foreground">/10</span></span>
          <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} />
        </div>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22 }} className="overflow-hidden">
            <div className="space-y-4 border-t bg-muted/30 p-4">
              <div className="grid gap-3 md:grid-cols-2">
                <section className="rounded-xl border bg-card p-3.5">
                  <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold"><MessageSquareQuote className="size-3.5 text-muted-foreground" /> Your answer</h4>
                  {skipped ? <p className="text-[13px] italic text-muted-foreground">You didn&apos;t answer this question.</p> : <p className="whitespace-pre-wrap text-[13px] leading-relaxed">{r.answer}</p>}
                </section>
                <section className="rounded-xl border border-primary/20 bg-accent/50 p-3.5">
                  <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-accent-foreground"><Sparkles className="size-3.5" /> Reference answer <span className="font-normal text-muted-foreground">· from historical records</span></h4>
                  {r.reference_answer ? <p className="whitespace-pre-wrap text-[13px] leading-relaxed">{r.reference_answer}</p> : <p className="text-[13px] italic text-muted-foreground">No reference answer is on file for this question.</p>}
                </section>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {DIMS.map((d) => (
                  <div key={d.key} className="rounded-lg border bg-card px-2.5 py-2">
                    <p className="text-[11px] text-muted-foreground">{d.short}</p>
                    <p className="text-sm font-semibold tabular-nums">{r.evaluation[d.key]}<span className="text-[11px] font-normal text-muted-foreground">/10</span></p>
                  </div>
                ))}
              </div>
              <p className="text-[13px] leading-relaxed"><b>Feedback.</b> {r.evaluation.feedback}</p>
              {r.evaluation.suggestions.length > 0 && (
                <ul className="space-y-1">{r.evaluation.suggestions.map((s) => <li key={s} className="flex gap-2 text-[13px] text-foreground/85"><Lightbulb className="mt-0.5 size-3.5 shrink-0 text-warning" />{s}</li>)}</ul>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

export function ResultsView({ mock }: { mock: MockInterview }) {
  const ev = mock.evaluation!;
  const router = useRouter();
  const retake = useCreateMock();
  const [open, setOpen] = useState<number | null>(null);
  const radar = DIMS.map((d) => ({ dim: d.key === "problem_solving" ? "Approach" : d.short, value: ev.dimensions[d.key] }));
  const verdict = ev.overall_score >= 70 ? "Strong performance" : ev.overall_score >= 45 ? "Solid base, room to grow" : "Plenty to work on";

  const again = () =>
    retake.mutate(
      { company_id: mock.company_id, job_role: mock.job_role, difficulty: mock.difficulty, round_type: mock.round_type ?? null, question_count: mock.requested_count || mock.question_count },
      { onSuccess: (m) => router.push(`/mock-interviews/${m.id}`), onError: (e) => toast.error(errMsg(e, "Could not start a new interview")) },
    );
  const prepQs = new URLSearchParams({ company: mock.company_id, role: mock.job_role }).toString();

  return (
    <div className="space-y-5">
      <Disclosure ev={ev} />

      <section className="surface bg-aurora relative overflow-hidden p-5 sm:p-7">
        <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-8">
          <ScoreRing value={ev.overall_score} size={168} stroke={13} color={ringColor(ev.overall_score)} label="out of 100" valueClassName={scoreTone(ev.overall_score)} />
          <div className="min-w-0 flex-1 text-center sm:text-left">
            <p className="eyebrow">{mock.job_role} · {mock.company_name} · {formatDate(mock.created_at)}</p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight">{verdict}</h2>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground text-pretty">{ev.overall_feedback}</p>
            <div className="mt-3 flex flex-wrap justify-center gap-1.5 sm:justify-start">
              <Pill tone="indigo">{ev.answered} of {ev.total} answered</Pill>
              <Pill tone="slate">{mock.difficulty}{mock.round_type ? ` · ${mock.round_type}` : ""}</Pill>
            </div>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap justify-center gap-2 border-t pt-5 sm:justify-start">
          <Button onClick={again} disabled={retake.isPending}><RotateCcw /> {retake.isPending ? "Preparing…" : "Retake with same settings"}</Button>
          <Button variant="outline" render={<Link href={`/preparation?${prepQs}`} />}><Target /> Practice weak topics</Button>
          <Button variant="ghost" render={<Link href="/mock-interviews" />}><ArrowLeft /> Back to history</Button>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <SectionCard title="Scoring dimensions" description="Each dimension is scored 0–10 and averaged across all questions (skipped questions count as 0).">
          <div className="space-y-4">
            <div className="h-[250px] w-full" aria-hidden>
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radar} outerRadius="68%" margin={{ top: 4, right: 44, bottom: 4, left: 44 }}>
                  <PolarGrid stroke="var(--border)" />
                  <PolarAngleAxis dataKey="dim" tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
                  <PolarRadiusAxis domain={[0, 10]} tick={false} axisLine={false} />
                  <Radar dataKey="value" stroke="var(--chart-1)" fill="var(--chart-1)" fillOpacity={0.25} strokeWidth={2} isAnimationActive />
                </RadarChart>
              </ResponsiveContainer>
            </div>
            <ul className="space-y-3.5">
              {DIMS.map((d, i) => {
                const v = ev.dimensions[d.key];
                return (
                  <li key={d.key}>
                    <div className="mb-1 flex items-center justify-between text-sm"><span>{d.label}</span><span className="font-semibold tabular-nums">{v}<span className="text-xs font-normal text-muted-foreground">/10</span></span></div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted"><motion.div className="h-full rounded-full" style={{ background: d.color }} initial={{ width: 0 }} animate={{ width: `${v * 10}%` }} transition={{ duration: 0.8, delay: 0.1 + i * 0.08, ease: [0.22, 1, 0.36, 1] }} /></div>
                  </li>
                );
              })}
            </ul>
          </div>
        </SectionCard>

        <div className="space-y-5">
          <SectionCard title="Weak topics" description="Topics where a question scored below 5/10.">
            {ev.weak_topics.length ? <div className="flex flex-wrap gap-2">{ev.weak_topics.map((t) => <TopicBadge key={t} topic={t} className="px-2 py-1 text-xs" />)}</div> : <p className="text-sm text-muted-foreground">No weak topics: every answered topic scored 5/10 or higher.</p>}
          </SectionCard>
          <SectionCard title="How to improve" description="Collected from per-question feedback.">
            {ev.suggestions.length ? (
              <ul className="space-y-2">{ev.suggestions.map((s) => <li key={s} className="flex gap-2.5 text-sm"><Lightbulb className="mt-0.5 size-4 shrink-0 text-warning" />{s}</li>)}</ul>
            ) : <p className="text-sm text-muted-foreground">No suggestions generated.</p>}
          </SectionCard>
        </div>
      </div>

      <section>
        <div className="mb-3 flex items-end justify-between gap-2">
          <div><h2 className="text-sm font-semibold">Question-by-question review</h2><p className="text-xs text-muted-foreground">Compare your answer with the reference answer from historical records.</p></div>
          <Button variant="ghost" size="xs" onClick={() => setOpen((o) => (o === null ? 0 : null))}>{open === null ? "Open first" : "Collapse all"}</Button>
        </div>
        <ul className="space-y-3">{ev.per_question.map((r) => <Review key={r.index} r={r} open={open === r.index} onToggle={() => setOpen(open === r.index ? null : r.index)} />)}</ul>
        <p className="mt-3 text-xs text-muted-foreground">These were mock practice questions drawn from historical patterns, not recorded interview questions.</p>
      </section>
    </div>
  );
}
