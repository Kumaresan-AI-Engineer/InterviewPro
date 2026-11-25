"use client";

import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { Check, Monitor, Moon, PanelLeft, Sun } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { SectionCard } from "@/components/common/page";
import { Segmented } from "@/components/common/controls";

const subscribeNoop = () => () => {};
const useMounted = () => useSyncExternalStore(subscribeNoop, () => true, () => false);

// sidebar preference is the same localStorage key the app shell reads on load
const SIDEBAR_KEY = "iip-sidebar";
const sidebarListeners = new Set<() => void>();
function useSidebarCollapsed() {
  return useSyncExternalStore(
    (cb) => { sidebarListeners.add(cb); return () => sidebarListeners.delete(cb); },
    () => { try { return localStorage.getItem(SIDEBAR_KEY) === "1"; } catch { return false; } },
    () => false,
  );
}

/** Tiny mock of the app in each theme so the choice is visual, not just a label. */
function Preview({ mode }: { mode: "light" | "dark" | "system" }) {
  const pane = (dark: boolean) => (
    <div className={cn("flex h-full flex-1 gap-1.5 p-2", dark ? "bg-[#0f1324]" : "bg-[#f6f7fb]")}>
      <div className={cn("w-4 space-y-1 rounded", dark ? "bg-[#1a1f36]" : "bg-white")}>
        <div className="mx-auto mt-1 size-2 rounded-sm bg-indigo-500" />
        <div className={cn("mx-1 h-1 rounded", dark ? "bg-slate-600" : "bg-slate-200")} />
        <div className={cn("mx-1 h-1 rounded", dark ? "bg-slate-600" : "bg-slate-200")} />
      </div>
      <div className="flex-1 space-y-1.5">
        <div className={cn("h-1.5 w-1/2 rounded", dark ? "bg-slate-300" : "bg-slate-700")} />
        <div className="grid grid-cols-3 gap-1">
          {[0, 1, 2].map((i) => <div key={i} className={cn("h-4 rounded", dark ? "bg-[#1a1f36]" : "bg-white shadow-sm")} />)}
        </div>
        <div className={cn("flex h-7 items-end gap-0.5 rounded p-1", dark ? "bg-[#1a1f36]" : "bg-white shadow-sm")}>
          {[40, 70, 50, 90, 60].map((h, i) => <div key={i} className="flex-1 rounded-sm bg-indigo-500" style={{ height: `${h}%`, opacity: 0.55 + i * 0.1 }} />)}
        </div>
      </div>
    </div>
  );
  return (
    <div className="flex h-24 overflow-hidden rounded-lg border" aria-hidden>
      {mode === "system" ? (<>{pane(false)}{pane(true)}</>) : pane(mode === "dark")}
    </div>
  );
}

export function AppearanceTab() {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const mounted = useMounted();
  const collapsed = useSidebarCollapsed();
  const current = mounted ? (theme ?? "system") : "";

  const options = [
    { value: "light", label: "Light", icon: Sun },
    { value: "dark", label: "Dark", icon: Moon },
    { value: "system", label: "System", icon: Monitor },
  ] as const;

  return (
    <div className="space-y-5">
      <SectionCard title="Theme" description={`Choose how the portal looks. ${mounted && current === "system" ? `Following your device (currently ${resolvedTheme}).` : ""}`}>
        <div role="radiogroup" aria-label="Theme" className="grid gap-3 sm:grid-cols-3">
          {options.map((o) => {
            const on = current === o.value;
            return (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => { setTheme(o.value); toast.success(`Theme: ${o.label}`); }}
                className={cn("group rounded-xl border p-2.5 text-left transition-all", on ? "border-primary ring-2 ring-primary/25" : "hover:border-ring/50 hover:shadow-card")}
              >
                <Preview mode={o.value} />
                <div className="mt-2.5 flex items-center justify-between px-0.5">
                  <span className="flex items-center gap-2 text-sm font-medium"><o.icon className="size-4 text-muted-foreground" /> {o.label}</span>
                  {on && <span className="grid size-5 place-items-center rounded-full bg-primary text-primary-foreground"><Check className="size-3" /></span>}
                </div>
              </button>
            );
          })}
        </div>
      </SectionCard>

      <SectionCard title="Sidebar" description="Whether the navigation sidebar starts expanded or collapsed. You can still toggle it any time from the sidebar itself.">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-lg bg-accent text-accent-foreground"><PanelLeft className="size-4" /></span>
            <div>
              <p className="text-sm font-medium">Default sidebar state</p>
              <p className="text-xs text-muted-foreground">Saved in this browser. Applied the next time the app loads.</p>
            </div>
          </div>
          <Segmented
            value={collapsed ? "collapsed" : "expanded"}
            onChange={(v) => {
              try { localStorage.setItem(SIDEBAR_KEY, v === "collapsed" ? "1" : "0"); } catch { /* storage blocked */ }
              sidebarListeners.forEach((l) => l());
              toast.success(`Sidebar will start ${v}`, { description: "Reload the page to see it applied." });
            }}
            options={[{ value: "expanded", label: "Expanded" }, { value: "collapsed", label: "Collapsed" }]}
          />
        </div>
      </SectionCard>
    </div>
  );
}
