"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { ApiError } from "@/lib/api";
import { getDiff, type DiffBlock, type DiffResult, type DiffRow, type DiffToken } from "@/lib/resume-diff-api";

const REMOVED = "bg-rose-500/10 text-rose-950 dark:text-rose-100";
const ADDED = "bg-emerald-500/10 text-emerald-950 dark:text-emerald-100";

function Tokens({ tokens, side }: { tokens: DiffToken[]; side: "old" | "new" }) {
  return (
    <>
      {tokens.map((t, i) =>
        t.op === "eq" ? (
          <span key={i}>{t.t}</span>
        ) : (
          <span key={i} className={cn("rounded-[3px] px-0.5", side === "old" ? "bg-rose-500/35 line-through decoration-rose-700/50" : "bg-emerald-500/35")}>
            {t.t}
          </span>
        ),
      )}
    </>
  );
}

function Gutter({ ch, tone }: { ch: string; tone?: "r" | "g" }) {
  return (
    <span aria-hidden className={cn("w-5 shrink-0 select-none text-center font-mono", tone === "r" && "text-rose-600", tone === "g" && "text-emerald-600", !tone && "text-muted-foreground/40")}>
      {ch}
    </span>
  );
}

/** Unified view, like `git diff`: removed lines red with "-", added lines green with "+", re-worded lines show the old line then the new one with the changed words highlighted. */
function Unified({ row }: { row: DiffRow }) {
  if (row.kind === "same")
    return (
      <div className="flex gap-1 px-2 py-0.5">
        <Gutter ch=" " />
        <span>{row.text}</span>
      </div>
    );
  if (row.kind === "removed")
    return (
      <div className={cn("flex gap-1 px-2 py-0.5", REMOVED)}>
        <Gutter ch="-" tone="r" />
        <span className="line-through decoration-rose-700/40">{row.text}</span>
      </div>
    );
  if (row.kind === "added")
    return (
      <div className={cn("flex gap-1 px-2 py-0.5", ADDED)}>
        <Gutter ch="+" tone="g" />
        <span>{row.text}</span>
      </div>
    );
  return (
    <>
      <div className={cn("flex gap-1 px-2 py-0.5", REMOVED)}>
        <Gutter ch="-" tone="r" />
        <span>
          <Tokens tokens={row.old} side="old" />
        </span>
      </div>
      <div className={cn("flex gap-1 px-2 py-0.5", ADDED)}>
        <Gutter ch="+" tone="g" />
        <span>
          <Tokens tokens={row.new} side="new" />
        </span>
      </div>
    </>
  );
}

function Split({ row }: { row: DiffRow }) {
  const cell = "min-w-0 px-2 py-0.5 break-words";
  if (row.kind === "same")
    return (
      <>
        <div className={cell}>{row.text}</div>
        <div className={cell}>{row.text}</div>
      </>
    );
  if (row.kind === "removed")
    return (
      <>
        <div className={cn(cell, REMOVED)}>{row.text}</div>
        <div className={cell} />
      </>
    );
  if (row.kind === "added")
    return (
      <>
        <div className={cell} />
        <div className={cn(cell, ADDED)}>{row.text}</div>
      </>
    );
  return (
    <>
      <div className={cn(cell, REMOVED)}>
        <Tokens tokens={row.old} side="old" />
      </div>
      <div className={cn(cell, ADDED)}>
        <Tokens tokens={row.new} side="new" />
      </div>
    </>
  );
}

type Item = DiffRow | { gap: number };

/** Hide runs of unchanged lines (git's "context") unless "Show unchanged" is on; one line of context is kept around every change. */
function visibleRows(rows: DiffRow[], showAll: boolean): Item[] {
  if (showAll) return rows;
  const changed = rows.map((r) => r.kind !== "same");
  const out: Item[] = [];
  let hidden = 0;
  rows.forEach((r, i) => {
    if (changed[i] || changed[i - 1] || changed[i + 1]) {
      if (hidden) out.push({ gap: hidden });
      hidden = 0;
      out.push(r);
    } else hidden++;
  });
  if (hidden) out.push({ gap: hidden });
  return out;
}

const STATUS: Record<DiffBlock["status"], { label: string; cls: string }> = {
  unchanged: { label: "unchanged", cls: "bg-muted text-muted-foreground" },
  modified: { label: "modified", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-400" },
  new: { label: "new", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" },
  removed: { label: "removed", cls: "bg-rose-500/15 text-rose-700 dark:text-rose-400" },
};

export function DiffView({ data }: { data: DiffResult }) {
  const [split, setSplit] = useState(false);
  const [all, setAll] = useState(false);
  const s = data.stats;
  return (
    <div className="space-y-3 text-[13px] leading-relaxed">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">+{s.added} added</span>
        <span className="rounded-md bg-rose-500/15 px-2 py-0.5 text-xs font-medium text-rose-700 dark:text-rose-400">−{s.removed} removed</span>
        <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-400">~{s.changed} re-worded</span>
        <span className="text-xs text-muted-foreground">{s.same} unchanged</span>
        <div className="ml-auto flex gap-1">
          <Button size="xs" variant={split ? "outline" : "default"} onClick={() => setSplit(false)}>
            Unified
          </Button>
          <Button size="xs" variant={split ? "default" : "outline"} onClick={() => setSplit(true)}>
            Side by side
          </Button>
          <Button size="xs" variant={all ? "default" : "outline"} onClick={() => setAll((a) => !a)}>
            {all ? "Hide unchanged" : "Show unchanged"}
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        <span className="rounded bg-rose-500/20 px-1">red</span> = in <b>{data.base.label}</b> ({data.base.filename}) but not in the generated version ·{" "}
        <span className="rounded bg-emerald-500/20 px-1">green</span> = new in <b>{data.version.label ?? data.version.kind}</b>. Highlighted words inside a line show what was re-worded.
      </p>
      {data.blocks.map((b) => {
        const rows = visibleRows(b.rows, all);
        return (
          <section key={b.key} className="overflow-hidden rounded-lg border">
            <header className="flex items-center gap-2 border-b bg-muted/40 px-3 py-1.5">
              <span className="font-semibold">{b.label}</span>
              {b.title && <span className="truncate text-muted-foreground">{b.title}</span>}
              <span className={cn("ml-auto rounded px-1.5 py-0.5 text-[11px]", STATUS[b.status].cls)}>{STATUS[b.status].label}</span>
            </header>
            {rows.length === 0 ? (
              <p className="px-3 py-2 text-xs text-muted-foreground">No changes.</p>
            ) : (
              <div className={cn(split && "grid grid-cols-2 divide-x")}>
                {rows.map((r, i) =>
                  "gap" in r ? (
                    <div key={i} className={cn("bg-muted/30 px-3 py-0.5 text-center text-[11px] text-muted-foreground", split && "col-span-2")}>
                      ⋯ {r.gap} unchanged line{r.gap > 1 ? "s" : ""}
                    </div>
                  ) : split ? (
                    <Split key={i} row={r} />
                  ) : (
                    <Unified key={i} row={r} />
                  ),
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

/** Loads and shows the comparison of the uploaded resume vs one generated version. */
export function DiffPanel({ resumeId, versionId }: { resumeId: string; versionId: string }) {
  const q = useQuery({ queryKey: ["diff", resumeId, versionId], queryFn: () => getDiff(resumeId, versionId) });
  if (q.isLoading)
    return (
      <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Comparing…
      </p>
    );
  if (q.error) return <p className="py-4 text-sm text-destructive">{q.error instanceof ApiError ? q.error.message : "Could not load the comparison."}</p>;
  return <DiffView data={q.data!} />;
}

export function DiffDialog({ resumeId, versionId, open, onOpenChange }: { resumeId: string; versionId: string | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Uploaded vs generated — what changed</DialogTitle>
        </DialogHeader>
        {versionId && <DiffPanel resumeId={resumeId} versionId={versionId} />}
      </DialogContent>
    </Dialog>
  );
}
