"use client";

import Link from "next/link";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, LabelList, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowUpRight } from "lucide-react";
import { TopicBadge } from "@/components/common/badges";
import { monthLabel } from "@/lib/format";
import type { Overview } from "@/lib/types";
import { AXIS_TICK, C, ChartTooltip, DIFF_COLOR, GRID, Legend, shortLabel } from "./chart-kit";

const TICK_PROPS = { ...AXIS_TICK };
const noMotion = { isAnimationActive: false } as const;

/** Single-series horizontal ranked bars: thin, 4px rounded data end, value at the tip. */
export function HBars({
  data, color = C.s1, name = "Questions", label, tickMax = 22, rowH = 28, labelWidth = 128, colors,
}: {
  data: { name: string; value: number; color?: string }[];
  color?: string;
  name?: string;
  label: string;
  tickMax?: number;
  rowH?: number;
  labelWidth?: number;
  colors?: boolean;
}) {
  const h = Math.max(120, data.length * rowH + 16);
  return (
    <div role="img" aria-label={label} style={{ height: h }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 34, bottom: 0, left: 0 }} barCategoryGap="28%">
          <CartesianGrid {...GRID} horizontal={false} vertical />
          <XAxis type="number" hide domain={[0, "dataMax"]} />
          <YAxis type="category" dataKey="name" width={labelWidth} tick={TICK_PROPS} tickLine={false} axisLine={false} interval={0} tickFormatter={(v: string) => shortLabel(v, tickMax)} />
          <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.55 }} content={<ChartTooltip />} {...noMotion} />
          <Bar dataKey="value" name={name} fill={color} radius={[0, 4, 4, 0]} maxBarSize={16} {...noMotion}>
            {colors && data.map((d) => <Cell key={d.name} fill={d.color || color} />)}
            <LabelList dataKey="value" position="right" fill="var(--foreground)" fontSize={11.5} className="tabular-nums" />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Part-to-whole with three ordered parts: donut + exact values beside it (never colour-only). */
export function DifficultyDonut({ data }: { data: Overview["by_difficulty"] }) {
  const total = data.reduce((a, d) => a + d.value, 0);
  return (
    <div className="flex w-full max-w-xs flex-col items-center gap-6">
      <div role="img" aria-label={`Questions by difficulty: ${data.map((d) => `${d.name} ${d.value}`).join(", ")}`} className="relative size-44 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius="64%" outerRadius="100%" paddingAngle={data.filter((d) => d.value > 0).length > 1 ? 2 : 0} stroke="var(--card)" strokeWidth={2} cornerRadius={4} startAngle={90} endAngle={-270} {...noMotion}>
              {data.map((d) => <Cell key={d.name} fill={DIFF_COLOR[d.name] ?? C.s1} />)}
            </Pie>
            <Tooltip content={<ChartTooltip />} {...noMotion} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="text-2xl font-semibold leading-none">{total.toLocaleString()}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">questions</p>
          </div>
        </div>
      </div>
      <ul className="w-full space-y-2.5" aria-label="Difficulty breakdown">
        {data.map((d) => (
          <li key={d.name} className="flex items-center gap-2.5 text-sm">
            <span className="size-2.5 rounded-[3px]" style={{ background: DIFF_COLOR[d.name] }} aria-hidden />
            <span className="flex-1 text-foreground/85">{d.name}</span>
            <span className="font-semibold tabular-nums">{d.value.toLocaleString()}</span>
            <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">{total ? Math.round((d.value / total) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Interviews and questions are different scales, so they are two aligned charts, never a dual axis. */
export function Timeline({ data }: { data: Overview["timeline"] }) {
  const rows = data.map((d) => ({ ...d, label: monthLabel(d.month), full: new Date(`${d.month}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" }) }));
  const panel = (key: "questions" | "interviews", name: string, color: string, h: number, showX: boolean) => (
    <div>
      <div className="mb-1 flex items-center gap-2 px-2 text-xs">
        <span className="h-[3px] w-4 rounded-full" style={{ background: color }} aria-hidden />
        <span className="font-medium text-foreground/85">{name}</span>
        <span className="tabular-nums text-muted-foreground">{rows.reduce((a, r) => a + r[key], 0).toLocaleString()} in range</span>
      </div>
      <div style={{ height: h }} role="img" aria-label={`${name} per month`}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={rows} margin={{ top: 8, right: 14, bottom: 0, left: -12 }}>
            <defs>
              <linearGradient id={`g-${key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.22} />
                <stop offset="100%" stopColor={color} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid {...GRID} />
            <XAxis dataKey="label" tick={showX ? TICK_PROPS : false} tickLine={false} axisLine={{ stroke: "var(--border)" }} interval="preserveStartEnd" minTickGap={18} height={showX ? 24 : 4} />
            <YAxis tick={TICK_PROPS} tickLine={false} axisLine={false} allowDecimals={false} width={44} tickCount={4} />
            <Tooltip content={<ChartTooltip title={(p) => String((p.payload?.[0]?.payload as { full?: string } | undefined)?.full ?? "")} />} cursor={{ stroke: "var(--muted-foreground)", strokeOpacity: 0.4, strokeWidth: 1 }} {...noMotion} />
            <Area type="monotone" dataKey={key} name={name} stroke={color} strokeWidth={2} fill={`url(#g-${key})`} dot={false} activeDot={{ r: 4.5, fill: color, stroke: "var(--card)", strokeWidth: 2 }} {...noMotion} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
  return (
    <div className="space-y-3">
      {panel("questions", "Questions", C.s1, 150, false)}
      {panel("interviews", "Interviews", C.s2, 130, true)}
    </div>
  );
}

/** Difficulty split inside each topic: horizontal stacked bars with the shared ordinal ramp and 2px surface gaps. */
export function DifficultyByTopic({ data }: { data: Overview["difficulty_by_topic"] }) {
  const h = Math.max(140, data.length * 34 + 16);
  return (
    <div>
      <Legend className="mb-3 px-2" items={(["Easy", "Medium", "Hard"] as const).map((d) => ({ label: d, color: DIFF_COLOR[d] }))} />
      <div style={{ height: h }} role="img" aria-label="Difficulty mix per topic, stacked bars">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 0, right: 20, bottom: 0, left: 0 }} barCategoryGap="26%">
            <CartesianGrid {...GRID} horizontal={false} vertical />
            <XAxis type="number" tick={TICK_PROPS} tickLine={false} axisLine={false} allowDecimals={false} />
            <YAxis type="category" dataKey="name" width={150} tick={TICK_PROPS} tickLine={false} axisLine={false} interval={0} tickFormatter={(v: string) => shortLabel(v, 24)} />
            <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.55 }} content={<ChartTooltip total />} {...noMotion} />
            {(["Easy", "Medium", "Hard"] as const).map((d, i, arr) => (
              <Bar key={d} dataKey={d} name={d} stackId="d" fill={DIFF_COLOR[d]} stroke="var(--card)" strokeWidth={1} radius={i === arr.length - 1 ? [0, 4, 4, 0] : 0} maxBarSize={18} {...noMotion} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Ranked list: rank, text, topic, a thin proportional bar and exact counts. */
export function TopQuestions({ data }: { data: Overview["top_questions"] }) {
  const shown = data.slice(0, 8);
  const max = Math.max(1, ...shown.map((d) => d.count));
  return (
    <ol className="divide-y">
      {shown.map((q, i) => (
        <li key={q.question} className="group px-2 py-3">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md bg-accent text-[11px] font-semibold tabular-nums text-accent-foreground">{i + 1}</span>
            <div className="min-w-0 flex-1">
              <Link href={`/questions?q=${encodeURIComponent(q.question)}`} className="line-clamp-2 text-[13px] font-medium leading-snug hover:text-primary" title="Find this question in the Question Bank">
                {q.question}
              </Link>
              <div className="mt-2 flex items-center gap-3">
                <TopicBadge topic={q.topic} short />
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" role="img" aria-label={`Asked ${q.count} times`}>
                  <div className="h-full rounded-full" style={{ width: `${(q.count / max) * 100}%`, background: C.s1 }} />
                </div>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground"><b className="font-semibold text-foreground">{q.count}×</b> · {q.companies} {q.companies === 1 ? "client" : "clients"}</span>
              </div>
            </div>
            <ArrowUpRight className="mt-1 size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
          </div>
        </li>
      ))}
    </ol>
  );
}
