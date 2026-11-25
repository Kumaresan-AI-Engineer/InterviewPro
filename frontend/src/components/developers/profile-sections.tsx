"use client";

import Link from "next/link";
import { Building2, CalendarClock, ChevronRight, Layers, MapPin, MessageSquareText, Pencil, Briefcase, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CompanyLogo, DevAvatar } from "@/components/common/identity";
import { Pill, StatusBadge, TopicBadge } from "@/components/common/badges";
import { SectionCard } from "@/components/common/page";
import { formatDate, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { DeveloperDetail } from "@/lib/types";

export function ProfileHeader({ dev, canEdit, onEdit }: { dev: DeveloperDetail; canEdit: boolean; onEdit: () => void }) {
  return (
    <section className="surface relative overflow-hidden">
      <div aria-hidden className="bg-aurora pointer-events-none absolute inset-0" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-1" style={{ background: `linear-gradient(90deg, ${dev.avatar_color}, transparent 70%)` }} />
      <div className="relative flex flex-col gap-5 p-5 sm:flex-row sm:items-start sm:p-6">
        <DevAvatar name={dev.name} color={dev.avatar_color} size={84} className="shadow-lift ring-4 ring-card" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="eyebrow mb-1">Developer profile</p>
              <h1 className="text-[1.65rem] font-semibold leading-tight tracking-tight">{dev.name}</h1>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground/80"><Briefcase className="size-3.5" />{dev.designation}</span>
                <span className="tabular-nums">{dev.experience_years} yrs experience</span>
                {dev.location && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" />{dev.location}</span>}
              </p>
            </div>
            {canEdit && (
              <Button size="lg" variant="outline" onClick={onEdit}>
                <Pencil /> Edit profile
              </Button>
            )}
          </div>
          {dev.bio ? <p className="mt-3 max-w-3xl text-sm leading-relaxed text-foreground/80 text-pretty">{dev.bio}</p> : <p className="mt-3 text-sm italic text-muted-foreground">No bio added yet.</p>}
          {dev.skills.length > 0 && (
            <div className="mt-3.5 flex flex-wrap gap-1.5">
              {dev.skills.map((s) => <Pill key={s} tone="indigo">{s}</Pill>)}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function Tile({ icon: Icon, label, value, sub }: { icon: React.ElementType; label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="surface px-4 py-3.5">
      <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground"><Icon className="size-3.5" /> {label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums leading-tight">{value}</p>
      {sub && <p className="mt-0.5 truncate text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

export function StatTiles({ dev }: { dev: DeveloperDetail }) {
  const s = dev.stats;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Tile icon={Layers} label="Total interviews" value={s.interviews} sub={s.interviews === 1 ? "1 attempt recorded" : `${s.interviews} attempts recorded`} />
      <Tile icon={Building2} label="Companies attended" value={s.companies} />
      <Tile icon={MessageSquareText} label="Extracted questions" value={s.questions} sub="Published, reported in interviews" />
      <Tile icon={CalendarClock} label="Last interview" value={s.last_interview_date ? formatDate(s.last_interview_date, { day: "numeric", month: "short" }) : "—"} sub={s.last_interview_date ? timeAgo(s.last_interview_date) : "No interviews yet"} />
    </div>
  );
}

const BARS = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4", "bg-chart-5"];

export function ProfileInsights({ dev, selectedCompany, onPickCompany }: { dev: DeveloperDetail; selectedCompany?: string | null; onPickCompany: (id: string) => void }) {
  const max = Math.max(1, ...dev.top_topics.map((t) => t.count));
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <SectionCard title="Companies attended" description="Select one to filter the interview history below" bodyClassName="p-3">
        {dev.companies.length === 0 ? (
          <p className="px-2 py-3 text-sm text-muted-foreground">No client interviews yet.</p>
        ) : (
          <ul className="space-y-1.5">
            {dev.companies.map((c) => {
              const on = selectedCompany === c.id;
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => onPickCompany(c.id)}
                    aria-pressed={on}
                    className={cn("flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left outline-none transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/50", on && "border-primary/50 bg-accent/60")}
                  >
                    <CompanyLogo name={c.name} color={c.color} size={34} className="rounded-lg" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{c.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{c.industry}</span>
                    </span>
                    <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums">{c.attempts} attempt{c.attempts === 1 ? "" : "s"}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>

      <SectionCard title="Top topics" description="From published questions">
        {dev.top_topics.length === 0 ? (
          <p className="text-sm text-muted-foreground">Topics appear once questions are published.</p>
        ) : (
          <ul className="space-y-3">
            {dev.top_topics.map((t, i) => (
              <li key={t.topic} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <TopicBadge topic={t.topic} />
                  <span className="text-xs tabular-nums text-muted-foreground">{t.count} question{t.count === 1 ? "" : "s"}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className={cn("h-full rounded-full", BARS[i % BARS.length])} style={{ width: `${Math.max(8, (t.count / max) * 100)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard title="Recent activity" description="Latest interview attempts" bodyClassName="p-2">
        {dev.recent_activity.length === 0 ? (
          <p className="px-3 py-3 text-sm text-muted-foreground">No activity yet.</p>
        ) : (
          <ul>
            {dev.recent_activity.map((a) => (
              <li key={a.session_id}>
                <Link href={`/developers/${dev.id}?company=${a.company.id}&attempt=${a.session_id}`} scroll={false} onClick={() => setTimeout(() => document.getElementById("history")?.scrollIntoView({ behavior: "smooth", block: "start" }), 80)} className="group flex items-center gap-3 rounded-xl px-3 py-2 outline-none transition-colors hover:bg-accent/50 focus-visible:bg-accent/60">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><History className="size-4" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{a.company.name} · Attempt {a.attempt_number}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                      <span className="truncate">{a.job_role}</span>
                      <span className="tabular-nums">{formatDate(a.interview_date, { day: "numeric", month: "short" })}</span>
                      <StatusBadge status={a.status} />
                    </span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}
