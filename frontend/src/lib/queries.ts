"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { get } from "@/lib/api";
import type {
  Company, CompanyGraph, Dashboard, Developer, DeveloperDetail, FrequentQuestion, HistorySession, Notification, Overview, Paged, QuestionDetail, QuestionList,
  SystemStatus, Taxonomy,
} from "@/lib/types";

type P = Record<string, string | number | boolean | undefined | null>;

export const useSystemStatus = () => useQuery({ queryKey: ["system"], queryFn: () => get<SystemStatus>("/system/status"), staleTime: 60_000 });
export const useTaxonomy = () => useQuery({ queryKey: ["taxonomy"], queryFn: () => get<Taxonomy>("/system/taxonomy"), staleTime: Infinity });
export const useDashboard = () => useQuery({ queryKey: ["dashboard"], queryFn: () => get<Dashboard>("/dashboard") });
export const useNotifications = () => useQuery({ queryKey: ["notifications"], queryFn: () => get<{ items: Notification[] }>("/system/notifications"), refetchInterval: 60_000 });

export const useCompanies = (params: P = {}) =>
  useQuery({ queryKey: ["companies", params], queryFn: () => get<Paged<Company> & { industries: string[] }>("/companies", params), placeholderData: keepPreviousData });
export const useCompany = (id: string) => useQuery({ queryKey: ["company", id], queryFn: () => get<Company>(`/companies/${id}`) });
export const useCompanyGraph = (id: string) => useQuery({ queryKey: ["company-graph", id], queryFn: () => get<CompanyGraph>(`/companies/${id}/graph`) });

export const useDevelopers = (params: P = {}) =>
  useQuery({ queryKey: ["developers", params], queryFn: () => get<Paged<Developer> & { skills: string[] }>("/developers", params), placeholderData: keepPreviousData });
export const useDeveloper = (id: string) => useQuery({ queryKey: ["developer", id], queryFn: () => get<DeveloperDetail>(`/developers/${id}`) });
export const useDeveloperHistory = (id: string, companyId?: string) =>
  useQuery({
    queryKey: ["developer-history", id, companyId ?? "all"],
    queryFn: () => get<{ developer_id: string; sessions: HistorySession[] }>(`/developers/${id}/history`, { company_id: companyId }),
  });

export const useQuestions = (params: P = {}) =>
  useQuery({ queryKey: ["questions", params], queryFn: () => get<QuestionList>("/questions", params), placeholderData: keepPreviousData });
export const useQuestion = (id: string | null) => useQuery({ queryKey: ["question", id], queryFn: () => get<QuestionDetail>(`/questions/${id}`), enabled: !!id });
export const useFrequentQuestions = (params: P = {}) =>
  useQuery({ queryKey: ["frequent", params], queryFn: () => get<{ items: FrequentQuestion[] }>("/questions/frequent", params) });

export const useOverview = (params: P = {}) => useQuery({ queryKey: ["overview", params], queryFn: () => get<Overview>("/analytics/overview", params), placeholderData: keepPreviousData });
