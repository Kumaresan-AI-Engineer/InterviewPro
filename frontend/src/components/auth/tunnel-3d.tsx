"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import "./tunnel-3d.css";

/* The login scene (modelled on the reference animation): a round lit floor inside a tall wall of cards.
   A rigged 3D man is followed from behind. Scroll / drag walks him around the wall; click a card and he walks up to it (pointing at it),
   then the card is pulled off the wall and floats in front of him. Click again and it goes back. */

const COLS = 24, STEP = (Math.PI * 2) / COLS, R = 11, REST = 4.4, NEAR = R - 3.6;
const ROWS = [1.5, 3.6, 5.7];
const CW = 2.6, CH = 1.9;
const HERO = [0, 5, 10, 14, 19];
const HERO_LABEL = ["Resume Intelligence", "Mock Interviews", "Search & Matching", "Enhance Drafts", "Insights"];
const KIND_TITLE = ["Candidate profile", "JD match", "Interview score", "Skill gaps", "Mock interviewer", "Match logic", "Interview rounds", "Skill set"];
const MAN_H = 1.9;

const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const unwrapTo = (cur: number, target: number) => target + Math.round((cur - target) / (Math.PI * 2)) * Math.PI * 2;

// ---------------------------------------------------------------- card faces (drawn once on a canvas, shared between cards)
function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function face(kind: number, seed: number, hero?: string): THREE.CanvasTexture {
  const W = 480, H = 352, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const c = cv.getContext("2d")!;
  const pct = 72 + ((seed * 7) % 25);
  const bar = (x: number, y: number, w: number, col = "rgba(40,44,110,.16)") => { c.fillStyle = col; rr(c, x, y, w, 14, 7); c.fill(); };
  const g = c.createLinearGradient(0, 0, W, H);
  if (hero) { g.addColorStop(0, "#4f46e5"); g.addColorStop(1, "#7c3aed"); } else if (kind === 5) { g.addColorStop(0, "#14163a"); g.addColorStop(1, "#0b0c24"); } else { g.addColorStop(0, "#fbfbff"); g.addColorStop(1, "#e3e7ff"); }
  c.fillStyle = g; rr(c, 0, 0, W, H, 26); c.fill();
  c.strokeStyle = "rgba(255,255,255,.55)"; c.lineWidth = 4; rr(c, 2, 2, W - 4, H - 4, 26); c.stroke();
  c.textBaseline = "top";
  const tag = (t: string, col = "rgba(27,29,58,.55)") => { c.fillStyle = col; c.font = "600 20px system-ui, sans-serif"; c.fillText(t.toUpperCase(), 34, 34); };
  const ink = "#1b1d3a";
  if (hero) {
    tag("InterviewIQ", "rgba(255,255,255,.7)"); c.fillStyle = "#fff"; c.font = "500 50px system-ui, sans-serif";
    const words = hero.split(" "); c.fillText(words.slice(0, 2).join(" "), 34, 84); if (words.length > 2) c.fillText(words.slice(2).join(" "), 34, 144);
    bar(34, 236, 330, "rgba(255,255,255,.4)"); bar(34, 270, 240, "rgba(255,255,255,.3)");
  } else if (kind === 0) {
    c.fillStyle = "#8b8dfc"; c.beginPath(); c.arc(70, 78, 30, 0, 7); c.fill(); bar(120, 62, 200); bar(34, 140, 380); bar(34, 176, 330); bar(34, 212, 360); bar(34, 248, 250);
  } else if (kind === 1) {
    tag("JD match"); c.fillStyle = ink; c.font = "200 120px system-ui, sans-serif"; c.fillText(`${pct}%`, 34, 92); c.fillStyle = "rgba(40,44,110,.14)"; rr(c, 34, 260, 410, 14, 7); c.fill();
    const m = c.createLinearGradient(34, 0, 444, 0); m.addColorStop(0, "#6366f1"); m.addColorStop(1, "#8b5cf6"); c.fillStyle = m; rr(c, 34, 260, 410 * (pct / 100), 14, 7); c.fill();
  } else if (kind === 2) {
    tag(`Round ${1 + (seed % 3)}`); c.lineWidth = 14; c.strokeStyle = "rgba(40,44,110,.14)"; c.beginPath(); c.arc(110, 210, 62, 0, 7); c.stroke();
    c.strokeStyle = "#6366f1"; c.lineCap = "round"; c.beginPath(); c.arc(110, 210, 62, -Math.PI / 2, -Math.PI / 2 + (pct / 100) * 6.28); c.stroke();
    c.fillStyle = ink; c.font = "300 84px system-ui, sans-serif"; c.fillText((pct / 10).toFixed(1), 220, 168);
  } else if (kind === 3) {
    tag("Skill gaps"); for (let k = 0; k < 8; k++) { const h = 40 + ((seed * 29 + k * 41) % 150); const gr = c.createLinearGradient(0, 330 - h, 0, 330); gr.addColorStop(0, "#818cf8"); gr.addColorStop(1, "#6366f1"); c.fillStyle = gr; rr(c, 40 + k * 52, 330 - h, 36, h, 6); c.fill(); }
  } else if (kind === 4) {
    tag("Interviewer"); c.fillStyle = "rgba(40,44,110,.1)"; rr(c, 34, 84, 330, 62, 22); c.fill(); c.fillStyle = ink; c.font = "22px system-ui, sans-serif"; c.fillText("Walk me through your RAG pipeline.", 50, 104);
    c.fillStyle = "#6366f1"; rr(c, 120, 170, 326, 62, 22); c.fill(); c.fillStyle = "#fff"; c.fillText("Chunking, embeddings, rerank…", 138, 190);
    [0, 1, 2].forEach((k) => { c.fillStyle = "#6366f1"; c.beginPath(); c.arc(48 + k * 18, 280, 6, 0, 7); c.fill(); });
  } else if (kind === 5) {
    [0, 1, 2].forEach((k) => { c.fillStyle = ["#6366f1", "#8b5cf6", "#c084fc"][k]; c.beginPath(); c.arc(44 + k * 24, 46, 8, 0, 7); c.fill(); });
    c.font = "26px ui-monospace, Menlo, monospace"; c.fillStyle = "#a5b4fc"; c.fillText("skills.match(jd)", 34, 110); c.fillStyle = "#f0abfc"; c.fillText("→ LangGraph · Qdrant", 34, 160); c.fillStyle = "#6ee7b7"; c.fillText(`✓ ${pct}% aligned`, 34, 210);
  } else if (kind === 6) {
    tag("Rounds"); ["Screen", "Tech", "Panel", "HR"].forEach((t, k) => { const on = k <= seed % 4; c.fillStyle = on ? "#6366f1" : "rgba(40,44,110,.1)"; rr(c, 34 + k * 102, 100, 94, 46, 10); c.fill(); c.fillStyle = on ? "#fff" : ink; c.font = "20px system-ui, sans-serif"; c.fillText(t, 34 + k * 102 + 26, 112); });
    c.fillStyle = "rgba(40,44,110,.14)"; rr(c, 34, 220, 410, 12, 6); c.fill(); c.fillStyle = "#6366f1"; rr(c, 34, 220, 102 * (1 + (seed % 4)), 12, 6); c.fill();
  } else {
    tag("Skills"); ["Python", "FastAPI", "RAG", "Agents", "Qdrant", "React"].forEach((t, k) => { const x = 34 + (k % 3) * 138, y = 100 + Math.floor(k / 3) * 66, hot = (seed + k) % 3 === 0; c.fillStyle = hot ? "#6366f1" : "rgba(99,102,241,.2)"; rr(c, x, y, 124, 46, 23); c.fill(); c.fillStyle = hot ? "#fff" : "#3b3f8f"; c.font = "20px system-ui, sans-serif"; c.fillText(t, x + 22, y + 12); });
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

type Pick = { idx: number; row: number; col: number } | null;

export function Tunnel({ active, onActive }: { active: number; onActive: (i: number, byUser: boolean) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ goto: (module: number) => void }>({ goto: () => {} });
  const cb = useRef(onActive);
  const [title, setTitle] = useState<string | null>(null);
  useEffect(() => { cb.current = onActive; });
  useEffect(() => { api.current.goto(active); }, [active]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let disposed = false, raf = 0;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);
    renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none";

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05060f);
    scene.fog = new THREE.Fog(0x05060f, 14, 36);
    const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 80);

    // ---- floor: a glowing disc with rings
    const fc = document.createElement("canvas"); fc.width = fc.height = 512;
    const fx = fc.getContext("2d")!; const fg = fx.createRadialGradient(256, 256, 10, 256, 256, 256);
    fg.addColorStop(0, "rgba(129,140,248,.55)"); fg.addColorStop(0.5, "rgba(99,102,241,.2)"); fg.addColorStop(1, "rgba(20,20,60,0)"); fx.fillStyle = fg; fx.fillRect(0, 0, 512, 512);
    const floorTex = new THREE.CanvasTexture(fc);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(R + 1, 64), new THREE.MeshBasicMaterial({ map: floorTex, transparent: true, depthWrite: false }));
    floor.rotation.x = -Math.PI / 2; scene.add(floor);
    // glossy floor: a real planar reflection of the man and the wall, tinted dark indigo
    const base = new Reflector(new THREE.CircleGeometry(R + 1, 64), { color: 0x3c3f66, textureWidth: 768, textureHeight: 768, clipBias: 0.003 });
    base.rotation.x = -Math.PI / 2; base.position.y = -0.02; scene.add(base);
    [REST - 0.4, REST + 0.5, NEAR].forEach((r, k) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012, 6, 128), new THREE.MeshBasicMaterial({ color: k === 2 ? 0xc084fc : 0x818cf8, transparent: true, opacity: k === 2 ? 0.3 : 0.55 }));
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.01; scene.add(ring);
    });

    // ---- wall of cards
    const kinds = 8, variants = 2;
    const faces: THREE.CanvasTexture[] = [];
    for (let k = 0; k < kinds; k++) for (let v = 0; v < variants; v++) faces.push(face(k, v * 5 + k));
    const heroFaces = HERO_LABEL.map((l, i) => face(0, i, l));
    const geo = new THREE.PlaneGeometry(CW, CH);
    const mats = [...faces, ...heroFaces].map((t) => new THREE.MeshBasicMaterial({ map: t, side: THREE.FrontSide }));
    type Card = THREE.Mesh & { userData: { col: number; row: number; kind: number; hero: number; pull: number; bp: THREE.Vector3; bq: THREE.Quaternion } };
    const cards: Card[] = [];
    ROWS.forEach((y, r) => {
      for (let c = 0; c < COLS; c++) {
        const hero = r === 1 ? HERO.indexOf(c) : -1;
        const kind = (r * 3 + c * 2) % kinds;
        const m = new THREE.Mesh(geo, hero >= 0 ? mats[kinds * variants + hero] : mats[kind * variants + ((r + c) % variants)]) as unknown as Card;
        const a = c * STEP;
        m.position.set(Math.sin(a) * R, y + (hero >= 0 ? 0.0 : 0), Math.cos(a) * R);
        m.lookAt(0, y, 0);
        if (hero >= 0) m.scale.setScalar(1.12);
        m.userData = { col: c, row: r, kind, hero, pull: 0, bp: m.position.clone(), bq: m.quaternion.clone() };
        scene.add(m); cards.push(m);
      }
    });

    // ---- lights + drifting dust
    scene.add(new THREE.HemisphereLight(0xc7d2fe, 0x1b1034, 1.5));
    const key = new THREE.PointLight(0xdbe0ff, 40, 16, 1.6); scene.add(key);
    const rim = new THREE.PointLight(0x8b5cf6, 60, 14, 1.4); scene.add(rim); // purple edge light from the wall side, as in the reference
    const rim2 = new THREE.PointLight(0xc084fc, 25, 10, 1.6); scene.add(rim2);
    const dc = document.createElement("canvas"); dc.width = dc.height = 32; const dx = dc.getContext("2d")!; const dgr = dx.createRadialGradient(16, 16, 0, 16, 16, 16);
    dgr.addColorStop(0, "rgba(255,255,255,1)"); dgr.addColorStop(1, "rgba(255,255,255,0)"); dx.fillStyle = dgr; dx.fillRect(0, 0, 32, 32);
    const dotTex = new THREE.CanvasTexture(dc);
    const dust = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0xc7d2fe, size: 0.07, transparent: true, opacity: 0.8, depthWrite: false, map: dotTex, alphaTest: 0.01 }));
    const dp = new Float32Array(180 * 3); for (let i = 0; i < 180; i++) { const a = Math.random() * 6.28, rr2 = Math.random() * (R - 1); dp[i * 3] = Math.sin(a) * rr2; dp[i * 3 + 1] = Math.random() * 8; dp[i * 3 + 2] = Math.cos(a) * rr2; }
    dust.geometry.setAttribute("position", new THREE.BufferAttribute(dp, 3)); scene.add(dust);

    // ---- the man (rigged, Idle / Walk clips) in a dark coat
    const man = new THREE.Group(); scene.add(man);
    let mixer: THREE.AnimationMixer | null = null, idleA: THREE.AnimationAction | null = null, walkA: THREE.AnimationAction | null = null;
    const bones: Record<string, THREE.Object3D> = {};
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.6, 32), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.02; shadow.scale.set(1, 0.7, 1); man.add(shadow);
    new GLTFLoader().load("/models/man.glb", (gltf) => {
      if (disposed) return;
      const model = gltf.scene;
      model.scale.setScalar(MAN_H / 1.8);
      model.rotation.y = Math.PI; // this model's front points the other way from the heading maths above, so it is turned half a circle inside its group
      model.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) { m.frustumCulled = false; [m.material].flat().forEach((x) => (x as THREE.MeshStandardMaterial).color?.set(0x3a3b42)); } // dark outfit
        if ((o as THREE.Bone).isBone) bones[o.name.replace("mixamorig:", "").replace("mixamorig", "")] = o;
      });
      man.add(model);
      mixer = new THREE.AnimationMixer(model);
      const clip = (n: string) => gltf.animations.find((x) => x.name.toLowerCase() === n);
      const i = clip("idle"), w = clip("walk");
      if (i) { idleA = mixer.clipAction(i); idleA.play(); }
      if (w) { walkA = mixer.clipAction(w); walkA.play(); walkA.weight = 0; }
    });

    const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), ID = new THREE.Quaternion();
    const p1 = new THREE.Vector3(), p2 = new THREE.Vector3(), d1 = new THREE.Vector3();
    const aim = (arm: string, fore: string, dir: THREE.Vector3, amount: number) => { // aim an arm bone along a world direction, elbow straightened
      const a = bones[arm], f = bones[fore];
      if (!a || !f || !a.parent || amount < 0.01) return;
      f.quaternion.slerp(ID, Math.min(1, amount * 0.92));
      a.updateWorldMatrix(true, true);
      a.getWorldPosition(p1); f.getWorldPosition(p2); d1.copy(p2).sub(p1).normalize();
      q1.setFromUnitVectors(d1, dir); q2.identity().slerp(q1, amount);
      a.getWorldQuaternion(q3); q3.premultiply(q2); a.parent.getWorldQuaternion(q1);
      a.quaternion.copy(q1.invert().multiply(q3)); a.updateWorldMatrix(false, true);
    };

    // ---- state
    const s = { phi: 0, phit: 0, d: REST, dt: REST, yaw: 0, ext: 0, pick: null as Pick, pulled: -1, intro: 0, last: -1, drag: null as { x: number; moved: boolean } | null, idle: 0 as unknown as ReturnType<typeof setTimeout>, hop: -1e9 };
    const camPos = new THREE.Vector3(0, 10, 20), camLook = new THREE.Vector3(0, 1.5, 0);
    const right = new THREE.Vector3(), fwd = new THREE.Vector3(), P = new THREE.Vector3(), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();

    const nearestModule = (phi: number) => {
      const col = ((Math.round(phi / STEP) % COLS) + COLS) % COLS;
      let best = 0, bd = 99;
      HERO.forEach((h, i) => { const dd = Math.min(Math.abs(h - col), COLS - Math.abs(h - col)); if (dd < bd) { bd = dd; best = i; } });
      return best;
    };
    const report = (byUser: boolean) => { const m = nearestModule(s.phit); if (m !== s.last) { s.last = m; cb.current(m, byUser); } };
    const release = () => { if (s.pulled >= 0 || s.pick) { s.pulled = -1; s.pick = null; s.dt = REST; setTitle(null); } };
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
      const hit = ray.intersectObjects(cards, false)[0];
      if (!hit) return;
      const u = (hit.object as Card).userData;
      s.pick = { idx: cards.indexOf(hit.object as Card), row: u.row, col: u.col };
      s.phit = unwrapTo(s.phit, u.col * STEP); s.dt = NEAR; report(true);
    };
    const down = (e: PointerEvent) => { s.drag = { x: e.clientX, moved: false }; };
    const move = (e: PointerEvent) => {
      const dg = s.drag; if (!dg) return;
      const dx = e.clientX - dg.x;
      if (Math.abs(dx) > 5) { dg.moved = true; release(); }
      if (dg.moved) { dg.x = e.clientX; s.phit += dx * 0.004; clearTimeout(s.idle); s.idle = setTimeout(snap, 260); }
    };
    const up = (e: PointerEvent) => { const dg = s.drag; s.drag = null; if (dg && !dg.moved) click(e); else if (dg) { clearTimeout(s.idle); s.idle = setTimeout(snap, 120); } };
    const wheel = (e: WheelEvent) => {
      e.preventDefault(); release();
      const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      s.phit -= Math.max(-80, Math.min(80, d)) * 0.0028; clearTimeout(s.idle); s.idle = setTimeout(snap, 240); report(true);
    };
    const gesture = () => { s.hop = performance.now(); };
    const cv = renderer.domElement;
    cv.addEventListener("pointerdown", down); window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
    cv.addEventListener("wheel", wheel, { passive: false }); window.addEventListener("iq-gesture", gesture);

    const clock = new THREE.Clock();
    const loop = () => {
      const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
      s.phi += (s.phit - s.phi) * (1 - Math.exp(-dt * 3.2));
      s.d += (s.dt - s.d) * (1 - Math.exp(-dt * 2.2));
      const arc = THREE.MathUtils.clamp((s.phit - s.phi) / 0.3, -1, 1), rad = THREE.MathUtils.clamp((s.dt - s.d) / 0.9, -1, 1);
      const moving = Math.abs(arc) > 0.04 || Math.abs(rad) > 0.04;
      fwd.set(Math.sin(s.phi), 0, Math.cos(s.phi)); right.set(-Math.cos(s.phi), 0, Math.sin(s.phi));
      P.copy(fwd).multiplyScalar(s.d);
      // heading: along the arc when strafing around the wall, toward / away from it when walking in or out, else facing the wall
      // idle: faces the camera. Strafing: three-quarter view toward the way he walks. Walking in: turns to the wall; walking out: back to the camera.
      tmp.copy(fwd).multiplyScalar(-0.9 + rad * 1.6).addScaledVector(right, -arc * 0.8);
      s.yaw += wrapPi(Math.atan2(tmp.x, tmp.z) - s.yaw) * (1 - Math.exp(-dt * 6));
      man.position.copy(P); man.rotation.y = s.yaw;
      const hp = (performance.now() - s.hop) / 650; man.position.y = hp >= 0 && hp < 1 ? Math.sin(hp * Math.PI) * 0.12 : 0;
      if (idleA && walkA) { const w = moving ? 1 : 0; walkA.weight += (w - walkA.weight) * Math.min(1, dt * 7); idleA.weight = 1 - walkA.weight; walkA.timeScale = 0.9 + Math.min(1, Math.abs(arc) + Math.abs(rad)) * 0.5; }
      mixer?.update(dt);

      // arrived at the picked card -> pull it off the wall
      if (s.pick && s.pulled < 0 && Math.abs(s.phit - s.phi) < 0.05 && Math.abs(s.dt - s.d) < 0.2) {
        s.pulled = s.pick.idx; const u = cards[s.pulled].userData;
        setTitle(u.hero >= 0 ? HERO_LABEL[u.hero] : KIND_TITLE[u.kind]);
      }
      // pointing at the picked card while he walks up to it
      const target = s.pick && s.pulled < 0 ? cards[s.pick.idx] : null;
      s.ext += ((target ? 1 : 0) - s.ext) * Math.min(1, dt * 6);
      if (target && s.ext > 0.01) {
        tmp2.copy(target.position).sub(P).setY(0); const onRight = tmp2.dot(right) > 0;
        const armName = onRight ? "RightArm" : "LeftArm", foreName = onRight ? "RightForeArm" : "LeftForeArm";
        const a = bones[armName]; if (a) { a.getWorldPosition(p1); tmp.copy(target.position).sub(p1).normalize(); aim(armName, foreName, tmp, s.ext); }
      }

      // cards: the pulled one floats in front of / beside the man, facing the camera
      cards.forEach((c, i) => {
        const u = c.userData, goal = i === s.pulled ? 1 : 0; u.pull += (goal - u.pull) * Math.min(1, dt * 4);
        if (u.pull > 0.002 || goal) {
          const e = u.pull * u.pull * (3 - 2 * u.pull);
          tmp.copy(P).addScaledVector(fwd, 1.2).addScaledVector(right, 2.1).setY(2.7);
          c.position.lerpVectors(u.bp, tmp, e);
          c.lookAt(camera.position); q2.copy(c.quaternion); c.quaternion.slerpQuaternions(u.bq, q2, e);
          c.scale.setScalar((u.hero >= 0 ? 1.12 : 1) + e * 0.9);
        } else { c.position.copy(u.bp); c.quaternion.copy(u.bq); c.scale.setScalar(u.hero >= 0 ? 1.12 : 1); }
      });

      // third-person camera: behind the man, swung around with him; a high fly-in at the start
      s.intro = Math.min(1, s.intro + dt / 3.2); const ie = 1 - Math.pow(1 - s.intro, 3);
      const back = THREE.MathUtils.lerp(16, 3.7, ie), high = THREE.MathUtils.lerp(9, 1.5, ie);
      tmp.copy(fwd).multiplyScalar(s.d - back).setY(high);
      camPos.lerp(tmp, 1 - Math.exp(-dt * (s.intro < 1 ? 3.5 : 9)));  // tight follow once the fly-in is done, so he never leaves the frame
      tmp.copy(fwd).multiplyScalar(s.d + 0.4).setY(THREE.MathUtils.lerp(1.2, 1.1, ie));
      camLook.lerp(tmp, 1 - Math.exp(-dt * (s.intro < 1 ? 4 : 10)));
      camera.position.copy(camPos); camera.lookAt(camLook);
      key.position.set(P.x - fwd.x * 2.2 + right.x * 1.2, 3.4, P.z - fwd.z * 2.2 + right.z * 1.2);
      rim.position.set(P.x + fwd.x * 2.6 + right.x * 1.4, 3.2, P.z + fwd.z * 2.6 + right.z * 1.4); rim2.position.set(P.x + fwd.x * 1.2 - right.x * 2.2, 2.2, P.z + fwd.z * 1.2 - right.z * 2.2);
      dust.rotation.y = t * 0.02; dust.position.y = Math.sin(t * 0.4) * 0.15;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    loop();
    report(false);

    return () => {
      disposed = true; cancelAnimationFrame(raf); clearTimeout(s.idle); ro.disconnect(); mixer?.stopAllAction();
      cv.removeEventListener("pointerdown", down); window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up);
      cv.removeEventListener("wheel", wheel); window.removeEventListener("iq-gesture", gesture);
      scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh || (o as THREE.Points).isPoints) { m.geometry?.dispose(); [m.material].flat().forEach((x) => { (x as THREE.MeshStandardMaterial)?.map?.dispose(); x?.dispose(); }); } });
      floorTex.dispose(); dotTex.dispose(); base.getRenderTarget().dispose(); faces.forEach((f) => f.dispose()); heroFaces.forEach((f) => f.dispose());
      renderer.dispose(); renderer.domElement.remove();
    };
  }, []);

  return (
    <div className="c3-scene" ref={host}>
      <div className="c3-fx" aria-hidden>
        <span className="toast t1"><b>✓</b> Resume parsed · 12 skills</span>
        <span className="toast t2"><b>94%</b> match · Senior AI Engineer</span>
        <span className="toast t3"><b>＋</b> Draft ready to download</span>
      </div>
      {title && <div className="c3-pull"><b>{title}</b><span>Live preview · click anywhere to put it back</span></div>}
      <p className="c3-hint">Scroll or drag to walk · click a card to pull it off the wall</p>
    </div>
  );
}
