"use client";

import { Bookmark, Clock, Database, Info, NotebookPen, TriangleAlert } from "lucide-react";
import { CompanyLogo } from "@/components/common/identity";
import { ScoreRing } from "@/components/mock/score-ring";
import type { PrepGuide, PrepProgress } from "@/lib/types";

function Stat({ icon: Icon, value, label }: { icon: React.ElementType; value: React.ReactNode; label: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl border bg-background/60 px-3 py-2">
      <span className="grid size-8 place-items-center rounded-lg bg-accent text-accent-foreground"><Icon className="size-4" /></span>
      <div className="leading-tight">
        <div className="text-sm font-semibold tabular-nums">{value}</div>
        <div className="text-[11px] text-muted-foreground">{label}</div>
      </div>
    </div>
  );
}

export function PrepHeader({ guide, summary, notesCount }: { guide: PrepGuide; summary?: PrepProgress["summary"]; notesCount: number }) {
  const prog = guide.progress ?? { completed: 0, total: 0, percent: 0 };
  const basis = guide.basis;
  const totalHours = (guide.recommended_order ?? []).reduce((a, s) => a + s.est_hours, 0);
  const remaining = prog.total ? totalHours * (1 - prog.completed / prog.total) : totalHours;
  return (
    <section className="surface bg-aurora relative overflow-hidden p-5 sm:p-6">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <CompanyLogo name={guide.company.name} color={guide.company.color} size={56} />
          <div className="min-w-0">
            <p className="eyebrow mb-1">Your study plan</p>
            <h2 className="text-xl font-semibold leading-tight tracking-tight text-balance sm:text-2xl">
              {guide.job_role ? <>{guide.job_role} <span className="font-normal text-muted-foreground">at</span> {guide.company.name}</> : <>{guide.company.name} <span className="font-normal text-muted-foreground">· all roles</span></>}
            </h2>
            {basis && (
              <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
                <Database className="size-3.5" />
                Based on <b className="font-semibold text-foreground">{basis.questions}</b> questions from <b className="font-semibold text-foreground">{basis.interviews}</b> interviews
                <span className="hidden sm:inline">· {basis.unique_questions} unique questions</span>
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-5 lg:gap-6">
          <ScoreRing value={prog.percent} suffix="%" size={104} stroke={9} label="prepared" />
          <div className="space-y-1.5 text-sm">
            <p className="font-medium tabular-nums">{prog.completed} <span className="font-normal text-muted-foreground">of {prog.total} questions done</span></p>
            <div className="grid gap-1.5 sm:grid-cols-1">
              <Stat icon={Clock} value={`~${remaining.toFixed(remaining >= 10 ? 0 : 1)} h`} label="estimated study time left" />
            </div>
          </div>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <Stat icon={Bookmark} value={summary?.bookmarks ?? "—"} label="bookmarked questions" />
        <Stat icon={NotebookPen} value={notesCount} label="personal notes" />
      </div>
      {guide.method && (
        <p className="mt-4 flex items-start gap-2 rounded-lg border border-primary/15 bg-accent/50 px-3 py-2 text-xs text-accent-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" /> <span><b>How this plan is built:</b> {guide.method}</span>
        </p>
      )}
      {guide.job_role && !guide.role_match && (
        <p className="mt-2 flex items-start gap-2 rounded-lg border border-amber-200/80 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-400/20 dark:bg-amber-500/10 dark:text-amber-200" role="status">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
          <span>Not enough interviews for &ldquo;{guide.job_role}&rdquo; at {guide.company.name} yet, so this plan falls back to <b>company-wide</b> historical data.</span>
        </p>
      )}
    </section>
  );
}
