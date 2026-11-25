"use client";

import { useMemo, useState } from "react";
import { BarChart3, Building2, CalendarRange, Download, FileQuestion, MessagesSquare, RotateCcw, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, Page, PageHeader, Skeleton } from "@/components/common/page";
import { NativeSelect, Segmented } from "@/components/common/controls";
import { ChartCard, ChartSkeleton, Legend, C } from "@/components/charts/chart-kit";
import { DifficultyByTopic, DifficultyDonut, HBars, Timeline, TopQuestions } from "@/components/charts/analytics-charts";
import { useCompanies, useOverview } from "@/lib/queries";
import { monthLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Overview } from "@/lib/types";

type Preset = "3m" | "6m" | "12m" | "all" | "custom";
const PRESETS: { value: Exclude<Preset, "custom">; label: string; months: number | null }[] = [
  { value: "3m", label: "3 months", months: 3 },
  { value: "6m", label: "6 months", months: 6 },
  { value: "12m", label: "12 months", months: 12 },
  { value: "all", label: "All time", months: null },
];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function presetRange(months: number | null) {
  if (!months) return { from: "", to: "" };
  const to = new Date();
  const from = new Date(to.getFullYear(), to.getMonth() - months, to.getDate());
  return { from: iso(from), to: iso(to) };
}

function Kpi({ icon: Icon, label, value, sub, loading }: { icon: React.ElementType; label: string; value: number; sub?: string; loading?: boolean }) {
  return (
    <div className="surface p-4 sm:p-5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <span className="grid size-8 place-items-center rounded-lg bg-accent text-accent-foreground"><Icon className="size-4" /></span>
      </div>
      {loading ? <Skeleton className="mt-3 h-8 w-20" /> : <p className="mt-2 text-[1.9rem] font-semibold leading-none tracking-tight">{value.toLocaleString()}</p>}
      <p className="mt-2 min-h-4 text-xs text-muted-foreground">{loading ? "" : sub}</p>
    </div>
  );
}

function toCsv(o: Overview) {
  const rows: (string | number)[][] = [["section", "label", "series", "value"]];
  const add = (section: string, items: { name: string; value: number }[], series = "count") => items.forEach((i) => rows.push([section, i.name, series, i.value]));
  rows.push(["totals", "questions", "count", o.totals.questions], ["totals", "interviews", "count", o.totals.interviews], ["totals", "developers", "count", o.totals.developers], ["totals", "clients", "count", o.totals.companies]);
  add("questions_by_topic", o.by_topic);
  add("questions_by_difficulty", o.by_difficulty);
  add("questions_by_round", o.by_round);
  add("questions_by_company", o.by_company);
  add("interviews_by_job_role", o.by_role);
  o.timeline.forEach((t) => rows.push(["timeline", t.month, "interviews", t.interviews], ["timeline", t.month, "questions", t.questions]));
  o.top_questions.forEach((t) => rows.push(["most_asked_questions", t.question, "times_asked", t.count], ["most_asked_questions", t.question, "clients", t.companies]));
  o.difficulty_by_topic.forEach((t) => (["Easy", "Medium", "Hard"] as const).forEach((d) => rows.push(["difficulty_by_topic", t.name, d, t[d]])));
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(esc).join(",")).join("\n");
}

export default function AnalyticsPage() {
  const [preset, setPreset] = useState<Preset>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [company, setCompany] = useState("");
  const companies = useCompanies({ page_size: 100 });

  const params = useMemo(() => ({ date_from: from || undefined, date_to: to || undefined, company_id: company || undefined }), [from, to, company]);
  const { data, isLoading, isError, error, refetch, isFetching } = useOverview(params);

  const applyPreset = (p: Exclude<Preset, "custom">) => {
    const r = presetRange(PRESETS.find((x) => x.value === p)!.months);
    setPreset(p);
    setFrom(r.from);
    setTo(r.to);
  };
  const reset = () => { applyPreset("all"); setCompany(""); };
  const filtered = !!(from || to || company);
  const empty = !!data && data.totals.questions === 0 && data.totals.interviews === 0;
  const companyName = companies.data?.items.find((c) => c.id === company)?.name;

  const exportCsv = () => {
    if (!data) return;
    const blob = new Blob([toCsv(data)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `interview-analytics-${from || "all"}${to ? `_to_${to}` : ""}${company ? `-${company}` : ""}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast.success("CSV exported", { description: "Contains the aggregates currently shown." });
  };

  const perInterview = data && data.totals.interviews ? (data.totals.questions / data.totals.interviews).toFixed(1) : null;
  const L = isLoading || !data;

  return (
    <Page>
      <PageHeader
        eyebrow="Insights"
        title="Analytics"
        description="What clients actually ask: topic mix, difficulty, rounds and repeat questions, drawn from published interview records only."
        actions={
          <Button variant="outline" size="lg" onClick={exportCsv} disabled={!data || empty}>
            <Download /> Export CSV
          </Button>
        }
      />

      {/* one filter row above everything it scopes */}
      <div className="surface mb-6 flex flex-wrap items-end gap-x-5 gap-y-3 p-3 sm:p-4" role="search" aria-label="Analytics filters">
        <div>
          <p className="eyebrow mb-1.5 flex items-center gap-1"><CalendarRange className="size-3" /> Date range</p>
          <Segmented
            value={preset === "custom" ? ("" as Preset) : preset}
            onChange={(v) => applyPreset(v as Exclude<Preset, "custom">)}
            options={PRESETS.map((p) => ({ value: p.value, label: p.label }))}
            className="[&_button]:h-8"
          />
        </div>
        <div className="flex items-end gap-2">
          <label className="block">
            <span className="eyebrow mb-1.5 block">From</span>
            <input type="date" value={from} max={to || undefined} onChange={(e) => { setFrom(e.target.value); setPreset("custom"); }} aria-label="From date"
              className="h-9 rounded-lg border border-input bg-card px-2.5 text-sm shadow-card outline-none hover:border-ring/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 dark:bg-input/30 dark:[color-scheme:dark]" />
          </label>
          <label className="block">
            <span className="eyebrow mb-1.5 block">To</span>
            <input type="date" value={to} min={from || undefined} onChange={(e) => { setTo(e.target.value); setPreset("custom"); }} aria-label="To date"
              className="h-9 rounded-lg border border-input bg-card px-2.5 text-sm shadow-card outline-none hover:border-ring/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 dark:bg-input/30 dark:[color-scheme:dark]" />
          </label>
        </div>
        <div className="min-w-48">
          <label htmlFor="an-company" className="eyebrow mb-1.5 block">Client company</label>
          <NativeSelect id="an-company" aria-label="Client company" value={company} onChange={setCompany} placeholder="All client companies" options={(companies.data?.items ?? []).map((c) => ({ value: c.id, label: c.name }))} />
        </div>
        {filtered && (
          <Button variant="ghost" size="lg" onClick={reset} className="text-muted-foreground"><RotateCcw /> Reset</Button>
        )}
        <p className={cn("ml-auto hidden text-xs text-muted-foreground transition-opacity xl:block", isFetching ? "opacity-100" : "opacity-0")} aria-live="polite">Updating…</p>
      </div>

      {isError && !data ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : empty ? (
        <EmptyState
          icon={BarChart3}
          title="No data for this filter"
          description={`No published interviews${companyName ? ` for ${companyName}` : ""} fall inside this date range. Widen the range or pick another client.`}
          action={<Button onClick={reset}><RotateCcw /> Reset filters</Button>}
        />
      ) : (
        <div className={cn("space-y-4 transition-opacity duration-200", isFetching && !isLoading && "opacity-60")} aria-busy={L}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            <Kpi loading={L} icon={FileQuestion} label="Questions" value={data?.totals.questions ?? 0} sub={perInterview ? `≈ ${perInterview} per interview` : undefined} />
            <Kpi loading={L} icon={MessagesSquare} label="Interviews" value={data?.totals.interviews ?? 0} sub={companyName ? `at ${companyName}` : "across all clients"} />
            <Kpi loading={L} icon={Users} label="Developers" value={data?.totals.developers ?? 0} sub="who shared an interview" />
            <Kpi loading={L} icon={Building2} label="Client companies" value={data?.totals.companies ?? 0} sub={companyName ? "filtered to one client" : "with published interviews"} />
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            <ChartCard
              className="lg:col-span-8"
              title="Interview activity over time"
              description={from || to ? "Per calendar month in the selected range" : "Per calendar month, last 12 months (backend default when no range is set)"}
              table={data && { columns: ["Month", "Interviews", "Questions"], rows: data.timeline.map((t) => [monthLabel(t.month), t.interviews, t.questions]) }}
            >
              {L ? <ChartSkeleton h={300} /> : <Timeline data={data.timeline} />}
            </ChartCard>
            <ChartCard
              className="lg:col-span-4"
              title="Questions by difficulty"
              description="Share of published questions"
              table={data && { columns: ["Difficulty", "Questions"], rows: data.by_difficulty.map((d) => [d.name, d.value]) }}
              bodyClassName="grid place-items-center"
            >
              {L ? <Skeleton className="size-44 rounded-full" /> : <DifficultyDonut data={data.by_difficulty} />}
            </ChartCard>

            <ChartCard
              className="lg:col-span-7"
              title="Questions by technology"
              description={`${data?.by_topic.length ?? "…"} topics ranked by number of questions`}
              table={data && { columns: ["Topic", "Questions"], rows: data.by_topic.map((d) => [d.name, d.value]) }}
            >
              {L ? <ChartSkeleton h={420} /> : <HBars data={data.by_topic} label="Questions by technology, horizontal bars" rowH={38} labelWidth={150} tickMax={24} />}
            </ChartCard>
            <ChartCard
              className="lg:col-span-5"
              title="Most frequently asked questions"
              description="Top 8 canonical questions reported across interviews (table view lists 10)"
              table={data && { columns: ["Question", "Times asked", "Clients"], rows: data.top_questions.map((t) => [t.question, t.count, t.companies]) }}
              bodyClassName="px-3"
            >
              {L ? <div className="space-y-4 p-2">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div> : <TopQuestions data={data.top_questions} />}
            </ChartCard>

            <ChartCard
              className="lg:col-span-6"
              title="Company-wise question distribution"
              description="Published questions per client, in each client's colour"
              table={data && { columns: ["Client", "Questions"], rows: data.by_company.map((d) => [d.name, d.value]) }}
            >
              {L ? <ChartSkeleton h={260} /> : <HBars data={data.by_company} colors label="Questions by client company, horizontal bars" tickMax={24} labelWidth={140} rowH={32} />}
            </ChartCard>
            <ChartCard
              className="lg:col-span-6"
              title="Questions by interview round"
              description="Round type the question was asked in"
              table={data && { columns: ["Round", "Questions"], rows: data.by_round.map((d) => [d.name, d.value]) }}
            >
              {L ? <ChartSkeleton h={260} /> : <HBars data={data.by_round} label="Questions by interview round type, horizontal bars" rowH={36} />}
            </ChartCard>

            <ChartCard
              className="lg:col-span-6"
              title="Job role distribution"
              description="Interviews by the role applied for (top 8)"
              table={data && { columns: ["Job role", "Interviews"], rows: data.by_role.map((d) => [d.name, d.value]) }}
              legend={<Legend items={[{ label: "Interviews", color: C.s2 }]} />}
            >
              {L ? <ChartSkeleton h={260} /> : <HBars data={data.by_role} name="Interviews" color={C.s2} label="Interviews by job role, horizontal bars" tickMax={30} labelWidth={176} rowH={34} />}
            </ChartCard>
            <ChartCard
              className="lg:col-span-6"
              title="Difficulty by topic"
              description="How hard each of the top topics skews"
              table={data && { columns: ["Topic", "Easy", "Medium", "Hard"], rows: data.difficulty_by_topic.map((t) => [t.name, t.Easy, t.Medium, t.Hard]) }}
            >
              {L ? <ChartSkeleton h={260} /> : <DifficultyByTopic data={data.difficulty_by_topic} />}
            </ChartCard>
          </div>
          <p className="pt-1 text-center text-xs text-muted-foreground">
            Aggregates cover published, reported interview questions you have access to. In difficulty charts, a lighter shade means an easier question.
          </p>
        </div>
      )}
    </Page>
  );
}
