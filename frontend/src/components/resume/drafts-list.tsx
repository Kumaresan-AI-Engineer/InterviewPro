"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { FileText, GitCompare, Loader2, Sparkles, Zap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { downloadVersion } from "@/lib/resume-api";
import { listDrafts, type Draft } from "@/lib/resume-drafts-api";
import { DiffDialog } from "./diff-view";
import { CARD } from "./search-cards";

const initials = (n: string) => n.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** The "Instant Drafts" tab: every instant draft you generated, with downloads and the Git-style comparison. */
export function DraftsList() {
  const router = useRouter();
  const q = useQuery({ queryKey: ["drafts"], queryFn: listDrafts });
  const [diff, setDiff] = useState<Draft | null>(null);
  const dl = (d: Draft, f: "pdf" | "docx") => downloadVersion(d.resume_id, d.id, f).catch((e) => toast.error(e instanceof ApiError ? e.message : "Download failed"));

  if (q.isLoading)
    return (
      <p className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Loading drafts…
      </p>
    );
  const items = q.data?.items ?? [];
  if (!items.length)
    return (
      <div className={`${CARD} grid place-items-center gap-2 p-10 text-center`}>
        <span className="grid size-12 place-items-center rounded-full bg-violet-100 text-violet-600">
          <Zap className="size-6" />
        </span>
        <p className="font-semibold">No instant drafts yet</p>
        <p className="max-w-md text-sm text-muted-foreground">Run a search with a job description and click <b>Instant</b> on a result. The draft is downloaded and listed here.</p>
      </div>
    );
  return (
    <div className="space-y-3">
      {items.map((d) => (
        <div key={d.id} className={`${CARD} flex flex-wrap items-center gap-3 p-4`}>
          <div className="grid size-10 place-items-center rounded-full bg-violet-100 text-sm font-semibold text-violet-700 dark:bg-violet-500/20 dark:text-violet-200">{initials(d.candidate_name)}</div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{d.candidate_name}</p>
            <p className="truncate text-xs text-muted-foreground">
              {d.jd_title ? `for ${d.jd_title}` : "Instant draft"} · {d.template ?? "default template"} · {when(d.created_at)}
            </p>
            {d.added_keywords.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {d.added_keywords.slice(0, 6).map((k) => (
                  <span key={k} className="rounded-md bg-violet-100 px-1.5 py-0.5 text-[11px] text-violet-700 dark:bg-violet-500/20 dark:text-violet-200">
                    {k}
                  </span>
                ))}
                {d.added_keywords.length > 6 && <span className="text-[11px] text-muted-foreground">+{d.added_keywords.length - 6} more</span>}
              </div>
            )}
          </div>
          <Button size="sm" variant="outline" onClick={() => setDiff(d)}>
            <GitCompare /> View changes
          </Button>
          {(["pdf", "docx"] as const).map((f) => (
            <Button key={f} size="sm" variant="outline" onClick={() => dl(d, f)}>
              <FileText /> {f.toUpperCase()}
            </Button>
          ))}
          {d.jd_id && (
            <Button size="sm" onClick={() => router.push(`/enhance-resume?resume=${d.resume_id}&jd=${d.jd_id}`)}>
              <Sparkles /> Update
            </Button>
          )}
        </div>
      ))}
      <DiffDialog resumeId={diff?.resume_id ?? ""} versionId={diff?.id ?? null} open={!!diff} onOpenChange={(o) => !o && setDiff(null)} />
    </div>
  );
}
