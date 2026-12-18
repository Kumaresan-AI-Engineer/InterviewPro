import { API_URL, ApiError, get } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { ResumeRow } from "@/lib/resume-api";

export type UploadProgress = { stage: string; pct: number };
export type UploadedResume = ResumeRow & { chunks: number };

/**
 * Uploads a resume and reports REAL progress (parse -> save -> embedding batch by batch -> done) read from the API's newline-delimited JSON stream.
 * Rejects with the same message the plain endpoint would give if the file cannot be processed.
 */
export async function uploadResumeStream(file: File, onProgress: (p: UploadProgress) => void): Promise<UploadedResume> {
  const token = useAuth.getState().token;
  const form = new FormData();
  form.append("file", file);
  onProgress({ stage: "Uploading", pct: 1 });
  let res: Response;
  try {
    res = await fetch(`${API_URL}/resumes/upload?stream=true`, { method: "POST", body: form, headers: token ? { Authorization: `Bearer ${token}` } : {} });
  } catch {
    throw new ApiError(0, "Cannot reach the API server. Check that the backend is running.");
  }
  if (!res.ok || !res.body) {
    const j = await res.json().catch(() => null);
    throw new ApiError(res.status, typeof j?.detail === "string" ? j.detail : `Upload failed (${res.status})`);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let result: UploadedResume | null = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buf += dec.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const m = JSON.parse(line) as { stage?: string; pct?: number; done?: boolean; resume?: UploadedResume; error?: string; status?: number };
      if (m.error) throw new ApiError(m.status ?? 500, m.error);
      if (m.done && m.resume) result = m.resume;
      else if (typeof m.pct === "number") onProgress({ stage: m.stage ?? "", pct: m.pct });
    }
    if (done) break;
  }
  if (!result) throw new ApiError(500, "The upload ended before the resume was saved.");
  onProgress({ stage: "Done", pct: 100 });
  return result;
}

export type SavedJd = { id: string; title: string; filename?: string | null; preview: string; skills: string[]; created_at: string };
export const listSavedJds = () => get<{ items: SavedJd[] }>("/jd");
export const getJd = (id: string) => get<{ id: string; title: string; text: string; filename?: string | null }>(`/jd/${id}`);

export type SkillGap = { jd_title?: string | null; missing_required: string[]; missing_preferred: string[]; present: string[]; roles: { index: number; title: string }[] };
export const getSkillGap = (resumeId: string, jdId: string) => get<SkillGap>(`/resumes/${resumeId}/skill-gap`, { jd_id: jdId });
