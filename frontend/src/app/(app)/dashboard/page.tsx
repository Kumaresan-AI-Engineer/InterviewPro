"use client";

import Link from "next/link";
import { ArrowRight, Building2, FileQuestion, Flame, History, Plus, Sparkles, Users, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Page, SectionCard, ErrorState, Skeleton, EmptyState } from "@/components/common/page";
import { CompanyLogo, DevAvatar } from "@/components/common/identity";
import { DifficultyBadge, ModeBadge, StatusBadge, TopicBadge, Pill } from "@/components/common/badges";
import { ActivityChart, RankedBars, StatCard } from "@/components/dashboard/widgets";
import { useDashboard } from "@/lib/queries";
import { useAuth } from "@/lib/auth";
import { formatDate, greeting, timeAgo } from "@/lib/format";

function DashSkeleton() {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-36 rounded-2xl" />)}</div>
      <div className="grid gap-5 lg:grid-cols-3"><Skeleton className="h-80 rounded-2xl lg:col-span-2" /><Skeleton className="h-80 rounded-2xl" /></div>
      <div className="grid gap-5 lg:grid-cols-2"><Skeleton className="h-80 rounded-2xl" /><Skeleton className="h-80 rounded-2xl" /></div>
    </div>
  );
}

export default function DashboardPage() {
  const user = useAuth((s) => s.user);
  const { data, isLoading, error, refetch } = useDashboard();
  const first = user?.name.split(" ")[0] ?? "there";
  const sparkI = data?.timeline.map((t) => t.interviews);
  const sparkQ = data?.timeline.map((t) => t.questions);

  return (
    <Page>
      <section className="surface relative mb-6 overflow-hidden p-6 sm:p-8">
        <div className="bg-aurora pointer-events-none absolute inset-0" />
        <div className="bg-dots pointer-events-none absolute inset-0 opacity-40 [mask-image:linear-gradient(to_left,black,transparent_70%)]" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="eyebrow mb-2">Overview</p>
            <h1 className="text-[1.9rem] font-semibold leading-tight tracking-tight">{greeting()}, {first}</h1>
            <p className="mt-1.5 max-w-lg text-[15px] text-muted-foreground">Explore interview intelligence and help your team prepare smarter.</p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Button render={<Link href="/submit" />} size="lg" className="h-10 px-4 text-sm shadow-[0_1px_0_rgba(255,255,255,.2)_inset,0_10px_24px_-10px_var(--primary)]">
              <Plus /> Submit Interview Experience
            </Button>
            <Button render={<Link href="/preparation" />} variant="outline" size="lg" className="h-10 bg-card px-4 text-sm">
              <Sparkles /> Prepare for an interview
            </Button>
          </div>
        </div>
      </section>

      {isLoading ? <DashSkeleton /> : error || !data ? <ErrorState error={error} onRetry={() => refetch()} /> : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <StatCard icon={Building2} label="Client companies" value={data.stats.companies.value} tint="var(--chart-1)" />
            <StatCard icon={Users} label="Developers contributing" value={data.stats.developers.value} delta={data.stats.developers.delta} suffix="active in 30d" tint="var(--chart-4)" />
            <StatCard icon={Workflow} label="Interview attempts" value={data.stats.interviews.value} delta={data.stats.interviews.delta} suffix="vs prior 30d" spark={sparkI} tint="var(--chart-2)" />
            <StatCard icon={FileQuestion} label="Extracted questions" value={data.stats.questions.value} delta={data.stats.questions.delta} suffix="vs prior 30d" spark={sparkQ} tint="var(--chart-3)" />
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            <SectionCard className="lg:col-span-2" title="Interview activity" description="Interview attempts recorded per month, last 12 months" action={<Link href="/analytics" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">Full analytics <ArrowRight className="size-3" /></Link>}>
              <ActivityChart data={data.timeline} />
            </SectionCard>
            <SectionCard title="Technical topics" description="Share of published questions">
              {data.topic_distribution.length ? <RankedBars rows={data.topic_distribution} /> : <p className="py-8 text-center text-sm text-muted-foreground">No questions yet.</p>}
            </SectionCard>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <SectionCard title="Frequently asked questions" description="Ranked by historical occurrences across clients" action={<Link href="/questions?sort=frequent" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">Browse all <ArrowRight className="size-3" /></Link>} bodyClassName="p-2">
              {data.frequent_questions.length === 0 ? <EmptyState icon={FileQuestion} title="No questions yet" description="Published questions will rank here." className="m-3" /> : (
                <ol>
                  {data.frequent_questions.map((f, i) => (
                    <li key={f.canonical_id}>
                      <Link href={`/questions?id=${f.question_id}`} className="flex items-start gap-3 rounded-xl p-3 transition-colors hover:bg-muted/60">
                        <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md bg-accent text-[11px] font-semibold text-accent-foreground">{i + 1}</span>
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 text-[13.5px] font-medium leading-snug">{f.text}</span>
                          <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <TopicBadge topic={f.topic} short /> <DifficultyBadge difficulty={f.difficulty} />
                            <Pill tone="amber"><Flame className="size-3" /> {f.occurrences}× · {f.companies} client{f.companies > 1 ? "s" : ""}</Pill>
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ol>
              )}
            </SectionCard>

            <SectionCard title="Popular client companies" description="By number of published questions" action={<Link href="/companies" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">All companies <ArrowRight className="size-3" /></Link>} bodyClassName="p-2">
              <ul>
                {data.popular_companies.map((c) => (
                  <li key={c.id}>
                    <Link href={`/companies/${c.id}`} className="flex items-center gap-3 rounded-xl p-3 transition-colors hover:bg-muted/60">
                      <CompanyLogo name={c.name} color={c.color} size={38} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{c.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">{c.industry}</span>
                      </span>
                      <span className="hidden text-right text-xs text-muted-foreground sm:block">{c.developers} devs · {c.attempts} attempts</span>
                      <span className="w-14 text-right"><span className="text-sm font-semibold tabular-nums">{c.questions}</span><span className="block text-[10px] text-muted-foreground">questions</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
            </SectionCard>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <SectionCard title="Recent submissions" description={user?.role === "employee" ? "Your latest interview submissions" : "Latest submissions across the organisation"} bodyClassName="p-2">
              {data.recent_submissions.length === 0 ? (
                <EmptyState icon={History} title="Nothing submitted yet" description="Share an interview experience to see its extraction here." action={<Button render={<Link href="/submit" />} size="sm"><Plus /> Submit interview</Button>} className="m-3" />
              ) : (
                <ul>
                  {data.recent_submissions.map((s) => (
                    <li key={s.job_id}>
                      <Link href={`/submit/${s.job_id}`} className="flex items-center gap-3 rounded-xl p-3 transition-colors hover:bg-muted/60">
                        <CompanyLogo name={s.company.name ?? "?"} color={s.company.color} size={36} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{s.company.name} <span className="font-normal text-muted-foreground">· {s.job_role}</span></span>
                          <span className="block truncate text-xs text-muted-foreground">{s.developer} · {timeAgo(s.created_at)}</span>
                        </span>
                        <span className="flex flex-col items-end gap-1">
                          <Pill tone={s.status === "failed" ? "rose" : s.status.startsWith("completed") ? "emerald" : "sky"}>{s.status === "completed_empty" ? "No questions" : s.status[0].toUpperCase() + s.status.slice(1)}</Pill>
                          <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">{typeof s.questions === "number" && `${s.questions} questions`} <ModeBadge mode={s.mode} className="hidden xl:inline-flex" /></span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>

            <SectionCard title="Recent developer activity" description="Latest interview attempts" bodyClassName="p-2">
              <ul>
                {data.recent_activity.map((a) => (
                  <li key={a.session_id}>
                    <Link href={`/developers/${a.developer?.id}?company=${a.company.id}&attempt=${a.session_id}`} className="flex items-center gap-3 rounded-xl p-3 transition-colors hover:bg-muted/60">
                      <DevAvatar name={a.developer?.name ?? "?"} color={a.developer?.avatar_color} size={36} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm"><b className="font-medium">{a.developer?.name}</b> <span className="text-muted-foreground">interviewed at</span> <b className="font-medium">{a.company.name}</b></span>
                        <span className="block truncate text-xs text-muted-foreground">{a.job_role} · {formatDate(a.interview_date)}{a.attempt_number > 1 ? ` · attempt ${a.attempt_number}` : ""}</span>
                      </span>
                      <StatusBadge status={a.status} className="hidden sm:inline-flex" />
                    </Link>
                  </li>
                ))}
              </ul>
            </SectionCard>
          </div>
        </div>
      )}
    </Page>
  );
}
