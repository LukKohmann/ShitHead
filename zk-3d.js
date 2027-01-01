// Zahlenkampf in 3D – Ich-Perspektive am eigenen Platz, gleicher Tisch und gleiche Figuren wie Shithead.
// Nur Darstellung & Eingabe; die Regeln bleiben auf dem Server.
import * as THREE from "./three.module.min.js";
import { winterOn } from "./winter.js";
import { addSantaHat, createSnowman } from "./xmas-3d.js";
import { makeAvatar, styleAvatar, setFan, tickAvatar, emote as emoteFig } from "./tt-figur.js";
import { buildRoom } from "./tt-raum.js";
import { TONES, toneOf, fmtV } from "./zk-cards.js";
const WINTER = winterOn();

const W = 0.82, H = 1.15;            // Kartengröße
const HT = 6.0;                      // halbe Tischbreite – etwas größer als bei Shithead, 12 Karten pro Person
const CS = 0.9, RS = 1.24;           // Abstand der Spalten / Reihen im Raster
const GW = 3 * CS + W, GD = 2 * RS + H;
const EDGE = 0.32;                   // Raster ↔ Tischkante
const MY_SC = 1.24, OTHER_SC = 0.8;  // mein Raster groß, die anderen kleiner
const DECK = new THREE.Vector3(-0.66, 0, -0.62);
const PILE = new THREE.Vector3(0.66, 0, -0.62);
const PILE_SC = 1.1;
const HELD_ME = new THREE.Vector3(3.9, 0.55, 3.55); // meine gezogene Karte: vorne rechts auf dem Tisch
const CARD_T = 0.006;
const PI = Math.PI;
const NAT_FLAG = { it: "🇮🇹", at: "🇦🇹", de: "🇩🇪" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hash = (n) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };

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
const GLOW_GEO = cardGeometry(W + 0.14, H + 0.14, 0.13);

export function createTable3D(host, api) {
  // ---------------------------------------------------------------- Renderer, Kamera, Raum
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.appendChild(renderer.domElement);
  const plateLayer = document.createElement("div");
  plateLayer.className = "plates3d";
  host.appendChild(plateLayer);
  renderer.domElement.style.touchAction = "none";
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
  scene.add(camera);
  const room = buildRoom(scene, renderer, { HT, table: { felt: "#17414a", title: "ZAHLENKAMPF", titleZ: 0.5 } });

  // ---------------------------------------------------------------- Kartenbilder
  const faceCache = new Map();
  function faceTexture(v) {
    if (faceCache.has(v)) return faceCache.get(v);
    const cw = 320, ch = 448, cv = document.createElement("canvas"); cv.width = cw; cv.height = ch;
    const g = cv.getContext("2d"), t = TONES[toneOf(v)], dark = t.ink !== "#ffffff";
    g.fillStyle = "#fbf7ef"; roundRect(g, 0, 0, cw, ch, 26); g.fill();
    const x0 = 16, y0 = 16, w = cw - 32, h = ch - 32;
    const gr = g.createLinearGradient(0, y0, 0, y0 + h); gr.addColorStop(0, t.bg); gr.addColorStop(1, t.deep);
    g.fillStyle = gr; roundRect(g, x0, y0, w, h, 18); g.fill();
    g.save(); roundRect(g, x0, y0, w, h, 18); g.clip();
    g.strokeStyle = "rgba(255,255,255,.08)"; g.lineWidth = 10;
    for (let x = -ch; x < cw; x += 34) { g.beginPath(); g.moveTo(x, y0 + h); g.lineTo(x + h, y0); g.stroke(); }
    g.fillStyle = "rgba(255,255,255,.18)"; g.beginPath(); g.ellipse(cw / 2, ch / 2, w * 0.43, h * 0.31, 0, 0, PI * 2); g.fill();
    g.restore();
    const txt = fmtV(v);
    g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
    g.font = `800 ${txt.length > 1 ? 156 : 196}px "Exo 2", system-ui, sans-serif`;
    g.lineWidth = 16; g.strokeStyle = dark ? "rgba(255,255,255,.55)" : "rgba(0,0,0,.35)"; g.strokeText(txt, cw / 2, ch / 2 + 10);
    g.fillStyle = t.ink; g.fillText(txt, cw / 2, ch / 2 + 10);
    g.font = `800 44px "Exo 2", system-ui, sans-serif`;
    g.fillText(txt, 52, 58);
    g.save(); g.translate(cw - 52, ch - 58); g.rotate(PI); g.fillText(txt, 0, 0); g.restore();
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = maxAniso;
    faceCache.set(v, tex);
    return tex;
  }
  const backTex = (() => {
    const cw = 320, ch = 448, cv = document.createElement("canvas"); cv.width = cw; cv.height = ch;
    const g = cv.getContext("2d");
    g.fillStyle = "#fbf7ef"; roundRect(g, 0, 0, cw, ch, 26); g.fill();
    g.fillStyle = "#1c2a44"; roundRect(g, 14, 14, cw - 28, ch - 28, 18); g.fill();
    g.save(); roundRect(g, 14, 14, cw - 28, ch - 28, 18); g.clip();
    g.strokeStyle = "rgba(228,192,120,.22)"; g.lineWidth = 3;
    for (let x = -ch; x < cw + ch; x += 28) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + ch, ch); g.stroke(); g.beginPath(); g.moveTo(x + ch, 0); g.lineTo(x, ch); g.stroke(); }
    g.restore();
    // Medaillon mit gekreuzten Schwertern
    g.fillStyle = "#1c2a44"; g.beginPath(); g.arc(cw / 2, ch / 2, 74, 0, PI * 2); g.fill();
    g.strokeStyle = "#e4c078"; g.lineWidth = 6; g.stroke();
    g.lineWidth = 2; g.beginPath(); g.arc(cw / 2, ch / 2, 64, 0, PI * 2); g.stroke();
    g.save(); g.translate(cw / 2, ch / 2);
    for (const s of [-1, 1]) {
      g.save(); g.rotate(s * PI / 4);
      g.fillStyle = "#f3e2b5"; g.beginPath(); g.moveTo(-6, 30); g.lineTo(-6, -52); g.lineTo(0, -64); g.lineTo(6, -52); g.lineTo(6, 30); g.closePath(); g.fill();
      g.fillStyle = "#e4c078"; g.fillRect(-20, 28, 40, 8); g.fillRect(-4, 36, 8, 18); g.beginPath(); g.arc(0, 58, 7, 0, PI * 2); g.fill();
      g.restore();
    }
    g.restore();
    g.fillStyle = "#e4c078"; g.font = `800 25px Cinzel, "Times New Roman", serif`; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("ZAHLENKAMPF", cw / 2, ch - 62);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso; return t;
  })();
  const blankTex = (() => { const cv = document.createElement("canvas"); cv.width = cv.height = 8; const g = cv.getContext("2d"); g.fillStyle = "#fbf7ef"; g.fillRect(0, 0, 8, 8); return new THREE.CanvasTexture(cv); })();
  const backMat = new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.6, envMapIntensity: 0.25, toneMapped: false });
  const glowMat = new THREE.MeshBasicMaterial({ color: "#f3d08a", transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const hintMat = new THREE.MeshBasicMaterial({ color: "#7fd1c7", transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const hotMat = new THREE.MeshBasicMaterial({ color: "#ffb347", transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });

  class CardVis {
    constructor(key, v) {
      this.key = key;
      this.obj = new THREE.Group();
      this.lit = new THREE.MeshStandardMaterial({ map: blankTex, roughness: 0.55, envMapIntensity: 0.25, toneMapped: false });
      this.front = new THREE.Mesh(CARD_GEO, this.lit); this.front.position.z = 0.003;
      this.backM = new THREE.Mesh(CARD_GEO, backMat); this.backM.rotation.y = PI; this.backM.position.z = -0.003;
      this.glow = new THREE.Mesh(GLOW_GEO, hintMat); this.glow.position.z = -0.006; this.glow.visible = false;
      this.front.castShadow = this.backM.castShadow = true;
      this.obj.add(this.glow, this.front, this.backM);
      this.obj.userData.vis = this;
      this.v = undefined; this.where = null;
      this.setValue(v);
    }
    setValue(v) { if (v === undefined || v === this.v) return; this.v = v; this.lit.map = faceTexture(v); this.lit.needsUpdate = true; }
    set dim(d) { this.lit.color.setScalar(d ? 0.55 : 1); }
    dispose() { this.obj.parent?.remove(this.obj); this.lit.dispose(); }
  }

  // ---------------------------------------------------------------- Animationen & Effekte
  const tweens = new Map();
  let clock = 0;
  function tween(obj, to, o = {}) {
    tweens.set(obj, {
      p0: obj.position.clone(), q0: obj.quaternion.clone(), s0: obj.scale.x,
      p1: to.pos ?? obj.position.clone(), q1: to.quat ?? obj.quaternion.clone(), s1: to.scale ?? obj.scale.x,
      start: clock + (o.delay ?? 0), dur: o.dur ?? 0.45, arc: o.arc ?? 0, ease: o.ease ?? ease, done: o.done, onStart: o.onStart,
    });
  }
  function stepTweens() {
    for (const [obj, t] of tweens) {
      if (clock < t.start) continue;
      if (t.onStart) { t.onStart(); t.onStart = null; }
      const k = clamp((clock - t.start) / t.dur, 0, 1), e = t.ease(k);
      obj.position.lerpVectors(t.p0, t.p1, e);
      obj.position.y += t.arc * Math.sin(PI * k);
      obj.quaternion.slerpQuaternions(t.q0, t.q1, e);
      obj.scale.setScalar(t.s0 + (t.s1 - t.s0) * e);
      if (k >= 1) { tweens.delete(obj); t.done?.(); }
    }
  }
  const bursts = [];
  const dotTex = (() => {
    const cv = document.createElement("canvas"); cv.width = cv.height = 64;
    const g = cv.getContext("2d"), grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,255,255,1)"); grd.addColorStop(0.35, "rgba(255,255,255,.8)"); grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(cv);
  })();
  function burst(at, { n = 60, colors = ["#ffb347", "#ff6a2b", "#ffe08a"], speed = 2.2, up = 3, life = 1.2, size = 0.14, gravity = -2, delay = 0 } = {}) {
    if (delay) { setTimeout(() => burst(at, { n, colors, speed, up, life, size, gravity }), delay * 1000); return; }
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
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: size * 1.8, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    scene.add(pts);
    bursts.push({ pts, vel, born: clock, life, gravity });
  }
  function stepBursts(dt) {
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i], age = clock - b.born, pos = b.pts.geometry.attributes.position;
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
  const snowman = WINTER ? createSnowman(scene, { pos: new THREE.Vector3(-4.6, 0, 4.4), face: new THREE.Vector3(0, 0, HT + 6), scale: 0.62 }) : null;

  // ---------------------------------------------------------------- Geräusche (im Browser erzeugt)
  const sound = { ctx: null, on: true, noise: null };
  function ac() {
    if (!sound.on) return null;
    try {
      sound.ctx ??= new (window.AudioContext || window.webkitAudioContext)();
      if (sound.ctx.state === "suspended") sound.ctx.resume();
      if (!sound.noise) {
        const b = sound.ctx.createBuffer(1, sound.ctx.sampleRate * 2, sound.ctx.sampleRate);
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
    const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2200;
    o.connect(lp).connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.05);
  }
  const sfx = {
    flick: (d = 0) => noise(0.09, "highpass", 2500, 1800, 0.35, 0.7, d),
    flip: (d = 0) => { noise(0.07, "bandpass", 1800, 3200, 0.3, 1.2, d); tone("sine", 520, 700, 0.08, 0.06, d); },
    clash: (d = 0) => { for (let i = 0; i < 3; i++) { tone("square", 1250 + i * 190, 900, 0.22, 0.07, d + i * 0.06); } noise(0.35, "highpass", 5000, 2500, 0.3, 0.6, d); },
    womp: () => { tone("sawtooth", 220, 60, 0.5, 0.2); tone("sine", 140, 50, 0.6, 0.28, 0.05); },
    ding: () => { tone("sine", 880, 880, 0.25, 0.2); tone("sine", 1320, 1320, 0.35, 0.16, 0.12); },
    fanfare: () => { [523, 659, 784, 1047].forEach((f, i) => tone("triangle", f, f, 0.32, 0.18, i * 0.13)); tone("triangle", 1047, 1047, 0.8, 0.2, 0.55); },
  };

  // ---------------------------------------------------------------- Figuren
  const avatars = new Map();
  function avatarFor(p, color) {
    let a = avatars.get(p.id);
    if (!a) {
      a = makeAvatar(scene, backTex);
      const plate = document.createElement("div"); plate.className = "pc3d"; plateLayer.appendChild(plate);
      Object.assign(a, { id: p.id, plate, plateKey: "", turn: false });
      if (WINTER) addSantaHat(a.head).scale.setScalar(1.5);
      avatars.set(p.id, a);
    }
    styleAvatar(a, { name: p.name, color, photo: api.photo(p.name), nat: p.nat ?? null });
    a.g.userData.pick = { kind: "avatar", id: p.id };
    a.name = p.name;
    return a;
  }
  const emote = (id, kind, d = 0.6) => emoteFig(avatars.get(id), kind, d, clock);

  // ---------------------------------------------------------------- Nachziehstapel & Ablage
  const sideMat = new THREE.MeshStandardMaterial({ color: "#e9e2d4" });
  const deckBox = new THREE.Mesh(new THREE.BoxGeometry(W * PILE_SC, 1, H * PILE_SC), [sideMat, sideMat, new THREE.MeshStandardMaterial({ map: backTex, toneMapped: false }), sideMat, sideMat, sideMat]);
  deckBox.castShadow = true; deckBox.receiveShadow = true; scene.add(deckBox);
  const pileBody = new THREE.Mesh(new THREE.BoxGeometry(W * PILE_SC * 1.04, 1, H * PILE_SC * 1.04), new THREE.MeshStandardMaterial({ color: "#efe6d6", roughness: 0.8 }));
  pileBody.castShadow = true; pileBody.receiveShadow = true; scene.add(pileBody);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const deckHit = new THREE.Mesh(new THREE.PlaneGeometry(W * PILE_SC * 1.3, H * PILE_SC * 1.3), hitMat);
  deckHit.rotation.x = -PI / 2; deckHit.position.copy(DECK).setY(0.3); deckHit.userData.pick = { kind: "deck" }; scene.add(deckHit);
  const pileHit = new THREE.Mesh(new THREE.PlaneGeometry(W * PILE_SC * 1.3, H * PILE_SC * 1.3), hitMat);
  pileHit.rotation.x = -PI / 2; pileHit.position.copy(PILE).setY(0.3); pileHit.userData.pick = { kind: "pile" }; scene.add(pileHit);
  const ringGeo = new THREE.RingGeometry(0.78, 0.9, 48);
  const deckRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: "#7fd1c7", transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
  const pileRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: "#7fd1c7", transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
  for (const [r, at] of [[deckRing, DECK], [pileRing, PILE]]) { r.rotation.x = -PI / 2; r.position.copy(at).setY(0.008); r.renderOrder = 2; scene.add(r); }
  const labels = {};
  function tableLabel(name, text, at) {
    const old = labels[name];
    if (old?.userData.text === text) return;
    if (old) { scene.remove(old); old.material.map.dispose(); old.material.dispose(); labels[name] = null; }
    if (!text) return;
    const cv = document.createElement("canvas"); cv.width = 512; cv.height = 150;
    const g = cv.getContext("2d");
    g.fillStyle = "rgba(20,8,22,.78)"; roundRect(g, 8, 8, 496, 134, 60); g.fill();
    g.fillStyle = "#fbf7ef"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "800 58px 'Exo 2', system-ui, sans-serif"; g.fillText(text, 256, 78, 470);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, toneMapped: false }));
    sp.scale.set(1.15, 0.34, 1); sp.renderOrder = 10; sp.position.copy(at); sp.userData.text = text;
    scene.add(sp); labels[name] = sp;
  }

  // ---------------------------------------------------------------- Sitzordnung
  let insetBottom = 80, sideInset = 0, viewW = 1, viewH = 1, topPad = 56, camOffY = 0, fitKey = "";
  const isPortrait = () => viewW / viewH < 0.8;
  const compact = () => viewW > viewH * 1.2 && viewH < 560;
  const avScale = () => (isPortrait() ? 1.16 : 1.32) * room.K;
  // ich vorne, die anderen links, hinten (bis zu drei nebeneinander) und rechts – im Uhrzeigersinn
  const SIDES = { 1: ["B"], 2: ["L", "R"], 3: ["L", "B", "R"], 4: ["L", "B1", "B2", "R"], 5: ["L", "B1", "B2", "B3", "R"] };
  const CENTER_RECT = [-1.25, -1.35, 1.25, 0.1];
  function seatLayout(S, v) {
    const n = S.players.length, m = Math.max(0, S.players.findIndex((p) => p.id === v.pid));
    const codes = SIDES[Math.min(5, n - 1)] ?? [];
    const backN = codes.filter((c) => c[0] === "B").length;
    const K = room.K, port = isPortrait();
    const inset = (sc) => HT - EDGE - (GD * sc) / 2;
    const geo = (code) => {
      if (code === "F") return { out: [0, 1], c: [0, inset(MY_SC)], av: null, sc: MY_SC };
      if (code === "L") return { out: [-1, 0], c: [-inset(OTHER_SC), 0], av: port ? [-(HT + 0.15), -(HT + 0.55)] : [-(HT + 2.5 * K), -0.9], sc: OTHER_SC };
      if (code === "R") return { out: [1, 0], c: [inset(OTHER_SC), 0], av: port ? [HT + 0.15, -(HT + 0.55)] : [HT + 2.5 * K, -0.9], sc: OTHER_SC };
      const idx = code === "B" ? 0 : Number(code[1]) - 1;
      const step = GW * OTHER_SC + 0.35;
      const x = (idx - (backN - 1) / 2) * step;
      return { out: [0, -1], c: [x, -inset(OTHER_SC)], av: [x, -(HT + (port ? 2.4 : 2.5) * K)], sc: OTHER_SC };
    };
    const map = new Map();
    S.players.forEach((p, i) => {
      const k = (i - m + n) % n;
      const g = geo(k === 0 ? "F" : codes[k - 1] ?? "B");
      const a = Math.atan2(g.out[1], g.out[0]);
      const center = new THREE.Vector3(g.c[0], 0, g.c[1]);
      const av = g.av ? new THREE.Vector3(g.av[0], 0, g.av[1]) : null;
      map.set(p.id, {
        k, a, theta: PI / 2 - a, center, sc: g.sc,
        tan: new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)), out: new THREE.Vector3(g.out[0], 0, g.out[1]),
        av, yaw: av ? Math.atan2(0 - av.x, HT - av.z) : 0,
      });
    });
    // Raster dürfen sich nie überschneiden – notfalls werden die der anderen kleiner
    const rect = (st) => { const hw = (GW / 2 + 0.12) * st.sc, hd = (GD / 2 + 0.12) * st.sc, alongX = Math.abs(st.tan.x) > 0.5; return [st.center.x - (alongX ? hw : hd), st.center.z - (alongX ? hd : hw), st.center.x + (alongX ? hw : hd), st.center.z + (alongX ? hd : hw)]; };
    const hitR = (A, B, g = 0.2) => A[0] < B[2] + g && A[2] + g > B[0] && A[1] < B[3] + g && A[3] + g > B[1];
    const list = [...map.values()];
    for (let it = 0; it < 14; it++) {
      const rs = list.map(rect);
      if (!rs.some((r, i) => hitR(r, CENTER_RECT) || rs.some((q, j) => j > i && hitR(r, q)))) break;
      for (const st of list) if (st.k !== 0) { st.sc = Math.max(0.45, st.sc * 0.94); if (st.out.z < -0.5) st.center.z = -inset(st.sc); else if (st.out.x) st.center.x = Math.sign(st.out.x) * inset(st.sc); }
      // hinten nebeneinander: Abstand mitschrumpfen
      const backs = list.filter((st) => st.out.z < -0.5).sort((a, b) => a.center.x - b.center.x);
      if (backs.length > 1) { const step = GW * backs[0].sc + 0.35; backs.forEach((st, i) => { st.center.x = (i - (backs.length - 1) / 2) * step; if (st.av) st.av.x = st.center.x; }); }
    }
    return map;
  }
  // Platz i (Reihe = i / 4, Spalte = i % 4): Spalte 0 links aus Sicht des Spielers, Reihe 2 am nächsten bei ihm
  const slotPos = (st, i) => {
    const r = Math.floor(i / 4), c = i % 4;
    return st.center.clone().addScaledVector(st.tan, -(c - 1.5) * CS * st.sc).addScaledVector(st.out, (r - 1) * RS * st.sc);
  };

  // ---------------------------------------------------------------- Kamera
  const fitPts = [];
  function basePol(botPad) { const r = ((viewH - topPad - botPad) / Math.max(1, viewW)) * 0.9; return Math.acos(Math.max(viewW > viewH ? 0.68 : 0.7, Math.min(0.9, r))); }
  function fitCamera() {
    camera.clearViewOffset(); camera.aspect = viewW / viewH; camera.updateProjectionMatrix();
    const botPad = Math.max(compact() ? 50 : 70, insetBottom + 6);
    // Handy quer: wenig Höhe → tiefer sitzen und nur Karten + Köpfe einpassen (Tischecken und Schilder dürfen raus)
    const pol = compact() ? Math.acos(0.56) : basePol(botPad);
    fitPts.length = 0;
    if (compact() && last.seats) {
      for (const st of last.seats.values()) for (const i of [0, 3, 8, 11]) for (const a of [-1, 1]) for (const b of [-1, 1]) fitPts.push(slotPos(st, i).addScaledVector(st.tan, (a * W * st.sc) / 2).addScaledVector(st.out, (b * H * st.sc) / 2));
      fitPts.push(DECK.clone(), PILE.clone(), HELD_ME.clone().add(new THREE.Vector3(0.6, 0, 0.8)));
      for (const a of avatars.values()) { if (!a.g.visible) continue; a.g.updateMatrixWorld(true); for (const q of [[0, 3.3, 0], [-1.3, 1.4, 0], [1.3, 1.4, 0]]) fitPts.push(new THREE.Vector3(q[0], q[1], q[2]).applyMatrix4(a.g.matrixWorld)); }
    } else {
      fitPts.push(...room.corners);
      const L = [[-2, 0, 0], [2, 0, 0], [-1.5, 3.9, 0], [1.5, 3.9, 0], [0, 5.3, 0], [-2.2, 1.7, 0.5], [2.2, 1.7, 0.5]];
      for (const a of avatars.values()) { if (!a.g.visible) continue; a.g.updateMatrixWorld(true); for (const q of L) fitPts.push(new THREE.Vector3(q[0], q[1], q[2]).applyMatrix4(a.g.matrixWorld)); }
    }
    const ay = Math.max(0.25, 1 - (topPad + botPad) / viewH) * 0.97, v = new THREE.Vector3();
    const look = compact() ? 1.6 : 0.9;
    const place = (d) => { camera.position.set(0, d * Math.cos(pol), d * Math.sin(pol) + look); camera.lookAt(0, 0, look); camera.updateMatrixWorld(); };
    const bounds = () => { let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const c of fitPts) { v.copy(c).project(camera); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); } return { x0, x1, y0, y1 }; };
    let lo = 4, hi = 140;
    for (let i = 0; i < 22; i++) {
      const d = (lo + hi) / 2; place(d);
      const b = bounds();
      if (b.x1 - b.x0 <= 1.92 && b.y1 - b.y0 <= 2 * ay && Math.max(Math.abs(b.x0), Math.abs(b.x1)) <= 0.97) hi = d; else lo = d;
    }
    place(hi);
    const b = bounds();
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
  const qYaw = (t) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), t);
  const qX = (t) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), t);
  const qY = (t) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), t);
  const qZ = (t) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), t);
  const qFlat = (theta, faceUp = true, roll = 0) => { const q = qYaw(theta).multiply(qX(-PI / 2)); if (!faceUp) q.multiply(qY(PI)); return q.multiply(qZ(roll)); };
  // Karte steht schräg in der Luft und zeigt zur Kamera
  const qFacing = (pos, tilt = 0) => { const m = new THREE.Matrix4().lookAt(camera.position, pos, new THREE.Vector3(0, 1, 0)); return new THREE.Quaternion().setFromRotationMatrix(m).multiply(qX(tilt)); };

  // ---------------------------------------------------------------- Zustand → Szene
  const vis = new Map();
  const last = { S: null, v: null, lastN: null, reveal: null };
  let pickables = [];
  let revealUntil = 0;

  function specOfState(S, v, seats) {
    const out = new Map();
    const t = S.turn;
    for (const p of S.players) {
      const st = seats.get(p.id); if (!st || p.gone) continue;
      const mine = p.id === v.pid;
      p.grid.forEach((c, i) => {
        if (!c) return;
        const up = c.v !== undefined;
        const tap = mine && v.tap.slots.has(i);
        out.set(`c:${c.id}`, {
          v: c.v, where: "grid", owner: p.id, idx: i, up,
          pos: slotPos(st, i).setY(0.014), quat: qFlat(st.theta, up, (hash(c.id) - 0.5) * 0.05), scale: st.sc,
          pick: mine ? { kind: "slot", idx: i } : null, glow: tap ? (v.tap.hot ? "hot" : "hint") : null,
        });
      });
    }
    // Ablage: die obersten Karten, leicht verdreht
    const top = S.discard;
    const bodyH = Math.max(0, S.discardCount - top.length) * CARD_T;
    top.forEach((c, j) => {
      const r = hash(c.id);
      out.set(`c:${c.id}`, { v: c.v, where: "pile", up: true, pos: PILE.clone().add(new THREE.Vector3((r - 0.5) * 0.14, bodyH + 0.014 + j * 0.012, (hash(c.id + 7) - 0.5) * 0.12)), quat: qFlat(0, true, (r - 0.5) * 0.5), scale: PILE_SC,
        pick: j === top.length - 1 ? { kind: "pile" } : null, glow: j === top.length - 1 && v.tap.pile ? "hint" : null });
    });
    // gezogene Karte: bei mir vorne rechts, bei den anderen über ihrem Raster (für alle sichtbar)
    if (t?.drawn) {
      const mine = t.pid === v.pid, st = seats.get(t.pid);
      let pos, quat, scale;
      if (mine) { pos = HELD_ME.clone().setY(0.55 + Math.sin(clock * 2) * 0); quat = qFacing(pos, -0.55); scale = 1.3; }
      else if (st) { pos = st.center.clone().setY(1.55); quat = qFacing(pos, -0.2); scale = 1.05; }
      if (pos) out.set(`c:${t.drawn.id}`, { v: t.drawn.v, where: "held", up: true, owner: t.pid, pos, quat, scale, pick: mine ? { kind: "held" } : null, glow: mine ? "sel" : null });
    }
    return { out, bodyH };
  }

  function placeVis(cv, spec) {
    if (cv.obj.parent !== scene) scene.attach(cv.obj);
    cv.where = spec.where; cv.owner = spec.owner ?? null; cv.idx = spec.idx;
    cv.obj.userData.pick = spec.pick ?? null;
    cv.glow.visible = !!spec.glow;
    cv.glow.material = spec.glow === "sel" ? glowMat : spec.glow === "hot" ? hotMat : hintMat;
    cv.glow.position.z = spec.up === false ? 0.006 : -0.006; // liegt die Karte verdeckt, ist „hinten“ oben

    cv.dim = !!spec.dim;
  }

  // Figuren, Namensschilder, Punktestand
  function placeFigures(S, v, seats, instant) {
    const seen = new Set(), avs = avScale();
    const res = S.result && (S.phase === "scoring" || S.phase === "over") ? S.result : null;
    const nextId = nextAfter(S, S.current);
    S.players.forEach((p, i) => {
      if (p.id === v.pid) return;
      const st = seats.get(p.id); if (!st?.av) return;
      seen.add(p.id);
      const av = avatarFor(p, v.color(p.id));
      av.g.position.copy(st.av);
      av.g.rotation.set(-0.42, st.yaw, 0);
      av.g.scale.setScalar(avs);
      av.g.visible = true;
      setFan(av, 0);
      av.jm.transparent = !!p.gone; av.jm.opacity = p.gone ? 0.35 : 1;
      const row = res?.rows.find((r) => r.pid === p.id);
      const holding = S.turn?.pid === p.id && S.turn.drawn;
      let status;
      if (p.gone) status = "nicht mehr dabei";
      else if (S.phase === "setup") status = p.ready ? "bereit ✓" : !p.nat ? "wählt ein Land …" : `deckt auf ${p.flips}/2`;
      else if (row) status = `Runde ${row.score > 0 ? "+" : ""}${fmtV(row.score)}${row.doubled ? " (×2)" : ""}`;
      else if (S.ender === p.id) status = "hat alles offen 📣";
      else if (holding) status = `hält eine ${fmtV(S.turn.drawn.v)}`;
      else status = `offen: ${fmtV(p.shown)}${S.ender && S.finalTodo?.includes(p.id) ? " · letzter Zug" : ""}`;
      const turn = S.phase === "playing" && S.current === p.id, next = S.phase === "playing" && nextId === p.id && !turn;
      const win = S.phase === "over" && res?.gameWinners?.includes(p.id);
      const key = `${p.name}|${status}|${p.total}|${turn}|${next}|${win}|${p.online}|${i}|${v.color(p.id)}|${p.nat}`;
      if (av.plateKey !== key) {
        av.plate.className = `pc3d ${turn ? "on" : ""} ${next ? "nx" : ""} ${win ? "win" : ""} ${p.gone ? "gone" : ""} ${!p.online && !p.gone ? "off" : ""}`;
        av.plate.style.setProperty("--c", v.color(p.id));
        av.plate.dataset.next = "↻ NÄCHSTER";
        av.plate.innerHTML = `<span class="dot">${i + 1}</span><span class="nm">${p.nat ? `<i class="flag">${NAT_FLAG[p.nat]}</i>` : ""}${esc(p.name)}<small>${esc(status)}${!p.online && !p.gone ? " · offline" : ""}</small></span><span class="kk" title="Gesamtpunkte">${win ? "🏆 " : ""}${fmtV(p.total)}</span>`;
        av.plateKey = key; av.plateW = 0;
      }
      av.turn = turn;
    });
    for (const [id, a] of avatars) if (!seen.has(id)) { scene.remove(a.g); a.plate.remove(); avatars.delete(id); }
    activeAt = S.current === v.pid ? new THREE.Vector3(0, 0, HT + 2) : avatars.get(S.current)?.g.position ?? null;
  }
  let activeAt = null;

  // Punkte nach der Runde: Schild über jedem Raster (auch über meinem)
  const scoreTags = new Map();
  function placeScoreTags(S, seats) {
    const res = S.result && (S.phase === "scoring" || S.phase === "over") ? S.result : null;
    const seen = new Set();
    if (res) for (const r of res.rows) {
      const st = seats.get(r.pid); if (!st) continue;
      seen.add(r.pid);
      let el = scoreTags.get(r.pid);
      if (!el) { el = document.createElement("div"); el.className = "zk-score"; plateLayer.appendChild(el); scoreTags.set(r.pid, el); }
      const win = res.winners.includes(r.pid);
      el.className = `zk-score ${win ? "best" : ""} ${r.doubled ? "dbl" : ""}`;
      el.innerHTML = `<b>${r.score > 0 ? "+" : ""}${fmtV(r.score)}</b>${r.doubled ? `<small>${fmtV(r.raw)} × 2</small>` : win ? `<small>beste Runde</small>` : ""}`;
      el.userData = { at: st.center.clone().setY(0.6) };
    }
    for (const [id, el] of scoreTags) if (!seen.has(id)) { el.remove(); scoreTags.delete(id); }
  }

  // Farbige Unterlage unter jedem Raster – man sieht sofort, welche Karten wem gehören
  const matGeo = (() => { const w = GW + 0.42, h = GD + 0.42, r = 0.28, x = -w / 2, y = -h / 2, sh = new THREE.Shape();
    sh.moveTo(x + r, y); sh.lineTo(x + w - r, y); sh.quadraticCurveTo(x + w, y, x + w, y + r); sh.lineTo(x + w, y + h - r); sh.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    sh.lineTo(x + r, y + h); sh.quadraticCurveTo(x, y + h, x, y + h - r); sh.lineTo(x, y + r); sh.quadraticCurveTo(x, y, x + r, y); return new THREE.ShapeGeometry(sh, 6); })();
  const mats = new Map();
  function placeMats(S, v, seats) {
    const seen = new Set();
    for (const p of S.players) {
      const st = seats.get(p.id); if (!st || p.gone) continue; seen.add(p.id);
      let m = mats.get(p.id);
      if (!m) { m = new THREE.Mesh(matGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false })); m.renderOrder = 1; scene.add(m); mats.set(p.id, m); }
      m.material.color.set(v.color(p.id));
      m.position.copy(st.center).setY(0.004);
      m.quaternion.copy(qFlat(st.theta, true));
      m.scale.setScalar(st.sc);
      m.userData.turn = S.phase === "playing" && S.current === p.id;
      m.userData.ender = S.ender === p.id;
    }
    for (const [id, m] of mats) if (!seen.has(id)) { scene.remove(m); mats.delete(id); }
  }

  function gridWorld(seats, pid, idx) { const st = seats.get(pid); return st ? slotPos(st, idx).setY(0.2) : PILE.clone(); }

  function layout(S, v, instant = false) {
    const prevN = last.lastN;
    const ev = S.last && S.last.n !== prevN && prevN != null ? S.last : null;
    const fresh = !last.S;
    last.lastN = S.last?.n ?? last.lastN;
    const seats = seatLayout(S, v);
    last.seats = seats;
    placeFigures(S, v, seats, instant);
    placeMats(S, v, seats);
    const fk = `${viewW}x${viewH}|${Math.round(insetBottom)}|${Math.round(topPad)}|${Math.round(sideInset)}|${[...avatars.values()].length}|${[...seats.values()].map((x) => x.k + ":" + x.center.x.toFixed(2) + x.center.z.toFixed(2)).join(",")}`;
    if (fk !== fitKey) { fitKey = fk; fitCamera(); }
    const { out, bodyH } = specOfState(S, v, seats);
    const anim = !instant && !fresh;

    // Spalte abgeräumt: die Karten leuchten kurz auf und fliegen gemeinsam auf die Ablage
    const colIds = new Map();
    if (anim && ev?.cols?.length) ev.cols.forEach((c, k) => c.ids.forEach((id, j) => colIds.set(`c:${id}`, 0.55 + k * 0.25 + j * 0.08)));
    // Aufdecken am Rundenende: Spieler für Spieler
    const revealDelay = new Map();
    if (anim && ev?.kind === "reveal") {
      let k = 0;
      const order = [...S.players].sort((a, b) => (seats.get(a.id)?.k ?? 0) - (seats.get(b.id)?.k ?? 0));
      for (const p of order) { const idxs = ev.revealed?.[p.id] ?? []; idxs.forEach((i, j) => { const c = p.grid[i]; if (c) revealDelay.set(`c:${c.id}`, k * 0.5 + j * 0.09); }); if (idxs.length) k++; }
      revealUntil = performance.now() + (k * 0.5 + 0.9) * 1000 + 900;
      // beim Aufdecken voll gewordene Spalten: erst zeigen, dann abräumen
      let q = 0;
      for (const r of S.result?.rows ?? []) for (const c of r.cols ?? []) { c.ids.forEach((id, j) => colIds.set(`c:${id}`, k * 0.5 + 0.9 + q * 0.3 + j * 0.08)); q++; }
      if (q) revealUntil += q * 300 + 700;
    }

    // Verschwindende Karten (Ablage wird tiefer, neu gemischt, neue Runde)
    for (const [key, cv] of vis) {
      if (out.has(key)) continue;
      vis.delete(key);
      if (anim && cv.where === "grid") tween(cv.obj, { pos: DECK.clone().setY(0.3), scale: 0.6 }, { dur: 0.5, delay: Math.random() * 0.3, arc: 0.8, done: () => cv.dispose() });
      else if (anim && cv.where === "pile") tween(cv.obj, { scale: cv.obj.scale.x }, { dur: 0.3, done: () => cv.dispose() });
      else cv.dispose();
    }

    let stagger = 0;
    for (const [key, spec] of out) {
      let cv = vis.get(key);
      const toScale = spec.scale ?? 1;
      if (!cv) {
        cv = new CardVis(key, spec.v);
        cv.up = spec.up;
        vis.set(key, cv);
        placeVis(cv, spec);
        scene.add(cv.obj);
        let from = null;
        if (anim) {
          if (spec.where === "grid" && ev?.kind === "deal") from = { p: DECK.clone().setY(S.deckCount * CARD_T + 0.1), q: qFlat(0, false), s: PILE_SC, d: (spec.idx ?? 0) * 0.035 + (seats.get(spec.owner)?.k ?? 0) * 0.12 };
          else if (spec.where === "held" && ev?.kind === "draw") from = { p: DECK.clone().setY(S.deckCount * CARD_T + 0.05), q: qFlat(0, false), s: PILE_SC, d: 0 };
          else if (spec.where === "pile" && ev?.kind === "deal") from = { p: DECK.clone().setY(0.3), q: qFlat(0, false), s: PILE_SC, d: 0.9 };
        }
        if (from) {
          cv.obj.position.copy(from.p); cv.obj.quaternion.copy(from.q); cv.obj.scale.setScalar(from.s);
          tween(cv.obj, { pos: spec.pos, quat: spec.quat, scale: toScale }, { dur: 0.55, delay: from.d, arc: 0.7, onStart: () => sfx.flick() });
        } else {
          cv.obj.position.copy(spec.pos); cv.obj.quaternion.copy(spec.quat); cv.obj.scale.setScalar(toScale);
          if (anim && spec.where !== "pile") { cv.obj.scale.setScalar(0.01); tween(cv.obj, { scale: toScale }, { dur: 0.25 }); }
        }
        continue;
      }
      const was = cv.where, wasUp = cv.up;
      cv.up = spec.up;
      const flipNow = was === "grid" && spec.where === "grid" && !wasUp && spec.up;
      placeVis(cv, spec);
      if (instant) { cv.setValue(spec.v); tweens.delete(cv.obj); cv.obj.position.copy(spec.pos); cv.obj.quaternion.copy(spec.quat); cv.obj.scale.setScalar(toScale); continue; }
      const moved = cv.obj.position.distanceToSquared(spec.pos) > 1e-6 || Math.abs(cv.obj.quaternion.angleTo(spec.quat)) > 1e-3 || Math.abs(cv.obj.scale.x - toScale) > 1e-3;
      if (!moved && !tweens.has(cv.obj)) { cv.setValue(spec.v); continue; }
      if (flipNow) {
        const d = revealDelay.get(key) ?? 0;
        tween(cv.obj, { pos: spec.pos, quat: spec.quat, scale: toScale }, { dur: 0.5, delay: d, arc: 0.55, onStart: () => { cv.setValue(spec.v); sfx.flip(); } });
        continue;
      }
      cv.setValue(spec.v);
      if (colIds.has(key)) {
        // erst hochheben und leuchten, dann auf die Ablage
        const d = colIds.get(key), up = cv.obj.position.clone().setY(0.9);
        const q = wasUp ? cv.obj.quaternion.clone() : cv.obj.quaternion.clone().multiply(qY(PI));
        cv.glow.visible = false;
        tween(cv.obj, { pos: up, quat: q }, { dur: 0.35, delay: Math.max(0.05, d - 0.45), onStart: () => { cv.glow.visible = true; cv.glow.material = glowMat; if (!wasUp) sfx.flip(); } });
        setTimeout(() => tween(cv.obj, { pos: spec.pos, quat: spec.quat, scale: toScale }, { dur: 0.6, arc: 1.2, done: () => { cv.glow.visible = !!spec.glow; } }), d * 1000);
        continue;
      }
      const toPile = spec.where === "pile" && was !== "pile";
      const cross = was !== spec.where;
      tween(cv.obj, { pos: spec.pos, quat: spec.quat, scale: toScale }, {
        dur: toPile ? 0.55 : cross ? 0.55 : 0.25, delay: toPile && ev?.kind === "swap" ? 0.25 : cross ? stagger++ * 0.05 : 0,
        arc: toPile ? 0.9 : cross ? 0.7 : 0, onStart: toPile || cross ? () => sfx.flick() : null,
      });
    }

    // Stapel
    deckBox.visible = S.deckCount > 0;
    const dh = Math.max(0.001, S.deckCount * CARD_T);
    deckBox.scale.y = dh; deckBox.position.copy(DECK).setY(dh / 2);
    pileBody.visible = bodyH > 0;
    pileBody.scale.y = Math.max(0.001, bodyH); pileBody.position.copy(PILE).setY(bodyH / 2);
    deckHit.position.y = dh + 0.02;
    tableLabel("deck", S.deckCount ? `${S.deckCount}` : "", DECK.clone().add(new THREE.Vector3(0, 0.45, -0.95)));
    deckRing.material.opacity = v.tap.deck ? 0.8 : 0;
    pileRing.material.opacity = v.tap.pile ? 0.8 : 0;
    placeScoreTags(S, seats);

    // Ereignisse: Figuren reagieren, Effekte
    if (anim && ev) {
      const by = ev.by;
      if (ev.kind === "swap" || ev.kind === "discard" || ev.kind === "take" || ev.kind === "draw") { if (by !== v.pid) emote(by, "play", 0.6); }
      if (ev.cols?.length) {
        setTimeout(() => {
          sfx.clash();
          for (const c of ev.cols) { const mid = gridWorld(seats, by, c.col + 4); burst(mid.setY(0.9), { n: 90, colors: ["#f3d08a", "#ffffff", "#7fd1c7", "#ffb347"], up: 3.5, gravity: -6, life: 1.3, size: 0.12 }); }
          if (by === v.pid) shake = 0.2; else { emote(by, "cheer", 1.3); for (const [id] of avatars) if (id !== by && Math.random() < 0.5) setTimeout(() => emote(id, "ouch", 1), 300); }
        }, 350);
      }
      if (S.ender && S.ender !== last.ender) { sfx.ding(); if (S.ender !== v.pid) emote(S.ender, "cheer", 1.4); burst((seats.get(S.ender)?.center ?? new THREE.Vector3()).clone().setY(1.2), { n: 70, colors: ["#f3d08a", "#ffffff"], up: 3, gravity: -5, life: 1.1, size: 0.1 }); }
      if (ev.kind === "reveal" && S.result) {
        const wait = Math.max(0, revealUntil - performance.now() - 700);
        setTimeout(() => {
          const res = S.result;
          for (const r of res.rows) {
            if (r.doubled) { sfx.womp(); if (r.pid !== v.pid) emote(r.pid, "ouch", 1.6); else shake = 0.25; for (const [id] of avatars) if (id !== r.pid && Math.random() < 0.7) setTimeout(() => emote(id, "laugh", 1.3), 250 + Math.random() * 400); }
            if (res.winners.includes(r.pid) && r.pid !== v.pid) emote(r.pid, "cheer", 1.2);
          }
          if (res.over) {
            sfx.fanfare();
            for (const id of res.gameWinners) {
              const at = id === v.pid ? camera.position.clone().add(new THREE.Vector3(0, -1.5, -3)) : (avatars.get(id)?.g.position.clone().setY(2.6) ?? new THREE.Vector3(0, 2, 0));
              for (let i = 0; i < 3; i++) burst(at, { n: 110, colors: ["#f2c14e", "#7fd1c7", "#f28c6b", "#b59cf5", "#ffffff"], up: 4.5, gravity: -6, life: 1.8, size: 0.12, delay: i * 0.45 });
              if (id !== v.pid) emote(id, "cheer", 2.5);
            }
          }
        }, wait);
      }
    }
    last.ender = S.ender;

    pickables = [...vis.values()].filter((c) => c.obj.userData.pick).map((c) => c.obj);
    pickables.push(deckHit, pileHit);
    if (api.snowOn?.()) for (const a of avatars.values()) if (a.g.visible) pickables.push(a.g);
  }

  // Schneebälle zwischen Spielern (wie bei Shithead)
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
      if (b.toId === b.me) { shake = 0.3; b.onHitMe?.(); } else emote(b.toId, "soak", 1.2);
    }
  }

  // ---------------------------------------------------------------- Eingabe: antippen
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let press = null;
  function hit(ev) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    for (const h of ray.intersectObjects(pickables, true)) {
      let o = h.object;
      while (o && !o.userData.pick) o = o.parent;
      if (o?.userData.pick) return { obj: o, pick: o.userData.pick };
    }
    return null;
  }
  const el = renderer.domElement;
  el.addEventListener("pointerdown", (ev) => { ac(); press = { x: ev.clientX, y: ev.clientY, h: hit(ev) }; });
  el.addEventListener("pointerup", (ev) => {
    const p = press; press = null;
    if (!p?.h || Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > 14) return;
    api.onPick(p.h.pick);
  });
  el.addEventListener("pointercancel", () => { press = null; });

  // ---------------------------------------------------------------- Schleife
  let running = true, prevT = performance.now();
  const tmpV = new THREE.Vector3();
  const hud = { top: 48, rects: [] };
  const camBase = new THREE.Vector3();
  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - prevT) / 1000); prevT = now;
    clock += dt;
    stepTweens(); stepBursts(dt);
    const camPos = camera.position;
    for (const a of avatars.values()) if (a.g.visible) tickAvatar(a, dt, clock, { on: a.turn, active: a.turn ? null : activeAt, cam: camPos });
    // Namensschilder über den Köpfen – überdecken sich nie und rutschen nicht unter die Bedienelemente
    const done = hud.rects.slice();
    const figs = [...avatars.values()].filter((a) => a.g.visible).sort((p, q) => p.g.position.z - q.g.position.z);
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
    const showScores = performance.now() > revealUntil;
    for (const el of scoreTags.values()) {
      tmpV.copy(el.userData.at).project(camera);
      el.style.opacity = showScores ? "1" : "0";
      el.style.transform = `translate(${Math.round(clamp(((tmpV.x + 1) / 2) * viewW, 60, viewW - 60))}px, ${Math.round(((1 - tmpV.y) / 2) * viewH)}px) translate(-50%, -50%)`;
    }
    room.step(dt);
    stepBalls();
    for (const m of mats.values()) m.material.opacity = m.userData.turn ? 0.42 + 0.16 * Math.sin(clock * 5) : m.userData.ender ? 0.36 : 0.22;
    // meine gezogene Karte schwebt leicht
    const held = [...vis.values()].find((c) => c.where === "held" && c.owner === last.v?.pid);
    if (held && !tweens.has(held.obj)) held.obj.position.y = 0.55 + Math.sin(clock * 2.2) * 0.06;
    snowman?.step(dt);
    if (deckRing.material.opacity > 0) deckRing.material.opacity = 0.55 + Math.sin(clock * 5) * 0.25;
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
    setHud({ top, rects, pad }) {
      hud.top = top; hud.rects = rects;
      if (Math.abs(pad - topPad) > 3) { topPad = pad; fitKey = ""; if (last.S) layout(last.S, last.v, true); }
    },
    setSideInset(px) { if (Math.abs(px - sideInset) > 4) { sideInset = px; fitKey = ""; if (last.S) layout(last.S, last.v, true); } },
    setInsets(bottomPx) { if (Math.abs(bottomPx - insetBottom) > 2) { insetBottom = bottomPx; fitKey = ""; if (last.S) layout(last.S, last.v, true); } },
    setSound(on) { sound.on = on; },
    get revealing() { return performance.now() < revealUntil; },
    get busy() { return tweens.size > 0; },
    throwSnowball,
    emote(id, kind, d) { emote(id, kind, d); },
    anchorOf(id) {
      const a = avatars.get(id);
      if (!a || !a.g.visible) return null;
      const p = a.head.getWorldPosition(new THREE.Vector3()).project(camera);
      const x = ((p.x + 1) / 2) * viewW, y = ((1 - p.y) / 2) * viewH;
      const r = a.plate.getBoundingClientRect();
      return { x, y, top: r ? r.top : y - 60 };
    },
    throwSnow(id, onHitMe) {
      if (!snowman || !last.v) return false;
      const mine = id === last.v.pid, av = avatars.get(id);
      const target = mine ? () => camera.localToWorld(new THREE.Vector3(0, -0.2, -1.2)) : av ? () => av.head.getWorldPosition(new THREE.Vector3()) : null;
      if (!target) return false;
      snowman.throwAt(target, (at) => { burst(at, { n: 70, colors: ["#ffffff", "#e8f1ff", "#cfe0f5"], speed: 2.2, up: 1.6, life: 0.9, size: 0.12, gravity: -5 }); if (mine) { shake = 0.35; onHitMe?.(true); } else { emote(id, "soak", 1.3); onHitMe?.(false); } });
      return true;
    },
    // Bildschirmposition (für Tests): kind = slot (id = Platz) | deck | pile | held | avatar
    screenOf(kind, id) {
      let o = null;
      if (kind === "deck") o = deckHit; else if (kind === "pile") o = pileHit;
      else if (kind === "avatar") o = avatars.get(id)?.head;
      else o = pickables.find((x) => x.userData.pick?.kind === kind && (kind !== "slot" || x.userData.pick.idx === id));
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
  for (let k = 1; k <= n; k++) {
    const p = S.players[(i + k) % n];
    if (p.gone) continue;
    if (S.ender && !S.finalTodo?.includes(p.id)) continue;
    return p.id;
  }
  return null;
}
