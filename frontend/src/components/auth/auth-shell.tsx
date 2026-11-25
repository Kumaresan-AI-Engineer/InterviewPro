"use client";

import { motion } from "framer-motion";
import { Brain, GitBranch, ShieldCheck } from "lucide-react";
import { Brand } from "@/components/shell/sidebar";

const nodes = [
  { x: 22, y: 26, n: "PN", c: "#6366f1" },
  { x: 78, y: 22, n: "KS", c: "#14b8a6" },
  { x: 86, y: 68, n: "SR", c: "#ec4899" },
  { x: 50, y: 88, n: "AS", c: "#f59e0b" },
  { x: 14, y: 70, n: "RV", c: "#0ea5e9" },
];

function GraphPreview() {
  return (
    <div className="relative h-60 w-full overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-sm">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
        {nodes.map((n, i) => (
          <motion.line key={i} x1="50" y1="50" x2={n.x} y2={n.y} stroke="rgba(165,180,252,.55)" strokeWidth="0.35" strokeDasharray="1.5 1.5"
            initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1, strokeDashoffset: [0, -6] }}
            transition={{ pathLength: { duration: 1, delay: 0.4 + i * 0.1 }, opacity: { duration: 0.6, delay: 0.4 + i * 0.1 }, strokeDashoffset: { duration: 2.2, repeat: Infinity, ease: "linear" } }} />
        ))}
      </svg>
      <motion.div initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", delay: 0.2 }}
        className="absolute left-1/2 top-1/2 grid size-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-2xl bg-gradient-to-br from-indigo-400 to-violet-500 text-sm font-bold text-white shadow-[0_0_0_6px_rgba(129,140,248,.18),0_12px_30px_-8px_rgba(99,102,241,.8)]">
        LF
      </motion.div>
      {nodes.map((n, i) => (
        <motion.div key={n.n} initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: 1, scale: 1, y: [0, -3, 0] }}
          transition={{ opacity: { delay: 0.6 + i * 0.1 }, scale: { delay: 0.6 + i * 0.1, type: "spring" }, y: { duration: 3 + i * 0.4, repeat: Infinity, ease: "easeInOut" } }}
          className="absolute grid size-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-[11px] font-semibold text-white ring-2 ring-white/20"
          style={{ left: `${n.x}%`, top: `${n.y}%`, background: n.c }}>
          {n.n}
        </motion.div>
      ))}
    </div>
  );
}

export function AuthShell({ children, title, subtitle }: { children: React.ReactNode; title: string; subtitle: string }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="relative flex flex-col px-6 py-8 sm:px-12 lg:px-16 xl:px-24">
        <div className="bg-aurora pointer-events-none absolute inset-0 opacity-70 lg:hidden" />
        <Brand />
        <div className="relative mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center py-10">
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}>
            <h1 className="text-[1.75rem] font-semibold tracking-tight">{title}</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">{subtitle}</p>
            <div className="mt-7">{children}</div>
          </motion.div>
        </div>
        <p className="relative text-xs text-muted-foreground">© {new Date().getFullYear()} Northwind Technologies · Internal use only</p>
      </div>

      <aside className="relative hidden overflow-hidden bg-[#0c1030] text-white lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(70%_60%_at_20%_0%,rgba(99,102,241,.45),transparent_60%),radial-gradient(60%_50%_at_100%_100%,rgba(139,92,246,.35),transparent_60%),radial-gradient(40%_40%_at_90%_10%,rgba(56,189,248,.18),transparent_60%)]" />
        <div className="absolute inset-0 opacity-[.07] [background-image:linear-gradient(white_1px,transparent_1px),linear-gradient(90deg,white_1px,transparent_1px)] [background-size:44px_44px] [mask-image:radial-gradient(70%_70%_at_50%_40%,black,transparent)]" />
        <div className="relative flex h-full flex-col justify-between p-12 xl:p-16">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-indigo-100">
              <span className="size-1.5 rounded-full bg-emerald-400" /> Team knowledge, always current
            </span>
            <h2 className="mt-6 max-w-lg text-[2.4rem] font-semibold leading-[1.1] tracking-tight text-balance">
              Every interview your team has taken, <span className="bg-gradient-to-r from-indigo-300 to-violet-300 bg-clip-text text-transparent">turned into preparation.</span>
            </h2>
            <p className="mt-4 max-w-md text-[15px] leading-relaxed text-indigo-100/75">
              Explore client companies, see who interviewed there, and learn from the real questions, answers and rounds they went through.
            </p>
          </div>
          <div className="my-8 max-w-xl"><GraphPreview /></div>
          <ul className="grid max-w-xl gap-4 sm:grid-cols-3">
            {[
              { i: GitBranch, t: "Relationship graph", d: "Company → developers → rounds → questions" },
              { i: Brain, t: "AI extraction", d: "Turn ChatGPT chats into structured Q&A" },
              { i: ShieldCheck, t: "Reviewed & private", d: "Human-reviewed, organisation-isolated" },
            ].map(({ i: Icon, t, d }) => (
              <li key={t} className="text-sm">
                <Icon className="mb-2 size-[18px] text-indigo-300" />
                <p className="font-medium">{t}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-indigo-100/60">{d}</p>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
