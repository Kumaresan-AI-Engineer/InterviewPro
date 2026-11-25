"use client";

import { BaseEdge, useInternalNode, type Edge, type EdgeProps, type InternalNode } from "@xyflow/react";
import { KIND_COLOR, useGraphUi } from "./graph-context";
import type { Kind } from "./layout";

export type FlowEdgeT = Edge<{ devId?: string; kind: Kind }, "flow">;

function rect(n: InternalNode) {
  const w = n.measured.width ?? n.width ?? 0;
  const h = n.measured.height ?? n.height ?? 0;
  const { x, y } = n.internals.positionAbsolute;
  return { cx: x + w / 2, cy: y + h / 2, hw: w / 2, hh: h / 2 };
}

/** Point where the ray from rect centre towards (tx,ty) leaves the rect, pushed out by `gap`. */
function exit(r: ReturnType<typeof rect>, tx: number, ty: number, gap: number) {
  const dx = tx - r.cx;
  const dy = ty - r.cy;
  const len = Math.hypot(dx, dy) || 1;
  const t = Math.min(r.hw / (Math.abs(dx) || 1e-6), r.hh / (Math.abs(dy) || 1e-6));
  const f = Math.min(1, t) + gap / len;
  return { x: r.cx + dx * f, y: r.cy + dy * f };
}

/** Smooth, gently curved edge between node *borders* along the line of their centres (radial layout). */
export function FlowEdge({ id, source, target, data }: EdgeProps<FlowEdgeT>) {
  const ui = useGraphUi();
  const sn = useInternalNode(source);
  const tn = useInternalNode(target);
  if (!sn || !tn) return null;
  const a = rect(sn);
  const b = rect(tn);
  if (Math.hypot(b.cx - a.cx, b.cy - a.cy) < 2) return null;
  const p = exit(a, b.cx, b.cy, 4);
  const q = exit(b, a.cx, a.cy, 4);
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const len = Math.hypot(dx, dy);
  if (len < 6) return null;
  // control points: mild S-curve perpendicular to the radial direction
  const nx = -dy / len;
  const ny = dx / len;
  const off = Math.min(26, len * 0.09);
  const path = `M ${p.x},${p.y} C ${p.x + dx * 0.35 + nx * off},${p.y + dy * 0.35 + ny * off} ${p.x + dx * 0.65 - nx * off},${p.y + dy * 0.65 - ny * off} ${q.x},${q.y}`;

  const kind = data?.kind ?? "dev";
  const devId = data?.devId;
  const active = !!devId && (ui.hoverDev === devId || ui.expanded.has(devId));
  const hovering = !!devId && ui.hoverDev === devId;
  const dimmed = ui.hoverDev !== null && devId !== ui.hoverDev;
  const color = kind === "dev" ? KIND_COLOR.dev : kind === "attempt" ? KIND_COLOR.attempt : kind === "round" ? KIND_COLOR.round : KIND_COLOR.leaf;
  return (
    <BaseEdge
      id={id}
      path={path}
      className="iip-edge"
      interactionWidth={0}
      style={{
        stroke: hovering || active ? color : `color-mix(in oklch, ${color} 55%, var(--border))`,
        strokeWidth: hovering ? 2.4 : active ? 1.9 : 1.4,
        opacity: dimmed ? 0.35 : 1,
      }}
      // data attribute is read by CSS to speed the flow up on the active branch
      {...({ "data-active": hovering || active } as object)}
    />
  );
}

export const edgeTypes = { flow: FlowEdge };
