"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Inter_Tight } from "next/font/google";
import { Tunnel } from "./tunnel-3d";
import "./lookbook.css";

const inter = Inter_Tight({ subsets: ["latin"], weight: ["200", "300", "400", "500", "600"], variable: "--lb-font" });

/** What the website offers, shown over the animation in turn. */
const MODULES = [
  { a: "Resume", b: "Intelligence", line: "Search every resume by name or job description, then draft a tailored copy in one click." },
  { a: "Mock", b: "Interviews", line: "Practice with questions drawn from the rounds your team has really run." },
  { a: "Search", b: "Matching", line: "Vector search, reranking and a matching agent score skills, experience and responsibilities." },
  { a: "Enhance", b: "Drafts", line: "Re-word and re-target a resume to a JD while keeping every line of the original." },
  { a: "Insights", b: "Analytics", line: "See skill gaps and interview trends across rounds, panels and companies." },
];

/** Login page: a 3D tunnel of the site's own UI cards (built in code) is the backdrop; the modules cycle over it; the sign-in form sits in a frosted panel. */
export function VideoLogin({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const [i, setI] = useState(0);
  const [show, setShow] = useState(true);
  const [panel, setPanel] = useState(true);
  const [small, setSmall] = useState(false);
  const [manual, setManual] = useState(false);
  const panelRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const f = () => setSmall(window.innerWidth < 900);
    f();
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, []);
  // the figure reacts to the sign-in form: a nod when you start typing or submit, a head-shake on an error message
  useEffect(() => {
    const say = (d: string) => window.dispatchEvent(new CustomEvent("iq-gesture", { detail: d }));
    const fin = (e: Event) => { if ((e.target as HTMLElement)?.closest?.(".lb-panel input")) say("yes"); };
    const sub = () => say("yes");
    document.addEventListener("focusin", fin);
    document.addEventListener("submit", sub, true);
    const mo = new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n instanceof HTMLElement && n.closest(".lb-panel") && /invalid|incorrect|failed|error|wrong/i.test(n.textContent || "")) say("no"); })));
    const panel = document.querySelector(".lb-panel");
    if (panel) mo.observe(panel, { childList: true, subtree: true });
    return () => { document.removeEventListener("focusin", fin); document.removeEventListener("submit", sub, true); mo.disconnect(); };
  }, []);
  useEffect(() => {
    if (manual) return;
    const t = setInterval(() => {
      setShow(false);
      setTimeout(() => { setI((n) => (n + 1) % MODULES.length); setShow(true); }, 600);
    }, 6500);
    return () => clearInterval(t);
  }, [manual]);

  const m = MODULES[i];
  return (
    <div className={`${inter.variable} lb lbv`} style={{ "--lb-panel": small ? "0px" : "clamp(380px,30vw,460px)", "--lb-panelw": small ? "min(440px,100vw)" : "clamp(380px,30vw,460px)" } as React.CSSProperties}>
      <div className="lbv-stage">
        <Tunnel active={i} onInteract={() => setManual(true)} onActive={(n, byUser) => { if (byUser) setManual(true); setShow(false); setTimeout(() => { setI(n); setShow(true); }, 350); }} />
        <div className="lbv-shade" />
      </div>

      <nav className="lb-nav" style={{ color: "#fff" }}>
        <span className="lb-logo">INTERVIEWIQ</span>
        <div className="lb-nav-r">
          <Link href="/register" className="lb-link lb-nav-item"><span>Create account</span></Link>
          {small && <button type="button" className="lb-link lb-nav-item" onClick={() => setPanel(true)}><span>Sign in</span></button>}
        </div>
      </nav>

      <div className={`lbv-cap${show ? " in" : ""}`}>
        <p className="n">{String(i + 1).padStart(2, "0")} <span>/ {String(MODULES.length).padStart(2, "0")}</span></p>
        <h2>{m.a} <em>×</em> {m.b}</h2>
        <p className="l">{m.line}</p>
        <div className="dots">{MODULES.map((_, k) => <i key={k} className={k === i ? "act" : ""} />)}</div>
      </div>

      <div className={`lb-scrim${small && panel ? " show" : ""}`} onClick={() => setPanel(false)} />
      <aside ref={panelRef} className={`lb-panel lbp3d${small && !panel ? " closed" : ""}`}
        onPointerMove={(e) => { if (small) return; const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty("--ry", `${((e.clientX - r.left) / r.width - 0.5) * 5}deg`); e.currentTarget.style.setProperty("--rx", `${(0.5 - (e.clientY - r.top) / r.height) * 4}deg`); }}
        onPointerLeave={(e) => { e.currentTarget.style.setProperty("--ry", "0deg"); e.currentTarget.style.setProperty("--rx", "0deg"); }}>
        <div className="cube3d" aria-hidden><i className="f1" /><i className="f2" /><i className="f3" /><i className="f4" /><i className="f5" /><i className="f6" /></div>
        {small && <button type="button" aria-label="Close" onClick={() => setPanel(false)} style={{ position: "absolute", right: 18, top: 18, fontSize: 22, background: "none", border: 0, cursor: "pointer" }}>×</button>}
        <h1>{title}</h1>
        <p className="sub">{subtitle}</p>
        <div style={{ marginTop: 26 }}>{children}</div>
      </aside>
    </div>
  );
}
