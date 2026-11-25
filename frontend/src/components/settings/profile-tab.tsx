"use client";

import { useState } from "react";
import { Building2, Mail, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/common/controls";
import { DevAvatar } from "@/components/common/identity";
import { Pill, type Tone } from "@/components/common/badges";
import { SectionCard } from "@/components/common/page";
import { useUpdateProfile } from "@/lib/queries-bank";
import type { Role, User } from "@/lib/types";

const inputCls = "h-10 w-full rounded-lg border border-input bg-card px-3 text-sm shadow-card outline-none transition-colors placeholder:text-muted-foreground hover:border-ring/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 dark:bg-input/30";

const ROLE: Record<Role, { label: string; tone: Tone; blurb: string }> = {
  admin: { label: "Admin", tone: "violet", blurb: "Manage members, review and publish questions, and add companies." },
  reviewer: { label: "Reviewer", tone: "sky", blurb: "Review, edit and publish extracted questions; submit on behalf of others." },
  employee: { label: "Employee", tone: "slate", blurb: "Browse published questions, submit your interviews and practise." },
};

export function ProfileTab({ user }: { user: User }) {
  const [name, setName] = useState(user.name);
  const [designation, setDesignation] = useState(user.designation ?? "");
  const save = useUpdateProfile();
  const dirty = name.trim() !== user.name || designation.trim() !== (user.designation ?? "");
  const nameErr = name.trim().length < 2 ? "Name must be at least 2 characters" : name.trim().length > 80 ? "Name is too long (80 max)" : "";
  const role = ROLE[user.role];

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <SectionCard title="Your profile" description="This is how you appear to colleagues on submissions and reviews.">
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (nameErr || !dirty) return;
            save.mutate({ name: name.trim(), designation: designation.trim() });
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" htmlFor="pf-name" error={dirty ? nameErr : ""}>
              <input id="pf-name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} />
            </Field>
            <Field label="Designation" htmlFor="pf-des" hint="Your job title, e.g. Senior Backend Engineer">
              <input id="pf-des" className={inputCls} value={designation} onChange={(e) => setDesignation(e.target.value)} maxLength={80} placeholder="Add your title" />
            </Field>
            <Field label="Email" htmlFor="pf-email" hint="Managed by your organisation and can't be changed here.">
              <input id="pf-email" className={`${inputCls} cursor-not-allowed bg-muted/50 text-muted-foreground`} value={user.email} readOnly disabled />
            </Field>
            <Field label="Organisation" htmlFor="pf-org" hint="Your data is scoped to this organisation.">
              <input id="pf-org" className={`${inputCls} cursor-not-allowed bg-muted/50 text-muted-foreground`} value={user.organization?.name ?? "—"} readOnly disabled />
            </Field>
          </div>
          <div className="flex items-center justify-end gap-2 border-t pt-4">
            <Button type="button" variant="ghost" disabled={!dirty || save.isPending} onClick={() => { setName(user.name); setDesignation(user.designation ?? ""); }}>Discard</Button>
            <Button type="submit" disabled={!dirty || !!nameErr || save.isPending}>{save.isPending ? "Saving…" : "Save changes"}</Button>
          </div>
        </form>
      </SectionCard>

      <aside className="surface h-fit p-5">
        <div className="flex items-center gap-3">
          <DevAvatar name={user.name} color={user.avatar_color} size={52} />
          <div className="min-w-0">
            <p className="truncate font-semibold">{user.name}</p>
            <p className="truncate text-xs text-muted-foreground">{user.designation || "No designation set"}</p>
          </div>
        </div>
        <dl className="mt-5 space-y-3 text-sm">
          <div className="flex items-center gap-2.5"><Mail className="size-4 shrink-0 text-muted-foreground" /><dd className="min-w-0 truncate">{user.email}</dd></div>
          <div className="flex items-center gap-2.5"><Building2 className="size-4 shrink-0 text-muted-foreground" /><dd>{user.organization?.name ?? "—"}</dd></div>
          <div className="flex items-center gap-2.5"><ShieldCheck className="size-4 shrink-0 text-muted-foreground" /><dd><Pill tone={role.tone}>{role.label}</Pill></dd></div>
        </dl>
        <p className="mt-4 rounded-lg bg-muted/60 p-3 text-xs leading-relaxed text-muted-foreground">{role.blurb} Roles are assigned by an admin.</p>
      </aside>
    </div>
  );
}
