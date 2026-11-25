"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { ChevronsLeft, ChevronsRight, FlaskConical, Radar } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import { useSystemStatus } from "@/lib/queries";
import { NAV } from "./nav";
import { DevAvatar } from "@/components/common/identity";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export function Brand({ collapsed }: { collapsed?: boolean }) {
  return (
    <Link href="/dashboard" className="flex items-center gap-2.5 px-1" aria-label="Interview Intelligence home">
      <div className="relative grid size-9 shrink-0 place-items-center rounded-[11px] bg-gradient-to-br from-indigo-500 via-indigo-600 to-violet-600 text-white shadow-[inset_0_1px_0_rgba(255,255,255,.3),0_4px_12px_-2px_rgba(79,70,229,.5)]">
        <Radar className="size-[18px]" strokeWidth={2.2} />
      </div>
      {!collapsed && (
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[15px] font-semibold tracking-tight">Interview<span className="gradient-text">IQ</span></div>
          <div className="truncate text-[11px] text-muted-foreground">Intelligence Portal</div>
        </div>
      )}
    </Link>
  );
}

export function NavList({ collapsed, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const groups = Array.from(new Set(NAV.map((n) => n.group)));
  return (
    <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-2 no-scrollbar" aria-label="Primary">
      {groups.map((g) => (
        <div key={g}>
          {!collapsed && <p className="eyebrow mb-1.5 px-2.5">{g}</p>}
          <ul className="space-y-0.5">
            {NAV.filter((n) => n.group === g).map((item) => {
              const active = pathname === item.href || pathname.startsWith(item.href + "/");
              const Icon = item.icon;
              const link = (
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "group relative flex h-9 items-center gap-3 rounded-lg px-2.5 text-[13px] font-medium transition-colors",
                    active ? "text-sidebar-accent-foreground" : "text-sidebar-foreground/75 hover:bg-muted/70 hover:text-foreground",
                    collapsed && "justify-center px-0",
                  )}
                >
                  {active && (
                    <motion.span layoutId={collapsed ? "nav-active-c" : "nav-active"} className="absolute inset-0 rounded-lg bg-sidebar-accent ring-1 ring-primary/15" transition={{ type: "spring", stiffness: 420, damping: 36 }}>
                      {!collapsed && <span className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-primary" />}
                    </motion.span>
                  )}
                  <Icon className={cn("relative size-[17px] shrink-0 transition-colors", active ? "text-primary" : "text-muted-foreground group-hover:text-foreground")} />
                  {!collapsed && <span className="relative truncate">{item.label}</span>}
                </Link>
              );
              return (
                <li key={item.href}>
                  {collapsed ? (
                    <Tooltip>
                      <TooltipTrigger render={link} />
                      <TooltipContent side="right">{item.label}</TooltipContent>
                    </Tooltip>
                  ) : (
                    link
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function SidebarFooter({ collapsed }: { collapsed?: boolean }) {
  const user = useAuth((s) => s.user);
  const { data: sys } = useSystemStatus();
  const demo = sys?.llm.demo_mode || sys?.database.mode === "memory";
  return (
    <div className="space-y-2 border-t p-3">
      {demo && !collapsed && (
        <Link href="/settings" className="flex items-start gap-2 rounded-xl border border-amber-200/70 bg-amber-50 px-3 py-2 text-[11px] leading-snug text-amber-900 transition-colors hover:bg-amber-100/70 dark:border-amber-400/20 dark:bg-amber-500/10 dark:text-amber-200">
          <FlaskConical className="mt-0.5 size-3.5 shrink-0" />
          <span>
            <b className="font-semibold">Demo mode.</b> {sys?.llm.demo_mode ? "Rule-based extraction, no LLM." : ""} {sys?.database.mode === "memory" ? "Data resets on restart." : ""}
          </span>
        </Link>
      )}
      {demo && collapsed && (
        <Tooltip>
          <TooltipTrigger render={<Link href="/settings" className="mx-auto grid size-9 place-items-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300" aria-label="Demo mode" />}>
            <FlaskConical className="size-4" />
          </TooltipTrigger>
          <TooltipContent side="right">Demo mode: see Settings</TooltipContent>
        </Tooltip>
      )}
      {user && (
        <Link href="/settings" className={cn("flex items-center gap-2.5 rounded-xl p-2 transition-colors hover:bg-muted/70", collapsed && "justify-center")}>
          <DevAvatar name={user.name} color={user.avatar_color} size={34} />
          {!collapsed && (
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[13px] font-medium">{user.name}</p>
              <p className="truncate text-[11px] capitalize text-muted-foreground">{user.role} · {user.organization?.name ?? ""}</p>
            </div>
          )}
        </Link>
      )}
    </div>
  );
}

export function DesktopSidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  return (
    <motion.aside
      initial={false}
      animate={{ width: collapsed ? 76 : 264 }}
      transition={{ type: "spring", stiffness: 380, damping: 38 }}
      className="sticky top-0 z-30 hidden h-dvh shrink-0 flex-col border-r bg-sidebar lg:flex"
    >
      <div className={cn("flex h-16 items-center justify-between px-3", collapsed && "justify-center")}>
        <Brand collapsed={collapsed} />
      </div>
      <NavList collapsed={collapsed} />
      <SidebarFooter collapsed={collapsed} />
      <button
        onClick={onToggle}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        className="absolute -right-3 top-[22px] grid size-6 place-items-center rounded-full border bg-card text-muted-foreground shadow-card transition-colors hover:text-foreground"
      >
        {collapsed ? <ChevronsRight className="size-3.5" /> : <ChevronsLeft className="size-3.5" />}
      </button>
    </motion.aside>
  );
}
