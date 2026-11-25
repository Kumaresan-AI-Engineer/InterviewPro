"use client";

import { useParams } from "next/navigation";
import Link from "next/link";
import { FileQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, Page, PageHeader, Skeleton } from "@/components/common/page";
import { InterviewRoom } from "@/components/mock/interview-room";
import { ResultsView } from "@/components/mock/results-view";
import { ApiError } from "@/lib/api";
import { useCrumbs } from "@/lib/crumbs";
import { useMock } from "@/lib/queries-prep";

export default function MockInterviewPage() {
  const { id } = useParams<{ id: string }>();
  const mock = useMock(id);
  const m = mock.data;
  useCrumbs(m ? [{ label: "Mock Interviews", href: "/mock-interviews" }, { label: `${m.job_role} · ${m.company_name}` }] : undefined);

  if (mock.isLoading) {
    return (
      <Page className="max-w-[1100px]">
        <Skeleton className="h-[26rem] w-full rounded-3xl" />
        <Skeleton className="mt-4 h-64 w-full rounded-3xl" />
      </Page>
    );
  }
  if (mock.isError) {
    const notFound = mock.error instanceof ApiError && mock.error.status === 404;
    return (
      <Page>
        {notFound ? (
          <EmptyState icon={FileQuestion} title="Mock interview not found" description="It may have been deleted, or it belongs to another account." action={<Button render={<Link href="/mock-interviews" />}>Back to mock interviews</Button>} />
        ) : (
          <ErrorState error={mock.error} onRetry={() => mock.refetch()} />
        )}
      </Page>
    );
  }
  if (!m) return null;

  if (m.status === "in_progress") return <InterviewRoom key={m.id} mock={m} />;

  return (
    <Page>
      <PageHeader eyebrow="Mock interview results" title={`${m.job_role} at ${m.company_name}`} description="Your scored interview, with feedback on every answer." />
      <ResultsView mock={m} />
    </Page>
  );
}
