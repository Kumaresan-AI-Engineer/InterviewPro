"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, CheckCircle2, ChevronDown, Download, FileText, GitCompare, Layers, Loader2, RefreshCw, Sparkles, Upload, UploadCloud, X } from "lucide-react";
import { toast } from "sonner";
import { Page } from "@/components/common/page";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DiffPanel } from "@/components/resume/diff-view";
import { OriginalViewer } from "@/components/resume/original-viewer";
import { EnhanceIllustration } from "@/components/resume/enhance-illustration";
import { CARD, GRADIENT_BTN } from "@/components/resume/search-cards";
import { cn } from "@/lib/utils";
import { ApiError } from "@/lib/api";
import {
  analyzeJdText, approveVersion, downloadVersion, fetchBlobUrl, listResumes, listTemplates, listVersions, requestRevision, setDefaultTemplate, startEnhance, uploadJd, uploadTemplate,
  waitForJob, type EnhanceOptions, type Job,
} from "@/lib/resume-api";
import { getJd, getSkillGap, listSavedJds, uploadResumeStream } from "@/lib/resume-upload-api";

const errMsg = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong");
const OPTIONS: { key: keyof EnhanceOptions; label: string }[] = [
  { key: "tailor", label: "Tailor to job description" },
  { key: "improve_summary", label: "Improve professional summary" },
  { key: "optimize_skills", label: "Optimize skills & keywords" },
  { key: "enhance_experience", label: "Enhance work experience wording" },
];
type Tab = "configure" | "generated" | "original" | "changes";
const TABS: { id: Tab; label: string; icon: React.ElementType }[] = [
  { id: "configure", label: "Upload & Configure", icon: UploadCloud },
  { id: "generated", label: "Generated Preview", icon: FileText },
  { id: "original", label: "Original Upload", icon: FileText },
  { id: "changes", label: "What Changed", icon: ArrowLeftRight },
];
const size = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);

function FileChip({ name, meta, onClear, ok }: { name: string; meta?: string; onClear?: () => void; ok?: boolean }) {
  const pdf = /\.pdf$/i.test(name);
  return (
    <div className="flex w-full items-center gap-3 rounded-xl border bg-card px-3 py-2.5 text-left shadow-sm">
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-md text-[10px] font-bold text-white", pdf ? "bg-rose-500" : "bg-blue-600")}>{pdf ? "PDF" : "DOC"}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{name}</span>
        <span className="block text-xs text-muted-foreground">{meta}{ok ? " · added to the repository" : ""}</span>
      </span>
      {onClear && (
        <button type="button" aria-label="Remove" onClick={onClear} className="text-muted-foreground hover:text-foreground">
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

function SectionTitle({ icon: Icon, children }: { icon: React.ElementType; children: React.ReactNode }) {
  return (
    <h3 className="flex items-center gap-3 text-[17px] font-semibold">
      <span className="grid size-9 place-items-center rounded-xl bg-violet-100 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300">
        <Icon className="size-5" />
      </span>
      {children}
    </h3>
  );
}

function Inner() {
  const params = useSearchParams();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("configure");
  const [resumeId, setResumeId] = useState(params.get("resume") ?? "");
  const [jdId, setJdId] = useState(params.get("jd") ?? "");
  const [jdFile, setJdFile] = useState<File | null>(null);
  const [jdText, setJdText] = useState("");
  const [savedOpen, setSavedOpen] = useState(false);
  const [confirm, setConfirm] = useState<Record<string, { on: boolean; where: string }>>({});
  const [template, setTemplate] = useState<string>("");
  const [opts, setOpts] = useState<EnhanceOptions>({ tailor: true, improve_summary: true, optimize_skills: true, enhance_experience: true });
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<Job | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [instr, setInstr] = useState("");
  const [up, setUp] = useState<{ file: File; pct: number; stage: string; done: boolean } | null>(null);
  const [drag, setDrag] = useState(false);
  const jdRef = useRef<HTMLInputElement>(null);
  const tplRef = useRef<HTMLInputElement>(null);
  const resRef = useRef<HTMLInputElement>(null);

  const resumes = useQuery({ queryKey: ["resumes"], queryFn: listResumes });
  const templates = useQuery({ queryKey: ["templates"], queryFn: listTemplates });
  const savedJds = useQuery({ queryKey: ["saved-jds"], queryFn: listSavedJds });
  const versions = useQuery({ queryKey: ["versions", resumeId], queryFn: () => listVersions(resumeId), enabled: !!resumeId });
  const activeV = versions.data?.items.find((v) => v.id === active);
  const selected = resumes.data?.items.find((r) => r.id === resumeId);
  const savedJd = savedJds.data?.items.find((j) => j.id === jdId);
  const gap = useQuery({ queryKey: ["skill-gap", resumeId, jdId], queryFn: () => getSkillGap(resumeId, jdId), enabled: !!resumeId && !!jdId });

  // whenever a saved / uploaded / pre-selected JD is active, show its text in the box (never an empty box)
  useEffect(() => {
    if (!jdId) return;
    let dead = false;
    getJd(jdId).then((j) => { if (!dead) setJdText(j.text); }).catch(() => {});
    return () => { dead = true; };
  }, [jdId]);

  async function pickJd(f: File) {
    setJdFile(f);
    try {
      const r = await uploadJd(f);
      setJdId(r.id);
      if (r.text) setJdText(r.text);
      qc.invalidateQueries({ queryKey: ["saved-jds"] });
    } catch (e) {
      setJdFile(null);
      toast.error(errMsg(e));
    }
  }

  async function checkFit() {
    try {
      setJdId((await analyzeJdText(jdText.trim())).id);
      qc.invalidateQueries({ queryKey: ["saved-jds"] });
    } catch (e) {
      toast.error(errMsg(e));
    }
  }

  useEffect(() => {
    if (!resumeId || !active || !activeV || activeV.kind === "original") return;
    let url: string | null = null;
    fetchBlobUrl(`/resumes/${resumeId}/versions/${active}/download?format=pdf`).then((u) => { url = u; setPdfUrl(u); }).catch(() => {});
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [resumeId, active, activeV?.kind, activeV?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  async function pickResume(files: FileList | File[] | null) {
    const f = Array.from(files ?? []).find((x) => /\.(pdf|docx)$/i.test(x.name));
    if (!f) return toast.error("Choose a PDF or DOCX resume");
    setUp({ file: f, pct: 0, stage: "Uploading", done: false });
    setActive(null);
    try {
      const r = await uploadResumeStream(f, (p) => setUp((u) => (u ? { ...u, pct: p.pct, stage: p.stage } : u)));
      setResumeId(r.id);
      setUp({ file: f, pct: 100, stage: "Done", done: true });
      await qc.invalidateQueries({ queryKey: ["resumes"] });
    } catch (e) {
      setUp(null);
      toast.error(errMsg(e));
    }
  }

  async function track(jobId: string) {
    const done = await waitForJob(jobId, setJob);
    await qc.invalidateQueries({ queryKey: ["versions", resumeId] });
    if (done.status === "succeeded" && done.version_id) {
      setActive(done.version_id);
      setTab("generated");
      toast.success("Draft ready — preview and download below");
    } else toast.error(done.error ?? "Enhancement failed");
  }

  async function generate() {
    setBusy(true);
    setJob(null);
    try {
      let jd = jdId;
      if (!jd && jdText.trim().length >= 20) jd = (await analyzeJdText(jdText.trim())).id;
      if (!jd) throw new ApiError(0, "Add a job description first");
      setJdId(jd);
      qc.invalidateQueries({ queryKey: ["saved-jds"] });
      const allRoles = (gap.data?.roles ?? []).map((r) => r.index);
      const confirmed_skills = Object.entries(confirm).filter(([, v]) => v.on).map(([skill, v]) => ({ skill, roles: v.where === "skills" ? [] : v.where === "all" ? allRoles : [Number(v.where)] }));
      const { job_id } = await startEnhance(resumeId, { jd_id: jd, template: template || undefined, confirmed_skills, ...opts });
      await track(job_id);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function revise() {
    if (!active) return;
    setBusy(true);
    try {
      const { job_id } = await requestRevision(resumeId, active, instr);
      setInstr("");
      await track(job_id);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function approve() {
    if (!active) return;
    setBusy(true);
    try {
      await approveVersion(resumeId, active);
      await qc.invalidateQueries({ queryKey: ["versions", resumeId] });
      toast.success("Approved — now the official version; indexing queued");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function addTemplate(f: File | null) {
    if (!f) return;
    try {
      const t = await uploadTemplate(f);
      await qc.invalidateQueries({ queryKey: ["templates"] });
      setTemplate(t.id);
      toast.success(`Template "${t.name}" uploaded (${t.spec.font}, ${t.spec.size}pt)`);
    } catch (e) {
      toast.error(errMsg(e));
    }
  }

  const tplSel = templates.data?.items.find((t) => t.id === template);
  const defaultTpl = templates.data?.items.find((t) => t.is_default);
  const uploading = !!up && !up.done;
  const can = !!resumeId && !uploading && (!!jdId || jdText.trim().length >= 20) && !busy;
  const hasDiff = !!activeV && activeV.kind !== "original";

  return (
    <Page>
      <div className="relative mb-5 overflow-hidden rounded-2xl border border-violet-100 bg-gradient-to-r from-violet-50/70 via-white to-violet-50/50 p-5 dark:border-violet-500/20 dark:from-violet-500/10 dark:via-card dark:to-violet-500/5">
        <div className="flex items-start gap-4">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-violet-100 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300">
            <Sparkles className="size-7" />
          </span>
          <div className="max-w-3xl">
            <p className="eyebrow">Resume</p>
            <h1 className="text-[1.75rem] font-semibold leading-tight tracking-tight">Enhance Resume</h1>
            <p className="mt-1 text-sm text-muted-foreground">Update creates a separate JD-tailored version. The original is never changed, and nothing is added that is not already in the resume.</p>
          </div>
        </div>
        <EnhanceIllustration className="pointer-events-none absolute right-4 top-2 hidden h-28 w-72 lg:block" />
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {TABS.map((t) => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)} className={cn("flex h-14 items-center justify-center gap-2.5 rounded-xl text-[15px] font-semibold transition-all", tab === t.id ? GRADIENT_BTN : "bg-card shadow-sm ring-1 ring-border hover:bg-muted/50")}>
            <t.icon className="size-5" /> {t.label}
          </button>
        ))}
      </div>

      {tab === "configure" && (
        <div className="rounded-2xl border bg-card/60 p-5 shadow-sm">
          <div className="grid gap-5 lg:grid-cols-[1fr_1.4fr]">
            <div className={cn(CARD, "p-4")}>
              <input ref={resRef} type="file" accept=".pdf,.docx" className="hidden" onChange={(e) => { void pickResume(e.target.files); e.target.value = ""; }} />
              <div
                role="button"
                tabIndex={0}
                onClick={() => !uploading && resRef.current?.click()}
                onKeyDown={(e) => e.key === "Enter" && !uploading && resRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => { e.preventDefault(); setDrag(false); void pickResume(e.dataTransfer.files); }}
                className={cn("flex min-h-72 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-violet-300 bg-violet-50/50 p-5 text-center transition-colors hover:bg-violet-100/50 dark:border-violet-500/40 dark:bg-violet-500/10", drag && "border-violet-500 bg-violet-100")}
              >
                {uploading ? <Loader2 className="size-9 animate-spin text-violet-600" /> : <UploadCloud className="size-10 text-violet-600" />}
                <p className="text-lg font-semibold">Upload Resume</p>
                <p className="text-sm text-muted-foreground">Drag &amp; drop your resume here or click to browse</p>
                <div className="flex gap-2">
                  {["PDF", "DOCX"].map((x) => (
                    <span key={x} className="flex items-center gap-1 rounded-md border bg-background px-2.5 py-1 text-xs text-muted-foreground">
                      <Upload className="size-3" /> {x}
                    </span>
                  ))}
                </div>
                {(up || selected) && (
                  <div className="mt-2 w-full space-y-2" onClick={(e) => e.stopPropagation()}>
                    <FileChip name={up?.file.name ?? selected!.filename} meta={up ? size(up.file.size) : `${selected!.ext.toUpperCase()} · ${selected!.candidate_name}`} ok={!!up?.done} onClear={uploading ? undefined : () => { setUp(null); setResumeId(""); setActive(null); }} />
                    {uploading && (
                      <div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-violet-200/70">
                          <div className="h-full rounded-full bg-gradient-to-r from-violet-600 to-indigo-600 transition-all duration-300" style={{ width: `${up.pct}%` }} />
                        </div>
                        <p className="mt-1 flex justify-between text-xs text-muted-foreground"><span>{up.stage}</span><span className="tabular-nums">{up.pct}%</span></p>
                      </div>
                    )}
                  </div>
                )}
              </div>
              {!!resumes.data?.items.length && (
                <label className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="shrink-0">or choose from the repository</span>
                  <select className="h-8 min-w-0 flex-1 rounded-lg border bg-background px-2 text-sm text-foreground" value={resumeId} onChange={(e) => { setResumeId(e.target.value); setUp(null); setActive(null); setJob(null); }}>
                    <option value="">Select a resume…</option>
                    {resumes.data.items.map((r) => <option key={r.id} value={r.id}>{r.candidate_name} — {r.filename}</option>)}
                  </select>
                </label>
              )}
            </div>

            <div className={cn(CARD, "p-5")}>
              <SectionTitle icon={FileText}>Job Description</SectionTitle>
              <input ref={jdRef} type="file" accept=".pdf,.docx,.txt" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void pickJd(f); }} />
              <div className="mt-4 grid gap-4 md:grid-cols-[1fr_230px]">
                <Textarea rows={9} className="min-h-52 rounded-xl bg-background" placeholder="Paste the job description here…" value={jdText} onChange={(e) => { setJdText(e.target.value); if (jdId) { setJdId(""); setJdFile(null); setConfirm({}); } }} maxLength={40000} />
                <div className="flex flex-col items-center justify-center gap-3 text-sm">
                  <span className="text-muted-foreground">or</span>
                  {jdFile ? (
                    <FileChip name={jdFile.name} meta={size(jdFile.size)} onClear={() => { setJdFile(null); setJdId(""); setJdText(""); setConfirm({}); }} />
                  ) : (
                    <Button variant="outline" className="h-10 w-full rounded-xl bg-background" onClick={() => jdRef.current?.click()}><Upload /> Upload JD (PDF, DOCX, TXT)</Button>
                  )}
                  <button type="button" className="flex items-center gap-1 font-medium text-violet-600 underline underline-offset-2" onClick={() => setSavedOpen((o) => !o)}>
                    Use saved JD template <ChevronDown className={cn("size-4 transition-transform", savedOpen && "rotate-180")} />
                  </button>
                </div>
              </div>
              {jdId && !jdFile && (
                <div className="mt-3">
                  <FileChip name={savedJd?.title ?? gap.data?.jd_title ?? "Saved job description"} meta="saved job description" onClear={() => { setJdId(""); setJdText(""); setConfirm({}); }} />
                </div>
              )}
              {savedOpen && (
                <ul className="mt-3 max-h-56 space-y-1.5 overflow-auto rounded-xl border bg-background p-2">
                  {!savedJds.data?.items.length && <li className="px-2 py-3 text-center text-xs text-muted-foreground">No saved job descriptions yet. Paste or upload one and it will appear here.</li>}
                  {savedJds.data?.items.map((j) => (
                    <li key={j.id}>
                      <button type="button" onClick={() => { setJdId(j.id); setJdFile(null); setConfirm({}); setSavedOpen(false); }} className="w-full rounded-lg px-3 py-2 text-left hover:bg-violet-50 dark:hover:bg-violet-500/10">
                        <span className="block text-sm font-medium">{j.title}</span>
                        <span className="block truncate text-xs text-muted-foreground">{j.preview}</span>
                        {j.skills.length > 0 && <span className="mt-1 block text-[11px] text-violet-700 dark:text-violet-300">{j.skills.join(" · ")}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {!jdId && jdText.trim().length >= 20 && !!resumeId && (
            <p className="mt-4 text-sm text-muted-foreground">
              <button type="button" className="font-medium text-violet-600 underline underline-offset-2" onClick={checkFit}>Check which JD skills this resume is missing</button>
            </p>
          )}
          {gap.data && (gap.data.missing_required.length > 0 || gap.data.missing_preferred.length > 0) && (
            <div className={cn(CARD, "mt-5 p-5")}>
              <SectionTitle icon={CheckCircle2}>JD skills this resume does not show</SectionTitle>
              <p className="mt-2 text-sm text-muted-foreground">
                Update never invents skills and never changes what a project was built with. If the candidate <b>really has used</b> one of these, tick it and choose where: it is then added to the
                Skills section (and to the project you pick) as the candidate&apos;s own statement. Leave the rest unticked.
              </p>
              <ul className="mt-3 grid gap-2 md:grid-cols-2">
                {[...gap.data.missing_required.map((k) => ({ k, req: true })), ...gap.data.missing_preferred.map((k) => ({ k, req: false }))].map(({ k, req }) => {
                  const c = confirm[k] ?? { on: false, where: "skills" };
                  return (
                    <li key={k} className="flex flex-wrap items-center gap-2 rounded-xl border bg-background px-3 py-2 text-sm">
                      <label className="flex items-center gap-2">
                        <input type="checkbox" className="size-4 accent-violet-600" checked={c.on} onChange={(e) => setConfirm((p) => ({ ...p, [k]: { ...c, on: e.target.checked } }))} />
                        <span className="font-medium">{k}</span>
                      </label>
                      <span className={cn("rounded px-1.5 py-0.5 text-[11px]", req ? "bg-rose-500/10 text-rose-700" : "bg-muted text-muted-foreground")}>{req ? "required" : "preferred"}</span>
                      {c.on && (
                        <select aria-label={`Where ${k} was used`} className="ml-auto h-8 min-w-0 max-w-48 rounded-lg border bg-background px-2 text-xs" value={c.where} onChange={(e) => setConfirm((p) => ({ ...p, [k]: { ...c, where: e.target.value } }))}>
                          <option value="skills">Skills section only</option>
                          <option value="all">Skills + every project</option>
                          {gap.data.roles.map((r) => <option key={r.index} value={String(r.index)}>Skills + {r.title.slice(0, 40)}</option>)}
                        </select>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_1.4fr]">
            <div className={cn(CARD, "p-5")}>
              <SectionTitle icon={Layers}>Template</SectionTitle>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <select aria-label="Template" className="h-11 min-w-0 flex-1 rounded-xl border bg-background px-3 text-sm" value={template} onChange={(e) => setTemplate(e.target.value)}>
                  <option value="">Default{defaultTpl ? ` (${defaultTpl.name})` : ""}</option>
                  {templates.data?.items.map((t) => <option key={t.id} value={t.id}>{t.name}{t.builtin ? "" : " (custom)"}</option>)}
                </select>
                <input ref={tplRef} type="file" accept=".docx,.html" className="hidden" onChange={(e) => { void addTemplate(e.target.files?.[0] ?? null); e.target.value = ""; }} />
                <Button variant="outline" className="h-11 rounded-xl bg-background" onClick={() => tplRef.current?.click()}><Upload /> Upload Template</Button>
              </div>
              {tplSel && (
                <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                  {tplSel.spec.font} · {tplSel.spec.size}pt · {tplSel.spec.margin_mm}mm margins
                  {!tplSel.is_default && (
                    <button className="font-medium text-violet-600 underline" onClick={() => setDefaultTemplate(tplSel.id).then(() => qc.invalidateQueries({ queryKey: ["templates"] })).then(() => toast.success("Default template updated")).catch((e) => toast.error(errMsg(e)))}>Set as default</button>
                  )}
                  {!tplSel.builtin && (
                    <button className="font-medium text-violet-600 underline" onClick={async () => { const u = await fetchBlobUrl(`/templates/${tplSel.id}/preview`); window.open(u, "_blank"); }}>Preview</button>
                  )}
                </p>
              )}
            </div>
            <div className={cn(CARD, "p-5")}>
              <SectionTitle icon={Sparkles}>Enhancement Options</SectionTitle>
              <div className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
                {OPTIONS.map((o) => (
                  <label key={o.key} className="flex cursor-pointer items-center gap-3 text-[15px]">
                    <input type="checkbox" className="size-5 rounded accent-violet-600" checked={opts[o.key]} onChange={(e) => setOpts((p) => ({ ...p, [o.key]: e.target.checked }))} /> {o.label}
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-col items-center gap-2">
            <Button className={cn("h-12 rounded-xl px-10 text-[15px]", GRADIENT_BTN)} disabled={!can} onClick={generate}>
              {busy ? <Loader2 className="animate-spin" /> : <Sparkles />} Update — generate enhanced resume
            </Button>
            {job && <p className={cn("text-xs", job.status === "failed" ? "text-destructive" : "text-muted-foreground")}>{job.status === "failed" ? job.error : `Status: ${job.status}${job.trace?.length ? ` · ${job.trace.map((t) => t.step).join(" → ")}` : ""}`}</p>}
            {!can && !busy && <p className="text-xs text-muted-foreground">{!resumeId ? "Upload or choose a resume" : uploading ? "Waiting for the upload to finish…" : "Add a job description (paste, upload or saved)"} to continue.</p>}
          </div>
        </div>
      )}

      {tab === "generated" && (
        <div className="space-y-4">
          {busy && !activeV && (
            <p className={cn(CARD, "flex items-center gap-3 p-5 text-sm")}>
              <Loader2 className="size-5 animate-spin text-violet-600" /> Generating your enhanced resume… {job?.trace?.length ? job.trace.map((t) => t.step).join(" → ") : job?.status ?? "queued"}
            </p>
          )}
          <div className={cn(CARD, "p-4")}>
            {pdfUrl && hasDiff ? <iframe title="Generated resume preview" src={`${pdfUrl}#toolbar=0&navpanes=0`} className="h-[600px] w-full rounded-lg border" /> : <p className="grid h-48 place-items-center text-sm text-muted-foreground">Generate or pick a version below to preview it.</p>}
          </div>
          {hasDiff && activeV && (
            <div className={cn(CARD, "space-y-3 p-4")}>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium">{activeV.label}</p>
                <span className={cn("rounded-md px-2 py-0.5 text-xs", activeV.status === "approved" ? "bg-emerald-500/10 text-emerald-600" : "bg-amber-500/10 text-amber-700")}>{activeV.status.replace("_", " ")}</span>
                <div className="ml-auto flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => setTab("changes")}><GitCompare /> View changes</Button>
                  {(["pdf", "docx"] as const).map((f) => <Button key={f} size="sm" variant="outline" onClick={() => downloadVersion(resumeId, activeV.id, f).catch((e) => toast.error(errMsg(e)))}><Download /> {f.toUpperCase()}</Button>)}
                </div>
              </div>
              {activeV.kind === "enhanced" && activeV.status !== "approved" && (
                <>
                  <Textarea rows={2} className="rounded-xl bg-background" placeholder="Request changes, e.g. “Lead the summary with FastAPI”" value={instr} onChange={(e) => setInstr(e.target.value)} />
                  <div className="flex gap-2">
                    <Button variant="outline" disabled={busy || instr.trim().length < 3} onClick={revise}><RefreshCw /> Request revision</Button>
                    <Button className={GRADIENT_BTN} disabled={busy} onClick={approve}><CheckCircle2 /> Approve as final</Button>
                  </div>
                  <p className="text-xs text-muted-foreground">Drafts are downloadable now. Approval makes this the official version and adds it to the search index.</p>
                </>
              )}
            </div>
          )}
          {versions.data && versions.data.items.length > 0 && (
            <div className={cn(CARD, "p-4")}>
              <p className="mb-2 text-sm font-semibold">Version history</p>
              <ul className="divide-y text-sm">
                {versions.data.items.map((v) => (
                  <li key={v.id}>
                    <button className={cn("flex w-full items-center gap-2 py-2 text-left", active === v.id && "font-medium text-violet-600")} onClick={() => { setActive(v.id); setTab(v.kind === "original" ? "original" : "generated"); }}>
                      <span className="flex-1">{v.label}</span><span className="text-xs text-muted-foreground">{v.kind} · {v.status.replace("_", " ")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {tab === "original" && (
        <div className={cn(CARD, "p-4")}>
          {resumeId && selected ? <OriginalViewer key={resumeId} resumeId={resumeId} ext={selected.ext} /> : <p className="grid h-48 place-items-center text-sm text-muted-foreground">Upload or choose a resume first.</p>}
        </div>
      )}

      {tab === "changes" && (
        <div className={cn(CARD, "p-4")}>
          {hasDiff && activeV ? <DiffPanel key={activeV.id} resumeId={resumeId} versionId={activeV.id} /> : <p className="grid h-48 place-items-center text-sm text-muted-foreground">Generate or pick a version to compare it with the upload.</p>}
        </div>
      )}
    </Page>
  );
}

export default function EnhanceResumePage() {
  return (
    <Suspense>
      <Inner />
    </Suspense>
  );
}
