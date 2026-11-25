"use client";

import { Check, EyeOff, Globe2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Question } from "@/lib/types";
import { useReviewQuestion, type ReviewAction } from "@/lib/queries-bank";

const ACTIONS: Record<string, { action: ReviewAction; label: string; icon: React.ElementType; variant: "default" | "outline" | "ghost" }[]> = {
  pending: [{ action: "publish", label: "Publish", icon: Globe2, variant: "default" }, { action: "approve", label: "Approve", icon: Check, variant: "outline" }, { action: "reject", label: "Reject", icon: X, variant: "ghost" }],
  needs_review: [{ action: "publish", label: "Publish", icon: Globe2, variant: "default" }, { action: "approve", label: "Approve", icon: Check, variant: "outline" }, { action: "reject", label: "Reject", icon: X, variant: "ghost" }],
  approved: [{ action: "publish", label: "Publish", icon: Globe2, variant: "default" }, { action: "reject", label: "Reject", icon: X, variant: "ghost" }],
  published: [{ action: "unpublish", label: "Unpublish", icon: EyeOff, variant: "outline" }, { action: "reject", label: "Reject", icon: X, variant: "ghost" }],
  rejected: [{ action: "approve", label: "Restore as approved", icon: Check, variant: "outline" }],
};

/** Reviewer/admin quick actions for one question (renders into QuestionCard's `actions` slot). */
export function ReviewActions({ q }: { q: Pick<Question, "id" | "review_status" | "kind"> }) {
  const review = useReviewQuestion();
  const list = (ACTIONS[q.review_status] ?? []).filter((a) => !(a.action === "publish" && q.kind === "practice"));
  return (
    <>
      {list.map((a) => (
        <Button key={a.action} size="xs" variant={a.variant} disabled={review.isPending} onClick={() => review.mutate({ id: q.id, action: a.action })}>
          <a.icon /> {a.label}
        </Button>
      ))}
    </>
  );
}
