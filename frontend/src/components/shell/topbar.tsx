"use client";

import { useEffect, useState } from "react";
import { useIsClient, useLocalStorage } from "@/lib/use-local-storage";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Bell, ChevronRight, LogOut, Menu, Monitor, Moon, Plus, Search, Settings, Sun } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useAuth } from "@/lib/auth";
import { useCrumbStore } from "@/lib/crumbs";
import { useNotifications } from "@/lib/queries";
import { timeAgo } from "@/lib/format";
import { DevAvatar } from "@/components/common/identity";
import { Brand, NavList, SidebarFooter } from "./sidebar";
import { CommandPalette } from "./command-palette";
import { SEGMENT_LABELS } from "./nav";
import { cn } from "@/lib/utils";

function Breadcrumbs() {
  const pathname = usePathname();
  const custom = useCrumbStore((s) => s.crumbs);
  const segs = pathname.split("/").filter(Boolean);
  const crumbs = custom ?? segs.map((s, i) => ({ label: SEGMENT_LABELS[s] ?? s, href: "/" + segs.slice(0, i + 1).join("/") }));
  return (
    <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1 text-[13px] md:flex">
      {crumbs.map((c, i) => (
        <span key={i} className="flex min-w-0 items-center gap-1">
          {i > 0 && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/60" />}
          {c.href && i < crumbs.length - 1 ? (
            <Link href={c.href} className="truncate text-muted-foreground transition-colors hover:text-foreground">{c.label}</Link>
          ) : (
            <span className="truncate font-medium" aria-current="page">{c.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

function ThemeMenu() {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const mounted = useIsClient();
  const Icon = !mounted ? Sun : resolvedTheme === "dark" ? Moon : Sun;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-lg" aria-label="Change theme" />}>
        <Icon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        {[{ v: "light", l: "Light", i: Sun }, { v: "dark", l: "Dark", i: Moon }, { v: "system", l: "System", i: Monitor }].map((o) => (
          <DropdownMenuItem key={o.v} onClick={() => setTheme(o.v)} className={cn(theme === o.v && "bg-accent text-accent-foreground")}>
            <o.i /> {o.l}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Notifications() {
  const { data } = useNotifications();
  const [seenRaw, setSeenRaw] = useLocalStorage("iip-notif-seen", "0");
  const seen = Number(seenRaw) || 0;
  const items = data?.items ?? [];
  const unread = items.filter((n) => new Date(n.created_at).getTime() > seen).length;
  const markRead = () => {
    setSeenRaw(String(Date.now()));
  };
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="ghost" size="icon-lg" aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`} className="relative" />}>
        <Bell />
        {unread > 0 && <span className="absolute right-1.5 top-1.5 grid min-w-4 place-items-center rounded-full bg-primary px-1 text-[9px] font-semibold leading-4 text-primary-foreground ring-2 ring-background">{unread}</span>}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[22rem] gap-0 p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="text-sm font-semibold">Notifications</p>
          <button onClick={markRead} disabled={!unread} className="text-xs font-medium text-primary hover:underline disabled:text-muted-foreground disabled:no-underline">Mark all read</button>
        </div>
        <ul className="max-h-80 overflow-y-auto">
          {items.length === 0 && <li className="px-4 py-10 text-center text-sm text-muted-foreground">You&apos;re all caught up.</li>}
          {items.map((n) => (
            <li key={n.id}>
              <Link href={n.href} className="flex gap-3 px-4 py-3 transition-colors hover:bg-muted/60">
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", new Date(n.created_at).getTime() > seen ? "bg-primary" : "bg-transparent")} />
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-medium">{n.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{n.body}</span>
                  <span className="mt-0.5 block text-[11px] text-muted-foreground/80">{timeAgo(n.created_at)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function UserMenu() {
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const router = useRouter();
  const qc = useQueryClient();
  if (!user) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<button aria-label="Account menu" className="rounded-full outline-none ring-offset-2 ring-offset-background transition-shadow focus-visible:ring-2 focus-visible:ring-ring" />}>
        <DevAvatar name={user.name} color={user.avatar_color} size={34} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <div className="flex items-center gap-2.5 px-2 py-2">
          <DevAvatar name={user.name} color={user.avatar_color} size={36} />
          <div className="min-w-0 leading-tight">
            <p className="truncate text-sm font-medium">{user.name}</p>
            <p className="truncate text-xs text-muted-foreground">{user.email}</p>
          </div>
        </div>
        <DropdownMenuSeparator />
        {user.developer_id && (
          <DropdownMenuItem onClick={() => router.push(`/developers/${user.developer_id}`)}>
            <Monitor /> My profile
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => router.push("/settings")}>
          <Settings /> Settings
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onClick={() => {
            logout();
            qc.clear();
            router.replace("/login");
          }}
        >
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Topbar() {
  const [palette, setPalette] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <>
      <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
        <Button variant="ghost" size="icon-lg" className="lg:hidden" onClick={() => setMobileNav(true)} aria-label="Open navigation">
          <Menu />
        </Button>
        <Breadcrumbs />
        <div className="flex-1" />
        <button
          onClick={() => setPalette(true)}
          className="hidden h-9 w-72 items-center gap-2 rounded-lg border bg-card px-3 text-sm text-muted-foreground shadow-card transition-colors hover:border-ring/50 hover:text-foreground sm:flex lg:w-80"
          aria-label="Open search"
        >
          <Search className="size-4" />
          <span className="flex-1 truncate text-left">Search everything…</span>
          <kbd className="rounded border bg-muted px-1.5 py-0.5 text-[10px] font-medium">⌘K</kbd>
        </button>
        <Button variant="ghost" size="icon-lg" className="sm:hidden" onClick={() => setPalette(true)} aria-label="Search">
          <Search />
        </Button>
        <Button render={<Link href="/submit" />} size="lg" className="hidden bg-primary px-3.5 shadow-[0_1px_0_rgba(255,255,255,.2)_inset,0_6px_16px_-6px_var(--primary)] sm:inline-flex">
          <Plus /> Submit interview
        </Button>
        <Button render={<Link href="/submit" aria-label="Submit interview" />} size="icon-lg" className="sm:hidden">
          <Plus />
        </Button>
        <div className="flex items-center gap-0.5">
          <Notifications />
          <ThemeMenu />
        </div>
        <UserMenu />
      </header>
      <CommandPalette open={palette} onOpenChange={setPalette} />
      <Sheet open={mobileNav} onOpenChange={setMobileNav}>
        <SheetContent side="left" className="w-[280px] gap-0 p-0" showCloseButton={false}>
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <div className="flex h-16 items-center px-4"><Brand /></div>
          <NavList onNavigate={() => setMobileNav(false)} />
          <SidebarFooter />
        </SheetContent>
      </Sheet>
    </>
  );
}
