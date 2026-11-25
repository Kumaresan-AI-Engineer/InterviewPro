"use client";

import { Bookmark, Code2, Compass, ListChecks, NotebookPen, Network, Target } from "lucide-react";
import { EmptyState, ErrorState, SectionCard, Skeleton } from "@/components/common/page";
import { useBookmarkList, usePrepGuide, usePrepNotes, usePrepProgress } from "@/lib/queries-prep";
import type { PrepGuide, PrepQuestion } from "@/lib/types";
import { cn } from "@/lib/utils";
import { PrepHeader } from "./prep-header";
import { PrepQuestionRow } from "./question-row";
import { Roadmap, RoundsCard, TopicsCard } from "./focus-sections";
import { BookmarksPanel, NotesPanel, Tracker } from "./tracker";

export type PrepTab = "questions" | "roadmap" | "tracker" | "notes" | "bookmarks";
export const PREP_TABS: PrepTab[] = ["questions", "roadmap", "tracker", "notes", "bookmarks"];

function QuestionList({ title, description, icon: Icon, items, companyId, ranked }: { title: string; description: string; icon: React.ElementType; items: PrepQuestion[]; companyId: string; ranked?: boolean }) {
  const done = items.filter((i) => i.completed).length;
  return (
    <SectionCard
      title={<span className="flex items-center gap-2"><Icon className="size-4 text-primary" />{title}</span>}
      description={description}
      action={<span className="rounded-md bg-muted px-2 py-1 text-[11px] font-medium tabular-nums text-muted-foreground">{done}/{items.length} done</span>}
      bodyClassName="p-0"
    >
      {items.length === 0 ? <p className="p-5 text-sm text-muted-foreground">None recorded for this selection.</p> : <ul>{items.map((q, i) => <PrepQuestionRow key={q.question_id} q={q} rank={ranked ? i + 1 : undefined} companyId={companyId} />)}</ul>}
    </SectionCard>
  );
}

function WorkspaceSkeleton() {
  return (
    <div className="space-y-5">
      <div className="surface flex items-center gap-4 p-6"><Skeleton className="size-14 rounded-xl" /><div className="flex-1 space-y-2"><Skeleton className="h-6 w-1/2" /><Skeleton className="h-4 w-2/3" /></div><Skeleton className="size-24 rounded-full" /></div>
      <Skeleton className="h-10 w-full max-w-xl" />
      <div className="surface space-y-4 p-5">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
    </div>
  );
}

export function PrepWorkspace({ companyId, role, tab, onTab }: { companyId: string; role: string; tab: PrepTab; onTab: (t: PrepTab) => void }) {
  const guide = usePrepGuide(companyId, role);
  const progress = usePrepProgress(companyId);
  const notes = usePrepNotes();
  const bookmarks = useBookmarkList();

  if (guide.isError) return <ErrorState error={guide.error} onRetry={() => guide.refetch()} />;
  if (!guide.data) return <WorkspaceSkeleton />;
  const g: PrepGuide = guide.data;
  if (g.empty) {
    return (
      <EmptyState
        icon={Compass}
        title={`No published interview records for ${g.company.name} yet`}
        description="The study plan is built from historical interview records, so there is nothing to base it on. Submit an interview transcript for this client or pick another company."
      />
    );
  }

  const tabs: { id: PrepTab; label: string; icon: React.ElementType; count?: number }[] = [
    { id: "questions", label: "Study questions", icon: ListChecks, count: g.frequent_questions?.length },
    { id: "roadmap", label: "Topics & roadmap", icon: Network },
    { id: "tracker", label: "Tracker", icon: Target, count: progress.data?.weak_topics.length },
    { id: "notes", label: "My notes", icon: NotebookPen, count: notes.data?.items.length },
    { id: "bookmarks", label: "Bookmarks", icon: Bookmark, count: bookmarks.data?.items.length },
  ];

  return (
    <div className={cn("space-y-5 transition-opacity", guide.isPlaceholderData && "opacity-60")}>
      <PrepHeader guide={g} summary={progress.data?.summary} notesCount={notes.data?.items.length ?? 0} />

      <div className="sticky top-16 z-10 -mx-4 border-b bg-background/85 px-4 backdrop-blur-xl sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div role="tablist" aria-label="Preparation sections" className="no-scrollbar -mb-px flex gap-1 overflow-x-auto">
          {tabs.map((t) => {
            const active = t.id === tab;
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={active}
                onClick={() => onTab(t.id)}
                className={cn("relative inline-flex h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-medium transition-colors", active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
              >
                <t.icon className="size-4" />
                {t.label}
                {t.count !== undefined && t.count > 0 && <span className={cn("rounded-full px-1.5 text-[11px] tabular-nums", active ? "bg-primary/10 text-primary" : "bg-muted")}>{t.count}</span>}
              </button>
            );
          })}
        </div>
      </div>

      {tab === "questions" && (
        <div className="space-y-5">
          <QuestionList title="Most frequently asked questions" description="Ranked by how often the same question was asked across recorded interviews. Tick questions as you prepare them." icon={ListChecks} items={g.frequent_questions ?? []} companyId={companyId} ranked />
          <div className="grid gap-5 xl:grid-cols-2">
            <QuestionList title="Coding problems" description="Hands-on problems that came up most often." icon={Code2} items={g.coding_problems ?? []} companyId={companyId} />
            <QuestionList title="System design questions" description="Architecture questions reported for this client." icon={Network} items={g.system_design ?? []} companyId={companyId} />
          </div>
        </div>
      )}
      {tab === "roadmap" && (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <div className="space-y-5">
            {g.topics && <TopicsCard topics={g.topics} />}
            {g.rounds && <RoundsCard rounds={g.rounds} />}
          </div>
          {g.recommended_order && <Roadmap steps={g.recommended_order} progress={progress.data} />}
        </div>
      )}
      {tab === "tracker" && (progress.isError ? <ErrorState error={progress.error} onRetry={() => progress.refetch()} /> : <Tracker progress={progress.data} companyId={companyId} role={role} />)}
      {tab === "notes" && <NotesPanel />}
      {tab === "bookmarks" && <BookmarksPanel />}
    </div>
  );
}
