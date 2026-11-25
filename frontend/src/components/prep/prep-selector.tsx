"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, NativeSelect } from "@/components/common/controls";
import { CompanyLogo } from "@/components/common/identity";
import { useOverview } from "@/lib/queries";
import type { Company } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Company + role picker (re-mount with a `key` when the URL selection changes). Changing the company applies immediately; the role is applied with the button / Enter. */
export function PrepSelector({
  companies, companyId, role, onApply, loading, compact,
}: {
  companies: Company[]; companyId: string; role: string; onApply: (companyId: string, role: string) => void; loading?: boolean; compact?: boolean;
}) {
  const [cid, setCid] = useState(companyId);
  const [r, setR] = useState(role);
  const roles = useOverview(cid ? { company_id: cid } : { company_id: "__none__" });
  const suggestions = cid ? (roles.data?.by_role ?? []).map((x) => x.name).filter((n) => n && n !== "Unknown") : [];
  const dirty = cid !== companyId || r.trim() !== role.trim();

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); if (cid) onApply(cid, r.trim()); }}
      className={cn("surface p-4 sm:p-5", compact && "p-3.5 sm:p-4")}
    >
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
        <Field label="Client company" htmlFor="prep-company">
          <NativeSelect
            id="prep-company"
            value={cid}
            placeholder="Choose a client company…"
            onChange={(v) => { setCid(v); setR(""); if (v) onApply(v, ""); }}
            options={companies.map((c) => ({ value: c.id, label: c.name }))}
            className="[&_select]:h-10"
          />
        </Field>
        <Field label="Job role (optional)" htmlFor="prep-role">
          <Input id="prep-role" value={r} onChange={(e) => setR(e.target.value)} placeholder="e.g. AI Engineer" className="h-10 bg-card" disabled={!cid} maxLength={80} />
        </Field>
        <Button type="submit" size="lg" className="h-10 px-4" disabled={!cid || loading || !dirty}>
          <Sparkles /> {loading ? "Building…" : "Build my plan"}
        </Button>
      </div>
      {suggestions.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">Roles seen at this client:</span>
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => { setR(s); onApply(cid, s); }}
              className={cn("rounded-full border bg-card px-2.5 py-1 text-xs transition-colors hover:border-primary/40 hover:text-primary", r.trim().toLowerCase() === s.toLowerCase() && "border-primary/50 bg-accent text-accent-foreground")}
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </form>
  );
}

export function CompanyTile({ company, onPick }: { company: Company; onPick: () => void }) {
  return (
    <button type="button" onClick={onPick} className="surface surface-hover group flex items-center gap-3 p-3 text-left">
      <CompanyLogo name={company.name} color={company.color} size={40} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium group-hover:text-primary">{company.name}</span>
        <span className="block truncate text-xs text-muted-foreground">{company.stats.questions} questions · {company.stats.attempts} interviews</span>
      </span>
    </button>
  );
}
