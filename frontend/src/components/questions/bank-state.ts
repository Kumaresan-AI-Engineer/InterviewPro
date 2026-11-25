"use client";

import { useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export const TOPICS = [
  "Python", "FastAPI", "Django", "Machine Learning", "Deep Learning", "LangChain", "LangGraph", "RAG", "LLM", "Generative AI", "SQL", "MongoDB",
  "System Design", "Data Structures and Algorithms", "DevOps", "Cloud Computing", "Behavioral",
];
export const DIFFICULTIES = ["Easy", "Medium", "Hard"] as const;
export const SORTS = [
  { value: "relevance", label: "Relevance" },
  { value: "frequent", label: "Most frequently asked" },
  { value: "recent", label: "Most recent" },
  { value: "difficulty", label: "Hardest first" },
];
export const STATUSES = [
  { value: "published", label: "Published" },
  { value: "pending", label: "Pending review" },
  { value: "needs_review", label: "Needs review" },
  { value: "approved", label: "Approved (unpublished)" },
  { value: "rejected", label: "Rejected" },
  { value: "all", label: "All statuses" },
];

export interface BankFilters {
  q: string;
  semantic: boolean;
  company: string;
  topics: string[];
  difficulties: string[];
  round: string;
  jobRole: string;
  developer: string;
  coding: boolean;
  bookmarked: boolean;
  sort: string;
  status: string;
  kind: string;
  page: number;
  id: string | null;
}

const csv = (s: string | null) => (s ? s.split(",").filter(Boolean) : []);

/** All Question Bank state lives in the URL so any view is shareable. */
export function useBankFilters() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const spKey = sp.toString();

  const filters: BankFilters = useMemo(() => {
    const p = new URLSearchParams(spKey);
    return {
      q: p.get("q") ?? "",
      semantic: p.get("mode") === "semantic",
      company: p.get("company") ?? "",
      topics: csv(p.get("topic")),
      difficulties: csv(p.get("difficulty")),
      round: p.get("round") ?? "",
      jobRole: p.get("job_role") ?? "",
      developer: p.get("developer") ?? "",
      coding: p.get("coding") === "1",
      bookmarked: p.get("bookmarked") === "1",
      sort: p.get("sort") ?? "relevance",
      status: p.get("status") ?? "published",
      kind: p.get("kind") ?? "",
      page: Math.max(1, Number(p.get("page")) || 1),
      id: p.get("id"),
    };
  }, [spKey]);

  /** Patch URL params. `null`/""/false removes a key. Any change except `page`/`id` resets to page 1. */
  const set = useCallback(
    (patch: Record<string, string | string[] | boolean | number | null | undefined>) => {
      const p = new URLSearchParams(window.location.search);
      for (const [k, v] of Object.entries(patch)) {
        const empty = v === null || v === undefined || v === "" || v === false || (Array.isArray(v) && !v.length);
        if (empty) p.delete(k);
        else p.set(k, Array.isArray(v) ? v.join(",") : v === true ? "1" : String(v));
      }
      if (!("page" in patch) && Object.keys(patch).some((k) => k !== "id")) p.delete("page");
      const s = p.toString();
      router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
    },
    [router, pathname],
  );

  const clearAll = useCallback(() => {
    const id = new URLSearchParams(window.location.search).get("id");
    router.replace(id ? `${pathname}?id=${id}` : pathname, { scroll: false });
  }, [router, pathname]);

  return { filters, set, clearAll };
}

/** API params for the list endpoint. */
export function toApiParams(f: BankFilters, opts: { omitTopic?: boolean; page?: number; pageSize?: number } = {}) {
  return {
    q: f.q || undefined,
    semantic: f.q && f.semantic ? true : undefined,
    company_id: f.company || undefined,
    topic: opts.omitTopic ? undefined : f.topics.join(",") || undefined,
    difficulty: f.difficulties.join(",") || undefined,
    round: f.round || undefined,
    job_role: f.jobRole || undefined,
    developer_id: f.developer || undefined,
    is_coding: f.coding ? true : undefined,
    bookmarked: f.bookmarked ? true : undefined,
    sort: f.sort,
    status: f.status !== "published" ? f.status : undefined,
    kind: f.kind || undefined,
    page: opts.page ?? f.page,
    page_size: opts.pageSize ?? 20,
  };
}
