"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { ChevronDown, Download, FileText, GitCompare, Loader2, Search, Sparkles, Zap } from "lucide-react";
import { toast } from "sonner";
import { Page, PageHeader } from "@/components/common/page";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ApiError } from "@/lib/api";
import { AddResumeCard, GRADIENT_BTN, SearchCandidatesCard, type UploadItem } from "@/components/resume/search-cards";
import { DraftsList } from "@/components/resume/drafts-list";
import { listDrafts } from "@/lib/resume-drafts-api";
import { uploadResumeStream } from "@/lib/resume-upload-api";
import { DiffDialog } from "@/components/resume/diff-view";
import { analyzeJdText, downloadVersion, instantGenerate, listTemplates, searchResumes, setDefaultTemplate, uploadJd, uploadTemplate, type KeywordSuggestions, type Result, type SearchResponse } from "@/lib/resume-api";

const errMsg = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong");

function scoreTone(s: number) {
  return s >= 75 ? "text-emerald-600 bg-emerald-500/10" : s >= 50 ? "text-amber-600 bg-amber-500/10" : "text-rose-600 bg-rose-500/10";
}

function ResultRow({ r, jdId, template }: { r: Result; jdId?: string; template?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [sugg, setSugg] = useState<KeywordSuggestions | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const [diffOpen, setDiffOpen] = useState(false);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const m = r.match;
  return (
    <div className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-center gap-3 p-4">
        <div className="grid size-10 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
          {r.resume.candidate_name.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{r.resume.candidate_name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {r.resume.headline || "Resume"} · {r.resume.years ? `${r.resume.years} yrs` : "experience n/a"} · {r.resume.filename}
          </p>
        </div>
        {m ? (
          <span className={cn("rounded-lg px-2.5 py-1 text-sm font-semibold tabular-nums", scoreTone(m.score))}>{r.matched === false ? "Not matched · " : ""}{m.score}%</span>
        ) : null}
        <Button variant="outline" size="sm" onClick={() => setOpen((o) => !o)}>
          <ChevronDown className={cn("transition-transform", open && "rotate-180")} /> Details
        </Button>
        <Button variant="outline" size="sm" disabled={busy} onClick={() => run(() => downloadVersion(r.resume.id, "original", "original"))}>
          <Download /> Download
        </Button>
        {jdId && (
          <Button size="sm" onClick={() => router.push(`/enhance-resume?resume=${r.resume.id}&jd=${jdId}`)}>
            <Sparkles /> Update
          </Button>
        )}
        <Button
          size="sm"
          variant={r.matched === false ? "default" : "secondary"}
          disabled={busy || !jdId}
          title={jdId ? undefined : "Instant uses a job description — upload a JD and search again"}
          onClick={() => run(async () => { const v = await instantGenerate(r.resume.id, jdId!, template || undefined); setDraft(v.id); setSugg(v.keyword_suggestions ?? null); setAdded(v.added_keywords ?? []); await downloadVersion(r.resume.id, v.id, "pdf"); toast.success("Instant draft downloaded (PDF). DOCX is available below."); })}
        >
          {busy ? <Loader2 className="animate-spin" /> : <Zap />} Instant
        </Button>
      </div>
      {draft && (
        <div className="flex flex-wrap items-center gap-2 border-t bg-amber-500/5 px-4 py-2.5 text-sm">
          <span className="font-medium text-amber-700 dark:text-amber-400">DRAFT — INSTANT VERSION</span>
          <span className="text-muted-foreground">ordered for the JD, built only from this resume&apos;s existing content</span>
          <div className="ml-auto flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setDiffOpen(true)}>
              <GitCompare /> View changes
            </Button>
            {(["pdf", "docx"] as const).map((f) => (
              <Button key={f} size="sm" variant="outline" onClick={() => run(() => downloadVersion(r.resume.id, draft, f))}>
                <FileText /> {f.toUpperCase()}
              </Button>
            ))}
          </div>
        </div>
      )}
      <DiffDialog resumeId={r.resume.id} versionId={draft} open={diffOpen} onOpenChange={setDiffOpen} />
      {draft && sugg && (
        <div className="space-y-2 border-t px-4 py-3 text-sm">
          {added.length > 0 && (
            <>
              <p className="font-medium">Keywords added from the JD <span className="font-normal text-amber-700 dark:text-amber-400">— not found in the original resume. Verify you have these skills before sharing.</span></p>
              <div className="flex flex-wrap gap-1.5">
                {added.map((k) => <span key={k} className="rounded-md bg-primary/10 px-2 py-0.5 text-xs text-primary">{k}</span>)}
              </div>
            </>
          )}
          {sugg.missing_keywords.length > 0 && (
            <p className="text-xs text-muted-foreground">Other JD terms not added: {sugg.missing_keywords.join(", ")}</p>
          )}
          {!added.length && !sugg.missing_keywords.length && <p className="text-xs text-muted-foreground">The resume already covers every JD skill.</p>}
          <p className="text-xs text-muted-foreground">Click <b>Update</b> to also reword the summary and experience for the JD.</p>
        </div>
      )}
      {open && (
        <div className="space-y-3 border-t p-4 text-sm">
          {m && (
            <>
              <div className="grid gap-2 sm:grid-cols-4">
                {Object.entries(m.breakdown).map(([k, v]) => (
                  <div key={k} className="rounded-lg bg-muted/50 p-2.5">
                    <p className="text-xs capitalize text-muted-foreground">{k} · weight {v.weight}%</p>
                    <p className="text-lg font-semibold tabular-nums">{v.score}%</p>
                  </div>
                ))}
              </div>
              {m.reasons && Object.keys(m.reasons).length > 0 && (
                <p className="text-xs text-muted-foreground">Scored by {m.scored_by}: experience — {m.reasons.experience}; responsibilities — {m.reasons.responsibilities}</p>
              )}
              {m.strengths?.length ? <p><span className="font-medium">Strengths:</span> {m.strengths.join(", ")}</p> : null}
              {m.gaps?.length ? <p><span className="font-medium">Gaps:</span> {m.gaps.join(", ")}</p> : null}
              <p><span className="font-medium">Matched:</span> {m.matched_skills.join(", ") || "—"}</p>
              <p><span className="font-medium">Missing required:</span> {m.missing_skills.join(", ") || "none"}</p>
              {m.missing_preferred.length > 0 && <p><span className="font-medium">Missing preferred:</span> {m.missing_preferred.join(", ")}</p>}
              <p className="text-xs text-muted-foreground">
                Experience: {m.experience.candidate_years} yrs{m.experience.required_years ? ` vs ${m.experience.required_years}+ required` : ""}. Education is shown for information and is not scored.
                {m.education_info ? ` (${m.education_info})` : ""}
              </p>
            </>
          )}
          {r.evidence?.map((e, i) => (
            <p key={i} className="rounded-md border-l-2 border-primary/40 bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground"><b className="capitalize">{e.section}:</b> {e.text}</p>
          ))}
          <p className="text-xs text-muted-foreground">Skills: {r.resume.skills.slice(0, 14).join(", ")}</p>
        </div>
      )}
    </div>
  );
}

const POOL = 2; // files uploaded in parallel (each upload parses, chunks and embeds the resume)

export default function SearchResumePage() {
  const [tab, setTab] = useState<"search" | "drafts">("search");
  const [name, setName] = useState("");
  const [jd, setJd] = useState<File | null>(null);
  const [jdText, setJdText] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<SearchResponse | null>(null);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [template, setTemplate] = useState("");
  const qc = useQueryClient();
  const templates = useQuery({ queryKey: ["templates"], queryFn: listTemplates });
  const drafts = useQuery({ queryKey: ["drafts"], queryFn: listDrafts });
  const tplSel = templates.data?.items.find((t) => t.id === template);

  // One unified search: a name filters to that candidate; with no name the whole repository is searched. At least one input is required.
  const jdReady = !!jd || jdText.trim().length >= 20;
  const can = !!name.trim() || jdReady;

  async function run(candidateId?: string) {
    setBusy(true);
    try {
      const jd_id = jd ? (await uploadJd(jd)).id : jdText.trim().length >= 20 ? (await analyzeJdText(jdText.trim())).id : undefined;
      setRes(await searchResumes({ name: name.trim() || undefined, candidate_id: candidateId, jd_id }));
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  /** Multi-select upload: every file is validated, parsed, embedded and indexed on its own; one bad file never stops the others. */
  async function addResumes(files: File[]) {
    setUploading(true);
    const patch = (n: number, p: Partial<UploadItem>) => setUploads((u) => u.map((x, i) => (i === n ? { ...x, ...p } : x)));
    setUploads(files.map((f) => ({ name: f.name, status: "pending" as const })));
    let next = 0;
    let ok = 0;
    const worker = async () => {
      while (next < files.length) {
        const n = next++;
        patch(n, { status: "uploading" });
        try {
          const r = await uploadResumeStream(files[n], (pr) => patch(n, { pct: pr.pct, stage: pr.stage }));
          ok++;
          patch(n, { status: "done", pct: 100, message: `${r.candidate_name}` });
        } catch (e) {
          patch(n, { status: "error", message: errMsg(e) });
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(POOL, files.length) }, worker));
    setUploading(false);
    await qc.invalidateQueries({ queryKey: ["resumes"] });
    if (ok) toast.success(`${ok} of ${files.length} resume${files.length > 1 ? "s" : ""} added to the repository`);
    else toast.error("No resume could be added");
  }

  async function addTemplate(f: File) {
    try {
      const t = await uploadTemplate(f);
      await qc.invalidateQueries({ queryKey: ["templates"] });
      setTemplate(t.id);
      toast.success(`Template "${t.name}" uploaded`);
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  return (
    <Page>
      <PageHeader eyebrow="Resume" title="Search resume" description="Find candidates by name, by job description, or both. Matched resumes and instant drafts are downloadable straight away." />

      <div className="mb-5 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => setTab("search")}
          className={cn("flex h-12 items-center gap-2 rounded-xl px-6 text-[15px] font-semibold transition-all", tab === "search" ? GRADIENT_BTN : "bg-card text-foreground shadow-sm ring-1 ring-border hover:bg-muted/50")}
        >
          <Search className="size-5" /> Search &amp; Match
        </button>
        <button
          type="button"
          onClick={() => setTab("drafts")}
          className={cn("flex h-12 items-center gap-2 rounded-xl px-6 text-[15px] font-semibold transition-all", tab === "drafts" ? GRADIENT_BTN : "bg-card text-foreground shadow-sm ring-1 ring-border hover:bg-muted/50")}
        >
          <Zap className="size-5" /> Instant Drafts
          {!!drafts.data?.items.length && <span className={cn("rounded-full px-2 py-0.5 text-xs", tab === "drafts" ? "bg-white/25" : "bg-violet-100 text-violet-700")}>{drafts.data.items.length}</span>}
        </button>
      </div>

      {tab === "drafts" ? (
        <DraftsList />
      ) : (
        <>
          <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
            <SearchCandidatesCard
              name={name}
              onName={setName}
              jd={jd}
              onJd={setJd}
              jdText={jdText}
              onJdText={setJdText}
              templates={templates.data?.items ?? []}
              template={template}
              onTemplate={setTemplate}
              onUploadTemplate={addTemplate}
              canSetDefault={!!tplSel && !tplSel.is_default}
              onSetDefault={() => tplSel && setDefaultTemplate(tplSel.id).then(() => qc.invalidateQueries({ queryKey: ["templates"] })).then(() => toast.success("Default template updated")).catch((err) => toast.error(errMsg(err)))}
              onSearch={() => run()}
              busy={busy}
              can={can}
            />
            <AddResumeCard onFiles={addResumes} uploading={uploading} items={uploads} />
          </div>

          {res && (
            <section className="mt-6 space-y-3">
              {res.jd && (
                <p className="text-xs text-muted-foreground">
                  JD: <b>{res.jd.title || "untitled"}</b> · required: {res.jd.required_skills.join(", ") || "—"}{res.jd.min_years ? ` · ${res.jd.min_years}+ yrs` : ""} · threshold {res.threshold}% · JD analysed by: {res.jd.analysis_by ?? "heuristic"} · vectors: {res.vector_store} ({res.embedding}) · reranker: {res.reranker} · flow: {res.trace?.join(" → ")}
                </p>
              )}
              {res.status === "no_candidate" && <p className="rounded-lg border p-4 text-sm">{res.message}</p>}
              {res.status === "ambiguous" && (
                <div className="rounded-lg border p-4">
                  <p className="mb-2 text-sm font-medium">{res.message}</p>
                  <div className="flex flex-wrap gap-2">
                    {res.candidates?.map((c) => (
                      <Button key={c.id} variant="outline" onClick={() => run(c.id)}>{c.name}{c.headline ? ` · ${c.headline}` : ""}</Button>
                    ))}
                  </div>
                </div>
              )}
              {res.status === "ok" && (
                <>
                  <h2 className="text-sm font-semibold">Search results <span className="font-normal text-muted-foreground">· {res.results.length} found</span></h2>
                  {res.results.length === 0 && <p className="rounded-lg border p-4 text-sm text-muted-foreground">No resume reaches the {res.threshold}% threshold.{res.below_threshold?.length ? " Closest candidates are listed below." : ""}</p>}
                  {res.results.map((r) => <ResultRow key={r.resume.id} r={r} jdId={res.jd?.id} template={template} />)}
                  {!!res.below_threshold?.length && (
                    <>
                      <h3 className="pt-2 text-sm font-semibold text-muted-foreground">Below threshold</h3>
                      {res.below_threshold.map((r) => <ResultRow key={r.resume.id} r={r} jdId={res.jd?.id} template={template} />)}
                    </>
                  )}
                </>
              )}
            </section>
          )}
        </>
      )}
    </Page>
  );
}
