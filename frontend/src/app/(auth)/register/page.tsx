"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AuthShell } from "@/components/auth/auth-shell";
import { Field } from "@/components/common/controls";
import { ApiError, post } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { User } from "@/lib/types";

const inputCls = "h-10 w-full rounded-lg border border-input bg-card px-3 text-sm shadow-card outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 dark:bg-input/30";

export default function RegisterPage() {
  const router = useRouter();
  const setSession = useAuth((s) => s.setSession);
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v: Record<string, string> = {};
    if (f.name.trim().length < 2) v.name = "Enter your full name";
    if (!/^\S+@\S+\.\S+$/.test(f.email)) v.email = "Enter a valid work email";
    if (f.password.length < 8) v.password = "Use at least 8 characters";
    setErrs(v);
    if (Object.keys(v).length) return;
    setLoading(true);
    try {
      const res = await post<{ access_token: string; user: User }>("/auth/register", f);
      setSession(res.access_token, res.user);
      toast.success("Account created");
      router.replace("/dashboard");
    } catch (err) {
      setErrs({ form: err instanceof ApiError ? err.message : "Registration failed" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell title="Create your account" subtitle="Join your organisation's interview knowledge base.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        {errs.form && <div role="alert" className="rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">{errs.form}</div>}
        <Field label="Full name" htmlFor="rn" error={errs.name}><input id="rn" className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" /></Field>
        <Field label="Work email" htmlFor="re" error={errs.email}><input id="re" type="email" className={inputCls} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" /></Field>
        <Field label="Password" htmlFor="rp" error={errs.password} hint="At least 8 characters"><input id="rp" type="password" className={inputCls} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" /></Field>
        <Button type="submit" size="lg" className="h-10 w-full" disabled={loading}>{loading && <Loader2 className="animate-spin" />} Create account</Button>
      </form>
      <p className="mt-5 text-center text-sm text-muted-foreground">Already have an account? <Link href="/login" className="font-medium text-primary hover:underline">Sign in</Link></p>
    </AuthShell>
  );
}
