"use client";

import Link from "next/link";
import { ChevronRight, FilePlus2, Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDate, timeAgo } from "@/lib/format";
import { useMySubmissions, type SubmissionListItem } from "@/lib/queries-submit";
import { CompanyLogo } from "@/components/common/identity";
import { ModeBadge, Pill, type Tone } from "@/components/common/badges";
import { EmptyState, ErrorState, Skeleton } from "@/components/common/page";

export function jobStatusMeta(j: SubmissionListItem): { label: string; tone: Tone } {
  if (j.status === "failed") return { label: "Needs attention", tone: "rose" };
  if (j.status === "completed_empty") return { label: "No questions found", tone: "amber" };
  if (j.status === "queued" || j.status === "running") return { label: "Processing", tone: "sky" };
  const ex = (j.session as { extraction_status?: string } | null)?.extraction_status;
  if (ex === "published") return { label: "Published", tone: "emerald" };
  return { label: "Awaiting review", tone: "indigo" };
}

export function MySubmissions({ onNew }: { onNew: () => void }) {
  const { data, isLoading, error, refetch } = useMySubmissions();
  if (isLoading) return <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[76px] rounded-2xl" />)}</div>;
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  const items = data?.items ?? [];
  if (!items.length)
    return <EmptyState icon={Inbox} title="You haven't submitted any interviews yet" description="Share a ChatGPT conversation about an interview and we'll turn it into reviewed, searchable questions." action={<Button onClick={onNew}><FilePlus2 /> Submit your first interview</Button>} />;
  return (
    <ul className="space-y-3">
      {items.map((j) => {
        const st = jobStatusMeta(j);
        return (
          <li key={j.id}>
            <Link href={`/submit/${j.id}`} className="surface surface-hover group flex items-center gap-3.5 p-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/40 sm:gap-4">
              <CompanyLogo name={j.company?.name ?? "?"} color={j.company?.color} size={40} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <p className="truncate text-sm font-semibold">{j.company?.name ?? "Unknown client"}</p>
                  <Pill tone={st.tone}>{st.label}</Pill>
                  <span className="hidden sm:inline-flex"><ModeBadge mode={j.mode} /></span>
                </div>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {j.session?.job_role ?? "—"} · Interviewed {formatDate(j.session?.interview_date)} · Submitted {timeAgo(j.created_at)}
                </p>
              </div>
              <div className="hidden shrink-0 text-right sm:block">
                <p className="text-sm font-semibold tabular-nums">{j.stats?.total_questions ?? "—"}</p>
                <p className="text-[11px] text-muted-foreground">questions</p>
              </div>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
