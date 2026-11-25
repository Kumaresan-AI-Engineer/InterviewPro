"use client";

import "@xyflow/react/dist/style.css";
import "./graph.css";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Background, BackgroundVariant, ControlButton, Controls, MiniMap, Panel, ReactFlow, ReactFlowProvider, getViewportForBounds, useReactFlow, useStore,
  type Edge, type Node,
} from "@xyflow/react";
import { ChevronsDownUp, ChevronsUpDown, Lock, LockOpen, MousePointerClick } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { CompanyGraph } from "@/lib/types";
import { edgeTypes, type FlowEdgeT } from "./edges";
import { DevHoverCard } from "./dev-hover-card";
import { GraphUiContext, KIND_COLOR, type GraphUi } from "./graph-context";
import { boundsOf, computeLayout, devNodeId, type Layout, type LNode } from "./layout";
import { nodeTypes } from "./nodes";

const ease = (t: number) => 1 - Math.pow(1 - t, 3);
const DURATION = 480;

interface Pose { x: number; y: number; o: number }

function toRfNode(n: LNode, p: Pose, ghost: boolean): Node {
  return {
    id: n.id, type: n.kind, position: { x: p.x, y: p.y }, data: n.data as unknown as Record<string, unknown>, width: n.w, height: n.h,
    draggable: false, selectable: false, connectable: false, focusable: false, deletable: false,
    zIndex: n.kind === "company" ? 5 : n.kind === "dev" ? 4 : 3,
    style: { opacity: p.o, pointerEvents: ghost || p.o < 0.5 ? "none" : undefined },
  };
}

function reducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function GraphInner({ graph }: { graph: CompanyGraph }) {
  const router = useRouter();
  const rf = useReactFlow();
  const wrapRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [locked, setLocked] = useState(false);
  const [hover, setHover] = useState<{ devId: string; via: "mouse" | "focus" } | null>(null);
  const [anchor, setAnchor] = useState<{ left: number; top: number; right: number; bottom: number } | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressFocus = useRef(false);
  const muted = useRef<string | null>(null);
  const transform = useStore((s) => s.transform);

  const layout = useMemo(() => computeLayout(graph, expanded), [graph, expanded]);
  const withKids = useMemo(() => graph.developers.filter((d) => d.attempts.length > 0).map((d) => d.developer.id), [graph]);
  const allOpen = withKids.length > 0 && withKids.every((id) => expanded.has(id));

  /* ---------- animated layout ---------- */
  const [nodes, setNodes] = useState<Node[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const poseRef = useRef<Map<string, Pose>>(new Map());
  const prevLayout = useRef<Layout | null>(null);
  const raf = useRef(0);
  const lastAction = useRef<{ devId: string } | null>(null);
  const ready = useRef(false);

  const fit = useCallback(
    (l: Layout, duration: number) => {
      let b = l.bounds;
      const focus = lastAction.current;
      lastAction.current = null;
      if (focus) {
        // after expanding one developer, frame the company and that branch rather than the whole (much larger) graph
        const sub = l.nodes.filter((n) => n.devId === focus.devId || n.id === "company");
        if (sub.length > 2) b = boundsOf(sub);
      }
      const el = wrapRef.current;
      if (!el) return;
      const vp = getViewportForBounds(b, el.clientWidth, el.clientHeight, 0.15, 1.05, { top: "9%", right: "5%", bottom: "14%", left: "5%" });
      rf.setViewport(vp, { duration });
    },
    [rf],
  );

  useEffect(() => {
    cancelAnimationFrame(raf.current);
    const prev = prevLayout.current;
    prevLayout.current = layout;
    const cur = poseRef.current;
    const targets = new Map(layout.nodes.map((n) => [n.id, n]));
    const lnodeAt = (n: LNode): Pose => ({ x: n.x, y: n.y, o: 1 });

    const instant = !prev || reducedMotion();
    const finish = () => {
      poseRef.current = new Map(layout.nodes.map((n) => [n.id, lnodeAt(n)]));
      setNodes(layout.nodes.map((n) => toRfNode(n, lnodeAt(n), false)));
      setEdges(layout.edges.map((e) => ({ id: e.id, source: e.source, target: e.target, type: "flow", data: { devId: e.devId, kind: e.kind }, selectable: false, focusable: false }) as FlowEdgeT));
    };
    if (instant) {
      finish();
      if (ready.current) fit(layout, 0);
      return;
    }

    // from/to poses for every node that is, was, or will be on screen
    const from = new Map<string, Pose>();
    const items: { n: LNode; from: Pose; to: Pose; ghost: boolean }[] = [];
    for (const n of layout.nodes) {
      let f = cur.get(n.id);
      if (!f) {
        const pf = n.parentId ? from.get(n.parentId) : undefined;
        f = pf ? { ...pf, o: 0 } : { x: n.x, y: n.y, o: 0 };
      }
      from.set(n.id, f);
      items.push({ n, from: f, to: lnodeAt(n), ghost: false });
    }
    // nodes leaving: glide into their nearest surviving ancestor
    const prevById = new Map(prev.nodes.map((n) => [n.id, n]));
    for (const n of prev.nodes) {
      if (targets.has(n.id)) continue;
      let anc = n.parentId ? prevById.get(n.parentId) : undefined;
      while (anc && !targets.has(anc.id)) anc = anc.parentId ? prevById.get(anc.parentId) : undefined;
      const t = anc ? targets.get(anc.id)! : n;
      items.push({ n, from: cur.get(n.id) ?? lnodeAt(n), to: { x: t.x, y: t.y, o: 0 }, ghost: true });
    }
    const edgeMap = new Map<string, Edge>();
    for (const e of [...prev.edges, ...layout.edges]) {
      edgeMap.set(e.id, { id: e.id, source: e.source, target: e.target, type: "flow", data: { devId: e.devId, kind: e.kind }, selectable: false, focusable: false } as FlowEdgeT);
    }
    setEdges([...edgeMap.values()]);
    fit(layout, DURATION + 40);

    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / DURATION);
      const e = ease(p);
      const next = new Map<string, Pose>();
      const list: Node[] = [];
      for (const it of items) {
        const pose = { x: it.from.x + (it.to.x - it.from.x) * e, y: it.from.y + (it.to.y - it.from.y) * e, o: it.from.o + (it.to.o - it.from.o) * e };
        next.set(it.n.id, pose);
        list.push(toRfNode(it.n, pose, it.ghost));
      }
      poseRef.current = next;
      if (p < 1) {
        setNodes(list);
        raf.current = requestAnimationFrame(tick);
      } else {
        finish();
      }
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [layout, fit]);

  /* ---------- hover card ---------- */
  const clearTimer = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = null;
  };
  const scheduleClose = useCallback(() => {
    clearTimer();
    closeTimer.current = setTimeout(() => setHover(null), 240);
  }, []);
  useEffect(() => () => clearTimer(), []);

  const hoverGd = useMemo(() => (hover ? graph.developers.find((d) => d.developer.id === hover.devId) ?? null : null), [hover, graph]);

  useEffect(() => {
    if (!hover) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- derived DOM measurement
      setAnchor(null);
      return;
    }
    const el = wrapRef.current?.querySelector<HTMLElement>(`.react-flow__node[data-id="${devNodeId(hover.devId)}"]`);
    if (!el) return;
    const r = el.getBoundingClientRect();
    setAnchor({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
  }, [hover, transform, nodes]);

  useEffect(() => {
    if (!hover) return;
    const close = () => setHover(null);
    window.addEventListener("scroll", close, { passive: true });
    return () => window.removeEventListener("scroll", close);
  }, [hover]);

  const toggle = useCallback((devId: string) => {
    lastAction.current = { devId };
    // the summary card would sit on top of the branch that is about to open: dismiss it until the pointer leaves
    muted.current = devId;
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setHover(null);
    setExpanded((s) => {
      const n = new Set(s);
      if (n.has(devId)) n.delete(devId);
      else n.add(devId);
      return n;
    });
  }, []);

  const ui = useMemo<GraphUi>(
    () => ({
      hoverDev: hover?.devId ?? null,
      expanded,
      toggle,
      hoverIn: (devId, via) => {
        if (via === "focus" && suppressFocus.current) {
          suppressFocus.current = false;
          return;
        }
        if (muted.current === devId) return;
        clearTimer();
        setHover({ devId, via });
      },
      hoverOut: () => {
        muted.current = null;
        scheduleClose();
      },
      closeHover: () => {
        clearTimer();
        setHover(null);
      },
      focusCard: () => {
        const el = cardRef.current?.querySelector<HTMLElement>("a[href],button");
        if (!el) return false;
        el.focus();
        return true;
      },
      openProfile: (devId) => router.push(`/developers/${devId}`),
    }),
    [hover, expanded, toggle, scheduleClose, router],
  );

  const setAll = (open: boolean) => {
    lastAction.current = null;
    setExpanded(open ? new Set(withKids) : new Set());
  };

  const returnFocus = () => {
    const id = hover?.devId;
    setHover(null);
    suppressFocus.current = true;
    if (id) wrapRef.current?.querySelector<HTMLElement>(`button[data-dev="${id}"]`)?.focus();
  };

  const counts = useMemo(() => ({ developers: graph.developers.length, attempts: graph.developers.reduce((s, d) => s + d.attempts.length, 0) }), [graph]);

  return (
    <GraphUiContext.Provider value={ui}>
      <div ref={wrapRef} className="iip-flow relative h-[clamp(560px,76dvh,840px)] w-full overflow-hidden rounded-2xl border bg-card/50 shadow-card" role="region" aria-label={`Relationship graph for ${graph.company.name}`}>
        <div aria-hidden className="bg-aurora pointer-events-none absolute inset-0 opacity-70" />
        <ReactFlow
          className="iip-flow"
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onInit={() => {
            ready.current = true;
            fit(layout, 0);
          }}
          minZoom={0.15}
          maxZoom={1.8}
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          elementsSelectable={false}
          panOnDrag={!locked}
          zoomOnScroll={false}
          zoomOnPinch={!locked}
          zoomOnDoubleClick={false}
          preventScrolling={false}
          zoomActivationKeyCode={null}
          proOptions={{ hideAttribution: true }}
          aria-label="Interactive relationship graph"
        >
          <Background variant={BackgroundVariant.Dots} gap={22} size={1.4} />
          <Controls showInteractive={false} showFitView position="bottom-left" fitViewOptions={{ padding: { top: "9%", right: "5%", bottom: "14%", left: "5%" }, duration: 450 }} aria-label="Graph controls">
            <ControlButton onClick={() => setLocked((l) => !l)} title={locked ? "Unlock pan and zoom" : "Lock pan and zoom"} aria-label={locked ? "Unlock pan and zoom" : "Lock pan and zoom"} aria-pressed={locked} data-active={locked}>
              {locked ? <Lock /> : <LockOpen />}
            </ControlButton>
          </Controls>
          <MiniMap
            pannable={!locked}
            zoomable={!locked}
            position="bottom-right"
            className="!hidden lg:!block"
            style={{ width: 168, height: 112 }}
            nodeBorderRadius={4}
            nodeColor={(n) => KIND_COLOR[(n.type as keyof typeof KIND_COLOR) ?? "dev"] ?? KIND_COLOR.dev}
            maskColor="transparent"
            ariaLabel="Graph minimap"
          />
          <Panel position="top-left" className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" className="bg-card shadow-card" disabled={withKids.length === 0} onClick={() => setAll(!allOpen)} aria-pressed={allOpen}>
              {allOpen ? <ChevronsDownUp /> : <ChevronsUpDown />} {allOpen ? "Collapse all" : "Expand all"}
            </Button>
            <span className="hidden rounded-lg border bg-card/90 px-2.5 py-1.5 text-xs tabular-nums text-muted-foreground shadow-card backdrop-blur sm:inline">
              {counts.developers} developer{counts.developers === 1 ? "" : "s"} · {counts.attempts} attempt{counts.attempts === 1 ? "" : "s"}
            </span>
          </Panel>
          <Panel position="top-right" className="hidden xl:block">
            <p className="flex items-center gap-1.5 rounded-lg border bg-card/90 px-2.5 py-1.5 text-[11px] text-muted-foreground shadow-card backdrop-blur">
              <MousePointerClick className="size-3.5" /> Drag to pan · Ctrl/⌘ + scroll to zoom · double-click a developer to open
            </p>
          </Panel>
          <Panel position="bottom-center" className="!mb-3 max-w-[calc(100%-6.5rem)] lg:max-w-[calc(100%-25rem)]">
            <Legend />
          </Panel>
        </ReactFlow>
      </div>
      {hover && hoverGd && anchor && (
        <DevHoverCard
          ref={cardRef}
          gd={hoverGd}
          companyId={graph.company.id}
          companyName={graph.company.name}
          anchor={anchor}
          expanded={expanded.has(hover.devId)}
          onToggle={() => toggle(hover.devId)}
          onEnter={clearTimer}
          onLeave={scheduleClose}
          onEscape={returnFocus}
        />
      )}
    </GraphUiContext.Provider>
  );
}

const LEGEND: { kind: keyof typeof KIND_COLOR; label: string; hint: string }[] = [
  { kind: "company", label: "Company", hint: "Centre of the graph" },
  { kind: "dev", label: "Developer", hint: "Hover for details, click to expand attempts" },
  { kind: "attempt", label: "Attempt", hint: "One interview attempt. Click to open it" },
  { kind: "round", label: "Round", hint: "One interview round. Click to read its questions" },
  { kind: "leaf", label: "Questions", hint: "Extracted question count for the round" },
];

function Legend() {
  return (
    <ul aria-label="Legend" className="flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1 rounded-xl border bg-card/95 px-3 py-2 text-[11px] shadow-card backdrop-blur">
      {LEGEND.map((l) => (
        <li key={l.kind} title={l.hint} className="flex items-center gap-1.5 whitespace-nowrap">
          <span className={cn("size-2.5 shrink-0 rounded-[4px]", (l.kind === "dev" || l.kind === "leaf") && "rounded-full")} style={{ background: KIND_COLOR[l.kind] }} />
          <span className="font-medium">{l.label}</span>
          <span className="hidden text-muted-foreground 2xl:inline">· {l.hint.split(".")[0]}</span>
        </li>
      ))}
    </ul>
  );
}

export function CompanyGraphView({ graph }: { graph: CompanyGraph }) {
  return (
    <ReactFlowProvider>
      <GraphInner graph={graph} />
    </ReactFlowProvider>
  );
}
