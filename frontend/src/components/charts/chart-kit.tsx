"use client";

import { useState } from "react";
import { Table2, BarChart3 } from "lucide-react";
import { cn } from "@/lib/utils";

/** Categorical slots follow the app palette (CSS vars, retuned for dark mode in globals.css). */
export const C = {
  s1: "var(--chart-1)",
  s2: "var(--chart-2)",
  s3: "var(--chart-3)",
  s4: "var(--chart-4)",
  s5: "var(--chart-5)",
  s6: "var(--chart-6)",
};

/** Ordinal ramp (one hue, light to dark) for Easy / Medium / Hard. Ordered data gets an ordered ramp, never three unrelated hues. */
export const DIFF_COLOR: Record<string, string> = {
  Easy: "color-mix(in oklch, var(--chart-1) 48%, var(--card))",
  Medium: "color-mix(in oklch, var(--chart-1) 76%, var(--card))",
  Hard: "var(--chart-1)",
};

export const AXIS_TICK = { fill: "var(--muted-foreground)", fontSize: 11.5 } as const;
export const GRID = { stroke: "var(--border)", strokeWidth: 1, vertical: false } as const;

const SHORT: Record<string, string> = { "Data Structures and Algorithms": "Data Structures & Algo", "Machine Learning": "Machine Learning" };
export const shortLabel = (s: string, max = 22) => {
  const v = SHORT[s] ?? s;
  return v.length > max ? `${v.slice(0, max - 1)}…` : v;
};

interface TipItem { name?: string | number; value?: number | string; color?: string; dataKey?: string | number; payload?: Record<string, unknown> }
export interface TipProps {
  active?: boolean;
  payload?: readonly TipItem[];
  label?: string | number;
}

/** Custom tooltip: value leads, series name follows, line key (not a box) carries identity. */
export function ChartTooltip({ active, payload, label, title, unit = "", total }: TipProps & { title?: (p: TipProps) => string; unit?: string; total?: boolean }) {
  if (!active || !payload?.length) return null;
  const heading = title ? title({ active, payload, label }) : String(label ?? payload[0]?.payload?.name ?? "");
  const sum = total ? payload.reduce((a, p) => a + (Number(p.value) || 0), 0) : null;
  return (
    <div className="pointer-events-none min-w-36 max-w-64 rounded-xl border bg-popover/95 px-3 py-2.5 text-popover-foreground shadow-pop backdrop-blur">
      {heading && <p className="mb-1.5 text-xs font-medium leading-snug text-muted-foreground">{heading}</p>}
      <ul className="space-y-1">
        {payload.map((p, i) => (
          <li key={i} className="flex items-center gap-2 text-xs">
            <span className="h-0.5 w-3.5 shrink-0 rounded-full" style={{ background: p.color || "var(--chart-1)", height: 3 }} aria-hidden />
            <span className="text-sm font-semibold tabular-nums">{Number(p.value).toLocaleString()}{unit}</span>
            {payload.length > 1 || p.name !== heading ? <span className="truncate text-muted-foreground">{String(p.name ?? "")}</span> : null}
          </li>
        ))}
      </ul>
      {sum !== null && payload.length > 1 && <p className="mt-1.5 border-t pt-1.5 text-xs text-muted-foreground">Total <b className="font-semibold tabular-nums text-foreground">{sum.toLocaleString()}</b></p>}
    </div>
  );
}

export function Legend({ items, className }: { items: { label: string; color: string; value?: React.ReactNode }[]; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground", className)} aria-label="Legend">
      {items.map((i) => (
        <li key={i.label} className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px]" style={{ background: i.color }} aria-hidden />
          <span className="text-foreground/80">{i.label}</span>
          {i.value !== undefined && <span className="tabular-nums">{i.value}</span>}
        </li>
      ))}
    </ul>
  );
}

export interface TableData { columns: string[]; rows: (string | number)[][] }

/** Card with title, optional legend slot and a Chart/Table toggle so every value is reachable without hovering. */
export function ChartCard({
  title, description, table, children, legend, className, bodyClassName, actions,
}: {
  title: string;
  description?: string;
  table?: TableData;
  children: React.ReactNode;
  legend?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  actions?: React.ReactNode;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");
  return (
    <section className={cn("surface flex min-w-0 flex-col", className)} aria-label={title}>
      <header className="flex items-start justify-between gap-3 px-5 pb-1 pt-4">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{title}</h2>
          {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {actions}
          {table && (
            <button
              type="button"
              onClick={() => setView((v) => (v === "chart" ? "table" : "chart"))}
              aria-pressed={view === "table"}
              aria-label={view === "chart" ? `Show ${title} as a table` : `Show ${title} as a chart`}
              title={view === "chart" ? "View as table" : "View as chart"}
              className="grid size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {view === "chart" ? <Table2 className="size-4" /> : <BarChart3 className="size-4" />}
            </button>
          )}
        </div>
      </header>
      {legend && view === "chart" && <div className="px-5 pt-2">{legend}</div>}
      <div className={cn("min-h-0 flex-1 px-3 pb-4 pt-3", bodyClassName)}>
        {view === "table" && table ? (
          <div className="max-h-[22rem] overflow-auto px-2">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-card text-muted-foreground">
                <tr>{table.columns.map((c, i) => <th key={c} className={cn("border-b py-2 font-medium", i > 0 && "text-right")}>{c}</th>)}</tr>
              </thead>
              <tbody>
                {table.rows.map((r, ri) => (
                  <tr key={ri} className="border-b last:border-0">
                    {r.map((cell, ci) => <td key={ci} className={cn("py-1.5", ci === 0 ? "pr-3" : "text-right tabular-nums")}>{typeof cell === "number" ? cell.toLocaleString() : cell}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

export function ChartSkeleton({ h = 260 }: { h?: number }) {
  return (
    <div className="flex items-end gap-2 px-3 pb-2" style={{ height: h }} aria-busy aria-label="Loading chart">
      {[55, 80, 40, 92, 63, 74, 48, 86, 58, 70].map((v, i) => (
        <div key={i} className="skeleton flex-1 rounded-t-md" style={{ height: `${v}%` }} />
      ))}
    </div>
  );
}
