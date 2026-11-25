"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError, del, post } from "@/lib/api";

/** Optimistic-free bookmark toggle: calls the API, then refreshes anything that displays bookmark state. */
export function useBookmark() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, next }: { id: string; next: boolean }) => (next ? post(`/bookmarks`, { question_id: id }) : del(`/bookmarks/${id}`)),
    onSuccess: (_d, v) => {
      toast.success(v.next ? "Saved to your bookmarks" : "Removed from bookmarks");
      for (const k of ["questions", "bookmarks", "developer-history", "question", "preparation-progress", "prep-guide", "frequent"]) qc.invalidateQueries({ queryKey: [k] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Could not update bookmark"),
  });
}

export function errMsg(e: unknown, fallback = "Something went wrong") {
  return e instanceof ApiError ? e.message : e instanceof Error ? e.message : fallback;
}
