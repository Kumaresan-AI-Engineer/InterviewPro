import { api, get, put } from "@/lib/api";

export type AiScopeView = { configured: boolean; key_hint?: string | null; base_url?: string | null; model?: string | null; updated_at?: string | null; unreadable?: boolean; editable?: boolean };
export type AiSettings = {
  personal: AiScopeView;
  organization: AiScopeView;
  defaults: { base_url: string; model: string };
  effective: { source: "personal" | "organization" | "environment" | "none"; base_url: string; model: string };
};
export type AiForm = { scope: "me" | "org"; base_url?: string; model?: string; api_key?: string };

export const getAiSettings = () => get<AiSettings>("/settings/ai");
export const saveAiSettings = (f: AiForm) => put<AiSettings>("/settings/ai", f);
export const deleteAiSettings = (scope: "me" | "org") => api<AiSettings>(`/settings/ai?scope=${scope}`, { method: "DELETE" });
export const testAiSettings = (f: AiForm) => api<{ ok: boolean; message: string }>("/settings/ai/test", { method: "POST", body: f });
