"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/common/controls";
import { CompanyLogo } from "@/components/common/identity";
import { post } from "@/lib/api";
import { errMsg } from "@/lib/mutations";
import type { Company } from "@/lib/types";

const inputCls = "h-9 w-full rounded-lg border border-input bg-card px-3 text-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 dark:bg-input/30";
const SWATCHES = ["#4f46e5", "#7c3aed", "#0284c7", "#0d9488", "#d97706", "#db2777", "#475569", "#059669"];

export function AddCompanyDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated?: (c: Company) => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ name: "", industry: "", headquarters: "", size: "", description: "", website: "", color: SWATCHES[0] });
  const [errs, setErrs] = useState<Record<string, string>>({});

  const create = useMutation({
    mutationFn: () => post<Company>("/companies", { ...f, website: f.website || undefined, headquarters: f.headquarters || undefined, size: f.size || undefined, description: f.description || undefined }),
    onSuccess: (c) => {
      toast.success(`${c.name} added`, { description: "Developers can now submit interviews for this client." });
      qc.invalidateQueries({ queryKey: ["companies"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      setF({ name: "", industry: "", headquarters: "", size: "", description: "", website: "", color: SWATCHES[0] });
      onOpenChange(false);
      onCreated?.(c);
    },
    onError: (e) => setErrs({ form: errMsg(e, "Could not create company") }),
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const v: Record<string, string> = {};
    if (f.name.trim().length < 2) v.name = "Enter the company name";
    if (f.industry.trim().length < 2) v.industry = "Enter an industry";
    if (f.website && !/^https?:\/\/\S+\.\S+/.test(f.website)) v.website = "Use a full URL, e.g. https://example.com";
    setErrs(v);
    if (!Object.keys(v).length) create.mutate();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add client company</DialogTitle>
          <DialogDescription>Create a client so developers can attach interview experiences to it.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          {errs.form && <div role="alert" className="rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-sm text-destructive">{errs.form}</div>}
          <div className="flex items-start gap-3">
            <CompanyLogo name={f.name || "?"} color={f.color} size={52} />
            <Field label="Company name" htmlFor="c-name" error={errs.name} className="flex-1">
              <input id="c-name" className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Helios Bank" autoFocus />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Industry" htmlFor="c-ind" error={errs.industry}><input id="c-ind" className={inputCls} value={f.industry} onChange={(e) => setF({ ...f, industry: e.target.value })} placeholder="Banking & Fintech" /></Field>
            <Field label="Headquarters" htmlFor="c-hq"><input id="c-hq" className={inputCls} value={f.headquarters} onChange={(e) => setF({ ...f, headquarters: e.target.value })} placeholder="Mumbai, India" /></Field>
            <Field label="Company size" htmlFor="c-size"><input id="c-size" className={inputCls} value={f.size} onChange={(e) => setF({ ...f, size: e.target.value })} placeholder="1,000-5,000" /></Field>
            <Field label="Website" htmlFor="c-web" error={errs.website}><input id="c-web" className={inputCls} value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} placeholder="https://…" /></Field>
          </div>
          <Field label="Description" htmlFor="c-desc">
            <textarea id="c-desc" rows={2} className={inputCls + " h-auto py-2"} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="What the client does" />
          </Field>
          <Field label="Brand colour">
            <div className="flex flex-wrap gap-2">
              {SWATCHES.map((c) => (
                <button type="button" key={c} onClick={() => setF({ ...f, color: c })} aria-label={`Colour ${c}`} aria-pressed={f.color === c} className="size-7 rounded-full ring-offset-2 ring-offset-popover transition-shadow aria-pressed:ring-2 aria-pressed:ring-ring" style={{ background: c }} />
              ))}
            </div>
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" size="lg" disabled={create.isPending}>{create.isPending && <Loader2 className="animate-spin" />} Add company</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
