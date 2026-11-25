"use client";

import { useMemo, useState } from "react";
import { UserX, Users } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { ConfirmDialog, NativeSelect, SearchInput } from "@/components/common/controls";
import { DevAvatar } from "@/components/common/identity";
import { EmptyState, ErrorState, Skeleton } from "@/components/common/page";
import { Pill } from "@/components/common/badges";
import { useMembers, useUpdateMember } from "@/lib/queries-bank";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Member, Role } from "@/lib/types";

const ROLE_OPTIONS = [
  { value: "employee", label: "Employee" },
  { value: "reviewer", label: "Reviewer" },
  { value: "admin", label: "Admin" },
];

export function MembersTab({ selfId }: { selfId: string }) {
  const { data, isLoading, isError, error, refetch } = useMembers(true);
  const update = useUpdateMember();
  const [q, setQ] = useState("");
  const [deactivate, setDeactivate] = useState<Member | null>(null);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data ?? []).filter((m) => !needle || `${m.name} ${m.email} ${m.designation ?? ""}`.toLowerCase().includes(needle));
  }, [data, q]);

  if (isError) return <ErrorState error={error} onRetry={() => refetch()} />;

  const counts = (data ?? []).reduce((a, m) => ({ ...a, [m.role]: (a[m.role] ?? 0) + 1 }), {} as Record<Role, number>);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span><b className="font-semibold tabular-nums text-foreground">{data?.length ?? "…"}</b> members</span>
          <Pill tone="violet">{counts.admin ?? 0} admin</Pill>
          <Pill tone="sky">{counts.reviewer ?? 0} reviewer</Pill>
          <Pill tone="slate">{counts.employee ?? 0} employee</Pill>
        </div>
        <SearchInput value={q} onChange={setQ} placeholder="Search members…" className="w-full sm:w-64" />
      </div>

      <div className="surface overflow-hidden">
        <div className="hidden grid-cols-[minmax(0,1fr)_150px_110px_110px] items-center gap-4 border-b bg-muted/40 px-4 py-2.5 text-xs font-medium text-muted-foreground md:grid">
          <span>Member</span><span>Role</span><span>Last sign-in</span><span className="text-right">Active</span>
        </div>
        {isLoading ? (
          <div className="space-y-px">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-16 rounded-none" />)}</div>
        ) : rows.length === 0 ? (
          <EmptyState icon={Users} title="No members match" description="Try a different name or email." className="m-4 border-0" />
        ) : (
          <ul className="divide-y">
            {rows.map((m) => {
              const self = m.id === selfId;
              return (
                <li key={m.id} className={cn("grid items-center gap-x-4 gap-y-3 px-4 py-3.5 md:grid-cols-[minmax(0,1fr)_150px_110px_110px]", !m.is_active && "bg-muted/30")}>
                  <div className="flex min-w-0 items-center gap-3">
                    <DevAvatar name={m.name} color={m.avatar_color} size={36} className={cn(!m.is_active && "grayscale")} />
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 truncate text-sm font-medium">
                        <span className="truncate">{m.name}</span>
                        {self && <Pill tone="indigo">You</Pill>}
                        {!m.is_active && <Pill tone="rose">Deactivated</Pill>}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">{m.email}{m.designation ? ` · ${m.designation}` : ""}</p>
                    </div>
                  </div>
                  <div title={self ? "You can't change your own role" : undefined}>
                    <NativeSelect
                      aria-label={`Role for ${m.name}`}
                      value={m.role}
                      onChange={(v) => v !== m.role && update.mutate({ id: m.id, role: v as Role })}
                      options={ROLE_OPTIONS}
                      className={cn(self && "pointer-events-none opacity-60")}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground"><span className="md:hidden">Last sign-in: </span>{m.last_login ? timeAgo(m.last_login) : "Never"}</p>
                  <div className="flex items-center gap-2 md:justify-end">
                    <span className="text-xs text-muted-foreground md:hidden">Active</span>
                    <Switch
                      aria-label={`${m.is_active ? "Deactivate" : "Reactivate"} ${m.name}`}
                      checked={m.is_active}
                      disabled={self}
                      onCheckedChange={(on) => (on ? update.mutate({ id: m.id, is_active: true }) : setDeactivate(m))}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <p className="text-xs text-muted-foreground">You can&apos;t change your own role or deactivate yourself. Role changes take effect on the member&apos;s next request, and every change is recorded in the audit trail.</p>

      <ConfirmDialog
        open={!!deactivate}
        onOpenChange={(o) => !o && setDeactivate(null)}
        title={`Deactivate ${deactivate?.name ?? "member"}?`}
        description={<span className="flex gap-2"><UserX className="mt-0.5 size-4 shrink-0" /> They will no longer be able to sign in. Their submissions and history stay intact, and you can reactivate them at any time.</span>}
        confirmLabel="Deactivate"
        destructive
        onConfirm={() => { if (deactivate) update.mutate({ id: deactivate.id, is_active: false }); }}
      />
    </div>
  );
}
