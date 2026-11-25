"use client";

import { useEffect, useRef, useState } from "react";
import { Bookmark, Code2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import { NativeSelect, useDebounced } from "@/components/common/controls";
import { useCompanies, useDevelopers, useTaxonomy } from "@/lib/queries";
import type { BankFilters } from "./bank-state";
import { DIFFICULTIES, STATUSES, TOPICS } from "./bank-state";

type SetFn = (patch: Record<string, string | string[] | boolean | number | null | undefined>) => void;

function Group({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="eyebrow">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

function ToggleRow({ icon: Icon, label, checked, onChange, id }: { icon: React.ElementType; label: string; checked: boolean; onChange: (v: boolean) => void; id: string }) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2 text-sm shadow-card transition-colors hover:border-ring/40">
      <span className="flex items-center gap-2"><Icon className="size-4 text-muted-foreground" /> {label}</span>
      <Switch id={id} checked={checked} onCheckedChange={onChange} size="sm" />
    </label>
  );
}

export function BankFiltersPanel({
  filters, set, topicFacets, difficultyFacets, reviewer, idPrefix = "f",
}: {
  filters: BankFilters;
  set: SetFn;
  topicFacets?: Record<string, number>;
  difficultyFacets?: Record<string, number>;
  reviewer: boolean;
  idPrefix?: string;
}) {
  const companies = useCompanies({ page_size: 100 });
  const devs = useDevelopers({ page_size: 100 });
  const tax = useTaxonomy();

  // free-text job role: local state, debounced into the URL
  const [role, setRole] = useState(filters.jobRole);
  const dRole = useDebounced(role, 350);
  const lastRole = useRef(filters.jobRole);
  useEffect(() => {
    if (dRole !== lastRole.current) {
      lastRole.current = dRole;
      set({ job_role: dRole.trim() ? dRole : null });
    }
  }, [dRole, set]);
  useEffect(() => {
    if (filters.jobRole !== lastRole.current) {
      lastRole.current = filters.jobRole;
      setRole(filters.jobRole);
    }
  }, [filters.jobRole]);

  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <div className="space-y-5">
      <Group title="Client company">
        <NativeSelect
          aria-label="Client company"
          value={filters.company}
          onChange={(v) => set({ company: v })}
          placeholder="All client companies"
          options={(companies.data?.items ?? []).map((c) => ({ value: c.id, label: c.name }))}
        />
      </Group>

      <Group title="Topic" aside={filters.topics.length > 0 && <button className="text-[11px] font-medium text-primary hover:underline" onClick={() => set({ topic: null })}>Clear</button>}>
        <div role="group" aria-label="Topic" className="-mx-1 flex max-h-60 flex-wrap gap-1.5 overflow-y-auto px-1 py-0.5">
          {TOPICS.map((t) => {
            const on = filters.topics.includes(t);
            const n = topicFacets?.[t];
            const disabled = !on && topicFacets !== undefined && !n;
            return (
              <button
                key={t}
                type="button"
                aria-pressed={on}
                disabled={disabled}
                title={t}
                onClick={() => set({ topic: toggle(filters.topics, t) })}
                className={cn(
                  "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors",
                  on ? "border-primary bg-primary text-primary-foreground shadow-card" : "bg-card text-foreground/80 hover:border-ring/50 hover:bg-muted",
                  disabled && "pointer-events-none opacity-40",
                )}
              >
                {t}
                {n !== undefined && <span className={cn("tabular-nums", on ? "text-primary-foreground/80" : "text-muted-foreground")}>{n}</span>}
              </button>
            );
          })}
        </div>
      </Group>

      <Group title="Difficulty">
        <div role="group" aria-label="Difficulty" className="grid grid-cols-3 gap-1.5">
          {DIFFICULTIES.map((d) => {
            const on = filters.difficulties.includes(d);
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                onClick={() => set({ difficulty: toggle(filters.difficulties, d) })}
                className={cn(
                  "flex h-14 flex-col items-center justify-center rounded-lg border text-xs font-medium transition-colors",
                  on ? "border-primary bg-accent text-accent-foreground ring-1 ring-primary/30" : "bg-card text-foreground/80 hover:border-ring/50 hover:bg-muted",
                )}
              >
                <span>{d}</span>
                <span className="tabular-nums text-[11px] text-muted-foreground">{difficultyFacets?.[d] ?? "–"}</span>
              </button>
            );
          })}
        </div>
      </Group>

      <Group title="Interview round">
        <NativeSelect aria-label="Interview round type" value={filters.round} onChange={(v) => set({ round: v })} placeholder="Any round" options={tax.data?.round_types ?? []} />
      </Group>

      <Group title="Job role">
        <input
          id={`${idPrefix}-role`}
          aria-label="Job role"
          value={role}
          onChange={(e) => setRole(e.target.value)}
          placeholder="e.g. Backend Engineer"
          className="h-9 w-full rounded-lg border border-input bg-card px-3 text-sm shadow-card outline-none transition-colors placeholder:text-muted-foreground hover:border-ring/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 dark:bg-input/30"
        />
      </Group>

      <Group title="Developer">
        <NativeSelect
          aria-label="Developer"
          value={filters.developer}
          onChange={(v) => set({ developer: v })}
          placeholder="Any developer"
          options={(devs.data?.items ?? []).map((d) => ({ value: d.id, label: d.name }))}
        />
      </Group>

      <div className="space-y-2">
        <ToggleRow id={`${idPrefix}-coding`} icon={Code2} label="Coding questions only" checked={filters.coding} onChange={(v) => set({ coding: v })} />
        <ToggleRow id={`${idPrefix}-bm`} icon={Bookmark} label="Bookmarked only" checked={filters.bookmarked} onChange={(v) => set({ bookmarked: v })} />
      </div>

      {reviewer && (
        <div className="space-y-4 rounded-xl border border-dashed bg-muted/30 p-3">
          <p className="eyebrow">Reviewer filters</p>
          <Group title="Review status">
            <NativeSelect aria-label="Review status" value={filters.status} onChange={(v) => set({ status: v === "published" ? null : v })} options={STATUSES} />
          </Group>
          <Group title="Question kind">
            <NativeSelect
              aria-label="Question kind"
              value={filters.kind}
              onChange={(v) => set({ kind: v })}
              placeholder="Reported + practice"
              options={[{ value: "reported", label: "Reported in interview" }, { value: "practice", label: "ChatGPT practice" }]}
            />
          </Group>
        </div>
      )}
    </div>
  );
}
