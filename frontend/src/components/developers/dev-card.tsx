"use client";

import Link from "next/link";
import { CalendarClock, Layers, MapPin, MessageSquareText } from "lucide-react";
import { CompanyLogo, DevAvatar } from "@/components/common/identity";
import { Pill } from "@/components/common/badges";
import { formatDate } from "@/lib/format";
import type { Developer } from "@/lib/types";

export function DevCard({ dev, href }: { dev: Developer; href?: string }) {
  const s = dev.stats;
  const companies = dev.companies ?? [];
  return (
    <Link href={href ?? `/developers/${dev.id}`} className="surface surface-hover group flex h-full flex-col gap-4 p-5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      <div className="flex items-center gap-3.5">
        <DevAvatar name={dev.name} color={dev.avatar_color} size={50} />
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-semibold leading-tight group-hover:text-primary">{dev.name}</h3>
          <p className="mt-0.5 truncate text-sm text-muted-foreground">{dev.designation}</p>
          <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
            <span className="tabular-nums">{dev.experience_years} yrs exp.</span>
            {dev.location && (
              <span className="inline-flex min-w-0 items-center gap-0.5 truncate">
                <MapPin className="size-3 shrink-0" />
                {dev.location}
              </span>
            )}
          </p>
        </div>
      </div>

      <div className="flex min-h-[26px] flex-wrap gap-1.5">
        {dev.skills.slice(0, 4).map((k) => <Pill key={k} tone="slate">{k}</Pill>)}
        {dev.skills.length > 4 && <Pill tone="slate" className="bg-transparent">+{dev.skills.length - 4}</Pill>}
        {dev.skills.length === 0 && <span className="text-xs text-muted-foreground">No skills listed</span>}
      </div>

      <div className="flex items-center gap-2">
        {companies.length > 0 ? (
          <>
            <div className="flex">
              {companies.slice(0, 5).map((c, i) => (
                <span key={c.id} title={c.name} className={i ? "-ml-1.5" : ""}>
                  <CompanyLogo name={c.name} color={c.color} size={26} className="rounded-lg ring-2 ring-card" />
                </span>
              ))}
            </div>
            <span className="truncate text-xs text-muted-foreground">
              {companies.length <= 2 ? companies.map((c) => c.name).join(", ") : `${companies.length} client companies`}
            </span>
          </>
        ) : (
          <span className="text-xs text-muted-foreground">No client interviews yet</span>
        )}
      </div>

      <dl className="mt-auto grid grid-cols-3 gap-2 border-t pt-3.5 text-xs">
        <div>
          <dt className="flex items-center gap-1 text-muted-foreground"><Layers className="size-3" /> Interviews</dt>
          <dd className="mt-0.5 text-sm font-semibold tabular-nums">{s.interviews}</dd>
        </div>
        <div>
          <dt className="flex items-center gap-1 text-muted-foreground"><MessageSquareText className="size-3" /> Questions</dt>
          <dd className="mt-0.5 text-sm font-semibold tabular-nums">{s.questions}</dd>
        </div>
        <div>
          <dt className="flex items-center gap-1 text-muted-foreground"><CalendarClock className="size-3" /> Latest</dt>
          <dd className="mt-0.5 truncate text-sm font-semibold tabular-nums">{s.last_interview_date ? formatDate(s.last_interview_date, { day: "numeric", month: "short" }) : "—"}</dd>
        </div>
      </dl>
    </Link>
  );
}

export function DevCardSkeleton() {
  return (
    <div className="surface space-y-4 p-5">
      <div className="flex items-center gap-3.5">
        <div className="skeleton size-[50px] rounded-full" />
        <div className="flex-1 space-y-2">
          <div className="skeleton h-3.5 w-2/3" />
          <div className="skeleton h-3 w-1/2" />
        </div>
      </div>
      <div className="flex gap-1.5">
        <div className="skeleton h-5 w-14" />
        <div className="skeleton h-5 w-16" />
        <div className="skeleton h-5 w-12" />
      </div>
      <div className="skeleton h-6 w-1/2" />
      <div className="skeleton h-10 w-full" />
    </div>
  );
}
