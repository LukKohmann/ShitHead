// Cambio in 3D – grüner Filztisch, jeder hat seine verdeckten Karten vor sich. Nur Darstellung & Eingabe.
import { createEngine, THREE, PI, hash, clamp, roundRect } from "./kr-3d.js";

const DECK = new THREE.Vector3(-1.05, 0, -0.15);
const PILE = new THREE.Vector3(1.05, 0, -0.15);

export function createTable3D(host, api) {
  const E = createEngine(host, {
    theme: { bg: "#06201f", felt: ["#1f7a74", "#145a56", "#0a3533"], line: "rgba(227,176,75,.55)", rim: "#5a3a1c", base: "#2a1a0e", floor: "#061716", words: "rgba(227,176,75,.14)", lamp: "#ffe6bd", fill: "#9fe0d6", sky: "#fff3df", ground: "#0b2523", hint: "#5ec2b7" },
    portraitLookZ: -1.1,
    onPick: (p) => api.onPick(p), onSwipe: () => api.onCancel(), onDrop: (a, b) => api.onDrop(a, b), dragKinds: ["held"],
  });
  const { scene, camera, handGroup, W, H, R } = E;

  // ---------------------------------------------------------------- Karten
  const faceCache = new Map();
  const faceTex = (c) => {
    if (!faceCache.has(c.id)) faceCache.set(c.id, E.svgCardTexture(api.face(c), "#fbf7ef"));
    return faceCache.get(c.id);
  };
  const backTex = E.canvasTexture(320, 448, (g, w, h) => {
    g.fillStyle = "#fbf7ef"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#6e1c27"; roundRect(g, 13, 13, w - 26, h - 26, 16); g.fill();
    g.save(); roundRect(g, 13, 13, w - 26, h - 26, 16); g.clip();
    g.strokeStyle = "rgba(227,176,75,.35)"; g.lineWidth = 3;
    for (let x = -h; x < w + h; x += 22) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + h, h); g.stroke(); g.beginPath(); g.moveTo(x + h, 0); g.lineTo(x, h); g.stroke(); }
    g.restore();
    g.fillStyle = "#6e1c27"; g.beginPath(); g.arc(w / 2, h / 2, 66, 0, PI * 2); g.fill();
    g.strokeStyle = "#e3b04b"; g.lineWidth = 6; g.beginPath(); g.arc(w / 2, h / 2, 58, 0, PI * 2); g.stroke();
    g.fillStyle = "#e3b04b"; g.beginPath(); g.arc(w / 2, h / 2, 38, 0, PI * 2); g.fill();
  });
  const card = (c) => new E.CardVis(c ? faceTex(c) : null, backTex);

  // Stapel und Ablage-Unterlage (auch Ziel zum Ablegen)
  const deckBox = new THREE.Mesh(new THREE.BoxGeometry(W, 1, H), [0, 1, 2, 3, 4, 5].map((i) => new THREE.MeshStandardMaterial(i === 2 ? { map: backTex } : { color: "#efe8da" })));
  deckBox.castShadow = true; deckBox.receiveShadow = true; scene.add(deckBox);
  const padMat = new THREE.MeshBasicMaterial({ color: "#e3b04b", transparent: true, opacity: 0.0, depthWrite: false });
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.35, H * 1.3), padMat);
  pad.rotation.x = -PI / 2; pad.position.copy(PILE).setY(0.004); scene.add(pad);
  const padRing = new THREE.Mesh(new THREE.RingGeometry(0.78, 0.86, 48), new THREE.MeshBasicMaterial({ color: "#e3b04b", transparent: true, opacity: 0, depthWrite: false }));
  padRing.rotation.x = -PI / 2; padRing.position.copy(PILE).setY(0.006); scene.add(padRing);
  const deckRing = padRing.clone(); deckRing.material = padRing.material.clone(); deckRing.position.copy(DECK).setY(0.006); scene.add(deckRing);

  // Cambio-Licht: der ganze Tisch glüht rot, sobald jemand Cambio gerufen hat
  const cambioLight = new THREE.PointLight("#ff4a5c", 0, 14, 1.4);
  cambioLight.position.set(0, 3.2, 0); scene.add(cambioLight);
  let cambioOn = false;
  const rim = scene.children.find((o) => o.geometry?.type === "TorusGeometry");
  const rimBase = rim?.material.color.clone();

  // ---------------------------------------------------------------- Zustand → Szene
  const vis = new Map();
  const last = { S: null, v: null, lastN: null, phase: null, round: null };
  let revealUntil = 0;
  let trophies = [];

  const seatData = (S, v) => {
    const seats = E.seatsOf(S.players, v.pid);
    return { seats, avatarHead: (id) => { const a = E.avatars.get(id); return a ? a.head.getWorldPosition(new THREE.Vector3()) : camera.position.clone(); } };
  };
  const lookQuat = (pos, target) => { const o = new THREE.Object3D(); o.position.copy(pos); o.lookAt(target); return o.quaternion.clone(); };

  function specs(S, v) {
    const out = new Map();
    const { seats, avatarHead } = seatData(S, v);
    const pw = S.power, mode = v.mode;
    const portrait = camera.aspect < 1;
    for (const p of S.players) {
      const st = seats.get(p.id);
      const mine = p.id === v.pid;
      const sc = mine ? (portrait ? 1.18 : 1) : portrait ? 0.78 : 0.82;
      const rad = mine ? (portrait ? R - 1.75 : R - 1.95) : R - 1.55;
      const C = E.onRing(st.a, rad), u = E.onRing(st.a, 1), t = E.tangent(st.a).multiplyScalar(-1);
      const cols = Math.max(1, p.rows[0]?.length ?? 0, p.rows[1]?.length ?? 0);
      const gx = W * sc * 1.14, gy = H * sc * 1.1;
      p.rows.forEach((row, r) => row.forEach((slot, c) => {
        if (!slot) return;
        const key = `${p.id}:${slot.k}`;
        const base = C.clone().addScaledVector(t, (c - (cols - 1) / 2) * gx).addScaledVector(u, (r - 0.5) * gy).setY(0.012);
        const up = !!slot.card;
        let pos = base, quat = E.qFlat(st.theta, up, 0), scale = sc;
        if (pw?.looking?.includes(key)) {
          // Jemand schaut die Karte gerade an: sie kippt zu ihm hoch (bei mir kommt sie ganz nah heran)
          if (pw.pid === v.pid) { pos = base.clone().lerp(camera.position, 0.3); scale = Math.max(sc, 1.05); quat = lookQuat(pos, camera.position); }
          else { const eye = avatarHead(pw.pid); pos = base.clone().lerp(new THREE.Vector3(eye.x, 0, eye.z), 0.14).setY(0.8 * sc); quat = lookQuat(pos, eye); }
        } else if (S.phase === "memorize" && mine && up) {
          pos = base.clone().add(new THREE.Vector3(0, 0.55, 0.15)); quat = lookQuat(pos, camera.position);
        } else if (up && S.phase !== "scoring") pos = base.clone().setY(0.3); // falsch angetippt: kurz für alle offen
        const id = (o) => o && `${o.owner}:${o.key}` === key;
        const sel = pw?.pid === v.pid && (id(pw.own) || id(pw.other));
        const picked = pw && pw.pid !== v.pid && pw.stage === "pick" && (id(pw.own) || id(pw.other));
        const locked = mode?.lockOthers && !mine && S.cambio?.by === p.id;
        const can = !!mode && !locked && ((mine && mode.mine) || (!mine && mode.others));
        if (sel || picked) pos = pos.clone().setY(Math.max(pos.y, 0.18));
        out.set(`s:${key}`, { card: slot.card, world: true, pos, quat, scale, where: "slot", owner: p.id,
          pick: can ? { kind: "slot", owner: p.id, key: slot.k } : null, glow: sel || picked ? "gold" : can ? "hint" : null, dim: p.gone });
      }));
      // Andere halten eine gezogene Karte
      if (!mine && S.turn?.pid === p.id && S.turn.holding) {
        const pos = E.onRing(st.a, R + 0.35, 1.45 * (portrait ? 1.3 : 1));
        out.set(`ho:${p.id}`, { card: null, world: true, pos, quat: lookQuat(pos, new THREE.Vector3(0, 6, 0)).multiply(E.qY(PI)), scale: 0.8, where: "held", owner: p.id });
      }
    }
    // Ablage: die obersten Karten offen
    const n = S.discard.length;
    S.discard.forEach((c, i) => {
      const top = i === n - 1;
      out.set(`d:${c.id}`, { card: c, world: true, pos: PILE.clone().add(new THREE.Vector3((hash(c.id) - 0.5) * 0.12, 0.012 + i * 0.008, (hash(c.id + 7) - 0.5) * 0.12)), quat: E.qFlat(0, true, (hash(c.id) - 0.5) * 0.4), where: "pile",
        pick: top && v.pileAct ? { kind: "pile" } : null, glow: top && v.pileAct ? (v.holdingMine ? "hint" : "hint") : null });
    });
    // Meine gezogene Karte – vor mir in der Hand, zum Wischen
    if (v.drawn) {
      const { vh, vw, pxToWorld, d, insetBottom } = E.handFrame();
      const hs = Math.min(0.72, (vh * (portrait ? 0.16 : 0.27)) / H);
      const ch = H * hs;
      const x = Math.min(vw * 0.3, vw / 2 - W * hs * 0.6);
      const y = -vh / 2 + insetBottom * pxToWorld + ch / 2 + 0.04;
      out.set(`h:${v.drawn.id}`, { card: v.drawn, world: false, pos: new THREE.Vector3(x, y, -d), quat: E.qZ(portrait ? 0 : -0.08), scale: hs, where: "hand", pick: { kind: "held" }, glow: "gold" });
    }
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
    cv.setFace(s.card ? faceTex(s.card) : null);
  }
  const snapshot = (cv) => { const w = E.worldOf(cv.obj); return { p: w.p, q: w.q, s: w.s }; };

  function layout(S, v, instant = false) {
    const fresh = instant;
    const { seats } = seatData(S, v);
    const out = specs(S, v);
    // Wo lag alles vorher? (für fliegende Karten)
    const before = new Map();
    for (const [k, cv] of vis) before.set(k, snapshot(cv));
    const prevHeld = [...before.keys()].find((k) => k.startsWith("h:") || k.startsWith("ho:"));
    const src = new Map(); // Schlüssel → Startpunkt
    const ev = S.last && S.last.n !== last.lastN && last.lastN != null && !fresh ? S.last : null;
    const top = S.discard[S.discard.length - 1];
    const deckFrom = { p: DECK.clone().setY(0.2), q: E.qFlat(0, false), s: 1 };
    const pileFrom = { p: PILE.clone().setY(0.1), q: E.qFlat(0, true), s: 1 };
    if (ev) {
      const [k1, k2] = ev.keys.map((k) => `s:${k}`);
      if (ev.kind === "swap" && k2) { if (before.has(k2)) src.set(k1, before.get(k2)); if (before.has(k1)) src.set(k2, before.get(k1)); E.sfx.slide(); E.sfx.slide(0.12); }
      else if (ev.kind === "draw") {
        src.set(k1, (prevHeld && before.get(prevHeld)) || (ev.from === "discard" ? pileFrom : deckFrom));
        if (top && before.has(k1)) src.set(`d:${top.id}`, before.get(k1));
        E.sfx.slide(); E.sfx.flick(0.15);
      } else if (ev.kind === "snap") { if (top && before.has(k1)) src.set(`d:${top.id}`, before.get(k1)); E.sfx.chime(); }
      else if (ev.kind === "give" && k2) { if (before.has(k1)) src.set(k2, before.get(k1)); E.sfx.slide(); }
      else if (ev.kind === "penalty") { src.set(k1, deckFrom); E.sfx.womp(); }
      else if (ev.kind === "peek") E.sfx.flick();
    }
    if (S.last) last.lastN = S.last.n;

    // Verschwundene Karten
    for (const [key, cv] of vis) {
      if (out.has(key)) continue;
      vis.delete(key);
      E.scene.attach(cv.obj);
      if (instant || fresh) { cv.dispose(); continue; }
      if (key.startsWith("s:") && ev?.kind === "snap") {
        // richtig angetippt: Karte fliegt auf die Ablage, Funken
        E.burst(cv.obj.position.clone().setY(0.4), { colors: ["#e3b04b", "#fff2c2", "#5ec2b7"], n: 70, up: 2.4, life: 1, gravity: -3 });
        cv.dispose(); continue;
      }
      if (key.startsWith("s:") && (ev?.kind === "give")) { cv.dispose(); continue; }
      if (key.startsWith("h:") || key.startsWith("ho:")) { cv.dispose(); continue; } // die neue Karte übernimmt den Flug
      if (key.startsWith("d:") && cv.obj.position.y < 0.05 && S.discard.length) { cv.dispose(); continue; } // untere Ablagekarten
      E.tween(cv.obj, { scale: 0.01 }, { dur: 0.2, done: () => cv.dispose() });
    }

    // Neue und bewegte Karten
    let stagger = 0;
    for (const [key, s] of out) {
      let cv = vis.get(key);
      const toScale = s.scale ?? 1;
      let from = src.get(key) ?? null;
      if (!cv) {
        cv = card(s.card);
        vis.set(key, cv);
        if (!from && !instant && !fresh) {
          if (key.startsWith("h:")) { from = S.turn?.from === "discard" ? (before.get(`d:${v.drawn.id}`) ?? pileFrom) : { ...deckFrom }; E.sfx.flick(); }
          else if (key.startsWith("ho:")) from = S.turn?.from === "discard" ? pileFrom : deckFrom;
          else if (key.startsWith("d:") && s.pos.y > 0.012 + (S.discard.length - 1) * 0.008 - 1e-4) { from = prevHeld ? before.get(prevHeld) : deckFrom; E.sfx.flick(); }
        }
        if (from) {
          E.scene.add(cv.obj);
          cv.obj.position.copy(from.p); cv.obj.quaternion.copy(from.q); cv.obj.scale.setScalar(from.s * (s.world ? 1 : 1));
          place(cv, s);
          if (!s.world) { handGroup.attach(cv.obj); }
          E.tween(cv.obj, { pos: s.pos, quat: s.quat, scale: toScale }, { dur: 0.6, arc: s.world ? 0.8 : 0, delay: 0.04 * stagger++ });
          continue;
        }
        place(cv, s);
        cv.obj.position.copy(s.pos); cv.obj.quaternion.copy(s.quat); cv.obj.scale.setScalar(toScale);
        if (!instant && !fresh) { cv.obj.scale.setScalar(0.01); E.tween(cv.obj, { scale: toScale }, { dur: 0.25 }); }
        continue;
      }
      const wasUp = cv.hasFace;
      place(cv, s);
      if (from) {
        E.scene.attach(cv.obj);
        cv.obj.position.copy(from.p); cv.obj.quaternion.copy(from.q);
        if (!s.world) handGroup.attach(cv.obj);
        E.tween(cv.obj, { pos: s.pos, quat: s.quat, scale: toScale }, { dur: 0.65, arc: 0.9, delay: 0.05 * stagger++ });
        continue;
      }
      const moved = cv.obj.position.distanceToSquared(s.pos) > 1e-6 || Math.abs(cv.obj.quaternion.angleTo(s.quat)) > 1e-3 || Math.abs(cv.obj.scale.x - toScale) > 1e-3;
      if (!moved) continue;
      if (instant) { E.tweens.delete(cv.obj); cv.obj.position.copy(s.pos); cv.obj.quaternion.copy(s.quat); cv.obj.scale.setScalar(toScale); continue; }
      const flip = wasUp !== cv.hasFace;
      const order = flip && S.phase === "scoring" ? S.players.findIndex((p) => p.id === cv.owner) : 0;
      E.tween(cv.obj, { pos: s.pos, quat: s.quat, scale: toScale }, { dur: flip ? 0.55 : 0.35, arc: flip ? 0.5 : 0, delay: order * 0.35 + (flip ? hash(key.length + stagger++) * 0.15 : 0) });
      if (flip && S.phase === "scoring") E.sfx.flick(order * 0.35);
    }

    // Stapel
    deckBox.visible = S.deckCount > 0;
    const dh = Math.max(0.02, S.deckCount * 0.006);
    deckBox.scale.y = dh; deckBox.position.copy(DECK).setY(dh / 2);
    deckBox.userData.pick = v.canDraw ? { kind: "deck" } : null;
    pad.userData.pick = v.pileAct ? { kind: "pile" } : null;
    deckRing.material.opacity = v.canDraw ? 0.9 : 0;
    padRing.material.opacity = v.pileAct ? 0.9 : 0;

    // Avatare
    const ids = new Set();
    for (const p of S.players) {
      if (p.id === v.pid) continue;
      ids.add(p.id);
      const st = seats.get(p.id);
      const av = E.avatarFor(p, api.color(p.id), api.photo(p.name));
      av.group.position.copy(E.onRing(st.a, R + 1.25));
      av.group.rotation.y = st.theta + PI;
      av.group.scale.setScalar(camera.aspect < 1 ? 1.45 : 1);
      av.turn = S.current === p.id && S.phase === "playing";
      av.body.material.opacity = p.gone ? 0.35 : 1; av.body.material.transparent = p.gone;
      const res = S.phase === "scoring" ? S.result?.rows.find((r) => r.pid === p.id) : null;
      const win = res && S.result.winners.includes(p.id);
      let sub = "";
      if (res) sub = `${res.score > 0 ? "+" : ""}${res.score} diese Runde`;
      else if (p.gone) sub = "raus";
      else if (S.snap?.claims?.[p.id]) sub = "Hab ich!";
      else if (S.power?.pid === p.id) sub = api.powerName(S.power.kind);
      else if (S.turn?.pid === p.id && S.turn.holding) sub = "hält eine Karte";
      else if (av.turn) sub = "ist dran";
      if (S.cambio?.by === p.id && !res) sub = `Cambio!${sub ? " · " + sub : ""}`;
      if (!p.online) sub += `${sub ? " · " : ""}offline`;
      av.setLabel([`${p.name}  ${p.total}`, sub], { turn: av.turn && !S.cambio, bad: S.cambio?.by === p.id && !res, good: !!win });
    }
    E.dropAvatarsExcept(ids);

    // Cambio gerufen
    const nowCambio = !!S.cambio && S.phase === "playing";
    if (nowCambio && !cambioOn && !fresh) {
      E.sfx.gong();
      const a = E.avatars.get(S.cambio.by);
      E.burst(a ? a.group.position.clone().setY(2.4) : new THREE.Vector3(0, 1, 3), { colors: ["#ff4a5c", "#e3b04b", "#fff2c2"], n: 120, up: 3.5, life: 1.4, gravity: -4 });
    }
    cambioOn = nowCambio;

    // Aufdecken am Rundenende
    if (S.phase === "scoring" && last.phase !== "scoring" && !fresh) {
      revealUntil = E.clock + 1.2 + S.players.length * 0.35;
      const winners = S.result?.winners ?? [];
      setTimeout(() => {
        if (last.S?.phase !== "scoring") return;
        E.sfx.fanfare();
        for (const w of winners) {
          if (w === v.pid) { E.confetti(camera.position.clone().add(new THREE.Vector3(0, -1.2, -3))); trophyAt(camera.position.clone().add(new THREE.Vector3(0, 0.3, -4)), "Du gewinnst die Runde!"); }
          else { const a = E.avatars.get(w); if (a) { E.confetti(a.group.position.clone().setY(2.6)); trophyAt(a.group.position.clone().setY(3.3 * (camera.aspect < 1 ? 1.4 : 1)), ""); } }
        }
      }, (0.8 + S.players.length * 0.35) * 1000);
    }
    if (S.phase !== "scoring" && trophies.length) { trophies.forEach((t) => E.disposeSprite(t)); trophies = []; }

    last.phase = S.phase; last.round = S.round;
    E.setPickables([...[...vis.values()].filter((c) => c.obj.userData.pick).map((c) => c.obj), deckBox, pad].filter((o) => o.userData.pick));
  }
  function trophyAt(pos, text) {
    const sp = E.bigSprite("🏆", { size: 280, w: text ? 2.6 : 1.5, h: text ? 2.6 : 1.5, stroke: false, sub: text });
    sp.position.copy(pos); scene.add(sp); trophies.push(sp);
  }

  E.onFrame((dt, t) => {
    const k = cambioOn ? 1 : 0;
    cambioLight.intensity += ((cambioOn ? 18 + Math.sin(t * 4) * 8 : 0) - cambioLight.intensity) * clamp(dt * 4, 0, 1);
    if (rim) rim.material.color.lerp(k ? new THREE.Color("#8a1f2c") : rimBase, clamp(dt * 2, 0, 1));
    padRing.rotation.z += dt * 0.6; deckRing.rotation.z -= dt * 0.6;
    for (const tr of trophies) tr.position.y += Math.sin(t * 2.5) * 0.002;
  });
  E.relayout.fn = () => last.S && layout(last.S, last.v);
  E.onResize(() => last.S && layout(last.S, last.v, true));

  return {
    update(S, v) { const first = !last.S; last.S = S; last.v = v; if (first) E.resize(); layout(S, v, first); },
    setInsets(b) { E.setInsets(b); },
    setSound(on) { E.sound.on = on; },
    get revealing() { return E.clock < revealUntil; },
    show: E.show,
    screenOf(kind, id) {
      if (kind === "deck") return E.screenOf(deckBox);
      if (kind === "pile") return E.screenOf(pad);
      const c = kind === "held" ? [...vis.entries()].find(([k]) => k.startsWith("h:"))?.[1] : vis.get(`s:${id}`);
      return c ? E.screenOf(c.obj) : null;
    },
  };
}
