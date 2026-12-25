// Shithead in 3D – Ich-Perspektive am eigenen Platz. Nur Darstellung & Eingabe; die Regeln bleiben auf dem Server.
import * as THREE from "./three.module.min.js";
import { winterOn } from "./winter.js";
import { addSantaHat, createSnowman } from "./xmas-3d.js";
const WINTER = winterOn();          // 24.–27.12.: Mützen, Schneemann, Schneebälle

const W = 0.82, H = 1.15;          // Kartengröße auf dem Tisch
const R = 5.0;                     // Tischradius
const HAND_D = 2.2;                // Abstand der Hand vor der Kamera
const HAND_S = 0.62;               // Hand-Karten sind etwas kleiner
const PILE = new THREE.Vector3(0.75, 0, 0.25);
const DECK = new THREE.Vector3(-1.05, 0, 0.25);
const BURN = new THREE.Vector3(2.45, 0, 0.45);
const TOILET = new THREE.Vector3(0, 0, -0.9);
const CARD_T = 0.006;              // „Dicke“ für Stapelhöhen
const PI = Math.PI;

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const back = (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hash = (n) => { let x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };

// ---------------------------------------------------------------- Geometrie & Texturen
function roundRect(ctx, x, y, w, h, r) {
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
const CARD_GEO = cardGeometry(W, H, 0.07);
const GLOW_GEO = cardGeometry(W + 0.12, H + 0.12, 0.12);

export function createTable3D(host, api) {
  // ---------------------------------------------------------------- Renderer, Kamera, Licht
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.appendChild(renderer.domElement);
  renderer.domElement.style.touchAction = "none";
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#160a18");
  scene.fog = new THREE.Fog("#160a18", 14, 30);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 80);
  scene.add(camera);
  const handGroup = new THREE.Group();
  camera.add(handGroup);

  scene.add(new THREE.HemisphereLight("#ffe9cf", "#2a1230", 0.9));
  const lamp = new THREE.SpotLight("#ffd9a0", 120, 30, 0.75, 0.55, 1.6);
  lamp.position.set(0, 11, 1.5);
  lamp.target.position.set(0, 0, 0);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.bias = -0.0004;
  scene.add(lamp, lamp.target);
  const fill = new THREE.DirectionalLight("#b9a0ff", 0.35);
  fill.position.set(-6, 5, 8);
  scene.add(fill);

  // ---------------------------------------------------------------- Raum & Tisch
  const feltTex = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 1024;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(512, 512, 80, 512, 512, 512);
    grd.addColorStop(0, "#6a3570"); grd.addColorStop(0.7, "#4a2350"); grd.addColorStop(1, "#2e1333");
    g.fillStyle = grd; g.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 26000; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? "255,255,255" : "0,0,0"},${Math.random() * 0.05})`; g.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2); }
    g.strokeStyle = "rgba(242,193,78,.55)"; g.lineWidth = 6; g.beginPath(); g.arc(512, 512, 470, 0, PI * 2); g.stroke();
    g.strokeStyle = "rgba(242,193,78,.25)"; g.lineWidth = 2; g.beginPath(); g.arc(512, 512, 455, 0, PI * 2); g.stroke();
    g.font = "bold 64px system-ui, sans-serif"; g.fillStyle = "rgba(242,193,78,.18)"; g.textAlign = "center";
    g.save(); g.translate(512, 512); g.fillText("KACKI ROYAL", 0, 330); g.restore();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso; return t;
  })();
  const table = new THREE.Mesh(new THREE.CircleGeometry(R, 96), new THREE.MeshStandardMaterial({ map: feltTex, roughness: 0.95 }));
  table.rotation.x = -PI / 2; table.receiveShadow = true;
  scene.add(table);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R + 0.12, 0.2, 18, 120), new THREE.MeshStandardMaterial({ color: "#5a3420", roughness: 0.45, metalness: 0.1 }));
  rim.rotation.x = PI / 2; rim.position.y = 0.02; rim.castShadow = true; rim.receiveShadow = true;
  scene.add(rim);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.1, R - 0.3, 0.5, 80, 1, true), new THREE.MeshStandardMaterial({ color: "#3a2014", roughness: 0.6 }));
  base.position.y = -0.26; scene.add(base);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 48), new THREE.MeshStandardMaterial({ color: "#1d0d1f", roughness: 1 }));
  floor.rotation.x = -PI / 2; floor.position.y = -3.2; floor.receiveShadow = true; scene.add(floor);

  // ---------------------------------------------------------------- Kartentexturen
  const faceCache = new Map();
  function faceTexture(c) {
    const key = `${c.r}${c.s}`;
    if (faceCache.has(key)) return faceCache.get(key);
    const cw = 320, ch = 448;
    const cv = document.createElement("canvas"); cv.width = cw; cv.height = ch;
    const g = cv.getContext("2d");
    g.fillStyle = "#fbf7ef"; g.fillRect(0, 0, cw, ch);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = maxAniso;
    const img = new Image();
    img.onload = () => { g.drawImage(img, 0, 0, cw, ch); tex.needsUpdate = true; };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(api.face(c));
    faceCache.set(key, tex);
    return tex;
  }
  const backTex = (() => {
    const cw = 320, ch = 448;
    const cv = document.createElement("canvas"); cv.width = cw; cv.height = ch;
    const g = cv.getContext("2d");
    g.fillStyle = "#fbf7ef"; g.fillRect(0, 0, cw, ch);
    g.fillStyle = "#1f3a5f"; roundRect(g, 14, 14, cw - 28, ch - 28, 18); g.fill();
    g.save(); roundRect(g, 14, 14, cw - 28, ch - 28, 18); g.clip();
    g.strokeStyle = "rgba(242,193,78,.3)"; g.lineWidth = 3;
    for (let x = -ch; x < cw + ch; x += 26) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + ch, ch); g.stroke(); g.beginPath(); g.moveTo(x + ch, 0); g.lineTo(x, ch); g.stroke(); }
    g.restore();
    g.fillStyle = "#f2c14e"; g.beginPath(); g.arc(cw / 2, ch / 2, 46, 0, PI * 2); g.fill();
    g.font = "56px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji'"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("💩", cw / 2, ch / 2 + 4);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso; return t;
  })();
  const backMat = new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.6 });
  const backFlat = new THREE.MeshBasicMaterial({ map: backTex });
  const glowMat = new THREE.MeshBasicMaterial({ color: "#f2c14e", transparent: true, opacity: 0.9, depthWrite: false });
  const hintMat = new THREE.MeshBasicMaterial({ color: "#7fd1c7", transparent: true, opacity: 0.55, depthWrite: false });

  // ---------------------------------------------------------------- Karten-Objekte
  class CardVis {
    constructor(key, card) {
      this.key = key;
      this.card = card ?? null;
      this.obj = new THREE.Group();
      this.lit = card ? new THREE.MeshStandardMaterial({ map: faceTexture(card), roughness: 0.55 }) : backMat;
      this.flat = card ? new THREE.MeshBasicMaterial({ map: faceTexture(card) }) : backFlat;
      this.front = new THREE.Mesh(CARD_GEO, this.lit);
      this.front.position.z = 0.003;
      this.backM = new THREE.Mesh(CARD_GEO, backMat);
      this.backM.rotation.y = PI; this.backM.position.z = -0.003;
      this.glow = new THREE.Mesh(GLOW_GEO, glowMat);
      this.glow.position.z = -0.006; this.glow.visible = false;
      this.front.castShadow = this.backM.castShadow = true;
      this.obj.add(this.glow, this.front, this.backM);
      this.obj.userData.vis = this;
      this.where = null;
    }
    set dim(v) { if (this.card) { this.lit.color.setScalar(v ? 0.45 : 1); this.flat.color.setScalar(v ? 0.5 : 1); } }
    set world(v) { this.front.castShadow = this.backM.castShadow = v; this.front.material = v ? this.lit : this.flat; this.backM.material = v ? backMat : backFlat; }
    dispose() { this.obj.parent?.remove(this.obj); if (this.card) { this.lit.dispose(); this.flat.dispose(); } }
  }

  // ---------------------------------------------------------------- Animationen
  const tweens = new Map(); // obj → tween
  let clock = 0;
  function tween(obj, to, o = {}) {
    const t = {
      p0: obj.position.clone(), q0: obj.quaternion.clone(), s0: obj.scale.x,
      p1: to.pos ?? obj.position.clone(), q1: to.quat ?? obj.quaternion.clone(), s1: to.scale ?? obj.scale.x,
      start: clock + (o.delay ?? 0), dur: o.dur ?? 0.45, arc: o.arc ?? 0, spin: o.spin ?? 0, ease: o.ease ?? ease, done: o.done,
    };
    tweens.set(obj, t);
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
  // Partikel (Feuer, Konfetti, Wasser)
  const bursts = [];
  const dotTex = (() => {
    const cv = document.createElement("canvas"); cv.width = cv.height = 64;
    const g = cv.getContext("2d");
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,255,255,1)"); grd.addColorStop(0.35, "rgba(255,255,255,.8)"); grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(cv);
  })();
  function burst(at, { n = 60, colors = ["#ffb347", "#ff6a2b", "#ffe08a"], speed = 2.2, up = 3, life = 1.2, size = 0.14, gravity = -2 } = {}) {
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
    const mat = new THREE.PointsMaterial({ size: size * 1.8, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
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
  let shake = 0;
  // Winter: Schneemann links vorne am Tisch, schaut zu mir
  const snowman = WINTER ? createSnowman(scene, { pos: new THREE.Vector3(-3.55, 0, 1.75), face: new THREE.Vector3(0, 0, R + 4), scale: 0.78 }) : null;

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
  function tone(type, f0, f1, dur, gain = 0.25, delay = 0) {
    const c = ac(); if (!c) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1400;
    o.connect(lp).connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.05);
  }
  const sfx = {
    flick: (d = 0) => noise(0.09, "highpass", 2500, 1800, 0.35, 0.7, d),
    burn: () => { noise(1.1, "lowpass", 300, 3200, 0.6, 0.8); noise(0.6, "bandpass", 900, 400, 0.3, 2, 0.4); },
    womp: () => { tone("sawtooth", 220, 60, 0.5, 0.22); tone("sine", 140, 50, 0.6, 0.3, 0.05); },
    ding: () => { tone("sine", 880, 880, 0.25, 0.2); tone("sine", 1320, 1320, 0.35, 0.16, 0.12); },
    flush: () => { noise(2.8, "bandpass", 350, 1500, 0.7, 0.9); noise(2.2, "bandpass", 1600, 250, 0.45, 1.5, 0.6); for (let i = 0; i < 6; i++) tone("sine", 120 + Math.random() * 80, 60, 0.25, 0.18, 1.2 + i * 0.22); },
    fart: (d = 0) => { const c = ac(); if (!c) return; const t = c.currentTime + d; const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.setValueAtTime(95, t);
      for (let i = 1; i < 14; i++) o.frequency.setValueAtTime(70 + Math.random() * 60, t + i * 0.05); o.frequency.exponentialRampToValueAtTime(45, t + 0.8);
      const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 520; const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
      o.connect(lp).connect(g).connect(c.destination); o.start(t); o.stop(t + 0.9); },
  };

  // ---------------------------------------------------------------- Avatare
  function headTexture(name, color) {
    const s = 256;
    const cv = document.createElement("canvas"); cv.width = cv.height = s;
    const g = cv.getContext("2d");
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const ring = () => { g.lineWidth = 14; g.strokeStyle = color; g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 8, 0, PI * 2); g.stroke(); };
    g.fillStyle = color; g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 2, 0, PI * 2); g.fill();
    g.fillStyle = "#1d1220"; g.font = "bold 130px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText((name || "?").slice(0, 1).toUpperCase(), s / 2, s / 2 + 8);
    const url = api.photo(name);
    if (url) {
      const img = new Image();
      img.onload = () => { g.save(); g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 2, 0, PI * 2); g.clip(); g.drawImage(img, 0, 0, s, s); g.restore(); ring(); tex.needsUpdate = true; };
      img.src = url;
    }
    return tex;
  }
  function label(lines, { turn = false, bad = false } = {}) {
    const cv = document.createElement("canvas"); cv.width = 512; cv.height = 150;
    const g = cv.getContext("2d");
    g.fillStyle = turn ? "rgba(242,193,78,.95)" : bad ? "rgba(242,84,91,.92)" : "rgba(20,8,22,.78)";
    roundRect(g, 8, 8, 496, 134, 60); g.fill();
    g.fillStyle = turn ? "#1d1220" : "#fbf7ef"; g.textAlign = "center"; g.textBaseline = "middle";
    g.font = "800 50px system-ui, sans-serif"; g.fillText(lines[0], 256, lines[1] ? 56 : 76, 470);
    if (lines[1]) { g.font = "600 34px system-ui, sans-serif"; g.globalAlpha = 0.85; g.fillText(lines[1], 256, 106, 470); }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sp.scale.set(2.0, 0.59, 1); sp.renderOrder = 10;
    return sp;
  }
  const avatars = new Map(); // pid → { group, head, ring, labelKey, label }
  function avatarFor(p, color) {
    let a = avatars.get(p.id);
    if (a && a.name === p.name) return a;
    if (a) { scene.remove(a.group); avatars.delete(p.id); }
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.62, 0.9, 6, 16), new THREE.MeshStandardMaterial({ color, roughness: 0.7 }));
    body.position.y = 0.55; body.castShadow = true;
    const head = new THREE.Group();
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.66, 48), new THREE.MeshBasicMaterial({ map: headTexture(p.name, color) }));
    const backside = new THREE.Mesh(new THREE.CircleGeometry(0.66, 48), new THREE.MeshStandardMaterial({ color }));
    backside.rotation.y = PI; backside.position.z = -0.01;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.06, 10, 48), new THREE.MeshStandardMaterial({ color: "#f2c14e", emissive: "#f2c14e", emissiveIntensity: 0, roughness: 0.4, metalness: 0.4 }));
    head.add(face, backside, ring);
    if (WINTER) addSantaHat(head);
    head.position.y = 1.9;
    group.add(body, head);
    scene.add(group);
    a = { group, head, ring, face, name: p.name, color, label: null, labelKey: "", hitT: -9 };
    avatars.set(p.id, a);
    return a;
  }

  // ---------------------------------------------------------------- Stapel & Deck
  const deckBox = new THREE.Mesh(new THREE.BoxGeometry(W, 1, H), [
    new THREE.MeshStandardMaterial({ color: "#e9e2d4" }), new THREE.MeshStandardMaterial({ color: "#e9e2d4" }),
    new THREE.MeshStandardMaterial({ map: backTex }), new THREE.MeshStandardMaterial({ color: "#e9e2d4" }),
    new THREE.MeshStandardMaterial({ color: "#e9e2d4" }), new THREE.MeshStandardMaterial({ color: "#e9e2d4" }),
  ]);
  deckBox.castShadow = true; deckBox.receiveShadow = true;
  scene.add(deckBox);
  const pileBody = new THREE.Mesh(new THREE.BoxGeometry(W * 1.05, 1, H * 1.05), new THREE.MeshStandardMaterial({ color: "#efe6d6", roughness: 0.8 }));
  pileBody.castShadow = true; pileBody.receiveShadow = true;
  scene.add(pileBody);
  const burnBox = new THREE.Mesh(new THREE.BoxGeometry(W, 1, H), new THREE.MeshStandardMaterial({ color: "#2a1a1a", roughness: 1 }));
  burnBox.rotation.y = 0.5; scene.add(burnBox);
  const pileRing = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.08, 48), new THREE.MeshBasicMaterial({ color: "#f2c14e", transparent: true, opacity: 0, depthWrite: false }));
  pileRing.rotation.x = -PI / 2; pileRing.position.copy(PILE).setY(0.01);
  pileRing.userData.pick = { kind: "pile" };
  scene.add(pileRing);
  const pileHit = new THREE.Mesh(new THREE.CircleGeometry(1.1, 24), new THREE.MeshBasicMaterial({ visible: false }));
  pileHit.rotation.x = -PI / 2; pileHit.position.copy(PILE).setY(0.05); pileHit.userData.pick = { kind: "pile" };
  scene.add(pileHit);
  let deckLabel = null, pileLabel = null, burnLabel = null;
  function setTableLabel(old, text, at) {
    if (old?.userData.text === text) return old;
    if (old) { scene.remove(old); old.material.map.dispose(); old.material.dispose(); }
    if (!text) return null;
    const sp = label([text]);
    sp.scale.set(1.2, 0.35, 1);
    sp.position.copy(at);
    sp.userData.text = text;
    scene.add(sp);
    return sp;
  }

  // ---------------------------------------------------------------- Kamera & Layout
  let insetBottom = 80, viewW = 1, viewH = 1;
  function resize() {
    viewW = host.clientWidth || window.innerWidth; viewH = host.clientHeight || window.innerHeight;
    renderer.setSize(viewW, viewH, false);
    renderer.domElement.style.width = "100%"; renderer.domElement.style.height = "100%";
    const aspect = viewW / viewH;
    camera.aspect = aspect;
    const portrait = aspect < 1;
    camera.fov = portrait ? 66 : aspect < 1.4 ? 58 : 52;
    if (portrait) camera.position.set(0, 12.5, R + 7.2); else camera.position.set(0, 6.8, R + 3.3);
    camera.lookAt(0, 0, portrait ? -0.6 : 0.25);
    camera.updateProjectionMatrix();
    if (last.S) layout(last.S, last.v, true);
  }
  const handFrame = () => {
    const vh = 2 * HAND_D * Math.tan((camera.fov * PI) / 360);
    return { vh, vw: vh * camera.aspect, pxToWorld: vh / viewH };
  };

  // k = 0 bin ich (vorne). Die anderen sitzen gegenüber, je nach Bildformat enger zusammen.
  const seatAngle = (k, n) => {
    if (k === 0) return PI / 2;
    if (n === 2) return PI / 2 + PI;
    const spread = Math.min((360 / n) * (n - 2), camera.aspect < 1 ? 92 : 130);
    const phi = 180 - spread / 2 + (spread * (k - 1)) / (n - 2);
    return PI / 2 + (phi * PI) / 180;
  };
  // Tischkarten: meine liegen weiter zur Mitte, damit die Hand sie nicht verdeckt
  const slotCenter = (k, a) => onRing(a, k === 0 ? R - 2.45 : R - 1.55);
  const slotPos = (k, a, j) => slotCenter(k, a).addScaledVector(new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)), (j - 1) * 1.02);
  const onRing = (a, r, y = 0) => new THREE.Vector3(r * Math.cos(a), y, r * Math.sin(a));
  const qYaw = (t) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), t);
  const qX = (t) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), t);
  const qY = (t) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), t);
  const qZ = (t) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), t);
  // Karte flach auf dem Tisch, „oben“ zeigt zur Tischmitte (von Sitz a aus lesbar)
  const qFlat = (theta, faceUp = true, roll = 0) => {
    const q = qYaw(theta).multiply(qX(-PI / 2));
    if (!faceUp) q.multiply(qY(PI));
    return q.multiply(qZ(roll));
  };

  // ---------------------------------------------------------------- Zustand → Szene
  const vis = new Map();          // key → CardVis
  const last = { S: null, v: null, lastN: null, logN: null, places: new Map(), overRound: null };
  let pickables = [];
  let finale = null;

  function specOfState(S, v) {
    const out = new Map();
    const n = S.players.length;
    const m = Math.max(0, S.players.findIndex((p) => p.id === v.pid));
    const over = S.phase === "over";
    const { vh, vw, pxToWorld } = handFrame();
    S.players.forEach((p, i) => {
      const k = (i - m + n) % n;
      const a = seatAngle(k, n);
      const theta = PI / 2 - a;
      const mine = p.id === v.pid;
      const c = slotCenter(k, a);
      for (let j = 0; j < 3; j++) {
        const slot = slotPos(k, a, j);
        const d = p.down[j];
        if (d && typeof d === "object") out.set(`c:${d.id}`, { card: d, world: true, pos: slot.clone().setY(0.012), quat: qFlat(theta, true, (hash(d.id) - 0.5) * 0.1), where: "table" });
        else if (d) out.set(`d:${p.id}:${j}`, { world: true, pos: slot.clone().setY(0.012), quat: qFlat(theta, false, 0), where: "down", pick: mine ? { kind: "down", idx: j } : null });
        const u = p.up[j];
        if (u) {
          const sel = mine && (v.sel.has(u.id) || v.swapPick?.up === u.id);
          out.set(`c:${u.id}`, { card: u, world: true, pos: slot.clone().addScaledVector(c.clone().normalize(), -0.14).setY(0.035 + (sel ? 0.12 : 0)), quat: qFlat(theta, true, (hash(u.id) - 0.5) * 0.12), where: "up",
            pick: mine ? { kind: "up", id: u.id } : null, sel, hint: mine && v.playable.has(u.id), dim: mine && v.dimUp && !v.playable.has(u.id) });
        }
      }
      if (mine) return;
      // Hand der anderen: Kartenrücken als Fächer vor dem Avatar (am Ende offen)
      const shown = over && Array.isArray(p.hand) ? p.hand : null;
      const cnt = shown ? shown.length : Math.min(p.handCount, 10);
      const fc = onRing(a, R + 0.45, 1.25);
      const fanQ = qYaw(theta + (shown ? PI : 0)).multiply(qX(shown ? 0.25 : -0.25));
      for (let j = 0; j < cnt; j++) {
        const off = j - (cnt - 1) / 2;
        const local = new THREE.Vector3(off * 0.17 * (shown ? -1 : 1), -Math.abs(off) * 0.02, j * 0.004 * (shown ? 1 : -1));
        const pos = fc.clone().add(local.applyQuaternion(qYaw(theta + (shown ? PI : 0))));
        const quat = fanQ.clone().multiply(qZ(-off * 0.1 * (shown ? -1 : 1)));
        if (shown) out.set(`c:${shown[j].id}`, { card: shown[j], world: true, pos, quat, scale: 0.55, where: "fan", owner: p.id });
        else out.set(`oh:${p.id}:${j}`, { world: true, pos, quat, scale: 0.55, where: "fan", owner: p.id });
      }
    });
    // Eigene Hand (vor der Kamera)
    const hand = v.hand;
    const nH = hand.length;
    const hs = Math.min(HAND_S, (vh * (camera.aspect < 1 ? 0.17 : 0.23)) / H);
    const cw = W * hs, ch = H * hs;
    const maxW = vw * 0.9;
    let rows = [hand];
    let spacing = nH > 1 ? Math.min(cw * 0.8, (maxW - cw) / (nH - 1)) : 0;
    if (nH > 10 && spacing < cw * 0.24) { const h2 = Math.ceil(nH / 2); rows = [hand.slice(0, h2), hand.slice(h2)]; }
    // Am Rundenende sinkt die Hand nach unten – dann sieht man das Finale
    const bottom = -vh / 2 + insetBottom * pxToWorld + ch / 2 + 0.03 - (S.phase === "over" ? ch * 0.75 : 0);
    rows.forEach((row, r) => {
      const rn = row.length;
      const sp = rn > 1 ? Math.min(cw * 0.8, (maxW - cw) / (rn - 1)) : 0;
      row.forEach((c, i) => {
        const off = i - (rn - 1) / 2;
        const x = off * sp;
        const sel = v.sel.has(c.id) || v.swapPick?.hand === c.id;
        const y = bottom + (rows.length > 1 && r === 0 ? ch * 0.42 : 0) - Math.abs(x) * x * 0 - x * x * 0.035 + (sel ? ch * 0.28 : 0);
        out.set(`c:${c.id}`, { card: c, world: false, pos: new THREE.Vector3(x, y, -HAND_D + i * 0.004 + r * 0.05), quat: qZ(-x * 0.09), scale: hs, where: "hand",
          pick: { kind: "hand", id: c.id }, sel, dim: v.dimHand && !v.playable.has(c.id), hint: false });
      });
    });
    // Ablagestapel (sichtbar: die obersten Karten)
    const vis8 = S.pile;
    const bodyH = Math.max(0, S.pileCount - vis8.length) * CARD_T;
    vis8.forEach((c, j) => {
      const r = hash(c.id);
      out.set(`c:${c.id}`, { card: c, world: true, pos: PILE.clone().add(new THREE.Vector3((r - 0.5) * 0.25, bodyH + 0.012 + j * 0.012, (hash(c.id + 7) - 0.5) * 0.2)), quat: qFlat(0, true, (r - 0.5) * 0.7), where: "pile" });
    });
    return { out, bodyH };
  }

  function placeVis(cv, spec) {
    const parent = spec.world ? scene : handGroup;
    if (cv.obj.parent !== parent) parent.attach(cv.obj);
    cv.where = spec.where;
    cv.owner = spec.owner ?? null;
    cv.obj.userData.pick = spec.pick ?? null;
    cv.glow.visible = !!spec.sel;
    cv.glow.material = spec.sel ? glowMat : hintMat;
    if (!spec.sel && spec.hint) cv.glow.visible = true;
    cv.dim = !!spec.dim;
    cv.world = spec.world;
  }

  function worldOf(obj) { obj.updateWorldMatrix(true, false); const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); obj.matrixWorld.decompose(p, q, s); return { p, q, s: s.x }; }

  function layout(S, v, instant = false) {
    const prevLast = last.lastN, prevLog = last.logN;
    const ev = S.last && S.last.n !== prevLast && prevLast != null ? S.last : null;
    const newLogs = prevLog == null ? [] : S.log.filter((l) => l.n > prevLog);
    const burned = newLogs.some((l) => l.kind === "burn");
    const fresh = !last.S;
    last.lastN = S.last?.n ?? last.lastN; last.logN = S.log.at(-1)?.n ?? last.logN;
    const { out, bodyH } = specOfState(S, v);

    // Verschwindende Karten
    const keepCount = new Map();
    for (const [key, cv] of vis) {
      if (out.has(key)) continue;
      vis.delete(key);
      const w = worldOf(cv.obj);
      scene.attach(cv.obj);
      if (cv.where === "pile" && burned && !instant) {
        tween(cv.obj, { pos: w.p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 1.6 + Math.random(), (Math.random() - 0.5) * 1.2)), scale: 0.2 }, { dur: 0.9, spin: 2, done: () => cv.dispose() });
        if (cv.card) cv.lit.emissive.set("#ff7a1a");
      } else if (cv.where === "pile" && ev?.kind === "pickup" && ev.by !== v.pid && !instant) {
        const a = avatars.get(ev.by);
        const to = a ? a.group.position.clone().setY(1.2) : w.p;
        const i = keepCount.get("pick") ?? 0; keepCount.set("pick", i + 1);
        tween(cv.obj, { pos: to, scale: 0.4 }, { dur: 0.6, delay: i * 0.04, arc: 1, done: () => cv.dispose() });
      } else if ((cv.where === "fan" || cv.where === "down") && !instant) {
        tween(cv.obj, { scale: 0.01 }, { dur: 0.15, done: () => cv.dispose() });
      } else cv.dispose();
    }

    // Neue und bewegte Karten
    let stagger = 0;
    for (const [key, spec] of out) {
      let cv = vis.get(key);
      const toPos = spec.pos, toQuat = spec.quat, toScale = spec.scale ?? 1;
      if (!cv) {
        cv = new CardVis(key, spec.card);
        vis.set(key, cv);
        // Wo kommt sie her?
        let from = null;
        if (!instant && !fresh) {
          if (spec.where === "pile" && ev?.kind === "play" && ev.by !== v.pid) {
            if (ev.src === "down") {
              const n = S.players.length, m = Math.max(0, S.players.findIndex((p) => p.id === v.pid)), i = S.players.findIndex((p) => p.id === ev.by);
              const k = (i - m + n) % n, a = seatAngle(k, n);
              const slot = slotPos(k, a, ev.idx ?? 1).setY(0.02);
              from = { p: slot, q: qFlat(PI / 2 - a, false), s: 1 };
            } else {
              const a = avatars.get(ev.by);
              if (a) from = { p: a.group.position.clone().setY(1.3), q: qYaw(a.group.rotation.y).multiply(qY(PI)), s: 0.55 };
            }
          } else if (spec.where === "pile" && ev?.kind === "play" && ev.by === v.pid && ev.src === "down") {
            from = { p: camera.position.clone().add(new THREE.Vector3(0, -2, -2)), q: qFlat(0, false), s: 1 };
          } else if (spec.where === "hand" || spec.where === "fan") {
            from = ev?.kind === "pickup" && (ev.by === v.pid || spec.owner === ev.by)
              ? { p: PILE.clone().setY(0.3), q: qFlat(0, true), s: 1 }
              : { p: DECK.clone().setY(S.deckCount * CARD_T + 0.05), q: qFlat(0, false), s: 1 };
          } else if (spec.where === "up") {
            from = { p: DECK.clone().setY(0.1), q: qFlat(0, false), s: 1 };
          }
        }
        if (from) {
          scene.add(cv.obj);
          cv.obj.position.copy(from.p); cv.obj.quaternion.copy(from.q); cv.obj.scale.setScalar(from.s);
          placeVis(cv, spec);
          tween(cv.obj, { pos: toPos, quat: toQuat, scale: toScale }, { dur: 0.55, delay: stagger * 0.07, arc: spec.where === "pile" ? 0.9 : 0.5 });
          if (spec.where === "pile") sfx.flick(stagger * 0.07);
          stagger++;
          continue;
        }
        placeVis(cv, spec);
        cv.obj.position.copy(toPos); cv.obj.quaternion.copy(toQuat); cv.obj.scale.setScalar(toScale);
        if (!instant && !fresh && spec.where !== "table") { cv.obj.scale.setScalar(0.01); tween(cv.obj, { scale: toScale }, { dur: 0.25 }); }
        continue;
      }
      const wasWhere = cv.where;
      placeVis(cv, spec);
      const moved = cv.obj.position.distanceToSquared(toPos) > 1e-6 || Math.abs(cv.obj.quaternion.angleTo(toQuat)) > 1e-3 || Math.abs(cv.obj.scale.x - toScale) > 1e-3;
      if (!moved && !tweens.has(cv.obj)) continue;
      if (instant) { tweens.delete(cv.obj); cv.obj.position.copy(toPos); cv.obj.quaternion.copy(toQuat); cv.obj.scale.setScalar(toScale); continue; }
      const toPile = spec.where === "pile" && wasWhere !== "pile";
      tween(cv.obj, { pos: toPos, quat: toQuat, scale: toScale }, { dur: toPile ? 0.55 : wasWhere !== spec.where ? 0.6 : 0.22, delay: toPile || wasWhere !== spec.where ? stagger++ * 0.06 : 0, arc: toPile ? 0.8 : wasWhere !== spec.where ? 0.6 : 0 });
      if (toPile) sfx.flick();
    }

    // Stapel, Deck, Verbranntes
    deckBox.visible = S.deckCount > 0;
    const dh = Math.max(0.001, S.deckCount * CARD_T);
    deckBox.scale.y = dh; deckBox.position.copy(DECK).setY(dh / 2);
    pileBody.visible = bodyH > 0;
    pileBody.scale.y = Math.max(0.001, bodyH); pileBody.position.copy(PILE).setY(bodyH / 2);
    const bh = Math.max(0.001, S.burnedCount * CARD_T);
    burnBox.visible = S.burnedCount > 0; burnBox.scale.y = bh; burnBox.position.copy(BURN).setY(bh / 2);
    deckLabel = setTableLabel(deckLabel, S.deckCount ? `${S.deckCount}` : "", DECK.clone().add(new THREE.Vector3(0, 0.55, 0.95)));
    pileLabel = setTableLabel(pileLabel, S.pileCount ? `${S.pileCount} im Stapel` : "", PILE.clone().add(new THREE.Vector3(0.15, 0.55, 0.95)));
    burnLabel = setTableLabel(burnLabel, S.burnedCount ? `🔥 ${S.burnedCount}` : "", BURN.clone().add(new THREE.Vector3(0, 0.5, 0.7)));
    pileRing.material.opacity = v.canDrop ? 0.8 : 0;

    // Avatare & Namensschilder
    const n = S.players.length, m = Math.max(0, S.players.findIndex((p) => p.id === v.pid));
    const seen = new Set();
    S.players.forEach((p, i) => {
      if (p.id === v.pid) return;
      seen.add(p.id);
      const k = (i - m + n) % n, a = seatAngle(k, n);
      const av = avatarFor(p, v.color(p.id));
      av.group.position.copy(onRing(a, R + 1.25));
      av.group.scale.setScalar(camera.aspect < 1 ? 1.45 : 1);
      av.group.rotation.y = PI / 2 - a + PI;
      av.group.visible = !(finale && finale.pid === p.id && finale.hideSeat);
      av.group.children[0].material.opacity = p.gone ? 0.35 : 1;
      av.group.children[0].material.transparent = p.gone;
      const loser = S.phase === "over" && p.place === Math.max(...S.players.map((x) => x.place || 0));
      const status = p.gone ? "nicht mehr dabei" : p.place ? (loser ? "💩 Shithead" : `fertig · ${p.place}. Platz`) : S.phase === "swap" ? (p.ready ? "bereit ✓" : "tauscht …") : `${p.handCount} ${p.handCount === 1 ? "Karte" : "Karten"}`;
      const kk = v.kakis(p.name);
      const key = `${p.name}|${status}|${kk}|${S.current === p.id}|${loser}|${p.online}`;
      if (av.labelKey !== key) {
        if (av.label) { av.group.remove(av.label); av.label.material.map.dispose(); av.label.material.dispose(); }
        av.label = label([`${p.name}${kk ? `  💩${kk}` : ""}`, `${status}${p.online || p.gone ? "" : " · offline"}`], { turn: S.current === p.id, bad: loser });
        av.label.position.set(0, 0.25, 0.75);
        av.group.add(av.label);
        av.labelKey = key;
      }
      av.turn = S.current === p.id;
      // Spieler wird fertig → Konfetti
      const prevPlace = last.places.get(p.id);
      if (!instant && !fresh && p.place && !prevPlace && !loser) { burst(av.group.position.clone().setY(2.4), { colors: ["#f2c14e", "#7fd1c7", "#f28c6b", "#b59cf5", "#ffffff"], n: 90, up: 4, gravity: -6, life: 1.6, size: 0.12 }); sfx.ding(); }
      last.places.set(p.id, p.place);
    });
    for (const [id, a] of avatars) if (!seen.has(id)) { scene.remove(a.group); avatars.delete(id); }
    const meP = S.players.find((p) => p.id === v.pid);
    if (meP) { if (!instant && !fresh && meP.place && !last.places.get(meP.id) && S.phase !== "over") { burst(camera.position.clone().add(new THREE.Vector3(0, -1.5, -3)), { colors: ["#f2c14e", "#7fd1c7", "#f28c6b", "#b59cf5"], n: 120, up: 4, gravity: -6, life: 1.6 }); sfx.ding(); } last.places.set(meP.id, meP.place); }

    // Ereignisse
    if (!instant && !fresh) {
      if (burned) { burst(PILE.clone().setY(0.3), { n: 140, speed: 1.4, up: 3.5, life: 1.3, size: 0.2, gravity: 0.5 }); sfx.burn(); shake = 0.15; }
      if (ev?.kind === "pickup") {
        sfx.womp(); if (ev.by === v.pid) shake = 0.25;
        // Winter: wer aufnehmen muss, kriegt einen Schneeball ab
        if (snowman) {
          const mine = ev.by === v.pid;
          const av = avatars.get(ev.by);
          const target = mine ? () => camera.localToWorld(new THREE.Vector3(0, -0.2, -1.2)) : av ? () => av.head.getWorldPosition(new THREE.Vector3()) : null;
          if (target) snowman.throwAt(target, (at) => {
            burst(at, { n: 70, colors: ["#ffffff", "#e8f1ff", "#cfe0f5"], speed: 2.2, up: 1.6, life: 0.9, size: 0.12, gravity: -5 });
            if (mine) { shake = 0.35; api.onSnowball?.(true); } else { av.hitT = clock; api.onSnowball?.(false); }
          });
        }
      }
    }

    // Finale: Toilette
    if (S.phase === "over" && last.overRound !== S.round) {
      last.overRound = S.round;
      const maxPlace = Math.max(...S.players.map((p) => p.place || 0));
      const loser = S.players.find((p) => p.place === maxPlace && !p.gone);
      if (loser && !fresh) startFinale(loser, v); else if (loser) buildToilet(true, loser, v);
    }
    if (S.phase !== "over" && toilet) removeToilet();

    pickables = [...vis.values()].filter((c) => c.obj.userData.pick).map((c) => c.obj);
    pickables.push(pileHit);
  }

  // ---------------------------------------------------------------- Toiletten-Finale
  let toilet = null;
  function swirlTexture() {
    const cv = document.createElement("canvas"); cv.width = cv.height = 256;
    const g = cv.getContext("2d");
    const grd = g.createRadialGradient(128, 128, 10, 128, 128, 128);
    grd.addColorStop(0, "#1b4f7a"); grd.addColorStop(1, "#7fc8e8");
    g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = "rgba(255,255,255,.5)"; g.lineWidth = 5;
    for (let s = 0; s < 4; s++) { g.beginPath(); for (let t = 0; t < 1; t += 0.01) { const a = t * PI * 3 + (s * PI) / 2, r = t * 120; g.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); } g.stroke(); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  function poopSprite(text) {
    const cv = document.createElement("canvas"); cv.width = 512; cv.height = 640;
    const g = cv.getContext("2d");
    g.textAlign = "center"; g.textBaseline = "middle";
    g.font = "260px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji'"; g.fillText("💩", 256, 380);
    g.font = "150px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji'"; g.fillText("👑", 256, 130);
    if (text) { g.font = "800 54px system-ui, sans-serif"; g.fillStyle = "#fbf7ef"; g.strokeStyle = "#1d1220"; g.lineWidth = 10; g.strokeText(text, 256, 590, 500); g.fillText(text, 256, 590, 500); }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sp.renderOrder = 20;
    sp.scale.set(2.4, 3, 1);
    return sp;
  }
  function buildToilet(done, loser, v) {
    removeToilet();
    const g = new THREE.Group();
    const white = new THREE.MeshStandardMaterial({ color: "#f7f7f2", roughness: 0.25, metalness: 0.05, side: THREE.DoubleSide });
    const pts = [[0, 0], [0.42, 0], [0.5, 0.15], [0.55, 0.5], [0.78, 0.75], [0.95, 1.05], [0.98, 1.12]].map(([x, y]) => new THREE.Vector2(x, y));
    const bowl = new THREE.Mesh(new THREE.LatheGeometry(pts, 40), white); bowl.castShadow = true;
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, 0.2, 32), white); ped.position.y = 0.1;
    const water = new THREE.Mesh(new THREE.CircleGeometry(0.74, 40), new THREE.MeshBasicMaterial({ map: swirlTexture() }));
    water.rotation.x = -PI / 2; water.position.y = 0.78;
    const seat = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.09, 12, 44), new THREE.MeshStandardMaterial({ color: "#efe9dc", roughness: 0.35 }));
    seat.rotation.x = PI / 2; seat.position.y = 1.15;
    const tank = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.15, 0.5), white); tank.position.set(0, 1.55, -1.0); tank.castShadow = true;
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.08), new THREE.MeshStandardMaterial({ color: "#c0c0c0", metalness: 0.9, roughness: 0.2 })); handle.position.set(-0.55, 1.95, -0.72);
    const lidPivot = new THREE.Group(); lidPivot.position.set(0, 1.2, -0.85);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 0.98, 0.07, 40), white); lid.scale.z = 0.95; lid.position.set(0, 0, 0.85);
    lidPivot.add(lid);
    g.add(ped, bowl, water, seat, tank, handle, lidPivot);
    g.position.copy(TOILET);
    g.scale.setScalar(0.85);
    scene.add(g);
    toilet = { g, water, lidPivot, poop: null, t0: clock, done };
    if (done) { lidPivot.rotation.x = -1.7; const pp = poopSprite(`${loser.name} ist der Shithead`); pp.position.set(0, 3.2, 0); g.add(pp); toilet.poop = pp; }
    // alle Karten auf dem Stapel gehen aus dem Weg
    return toilet;
  }
  function removeToilet() {
    if (!toilet) return;
    scene.remove(toilet.g);
    toilet.g.traverse((o) => { o.geometry?.dispose?.(); });
    toilet = null; finale = null;
  }
  function startFinale(loser, v) {
    const T = buildToilet(false, loser, v);
    T.g.position.y = -2.2;
    tween(T.g, { pos: TOILET.clone() }, { dur: 0.9, ease: back });
    sfx.fart(0.1);
    // Kopf des Verlierers
    const isMe = loser.id === v.pid;
    const av = avatars.get(loser.id);
    const color = v.color(loser.id);
    const head = new THREE.Group();
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.66, 48), new THREE.MeshBasicMaterial({ map: av ? av.face.material.map : headTexture(loser.name, color), side: THREE.DoubleSide }));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.06, 10, 48), new THREE.MeshStandardMaterial({ color: "#f2c14e", roughness: 0.4, metalness: 0.4 }));
    head.add(face, ring);
    if (WINTER) addSantaHat(head);
    const start = isMe ? camera.position.clone().add(new THREE.Vector3(0, -1.6, -2.2)) : av.head.getWorldPosition(new THREE.Vector3());
    head.position.copy(start);
    scene.add(head);
    finale = { pid: loser.id, hideSeat: true, head, t0: clock, phase: 0, T, isMe, loser };
    if (av) av.head.visible = false;
  }
  function stepFinale(dt) {
    if (!toilet) return;
    toilet.water.rotation.z -= dt * (finale && finale.phase >= 2 ? 9 : 0.6);
    if (toilet.poop) { toilet.poop.position.y = 3.2 + Math.sin(clock * 2.2) * 0.08; }
    if (!finale) return;
    const t = clock - finale.t0;
    const above = TOILET.clone().add(new THREE.Vector3(0, 2.6, 0.2));
    const bowlPt = TOILET.clone().add(new THREE.Vector3(0, 0.55, 0));
    if (finale.phase === 0 && t > 0.9) { finale.phase = 1; tween(finale.T.lidPivot, { quat: qX(-1.7) }, { dur: 0.4, ease: back }); }
    if (finale.phase === 1 && t > 1.3) { finale.phase = 2; tween(finale.head, { pos: above }, { dur: 1.0, arc: 1.2 }); }
    if (finale.phase === 2 && t > 2.3) { finale.phase = 3; finale.t3 = clock; sfx.flush(); }
    if (finale.phase === 3) {
      const k = clamp((clock - finale.t3) / 2.2, 0, 1);
      const r = (1 - k) * 0.7;
      const ang = clock * 14;
      finale.head.position.set(above.x + Math.cos(ang) * r * 0.6, above.y + (bowlPt.y - above.y) * easeOut(k), above.z + Math.sin(ang) * r * 0.6);
      finale.head.rotation.set(-PI / 2 * k, ang, 0);
      finale.head.scale.setScalar(Math.max(0.01, 1 - k * 0.95));
      if (Math.random() < 0.4) burst(bowlPt.clone().setY(0.9), { n: 6, colors: ["#bfe6ff", "#7fc8e8", "#ffffff"], speed: 0.8, up: 1.5, life: 0.6, size: 0.09, gravity: -4 });
      if (k >= 1) {
        finale.phase = 4; scene.remove(finale.head);
        const pp = poopSprite(`${finale.loser.name} ist der Shithead`);
        pp.position.set(0, 0.6, 0); pp.scale.set(0.1, 0.12, 1);
        toilet.g.add(pp); toilet.poop = null;
        finale.pp = pp; finale.t4 = clock;
        sfx.fart();
      }
    }
    if (finale.phase === 4) {
      const k = clamp((clock - finale.t4) / 0.8, 0, 1), e = back(k);
      finale.pp.position.y = 0.6 + 2.6 * e; finale.pp.scale.set(2.4 * e, 3 * e, 1);
      if (k >= 1) { toilet.poop = finale.pp; finale.phase = 5; }
    }
  }

  // ---------------------------------------------------------------- Eingabe (Antippen, nach oben wischen)
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let press = null;
  function hit(ev) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(pickables, true);
    for (const h of hits) {
      let o = h.object;
      while (o && !o.userData.pick) o = o.parent;
      if (o?.userData.pick) return { obj: o, pick: o.userData.pick };
    }
    return null;
  }
  const el = renderer.domElement;
  el.addEventListener("pointerdown", (ev) => {
    ac();
    const h = hit(ev);
    press = { x: ev.clientX, y: ev.clientY, h, moved: false, base: h?.obj.position.clone() };
    if (h) el.setPointerCapture?.(ev.pointerId);
  });
  el.addEventListener("pointermove", (ev) => {
    if (!press?.h) return;
    const dy = ev.clientY - press.y, dx = ev.clientX - press.x;
    if (!press.moved && Math.hypot(dx, dy) < 10) return;
    press.moved = true;
    if (press.h.pick.kind === "hand") {
      const { pxToWorld } = handFrame();
      tweens.delete(press.h.obj);
      press.h.obj.position.set(press.base.x + dx * pxToWorld, press.base.y - Math.min(0, dy) * pxToWorld, press.base.z + 0.05);
    }
  });
  el.addEventListener("pointerup", (ev) => {
    const p = press; press = null;
    if (!p) return;
    const dy = ev.clientY - p.y;
    if (p.h && p.moved && p.h.pick.kind === "hand") {
      if (dy < -60) api.onSwipe(p.h.pick);
      else if (last.S) layout(last.S, last.v);
      return;
    }
    if (!p.moved && p.h) api.onPick(p.h.pick);
  });
  el.addEventListener("pointercancel", () => { press = null; if (last.S) layout(last.S, last.v); });

  // ---------------------------------------------------------------- Schleife
  let running = true, prevT = performance.now();
  const camBase = new THREE.Vector3();
  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - prevT) / 1000); prevT = now;
    clock += dt;
    stepTweens(); stepBursts(dt); stepFinale(dt);
    for (const a of avatars.values()) {
      a.head.lookAt(camera.position);
      a.ring.material.emissiveIntensity = a.turn ? 0.6 + Math.sin(clock * 5) * 0.4 : 0;
      a.head.position.y = 1.9 + (a.turn ? Math.sin(clock * 4) * 0.05 : 0);
      const ht = clock - (a.hitT ?? -9);
      if (ht < 1) a.head.rotateZ(Math.sin(ht * 26) * 0.45 * (1 - ht));
    }
    snowman?.step(dt);
    if (pileRing.material.opacity > 0) pileRing.material.opacity = 0.55 + Math.sin(clock * 5) * 0.25;
    camBase.copy(camera.position);
    if (shake > 0) { camera.position.add(new THREE.Vector3((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, 0)); shake = Math.max(0, shake - dt * 0.6); }
    renderer.render(scene, camera);
    camera.position.copy(camBase);
  }
  requestAnimationFrame(frame);
  const onResize = () => resize();
  window.addEventListener("resize", onResize);

  return {
    update(S, v) {
      const first = !last.S;
      last.S = S; last.v = v;
      if (first) resize();
      layout(S, v, false);
    },
    setInsets(bottomPx) { if (Math.abs(bottomPx - insetBottom) > 2) { insetBottom = bottomPx; if (last.S) layout(last.S, last.v, true); } },
    setSound(on) { sound.on = on; },
    get finaleRunning() { return !!finale && finale.phase < 5; },
    // Bildschirmposition einer Karte (für Tests): kind = hand | up | down | pile
    screenOf(kind, id) {
      const o = kind === "pile" ? pileHit : pickables.find((x) => x.userData.pick?.kind === kind && (x.userData.pick.id === id || x.userData.pick.idx === id));
      if (!o) return null;
      const p = o.getWorldPosition(new THREE.Vector3()).project(camera);
      return { x: ((p.x + 1) / 2) * viewW, y: ((1 - p.y) / 2) * viewH };
    },
    show(on) { host.style.display = on ? "block" : "none"; if (on) resize(); },
    destroy() { running = false; window.removeEventListener("resize", onResize); renderer.dispose(); host.innerHTML = ""; },
  };
}

export function webglOK() {
  try { const c = document.createElement("canvas"); return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl"))); } catch { return false; }
}
