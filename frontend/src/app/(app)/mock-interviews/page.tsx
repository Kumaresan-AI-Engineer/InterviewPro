"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ErrorState, Page, PageHeader, Skeleton } from "@/components/common/page";
import { MockHistory } from "@/components/mock/history-list";
import { SetupCard } from "@/components/mock/setup-card";
import { useCompanies } from "@/lib/queries";

function MockHome() {
  const sp = useSearchParams();
  const companies = useCompanies({ page_size: 100, sort: "name" });
  const list = companies.data?.items ?? [];
  return (
    <Page>
      <PageHeader eyebrow="Prepare" title="Mock Interviews" description="Rehearse in a realistic interview room with practice questions drawn from what past candidates were asked. Get scored feedback when you finish." />
      <div className="space-y-6">
        {companies.isError ? (
          <ErrorState error={companies.error} onRetry={() => companies.refetch()} />
        ) : companies.isLoading ? (
          <Skeleton className="h-96 w-full rounded-2xl" />
        ) : (
          <SetupCard companies={list} initialCompany={sp.get("company") ?? ""} initialRole={sp.get("role") ?? ""} />
        )}
        <MockHistory companies={list} />
      </div>
    </Page>
  );
}

export default function MockInterviewsPage() {
  return (
    <Suspense fallback={<Page><Skeleton className="h-96 w-full rounded-2xl" /></Page>}>
      <MockHome />
    </Suspense>
  );
}
