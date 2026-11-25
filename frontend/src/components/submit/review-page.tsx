"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bot, Check, CheckCheck, CircleAlert, ClipboardPaste, Copy, FilePlus2, FileUp, Hourglass, Layers, Link2, Loader2, MessagesSquare, PartyPopper, Pencil, Rocket, ShieldCheck, Tags, Trash2, Undo2, UserRound, X, XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format";
import { errMsg } from "@/lib/mutations";
import { useCrumbs } from "@/lib/crumbs";
import { useJobActions, useJobResults, useReviewActions, type ReviewAction } from "@/lib/queries-submit";
import type { ExtractionResults, Question } from "@/lib/types";
import { CompanyLogo, DevAvatar } from "@/components/common/identity";
import { ConfidenceMeter, ModeBadge, Pill, StatusBadge } from "@/components/common/badges";
import { ConfirmDialog } from "@/components/common/controls";
import { EmptyState, ErrorState, Skeleton } from "@/components/common/page";
import { QuestionCard } from "@/components/questions/question-card";
import { EditQuestionDialog } from "./edit-dialog";

type Filter = "all" | "needs_review" | "reported" | "practice" | "approved" | "rejected";

const hasAnswer = (q: Question) => !!(q.original_answer || q.improved_answer);
const isPublishable = (q: Question) => q.kind === "reported" && ["pending", "needs_review", "approved"].includes(q.review_status) && hasAnswer(q);
const needsReview = (q: Question) => q.review_status === "needs_review" || (q.review_flags?.length ?? 0) > 0;

const FILTERS: { key: Filter; label: string; test: (q: Question) => boolean }[] = [
  { key: "all", label: "All", test: () => true },
  { key: "needs_review", label: "Needs review", test: needsReview },
  { key: "reported", label: "Reported", test: (q) => q.kind === "reported" },
  { key: "practice", label: "ChatGPT practice", test: (q) => q.kind === "practice" },
  { key: "approved", label: "Approved / Published", test: (q) => q.review_status === "approved" || q.review_status === "published" },
  { key: "rejected", label: "Rejected", test: (q) => q.review_status === "rejected" },
];

const flagLabel = (f: string) => f.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/* ───────────────────────── header ───────────────────────── */

function sourceLabel(s: ExtractionResults["source"]) {
  if (s.kind === "chatgpt_link") return { icon: Link2, text: "ChatGPT share link", sub: s.url ?? undefined };
  if (s.kind === "file") return { icon: FileUp, text: "Uploaded file", sub: s.filename ?? undefined };
  return { icon: ClipboardPaste, text: "Pasted conversation", sub: s.char_count ? `${s.char_count.toLocaleString()} characters` : undefined };
}

function Header({ r, onDiscard }: { r: ExtractionResults; onDiscard?: () => void }) {
  const src = sourceLabel(r.source);
  const SrcIcon = src.icon;
  return (
    <section className="surface overflow-hidden">
      <div className="bg-aurora flex flex-col gap-5 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <CompanyLogo name={r.company.name} color={r.company.color} size={56} />
          <div className="min-w-0">
            <p className="eyebrow mb-1">AI extraction review</p>
            <h1 className="text-[1.5rem] font-semibold leading-tight tracking-tight text-balance break-words">
              <Link href={`/companies/${r.company.id}`} className="hover:text-primary">{r.company.name}</Link>
              <span className="font-normal text-muted-foreground"> · {r.session.job_role}</span>
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><DevAvatar name={r.developer.name} color={r.developer.avatar_color} size={18} /> <Link href={`/developers/${r.developer.id}`} className="font-medium text-foreground/80 hover:text-primary">{r.developer.name}</Link></span>
              <span>{formatDate(r.session.interview_date)}</span>
              <span>Attempt {r.session.attempt_number}</span>
              <span>{r.session.experience_level}</span>
              <StatusBadge status={r.session.status} />
              <span className="inline-flex min-w-0 items-center gap-1" title={src.sub}><SrcIcon className="size-3 shrink-0" /> <span className="truncate">{src.text}{src.sub ? ` · ${src.sub}` : ""}</span></span>
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-start gap-2 lg:items-end">
          <ModeBadge mode={r.job.mode} />
          {r.job.ai_disclosure && <p className="max-w-sm text-xs text-muted-foreground lg:text-right">{r.job.ai_disclosure}</p>}
          {onDiscard && <Button variant="ghost" size="xs" className="text-muted-foreground hover:text-destructive" onClick={onDiscard}><Trash2 /> Discard submission</Button>}
        </div>
      </div>
    </section>
  );
}

function Tile({ icon: Icon, label, value, sub, tone, className }: { className?: string; icon: React.ElementType; label: string; value: React.ReactNode; sub?: string; tone?: "amber" | "violet" }) {
  return (
    <div className={cn("surface p-4", className)}>
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <span className={cn("grid size-7 place-items-center rounded-lg bg-accent text-accent-foreground", tone === "amber" && "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300", tone === "violet" && "bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300")}><Icon className="size-3.5" /></span>
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
      {sub && <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{sub}</p>}
    </div>
  );
}

/* ───────────────────────── question row ───────────────────────── */

function ReviewRow({ q, label, canReview, selected, onSelect, onAction, onEdit, busy }: {
  q: Question; label: string; canReview: boolean; selected: boolean; onSelect: (v: boolean) => void; onAction: (a: ReviewAction) => void; onEdit: () => void; busy: boolean;
}) {
  const practice = q.kind === "practice";
  const st = q.review_status;
  return (
    <div className="flex items-start gap-2.5" data-testid="review-row">
      {canReview && <Checkbox checked={selected} onCheckedChange={(v) => onSelect(v === true)} className="mt-[22px]" aria-label={`Select question ${label}`} />}
      <div className={cn("surface min-w-0 flex-1 overflow-hidden", practice && "border-amber-300/60 bg-amber-50/30 dark:border-amber-400/25 dark:bg-amber-500/[0.04]", selected && "ring-2 ring-primary/30")}>
        <QuestionCard q={q} label={label} showReview className="rounded-none border-0 bg-transparent shadow-none" />
        {(canReview || (q.review_flags?.length ?? 0) > 0) && (
          <div className="flex flex-wrap items-center gap-1.5 border-t bg-muted/30 px-3 py-2">
            {canReview && <ConfidenceMeter value={q.confidence} className="mr-1" />}
            {q.review_flags?.map((f) => (<Pill key={f} tone="amber"><CircleAlert className="size-3" /> {flagLabel(f)}</Pill>))}
            {!hasAnswer(q) && !practice && <Pill tone="rose">No answer · can&apos;t be published</Pill>}
            {practice && <span className="text-[11px] text-amber-800 dark:text-amber-300">Practice question: can&apos;t be published as a historical record.</span>}
            {canReview && (
              <div className="ml-auto flex flex-wrap items-center gap-1">
                <Button variant="ghost" size="sm" onClick={onEdit} disabled={busy}><Pencil /> Edit</Button>
                {!practice && st !== "approved" && st !== "published" && <Button variant="ghost" size="sm" onClick={() => onAction("approve")} disabled={busy}><Check className="text-success" /> Approve</Button>}
                {st !== "rejected" && st !== "published" && <Button variant="ghost" size="sm" onClick={() => onAction("reject")} disabled={busy}><X className="text-destructive" /> Reject</Button>}
                {st === "rejected" && <Button variant="ghost" size="sm" onClick={() => onAction("needs_review")} disabled={busy}><Undo2 /> Restore</Button>}
                {!practice && st !== "published" && st !== "rejected" && <Button variant="outline" size="sm" onClick={() => onAction("publish")} disabled={busy || !hasAnswer(q)}>{busy ? <Loader2 className="animate-spin" /> : <Rocket />} Publish</Button>}
                {st === "published" && <Button variant="ghost" size="sm" onClick={() => onAction("unpublish")} disabled={busy}><Undo2 /> Unpublish</Button>}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ───────────────────────── page ───────────────────────── */

export function ReviewPage({ jobId }: { jobId: string }) {
  const router = useRouter();
  const { data: r, isLoading, error, refetch } = useJobResults(jobId, true);
  const { review, bulk, publish } = useReviewActions(jobId);
  const { discard } = useJobActions(jobId);
  const [filter, setFilter] = useState<Filter>("all");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Question | null>(null);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [celebrate, setCelebrate] = useState<number | null>(null);

  useCrumbs(r ? [{ label: "Submit Interview", href: "/submit" }, { label: `${r.company.name} · ${r.session.job_role}` }] : undefined);

  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, (r?.questions ?? []).filter(f.test).length])) as Record<Filter, number>, [r]);
  const visible = useMemo(() => (r?.questions ?? []).filter(FILTERS.find((f) => f.key === filter)!.test), [r, filter]);
  const reportedByRound = useMemo(() => {
    const m = new Map<number, Question[]>();
    for (const q of visible.filter((x) => x.kind === "reported")) m.set(q.round_number, [...(m.get(q.round_number) ?? []), q]);
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }, [visible]);
  const practiceQs = useMemo(() => visible.filter((q) => q.kind === "practice"), [visible]);

  if (isLoading) return <div className="space-y-4"><Skeleton className="h-36 rounded-2xl" /><div className="grid grid-cols-2 gap-3 lg:grid-cols-5">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}</div><Skeleton className="h-96 rounded-2xl" /></div>;
  if (error || !r) return <ErrorState error={error} onRetry={() => refetch()} />;

  const canReview = r.can_review;
  const publishable = r.questions.filter(isPublishable);
  const unanswered = r.questions.filter((q) => q.kind === "reported" && !hasAnswer(q) && q.review_status !== "rejected").length;
  const roundName = (n: number) => r.rounds.find((x) => x.round_number === n)?.name ?? `Round ${n}`;
  const labelFor = (q: Question) => `R${q.round_number}·Q${q.number}`;
  const busyId = review.isPending ? review.variables?.id : undefined;
  const selIds = [...sel].filter((id) => r.questions.some((q) => q.id === id));
  const allVisibleSelected = visible.length > 0 && visible.every((q) => sel.has(q.id));

  const act = (q: Question, action: ReviewAction) =>
    review.mutate({ id: q.id, action }, {
      onSuccess: () => toast.success({ approve: "Question approved", reject: "Question rejected", publish: "Question published", unpublish: "Question unpublished", needs_review: "Question restored for review" }[action]),
      onError: (e) => toast.error(errMsg(e)),
    });
  const bulkAct = (action: "approve" | "reject") =>
    bulk.mutate({ ids: selIds, action }, {
      onSuccess: () => { toast.success(`${selIds.length} question${selIds.length > 1 ? "s" : ""} ${action === "approve" ? "approved" : "rejected"}`); setSel(new Set()); },
      onError: (e) => toast.error(errMsg(e)),
    });
  const doPublish = async () => {
    try {
      const res = await publish.mutateAsync(undefined);
      setCelebrate(res.published);
      toast.success(`${res.published} question${res.published === 1 ? "" : "s"} published`, { description: "They're now visible in the Question Bank." });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const published = r.stats.published;
  const awaiting = r.stats.reported - published - r.stats.rejected;
  const cta = (
    <div className="flex flex-wrap gap-2">
      <Button render={<Link href={`/questions?company_id=${r.company.id}`} />}><MessagesSquare /> View in Question Bank</Button>
      <Button variant="outline" render={<Link href={`/developers/${r.developer.id}?company=${r.company.id}&attempt=${r.session.attempt_number}`} />}><UserRound /> Open developer profile</Button>
      <Button variant="outline" render={<Link href="/submit" />} onClick={() => setCelebrate(null)}><FilePlus2 /> Submit another</Button>
    </div>
  );

  return (
    <div className="space-y-5">
      <Header r={r} onDiscard={published === 0 ? () => setConfirmDiscard(true) : undefined} />

      <AnimatePresence initial={false}>
        {published > 0 && (
          <motion.div key="success" initial={{ opacity: 0, y: -8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} className="relative overflow-hidden rounded-2xl border border-emerald-300/60 bg-emerald-50 p-5 dark:border-emerald-400/25 dark:bg-emerald-500/10" role="status">
            <div className="flex flex-col gap-4">
              <div className="flex items-start gap-3.5">
                <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-emerald-500 text-white shadow-card"><PartyPopper className="size-5" /></span>
                <div>
                  <h2 className="text-base font-semibold text-emerald-950 dark:text-emerald-100">{celebrate ? `${celebrate} question${celebrate === 1 ? "" : "s"} published` : `${published} question${published === 1 ? " is" : "s are"} published`}</h2>
                  <p className="mt-0.5 text-sm text-emerald-900/80 dark:text-emerald-200/80">{awaiting > 0 ? `${awaiting} more still need a decision. ` : ""}Published questions are visible to everyone in your organisation, and add to {r.developer.name}&apos;s interview history at {r.company.name}.</p>
                </div>
              </div>
              {cta}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {!canReview && published < r.stats.reported - r.stats.rejected && (
        <div className="flex items-start gap-3 rounded-2xl border border-sky-200/80 bg-sky-50 p-4 dark:border-sky-400/20 dark:bg-sky-500/10" role="status">
          <Hourglass className="mt-0.5 size-4.5 shrink-0 text-sky-700 dark:text-sky-300" />
          <div>
            <p className="text-sm font-semibold text-sky-950 dark:text-sky-100">Awaiting reviewer approval. You&apos;ll be notified once published.</p>
            <p className="mt-0.5 text-xs text-sky-900/80 dark:text-sky-200/80">Here is what the extractor found in your conversation. A reviewer will check, correct and publish these. This page is read-only for you.</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tile icon={MessagesSquare} label="Questions extracted" value={r.stats.total_questions} sub={`${r.stats.reported} reported · ${r.stats.practice} practice`} />
        <Tile icon={Layers} label="Interview rounds" value={r.stats.rounds} sub="Detected from the conversation" />
        <Tile icon={Tags} label="Topics identified" value={r.stats.topics.length} sub={r.stats.topics.slice(0, 3).join(", ") + (r.stats.topics.length > 3 ? "…" : "")} />
        <Tile icon={Copy} tone="violet" label="Duplicate questions" value={r.stats.duplicates} sub="Similar to existing questions. Historical occurrences are kept." />
        <Tile className="col-span-2 lg:col-span-1" icon={CircleAlert} tone="amber" label="Require review" value={r.stats.needs_review} sub="Low confidence or flagged by validation" />
      </div>

      {/* Toolbar */}
      <div className="surface flex flex-col gap-3 p-3 sm:p-4">
        <div className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto px-1" role="tablist" aria-label="Filter questions">
          {FILTERS.map((f) => (
            <button key={f.key} role="tab" aria-selected={filter === f.key} onClick={() => setFilter(f.key)}
              className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40", filter === f.key ? "bg-primary text-primary-foreground shadow-card" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
              {f.label}
              <span className={cn("rounded-full px-1.5 text-[10px] tabular-nums", filter === f.key ? "bg-white/20" : "bg-muted")}>{counts[f.key]}</span>
            </button>
          ))}
        </div>
        {canReview && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <Checkbox checked={allVisibleSelected} onCheckedChange={(v) => setSel(v === true ? new Set([...sel, ...visible.map((q) => q.id)]) : new Set([...sel].filter((id) => !visible.some((q) => q.id === id))))} aria-label="Select all visible questions" />
              Select all visible ({visible.length})
            </label>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              {unanswered > 0 && <span className="text-[11px] text-muted-foreground">{unanswered} without an answer can&apos;t be published</span>}
              <Button size="lg" className="h-auto min-h-9 w-full whitespace-normal py-2 sm:w-auto" onClick={() => setConfirmPublish(true)} disabled={publishable.length === 0 || publish.isPending}>
                {publish.isPending ? <Loader2 className="animate-spin" /> : <Rocket />} Publish all approved &amp; pending reported questions
                <span className="ml-1 rounded-full bg-white/20 px-1.5 text-[11px] tabular-nums">{publishable.length}</span>
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Questions */}
      {visible.length === 0 ? (
        <EmptyState icon={filter === "rejected" ? XCircle : ShieldCheck} title="Nothing here" description={filter === "all" ? "No questions were extracted for this submission." : "No questions match this filter."} action={filter !== "all" ? <Button variant="outline" size="sm" onClick={() => setFilter("all")}>Show all questions</Button> : undefined} />
      ) : (
        <div className="space-y-7">
          {reportedByRound.map(([n, qs]) => (
            <section key={n} aria-label={roundName(n)} className="space-y-3">
              <header className="flex items-center gap-3">
                <span className="grid size-7 place-items-center rounded-lg bg-primary/10 text-xs font-semibold text-primary">R{n}</span>
                <h2 className="text-sm font-semibold">{roundName(n)}</h2>
                <span className="text-xs text-muted-foreground">{qs.length} question{qs.length > 1 ? "s" : ""}</span>
                <div className="h-px flex-1 bg-border" />
              </header>
              <div className="space-y-3">
                {qs.map((q) => <ReviewRow key={q.id} q={q} label={labelFor(q)} canReview={canReview} selected={sel.has(q.id)} onSelect={(v) => setSel((s) => { const n2 = new Set(s); if (v) n2.add(q.id); else n2.delete(q.id); return n2; })} onAction={(a) => act(q, a)} onEdit={() => setEditing(q)} busy={busyId === q.id} />)}
              </div>
            </section>
          ))}
          {practiceQs.length > 0 && (
            <section aria-label="ChatGPT practice questions" className="space-y-3 rounded-2xl border border-amber-300/60 bg-amber-50/50 p-4 dark:border-amber-400/20 dark:bg-amber-500/[0.04]">
              <header className="flex items-start gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"><Bot className="size-4" /></span>
                <div>
                  <h2 className="text-sm font-semibold text-amber-950 dark:text-amber-100">ChatGPT practice questions <span className="font-normal text-amber-800/80 dark:text-amber-300/70">· {practiceQs.length}</span></h2>
                  <p className="mt-0.5 text-xs text-amber-900/80 dark:text-amber-200/70">ChatGPT generated these as practice material. They are <b>not</b> questions the interviewer asked, so they can&apos;t be published as historical interview records. You can still edit or dismiss them.</p>
                </div>
              </header>
              <div className="space-y-3">
                {practiceQs.map((q) => <ReviewRow key={q.id} q={q} label={`P·Q${q.number}`} canReview={canReview} selected={sel.has(q.id)} onSelect={(v) => setSel((s) => { const n2 = new Set(s); if (v) n2.add(q.id); else n2.delete(q.id); return n2; })} onAction={(a) => act(q, a)} onEdit={() => setEditing(q)} busy={busyId === q.id} />)}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Bulk bar */}
      <AnimatePresence>
        {canReview && selIds.length > 0 && (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }} className="sticky bottom-4 z-20 mx-auto flex w-fit max-w-full flex-wrap items-center gap-2 rounded-2xl border bg-popover p-2 pl-4 shadow-lift">
            <span className="text-sm font-medium tabular-nums">{selIds.length} selected</span>
            <Button size="sm" variant="outline" onClick={() => bulkAct("approve")} disabled={bulk.isPending}><CheckCheck className="text-success" /> Approve selected</Button>
            <Button size="sm" variant="outline" onClick={() => bulkAct("reject")} disabled={bulk.isPending}><X className="text-destructive" /> Reject selected</Button>
            <Button size="icon-sm" variant="ghost" onClick={() => setSel(new Set())} aria-label="Clear selection"><X /></Button>
          </motion.div>
        )}
      </AnimatePresence>

      <EditQuestionDialog q={editing} jobId={jobId} rounds={r.rounds} onClose={() => setEditing(null)} />
      <ConfirmDialog
        open={confirmPublish}
        onOpenChange={setConfirmPublish}
        title={`Publish ${publishable.length} question${publishable.length === 1 ? "" : "s"}?`}
        description={<>{publishable.length} reported question{publishable.length === 1 ? "" : "s"} will become <b>visible to everyone in the organisation</b> in the Question Bank. ChatGPT practice questions, rejected questions and questions without an answer are not published. You can unpublish individual questions later.</>}
        confirmLabel={`Publish ${publishable.length}`}
        onConfirm={doPublish}
        loading={publish.isPending}
      />
      <ConfirmDialog
        open={confirmDiscard}
        onOpenChange={setConfirmDiscard}
        destructive
        title="Discard this submission?"
        description="The conversation and every extracted question for this interview will be permanently deleted. This can't be undone."
        confirmLabel="Discard submission"
        loading={discard.isPending}
        onConfirm={async () => {
          try { await discard.mutateAsync(); toast.success("Submission discarded"); router.push("/submit"); } catch (e) { toast.error(errMsg(e)); }
        }}
      />
    </div>
  );
}
