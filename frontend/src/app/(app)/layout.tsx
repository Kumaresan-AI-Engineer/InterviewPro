"use client";

import { useEffect } from "react";
import { useLocalStorage } from "@/lib/use-local-storage";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { get } from "@/lib/api";
import type { User } from "@/lib/types";
import { DesktopSidebar } from "@/components/shell/sidebar";
import { Topbar } from "@/components/shell/topbar";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { token, hydrated, setUser } = useAuth();
  const [sidebar, setSidebar] = useLocalStorage("iip-sidebar", "0");
  const collapsed = sidebar === "1";
  const toggle = () => setSidebar(collapsed ? "0" : "1");

  useEffect(() => {
    if (hydrated && !token) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [hydrated, token, router, pathname]);

  // Refresh the user profile (role changes etc.) once per session.
  useEffect(() => {
    if (token) get<User>("/auth/me").then(setUser).catch(() => {});
  }, [token, setUser]);

  if (!hydrated || !token) {
    return (
      <div className="grid min-h-dvh place-items-center bg-background">
        <span className="size-6 animate-spin rounded-full border-2 border-primary/25 border-t-primary" aria-label="Loading" />
      </div>
    );
  }
  return (
    <div className="flex min-h-dvh bg-background">
      <DesktopSidebar collapsed={collapsed} onToggle={toggle} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main id="main" className="flex-1">{children}</main>
      </div>
    </div>
  );
}
