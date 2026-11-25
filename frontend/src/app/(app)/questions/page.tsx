"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Info, Library, Search, SearchX, SlidersHorizontal, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { EmptyState, ErrorState, Page, PageHeader, Skeleton } from "@/components/common/page";
import { FilterChip, NativeSelect, Segmented, useDebounced } from "@/components/common/controls";
import { QuestionCard } from "@/components/questions/question-card";
import { BankFiltersPanel } from "@/components/questions/bank-filters";
import { BankPagination } from "@/components/questions/bank-pagination";
import { FrequentStrip } from "@/components/questions/frequent-strip";
import { QuestionDetailSheet } from "@/components/questions/question-detail-sheet";
import { ReviewActions } from "@/components/questions/review-actions";
import { SORTS, STATUSES, toApiParams, useBankFilters } from "@/components/questions/bank-state";
import { canReview, useAuth } from "@/lib/auth";
import { useCompanies, useDevelopers, useQuestions } from "@/lib/queries";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 20;
const STOP = new Set(["the", "and", "for", "how", "what", "why", "when", "does", "did", "can", "you", "your", "are", "was", "with", "that", "this", "from", "have", "has", "not", "would", "should", "could", "which", "who", "about", "between", "into", "than", "then", "them", "they", "there", "their"]);
const highlightTerms = (q: string) => q.split(/\s+/).filter((w) => !STOP.has(w.toLowerCase())).join(" ");

function modeNote(requestedSemantic: boolean, mode: string | undefined, hasQuery: boolean) {
  if (!hasQuery || !mode || mode === "none") return null;
  if (mode.startsWith("semantic")) {
    const model = mode.slice("semantic:".length);
    const demo = model.includes("demo");
    return {
      tone: demo ? "warn" : "ok",
      label: demo ? `Semantic · demo embeddings (${model})` : `Semantic · ${model}`,
      detail: demo
        ? "Demo embeddings use hashed n-grams, a lexical approximation, not a neural model. Results blend this similarity (70%) with keyword overlap (30%)."
        : "Ranked by embedding similarity blended with keyword overlap.",
    } as const;
  }
  if (requestedSemantic) {
    return { tone: "warn", label: "Keyword · semantic fallback", detail: "Semantic search was requested but no comparable embeddings are stored for these questions, so exact keyword matching ran instead." } as const;
  }
  return { tone: "ok", label: "Keyword match", detail: "Every term must appear in the question, answer, topic or job role." } as const;
}

function QuestionBank() {
  const { filters, set, clearAll } = useBankFilters();
  const user = useAuth((s) => s.user);
  const reviewer = canReview(user?.role);
  const [mobileOpen, setMobileOpen] = useState(false);

  // search box: local state, debounced into the URL
  const [text, setText] = useState(filters.q);
  const dText = useDebounced(text, 350);
  const lastPushed = useRef(filters.q);
  useEffect(() => {
    if (dText !== lastPushed.current) {
      lastPushed.current = dText;
      set({ q: dText.trim() ? dText : null });
    }
  }, [dText, set]);
  useEffect(() => {
    if (filters.q !== lastPushed.current) {
      lastPushed.current = filters.q;
      setText(filters.q);
    }
  }, [filters.q]);

  const list = useQuestions(toApiParams(filters, { pageSize: PAGE_SIZE }));
  // Topic counts must ignore the active topic selection, otherwise unselected topics vanish from the chip row.
  const facets = useQuestions(toApiParams(filters, { omitTopic: true, page: 1, pageSize: 1 }));
  const companies = useCompanies({ page_size: 100 });
  const devs = useDevelopers({ page_size: 100 });

  const data = list.data;
  const note = modeNote(filters.semantic, data?.search_mode, !!filters.q);
  const hasFilters = !!(filters.company || filters.topics.length || filters.difficulties.length || filters.round || filters.jobRole || filters.developer || filters.coding || filters.bookmarked || filters.q || filters.kind || filters.status !== "published");

  const chips = useMemo(() => {
    const c: { key: string; label: string; remove: () => void }[] = [];
    if (filters.q) c.push({ key: "q", label: `“${filters.q}”`, remove: () => set({ q: null }) });
    if (filters.company) c.push({ key: "company", label: companies.data?.items.find((x) => x.id === filters.company)?.name ?? "Company", remove: () => set({ company: null }) });
    for (const t of filters.topics) c.push({ key: `t-${t}`, label: t, remove: () => set({ topic: filters.topics.filter((x) => x !== t) }) });
    for (const d of filters.difficulties) c.push({ key: `d-${d}`, label: d, remove: () => set({ difficulty: filters.difficulties.filter((x) => x !== d) }) });
    if (filters.round) c.push({ key: "round", label: `${filters.round} round`, remove: () => set({ round: null }) });
    if (filters.jobRole) c.push({ key: "role", label: `Role: ${filters.jobRole}`, remove: () => set({ job_role: null }) });
    if (filters.developer) c.push({ key: "dev", label: devs.data?.items.find((x) => x.id === filters.developer)?.name ?? "Developer", remove: () => set({ developer: null }) });
    if (filters.coding) c.push({ key: "coding", label: "Coding only", remove: () => set({ coding: null }) });
    if (filters.bookmarked) c.push({ key: "bm", label: "Bookmarked", remove: () => set({ bookmarked: null }) });
    if (filters.status !== "published") c.push({ key: "status", label: `Status: ${STATUSES.find((s) => s.value === filters.status)?.label ?? filters.status}`, remove: () => set({ status: null }) });
    if (filters.kind) c.push({ key: "kind", label: filters.kind === "practice" ? "ChatGPT practice" : "Reported only", remove: () => set({ kind: null }) });
    return c;
  }, [filters, companies.data, devs.data, set]);
  const nonQueryFilters = chips.filter((c) => c.key !== "q").length;

  const openQuestion = (id: string) => set({ id });
  const goPage = (p: number) => {
    set({ page: p });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const sortOptions = SORTS.map((s) => (s.value === "relevance" && !filters.q ? { ...s, label: "Relevance (newest first)" } : s));

  return (
    <Page>
      <PageHeader
        eyebrow="Knowledge base"
        title="Global Question Bank"
        description="Every published interview question across all client companies. Search by keyword or meaning, filter by topic, difficulty and round, and open any question to see every time it was asked."
      />

      {/* search */}
      <div className="surface mb-5 p-3 sm:p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-muted-foreground" />
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={filters.semantic ? "Describe what you want to find, e.g. “how do I stop a model hallucinating”" : "Search questions, answers, topics, roles…"}
              aria-label="Search the question bank"
              className="h-11 w-full rounded-xl border border-input bg-background pl-10 pr-10 text-[15px] outline-none transition-colors placeholder:text-muted-foreground hover:border-ring/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
            />
            {text && (
              <button type="button" onClick={() => { setText(""); }} aria-label="Clear search" className="absolute right-2.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
                <X className="size-4" />
              </button>
            )}
          </div>
          <Segmented
            value={filters.semantic ? "semantic" : "keyword"}
            onChange={(v) => set({ mode: v === "semantic" ? "semantic" : null })}
            options={[{ value: "keyword", label: "Keyword", icon: Search }, { value: "semantic", label: "Semantic", icon: Sparkles }]}
            className="self-start md:self-auto [&_button]:h-9 [&_button]:px-3.5 [&_button]:text-[13px]"
          />
        </div>
        {note && (
          <p className={cn("mt-2.5 flex items-start gap-1.5 text-xs", note.tone === "warn" ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground")} data-testid="search-mode">
            {note.tone === "warn" ? <AlertCircle className="mt-px size-3.5 shrink-0" /> : <Info className="mt-px size-3.5 shrink-0" />}
            <span><b className="font-semibold">{note.label}.</b> {note.detail}</span>
          </p>
        )}
        {!filters.q && filters.semantic && (
          <p className="mt-2.5 flex items-start gap-1.5 text-xs text-muted-foreground">
            <Info className="mt-px size-3.5 shrink-0" /> Semantic mode finds questions by meaning, not just matching words. Type a query to try it.
          </p>
        )}
      </div>

      {!filters.q && <FrequentStrip companyId={filters.company} onOpen={openQuestion} />}

      <div className="grid gap-6 lg:grid-cols-[288px_minmax(0,1fr)]">
        {/* desktop filter rail */}
        <aside className="hidden lg:block" aria-label="Filters">
          <div className="surface sticky top-20 max-h-[calc(100dvh-6.5rem)] overflow-y-auto p-4">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold"><SlidersHorizontal className="size-4 text-muted-foreground" /> Filters</h2>
              {hasFilters && <button onClick={() => { setText(""); clearAll(); }} className="text-xs font-medium text-primary hover:underline">Clear all</button>}
            </div>
            <BankFiltersPanel filters={filters} set={set} topicFacets={facets.data?.facets.topic} difficultyFacets={data?.facets.difficulty} reviewer={reviewer} idPrefix="d" />
          </div>
        </aside>

        <div className="min-w-0">
          {/* toolbar */}
          <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <Button variant="outline" size="lg" className="lg:hidden" onClick={() => setMobileOpen(true)}>
              <SlidersHorizontal /> Filters{nonQueryFilters > 0 && <span className="ml-0.5 grid size-5 place-items-center rounded-full bg-primary text-[11px] text-primary-foreground">{nonQueryFilters}</span>}
            </Button>
            <div className="text-sm text-muted-foreground" aria-live="polite" data-testid="result-count">
              {data ? <><b className="font-semibold tabular-nums text-foreground">{data.total.toLocaleString()}</b> {data.total === 1 ? "question" : "questions"}</> : <Skeleton className="inline-block h-4 w-24 align-middle" />}
            </div>
            <div className="ml-auto flex items-center gap-2">
              <label htmlFor="sort" className="hidden text-xs text-muted-foreground sm:block">Sort by</label>
              <NativeSelect id="sort" aria-label="Sort by" value={filters.sort} onChange={(v) => set({ sort: v === "relevance" ? null : v })} options={sortOptions} className="w-52" />
            </div>
          </div>

          {chips.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-1.5">
              {chips.map((c) => <FilterChip key={c.key} label={c.label} onRemove={c.remove} />)}
              <button onClick={() => { setText(""); clearAll(); }} className="ml-1 text-xs font-medium text-primary hover:underline">Clear all</button>
            </div>
          )}

          {/* results */}
          {list.isError && !data ? (
            <ErrorState error={list.error} onRetry={() => list.refetch()} />
          ) : !data ? (
            <div className="space-y-3" aria-busy>
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="surface space-y-3 p-4">
                  <div className="flex gap-3"><Skeleton className="h-6 w-8" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-4/5" /><Skeleton className="h-4 w-2/5" /></div></div>
                  <div className="flex gap-2"><Skeleton className="h-5 w-20" /><Skeleton className="h-5 w-16" /><Skeleton className="h-5 w-24" /></div>
                </div>
              ))}
            </div>
          ) : data.items.length === 0 ? (
            <EmptyState
              icon={filters.bookmarked ? Library : SearchX}
              title={filters.bookmarked ? "No bookmarks match these filters" : "No questions match your search"}
              description={filters.q && !filters.semantic ? "Keyword search needs every word to appear in a question. Longer, natural-language queries work better with Semantic search." : hasFilters ? "Try removing a filter, or clear everything to browse the whole bank." : "No questions have been published yet."}
              action={
                hasFilters ? (
                  <div className="flex flex-wrap justify-center gap-2">
                    {filters.q && !filters.semantic && <Button onClick={() => set({ mode: "semantic" })}><Sparkles /> Try semantic search</Button>}
                    <Button variant={filters.q && !filters.semantic ? "outline" : "default"} onClick={() => { setText(""); clearAll(); }}>Reset search and filters</Button>
                  </div>
                ) : undefined
              }
            />
          ) : (
            <div className={cn("space-y-3 transition-opacity", list.isFetching && "opacity-60")}>
              {data.items.map((q) => (
                <QuestionCard
                  key={q.id}
                  q={q}
                  label={`R${q.round_number}·Q${q.number}`}
                  showContext
                  showReview={reviewer}
                  highlight={highlightTerms(filters.q)}
                  actions={
                    <>
                      <Button variant="outline" size="xs" onClick={() => openQuestion(q.id)}>View occurrences</Button>
                      {reviewer && <ReviewActions q={q} />}
                    </>
                  }
                />
              ))}
              <BankPagination page={data.page} pages={data.pages} total={data.total} pageSize={PAGE_SIZE} onPage={goPage} />
            </div>
          )}
        </div>
      </div>

      {/* mobile filters */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="gap-0 data-[side=left]:w-[88%] data-[side=left]:sm:max-w-sm">
          <SheetHeader className="border-b px-4 py-3.5 pr-12">
            <SheetTitle>Filters</SheetTitle>
            <SheetDescription>Changes apply instantly and are saved in the page URL.</SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {mobileOpen && <BankFiltersPanel filters={filters} set={set} topicFacets={facets.data?.facets.topic} difficultyFacets={data?.facets.difficulty} reviewer={reviewer} idPrefix="m" />}
          </div>
          <div className="flex gap-2 border-t p-3">
            <Button variant="outline" className="h-10 flex-1" disabled={!hasFilters} onClick={() => { setText(""); clearAll(); }}>Clear all</Button>
            <Button className="h-10 flex-[2]" onClick={() => setMobileOpen(false)}>Show {data ? data.total : ""} results</Button>
          </div>
        </SheetContent>
      </Sheet>

      <QuestionDetailSheet id={filters.id} reviewer={reviewer} highlight={highlightTerms(filters.q)} onOpen={openQuestion} onClose={() => set({ id: null })} />
    </Page>
  );
}

export default function QuestionsPage() {
  return (
    <Suspense fallback={<Page><Skeleton className="h-64 w-full rounded-2xl" /></Page>}>
      <QuestionBank />
    </Suspense>
  );
}
