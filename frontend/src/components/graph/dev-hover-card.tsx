"use client";

import { forwardRef, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Briefcase, CalendarDays, ChevronsDownUp, ChevronsUpDown, Layers, MessageSquareText, UserRound } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DevAvatar } from "@/components/common/identity";
import { StatusBadge } from "@/components/common/badges";
import { formatDate } from "@/lib/format";
import type { GraphDeveloper } from "@/lib/types";

const W = 332;
const PAD = 14; // transparent bridge so moving the pointer from node to card never closes it

interface Props {
  gd: GraphDeveloper;
  companyId: string;
  companyName: string;
  anchor: { left: number; top: number; right: number; bottom: number };
  expanded: boolean;
  onToggle: () => void;
  onEnter: () => void;
  onLeave: () => void;
  onEscape: () => void;
}

export const DevHoverCard = forwardRef<HTMLDivElement, Props>(function DevHoverCard({ gd, companyId, companyName, anchor, expanded, onToggle, onEnter, onLeave, onEscape }, ref) {
  const inner = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const dev = gd.developer;
  const latest = gd.attempts[gd.attempts.length - 1];

  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const h = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const total = W + PAD * 2;
    let left = anchor.right - PAD + 2;
    if (left + total > vw - 8) {
      left = anchor.left - total + PAD - 2;
    }
    let top = (anchor.top + anchor.bottom) / 2 - h / 2 - PAD;
    if (left < 8) {
      // narrow viewport: below (or above) the node, centred
      left = Math.min(Math.max(8, (anchor.left + anchor.right) / 2 - total / 2), vw - total - 8);
      top = anchor.bottom - PAD + 2;
      if (top + h + PAD * 2 > vh - 8) top = anchor.top - h - PAD - 2;
    }
    top = Math.min(Math.max(8 - PAD, top), vh - h - PAD - 8);
    setPos({ left, top });
  }, [anchor.left, anchor.top, anchor.right, anchor.bottom, gd, expanded]);

  const setRefs = (el: HTMLDivElement | null) => {
    inner.current = el;
    if (typeof ref === "function") ref(el);
    else if (ref) ref.current = el;
  };

  const focusables = () => Array.from(inner.current?.querySelectorAll<HTMLElement>("a[href],button:not([disabled])") ?? []);

  return createPortal(
    <div
      ref={setRefs}
      data-hovercard
      role="dialog"
      aria-label={`${dev.name} interview summary`}
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onEscape();
        }
        if (e.key === "Tab") {
          const f = focusables();
          if (!f.length) return;
          const first = f[0];
          const last = f[f.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            onEscape();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      }}
      className="fixed z-[60]"
      style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, width: W + PAD * 2, padding: PAD, visibility: pos ? "visible" : "hidden" }}
    >
      <div className="iip-card-in overflow-hidden rounded-2xl border bg-popover text-popover-foreground shadow-pop ring-1 ring-primary/10">
        <div className="relative px-4 pb-3.5 pt-4">
          <div aria-hidden className="bg-aurora pointer-events-none absolute inset-0 opacity-80" />
          <div className="relative flex items-center gap-3">
            <DevAvatar name={dev.name} color={dev.avatar_color} size={48} ring />
            <div className="min-w-0">
              <p className="truncate text-[15px] font-semibold leading-tight">{dev.name}</p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{gd.latest_role ?? dev.designation}</p>
              <p className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <span className="truncate">at {companyName}</span>
                {latest && <StatusBadge status={latest.status} className="shrink-0" />}
              </p>
            </div>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-px border-y bg-border text-xs">
          <Fact icon={Briefcase} label="Experience" value={dev.experience_years != null ? `${dev.experience_years} yrs` : "—"} />
          <Fact icon={CalendarDays} label="Last interview" value={formatDate(gd.last_interview_date)} />
          <Fact icon={Layers} label="Rounds" value={`${gd.total_rounds} across ${gd.attempts.length} attempt${gd.attempts.length === 1 ? "" : "s"}`} />
          <Fact icon={MessageSquareText} label="Questions" value={`${gd.total_questions} extracted`} />
        </dl>
        <div className="flex flex-wrap items-center gap-2 p-3">
          <Link href={`/developers/${dev.id}?company=${companyId}`} className={cn(buttonVariants({ size: "sm" }), "flex-1")}>
            <MessageSquareText /> View Questions
          </Link>
          <Link href={`/developers/${dev.id}`} className={buttonVariants({ size: "sm", variant: "outline" })}>
            <UserRound /> Open profile
          </Link>
          {gd.attempts.length > 0 && (
            <Button size="sm" variant="ghost" className="w-full justify-center text-muted-foreground" onClick={onToggle}>
              {expanded ? <ChevronsDownUp /> : <ChevronsUpDown />} {expanded ? "Collapse attempts" : `Show ${gd.attempts.length} attempt${gd.attempts.length === 1 ? "" : "s"} & rounds`}
            </Button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
});

function Fact({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
  return (
    <div className="bg-popover px-4 py-2.5">
      <dt className="flex items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
        <Icon className="size-3" /> {label}
      </dt>
      <dd className="mt-0.5 text-[13px] font-medium tabular-nums">{value}</dd>
    </div>
  );
}
