import { get } from "@/lib/api";

export type DiffToken = { t: string; op: "eq" | "del" | "ins" };
export type DiffRow =
  | { kind: "same"; text: string }
  | { kind: "removed"; text: string }
  | { kind: "added"; text: string }
  | { kind: "changed"; old: DiffToken[]; new: DiffToken[] };
export type DiffBlock = {
  key: string;
  label: string;
  title: string;
  status: "unchanged" | "modified" | "new" | "removed";
  stats: { added: number; removed: number; changed: number; same: number };
  rows: DiffRow[];
};
export type DiffResult = {
  base: { label: string; filename: string };
  version: { id: string; kind: string; label?: string; status: string };
  stats: { added: number; removed: number; changed: number; same: number };
  blocks: DiffBlock[];
};

export const getDiff = (resumeId: string, versionId: string) => get<DiffResult>(`/resumes/${resumeId}/versions/${versionId}/diff`);
