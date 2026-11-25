"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { get, patch, post } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { errMsg } from "@/lib/mutations";
import type { Member, Role, User } from "@/lib/types";

export type ReviewAction = "approve" | "reject" | "publish" | "unpublish" | "needs_review";

const ACTION_DONE: Record<ReviewAction, string> = {
  approve: "Question approved",
  reject: "Question rejected",
  publish: "Question published to the question bank",
  unpublish: "Question unpublished (moved back to approved)",
  needs_review: "Question flagged for review",
};

/** Reviewer/admin quick action on one question. Refreshes every list that shows review state. */
export function useReviewQuestion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action, note }: { id: string; action: ReviewAction; note?: string }) =>
      post<{ id: string; review_status: string }>(`/questions/${id}/review`, { action, note }),
    onSuccess: (_d, v) => {
      toast.success(ACTION_DONE[v.action]);
      for (const k of ["questions", "question", "frequent", "overview", "dashboard", "extraction-results"]) qc.invalidateQueries({ queryKey: [k] });
    },
    onError: (e) => toast.error(errMsg(e, "Could not update the question")),
  });
}

/** Admin-only member list. */
export const useMembers = (enabled: boolean) =>
  useQuery({ queryKey: ["members"], enabled, queryFn: async () => (await get<{ items: Member[] }>("/users")).items });

export function useUpdateMember() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; role?: Role; is_active?: boolean }) => patch<Member>(`/users/${id}`, body),
    // optimistic UX: reflect immediately, roll back on error
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: ["members"] });
      const prev = qc.getQueryData<Member[]>(["members"]);
      qc.setQueryData<Member[]>(["members"], (old) => old?.map((m) => (m.id === v.id ? { ...m, ...(v.role ? { role: v.role } : {}), ...(v.is_active !== undefined ? { is_active: v.is_active } : {}) } : m)));
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["members"], ctx.prev);
      toast.error(errMsg(e, "Could not update member"));
    },
    onSuccess: (m, v) => {
      toast.success(v.role ? `${m.name} is now ${v.role === "admin" ? "an admin" : v.role === "reviewer" ? "a reviewer" : "an employee"}` : m.is_active ? `${m.name} reactivated` : `${m.name} deactivated`);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["members"] }),
  });
}

export function useUpdateProfile() {
  return useMutation({
    mutationFn: (body: { name?: string; designation?: string }) => patch<User>("/users/me", body),
    onSuccess: (u) => {
      const cur = useAuth.getState().user;
      useAuth.getState().setUser({ ...(cur ?? u), ...u });
      toast.success("Profile updated");
    },
    onError: (e) => toast.error(errMsg(e, "Could not save your profile")),
  });
}
