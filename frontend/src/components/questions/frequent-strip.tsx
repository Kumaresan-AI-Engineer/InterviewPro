"use client";

import { useState } from "react";
import { ChevronDown, Flame } from "lucide-react";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/common/page";
import { TopicBadge, DifficultyBadge } from "@/components/common/badges";
import { CompanyLogo } from "@/components/common/identity";
import { useFrequentQuestions } from "@/lib/queries";

export function FrequentStrip({ companyId, topic, onOpen }: { companyId?: string; topic?: string; onOpen: (id: string) => void }) {
  const [open, setOpen] = useState(true);
  const { data, isLoading, isError } = useFrequentQuestions({ limit: 8, company_id: companyId || undefined, topic: topic || undefined });
  const items = (data?.items ?? []).filter((i) => i.occurrences > 1);

  if (isError || (!isLoading && items.length === 0)) return null;

  return (
    <section aria-labelledby="freq-h" className="mb-6">
      <div className="mb-3 flex items-center justify-between">
        <h2 id="freq-h" className="flex items-center gap-2 text-sm font-semibold">
          <span className="grid size-6 place-items-center rounded-md bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"><Flame className="size-3.5" /></span>
          Frequently asked across clients
          <span className="hidden text-xs font-normal text-muted-foreground sm:inline">Questions that keep coming back. Click one to see every occurrence.</span>
        </h2>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          {open ? "Hide" : "Show"} <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
        </button>
      </div>
      {open && (
        <div className="-mx-4 flex snap-x scroll-pl-4 gap-3 overflow-x-auto px-4 pb-2 sm:scroll-pl-6 lg:scroll-pl-0 no-scrollbar sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
          {isLoading
            ? Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="surface w-[280px] shrink-0 space-y-3 p-4">
                  <Skeleton className="h-4 w-8" />
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-5 w-2/3" />
                </div>
              ))
            : items.map((f, i) => {
                const shown = f.companies.slice(0, 4);
                return (
                  <button
                    key={f.canonical_id}
                    type="button"
                    onClick={() => onOpen(f.sample_question_id)}
                    className="surface surface-hover group flex w-[280px] shrink-0 snap-start flex-col gap-3 p-4 text-left"
                  >
                    <div className="flex items-center justify-between">
                      <span className="grid h-6 min-w-6 place-items-center rounded-md bg-accent px-1.5 text-[11px] font-semibold tabular-nums text-accent-foreground">#{i + 1}</span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                        <Flame className="size-3" /> Asked {f.occurrences}× across {f.companies.length} {f.companies.length === 1 ? "client" : "clients"}
                      </span>
                    </div>
                    <p className="line-clamp-3 min-h-[3.9rem] text-[13.5px] font-medium leading-snug group-hover:text-primary">{f.text}</p>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <TopicBadge topic={f.topic} short />
                        <DifficultyBadge difficulty={f.difficulty} />
                      </div>
                      <div className="flex items-center" title={f.companies.map((c) => c.name).join(", ")}>
                        {shown.map((c, k) => (
                          <CompanyLogo key={c.id} name={c.name} color={c.color} size={22} className={cn("rounded-md ring-2 ring-card", k && "-ml-1.5")} />
                        ))}
                        {f.companies.length > shown.length && <span className="ml-1 text-[10px] text-muted-foreground">+{f.companies.length - shown.length}</span>}
                      </div>
                    </div>
                  </button>
                );
              })}
        </div>
      )}
    </section>
  );
}
