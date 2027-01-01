// Tisch und Raum im Stil von TrickTrack (Spiel von Lukas' Bruder): Holzrahmen mit Messingadern, Filzband,
// Dielentisch im Lampenlicht, Spiegelungen. Auf Kacki Royal und three.js 0.180 angepasst.
// Kartenspiele bekommen einen schlichten Kartentisch (Filz + Schriftzug) statt des Spielbretts mit Windrose.
import * as THREE from "./three.module.min.js";
import { mulberry, lin } from "./tt-figur.js";

const PI = Math.PI;
const HALF0 = 10.4; // Brettgröße im Original – alles wird auf unsere Größe umgerechnet

function woodFill(g, W, H, rnd, cols, n, sc) {
  const gr = g.createLinearGradient(0, 0, W, H * 0.3); cols.forEach((c, i) => gr.addColorStop(i / (cols.length - 1), c)); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  for (let i = 0; i < n; i++) {
    const y = rnd() * H, a = rnd() * 6.28, amp = (4 + rnd() * 22) * sc, f = (0.002 + rnd() * 0.004) / sc;
    g.strokeStyle = rnd() < 0.72 ? `rgba(42,20,6,${0.03 + rnd() * 0.14})` : `rgba(255,214,160,${0.02 + rnd() * 0.07})`; g.lineWidth = (0.6 + rnd() * rnd() * 7) * sc; g.beginPath();
    for (let x = 0; x <= W; x += W / 40) { const yy = y + Math.sin(x * f + a) * amp + Math.sin(x * f * 2.7 + a * 2) * amp * 0.3; x ? g.lineTo(x, yy) : g.moveTo(x, yy); }
    g.stroke();
  }
}
function veneer() {
  const n = 1024, t = document.createElement("canvas"); t.width = t.height = 1536; const tg = t.getContext("2d"), r = mulberry(5);
  woodFill(tg, 1536, 1536, mulberry(11), ["#934f22", "#743816", "#86451c", "#9e5c28"], 620, 1);
  for (let i = 0; i < 7000; i++) { tg.fillStyle = `rgba(28,11,2,${0.05 + r() * 0.13})`; tg.fillRect(r() * 1536, r() * 1536, 2 + r() * 12, 1); }
  const q = document.createElement("canvas"); q.width = q.height = n; const g = q.getContext("2d"); g.translate(n / 2, n / 2); g.rotate(-PI / 4); g.drawImage(t, -768, -768); return q;
}
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
// Ranke aus Messing (zwei gespiegelte Voluten), in Brett-Einheiten
function flourish(g, k, sc) {
  const P = (u, v) => [u * k * sc, -v * k * sc];
  const half = (s) => {
    const spiral = (cu, cv, r0, a0, turns, dir, dec) => { const n = 46; for (let i = 0; i <= n; i++) { const t = i / n, a = a0 + dir * t * turns * PI * 2, r = r0 * Math.pow(dec, t * turns), p = P(s * (cu + Math.cos(a) * r), cv + Math.sin(a) * r); g.lineTo(p[0], p[1]); } };
    const mv = (u, v) => { const p = P(s * u, v); g.moveTo(p[0], p[1]); }, qd = (a, b, c, d) => { const p = P(s * a, b), q = P(s * c, d); g.quadraticCurveTo(p[0], p[1], q[0], q[1]); };
    g.beginPath(); mv(0, -1.02); qd(0.2, -0.25, 0.92, -0.33); spiral(0.92, 0.1, 0.43, -PI / 2, 1.35, 1, 0.52); g.stroke();
    g.beginPath(); mv(0, -0.1); qd(0.12, 0.52, 0.5, 0.5); spiral(0.5, 0.78, 0.28, -PI / 2, 1.25, 1, 0.5); g.stroke();
    g.beginPath(); mv(0.1, -0.72); qd(0.72, -0.98, 1.36, -0.6); qd(1.02, -0.52, 0.72, -0.6); g.stroke();
    g.beginPath(); mv(0.08, 0.2); qd(0.34, 0.12, 0.5, 0.2); g.stroke();
    for (const [u, v, r] of [[1.47, -0.56, 0.05], [0.92, 0.1, 0.055], [0.5, 0.78, 0.045]]) { const p = P(s * u, v); g.beginPath(); g.arc(p[0], p[1], r * k * sc, 0, 7); g.fill(); }
  };
  half(1); half(-1);
  g.beginPath(); for (const [u, v] of [[0, 1.34], [0.1, 1.02], [0, -1.3], [-0.1, 1.02]]) { const p = P(u, v); g.lineTo(p[0], p[1]); } g.closePath(); g.fill();
  for (const v of [1.52, -1.47]) { const p = P(0, v); g.beginPath(); g.arc(p[0], p[1], 0.055 * k * sc, 0, 7); g.fill(); }
}
// Kartentisch ohne Spielbrett: Holzrand mit Messingader, in der Mitte Filz mit eingeprägtem Schriftzug
function drawCardTable({ felt = "#3b1d3f", title = "", sub = "KACKI ROYAL", titleZ = 0 }) {
  const S = 2048, HALF = HALF0, k = S / (HALF * 2), cv = document.createElement("canvas"); cv.width = cv.height = S; const g = cv.getContext("2d"),
    BR = "#e4c078", br = (a) => `rgba(228,192,120,${a})`, C = S / 2;
  const sub2 = (x, y, w, h, r) => { g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  g.save(); rr(g, 6, 6, S - 12, S - 12, 170); g.clip();
  const q = veneer(); for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { g.save(); g.translate(C, C); g.scale(sx, sy); g.drawImage(q, 0, 0, C + 1, C + 1); g.restore(); }
  // Filz: Grundfarbe, feines Korn, Licht in der Mitte
  const fi = 0.95 * k, fr = 120;
  g.save(); g.beginPath(); sub2(fi, fi, S - 2 * fi, S - 2 * fi, fr); g.clip();
  g.fillStyle = felt; g.fillRect(0, 0, S, S);
  const rn = mulberry(41);
  for (let i = 0; i < 60000; i++) { const v = rn(); g.fillStyle = v < 0.5 ? `rgba(0,0,0,${0.04 + rn() * 0.1})` : `rgba(255,255,255,${0.02 + rn() * 0.05})`; g.fillRect(rn() * S, rn() * S, 1 + rn() * 2.5, 1 + rn()); }
  let gr = g.createRadialGradient(C, C, S * 0.05, C, C, S * 0.62); gr.addColorStop(0, "rgba(255,236,200,.16)"); gr.addColorStop(0.6, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0,.42)"); g.fillStyle = gr; g.fillRect(0, 0, S, S);
  // eingeprägter Schriftzug
  if (title) {
    const y = C + titleZ * k;
    g.textAlign = "center"; g.textBaseline = "middle";
    g.font = `800 ${Math.round(0.62 * k)}px Cinzel, "Trajan Pro", "Times New Roman", serif`;
    g.fillStyle = "rgba(0,0,0,.35)"; g.fillText(title, C + 2, y + 3);
    g.fillStyle = br(0.34); g.fillText(title, C, y);
    if (sub) { g.font = `700 ${Math.round(0.26 * k)}px Cinzel, "Times New Roman", serif`; g.fillStyle = br(0.26); g.fillText(sub.split("").join(" "), C, y + 0.62 * k); }
  }
  g.restore();
  // Messingader um den Filz, dunkler Holzrahmen außen
  g.beginPath(); sub2(fi, fi, S - 2 * fi, S - 2 * fi, fr); g.strokeStyle = BR; g.lineWidth = 5; g.shadowColor = "rgba(0,0,0,.6)"; g.shadowBlur = 6; g.shadowOffsetY = 2; g.stroke(); g.shadowBlur = 0; g.shadowOffsetY = 0;
  g.beginPath(); sub2(fi - 12, fi - 12, S - 2 * fi + 24, S - 2 * fi + 24, fr + 12); g.strokeStyle = br(0.45); g.lineWidth = 1.6; g.stroke();
  gr = g.createRadialGradient(C, C, S * 0.3, C, C, S * 0.75); gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(14,5,0,.45)"); g.fillStyle = gr; g.fillRect(0, 0, S, S);
  const fw = 0.33 * k; g.beginPath(); sub2(0, 0, S, S, 170); sub2(fw, fw, S - 2 * fw, S - 2 * fw, 150); g.fillStyle = "rgba(34,15,5,.86)"; g.fill("evenodd");
  for (const [o, w, a] of [[fw, 4.5, 0.95], [fw + 14, 1.8, 0.5]]) { g.beginPath(); sub2(o, o, S - 2 * o, S - 2 * o, 150 - (o - fw)); g.strokeStyle = br(a); g.lineWidth = w; g.stroke(); }
  g.restore(); rr(g, 6, 6, S - 12, S - 12, 170); g.strokeStyle = BR; g.lineWidth = 9; g.stroke();
  return cv;
}

// Brettbild in Original-Einheiten (HALF0); trackR = Radius des Richtungsrings in Original-Einheiten
function drawBoard(trackR, pileRect) {
  const S = 2048, HALF = HALF0, k = S / (HALF * 2), cv = document.createElement("canvas"); cv.width = cv.height = S; const g = cv.getContext("2d"), X = (v) => (v + HALF) * k,
    BR = "#e4c078", br = (a) => `rgba(228,192,120,${a})`, C = S / 2;
  const circ = (x, z, r) => { g.beginPath(); g.arc(X(x), X(z), r * k, 0, PI * 2); };
  const sub = (x, y, w, h, r) => { g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  g.save(); rr(g, 6, 6, S - 12, S - 12, 170); g.clip();
  const q = veneer(); for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { g.save(); g.translate(C, C); g.scale(sx, sy); g.drawImage(q, 0, 0, C + 1, C + 1); g.restore(); }
  let gr = g.createRadialGradient(C, C, S * 0.08, C, C, S * 0.74); gr.addColorStop(0, "rgba(255,216,150,.17)"); gr.addColorStop(0.58, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(14,5,0,.6)"); g.fillStyle = gr; g.fillRect(0, 0, S, S);
  g.lineWidth = 2; for (let i = 0; i < 7; i++) { g.strokeStyle = br(0.3 - i * 0.03); circ(0, 0, trackR + 1.3 + i * 0.27); g.stroke(); }
  // Rahmen aus dunklem Holz mit Messingadern
  const fw = 0.33 * k; g.beginPath(); sub(0, 0, S, S, 170); sub(fw, fw, S - 2 * fw, S - 2 * fw, 150); g.fillStyle = "rgba(34,15,5,.86)"; g.fill("evenodd");
  for (const [o, w, a] of [[fw, 4.5, 0.95], [fw + 14, 1.8, 0.5]]) { g.beginPath(); sub(o, o, S - 2 * o, S - 2 * o, 150 - (o - fw)); g.strokeStyle = br(a); g.lineWidth = w; g.stroke(); }
  // Laufbahn der Richtungspfeile: dunkle Einlage mit Messingrändern
  g.strokeStyle = "#221006"; g.lineWidth = 1.3 * k; circ(0, 0, trackR); g.stroke();
  const rn = mulberry(21); for (let i = 0; i < 54; i++) { g.strokeStyle = `rgba(${(120 + rn() * 50) | 0},${(70 + rn() * 30) | 0},30,${0.04 + rn() * 0.09})`; g.lineWidth = 1 + rn() * 2.5; circ(0, 0, trackR - 0.6 + rn() * 1.2); g.stroke(); }
  const brass = (r, w, a) => { g.strokeStyle = a ? br(a) : BR; g.lineWidth = w; g.shadowColor = "rgba(0,0,0,.6)"; g.shadowBlur = 5; g.shadowOffsetY = 2; circ(0, 0, r); g.stroke(); g.shadowBlur = 0; g.shadowOffsetY = 0; };
  brass(trackR + 0.7, 5); brass(trackR - 0.7, 5); brass(trackR + 0.82, 1.6, 0.5); brass(trackR - 0.82, 1.6, 0.5);
  // Mittelmedaillon: Windrose aus hellem und dunklem Furnier, darum ein Schriftband
  const ray = (a, ro, ri, wv) => {
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(C + Math.cos(a) * ro, C + Math.sin(a) * ro); g.lineTo(C + Math.cos(a + s * wv) * ri, C + Math.sin(a + s * wv) * ri); g.lineTo(C, C); g.closePath(); g.fillStyle = s < 0 ? "rgba(250,220,168,.2)" : "rgba(26,10,2,.3)"; g.fill(); }
    g.beginPath(); g.moveTo(C + Math.cos(a - wv) * ri, C + Math.sin(a - wv) * ri); g.lineTo(C + Math.cos(a) * ro, C + Math.sin(a) * ro); g.lineTo(C + Math.cos(a + wv) * ri, C + Math.sin(a + wv) * ri); g.strokeStyle = br(0.34); g.lineWidth = 1.5; g.stroke();
  };
  const mr = trackR - 1.9;
  circ(0, 0, mr); g.fillStyle = "rgba(30,12,3,.2)"; g.fill();
  for (const [m, f] of [[1, 0.56], [2, 0.76], [0, 1]]) for (let i = 0; i < 16; i++) { if (m === 1 ? i % 2 !== 1 : i % 4 !== m) continue; const a = (i / 16) * PI * 2 - PI / 2; ray(a, (mr - 0.28) * k * f, (mr - 0.28) * k * f * 0.3, (PI / 16) * (m === 1 ? 1 : 1.25)); }
  brass(mr, 3, 0.8);
  const arcText = (str, r, mid, flip) => {
    g.save(); g.font = `800 ${Math.round(0.47 * k)}px Cinzel, "Trajan Pro", "Times New Roman", serif`; g.textAlign = "center"; g.textBaseline = "middle"; const n = str.length, sp = 0.118 * (4.46 / r);
    for (const [dx, dy, fs] of [[1.5, 2.5, "rgba(18,7,0,.6)"], [0, 0, br(0.62)]]) { g.fillStyle = fs; for (let i = 0; i < n; i++) { const a = mid + (i - (n - 1) / 2) * sp * (flip ? -1 : 1); g.save(); g.translate(C + Math.cos(a) * r * k + dx, C + Math.sin(a) * r * k + dy); g.rotate(a + (flip ? -1 : 1) * PI / 2); g.fillText(str[i], 0, 0); g.restore(); } }
    g.restore();
  };
  arcText("KACKI ROYAL", trackR + 1.85, -PI / 2, false); arcText("SHITHEAD", trackR + 1.85, PI / 2, true);
  // Ranken in den freien Ecken
  for (let i = 0; i < 4; i++) { const a = PI / 4 + (i * PI) / 2; for (const [dx, dy, col] of [[2, 3, "rgba(18,7,0,.55)"], [0, 0, br(0.6)]]) { g.save(); g.translate(C + Math.cos(a) * (trackR + 2.9) * k + dx, C + Math.sin(a) * (trackR + 2.9) * k + dy); g.rotate(a + PI / 2); g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 3.4; g.lineCap = "round"; g.lineJoin = "round"; flourish(g, k, 0.98); g.restore(); } }
  // Ablage: vier feine Messingwinkel
  if (pileRect) {
    g.strokeStyle = br(0.7); g.lineWidth = 3.5; g.lineCap = "round";
    const [x0, z0, x1, z1] = pileRect;
    for (const [x, y, sx, sy] of [[x0, z0, -1, -1], [x1, z0, 1, -1], [x1, z1, 1, 1], [x0, z1, -1, 1]]) { const l = 0.5 * k; g.beginPath(); g.moveTo(X(x) - sx * l, X(y)); g.lineTo(X(x), X(y)); g.lineTo(X(x), X(y) - sy * l); g.stroke(); }
  }
  g.restore(); rr(g, 6, 6, S - 12, S - 12, 170); g.strokeStyle = BR; g.lineWidth = 9; g.stroke();
  return cv;
}

// Baut Brett, Tisch, Licht und Umgebung. HT = halbe Brettbreite in unseren Einheiten.
// table = { felt, title, sub, titleZ } → schlichter Kartentisch (Filz) statt Spielbrett
export function buildRoom(scene, renderer, { HT, trackR, pileRect, table }) {
  const K = HT / HALF0, HALF = HALF0, MAXA = renderer.capabilities.getMaxAnisotropy();
  renderer.toneMapping = THREE.NoToneMapping;
  scene.background = lin(0x0f0906);
  // Umgebung für Spiegelungen
  const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene(); es.background = lin(0x2a1a10);
  for (const [c, x, y, z, sx, sy, sz] of [[0xfff2d8, 0, 9, 0, 9, 0.2, 9], [0xffd9a0, -9, 3, 2, 0.2, 6, 8], [0xffe8c0, 9, 3, -2, 0.2, 6, 8], [0x6b4a2a, 0, 2, -9, 8, 4, 0.2], [0xffe0a0, 0, 1, 9, 8, 2, 0.2]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshBasicMaterial({ color: lin(c) })); m.position.set(x, y, z); es.add(m);
  }
  scene.environment = pm.fromScene(es, 0.03).texture; pm.dispose();
  // Licht (Werte des Originals; three.js rechnet heute physikalisch, daher × π)
  const amb = new THREE.AmbientLight(lin(0x8fa0ff), 0.55 * PI); scene.add(amb);
  const sun = new THREE.DirectionalLight(lin(0xffffff), 0.9 * PI); sun.position.set(6 * K, 16 * K, 9 * K); scene.add(sun);
  sun.castShadow = true; const big = Math.max(innerWidth, innerHeight) > 1000; sun.shadow.mapSize.set(big ? 2048 : 1024, big ? 2048 : 1024); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.035 * K; sun.shadow.radius = 2.5;
  { const sc = sun.shadow.camera, e = 19 * K; sc.left = -e; sc.right = e; sc.top = e; sc.bottom = -e; sc.near = 2 * K; sc.far = 60 * K; sc.updateProjectionMatrix(); }
  const core = new THREE.PointLight(lin(0x6f86ff), 0.9 * PI, 40 * K, 1); core.position.set(0, 5 * K, 0); scene.add(core);

  // Brett
  const boardTex = new THREE.CanvasTexture(table ? drawCardTable({ ...table, titleZ: (table.titleZ ?? 0) / K }) : drawBoard(trackR / K, pileRect && pileRect.map((v) => v / K))); boardTex.colorSpace = THREE.SRGBColorSpace; boardTex.anisotropy = MAXA;
  const rsq = (h, r) => { const s = new THREE.Shape(); s.moveTo(-h + r, -h); s.lineTo(h - r, -h); s.quadraticCurveTo(h, -h, h, -h + r); s.lineTo(h, h - r); s.quadraticCurveTo(h, h, h - r, h); s.lineTo(-h + r, h); s.quadraticCurveTo(-h, h, -h, h - r); s.lineTo(-h, -h + r); s.quadraticCurveTo(-h, -h, -h + r, -h); return s; };
  const g = new THREE.Group(); g.scale.setScalar(K); scene.add(g);
  const slab = new THREE.Mesh(new THREE.ExtrudeGeometry(rsq(HALF, 1.73), { depth: 0.7, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.1, bevelSegments: 3, curveSegments: 10 }).rotateX(-PI / 2), new THREE.MeshStandardMaterial({ color: lin(0x1e0f06), metalness: 0.2, roughness: 0.4 }));
  slab.position.y = -0.83; slab.castShadow = true; slab.receiveShadow = true;
  const topMat = new THREE.MeshPhysicalMaterial({ map: boardTex, emissiveMap: boardTex, emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.5, metalness: 0.3, transparent: true, alphaTest: 0.3 });
  const top = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2), topMat); top.rotation.x = -PI / 2; top.position.y = -0.02; top.receiveShadow = true; top.renderOrder = -0.5;
  const ex = (h, r, d) => new THREE.ExtrudeGeometry(rsq(h, r), { depth: d, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2, curveSegments: 10 }).rotateX(-PI / 2);
  const tx = (w, draw, rep) => { const c = document.createElement("canvas"); c.width = c.height = w; draw(c.getContext("2d"), w); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = MAXA; return t; };
  const felt = new THREE.Mesh(ex(HALF + 1.2, 2.3, 0.5), new THREE.MeshStandardMaterial({ color: lin(0x0a2a1a), roughness: 0.98, metalness: 0, envMapIntensity: 0.04 })); felt.position.y = -1.44;
  felt.material.map = tx(256, (c, w) => { c.fillStyle = "#8f8f8f"; c.fillRect(0, 0, w, w); const r = mulberry(3); for (let i = 0; i < 9000; i++) { const v = r(); c.fillStyle = v < 0.5 ? `rgba(0,0,0,${0.05 + r() * 0.16})` : `rgba(255,255,255,${0.04 + r() * 0.12})`; c.fillRect(r() * w, r() * w, 1 + r() * 2, 1); } }, 9);
  const rim = new THREE.Mesh(ex(HALF + 1.85, 2.8, 0.6), new THREE.MeshStandardMaterial({ color: lin(0x241208), roughness: 0.42, metalness: 0.1, envMapIntensity: 0.3 })); rim.position.y = -1.66;
  felt.receiveShadow = true; rim.receiveShadow = true; rim.castShadow = true;
  const fr = rsq(HALF + 0.02, 1.75), hole = new THREE.Path(), hh = HALF - 0.3, hr = 1.47;
  hole.moveTo(-hh + hr, -hh); hole.lineTo(hh - hr, -hh); hole.quadraticCurveTo(hh, -hh, hh, -hh + hr); hole.lineTo(hh, hh - hr); hole.quadraticCurveTo(hh, hh, hh - hr, hh); hole.lineTo(-hh + hr, hh); hole.quadraticCurveTo(-hh, hh, -hh, hh - hr); hole.lineTo(-hh, -hh + hr); hole.quadraticCurveTo(-hh, -hh, -hh + hr, -hh); fr.holes.push(hole);
  const frame = new THREE.Mesh(new THREE.ExtrudeGeometry(fr, { depth: 0.1, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.035, bevelSegments: 3, curveSegments: 14 }).rotateX(-PI / 2), new THREE.MeshPhysicalMaterial({ color: lin(0x1c0d05), roughness: 0.38, metalness: 0.05, clearcoat: 0.7, clearcoatRoughness: 0.22, envMapIntensity: 0.5 }));
  frame.castShadow = true; frame.receiveShadow = true;
  // Großer Tisch aus Holzdielen, zum Rand hin fällt er ins Dunkel – wie unter einer Lampe
  const planks = tx(1024, (c, w) => { woodFill(c, w, w, mulberry(31), ["#6b4424", "#553218", "#5f3a1d", "#734a28"], 520, 1); const r = mulberry(8), ph = w / 8;
    for (let y = 0; y < 8; y++) { let x = -r() * w * 0.6; while (x < w) { const l = w * (0.45 + r() * 0.5), v = r(); c.fillStyle = v < 0.5 ? `rgba(20,8,0,${r() * 0.22})` : `rgba(255,220,170,${r() * 0.1})`; c.fillRect(x, y * ph, l, ph); c.fillStyle = "rgba(12,5,0,.5)"; c.fillRect(x + l - 1, y * ph, 2, ph); x += l; } c.fillStyle = "rgba(12,5,0,.55)"; c.fillRect(0, y * ph - 1, w, 2); c.fillStyle = "rgba(255,225,180,.07)"; c.fillRect(0, y * ph + 1, w, 1.5); } }, 5);
  const desk = new THREE.Mesh(new THREE.PlaneGeometry(150, 150), new THREE.MeshStandardMaterial({ map: planks, color: lin(0x3a3a3a), roughness: 0.46, metalness: 0, envMapIntensity: 0.3 })); desk.rotation.x = -PI / 2; desk.position.y = -1.76; desk.receiveShadow = true;
  const vig = new THREE.Mesh(new THREE.PlaneGeometry(150, 150), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: (() => { const c = document.createElement("canvas"); c.width = c.height = 512; const x = c.getContext("2d"), gr = x.createRadialGradient(256, 256, 40, 256, 256, 256);
    gr.addColorStop(0, "rgba(15,9,6,.1)"); gr.addColorStop(0.26, "rgba(15,9,6,.5)"); gr.addColorStop(0.5, "rgba(15,9,6,.93)"); gr.addColorStop(0.7, "rgba(15,9,6,1)"); gr.addColorStop(1, "rgba(15,9,6,1)"); x.fillStyle = gr; x.fillRect(0, 0, 512, 512); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })() }));
  vig.rotation.x = -PI / 2; vig.position.y = -1.74; vig.renderOrder = -1;
  // Feiner Staub im Lampenlicht
  const mn = 70, mp = new Float32Array(mn * 3), mrnd = mulberry(17); for (let i = 0; i < mn; i++) { const a = mrnd() * 6.283, r = 4 + mrnd() * 13; mp.set([Math.cos(a) * r, 1.2 + mrnd() * 7, Math.sin(a) * r], i * 3); }
  const mg = new THREE.BufferGeometry(); mg.setAttribute("position", new THREE.BufferAttribute(mp, 3));
  const glow = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const motes = new THREE.Points(mg, new THREE.PointsMaterial({ size: 0.16, map: glow, color: lin(0xffdfae), transparent: true, opacity: 0.26, depthWrite: false, blending: THREE.AdditiveBlending }));
  g.add(slab, top, felt, rim, frame, desk, vig, motes);
  return {
    K, group: g, motes,
    step(dt) { motes.rotation.y += dt * 0.02; },
    // Eckpunkte von Tisch und Filzrand – damit passt die Kamera alles ins Bild
    corners: [-1, 1].flatMap((x) => [-1, 1].flatMap((z) => [new THREE.Vector3(x * (HALF + 1.2) * K, 0, z * (HALF + 1.2) * K)])),
  };
}
