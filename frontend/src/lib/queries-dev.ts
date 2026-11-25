"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, patch, post } from "@/lib/api";
import { errMsg } from "@/lib/mutations";
import type { Company, Developer, DeveloperDetail } from "@/lib/types";

export interface CompanyEdit {
  name?: string;
  industry?: string;
  website?: string;
  description?: string;
  headquarters?: string;
  size?: string;
  color?: string;
}

export interface DeveloperInput {
  name: string;
  email?: string;
  designation?: string;
  experience_years?: number;
  skills?: string[];
  bio?: string;
  location?: string;
}

function refreshCompany(qc: ReturnType<typeof useQueryClient>, id: string) {
  for (const k of ["company", "company-graph", "companies", "dashboard"]) qc.invalidateQueries({ queryKey: k === "company" || k === "company-graph" ? [k, id] : [k] });
}

export function useUpdateCompany(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CompanyEdit) => patch<Company>(`/companies/${id}`, body),
    onSuccess: () => {
      toast.success("Company updated");
      refreshCompany(qc, id);
    },
    onError: (e) => toast.error(errMsg(e, "Could not update the company")),
  });
}

/** Admin only. `force=true` cascades to every attempt, round and question of the company. */
export function useDeleteCompany(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (force: boolean) => api<void>(`/companies/${id}${force ? "?force=true" : ""}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Company deleted");
      for (const k of ["companies", "dashboard", "developers", "developer", "questions", "analytics", "overview"]) qc.invalidateQueries({ queryKey: [k] });
      qc.removeQueries({ queryKey: ["company", id] });
      qc.removeQueries({ queryKey: ["company-graph", id] });
    },
    onError: (e) => toast.error(errMsg(e, "Could not delete the company")),
  });
}

export function useCreateDeveloper() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: DeveloperInput) => post<Developer>("/developers", body),
    onSuccess: (d) => {
      toast.success(`${d.name} added`);
      qc.invalidateQueries({ queryKey: ["developers"] });
    },
    onError: (e) => toast.error(errMsg(e, "Could not add the developer")),
  });
}

export function useUpdateDeveloper(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<DeveloperInput>) => patch<DeveloperDetail>(`/developers/${id}`, body),
    onSuccess: () => {
      toast.success("Profile updated");
      for (const k of ["developer", "developers", "company-graph"]) qc.invalidateQueries({ queryKey: k === "developer" ? [k, id] : [k] });
    },
    onError: (e) => toast.error(errMsg(e, "Could not update the profile")),
  });
}
