"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, History, Sparkles } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Skeleton, ErrorState } from "@/components/common/page";
import { DifficultyBadge, TopicBadge } from "@/components/common/badges";
import { CompanyLogo } from "@/components/common/identity";
import { QuestionCard } from "@/components/questions/question-card";
import { ReviewActions } from "@/components/questions/review-actions";
import { useQuestion } from "@/lib/queries";
import { ApiError } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export function QuestionDetailSheet({ id, onClose, onOpen, reviewer, highlight }: { id: string | null; onClose: () => void; onOpen: (id: string) => void; reviewer: boolean; highlight?: string }) {
  // keep showing the last question while the sheet animates closed
  const [last, setLast] = useState(id);
  if (id && id !== last) setLast(id);
  const shown = id ?? last;
  const { data: q, isLoading, error, refetch } = useQuestion(shown);
  const notFound = error instanceof ApiError && error.status === 404;

  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-3xl">
        <SheetHeader className="border-b px-5 py-4 pr-14">
          <SheetTitle className="text-base font-semibold">Question details</SheetTitle>
          <SheetDescription>Both answers, every time this question was asked, and similar questions from other interviews.</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto bg-muted/20 px-5 py-5">
          {isLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-28 w-full rounded-2xl" />
              <Skeleton className="h-48 w-full rounded-2xl" />
              <Skeleton className="h-32 w-full rounded-2xl" />
            </div>
          ) : error ? (
            notFound ? <ErrorState error={new Error("This question doesn't exist or isn't visible to you. It may not be published yet.")} /> : <ErrorState error={error} onRetry={() => refetch()} />
          ) : q ? (
            <div className="space-y-7">
              <QuestionCard
                key={q.id}
                q={q}
                defaultOpen
                showContext
                showReview={reviewer}
                highlight={highlight}
                label={`R${q.round_number}·Q${q.number}`}
                actions={reviewer ? <ReviewActions q={q} /> : undefined}
              />

              <section aria-labelledby="occ-h">
                <h3 id="occ-h" className="mb-1 flex items-center gap-2 text-sm font-semibold">
                  <History className="size-4 text-muted-foreground" /> Every time this was asked
                  <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">{q.occurrence_list.length}</span>
                </h3>
                <p className="mb-3 text-xs text-muted-foreground">Each occurrence is a separate interview record, never merged. Open the developer to see that interview in context.</p>
                {q.occurrence_list.length === 0 ? (
                  <p className="rounded-xl border border-dashed bg-card/60 p-4 text-sm text-muted-foreground">This question is not published, so no public occurrence history exists yet.</p>
                ) : (
                  <ol className="surface divide-y">
                    {q.occurrence_list.map((o) => {
                      const current = o.question_id === q.id;
                      return (
                        <li key={o.question_id} className={cn("flex items-center gap-3 px-4 py-3", current && "bg-accent/40")}>
                          <CompanyLogo name={o.company.name} color={o.company.color} size={32} className="rounded-lg" />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm">
                              Asked at <Link href={`/companies/${o.company.id}`} className="font-medium hover:text-primary">{o.company.name}</Link> by{" "}
                              <Link href={`/developers/${o.developer.id}?company=${o.company.id}`} className="font-medium hover:text-primary">{o.developer.name ?? "a developer"}</Link>
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {[o.round_name, o.attempt_number ? `Attempt ${o.attempt_number}` : null, o.interview_date ? formatDate(o.interview_date) : null].filter(Boolean).join(" · ")}
                              {current && <span className="ml-1.5 rounded bg-primary/10 px-1 py-px text-[10px] font-medium text-primary">this record</span>}
                            </p>
                          </div>
                          <Button variant="ghost" size="icon-sm" aria-label={`Open ${o.developer.name ?? "developer"}'s interview history at ${o.company.name}`} render={<Link href={`/developers/${o.developer.id}?company=${o.company.id}`} />}>
                            <ArrowUpRight />
                          </Button>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>

              <section aria-labelledby="sim-h">
                <h3 id="sim-h" className="mb-1 flex items-center gap-2 text-sm font-semibold">
                  <Sparkles className="size-4 text-muted-foreground" /> Semantically similar questions
                </h3>
                <p className="mb-3 text-xs text-muted-foreground">Ranked by embedding similarity (a lexical approximation when demo embeddings are in use). Different wording, related ground.</p>
                {q.similar.length === 0 ? (
                  <p className="rounded-xl border border-dashed bg-card/60 p-4 text-sm text-muted-foreground">No similar questions found above the similarity threshold.</p>
                ) : (
                  <ul className="space-y-2">
                    {q.similar.map((s) => (
                      <li key={s.id}>
                        <button type="button" onClick={() => onOpen(s.id)} className="surface surface-hover flex w-full items-start gap-3 p-3.5 text-left">
                          <span className="mt-0.5 grid h-6 min-w-11 place-items-center rounded-md bg-accent px-1.5 text-[11px] font-semibold tabular-nums text-accent-foreground">{Math.round(s.similarity * 100)}%</span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[13.5px] font-medium leading-snug">{s.question_text}</span>
                            <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              <TopicBadge topic={s.topic} short />
                              <DifficultyBadge difficulty={s.difficulty} />
                              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                                <span className="size-2 rounded-full" style={{ background: s.company.color }} /> {s.company.name}
                              </span>
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
