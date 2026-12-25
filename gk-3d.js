// Glaskugel in 3D – Wahrsager-Tisch mit schwebender Kugel. Nur Darstellung & Eingabe, Regeln bleiben auf dem Server.
import { createEngine, THREE, PI, hash, clamp, roundRect } from "./kr-3d.js";
import { SUIT_SVG } from "./gk-cardart.js";
import { SPECIALS, SUIT_NAME } from "./gk-cards.js";

const SUIT_COL = { blau: "#2d6fd2", rot: "#d8423f", gelb: "#d69512", gruen: "#2c9655" };
const SUIT_LIGHT = { blau: "#8fb8ff", rot: "#ff9a94", gelb: "#ffd36b", gruen: "#84dca4" };
const SP_BG = {
  shift: ["#6c4bb8", "#2c1f55", "#f1eaff"], dragon: ["#e9663a", "#7a1d18", "#fff3e6"], fairy: ["#ffd6ef", "#c8a6f2", "#4a2a5e"],
  bomb: ["#4b4f57", "#16181c", "#ffd7c8"], wolf: ["#6e8592", "#283640", "#e8f0f3"], juggler: ["#4fc0a5", "#1d6a6a", "#f2fffb"], cloud: ["#e6f4ff", "#a9cbe6", "#23415a"],
};
const STAR = "M12 1.5l2.4 7.1 7.4.2-5.9 4.5 2.1 7.2L12 16.2l-6 4.3 2.1-7.2L2.2 8.8l7.4-.2z";
const BELL = "M4 9c2-4 5-5 8-2 3-3 6-2 8 2-2 0-3.5 1-4 3l-1 6H9l-1-6c-.5-2-2-3-4-3z";
const pathOf = (svg) => new Path2D(svg.match(/d="([^"]+)"/)[1]);
const SUIT_PATH = Object.fromEntries(Object.entries(SUIT_SVG).map(([k, v]) => [k, pathOf(v)]));

const ORB = new THREE.Vector3(0, 1.85, -0.25);
const TRUMP = new THREE.Vector3(-2.55, 0, 1.35);
const DECK = new THREE.Vector3(-3.45, 0, 0.95);
const TRICK_R = 1.45;

export function createTable3D(host, api) {
  const E = createEngine(host, {
    theme: { bg: "#08131b", felt: ["#1f4b5c", "#163747", "#0d1f2b"], line: "rgba(217,178,106,.6)", rim: "#6b4a26", base: "#2c1d12", floor: "#0a141b", words: "rgba(217,178,106,.16)", lamp: "#ffe2b8", fill: "#7fd3d0", sky: "#e7f6ff", ground: "#0d1a24", hint: "#7fd3d0" },
    onPick: (p) => api.onPick(p), onSwipe: (p) => api.onSwipe(p),
  });
  const { scene, camera, handGroup, W, H, R } = E;

  // ---------------------------------------------------------------- Kartenbilder (auf Canvas gezeichnet)
  const faceCache = new Map();
  function faceTex(c, play = null) {
    const key = `${c.k}|${c.s ?? ""}|${c.v ?? ""}|${play?.as ?? ""}|${play?.s ?? ""}`;
    if (faceCache.has(key)) return faceCache.get(key);
    const t = E.canvasTexture(320, 448, (g, w, h) => {
      const serif = "Fraunces, Georgia, serif";
      g.textAlign = "center"; g.textBaseline = "middle";
      if (c.k === "num") {
        const grd = g.createLinearGradient(0, 0, w, h); grd.addColorStop(0, "#fbf8f0"); grd.addColorStop(1, "#eae3d3");
        g.fillStyle = grd; g.fillRect(0, 0, w, h);
        const col = SUIT_COL[c.s];
        g.strokeStyle = col; g.globalAlpha = 0.3; g.lineWidth = 5; roundRect(g, 14, 14, w - 28, h - 28, 20); g.stroke(); g.globalAlpha = 1;
        g.fillStyle = col; g.font = `800 96px ${serif}`;
        g.fillText(String(c.v), 62, 70);
        g.save(); g.translate(w - 62, h - 70); g.rotate(PI); g.fillText(String(c.v), 0, 0); g.restore();
        g.save(); g.translate(w / 2 - 84, h / 2 - 84); g.scale(7, 7); g.fill(SUIT_PATH[c.s]); g.restore();
        return;
      }
      if (c.k === "Z") {
        const grd = g.createRadialGradient(w / 2, h * 0.4, 10, w / 2, h / 2, h * 0.7); grd.addColorStop(0, "#3c3a7a"); grd.addColorStop(1, "#1b1a40");
        g.fillStyle = grd; g.fillRect(0, 0, w, h);
        g.fillStyle = "#ffcf7a"; g.shadowColor = "rgba(255,207,122,.9)"; g.shadowBlur = 30;
        g.save(); g.translate(w / 2 - 84, h / 2 - 100); g.scale(7, 7); g.fill(new Path2D(STAR)); g.restore(); g.shadowBlur = 0;
        g.font = `800 80px ${serif}`; g.fillText("Z", 56, 64);
        g.font = "800 40px system-ui, sans-serif"; g.fillText("Zauberer", w / 2, h - 50);
      } else if (c.k === "N") {
        const grd = g.createLinearGradient(0, 0, w, h); grd.addColorStop(0, "#f6f0f7"); grd.addColorStop(1, "#ddd2df");
        g.fillStyle = grd; g.fillRect(0, 0, w, h);
        g.fillStyle = "#a283ac"; g.save(); g.translate(w / 2 - 80, h / 2 - 100); g.scale(6.6, 6.6); g.fill(new Path2D(BELL)); g.restore();
        g.fillStyle = "#8a6c93"; g.font = `800 80px ${serif}`; g.fillText("N", 56, 64);
        g.font = "800 40px system-ui, sans-serif"; g.fillText("Narr", w / 2, h - 50);
      } else {
        const [a, b, ink] = SP_BG[c.k];
        const grd = g.createLinearGradient(0, 0, w, h); grd.addColorStop(0, a); grd.addColorStop(1, b);
        g.fillStyle = grd; g.fillRect(0, 0, w, h);
        g.font = "150px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji'"; g.fillText(SPECIALS[c.k].icon, w / 2, h / 2 - 20);
        g.fillStyle = ink; g.font = "800 34px system-ui, sans-serif"; g.fillText(SPECIALS[c.k].name, w / 2, h - 50, w - 30);
        const val = c.k === "juggler" ? "7½" : c.k === "cloud" ? "9¾" : "";
        if (val) { g.font = `800 64px ${serif}`; g.fillText(val, 70, 60); }
      }
      // Gewählte Rolle / Farbe auf dem Tisch
      if (play?.as || play?.s) {
        const txt = play.as ? (play.as === "Z" ? "Zauberer" : "Narr") : SUIT_NAME[play.s];
        g.fillStyle = play.s ? SUIT_COL[play.s] : "#1d1220";
        roundRect(g, 30, 110, w - 60, 64, 32); g.fill();
        g.fillStyle = "#fff"; g.font = "800 38px system-ui, sans-serif"; g.fillText(txt, w / 2, 143);
      }
    });
    faceCache.set(key, t);
    return t;
  }
  const backTex = E.canvasTexture(320, 448, (g, w, h) => {
    g.fillStyle = "#f4efe4"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#12293a"; roundRect(g, 14, 14, w - 28, h - 28, 18); g.fill();
    g.save(); roundRect(g, 14, 14, w - 28, h - 28, 18); g.clip();
    for (let r = 20; r < 330; r += 22) { g.strokeStyle = `rgba(127,211,208,${0.08 + (r % 44 ? 0 : 0.08)})`; g.lineWidth = 3; g.beginPath(); g.arc(w / 2, h / 2, r, 0, PI * 2); g.stroke(); }
    g.restore();
    const grd = g.createRadialGradient(w / 2 - 14, h / 2 - 16, 4, w / 2, h / 2, 60);
    grd.addColorStop(0, "#ffffff"); grd.addColorStop(0.25, "#b9f0ec"); grd.addColorStop(1, "#2c6a72");
    g.fillStyle = grd; g.beginPath(); g.arc(w / 2, h / 2, 58, 0, PI * 2); g.fill();
  });
  const hiddenTex = E.canvasTexture(320, 448, (g, w, h) => {
    g.drawImage(backTex.userData.canvas, 0, 0);
    g.fillStyle = "rgba(13,26,36,.55)"; g.beginPath(); g.arc(w / 2, h / 2, 90, 0, PI * 2); g.fill();
    g.fillStyle = "#ffcf7a"; g.font = "900 150px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("?", w / 2, h / 2 + 8);
  });
  const card = (c, play, hidden) => new E.CardVis(hidden ? hiddenTex : c ? faceTex(c, play) : null, backTex);

  // ---------------------------------------------------------------- Die Glaskugel
  const orb = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.SphereGeometry(0.8, 48, 32), new THREE.MeshStandardMaterial({ color: "#bff4ef", transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.2, emissive: "#2b7d80", emissiveIntensity: 0.3, depthWrite: false }));
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.46, 32, 24), new THREE.MeshBasicMaterial({ color: "#7fd3d0", transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
  const shine = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.55 }));
  shine.position.set(-0.32, 0.36, 0.52); shine.scale.set(1, 0.6, 0.4);
  const orbLight = new THREE.PointLight("#7fd3d0", 10, 7, 1.6);
  orb.add(glass, core, shine, orbLight);
  orb.position.copy(ORB);
  scene.add(orb);
  const glowSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: E.canvasTexture(128, 128, (g) => { const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64); grd.addColorStop(0, "rgba(127,211,208,.55)"); grd.addColorStop(1, "rgba(127,211,208,0)"); g.fillStyle = grd; g.fillRect(0, 0, 128, 128); }), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  glowSprite.scale.set(3.6, 3.6, 1); orb.add(glowSprite);
  const orbShadow = new THREE.Mesh(new THREE.CircleGeometry(0.9, 32), new THREE.MeshBasicMaterial({ map: E.canvasTexture(128, 128, (g) => { const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64); grd.addColorStop(0, "rgba(127,211,208,.35)"); grd.addColorStop(1, "rgba(127,211,208,0)"); g.fillStyle = grd; g.fillRect(0, 0, 128, 128); }), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  orbShadow.rotation.x = -PI / 2; orbShadow.position.set(ORB.x, 0.01, ORB.z); scene.add(orbShadow);
  const orbCol = new THREE.Color("#7fd3d0"), orbTarget = new THREE.Color("#7fd3d0");
  let orbPulse = 0;
  function flashOrb(color, strength = 1) { orbTarget.set(color); orbPulse = strength; }

  // Stapel (Nachziehstapel) und Trumpfanzeige
  const deckBox = new THREE.Mesh(new THREE.BoxGeometry(W, 1, H), [0, 1, 2, 3, 4, 5].map((i) => new THREE.MeshStandardMaterial(i === 2 ? { map: backTex } : { color: "#e9e2d4" })));
  deckBox.castShadow = true; scene.add(deckBox);
  let trumpLabel = null;

  // ---------------------------------------------------------------- Zustand → Szene
  const vis = new Map();
  const last = { S: null, v: null, pause: false, lastTrick: null, round: null, overDone: null, phase: null };
  let billboards = [];
  let celebrateUntil = 0;
  let crown = null;

  function specs(S, v) {
    const out = new Map();
    const seats = E.seatsOf(S.players, v.pid);
    const { vh, vw, pxToWorld, d } = E.handFrame();
    // Stich: jede Karte liegt vor dem Platz, von dem sie kam
    const showing = S.pause && S.lastTrick ? S.lastTrick.cards : S.trick;
    showing.forEach((e, i) => {
      const st = seats.get(e.pid);
      if (!st) return;
      const pos = E.onRing(st.a, TRICK_R).setY(0.012 + i * 0.004);
      const win = S.pause && S.lastTrick && !S.lastTrick.bomb && e.pid === S.lastTrick.winner;
      out.set(`c:${e.card.id}`, { card: e.card, play: e, world: true, pos: win ? pos.clone().setY(0.25) : pos, quat: E.qFlat(0, true, (hash(e.card.id) - 0.5) * 0.35), where: "trick", glow: win ? "gold" : null, owner: e.pid });
    });
    // Gewonnene Stiche als kleine Stapel vor jedem Spieler
    for (const p of S.players) {
      const st = seats.get(p.id);
      const base = E.onRing(st.a, st.k === 0 ? R - 2.05 : R - 1.35).add(E.tangent(st.a).multiplyScalar(st.k === 0 ? 1.6 : 1.1));
      for (let i = 0; i < p.tricks; i++) {
        out.set(`t:${p.id}:${i}`, { world: true, pos: base.clone().add(new THREE.Vector3(0, 0.012 + i * 0.03, 0)).add(E.tangent(st.a).multiplyScalar((i % 2) * 0.04)), quat: E.qFlat(st.theta, false, (hash(i + st.k * 31) - 0.5) * 0.5), scale: 0.62, where: "won", owner: p.id });
      }
      if (p.id === v.pid) continue;
      // Hand der anderen: Fächer vor dem Avatar
      const cnt = Math.min(p.handCount, 12);
      const fc = E.onRing(st.a, R + 0.45, 1.25);
      const fanQ = E.qYaw(st.theta).multiply(E.qX(-0.25));
      for (let j = 0; j < cnt; j++) {
        const off = j - (cnt - 1) / 2;
        const pos = fc.clone().add(new THREE.Vector3(off * 0.15, -Math.abs(off) * 0.02, -j * 0.004).applyQuaternion(E.qYaw(st.theta)));
        out.set(`oh:${p.id}:${j}`, { world: true, pos, quat: fanQ.clone().multiply(E.qZ(-off * 0.09)), scale: 0.55, where: "fan", owner: p.id });
      }
      // Runde 1 blind: ihre Karte schwebt über dem Kopf (sie selbst sieht sie nicht)
      const sc = camera.aspect < 1 ? 1.45 : 1;
      if (p.shown?.length) p.shown.forEach((c, j) => out.set(`c:${c.id}`, { card: c, world: true, pos: E.onRing(st.a, R + 1.25, 3.3 * sc + 0.2 + j * 0.1), quat: null, billboard: true, scale: 0.8 * sc, where: "forehead", owner: p.id }));
    }
    // Eigene Hand vor der Kamera
    const hand = v.hand;
    const hs = Math.min(0.62, (vh * (camera.aspect < 1 ? 0.17 : 0.23)) / H);
    const cw = W * hs, ch = H * hs;
    const maxW = vw * 0.9;
    let rows = [hand];
    const sp1 = hand.length > 1 ? (maxW - cw) / (hand.length - 1) : 0;
    if (hand.length > 10 && sp1 < cw * 0.24) { const h2 = Math.ceil(hand.length / 2); rows = [hand.slice(0, h2), hand.slice(h2)]; }
    const bottom = -vh / 2 + E.handFrame().insetBottom * pxToWorld + ch / 2 + 0.03 - (S.phase === "over" || S.phase === "roundEnd" ? ch * 0.75 : 0);
    rows.forEach((row, r) => {
      const rn = row.length;
      const sp = rn > 1 ? Math.min(cw * 0.8, (maxW - cw) / (rn - 1)) : 0;
      row.forEach((c, i) => {
        const x = (i - (rn - 1) / 2) * sp;
        const id = c.hidden ? 0 : c.id;
        const sel = v.sel === id || v.choice === id || v.juggleSel === id;
        const y = bottom + (rows.length > 1 && r === 0 ? ch * 0.42 : 0) - x * x * 0.035 + (sel ? ch * 0.28 : 0);
        out.set(c.hidden ? `c:hidden:${i}` : `c:${c.id}`, { card: c.hidden ? null : c, hidden: !!c.hidden, world: false, pos: new THREE.Vector3(x, y, -d + i * 0.004 + r * 0.05), quat: E.qZ(-x * 0.09), scale: hs, where: "hand",
          pick: { kind: "hand", id }, glow: sel ? "gold" : v.hint.has(id) ? "hint" : null, dim: v.dimOthers && !v.hint.has(id) });
      });
    });
    // Trumpfkarte
    if (S.trumpCard) out.set(`c:${S.trumpCard.id}`, { card: S.trumpCard, world: true, pos: TRUMP.clone().setY(0.012), quat: E.qFlat(0, true, 0.18), where: "trump" });
    return out;
  }

  function place(cv, s) {
    const parent = s.world ? scene : handGroup;
    if (cv.obj.parent !== parent) parent.attach(cv.obj);
    cv.where = s.where; cv.owner = s.owner ?? null;
    cv.obj.userData.pick = s.pick ?? null;
    cv.glowKind = s.glow ?? null;
    cv.dim = !!s.dim;
    cv.world = s.world;
    cv.billboard = !!s.billboard;
  }

  function layout(S, v, instant = false) {
    const seats = E.seatsOf(S.players, v.pid);
    const fresh = instant;
    const newRound = last.round !== S.round;
    const collected = last.pause && !S.pause && last.lastTrick; // Stich wurde gerade eingesammelt
    const resolved = !last.pause && S.pause && S.lastTrick;      // Stich ist gerade voll
    const out = specs(S, v);
    let stagger = 0;

    // Verschwindende Karten
    for (const [key, cv] of vis) {
      if (out.has(key)) continue;
      vis.delete(key);
      E.scene.attach(cv.obj);
      if (instant || fresh) { cv.dispose(); continue; }
      if (cv.where === "trick" && collected) {
        const lt = last.lastTrick;
        if (lt.bomb) {
          E.tween(cv.obj, { pos: cv.obj.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 6, 2 + Math.random() * 2, (Math.random() - 0.5) * 6)), scale: 0.1 }, { dur: 0.8, spin: 4, done: () => cv.dispose() });
        } else {
          const st = seats.get(lt.winner);
          const to = st ? E.onRing(st.a, st.k === 0 ? R - 2.05 : R - 1.35).add(E.tangent(st.a).multiplyScalar(st.k === 0 ? 1.6 : 1.1)).setY(0.1) : cv.obj.position;
          E.tween(cv.obj, { pos: to, quat: E.qFlat(st?.theta ?? 0, false), scale: 0.62 }, { dur: 0.55, delay: stagger++ * 0.05, arc: 0.6, done: () => cv.dispose() });
        }
        continue;
      }
      if (cv.where === "hand" && S.phase === "play" && last.phase === "juggle") {
        // Jongleur: meine Karte wandert zum linken Nachbarn
        const i = S.players.findIndex((p) => p.id === v.pid);
        const left = S.players[(i + 1) % S.players.length];
        const a = E.avatars.get(left?.id);
        E.tween(cv.obj, { pos: a ? a.group.position.clone().setY(1.3) : cv.obj.position, scale: 0.3 }, { dur: 0.7, arc: 1, done: () => cv.dispose() });
        continue;
      }
      if (cv.where === "fan" || cv.where === "won" || cv.where === "forehead") { E.tween(cv.obj, { scale: 0.01 }, { dur: 0.2, done: () => cv.dispose() }); continue; }
      E.tween(cv.obj, { scale: 0.01 }, { dur: 0.25, done: () => cv.dispose() });
    }

    // Neue und bewegte Karten
    for (const [key, s] of out) {
      let cv = vis.get(key);
      const toScale = s.scale ?? 1;
      const toQuat = s.quat ?? new THREE.Quaternion();
      if (cv && cv.hiddenCard !== !!s.hidden) { cv.dispose(); vis.delete(key); cv = null; }
      if (!cv) {
        cv = card(s.card, s.play, s.hidden);
        cv.hiddenCard = !!s.hidden;
        vis.set(key, cv);
        let from = null;
        if (!instant && !fresh) {
          if (s.where === "trick" && s.owner !== v.pid) {
            const a = E.avatars.get(s.owner);
            if (a) from = { p: a.group.position.clone().setY(1.3), q: E.qYaw(a.group.rotation.y).multiply(E.qY(PI)), s: 0.55 };
          } else if (s.where === "hand" || s.where === "fan") {
            if (newRound) from = { p: DECK.clone().setY(0.4), q: E.qFlat(0, false), s: 0.7 };
            else if (s.where === "hand" && last.phase === "juggle") {
              const i = S.players.findIndex((p) => p.id === v.pid);
              const right = S.players[(i - 1 + S.players.length) % S.players.length];
              const a = E.avatars.get(right?.id);
              if (a) from = { p: a.group.position.clone().setY(1.3), q: E.qYaw(a.group.rotation.y).multiply(E.qY(PI)), s: 0.4 };
            }
          } else if (s.where === "trump" && newRound) from = { p: DECK.clone().setY(0.4), q: E.qFlat(0, false), s: 1 };
        }
        if (from) {
          E.scene.add(cv.obj);
          cv.obj.position.copy(from.p); cv.obj.quaternion.copy(from.q); cv.obj.scale.setScalar(from.s);
          place(cv, s);
          const deal = newRound && (s.where === "hand" || s.where === "fan");
          E.tween(cv.obj, { pos: s.pos, quat: toQuat, scale: toScale }, { dur: deal ? 0.45 : 0.55, delay: (deal ? 0.05 : 0.07) * stagger++, arc: s.where === "trick" ? 0.9 : 0.4 });
          if (s.where === "trick") E.sfx.flick();
          continue;
        }
        place(cv, s);
        cv.obj.position.copy(s.pos); cv.obj.quaternion.copy(toQuat); cv.obj.scale.setScalar(toScale);
        if (!instant && !fresh && s.where !== "trump") { cv.obj.scale.setScalar(0.01); E.tween(cv.obj, { scale: toScale }, { dur: 0.25 }); }
        continue;
      }
      const was = cv.where;
      place(cv, s);
      if (s.billboard) { cv.obj.position.copy(s.pos); continue; }
      const moved = cv.obj.position.distanceToSquared(s.pos) > 1e-6 || Math.abs(cv.obj.quaternion.angleTo(toQuat)) > 1e-3 || Math.abs(cv.obj.scale.x - toScale) > 1e-3;
      if (!moved && !E.tweens.has(cv.obj)) continue;
      if (instant) { E.tweens.delete(cv.obj); cv.obj.position.copy(s.pos); cv.obj.quaternion.copy(toQuat); cv.obj.scale.setScalar(toScale); continue; }
      const toTrick = s.where === "trick" && was !== "trick";
      E.tween(cv.obj, { pos: s.pos, quat: toQuat, scale: toScale }, { dur: toTrick ? 0.55 : 0.25, arc: toTrick ? 0.8 : 0 });
      if (toTrick) E.sfx.flick();
    }
    billboards = [...vis.values()].filter((c) => c.billboard);

    // Effekte
    if (!instant && !fresh) {
      const played = S.trick.length > (last.S?.trick.length ?? 0) && !S.pause ? S.trick[S.trick.length - 1] : resolved ? S.lastTrick.cards[S.lastTrick.cards.length - 1] : null;
      if (played) {
        const st = seats.get(played.pid);
        const at = E.onRing(st.a, TRICK_R).setY(0.4);
        if (played.card.k === "dragon") { E.burst(at, { n: 120, up: 3, life: 1.2, size: 0.18, gravity: 0.5 }); E.sfx.fire(); }
        if (played.card.k === "fairy") { E.burst(at, { colors: ["#ffd6ef", "#c8a6f2", "#ffffff"], n: 80, up: 2.5, life: 1.4, gravity: -1 }); E.sfx.chime(); }
        if (played.card.k === "Z" || played.as === "Z") flashOrb("#ffcf7a", 0.6);
      }
      if (resolved) {
        if (S.lastTrick.bomb) { E.burst(new THREE.Vector3(0, 0.5, 0), { colors: ["#ffb347", "#ff6a2b", "#ffe08a", "#444"], n: 180, speed: 4, up: 3, life: 1.2, size: 0.2, gravity: -3 }); E.sfx.boom(); E.shake(0.35); flashOrb("#ff6a2b", 1); }
        else { flashOrb(api.color(S.lastTrick.winner), 1); E.sfx.chime(0.05); }
      }
      if (collected && !last.lastTrick.bomb) E.sfx.slide();
      if (newRound) E.sfx.slide();
    }

    // Trumpf-Schild & Deck
    deckBox.visible = S.phase !== "lobby";
    const dh = 0.18;
    deckBox.scale.y = dh; deckBox.position.copy(DECK).setY(dh / 2);
    const ttxt = S.phase === "trump" ? "Trumpf wird bestimmt …" : S.trump ? `Trumpf: ${SUIT_NAME[S.trump]}` : "Kein Trumpf";
    if (trumpLabel?.userData.text !== ttxt) {
      E.disposeSprite(trumpLabel);
      trumpLabel = E.label([ttxt], { w: 1.9 });
      trumpLabel.userData.text = ttxt;
      trumpLabel.position.copy(TRUMP).add(new THREE.Vector3(0, 0.45, 1.0));
      scene.add(trumpLabel);
    }
    if (S.trump) orbTarget.set(SUIT_LIGHT[S.trump]); else if (!orbPulse) orbTarget.set("#7fd3d0");

    // Avatare & Schilder
    const ids = new Set();
    for (const p of S.players) {
      if (p.id === v.pid) continue;
      ids.add(p.id);
      const st = seats.get(p.id);
      const av = E.avatarFor(p, api.color(p.id), api.photo(p.name));
      av.group.position.copy(E.onRing(st.a, R + 1.25));
      av.group.rotation.y = st.theta + PI;
      av.group.scale.setScalar(camera.aspect < 1 ? 1.45 : 1);
      av.turn = S.current === p.id;
      const bidTxt = p.bid == null ? (S.phase === "bid" ? (S.current === p.id ? "überlegt …" : "wartet") : "") : S.phase === "bid" ? `sagt ${p.bid}` : `${p.tricks}/${p.bid} Stiche`;
      const hit = p.bid != null && p.tricks === p.bid && S.phase !== "bid";
      av.setLabel([`${p.name}${p.bot ? " 🤖" : ""}  ${p.score} P`, `${bidTxt}${S.dealer === p.id ? " · Geber" : ""}${p.online || p.bot ? "" : " · offline"}`], { turn: av.turn, good: hit && !av.turn });
    }
    E.dropAvatarsExcept(ids);

    // Spielende: Krone für den Sieger
    if (S.phase === "over" && last.overDone !== S.round && !fresh) {
      last.overDone = S.round;
      const best = Math.max(...S.players.map((p) => p.score));
      const winners = S.players.filter((p) => p.score === best);
      celebrateUntil = E.clock + 2.6;
      E.sfx.fanfare();
      for (const w of winners) {
        if (w.id === v.pid) { E.confetti(camera.position.clone().add(new THREE.Vector3(0, -1.2, -3))); crownAt(camera.position.clone().add(new THREE.Vector3(0, 0.3, -4)), "Du gewinnst!"); }
        else { const a = E.avatars.get(w.id); if (a) { E.confetti(a.group.position.clone().setY(2.6)); crownAt(a.group.position.clone().setY(3.3), ""); } }
      }
    }
    if (S.phase !== "over" && crown) { crown.forEach((c) => E.disposeSprite(c)); crown = null; }

    last.pause = S.pause; last.lastTrick = S.lastTrick; last.round = S.round; last.phase = S.phase;
    E.setPickables([...vis.values()].filter((c) => c.obj.userData.pick).map((c) => c.obj));
  }
  function crownAt(pos, text) {
    const sp = E.bigSprite("👑", { size: 300, w: text ? 2.6 : 1.6, h: text ? 2.6 : 1.6, stroke: false, sub: text });
    sp.position.copy(pos);
    scene.add(sp);
    (crown ??= []).push(sp);
  }

  E.onFrame((dt, t) => {
    orb.position.y = ORB.y + Math.sin(t * 1.3) * 0.06;
    orb.rotation.y += dt * 0.3;
    orbCol.lerp(orbTarget, clamp(dt * 3, 0, 1));
    if (orbPulse > 0) orbPulse = Math.max(0, orbPulse - dt * 0.7);
    core.material.color.copy(orbCol);
    orbLight.color.copy(orbCol);
    orbLight.intensity = 8 + orbPulse * 30 + Math.sin(t * 2) * 1.5;
    core.scale.setScalar(1 + orbPulse * 0.35 + Math.sin(t * 2.2) * 0.03);
    glowSprite.material.color.copy(orbCol);
    for (const b of billboards) b.obj.lookAt(camera.position);
    if (crown) crown.forEach((c, i) => { c.position.y += Math.sin(t * 2.5 + i) * 0.002; });
  });
  E.relayout.fn = () => last.S && layout(last.S, last.v);
  E.onResize(() => last.S && layout(last.S, last.v, true));

  return {
    update(S, v) { const first = !last.S; last.S = S; last.v = v; if (first) E.resize(); layout(S, v, first); },
    setInsets(b) { E.setInsets(b); },
    setSound(on) { E.sound.on = on; },
    get celebrating() { return E.clock < celebrateUntil; },
    show: E.show,
    screenOf(kind, id) { const c = [...vis.values()].find((x) => x.obj.userData.pick?.kind === kind && x.obj.userData.pick.id === id); return c ? E.screenOf(c.obj) : null; },
  };
}
