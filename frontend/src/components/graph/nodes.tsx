"use client";

import Link from "next/link";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { ArrowUpRight, ChevronRight, MessageSquareText, Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { CompanyLogo, DevAvatar } from "@/components/common/identity";
import { formatDate } from "@/lib/format";
import type { InterviewStatus } from "@/lib/types";
import { KIND_COLOR, useGraphUi } from "./graph-context";
import { SIZE, type GNodeData } from "./layout";

type D<K extends GNodeData["kind"]> = Extract<GNodeData, { kind: K }>;
export type CompanyNodeT = Node<D<"company">, "company">;
export type DevNodeT = Node<D<"dev">, "dev">;
export type AttemptNodeT = Node<D<"attempt">, "attempt">;
export type RoundNodeT = Node<D<"round">, "round">;
export type LeafNodeT = Node<D<"leaf">, "leaf">;

/** Floating edges attach to the node centre; handles only need to exist so React Flow registers them. */
function Anchors() {
  const style = { left: "50%", top: "50%", opacity: 0, pointerEvents: "none" as const, width: 1, height: 1, minWidth: 0, minHeight: 0 };
  return (
    <>
      <Handle type="target" position={Position.Top} style={style} isConnectable={false} />
      <Handle type="source" position={Position.Bottom} style={style} isConnectable={false} />
    </>
  );
}

const STATUS_DOT: Record<InterviewStatus, string> = {
  selected: "bg-emerald-500",
  rejected: "bg-rose-500",
  in_progress: "bg-sky-500",
  pending: "bg-amber-500",
  offer_declined: "bg-slate-400",
};
const STATUS_LABEL: Record<InterviewStatus, string> = {
  selected: "Selected", rejected: "Not selected", in_progress: "In progress", pending: "Awaiting result", offer_declined: "Offer declined",
};

export function CompanyNode({ data }: NodeProps<CompanyNodeT>) {
  const c = data.company;
  const s = SIZE.company;
  const color = c.color || "#4f46e5";
  return (
    <div style={{ width: s.w, height: s.h }} className="relative">
      <div aria-hidden className="absolute -inset-4 -z-10 rounded-[28px] opacity-30 blur-2xl dark:opacity-40" style={{ background: `radial-gradient(closest-side, ${color}, transparent)` }} />
      <div
        className="flex h-full flex-col justify-between rounded-2xl border bg-card p-3.5 shadow-pop"
        style={{ borderColor: `color-mix(in oklch, ${color} 45%, var(--border))`, boxShadow: `0 0 0 4px color-mix(in oklch, ${color} 10%, transparent), var(--shadow-pop)` }}
      >
        <div className="flex items-center gap-3">
          <CompanyLogo name={c.name} color={color} size={44} />
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold leading-tight">{c.name}</p>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">{c.industry}</p>
          </div>
        </div>
        <dl className="grid grid-cols-3 divide-x rounded-lg bg-muted/60 py-1.5 text-center">
          {[
            ["Developers", c.stats.developers],
            ["Attempts", c.stats.attempts],
            ["Questions", c.stats.questions],
          ].map(([k, v]) => (
            <div key={k as string} className="px-1">
              <dd className="text-sm font-semibold tabular-nums leading-4">{v}</dd>
              <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">{k}</dt>
            </div>
          ))}
        </dl>
      </div>
      <Anchors />
    </div>
  );
}

export function DevNode({ data }: NodeProps<DevNodeT>) {
  const ui = useGraphUi();
  const { gd, expanded, hasChildren } = data;
  const dev = gd.developer;
  const s = SIZE.dev;
  const hovered = ui.hoverDev === dev.id;
  return (
    <div style={{ width: s.w, height: s.h }} className="relative">
      <button
        type="button"
        data-dev={dev.id}
        aria-expanded={hasChildren ? expanded : undefined}
        aria-label={`${dev.name}, ${gd.attempts.length} interview attempt${gd.attempts.length === 1 ? "" : "s"}. ${hasChildren ? (expanded ? "Collapse" : "Expand") : ""}`}
        onClick={() => hasChildren && ui.toggle(dev.id)}
        onDoubleClick={() => ui.openProfile(dev.id)}
        onPointerEnter={() => ui.hoverIn(dev.id, "mouse")}
        onPointerLeave={() => ui.hoverOut()}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && ui.hoverIn(dev.id, "focus")}
        onBlur={() => ui.hoverOut()}
        onKeyDown={(e) => {
          if (e.key === "Escape") ui.closeHover();
          if (e.key === "Tab" && !e.shiftKey && ui.focusCard()) e.preventDefault();
        }}
        className={cn(
          "nodrag nopan flex h-full w-full items-center gap-2.5 rounded-xl border bg-card px-3 text-left shadow-card outline-none transition-[border-color,box-shadow,background-color] duration-200",
          "focus-visible:ring-3 focus-visible:ring-ring/50",
          expanded && "border-primary/45 bg-accent/40",
          hovered && "border-primary/70 shadow-lift ring-3 ring-primary/15",
          !hasChildren && "cursor-default",
          hasChildren && "cursor-pointer",
        )}
      >
        <DevAvatar name={dev.name} color={dev.avatar_color} size={40} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold leading-4">{dev.name}</span>
          <span className="block truncate text-[11px] leading-4 text-muted-foreground">{gd.latest_role ?? dev.designation ?? "Developer"}</span>
          <span className="mt-0.5 block truncate text-[10.5px] leading-4 tabular-nums text-muted-foreground/90">
            {gd.attempts.length} attempt{gd.attempts.length === 1 ? "" : "s"} · {gd.total_rounds} rounds · {gd.total_questions} Q
          </span>
        </span>
      </button>
      {hasChildren && (
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute -right-2 -top-2 grid size-5 place-items-center rounded-full border bg-card shadow-card transition-colors",
            expanded ? "border-primary/50 bg-primary text-primary-foreground" : "text-muted-foreground",
          )}
        >
          {expanded ? <Minus className="size-3" /> : <Plus className="size-3" />}
        </span>
      )}
      <Anchors />
    </div>
  );
}

const leafBase =
  "nodrag nopan group flex h-full w-full items-center rounded-lg border bg-card text-left shadow-card outline-none transition-[border-color,box-shadow] duration-200 hover:border-primary/50 hover:shadow-lift focus-visible:ring-3 focus-visible:ring-ring/50";

export function AttemptNode({ data }: NodeProps<AttemptNodeT>) {
  const { attempt: a, href } = data;
  const s = SIZE.attempt;
  return (
    <div style={{ width: s.w, height: s.h }} className="relative">
      <Link href={href} aria-label={`Open attempt ${a.attempt_number}, ${a.job_role}, ${formatDate(a.interview_date)}`} className={cn(leafBase, "gap-2 px-2.5")} style={{ borderLeft: `3px solid ${KIND_COLOR.attempt}` }}>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-xs font-semibold leading-4">
            Attempt {a.attempt_number}
            <span className={cn("size-1.5 rounded-full", STATUS_DOT[a.status] ?? "bg-slate-400")} title={STATUS_LABEL[a.status]} />
            <span className="ml-auto text-[10.5px] font-normal tabular-nums text-muted-foreground">{formatDate(a.interview_date, { day: "numeric", month: "short", year: "2-digit" })}</span>
          </span>
          <span className="mt-0.5 block truncate text-[11px] leading-4 text-muted-foreground">{a.job_role}</span>
        </span>
        <ChevronRight className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
      </Link>
      <Anchors />
    </div>
  );
}

export function RoundNode({ data }: NodeProps<RoundNodeT>) {
  const { round: r, href } = data;
  const s = SIZE.round;
  return (
    <div style={{ width: s.w, height: s.h }} className="relative">
      <Link href={href} aria-label={`Open round ${r.round_number}: ${r.name}`} className={cn(leafBase, "gap-2 px-2.5")} style={{ borderLeft: `3px solid ${KIND_COLOR.round}` }}>
        <span className="grid h-5 min-w-6 shrink-0 place-items-center rounded-md bg-muted px-1 text-[10.5px] font-semibold tabular-nums">R{r.round_number}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-medium leading-4">{r.name}</span>
          {r.type && <span className="block truncate text-[10.5px] leading-4 text-muted-foreground">{r.type}</span>}
        </span>
      </Link>
      <Anchors />
    </div>
  );
}

export function LeafNode({ data }: NodeProps<LeafNodeT>) {
  const s = SIZE.leaf;
  return (
    <div style={{ width: s.w, height: s.h }} className="relative">
      <Link href={data.href} aria-label={`View ${data.label}`} className={cn(leafBase, "justify-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium")} style={{ borderColor: `color-mix(in oklch, ${KIND_COLOR.leaf} 45%, var(--border))` }}>
        <MessageSquareText className="size-3 shrink-0" style={{ color: KIND_COLOR.leaf }} />
        <span className="tabular-nums">{data.label}</span>
        <ArrowUpRight className="size-3 shrink-0 text-muted-foreground" />
      </Link>
      <Anchors />
    </div>
  );
}

export const nodeTypes = { company: CompanyNode, dev: DevNode, attempt: AttemptNode, round: RoundNode, leaf: LeafNode };
