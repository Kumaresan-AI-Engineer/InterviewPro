"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, del, get, patch, post, upload } from "@/lib/api";
import type { Difficulty, ExtractionJob, ExtractionResults, InterviewStatus, Overview, Question } from "@/lib/types";

export type SubmissionMethod = "link" | "paste" | "file";

export interface SubmissionMeta {
  company_id: string;
  job_role: string;
  interview_date: string;
  experience_level: string;
  rounds_count?: number;
  status: InterviewStatus;
}
export interface SubmissionPayload extends SubmissionMeta {
  method: SubmissionMethod;
  url?: string;
  text?: string;
  file?: File | null;
}
export interface SubmitResult { job_id: string; session_id: string; source_id: string; runner: string }
export type SubmissionListItem = ExtractionJob & { developer?: { id: string; name: string | null } };

export const isTerminal = (s?: string) => s === "completed" || s === "completed_empty" || s === "failed";

export const useSampleConversation = () => useMutation({ mutationFn: () => get<{ text: string }>("/submissions/sample-conversation") });

export const useMySubmissions = (limit = 50) =>
  useQuery({ queryKey: ["submissions", "mine", limit], queryFn: () => get<{ items: SubmissionListItem[] }>("/submissions", { mine: true, limit }) });

/** Usual roles interviewed for at a client (derived from already-published history). */
export const useCompanyRoles = (companyId: string | null) =>
  useQuery({
    queryKey: ["submit-roles", companyId],
    enabled: !!companyId,
    staleTime: 5 * 60_000,
    queryFn: async () => (await get<Overview>("/analytics/overview", { company_id: companyId })).by_role.map((r) => r.name).filter((n) => n && n !== "Unknown"),
  });

export function useSubmitInterview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: SubmissionPayload) => {
      if (p.method === "file" && p.file) {
        const f = new FormData();
        f.append("file", p.file);
        f.append("company_id", p.company_id);
        f.append("job_role", p.job_role);
        f.append("interview_date", p.interview_date);
        f.append("experience_level", p.experience_level);
        f.append("status", p.status);
        if (p.rounds_count) f.append("rounds_count", String(p.rounds_count));
        return upload<SubmitResult>("/submissions/upload", f);
      }
      const body = { ...p, rounds_count: p.rounds_count || undefined, file: undefined };
      return post<SubmitResult>("/submissions", body);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["submissions"] }),
  });
}

export const useJob = (id: string) =>
  useQuery({
    queryKey: ["job", id],
    queryFn: () => get<ExtractionJob>(`/submissions/jobs/${id}`),
    refetchInterval: (q) => (isTerminal(q.state.data?.status) ? false : 700),
    retry: (n, e) => !(e instanceof ApiError && e.status === 404) && n < 2,
  });

export const useJobResults = (id: string, enabled: boolean) =>
  useQuery({ queryKey: ["job-results", id], queryFn: () => get<ExtractionResults>(`/submissions/jobs/${id}/results`), enabled });

/** Everything that displays question/review state must refresh after a mutation. */
export function useRefreshJob(id: string) {
  const qc = useQueryClient();
  return async () => {
    await Promise.all(
      [["job-results", id], ["job", id], ["submissions"], ["questions"], ["dashboard"], ["companies"], ["company"], ["developers"], ["developer-history"], ["frequent"], ["overview"]].map((k) =>
        qc.invalidateQueries({ queryKey: k }),
      ),
    );
  };
}

export type ReviewAction = "approve" | "reject" | "publish" | "unpublish" | "needs_review";
export type QuestionEdit = { id: string } & Partial<Pick<Question, "question_text" | "original_answer" | "improved_answer" | "topic" | "round_number" | "is_coding">> & { difficulty?: Difficulty };

export function useReviewActions(jobId: string) {
  const refresh = useRefreshJob(jobId);
  const review = useMutation({
    mutationFn: ({ id, action, note }: { id: string; action: ReviewAction; note?: string }) => post(`/questions/${id}/review`, { action, note }),
    onSuccess: refresh,
  });
  const bulk = useMutation({
    mutationFn: ({ ids, action }: { ids: string[]; action: ReviewAction }) => post(`/questions/bulk-review`, { ids, action }),
    onSuccess: refresh,
  });
  const publish = useMutation({
    mutationFn: (question_ids?: string[]) => post<{ published: number }>(`/submissions/jobs/${jobId}/publish`, { question_ids }),
    onSuccess: refresh,
  });
  const edit = useMutation({
    mutationFn: ({ id, ...changes }: QuestionEdit) => patch(`/questions/${id}`, changes),
    onSuccess: refresh,
  });
  return { review, bulk, publish, edit };
}

export function useJobActions(jobId: string) {
  const qc = useQueryClient();
  const retry = useMutation({ mutationFn: () => post(`/submissions/jobs/${jobId}/retry`), onSuccess: () => qc.refetchQueries({ queryKey: ["job", jobId] }) });
  const replaceSource = useMutation({
    mutationFn: (text: string) => post(`/submissions/jobs/${jobId}/replace-source`, { text }),
    onSuccess: () => qc.refetchQueries({ queryKey: ["job", jobId] }),
  });
  const discard = useMutation({
    mutationFn: () => del(`/submissions/jobs/${jobId}`),
    onSuccess: async () => {
      qc.removeQueries({ queryKey: ["job", jobId] });
      qc.removeQueries({ queryKey: ["job-results", jobId] });
      await Promise.all([["submissions"], ["dashboard"], ["companies"], ["questions"]].map((k) => qc.invalidateQueries({ queryKey: k })));
    },
  });
  return { retry, replaceSource, discard };
}
