"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, KeyRound, Loader2, Plug, Save, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pill } from "@/components/common/badges";
import { ApiError } from "@/lib/api";
import { isAdmin, useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { deleteAiSettings, getAiSettings, saveAiSettings, testAiSettings, type AiSettings } from "@/lib/ai-settings-api";

const errMsg = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong");
const SOURCE: Record<AiSettings["effective"]["source"], { label: string; tone: "emerald" | "amber" | "slate" }> = {
  personal: { label: "Using your saved key", tone: "emerald" },
  organization: { label: "Using the organisation key", tone: "emerald" },
  environment: { label: "Using the server's environment key", tone: "slate" },
  none: { label: "No key — AI agents are in demo mode", tone: "amber" },
};

/** Settings -> LLM provider card: change the API key right where the provider is shown. The key is typed here, stored ENCRYPTED on the server, never shown again (only a masked hint), and used by the AI agents. */
export function AiKeyForm() {
  const qc = useQueryClient();
  const admin = isAdmin(useAuth((s) => s.user)?.role);
  const q = useQuery({ queryKey: ["ai-settings"], queryFn: getAiSettings });
  const [scope, setScope] = useState<"me" | "org">("me");
  const [form, setForm] = useState<{ base_url: string; model: string; api_key: string; touched: boolean }>({ base_url: "", model: "", api_key: "", touched: false });
  const [testMsg, setTestMsg] = useState<{ ok: boolean; message: string } | null>(null);

  const d = q.data;
  const cur = d ? (scope === "me" ? d.personal : d.organization) : undefined;
  // until the user edits, show what is stored for the chosen scope (or the server defaults as placeholders)
  const v = form.touched ? form : { base_url: cur?.base_url ?? "", model: cur?.model ?? "", api_key: "", touched: false };
  const set = (p: Partial<typeof form>) => setForm({ ...v, ...p, touched: true });
  const payload = () => ({ scope, base_url: v.base_url.trim() || undefined, model: v.model.trim() || undefined, api_key: v.api_key.trim() || undefined });

  const save = useMutation({
    mutationFn: () => saveAiSettings(payload()),
    onSuccess: (s) => { qc.setQueryData(["ai-settings"], s); qc.invalidateQueries({ queryKey: ["system-status"] }); setForm({ base_url: "", model: "", api_key: "", touched: false }); setTestMsg(null); toast.success("Saved. The key is encrypted and will be used by the AI agents."); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const remove = useMutation({
    mutationFn: () => deleteAiSettings(scope),
    onSuccess: (s) => { qc.setQueryData(["ai-settings"], s); setForm({ base_url: "", model: "", api_key: "", touched: false }); setTestMsg(null); toast.success("Key removed"); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const test = useMutation({ mutationFn: () => testAiSettings(payload()), onSuccess: setTestMsg, onError: (e) => setTestMsg({ ok: false, message: errMsg(e) }) });

  const orgBlocked = scope === "org" && !admin;
  const src = d ? SOURCE[d.effective.source] : null;

  return (
    <div className="mt-4 border-t pt-4 text-foreground">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <KeyRound className="size-4 text-muted-foreground" />
          <h4 className="text-sm font-semibold">API key</h4>
          <span className="text-xs font-normal text-muted-foreground">used by the resume agents: JD analysis, matching, Instant and Update</span>
        </div>
        {src && <Pill tone={src.tone}>{src.label}</Pill>}
      </header>

      <div className="mt-4 flex gap-1 rounded-lg bg-muted/60 p-1 text-sm sm:w-max">
        {([["me", "Just me"], ["org", "Whole organisation"]] as const).map(([k, label]) => (
          <button key={k} type="button" onClick={() => { setScope(k); setForm({ base_url: "", model: "", api_key: "", touched: false }); setTestMsg(null); }} className={cn("rounded-md px-3 py-1.5 font-medium transition-colors", scope === k ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            {label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {scope === "me" ? "Applies to your own requests and takes priority over the organisation key." : admin ? "Applies to everyone who has not saved their own key." : "Only an administrator can change the organisation-wide key."}
      </p>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <label className="space-y-1.5 text-sm">
          <span className="font-medium">API key / token</span>
          <Input type="password" autoComplete="off" disabled={orgBlocked} value={v.api_key} onChange={(e) => set({ api_key: e.target.value })} placeholder={cur?.configured ? `Saved: ${cur.key_hint} — leave empty to keep` : "Paste the key (e.g. yk_live_…)"} />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="font-medium">Model</span>
          <Input disabled={orgBlocked} value={v.model} onChange={(e) => set({ model: e.target.value })} placeholder={d?.defaults.model ?? "openai/gpt-4o-mini"} />
        </label>
        <label className="space-y-1.5 text-sm md:col-span-2">
          <span className="font-medium">Base URL <span className="font-normal text-muted-foreground">(OpenAI-compatible; leave empty for the server default)</span></span>
          <Input disabled={orgBlocked} value={v.base_url} onChange={(e) => set({ base_url: e.target.value })} placeholder={d?.defaults.base_url ?? "https://api.openai.com/v1"} />
        </label>
      </div>

      {cur?.unreadable && <p className="mt-3 text-xs text-destructive">The stored key can no longer be decrypted (the server secret changed). Enter the key again.</p>}
      {testMsg && (
        <p className={cn("mt-3 flex items-start gap-2 rounded-lg px-3 py-2 text-xs", testMsg.ok ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-rose-500/10 text-rose-700 dark:text-rose-400")}>
          {testMsg.ok && <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" />} {testMsg.message}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button disabled={orgBlocked || save.isPending || (!v.api_key.trim() && !cur?.configured)} onClick={() => save.mutate()}>
          {save.isPending ? <Loader2 className="animate-spin" /> : <Save />} Save
        </Button>
        <Button variant="outline" disabled={orgBlocked || test.isPending || (!v.api_key.trim() && !cur?.configured)} onClick={() => test.mutate()}>
          {test.isPending ? <Loader2 className="animate-spin" /> : <Plug />} Test connection
        </Button>
        {cur?.configured && (
          <Button variant="ghost" disabled={orgBlocked || remove.isPending} onClick={() => remove.mutate()}>
            <Trash2 /> Remove key
          </Button>
        )}
        <span className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground">
          <ShieldCheck className="size-3.5" /> Encrypted on the server · never shown again
        </span>
      </div>
    </div>
  );
}
