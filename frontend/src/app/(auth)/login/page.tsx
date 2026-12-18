"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, ArrowRight, Eye, EyeOff, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { VideoLogin } from "@/components/auth/video-login";
import { Field } from "@/components/common/controls";
import { api, ApiError, get } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { User } from "@/lib/types";

const inputCls =
  "h-10 w-full rounded-lg border border-input bg-card px-3 text-sm shadow-card outline-none transition-colors placeholder:text-muted-foreground hover:border-ring/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 dark:bg-input/30";

const DEMO = [
  { role: "Employee", email: "priya.nair@northwind.example", hint: "Browse, submit, prepare" },
  { role: "Reviewer", email: "rohan.iyer@northwind.example", hint: "Review & publish" },
  { role: "Admin", email: "ananya.rao@northwind.example", hint: "Everything" },
];

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { token, hydrated, setSession } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errs, setErrs] = useState<{ email?: string; password?: string }>({});
  const [ssoInfo, setSsoInfo] = useState<{ open: boolean; hint?: string; name?: string }>({ open: false });
  const [ssoBusy, setSsoBusy] = useState(false);
  const next = params.get("next") && params.get("next")!.startsWith("/") ? params.get("next")! : "/dashboard";

  useEffect(() => {
    if (hydrated && token) router.replace(next);
  }, [hydrated, token, router, next]);
  useEffect(() => {
    if (params.get("expired")) toast.info("Your session expired. Please sign in again.");
  }, [params]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v: typeof errs = {};
    if (!/^\S+@\S+\.\S+$/.test(email)) v.email = "Enter a valid work email";
    if (!password) v.password = "Enter your password";
    setErrs(v);
    if (Object.keys(v).length) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ access_token: string; user: User }>("/auth/login", { method: "POST", body: { email, password, remember } });
      setSession(res.access_token, res.user);
      toast.success(`Welcome back, ${res.user.name.split(" ")[0]}`);
      router.replace(next);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Sign in failed");
    } finally {
      setLoading(false);
    }
  }

  async function sso() {
    setSsoBusy(true);
    try {
      const cfg = await get<{ enabled: boolean; provider_name: string; hint: string | null }>("/auth/sso/config");
      if (!cfg.enabled) {
        setSsoInfo({ open: true, hint: cfg.hint ?? undefined, name: cfg.provider_name });
        return;
      }
      const { authorize_url } = await get<{ authorize_url: string }>("/auth/sso/login");
      window.location.assign(authorize_url);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not start SSO");
    } finally {
      setSsoBusy(false);
    }
  }

  return (
    <VideoLogin title="Welcome back" subtitle="Sign in to explore interview intelligence and help your team prepare smarter.">
      <Button type="button" variant="outline" className="h-10 w-full justify-center gap-2 text-sm font-medium shadow-card" onClick={sso} disabled={ssoBusy}>
        {ssoBusy ? <Loader2 className="animate-spin" /> : <ShieldCheck />} Continue with ERP / SSO
      </Button>
      <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" /> or sign in with email <span className="h-px flex-1 bg-border" />
      </div>

      <form onSubmit={submit} className="space-y-4" noValidate>
        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" /> {error}
          </div>
        )}
        <Field label="Work email" htmlFor="email" error={errs.email}>
          <input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@northwind.example" className={inputCls} aria-invalid={!!errs.email} />
        </Field>
        <Field label="Password" htmlFor="password" error={errs.password}>
          <div className="relative">
            <input id="password" type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" className={inputCls + " pr-10"} aria-invalid={!!errs.password} />
            <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </Field>
        <div className="flex items-center justify-between">
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <Checkbox checked={remember} onCheckedChange={(c) => setRemember(!!c)} /> Remember me
          </label>
          <Link href="/forgot-password" className="text-sm font-medium text-primary hover:underline">Forgot password?</Link>
        </div>
        <Button type="submit" size="lg" className="h-10 w-full text-sm font-medium shadow-[0_8px_20px_-8px_var(--primary)]" disabled={loading}>
          {loading ? <Loader2 className="animate-spin" /> : null} Sign in {!loading && <ArrowRight />}
        </Button>
      </form>

      <div className="mt-6 rounded-xl border bg-muted/40 p-3.5">
        <p className="mb-2 flex items-center gap-1.5 text-xs font-medium"><KeyRound className="size-3.5 text-primary" /> Demo accounts <span className="font-normal text-muted-foreground">· password <code className="rounded bg-card px-1 py-0.5 font-mono text-[11px]">Demo@12345</code></span></p>
        <div className="grid gap-1.5 sm:grid-cols-3">
          {DEMO.map((d) => (
            <button key={d.role} type="button" onClick={() => { setEmail(d.email); setPassword("Demo@12345"); setErrs({}); setError(null); }}
              className="rounded-lg border bg-card px-2.5 py-2 text-left transition-colors hover:border-primary/40 hover:bg-accent/50">
              <p className="text-xs font-semibold">{d.role}</p>
              <p className="text-[11px] leading-tight text-muted-foreground">{d.hint}</p>
            </button>
          ))}
        </div>
      </div>
      <p className="mt-5 text-center text-sm text-muted-foreground">
        New here? <Link href="/register" className="font-medium text-primary hover:underline">Create an account</Link>
      </p>

      <Dialog open={ssoInfo.open} onOpenChange={(o) => setSsoInfo((s) => ({ ...s, open: o }))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{ssoInfo.name ?? "ERP"} sign-in isn&apos;t configured</DialogTitle>
            <DialogDescription>{ssoInfo.hint ?? "ERP / SSO is not configured on this deployment."}</DialogDescription>
          </DialogHeader>
          <div className="rounded-lg bg-muted p-3 font-mono text-[11px] leading-relaxed text-muted-foreground">
            SSO_ENABLED=true<br />SSO_AUTHORIZE_URL=…<br />SSO_TOKEN_URL=…<br />SSO_USERINFO_URL=…<br />SSO_CLIENT_ID=… SSO_CLIENT_SECRET=…
          </div>
          <p className="text-xs text-muted-foreground">No ERP endpoints or credentials are bundled. Your administrator provides them in the backend <code>.env</code>. Meanwhile, sign in with email and password.</p>
        </DialogContent>
      </Dialog>
    </VideoLogin>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
