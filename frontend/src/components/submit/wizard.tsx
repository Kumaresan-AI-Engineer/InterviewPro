"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle, ArrowLeft, ArrowRight, Building2, Check, CheckCircle2, ClipboardPaste, FileUp, Info, Link2, Loader2, Minus, Plus, Send, ShieldCheck, Sparkles, XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format";
import { errMsg } from "@/lib/mutations";
import { useCompanies, useSystemStatus, useTaxonomy } from "@/lib/queries";
import { useCompanyRoles, useSampleConversation, useSubmitInterview, type SubmissionMethod } from "@/lib/queries-submit";
import type { Company, InterviewStatus } from "@/lib/types";
import { CompanyLogo } from "@/components/common/identity";
import { AddCompanyDialog } from "@/components/companies/company-dialog";
import { Field, NativeSelect, SearchInput } from "@/components/common/controls";
import { EmptyState, ErrorState, Skeleton } from "@/components/common/page";
import { Pill } from "@/components/common/badges";
import { STATUS_OPTIONS, parseConversation, validateShareUrl } from "./conversation";
import { ConversationEditor, ConversationPreview, FileDrop } from "./conversation-input";

/* ───────────────────────── state ───────────────────────── */

interface Draft {
  company: Company | null;
  role: string;
  date: string;
  level: string;
  rounds: number | null;
  status: InterviewStatus | "";
  method: SubmissionMethod | null;
  url: string;
  text: string;
  file: File | null;
  consent: boolean;
}
const EMPTY: Draft = { company: null, role: "", date: "", level: "", rounds: null, status: "", method: null, url: "", text: "", file: null, consent: false };

const STEPS = [
  { key: "company", label: "Client", title: "Which client was the interview for?", sub: "Pick the client company so questions land in the right place." },
  { key: "details", label: "Details", title: "Tell us about the interview", sub: "A few facts help reviewers and other developers put the questions in context." },
  { key: "method", label: "Conversation", title: "How do you want to share the conversation?", sub: "Use the ChatGPT chat where you discussed the interview questions and your answers." },
  { key: "review", label: "Review", title: "Review & submit", sub: "Check everything. A reviewer will verify the extracted questions before anything is published." },
] as const;

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const GENERIC_ROLES = ["Backend Engineer", "Full Stack Developer", "AI/ML Engineer", "Data Scientist", "Frontend Engineer", "DevOps Engineer"];

type Errors = Record<string, string>;
function validate(step: number, d: Draft): Errors {
  const e: Errors = {};
  if (step === 0 && !d.company) e.company = "Select the client company this interview was for.";
  if (step === 1) {
    if (d.role.trim().length < 2) e.role = "Enter the job role (at least 2 characters).";
    else if (d.role.trim().length > 80) e.role = "Keep the job role under 80 characters.";
    if (!d.date) e.date = "Select the interview date.";
    else if (d.date > todayStr()) e.date = "The interview date cannot be in the future.";
    if (!d.level) e.level = "Choose your experience level.";
    if (!d.status) e.status = "Select how the interview process ended up.";
  }
  if (step === 2) {
    if (!d.method) e.method = "Choose how you want to share the conversation.";
    else if (d.method === "link") {
      const m = validateShareUrl(d.url);
      if (m) e.url = m;
    } else if (d.method === "paste") {
      if (!parseConversation(d.text).turns.length) e.text = "Paste the conversation text, or load the sample conversation.";
      else if (d.text.length > 400_000) e.text = "That is over the 400,000 character limit. Upload it as a file instead.";
    } else if (!d.file) e.file = "Choose a file to upload.";
  }
  if (step === 3 && !d.consent) e.consent = "Please confirm to continue.";
  return e;
}

/* ───────────────────────── stepper ───────────────────────── */

function Stepper({ step, reached, onGo }: { step: number; reached: number; onGo: (i: number) => void }) {
  return (
    <nav aria-label="Submission progress" className="surface mb-5 px-4 py-4 sm:px-6">
      <ol className="flex items-center">
        {STEPS.map((s, i) => {
          const done = i < step;
          const current = i === step;
          const clickable = i <= reached && !current;
          return (
            <li key={s.key} className={cn("flex items-center", i < STEPS.length - 1 && "flex-1")}>
              <button
                type="button"
                disabled={!clickable}
                onClick={() => onGo(i)}
                aria-current={current ? "step" : undefined}
                aria-label={`Step ${i + 1}: ${s.label}${done ? " (completed)" : current ? " (current)" : ""}`}
                className={cn("group flex items-center gap-2.5 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/40", clickable ? "cursor-pointer" : "cursor-default")}
              >
                <span
                  className={cn(
                    "relative grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums transition-all duration-300",
                    done && "bg-primary text-primary-foreground",
                    current && "bg-primary text-primary-foreground shadow-[0_0_0_4px_color-mix(in_oklch,var(--primary)_18%,transparent)]",
                    !done && !current && "bg-muted text-muted-foreground ring-1 ring-border",
                  )}
                >
                  <AnimatePresence mode="wait" initial={false}>
                    {done ? (
                      <motion.span key="c" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }}><Check className="size-4" /></motion.span>
                    ) : (
                      <motion.span key="n" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>{i + 1}</motion.span>
                    )}
                  </AnimatePresence>
                </span>
                <span className={cn("hidden text-sm font-medium transition-colors sm:block", current ? "text-foreground" : done ? "text-foreground/80 group-hover:text-foreground" : "text-muted-foreground")}>{s.label}</span>
              </button>
              {i < STEPS.length - 1 && (
                <div className="mx-2 h-0.5 flex-1 overflow-hidden rounded-full bg-border sm:mx-4" aria-hidden>
                  <motion.div className="h-full bg-primary" initial={false} animate={{ width: i < step ? "100%" : "0%" }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }} />
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-xs font-medium text-muted-foreground sm:hidden">Step {step + 1} of {STEPS.length} · <span className="text-foreground">{STEPS[step].label}</span></p>
    </nav>
  );
}

/* ───────────────────────── step 1: company ───────────────────────── */

function CompanyStep({ draft, set, error }: { draft: Draft; set: (p: Partial<Draft>) => void; error?: string }) {
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const { data, isLoading, error: loadError, refetch } = useCompanies({ page_size: 100 });
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data?.items ?? []).filter((c) => !s || c.name.toLowerCase().includes(s) || c.industry.toLowerCase().includes(s));
  }, [data, q]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <SearchInput value={q} onChange={setQ} placeholder="Search client companies or industries…" className="max-w-md flex-1" />
        <Button type="button" variant="outline" size="lg" className="h-9" onClick={() => setAdding(true)}><Plus /> Add client company</Button>
      </div>
      <AddCompanyDialog open={adding} onOpenChange={setAdding} onCreated={(c) => { set({ company: c }); setQ(""); }} />
      {error && <p className="flex items-center gap-1.5 text-xs text-destructive" role="alert"><AlertCircle className="size-3.5" /> {error}</p>}
      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-[112px] rounded-2xl" />)}</div>
      ) : loadError ? (
        <ErrorState error={loadError} onRetry={() => refetch()} />
      ) : list.length === 0 ? (
        <EmptyState icon={Building2} title={q ? "No clients match your search" : "No client companies yet"} description={q ? "Try a different name or industry." : "Add the client company to get started."} action={q ? <Button variant="outline" size="sm" onClick={() => setQ("")}>Clear search</Button> : <Button size="sm" onClick={() => setAdding(true)}><Plus /> Add client company</Button>} />
      ) : (
        <div role="radiogroup" aria-label="Client company" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((c) => {
            const sel = draft.company?.id === c.id;
            return (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={sel}
                onClick={() => set({ company: c })}
                className={cn(
                  "relative flex flex-col gap-3 rounded-2xl border bg-card p-4 text-left shadow-card outline-none transition-all duration-200 focus-visible:ring-3 focus-visible:ring-ring/40",
                  sel ? "border-primary ring-2 ring-primary/30 shadow-lift" : "hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lift",
                )}
              >
                <AnimatePresence>
                  {sel && (
                    <motion.span initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0, opacity: 0 }} className="absolute right-3 top-3 grid size-5 place-items-center rounded-full bg-primary text-primary-foreground">
                      <Check className="size-3" />
                    </motion.span>
                  )}
                </AnimatePresence>
                <div className="flex items-center gap-3 pr-6">
                  <CompanyLogo name={c.name} color={c.color} size={42} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{c.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{c.industry}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-muted-foreground tabular-nums">
                  <span><b className="font-semibold text-foreground">{c.stats.attempts}</b> interviews</span>
                  <span><b className="font-semibold text-foreground">{c.stats.questions}</b> questions</span>
                  <span><b className="font-semibold text-foreground">{c.stats.developers}</b> devs</span>
                </div>
                {c.stats.top_topics.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {c.stats.top_topics.slice(0, 3).map((t) => <Pill key={t} tone="slate">{t}</Pill>)}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ───────────────────────── step 2: details ───────────────────────── */

const inputCls =
  "h-10 w-full rounded-lg border border-input bg-card px-3 text-sm shadow-card outline-none transition-colors placeholder:text-muted-foreground hover:border-ring/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 aria-invalid:border-destructive/60 dark:bg-input/30";

function DetailsStep({ draft, set, errors }: { draft: Draft; set: (p: Partial<Draft>) => void; errors: Errors }) {
  const tax = useTaxonomy();
  const roles = useCompanyRoles(draft.company?.id ?? null);
  const companyRoles = (roles.data ?? []).slice(0, 6);
  const chips = companyRoles.length >= 2 ? companyRoles : GENERIC_ROLES;
  const levels = tax.data?.experience_levels ?? [];

  return (
    <div className="grid gap-6">
      <div className="space-y-2">
        <Field label="Job role" htmlFor="job-role" error={errors.role} hint="The role you interviewed for.">
          <input id="job-role" className={inputCls} value={draft.role} maxLength={80} onChange={(e) => set({ role: e.target.value })} placeholder="e.g. Backend Engineer (Python)" aria-invalid={!!errors.role} autoComplete="off" />
        </Field>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] text-muted-foreground">{companyRoles.length >= 2 ? `Usual roles at ${draft.company?.name}:` : "Common roles:"}</span>
          {chips.map((r) => (
            <button key={r} type="button" onClick={() => set({ role: r })} aria-pressed={draft.role === r}
              className={cn("rounded-md border px-2 py-1 text-xs transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40", draft.role === r ? "border-primary/40 bg-accent font-medium text-accent-foreground" : "bg-card text-muted-foreground hover:border-primary/30 hover:text-foreground")}>
              {r}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Interview date" htmlFor="interview-date" error={errors.date} hint="The date of the (first) interview round.">
          <input id="interview-date" type="date" max={todayStr()} className={cn(inputCls, "[color-scheme:light] dark:[color-scheme:dark]")} value={draft.date} onChange={(e) => set({ date: e.target.value })} aria-invalid={!!errors.date} />
        </Field>
        <Field label="Experience level" htmlFor="experience-level" error={errors.level} hint="Your experience level at the time of the interview.">
          <NativeSelect id="experience-level" value={draft.level} onChange={(v) => set({ level: v })} options={levels} placeholder={tax.isLoading ? "Loading…" : "Select experience level"} className="[&_select]:h-10" />
        </Field>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium">Number of interview rounds <span className="font-normal text-muted-foreground">(optional)</span></p>
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center rounded-lg border bg-card shadow-card" role="group" aria-label="Number of rounds">
            <Button type="button" variant="ghost" size="icon" className="size-10 rounded-r-none" aria-label="Fewer rounds" disabled={!draft.rounds} onClick={() => set({ rounds: draft.rounds && draft.rounds > 1 ? draft.rounds - 1 : null })}><Minus /></Button>
            <output className="grid h-10 w-14 place-items-center border-x text-sm font-semibold tabular-nums" aria-live="polite">{draft.rounds ?? "–"}</output>
            <Button type="button" variant="ghost" size="icon" className="size-10 rounded-l-none" aria-label="More rounds" disabled={(draft.rounds ?? 0) >= 15} onClick={() => set({ rounds: (draft.rounds ?? 0) + 1 })}><Plus /></Button>
          </div>
          <span className="text-xs text-muted-foreground">{draft.rounds ? `${draft.rounds} round${draft.rounds > 1 ? "s" : ""}` : "Not sure? Leave it blank, we detect rounds from the conversation."}</span>
          {draft.rounds && <Button type="button" variant="ghost" size="xs" onClick={() => set({ rounds: null })}>Clear</Button>}
        </div>
      </div>

      <div className="space-y-2">
        <p id="status-label" className="text-xs font-medium">How did the interview process end up?</p>
        <div role="radiogroup" aria-labelledby="status-label" className="grid grid-cols-2 gap-2 lg:grid-cols-5">
          {STATUS_OPTIONS.map((o) => {
            const sel = draft.status === o.value;
            return (
              <button key={o.value} type="button" role="radio" aria-checked={sel} onClick={() => set({ status: o.value as InterviewStatus })}
                className={cn("relative rounded-xl border bg-card px-3 py-2.5 text-left shadow-card outline-none transition-all focus-visible:ring-3 focus-visible:ring-ring/40", sel ? "border-primary ring-2 ring-primary/25" : "hover:border-primary/30")}>
                <span className="flex items-center justify-between gap-1 text-[13px] font-medium">{o.label}{sel && <CheckCircle2 className="size-3.5 text-primary" />}</span>
                <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">{o.hint}</span>
              </button>
            );
          })}
        </div>
        {errors.status && <p className="text-xs text-destructive" role="alert">{errors.status}</p>}
      </div>
    </div>
  );
}

/* ───────────────────────── step 3: method ───────────────────────── */

const METHODS = [
  { value: "link" as const, icon: Link2, title: "ChatGPT share link", desc: "Paste the public share link of your conversation.", tag: "Link must be public", tone: "amber" as const },
  { value: "paste" as const, icon: ClipboardPaste, title: "Paste conversation", desc: "Copy the chat and paste it here, with a live preview.", tag: "Most reliable", tone: "emerald" as const },
  { value: "file" as const, icon: FileUp, title: "Upload a file", desc: "Drop a TXT, JSON or PDF export of the conversation.", tag: "TXT · JSON · PDF", tone: "indigo" as const },
];

function MethodStep({ draft, set, errors }: { draft: Draft; set: (p: Partial<Draft>) => void; errors: Errors }) {
  const [urlTouched, setUrlTouched] = useState(false);
  const urlErr = draft.url ? validateShareUrl(draft.url) : null;
  const showUrlErr = (urlTouched || draft.url.length > 25) && (errors.url || urlErr);
  const urlOk = !!draft.url && !urlErr;

  return (
    <div className="space-y-5">
      <div role="radiogroup" aria-label="Submission method" className="grid gap-3 md:grid-cols-3">
        {METHODS.map((m) => {
          const sel = draft.method === m.value;
          const Icon = m.icon;
          return (
            <button key={m.value} type="button" role="radio" aria-checked={sel} onClick={() => set({ method: m.value })}
              className={cn("relative flex flex-col gap-2.5 rounded-2xl border bg-card p-4 text-left shadow-card outline-none transition-all duration-200 focus-visible:ring-3 focus-visible:ring-ring/40", sel ? "border-primary ring-2 ring-primary/30 shadow-lift" : "hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lift")}>
              <div className="flex items-start justify-between">
                <span className={cn("grid size-10 place-items-center rounded-xl transition-colors", sel ? "bg-primary text-primary-foreground" : "bg-accent text-accent-foreground")}><Icon className="size-[18px]" /></span>
                <span className={cn("grid size-5 place-items-center rounded-full border transition-all", sel ? "border-primary bg-primary text-primary-foreground" : "border-input")}>{sel && <Check className="size-3" />}</span>
              </div>
              <div>
                <p className="text-sm font-semibold">{m.title}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{m.desc}</p>
              </div>
              <Pill tone={m.tone} className="w-fit">{m.tag}</Pill>
            </button>
          );
        })}
      </div>
      {errors.method && <p className="text-xs text-destructive" role="alert">{errors.method}</p>}

      <AnimatePresence mode="wait" initial={false}>
        {draft.method && (
          <motion.div key={draft.method} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.2 }} className="rounded-2xl border bg-muted/20 p-4 sm:p-5">
            {draft.method === "link" && (
              <div className="space-y-4">
                <Field label="ChatGPT share link" htmlFor="share-url" error={showUrlErr ? (errors.url ?? urlErr ?? undefined) : undefined}>
                  <div className="relative">
                    <input id="share-url" type="url" inputMode="url" autoComplete="off" spellCheck={false} className={cn(inputCls, "pr-10")} value={draft.url} onChange={(e) => set({ url: e.target.value })} onBlur={() => setUrlTouched(true)} placeholder="https://chatgpt.com/share/…" aria-invalid={!!showUrlErr} />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2">
                      {urlOk ? <CheckCircle2 className="size-4 text-success" /> : showUrlErr ? <XCircle className="size-4 text-destructive" /> : null}
                    </span>
                  </div>
                </Field>
                {urlOk && <p className="-mt-2 flex items-center gap-1.5 text-xs text-success"><CheckCircle2 className="size-3.5" /> Looks like a valid ChatGPT share link.</p>}
                <div className="flex gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-400/20 dark:bg-amber-500/10 dark:text-amber-200">
                  <Info className="mt-0.5 size-4 shrink-0" />
                  <div className="space-y-1 leading-relaxed">
                    <p><b>The link must be public.</b> In ChatGPT, use Share → Create link, and make sure it can be opened without signing in.</p>
                    <p>We only read what is publicly available and never bypass access controls. If the link can&apos;t be read, we&apos;ll ask you to paste the conversation or upload a file instead. Nothing is lost.</p>
                  </div>
                </div>
              </div>
            )}
            {draft.method === "paste" && <ConversationEditor value={draft.text} onChange={(v) => set({ text: v })} error={errors.text} />}
            {draft.method === "file" && <FileDrop file={draft.file} onFile={(f) => set({ file: f })} error={errors.file} />}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ───────────────────────── step 4: review ───────────────────────── */

function SummaryRow({ label, children, onEdit }: { label: string; children: React.ReactNode; onEdit?: () => void }) {
  return (
    <div className="flex items-start gap-4 py-3 text-sm">
      <dt className="w-32 shrink-0 text-xs font-medium text-muted-foreground sm:w-40">{label}</dt>
      <dd className="min-w-0 flex-1 break-words font-medium">{children}</dd>
      {onEdit && <button type="button" onClick={onEdit} className="shrink-0 text-xs font-medium text-primary hover:underline">Edit</button>}
    </div>
  );
}

function ReviewStep({ draft, set, errors, goto, submitError }: { draft: Draft; set: (p: Partial<Draft>) => void; errors: Errors; goto: (i: number) => void; submitError: string | null }) {
  const status = STATUS_OPTIONS.find((o) => o.value === draft.status);
  const sys = useSystemStatus();
  const parsed = useMemo(() => parseConversation(draft.text), [draft.text]);
  return (
    <div className="space-y-5">
      <dl className="divide-y rounded-2xl border bg-card px-4 shadow-card sm:px-5">
        <SummaryRow label="Client company" onEdit={() => goto(0)}>
          <span className="flex items-center gap-2.5">{draft.company && <CompanyLogo name={draft.company.name} color={draft.company.color} size={28} />}{draft.company?.name}<span className="font-normal text-muted-foreground">· {draft.company?.industry}</span></span>
        </SummaryRow>
        <SummaryRow label="Job role" onEdit={() => goto(1)}>{draft.role.trim()}</SummaryRow>
        <SummaryRow label="Interview date" onEdit={() => goto(1)}>{formatDate(draft.date)}</SummaryRow>
        <SummaryRow label="Experience level" onEdit={() => goto(1)}>{draft.level}</SummaryRow>
        <SummaryRow label="Rounds" onEdit={() => goto(1)}>{draft.rounds ?? <span className="font-normal text-muted-foreground">Detected automatically</span>}</SummaryRow>
        <SummaryRow label="Interview outcome" onEdit={() => goto(1)}>{status?.label}</SummaryRow>
        <SummaryRow label="Conversation" onEdit={() => goto(2)}>
          {draft.method === "link" && <span className="flex items-center gap-1.5"><Link2 className="size-3.5 text-muted-foreground" /> <span className="break-all font-normal">{draft.url.trim()}</span></span>}
          {draft.method === "paste" && <span className="flex items-center gap-1.5"><ClipboardPaste className="size-3.5 text-muted-foreground" /> Pasted text <span className="font-normal text-muted-foreground">· {parsed.turns.length} turns · {parsed.chars.toLocaleString()} chars</span></span>}
          {draft.method === "file" && <span className="flex items-center gap-1.5"><FileUp className="size-3.5 text-muted-foreground" /> {draft.file?.name}</span>}
        </SummaryRow>
      </dl>

      {draft.method === "paste" && <ConversationPreview text={draft.text} maxHeight={220} />}
      {draft.method === "link" && (
        <p className="flex gap-2 rounded-xl border bg-muted/30 p-3 text-xs text-muted-foreground"><Info className="mt-0.5 size-4 shrink-0" /> We&apos;ll try to read this public link. If it isn&apos;t accessible you&apos;ll be asked to paste the conversation or upload a file. We never claim a link was read when it wasn&apos;t.</p>
      )}

      {sys.data?.llm.demo_mode && (
        <p className="flex gap-2 rounded-xl border border-amber-200/80 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-400/20 dark:bg-amber-500/10 dark:text-amber-200">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" />
          <span><b>Demo mode.</b> Extraction runs with rule-based text analysis on your actual conversation. It is not an LLM, so reviewers should expect to correct some results.</span>
        </p>
      )}

      <label className={cn("flex cursor-pointer items-start gap-3 rounded-xl border bg-card p-4 shadow-card transition-colors", draft.consent && "border-primary/40 bg-accent/40", errors.consent && "border-destructive/50")}>
        <Checkbox checked={draft.consent} onCheckedChange={(v) => set({ consent: v === true })} className="mt-0.5" aria-label="I understand how my conversation is processed" />
        <span className="text-[13px] leading-relaxed">
          I understand that my conversation content is processed to extract interview questions and answers, and that <b>reviewers will check the results before anything is published</b> to the organisation.
          {errors.consent && <span className="mt-1 block text-xs text-destructive" role="alert">{errors.consent}</span>}
        </span>
      </label>

      {submitError && (
        <div className="flex gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 p-3.5 text-sm" role="alert">
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
          <div><p className="font-medium text-destructive">We couldn&apos;t submit this</p><p className="mt-0.5 text-muted-foreground">{submitError}</p></div>
        </div>
      )}
    </div>
  );
}

/* ───────────────────────── aside ───────────────────────── */

function Aside({ draft, step }: { draft: Draft; step: number }) {
  const sys = useSystemStatus();
  const rows: [string, React.ReactNode][] = [
    ["Client", draft.company?.name],
    ["Role", draft.role.trim() || undefined],
    ["Date", draft.date ? formatDate(draft.date) : undefined],
    ["Level", draft.level || undefined],
    ["Conversation", draft.method ? { link: "Share link", paste: "Pasted text", file: draft.file?.name ?? "File upload" }[draft.method] : undefined],
  ];
  return (
    <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
      <div className="surface p-4">
        <p className="eyebrow mb-3">Your submission</p>
        {draft.company && (
          <div className="mb-3 flex items-center gap-2.5">
            <CompanyLogo name={draft.company.name} color={draft.company.color} size={34} />
            <div className="min-w-0"><p className="truncate text-sm font-semibold">{draft.company.name}</p><p className="truncate text-xs text-muted-foreground">{draft.company.industry}</p></div>
          </div>
        )}
        <dl className="space-y-2">
          {rows.slice(1).map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-3 text-xs">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className={cn("truncate text-right font-medium", !v && "text-muted-foreground/60")}>{v ?? "Not set"}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="surface p-4">
        <p className="eyebrow mb-3">What happens next</p>
        <ol className="space-y-3">
          {[
            ["We extract the Q&A", "Questions, your answers, rounds and topics are pulled from the conversation."],
            ["A reviewer verifies", "Edits, approves or rejects each question. Nothing is public before that."],
            ["Published to the bank", "Approved questions help every developer preparing for this client."],
          ].map(([t, d], i) => (
            <li key={t} className="flex gap-2.5">
              <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-semibold", step === 3 && i === 0 ? "bg-primary text-primary-foreground" : "bg-accent text-accent-foreground")}>{i + 1}</span>
              <div><p className="text-xs font-semibold">{t}</p><p className="text-[11.5px] leading-snug text-muted-foreground">{d}</p></div>
            </li>
          ))}
        </ol>
        {sys.data?.llm.demo_mode && <p className="mt-3 flex items-start gap-1.5 border-t pt-3 text-[11px] leading-snug text-muted-foreground"><Sparkles className="mt-0.5 size-3 shrink-0 text-amber-500" /> Demo mode: extraction is rule-based, not an LLM.</p>}
      </div>
    </aside>
  );
}

/* ───────────────────────── wizard ───────────────────────── */

export function SubmitWizard() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const [dir, setDir] = useState(1);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [showErr, setShowErr] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const submit = useSubmitInterview();
  const companiesQ = useCompanies({ page_size: 100 });
  const taxQ = useTaxonomy();
  const sample = useSampleConversation();

  /** Dev/learning helper: fills every field with random valid data, then jumps to the review step. */
  const fillTestData = () => {
    const pick = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];
    const companies = companiesQ.data?.items ?? [];
    if (!companies.length) { toast.error("No client companies loaded yet"); return; }
    const company = pick(companies);
    const levels = taxQ.data?.experience_levels ?? [];
    const d = new Date();
    d.setDate(d.getDate() - (3 + Math.floor(Math.random() * 120)));
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    sample.mutate(undefined, {
      onSuccess: (r) => {
        setDraft({
          company, role: pick(GENERIC_ROLES), date, level: levels.length ? pick(levels) : "Mid (3-5 yrs)", rounds: 1 + Math.floor(Math.random() * 4),
          status: pick(STATUS_OPTIONS).value as InterviewStatus, method: "paste", url: "", text: r.text, file: null, consent: true,
        });
        setSubmitError(null);
        setShowErr(false);
        setReached(3);
        setDir(1);
        setStep(3);
        toast.success("Test data filled", { description: `${company.name} · review it, then submit.` });
      },
      onError: (e) => toast.error(errMsg(e)),
    });
  };

  const set = (p: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...p }));
    setSubmitError(null);
  };
  const errors = showErr ? validate(step, draft) : {};

  const go = (to: number) => {
    setDir(to > step ? 1 : -1);
    setStep(to);
    setReached((r) => Math.max(r, to));
    setShowErr(false);
    setTimeout(() => headingRef.current?.focus({ preventScroll: true }), 60);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const next = () => {
    const e = validate(step, draft);
    if (Object.keys(e).length) {
      setShowErr(true);
      toast.error(Object.values(e)[0]);
      return;
    }
    go(step + 1);
  };
  const doSubmit = () => {
    const e = validate(3, draft);
    for (const s of [0, 1, 2]) {
      const se = validate(s, draft);
      if (Object.keys(se).length) { toast.error(Object.values(se)[0]); go(s); setShowErr(true); return; }
    }
    if (Object.keys(e).length) { setShowErr(true); return; }
    setSubmitError(null);
    submit.mutate(
      {
        company_id: draft.company!.id, job_role: draft.role.trim(), interview_date: draft.date, experience_level: draft.level, rounds_count: draft.rounds ?? undefined,
        status: draft.status as InterviewStatus, method: draft.method!, url: draft.method === "link" ? draft.url.trim() : undefined, text: draft.method === "paste" ? draft.text : undefined, file: draft.file,
      },
      {
        onSuccess: (r) => { toast.success("Submission received", { description: "Extraction has started." }); router.push(`/submit/${r.job_id}`); },
        onError: (err) => { const m = errMsg(err); setSubmitError(m); toast.error("Submission failed", { description: m }); },
      },
    );
  };

  const meta = STEPS[step];
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0">
        <div className="mb-2 flex justify-end">
          <Button type="button" variant="outline" size="sm" onClick={fillTestData} disabled={sample.isPending || companiesQ.isLoading}>
            {sample.isPending ? <Loader2 className="animate-spin" /> : <Sparkles />} Fill with test data
          </Button>
        </div>
        <Stepper step={step} reached={reached} onGo={go} />
        <div className="surface overflow-hidden">
          <AnimatePresence mode="wait" initial={false} custom={dir}>
            <motion.section
              key={step}
              custom={dir}
              initial={{ opacity: 0, x: dir * 28 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: dir * -20 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="p-5 sm:p-7"
              aria-labelledby="step-title"
            >
              <header className="mb-6">
                <p className="eyebrow mb-1.5">Step {step + 1} of {STEPS.length}</p>
                <h2 id="step-title" ref={headingRef} tabIndex={-1} className="text-lg font-semibold tracking-tight outline-none">{meta.title}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{meta.sub}</p>
              </header>
              {step === 0 && <CompanyStep draft={draft} set={set} error={errors.company} />}
              {step === 1 && <DetailsStep draft={draft} set={set} errors={errors} />}
              {step === 2 && <MethodStep draft={draft} set={set} errors={errors} />}
              {step === 3 && <ReviewStep draft={draft} set={set} errors={errors} goto={go} submitError={submitError} />}
            </motion.section>
          </AnimatePresence>
          <footer className="flex items-center justify-between gap-3 border-t bg-muted/30 px-5 py-3.5 sm:px-7">
            <Button type="button" variant="ghost" size="lg" onClick={() => go(step - 1)} disabled={step === 0 || submit.isPending}><ArrowLeft /> Back</Button>
            {step < STEPS.length - 1 ? (
              <Button type="button" size="lg" onClick={next} className="min-w-28">Continue <ArrowRight /></Button>
            ) : (
              <Button type="button" size="lg" onClick={doSubmit} disabled={submit.isPending} className="min-w-40">
                {submit.isPending ? <><Loader2 className="animate-spin" /> Submitting…</> : <><Send /> Submit for extraction</>}
              </Button>
            )}
          </footer>
        </div>
      </div>
      <Aside draft={draft} step={step} />
    </div>
  );
}
