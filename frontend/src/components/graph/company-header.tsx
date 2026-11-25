"use client";

import { CalendarClock, ExternalLink, Globe, MapPin, MessageSquareText, Pencil, Trash2, Users, Building2, Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CompanyLogo } from "@/components/common/identity";
import { DifficultyBadge, Pill, TopicBadge } from "@/components/common/badges";
import { formatDate, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Company, Difficulty } from "@/lib/types";

const DIFF_COLOR: Record<string, string> = { Easy: "bg-emerald-500", Medium: "bg-amber-500", Hard: "bg-rose-500" };
const TOPIC_BARS = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4", "bg-chart-5", "bg-chart-6"];

function Stat({ icon: Icon, label, value, sub }: { icon: React.ElementType; label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="rounded-xl border bg-card/80 px-3.5 py-2.5">
      <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        <Icon className="size-3.5" /> {label}
      </p>
      <p className="mt-0.5 text-xl font-semibold tabular-nums leading-tight">{value}</p>
      {sub && <p className="mt-0.5 truncate text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

export function CompanyHeader({ company, canEdit, canDelete, onEdit, onDelete }: { company: Company; canEdit: boolean; canDelete: boolean; onEdit: () => void; onDelete: () => void }) {
  const s = company.stats;
  const topics = (company.topic_breakdown ?? []).slice(0, 5);
  const maxTopic = Math.max(1, ...topics.map((t) => t.count));
  const diffs = company.difficulty_breakdown ?? [];
  const diffTotal = diffs.reduce((a, d) => a + d.count, 0);
  const order: Difficulty[] = ["Easy", "Medium", "Hard"];
  const sortedDiffs = [...diffs].sort((a, b) => order.indexOf(a.difficulty as Difficulty) - order.indexOf(b.difficulty as Difficulty));

  return (
    <section className="surface relative overflow-hidden">
      <div aria-hidden className="bg-aurora pointer-events-none absolute inset-0" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-1" style={{ background: `linear-gradient(90deg, ${company.color}, transparent 70%)` }} />
      <div className="relative grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_330px] lg:p-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
            <div className="flex min-w-0 flex-1 basis-[18rem] items-center gap-4">
              <CompanyLogo name={company.name} color={company.color} size={60} className="rounded-2xl" />
              <div className="min-w-0">
                <h1 className="truncate text-[1.65rem] font-semibold leading-tight tracking-tight">{company.name}</h1>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                  <Pill tone="indigo">{company.industry}</Pill>
                  {company.headquarters && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" />{company.headquarters}</span>}
                  {company.size && <span className="inline-flex items-center gap-1"><Building2 className="size-3.5" />{company.size} people</span>}
                  {company.website && (
                    <a href={company.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-primary">
                      <Globe className="size-3.5" /> {company.website.replace(/^https?:\/\//, "").replace(/\/$/, "")} <ExternalLink className="size-3" />
                    </a>
                  )}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canEdit && <Button size="lg" variant="outline" onClick={onEdit}><Pencil /> Edit</Button>}
              {canDelete && (
                <Button size="lg" variant="outline" onClick={onDelete} className="text-destructive hover:bg-destructive/10 hover:text-destructive">
                  <Trash2 /> Delete
                </Button>
              )}
            </div>
          </div>

          {company.description && <p className="mt-3.5 max-w-3xl text-sm leading-relaxed text-foreground/80 text-pretty">{company.description}</p>}

          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat icon={Users} label="Developers" value={s.developers} />
            <Stat icon={Layers} label="Attempts" value={s.attempts} />
            <Stat icon={MessageSquareText} label="Questions" value={s.questions} />
            <Stat icon={CalendarClock} label="Last interview" value={s.last_interview_date ? formatDate(s.last_interview_date, { day: "numeric", month: "short" }) : "—"} sub={s.last_interview_date ? `${timeAgo(s.last_interview_date)}${s.last_developer ? ` · ${s.last_developer}` : ""}` : "No interviews yet"} />
          </div>

          {s.top_topics.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="eyebrow">Top topics</span>
              {s.top_topics.map((t) => <TopicBadge key={t} topic={t} />)}
            </div>
          )}
        </div>

        <aside aria-label="Question breakdown" className="rounded-xl border bg-card/80 p-4">
          <p className="eyebrow">Question breakdown</p>
          {diffTotal === 0 && topics.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">Breakdowns appear once published questions exist for this company.</p>
          ) : (
            <>
              <div className="mt-3">
                <div className="flex h-2.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`Difficulty split: ${sortedDiffs.map((d) => `${d.count} ${d.difficulty}`).join(", ")}`}>
                  {sortedDiffs.map((d) => (
                    <div key={d.difficulty} className={cn("h-full first:rounded-l-full last:rounded-r-full", DIFF_COLOR[d.difficulty] ?? "bg-slate-400")} style={{ width: `${(d.count / diffTotal) * 100}%` }} title={`${d.difficulty}: ${d.count}`} />
                  ))}
                </div>
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                  {sortedDiffs.map((d) => (
                    <span key={d.difficulty} className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                      <DifficultyBadge difficulty={d.difficulty as Difficulty} /> <span className="tabular-nums">{d.count}</span>
                    </span>
                  ))}
                </div>
              </div>
              <ul className="mt-4 space-y-2">
                {topics.map((t, i) => (
                  <li key={t.topic} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-xs">
                    <span className="truncate font-medium">{t.topic}</span>
                    <span className="tabular-nums text-muted-foreground">{t.count}</span>
                    <div className="col-span-2 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className={cn("h-full rounded-full", TOPIC_BARS[i % TOPIC_BARS.length])} style={{ width: `${Math.max(6, (t.count / maxTopic) * 100)}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </aside>
      </div>
    </section>
  );
}
