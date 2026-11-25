"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FilePlus2, SearchX } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { errMsg } from "@/lib/mutations";
import { useCrumbs } from "@/lib/crumbs";
import { useJob, useJobActions } from "@/lib/queries-submit";
import type { ExtractionJob } from "@/lib/types";
import { ConfirmDialog } from "@/components/common/controls";
import { EmptyState, ErrorState, Page, Skeleton } from "@/components/common/page";
import { ProblemView, ProcessingView, usePacedStages } from "@/components/submit/processing";
import { ReviewPage } from "@/components/submit/review-page";

/** Remounted (via `key`) on every retry / replace-source so the stage checklist replays for the new run. */
function JobBody({ jobId, job, run, onRestart, onDiscard }: { jobId: string; job: ExtractionJob; run: number; onRestart: (fn: () => Promise<unknown>) => Promise<void>; onDiscard: () => void }) {
  const { retry, replaceSource } = useJobActions(jobId);
  const pace = usePacedStages(job, run > 0);

  if (!pace.ready) return <div className="mx-auto max-w-4xl"><Skeleton className="h-[340px] rounded-2xl" /></div>;
  const problem = (job.status === "failed" && pace.caughtUp) || (job.status === "completed_empty" && pace.settled);
  if (problem)
    return (
      <ProblemView
        job={job} pace={pace} retrying={retry.isPending} replacing={replaceSource.isPending} onDiscard={onDiscard}
        onRetry={() => onRestart(() => retry.mutateAsync()).catch((e) => toast.error(errMsg(e)))}
        onReplace={(t) => onRestart(() => replaceSource.mutateAsync(t)).then(() => { toast.success("Conversation received", { description: "Extraction is running again." }); })}
      />
    );
  if (job.status === "completed" && pace.settled) return <ReviewPage jobId={jobId} />;
  return <ProcessingView job={job} pace={pace} />;
}

export default function JobPage() {
  const { jobId } = useParams<{ jobId: string }>();
  const router = useRouter();
  const job = useJob(jobId);
  const [run, setRun] = useState(0);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const { discard } = useJobActions(jobId);
  const d = job.data;

  useCrumbs(d ? [{ label: "Submit Interview", href: "/submit" }, { label: d.company ? `${d.company.name} · ${d.session?.job_role ?? ""}` : "Submission" }] : undefined);

  const restart = async (fn: () => Promise<unknown>) => {
    await fn();
    setRun((n) => n + 1);
  };

  let body: React.ReactNode;
  if (job.isLoading) body = <div className="mx-auto max-w-4xl"><Skeleton className="h-[340px] rounded-2xl" /></div>;
  else if (job.error instanceof ApiError && job.error.status === 404)
    body = <EmptyState icon={SearchX} title="Submission not found" description="It may have been discarded, or it belongs to someone else." action={<Button render={<Link href="/submit" />}><FilePlus2 /> Back to Submit</Button>} />;
  else if (job.error || !d) body = <ErrorState error={job.error} onRetry={() => job.refetch()} />;
  else body = <JobBody key={run} jobId={jobId} job={d} run={run} onRestart={restart} onDiscard={() => setConfirmDiscard(true)} />;

  return (
    <Page>
      {body}
      <ConfirmDialog
        open={confirmDiscard}
        onOpenChange={setConfirmDiscard}
        destructive
        title="Discard this submission?"
        description="The submission and any pasted or uploaded conversation will be permanently deleted. This can't be undone."
        confirmLabel="Discard submission"
        loading={discard.isPending}
        onConfirm={async () => {
          try { await discard.mutateAsync(); toast.success("Submission discarded"); router.push("/submit"); } catch (e) { toast.error(errMsg(e)); }
        }}
      />
    </Page>
  );
}
