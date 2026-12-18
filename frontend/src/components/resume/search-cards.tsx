"use client";

import { useRef, useState } from "react";
import { Check, Database, FileText, Loader2, Search, Target, Upload, UploadCloud, User, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Template } from "@/lib/resume-api";
import { ResumeIllustration, SearchIllustration } from "./illustrations";

export const CARD = "relative overflow-hidden rounded-2xl border border-violet-100 bg-gradient-to-br from-violet-50/60 via-white to-white shadow-sm dark:border-violet-500/20 dark:from-violet-500/10 dark:via-card dark:to-card";
export const GRADIENT_BTN = "bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-500/25 hover:from-violet-500 hover:to-indigo-500 disabled:opacity-50";

function IconBadge({ icon: Icon }: { icon: React.ElementType }) {
  return (
    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-violet-100 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300">
      <Icon className="size-5" />
    </span>
  );
}

export type SearchCardProps = {
  name: string;
  onName: (v: string) => void;
  jd: File | null;
  onJd: (f: File | null) => void;
  jdText: string;
  onJdText: (v: string) => void;
  templates: Template[];
  template: string;
  onTemplate: (v: string) => void;
  onUploadTemplate: (f: File) => void;
  onSetDefault: () => void;
  canSetDefault: boolean;
  onSearch: () => void;
  busy: boolean;
  can: boolean;
};

export function SearchCandidatesCard(p: SearchCardProps) {
  const jdRef = useRef<HTMLInputElement>(null);
  const tplRef = useRef<HTMLInputElement>(null);
  const defaultTpl = p.templates.find((t) => t.is_default);
  return (
    <div className={cn(CARD, "p-6")}>
      <SearchIllustration className="pointer-events-none absolute -right-2 -top-1 hidden h-44 w-72 md:block" />
      <div className="relative flex items-start gap-3">
        <IconBadge icon={Target} />
        <div className="max-w-xl">
          <h2 className="text-xl font-semibold tracking-tight">Search Candidates</h2>
          <p className="mt-1 text-sm text-muted-foreground">Enter a candidate name, upload a job description, or both. Every resume is searched and matched instantly.</p>
        </div>
      </div>

      <div className="relative mt-6 grid gap-6 md:grid-cols-[1fr_auto_1.15fr]">
        <div>
          <label className="mb-2 flex items-center gap-2 text-sm font-medium" htmlFor="cand-name">
            <User className="size-4" /> Candidate Name <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input id="cand-name" className="h-10 rounded-xl bg-background pl-9" placeholder="Candidate name, e.g. Selva" value={p.name} onChange={(e) => p.onName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && p.can && p.onSearch()} />
          </div>
        </div>
        <div className="hidden w-px bg-violet-100 dark:bg-violet-500/20 md:block" />
        <div>
          <p className="mb-2 flex items-center gap-2 text-sm font-medium">
            <FileText className="size-4" /> Job Description (JD)
          </p>
          <input ref={jdRef} type="file" accept=".pdf,.docx,.txt" className="hidden" onChange={(e) => { p.onJd(e.target.files?.[0] ?? null); if (e.target.files?.[0]) p.onJdText(""); e.target.value = ""; }} />
          {p.jd ? (
            <div className="flex h-10 items-center gap-2 rounded-xl border border-violet-200 bg-violet-50/60 px-3 text-sm dark:border-violet-500/30 dark:bg-violet-500/10">
              <FileText className="size-4 text-violet-600" />
              <span className="min-w-0 flex-1 truncate">{p.jd.name}</span>
              <button type="button" aria-label="Remove JD" onClick={() => p.onJd(null)}>
                <X className="size-4" />
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => jdRef.current?.click()} className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-violet-300 bg-violet-50/60 text-sm font-medium text-violet-700 transition-colors hover:bg-violet-100/70 dark:border-violet-500/40 dark:bg-violet-500/10 dark:text-violet-200">
              <Upload className="size-4" /> Upload JD (PDF, DOCX, TXT)
            </button>
          )}
        </div>
      </div>

      {!p.jd && (
        <div className="relative mt-5">
          <label className="mb-2 flex items-center gap-2 text-sm font-medium" htmlFor="jd-text">
            <FileText className="size-4" /> Paste the job description here…
          </label>
          <Textarea id="jd-text" rows={4} className="rounded-xl bg-background" placeholder="Paste the job description here…" value={p.jdText} onChange={(e) => p.onJdText(e.target.value)} maxLength={40000} />
          <p className="mt-1 text-xs text-muted-foreground">{p.jdText.trim().length < 20 ? "Paste at least 20 characters." : `${p.jdText.trim().split(/\s+/).length} words`}</p>
        </div>
      )}

      <div className="relative mt-5 flex flex-wrap items-center gap-3 border-t border-violet-100 pt-4 dark:border-violet-500/20">
        <span className="text-sm font-semibold">Instant template</span>
        <select aria-label="Instant template" className="h-10 min-w-56 rounded-xl border bg-background px-3 text-sm" value={p.template} onChange={(e) => p.onTemplate(e.target.value)}>
          <option value="">Default{defaultTpl ? ` (${defaultTpl.name})` : ""}</option>
          {p.templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
              {t.builtin ? "" : " (custom)"}
            </option>
          ))}
        </select>
        <input ref={tplRef} type="file" accept=".docx,.html" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) p.onUploadTemplate(f); }} />
        <Button variant="outline" className="h-10 rounded-xl bg-background" onClick={() => tplRef.current?.click()}>
          <Upload /> Upload template
        </Button>
        {p.canSetDefault && (
          <Button variant="secondary" className="h-10 rounded-xl" onClick={p.onSetDefault}>
            Set as default
          </Button>
        )}
      </div>

      <Button className={cn("relative mt-5 h-11 rounded-xl px-8 text-[15px]", GRADIENT_BTN)} disabled={!p.can || p.busy} onClick={p.onSearch}>
        {p.busy ? <Loader2 className="animate-spin" /> : <Search />} Search
      </Button>
    </div>
  );
}

export type UploadItem = { name: string; status: "pending" | "uploading" | "done" | "error"; message?: string; pct?: number; stage?: string };

/** Overall progress of a multi-file upload: finished files count 100%, the running file counts its own percentage. */
export const overallPct = (items: UploadItem[]) => (items.length ? Math.round(items.reduce((a, i) => a + (i.status === "done" || i.status === "error" ? 100 : i.pct ?? 0), 0) / items.length) : 0);

export function AddResumeCard({ onFiles, uploading, items }: { onFiles: (files: File[]) => void; uploading: boolean; items: UploadItem[] }) {
  const ref = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const pick = (list: FileList | null) => {
    const files = Array.from(list ?? []).filter((f) => /\.(pdf|docx)$/i.test(f.name));
    if (files.length) onFiles(files);
  };
  return (
    <div className={cn(CARD, "flex flex-col p-6")}>
      <div className="flex items-start gap-3">
        <IconBadge icon={Database} />
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Add a Resume to the Repository</h2>
          <p className="mt-1 text-sm text-muted-foreground">Upload resumes to build your searchable talent pool.</p>
        </div>
      </div>
      <input ref={ref} type="file" multiple accept=".pdf,.docx" className="hidden" onChange={(e) => { pick(e.target.files); e.target.value = ""; }} />
      <button
        type="button"
        disabled={uploading}
        onClick={() => ref.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files); }}
        className={cn("mt-6 flex h-36 w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-violet-300 bg-violet-50/50 text-center transition-colors hover:bg-violet-100/60 dark:border-violet-500/40 dark:bg-violet-500/10", drag && "border-violet-500 bg-violet-100")}
      >
        {uploading ? <Loader2 className="size-8 animate-spin text-violet-600" /> : <UploadCloud className="size-8 text-violet-600" />}
        <span className="mt-1 text-base font-semibold">{uploading ? `Embedding for search… ${overallPct(items)}%` : "Upload Resume (PDF, DOCX)"}</span>
        {uploading ? (
          <span className="mt-1 h-1.5 w-48 overflow-hidden rounded-full bg-violet-200/70">
            <span className="block h-full rounded-full bg-gradient-to-r from-violet-600 to-indigo-600 transition-all duration-300" style={{ width: `${overallPct(items)}%` }} />
          </span>
        ) : (
          <span className="text-sm text-muted-foreground">Drag &amp; drop or click to choose file(s) — you can select several at once</span>
        )}
      </button>
      {items.length > 0 && (
        <ul className="mt-3 max-h-40 space-y-1 overflow-auto rounded-lg border border-violet-100 bg-background/70 p-2 text-xs dark:border-violet-500/20">
          {items.map((i, n) => (
            <li key={`${i.name}-${n}`} className="flex items-center gap-2">
              {i.status === "uploading" && <Loader2 className="size-3.5 shrink-0 animate-spin text-violet-600" />}
              {i.status === "pending" && <span className="size-3.5 shrink-0 rounded-full border border-muted-foreground/40" />}
              {i.status === "done" && <Check className="size-3.5 shrink-0 text-emerald-600" strokeWidth={3} />}
              {i.status === "error" && <X className="size-3.5 shrink-0 text-rose-600" strokeWidth={3} />}
              <span className="min-w-0 flex-1 truncate">{i.name}</span>
              {i.status === "uploading" ? (
                <span className="flex shrink-0 items-center gap-2 text-muted-foreground">
                  <span className="hidden max-w-36 truncate sm:inline">{i.stage}</span>
                  <span className="h-1.5 w-16 overflow-hidden rounded-full bg-violet-200/70"><span className="block h-full rounded-full bg-violet-600 transition-all duration-300" style={{ width: `${i.pct ?? 0}%` }} /></span>
                  <span className="w-8 text-right tabular-nums">{i.pct ?? 0}%</span>
                </span>
              ) : (
                i.message && <span className={cn("shrink-0", i.status === "error" ? "text-rose-600" : "text-muted-foreground")}>{i.message}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      <ul className="mt-5 space-y-2.5 text-sm">
        {["PDF / DOCX supported", "Auto indexed for search", "Added to your repository"].map((t) => (
          <li key={t} className="flex items-center gap-3">
            <Check className="size-4 text-violet-600" strokeWidth={3} /> {t}
          </li>
        ))}
      </ul>
      <ResumeIllustration className="pointer-events-none mt-auto hidden h-36 w-52 self-end lg:block" />
    </div>
  );
}
