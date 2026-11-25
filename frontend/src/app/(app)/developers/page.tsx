"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, UserPlus, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, Page, PageHeader } from "@/components/common/page";
import { FilterChip, NativeSelect, SearchInput, useDebounced } from "@/components/common/controls";
import { DevCard, DevCardSkeleton } from "@/components/developers/dev-card";
import { DeveloperFormDialog } from "@/components/developers/developer-form-dialog";
import { canReview, useAuth } from "@/lib/auth";
import { useCompanies, useDevelopers } from "@/lib/queries";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 12;
const SORTS = [
  { value: "recent", label: "Most recent interview" },
  { value: "name", label: "Name (A–Z)" },
  { value: "interviews", label: "Most interviews" },
  { value: "questions", label: "Most questions" },
];

function Grid({ children, busy }: { children: React.ReactNode; busy?: boolean }) {
  return <div className={cn("grid gap-4 transition-opacity sm:grid-cols-2 xl:grid-cols-3", busy && "opacity-70")}>{children}</div>;
}

function Directory() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const role = useAuth((s) => s.user?.role);
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [company, setCompany] = useState(sp.get("company") ?? "");
  const [skill, setSkill] = useState(sp.get("skill") ?? "");
  const [sort, setSort] = useState(sp.get("sort") ?? "recent");
  const [page, setPage] = useState(Number(sp.get("page") ?? 1) || 1);
  const [addOpen, setAddOpen] = useState(false);
  const dq = useDebounced(q.trim(), 300);

  // keep the URL in sync so filtered views are shareable
  useEffect(() => {
    const p = new URLSearchParams();
    if (dq) p.set("q", dq);
    if (company) p.set("company", company);
    if (skill) p.set("skill", skill);
    if (sort !== "recent") p.set("sort", sort);
    if (page > 1) p.set("page", String(page));
    const s = p.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  }, [dq, company, skill, sort, page, pathname, router]);

  const companies = useCompanies({ page_size: 100, sort: "name" });
  const devs = useDevelopers({ q: dq, company_id: company, skill, sort, page, page_size: PAGE_SIZE });
  const data = devs.data;
  const companyName = companies.data?.items.find((c) => c.id === company)?.name ?? "Company";
  const filtered = !!(dq || company || skill);
  const reset = () => {
    setQ("");
    setCompany("");
    setSkill("");
    setPage(1);
  };
  const withReset = (set: (v: string) => void) => (v: string) => {
    set(v);
    setPage(1);
  };

  return (
    <Page>
      <PageHeader
        eyebrow="Explore"
        title="Developers"
        description="Everyone who has shared interview experiences, with the client companies they interviewed for and the questions they reported."
        actions={
          canReview(role) && (
            <Button size="lg" onClick={() => setAddOpen(true)}>
              <UserPlus /> Add developer
            </Button>
          )
        }
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))]">
        <SearchInput value={q} onChange={withReset(setQ)} placeholder="Search name, role or skill…" className="sm:col-span-2 lg:col-span-1" />
        <NativeSelect aria-label="Filter by client company" value={company} onChange={withReset(setCompany)} placeholder="All client companies" options={(companies.data?.items ?? []).map((c) => ({ value: c.id, label: c.name }))} />
        <NativeSelect aria-label="Filter by skill" value={skill} onChange={withReset(setSkill)} placeholder="All skills" options={data?.skills ?? (skill ? [skill] : [])} />
        <NativeSelect aria-label="Sort developers" value={sort} onChange={withReset(setSort)} options={SORTS} />
      </div>

      {filtered && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="eyebrow">Filters</span>
          {dq && <FilterChip label={`“${dq}”`} onRemove={() => setQ("")} />}
          {company && <FilterChip label={companyName} onRemove={() => withReset(setCompany)("")} />}
          {skill && <FilterChip label={skill} onRemove={() => withReset(setSkill)("")} />}
          <Button variant="ghost" size="xs" onClick={reset}>
            <X /> Clear all
          </Button>
        </div>
      )}

      {devs.isError ? (
        <ErrorState error={devs.error} onRetry={() => devs.refetch()} />
      ) : !data ? (
        <Grid>{Array.from({ length: 6 }).map((_, i) => <DevCardSkeleton key={i} />)}</Grid>
      ) : data.items.length === 0 ? (
        <EmptyState
          icon={Users}
          title={filtered ? "No developers match these filters" : "No developers yet"}
          description={filtered ? "Try a broader search, or clear the filters." : "Developer profiles are created when someone submits an interview, or by a reviewer."}
          action={
            filtered ? (
              <Button variant="outline" onClick={reset}>Clear filters</Button>
            ) : canReview(role) ? (
              <Button onClick={() => setAddOpen(true)}><UserPlus /> Add developer</Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <Grid busy={devs.isFetching}>
            {data.items.map((d) => <DevCard key={d.id} dev={d} href={company ? `/developers/${d.id}?company=${company}` : undefined} />)}
          </Grid>
          <nav aria-label="Pagination" className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm tabular-nums text-muted-foreground">
              Showing {(data.page - 1) * data.page_size + 1}–{Math.min(data.page * data.page_size, data.total)} of {data.total} developers
            </p>
            {data.pages > 1 && (
              <div className="flex items-center gap-2">
                <Button variant="outline" size="lg" disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>
                  <ChevronLeft /> Previous
                </Button>
                <span className="px-1 text-sm tabular-nums text-muted-foreground">{data.page} / {data.pages}</span>
                <Button variant="outline" size="lg" disabled={data.page >= data.pages} onClick={() => setPage(data.page + 1)}>
                  Next <ChevronRight />
                </Button>
              </div>
            )}
          </nav>
        </>
      )}
      {canReview(role) && <DeveloperFormDialog open={addOpen} onOpenChange={setAddOpen} />}
    </Page>
  );
}

export default function DevelopersPage() {
  return (
    <Suspense fallback={<Page><Grid>{Array.from({ length: 6 }).map((_, i) => <DevCardSkeleton key={i} />)}</Grid></Page>}>
      <Directory />
    </Suspense>
  );
}
