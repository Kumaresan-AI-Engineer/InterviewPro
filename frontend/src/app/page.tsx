"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";

export default function Home() {
  const router = useRouter();
  const { token, hydrated } = useAuth();
  useEffect(() => {
    if (hydrated) router.replace(token ? "/dashboard" : "/login");
  }, [hydrated, token, router]);
  return (
    <div className="grid min-h-dvh place-items-center">
      <span className="size-6 animate-spin rounded-full border-2 border-primary/25 border-t-primary" aria-label="Loading" />
    </div>
  );
}
