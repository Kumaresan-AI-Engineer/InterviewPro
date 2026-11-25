"use client";

import { Building, ClipboardList, Eye, LockKeyhole, ShieldCheck } from "lucide-react";
import { SectionCard } from "@/components/common/page";

const NOTES = [
  { icon: Building, title: "Organisation isolation", body: "Every record (companies, developers, interviews and questions) belongs to one organisation. All API queries are scoped to your organisation, so other tenants' data is never returned." },
  { icon: Eye, title: "Role-based visibility", body: "Employees see only published, reported interview questions plus their own submissions. Reviewers and admins can additionally see pending, rejected and practice items." },
  { icon: ClipboardList, title: "Audit trail", body: "Sensitive actions (publishing or rejecting a question, editing it, changing a member's role, adding a company) are written to an audit log with the actor and time." },
  { icon: LockKeyhole, title: "Authentication", body: "Sessions use signed JWT bearer tokens with an expiry; repeated failed sign-ins are rate-limited. Passwords are stored hashed and are never returned by the API." },
  { icon: ShieldCheck, title: "Original answers are preserved", body: "AI-improved answers are always stored and shown separately from the developer's original answer, and edits keep a snapshot of what the extractor produced." },
];

export function SecurityTab() {
  return (
    <SectionCard title="Security & data handling" description="How your organisation's data is protected in this workspace.">
      <ul className="grid gap-4 md:grid-cols-2">
        {NOTES.map((n) => (
          <li key={n.title} className="flex gap-3 rounded-xl border bg-card/50 p-4">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground"><n.icon className="size-4" /></span>
            <div>
              <h3 className="text-sm font-semibold">{n.title}</h3>
              <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{n.body}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-5 text-xs text-muted-foreground">This is a description of how the system behaves. Retention policies, data export and password change are managed by your administrator and aren&apos;t configurable from this screen.</p>
    </SectionCard>
  );
}
