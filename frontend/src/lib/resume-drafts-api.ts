import { get } from "@/lib/api";

export type Draft = {
  id: string;
  resume_id: string;
  candidate_name: string;
  headline?: string | null;
  template?: string | null;
  status: string;
  jd_id?: string | null;
  jd_title?: string | null;
  added_keywords: string[];
  created_at: string;
};

export const listDrafts = () => get<{ items: Draft[] }>("/resume-drafts");
