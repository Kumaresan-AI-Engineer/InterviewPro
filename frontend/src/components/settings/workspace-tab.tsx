"use client";

import { Binary, Database, KeyRound, ListChecks, ServerCog, Sparkles } from "lucide-react";
import { ErrorState, Skeleton } from "@/components/common/page";
import { Pill, type Tone } from "@/components/common/badges";
import { CopyButton } from "@/components/common/controls";
import { useSystemStatus } from "@/lib/queries";
import { AiKeyForm } from "@/components/settings/ai-key-card";
import { cn } from "@/lib/utils";

function Env({ names }: { names: string[] }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] text-muted-foreground">Backend env:</span>
      {names.map((n) => (
        <code key={n} className="rounded-md border bg-muted/60 px-1.5 py-0.5 font-mono text-[11px] text-foreground/80">{n}</code>
      ))}
    </div>
  );
}

function StatusCard({ icon: Icon, title, status, tone, children, env, className }: { icon: React.ElementType; title: string; status: string; tone: Tone; children: React.ReactNode; env?: string[]; className?: string }) {
  return (
    <section className={cn("surface p-5", className)}>
      <header className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-lg bg-accent text-accent-foreground"><Icon className="size-4" /></span>
          <h3 className="text-sm font-semibold">{title}</h3>
        </div>
        <Pill tone={tone} className="shrink-0">{status}</Pill>
      </header>
      <div className="mt-3 text-[13px] leading-relaxed text-muted-foreground">{children}</div>
      {env && <Env names={env} />}
    </section>
  );
}

export function WorkspaceTab() {
  const { data: s, isLoading, isError, error, refetch } = useSystemStatus();

  if (isError) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !s) {
    return (
      <div className="grid gap-4 md:grid-cols-2">
        {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-40 rounded-2xl" />)}
      </div>
    );
  }

  const mongo = s.database.mode === "mongodb";
  const celery = s.queue.mode === "celery";
  const demoLlm = s.llm.demo_mode;
  const fellBack = s.llm.requested !== "demo" && demoLlm;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/40 px-4 py-3 text-sm">
        <p className="text-muted-foreground">
          <b className="font-semibold text-foreground">{s.app}</b> · environment <code className="rounded bg-card px-1.5 py-0.5 font-mono text-xs">{s.environment}</code>
        </p>
        <p className="text-xs text-muted-foreground">Read live from the API. The API key is changed in the LLM provider card below; everything else is set in the backend environment.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <StatusCard icon={Database} title="Database" status={mongo ? "MongoDB · persistent" : "In-memory demo store"} tone={mongo ? "emerald" : "amber"} env={["MONGODB_URI", "MONGODB_DB", "REQUIRE_MONGODB"]}>
          {mongo ? (
            <p>Data is stored in MongoDB and survives restarts. <span className="text-foreground/80">{s.database.detail}</span></p>
          ) : (
            <p><b className="font-medium text-foreground">Changes made in the app are not saved permanently.</b> MongoDB was not reachable, so the API runs an in-memory store seeded with synthetic data. It resets when the API restarts. <span className="text-foreground/80">{s.database.detail}</span></p>
          )}
        </StatusCard>

        <StatusCard icon={ListChecks} title="Job queue" status={celery ? "Celery + Redis" : "In-process"} tone={celery ? "emerald" : "amber"} env={["REDIS_URL", "USE_CELERY"]}>
          {celery ? (
            <p>Extraction jobs run on Celery workers backed by Redis, so they continue independently of the API process.</p>
          ) : (
            <p>Extraction jobs run inside the API process. Fine for development; they stop if the API restarts. Celery is used only when Redis and a persistent MongoDB are both reachable.</p>
          )}
        </StatusCard>

        <StatusCard icon={Sparkles} title="LLM provider" status={demoLlm ? "Demo mode · no LLM" : `Live · ${s.llm.provider}`} tone={demoLlm ? "amber" : "emerald"} env={["LLM_PROVIDER", "OPENAI_API_KEY", "ANTHROPIC_API_KEY"]} className="md:col-span-2">
          <dl className="mb-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
            <dt>Provider</dt><dd className="font-medium text-foreground">{s.llm.provider}</dd>
            <dt>Model</dt><dd className="font-medium text-foreground">{s.llm.model || "none"}</dd>
            <dt>Requested</dt><dd className="font-medium text-foreground">{s.llm.requested}</dd>
          </dl>
          {demoLlm ? (
            <p><b className="font-medium text-foreground">No language model is called.</b> Extraction uses deterministic rules and mock-interview grading uses heuristics, and every screen that shows such output is labelled accordingly.{fellBack ? ` ${s.llm.requested} was requested but isn't usable (usually a missing API key), so the app fell back to demo mode.` : ""}</p>
          ) : (
            <p>{s.llm.note}</p>
          )}
          <AiKeyForm />
        </StatusCard>

        <StatusCard icon={Binary} title="Embeddings & semantic search" status={s.embeddings.demo_mode ? "Demo embeddings" : "Neural embeddings"} tone={s.embeddings.demo_mode ? "amber" : "emerald"} env={["EMBEDDING_PROVIDER", "OPENAI_EMBEDDING_MODEL"]}>
          <p className="mb-2 text-xs">Model <code className="rounded bg-muted/60 px-1.5 py-0.5 font-mono text-[11px] text-foreground">{s.embeddings.model}</code></p>
          {s.embeddings.demo_mode ? (
            <p>Semantic search and duplicate detection use hashed n-gram vectors. That is a lexical approximation (it rewards shared wording), <b className="font-medium text-foreground">not a neural model</b>, so paraphrases with no shared words may be missed.</p>
          ) : (
            <p>Semantic search and duplicate detection use real embedding vectors.</p>
          )}
        </StatusCard>

        <StatusCard
          className="md:col-span-2"
          icon={KeyRound}
          title={`${s.sso.provider_name || "ERP"} single sign-on`}
          status={s.sso.configured ? "Configured" : "Not configured"}
          tone={s.sso.configured ? "emerald" : "slate"}
          env={["SSO_ENABLED", "SSO_PROVIDER_NAME", "SSO_AUTHORIZE_URL", "SSO_TOKEN_URL", "SSO_USERINFO_URL", "SSO_CLIENT_ID", "SSO_CLIENT_SECRET", "SSO_REDIRECT_URI"]}
        >
          {s.sso.configured ? (
            <p>Users can sign in through {s.sso.provider_name} from the login page (OAuth 2 / OpenID Connect authorization-code flow). Password sign-in remains available.</p>
          ) : (
            <p>No identity provider is connected, so the login page offers email and password only. To enable ERP sign-in, set the variables below to your provider&apos;s <b className="font-medium text-foreground">real</b> OAuth 2 / OIDC endpoints and client credentials, then restart the API. Nothing is bundled or pre-filled.</p>
          )}
        </StatusCard>
      </div>

      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <ServerCog className="size-3.5" /> Setup reference: <code className="font-mono">backend/.env.example</code>
        <CopyButton text="backend/.env.example" label="Copy path" size="xs" />
      </div>
    </div>
  );
}
