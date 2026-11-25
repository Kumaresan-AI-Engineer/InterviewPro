"use client";

import { Suspense, useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BookOpenCheck, Database, ListChecks, Route, Sparkles, Target } from "lucide-react";
import { EmptyState, ErrorState, Page, PageHeader, Skeleton } from "@/components/common/page";
import { PrepSelector, CompanyTile } from "@/components/prep/prep-selector";
import { PREP_TABS, PrepWorkspace, type PrepTab } from "@/components/prep/prep-workspace";
import { useCompanies } from "@/lib/queries";

const PLAN_PARTS = [
  { icon: ListChecks, title: "Most-asked questions", text: "Ranked by how often they appeared in real interviews, with checkboxes, notes and bookmarks." },
  { icon: Route, title: "A study order", text: "Foundations first, with estimated hours and the reason each topic is on the list." },
  { icon: Target, title: "A tracker", text: "Progress by topic plus weak areas that blend completion with your mock-interview scores." },
];

function PreparationInner() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const companyId = sp.get("company") ?? "";
  const role = sp.get("role") ?? "";
  const tabParam = sp.get("tab") as PrepTab | null;
  const tab: PrepTab = tabParam && PREP_TABS.includes(tabParam) ? tabParam : "questions";
  const companies = useCompanies({ page_size: 100, sort: "name" });

  const setParams = useCallback((next: Record<string, string>) => {
    const p = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(next)) { if (v) p.set(k, v); else p.delete(k); }
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
  }, [sp, router, pathname]);

  const list = companies.data?.items ?? [];

  return (
    <Page>
      <PageHeader eyebrow="Prepare" title="AI Preparation" description="A personal study plan for a specific client, built from what was actually asked in past interviews." />
      {companies.isError ? (
        <ErrorState error={companies.error} onRetry={() => companies.refetch()} />
      ) : companies.isLoading ? (
        <Skeleton className="h-28 w-full rounded-2xl" />
      ) : (
        <div className="space-y-5">
          <PrepSelector key={`${companyId}|${role}`} companies={list} companyId={companyId} role={role} compact={!!companyId} onApply={(c, r) => setParams({ company: c, role: r, tab: "" })} />
          {companyId ? (
            <PrepWorkspace companyId={companyId} role={role} tab={tab} onTab={(t) => setParams({ tab: t === "questions" ? "" : t })} />
          ) : (
            <div className="space-y-6">
              <div className="surface bg-aurora relative overflow-hidden p-6 sm:p-8">
                <div className="flex items-center gap-2 text-primary"><Sparkles className="size-4" /><span className="eyebrow !text-primary">Start here</span></div>
                <h2 className="mt-2 max-w-xl text-xl font-semibold tracking-tight text-balance sm:text-2xl">Pick a client and we&apos;ll turn its interview history into a plan you can work through.</h2>
                <p className="mt-2 flex max-w-2xl items-start gap-2 text-sm text-muted-foreground"><Database className="mt-0.5 size-4 shrink-0" />The plan is aggregated from published historical interview records (question frequency, rounds and topics). It is statistics, not LLM-generated advice, and it says exactly how many interviews it is based on.</p>
                <div className="mt-6 grid gap-3 md:grid-cols-3">
                  {PLAN_PARTS.map((p) => (
                    <div key={p.title} className="rounded-xl border bg-card/80 p-4">
                      <span className="grid size-8 place-items-center rounded-lg bg-accent text-accent-foreground"><p.icon className="size-4" /></span>
                      <h3 className="mt-3 text-sm font-semibold">{p.title}</h3>
                      <p className="mt-1 text-[13px] text-muted-foreground">{p.text}</p>
                    </div>
                  ))}
                </div>
              </div>
              {list.length === 0 ? (
                <EmptyState icon={BookOpenCheck} title="No client companies yet" description="Add a client company and submit interview records to unlock preparation guides." />
              ) : (
                <section>
                  <h3 className="eyebrow mb-3">Or jump straight into a client</h3>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {list.map((c) => <CompanyTile key={c.id} company={c} onPick={() => setParams({ company: c.id, role: "", tab: "" })} />)}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      )}
    </Page>
  );
}

export default function PreparationPage() {
  return (
    <Suspense fallback={<Page><Skeleton className="h-64 w-full rounded-2xl" /></Page>}>
      <PreparationInner />
    </Suspense>
  );
}
