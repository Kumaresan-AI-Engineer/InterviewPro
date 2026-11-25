"use client";

import Link from "next/link";
import { BookmarkX, MessagesSquare, NotebookPen, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pill, TopicBadge } from "@/components/common/badges";
import { EmptyState, ErrorState, SectionCard, Skeleton } from "@/components/common/page";
import { QuestionCard } from "@/components/questions/question-card";
import { useBookmark } from "@/lib/mutations";
import { useBookmarkList, usePrepNotes } from "@/lib/queries-prep";
import { useQuestion } from "@/lib/queries";
import type { PrepProgress } from "@/lib/types";
import { cn } from "@/lib/utils";

const bar = (p: number) => (p >= 70 ? "bg-success" : p >= 35 ? "bg-primary" : "bg-chart-5");

export function Tracker({ progress, companyId, role }: { progress?: PrepProgress; companyId: string; role: string }) {
  const qs = new URLSearchParams({ company: companyId });
  if (role) qs.set("role", role);
  const weak = progress?.weak_topics ?? [];
  const topics = [...(progress?.topics ?? [])].sort((a, b) => b.total - a.total);
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <SectionCard title="Progress by topic" description="Unique questions you have marked as prepared at this client.">
        {!progress ? (
          <div className="space-y-4">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-9 w-full" />)}</div>
        ) : topics.length === 0 ? (
          <p className="text-sm text-muted-foreground">No topics to track yet.</p>
        ) : (
          <ul className="space-y-4">
            {topics.map((t) => (
              <li key={t.topic}>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2"><TopicBadge topic={t.topic} />{weak.includes(t.topic) && <Pill tone="rose">Weak</Pill>}</div>
                  <span className="text-xs tabular-nums text-muted-foreground"><b className="font-semibold text-foreground">{t.completed}</b>/{t.total} · {t.percent}%{t.mock_score !== null && <> · mock {t.mock_score}/10</>}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={t.percent} aria-valuemin={0} aria-valuemax={100} aria-label={`${t.topic} completion`}>
                  <div className={cn("h-full rounded-full transition-[width] duration-500", bar(t.percent))} style={{ width: `${Math.max(t.percent, t.percent ? 3 : 0)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard title="Weak topics" description="Topics with the lowest strength score." className="self-start">
        <p className="mb-3 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
          Strength blends how many questions you have completed with your <b>mock-interview scores</b> for that topic (50/50 when you have a mock score, completion only otherwise).
        </p>
        {weak.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing flagged yet. Complete some questions or take a mock interview.</p>
        ) : (
          <ul className="space-y-2">
            {weak.map((w) => {
              const t = progress?.topics.find((x) => x.topic === w);
              return (
                <li key={w} className="flex items-center justify-between gap-2 rounded-xl border bg-background/50 px-3 py-2.5">
                  <div className="flex min-w-0 items-center gap-2"><Target className="size-4 shrink-0 text-destructive" /><TopicBadge topic={w} /></div>
                  {t && <span className="text-xs tabular-nums text-muted-foreground">{t.percent}% done{t.mock_score !== null ? ` · mock ${t.mock_score}/10` : " · no mock yet"}</span>}
                </li>
              );
            })}
          </ul>
        )}
        <Button className="mt-4 w-full" render={<Link href={`/mock-interviews?${qs.toString()}`} />}>
          <MessagesSquare /> Practice with a mock interview
        </Button>
      </SectionCard>
    </div>
  );
}

function NoteItem({ id, note, topic }: { id: string; note: string; topic?: string | null }) {
  const q = useQuestion(id);
  return (
    <li className="surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        {topic && <TopicBadge topic={topic} />}
        {q.data && <span className="text-xs text-muted-foreground">{q.data.company.name}</span>}
        <Button variant="ghost" size="xs" className="ml-auto" render={<Link href={`/questions?id=${id}`} />}>Open question</Button>
      </div>
      {q.isLoading ? <Skeleton className="mt-2 h-4 w-3/4" /> : <p className="mt-2 text-sm font-medium text-pretty">{q.data?.question_text ?? "Question unavailable"}</p>}
      <p className="mt-2.5 whitespace-pre-wrap rounded-lg border border-dashed bg-muted/40 px-3 py-2 text-[13px] leading-relaxed">{note}</p>
    </li>
  );
}

export function NotesPanel() {
  const notes = usePrepNotes();
  if (notes.isError) return <ErrorState error={notes.error} onRetry={() => notes.refetch()} />;
  if (notes.isLoading) return <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-28 w-full rounded-2xl" />)}</div>;
  const items = notes.data?.items ?? [];
  if (!items.length) return <EmptyState icon={NotebookPen} title="No notes yet" description="Use “Add note” on any question in your study plan to jot down key points. They are private and collected here." />;
  return <ul className="grid gap-3 lg:grid-cols-2">{items.map((n) => <NoteItem key={n.question_id} id={n.question_id} note={n.note} topic={n.topic} />)}</ul>;
}

export function BookmarksPanel() {
  const list = useBookmarkList();
  const bookmark = useBookmark();
  if (list.isError) return <ErrorState error={list.error} onRetry={() => list.refetch()} />;
  if (list.isLoading) return <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-24 w-full rounded-2xl" />)}</div>;
  const items = list.data?.items ?? [];
  if (!items.length) return <EmptyState icon={BookmarkX} title="No bookmarks yet" description="Bookmark a question from your study plan or the question library to keep it close." action={<Button variant="outline" size="sm" render={<Link href="/questions" />}>Browse questions</Button>} />;
  return (
    <ul className="space-y-3">
      {items.map((q) => (
        <li key={q.id}>
          <QuestionCard q={{ ...q, bookmarked: true }} showContext label="★" actions={<Button variant="ghost" size="xs" onClick={() => bookmark.mutate({ id: q.id, next: false })}><BookmarkX /> Remove</Button>} />
        </li>
      ))}
    </ul>
  );
}
