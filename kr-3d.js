// Kacki Royal – gemeinsamer 3D-Unterbau (Raum, Tisch, Avatare, Karten, Animationen, Geräusche, Eingabe).
// Jedes Spiel (gk-3d.js, cb-3d.js) baut darauf seinen eigenen Tisch.
import * as THREE from "./three.module.min.js";
import { winterOn } from "./winter.js";
import { addSantaHat } from "./xmas-3d.js";
export { THREE };
const WINTER = winterOn();

export const PI = Math.PI;
export const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOut = (t) => 1 - Math.pow(1 - t, 3);
export const backEase = (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const hash = (n) => { const x = Math.sin(Number(n) * 12.9898) * 43758.5453; return x - Math.floor(x); };
export const hashStr = (s) => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) | 0; return hash(h); };

export function webglOK() {
  try { const c = document.createElement("canvas"); return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl"))); } catch { return false; }
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function cardGeometry(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ShapeGeometry(s, 5);
  const uv = g.attributes.uv, pos = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + w / 2) / w, (pos.getY(i) + h / 2) / h);
  return g;
}

// theme: { bg, felt: [innen, mitte, außen], line, rim, base, floor, words, lamp, fill }
export function createEngine(host, { theme, R = 5, cardW = 0.82, cardH = 1.15, portraitLookZ = -0.6, onPick, onSwipe, onDrop, dragKinds = ["hand"] }) {
  const W = cardW, H = cardH;
  const CARD_GEO = cardGeometry(W, H, 0.07);
  const GLOW_GEO = cardGeometry(W + 0.12, H + 0.12, 0.12);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.appendChild(renderer.domElement);
  renderer.domElement.style.touchAction = "none";
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(theme.bg);
  scene.fog = new THREE.Fog(theme.bg, 14, 30);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 80);
  scene.add(camera);
  const handGroup = new THREE.Group();
  camera.add(handGroup);

  scene.add(new THREE.HemisphereLight(theme.sky ?? "#ffe9cf", theme.ground ?? "#1a1a2a", 0.9));
  const lamp = new THREE.SpotLight(theme.lamp ?? "#ffd9a0", 120, 30, 0.75, 0.55, 1.6);
  lamp.position.set(0, 11, 1.5); lamp.target.position.set(0, 0, 0);
  lamp.castShadow = true; lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.bias = -0.0004;
  scene.add(lamp, lamp.target);
  const fill = new THREE.DirectionalLight(theme.fill ?? "#b9a0ff", 0.35);
  fill.position.set(-6, 5, 8); scene.add(fill);

  // ---------------------------------------------------------------- Tisch
  const feltTex = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 1024;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(512, 512, 80, 512, 512, 512);
    grd.addColorStop(0, theme.felt[0]); grd.addColorStop(0.7, theme.felt[1]); grd.addColorStop(1, theme.felt[2]);
    g.fillStyle = grd; g.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 26000; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? "255,255,255" : "0,0,0"},${Math.random() * 0.05})`; g.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2); }
    g.strokeStyle = theme.line; g.lineWidth = 6; g.beginPath(); g.arc(512, 512, 470, 0, PI * 2); g.stroke();
    g.globalAlpha = 0.5; g.lineWidth = 2; g.beginPath(); g.arc(512, 512, 455, 0, PI * 2); g.stroke(); g.globalAlpha = 1;
    if (theme.words) { g.font = "bold 64px system-ui, sans-serif"; g.fillStyle = theme.words; g.textAlign = "center"; g.fillText("KACKI ROYAL", 512, 842); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso; return t;
  })();
  const table = new THREE.Mesh(new THREE.CircleGeometry(R, 96), new THREE.MeshStandardMaterial({ map: feltTex, roughness: 0.95 }));
  table.rotation.x = -PI / 2; table.receiveShadow = true; scene.add(table);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R + 0.12, 0.2, 18, 120), new THREE.MeshStandardMaterial({ color: theme.rim, roughness: 0.45, metalness: 0.15 }));
  rim.rotation.x = PI / 2; rim.position.y = 0.02; rim.castShadow = true; rim.receiveShadow = true; scene.add(rim);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.1, R - 0.3, 0.5, 80, 1, true), new THREE.MeshStandardMaterial({ color: theme.base, roughness: 0.6 }));
  base.position.y = -0.26; scene.add(base);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 48), new THREE.MeshStandardMaterial({ color: theme.floor, roughness: 1 }));
  floor.rotation.x = -PI / 2; floor.position.y = -3.2; scene.add(floor);

  // ---------------------------------------------------------------- Texturen
  function canvasTexture(w, h, draw) {
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const g = cv.getContext("2d");
    draw(g, w, h);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
    t.userData.canvas = cv;
    return t;
  }
  // Kartenbild aus SVG (mit Papier-Hintergrund)
  function svgCardTexture(svg, paper = "#fbf7ef") {
    const tex = canvasTexture(320, 448, (g, w, h) => { g.fillStyle = paper; g.fillRect(0, 0, w, h); });
    const img = new Image();
    img.onload = () => { const g = tex.userData.canvas.getContext("2d"); g.drawImage(img, 0, 0, 320, 448); tex.needsUpdate = true; };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    return tex;
  }

  // ---------------------------------------------------------------- Karten
  const glowMat = new THREE.MeshBasicMaterial({ color: "#f2c14e", transparent: true, opacity: 0.9, depthWrite: false });
  const hintMat = new THREE.MeshBasicMaterial({ color: theme.hint ?? "#7fd1c7", transparent: true, opacity: 0.6, depthWrite: false });
  class CardVis {
    constructor(faceTex, backTex) {
      this.backLit = new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.6 });
      this.backFlat = new THREE.MeshBasicMaterial({ map: backTex });
      this.lit = faceTex ? new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.55 }) : this.backLit;
      this.flat = faceTex ? new THREE.MeshBasicMaterial({ map: faceTex }) : this.backFlat;
      this.hasFace = !!faceTex;
      this.obj = new THREE.Group();
      this.front = new THREE.Mesh(CARD_GEO, this.lit); this.front.position.z = 0.003;
      this.backM = new THREE.Mesh(CARD_GEO, this.backLit); this.backM.rotation.y = PI; this.backM.position.z = -0.003;
      this.glow = new THREE.Mesh(GLOW_GEO, glowMat); this.glow.position.z = -0.006; this.glow.visible = false;
      this.front.castShadow = this.backM.castShadow = true;
      this.obj.add(this.glow, this.front, this.backM);
      this.obj.userData.vis = this;
    }
    setFace(faceTex) {
      if (faceTex) {
        if (!this.hasFace) { this.lit = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.55 }); this.flat = new THREE.MeshBasicMaterial({ map: faceTex }); this.hasFace = true; }
        else if (this.lit.map !== faceTex) { this.lit.map = faceTex; this.flat.map = faceTex; this.lit.needsUpdate = this.flat.needsUpdate = true; }
      } else if (this.hasFace) { this.lit.dispose(); this.flat.dispose(); this.lit = this.backLit; this.flat = this.backFlat; this.hasFace = false; }
      this.world = this._world ?? true;
    }
    set dim(v) { const k = v ? 0.45 : 1; this.lit.color.setScalar(k); this.flat.color.setScalar(v ? 0.5 : 1); }
    set world(v) { this._world = v; this.front.castShadow = this.backM.castShadow = v; this.front.material = v ? this.lit : this.flat; this.backM.material = v ? this.backLit : this.backFlat; }
    set glowKind(k) { this.glow.visible = !!k; if (k) this.glow.material = k === "hint" ? hintMat : glowMat; }
    dispose() { this.obj.parent?.remove(this.obj); if (this.hasFace) { this.lit.dispose(); this.flat.dispose(); } this.backLit.dispose(); this.backFlat.dispose(); }
  }

  // ---------------------------------------------------------------- Animationen
  const tweens = new Map();
  let clock = 0;
  function tween(obj, to, o = {}) {
    tweens.set(obj, {
      p0: obj.position.clone(), q0: obj.quaternion.clone(), s0: obj.scale.x,
      p1: to.pos ?? obj.position.clone(), q1: to.quat ?? obj.quaternion.clone(), s1: to.scale ?? obj.scale.x,
      start: clock + (o.delay ?? 0), dur: o.dur ?? 0.45, arc: o.arc ?? 0, spin: o.spin ?? 0, ease: o.ease ?? ease, done: o.done,
    });
  }
  function stepTweens() {
    for (const [obj, t] of tweens) {
      if (clock < t.start) continue;
      const k = clamp((clock - t.start) / t.dur, 0, 1);
      const e = t.ease(k);
      obj.position.lerpVectors(t.p0, t.p1, e);
      obj.position.y += t.arc * Math.sin(PI * k);
      obj.quaternion.slerpQuaternions(t.q0, t.q1, e);
      if (t.spin) obj.rotateZ(t.spin * Math.sin(PI * k));
      obj.scale.setScalar(t.s0 + (t.s1 - t.s0) * e);
      if (k >= 1) { tweens.delete(obj); t.done?.(); }
    }
  }
  const dotTex = canvasTexture(64, 64, (g) => {
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,255,255,1)"); grd.addColorStop(0.35, "rgba(255,255,255,.8)"); grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  });
  const bursts = [];
  function burst(at, { n = 60, colors = ["#ffb347", "#ff6a2b", "#ffe08a"], speed = 2.2, up = 3, life = 1.2, size = 0.14, gravity = -2, additive = true } = {}) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), vel = [];
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      pos.set([at.x, at.y, at.z], i * 3);
      c.set(colors[i % colors.length]); col.set([c.r, c.g, c.b], i * 3);
      const a = Math.random() * PI * 2, r = Math.random() * speed;
      vel.push(new THREE.Vector3(Math.cos(a) * r, up * (0.5 + Math.random()), Math.sin(a) * r));
    }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({ size: size * 1.8, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    const pts = new THREE.Points(geo, mat);
    scene.add(pts);
    bursts.push({ pts, vel, born: clock, life, gravity });
  }
  function stepBursts(dt) {
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i];
      const age = clock - b.born;
      const pos = b.pts.geometry.attributes.position;
      for (let j = 0; j < b.vel.length; j++) {
        b.vel[j].y += b.gravity * dt;
        pos.setXYZ(j, pos.getX(j) + b.vel[j].x * dt, pos.getY(j) + b.vel[j].y * dt, pos.getZ(j) + b.vel[j].z * dt);
      }
      pos.needsUpdate = true;
      b.pts.material.opacity = clamp(1 - age / b.life, 0, 1);
      if (age > b.life) { scene.remove(b.pts); b.pts.geometry.dispose(); b.pts.material.dispose(); bursts.splice(i, 1); }
    }
  }
  const confetti = (at) => burst(at, { colors: ["#f2c14e", "#7fd1c7", "#f28c6b", "#b59cf5", "#ffffff"], n: 110, up: 4, gravity: -6, life: 1.7, size: 0.12 });
  let shakeAmt = 0;

  // ---------------------------------------------------------------- Geräusche (im Browser erzeugt)
  const sound = { ctx: null, on: true, noise: null };
  function ac() {
    if (!sound.on) return null;
    try {
      sound.ctx ??= new (window.AudioContext || window.webkitAudioContext)();
      if (sound.ctx.state === "suspended") sound.ctx.resume();
      if (!sound.noise) {
        const b = sound.ctx.createBuffer(1, sound.ctx.sampleRate * 3, sound.ctx.sampleRate);
        const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        sound.noise = b;
      }
      return sound.ctx;
    } catch { return null; }
  }
  function noise(dur, filter, f0, f1, gain = 0.5, q = 1, delay = 0) {
    const c = ac(); if (!c) return;
    const t = c.currentTime + delay;
    const src = c.createBufferSource(); src.buffer = sound.noise;
    const fl = c.createBiquadFilter(); fl.type = filter; fl.Q.value = q;
    fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.03, dur / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(fl).connect(g).connect(c.destination); src.start(t); src.stop(t + dur + 0.05);
  }
  function tone(type, f0, f1, dur, gain = 0.25, delay = 0, lp = 1400) {
    const c = ac(); if (!c) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = lp;
    o.connect(f).connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.05);
  }
  const sfx = {
    flick: (d = 0) => noise(0.09, "highpass", 2500, 1800, 0.35, 0.7, d),
    slide: (d = 0) => noise(0.25, "bandpass", 1800, 900, 0.25, 1.2, d),
    whoosh: () => noise(0.5, "bandpass", 400, 2400, 0.35, 0.8),
    boom: () => { noise(1.0, "lowpass", 900, 80, 0.9, 0.7); tone("sine", 90, 35, 0.8, 0.5); },
    fire: () => { noise(1.0, "lowpass", 300, 3000, 0.55, 0.8); noise(0.6, "bandpass", 900, 400, 0.3, 2, 0.35); },
    chime: (d = 0) => { tone("sine", 1046, 1046, 0.5, 0.15, d, 4000); tone("sine", 1568, 1568, 0.6, 0.1, d + 0.08, 4000); tone("triangle", 2093, 2093, 0.7, 0.05, d + 0.16, 5000); },
    ding: () => { tone("sine", 880, 880, 0.25, 0.2, 0, 4000); tone("sine", 1320, 1320, 0.35, 0.16, 0.12, 4000); },
    womp: () => { tone("sawtooth", 220, 60, 0.5, 0.22); tone("sine", 140, 50, 0.6, 0.3, 0.05); },
    gong: () => { tone("sine", 196, 180, 2.2, 0.35, 0, 3000); tone("sine", 392, 380, 1.6, 0.12, 0.01, 3000); tone("sine", 587, 570, 1.2, 0.06, 0.02, 3000); },
    fanfare: () => { [523, 659, 784, 1046].forEach((f, i) => tone("triangle", f, f, 0.35, 0.18, i * 0.13, 4000)); },
  };

  // ---------------------------------------------------------------- Avatare & Schilder
  function headTexture(name, color, photo) {
    const tex = canvasTexture(256, 256, (g, s) => {
      g.fillStyle = color; g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 2, 0, PI * 2); g.fill();
      g.fillStyle = "#1d1220"; g.font = "bold 130px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText((name || "?").slice(0, 1).toUpperCase(), s / 2, s / 2 + 8);
    });
    if (photo) {
      const img = new Image();
      img.onload = () => {
        const g = tex.userData.canvas.getContext("2d"), s = 256;
        g.save(); g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 2, 0, PI * 2); g.clip(); g.drawImage(img, 0, 0, s, s); g.restore();
        g.lineWidth = 14; g.strokeStyle = color; g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 8, 0, PI * 2); g.stroke();
        tex.needsUpdate = true;
      };
      img.src = photo;
    }
    return tex;
  }
  function label(lines, { turn = false, bad = false, good = false, w = 2.0 } = {}) {
    const tex = canvasTexture(512, 150, (g) => {
      g.fillStyle = turn ? "rgba(242,193,78,.95)" : bad ? "rgba(242,84,91,.92)" : good ? "rgba(103,201,138,.92)" : "rgba(14,10,20,.78)";
      roundRect(g, 8, 8, 496, 134, 60); g.fill();
      g.fillStyle = turn || good ? "#1d1220" : "#fbf7ef"; g.textAlign = "center"; g.textBaseline = "middle";
      g.font = "800 50px system-ui, sans-serif"; g.fillText(lines[0], 256, lines[1] ? 56 : 76, 470);
      if (lines[1]) { g.font = "600 34px system-ui, sans-serif"; g.globalAlpha = 0.85; g.fillText(lines[1], 256, 106, 470); }
    });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sp.scale.set(w, w * 0.295, 1); sp.renderOrder = 10;
    return sp;
  }
  function disposeSprite(sp) { if (!sp) return; sp.parent?.remove(sp); sp.material.map.dispose(); sp.material.dispose(); }
  // Text/Emoji als schwebendes Schild
  function bigSprite(text, { size = 260, w = 2.4, h = 2.4, stroke = true, sub = "" } = {}) {
    const tex = canvasTexture(512, 512, (g) => {
      g.textAlign = "center"; g.textBaseline = "middle";
      g.font = `900 ${size}px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif`;
      if (stroke) { g.lineWidth = 14; g.strokeStyle = "#1d1220"; g.strokeText(text, 256, sub ? 220 : 256, 500); }
      g.fillStyle = "#fbf7ef"; g.fillText(text, 256, sub ? 220 : 256, 500);
      if (sub) { g.font = "800 54px system-ui, sans-serif"; g.lineWidth = 10; g.strokeText(sub, 256, 440, 500); g.fillText(sub, 256, 440, 500); }
    });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sp.scale.set(w, h, 1); sp.renderOrder = 20;
    return sp;
  }

  const avatars = new Map();
  function avatarFor(p, color, photo) {
    let a = avatars.get(p.id);
    if (a && a.name === p.name) return a;
    if (a) { scene.remove(a.group); avatars.delete(p.id); }
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.62, 0.9, 6, 16), new THREE.MeshStandardMaterial({ color, roughness: 0.7 }));
    body.position.y = 0.55; body.castShadow = true;
    const head = new THREE.Group();
    const faceTex = headTexture(p.name, color, photo);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.66, 48), new THREE.MeshBasicMaterial({ map: faceTex }));
    const backside = new THREE.Mesh(new THREE.CircleGeometry(0.66, 48), new THREE.MeshStandardMaterial({ color }));
    backside.rotation.y = PI; backside.position.z = -0.01;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.06, 10, 48), new THREE.MeshStandardMaterial({ color: "#f2c14e", emissive: "#f2c14e", emissiveIntensity: 0, roughness: 0.4, metalness: 0.4 }));
    head.add(face, backside, ring);
    if (WINTER) addSantaHat(head);
    head.position.y = 1.9;
    group.add(body, head);
    scene.add(group);
    a = {
      id: p.id, group, head, ring, face, faceTex, body, name: p.name, color, label: null, labelKey: "", turn: false,
      setLabel(lines, opts = {}) {
        const key = JSON.stringify([lines, opts]);
        if (this.labelKey === key) return;
        disposeSprite(this.label);
        this.label = label(lines, opts);
        this.label.position.set(0, 0.25, 0.75);
        group.add(this.label);
        this.labelKey = key;
      },
    };
    avatars.set(p.id, a);
    return a;
  }
  function dropAvatarsExcept(ids) { for (const [id, a] of avatars) if (!ids.has(id)) { scene.remove(a.group); avatars.delete(id); } }

  // ---------------------------------------------------------------- Kamera & Sitzordnung
  let insetBottom = 80, insetTop = 70, viewW = 1, viewH = 1;
  const resizers = [];
  function resize() {
    viewW = host.clientWidth || window.innerWidth; viewH = host.clientHeight || window.innerHeight;
    renderer.setSize(viewW, viewH, false);
    renderer.domElement.style.width = "100%"; renderer.domElement.style.height = "100%";
    const aspect = viewW / viewH;
    camera.aspect = aspect;
    const portrait = aspect < 1;
    camera.fov = portrait ? 66 : aspect < 1.4 ? 58 : 52;
    if (portrait) camera.position.set(0, 12.5, R + 7.2); else camera.position.set(0, 6.8, R + 3.3);
    camera.lookAt(0, 0, portrait ? portraitLookZ : 0.25);
    camera.updateProjectionMatrix();
    for (const f of resizers) f();
  }
  const handFrame = (d = 2.2) => {
    const vh = 2 * d * Math.tan((camera.fov * PI) / 360);
    return { vh, vw: vh * camera.aspect, pxToWorld: vh / viewH, d, insetBottom, insetTop };
  };
  // k = 0 bin ich (vorne). Die anderen sitzen gegenüber, je nach Bildformat enger zusammen.
  const seatAngle = (k, n) => {
    if (k === 0) return PI / 2;
    if (n === 2) return PI / 2 + PI;
    const spread = Math.min((360 / n) * (n - 2), camera.aspect < 1 ? 92 : 130);
    const phi = 180 - spread / 2 + (spread * (k - 1)) / (n - 2);
    return PI / 2 + (phi * PI) / 180;
  };
  const onRing = (a, r, y = 0) => new THREE.Vector3(r * Math.cos(a), y, r * Math.sin(a));
  const tangent = (a) => new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
  const qAxis = (x, y, z, t) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(x, y, z), t);
  const qYaw = (t) => qAxis(0, 1, 0, t), qX = (t) => qAxis(1, 0, 0, t), qY = (t) => qAxis(0, 1, 0, t), qZ = (t) => qAxis(0, 0, 1, t);
  // Karte flach auf dem Tisch, „oben“ zeigt zur Tischmitte (von Sitz a aus lesbar). theta = PI/2 - a
  const qFlat = (theta, faceUp = true, roll = 0) => {
    const q = qYaw(theta).multiply(qX(-PI / 2));
    if (!faceUp) q.multiply(qY(PI));
    return q.multiply(qZ(roll));
  };
  function worldOf(obj) { obj.updateWorldMatrix(true, false); const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); obj.matrixWorld.decompose(p, q, s); return { p, q, s: s.x }; }
  // Sitzplatz eines Spielers aus meiner Sicht
  function seatsOf(players, pid) {
    const n = players.length;
    const m = Math.max(0, players.findIndex((p) => p.id === pid));
    const map = new Map();
    players.forEach((p, i) => { const k = (i - m + n) % n; const a = seatAngle(k, n); map.set(p.id, { k, a, theta: PI / 2 - a, n }); });
    return map;
  }

  // ---------------------------------------------------------------- Eingabe
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let pickables = [];
  let press = null;
  function hitAt(x, y, list = pickables, skip = null) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    for (const h of ray.intersectObjects(list, true)) {
      let o = h.object;
      while (o && !o.userData.pick) o = o.parent;
      if (o?.userData.pick && o !== skip) return { obj: o, pick: o.userData.pick };
    }
    return null;
  }
  const el = renderer.domElement;
  const relayout = { fn: null };
  el.addEventListener("pointerdown", (ev) => {
    ac();
    const h = hitAt(ev.clientX, ev.clientY);
    press = { x: ev.clientX, y: ev.clientY, h, moved: false, base: h?.obj.position.clone() };
    if (h) el.setPointerCapture?.(ev.pointerId);
  });
  el.addEventListener("pointermove", (ev) => {
    if (!press?.h) return;
    const dy = ev.clientY - press.y, dx = ev.clientX - press.x;
    if (!press.moved && Math.hypot(dx, dy) < 10) return;
    press.moved = true;
    if (dragKinds.includes(press.h.pick.kind) && press.h.obj.parent === handGroup) {
      const { pxToWorld } = handFrame(-press.base.z);
      tweens.delete(press.h.obj);
      press.h.obj.position.set(press.base.x + dx * pxToWorld, press.base.y - dy * pxToWorld, press.base.z + 0.05);
    }
  });
  el.addEventListener("pointerup", (ev) => {
    const p = press; press = null;
    if (!p) return;
    const dy = ev.clientY - p.y;
    if (p.h && p.moved && dragKinds.includes(p.h.pick.kind)) {
      const target = hitAt(ev.clientX, ev.clientY, pickables, p.h.obj);
      if (onDrop && target) onDrop(p.h.pick, target.pick);
      else if (dy < -60) onSwipe?.(p.h.pick);
      else relayout.fn?.();
      return;
    }
    if (!p.moved && p.h) onPick?.(p.h.pick);
  });
  el.addEventListener("pointercancel", () => { press = null; relayout.fn?.(); });

  // ---------------------------------------------------------------- Schleife
  let running = true, prevT = performance.now();
  const frames = [];
  const camBase = new THREE.Vector3();
  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - prevT) / 1000); prevT = now;
    clock += dt;
    stepTweens(); stepBursts(dt);
    for (const f of frames) f(dt, clock);
    for (const a of avatars.values()) {
      a.head.lookAt(camera.position);
      a.ring.material.emissiveIntensity = a.turn ? 0.6 + Math.sin(clock * 5) * 0.4 : 0;
      a.head.position.y = 1.9 + (a.turn ? Math.sin(clock * 4) * 0.05 : 0);
    }
    camBase.copy(camera.position);
    if (shakeAmt > 0) { camera.position.add(new THREE.Vector3((Math.random() - 0.5) * shakeAmt, (Math.random() - 0.5) * shakeAmt, 0)); shakeAmt = Math.max(0, shakeAmt - dt * 0.6); }
    renderer.render(scene, camera);
    camera.position.copy(camBase);
  }
  requestAnimationFrame(frame);
  const onResize = () => resize();
  window.addEventListener("resize", onResize);

  return {
    THREE, scene, camera, handGroup, renderer, W, H, R,
    canvasTexture, svgCardTexture, CardVis, label, bigSprite, disposeSprite,
    tween, tweens, burst, confetti, shake: (v) => { shakeAmt = Math.max(shakeAmt, v); }, sfx, sound, ac,
    avatars, avatarFor, dropAvatarsExcept, headTexture,
    resize, onResize: (f) => resizers.push(f), handFrame, seatAngle, onRing, tangent, qYaw, qX, qY, qZ, qFlat, worldOf, seatsOf,
    setPickables: (list) => { pickables = list; }, hitAt, relayout,
    onFrame: (f) => frames.push(f),
    get clock() { return clock; },
    get view() { return { w: viewW, h: viewH }; },
    setInsets(bottom, top) { insetBottom = bottom; if (top != null) insetTop = top; },
    screenOf(obj) { const p = obj.getWorldPosition(new THREE.Vector3()).project(camera); return { x: ((p.x + 1) / 2) * viewW, y: ((1 - p.y) / 2) * viewH }; },
    show(on) { host.style.display = on ? "block" : "none"; if (on) resize(); },
    destroy() { running = false; window.removeEventListener("resize", onResize); renderer.dispose(); host.innerHTML = ""; },
  };
}
