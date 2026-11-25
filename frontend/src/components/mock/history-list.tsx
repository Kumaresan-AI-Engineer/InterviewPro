"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, History, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/common/badges";
import { ConfirmDialog } from "@/components/common/controls";
import { CompanyLogo } from "@/components/common/identity";
import { EmptyState, ErrorState, SectionCard, Skeleton } from "@/components/common/page";
import { formatDate, timeAgo } from "@/lib/format";
import { useDeleteMock, useMocks, type MockSummary } from "@/lib/queries-prep";
import type { Company } from "@/lib/types";
import { cn } from "@/lib/utils";

export const scoreTone = (s: number) => (s >= 70 ? "text-success" : s >= 45 ? "text-warning" : "text-destructive");

function Row({ m, company, onDelete }: { m: MockSummary; company?: Company; onDelete: () => void }) {
  const done = m.status === "completed";
  return (
    <li className="group flex items-center gap-3 border-b px-4 py-3 last:border-b-0 hover:bg-muted/40 sm:px-5">
      <CompanyLogo name={m.company_name} color={company?.color} size={38} />
      <Link href={`/mock-interviews/${m.id}`} className="min-w-0 flex-1">
        <p className="text-sm font-medium group-hover:text-primary sm:truncate">{m.job_role} <span className="font-normal text-muted-foreground">at {m.company_name}</span></p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span title={formatDate(m.created_at, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}>{timeAgo(m.created_at)}</span>
          <span>·</span><span>{m.difficulty}{m.round_type ? ` · ${m.round_type}` : ""}</span>
          <span>·</span><span>{done ? `${m.question_count} questions` : `${m.answered}/${m.question_count} answered`}</span>
          <span className="sm:hidden">·</span><span className={cn("sm:hidden", done ? "text-success" : "text-info")}>{done ? "Completed" : "In progress"}</span>
        </p>
      </Link>
      {done ? <Pill tone="emerald" className="hidden sm:inline-flex">Completed</Pill> : <Pill tone="sky" className="hidden sm:inline-flex">In progress</Pill>}
      <div className="w-14 text-right">
        {done && typeof m.overall === "number" ? <><span className={cn("text-lg font-semibold tabular-nums", scoreTone(m.overall))}>{m.overall}</span><span className="text-xs text-muted-foreground">/100</span></> : <span className="text-xs text-muted-foreground">—</span>}
      </div>
      <div className="flex shrink-0 items-center">
        <Button variant="ghost" size="sm" className="hidden sm:inline-flex" render={<Link href={`/mock-interviews/${m.id}`} />}>{done ? "Results" : "Resume"} <ArrowUpRight /></Button>
        <Button variant="ghost" size="icon-sm" aria-label="Delete mock interview" onClick={onDelete}><Trash2 /></Button>
      </div>
    </li>
  );
}

export function MockHistory({ companies }: { companies: Company[] }) {
  const mocks = useMocks();
  const del = useDeleteMock();
  const [target, setTarget] = useState<MockSummary | null>(null);
  const byId = new Map(companies.map((c) => [c.id, c]));
  const items = mocks.data?.items ?? [];

  return (
    <SectionCard title="Your mock interviews" description="Open a finished interview to review feedback, or resume one in progress." bodyClassName="p-0">
      {mocks.isError ? (
        <div className="p-5"><ErrorState error={mocks.error} onRetry={() => mocks.refetch()} /></div>
      ) : mocks.isLoading ? (
        <div className="space-y-3 p-5">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
      ) : items.length === 0 ? (
        <div className="p-5"><EmptyState icon={History} title="No mock interviews yet" description="Your first one takes about 20 minutes. Set it up above and your scores will show up here." className="py-10" /></div>
      ) : (
        <ul>{items.map((m) => <Row key={m.id} m={m} company={byId.get(m.company_id)} onDelete={() => setTarget(m)} />)}</ul>
      )}
      <ConfirmDialog
        open={!!target}
        onOpenChange={(o) => !o && setTarget(null)}
        title="Delete this mock interview?"
        description={target ? <>Your answers and feedback for <b>{target.job_role} at {target.company_name}</b> will be permanently removed.</> : null}
        confirmLabel="Delete"
        destructive
        loading={del.isPending}
        onConfirm={async () => { if (target) await del.mutateAsync(target.id).catch(() => {}); }}
      />
    </SectionCard>
  );
}
