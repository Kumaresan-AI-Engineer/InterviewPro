"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronRight, MessageSquareText, Search, UserRound } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DevAvatar } from "@/components/common/identity";
import { StatusBadge } from "@/components/common/badges";
import { EmptyState } from "@/components/common/page";
import { SearchInput } from "@/components/common/controls";
import { formatDate } from "@/lib/format";
import type { CompanyGraph } from "@/lib/types";
import { attemptHref } from "./layout";

export function DeveloperListView({ graph }: { graph: CompanyGraph }) {
  const [q, setQ] = useState("");
  const companyId = graph.company.id;
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return graph.developers.filter((d) => !t || `${d.developer.name} ${d.latest_role ?? ""} ${d.developer.designation ?? ""}`.toLowerCase().includes(t));
  }, [graph, q]);

  return (
    <div className="space-y-4">
      {graph.developers.length > 4 && (
        <SearchInput value={q} onChange={setQ} placeholder="Search developers or roles…" className="max-w-sm" />
      )}
      {list.length === 0 ? (
        <EmptyState icon={Search} title="No developers match" description="Try a different name or role." />
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {list.map((gd) => {
            const dev = gd.developer;
            return (
              <li key={dev.id} className="surface flex flex-col overflow-hidden">
                <div className="flex flex-wrap items-start gap-3 p-4">
                  <DevAvatar name={dev.name} color={dev.avatar_color} size={44} />
                  <div className="min-w-0 flex-1 basis-40">
                    <Link href={`/developers/${dev.id}?company=${companyId}`} className="block truncate text-[15px] font-semibold hover:text-primary">{dev.name}</Link>
                    <p className="truncate text-xs text-muted-foreground">
                      {gd.latest_role ?? dev.designation}
                      {dev.experience_years != null && ` · ${dev.experience_years} yrs experience`}
                    </p>
                    <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                      {gd.attempts.length} attempt{gd.attempts.length === 1 ? "" : "s"} · {gd.total_rounds} rounds · {gd.total_questions} questions
                    </p>
                  </div>
                  <Link href={`/developers/${dev.id}?company=${companyId}`} className={cn(buttonVariants({ size: "sm", variant: "outline" }), "shrink-0")}>
                    <MessageSquareText /> <span className="hidden sm:inline">View Questions</span><span className="sm:hidden">Questions</span>
                  </Link>
                </div>
                <ul className="divide-y border-t bg-muted/25">
                  {gd.attempts.map((a) => (
                    <li key={a.id}>
                      <Link href={attemptHref(dev.id, companyId, a.id)} className="group flex items-center gap-3 px-4 py-3 outline-none transition-colors hover:bg-accent/50 focus-visible:bg-accent/60">
                        <span className="grid h-7 min-w-7 shrink-0 place-items-center rounded-lg bg-accent px-1.5 text-xs font-semibold tabular-nums text-accent-foreground">#{a.attempt_number}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">Interview Attempt {a.attempt_number} · {a.job_role}</span>
                          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                            <span className="tabular-nums">{formatDate(a.interview_date)}</span>
                            <StatusBadge status={a.status} />
                            <span className="tabular-nums">{a.rounds.length} round{a.rounds.length === 1 ? "" : "s"} · {a.question_count} question{a.question_count === 1 ? "" : "s"}</span>
                          </span>
                        </span>
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                      </Link>
                    </li>
                  ))}
                </ul>
                <Link href={`/developers/${dev.id}`} className="flex items-center gap-1.5 border-t px-4 py-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-primary">
                  <UserRound className="size-3.5" /> Open full profile <ArrowRight className="size-3" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
