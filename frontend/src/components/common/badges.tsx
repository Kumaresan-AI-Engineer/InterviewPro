import { Bot, CheckCircle2, CircleDashed, Clock3, Flag, MessageSquareQuote, ShieldCheck, Sparkles, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Difficulty, InterviewStatus, QuestionKind, ReviewStatus } from "@/lib/types";
import { humanize } from "@/lib/format";

const base = "inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium leading-4 ring-1 ring-inset";

const tone = {
  indigo: "bg-indigo-50 text-indigo-700 ring-indigo-200/70 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-400/20",
  violet: "bg-violet-50 text-violet-700 ring-violet-200/70 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-400/20",
  fuchsia: "bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-200/70 dark:bg-fuchsia-500/15 dark:text-fuchsia-300 dark:ring-fuchsia-400/20",
  sky: "bg-sky-50 text-sky-700 ring-sky-200/70 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-400/20",
  teal: "bg-teal-50 text-teal-700 ring-teal-200/70 dark:bg-teal-500/15 dark:text-teal-300 dark:ring-teal-400/20",
  emerald: "bg-emerald-50 text-emerald-700 ring-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/20",
  amber: "bg-amber-50 text-amber-800 ring-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/20",
  rose: "bg-rose-50 text-rose-700 ring-rose-200/70 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/20",
  slate: "bg-slate-100 text-slate-700 ring-slate-200/80 dark:bg-slate-500/15 dark:text-slate-300 dark:ring-slate-400/20",
} as const;
export type Tone = keyof typeof tone;

const TOPIC_TONE: Record<string, Tone> = {
  Python: "indigo", FastAPI: "indigo", Django: "indigo",
  "Machine Learning": "violet", "Deep Learning": "violet",
  LangChain: "fuchsia", LangGraph: "fuchsia", RAG: "fuchsia", LLM: "fuchsia", "Generative AI": "fuchsia",
  SQL: "teal", MongoDB: "teal",
  "System Design": "amber", "Data Structures and Algorithms": "sky",
  DevOps: "emerald", "Cloud Computing": "emerald", Behavioral: "slate",
};
export const topicTone = (t: string): Tone => TOPIC_TONE[t] ?? "slate";
export const TOPIC_SHORT: Record<string, string> = { "Data Structures and Algorithms": "DSA", "Machine Learning": "ML", "Deep Learning": "DL", "Generative AI": "GenAI", "Cloud Computing": "Cloud" };

export function TopicBadge({ topic, short, className }: { topic: string; short?: boolean; className?: string }) {
  return <span className={cn(base, tone[topicTone(topic)], className)}>{short ? (TOPIC_SHORT[topic] ?? topic) : topic}</span>;
}

const DIFF: Record<Difficulty, { tone: Tone; dots: number }> = { Easy: { tone: "emerald", dots: 1 }, Medium: { tone: "amber", dots: 2 }, Hard: { tone: "rose", dots: 3 } };
export function DifficultyBadge({ difficulty, className }: { difficulty: Difficulty; className?: string }) {
  const d = DIFF[difficulty] ?? DIFF.Medium;
  return (
    <span className={cn(base, tone[d.tone], className)}>
      <span className="flex gap-0.5" aria-hidden>
        {[1, 2, 3].map((i) => (
          <span key={i} className={cn("size-1 rounded-full", i <= d.dots ? "bg-current" : "bg-current opacity-25")} />
        ))}
      </span>
      {difficulty}
    </span>
  );
}

const STATUS: Record<InterviewStatus, { tone: Tone; icon: React.ElementType; label: string }> = {
  selected: { tone: "emerald", icon: CheckCircle2, label: "Selected" },
  rejected: { tone: "rose", icon: XCircle, label: "Not selected" },
  in_progress: { tone: "sky", icon: Clock3, label: "In progress" },
  pending: { tone: "amber", icon: CircleDashed, label: "Awaiting result" },
  offer_declined: { tone: "slate", icon: Flag, label: "Offer declined" },
};
export function StatusBadge({ status, className }: { status: InterviewStatus; className?: string }) {
  const s = STATUS[status] ?? STATUS.pending;
  const Icon = s.icon;
  return (
    <span className={cn(base, tone[s.tone], className)}>
      <Icon className="size-3" /> {s.label}
    </span>
  );
}

const REVIEW: Record<ReviewStatus, { tone: Tone; label: string }> = {
  pending: { tone: "slate", label: "Pending review" },
  needs_review: { tone: "amber", label: "Needs review" },
  approved: { tone: "sky", label: "Approved" },
  rejected: { tone: "rose", label: "Rejected" },
  published: { tone: "emerald", label: "Published" },
};
export function ReviewBadge({ status, className }: { status: ReviewStatus; className?: string }) {
  const r = REVIEW[status] ?? REVIEW.pending;
  return <span className={cn(base, tone[r.tone], className)}>{r.label}</span>;
}

/** Distinguishes ACTUAL reported interview questions from ChatGPT-generated practice questions. */
export function KindBadge({ kind, className }: { kind: QuestionKind; className?: string }) {
  return kind === "reported" ? (
    <span className={cn(base, tone.indigo, className)} title="The developer reported this was actually asked in the interview">
      <MessageSquareQuote className="size-3" /> Reported in interview
    </span>
  ) : (
    <span className={cn(base, tone.amber, className)} title="Generated by ChatGPT as practice. Not an actual interview question.">
      <Bot className="size-3" /> ChatGPT practice
    </span>
  );
}

export function ConfidenceMeter({ value, className }: { value: number; className?: string }) {
  const pct = Math.round(value * 100);
  const color = value >= 0.8 ? "bg-emerald-500" : value >= 0.65 ? "bg-amber-500" : "bg-rose-500";
  return (
    <div className={cn("flex items-center gap-2", className)} title={`Extraction confidence ${pct}% (estimate)`}>
      <div className="h-1.5 w-14 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full", color)} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-[11px] tabular-nums text-muted-foreground">{pct}%</span>
    </div>
  );
}

export function ModeBadge({ mode, className }: { mode?: string; className?: string }) {
  if (!mode) return null;
  const demo = mode === "demo-heuristic" || mode === "seed-data";
  return (
    <span className={cn(base, demo ? tone.amber : tone.emerald, className)}>
      {demo ? <ShieldCheck className="size-3" /> : <Sparkles className="size-3" />}
      {mode === "seed-data" ? "Seed data" : demo ? "Demo mode · rule-based" : "LLM extraction"}
    </span>
  );
}

export function Pill({ children, tone: t = "slate", className }: { children: React.ReactNode; tone?: Tone; className?: string }) {
  return <span className={cn(base, tone[t], className)}>{children}</span>;
}

export { humanize };
