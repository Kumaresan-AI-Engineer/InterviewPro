"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Loader2 } from "lucide-react";
import { ApiError, post } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { User } from "@/lib/types";

function Callback() {
  const params = useSearchParams();
  const router = useRouter();
  const setSession = useAuth((s) => s.setSession);
  const [asyncError, setError] = useState<string | null>(null);
  const ran = useRef(false);

  const missing = !params.get("code") || !params.get("state");
  const error = missing ? (params.get("error_description") ?? "The SSO provider did not return an authorisation code.") : asyncError;

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const code = params.get("code");
    const state = params.get("state");
    if (!code || !state) return;
    post<{ access_token: string; user: User }>("/auth/sso/callback", { code, state })
      .then((r) => {
        setSession(r.access_token, r.user);
        router.replace("/dashboard");
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : "SSO sign-in failed"));
  }, [params, router, setSession]);

  return (
    <div className="grid min-h-dvh place-items-center px-6 text-center">
      {error ? (
        <div className="max-w-sm space-y-3">
          <AlertCircle className="mx-auto size-8 text-destructive" />
          <h1 className="text-lg font-semibold">SSO sign-in failed</h1>
          <p className="text-sm text-muted-foreground">{error}</p>
          <Link href="/login" className="text-sm font-medium text-primary hover:underline">Back to sign in</Link>
        </div>
      ) : (
        <div className="space-y-3 text-muted-foreground">
          <Loader2 className="mx-auto size-6 animate-spin text-primary" />
          <p className="text-sm">Completing sign-in…</p>
        </div>
      )}
    </div>
  );
}

export default function SSOCallbackPage() {
  return (
    <Suspense>
      <Callback />
    </Suspense>
  );
}
