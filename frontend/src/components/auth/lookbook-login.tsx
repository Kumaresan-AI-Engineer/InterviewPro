"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { Inter_Tight } from "next/font/google";
import "./lookbook.css";

const inter = Inter_Tight({ subsets: ["latin"], weight: ["200", "300", "400", "500", "600"], variable: "--lb-font" });

const IMG = (id: string) =>
  `https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2F${id}.png&w=1400&q=85`;
type Item = { name: string; tag: string; desc: string; x: number; y: number; side: "l" | "r" };
type Look = { img: string; box: [number, number, number, number]; a: string; b: string; module: string; items: Item[] };

/** The five "looks" are the product's modules; the hotspots point at the features of each module. */
const LOOKS: Look[] = [
  { img: IMG("hf_20261115_045212_ac4848bb-f365-4841-af88-2aeed5407ae1"), box: [.298, .196, .727, .822], a: "Resume", b: "Intelligence", module: "Module 01",
    items: [{ name: "Search by JD", tag: "RI·01", desc: "Paste or upload a job description and find the best-matching resumes in the vector store.", x: .44, y: .38, side: "l" },
            { name: "Instant drafts", tag: "RI·02", desc: "A JD-tailored PDF in your template, downloaded in one click.", x: .64, y: .8, side: "r" }] },
  { img: IMG("hf_20261115_045214_3657bb3f-99c0-4369-998c-8b5197604f41"), box: [.308, .134, .702, .882], a: "Mock", b: "Interviews", module: "Module 02",
    items: [{ name: "Question bank", tag: "MI·01", desc: "Questions built from real interview rounds your team has already run.", x: .47, y: .27, side: "l" },
            { name: "Live scoring", tag: "MI·02", desc: "Answers are graded against the rubric as the practice interview runs.", x: .6, y: .62, side: "r" },
            { name: "Feedback", tag: "MI·03", desc: "Clear strengths and gaps after every session.", x: .43, y: .85, side: "l" }] },
  { img: IMG("hf_20261115_045216_ac1176b8-e8d4-468d-88be-328498028c08"), box: [.329, .118, .652, .908], a: "Search", b: "Matching", module: "Module 03",
    items: [{ name: "Hybrid search", tag: "SM·01", desc: "Vector search plus keyword ranking over every uploaded resume.", x: .48, y: .29, side: "l" },
            { name: "Reranking", tag: "SM·02", desc: "A reranker and a matching agent score skills, experience and responsibilities.", x: .56, y: .89, side: "r" }] },
  { img: IMG("hf_20261115_045217_f3be0027-62dd-4889-af3e-fc1181d1458f"), box: [.335, .107, .68, .907], a: "Enhance", b: "Drafts", module: "Module 04",
    items: [{ name: "Every line kept", tag: "ED·01", desc: "Updates re-word and re-order; nothing is removed from the resume.", x: .44, y: .33, side: "l" },
            { name: "JD retargeting", tag: "ED·02", desc: "Headline, summary and bullets re-focused on the role you are applying for.", x: .57, y: .7, side: "r" },
            { name: "Your template", tag: "ED·03", desc: "Output follows your uploaded DOCX letterhead and page structure.", x: .49, y: .9, side: "l" }] },
  { img: IMG("hf_20261115_045219_ae6b1137-5e4b-4005-9c88-c7b2f22908b6"), box: [.294, .181, .708, .871], a: "Insights", b: "Analytics", module: "Module 05",
    items: [{ name: "Skill gaps", tag: "IA·01", desc: "See which JD skills a resume does not show, and confirm what the candidate really has.", x: .46, y: .36, side: "l" },
            { name: "Team trends", tag: "IA·02", desc: "Interview analytics across rounds, panels and companies.", x: .58, y: .68, side: "r" }] },
];
const N = LOOKS.length;
const EASE = "cubic-bezier(.77,0,.18,1)";
const OUT = "cubic-bezier(.16,1,.3,1)";
const EXIT = "cubic-bezier(.7,0,.84,0)";
const AR = 1744 / 2336;
const wmText = (l: Look) => `${l.a} × ${l.b}`.toUpperCase();

type Lay = { vw: number; vh: number; panelW: number; stageW: number; phone: boolean };
function useLay(): Lay {
  const [l, setL] = useState<Lay>({ vw: 1440, vh: 900, panelW: 420, stageW: 1020, phone: false });
  useEffect(() => {
    const f = () => {
      const vw = window.innerWidth, vh = window.innerHeight;
      const panelW = vw >= 900 ? Math.max(380, Math.min(460, vw * 0.3)) : 0;
      setL({ vw, vh, panelW, stageW: vw - panelW, phone: vw < 640 });
    };
    f();
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, []);
  return l;
}

function figBox(look: Look, L: Lay) {
  const b = look.box;
  let imgH = ((L.phone ? 0.6 : 0.8) * L.vh) / (b[3] - b[1]);
  let imgW = imgH * AR;
  const sw = (b[2] - b[0]) * imgW, cap = (L.phone ? 0.62 : 0.5) * L.stageW;
  if (sw > cap) { imgH *= cap / sw; imgW *= cap / sw; }
  const top = (L.phone ? 0.78 : 0.905) * L.vh - b[3] * imgH;
  const left = L.stageW / 2 - ((b[0] + b[2]) / 2) * imgW;
  return { imgW, imgH, top, left, sw: (b[2] - b[0]) * imgW, cx: left + ((b[0] + b[2]) / 2) * imgW, feet: top + b[3] * imgH };
}

/** Masked text that slides out, swaps, and slides in whenever `value` changes (direction follows the slide direction). */
function Swap({ value, dir, delay = 0, className = "" }: { value: string; dir: number; delay?: number; className?: string }) {
  const [shown, setShown] = useState(value);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (shown === value) return;
    const el = ref.current;
    if (!el) return;
    let dead = false;
    const out = el.animate([{ transform: "translateY(0)" }, { transform: `translateY(${-dir * 110}%)` }], { duration: 420, delay, easing: EXIT, fill: "forwards" });
    out.finished.then(() => {
      if (dead) return;
      flushSync(() => setShown(value));
      el.animate([{ transform: `translateY(${dir * 110}%)` }, { transform: "translateY(0)" }], { duration: 760, easing: OUT });
      out.cancel();
    }).catch(() => undefined);
    return () => { dead = true; };
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span className={`lb-mask ${className}`}><span ref={ref}>{shown}</span></span>;
}

/** Giant background wordmark: every character rolls out / in, and the word is scaled to fit the stage width. */
function Wordmark({ text, dir, stageW, boxRef }: { text: string; dir: number; stageW: number; boxRef: React.RefObject<HTMLDivElement | null> }) {
  const [shown, setShown] = useState(text);
  const el = useRef<HTMLSpanElement>(null);
  const first = useRef(true);
  useLayoutEffect(() => {
    const e = el.current;
    if (!e) return;
    e.style.fontSize = "";
    const base = parseFloat(getComputedStyle(e).fontSize);
    const w = e.scrollWidth;
    const max = stageW * 0.94;
    if (w > max) e.style.fontSize = `${(base * max) / w}px`;
  }, [shown, stageW]);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (shown === text) return;
    const e = el.current;
    if (!e) return;
    let dead = false;
    const letters = Array.from(e.querySelectorAll<HTMLElement>("i"));
    const outs = letters.map((i, k) => i.animate([{ transform: "translateY(0)" }, { transform: `translateY(${-dir * 105}%)` }], { duration: 520, delay: k * 18, easing: EXIT, fill: "forwards" }));
    Promise.all(outs.map((a) => a.finished)).then(() => {
      if (dead) return;
      flushSync(() => setShown(text));
      el.current?.querySelectorAll<HTMLElement>("i").forEach((i, k) => i.animate([{ transform: `translateY(${dir * 105}%)` }, { transform: "translateY(0)" }], { duration: 900, delay: k * 28, easing: OUT, fill: "backwards" }));
      outs.forEach((a) => a.cancel());
    }).catch(() => undefined);
    return () => { dead = true; };
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="lb-wm-wrap" ref={boxRef} style={{ left: `${stageW / 2}px` }}>
      <span className="lb-wm" ref={el} aria-hidden>
        {Array.from(shown).map((c, k) => <span key={k} className={`ch${c === "×" ? " x" : ""}`}><i>{c === " " ? " " : c}</i></span>)}
      </span>
    </div>
  );
}

const Reel = ({ digit, delay = 0 }: { digit: number; delay?: number }) => (
  <span className="lb-reel"><div style={{ transform: `translateY(-${digit}em)`, transitionDelay: `${delay}ms` }}>{Array.from({ length: 10 }, (_, d) => <span key={d}>{d}</span>)}</div></span>
);

export function LookbookLogin({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const L = useLay();
  const [idx, setIdx] = useState(0);
  const [dir, setDir] = useState(1);
  const [ready, setReady] = useState(false);
  const [loaderOut, setLoaderOut] = useState(false);
  const [loaderGone, setLoaderGone] = useState(false);
  const [pct, setPct] = useState(0);
  const [panelOpen, setPanelOpen] = useState(true);
  const layers = useRef<(HTMLDivElement | null)[]>([]);
  const seam = useRef<HTMLDivElement>(null);
  const wmBox = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const cur = useRef(0);
  const pointer = useRef({ x: 0, y: 0, cx: 0, cy: 0 });
  const wheelLock = useRef(false);
  const drag = useRef<{ x: number; on: boolean } | null>(null);

  // ---- intro: preload every cut-out, then the loader wipes up and look 01 rises in
  useEffect(() => {
    let done = false;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = Date.now();
    const tick = setInterval(() => setPct(Math.min(100, Math.round(((Date.now() - start) / 1100) * 100))), 40);
    const imgs = Promise.all(LOOKS.map((l) => new Promise<void>((r) => { const i = new Image(); i.onload = i.onerror = () => r(); i.src = l.img; })));
    const finish = () => {
      if (done) return;
      done = true;
      clearInterval(tick);
      setPct(100);
      setLoaderOut(true);
      setTimeout(() => {
        setReady(true);
        const first = layers.current[0];
        first?.querySelector(".lb-fig")?.animate([{ transform: "translateY(14vh) scale(1.08)", clipPath: "inset(100% 0 0 0)" }, { transform: "none", clipPath: "inset(0)" }], { duration: 1500, easing: OUT });
        setTimeout(() => first?.classList.add("live"), 900);
      }, 450);
      setTimeout(() => setLoaderGone(true), 1600);
    };
    Promise.race([Promise.all([imgs, new Promise((r) => setTimeout(r, reduce ? 0 : 1300))]), new Promise((r) => setTimeout(r, 6000))]).then(finish);
    return () => { done = true; clearInterval(tick); };
  }, []);

  useEffect(() => {
    layers.current[0]?.classList.add("on");
    if (layers.current[0]) layers.current[0].style.clipPath = "inset(0)";
  }, []);

  // ---- the signature move: a masked wipe between looks
  const go = useCallback((n: number, d: number) => {
    if (busy.current || n === cur.current || !ready) return;
    busy.current = true;
    const D = 1150, from = cur.current;
    const o = layers.current[from], nw = layers.current[n];
    if (!o || !nw) { busy.current = false; return; }
    cur.current = n;
    setDir(d);
    setIdx(n);
    nw.classList.add("on");
    nw.style.zIndex = "2";
    o.style.zIndex = "1";
    o.classList.remove("live");
    const opt = { duration: D, easing: EASE, fill: "forwards" as const };
    const a = nw.animate([{ clipPath: d > 0 ? "inset(0 0 0 100%)" : "inset(0 100% 0 0)" }, { clipPath: "inset(0)" }], opt);
    const b = o.animate([{ clipPath: "inset(0)" }, { clipPath: d > 0 ? "inset(0 100% 0 0)" : "inset(0 0 0 100%)" }], opt);
    const fa = nw.querySelector(".lb-fig")?.animate([{ transform: `translateX(${d * 16}vw) scale(1.06)`, filter: "blur(6px)" }, { transform: "none", filter: "blur(0)" }], { duration: D + 150, easing: EASE });
    const fb = o.querySelector(".lb-fig")?.animate([{ transform: "none", filter: "blur(0)" }, { transform: `translateX(${-d * 22}vw) scale(.94)`, filter: "blur(4px)" }], opt);
    const s = seam.current;
    if (s) {
      s.querySelector("span")!.textContent = `${String(n + 1).padStart(2, "0")} — ${LOOKS[n].a.toUpperCase()}`;
      s.animate([{ left: d > 0 ? "100%" : "0%", opacity: 1 }, { left: d > 0 ? "0%" : "100%", opacity: 1 }], { duration: D, easing: EASE });
    }
    setTimeout(() => nw.classList.add("live"), D - 380);
    setTimeout(() => {
      nw.style.clipPath = "inset(0)";
      o.style.clipPath = "inset(0 0 0 100%)";
      o.classList.remove("on");
      [a, b, fa, fb].forEach((x) => x?.cancel());
      busy.current = false;
    }, D + 40);
  }, [ready]);
  const next = useCallback(() => go((cur.current + 1) % N, 1), [go]);
  const prev = useCallback(() => go((cur.current - 1 + N) % N, -1), [go]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName)) return;
      if (e.key === "ArrowRight") next();
      if (e.key === "ArrowLeft") prev();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [next, prev]);

  // ---- mouse parallax (lerped in rAF)
  useEffect(() => {
    let raf = 0;
    const mv = (e: PointerEvent) => { pointer.current.x = e.clientX / window.innerWidth - 0.5; pointer.current.y = e.clientY / window.innerHeight - 0.5; };
    const loop = () => {
      const p = pointer.current;
      p.cx += (p.x - p.cx) * 0.06;
      p.cy += (p.y - p.cy) * 0.06;
      const fi = layers.current[cur.current]?.querySelector<HTMLElement>(".lb-fig-in");
      if (fi) fi.style.transform = `translate3d(${p.cx * -18}px, ${p.cy * -10}px, 0) perspective(1400px) rotateY(${p.cx * 4}deg)`;
      if (wmBox.current) wmBox.current.style.transform = `translate(calc(-50% + ${p.cx * 46}px), calc(-50% + ${p.cy * 22}px))`;
      raf = requestAnimationFrame(loop);
    };
    window.addEventListener("pointermove", mv);
    raf = requestAnimationFrame(loop);
    return () => { window.removeEventListener("pointermove", mv); cancelAnimationFrame(raf); };
  }, []);

  // ---- drag + wheel
  const onDown = (e: React.PointerEvent) => { drag.current = { x: e.clientX, on: false }; };
  const onMove = (e: React.PointerEvent) => {
    const dg = drag.current;
    if (!dg) return;
    const dx = e.clientX - dg.x;
    if (!dg.on && Math.abs(dx) > 6) dg.on = true;
    if (dg.on && !busy.current) {
      const f = layers.current[cur.current]?.querySelector<HTMLElement>(".lb-fig");
      if (f) f.style.transform = `translateX(${dx * 0.35}px) rotate(${dx * 0.004}deg)`;
    }
  };
  const onUp = (e: React.PointerEvent) => {
    const dg = drag.current;
    drag.current = null;
    if (!dg?.on) return;
    const dx = e.clientX - dg.x;
    const f = layers.current[cur.current]?.querySelector<HTMLElement>(".lb-fig");
    if (Math.abs(dx) > 70) { if (f) f.style.transform = ""; if (dx < 0) next(); else prev(); return; }
    if (f) { const a = f.animate([{ transform: f.style.transform || "none" }, { transform: "none" }], { duration: 700, easing: OUT }); a.finished.then(() => { f.style.transform = ""; }).catch(() => undefined); }
  };
  const onWheel = (e: React.WheelEvent) => {
    if ((e.target as HTMLElement).closest(".lb-panel")) return;
    const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (Math.abs(d) <= 18 || wheelLock.current) return;
    wheelLock.current = true;
    setTimeout(() => { wheelLock.current = false; }, 1300);
    if (d > 0) next(); else prev();
  };

  const look = LOOKS[idx];
  const closed = L.phone || L.vw < 900 ? !panelOpen : false;
  const small = L.vw < 900;
  const pre = !ready;
  const nameKey = `${look.a} × ${look.b}`;

  return (
    <div className={`${inter.variable} lb${pre ? " pre" : ""}`} style={{ "--lb-panel": `${L.panelW}px`, "--lb-panelw": `${L.panelW || Math.min(440, L.vw)}px` } as React.CSSProperties} onWheel={onWheel}>
      <div className="lb-stage" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp}>
        <Wordmark text={wmText(look)} dir={dir} stageW={L.stageW} boxRef={wmBox} />
        <div className="lb-layers">
          {LOOKS.map((lk, i) => {
            const f = figBox(lk, L);
            return (
              <div key={i} className="lb-layer" ref={(el) => { layers.current[i] = el; }} style={{ zIndex: i === 0 ? 2 : 1 }}>
                <div className="lb-fig" style={{ left: f.left, top: f.top, width: f.imgW, height: f.imgH }}>
                  <div className="lb-fig-in">
                    <div className="lb-shadow" style={{ left: lk.box[0] * f.imgW + f.sw / 2, top: lk.box[3] * f.imgH, width: f.sw * 1.25, height: f.sw * 1.25 * 0.16 }} />
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={lk.img} alt={`${lk.a} ${lk.b}`} draggable={false} />
                    <div className="lb-hit" style={{ left: lk.box[0] * f.imgW, top: lk.box[1] * f.imgH, width: f.sw, height: (lk.box[3] - lk.box[1]) * f.imgH }} />
                    {lk.items.map((it, k) => {
                      const ax = f.left + it.x * f.imgW, tagW = (L.phone ? 150 + 24 : 186 + 40), m = 12;
                      const fitsL = ax - tagW >= m, fitsR = ax + tagW <= L.stageW - m;
                      const side = it.side === "l" ? (fitsL ? "l" : "r") : fitsR ? "r" : "l";
                      return (
                        <div key={k} className={`lb-spot ${side}`} style={{ left: `${it.x * 100}%`, top: `${it.y * 100}%` }}>
                          <span className="d" style={{ transitionDelay: `${k * 140}ms` }} />
                          <span className="leg" style={{ transitionDelay: `${180 + k * 140}ms` }} />
                          <button type="button" className="lb-tag" style={{ transitionDelay: `${320 + k * 140}ms` }} tabIndex={-1}>
                            <span className="n">{it.name}</span>
                            <span className="p">{it.tag}</span>
                            <span className="more">{it.desc}</span>
                            <span className="c" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <div className="lb-seam" ref={seam}><span>01</span></div>
      </div>

      <nav className="lb-nav" style={{ opacity: pre ? 0 : 1, transition: "opacity .8s .2s" }}>
        <span className="lb-logo">INTERVIEWIQ</span>
        <div className="lb-nav-r">
          <Link href="/register" className="lb-link lb-nav-item"><span>Create account</span></Link>
          {small && <button type="button" className="lb-link lb-nav-item" onClick={() => setPanelOpen(true)}><span>Sign in</span></button>}
        </div>
      </nav>

      <div className="lb-count" style={{ opacity: pre ? 0 : 1, transition: "opacity .8s .4s" }}>
        <div className="lb-count-row"><Reel digit={0} /><Reel digit={idx + 1} delay={70} /><span className="lb-of">/{String(N).padStart(2, "0")}</span></div>
        <div className="lb-prog"><i style={{ transform: `scaleX(${(idx + 1) / N})` }} /></div>
      </div>

      <button type="button" className="lb-arrow l" aria-label="Previous look" onClick={prev}><b /></button>
      <button type="button" className="lb-arrow r" aria-label="Next look" onClick={next}><b /></button>

      <div className="lb-info" style={{ opacity: pre ? 0 : 1, transition: "opacity .8s .5s" }}>
        <Swap className="lb-t" value={nameKey} dir={dir} />
        <Swap className="lb-t" value={look.module} dir={dir} delay={55} />
        <Swap className="lb-g" value={`This module: ${look.items.length} features`} dir={dir} delay={110} />
        <Swap className="lb-g" value="Hover a dot to read more" dir={dir} delay={165} />
        <div className="lb-gap" />
        <Swap className="lb-t" value="Sign in to open it" dir={dir} delay={220} />
      </div>

      <div className="lb-mark" style={{ opacity: pre ? 0 : 1, transition: "opacity .8s .6s" }}>
        <Swap value={look.a} dir={dir} /><Swap value="×" dir={dir} /><Swap value={look.b} dir={dir} />
      </div>

      <div className="lb-hint" style={{ opacity: pre ? 0 : 1, transition: "opacity .8s .6s" }}>
        <span className="h1 tx"><b>Drag</b> to browse</span>
        <span style={{ display: "flex", gap: 6 }}>
          {LOOKS.map((_, i) => <button key={i} type="button" aria-label={`Look ${i + 1}`} className={`lb-dot${i === idx ? " act" : ""}`} onClick={() => go(i, i > cur.current ? 1 : -1)}><i /></button>)}
        </span>
        <span className="h2 tx"><b>Hover</b> a dot</span>
      </div>

      <div className={`lb-scrim${small && panelOpen ? " show" : ""}`} onClick={() => setPanelOpen(false)} />
      <aside className={`lb-panel${closed ? " closed" : ""}`}>
        {small && <button type="button" aria-label="Close" onClick={() => setPanelOpen(false)} style={{ position: "absolute", right: 18, top: 18, fontSize: 22 }}>×</button>}
        <h1>{title}</h1>
        <p className="sub">{subtitle}</p>
        <div style={{ marginTop: 26 }}>{children}</div>
      </aside>

      {!loaderGone && (
        <div className={`lb-loader${loaderOut ? " out" : ""}`}>
          <div className="w">{Array.from("INTERVIEWIQ").map((c, i) => <i key={i} style={{ animationDelay: `${i * 45}ms` }}>{c}</i>)}</div>
          <div className="pct">{String(pct).padStart(3, "0")}</div>
        </div>
      )}
    </div>
  );
}
