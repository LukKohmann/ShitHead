// Shithead in 3D – Ich-Perspektive am eigenen Platz. Nur Darstellung & Eingabe; die Regeln bleiben auf dem Server.
import * as THREE from "./three.module.min.js";
import { winterOn } from "./winter.js";
import { addSantaHat, createSnowman } from "./xmas-3d.js";
import { makeAvatar, styleAvatar, setFan, tickAvatar, emote as emoteFig } from "./tt-figur.js";
import { buildRoom } from "./tt-raum.js";
const WINTER = winterOn();          // 24.–27.12.: Mützen, Schneemann, Schneebälle

const W = 0.82, H = 1.15;          // Kartengröße auf dem Tisch
const HT = 5.4;                    // halbe Brettbreite (quadratischer Tisch wie bei TrickTrack)
const R = HT;                      // (alter Name, z. B. für die Hand-Ausrichtung)
const HAND_D = 2.2;                // Abstand der Hand vor der Kamera
const HAND_S = 0.62;               // Hand-Karten sind etwas kleiner
const PILE = new THREE.Vector3(0.75, 0, 0.25);
const DECK = new THREE.Vector3(-1.05, 0, 0.25);
const BURN = new THREE.Vector3(2.45, 0, 0.45);
const TOILET = new THREE.Vector3(0, 0, -0.9);
const CARD_T = 0.006;              // „Dicke“ für Stapelhöhen
const CHEV_R = 3.3;                // Richtungspfeile im Messingring um die Mitte
const ROW_IN = 1.0;                // Abstand der Kartenreihe vom Brettrand
const PI = Math.PI;
const NAT_FLAG = { it: "🇮🇹", at: "🇦🇹", de: "🇩🇪" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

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
  // ---------------------------------------------------------------- Renderer, Kamera, Raum (Stil: TrickTrack)
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.appendChild(renderer.domElement);
  // Namensschilder als HTML über der Szene (gestochen scharf)
  const plateLayer = document.createElement("div");
  plateLayer.className = "plates3d";
  host.appendChild(plateLayer);
  renderer.domElement.style.touchAction = "none";
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
  scene.add(camera);
  const handGroup = new THREE.Group();
  camera.add(handGroup);
  // Kartentisch mit Filz – kein Spielbrett (die Richtungspfeile laufen direkt über den Filz)
  const room = buildRoom(scene, renderer, { HT, table: { felt: "#3b1d3f", title: "SHITHEAD", titleZ: 1.75 } });

  // Richtungspfeile: laufen im Messingring um die Tischmitte, zwischen „ist dran“ und „als Nächstes“ leuchten sie hell
  const chevGeo = (() => { const sh = new THREE.Shape(); sh.moveTo(-0.13, -0.13); sh.lineTo(0.03, 0); sh.lineTo(-0.13, 0.13); sh.lineTo(-0.05, 0.13); sh.lineTo(0.11, 0); sh.lineTo(-0.05, -0.13); sh.closePath(); return new THREE.ShapeGeometry(sh); })();
  const chevrons = Array.from({ length: 34 }, () => {
    const m = new THREE.Mesh(chevGeo, new THREE.MeshBasicMaterial({ color: "#ffd98a", transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false }));
    m.renderOrder = 2; scene.add(m); return m;
  });
  const dirState = { on: false, dir: 1, aCur: 0, span: 0, phase: 0, boost: 0, lastDir: null };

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
  const backMat = new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.6, envMapIntensity: 0.25, toneMapped: false });
  const backFlat = new THREE.MeshBasicMaterial({ map: backTex, toneMapped: false });
  const glowMat = new THREE.MeshBasicMaterial({ color: "#f2c14e", transparent: true, opacity: 0.9, depthWrite: false });
  const hintMat = new THREE.MeshBasicMaterial({ color: "#7fd1c7", transparent: true, opacity: 0.55, depthWrite: false });

  // ---------------------------------------------------------------- Karten-Objekte
  class CardVis {
    constructor(key, card) {
      this.key = key;
      this.card = card ?? null;
      this.obj = new THREE.Group();
      this.lit = card ? new THREE.MeshStandardMaterial({ map: faceTexture(card), roughness: 0.55, envMapIntensity: 0.25, toneMapped: false }) : backMat;
      this.flat = card ? new THREE.MeshBasicMaterial({ map: faceTexture(card), toneMapped: false }) : backFlat;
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
  const snowman = WINTER ? createSnowman(scene, { pos: new THREE.Vector3(-4.3, 0, 4.05), face: new THREE.Vector3(0, 0, R + 6), scale: 0.62 }) : null;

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
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, toneMapped: false }));
    sp.scale.set(2.0, 0.59, 1); sp.renderOrder = 10;
    return sp;
  }
  // Figuren wie bei TrickTrack: gezeichnetes Gesicht, Frisur, T-Shirt in Spielerfarbe mit Profilfoto, Karten in der Hand
  const avatars = new Map(); // pid → Figur
  function avatarFor(p, color) {
    let a = avatars.get(p.id);
    if (!a) {
      a = makeAvatar(scene, backTex);
      const plate = document.createElement("div"); plate.className = "pc3d"; plateLayer.appendChild(plate);
      Object.assign(a, { id: p.id, plate, plateKey: "", turn: false, hitT: -9 });
      if (WINTER) addSantaHat(a.head).scale.setScalar(1.5);
      avatars.set(p.id, a);
    }
    styleAvatar(a, { name: p.name, color, photo: api.photo(p.name), nat: p.nat ?? null });
    a.g.userData.pick = { kind: "avatar", id: p.id };
    a.name = p.name;
    return a;
  }
  const handPos = (a) => a.fanRoot.getWorldPosition(new THREE.Vector3());
  const emote = (id, kind, d = 0.6) => emoteFig(avatars.get(id), kind, d, clock);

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

  // ---------------------------------------------------------------- Kamera & Sitzordnung
  let insetBottom = 80, sideInset = 0, viewW = 1, viewH = 1, topPad = 56, camOffY = 0, fitKey = "", avoidRects = [];
  const isPortrait = () => viewW / viewH < 0.8;
  const avScale = () => (isPortrait() ? 1.16 : 1.32) * room.K;
  // Plätze am quadratischen Tisch: ich vorne, die anderen links, hinten (bis zu drei nebeneinander) und rechts – in Spielrichtung
  const SIDES = { 1: ["B"], 2: ["L", "R"], 3: ["L", "B", "R"], 4: ["L", "B1", "B2", "R"], 5: ["L", "B1", "B2", "B3", "R"] };
  const CENTER_RECT = [-1.85, -0.75, 3.1, 1.15]; // Stapel, Ablage und Verbranntes in der Mitte
  function seatLayout(S, v) {
    const n = S.players.length, m = Math.max(0, S.players.findIndex((p) => p.id === v.pid));
    const others = n - 1, codes = SIDES[Math.min(5, others)] ?? [];
    const backN = codes.filter((c) => c[0] === "B").length;
    const K = room.K, port = isPortrait();
    const geo = (code) => {
      if (code === "F") return { out: [0, 1], c: [0, HT - ROW_IN], av: null };
      // hochkant sitzen die seitlichen Mitspieler hinten an den Ecken – so bleibt der Tisch breit (wie bei TrickTrack)
      if (code === "L") return { out: [-1, 0], c: [-(HT - ROW_IN), -0.3], av: port ? [-(HT + 0.15), -(HT + 0.55)] : [-(HT + 2.5 * K), -0.83] };
      if (code === "R") return { out: [1, 0], c: [HT - ROW_IN, -0.3], av: port ? [HT + 0.15, -(HT + 0.55)] : [HT + 2.5 * K, -0.83] };
      const idx = code === "B" ? 0 : Number(code[1]) - 1, span = backN === 3 ? 0.62 : backN === 2 ? 0.5 : 0;
      const x = backN === 1 ? 0 : (idx - (backN - 1) / 2) * span * 2 * HT / (backN - 1 || 1);
      return { out: [0, -1], c: [x, -(HT - ROW_IN)], av: [x, -(HT + (port ? 2.4 : 2.5) * K)] };
    };
    const map = new Map();
    S.players.forEach((p, i) => {
      const k = (i - m + n) % n;
      const g = geo(k === 0 ? "F" : codes[k - 1] ?? "B");
      const a = Math.atan2(g.out[1], g.out[0]);
      const center = new THREE.Vector3(g.c[0], 0, g.c[1]);
      const tan = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
      const inward = new THREE.Vector3(-g.out[0], 0, -g.out[1]);
      const av = g.av ? new THREE.Vector3(g.av[0], 0, g.av[1]) : null;
      const yaw = av ? Math.atan2(0 - av.x, HT - av.z) : 0;
      map.set(p.id, { k, a, theta: PI / 2 - a, center, tan, inward, out: new THREE.Vector3(g.out[0], 0, g.out[1]), av, yaw, sc: k === 0 ? 1 : 1, angle: Math.atan2(center.z, center.x) });
    });
    // Kartenreihen dürfen sich nie überschneiden – weder untereinander noch mit der Mitte. Notfalls werden die der anderen kleiner.
    const rect = (st) => { const hl = (1.02 + W / 2 + 0.17) * st.sc, hd = (H / 2 + 0.25) * st.sc; const alongX = Math.abs(st.tan.x) > 0.5; return [st.center.x - (alongX ? hl : hd), st.center.z - (alongX ? hd : hl), st.center.x + (alongX ? hl : hd), st.center.z + (alongX ? hd : hl)]; };
    const hitR = (A, B, g = 0.3) => A[0] < B[2] + g && A[2] + g > B[0] && A[1] < B[3] + g && A[3] + g > B[1];
    const list = [...map.values()];
    for (let it = 0; it < 12; it++) {
      const rs = list.map(rect);
      let bad = rs.some((r, i) => hitR(r, CENTER_RECT) || rs.some((q, j) => j > i && hitR(r, q)));
      if (!bad) break;
      for (const st of list) if (st.k !== 0) st.sc = Math.max(0.5, st.sc * 0.93);
    }
    return map;
  }
  const slotOf = (st, j) => st.center.clone().addScaledVector(st.tan, (j - 1) * 1.02 * st.sc);
  const onRing = (a, r, y = 0) => new THREE.Vector3(r * Math.cos(a), y, r * Math.sin(a));

  // Kamera wie bei TrickTrack: von schräg oben, Abstand so gewählt, dass Tisch, Figuren und Namensschilder ins Bild passen
  const fitPts = [];
  function basePol(botPad) { const r = ((viewH - topPad - botPad) / Math.max(1, viewW)) * 0.9; return Math.acos(Math.max(viewW > viewH ? 0.83 : 0.72, Math.min(0.92, r))); }
  function handPx() { const vh = 2 * HAND_D * Math.tan((camera.fov * PI) / 360); const hs = Math.min(HAND_S, (vh * (isPortrait() ? 0.17 : 0.23)) / H); return (H * hs * viewH) / vh; }
  function fitCamera() {
    camera.clearViewOffset(); camera.aspect = viewW / viewH; camera.updateProjectionMatrix();
    const botPad = Math.max(90, insetBottom + handPx() * 0.96 + 6);
    const pol = basePol(botPad);
    fitPts.length = 0; fitPts.push(...room.corners);
    const L = [[-2, 0, 0], [2, 0, 0], [-1.5, 3.9, 0], [1.5, 3.9, 0], [0, 5.3, 0], [-2.2, 1.7, 0.5], [2.2, 1.7, 0.5]];
    for (const a of avatars.values()) { if (!a.g.visible) continue; a.g.updateMatrixWorld(true); for (const q of L) fitPts.push(new THREE.Vector3(q[0], q[1], q[2]).applyMatrix4(a.g.matrixWorld)); }
    // Abstand so wählen, dass alle Punkte in den freien Bereich passen; danach mittig hineinschieben
    const ay = Math.max(0.25, 1 - (topPad + botPad) / viewH) * 0.97, v = new THREE.Vector3();
    const place = (d) => { camera.position.set(0, d * Math.cos(pol), d * Math.sin(pol)); camera.lookAt(0, 0, 0.6); camera.updateMatrixWorld(); };
    const bounds = () => { let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const c of fitPts) { v.copy(c).project(camera); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); } return { x0, x1, y0, y1 }; };
    let lo = 4, hi = 120;
    for (let i = 0; i < 20; i++) {
      const d = (lo + hi) / 2; place(d);
      const b = bounds();
      if (b.x1 - b.x0 <= 1.9 && b.y1 - b.y0 <= 2 * ay && Math.max(Math.abs(b.x0), Math.abs(b.x1)) <= 0.96) hi = d; else lo = d;
    }
    place(hi);
    const b = bounds();
    // quer: mittig; hochkant: der Tisch rückt nach unten an die Hand heran, freier Platz bleibt oben
    camOffY = (botPad - topPad) / 2 + (isPortrait() ? -ay - b.y0 : -(b.y1 + b.y0) / 2) * (viewH / 2);
    camera.setViewOffset(viewW, viewH, 0, camOffY, viewW, viewH);
    camera.updateProjectionMatrix();
  }
  function resize() {
    viewW = host.clientWidth || window.innerWidth; viewH = host.clientHeight || window.innerHeight;
    renderer.setSize(viewW, viewH, false);
    renderer.domElement.style.width = "100%"; renderer.domElement.style.height = "100%";
    fitKey = "";
    if (last.S) layout(last.S, last.v, true); else fitCamera();
  }
  const handFrame = () => {
    const vh = 2 * HAND_D * Math.tan((camera.fov * PI) / 360);
    return { vh, vw: vh * camera.aspect, pxToWorld: vh / viewH };
  };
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
  const last = { S: null, v: null, lastN: null, logN: null, places: new Map(), overRound: null, hc: new Map() };
  let pickables = [];
  let finale = null;

  function specOfState(S, v, seats) {
    const out = new Map();
    const over = S.phase === "over";
    const { vh, vw, pxToWorld } = handFrame();
    S.players.forEach((p) => {
      const st = seats.get(p.id);
      const theta = st.theta, tsc = st.sc;
      const mine = p.id === v.pid;
      for (let j = 0; j < 3; j++) {
        const slot = slotOf(st, j);
        const d = p.down[j];
        if (d && typeof d === "object") out.set(`c:${d.id}`, { card: d, world: true, pos: slot.clone().setY(0.012), quat: qFlat(theta, true, (hash(d.id) - 0.5) * 0.1), scale: tsc, where: "table" });
        else if (d) out.set(`d:${p.id}:${j}`, { world: true, pos: slot.clone().setY(0.012), quat: qFlat(theta, false, 0), scale: tsc, where: "down", pick: mine ? { kind: "down", idx: j } : null });
        const u = p.up[j];
        if (u) {
          const sel = mine && (v.sel.has(u.id) || v.swapPick?.up === u.id);
          out.set(`c:${u.id}`, { card: u, world: true, pos: slot.clone().addScaledVector(st.inward, 0.14 * tsc).setY(0.035 + (sel ? 0.12 : 0)), quat: qFlat(theta, true, (hash(u.id) - 0.5) * 0.12), scale: tsc, where: "up",
            pick: mine ? { kind: "up", id: u.id } : null, sel, hint: mine && v.playable.has(u.id), dim: mine && v.dimUp && !v.playable.has(u.id) });
        }
      }
      if (mine) return;
      // Hand der anderen: hält die Figur selbst als Fächer. Am Ende liegen die Karten offen vor ihr.
      const shown = over && Array.isArray(p.hand) ? p.hand : null;
      if (!shown || !st.av) return;
      const cnt = shown.length;
      const sc = 1;
      const fc = st.av.clone().addScaledVector(st.inward, 1.05).setY(1.0);
      const fanQ = qYaw(theta + (shown ? PI : 0)).multiply(qX(shown ? 0.25 : -0.25));
      for (let j = 0; j < cnt; j++) {
        const off = j - (cnt - 1) / 2;
        const local = new THREE.Vector3(off * 0.17 * sc * (shown ? -1 : 1), -Math.abs(off) * 0.02 * sc, j * 0.004 * (shown ? 1 : -1));
        const pos = fc.clone().add(local.applyQuaternion(qYaw(theta + (shown ? PI : 0))));
        const quat = fanQ.clone().multiply(qZ(-off * 0.1 * (shown ? -1 : 1)));
        out.set(`c:${shown[j].id}`, { card: shown[j], world: true, pos, quat, scale: 0.5, where: "fan", owner: p.id });
      }
    });
    // Eigene Hand (vor der Kamera)
    const hand = v.hand;
    const nH = hand.length;
    const hs = Math.min(HAND_S, (vh * (camera.aspect < 1 ? 0.17 : 0.23)) / H);
    const cw = W * hs, ch = H * hs;
    const maxW = sideInset ? Math.max(vw * 0.4, vw * (1 - (2 * sideInset) / viewW)) * 0.96 : vw * 0.9;
    let rows = [hand];
    let spacing = nH > 1 ? Math.min(cw * 0.8, (maxW - cw) / (nH - 1)) : 0;
    if (nH > 10 && spacing < cw * 0.24) { const h2 = Math.ceil(nH / 2); rows = [hand.slice(0, h2), hand.slice(h2)]; }
    // Am Rundenende sinkt die Hand nach unten – dann sieht man das Finale
    const bottom = -vh / 2 + (insetBottom - camOffY) * pxToWorld + ch / 2 + 0.03 - (S.phase === "over" ? ch * 0.75 : 0);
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

  // Figuren an ihre Plätze, Namensschilder, Richtungspfeile
  function placeFigures(S, v, seats, instant, fresh) {
    const nextId = nextAfter(S, S.current);
    const dir = S.dir === -1 ? -1 : 1;
    if (dirState.lastDir != null && dirState.lastDir !== dir && !instant) dirState.boost = 1;
    dirState.lastDir = dir;
    dirState.on = S.phase === "playing";
    dirState.dir = dir;
    const aC = seats.get(S.current)?.angle, aN = seats.get(nextId)?.angle;
    dirState.aCur = aC ?? 0;
    dirState.span = aC == null || aN == null || nextId === S.current ? 0 : (((aN - aC) * dir) % (PI * 2) + PI * 2) % (PI * 2);
    const seen = new Set();
    const avs = avScale();
    S.players.forEach((p, i) => {
      if (p.id === v.pid) return;
      seen.add(p.id);
      const st = seats.get(p.id);
      const av = avatarFor(p, v.color(p.id));
      av.g.position.copy(st.av);
      av.g.rotation.set(-0.42, st.yaw, 0); // lehnen sich zur Kamera, damit man die Gesichter sieht
      av.g.scale.setScalar(avs);
      av.g.visible = !(finale && finale.pid === p.id && finale.hideSeat);
      av.k = st.k;
      const showHand = S.phase === "over" && Array.isArray(p.hand);
      setFan(av, showHand || p.gone || p.out ? 0 : Math.min(8, p.handCount));
      av.jm.transparent = !!p.gone; av.jm.opacity = p.gone ? 0.35 : 1;
      const loser = S.phase === "over" && p.place === Math.max(...S.players.map((x) => x.place || 0));
      const status = p.gone ? "nicht mehr dabei" : p.place ? (loser ? "💩 Shithead" : `fertig · ${p.place}. Platz`) : S.phase === "swap" ? (p.ready ? "bereit ✓" : "tauscht …") : `${p.handCount} ${p.handCount === 1 ? "Karte" : "Karten"}`;
      const kk = v.kakis(p.name);
      const turn = S.current === p.id, next = S.phase === "playing" && nextId === p.id && !turn;
      const key = `${p.name}|${status}|${kk}|${turn}|${next}|${loser}|${p.online}|${S.dir}|${i}|${v.color(p.id)}|${p.nat}`;
      if (av.plateKey !== key) {
        av.plate.className = `pc3d ${turn ? "on" : ""} ${next ? "nx" : ""} ${loser ? "bad" : ""} ${p.gone ? "gone" : ""} ${!p.online && !p.gone ? "off" : ""}`;
        av.plate.style.setProperty("--c", v.color(p.id));
        av.plate.dataset.next = `${S.dir === -1 ? "↺" : "↻"} NÄCHSTER`;
        av.plate.innerHTML = `<span class="dot">${i + 1}</span><span class="nm">${p.nat ? `<i class="flag">${NAT_FLAG[p.nat]}</i>` : ""}${esc(p.name)}<small>${esc(status)}${!p.online && !p.gone ? " · offline" : ""}</small></span>${kk ? `<span class="kk">💩${kk}</span>` : ""}`;
        av.plateKey = key; av.plateW = 0;
      }
      av.turn = turn;
      // Spieler wird fertig → Jubel und Konfetti
      const prevPlace = last.places.get(p.id);
      if (!instant && !fresh && p.place && !prevPlace && !loser) { emote(p.id, "cheer", 1.4); burst(av.g.position.clone().setY(2.4), { colors: ["#f2c14e", "#7fd1c7", "#f28c6b", "#b59cf5", "#ffffff"], n: 90, up: 4, gravity: -6, life: 1.6, size: 0.12 }); sfx.ding(); }
      if (!instant && !fresh && loser && !prevPlace) emote(p.id, "ouch", 1.4);
      last.places.set(p.id, p.place);
    });
    for (const [id, a] of avatars) if (!seen.has(id)) { scene.remove(a.g); a.plate.remove(); avatars.delete(id); }
    const meP = S.players.find((p) => p.id === v.pid);
    if (meP) { if (!instant && !fresh && meP.place && !last.places.get(meP.id) && S.phase !== "over") { burst(camera.position.clone().add(new THREE.Vector3(0, -1.5, -3)), { colors: ["#f2c14e", "#7fd1c7", "#f28c6b", "#b59cf5"], n: 120, up: 4, gravity: -6, life: 1.6 }); sfx.ding(); } last.places.set(meP.id, meP.place); }
    activeAt = S.current === v.pid ? new THREE.Vector3(0, 0, HT + 2) : avatars.get(S.current)?.g.position ?? null;
  }
  let activeAt = null;
  // Schneebälle zwischen Spielern: von der rechten Hand (bei mir: von unten) zum Kopf (bei mir: ins Gesicht)
  const balls = [];
  const ballMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 1, emissive: "#dfeaff", emissiveIntensity: 0.45 });
  const ballGeo = new THREE.SphereGeometry(0.17, 16, 12);
  function throwSnowball(fromId, toId, onHitMe) {
    const me = last.v?.pid;
    const fa = avatars.get(fromId), ta = avatars.get(toId);
    if (fromId !== me && !fa) return;
    if (toId !== me && !ta) return;
    if (fa) emoteFig(fa, "play", 0.55, clock);
    const from = fromId === me ? () => camera.localToWorld(new THREE.Vector3(0.6, -1.2, -2.2)) : () => fa.armR.localToWorld(new THREE.Vector3(0, -1.5, 0.2));
    const to = toId === me ? () => camera.localToWorld(new THREE.Vector3(0, -0.15, -1.1)) : () => ta.head.getWorldPosition(new THREE.Vector3());
    setTimeout(() => {
      const m = new THREE.Mesh(ballGeo, ballMat); m.castShadow = true; scene.add(m);
      const p0 = from(); m.position.copy(p0);
      balls.push({ m, p0, to, t0: clock, dur: 0.7, toId, me, onHitMe });
      sfx.flick();
    }, fa ? 180 : 0);
  }
  function stepBalls() {
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i], t = Math.min(1, (clock - b.t0) / b.dur), p1 = b.to();
      b.m.position.lerpVectors(b.p0, p1, t); b.m.position.y += Math.sin(PI * t) * 1.4; b.m.rotation.x += 0.3;
      if (t < 1) continue;
      scene.remove(b.m); balls.splice(i, 1);
      burst(p1, { n: 60, colors: ["#ffffff", "#e8f1ff", "#cfe0f5"], speed: 2, up: 1.4, life: 0.8, size: 0.11, gravity: -5 });
      if (b.toId === b.me) { shake = 0.3; b.onHitMe?.(); }
      else emote(b.toId, "soak", 1.2);
    }
  }
  // Farbige Unterlage unter den drei Tischkarten jedes Spielers – man sieht sofort, welche Karten wem gehören
  const matGeo = (() => { const w = 2 * 1.02 + W + 0.34, h = H + 0.5, r = 0.22, x = -w / 2, y = -h / 2, sh = new THREE.Shape();
    sh.moveTo(x + r, y); sh.lineTo(x + w - r, y); sh.quadraticCurveTo(x + w, y, x + w, y + r); sh.lineTo(x + w, y + h - r); sh.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    sh.lineTo(x + r, y + h); sh.quadraticCurveTo(x, y + h, x, y + h - r); sh.lineTo(x, y + r); sh.quadraticCurveTo(x, y, x + r, y); return new THREE.ShapeGeometry(sh, 6); })();
  const mats = new Map();
  function placeMats(S, v, seats) {
    const seen = new Set();
    for (const p of S.players) {
      const st = seats.get(p.id); if (!st) continue; seen.add(p.id);
      let m = mats.get(p.id);
      if (!m) { m = new THREE.Mesh(matGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false })); m.renderOrder = 1; scene.add(m); mats.set(p.id, m); }
      m.material.color.set(v.color(p.id));
      m.position.copy(st.center).addScaledVector(st.inward, 0.07 * st.sc).setY(0.004);
      m.quaternion.copy(qFlat(st.theta, true));
      m.scale.setScalar(st.sc);
      m.userData.turn = S.current === p.id;
      m.visible = S.phase !== "lobby";
    }
    for (const [id, m] of mats) if (!seen.has(id)) { scene.remove(m); mats.delete(id); }
  }

  function layout(S, v, instant = false) {
    const prevLast = last.lastN, prevLog = last.logN;
    const ev = S.last && S.last.n !== prevLast && prevLast != null ? S.last : null;
    const newLogs = prevLog == null ? [] : S.log.filter((l) => l.n > prevLog);
    const burned = newLogs.some((l) => l.kind === "burn");
    const fresh = !last.S;
    last.lastN = S.last?.n ?? last.lastN; last.logN = S.log.at(-1)?.n ?? last.logN;
    const seats = seatLayout(S, v);
    last.seats = seats;
    placeFigures(S, v, seats, instant, fresh);
    placeMats(S, v, seats);
    const fk = `${viewW}x${viewH}|${Math.round(insetBottom)}|${Math.round(topPad)}|${[...avatars.values()].filter((a) => a.g.visible).length}|${[...seats.values()].map((x) => x.k + ":" + x.center.x.toFixed(2) + x.center.z.toFixed(2)).join(",")}`;
    if (fk !== fitKey) { fitKey = fk; fitCamera(); }
    const { out, bodyH } = specOfState(S, v, seats);
    // Andere ziehen nach: Karten fliegen vom Stapel in ihre Hand
    for (const p of S.players) {
      if (p.id === v.pid) continue;
      const prev = last.hc.get(p.id), d = prev == null ? 0 : p.handCount - prev;
      if (!instant && !fresh && d > 0 && !(ev?.kind === "pickup" && ev.by === p.id) && S.phase === "playing") {
        const a = avatars.get(p.id);
        for (let i = 0; i < Math.min(d, 3) && a; i++) {
          const cv = new CardVis("ghost", null); scene.add(cv.obj);
          cv.obj.position.copy(DECK).setY(S.deckCount * CARD_T + 0.05); cv.obj.quaternion.copy(qFlat(0, false));
          tween(cv.obj, { pos: handPos(a), quat: qYaw(a.g.rotation.y).multiply(qX(-0.3)), scale: 0.35 }, { dur: 0.55, delay: 0.25 + i * 0.09, arc: 0.7, done: () => cv.dispose() });
        }
      }
      last.hc.set(p.id, p.handCount);
    }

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
        const to = a ? handPos(a) : w.p;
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
              const st = seats.get(ev.by);
              from = { p: slotOf(st, ev.idx ?? 1).setY(0.02), q: qFlat(st.theta, false), s: st.sc };
            } else {
              const a = avatars.get(ev.by);
              if (a) from = { p: handPos(a), q: qYaw(a.g.rotation.y).multiply(qY(PI)), s: 0.5 };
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

    // Ereignisse
    if (!instant && !fresh) {
      if (burned) { burst(PILE.clone().setY(0.3), { n: 140, speed: 1.4, up: 3.5, life: 1.3, size: 0.2, gravity: 0.5 }); sfx.burn(); shake = 0.15; }
      if (ev?.kind === "pickup") {
        sfx.womp(); if (ev.by === v.pid) shake = 0.25;
        emote(ev.by, "ouch", 1.1);
        for (const [id] of avatars) if (id !== ev.by && Math.random() < 0.6) setTimeout(() => emote(id, "laugh", 1.2), 250 + Math.random() * 400); // Schadenfreude
        api.onPickup?.(ev);
      }
      if (ev?.kind === "play" && ev.by !== v.pid) emote(ev.by, "play", 0.6);
      if (burned && S.last?.by && S.last.by !== v.pid) setTimeout(() => emote(S.last.by, "cheer", 1.2), 300);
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
    if (api.snowOn?.()) for (const a of avatars.values()) if (a.g.visible) pickables.push(a.g); // antippen = Schneeball werfen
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
    if (finale?.head && finale.parent) { // Kopf wieder auf die Figur
      const h = finale.head; finale.parent.add(h); if (!finale.temp) finale.av.g.visible = true; h.position.set(0, 2.95, 0); h.rotation.set(0, 0, 0); h.scale.setScalar(1); h.visible = true;
      if (finale.av?.tex) finale.av.fm.map = finale.av.tex;
      if (finale.temp) scene.remove(finale.temp.g);
    }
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
    // Der echte Kopf der Figur fliegt ins Klo (bei mir: ein Kopf mit meinem Gesicht)
    let av = avatars.get(loser.id), temp = null;
    if (!av) { temp = makeAvatar(scene, backTex); styleAvatar(temp, { name: loser.name, color: v.color(loser.id), photo: api.photo(loser.name) }); temp.g.visible = false; av = temp; }
    const head = av.head, parent = head.parent;
    const start = isMe ? camera.position.clone().add(new THREE.Vector3(0, -1.6, -2.2)) : head.getWorldPosition(new THREE.Vector3());
    scene.add(head);
    head.position.copy(start); head.rotation.set(0, 0, 0); head.scale.setScalar(avScale() * 1.3);
    av.fm.map = av.texO; // erschrockenes Gesicht
    finale = { pid: loser.id, hideSeat: true, head, parent, av, temp, t0: clock, phase: 0, T, isMe, loser };
    if (!temp) av.g.visible = false; // der Rest der Figur verschwindet, nur der Kopf fliegt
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
      finale.head.scale.setScalar(Math.max(0.01, avScale() * 1.3 * (1 - k * 0.95)));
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
  const tmpV = new THREE.Vector3(), tmpUp = new THREE.Vector3();
  const hud = { top: 48, rects: [] }; // Bedienelemente, die Namensschilder nicht verdecken dürfen
  const camBase = new THREE.Vector3();
  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - prevT) / 1000); prevT = now;
    clock += dt;
    stepTweens(); stepBursts(dt); stepFinale(dt);
    // Figuren: atmen, blinzeln, schauen zum Spieler am Zug, Gefühlsausbrüche
    const camPos = camera.position;
    for (const a of avatars.values()) {
      if (!a.g.visible || (finale && finale.head === a.head)) continue;
      tickAvatar(a, dt, clock, { on: a.turn, active: a.turn ? null : activeAt, cam: camPos });
    }
    // Namensschilder über den Köpfen – überdecken sich nie und rutschen nicht unter die Bedienelemente (wie bei TrickTrack)
    const done = hud.rects.slice();
    const figs = [...avatars.values()].filter((a) => a.g.visible).sort((p, q) => p.g.position.z - q.g.position.z);
    for (const a of avatars.values()) if (!a.g.visible) a.plate.style.opacity = "0";
    for (const a of figs) {
      tmpV.set(0, 4.35, 0).applyMatrix4(a.g.matrixWorld).project(camera);
      const sx = ((tmpV.x + 1) / 2) * viewW, sy = ((1 - tmpV.y) / 2) * viewH;
      if (!a.plateW) { a.plateW = a.plate.offsetWidth || 120; a.plateH = a.plate.offsetHeight || 34; }
      const w = a.plateW, h = a.plateH;
      const x = Math.max(6, Math.min(viewW - w - 6, sx - w / 2));
      let y = Math.max(hud.top + 12, sy - h);
      for (let pass = 0; pass < 3; pass++) for (const r of done) if (x < r.x + r.w + 4 && x + w + 4 > r.x && y < r.y + r.h + 4 && y + h + 4 > r.y) y = r.y + r.h + 4;
      done.push({ x, y, w, h });
      a.plate.style.opacity = "1";
      a.plate.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    }
    room.step(dt);
    stepBalls();
    for (const m of mats.values()) m.material.opacity = m.userData.turn ? 0.42 + 0.16 * Math.sin(clock * 5) : 0.26;
    // Richtungspfeile
    dirState.boost = Math.max(0, dirState.boost - dt * 0.7);
    dirState.phase += dt * (0.28 + dirState.boost * 3) * dirState.dir;
    chevrons.forEach((m, i) => {
      m.visible = dirState.on;
      if (!dirState.on) return;
      const th = (i / chevrons.length) * PI * 2 + dirState.phase;
      m.position.set(CHEV_R * Math.cos(th), 0.006, CHEV_R * Math.sin(th));
      m.rotation.set(-PI / 2, 0, 0);
      m.quaternion.setFromAxisAngle(tmpUp.set(0, 1, 0), Math.atan2(-dirState.dir * Math.cos(th), -dirState.dir * Math.sin(th))).multiply(qX(-PI / 2));
      const rel = (((th - dirState.aCur) * dirState.dir) % (PI * 2) + PI * 2) % (PI * 2);
      const hot = dirState.span > 0 && rel < dirState.span;
      const pulse = hot ? 0.75 + 0.25 * Math.sin(clock * 6 - rel * 4) : 0.22;
      m.material.opacity = Math.min(1, pulse + dirState.boost * 0.6);
      m.scale.setScalar(hot ? 1.9 : 1.4);
    });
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
    // top: Unterkante der oberen Bedienleiste (px), rects: Kästen, die frei bleiben müssen
    setHud({ top, rects, pad }) {
      hud.top = top; hud.rects = rects;
      if (Math.abs(pad - topPad) > 3) { topPad = pad; fitKey = ""; if (last.S) layout(last.S, last.v, true); }
    },
    setSideInset(px) { if (Math.abs(px - sideInset) > 4) { sideInset = px; if (last.S) layout(last.S, last.v, true); } },
    setInsets(bottomPx) { if (Math.abs(bottomPx - insetBottom) > 2) { insetBottom = bottomPx; if (last.S) layout(last.S, last.v, true); } },
    setSound(on) { sound.on = on; },
    get finaleRunning() { return !!finale && finale.phase < 5; },
    throwSnowball,
    emote(id, kind, d) { emote(id, kind, d); },
    get debugFinale() { return finale && { phase: finale.phase, pos: finale.head.position.toArray().map((x) => +x.toFixed(2)), parent: finale.head.parent?.type, vis: finale.head.visible, sc: finale.head.scale.x }; },
    // Bildschirmpunkt über einem Spieler: x/y = Kopf, top = Oberkante Namensschild (null für mich)
    anchorOf(id) {
      const a = avatars.get(id);
      if (!a || !a.g.visible) return null;
      const p = a.head.getWorldPosition(new THREE.Vector3()).project(camera);
      const x = ((p.x + 1) / 2) * viewW, y = ((1 - p.y) / 2) * viewH;
      const r = a.plate.getBoundingClientRect();
      return { x, y, top: r ? r.top : y - 60 };
    },
    // Winter: der Schneemann wirft auf jemanden
    throwSnow(id, onHitMe) {
      if (!snowman || !last.v) return false;
      const mine = id === last.v.pid;
      const av = avatars.get(id);
      const target = mine ? () => camera.localToWorld(new THREE.Vector3(0, -0.2, -1.2)) : av ? () => av.head.getWorldPosition(new THREE.Vector3()) : null;
      if (!target) return false;
      snowman.throwAt(target, (at) => {
        burst(at, { n: 70, colors: ["#ffffff", "#e8f1ff", "#cfe0f5"], speed: 2.2, up: 1.6, life: 0.9, size: 0.12, gravity: -5 });
        if (mine) { shake = 0.35; onHitMe?.(true); } else { emote(id, "soak", 1.3); onHitMe?.(false); }
      });
      return true;
    },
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

export function nextAfter(S, id) {
  const n = S.players.length, i = S.players.findIndex((p) => p.id === id);
  if (i < 0) return null;
  const dir = S.dir === -1 ? -1 : 1;
  for (let k = 1; k <= n; k++) { const p = S.players[(((i + k * dir) % n) + n) % n]; if (!p.out && !p.gone) return p.id; }
  return id;
}

export function webglOK() {
  try { const c = document.createElement("canvas"); return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl"))); } catch { return false; }
}
