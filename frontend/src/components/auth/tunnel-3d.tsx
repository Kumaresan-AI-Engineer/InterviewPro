"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { createRobot, type RobotShot } from "./robot-3d";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import "./tunnel-3d.css";

/* The login scene, modelled on the reference animation:
   - a dense, aligned wall of cards curving around a round glossy floor
   - the camera starts far back, swoops over the figure from above, then settles low in front of him
   - scroll / drag walks the figure around the wall (he walks the way you drag)
   - click a card: he walks to the wall pointing at it, the card lifts off and grows into a big live-preview screen with its title
   The figure is the InterviewIQ robot mascot, built in code (robot-3d.ts): walk cycle, idle, blink, wave / nod / shake / cheer, and a pointing arm. */

const COLS = 34, STEP = (Math.PI * 2) / COLS, R = 11, REST = 4.4, NEAR = R - 1.5; // NEAR: where he stands to reach a card
const ROWS = [0.95, 2.45, 3.95, 5.45];
const CW = 1.92, CH = 1.41;
const HERO = [0, 7, 14, 20, 27];
const HERO_LABEL = ["Resume Intelligence", "Mock Interviews", "Search & Matching", "Enhance Drafts", "Insights"];
const HERO_SUB = ["Search every resume, draft a tailored copy in one click", "Practice with questions drawn from real interview rounds", "Vector search, reranking and a matching agent", "Re-word and re-target a resume to a JD", "Skill gaps and interview trends across rounds"];
const KIND_TITLE = ["Candidate profile", "JD match", "Interview score", "Skill gaps", "Mock interviewer", "Match logic", "Interview rounds", "Skill set"];
const PW = 3.6, PH = 2.25; // the big preview screen
const PREVIEW_OF = [0, 2, 1, 4, 1, 2, 1, 0]; // which module screen each kind of card opens (0 resumes, 1 interview, 2 search, 3 drafts, 4 insights)

const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const unwrapTo = (cur: number, target: number) => target + Math.round((cur - target) / (Math.PI * 2)) * Math.PI * 2;
const ease = (t: number) => t * t * (3 - 2 * t);
const lerp = THREE.MathUtils.lerp;

// ---------------------------------------------------------------- canvas helpers
function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
const tex = (cv: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

/** One card of the wall (drawn at 2x so it stays sharp). */
function face(kind: number, seed: number, hero?: string): THREE.CanvasTexture {
  const W = 480, H = 352, cv = document.createElement("canvas"); cv.width = W * 2; cv.height = H * 2;
  const c = cv.getContext("2d")!; c.scale(2, 2);
  const pct = 72 + ((seed * 7) % 25);
  const bar = (x: number, y: number, w: number, col = "rgba(40,44,110,.16)") => { c.fillStyle = col; rr(c, x, y, w, 14, 7); c.fill(); };
  const g = c.createLinearGradient(0, 0, W, H);
  if (hero) { g.addColorStop(0, "#4f46e5"); g.addColorStop(1, "#7c3aed"); } else if (kind === 5) { g.addColorStop(0, "#14163a"); g.addColorStop(1, "#0b0c24"); } else { g.addColorStop(0, "#fbfbff"); g.addColorStop(1, "#e3e7ff"); }
  c.fillStyle = g; rr(c, 0, 0, W, H, 26); c.fill();
  c.textBaseline = "top";
  const tag = (t: string, col = "rgba(27,29,58,.55)") => { c.fillStyle = col; c.font = "600 22px system-ui, sans-serif"; c.fillText(t.toUpperCase(), 34, 34); };
  const ink = "#1b1d3a";
  if (hero) {
    tag("InterviewIQ", "rgba(255,255,255,.7)"); c.fillStyle = "#fff"; c.font = "500 54px system-ui, sans-serif";
    const words = hero.split(" "); c.fillText(words.slice(0, 2).join(" "), 34, 84); if (words.length > 2) c.fillText(words.slice(2).join(" "), 34, 148);
    bar(34, 250, 330, "rgba(255,255,255,.4)"); bar(34, 284, 240, "rgba(255,255,255,.3)");
  } else if (kind === 0) {
    c.fillStyle = "#8b8dfc"; c.beginPath(); c.arc(70, 78, 30, 0, 7); c.fill(); bar(120, 62, 200); bar(34, 140, 380); bar(34, 176, 330); bar(34, 212, 360); bar(34, 248, 250);
  } else if (kind === 1) {
    tag("JD match"); c.fillStyle = ink; c.font = "200 124px system-ui, sans-serif"; c.fillText(`${pct}%`, 34, 90); c.fillStyle = "rgba(40,44,110,.14)"; rr(c, 34, 270, 410, 14, 7); c.fill();
    const m = c.createLinearGradient(34, 0, 444, 0); m.addColorStop(0, "#6366f1"); m.addColorStop(1, "#8b5cf6"); c.fillStyle = m; rr(c, 34, 270, 410 * (pct / 100), 14, 7); c.fill();
  } else if (kind === 2) {
    tag(`Round ${1 + (seed % 3)}`); c.lineWidth = 16; c.strokeStyle = "rgba(40,44,110,.14)"; c.beginPath(); c.arc(112, 218, 66, 0, 7); c.stroke();
    c.strokeStyle = "#6366f1"; c.lineCap = "round"; c.beginPath(); c.arc(112, 218, 66, -Math.PI / 2, -Math.PI / 2 + (pct / 100) * 6.28); c.stroke();
    c.fillStyle = ink; c.font = "300 88px system-ui, sans-serif"; c.fillText((pct / 10).toFixed(1), 224, 176);
  } else if (kind === 3) {
    tag("Skill gaps"); for (let k = 0; k < 8; k++) { const h = 40 + ((seed * 29 + k * 41) % 170); const gr = c.createLinearGradient(0, 336 - h, 0, 336); gr.addColorStop(0, "#818cf8"); gr.addColorStop(1, "#6366f1"); c.fillStyle = gr; rr(c, 40 + k * 52, 336 - h, 36, h, 6); c.fill(); }
  } else if (kind === 4) {
    tag("Interviewer"); c.fillStyle = "rgba(40,44,110,.1)"; rr(c, 34, 88, 340, 66, 22); c.fill(); c.fillStyle = ink; c.font = "23px system-ui, sans-serif"; c.fillText("Walk me through your RAG pipeline.", 50, 110);
    c.fillStyle = "#6366f1"; rr(c, 110, 180, 336, 66, 22); c.fill(); c.fillStyle = "#fff"; c.fillText("Chunking, embeddings, rerank…", 128, 202);
    [0, 1, 2].forEach((k) => { c.fillStyle = "#6366f1"; c.beginPath(); c.arc(48 + k * 18, 288, 6, 0, 7); c.fill(); });
  } else if (kind === 5) {
    [0, 1, 2].forEach((k) => { c.fillStyle = ["#6366f1", "#8b5cf6", "#c084fc"][k]; c.beginPath(); c.arc(44 + k * 24, 46, 8, 0, 7); c.fill(); });
    c.font = "28px ui-monospace, Menlo, monospace"; c.fillStyle = "#a5b4fc"; c.fillText("skills.match(jd)", 34, 112); c.fillStyle = "#f0abfc"; c.fillText("→ LangGraph · Qdrant", 34, 166); c.fillStyle = "#6ee7b7"; c.fillText(`✓ ${pct}% aligned`, 34, 220);
  } else if (kind === 6) {
    tag("Rounds"); ["Screen", "Tech", "Panel", "HR"].forEach((t, k) => { const on = k <= seed % 4; c.fillStyle = on ? "#6366f1" : "rgba(40,44,110,.1)"; rr(c, 34 + k * 102, 104, 94, 50, 10); c.fill(); c.fillStyle = on ? "#fff" : ink; c.font = "21px system-ui, sans-serif"; c.fillText(t, 34 + k * 102 + 24, 118); });
    c.fillStyle = "rgba(40,44,110,.14)"; rr(c, 34, 230, 410, 12, 6); c.fill(); c.fillStyle = "#6366f1"; rr(c, 34, 230, 102 * (1 + (seed % 4)), 12, 6); c.fill();
  } else {
    tag("Skills"); ["Python", "FastAPI", "RAG", "Agents", "Qdrant", "React"].forEach((t, k) => { const x = 34 + (k % 3) * 138, y = 104 + Math.floor(k / 3) * 70, hot = (seed + k) % 3 === 0; c.fillStyle = hot ? "#6366f1" : "rgba(99,102,241,.2)"; rr(c, x, y, 124, 50, 25); c.fill(); c.fillStyle = hot ? "#fff" : "#3b3f8f"; c.font = "21px system-ui, sans-serif"; c.fillText(t, x + 22, y + 13); });
  }
  return tex(cv);
}

/** The big "live preview" screen shown when a card is pulled off the wall: an app window with real-looking content for that module. */
function preview(i: number): THREE.CanvasTexture {
  const W = 1280, H = 800, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const c = cv.getContext("2d")!; c.textBaseline = "top";
  const F = (n: number, w = 500) => `${w} ${n}px system-ui, "Segoe UI", sans-serif`;
  const acc = ["#6366f1", "#7c3aed", "#4f46e5", "#8b5cf6", "#6366f1"][i % 5];
  c.fillStyle = "#f6f7ff"; c.fillRect(0, 0, W, H);
  c.fillStyle = "#ffffff"; c.fillRect(0, 0, W, 64); c.fillStyle = "#e4e6f7"; c.fillRect(0, 63, W, 2);
  ["#fb7185", "#fbbf24", "#34d399"].forEach((col, k) => { c.fillStyle = col; c.beginPath(); c.arc(34 + k * 30, 32, 9, 0, 7); c.fill(); });
  c.fillStyle = "#eef0ff"; rr(c, 200, 16, 520, 32, 16); c.fill(); c.fillStyle = "#8a8fb8"; c.font = F(20, 400); c.fillText("interviewiq.app / " + HERO_LABEL[i % 5].toLowerCase().replace(/[^a-z]+/g, "-"), 224, 21);
  c.fillStyle = "#12143a"; c.fillRect(0, 65, 230, H - 65);
  ["Resumes", "Interviews", "Search", "Drafts", "Insights"].forEach((t, k) => { if (k === i % 5) { c.fillStyle = acc; rr(c, 16, 92 + k * 64, 198, 46, 12); c.fill(); } c.fillStyle = k === i % 5 ? "#fff" : "#9aa0d4"; c.font = F(24, 500); c.fillText(t, 44, 102 + k * 64); });
  const X = 270; c.fillStyle = "#1b1d3a"; c.font = F(46, 600); c.fillText(HERO_LABEL[i % 5], X, 96);
  const card = (x: number, y: number, w: number, h: number) => { c.fillStyle = "#fff"; rr(c, x, y, w, h, 18); c.fill(); c.strokeStyle = "#e6e8fa"; c.lineWidth = 2; c.stroke(); };
  const bar = (x: number, y: number, w: number, col = "#e4e6f7", h = 16) => { c.fillStyle = col; rr(c, x, y, w, h, h / 2); c.fill(); };
  if (i % 5 === 0) {
    [["128", "Resumes indexed"], ["94%", "Best match"], ["12", "Drafts ready"]].forEach(([n, l], k) => { card(X + k * 310, 170, 290, 150); c.fillStyle = acc; c.font = F(60, 300); c.fillText(n, X + k * 310 + 26, 186); c.fillStyle = "#6b6f99"; c.font = F(22, 500); c.fillText(l, X + k * 310 + 28, 268); });
    ["Asha Menon", "Rohan Iyer", "Priya Nair", "Karan Shah"].forEach((n, k) => { const y = 350 + k * 98; card(X, y, 900, 82); c.fillStyle = "#c7c9fb"; c.beginPath(); c.arc(X + 50, y + 41, 24, 0, 7); c.fill(); c.fillStyle = "#1b1d3a"; c.font = F(26, 600); c.fillText(n, X + 92, y + 14); bar(X + 92, y + 52, 160 + k * 20, "#e4e6f7", 12); bar(X + 540, y + 33, 250, "#e4e6f7"); bar(X + 540, y + 33, 250 * (0.95 - k * 0.1), acc); c.fillStyle = acc; c.font = F(28, 600); c.fillText(`${95 - k * 9}%`, X + 812, y + 24); });
  } else if (i % 5 === 1) {
    card(X, 170, 560, 560); const msgs: [string, boolean][] = [["Walk me through your RAG pipeline.", false], ["Chunking, embeddings, then a reranker.", true], ["How do you pick the chunk size?", false], ["About 220 words with overlap.", true]];
    msgs.forEach(([t, me], k) => { const y = 200 + k * 120, w = 440; c.fillStyle = me ? acc : "#eceefc"; rr(c, me ? X + 100 : X + 24, y, w, 92, 24); c.fill(); c.fillStyle = me ? "#fff" : "#1b1d3a"; c.font = F(24, 500); c.fillText(t, (me ? X + 100 : X + 24) + 24, y + 30); });
    card(X + 600, 170, 300, 270); c.lineWidth = 22; c.strokeStyle = "#e4e6f7"; c.beginPath(); c.arc(X + 750, 300, 70, 0, 7); c.stroke(); c.strokeStyle = acc; c.lineCap = "round"; c.beginPath(); c.arc(X + 750, 300, 70, -Math.PI / 2, -Math.PI / 2 + 0.86 * 6.28); c.stroke(); c.fillStyle = "#1b1d3a"; c.font = F(52, 300); c.fillText("8.6", X + 712, 276);
    ["Screen", "Tech", "Panel", "HR"].forEach((t, k) => { c.fillStyle = k < 3 ? acc : "#e4e6f7"; rr(c, X + 600 + (k % 2) * 154, 470 + Math.floor(k / 2) * 84, 146, 66, 14); c.fill(); c.fillStyle = k < 3 ? "#fff" : "#6b6f99"; c.font = F(24, 600); c.fillText(t, X + 600 + (k % 2) * 154 + 36, 470 + Math.floor(k / 2) * 84 + 18); });
  } else if (i % 5 === 2) {
    card(X, 170, 900, 84); c.fillStyle = "#1b1d3a"; c.font = F(28, 500); c.fillText("python backend engineer, fastapi, rag", X + 28, 196);
    ["Selva Kumar", "Meera Rao", "Dev Patel", "Anika Das"].forEach((n, k) => { const y = 290 + k * 112; card(X, y, 900, 96); c.fillStyle = "#1b1d3a"; c.font = F(28, 600); c.fillText(n, X + 28, y + 16); ["Python", "FastAPI", "Qdrant"].forEach((t, j) => { c.fillStyle = "#eceefc"; rr(c, X + 28 + j * 130, y + 54, 118, 32, 16); c.fill(); c.fillStyle = "#3b3f8f"; c.font = F(20, 500); c.fillText(t, X + 28 + j * 130 + 20, y + 59); }); bar(X + 560, y + 40, 220); bar(X + 560, y + 40, 220 * (0.96 - k * 0.12), acc, 16); c.fillStyle = acc; c.font = F(32, 600); c.fillText(`${96 - k * 12}`, X + 810, y + 28); });
  } else if (i % 5 === 3) {
    [["Before", "#9aa0c4"], ["After", acc]].forEach(([t, col], k) => { const x = X + k * 460; card(x, 170, 440, 560); c.fillStyle = col; c.font = F(26, 700); c.fillText(t, x + 28, 190); for (let r = 0; r < 9; r++) { const y = 250 + r * 52, hot = k === 1 && (r === 1 || r === 4 || r === 6); if (hot) { c.fillStyle = "rgba(99,102,241,.16)"; rr(c, x + 20, y - 8, 400, 36, 8); c.fill(); } bar(x + 28, y, 280 + ((r * 53) % 100), hot ? acc : "#dfe1f5", 14); } });
  } else {
    card(X, 170, 560, 330); for (let k = 0; k < 8; k++) { const h = 60 + ((k * 61) % 190); const gr = c.createLinearGradient(0, 470 - h, 0, 470); gr.addColorStop(0, "#818cf8"); gr.addColorStop(1, acc); c.fillStyle = gr; rr(c, X + 36 + k * 64, 470 - h, 44, h, 8); c.fill(); }
    card(X + 600, 170, 300, 330); c.lineWidth = 30; ([[0.55, acc], [0.25, "#a78bfa"], [0.2, "#e4e6f7"]] as [number, string][]).reduce((a, [f, col]) => { c.strokeStyle = col; c.beginPath(); c.arc(X + 750, 335, 82, a, a + f * 6.28); c.stroke(); return a + f * 6.28; }, -Math.PI / 2);
    card(X, 530, 900, 200); c.strokeStyle = acc; c.lineWidth = 6; c.beginPath(); for (let k = 0; k <= 30; k++) { const x = X + 30 + k * 28.5, y = 660 - 40 * Math.sin(k / 3.2) - k * 2.2; if (k) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke();
  }
  return tex(cv);
}

type Pick = { idx: number; col: number } | null;
type Card = THREE.Mesh & { userData: { col: number; row: number; kind: number; hero: number; bp: THREE.Vector3; bq: THREE.Quaternion } };

export function Tunnel({ active, onActive, onInteract }: { active: number; onActive: (i: number, byUser: boolean) => void; onInteract?: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ goto: (module: number) => void }>({ goto: () => {} });
  const cb = useRef(onActive);
  const ia = useRef(onInteract);
  const [title, setTitle] = useState<{ t: string; sub: string } | null>(null);
  useEffect(() => { cb.current = onActive; ia.current = onInteract; });
  useEffect(() => { api.current.goto(active); }, [active]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let raf = 0;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);
    renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none";

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05060f);
    scene.fog = new THREE.Fog(0x05060f, 15, 38);
    const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 90);

    // ---- floor: glossy mirror (dark indigo) with a soft glow and rings
    const fc = document.createElement("canvas"); fc.width = fc.height = 512;
    const fx = fc.getContext("2d")!; const fg = fx.createRadialGradient(256, 256, 10, 256, 256, 256);
    fg.addColorStop(0, "rgba(129,140,248,.5)"); fg.addColorStop(0.5, "rgba(99,102,241,.16)"); fg.addColorStop(1, "rgba(20,20,60,0)"); fx.fillStyle = fg; fx.fillRect(0, 0, 512, 512);
    const floorTex = new THREE.CanvasTexture(fc);
    const mirror = new Reflector(new THREE.CircleGeometry(R + 1, 64), { color: 0x2a2c4c, textureWidth: 768, textureHeight: 768, clipBias: 0.003 });
    mirror.rotation.x = -Math.PI / 2; mirror.position.y = -0.02; scene.add(mirror);
    const glow = new THREE.Mesh(new THREE.CircleGeometry(R + 1, 64), new THREE.MeshBasicMaterial({ map: floorTex, transparent: true, depthWrite: false }));
    glow.rotation.x = -Math.PI / 2; scene.add(glow);
    [REST - 0.4, REST + 0.5, NEAR].forEach((r, k) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012, 6, 128), new THREE.MeshBasicMaterial({ color: k === 2 ? 0xc084fc : 0x818cf8, transparent: true, opacity: k === 2 ? 0.3 : 0.55 }));
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.01; scene.add(ring);
    });

    // ---- the wall: a dense grid, every card the same size and perfectly aligned
    const kinds = 8, variants = 2;
    const faces: THREE.CanvasTexture[] = [];
    for (let k = 0; k < kinds; k++) for (let v = 0; v < variants; v++) faces.push(face(k, v * 5 + k));
    const heroFaces = HERO_LABEL.map((l, i) => face(0, i, l));
    const previews = HERO_LABEL.map((_, i) => preview(i));
    const geo = new THREE.PlaneGeometry(CW, CH);
    const mats = [...faces, ...heroFaces].map((t) => new THREE.MeshBasicMaterial({ map: t }));
    const cards: Card[] = [];
    ROWS.forEach((y, r) => {
      for (let c = 0; c < COLS; c++) {
        const hero = r === 1 ? HERO.indexOf(c) : -1;
        const kind = (r * 3 + c * 2) % kinds;
        const m = new THREE.Mesh(geo, hero >= 0 ? mats[kinds * variants + hero] : mats[kind * variants + ((r + c) % variants)]) as unknown as Card;
        const a = c * STEP;
        m.position.set(Math.sin(a) * R, y, Math.cos(a) * R);
        m.lookAt(0, y, 0);
        m.userData = { col: c, row: r, kind, hero, bp: m.position.clone(), bq: m.quaternion.clone() };
        scene.add(m); cards.push(m);
      }
    });
    // outline that pulses around the card he is pointing at
    const selMat = new THREE.MeshBasicMaterial({ color: 0xa78bfa, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    const sel = new THREE.Mesh(new THREE.PlaneGeometry(CW * 1.14, CH * 1.14), selMat); sel.visible = false; scene.add(sel);
    // the screen that a pulled card turns into
    const panelMat = new THREE.MeshBasicMaterial({ map: previews[0], toneMapped: false });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), panelMat); panel.visible = false; scene.add(panel);

    // ---- lights + dust
    scene.add(new THREE.HemisphereLight(0xc7d2fe, 0x1b1034, 1.7));
    const key = new THREE.PointLight(0xdbe0ff, 45, 16, 1.6); scene.add(key);
    const rim = new THREE.PointLight(0x8b5cf6, 60, 14, 1.4); scene.add(rim);
    const rim2 = new THREE.PointLight(0xc084fc, 25, 10, 1.6); scene.add(rim2);
    const dc = document.createElement("canvas"); dc.width = dc.height = 32; const dx = dc.getContext("2d")!; const dgr = dx.createRadialGradient(16, 16, 0, 16, 16, 16);
    dgr.addColorStop(0, "rgba(255,255,255,1)"); dgr.addColorStop(1, "rgba(255,255,255,0)"); dx.fillStyle = dgr; dx.fillRect(0, 0, 32, 32);
    const dotTex = new THREE.CanvasTexture(dc);
    const dust = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0xc7d2fe, size: 0.07, transparent: true, opacity: 0.8, depthWrite: false, map: dotTex, alphaTest: 0.01 }));
    const dp = new Float32Array(180 * 3); for (let i = 0; i < 180; i++) { const a = Math.random() * 6.28, rr2 = Math.random() * (R - 1); dp[i * 3] = Math.sin(a) * rr2; dp[i * 3 + 1] = Math.random() * 8; dp[i * 3 + 2] = Math.cos(a) * rr2; }
    dust.geometry.setAttribute("position", new THREE.BufferAttribute(dp, 3)); scene.add(dust);

    // ---- the figure: the procedural robot mascot (robot-3d.ts)
    const man = new THREE.Group(); scene.add(man);
    const robot = createRobot(); man.add(robot.root);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.55, 32), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.02; shadow.scale.set(1, 0.75, 1); man.add(shadow);
    const play = (n: RobotShot) => robot.play(n);
    const lastTarget = new THREE.Vector3();

    // ---- state
    const s = { phi: 0, phit: 0, d: REST, dt: REST, yaw: 0, ext: 0, pick: null as Pick, pulled: -1, stage: 0, hold: 0, pickT: 0, panelT: 0, panelCard: -1, intro: 0, waved: false, lastAct: performance.now(), last: -1, drag: null as { x: number; moved: boolean } | null, idle: 0 as unknown as ReturnType<typeof setTimeout>, hop: -1e9 };
    const camPos = new THREE.Vector3(0, 12, -20), camLook = new THREE.Vector3(0, 1.5, 0);
    const right = new THREE.Vector3(), fwd = new THREE.Vector3(), P = new THREE.Vector3(), tmp = new THREE.Vector3(), cr = new THREE.Vector3(), cu = new THREE.Vector3(), cf = new THREE.Vector3();

    const nearestModule = (phi: number) => {
      const col = ((Math.round(phi / STEP) % COLS) + COLS) % COLS;
      let best = 0, bd = 99;
      HERO.forEach((h, i) => { const dd = Math.min(Math.abs(h - col), COLS - Math.abs(h - col)); if (dd < bd) { bd = dd; best = i; } });
      return best;
    };
    const report = (byUser: boolean) => { const m = nearestModule(s.phit); if (m !== s.last) { s.last = m; cb.current(m, byUser); } };
    const release = () => { if (s.pulled >= 0 || s.pick) { s.pulled = -1; s.pick = null; s.stage = 0; s.dt = REST; setTitle(null); } };
    const snap = () => { s.phit = Math.round(s.phit / STEP) * STEP; report(true); };
    api.current.goto = (mod) => { if (s.last === mod) return; s.last = mod; release(); s.phit = unwrapTo(s.phit, HERO[mod] * STEP); };

    const fit = () => { const w = el.clientWidth || 1, h = el.clientHeight || 1; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    fit(); const ro = new ResizeObserver(fit); ro.observe(el);

    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    const click = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      if (s.pulled >= 0) { release(); return; }
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects(cards.filter((c) => c.visible), false)[0];
      if (!hit) return;
      const u = (hit.object as Card).userData;
      s.pick = { idx: cards.indexOf(hit.object as Card), col: u.col }; s.stage = 1; s.hold = 0; // stage 1: point at it first; the walk starts after a short hold
    };
    const down = (e: PointerEvent) => { s.lastAct = performance.now(); ia.current?.(); s.drag = { x: e.clientX, moved: false }; }; // any touch of the scene stops the automatic module tour
    const move = (e: PointerEvent) => {
      const dg = s.drag; if (!dg) return;
      const dx = e.clientX - dg.x;
      if (Math.abs(dx) > 5) { dg.moved = true; release(); }
      if (dg.moved) { dg.x = e.clientX; s.phit -= dx * 0.0042; clearTimeout(s.idle); s.idle = setTimeout(snap, 260); } // he walks the way you drag (right = right)
    };
    const up = (e: PointerEvent) => { const dg = s.drag; s.drag = null; if (dg && !dg.moved) click(e); else if (dg) { clearTimeout(s.idle); s.idle = setTimeout(snap, 120); } };
    const wheel = (e: WheelEvent) => {
      e.preventDefault(); s.lastAct = performance.now(); ia.current?.(); release();
      const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      s.phit -= Math.max(-80, Math.min(80, d)) * 0.0026; clearTimeout(s.idle); s.idle = setTimeout(snap, 240); report(true); // scroll down / right = walk right
    };
    const gesture = (e: Event) => { s.hop = performance.now(); play(String((e as CustomEvent).detail ?? "").includes("no") ? "no" : "yes"); };
    const cv = renderer.domElement;
    cv.addEventListener("pointerdown", down); window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
    cv.addEventListener("wheel", wheel, { passive: false }); window.addEventListener("iq-gesture", gesture);

    const clock = new THREE.Clock();
    const maxDt = (window as unknown as { __IQ_MAXDT?: number }).__IQ_MAXDT ?? 0.05; // frame-time cap; tests on a software renderer raise it
    if ((window as unknown as { __IQ_MAXDT?: number }).__IQ_MAXDT) (window as unknown as { __iq: () => unknown }).__iq = () => ({ pulled: s.pulled, pick: s.pick, d: s.d, dt: s.dt, phi: s.phi, phit: s.phit, panelT: s.panelT, intro: s.intro, stage: s.stage, hold: s.hold, pickT: s.pickT }); // test hook
    if ((window as unknown as { __IQ_MAXDT?: number }).__IQ_MAXDT) (window as unknown as { __iqPlay: (n: RobotShot) => void }).__iqPlay = (n) => robot.play(n); // test hook
    const loop = () => {
      const dt = Math.min(clock.getDelta(), maxDt) * ((window as unknown as { __IQ_SPEED?: number }).__IQ_SPEED ?? 1), t = clock.elapsedTime; // __IQ_SPEED: test hook to freeze a moment for a screenshot
      s.phi += (s.phit - s.phi) * (1 - Math.exp(-dt * 3.2));
      s.d += (s.dt - s.d) * (1 - Math.exp(-dt * 2.2));
      const arc = THREE.MathUtils.clamp((s.phit - s.phi) / 0.3, -1, 1), rad = THREE.MathUtils.clamp((s.dt - s.d) / 0.9, -1, 1);
      const moving = Math.abs(arc) > 0.04 || Math.abs(rad) > 0.04;
      fwd.set(Math.sin(s.phi), 0, Math.cos(s.phi)); right.set(-Math.cos(s.phi), 0, Math.sin(s.phi));
      P.copy(fwd).multiplyScalar(s.d);
      // heading: faces the camera at rest; three-quarter toward the way he strafes; turns to the wall walking in, back to the camera walking out
      const faceWall = !!s.pick && s.stage >= 1 && s.stage <= 3; // while selecting he turns to the wall and reaches for the card
      tmp.copy(fwd).multiplyScalar(faceWall ? 0.9 + rad * 0.4 : -0.9 + rad * 1.6).addScaledVector(right, -arc * 0.8);
      s.yaw += wrapPi(Math.atan2(tmp.x, tmp.z) - s.yaw) * (1 - Math.exp(-dt * 6));
      man.position.copy(P).addScaledVector(right, ease(Math.min(1, s.panelT)) * 1.1); man.rotation.y = s.yaw; // steps aside to the right while a card is open, so the screen is clear
      const hp = (performance.now() - s.hop) / 650; man.position.y = hp >= 0 && hp < 1 ? Math.sin(hp * Math.PI) * 0.1 : 0;

      // selecting: 1) stand and point at the chosen card (glowing outline), 2) walk up to it, 3) it lifts off the wall
      if (s.pick && s.pulled < 0 && s.stage === 1) { s.hold += dt; if (s.hold > 1.0) { s.stage = 2; s.phit = unwrapTo(s.phit, s.pick.col * STEP); s.dt = NEAR; report(true); } }
      // arrived at the card -> reach, grab, pull it off the wall (stage 3), then present it (stage 4)
      if (s.pick && s.pulled < 0 && s.stage === 2 && Math.abs(s.phit - s.phi) < 0.05 && Math.abs(s.dt - s.d) < 0.2) { s.stage = 3; s.pickT = 0; }
      if (s.stage === 3 && s.pick) {
        s.pickT += dt;
        if (s.pickT >= 0.5 && s.pulled < 0) { // fingers have closed: the card comes off the wall
          s.pulled = s.pick.idx; s.panelCard = s.pulled; const u = cards[s.pulled].userData;
          panelMat.map = previews[u.hero >= 0 ? u.hero : PREVIEW_OF[u.kind]]; panelMat.needsUpdate = true; panel.visible = true;
          setTitle(u.hero >= 0 ? { t: HERO_LABEL[u.hero], sub: HERO_SUB[u.hero] } : { t: KIND_TITLE[u.kind], sub: "Live preview from the workspace" });
        }
        if (s.pickT >= 1.4) s.stage = 4;
      }
      { const w = window as unknown as { __IQ_FREEZE?: { stage: number; hold?: number; pickT?: number; panelT?: number }; __IQ_SPEED?: number }; // test hook: stop the clock exactly at a chosen moment
        const f = w.__IQ_FREEZE; if (f && s.stage === f.stage && s.hold >= (f.hold ?? 0) && s.pickT >= (f.pickT ?? 0) && s.panelT >= (f.panelT ?? 0)) { w.__IQ_SPEED = 0; w.__IQ_FREEZE = undefined; } }
      // the robot: walk / idle, and an arm that points at the picked card while he walks up to it
      const target = s.pick && s.pulled < 0 ? cards[s.pick.idx] : null;
      s.ext += ((target ? 1 : 0) - s.ext) * Math.min(1, dt * 6);
      if (target) lastTarget.copy(target.position);
      if (!moving && s.pulled < 0 && !s.pick && performance.now() - s.lastAct > 14000) { s.lastAct = performance.now(); play("wave"); } // say hi again when left idle
      const picking = s.stage === 3 && !!s.pick;
      const presenting = s.pulled >= 0 && !moving && s.stage >= 4; // card open: present the screen with an open palm
      robot.update(dt, { walk: moving ? 1 : 0, speed: Math.min(1, Math.abs(arc) + Math.abs(rad)), point: picking ? { at: s.pulled >= 0 ? panel.position : lastTarget, amount: s.pickT < 0.5 ? 1 : lerp(1, 0.55, Math.min(1, (s.pickT - 0.5) / 0.8)), open: s.pickT < 0.35, grab: s.pickT >= 0.35 } : presenting ? { at: panel.position, amount: ease(Math.min(1, s.panelT)) * 0.85, open: true } : s.ext > 0.01 ? { at: lastTarget, amount: s.ext } : null, look: picking ? (s.pulled >= 0 ? panel.position : lastTarget) : presenting ? panel.position : target ? lastTarget : null });

      // camera: swoops in from far back, goes over the figure from above, then settles low in front of him
      s.intro = Math.min(1, s.intro + dt / 5.2);
      const k = s.intro < 0.5 ? ease(s.intro / 0.5) : ease((s.intro - 0.5) / 0.5);
      const back = s.intro < 0.5 ? THREE.MathUtils.lerp(19, 7, k) : THREE.MathUtils.lerp(7, 3.7, k);
      const high = s.intro < 0.5 ? THREE.MathUtils.lerp(7, 9.5, k) : THREE.MathUtils.lerp(9.5, 1.5, k);
      const lookY = s.intro < 0.5 ? THREE.MathUtils.lerp(1.5, 0.4, k) : THREE.MathUtils.lerp(0.4, 1.1, k);
      tmp.copy(fwd).multiplyScalar(s.d - back).setY(high);
      camPos.lerp(tmp, 1 - Math.exp(-dt * (s.intro < 1 ? 5 : 9)));
      tmp.copy(fwd).multiplyScalar(s.d + 0.4).setY(lookY);
      camLook.lerp(tmp, 1 - Math.exp(-dt * (s.intro < 1 ? 5 : 10)));
      camera.position.copy(camPos); camera.lookAt(camLook); camera.updateMatrixWorld();
      if (s.intro >= 1 && !s.waved) { s.waved = true; play("wave"); }
      camera.getWorldDirection(cf); cr.setFromMatrixColumn(camera.matrixWorld, 0); cu.setFromMatrixColumn(camera.matrixWorld, 1);

      // the pulled card grows into a big screen on the left of the view; released, it flies back into the wall
      s.panelT += ((s.pulled >= 0 ? 1 : 0) - s.panelT) * Math.min(1, dt * 3.6);
      if (s.panelCard >= 0) {
        const u = cards[s.panelCard].userData, e = ease(Math.min(1, Math.max(0, s.panelT)));
        cards[s.panelCard].visible = e < 0.02;
        const pk = 4.3 / 6.4; // he now stands close to the wall, so the screen floats nearer the camera (in front of the wall) at the same on-screen size
        tmp.copy(camera.position).addScaledVector(cf, 4.3).addScaledVector(cr, -0.95 * pk).addScaledVector(cu, 0.0);
        panel.position.lerpVectors(u.bp, tmp, e);
        panel.quaternion.slerpQuaternions(u.bq, camera.quaternion, e);
        panel.scale.set(THREE.MathUtils.lerp(CW / PW, pk, e), THREE.MathUtils.lerp(CH / PH, pk, e), 1);
        if (s.pulled < 0 && s.panelT < 0.01) { cards[s.panelCard].visible = true; panel.visible = false; s.panelCard = -1; }
      }

      if (target) { sel.visible = true; sel.position.copy(target.position).multiplyScalar(1.004); sel.quaternion.copy(target.quaternion); selMat.opacity = 0.55 + 0.25 * Math.sin(t * 7); } else sel.visible = false;
      key.position.set(P.x - fwd.x * 2.2 + right.x * 1.2, 3.4, P.z - fwd.z * 2.2 + right.z * 1.2);
      rim.position.set(P.x + fwd.x * 2.6 + right.x * 1.4, 3.2, P.z + fwd.z * 2.6 + right.z * 1.4); rim2.position.set(P.x + fwd.x * 1.2 - right.x * 2.2, 2.2, P.z + fwd.z * 1.2 - right.z * 2.2);
      dust.rotation.y = t * 0.02; dust.position.y = Math.sin(t * 0.4) * 0.15;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    loop();
    report(false);

    return () => {
      cancelAnimationFrame(raf); clearTimeout(s.idle); ro.disconnect(); robot.dispose();
      cv.removeEventListener("pointerdown", down); window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up);
      cv.removeEventListener("wheel", wheel); window.removeEventListener("iq-gesture", gesture);
      scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh || (o as THREE.Points).isPoints) { m.geometry?.dispose(); [m.material].flat().forEach((x) => { (x as THREE.MeshStandardMaterial)?.map?.dispose(); x?.dispose(); }); } });
      floorTex.dispose(); dotTex.dispose(); mirror.getRenderTarget().dispose(); faces.forEach((f) => f.dispose()); heroFaces.forEach((f) => f.dispose()); previews.forEach((f) => f.dispose());
      renderer.dispose(); renderer.domElement.remove();
    };
  }, []);

  return (
    <div className={`c3-scene${title ? " is-pulled" : ""}`} ref={host}>
      <div className="c3-fx" aria-hidden>
        <span className="toast t1"><b>✓</b> Resume parsed · 12 skills</span>
        <span className="toast t2"><b>94%</b> match · Senior AI Engineer</span>
        <span className="toast t3"><b>＋</b> Draft ready to download</span>
      </div>
      {title && <div className="c3-pull" key={title.t}><b>{title.t}</b><em>{title.sub}</em><span>Live preview · click anywhere to put it back</span></div>}
      <p className="c3-hint">Scroll or drag to walk · click a card to pull it off the wall</p>
    </div>
  );
}
