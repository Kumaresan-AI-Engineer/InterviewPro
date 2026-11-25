"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { del, get, post, put } from "@/lib/api";
import { errMsg } from "@/lib/mutations";
import type { MockInterview, PrepGuide, PrepProgress, PrepQuestion, Question } from "@/lib/types";

/* ------------------------------------------------------------------ preparation */

export const usePrepGuide = (companyId: string, role: string) =>
  useQuery({
    queryKey: ["prep-guide", companyId, role],
    queryFn: () => post<PrepGuide>("/preparation/guide", { company_id: companyId, job_role: role.trim() || null }),
    enabled: !!companyId,
    placeholderData: keepPreviousData,
  });

export const usePrepProgress = (companyId?: string) =>
  useQuery({
    queryKey: ["preparation-progress", companyId ?? "all"],
    queryFn: () => get<PrepProgress>("/preparation/progress", { company_id: companyId }),
    placeholderData: keepPreviousData,
  });

export const usePrepNotes = () =>
  useQuery({ queryKey: ["prep-notes"], queryFn: () => get<{ items: { question_id: string; note: string; topic?: string | null }[] }>("/preparation/notes") });

export const useBookmarkList = () => useQuery({ queryKey: ["bookmarks"], queryFn: () => get<{ items: Question[] }>("/bookmarks") });

interface ProgressVars { question_id: string; topic: string; completed?: boolean; note?: string; company_id?: string }

const LISTS = ["frequent_questions", "coding_problems", "system_design"] as const;

function patchGuide(g: PrepGuide | undefined, v: ProgressVars): PrepGuide | undefined {
  if (!g || g.empty) return g;
  let delta = 0;
  let seen = false;
  const next: PrepGuide = { ...g };
  for (const k of LISTS) {
    const list = g[k];
    if (!list) continue;
    next[k] = list.map((it: PrepQuestion) => {
      if (it.question_id !== v.question_id) return it;
      if (v.completed !== undefined && !seen && it.completed !== v.completed) delta = v.completed ? 1 : -1;
      seen = true;
      return { ...it, ...(v.completed !== undefined ? { completed: v.completed } : {}), ...(v.note !== undefined ? { note: v.note || null } : {}) };
    });
  }
  if (delta && g.progress) {
    const completed = Math.max(0, Math.min(g.progress.total, g.progress.completed + delta));
    next.progress = { ...g.progress, completed, percent: g.progress.total ? Math.round((100 * completed) / g.progress.total) : 0 };
  }
  return next;
}

function patchProgress(p: PrepProgress | undefined, v: ProgressVars, wasCompleted: boolean | undefined): PrepProgress | undefined {
  if (!p) return p;
  const next: PrepProgress = { ...p, items: [...p.items] };
  const idx = next.items.findIndex((i) => i.question_id === v.question_id);
  const prev = idx >= 0 ? next.items[idx] : undefined;
  const merged = { question_id: v.question_id, completed: v.completed ?? prev?.completed ?? false, note: v.note !== undefined ? v.note || null : (prev?.note ?? null) };
  if (idx >= 0) next.items[idx] = merged;
  else next.items.push(merged);
  if (v.completed !== undefined && wasCompleted !== undefined && wasCompleted !== v.completed) {
    const d = v.completed ? 1 : -1;
    next.topics = p.topics.map((t) => {
      if (t.topic !== v.topic) return t;
      const completed = Math.max(0, Math.min(t.total, t.completed + d));
      return { ...t, completed, percent: t.total ? Math.round((100 * completed) / t.total) : 0 };
    });
    const completed = Math.max(0, p.summary.completed + d);
    next.summary = { ...p.summary, completed, percent: p.summary.total ? Math.round((100 * completed) / p.summary.total) : 0 };
  }
  return next;
}

/** Optimistic completed / note updates: guide lists, ring and tracker update instantly, then reconcile with the server. */
export function useUpdateProgress() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ question_id, completed, note, company_id }: ProgressVars) => put(`/preparation/progress/${question_id}`, { completed, note, company_id }),
    onMutate: async (v) => {
      await Promise.all([qc.cancelQueries({ queryKey: ["prep-guide"] }), qc.cancelQueries({ queryKey: ["preparation-progress"] })]);
      const snapshots = [...qc.getQueriesData({ queryKey: ["prep-guide"] }), ...qc.getQueriesData({ queryKey: ["preparation-progress"] })];
      let was: boolean | undefined;
      for (const [, g] of qc.getQueriesData<PrepGuide>({ queryKey: ["prep-guide"] })) {
        for (const k of LISTS) {
          const hit = g?.[k]?.find((i) => i.question_id === v.question_id);
          if (hit && was === undefined) was = hit.completed;
        }
      }
      if (was === undefined) was = qc.getQueriesData<PrepProgress>({ queryKey: ["preparation-progress"] }).map(([, p]) => p?.items.find((i) => i.question_id === v.question_id)?.completed).find((x) => x !== undefined) ?? false;
      qc.setQueriesData<PrepGuide>({ queryKey: ["prep-guide"] }, (g) => patchGuide(g, v));
      qc.setQueriesData<PrepProgress>({ queryKey: ["preparation-progress"] }, (p) => patchProgress(p, v, was));
      return { snapshots };
    },
    onSuccess: (_d, v) => {
      if (v.completed !== undefined) toast.success(v.completed ? "Marked as prepared" : "Marked as not prepared");
      else toast.success(v.note ? "Note saved" : "Note removed");
    },
    onError: (e, _v, ctx) => {
      ctx?.snapshots.forEach(([key, data]) => qc.setQueryData(key, data));
      toast.error(errMsg(e, "Could not save your progress"));
    },
    onSettled: (_d, _e, v) => {
      qc.invalidateQueries({ queryKey: ["preparation-progress"] });
      qc.invalidateQueries({ queryKey: ["prep-guide"] });
      if (v.note !== undefined) qc.invalidateQueries({ queryKey: ["prep-notes"] });
    },
  });
}

/* ------------------------------------------------------------------ mock interviews */

export type MockSummary = Omit<MockInterview, "questions" | "answers" | "evaluation"> & { overall?: number };

export const useMocks = () => useQuery({ queryKey: ["mocks"], queryFn: () => get<{ items: MockSummary[] }>("/mock-interviews") });
export const useMock = (id: string) => useQuery({ queryKey: ["mock", id], queryFn: () => get<MockInterview>(`/mock-interviews/${id}`), enabled: !!id, refetchOnWindowFocus: false });

export interface MockSetup { company_id: string; job_role: string; difficulty: string; round_type: string | null; question_count: number }
export const useCreateMock = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: MockSetup) => post<MockInterview>("/mock-interviews", body),
    onSuccess: (m) => {
      qc.setQueryData(["mock", m.id], m);
      qc.invalidateQueries({ queryKey: ["mocks"] });
    },
  });
};

export const useSaveAnswer = (id: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ index, answer }: { index: number; answer: string }) => put<{ saved: boolean; answered: number; total: number }>(`/mock-interviews/${id}/answer`, { index, answer }),
    onSuccess: (_r, v) => {
      qc.setQueryData<MockInterview>(["mock", id], (m) => {
        if (!m) return m;
        const answers = [...(m.answers ?? []).filter((a) => a.index !== v.index), { index: v.index, answer: v.answer.trim() }].sort((a, b) => a.index - b.index);
        return { ...m, answers, answered: answers.length };
      });
    },
  });
};

export const useCompleteMock = (id: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => post<MockInterview>(`/mock-interviews/${id}/complete`),
    onSuccess: (m) => {
      qc.setQueryData(["mock", id], m);
      qc.invalidateQueries({ queryKey: ["mocks"] });
      qc.invalidateQueries({ queryKey: ["preparation-progress"] });
    },
  });
};

export const useDeleteMock = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/mock-interviews/${id}`),
    onSuccess: () => {
      toast.success("Mock interview deleted");
      qc.invalidateQueries({ queryKey: ["mocks"] });
    },
    onError: (e) => toast.error(errMsg(e, "Could not delete the mock interview")),
  });
};
