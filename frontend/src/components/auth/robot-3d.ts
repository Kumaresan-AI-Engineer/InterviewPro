import * as THREE from "three";

/* The InterviewIQ mascot, built in code (no model file): a friendly white robot with a dark visor showing a glowing smiley face, antennas,
   purple-ringed ear cups, a chest badge and purple light strips on shoulders and shoes.
   Everything is procedural: walk cycle, idle breathing, blinking, wave / nod / shake / cheer one-shots, and an arm that points at a world position. */

export type RobotState = { walk: number; speed?: number; point?: { at: THREE.Vector3; amount: number; open?: boolean; grab?: boolean } | null; look?: THREE.Vector3 | null };
export type RobotShot = "wave" | "yes" | "no" | "cheer";
export type Robot = { root: THREE.Group; update: (dt: number, s: RobotState) => void; play: (name: RobotShot) => void; dispose: () => void };

const DOWN = new THREE.Vector3(0, -1, 0);
const GLOW = 0xa78bfa, EYE = "#5ad0ff";

function faceTexture(): { tex: THREE.CanvasTexture; draw: (f: string) => void } {
  const cv = document.createElement("canvas"); cv.width = 512; cv.height = 320;
  const c = cv.getContext("2d")!;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const draw = (f: string) => {
    c.clearRect(0, 0, 512, 320);
    c.strokeStyle = EYE; c.fillStyle = EYE; c.lineCap = "round"; c.shadowColor = EYE; c.shadowBlur = 26; c.lineWidth = 20;
    if (f === "blink") { [150, 362].forEach((x) => { c.beginPath(); c.moveTo(x - 50, 125); c.lineTo(x + 50, 125); c.stroke(); }); c.lineWidth = 12; c.beginPath(); c.arc(256, 190, 40, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke(); }
    else if (f === "oh") { [150, 362].forEach((x) => { c.beginPath(); c.arc(x, 125, 36, 0, 7); c.stroke(); }); c.lineWidth = 12; c.beginPath(); c.arc(256, 215, 20, 0, 7); c.stroke(); }
    else {
      const r = f === "joy" ? 62 : 52;
      [150, 362].forEach((x) => { c.beginPath(); c.arc(x, 150, r, 1.12 * Math.PI, 1.88 * Math.PI); c.stroke(); });
      c.lineWidth = 12;
      if (f === "joy") { c.beginPath(); c.arc(256, 190, 56, 0, Math.PI); c.closePath(); c.globalAlpha = 0.9; c.fill(); c.globalAlpha = 1; }
      else { c.beginPath(); c.arc(256, 190, 42, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke(); }
    }
    tex.needsUpdate = true;
  };
  draw("happy");
  return { tex, draw };
}

function badgeTexture(): THREE.CanvasTexture {
  const cv = document.createElement("canvas"); cv.width = cv.height = 256;
  const c = cv.getContext("2d")!;
  const g = c.createLinearGradient(0, 0, 256, 256); g.addColorStop(0, "#3b1d8a"); g.addColorStop(1, "#1b1040");
  c.fillStyle = g; c.beginPath(); c.roundRect(24, 40, 208, 176, 56); c.fill();
  c.strokeStyle = "#a78bfa"; c.lineWidth = 7; c.shadowColor = "#a78bfa"; c.shadowBlur = 16; c.stroke();
  c.strokeStyle = "#ffffff"; c.lineWidth = 9; c.lineJoin = "round"; c.shadowBlur = 8;
  [150, 120, 90].forEach((y, k) => { c.beginPath(); c.moveTo(128, y - 28); c.lineTo(176, y - 4); c.lineTo(128, y + 20); c.lineTo(80, y - 4); c.closePath(); c.globalAlpha = k === 2 ? 1 : 0.85; c.stroke(); });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createRobot(): Robot {
  const white = new THREE.MeshStandardMaterial({ color: 0xeeecf9, roughness: 0.27, metalness: 0.16 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a1824, roughness: 0.5, metalness: 0.35 });
  const glow = new THREE.MeshBasicMaterial({ color: GLOW, toneMapped: false });
  const visor = new THREE.MeshPhysicalMaterial({ color: 0x07060d, roughness: 0.12, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.04 });
  const face = faceTexture();
  const faceMat = new THREE.MeshBasicMaterial({ map: face.tex, transparent: true, toneMapped: false, depthWrite: false });
  const badgeMat = new THREE.MeshBasicMaterial({ map: badgeTexture(), transparent: true, toneMapped: false });

  const put = <T extends THREE.Object3D>(parent: THREE.Object3D, o: T, x = 0, y = 0, z = 0): T => { o.position.set(x, y, z); parent.add(o); return o; };
  const sph = (parent: THREE.Object3D, mat: THREE.Material, r: number, sx: number, sy: number, sz: number, x = 0, y = 0, z = 0) => {
    const m = put(parent, new THREE.Mesh(new THREE.SphereGeometry(r, 36, 24), mat), x, y, z); m.scale.set(sx, sy, sz); return m;
  };
  const cap = (parent: THREE.Object3D, mat: THREE.Material, r: number, len: number, x = 0, y = 0, z = 0) => put(parent, new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 8, 20), mat), x, y, z);
  const box = (parent: THREE.Object3D, mat: THREE.Material, w: number, h: number, d: number, x = 0, y = 0, z = 0) => put(parent, new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat), x, y, z);

  const root = new THREE.Group();
  const hips = put(root, new THREE.Group(), 0, 0.7, 0);
  const pelvis = cap(hips, white, 0.085, 0.14, 0, 0.05, 0); pelvis.rotation.z = Math.PI / 2;
  put(hips, new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 24), dark), 0, 0.1, 0);

  // legs (chunky, armoured)
  const mkLeg = (s: number) => {
    const thigh = put(hips, new THREE.Group(), s * 0.125, 0, 0);
    cap(thigh, white, 0.074, 0.1, 0, -0.12, 0);
    sph(thigh, dark, 0.066, 1, 1, 1, 0, -0.27, 0);
    const knee = put(thigh, new THREE.Group(), 0, -0.27, 0);
    const shin = cap(knee, white, 0.086, 0.13, 0, -0.17, 0.008); shin.scale.set(1, 1, 1.2);
    box(knee, glow, 0.014, 0.16, 0.014, s * 0.082, -0.17, 0.05);
    const ankle = put(knee, new THREE.Group(), 0, -0.33, 0);
    sph(ankle, dark, 0.05, 1, 1, 1, 0, 0.02, 0);
    const shoe = cap(ankle, white, 0.074, 0.1, 0, -0.04, 0.065); shoe.rotation.x = Math.PI / 2; shoe.scale.set(1.25, 1, 0.8);
    box(ankle, glow, 0.19, 0.013, 0.32, 0, -0.105, 0.065);
    box(ankle, glow, 0.13, 0.013, 0.013, 0, -0.05, 0.215);
    return { thigh, knee, ankle };
  };
  const legL = mkLeg(1), legR = mkLeg(-1);

  // torso
  const waist = put(hips, new THREE.Group(), 0, 0.12, 0);
  cap(waist, dark, 0.082, 0.04, 0, 0.0, 0);
  const chest = sph(waist, white, 1, 0.275, 0.23, 0.2, 0, 0.28, 0);
  put(waist, new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.19), badgeMat), 0, 0.29, 0.204);
  sph(waist, dark, 1, 0.11, 0.038, 0.1, 0, 0.5, 0);
  box(waist, glow, 0.013, 0.11, 0.01, 0.11, 0.18, 0.185).rotation.z = -0.35;
  box(waist, glow, 0.013, 0.11, 0.01, -0.11, 0.18, 0.185).rotation.z = 0.35;

  // arms, each ending in a real hand: palm, thumb and four fingers that can curl (relaxed / point / open)
  const mkArm = (s: number) => {
    const sh = put(waist, new THREE.Group(), s * 0.325, 0.38, 0);
    sph(sh, dark, 0.07, 1, 1, 1, 0, 0, 0);
    sph(sh, white, 0.11, 0.78, 1, 1, s * 0.04, 0.0, 0);
    box(sh, glow, 0.009, 0.12, 0.07, s * 0.094, -0.01, 0);
    cap(sh, white, 0.062, 0.1, 0, -0.125, 0);
    const el = put(sh, new THREE.Group(), 0, -0.25, 0);
    sph(el, dark, 0.056, 1, 1, 1, 0, 0, 0);
    const fore = cap(el, white, 0.072, 0.1, 0, -0.14, 0); fore.scale.set(1, 1, 1.12);
    box(el, glow, 0.009, 0.1, 0.055, s * 0.07, -0.14, 0);
    const hand = put(el, new THREE.Group(), 0, -0.3, 0);
    sph(hand, white, 0.05, 0.85, 1.15, 1.05, 0, -0.012, 0); // palm
    const fingers = [0.026, 0.009, -0.008, -0.024].map((z, k) => { // index first (nearest the thumb, at the front)
      const g = put(hand, new THREE.Group(), 0, -0.05, z); const len = k === 0 ? 0.052 : k === 3 ? 0.036 : 0.046;
      cap(g, white, 0.0105, len, 0, -len / 2 - 0.004, 0);
      return g;
    });
    const thumb = put(hand, new THREE.Group(), -s * 0.03, -0.02, 0.036); thumb.rotation.x = -0.7; cap(thumb, white, 0.0125, 0.034, 0, -0.02, 0);
    return { sh, el, hand, fingers, thumb, s, point: 0, open: 0, grab: 0, aimA: 0, aimV: 0, qAim: new THREE.Quaternion() };
  };
  const armL = mkArm(1), armR = mkArm(-1);

  // head
  const head = put(waist, new THREE.Group(), 0, 0.74, 0);
  sph(head, white, 1, 0.32, 0.27, 0.29, 0, 0, 0);
  sph(head, dark, 1, 0.285, 0.2, 0.1, 0, 0, 0.2);
  sph(head, visor, 1, 0.262, 0.178, 0.1, 0, 0, 0.215);
  const screen = put(head, new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.25), faceMat), 0, 0, 0.318); void screen;
  [1, -1].forEach((s) => {
    const cup = put(head, new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.098, 0.08, 32), white), s * 0.335, -0.01, 0); cup.rotation.z = Math.PI / 2;
    const inner = put(head, new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.01, 28), dark), s * 0.378, -0.01, 0); inner.rotation.z = Math.PI / 2;
    const ring = put(head, new THREE.Mesh(new THREE.TorusGeometry(0.083, 0.011, 10, 40), glow), s * 0.381, -0.01, 0); ring.rotation.y = Math.PI / 2;
  });
  const ants = [1, -1].map((s) => {
    const a = put(head, new THREE.Group(), s * 0.23, 0.22, -0.03); a.rotation.z = -s * 0.28;
    cap(a, white, 0.011, 0.17, 0, 0.1, 0);
    sph(a, dark, 0.022, 1, 1, 1, 0, 0.205, 0);
    return a;
  });
  const topPanel = sph(head, dark, 1, 0.12, 0.03, 0.09, 0, 0.262, 0.1); topPanel.rotation.x = -0.28;
  box(head, glow, 0.1, 0.006, 0.008, 0, 0.272, 0.15);

  // ------------------------------------------------------------------ animation
  let t = 0, ph = 0, amp = 0, nextBlink = 2.5, blinkAt = -1, shown = "happy";
  let shot: { name: RobotShot; t0: number; dur: number } | null = null;
  let side = 0, lookA = 0; // side: the hand chosen when pointing starts (kept until it ends, so the arm never swaps mid-gesture)
  const chestBase = chest.scale.clone();
  const qPoint = new THREE.Quaternion(), dir = new THREE.Vector3(), tl = new THREE.Vector3(), sp = new THREE.Vector3();
  const lerp = THREE.MathUtils.lerp;
  const DUR: Record<RobotShot, number> = { wave: 2.2, yes: 1.0, no: 1.0, cheer: 1.7 };

  const update = (dt: number, s: RobotState) => {
    t += dt;
    amp += (s.walk - amp) * Math.min(1, dt * 7);
    ph += dt * (6.6 + (s.speed ?? 0) * 1.2) * amp;
    const sn = Math.sin(ph), cs = Math.cos(ph), idle = 1 - amp;
    let env = 0, envW = 0, name: RobotShot | "" = "";
    if (shot) { const p = (t - shot.t0) / shot.dur; if (p >= 1 || amp > 0.5) shot = null; else { env = Math.sin(Math.PI * p); name = shot.name; const e1 = Math.min(1, (t - shot.t0) / 0.3), e2 = Math.min(1, (shot.dur - (t - shot.t0)) / 0.4); envW = e1 * e1 * (3 - 2 * e1) * e2 * e2 * (3 - 2 * e2); } } // envW: quick raise, hold, gentle lower

    root.position.y = Math.abs(cs) * 0.035 * amp + (name === "cheer" ? Math.abs(Math.sin(t * 9)) * 0.07 * env : 0);
    hips.rotation.z = sn * 0.04 * amp;
    waist.rotation.y = sn * 0.16 * amp + Math.sin(t * 0.6) * 0.03 * idle;
    waist.rotation.x = 0.05 * amp;
    const br = 1 + Math.sin(t * 1.8) * 0.012 * idle; chest.scale.set(chestBase.x * br, chestBase.y * br, chestBase.z * br);

    // legs: opposite phase, knee flexes while the leg swings forward, foot kept flat
    legL.thigh.rotation.x = -sn * 0.55 * amp; legL.knee.rotation.x = Math.max(0, cs) * 0.95 * amp; legL.ankle.rotation.x = -(legL.thigh.rotation.x + legL.knee.rotation.x) * 0.9;
    legR.thigh.rotation.x = sn * 0.55 * amp; legR.knee.rotation.x = Math.max(0, -cs) * 0.95 * amp; legR.ankle.rotation.x = -(legR.thigh.rotation.x + legR.knee.rotation.x) * 0.9;

    // arms swing against the legs
    const sway = Math.sin(t * 1.8) * 0.03 * idle;
    armL.sh.rotation.set(sn * 0.6 * amp, 0, 0.13 + sway); armL.el.rotation.set(-(0.18 + 0.3 * amp), 0, 0);
    armR.sh.rotation.set(-sn * 0.6 * amp, 0, -0.13 - sway); armR.el.rotation.set(-(0.18 + 0.3 * amp), 0, 0);
    if (name === "wave") { // "hi": upper arm out to shoulder height, forearm stands up, forearm swings side to side
      armR.sh.rotation.set(lerp(armR.sh.rotation.x, -0.15, envW), 0, lerp(armR.sh.rotation.z, -1.5, envW));
      armR.el.rotation.set(lerp(armR.el.rotation.x, 0, envW), 0, lerp(armR.el.rotation.z, -1.35 + Math.sin(t * 10) * 0.42, envW));
      waist.rotation.z = -0.05 * envW;
    }
    if (name === "cheer") { armR.sh.rotation.set(-0.2 * env, 0, lerp(-0.13, -2.45, env)); armL.sh.rotation.set(-0.2 * env, 0, lerp(0.13, 2.45, env)); armR.el.rotation.x = armL.el.rotation.x = -0.2 * (1 - env); }

    // head
    head.rotation.y = Math.sin(t * 0.5) * 0.12 * idle + (name === "no" ? Math.sin(t * 11) * 0.4 * env : 0);
    head.rotation.z = name === "wave" ? -0.12 * envW : 0;
    head.rotation.x = (name === "yes" ? Math.sin(t * 10) * 0.22 * env : 0) + Math.sin(t * 0.8) * 0.03 - 0.05 * amp;
    ants.forEach((a, k) => { const sg = k ? -1 : 1; a.rotation.z = -sg * 0.28 + Math.sin(t * 3 + k) * 0.05 + Math.sin(ph * 2 + k) * 0.07 * amp; });

    // face
    if (t > nextBlink) { blinkAt = t; nextBlink = t + 2.4 + Math.random() * 2.6; }
    const want = name === "wave" || name === "cheer" ? "joy" : name === "no" ? "oh" : t - blinkAt < 0.13 ? "blink" : "happy";
    if (want !== shown) { shown = want; face.draw(want); }

    // one hand at a time: the nearer arm swings onto the target with a springy overshoot (like a real arm settling), the elbow keeps a natural bend,
    // the wrist rolls so the index finger sits on top. Pointing = index finger out, other fingers curled; "open" = bent elbow, palm up, presenting.
    let used: typeof armL | null = null, openHand = false, grabbing = false;
    if (s.point && s.point.amount > 0.01) {
      root.updateWorldMatrix(true, true);
      tl.copy(s.point.at); waist.worldToLocal(tl);
      if (!side) side = tl.x >= 0 ? 1 : -1;
      used = side > 0 ? armL : armR; openHand = !!s.point.open; grabbing = !!s.point.grab;
      sp.copy(used.sh.position); dir.copy(tl).sub(sp).normalize();
      if (openHand) dir.y -= 0.35; // present from the elbow, hand a little below the shoulder line, not straight at the screen
      dir.normalize(); qPoint.setFromUnitVectors(DOWN, dir); used.qAim.copy(qPoint);
    }
    if (!s.point || s.point.amount < 0.01) side = 0;
    const waving = name === "wave" ? [armR] : name === "cheer" ? [armL, armR] : [];
    [armL, armR].forEach((arm) => {
      const on = arm === used, goal = on ? Math.min(1, s.point!.amount) : 0;
      for (let n = Math.max(1, Math.ceil(dt / 0.016)), h = dt / n; n > 0; n--) { // spring: slightly under-damped so it overshoots and settles
        arm.aimV += ((goal - arm.aimA) * 120 - arm.aimV * 14) * h; arm.aimA += arm.aimV * h;
      }
      arm.aimA = THREE.MathUtils.clamp(arm.aimA, -0.05, 1.18);
      const a = arm.aimA;
      if (a > 0.003) {
        arm.sh.quaternion.slerp(arm.qAim, a);
        const bend = on && openHand ? 0.5 : 0.1; // elbow: slight bend when pointing, more when presenting
        arm.el.rotation.x = lerp(arm.el.rotation.x, -bend, Math.min(1, a)); arm.el.rotation.z *= 1 - Math.min(1, a);
      }
      const k = Math.min(1, dt * 10), isOpen = (on && openHand) || waving.includes(arm);
      arm.point += ((on && !openHand ? 1 : 0) - arm.point) * k; arm.open += ((isOpen ? 1 : 0) - arm.open) * k;
      arm.grab += ((on && grabbing ? 1 : 0) - arm.grab) * Math.min(1, dt * 16); // fingers close around the card
      const idx = lerp(lerp(lerp(0.6, 0, arm.point), 0.08, arm.open), 1.3, arm.grab), rest = lerp(lerp(lerp(0.62, 1.55, arm.point), 0.08, arm.open), 1.4, arm.grab);
      arm.fingers.forEach((f, i) => { f.rotation.z = -arm.s * ((i === 0 ? idx : rest + i * 0.03) + Math.sin(t * 1.3 + i * 1.7 + arm.s) * 0.04 * (1 - arm.point)); });
      arm.thumb.rotation.z = -arm.s * lerp(lerp(0, 0.5, arm.point), 0.9, arm.grab);
      // wrist: index finger on top when pointing; palm turned up when presenting; a wiggle while waving; a small swing while walking
      const roll = arm.s * (arm.point * 0.35 + (on && openHand ? 1.05 * arm.open : 0) + (name === "wave" && waving.includes(arm) ? 1.5 * envW : 0)); // wave: palm turns to face the viewer
      arm.hand.rotation.set(-sn * 0.12 * amp * (1 - a), roll, waving.includes(arm) ? Math.sin(t * 10 + 1) * 0.22 * envW : 0);
    });

    // the head turns to look at what he is pointing at / presenting
    lookA += ((s.look ? 1 : 0) - lookA) * Math.min(1, dt * 6);
    if (s.look && lookA > 0.01) {
      root.updateWorldMatrix(true, true);
      tl.copy(s.look); head.parent!.worldToLocal(tl); tl.sub(head.position);
      const yaw = THREE.MathUtils.clamp(Math.atan2(tl.x, tl.z), -0.9, 0.9), pitch = THREE.MathUtils.clamp(Math.atan2(tl.y, Math.hypot(tl.x, tl.z)), -0.3, 0.45);
      head.rotation.y = lerp(head.rotation.y, yaw, lookA); head.rotation.x = lerp(head.rotation.x, -pitch, lookA);
    }
  };

  const dispose = () => {
    const mats = new Set<THREE.Material>(); const geos = new Set<THREE.BufferGeometry>();
    root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { geos.add(m.geometry); [m.material].flat().forEach((x) => mats.add(x)); } });
    geos.forEach((g) => g.dispose()); mats.forEach((m) => { (m as THREE.MeshBasicMaterial).map?.dispose(); m.dispose(); });
  };

  return { root, update, play: (name) => { if (!shot && amp < 0.3) shot = { name, t0: t, dur: DUR[name] }; }, dispose };
}
