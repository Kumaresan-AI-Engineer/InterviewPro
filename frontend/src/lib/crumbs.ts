"use client";

import { useEffect } from "react";
import { create } from "zustand";

export interface Crumb { label: string; href?: string }

interface CrumbState {
  crumbs: Crumb[] | null;
  set: (c: Crumb[] | null) => void;
}
export const useCrumbStore = create<CrumbState>((set) => ({ crumbs: null, set: (crumbs) => set({ crumbs }) }));

/** Pages with dynamic names (e.g. a company) call this to set the breadcrumb trail. Pass undefined while loading. */
export function useCrumbs(crumbs: Crumb[] | undefined) {
  const set = useCrumbStore((s) => s.set);
  const key = crumbs ? JSON.stringify(crumbs) : "";
  useEffect(() => {
    set(crumbs ?? null);
    return () => set(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, set]);
}
