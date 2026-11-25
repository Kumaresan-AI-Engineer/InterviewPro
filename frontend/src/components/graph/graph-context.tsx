"use client";

import { createContext, useContext } from "react";

export interface GraphUi {
  /** developer id whose hover card is open (or last hovered) */
  hoverDev: string | null;
  expanded: ReadonlySet<string>;
  toggle: (devId: string) => void;
  hoverIn: (devId: string, via: "mouse" | "focus") => void;
  hoverOut: () => void;
  closeHover: () => void;
  focusCard: () => boolean;
  openProfile: (devId: string) => void;
}

const noop = () => {};
export const GraphUiContext = createContext<GraphUi>({
  hoverDev: null, expanded: new Set(), toggle: noop, hoverIn: noop, hoverOut: noop, closeHover: noop, focusCard: () => false, openProfile: noop,
});
export const useGraphUi = () => useContext(GraphUiContext);

/** Node-type colours, as tokens. */
export const KIND_COLOR = {
  company: "var(--primary)",
  dev: "var(--chart-2)",
  attempt: "var(--chart-3)",
  round: "var(--chart-4)",
  leaf: "var(--chart-5)",
} as const;
