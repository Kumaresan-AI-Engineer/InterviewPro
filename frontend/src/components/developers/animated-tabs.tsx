"use client";

import { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

export interface TabItem {
  key: string;
  label: React.ReactNode;
  sub?: React.ReactNode;
  badge?: React.ReactNode;
  icon?: React.ReactNode;
  title?: string;
}

/**
 * Accessible tablist with roving tabindex + arrow-key navigation, horizontal scroll on small screens and an
 * animated active indicator (shared `layoutId`). Pair each tab with a `role="tabpanel"` whose id is `${idPrefix}-panel`.
 */
export function AnimatedTabs({
  items, value, onChange, layoutId, idPrefix, ariaLabel, variant = "pill", className,
}: {
  items: TabItem[];
  value: string;
  onChange: (key: string) => void;
  layoutId: string;
  idPrefix: string;
  ariaLabel: string;
  variant?: "pill" | "card";
  className?: string;
}) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const active = items.findIndex((i) => i.key === value);

  // keep the active tab in view (mobile scroll)
  useEffect(() => {
    refs.current[value]?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }, [value]);

  const onKey = (e: React.KeyboardEvent) => {
    const n = items.length;
    let next = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (active + 1) % n;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (active - 1 + n) % n;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = n - 1;
    if (next < 0) return;
    e.preventDefault();
    onChange(items[next].key);
    refs.current[items[next].key]?.focus();
  };

  return (
    <div className={cn("-mx-1 overflow-x-auto px-1 no-scrollbar", className)}>
      <div role="tablist" aria-label={ariaLabel} onKeyDown={onKey} className={cn("flex w-max min-w-full gap-1.5", variant === "pill" && "rounded-xl border bg-muted/50 p-1")}>
        {items.map((it) => {
          const on = it.key === value;
          return (
            <button
              key={it.key}
              ref={(el) => {
                refs.current[it.key] = el;
              }}
              id={`${idPrefix}-tab-${it.key}`}
              role="tab"
              type="button"
              title={it.title}
              aria-selected={on}
              aria-controls={`${idPrefix}-panel`}
              tabIndex={on ? 0 : -1}
              onClick={() => onChange(it.key)}
              className={cn(
                "relative isolate flex shrink-0 items-center gap-2 text-left outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                variant === "pill" ? "rounded-lg px-3 py-1.5" : "rounded-xl border px-3.5 py-2.5",
                on ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                variant === "card" && !on && "bg-card hover:border-ring/40",
              )}
            >
              {on && (
                <motion.span
                  layoutId={layoutId}
                  aria-hidden
                  className={cn("absolute inset-0 -z-10", variant === "pill" ? "rounded-lg bg-card shadow-card ring-1 ring-border" : "rounded-xl bg-accent/70 ring-1 ring-primary/40")}
                  transition={{ type: "spring", stiffness: 480, damping: 38 }}
                />
              )}
              {it.icon}
              <span className="min-w-0">
                <span className="block whitespace-nowrap text-[13px] font-medium leading-4">{it.label}</span>
                {it.sub && <span className="mt-0.5 block whitespace-nowrap text-[11px] leading-4 text-muted-foreground">{it.sub}</span>}
              </span>
              {it.badge}
            </button>
          );
        })}
      </div>
    </div>
  );
}
