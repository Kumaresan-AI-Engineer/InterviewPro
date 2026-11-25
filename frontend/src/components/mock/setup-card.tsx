"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Clock, Minus, Play, Plus, ShieldCheck, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, NativeSelect, Segmented } from "@/components/common/controls";
import { CompanyLogo } from "@/components/common/identity";
import { useCreateMock } from "@/lib/queries-prep";
import { useOverview, useSystemStatus } from "@/lib/queries";
import { ApiError } from "@/lib/api";
import type { Company } from "@/lib/types";
import { cn } from "@/lib/utils";

const DIFFICULTIES = ["Mixed", "Easy", "Medium", "Hard"] as const;
const ROUNDS = ["Any round", "Screening", "Technical", "Coding", "System Design", "Managerial", "HR"];

export function SetupCard({ companies, initialCompany, initialRole }: { companies: Company[]; initialCompany: string; initialRole: string }) {
  const router = useRouter();
  const create = useCreateMock();
  const status = useSystemStatus();
  const [companyId, setCompanyId] = useState(initialCompany);
  const [role, setRole] = useState(initialRole);
  const [difficulty, setDifficulty] = useState<(typeof DIFFICULTIES)[number]>("Mixed");
  const [round, setRound] = useState("Any round");
  const [count, setCount] = useState(5);
  const [error, setError] = useState<string | null>(null);
  const roles = useOverview({ company_id: companyId || "__none__" });
  const suggestions = companyId ? (roles.data?.by_role ?? []).map((r) => r.name).filter((n) => n && n !== "Unknown") : [];
  const company = companies.find((c) => c.id === companyId);
  const valid = !!companyId && role.trim().length >= 2;
  const demo = status.data?.llm.demo_mode;

  const start = () => {
    setError(null);
    create.mutate(
      { company_id: companyId, job_role: role.trim(), difficulty, round_type: round === "Any round" ? null : round, question_count: count },
      {
        onSuccess: (m) => {
          toast.success("Interview ready", { description: `${m.question_count} questions prepared${m.question_count < count ? ` (only ${m.question_count} match your filters)` : ""}.` });
          router.push(`/mock-interviews/${m.id}`);
        },
        onError: (e) => {
          const msg = e instanceof ApiError ? e.message : "Could not start the interview";
          setError(msg);
          toast.error(e instanceof ApiError && e.status === 422 ? "No questions match these settings" : "Could not start the interview");
        },
      },
    );
  };

  return (
    <div className="surface grid overflow-hidden lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <form onSubmit={(e) => { e.preventDefault(); if (valid) start(); }} className="space-y-5 p-5 sm:p-6">
        <div>
          <p className="eyebrow mb-1">New interview</p>
          <h2 className="text-lg font-semibold tracking-tight">Set up your mock interview</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Client company" htmlFor="mock-company">
            <NativeSelect id="mock-company" value={companyId} onChange={(v) => { setCompanyId(v); setError(null); }} placeholder="Choose a client…" options={companies.map((c) => ({ value: c.id, label: c.name }))} className="[&_select]:h-10" />
          </Field>
          <Field label="Job role" htmlFor="mock-role">
            <Input id="mock-role" value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. AI Engineer" className="h-10 bg-card" maxLength={80} />
          </Field>
        </div>
        {suggestions.length > 0 && (
          <div className="-mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-muted-foreground">Seen at this client:</span>
            {suggestions.map((s) => (
              <button key={s} type="button" onClick={() => setRole(s)} className={cn("rounded-full border bg-card px-2.5 py-1 text-xs transition-colors hover:border-primary/40 hover:text-primary", role.trim().toLowerCase() === s.toLowerCase() && "border-primary/50 bg-accent text-accent-foreground")}>{s}</button>
            ))}
          </div>
        )}
        <Field label="Difficulty">
          <Segmented value={difficulty} onChange={setDifficulty} options={DIFFICULTIES.map((d) => ({ value: d, label: d }))} className="w-full [&>button]:flex-1 [&>button]:justify-center" />
        </Field>
        <Field label="Interview round">
          <div className="flex flex-wrap gap-1.5">
            {ROUNDS.map((r) => (
              <button key={r} type="button" onClick={() => setRound(r)} aria-pressed={round === r} className={cn("h-9 rounded-lg border bg-card px-3 text-sm transition-colors hover:border-primary/40", round === r && "border-primary bg-accent font-medium text-accent-foreground")}>{r}</button>
            ))}
          </div>
        </Field>
        <Field label="Number of questions" hint={`About ${count * 4}–${count * 6} minutes at a steady pace.`}>
          <div className="flex items-center gap-3">
            <Button type="button" variant="outline" size="icon-lg" aria-label="Fewer questions" onClick={() => setCount((c) => Math.max(1, c - 1))} disabled={count <= 1}><Minus /></Button>
            <input type="range" min={1} max={15} value={count} onChange={(e) => setCount(+e.target.value)} aria-label="Number of questions" className="h-2 flex-1 cursor-pointer accent-primary" />
            <Button type="button" variant="outline" size="icon-lg" aria-label="More questions" onClick={() => setCount((c) => Math.min(15, c + 1))} disabled={count >= 15}><Plus /></Button>
            <span className="w-8 text-center text-lg font-semibold tabular-nums">{count}</span>
          </div>
        </Field>
        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2.5 text-sm">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
            <span>{error}</span>
          </div>
        )}
        <Button type="submit" size="lg" className="h-10 w-full px-5 sm:w-auto" disabled={!valid || create.isPending}>
          <Play /> {create.isPending ? "Preparing questions…" : "Start interview"}
        </Button>
      </form>

      <aside className="bg-aurora border-t bg-muted/30 p-5 sm:p-6 lg:border-l lg:border-t-0">
        {company ? (
          <div className="flex items-center gap-3">
            <CompanyLogo name={company.name} color={company.color} size={44} />
            <div className="min-w-0"><p className="truncate text-sm font-semibold">{company.name}</p><p className="truncate text-xs text-muted-foreground">{company.stats.questions} historical questions · {company.industry}</p></div>
          </div>
        ) : (
          <div className="flex items-center gap-3 text-sm text-muted-foreground"><span className="grid size-11 place-items-center rounded-xl bg-accent text-accent-foreground"><Sparkles className="size-5" /></span>Choose a client to tailor the interview.</div>
        )}
        <h3 className="eyebrow mb-2 mt-6">What to expect</h3>
        <ul className="space-y-3 text-[13px]">
          <li className="flex gap-2.5"><Clock className="mt-0.5 size-4 shrink-0 text-primary" /><span>One question at a time in a focused interview room, with an optional timer. Answers autosave as drafts.</span></li>
          <li className="flex gap-2.5"><Sparkles className="mt-0.5 size-4 shrink-0 text-primary" /><span>Questions are <b>practice questions drawn from historical patterns</b>, not recorded interview questions.</span></li>
          <li className="flex gap-2.5"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" /><span>
            {demo === undefined ? "Scoring method is shown on your results." : demo ? <><b>Scoring is a transparent keyword/structure heuristic</b> (demo mode), not an LLM. You will see this on your results.</> : <>Answers are scored by {status.data?.llm.provider} ({status.data?.llm.model}) and the method is shown on your results.</>}
          </span></li>
        </ul>
        <h3 className="eyebrow mb-2 mt-6">Your results include</h3>
        <ul className="grid grid-cols-2 gap-2 text-xs">
          {["Technical correctness", "Answer completeness", "Explanation quality", "Problem-solving approach"].map((d) => <li key={d} className="rounded-lg border bg-card/70 px-2.5 py-2">{d}</li>)}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">Plus an overall score, weak topics, improvement tips and a per-question review against reference answers.</p>
      </aside>
    </div>
  );
}
