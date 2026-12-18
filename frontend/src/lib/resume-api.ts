import { API_URL, ApiError, api, get, post, upload } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export type Breakdown = Record<"skills" | "experience" | "responsibilities" | "keywords", { score: number; weight: number }>;
export type Match = {
  score: number;
  breakdown: Breakdown;
  matched_skills: string[];
  missing_skills: string[];
  missing_preferred: string[];
  experience: { required_years: number | null; candidate_years: number };
  education_info: string;
  scored_by?: "llm" | "heuristic";
  reasons?: Record<string, string>;
  strengths?: string[];
  gaps?: string[];
};
export type ResumeRow = { id: string; candidate_id: string; candidate_name: string; headline?: string; filename: string; ext: string; years: number; skills: string[] };
export type Result = { resume: ResumeRow; match?: Match; matched: boolean | null; evidence?: { section: string; text: string }[] };
export type SearchResponse = {
  mode: "name" | "jd" | "name+jd";
  status: "ok" | "ambiguous" | "no_candidate";
  message?: string;
  threshold?: number;
  reranker?: string;
  embedding?: string;
  results: Result[];
  below_threshold?: Result[];
  candidates?: { id: string; name: string; headline?: string; email?: string; resumes: number }[];
  jd?: { id: string; title: string; required_skills: string[]; preferred_skills: string[]; min_years: number | null; analysis_by?: string };
  vector_store?: string;
  trace?: string[];
};
export type KeywordSuggestions = { missing_required: string[]; missing_preferred: string[]; missing_keywords: string[]; already_present: string[] };
export type Version = { id: string; kind: "original" | "instant" | "enhanced" | "approved"; status: string; label: string; template?: string; keyword_suggestions?: KeywordSuggestions; added_keywords?: string[] };

export const searchResumes = (body: { name?: string; candidate_id?: string; jd_id?: string }) => post<SearchResponse>("/resumes/search", body);
export const uploadJd = (file: File) => {
  const f = new FormData();
  f.append("file", file);
  return upload<{ id: string; text?: string }>("/jd/upload", f);
};
export const analyzeJdText = (text: string) => post<{ id: string }>("/jd/analyze", { text });
export const uploadResume = (file: File) => {
  const f = new FormData();
  f.append("file", file);
  return upload<ResumeRow>("/resumes/upload", f);
};
export const instantGenerate = (resumeId: string, jdId: string, template?: string) => post<Version>(`/resumes/${resumeId}/instant-generate`, { jd_id: jdId, template });
export const listVersions = (resumeId: string) => get<{ items: Version[] }>(`/resumes/${resumeId}/versions`);

/** Authorised download: the token is sent as a header, so the file is fetched as a blob and saved (no public URL exists). */
export async function downloadVersion(resumeId: string, versionId: string, format: "original" | "pdf" | "docx") {
  const token = useAuth.getState().token;
  const res = await fetch(`${API_URL}/resumes/${resumeId}/versions/${versionId}/download?format=${format}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) {
    const j = await res.json().catch(() => null);
    throw new ApiError(res.status, typeof j?.detail === "string" ? j.detail : `Download failed (${res.status})`);
  }
  const cd = res.headers.get("Content-Disposition") ?? "";
  const star = /filename\*=UTF-8''([^;]+)/i.exec(cd)?.[1];
  const name = (star ? decodeURIComponent(star) : /filename="([^"]+)"/.exec(cd)?.[1]) ?? `resume.${format}`;
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export type Template = { id: string; name: string; builtin?: boolean; is_default: boolean; spec: { font: string; size: number; margin_mm: number; page?: string } };
export type Job = { id: string; status: "queued" | "running" | "succeeded" | "failed"; version_id?: string; error?: string; trace?: { step: string; ok?: boolean; attempt?: number; issues?: string[] }[] };
export type EnhanceOptions = { tailor: boolean; improve_summary: boolean; optimize_skills: boolean; enhance_experience: boolean };

export const listResumes = () => get<{ items: ResumeRow[] }>("/resumes");
export const listTemplates = () => get<{ items: Template[] }>("/templates");
export const uploadTemplate = (file: File) => {
  const f = new FormData();
  f.append("file", file);
  return upload<Template>("/templates/upload", f);
};
export const setDefaultTemplate = (id: string) => api<{ default: string }>(`/templates/${id}/default`, { method: "PUT" });
export type ConfirmedSkill = { skill: string; roles: number[] };
export const startEnhance = (resumeId: string, body: { jd_id: string; template?: string; confirmed_skills?: ConfirmedSkill[] } & Partial<EnhanceOptions>) => post<{ job_id: string }>(`/resumes/${resumeId}/enhance`, body);
export const requestRevision = (resumeId: string, version_id: string, instructions: string) => post<{ job_id: string }>(`/resumes/${resumeId}/request-revision`, { version_id, instructions });
export const approveVersion = (resumeId: string, version_id: string) => post<{ indexing_job_id: string }>(`/resumes/${resumeId}/approve`, { version_id });
export const jobStatus = (id: string, wait = 0) => get<Job>(`/jobs/${id}/status`, wait ? { wait } : undefined);
export const versionPreviewText = (resumeId: string, versionId: string) => get<{ text?: string }>(`/resumes/${resumeId}/versions/${versionId}/preview`);

/** Long-poll: each request waits on the server (up to 25 s) until the job finishes, so a normal Update needs 1-2 status calls instead of one per second. */
export async function waitForJob(id: string, onTick?: (j: Job) => void): Promise<Job> {
  for (let i = 0; i < 12; i++) {
    const j = await jobStatus(id, 25);
    onTick?.(j);
    if (j.status === "succeeded" || j.status === "failed") return j;
  }
  throw new ApiError(0, "The job is taking too long. Check the version list again shortly.");
}

/** Authorised blob URL for inline preview (iframe); the caller must revoke it. */
export async function fetchBlobUrl(path: string): Promise<string> {
  const token = useAuth.getState().token;
  const res = await fetch(`${API_URL}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new ApiError(res.status, `Preview failed (${res.status})`);
  return URL.createObjectURL(await res.blob());
}
