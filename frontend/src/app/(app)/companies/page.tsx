"use client";

import { Suspense, useEffect, useState } from "react";
import { useLocalStorage } from "@/lib/use-local-storage";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { ArrowUpRight, Building2, ChevronLeft, ChevronRight, LayoutGrid, List, Plus, Users, FileQuestion, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CardGridSkeleton, EmptyState, ErrorState, Page, PageHeader, Skeleton } from "@/components/common/page";
import { FilterChip, NativeSelect, SearchInput, Segmented, useDebounced } from "@/components/common/controls";
import { CompanyLogo } from "@/components/common/identity";
import { TopicBadge } from "@/components/common/badges";
import { AddCompanyDialog } from "@/components/companies/company-dialog";
import { useCompanies } from "@/lib/queries";
import { canReview, useAuth } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import type { Company } from "@/lib/types";

const SORTS = [
  { value: "activity", label: "Recent activity" },
  { value: "questions", label: "Most questions" },
  { value: "developers", label: "Most developers" },
  { value: "attempts", label: "Most attempts" },
  { value: "name", label: "Name (A–Z)" },
];

function Metric({ icon: Icon, value, label }: { icon: React.ElementType; value: number; label: string }) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 text-lg font-semibold tabular-nums leading-none"><Icon className="size-3.5 text-muted-foreground" />{value}</p>
      <p className="mt-1 truncate text-[11px] text-muted-foreground">{label}</p>
    </div>
  );
}

function CompanyCard({ c, i }: { c: Company; i: number }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.03, duration: 0.3 }}>
      <Link href={`/companies/${c.id}`} className="surface surface-hover group relative block overflow-hidden p-5">
        <div className="pointer-events-none absolute -right-10 -top-10 size-32 rounded-full opacity-[0.12] blur-2xl transition-opacity group-hover:opacity-25" style={{ background: c.color }} />
        <div className="relative flex items-start gap-3.5">
          <CompanyLogo name={c.name} color={c.color} size={46} />
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-[15px] font-semibold tracking-tight">{c.name}</h3>
            <p className="truncate text-xs text-muted-foreground">{c.industry}{c.headquarters ? ` · ${c.headquarters}` : ""}</p>
          </div>
          <ArrowUpRight className="size-4 text-muted-foreground opacity-0 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
        </div>
        <div className="relative mt-5 grid grid-cols-3 gap-3 rounded-xl bg-muted/50 px-3.5 py-3">
          <Metric icon={Users} value={c.stats.developers} label="Developers" />
          <Metric icon={Workflow} value={c.stats.attempts} label="Attempts" />
          <Metric icon={FileQuestion} value={c.stats.questions} label="Questions" />
        </div>
        <div className="relative mt-4 flex min-h-6 flex-wrap gap-1.5">
          {c.stats.top_topics.map((t) => <TopicBadge key={t} topic={t} short />)}
        </div>
        <p className="relative mt-3 truncate border-t pt-3 text-xs text-muted-foreground">
          {c.stats.last_interview_date ? <>Latest: <span className="text-foreground/80">{c.stats.last_developer}</span> · {formatDate(c.stats.last_interview_date)}</> : "No interviews recorded yet"}
        </p>
      </Link>
    </motion.div>
  );
}

function CompanyRow({ c }: { c: Company }) {
  return (
    <Link href={`/companies/${c.id}`} className="surface surface-hover group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 p-3.5 sm:grid-cols-[auto_minmax(0,1.4fr)_repeat(3,5rem)_minmax(0,1fr)_auto] sm:px-4">
      <CompanyLogo name={c.name} color={c.color} size={40} />
      <div className="min-w-0">
        <h3 className="truncate text-sm font-semibold">{c.name}</h3>
        <p className="truncate text-xs text-muted-foreground">{c.industry}</p>
      </div>
      {[[c.stats.developers, "Developers"], [c.stats.attempts, "Attempts"], [c.stats.questions, "Questions"]].map(([v, l]) => (
        <div key={l as string} className="hidden text-center sm:block"><p className="text-sm font-semibold tabular-nums">{v}</p><p className="text-[11px] text-muted-foreground">{l}</p></div>
      ))}
      <p className="hidden truncate text-xs text-muted-foreground md:block">{c.stats.last_interview_date ? `${c.stats.last_developer} · ${formatDate(c.stats.last_interview_date)}` : "No activity"}</p>
      <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}

function CompaniesInner() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const role = useAuth((s) => s.user?.role);
  const [q, setQ] = useState(sp.get("q") ?? "");
  const dq = useDebounced(q, 300);
  const industry = sp.get("industry") ?? "";
  const sort = sp.get("sort") ?? "activity";
  const page = Number(sp.get("page") ?? 1);
  const [viewRaw, setViewPersist] = useLocalStorage("iip-company-view", "grid");
  const view: "grid" | "list" = viewRaw === "list" ? "list" : "grid";
  const [adding, setAdding] = useState(false);

  const setParam = (k: string, v: string) => {
    const p = new URLSearchParams(sp.toString());
    if (v) p.set(k, v); else p.delete(k);
    if (k !== "page") p.delete("page");
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
  };
  useEffect(() => {
    if ((sp.get("q") ?? "") !== dq) setParam("q", dq);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dq]);

  const { data, isLoading, error, refetch, isFetching } = useCompanies({ q: sp.get("q") ?? "", industry, sort, page, page_size: 12 });
  const filtered = !!(sp.get("q") || industry);

  return (
    <Page>
      <PageHeader
        eyebrow="Client companies"
        title="Learn from every client interview"
        description="Browse the clients your team has interviewed with, see who went through each process, and dig into the real questions and answers."
        actions={canReview(role) && <Button size="lg" className="h-9" onClick={() => setAdding(true)}><Plus /> Add company</Button>}
      />

      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center">
        <SearchInput value={q} onChange={setQ} placeholder="Search companies or industries…" className="lg:w-80" />
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <NativeSelect aria-label="Industry" value={industry} onChange={(v) => setParam("industry", v)} placeholder="All industries" options={data?.industries ?? []} className="w-48" />
          <NativeSelect aria-label="Sort" value={sort} onChange={(v) => setParam("sort", v)} options={SORTS} className="w-44" />
          <div className="ml-auto flex items-center gap-2">
            {isFetching && !isLoading && <span className="size-3.5 animate-spin rounded-full border-2 border-primary/30 border-t-primary" aria-label="Updating" />}
            <Segmented value={view} onChange={(v) => setViewPersist(v)} options={[{ value: "grid", label: "Grid", icon: LayoutGrid }, { value: "list", label: "List", icon: List }]} />
          </div>
        </div>
      </div>
      {filtered && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">{data?.total ?? "…"} result{data?.total === 1 ? "" : "s"}</span>
          {sp.get("q") && <FilterChip label={`“${sp.get("q")}”`} onRemove={() => { setQ(""); setParam("q", ""); }} />}
          {industry && <FilterChip label={industry} onRemove={() => setParam("industry", "")} />}
        </div>
      )}

      {isLoading ? (view === "grid" ? <CardGridSkeleton count={6} /> : <div className="space-y-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[68px] rounded-2xl" />)}</div>)
        : error ? <ErrorState error={error} onRetry={() => refetch()} />
        : !data || data.items.length === 0 ? (
          <EmptyState icon={Building2} title={filtered ? "No companies match your filters" : "No client companies yet"}
            description={filtered ? "Try a different search term or clear the filters." : "Add your first client company to start collecting interview experiences."}
            action={filtered ? <Button variant="outline" size="sm" onClick={() => { setQ(""); router.replace(pathname); }}>Clear filters</Button> : canReview(role) ? <Button size="sm" onClick={() => setAdding(true)}><Plus /> Add company</Button> : undefined} />
        ) : view === "grid" ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{data.items.map((c, i) => <CompanyCard key={c.id} c={c} i={i} />)}</div>
        ) : (
          <div className="space-y-2.5">{data.items.map((c) => <CompanyRow key={c.id} c={c} />)}</div>
        )}

      {data && data.pages > 1 && (
        <nav className="mt-6 flex items-center justify-between" aria-label="Pagination">
          <p className="text-sm text-muted-foreground">Page {data.page} of {data.pages}</p>
          <div className="flex gap-2">
            <Button variant="outline" size="lg" disabled={page <= 1} onClick={() => setParam("page", String(page - 1))}><ChevronLeft /> Previous</Button>
            <Button variant="outline" size="lg" disabled={page >= data.pages} onClick={() => setParam("page", String(page + 1))}>Next <ChevronRight /></Button>
          </div>
        </nav>
      )}
      <AddCompanyDialog open={adding} onOpenChange={setAdding} onCreated={(c) => router.push(`/companies/${c.id}`)} />
    </Page>
  );
}

export default function CompaniesPage() {
  return (
    <Suspense>
      <CompaniesInner />
    </Suspense>
  );
}
