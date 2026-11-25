"use client";

import { useEffect, useRef, useState } from "react";
import { animate } from "framer-motion";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";
import { monthLabel } from "@/lib/format";

export function CountUp({ value, className }: { value: number; className?: string }) {
  const [v, setV] = useState(0);
  const prev = useRef(0);
  useEffect(() => {
    const c = animate(prev.current, value, { duration: 0.9, ease: [0.22, 1, 0.36, 1], onUpdate: (x) => setV(Math.round(x)) });
    prev.current = value;
    return () => c.stop();
  }, [value]);
  return <span className={cn("tabular-nums", className)}>{v.toLocaleString()}</span>;
}

export function Delta({ value, suffix = "last 30d" }: { value: number; suffix?: string }) {
  const Icon = value > 0 ? ArrowUpRight : value < 0 ? ArrowDownRight : Minus;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs font-medium", value > 0 ? "text-success" : value < 0 ? "text-destructive" : "text-muted-foreground")}>
      <Icon className="size-3.5" />
      {value > 0 ? "+" : ""}{value} <span className="font-normal text-muted-foreground">{suffix}</span>
    </span>
  );
}

export function StatCard({ icon: Icon, label, value, delta, suffix, spark, tint }: { icon: React.ElementType; label: string; value: number; delta?: number; suffix?: string; spark?: number[]; tint: string }) {
  return (
    <div className="surface group relative overflow-hidden p-4 transition-shadow hover:shadow-lift sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-1">
        <div className="grid size-9 place-items-center rounded-xl" style={{ background: `color-mix(in oklch, ${tint} 14%, transparent)`, color: tint }}>
          <Icon className="size-[18px]" />
        </div>
        {delta !== undefined && <Delta value={delta} suffix={suffix} />}
      </div>
      <p className="mt-4 text-3xl font-semibold tracking-tight"><CountUp value={value} /></p>
      <p className="mt-0.5 text-sm text-muted-foreground">{label}</p>
      {spark && spark.length > 1 && <Sparkline data={spark} color={tint} />}
    </div>
  );
}

function Sparkline({ data, color }: { data: number[]; color: string }) {
  const max = Math.max(...data, 1);
  const pts = data.map((d, i) => `${(i / (data.length - 1)) * 100},${28 - (d / max) * 24}`).join(" ");
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="absolute bottom-[3.2rem] right-5 hidden h-9 w-24 opacity-80 sm:block" aria-hidden>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

interface TL { month: string; interviews: number; questions: number }
export function ActivityChart({ data }: { data: TL[] }) {
  const rows = data.map((d) => ({ ...d, label: monthLabel(d.month) }));
  return (
    <div className="h-64 w-full" role="img" aria-label="Interview attempts per month, last 12 months">
      <ResponsiveContainer>
        <AreaChart data={rows} accessibilityLayer margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id="g-act" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.28} />
              <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} interval="preserveStartEnd" minTickGap={18} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} width={40} />
          <Tooltip cursor={{ stroke: "var(--chart-1)", strokeOpacity: 0.35, strokeDasharray: "3 3" }} content={<TlTip />} />
          <Area type="monotone" dataKey="interviews" stroke="var(--chart-1)" strokeWidth={2} fill="url(#g-act)" isAnimationActive={false} activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--card)" }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
function TlTip({ active, payload }: { active?: boolean; payload?: { payload: TL & { label: string } }[] }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="rounded-xl border bg-popover px-3 py-2 text-xs shadow-pop">
      <p className="mb-1 font-medium">{monthLabel(d.month)}</p>
      <p className="flex items-center gap-2"><span className="size-2 rounded-full bg-[var(--chart-1)]" /> {d.interviews} interview attempts</p>
      <p className="text-muted-foreground">{d.questions} questions published</p>
    </div>
  );
}

/** Ranked horizontal bars: magnitude comparison with direct value labels (no legend needed: one series). */
export function RankedBars({ rows, max, color = "var(--chart-1)" }: { rows: { name: string; value: number }[]; max?: number; color?: string }) {
  const m = max ?? Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.name} className="grid grid-cols-[minmax(0,11rem)_1fr_auto] items-center gap-3 text-[13px]">
          <span className="truncate text-foreground/90" title={r.name}>{r.name}</span>
          <span className="h-2 overflow-hidden rounded-full bg-muted">
            <span className="block h-full rounded-full transition-[width] duration-700" style={{ width: `${(r.value / m) * 100}%`, background: color }} />
          </span>
          <span className="w-8 text-right text-xs tabular-nums text-muted-foreground">{r.value}</span>
        </li>
      ))}
    </ul>
  );
}
