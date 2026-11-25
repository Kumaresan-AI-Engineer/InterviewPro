import type { Company, CompanyGraph, GraphAttempt, GraphDeveloper, GraphRound } from "@/lib/types";

/**
 * Pure radial-tree layout for the company relationship graph.
 *
 *  - The company sits in the centre.
 *  - Developers are laid out on a ring (concentric, staggered rings when there are many and nothing is expanded).
 *  - Expanding a developer fans its attempts -> rounds -> question leaves outward inside that developer's angular wedge.
 *  - Every node reserves an angular wedge (arc length / radius). Radii are scaled up uniformly until all wedges fit
 *    in 360 deg, so nodes never overlap, however many developers are expanded.
 */

export type Kind = "company" | "dev" | "attempt" | "round" | "leaf";

export const SIZE: Record<Kind, { w: number; h: number }> = {
  company: { w: 288, h: 120 },
  dev: { w: 216, h: 72 },
  attempt: { w: 188, h: 58 },
  round: { w: 172, h: 52 },
  leaf: { w: 120, h: 32 },
};

export type GNodeData =
  | { kind: "company"; company: Company; developers: number }
  | { kind: "dev"; gd: GraphDeveloper; companyId: string; expanded: boolean; hasChildren: boolean }
  | { kind: "attempt"; devId: string; companyId: string; attempt: GraphAttempt; href: string }
  | { kind: "round"; devId: string; companyId: string; attempt: GraphAttempt; round: GraphRound; href: string }
  | { kind: "leaf"; devId: string; count: number; label: string; href: string };

export interface LNode {
  id: string;
  kind: Kind;
  /** top-left, flow coordinates */
  x: number;
  y: number;
  w: number;
  h: number;
  parentId: string | null;
  devId?: string;
  data: GNodeData;
}
export interface LEdge {
  id: string;
  source: string;
  target: string;
  devId?: string;
  kind: Kind;
}
export interface Layout {
  nodes: LNode[];
  edges: LEdge[];
  bounds: { x: number; y: number; width: number; height: number };
  mode: "ring" | "rings";
}

interface T {
  id: string;
  kind: Kind;
  depth: number;
  parent: T | null;
  children: T[];
  data: GNodeData;
  devId?: string;
  need: number;
  mid: number;
}

const R1 = 250;
const SX = 1.32; // horizontal stretch: uses the landscape canvas better
const MT = 16; // tangential clearance between siblings
const MR = 34; // radial clearance (leaves room to see the edge)

const wob = (phi: number) => Math.hypot(SX * Math.sin(phi), Math.cos(phi));

/**
 * Direction-aware spacing. Nodes are axis-aligned rectangles, so two of them separate as soon as *either* their
 * horizontal or their vertical gap clears. Near the left/right of the ring only the node height matters; near the
 * top/bottom the width does. That is what keeps expanded branches compact.
 */
function tangentLen(kind: Kind, phi: number) {
  const { w, h } = SIZE[kind];
  const n = wob(phi);
  const tx = Math.abs(SX * Math.sin(phi)) / n;
  const ty = Math.abs(Math.cos(phi)) / n;
  return Math.min((w + MT) / Math.max(tx, 1e-3), (h + MT) / Math.max(ty, 1e-3));
}
function radialGap(parent: Kind, child: Kind, phi: number) {
  const W = (SIZE[parent].w + SIZE[child].w) / 2 + MR;
  const H = (SIZE[parent].h + SIZE[child].h) / 2 + MR;
  return Math.min(W / Math.max(SX * Math.abs(Math.cos(phi)), 1e-3), H / Math.max(Math.abs(Math.sin(phi)), 1e-3));
}

export const devNodeId = (id: string) => `d:${id}`;

export function attemptHref(devId: string, companyId: string, attemptId: string, round?: number) {
  return `/developers/${devId}?company=${companyId}&attempt=${attemptId}${round ? `&round=${round}` : ""}`;
}

function buildTree(graph: CompanyGraph, expanded: Set<string>): { root: T; devs: T[] } {
  const company = graph.company;
  const root: T = { id: "company", kind: "company", depth: 0, parent: null, children: [], need: 0, mid: 0, data: { kind: "company", company, developers: graph.developers.length } };
  const devs: T[] = [];
  for (const gd of graph.developers) {
    const devId = gd.developer.id;
    const isOpen = expanded.has(devId) && gd.attempts.length > 0;
    const d: T = {
      id: devNodeId(devId), kind: "dev", depth: 1, parent: root, children: [], need: 0, mid: 0, devId,
      data: { kind: "dev", gd, companyId: company.id, expanded: isOpen, hasChildren: gd.attempts.length > 0 },
    };
    root.children.push(d);
    devs.push(d);
    if (!isOpen) continue;
    for (const a of gd.attempts) {
      const at: T = {
        id: `a:${a.id}`, kind: "attempt", depth: 2, parent: d, children: [], need: 0, mid: 0, devId,
        data: { kind: "attempt", devId, companyId: company.id, attempt: a, href: attemptHref(devId, company.id, a.id) },
      };
      d.children.push(at);
      if (a.rounds.length === 0) {
        if (a.question_count > 0) {
          at.children.push({
            id: `q:${a.id}`, kind: "leaf", depth: 3, parent: at, children: [], need: 0, mid: 0, devId,
            data: { kind: "leaf", devId, count: a.question_count, label: `${a.question_count} question${a.question_count === 1 ? "" : "s"}`, href: attemptHref(devId, company.id, a.id) },
          });
        }
        continue;
      }
      for (const r of a.rounds) {
        const rn: T = {
          id: `r:${r.id}`, kind: "round", depth: 3, parent: at, children: [], need: 0, mid: 0, devId,
          data: { kind: "round", devId, companyId: company.id, attempt: a, round: r, href: attemptHref(devId, company.id, a.id, r.round_number) },
        };
        at.children.push(rn);
        rn.children.push({
          id: `q:${r.id}`, kind: "leaf", depth: 4, parent: rn, children: [], need: 0, mid: 0, devId,
          data: { kind: "leaf", devId, count: r.question_count, label: `${r.question_count} question${r.question_count === 1 ? "" : "s"}`, href: attemptHref(devId, company.id, a.id, r.round_number) },
        });
      }
    }
  }
  return { root, devs };
}

export function computeLayout(graph: CompanyGraph, expanded: Set<string>): Layout {
  const { root, devs } = buildTree(graph, expanded);
  const out: LNode[] = [];
  const edges: LEdge[] = [];
  const push = (t: T, cx: number, cy: number) => {
    const s = SIZE[t.kind];
    out.push({ id: t.id, kind: t.kind, x: cx - s.w / 2, y: cy - s.h / 2, w: s.w, h: s.h, parentId: t.parent?.id ?? null, devId: t.devId, data: t.data });
    if (t.parent) edges.push({ id: `e:${t.parent.id}>${t.id}`, source: t.parent.id, target: t.id, devId: t.devId, kind: t.kind });
  };
  push(root, 0, 0);

  const n = devs.length;
  const anyExpanded = devs.some((d) => d.children.length > 0);
  let mode: Layout["mode"] = "ring";

  if (n > 12 && !anyExpanded) {
    // Many developers, nothing expanded: concentric staggered rings.
    mode = "rings";
    let remaining = n;
    let idx = 0;
    let ring = 0;
    let R = 330;
    while (remaining > 0) {
      const cap = Math.max(6, Math.floor((2 * Math.PI * R) / 262));
      const count = remaining <= cap ? remaining : Math.min(cap, remaining);
      const stagger = ring % 2 ? Math.PI / count : 0;
      for (let i = 0; i < count; i++) {
        const a = -Math.PI / 2 + stagger + (i / count) * Math.PI * 2;
        push(devs[idx++], SX * R * Math.cos(a), R * Math.sin(a));
      }
      remaining -= count;
      ring++;
      R += 168;
    }
  } else if (n > 0) {
    // Radial tree with direction-aware spacing. Angles are refined over a few passes, then a verify-and-repair loop
    // inflates the spacing of any pair that still overlaps (rectangle test) until none do.
    const all: T[] = [];
    const walk = (t: T) => {
      all.push(t);
      t.children.forEach(walk);
    };
    devs.forEach(walk);
    const pad = new Map<T, number>(all.map((t) => [t, 1]));
    const radius = new Map<T, number>();
    const center = (t: T) => ({ x: SX * radius.get(t)! * Math.cos(t.mid), y: radius.get(t)! * Math.sin(t.mid) });

    const solve = () => {
      devs.forEach((d, i) => {
        const a = -Math.PI / 2 + ((i + 0.5) / n) * Math.PI * 2;
        const w = (t: T) => {
          t.mid = a;
          t.children.forEach(w);
        };
        w(d);
      });
      const calc = (k: number) => {
        const rec = (t: T): number => {
          const phi = t.mid;
          const r = t.depth === 1 ? R1 * k : radius.get(t.parent!)! + radialGap(t.parent!.kind, t.kind, phi) * pad.get(t)!;
          radius.set(t, r);
          const kids = t.children.reduce((s, c) => s + rec(c), 0);
          t.need = Math.max((tangentLen(t.kind, phi) * pad.get(t)!) / (r * wob(phi)), kids);
          return t.need;
        };
        return devs.reduce((s, d) => s + rec(d), 0);
      };
      const FILL = Math.PI * 2 * 0.92;
      for (let pass = 0; pass < 6; pass++) {
        let k = 1;
        if (calc(1) > FILL) {
          let lo = 1, hi = 24;
          for (let it = 0; it < 30; it++) {
            const m = (lo + hi) / 2;
            if (calc(m) > FILL) lo = m;
            else hi = m;
          }
          k = hi;
        }
        const total = calc(k);
        const slack = Math.max(0, Math.PI * 2 - total);
        let cursor = -Math.PI / 2 - (devs[0].need + slack / n) / 2;
        const place = (t: T, mid: number) => {
          t.mid = mid;
          const span = t.children.reduce((s, c) => s + c.need, 0);
          let a = mid - span / 2;
          for (const c of t.children) {
            place(c, a + c.need / 2);
            a += c.need;
          }
        };
        for (const d of devs) {
          const alloc = d.need + slack / n;
          place(d, cursor + alloc / 2);
          cursor += alloc;
        }
      }
    };
    const overlapping = () => {
      const bad = new Set<T>();
      const rects = all.map((t) => {
        const c = center(t);
        const s = SIZE[t.kind];
        return { t, l: c.x - s.w / 2 - 4, r: c.x + s.w / 2 + 4, tp: c.y - s.h / 2 - 4, b: c.y + s.h / 2 + 4 };
      });
      const co = { l: -SIZE.company.w / 2 - 4, r: SIZE.company.w / 2 + 4, tp: -SIZE.company.h / 2 - 4, b: SIZE.company.h / 2 + 4 };
      for (let i = 0; i < rects.length; i++) {
        const a = rects[i];
        if (a.l < co.r && a.r > co.l && a.tp < co.b && a.b > co.tp) bad.add(a.t);
        for (let j = i + 1; j < rects.length; j++) {
          const b = rects[j];
          if (a.l < b.r && a.r > b.l && a.tp < b.b && a.b > b.tp) {
            bad.add(a.t);
            bad.add(b.t);
          }
        }
      }
      return bad;
    };
    for (let attempt = 0; attempt < 12; attempt++) {
      solve();
      const bad = overlapping();
      if (!bad.size) break;
      for (const t of bad) pad.set(t, pad.get(t)! * 1.22);
    }
    for (const t of all) {
      const c = center(t);
      push(t, c.x, c.y);
    }
  }

  return { nodes: out, edges, bounds: boundsOf(out), mode };
}

export function boundsOf(nodes: { x: number; y: number; w: number; h: number }[]) {
  if (!nodes.length) return { x: 0, y: 0, width: 1, height: 1 };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of nodes) {
    x0 = Math.min(x0, n.x);
    y0 = Math.min(y0, n.y);
    x1 = Math.max(x1, n.x + n.w);
    y1 = Math.max(y1, n.y + n.h);
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}
