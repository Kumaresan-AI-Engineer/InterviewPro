"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { CornerDownLeft, Search, Sparkles } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { get } from "@/lib/api";
import type { SearchResults } from "@/lib/types";
import { NAV } from "./nav";
import { useDebounced } from "@/components/common/controls";
import { CompanyLogo, DevAvatar } from "@/components/common/identity";
import { DifficultyBadge, TopicBadge } from "@/components/common/badges";
import { cn } from "@/lib/utils";

interface Item { key: string; group: string; label: string; sub?: string; href: string; icon?: React.ReactNode; right?: React.ReactNode }

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const dq = useDebounced(q.trim(), 220);
  const listRef = useRef<HTMLDivElement>(null);
  const { data, isFetching } = useQuery({ queryKey: ["global-search", dq], queryFn: () => get<SearchResults>("/search", { q: dq }), enabled: dq.length > 1 });

  const items: Item[] = useMemo(() => {
    if (dq.length < 2) {
      return NAV.map((n) => ({ key: n.href, group: "Go to", label: n.label, href: n.href, icon: <n.icon className="size-4 text-muted-foreground" /> }));
    }
    const out: Item[] = [];
    data?.companies.forEach((c) => out.push({ key: "c" + c.id, group: "Client companies", label: c.name, sub: c.industry, href: `/companies/${c.id}`, icon: <CompanyLogo name={c.name} color={c.color} size={28} /> }));
    data?.developers.forEach((d) => out.push({ key: "d" + d.id, group: "Developers", label: d.name, sub: d.designation, href: `/developers/${d.id}`, icon: <DevAvatar name={d.name} color={d.avatar_color} size={28} /> }));
    data?.questions.forEach((x) =>
      out.push({
        key: "q" + x.id, group: data.mode.startsWith("semantic") ? "Questions · semantic match" : "Questions", label: x.question_text, sub: x.company_name, href: `/questions?id=${x.id}&q=${encodeURIComponent(dq)}`,
        icon: <Sparkles className="size-4 text-primary" />, right: <div className="hidden gap-1 sm:flex"><TopicBadge topic={x.topic} short /><DifficultyBadge difficulty={x.difficulty} /></div>,
      }),
    );
    return out;
  }, [dq, data]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const close = (o: boolean) => {
    if (!o) { setQ(""); setActive(0); }
    onOpenChange(o);
  };
  const go = (it?: Item) => {
    if (!it) return;
    close(false);
    router.push(it.href);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent showCloseButton={false} className="top-[14%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">Search</DialogTitle>
        <div className="flex items-center gap-2.5 border-b px-4">
          <Search className="size-4 text-muted-foreground" />
          <input
            autoFocus
            value={q}
            onChange={(e) => { setQ(e.target.value); setActive(0); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, items.length - 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
              if (e.key === "Enter") { e.preventDefault(); go(items[active]); }
            }}
            placeholder="Search companies, developers, questions…"
            aria-label="Global search"
            className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          {isFetching && <span className="size-3.5 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />}
          <kbd className="rounded border bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">ESC</kbd>
        </div>
        <div ref={listRef} className="max-h-[52vh] overflow-y-auto p-2">
          {items.length === 0 && dq.length >= 2 && !isFetching && <p className="px-3 py-10 text-center text-sm text-muted-foreground">No results for “{dq}”.</p>}
          {items.map((it, i) => {
            const header = i === 0 || items[i - 1].group !== it.group ? it.group : null;
            return (
              <div key={it.key}>
                {header && <p className="eyebrow px-3 pb-1 pt-2.5">{header}</p>}
                <button
                  data-idx={i}
                  onMouseMove={() => setActive(i)}
                  onClick={() => go(it)}
                  className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors", i === active ? "bg-accent text-accent-foreground" : "hover:bg-muted/60")}
                >
                  <span className="grid w-7 shrink-0 place-items-center">{it.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{it.label}</span>
                    {it.sub && <span className="block truncate text-xs text-muted-foreground">{it.sub}</span>}
                  </span>
                  {it.right}
                  {i === active && <CornerDownLeft className="size-3.5 shrink-0 text-muted-foreground" />}
                </button>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
