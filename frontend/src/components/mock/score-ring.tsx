"use client";

import { useEffect } from "react";
import { animate, motion, useMotionValue, useTransform } from "framer-motion";
import { cn } from "@/lib/utils";

/** SVG progress ring. `value` is 0..max. Animates from 0 on mount (and on change) with a counting label. */
export function ScoreRing({
  value, max = 100, size = 120, stroke = 10, label, sublabel, color = "var(--primary)", className, animated = true, valueClassName, suffix = "",
}: {
  value: number; max?: number; size?: number; stroke?: number; label?: string; sublabel?: string; color?: string; className?: string; animated?: boolean; valueClassName?: string; suffix?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const frac = Math.max(0, Math.min(1, max ? value / max : 0));
  const mv = useMotionValue(animated ? 0 : value);
  const dash = useTransform(mv, (v) => c * (1 - Math.max(0, Math.min(1, max ? v / max : 0))));
  const text = useTransform(mv, (v) => `${Math.round(v)}${suffix}`);
  useEffect(() => {
    if (!animated) { mv.set(value); return; }
    const ctl = animate(mv, value, { duration: 1.1, ease: [0.22, 1, 0.36, 1] });
    return () => ctl.stop();
  }, [value, animated, mv]);
  return (
    <div className={cn("relative grid shrink-0 place-items-center", className)} style={{ width: size, height: size }} role="img" aria-label={`${label ?? "Score"}: ${Math.round(frac * 100)} percent`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth={stroke} className="text-muted" />
        <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} style={{ strokeDashoffset: dash }} />
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        <motion.span className={cn("font-semibold tabular-nums leading-none tracking-tight", valueClassName)} style={{ fontSize: size * 0.3 }}>{text}</motion.span>
        {label && <span className="mt-1 text-[11px] text-muted-foreground">{label}</span>}
        {sublabel && <span className="text-[10px] text-muted-foreground">{sublabel}</span>}
      </div>
    </div>
  );
}
