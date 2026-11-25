"use client";

import { Check, Clock, Layers } from "lucide-react";
import { motion } from "framer-motion";
import { Pill, TopicBadge, type Tone } from "@/components/common/badges";
import { SectionCard } from "@/components/common/page";
import type { PrepGuide, PrepProgress } from "@/lib/types";
import { cn } from "@/lib/utils";

const PRIORITY: Record<string, { tone: Tone; bar: string }> = {
  High: { tone: "rose", bar: "bg-chart-6" },
  Medium: { tone: "amber", bar: "bg-chart-5" },
  Low: { tone: "slate", bar: "bg-chart-3" },
};

export function TopicsCard({ topics }: { topics: NonNullable<PrepGuide["topics"]> }) {
  const max = Math.max(...topics.map((t) => t.share), 0.01);
  return (
    <SectionCard title="Important technical topics" description="Share of reported questions, with priority derived from frequency (High ≥ 15%, Medium ≥ 7%).">
      <ul className="space-y-3.5">
        {topics.map((t, i) => (
          <li key={t.topic}>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2"><TopicBadge topic={t.topic} /><span className="text-xs tabular-nums text-muted-foreground">{t.count} questions</span></div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium tabular-nums">{Math.round(t.share * 100)}%</span>
                <Pill tone={PRIORITY[t.priority].tone} className="w-[4.25rem] justify-center">{t.priority}</Pill>
              </div>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${t.topic} ${Math.round(t.share * 100)} percent of questions`}>
              <motion.div className={cn("h-full rounded-full", PRIORITY[t.priority].bar)} initial={{ width: 0 }} animate={{ width: `${(t.share / max) * 100}%` }} transition={{ duration: 0.7, delay: i * 0.04, ease: [0.22, 1, 0.36, 1] }} />
            </div>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

export function RoundsCard({ rounds }: { rounds: NonNullable<PrepGuide["rounds"]> }) {
  const colors = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4", "bg-chart-5", "bg-chart-6"];
  return (
    <SectionCard title="Common interview rounds" description="How the questions were distributed across round types.">
      <div className="flex h-3 overflow-hidden rounded-full bg-muted" role="img" aria-label="Round type mix">
        {rounds.map((r, i) => <div key={r.type} className={cn("h-full first:rounded-l-full last:rounded-r-full", colors[i % colors.length])} style={{ width: `${r.share * 100}%` }} title={`${r.type} ${Math.round(r.share * 100)}%`} />)}
      </div>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {rounds.map((r, i) => (
          <li key={r.type} className="flex items-center justify-between gap-2 rounded-lg border bg-background/50 px-3 py-2">
            <span className="flex items-center gap-2 text-sm"><span className={cn("size-2.5 rounded-full", colors[i % colors.length])} />{r.type}</span>
            <span className="text-xs tabular-nums text-muted-foreground">{r.count} · <span className="font-medium text-foreground">{Math.round(r.share * 100)}%</span></span>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

/** Recommended preparation order as a vertical stepper with per-topic completion from the tracker. */
export function Roadmap({ steps, progress }: { steps: NonNullable<PrepGuide["recommended_order"]>; progress?: PrepProgress }) {
  const byTopic = new Map((progress?.topics ?? []).map((t) => [t.topic, t]));
  const tierLabel = (t: number) => (t <= 1 ? "Foundations" : t === 2 ? "Core stack" : t === 3 ? "Advanced" : t === 4 ? "Applied" : "Soft skills");
  return (
    <SectionCard title="Recommended preparation order" description="Foundations first, then topics that build on them. Hours assume about 0.4 h (24 min) per unique question, minimum 1 h per topic.">
      <ol className="relative">
        {steps.map((s, i) => {
          const tp = byTopic.get(s.topic);
          const pctDone = tp?.percent ?? 0;
          const done = !!tp && tp.total > 0 && tp.completed >= tp.total;
          return (
            <li key={s.topic} className="relative flex gap-4 pb-6 last:pb-0">
              {i < steps.length - 1 && <span className="absolute left-[15px] top-8 h-[calc(100%-2rem)] w-px bg-border" aria-hidden />}
              <span className={cn("relative z-10 grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold ring-4 ring-card", done ? "bg-success text-white" : pctDone > 0 ? "bg-primary text-primary-foreground" : "bg-accent text-accent-foreground")}>
                {done ? <Check className="size-4" /> : s.order}
              </span>
              <div className="min-w-0 flex-1 rounded-xl border bg-background/50 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2"><TopicBadge topic={s.topic} /><span className="eyebrow">{tierLabel(s.tier)}</span></div>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1"><Layers className="size-3.5" />{s.question_count} questions</span>
                    <span className="inline-flex items-center gap-1"><Clock className="size-3.5" />~{s.est_hours} h</span>
                  </div>
                </div>
                <p className="mt-2 text-[13px] text-muted-foreground">{s.why}</p>
                <div className="mt-3 flex items-center gap-2.5">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${pctDone}%` }} />
                  </div>
                  <span className="w-24 text-right text-[11px] tabular-nums text-muted-foreground">{tp ? `${tp.completed}/${tp.total} done` : "—"}</span>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </SectionCard>
  );
}
