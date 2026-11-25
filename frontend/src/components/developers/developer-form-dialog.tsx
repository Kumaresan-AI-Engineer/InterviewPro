"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/common/controls";
import { DevAvatar } from "@/components/common/identity";
import { inputCls, textareaCls } from "@/components/developers/form-styles";
import { Pill } from "@/components/common/badges";
import { useCreateDeveloper, useUpdateDeveloper, type DeveloperInput } from "@/lib/queries-dev";
import type { Developer } from "@/lib/types";

const parseSkills = (s: string) => Array.from(new Set(s.split(",").map((x) => x.trim()).filter(Boolean)));
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function Form({ developer, onClose }: { developer?: Developer; onClose: () => void }) {
  const router = useRouter();
  const create = useCreateDeveloper();
  const update = useUpdateDeveloper(developer?.id ?? "");
  const editing = !!developer;
  const [v, setV] = useState({
    name: developer?.name ?? "", email: developer?.email ?? "", designation: developer?.designation ?? "", experience: developer ? String(developer.experience_years) : "",
    skills: (developer?.skills ?? []).join(", "), location: developer?.location ?? "", bio: developer?.bio ?? "",
  });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  const skills = parseSkills(v.skills);
  const pending = create.isPending || update.isPending;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (v.name.trim().length < 2) er.name = "Enter the developer's full name (2+ characters)";
    if (v.name.length > 80) er.name = "Keep the name under 80 characters";
    if (!editing && v.email.trim() && !EMAIL.test(v.email.trim())) er.email = "Enter a valid email address";
    const exp = v.experience.trim() === "" ? 0 : Number(v.experience);
    if (Number.isNaN(exp) || exp < 0 || exp > 50) er.experience = "Enter years between 0 and 50";
    if (skills.length > 20) er.skills = "At most 20 skills";
    if (skills.some((s) => s.length > 40)) er.skills = "Each skill must be under 40 characters";
    if (v.bio.length > 500) er.bio = "Keep the bio under 500 characters";
    setErrs(er);
    if (Object.keys(er).length) return;
    const body: DeveloperInput = { name: v.name.trim(), designation: v.designation.trim() || "Software Engineer", experience_years: exp, skills, bio: v.bio.trim(), location: v.location.trim() };
    if (editing) update.mutate(body, { onSuccess: onClose });
    else {
      if (v.email.trim()) body.email = v.email.trim();
      create.mutate(body, {
        onSuccess: (d) => {
          onClose();
          router.push(`/developers/${d.id}`);
        },
      });
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="flex items-center gap-3 rounded-xl border bg-muted/40 p-3">
        <DevAvatar name={v.name || "?"} color={developer?.avatar_color} size={44} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{v.name || "New developer"}</p>
          <div className="mt-1 flex flex-wrap gap-1">
            {skills.slice(0, 6).map((s) => <Pill key={s} tone="indigo">{s}</Pill>)}
            {skills.length === 0 && <span className="text-xs text-muted-foreground">Skills appear here as you type them</span>}
          </div>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" htmlFor="d-name" error={errs.name}>
          <input id="d-name" value={v.name} onChange={set("name")} className={inputCls} aria-invalid={!!errs.name} autoComplete="off" maxLength={80} />
        </Field>
        {!editing && (
          <Field label="Email (optional)" htmlFor="d-email" error={errs.email}>
            <input id="d-email" type="email" value={v.email} onChange={set("email")} className={inputCls} aria-invalid={!!errs.email} autoComplete="off" placeholder="name@company.com" />
          </Field>
        )}
        <Field label="Designation" htmlFor="d-role">
          <input id="d-role" value={v.designation} onChange={set("designation")} className={inputCls} placeholder="Software Engineer" maxLength={80} />
        </Field>
        <Field label="Years of experience" htmlFor="d-exp" error={errs.experience}>
          <input id="d-exp" type="number" inputMode="decimal" min={0} max={50} step={0.5} value={v.experience} onChange={set("experience")} className={inputCls} aria-invalid={!!errs.experience} placeholder="0" />
        </Field>
        <Field label="Location" htmlFor="d-loc">
          <input id="d-loc" value={v.location} onChange={set("location")} className={inputCls} placeholder="City, Country" maxLength={80} />
        </Field>
      </div>
      <Field label="Skills" htmlFor="d-skills" error={errs.skills} hint="Separate with commas, e.g. Python, FastAPI, LangChain">
        <input id="d-skills" value={v.skills} onChange={set("skills")} className={inputCls} aria-invalid={!!errs.skills} />
      </Field>
      <Field label="Bio" htmlFor="d-bio" error={errs.bio} hint={`${v.bio.length}/500`}>
        <textarea id="d-bio" value={v.bio} onChange={set("bio")} className={textareaCls} rows={3} aria-invalid={!!errs.bio} />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : editing ? "Save changes" : "Add developer"}</Button>
      </DialogFooter>
    </form>
  );
}

export function DeveloperFormDialog({ developer, open, onOpenChange }: { developer?: Developer; open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{developer ? "Edit profile" : "Add developer"}</DialogTitle>
          <DialogDescription>{developer ? `Update ${developer.name}'s profile details.` : "Create a developer profile so interview conversations can be attributed to them."}</DialogDescription>
        </DialogHeader>
        {open && <Form developer={developer} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}
