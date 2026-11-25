"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/common/controls";
import { CompanyLogo } from "@/components/common/identity";
import { inputCls, textareaCls } from "@/components/developers/form-styles";
import { cn } from "@/lib/utils";
import type { Company } from "@/lib/types";
import { useUpdateCompany, type CompanyEdit } from "@/lib/queries-dev";

const SWATCHES = ["#4f46e5", "#7c3aed", "#0284c7", "#0d9488", "#d97706", "#db2777", "#475569", "#059669"];

function Form({ company, onClose }: { company: Company; onClose: () => void }) {
  const update = useUpdateCompany(company.id);
  const [v, setV] = useState({
    name: company.name, industry: company.industry, website: company.website ?? "", headquarters: company.headquarters ?? "",
    size: company.size ?? "", description: company.description ?? "", color: company.color || SWATCHES[0],
  });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV((s) => ({ ...s, [k]: e.target.value }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (v.name.trim().length < 2) er.name = "Enter at least 2 characters";
    if (v.name.length > 80) er.name = "Keep it under 80 characters";
    if (v.industry.trim().length < 2) er.industry = "Enter at least 2 characters";
    if (v.website.trim() && !/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(v.website.trim())) er.website = "Enter a full URL starting with https://";
    if (v.description.length > 600) er.description = "Keep it under 600 characters";
    if (!/^#[0-9a-fA-F]{6}$/.test(v.color)) er.color = "Pick a valid colour";
    setErrs(er);
    if (Object.keys(er).length) return;
    const body: CompanyEdit = { name: v.name.trim(), industry: v.industry.trim(), description: v.description.trim(), headquarters: v.headquarters.trim(), size: v.size.trim(), color: v.color };
    if (v.website.trim()) body.website = v.website.trim();
    update.mutate(body, { onSuccess: onClose });
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="flex items-center gap-3 rounded-xl border bg-muted/40 p-3">
        <CompanyLogo name={v.name || "?"} color={v.color} size={44} />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{v.name || "Company name"}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Brand colour">
            {SWATCHES.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={v.color === c} aria-label={`Colour ${c}`} onClick={() => setV((s) => ({ ...s, color: c }))}
                className={cn("grid size-5 place-items-center rounded-full ring-offset-2 ring-offset-popover transition-shadow focus-visible:ring-2 focus-visible:ring-ring", v.color === c && "ring-2 ring-foreground/70")} style={{ background: c }}>
                {v.color === c && <Check className="size-3 text-white" />}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Company name" htmlFor="c-name" error={errs.name}>
          <input id="c-name" value={v.name} onChange={set("name")} className={inputCls} aria-invalid={!!errs.name} maxLength={80} />
        </Field>
        <Field label="Industry" htmlFor="c-ind" error={errs.industry}>
          <input id="c-ind" value={v.industry} onChange={set("industry")} className={inputCls} aria-invalid={!!errs.industry} maxLength={60} />
        </Field>
        <Field label="Headquarters" htmlFor="c-hq">
          <input id="c-hq" value={v.headquarters} onChange={set("headquarters")} className={inputCls} placeholder="City, Country" maxLength={80} />
        </Field>
        <Field label="Company size" htmlFor="c-size">
          <input id="c-size" value={v.size} onChange={set("size")} className={inputCls} placeholder="e.g. 1,000–5,000" maxLength={40} />
        </Field>
      </div>
      <Field label="Website" htmlFor="c-web" error={errs.website} hint="Leave blank to keep the current website.">
        <input id="c-web" value={v.website} onChange={set("website")} className={inputCls} placeholder="https://example.com" inputMode="url" aria-invalid={!!errs.website} />
      </Field>
      <Field label="Description" htmlFor="c-desc" error={errs.description} hint={`${v.description.length}/600`}>
        <textarea id="c-desc" value={v.description} onChange={set("description")} className={textareaCls} rows={3} aria-invalid={!!errs.description} />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={update.isPending}>{update.isPending ? "Saving…" : "Save changes"}</Button>
      </DialogFooter>
    </form>
  );
}

export function CompanyEditDialog({ company, open, onOpenChange }: { company: Company; open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit company</DialogTitle>
          <DialogDescription>Update how {company.name} appears across the portal.</DialogDescription>
        </DialogHeader>
        {open && <Form company={company} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}
