"use client";

import { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Bookmark, BookmarkCheck, Code2, ExternalLink, Flame, NotebookPen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { DifficultyBadge, Pill, TopicBadge } from "@/components/common/badges";
import { useBookmark } from "@/lib/mutations";
import { useUpdateProgress } from "@/lib/queries-prep";
import type { PrepQuestion } from "@/lib/types";
import { cn } from "@/lib/utils";

/** One study-plan question: completed checkbox, bookmark, personal note, link to the recorded answers. */
export function PrepQuestionRow({ q, rank, companyId }: { q: PrepQuestion; rank?: number; companyId: string }) {
  const update = useUpdateProgress();
  const bookmark = useBookmark();
  const [noteOpen, setNoteOpen] = useState(false);
  const [draft, setDraft] = useState(q.note ?? "");
  const [marked, setMarked] = useState<boolean | null>(null);
  const isMarked = marked ?? q.bookmarked; // optimistic until the refetch catches up
  const noteDirty = draft.trim() !== (q.note ?? "").trim();

  const saveNote = () => update.mutate({ question_id: q.question_id, topic: q.topic, note: draft.trim(), company_id: companyId }, { onSuccess: () => setNoteOpen(false) });

  return (
    <li className={cn("group/row border-b last:border-b-0 transition-colors", q.completed && "bg-success/[0.04]")}>
      <div className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
        <div className="flex shrink-0 flex-col items-center gap-2 pt-0.5">
          <Checkbox
            checked={q.completed}
            aria-label={q.completed ? "Mark as not prepared" : "Mark as prepared"}
            onCheckedChange={(v) => update.mutate({ question_id: q.question_id, topic: q.topic, completed: !!v, company_id: companyId })}
            className="size-5 rounded-md"
          />
        </div>
        {rank !== undefined && <span className="mt-0.5 hidden w-5 shrink-0 text-right text-xs font-semibold tabular-nums text-muted-foreground sm:block">{rank}</span>}
        <div className="min-w-0 flex-1">
          <p className={cn("text-[15px] font-medium leading-snug text-pretty", q.completed && "text-muted-foreground")}>{q.text}</p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Pill tone="amber"><Flame className="size-3" /> Asked {q.occurrences}×</Pill>
            <TopicBadge topic={q.topic} />
            <DifficultyBadge difficulty={q.difficulty} />
            {q.is_coding && <Pill tone="sky"><Code2 className="size-3" /> Coding</Pill>}
            {q.rounds.map((r) => <Pill key={r} tone="slate">{r}</Pill>)}
          </div>
          {q.note && !noteOpen && (
            <button type="button" onClick={() => setNoteOpen(true)} className="mt-2.5 flex w-full items-start gap-2 rounded-lg border border-dashed bg-muted/40 px-2.5 py-1.5 text-left text-xs text-muted-foreground hover:border-primary/40">
              <NotebookPen className="mt-0.5 size-3.5 shrink-0" /> <span className="line-clamp-2">{q.note}</span>
            </button>
          )}
          <div className="mt-2.5 flex flex-wrap items-center gap-1">
            <Button variant="ghost" size="xs" className="-ml-1.5" render={<Link href={`/questions?id=${q.question_id}`} />}>
              <ExternalLink /> View answers
            </Button>
            <Button variant="ghost" size="xs" onClick={() => setNoteOpen((o) => !o)} aria-expanded={noteOpen} className={cn(q.note && "text-primary")}>
              <NotebookPen /> {q.note ? "Edit note" : "Add note"}
            </Button>
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={isMarked ? "Remove bookmark" : "Bookmark question"}
          aria-pressed={isMarked}
          className={cn(isMarked && "text-primary")}
          onClick={() => { const next = !isMarked; setMarked(next); bookmark.mutate({ id: q.question_id, next }, { onError: () => setMarked(!next) }); }}
        >
          {isMarked ? <BookmarkCheck /> : <Bookmark />}
        </Button>
      </div>
      <AnimatePresence initial={false}>
        {noteOpen && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
            <div className="space-y-2 border-t bg-muted/30 px-4 py-3 sm:px-5 sm:pl-[4.25rem]">
              <label className="eyebrow" htmlFor={`note-${q.question_id}`}>Personal note</label>
              <Textarea id={`note-${q.question_id}`} value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={2000} rows={3} placeholder="Key points to remember, a gotcha, a follow-up to practise…" className="min-h-20 bg-card" autoFocus />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] tabular-nums text-muted-foreground">{draft.length}/2000 · only visible to you</span>
                <div className="flex gap-1.5">
                  <Button variant="ghost" size="sm" onClick={() => { setDraft(q.note ?? ""); setNoteOpen(false); }}>Cancel</Button>
                  <Button size="sm" disabled={!noteDirty || update.isPending} onClick={saveNote}>Save note</Button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}
