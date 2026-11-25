"use client";

import { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Bookmark, BookmarkCheck, ChevronDown, Code2, Flame, Link2, MessageSquareQuote, Sparkles, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Question } from "@/lib/types";
import { useBookmark } from "@/lib/mutations";
import { ConfidenceMeter, DifficultyBadge, KindBadge, Pill, ReviewBadge, TopicBadge } from "@/components/common/badges";
import { CopyButton } from "@/components/common/controls";

interface Props {
  q: Question;
  /** Label shown in the number chip, e.g. "R2·Q3". Defaults to Q{number}. */
  label?: string;
  defaultOpen?: boolean;
  /** Show company / developer / round context line under the question. */
  showContext?: boolean;
  /** Show review status + confidence (reviewer views). */
  showReview?: boolean;
  highlight?: string;
  onOpen?: (q: Question) => void;
  className?: string;
  /** Extra actions rendered in the footer (e.g. approve/reject buttons). */
  actions?: React.ReactNode;
}

function Highlight({ text, term }: { text: string; term?: string }) {
  const words = (term ?? "").split(/\s+/).filter((w) => w.length > 2).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!words.length) return <>{text}</>;
  const parts = text.split(new RegExp(`(${words.join("|")})`, "ig"));
  return (
    <>
      {parts.map((p, i) => (i % 2 ? <mark key={i} className="rounded bg-primary/15 px-0.5 text-inherit">{p}</mark> : <span key={i}>{p}</span>))}
    </>
  );
}

export function QuestionCard({ q, label, defaultOpen = false, showContext = false, showReview = false, highlight, onOpen, className, actions }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const bookmark = useBookmark();
  const [marked, setMarked] = useState<boolean | null>(null);
  const isMarked = marked ?? !!q.bookmarked;
  const practice = q.kind === "practice";
  const hasAnswer = !!(q.original_answer || q.improved_answer);

  const share = async () => {
    const url = `${window.location.origin}/questions?id=${q.id}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied", { description: "Anyone in your organisation can open this question." });
    } catch {
      toast.error("Could not copy the link");
    }
  };

  return (
    <article className={cn("surface overflow-hidden transition-shadow", open && "shadow-lift", practice && "border-amber-300/60 dark:border-amber-400/25", className)} data-question-id={q.id}>
      <div className="flex items-start gap-3 p-4">
        <span className="mt-0.5 grid h-6 min-w-8 shrink-0 place-items-center rounded-md bg-accent px-1.5 text-[11px] font-semibold tabular-nums text-accent-foreground">{label ?? `Q${q.number}`}</span>
        <div className="min-w-0 flex-1">
          <button className="group w-full text-left" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            <h3 className="text-[15px] font-medium leading-snug text-pretty group-hover:text-primary">
              <Highlight text={q.question_text} term={highlight} />
            </h3>
          </button>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <TopicBadge topic={q.topic} />
            <DifficultyBadge difficulty={q.difficulty} />
            {q.is_coding && <Pill tone="sky"><Code2 className="size-3" /> Coding</Pill>}
            {(practice || showReview) && <KindBadge kind={q.kind} />}
            {showReview && <ReviewBadge status={q.review_status} />}
            {showReview && q.is_duplicate && <Pill tone="violet" className="cursor-help" >Similar to existing{q.similarity ? ` · ${Math.round(q.similarity * 100)}%` : ""}</Pill>}
            {(q.occurrences ?? 0) > 1 && (
              <Pill tone="amber"><Flame className="size-3" /> Asked {q.occurrences}× {q.occurrence_companies && q.occurrence_companies > 1 ? `across ${q.occurrence_companies} clients` : ""}</Pill>
            )}
            {typeof q.match_score === "number" && <Pill tone="indigo">{Math.round(q.match_score * 100)}% match</Pill>}
          </div>
          {showContext && (
            <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
              <Link href={`/companies/${q.company.id}`} className="inline-flex items-center gap-1.5 font-medium text-foreground/80 hover:text-primary">
                <span className="size-2 rounded-full" style={{ background: q.company.color }} /> {q.company.name}
              </Link>
              <span>·</span>
              <Link href={`/developers/${q.developer.id}`} className="inline-flex items-center gap-1 hover:text-primary"><UserRound className="size-3" /> {q.developer.name}</Link>
              {q.round_name && <><span>·</span><span>{q.round_name}</span></>}
              {q.attempt_number ? <><span>·</span><span>Attempt {q.attempt_number}</span></> : null}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <Button variant="ghost" size="icon-sm" aria-label={isMarked ? "Remove bookmark" : "Bookmark question"} aria-pressed={isMarked}
            onClick={() => { const next = !isMarked; setMarked(next); bookmark.mutate({ id: q.id, next }, { onError: () => setMarked(!next) }); }} className={cn(isMarked && "text-primary")}>
            {isMarked ? <BookmarkCheck /> : <Bookmark />}
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label={open ? "Collapse answer" : "Expand answer"} aria-expanded={open} onClick={() => { setOpen((o) => !o); onOpen?.(q); }}>
            <ChevronDown className={cn("transition-transform duration-200", open && "rotate-180")} />
          </Button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }} className="overflow-hidden">
            <div className="border-t bg-muted/30 p-4">
              {practice && (
                <p className="mb-3 rounded-lg border border-amber-200/80 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-400/20 dark:bg-amber-500/10 dark:text-amber-200">
                  This is a <b>ChatGPT-generated practice question</b>, not a question an interviewer actually asked.
                </p>
              )}
              {hasAnswer ? (
                <div className="grid gap-3 md:grid-cols-2">
                  <section className="rounded-xl border bg-card p-3.5">
                    <header className="mb-2 flex items-center justify-between gap-2">
                      <h4 className="flex items-center gap-1.5 text-xs font-semibold"><MessageSquareQuote className="size-3.5 text-muted-foreground" /> Original answer <span className="font-normal text-muted-foreground">· as given by the developer</span></h4>
                      {q.original_answer && <CopyButton text={q.original_answer} label="Copy original answer" size="icon-xs" />}
                    </header>
                    {q.original_answer ? <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-foreground/85">{q.original_answer}</p> : <p className="text-[13px] italic text-muted-foreground">No original answer was reported for this question.</p>}
                  </section>
                  <section className="rounded-xl border border-primary/20 bg-accent/50 p-3.5">
                    <header className="mb-2 flex items-center justify-between gap-2">
                      <h4 className="flex items-center gap-1.5 text-xs font-semibold text-accent-foreground"><Sparkles className="size-3.5" /> AI-improved answer <span className="font-normal text-muted-foreground">· suggestion</span></h4>
                      {q.improved_answer && <CopyButton text={q.improved_answer} label="Copy improved answer" size="icon-xs" successMessage="Improved answer copied" />}
                    </header>
                    {q.improved_answer ? <p className="whitespace-pre-wrap text-[13px] leading-relaxed">{q.improved_answer}</p> : <p className="text-[13px] italic text-muted-foreground">No improved answer is available yet.</p>}
                  </section>
                </div>
              ) : (
                <p className="text-sm italic text-muted-foreground">No answer was captured for this question.</p>
              )}
              {q.follow_ups?.length > 0 && (
                <div className="mt-3">
                  <p className="eyebrow mb-1.5">Follow-up questions</p>
                  <ul className="space-y-1">
                    {q.follow_ups.map((f, i) => (
                      <li key={i} className="flex gap-2 text-[13px] text-foreground/85"><span className="mt-2 size-1 shrink-0 rounded-full bg-primary/60" />{f}</li>
                    ))}
                  </ul>
                </div>
              )}
              <footer className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="inline-flex min-w-0 items-center gap-1" title={q.source_ref?.excerpt}>
                    <Link2 className="size-3 shrink-0" />
                    <span className="truncate">Source: conversation message #{(q.source_ref?.turn_index ?? 0) + 1}{q.source_ref?.excerpt ? ` — “${q.source_ref.excerpt.slice(0, 70)}${q.source_ref.excerpt.length > 70 ? "…" : ""}”` : ""}</span>
                  </span>
                  {showReview && <ConfidenceMeter value={q.confidence} />}
                  {q.extraction_mode && <span>{q.extraction_mode === "seed-data" ? "Demo seed data" : q.extraction_mode === "demo-heuristic" ? "Demo extraction (rule-based)" : "LLM extraction"}</span>}
                </div>
                <div className="flex items-center gap-1">
                  {q.improved_answer && <CopyButton text={q.improved_answer} label="Copy answer" successMessage="Improved answer copied" />}
                  <Button variant="ghost" size="xs" onClick={share}><Link2 /> Share link</Button>
                  {actions}
                </div>
              </footer>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </article>
  );
}
