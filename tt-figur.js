// Spielfiguren im Stil von TrickTrack (Spiel von Lukas' Bruder), übernommen und auf three.js 0.180 angepasst.
// Gezeichnetes Gesicht mit Blinzeln, Frisur, T-Shirt in Spielerfarbe mit dem Profilfoto als Aufdruck,
// Kartenfächer in der linken Hand, Blick zum Spieler am Zug und kleine Gefühlsausbrüche (emote).
import * as THREE from "./three.module.min.js";

const PI = Math.PI;
export function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function strHash(s) { let h = 2166136261; for (const ch of String(s).toLowerCase()) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
// TrickTrack lief mit three r128 ohne Farbmanagement: Hex-Farben galten dort als linear. So sieht es wieder gleich aus.
export const lin = (hex) => { const c = new THREE.Color(); const n = new THREE.Color(hex); return c.setRGB(n.r, n.g, n.b, THREE.LinearSRGBColorSpace); };
const tex = (canvas) => { const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; return t; };

const SKINT = ["#f2c9a5", "#e0a878", "#c68650", "#8d5a3b", "#f6d7bd", "#a86e48"];
const HAIRC = ["#2b1a12", "#5a3a22", "#b8863b", "#d8c07a", "#1a1a22", "#8a2f1c", "#9aa0b5"];

const AVG = {
  sph: new THREE.SphereGeometry(1, 24, 16), cyl: new THREE.CylinderGeometry(1, 1, 1, 16),
  hair: new THREE.SphereGeometry(1.07, 24, 12, 0, PI * 2, 0, PI * 0.52), tor: new THREE.TorusGeometry(0.44, 0.09, 8, 24),
};
// Gesichtsfläche vorn am Kopf, Bild wird plan aufprojiziert
const faceGeo = (() => { const a = 1.02, geo = new THREE.SphereGeometry(1.015, 24, 18, PI / 2 - a, 2 * a, PI / 2 - a, 2 * a), p = geo.attributes.position, uv = geo.attributes.uv, s = Math.sin(a) * 1.015;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (2 * s) + 0.5, p.getY(i) / (2 * s) + 0.5); return geo; })();
// Foto als runder Aufdruck vorn auf dem T-Shirt
const logoGeo = (() => { const a = 0.5, geo = new THREE.SphereGeometry(1.012, 20, 14, PI / 2 - a, 2 * a, PI / 2 - a, 2 * a), p = geo.attributes.position, uv = geo.attributes.uv, s = Math.sin(a) * 1.012;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (2 * s) + 0.5, p.getY(i) / (2 * s) + 0.5); geo.rotateX(-0.36); return geo; })();
const fanGeo = new THREE.PlaneGeometry(0.92, 1.29), fanRimGeo = new THREE.PlaneGeometry(1, 1.37);
const glowTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d"); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.35, "rgba(255,255,255,.45)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
const flatGeo = new THREE.PlaneGeometry(1, 1); flatGeo.rotateX(-PI / 2);

/* Fröhliche Gesichter. mode: false = offen, true = Blinzeln, 'l' = lachend, 'o' = erschrocken */
// Fußballfan-Schminke in den Landesfarben (auf beiden Wangen)
const CHEEK = { it: ["v", "#169b4b", "#ffffff", "#d62b2b"], at: ["h", "#d62b2b", "#ffffff", "#d62b2b"], de: ["h", "#1a1a1a", "#dd0000", "#ffce00"] };
function cheekFlags(g, nat) {
  const f = CHEEK[nat]; if (!f) return;
  for (const sx of [-1, 1]) {
    g.save(); g.translate(128 + sx * 64, 160); g.rotate(sx * 0.18); g.globalAlpha = 0.92;
    const w = 26, h = 17;
    for (let i = 0; i < 3; i++) { g.fillStyle = f[1 + i]; if (f[0] === "v") g.fillRect(-w / 2 + (i * w) / 3, -h / 2, w / 3 + 0.5, h); else g.fillRect(-w / 2, -h / 2 + (i * h) / 3, w, h / 3 + 0.5); }
    g.globalAlpha = 1; g.restore();
  }
}
export function drawFace(seed, mode, nat) {
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d"), r = mulberry(seed),
    eyeC = [["#7a4a22", "#3a2110"], ["#4a8ad0", "#1f4a86"], ["#4a9a62", "#22582f"], ["#5a4034", "#2a1a14"], ["#7a8ea6", "#3c4c62"]][(r() * 5) | 0], sm = r(), b = (r() - 0.5) * 5, frk = r() < 0.3, ink = "#2a1a12", lip = "#8a2a2a";
  g.lineCap = "round"; g.lineJoin = "round";
  for (const sx of [-1, 1]) { const cx = 128 + sx * 62, w = g.createRadialGradient(cx, 154, 2, cx, 154, 25); w.addColorStop(0, "rgba(255,92,92,.46)"); w.addColorStop(1, "rgba(255,92,92,0)"); g.fillStyle = w; g.fillRect(cx - 26, 128, 52, 52); }
  cheekFlags(g, nat);
  if (frk && !nat) { g.fillStyle = "rgba(140,78,40,.42)"; for (const sx of [-1, 1]) for (const [dx, dy] of [[54, 138], [63, 146], [48, 148]]) { g.beginPath(); g.arc(128 + sx * dx, dy, 2.2, 0, 7); g.fill(); } }
  for (const sx of [-1, 1]) {
    const x = 128 + sx * 40, y = 110; let by = y - 31;
    if (mode === true) { g.strokeStyle = ink; g.lineWidth = 5; g.beginPath(); g.arc(x, y - 3, 15, 0.13 * PI, 0.87 * PI); g.stroke(); g.lineWidth = 3; for (const d of [-1, 0, 1]) { g.beginPath(); g.moveTo(x + d * 9, y + 10 - Math.abs(d) * 3); g.lineTo(x + d * 12, y + 15 - Math.abs(d) * 3); g.stroke(); } }
    else if (mode === "l") { g.strokeStyle = ink; g.lineWidth = 6; g.beginPath(); g.arc(x, y + 10, 16, 1.14 * PI, 1.86 * PI); g.stroke(); by = y - 36; }
    else if (mode === "o") { g.strokeStyle = ink; g.lineWidth = 6; g.beginPath(); g.moveTo(x - sx * 13, y - 11); g.lineTo(x + sx * 9, y); g.lineTo(x - sx * 13, y + 11); g.stroke(); by = y - 33; }
    else {
      g.fillStyle = "#fff"; g.beginPath(); g.ellipse(x, y, 17, 19, 0, 0, 7); g.fill(); g.strokeStyle = "rgba(70,40,22,.3)"; g.lineWidth = 2; g.stroke();
      const ir = g.createRadialGradient(x - 2, y, 2, x, y + 2, 12); ir.addColorStop(0, eyeC[0]); ir.addColorStop(1, eyeC[1]); g.fillStyle = ir; g.beginPath(); g.arc(x, y + 2, 11.5, 0, 7); g.fill();
      g.fillStyle = "#0c0806"; g.beginPath(); g.arc(x, y + 2, 5.6, 0, 7); g.fill(); g.fillStyle = "#fff"; g.beginPath(); g.arc(x - 4.5, y - 3.5, 3.8, 0, 7); g.fill(); g.beginPath(); g.arc(x + 4.5, y + 6.5, 1.7, 0, 7); g.fill();
      g.strokeStyle = ink; g.lineWidth = 4; g.beginPath(); g.ellipse(x, y, 17, 19, 0, 1.1 * PI, 1.9 * PI); g.stroke();
      g.strokeStyle = "rgba(150,80,60,.4)"; g.lineWidth = 3; g.beginPath(); g.arc(x, y + 34, 22, 1.32 * PI, 1.68 * PI); g.stroke();
    }
    g.strokeStyle = "rgba(44,26,14,.9)"; g.lineWidth = 6; g.beginPath();
    if (mode === "o") { g.moveTo(x - sx * 16, by - 7); g.quadraticCurveTo(x, by - 3, x + sx * 16, by + 5); } else { g.moveTo(x - sx * 16, by + 2 + b * sx); g.quadraticCurveTo(x + sx * 2, by - 11, x + sx * 17, by + 3 - b * sx); }
    g.stroke();
  }
  g.strokeStyle = "rgba(130,66,44,.5)"; g.lineWidth = 4; g.beginPath(); g.arc(128, 133, 6.5, 0.12 * PI, 0.88 * PI); g.stroke();
  const open = (x0, x1, y, dip, deep) => {
    g.beginPath(); g.moveTo(x0, y); g.quadraticCurveTo(128, y + dip, x1, y); g.quadraticCurveTo(128, y + deep, x0, y); g.closePath(); g.fillStyle = "#5e1414"; g.fill();
    g.save(); g.clip(); g.fillStyle = "#e8727a"; g.beginPath(); g.ellipse(128, y + deep * 0.56, (x1 - x0) * 0.3, deep * 0.2, 0, 0, 7); g.fill(); g.fillStyle = "#fff"; g.beginPath(); g.moveTo(x0, y - 4); g.quadraticCurveTo(128, y + dip - 4, x1, y - 4); g.lineTo(x1, y + 9); g.quadraticCurveTo(128, y + dip + 11, x0, y + 9); g.closePath(); g.fill(); g.restore();
    g.beginPath(); g.moveTo(x0, y); g.quadraticCurveTo(128, y + dip, x1, y); g.quadraticCurveTo(128, y + deep, x0, y); g.closePath(); g.strokeStyle = lip; g.lineWidth = 5; g.stroke();
  };
  if (mode === "l") open(88, 168, 150, 8, 92);
  else if (mode === "o") { g.beginPath(); g.ellipse(128, 174, 12, 15, 0, 0, 7); g.fillStyle = "#5e1414"; g.fill(); g.strokeStyle = lip; g.lineWidth = 5; g.stroke(); }
  else if (sm < 0.45) open(97, 159, 154, 7, 62);
  else {
    const x0 = sm < 0.8 ? 92 : 98, x1 = sm < 0.8 ? 164 : 162, y0 = sm < 0.8 ? 152 : 156, y1 = sm < 0.8 ? 152 : 148;
    g.strokeStyle = lip; g.lineWidth = 6; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(128, sm < 0.8 ? 196 : 192, x1, y1); g.stroke();
    g.lineWidth = 3.5; g.strokeStyle = "rgba(138,42,42,.6)"; for (const [x, y, s] of [[x0, y0, -1], [x1, y1, 1]]) { g.beginPath(); g.arc(x + s * 2, y - 1, 6, (s < 0 ? 0.55 : 1.95) * PI, (s < 0 ? 1.05 : 2.45) * PI); g.stroke(); }
  }
  return c;
}

export function makeAvatar(scene, backTex) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const jm = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.05, envMapIntensity: 0.35 }), sm = new THREE.MeshStandardMaterial({ roughness: 0.6, envMapIntensity: 0.35 }),
    hm = new THREE.MeshStandardMaterial({ roughness: 0.85, envMapIntensity: 0.3 }), am = new THREE.MeshBasicMaterial();
  const mk = (geo, mat, sx, sy, sz, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); return m; };
  const torso = mk(AVG.sph, jm, 1.3, 1.4, 0.82, 0, 0.5, 0), collar = mk(AVG.tor, am, 1, 1, 1, 0, 1.76, 0); collar.rotation.x = PI / 2;
  const head = new THREE.Group(); head.position.y = 2.95;
  const fm = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }), face = mk(faceGeo, fm, 0.98, 1.06, 0.98, 0, 0, 0);
  const hair = mk(AVG.hair, hm, 0.98, 1.06, 0.98, 0, 0.02, 0), bun = mk(AVG.sph, hm, 0.34, 0.34, 0.34, 0, 1.05, -0.25), back = mk(AVG.sph, hm, 0.9, 1.1, 0.6, 0, -0.25, -0.5);
  head.add(mk(AVG.sph, sm, 0.98, 1.06, 0.98, 0, 0, 0), face, hair, bun, back);
  const arms = [-1, 1].map((s) => { const a = new THREE.Group(); a.position.set(s * 1.22, 1.3, 0.05); a.add(mk(AVG.sph, jm, 0.34, 0.78, 0.34, 0, -0.62, 0), mk(AVG.sph, sm, 0.27, 0.27, 0.27, 0, -1.38, 0)); a.rotation.set(-0.5, 0, s * 0.14); body.add(a); return a; });
  // Kartenfächer in der linken Hand: bleibt aufrecht, egal wie der Arm steht
  const fanMat = new THREE.MeshBasicMaterial({ map: backTex, side: THREE.DoubleSide, toneMapped: false }), fanRim = new THREE.MeshBasicMaterial({ color: 0xf1dfb8, side: THREE.DoubleSide });
  const fanRoot = new THREE.Group(), fan = new THREE.Group(), cards = []; fanRoot.position.set(0, -1.42, 0); fan.position.set(0.3, 0.05, 0.12); fan.rotation.x = -0.3; fanRoot.add(fan); arms[0].add(fanRoot);
  for (let i = 0; i < 8; i++) { const pv = new THREE.Group(), c = new THREE.Mesh(fanGeo, fanMat), rm = new THREE.Mesh(fanRimGeo, fanRim); c.position.y = 0.74; rm.position.set(0, 0.74, -0.006); pv.add(rm, c); pv.visible = false; fan.add(pv); cards.push(pv); }
  body.add(torso, collar, mk(AVG.cyl, sm, 0.3, 0.5, 0.3, 0, 1.95, 0), head);
  const propRoot = new THREE.Group(); propRoot.position.set(0, -1.42, 0.05); arms[1].add(propRoot); // bleibt aufrecht wie der Kartenfächer
  const ring = new THREE.Mesh(flatGeo, new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending })); ring.scale.setScalar(6.5); ring.position.y = -0.8; g.add(ring);
  body.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  scene.add(g);
  ring.raycast = () => {}; // der Lichtkreis am Boden soll keine Klicks schlucken
  return { g, body, torso, head, fm, hair, bun, back, collar, propRoot, natG: null, nat: null, armL: arms[0], armR: arms[1], fanRoot, fan, cards, fanN: 0, jm, sm, hm, am, ring, logo: null,
    look: { y: 0, p: 0.15, r: 0 }, tgt: { y: 0, p: 0.15, r: 0 }, nextLook: 0, em: null, ph: Math.random() * 6, blinkT: 2 + Math.random() * 3, blinkEnd: 0, key: "" };
}

export function setFan(a, n) {
  n = Math.min(8, n | 0); if (a.fanN === n) return; a.fanN = n;
  a.cards.forEach((c, i) => { c.visible = i < n; if (i < n) { c.rotation.z = ((n - 1) / 2 - i) * 0.24; c.position.z = i * 0.024; } });
}
function setFace(a, open, closed, laugh, ouch) {
  for (const t of [a.tex, a.texC, a.texL, a.texO]) t?.dispose();
  a.tex = tex(open); a.texC = tex(closed); a.texL = tex(laugh); a.texO = tex(ouch);
  a.fm.map = a.tex; a.fm.needsUpdate = true;
}
function shirtLogo(a, img) {
  if (a.logo) { a.torso.remove(a.logo); a.logo.material.map.dispose(); a.logo.material.dispose(); a.logo = null; }
  a.fan.position.x = img ? 0.05 : 0.3; // mit Aufdruck hält die Figur ihre Karten seitlich, damit er frei bleibt
  if (!img || !img.width) return;
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d"), s = Math.min(img.width, img.height);
  g.save(); g.beginPath(); g.arc(128, 128, 110, 0, 7); g.clip(); g.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 16, 16, 224, 224); g.restore();
  g.beginPath(); g.arc(128, 128, 113, 0, 7); g.strokeStyle = "#fff6e2"; g.lineWidth = 11; g.stroke(); g.beginPath(); g.arc(128, 128, 120, 0, 7); g.strokeStyle = "rgba(30,16,8,.55)"; g.lineWidth = 3; g.stroke();
  g.beginPath(); g.arc(128, 128, 107, 0, 7); g.strokeStyle = "rgba(30,16,8,.35)"; g.lineWidth = 2; g.stroke();
  const t = tex(c);
  const m = new THREE.Mesh(logoGeo, new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.34, roughness: 0.8, metalness: 0, envMapIntensity: 0.15, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  a.torso.add(m); a.logo = m;
}
// Aussehen aus dem Namen (immer gleich für denselben Namen), Farbe = Spielerfarbe, Foto auf dem T-Shirt
export function styleAvatar(a, { name, color, photo, nat = null }) {
  const c = lin(color);
  a.jm.color.copy(c).multiplyScalar(0.55); a.jm.emissive.copy(c).multiplyScalar(0.1); a.am.color.copy(c); a.ring.material.color.copy(c);
  const key = `${name}|${color}|${photo ?? ""}|${nat ?? ""}`; if (a.key === key) return; a.key = key;
  const seed = strHash(name), r = mulberry(seed), skin = new THREE.Color(SKINT[(r() * SKINT.length) | 0]), style = (r() * 4) | 0;
  const hair = new THREE.Color(NAT_HAIR[nat] ?? HAIRC[(r() * HAIRC.length) | 0]);
  a.sm.color.copy(skin); a.sm.emissive.copy(skin).multiplyScalar(0.2); a.hm.color.copy(hair); a.hm.emissive.copy(hair).multiplyScalar(0.15);
  a.hair.visible = style !== 2; a.bun.visible = style === 3; a.back.visible = style === 1; a.hair.rotation.x = -0.5;
  setFace(a, drawFace(seed, false, nat), drawFace(seed, true, nat), drawFace(seed, "l", nat), drawFace(seed, "o", nat));
  shirtLogo(a, null);
  setNatProps(a, nat, style);
  if (photo) { const im = new Image(); im.onload = () => { if (a.key === key) shirtLogo(a, im); }; im.src = photo; }
}
export function emote(a, k, d = 0.6, clock = 0, dir = 1) { if (a) a.em = { k, t0: clock, d, dir }; }
const lookYaw = (a, x, z) => { let y = Math.atan2(x - a.g.position.x, z - a.g.position.z) - a.g.rotation.y; while (y > PI) y -= 2 * PI; while (y < -PI) y += 2 * PI; return Math.max(-1.15, Math.min(1.15, y)); };
// ctx: { on: ist am Zug, active: Position des Spielers am Zug (oder null), cam: Kameraposition }
export function tickAvatar(a, dt, t, ctx) {
  const k = 1 - Math.exp(-dt * 5), on = ctx.on;
  a.torso.scale.y = 1.4 * (1 + 0.018 * Math.sin(t * 1.7 + a.ph)); a.body.rotation.z = 0.025 * Math.sin(t * 0.8 + a.ph); a.body.position.y = 0.04 * Math.sin(t * 1.7 + a.ph);
  if (t > a.nextLook) {
    a.nextLook = t + 1.1 + Math.random() * 3.2; const r = Math.random(), T = a.tgt; T.r = 0;
    if (on) { T.y = (Math.random() - 0.5) * 0.5; T.p = 0.34 + Math.random() * 0.14; T.r = (Math.random() - 0.5) * 0.3; }
    else if (r < 0.86 && ctx.active) { T.y = lookYaw(a, ctx.active.x, ctx.active.z); T.p = 0.06; a.nextLook = t + 2.2 + Math.random() * 2.6; }
    else if (r < 0.93 || (!ctx.active && r < 0.6)) { T.y = lookYaw(a, ctx.cam.x, ctx.cam.z); T.p = -0.14; if (ctx.active) a.nextLook = t + 0.7 + Math.random() * 0.6; }
    else { T.y = lookYaw(a, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4); T.p = 0.3; if (ctx.active) a.nextLook = t + 0.8 + Math.random() * 0.7; }
  }
  a.look.y += (a.tgt.y - a.look.y) * k; a.look.p += (a.tgt.p - a.look.p) * k; a.look.r += (a.tgt.r - a.look.r) * k;
  let ey = 0, ep = 0, lift = 0, aR = -0.5, aL = a.fanN ? (a.logo ? -0.8 : -1.08) : -0.5, lean = on ? 0.1 : 0, rz = 0, fx = 0;
  if (a.em) {
    const e = a.em, u = (t - e.t0) / e.d, s = Math.sin(Math.min(1, Math.max(0, u)) * PI);
    if (u >= 1) a.em = null;
    else switch (e.k) {
      case "play": aR = -0.5 - 1.25 * s; lean += 0.14 * s; break;
      case "cheer": fx = 1; lift = 0.45 * Math.abs(Math.sin(u * PI * 3)); aR = aL = -0.5 - 2.2 * s; ep = -0.25 * s; break;
      case "ouch": fx = 2; ey = 0.5 * Math.sin(u * PI * 6) * (1 - u); ep = 0.35 * s; lean -= 0.1 * s; break;
      case "nod": ep = 0.3 * Math.sin(u * PI * 4) * (1 - u * 0.5); break;
      case "no": ey = 0.4 * Math.sin(u * PI * 4) * (1 - u * 0.5); break;
      case "talk": ep = 0.1 * Math.sin(u * PI * 8); lift = 0.05 * Math.abs(Math.sin(u * PI * 8)); break;
      case "laugh": { const w = Math.sin(u * PI * 18); lift = 0.09 * Math.abs(w); ep = -0.2 * s + 0.07 * w; rz = 0.05 * Math.sin(u * PI * 9); aR = -0.5 - 0.9 * s; fx = 1; break; }
      case "soak": ey = 0.24 * Math.sin(u * PI * 14) * (1 - u); ep = 0.2 * s; lift = 0.14 * Math.abs(Math.sin(u * PI * 5)) * (1 - u); fx = 2; break;
      case "bonk": { const d = Math.exp(-u * 3.2), dr = e.dir || 1; ep = 0.3 * d * Math.abs(Math.cos(u * 9)); lift = -0.22 * d * Math.abs(Math.cos(u * 9)); rz = -dr * 0.2 * d * Math.cos(u * 11); fx = 2; break; }
    }
  }
  a.head.rotation.set(a.look.p + ep, a.look.y + ey, a.look.r); a.body.rotation.z += rz; const q = Math.min(1, dt * 14);
  a.armR.rotation.x += (aR - a.armR.rotation.x) * q; a.armL.rotation.x += (aL - a.armL.rotation.x) * q; a.body.rotation.x += (lean - a.body.rotation.x) * k; a.body.position.y += lift;
  a.armL.rotation.z += ((a.fanN ? (a.logo ? -0.2 : 0.5) : -0.14) - a.armL.rotation.z) * q; a.fanRoot.quaternion.copy(a.armL.quaternion).invert();
  if (a.texC) {
    if (fx) { a.fm.map = fx === 1 ? a.texL : a.texO; a.blinkEnd = t + 0.03; }
    else if (t > a.blinkT) { a.fm.map = a.texC; a.blinkEnd = t + 0.13; a.blinkT = t + 2 + Math.random() * 4; }
    else if (a.blinkEnd && t > a.blinkEnd) { a.fm.map = a.tex; a.blinkEnd = 0; }
  }
  a.ring.material.opacity = on ? 0.5 + 0.25 * Math.sin(t * 5) : 0.16;
  a.propRoot.quaternion.copy(a.armR.quaternion).invert();
}
export function disposeAvatar(a) { a.g.parent?.remove(a.g); a.g.traverse((o) => { if (o.isMesh && o.material?.map && o.material !== a.fm) {} }); for (const t of [a.tex, a.texC, a.texL, a.texO]) t?.dispose(); }

// ------------------------------------------------------------------ Länder-Klischees (Italien, Österreich, Deutschland)
const NAT_HAIR = { it: "#16110f", at: "#5a3a22", de: "#d8c07a" };
const stripeTex = (cols) => { const c = document.createElement("canvas"); c.width = 192; c.height = 8; const g = c.getContext("2d"); for (let i = 0; i < 12; i++) { g.fillStyle = cols[i % 3]; g.fillRect(i * 16, 0, 16, 8); } const t = tex(c); t.wrapS = THREE.RepeatWrapping; return t; };
const SCARF = {};
const scarfMat = (nat) => (SCARF[nat] ??= new THREE.MeshStandardMaterial({ map: stripeTex({ it: ["#169b4b", "#f4f4f4", "#d62b2b"], at: ["#d62b2b", "#f4f4f4", "#d62b2b"], de: ["#1a1a1a", "#dd0000", "#ffce00"] }[nat]), roughness: 0.85, envMapIntensity: 0.2 }));
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color: lin(color), roughness: 0.6, envMapIntensity: 0.4, ...o });
const M = (geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; return m; };
function pizzaTex() {
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
  g.beginPath(); g.moveTo(128, 250); g.lineTo(18, 30); g.quadraticCurveTo(128, -6, 238, 30); g.closePath(); g.fillStyle = "#e3a64f"; g.fill();
  g.beginPath(); g.moveTo(128, 232); g.lineTo(36, 46); g.quadraticCurveTo(128, 16, 220, 46); g.closePath(); g.fillStyle = "#c9361f"; g.fill();
  g.fillStyle = "#ffe08a"; for (let i = 0; i < 26; i++) { g.beginPath(); g.arc(60 + Math.random() * 136, 50 + Math.random() * 120, 6 + Math.random() * 10, 0, 7); g.fill(); }
  g.fillStyle = "#9c1d1d"; for (const [x, y] of [[100, 70], [160, 80], [128, 130], [110, 175], [150, 150]]) { g.beginPath(); g.arc(x, y, 14, 0, 7); g.fill(); }
  g.fillStyle = "#2f7a2f"; for (const [x, y] of [[140, 110], [92, 120]]) { g.beginPath(); g.ellipse(x, y, 9, 5, 0.6, 0, 7); g.fill(); }
  return tex(c);
}
let PIZZA = null;
function buildProps(nat, style) {
  const head = new THREE.Group(), hand = new THREE.Group();
  if (nat === "it") {
    // Locken, Sonnenbrille im Haar, ein Stück Pizza
    const curl = new THREE.SphereGeometry(0.22, 10, 8), hm = null;
    for (let i = 0; i < 14; i++) { const a = (i / 14) * PI * 2, el = 0.35 + (i % 3) * 0.22; head.add(M(curl, "hair", Math.cos(a) * Math.cos(el) * 1.02, Math.sin(el) * 1.02 + 0.08, Math.sin(a) * Math.cos(el) * 1.02 - 0.05)); }
    const lens = std(0x111111, { roughness: 0.15, metalness: 0.6, envMapIntensity: 1.2 }), gold = std(0xd8b25a, { metalness: 0.8, roughness: 0.3 });
    const glasses = new THREE.Group(); glasses.position.set(0, 0.78, 0.62); glasses.rotation.x = -0.75;
    for (const sx of [-1, 1]) glasses.add(M(new THREE.SphereGeometry(0.26, 16, 12), lens, sx * 0.3, 0, 0, 1, 0.8, 0.22));
    glasses.add(M(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 6), gold, 0, 0.04, 0, 1, 1, 1)); glasses.children.at(-1).rotation.z = PI / 2;
    head.add(glasses);
    PIZZA ??= pizzaTex();
    const sh = new THREE.Shape(); sh.moveTo(0, -0.62); sh.lineTo(-0.48, 0.42); sh.quadraticCurveTo(0, 0.6, 0.48, 0.42); sh.closePath();
    const sg = new THREE.ShapeGeometry(sh, 8); const pos = sg.attributes.position, uv = sg.attributes.uv; for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + 0.5) / 1, (pos.getY(i) + 0.64) / 1.26);
    const slice = M(sg, new THREE.MeshStandardMaterial({ map: PIZZA, side: THREE.DoubleSide, roughness: 0.7, envMapIntensity: 0.2 }), 0, 0.72, 0.15); slice.rotation.set(-0.35, 0, 0.25);
    hand.add(slice);
  } else if (nat === "at") {
    // Tirolerhut mit Feder, ein Wiener Schnitzel mit Zitrone
    const felt = std(0x3b5a2c, { roughness: 0.95 }), cord = std(0x7a1f1f);
    const hat = new THREE.Group(); hat.position.y = 0.8; hat.rotation.set(-0.12, 0, 0.08);
    hat.add(M(new THREE.CylinderGeometry(1.22, 1.22, 0.07, 28), felt, 0, 0, 0), M(new THREE.CylinderGeometry(0.56, 0.74, 0.72, 24), felt, 0, 0.38, 0), M(new THREE.TorusGeometry(0.71, 0.06, 8, 24), cord, 0, 0.12, 0));
    hat.children.at(-1).rotation.x = PI / 2;
    const feather = M(new THREE.SphereGeometry(1, 12, 8), std(0x2c2018), 0.55, 0.75, -0.25, 0.08, 0.6, 0.04); feather.rotation.z = -0.5; hat.add(feather);
    const tuft = M(new THREE.SphereGeometry(1, 10, 8), std(0xe9e2d2, { roughness: 1 }), 0.78, 1.08, -0.25, 0.12, 0.2, 0.12); hat.add(tuft);
    head.add(hat);
    const plate = M(new THREE.CylinderGeometry(0.62, 0.5, 0.06, 24), std(0xf6f2ea, { roughness: 0.3 }), 0, 0.2, 0.35);
    const schnitzel = M(new THREE.SphereGeometry(1, 18, 10), std(0xc98a2e, { roughness: 0.9 }), 0, 0.27, 0.35, 0.5, 0.07, 0.36); schnitzel.rotation.y = 0.4;
    const lemon = M(new THREE.SphereGeometry(1, 10, 6, 0, PI), std(0xf3df4a), 0.3, 0.3, 0.52, 0.13, 0.1, 0.07);
    hand.add(plate, schnitzel, lemon); hand.rotation.x = 0.35;
  } else if (nat === "de") {
    // Maßkrug mit Schaumkrone
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transmission: 0, transparent: true, opacity: 0.32, envMapIntensity: 1.4 });
    const mug = new THREE.Group(); mug.position.set(0, 0.62, 0.2);
    mug.add(M(new THREE.CylinderGeometry(0.34, 0.31, 0.9, 20, 1, true), glass, 0, 0, 0), M(new THREE.CylinderGeometry(0.3, 0.28, 0.72, 20), std(0xf0b52a, { emissive: lin(0x6a3d00), roughness: 0.3 }), 0, -0.07, 0),
      M(new THREE.SphereGeometry(0.33, 16, 10), std(0xfffaf0, { roughness: 1 }), 0, 0.34, 0, 1, 0.45, 1), M(new THREE.TorusGeometry(0.22, 0.05, 8, 16, PI), glass, 0.34, 0.02, 0));
    mug.children.at(-1).rotation.z = -PI / 2;
    hand.add(mug);
  }
  return { head, hand };
}
function setNatProps(a, nat, style) {
  if (a.natG) { a.head.remove(a.natG.head); a.propRoot.remove(a.natG.hand); a.natG = null; }
  a.collar.material = nat ? scarfMat(nat) : a.am;
  a.collar.scale.set(nat ? 1.15 : 1, nat ? 1.15 : 1, nat ? 1.6 : 1);
  a.nat = nat;
  if (!nat) return;
  const p = buildProps(nat, style);
  p.head.traverse((o) => { if (o.isMesh && o.material === "hair") o.material = a.hm; });
  if (nat === "at") { a.bun.visible = false; }
  a.head.add(p.head); a.propRoot.add(p.hand); a.natG = p;
}
