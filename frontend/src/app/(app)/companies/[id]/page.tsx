"use client";

import { Suspense, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { FilePlus2, LayoutList, Monitor, Network, TriangleAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Page } from "@/components/common/page";
import { EmptyState, ErrorState, Skeleton } from "@/components/common/page";
import { ConfirmDialog, Segmented } from "@/components/common/controls";
import { CompanyGraphView } from "@/components/graph/company-graph";
import { CompanyHeader } from "@/components/graph/company-header";
import { CompanyEditDialog } from "@/components/graph/company-edit-dialog";
import { DeveloperListView } from "@/components/graph/developer-list-view";
import { canReview, isAdmin, useAuth } from "@/lib/auth";
import { useCrumbs } from "@/lib/crumbs";
import { ApiError } from "@/lib/api";
import { useCompany, useCompanyGraph } from "@/lib/queries";
import { useDeleteCompany } from "@/lib/queries-dev";

const MQ = "(min-width: 768px)";
function useIsDesktop() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(MQ);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(MQ).matches,
    () => undefined,
  );
}

type View = "graph" | "list";

function CompanyDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const role = useAuth((s) => s.user?.role);
  const isDesktop = useIsDesktop();
  const company = useCompany(id);
  const graph = useCompanyGraph(id);
  const del = useDeleteCompany(id);
  const [editOpen, setEditOpen] = useState(false);
  const [delOpen, setDelOpen] = useState(false);

  useCrumbs(company.data ? [{ label: "Client Companies", href: "/companies" }, { label: company.data.name }] : undefined);

  const requested = params.get("view") === "list" ? "list" : "graph";
  const view: View = isDesktop === false ? "list" : requested;
  const setView = (v: View) => {
    const next = new URLSearchParams(params.toString());
    next.set("view", v);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  if (company.isError) {
    const notFound = company.error instanceof ApiError && company.error.status === 404;
    return (
      <Page>
        {notFound ? (
          <EmptyState icon={TriangleAlert} title="Company not found" description="It may have been removed, or the link is incorrect." action={<Link href="/companies" className={buttonVariants()}>Back to companies</Link>} />
        ) : (
          <ErrorState error={company.error} onRetry={() => company.refetch()} />
        )}
      </Page>
    );
  }
  if (!company.data) {
    return (
      <Page>
        <div className="surface space-y-5 p-6">
          <div className="flex items-center gap-4">
            <Skeleton className="size-16 rounded-2xl" />
            <div className="flex-1 space-y-2.5">
              <Skeleton className="h-6 w-1/3" />
              <Skeleton className="h-3.5 w-1/2" />
            </div>
          </div>
          <Skeleton className="h-4 w-3/4" />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20" />)}
          </div>
        </div>
        <Skeleton className="mt-6 h-[520px] rounded-2xl" />
      </Page>
    );
  }

  const c = company.data;
  const attempts = c.stats.attempts;
  const canDelete = isAdmin(role);

  return (
    <Page className="space-y-6">
      <CompanyHeader company={c} canEdit={canReview(role)} canDelete={canDelete} onEdit={() => setEditOpen(true)} onDelete={() => setDelOpen(true)} />

      <section aria-labelledby="graph-h" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="graph-h" className="text-base font-semibold">{view === "graph" ? "Developer relationship graph" : "Developers & interview attempts"}</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {view === "graph" ? "Hover a developer for a summary. Click to reveal attempts, rounds and question counts." : "Every developer who interviewed with this client, with each attempt listed separately."}
            </p>
          </div>
          {isDesktop && (
            <Segmented<View>
              value={view}
              onChange={setView}
              options={[
                { value: "graph", label: "Graph view", icon: Network },
                { value: "list", label: "Developer list", icon: LayoutList },
              ]}
            />
          )}
        </div>

        {isDesktop === false && (
          <p className="flex items-start gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            <Monitor className="mt-0.5 size-3.5 shrink-0" /> The interactive relationship graph is available on larger screens (tablet landscape and up). Here is the same data as a list.
          </p>
        )}

        {graph.isError ? (
          <ErrorState error={graph.error} onRetry={() => graph.refetch()} />
        ) : !graph.data || isDesktop === undefined ? (
          <Skeleton className="h-[560px] rounded-2xl" />
        ) : graph.data.developers.length === 0 ? (
          <EmptyState
            icon={Network}
            title="No interviews recorded for this company yet"
            description="Once a developer submits a ChatGPT interview conversation, they appear here with every attempt, round and question."
            action={<Link href="/submit" className={buttonVariants()}><FilePlus2 /> Submit interview</Link>}
          />
        ) : view === "graph" ? (
          <CompanyGraphView graph={graph.data} />
        ) : (
          <DeveloperListView graph={graph.data} />
        )}
      </section>

      {canReview(role) && <CompanyEditDialog company={c} open={editOpen} onOpenChange={setEditOpen} />}
      {canDelete && (
        <ConfirmDialog
          open={delOpen}
          onOpenChange={setDelOpen}
          destructive
          loading={del.isPending}
          title={`Delete ${c.name}?`}
          confirmLabel={attempts > 0 ? "Delete company and all records" : "Delete company"}
          description={
            attempts > 0 ? (
              <>
                This permanently removes <b>{c.name}</b> and cascades to <b>{attempts} interview attempt{attempts === 1 ? "" : "s"}</b>, all of their rounds and <b>{c.stats.questions} published question{c.stats.questions === 1 ? "" : "s"}</b> (plus any unpublished ones). Developer profiles are kept. This cannot be undone.
              </>
            ) : (
              <>This permanently removes <b>{c.name}</b>. It has no interview attempts. This cannot be undone.</>
            )
          }
          onConfirm={async () => {
            try {
              await del.mutateAsync(attempts > 0);
              router.push("/companies");
            } catch {
              /* toast shown by the mutation */
            }
          }}
        />
      )}
    </Page>
  );
}

export default function CompanyPage() {
  return (
    <Suspense fallback={<Page><Skeleton className="h-64 rounded-2xl" /></Page>}>
      <CompanyDetail />
    </Suspense>
  );
}
