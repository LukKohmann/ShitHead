import { GAME_NAME, RULES, ALL_RANKS as RANKS, FUNCTIONS, canPlay as canPlayCfg, fnOf, alwaysPlayable, defaultSettings, rankName, requirementText, rankValue, nameKey, cleanName, validName, PIN_RE } from "./sh-cards.js";
import { cardFaceSVG } from "./sh-cardart.js";
import { photoFor, sharedName, setSharedName, takePendingAuth } from "./account.js";
import { winterOn, startSnow, screenSplat, throwBall, sounds } from "./winter.js";
import { gagFor, playGag, chatBubble, chatPanelHTML, directionFlash } from "./fun.js";
import { NAT_INFO } from "./chat.js";

// ------------------------------------------------------------------ Grundlagen
const $app = document.getElementById("app");
const $toasts = document.getElementById("toasts");

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};
function makeId(n = 20) {
  const a = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  return [...crypto.getRandomValues(new Uint8Array(n))].map((x) => a[x % a.length]).join("");
}
const pid = store.get("sh_pid") || (() => { const id = makeId(); store.set("sh_pid", id); return id; })();
let myName = sharedName();
if (store.get("sh_portrait") === "1") document.body.classList.add("portrait-ok");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const roomFromUrl = () => (new URLSearchParams(location.search).get("r") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
const touchUI = matchMedia("(pointer: coarse)").matches;

let room = roomFromUrl();
let ws = null, wsOpen = false, retry = 0, everConnected = false;
let S = null, lastLogN = null;
const ui = { sheet: null, sel: new Set(), swapPick: null, order: [], custom: false, draft: null, f: {}, nameInfo: null, authErr: null };
let pendingAuth = null; // Name + PIN für das erste „hello“ (kommt von der Startseite, wird nie gespeichert)
const cfg = () => S?.settings ?? defaultSettings();
const canPlay = (r, pile) => canPlayCfg(r, pile, cfg());
const anim = { lastN: 0, fresh: null, rects: null, seenHand: null };
const COLORS = ["#f2c14e", "#7fd1c7", "#f28c6b", "#b59cf5"];

// ------------------------------------------------------------------ Verbindung
function connect() {
  if (!room) return;
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/ws/shithead/${room}`);
  ws.onopen = () => { wsOpen = true; retry = 0; everConnected = true; ws.send(JSON.stringify({ type: "hello", pid, ...(pendingAuth ?? {}) })); render(); };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.type === "state") onState(m.state);
    else if (m.type === "error") toast(m.msg, "error");
    else if (m.type === "autherr") {
      pendingAuth = null; ui.authErr = m.msg;
      if (S && S.phase !== "lobby" && !me()) ui.sheet = { type: "login" };
      render();
      if (!$app.querySelector(".authhint")) toast(m.msg, "error");
    }
    else if (m.type === "authok") {
      pendingAuth = null; ui.authErr = null; myName = m.name; setSharedName(m.name);
      if (ui.sheet?.type === "login") ui.sheet = null;
      if (m.created) toast(`Willkommen, ${m.name}! Merk dir deine PIN gut.`);
      render();
    }
    else if (m.type === "replaced") { toast(m.msg, "error"); goHome(); }
    else if (m.type === "boards") { ui.sheet = { type: "boards", groups: m.groups }; render(); }
    else if (m.type === "chat") onChat(m);
    else if (m.type === "chatlog") { chatLog.length = 0; for (const x of m.list ?? []) logChat(x); if (ui.chatOpen) render(); }
    else if (m.type === "throw") onThrow(m.from, m.to);
  };
  ws.onclose = () => { wsOpen = false; if (!room) return; render(); setTimeout(connect, Math.min(8000, 800 * 2 ** retry++)); };
}
function send(type, data = {}) {
  if (!wsOpen) { toast("Keine Verbindung – versuche es gleich nochmal.", "error"); return; }
  ws.send(JSON.stringify({ type, ...data }));
}
setInterval(() => { if (wsOpen) ws.send(JSON.stringify({ type: "ping" })); }, 25000);

function onState(st) {
  const prev = S;
  S = st;
  const fresh = lastLogN == null ? [] : st.log.filter((l) => l.n > lastLogN);
  lastLogN = st.log.length ? st.log[st.log.length - 1].n : (lastLogN ?? 0);
  anim.freshLog = fresh.filter((l) => !l.to && ["good", "bad", "big", "win", "burn", "skip", "play"].includes(l.kind)).length > 0;
  anim.fresh = st.last && st.last.n !== anim.lastN && anim.lastN ? st.last : null;
  if (st.last) anim.lastN = st.last.n;
  if (fresh.some((l) => l.kind === "burn")) anim.burn = true;
  // Auswahl bereinigen
  const ids = new Set([...st.hand, ...(me()?.up ?? []).filter(Boolean)].map((c) => c.id));
  for (const id of [...ui.sel]) if (!ids.has(id)) ui.sel.delete(id);
  if (st.phase !== "swap") ui.swapPick = null;
  if (prev && st.current === pid && prev.current !== pid) navigator.vibrate?.(60);
  if (snowOn && st.phase === "playing" && prev?.phase !== "playing" && !store.get("sh_snowtip")) { store.set("sh_snowtip", "1"); setTimeout(() => toast("Tipp: Tipp auf einen Mitspieler, um ihn mit einem Schneeball abzuwerfen ❄️ (abschaltbar im Menü)"), 1500); }
  if (prev?.phase === "playing" && st.phase === "playing" && (prev.dir ?? 1) !== (st.dir ?? 1)) setTimeout(() => directionFlash(st.dir, soundOn), 350);
  render();
}

// ------------------------------------------------------------------ Helfer
const me = () => S?.players.find((p) => p.id === pid);
const pname = (id) => (id === pid ? "Du" : S?.players.find((p) => p.id === id)?.name ?? "?");
const isHost = () => S?.hostId === pid;
// Wer ist nach dem aktuellen Spieler dran? (wie auf dem Server: Richtung, Fertige überspringen)
function nextAfter(id) {
  if (!S || !id) return null;
  const n = S.players.length, i = S.players.findIndex((p) => p.id === id), dir = S.dir === -1 ? -1 : 1;
  for (let k = 1; k <= n; k++) { const p = S.players[(((i + k * dir) % n) + n) % n]; if (!p.out && !p.gone) return p.id; }
  return id;
}
const dirArrow = () => (S?.dir === -1 ? "↺" : "↻");
const myTurn = () => S?.phase === "playing" && S.current === pid;
const colorOf = (id) => COLORS[Math.max(0, S.players.findIndex((p) => p.id === id)) % COLORS.length];
const byRank = (a, b) => rankValue(a.r) - rankValue(b.r) || a.s.localeCompare(b.s);
// Standard-Sortierung: normale Karten aufsteigend, Karten die immer gehen (z. B. 2, 3, 10) rechts gesammelt
const sortKey = (c) => (alwaysPlayable(c.r, cfg()) ? 100 : 0) + rankValue(c.r);
const bySmart = (a, b) => sortKey(a) - sortKey(b) || a.s.localeCompare(b.s);

// Handkarten in der Reihenfolge des Spielers (frei sortierbar) – neue Karten kommen an ihre sortierte Stelle
function orderedHand() {
  const hand = S.hand.slice();
  if (!ui.custom) { const out = hand.sort(bySmart); ui.order = out.map((c) => c.id); return out; }
  const byId = new Map(hand.map((c) => [c.id, c]));
  const out = ui.order.filter((id) => byId.has(id)).map((id) => byId.get(id));
  for (const c of hand.filter((x) => !ui.order.includes(x.id)).sort(bySmart)) {
    const at = out.findIndex((x) => bySmart(c, x) < 0);
    out.splice(at < 0 ? out.length : at, 0, c);
  }
  ui.order = out.map((c) => c.id);
  return out;
}

function source() {
  const m = me();
  if (!m) return null;
  if (S.hand.length) return "hand";
  if (m.up.some(Boolean)) return "up";
  if (m.down.some(Boolean)) return "down";
  return null;
}
function playablePool() {
  const src = source();
  if (src === "hand") return S.hand;
  if (src === "up") return me().up.filter(Boolean);
  return [];
}
const mustPickUp = () => myTurn() && source() !== "down" && S.pileCount > 0 && !playablePool().some((c) => canPlay(c.r, S.pile));

function toast(text, kind = "info") {
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.textContent = text;
  $toasts.appendChild(el);
  while ($toasts.children.length > 3) $toasts.firstChild.remove();
  setTimeout(() => el.remove(), kind === "error" ? 3200 : 2600);
}

function face(c, cls = "", attrs = "") {
  return `<span class="pc up ${cls}" data-cid="${c.id}" ${attrs}>${cardFaceSVG(c)}</span>`;
}
function back(cls = "", attrs = "") {
  return `<span class="pc down ${cls}" ${attrs}><span class="back"></span></span>`;
}
// Feste Foto-Avatare für bestimmte Namen (Groß-/Kleinschreibung egal)
function avatar(id, name) {
  const photo = photoFor(name);
  if (photo) return `<span class="av photo" style="--c:${colorOf(id)};background-image:url('${photo}')" role="img" aria-label="${esc(name)}"></span>`;
  return `<span class="av" style="--c:${colorOf(id)}">${esc((name || "?").slice(0, 1).toUpperCase())}</span>`;
}

// ------------------------------------------------------------------ Rendern
// Neu zeichnen, ohne dass ein Eingabefeld den Fokus verliert (sonst geht am Handy die Tastatur wieder zu)
// ------------------------------------------------------------------ 3D-Ansicht (Ich-Perspektive)
const glOK = (() => { try { const c = document.createElement("canvas"); return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl"))); } catch { return false; } })();
let view3d = glOK && store.get("sh_view") !== "2d";
let snowOn = store.get("sh_snowballs") !== "0";
let soundOn = store.get("sh_sound") !== "0";
let scene3d = null, scene3dLoading = null;
// Winter-Special (24.–27.12.): leiser Schneefall über dem Tisch
const WINTER = winterOn();
if (WINTER) startSnow({ density: 0.3, z: 1 });
const stage = (() => { const d = document.createElement("div"); d.id = "stage3d"; d.style.display = "none"; document.body.prepend(d); return d; })();
const in3d = () => view3d && !!S && !!me() && ["swap", "playing", "over"].includes(S.phase);
function ensureScene() {
  if (scene3d || scene3dLoading) return;
  const fonts = Promise.race([Promise.all(["800 40px Cinzel", "700 13px 'Exo 2'"].map((f) => document.fonts?.load(f))).catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
  scene3dLoading = fonts.then(() => import("./sh-3d.js")).then((m) => {
    scene3d = m.createTable3D(stage, { face: cardFaceSVG, photo: photoFor, onPick: on3dPick, onSwipe: on3dSwipe,
      onPickup: (ev) => pickupGag(ev), snowOn: () => snowOn });
    scene3d.setSound(soundOn);
    window.__sh3d = scene3d; // für Tests
    window.__playable = () => [...view3dState().playable];
    window.__shS = () => S; window.__shV = () => view3dState();
    scene3dLoading = null;
    render();
  }).catch((e) => { console.error(e); view3d = false; scene3dLoading = null; toast("3D geht auf diesem Gerät nicht – zeige 2D.", "error"); render(); });
}
function view3dState() {
  const pool = playablePool();
  const playable = new Set(myTurn() ? pool.filter((c) => canPlay(c.r, S.pile)).map((c) => c.id) : []);
  const src = source();
  return {
    pid, hand: orderedHand(), sel: ui.sel, swapPick: ui.swapPick, playable,
    dimHand: myTurn() && src === "hand", dimUp: myTurn() && src === "up",
    canDrop: myTurn() && ui.sel.size > 0,
    color: colorOf, kakis: kakiOf,
  };
}
function on3dPick(pick) {
  if (!S) return;
  if (pick.kind === "avatar") { throwAt(pick.id); return; }
  if (S.phase === "swap") {
    if (pick.kind === "hand" || pick.kind === "up") swapTap(pick.kind, pick.id);
    render(); return;
  }
  if (S.phase !== "playing") return;
  if (pick.kind === "pile") { if (myTurn() && ui.sel.size) playSelected(); else if (mustPickUp()) toast("Nichts passt – tippe auf „Stapel aufnehmen“."); return; }
  if (pick.kind === "down") {
    if (!myTurn()) return toast(`${pname(S.current)} ist dran.`);
    if (source() !== "down") return toast("Verdeckte Karten kommen erst ganz zum Schluss.");
    send("playDown", { idx: pick.idx }); return;
  }
  tapCard(pick.id);
  render();
}
function on3dSwipe(pick) {
  if (S?.phase !== "playing") { render(); return; }
  const pool = playablePool();
  const card = pool.find((c) => c.id === pick.id);
  if (!card) { toast(source() === "up" ? "Erst deine offenen Karten." : "Diese Karte geht gerade nicht."); render(); return; }
  if (!myTurn()) { toast(`${pname(S.current)} ist dran.`); render(); return; }
  if (!canPlay(card.r, S.pile)) { toast(`${rankName(card.r)} passt nicht – gefordert: ${requirementText(S.pile, cfg())}.`, "error"); render(); return; }
  if (![...ui.sel].some((id) => pool.find((c) => c.id === id)?.r === card.r)) selectRank(card, pool, true);
  playSelected();
}

// ------------------------------------------------------------------ Lustiges: Aufnehm-Gags & Schnellchat
function anchor2d(id) {
  const el = $app.querySelector(`[data-seat="${id}"] .who`) ?? $app.querySelector(`[data-seat="${id}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, top: r.top };
}
function pickupGag(ev) {
  const kind = gagFor(ev.n, WINTER);
  const mine = ev.by === pid;
  setTimeout(() => {
    if (kind === "snow") {
      if (in3d() && scene3d?.throwSnow(ev.by, (meHit) => { if (meHit) screenSplat({ sound: soundOn }); else if (soundOn) sounds.splat(); })) return;
      if (mine) throwBall(innerWidth / 2, innerHeight * 0.45, { sound: soundOn, size: Math.min(innerWidth, innerHeight) * 0.55, text: "PLATSCH!" });
      else { const a = anchor2d(ev.by); if (a) throwBall(a.x, a.y, { sound: soundOn, size: 90, from: { x: innerWidth / 2, y: innerHeight + 30 } }); }
      return;
    }
    const a = mine ? null : in3d() ? scene3d?.anchorOf(ev.by) : anchor2d(ev.by);
    if (!mine && !a) return;
    playGag(kind, { x: a?.x, y: a?.y, me: mine, sound: soundOn, n: ev.n });
  }, mine ? 250 : 450);
}
let chatT = 0;
function sendChat(data) {
  const t = Date.now();
  if (t - chatT < 1300) { toast("Nicht so schnell 😄"); return false; }
  chatT = t;
  send("chat", data);
  return true;
}
// Verlauf (nur im Speicher; beim Beitreten schickt der Server die letzten geschriebenen Nachrichten)
const chatLog = [];
const myNat = () => me()?.nat ?? "de";
function logChat(m) {
  const p = S?.players.find((x) => x.id === m.pid);
  chatLog.push({ name: m.pid === pid ? "Du" : p?.name ?? "?", nat: p?.nat ?? "de", id: m.id, text: m.text, me: m.pid === pid });
  if (chatLog.length > 60) chatLog.shift();
}
function onChat(m) {
  logChat(m);
  if (ui.chatOpen) { render(); const l = $app.querySelector(".clog"); if (l) l.scrollTop = l.scrollHeight; }
  showChat(m.pid, m.id ? { id: m.id } : { text: m.text });
  if (in3d() && m.pid !== pid) scene3d?.emote?.(m.pid, m.id === "e1" || m.id === "e8" ? "laugh" : "talk", 1.4);
}
// Schneebälle: Figur antippen (3D) oder Platz antippen (2D). Im Menü abschaltbar.
let throwT = 0;
function throwAt(id) {
  if (!snowOn || id === pid || !S || S.phase === "lobby") return;
  const t = Date.now();
  if (t - throwT < 900) return;
  throwT = t;
  send("throw", { to: id });
}
function onThrow(from, to) {
  if (!snowOn || !S) return;
  const hitMe = () => screenSplat({ sound: soundOn });
  if (in3d() && scene3d) {
    if (soundOn) sounds.whoosh();
    scene3d.throwSnowball(from, to, hitMe);
    if (soundOn && to !== pid) setTimeout(() => sounds.splat(), 850);
    return;
  }
  const fromA = from === pid ? { x: innerWidth / 2, y: innerHeight + 30 } : anchor2d(from);
  if (to === pid) throwBall(innerWidth / 2, innerHeight * 0.45, { from: fromA ?? undefined, sound: soundOn, size: Math.min(innerWidth, innerHeight) * 0.5, text: "PLATSCH!" });
  else { const a = anchor2d(to); if (a) throwBall(a.x, a.y, { from: fromA ?? undefined, sound: soundOn, size: 80 }); }
}
function showChat(id, item) {
  const p = S?.players.find((x) => x.id === id);
  if (!p) return;
  if (id === pid) {
    const hb = $app.querySelector(in3d() ? ".hud-bottom" : ".seat.me .hand") ?? $app.querySelector(".seat.me");
    const r = hb?.getBoundingClientRect();
    chatBubble(item, { x: innerWidth / 2, y: r ? r.top - 8 : innerHeight * 0.7, name: "Du", sound: soundOn, nat: myNat() });
    return;
  }
  const a = in3d() ? scene3d?.anchorOf(id) : anchor2d(id);
  if (!a) return;
  // Ganz oben ist kein Platz über dem Schild → Blase seitlich daneben, Richtung Bildmitte
  const nat = p.nat ?? "de";
  if (a.top < 110) chatBubble(item, { x: a.x + (a.x < innerWidth / 2 ? 165 : -165), y: Math.max(8, a.top), name: p.name, sound: soundOn, below: true, side: true, nat });
  else chatBubble(item, { x: a.x, y: a.top - 6, name: p.name, sound: soundOn, nat });
}
const chatOK = () => !!me() && S && S.phase !== "lobby";
const chatBtn = () => (chatOK() ? `<button class="btn mini icon chatbtn ${ui.chatOpen ? "on" : ""}" data-act="chatToggle" aria-label="Schnellchat" aria-expanded="${!!ui.chatOpen}">💬</button>` : "");
const chatPanel = () => (ui.chatOpen && chatOK() ? chatPanelHTML({ nat: myNat(), log: chatLog, draft: ui.chatDraft ?? "" }) : "");
// Land wählen – vor jeder Runde, bevor man „Bereit“ drücken kann
const natPickHTML = () => {
  const mine = me();
  if (!mine || S.phase !== "swap" || mine.gone || mine.ready) return "";
  return `<div class="natpick ${mine.nat ? "done" : ""}">${mine.nat ? "" : `<span class="natq">Für wen spielst du diese Runde?</span>`}
    ${Object.entries(NAT_INFO).map(([k, n]) => `<button class="natbtn ${mine.nat === k ? "on" : ""}" data-act="nat" data-nat="${k}" aria-pressed="${mine.nat === k}"><span>${n.flag}</span>${n.name}</button>`).join("")}</div>`;
};
const nextLine = () => {
  if (S?.phase !== "playing") return "";
  const nx = nextAfter(S.current);
  if (!nx || nx === S.current) return "";
  return `<span class="nextline"><span class="dirspin ${S.dir === -1 ? "ccw" : "cw"}">${dirArrow()}</span> danach: <b>${esc(pname(nx))}</b></span>`;
};

function hud3dView() {
  const mine = me();
  const status = statusLine();
  const top = S.pile[S.pile.length - 1];
  const topFn = top && fnOf(top.r, cfg());
  const special = topFn && FUNCTIONS[topFn].text;
  const lastLog = S.log.filter((l) => !l.to).slice(-1).map((l) => esc(l.text)).join("");
  return `<div class="hud3d">
    <div class="hud-top">
      <button class="btn mini" data-act="menu">☰ ${esc(S.code)}</button>
      <div class="hud-status ${status.mine ? "mine" : ""} ${status.bad ? "bad" : ""}">
        <div class="big">${esc(status.big)}</div>
        ${status.sub || nextLine() ? `<div class="sub">${esc(status.sub ?? "")}${nextLine()}</div>` : ""}
        ${special && S.phase === "playing" ? `<div class="special">${esc(rankName(top.r))}: ${esc(special)}</div>` : ""}
        <div class="ticker ${anim.freshLog ? "fresh" : ""}">${lastLog}</div>
      </div>
      <div class="hud-r">
        ${chatBtn()}
        <button class="btn mini icon" data-act="sound" aria-label="${soundOn ? "Ton aus" : "Ton an"}">${soundOn ? "🔊" : "🔇"}</button>
        <button class="btn mini" data-act="rules">Regeln</button>
        ${chatPanel()}
      </div>
    </div>
    <div class="hud-bottom">
      ${mine?.place ? `<span class="tag place ${mine.place === S.players.length ? "loser" : ""}">${mine.place === S.players.length ? "💩 Du bist der Shithead" : `Du bist fertig – ${mine.place}. Platz`}</span>` : ""}
      <div class="actions">${actionsHTML()}</div>
    </div>
  </div>`;
}

function render() {
  const a = document.activeElement;
  const keep = a && $app.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)
    ? { sel: a.name ? `${a.tagName.toLowerCase()}[name="${a.name}"]` : null, value: a.value, start: a.selectionStart, end: a.selectionEnd, form: a.form?.dataset.form }
    : null;
  renderInner();
  if (!keep?.sel) return;
  const el = $app.querySelector(keep.form ? `form[data-form="${keep.form}"] ${keep.sel}` : keep.sel) || $app.querySelector(keep.sel);
  if (!el) return;
  el.value = keep.value;
  el.focus({ preventScroll: true });
  try { if (keep.start != null) el.setSelectionRange(keep.start, keep.end); } catch {}
}
const typing = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };

function renderInner() {
  anim.rects = snapshotRects();
  const sh = document.querySelector(".sheet");
  const st = sh ? sh.scrollTop : 0;
  const hadSheet = !!sh;
  if (!room) { location.replace("/?spiel=shithead"); return; }
  else if (!S) $app.innerHTML = `<div class="screen"><div class="home"><h1 class="mark">Shithead</h1><p class="tag">${everConnected ? "Lade Tisch …" : "Verbinde …"}</p></div></div>`;
  else if (S.phase === "lobby") $app.innerHTML = lobbyView();
  else if (in3d()) $app.innerHTML = hud3dView();
  else $app.innerHTML = tableView();
  const use3d = !!S && in3d();
  document.body.classList.toggle("is3d", use3d);
  if (use3d) { ensureScene(); if (scene3d) { scene3d.show(true); } } else if (scene3d) scene3d.show(false);
  $app.insertAdjacentHTML("beforeend", sheetView());
  if (room && S && !wsOpen) $app.insertAdjacentHTML("beforeend", `<div class="conn">Verbindung weg – verbinde neu …</div>`);
  const sh2 = document.querySelector(".sheet");
  if (sh2) { sh2.scrollTop = st; if (hadSheet) sh2.style.animation = "none"; } // nur beim Öffnen einblenden
  if (anim.fresh) { flyMoves(anim.fresh, anim.rects); anim.fresh = null; }
  if (anim.burn) { $app.querySelector(".pilebox")?.classList.add("burning"); anim.burn = false; }
  anim.seenHand = new Set(S?.hand?.map((c) => c.id) ?? []);
  if (use3d && scene3d) {
    const hb = $app.querySelector(".hud-bottom");
    scene3d.setInsets(hb ? hb.getBoundingClientRect().height + 8 : 80);
    // Statusanzeige: oben (hochkant) → Tisch und Namensschilder darunter; unten links (quer) → Hand schmaler
    const hs = $app.querySelector(".hud-status")?.getBoundingClientRect();
    const top = hs && hs.top < innerHeight * 0.3;
    const bar = [...$app.querySelectorAll(".hud-top > .btn, .hud-r")].map((e) => e.getBoundingClientRect());
    const barBottom = Math.max(40, ...bar.map((r) => r.bottom));
    const rect = (r) => ({ x: r.left, y: r.top, w: r.width, h: r.height });
    scene3d.setHud({ top: barBottom, rects: [...bar, ...(hs ? [hs] : [])].map(rect), pad: (top ? hs.bottom : barBottom) + 8 });
    scene3d.setSideInset(hs && !top ? hs.right + 10 : 0);
    scene3d.update(S, view3dState());
  } else fitHand();
}

function homeView() {
  return `<div class="screen"><div class="home">
    <div>
      <h1 class="mark">Shithead</h1>
      <p class="tag">Gleich oder höher legen, clever tauschen – und bloß nicht als Letzter Karten haben.</p>
    </div>
    <form class="panel" data-form="home">
      ${authFields()}
      <button class="btn gold block" type="submit" name="act" value="create">Neuen Tisch eröffnen</button>
      <p class="or">oder an einen Tisch setzen</p>
      <div class="row">
        <input class="text code grow" name="code" maxlength="8" placeholder="CODE" autocapitalize="characters" aria-label="Tischcode" value="${esc(ui.f.code ?? roomFromUrl())}">
        <button class="btn" type="submit" name="act" value="join">Hinsetzen</button>
      </div>
    </form>
  </div></div>`;
}

// Name + PIN. Neuer Name → PIN wählen (2×), bekannter Name → PIN eingeben.
function authFields() {
  const typed = ui.f.name ?? myName;
  const info = ui.nameInfo && ui.nameInfo.key === nameKey(typed) ? ui.nameInfo : null;
  const isNew = !!info && info.valid && !info.exists;
  let hint = "Dein Name ist dein Konto – geschützt mit einer 4-stelligen PIN.";
  if (info) hint = !info.valid ? "2–16 Zeichen, Buchstaben oder Zahlen." : info.exists ? `Willkommen zurück, ${info.name}! Gib deine PIN ein.` : "Neuer Name – wähl eine 4-stellige PIN und merk sie dir.";
  const pinInput = (n, label) => `<label class="field">${label}<input class="text pin" name="${n}" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" placeholder="••••" value="${esc(ui.f[n] ?? "")}" required></label>`;
  return `<label class="field">Dein Name
      <input class="text" name="name" maxlength="16" autocomplete="nickname" autocapitalize="words" value="${esc(typed)}" placeholder="z. B. Lukas" required>
    </label>
    <div class="pinrow">${pinInput("pin", isNew ? "Neue PIN" : "PIN")}${isNew ? pinInput("pin2", "PIN wiederholen") : ""}</div>
    <p class="authhint ${ui.authErr ? "err" : ""}" aria-live="polite">${esc(ui.authErr || hint)}</p>`;
}

// ------------------------------------------------------------------ Kakis (wie oft jemand Shithead war – pro Besetzung)
const kakiOf = (name) => S?.group?.kakis?.[nameKey(name)] ?? 0;
const fmtDate = (t) => {
  if (!t) return "";
  const d = new Date(t);
  return d.toLocaleDateString("de-DE", { day: "numeric", month: "short", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
};
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

// Wie oft war wer welcher Platz? Spalten 1. … vorletzter Platz, dann 💩 (= Shithead = Kaki)
function placeTable(g, people, withAv) {
  const n = people.length;
  const cols = Array.from({ length: Math.max(1, n - 1) }, (_, i) => i + 1);
  const rows = people.map((p) => {
    const k = nameKey(p.name);
    const pl = g.places?.[k] ?? {};
    return { p, kakis: g.kakis[k] || 0, pl, firsts: pl[1] || 0 };
  }).sort((a, b) => b.kakis - a.kakis || a.firsts - b.firsts || a.p.name.localeCompare(b.p.name, "de"));
  const cell = (v, cls = "") => `<td class="num ${cls} ${v ? "" : "zero"}">${v || "·"}</td>`;
  const since = g.placesSince && g.since && g.placesSince - g.since > 60000
    ? `<p class="khint small">Plätze werden seit ${fmtDate(g.placesSince)} gezählt, Kakis schon länger.</p>` : "";
  return `<table class="ptab"><thead><tr><th></th>${cols.map((c) => `<th class="num">${c === 1 ? "🥇 1." : `${c}.`}</th>`).join("")}<th class="num">💩</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td><span class="pwho">${withAv ? avatar(r.p.id, r.p.name) : ""}<span class="nm">${esc(r.p.name)}</span></span></td>${cols.map((c) => cell(r.pl[c] || 0, c === 1 ? "first" : "")).join("")}${cell(r.kakis, "kk")}</tr>`).join("")}
  </tbody></table>${since}`;
}

function kakiPanel() {
  const g = S.group;
  const seated = S.players.filter((p) => !p.gone);
  if (!g) return `<div class="kaki"><h3>💩 Kakis</h3><p class="khint">Sobald mindestens zwei am Tisch sitzen, siehst du hier, wer in genau dieser Besetzung wie oft Shithead war.</p></div>`;
  const fresh = !g.rounds;
  const votes = new Set(S.votes);
  const iVoted = votes.has(pid);
  const inRoom = seated.some((p) => p.id === pid);
  const vote = !fresh && inRoom && (S.phase === "lobby" || S.phase === "over") ? `<div class="kvote">
      <button class="btn mini ${iVoted ? "gold" : ""}" data-act="vote" data-on="${iVoted ? 0 : 1}">${iVoted ? "Stimme zurücknehmen" : "Für Neustart stimmen"}</button>
      <span class="khint">${votes.size ? `${votes.size} von ${seated.length} wollen alle Kakis auf 0 setzen: ${esc(seated.filter((p) => votes.has(p.id)).map((p) => (p.id === pid ? "du" : p.name)).join(", "))}` : "Auf 0 gesetzt wird nur, wenn alle am Tisch zustimmen."}</span>
    </div>` : "";
  return `<div class="kaki">
    <div class="khead"><h3>💩 Kakis &amp; Plätze</h3><span class="ksub">${fresh ? (g.resets ? `Auf 0 gesetzt am ${fmtDate(g.since)}` : "Neue Besetzung") : `${plural(g.rounds, "Runde", "Runden")} seit ${fmtDate(g.since)}`}</span></div>
    ${fresh ? `<p class="khint">${g.resets ? "Alle haben zugestimmt – ihr fangt wieder bei 0 an. Gezählt wird ab der nächsten Runde." : "In genau dieser Besetzung habt ihr noch nicht gespielt. Ab der ersten Runde wird gezählt."}</p>`
      : placeTable(g, seated, true)}
    ${vote}
  </div>`;
}

function lobbyView() {
  const inRoom = !!me();
  const n = S.players.length;
  return `<div class="screen"><div class="lobby">
    <div class="lcol">
      <div class="lobbyhead">
        <a class="back" href="/">← Kacki Royal</a>
        <div class="codelbl">Shithead · Tischcode</div>
        <div class="code">${esc(S.code)}</div>
        <div class="row wrap"><button class="btn gold" data-act="share">Einladungslink teilen</button>
        <button class="btn ghost" data-act="rules">Regeln</button>${inRoom ? `<button class="btn ghost" data-act="boards">Bestenliste</button>` : ""}</div>
      </div>
      ${kakiPanel()}
    </div>
    <div class="panel">
      <h2>Am Tisch (${n}/${RULES.MAX_PLAYERS})</h2>
      <ul class="plist">${S.players.map((p) => `<li>${avatar(p.id, p.name)}<span class="nm">${esc(p.name)}${p.id === pid ? " (du)" : ""}</span>
        <span class="dot ${p.online ? "" : "off"}"></span>${p.id === S.hostId ? `<span class="badge">Gastgeber</span>` : ""}
        ${isHost() && p.id !== pid ? `<button class="x" data-act="kick" data-id="${p.id}" aria-label="${esc(p.name)} entfernen">✕</button>` : ""}</li>`).join("")}</ul>
      ${!inRoom ? `<form data-form="joinlobby" class="joinform">${authFields()}<button class="btn gold block">Hinsetzen</button></form>` : ""}
      <div class="rulesum">${rulesSummary()}<button class="btn ghost mini" data-act="settings">${isHost() ? "Sonderkarten einstellen" : "Ansehen"}</button></div>
      ${isHost()
        ? `<button class="btn gold block" data-act="start" ${n < RULES.MIN_PLAYERS ? "disabled" : ""}>Karten austeilen</button>
           ${n < RULES.MIN_PLAYERS ? `<p class="hint">Teile den Link – ab ${RULES.MIN_PLAYERS} Spielern geht's los.</p>` : ""}`
        : inRoom ? `<p class="hint">Warte, bis ${esc(pname(S.hostId))} austeilt.</p>` : ""}
      ${inRoom ? `<button class="linkish" data-act="leave">Aufstehen</button>` : ""}
    </div>
  </div></div>`;
}

function seatOrder() {
  const n = S.players.length;
  const mi = Math.max(0, S.players.findIndex((p) => p.id === pid));
  const others = Array.from({ length: n - 1 }, (_, k) => S.players[(mi + 1 + k) % n]);
  // Bis zu 6 Spieler: links, oben (1–3 nebeneinander), rechts
  const pos = { 2: ["top"], 3: ["left", "right"], 4: ["left", "top", "right"], 5: ["left", "top", "top", "right"], 6: ["left", "top", "top", "top", "right"] }[n] ?? [];
  // Hochkant sitzen alle Gegner oben (umbrechend) – sonst wird es zu eng
  if (matchMedia("(orientation: portrait)").matches) return others.map((p) => [p, "top"]);
  return others.map((p, i) => [p, pos[i] ?? "top"]);
}

// Die 3 Stapel vor einem Spieler: verdeckt unten, offen leicht versetzt darüber
function tableCards(p, mine) {
  const src = mine ? source() : null;
  return [0, 1, 2].map((i) => {
    const up = p.up[i], down = p.down[i];
    const downIsObj = down && typeof down === "object";
    let upHtml = "";
    if (up) {
      const tapUp = mine && ((S.phase === "swap" && !p.ready) || (myTurn() && src === "up" && canPlay(up.r, S.pile)));
      const sel = ui.sel.has(up.id) || ui.swapPick?.up === up.id;
      upHtml = face(up, `top ${tapUp ? "tap" : ""} ${sel ? "sel" : ""} ${mine && myTurn() && src === "up" && !canPlay(up.r, S.pile) ? "dim" : ""}`,
        tapUp ? `data-act="${S.phase === "swap" ? "swapUp" : "pickCard"}" data-id="${up.id}" role="button" tabindex="0"` : "");
    }
    let downHtml = "";
    if (down) {
      const tapDown = mine && myTurn() && src === "down";
      downHtml = downIsObj ? face(down, "bottom") : back(`bottom ${tapDown ? "tap" : ""}`, tapDown ? `data-act="playDown" data-idx="${i}" role="button" tabindex="0" aria-label="Verdeckte Karte ${i + 1}"` : "");
    }
    return `<span class="stack">${downHtml || `<span class="pc gap"></span>`}${upHtml}</span>`;
  }).join("");
}

function seatHTML(p, pos) {
  const isTurn = S.current === p.id;
  const isNext = S.phase === "playing" && !isTurn && nextAfter(S.current) === p.id;
  const tags = [
    isNext ? `<span class="tag next">${dirArrow()} als Nächstes</span>` : "",
    S.phase === "swap" ? (p.ready ? `<span class="tag ok">bereit</span>` : `<span class="tag">tauscht …</span>`) : "",
    p.place ? `<span class="tag place ${p.place === S.players.length ? "loser" : ""}">${p.place === S.players.length ? "💩 Shithead" : `${p.place}. Platz`}</span>` : "",
    p.gone ? `<span class="tag">raus</span>` : "",
  ].join("");
  const fan = Math.min(p.handCount, 7);
  const backs = Array.from({ length: fan }, (_, j) => `<i style="transform:rotate(${(j - (fan - 1) / 2) * 9}deg)"></i>`).join("");
  const hand = S.phase === "over" && p.hand?.length
    ? `<div class="ohand open">${p.hand.slice().sort(byRank).map((c) => face(c, "mini")).join("")}</div>`
    : `<div class="ohand"><span class="fan">${backs}</span><b>${p.handCount}</b></div>`;
  return `<section class="seat ${pos} ${isTurn ? "turn" : ""} ${isNext ? "next" : ""} ${p.out ? "out" : ""} ${p.gone ? "gone" : ""}" data-seat="${p.id}">
    <div class="who" data-pid="${p.id}" ${snowOn && p.id !== pid ? `data-act="throw" data-id="${p.id}" title="Schneeball werfen"` : ""}>${avatar(p.id, p.name)}<span class="nm">${p.nat ? `${NAT_INFO[p.nat].flag} ` : ""}${esc(p.name)}</span>
      ${kakiOf(p.name) ? `<span class="sh" title="Kakis in dieser Besetzung">💩${kakiOf(p.name)}</span>` : ""}${p.online ? "" : `<span class="dot off" title="offline"></span>`}${tags}</div>
    <div class="area">${hand}<div class="tcards">${tableCards(p, false)}</div></div>
  </section>`;
}

function statusLine() {
  if (S.phase === "swap") {
    const m = me();
    if (!m) return { big: "Die anderen tauschen …" };
    if (m.ready) return { big: "Bereit!", sub: "Warte auf die anderen …" };
    return { big: "Tausch deine besten Karten nach vorne", sub: "Tippe eine Handkarte und dann eine offene Karte, um sie zu tauschen. Dann „Bereit“.", mine: true };
  }
  if (S.phase === "over") return { big: "Runde vorbei!" };
  const req = requirementText(S.pile, cfg());
  if (!myTurn()) return { big: `${pname(S.current)} ist dran`, sub: `Gefordert: ${req}` };
  const src = source();
  if (src === "down") return { big: "Blind spielen!", sub: `Tippe eine verdeckte Karte – Glückssache. Gefordert: ${req}`, mine: true };
  if (mustPickUp()) return { big: "Du kannst nicht legen", sub: "Nimm den Stapel auf.", mine: true, bad: true };
  return { big: "Du bist dran", sub: `Gefordert: ${req}${src === "up" ? " · jetzt deine offenen Karten" : ""}`, mine: true };
}

function handHTML() {
  const cards = orderedHand();
  const n = cards.length;
  const src = source();
  const fresh = anim.seenHand;
  return cards.map((c, i) => {
    const ok = myTurn() && src === "hand" && canPlay(c.r, S.pile);
    const sel = ui.sel.has(c.id) || ui.swapPick?.hand === c.id;
    const swapTap = S.phase === "swap" && !me()?.ready;
    const isNew = fresh && !fresh.has(c.id);
    const act = swapTap ? "swapHand" : ok ? "pickCard" : "";
    return face(c, `h ${sel ? "sel" : ""} ${ok || swapTap ? "tap" : ""} ${myTurn() && src === "hand" && !ok ? "dim" : ""} ${isNew ? "drawn" : ""}`,
      `${act ? `data-act="${act}" role="button" tabindex="0"` : ""} data-id="${c.id}" data-hand="1" style="--i:${i};--n:${n}"`);
  }).join("");
}

function actionsHTML() {
  const mine = me();
  const selTypes = [...ui.sel].map((id) => [...S.hand, ...(mine?.up ?? [])].find((c) => c && c.id === id)).filter(Boolean);
  let actions = "";
  if (S.phase === "swap" && mine && !mine.gone) actions += mine.ready
    ? `<button class="btn ghost" data-act="unready">Doch noch tauschen</button>`
    : `${natPickHTML()}<button class="btn gold" data-act="ready" ${mine.nat ? "" : "disabled"}>Bereit</button>`;
  if (myTurn()) {
    if (selTypes.length) actions += `<button class="btn gold" data-act="play">${selTypes.length > 1 ? `${selTypes.length}× ` : ""}${esc(rankName(selTypes[0].r))} legen</button>
      <button class="btn ghost mini" data-act="clearSel">Abwählen</button>`;
    if (mustPickUp()) actions += `<button class="btn hot" data-act="pickUp">Stapel aufnehmen (${S.pileCount})</button>`;
  }
  if (ui.custom && S.hand.length > 1 && S.phase !== "over") actions += `<button class="btn ghost mini" data-act="autosort">Auto-Sortieren</button>`;
  if (S.phase === "over") actions += isHost() ? `<button class="btn gold" data-act="start">Nächste Runde</button>` : `<span class="hint light">Warte auf ${esc(pname(S.hostId))} …</span>`;
  return actions;
}

function tableView() {
  const mine = me();
  const order = seatOrder();
  const seats = order.filter(([, pos]) => pos !== "top").map(([p, pos]) => seatHTML(p, pos)).join("")
    + `<div class="topseats">${order.filter(([, pos]) => pos === "top").map(([p]) => seatHTML(p, "top")).join("")}</div>`;
  const status = statusLine();
  const pile = S.pile;
  const pileHTML = pile.slice(-5).map((c, i, arr) => {
    const k = S.pileCount - arr.length + i;
    const rot = ((k * 37) % 21) - 10;
    const dx = ((k * 53) % 13) - 6;
    return face(c, `p ${c.r === "3" && i === arr.length - 1 ? "ghost" : ""}`, `style="transform:translate(${dx}px, ${-i}px) rotate(${rot}deg)"`);
  }).join("");
  const top = pile[pile.length - 1];
  const topFn = top && fnOf(top.r, cfg());
  const special = topFn && FUNCTIONS[topFn].text;

  const actions = actionsHTML();
  const canDrop = myTurn() && ui.sel.size > 0;
  const lastLog = S.log.filter((l) => !l.to).slice(-2).map((l) => esc(l.text)).join("<br>");

  return `<div class="table n${S.players.length}">
    <div class="corner l"><button class="btn mini" data-act="menu">☰ ${esc(S.code)}</button></div>
    <div class="corner r">${chatBtn()}<button class="btn mini" data-act="rules">Regeln</button>${chatPanel()}</div>
    ${seats}
    <div class="center">
      <div class="piles">
        <div class="deck" aria-label="Nachziehstapel">${S.deckCount ? back("", "") + back("", "") : `<span class="pc gap"></span>`}<span class="cnt">${S.deckCount}</span></div>
        <button class="pilebox ${canDrop ? "drop" : ""}" data-act="${canDrop ? "play" : ""}" ${canDrop ? "" : "tabindex=-1"} aria-label="Ablagestapel">
          ${pileHTML || `<span class="pc gap"></span>`}
          <span class="cnt">${S.pileCount ? `${S.pileCount} im Stapel` : "leer"}</span>
        </button>
        <div class="side"><div class="dirind" title="Spielrichtung"><span class="dirspin ${S.dir === -1 ? "ccw" : "cw"}">${dirArrow()}</span><small>${S.dir === -1 ? "gegen Uhr" : "im Uhrzeiger"}</small></div><div class="burned" title="Verbrannt">🔥 ${S.burnedCount}</div></div>
      </div>
      <div class="status ${status.mine ? "mine" : ""} ${status.bad ? "bad" : ""}">
        <div class="big">${esc(status.big)}</div>
        ${status.sub ? `<div class="sub">${esc(status.sub)}</div>` : ""}
        ${special && S.phase === "playing" ? `<div class="special">${esc(rankName(top.r))}: ${esc(special)}</div>` : ""}
        ${nextLine()}
        <div class="ticker ${anim.freshLog ? "fresh" : ""}">${lastLog}</div>
      </div>
    </div>
    ${mine ? `<section class="seat me ${myTurn() ? "turn" : ""} ${mine.out ? "out" : ""}" data-seat="${pid}">
      <div class="who" data-pid="${pid}">${avatar(pid, mine.name)}<span class="nm">Du</span>${kakiOf(mine.name) ? `<span class="sh" title="Kakis in dieser Besetzung">💩${kakiOf(mine.name)}</span>` : ""}
        ${mine.place ? `<span class="tag place ${mine.place === S.players.length ? "loser" : ""}">${mine.place === S.players.length ? "💩 Shithead" : `${mine.place}. Platz`}</span>` : ""}
        ${S.phase === "playing" && !myTurn() && nextAfter(S.current) === pid ? `<span class="tag next">${dirArrow()} du bist als Nächstes</span>` : ""}</div>
      <div class="tcards">${tableCards(mine, true)}</div>
      <div class="hand" style="--n:${S.hand.length}">${handHTML()}</div>
      <div class="actions">${actions}</div>
    </section>` : `<section class="seat me"><div class="who"><span class="nm">Du schaust zu</span></div><div class="actions"><button class="btn mini" data-act="login">Das ist mein Platz – anmelden</button>${actions}</div></section>`}
  </div>
  <div class="rotate"><div><span class="phone">📱</span><p>Dreh dein Handy quer – dann siehst du den ganzen Tisch.</p><button class="btn gold" data-act="portraitok">Hochkant weiterspielen</button></div></div>`;
}

// ------------------------------------------------------------------ Animationen
function snapshotRects() {
  const r = {};
  for (const el of $app.querySelectorAll("[data-cid]")) r[el.dataset.cid] = el.getBoundingClientRect();
  for (const el of $app.querySelectorAll("[data-seat]")) r["seat:" + el.dataset.seat] = (el.querySelector(".area") ?? el.querySelector(".tcards"))?.getBoundingClientRect();
  const pb = $app.querySelector(".pilebox"); if (pb) r["@pile"] = pb.getBoundingClientRect();
  const hd = $app.querySelector(".seat.me .hand"); if (hd) r["@hand"] = hd.getBoundingClientRect();
  return r;
}
function flyFrom(el, from, delay = 0) {
  if (!el || !from) return;
  const to = el.getBoundingClientRect();
  const dx = from.left + from.width / 2 - (to.left + to.width / 2), dy = from.top + from.height / 2 - (to.top + to.height / 2);
  const base = el.style.transform || "";
  el.animate([{ transform: `translate(${dx}px, ${dy}px) ${base} scale(.85)` }, { transform: `${base}` }],
    { duration: 480, delay, easing: "cubic-bezier(.25,.8,.3,1)", fill: "backwards" });
}
function flyMoves(last, old) {
  if (!old) return;
  if (last.kind === "play") {
    last.ids.forEach((id, k) => {
      const el = $app.querySelector(`.pilebox [data-cid="${id}"]`);
      flyFrom(el, old[id] ?? old["seat:" + last.by], k * 90);
    });
  } else if (last.kind === "pickup") {
    const target = last.by === pid ? $app.querySelector(".seat.me .hand") : $app.querySelector(`[data-seat="${last.by}"] .area`);
    if (!document.body.classList.contains("is3d")) pickupGag(last); // in 3D kommt der Gag von der Szene
    const from = old["@pile"];
    if (target && from) {
      const ghost = document.createElement("div");
      ghost.className = "ghoststack";
      const t = target.getBoundingClientRect();
      Object.assign(ghost.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
      document.body.appendChild(ghost);
      ghost.animate([{ transform: "none", opacity: 1 }, { transform: `translate(${t.left + t.width / 2 - from.left - from.width / 2}px, ${t.top + t.height / 2 - from.top - from.height / 2}px) scale(.5)`, opacity: .2 }],
        { duration: 550, easing: "cubic-bezier(.4,0,.6,1)" }).onfinish = () => ghost.remove();
    }
  }
}

// ------------------------------------------------------------------ Dialoge
function sheetView() {
  if (!S) return "";
  if (S.phase === "over" && !ui.sheet) {
    if (scene3d && in3d() && scene3d.finaleRunning) { clearTimeout(anim.finaleT); anim.finaleT = setTimeout(render, 400); return ""; }
    return wrap(resultSheet());
  }
  if (!ui.sheet) return "";
  if (ui.sheet.type === "rules") return wrap(rulesSheet());
  if (ui.sheet.type === "menu") return wrap(menuSheet());
  if (ui.sheet.type === "settings") return wrap(settingsSheet());
  if (ui.sheet.type === "boards") return wrap(boardsSheet());
  if (ui.sheet.type === "login") return wrap(loginSheet());
  return "";
}
const wrap = (inner) => `<div class="scrim" data-act="close"><div class="sheet" role="dialog" aria-modal="true">${inner}</div></div>`;

function resultSheet() {
  const rows = [...S.players].filter((p) => p.place).sort((a, b) => a.place - b.place).map((p) => {
    const last = p.place === S.players.length;
    return `<tr class="${last ? "loser" : p.place === 1 ? "win" : ""}"><td class="num">${last ? "💩" : `${p.place}.`}</td><td>${avatar(p.id, p.name)} ${esc(p.id === pid ? "Du" : p.name)}</td><td class="num">${kakiOf(p.name) ? `💩×${kakiOf(p.name)}` : "–"}</td></tr>`;
  }).join("");
  const loser = S.players.find((p) => p.place === S.players.length);
  return `<h3>${loser ? (loser.id === pid ? "Du bist der Shithead! 💩" : `${esc(loser.name)} ist der Shithead! 💩`) : "Runde vorbei"}</h3>
    <table class="scores"><thead><tr><th class="num">Platz</th><th>Spieler</th><th class="num">Kakis</th></tr></thead><tbody>${rows}</tbody></table>
    ${S.group?.rounds ? `<p class="hint">Kakis = so oft Shithead in genau dieser Besetzung (${plural(S.group.rounds, "Runde", "Runden")} seit ${fmtDate(S.group.since)}).</p>` : ""}
    ${loser ? `<p class="hint">${esc(loser.id === pid ? "Du fängst" : `${loser.name} fängt`)} die nächste Runde an.</p>` : ""}
    ${isHost() ? `<div class="row"><button class="btn gold grow" data-act="start">Nächste Runde</button><button class="btn ghost" data-act="lobbyconfirm">Zur Lobby</button></div>` : ""}
    <button class="btn ghost" data-act="closeResult">Tisch ansehen</button>`;
}

function boardsSheet() {
  const gs = ui.sheet.groups || [];
  const cards = gs.map((g) => {
    return `<div class="board ${g.key === S.group?.key ? "now" : ""}">
      <div class="bhead"><b>${esc(g.members.join(", "))}</b><span>${plural(g.rounds, "Runde", "Runden")}${g.since ? ` seit ${fmtDate(g.since)}` : ""}</span></div>
      ${placeTable(g, g.members.map((n) => ({ id: n, name: n })), false)}
      ${g.key === S.group?.key ? `<span class="nowtag">sitzt gerade am Tisch</span>` : ""}
    </div>`;
  }).join("");
  return `<h3>Bestenliste</h3>
    <p class="hint">Jede Besetzung zählt für sich: wie oft wer welcher Platz war. 💩 = Shithead (Kaki) – wenige sind gut.</p>
    <div class="boards">${cards || `<p class="hint">Mit dir wurde noch keine Runde zu Ende gespielt.</p>`}</div>
    <button class="btn ghost" data-act="close">Schließen</button>`;
}

function loginSheet() {
  return `<h3>Platz übernehmen</h3>
    <p class="hint">Du sitzt schon an diesem Tisch, aber auf einem anderen Gerät? Melde dich an – dann spielst du hier weiter.</p>
    <form data-form="takeover" class="joinform">${authFields()}<button class="btn gold block">Anmelden</button></form>
    <button class="btn ghost" data-act="close">Abbrechen</button>`;
}

function rulesSummary() {
  const c = cfg();
  const list = RANKS.filter((r) => fnOf(r, c)).map((r) => `<span class="chip"><b>${esc(r === "J" ? "J" : rankName(r))}</b> ${esc(FUNCTIONS[fnOf(r, c)].name)}</span>`);
  if (c.four) list.push(`<span class="chip"><b>4×</b> gleiche verbrennen</span>`);
  if (c.decks === 2) list.push(`<span class="chip"><b>2×</b> Deck (104 Karten)</span>`);
  if (c.jokers !== false) list.push(`<span class="chip"><b>🃏</b> ${c.decks === 2 ? 8 : 4} Joker</span>`);
  return `<div class="chips">${list.join("") || `<span class="hint">Keine Sonderkarten</span>`}</div>`;
}

// Einstellungen: pro Karte Funktion (Regel A) + Schalter (Regel B)
function settingsSheet() {
  const edit = isHost() && (S.phase === "lobby" || S.phase === "over");
  const d = edit ? (ui.draft ??= JSON.parse(JSON.stringify(cfg()))) : cfg();
  const rows = RANKS.map((r) => {
    const e = d.fx[r] ?? { fn: "none", on: true };
    const on = e.on && e.fn !== "none";
    const opts = Object.entries(FUNCTIONS).map(([k, f]) => `<option value="${k}" ${k === e.fn ? "selected" : ""}>${esc(f.name)}</option>`).join("");
    return `<div class="srow ${on ? "" : "off"}">
      <span class="rk">${esc(r === "X" ? "🃏" : r === "J" ? "J" : r === "Q" ? "D" : r)}<small>${esc(rankName(r) !== r ? rankName(r) : "")}</small></span>
      ${edit ? `<select data-fx="${r}" aria-label="Funktion für ${esc(rankName(r))}">${opts}</select>` : `<span class="fnname">${esc(FUNCTIONS[e.fn]?.name ?? "Keine")}</span>`}
      <button class="switch ${on ? "on" : ""}" ${edit && e.fn !== "none" ? `data-act="fxToggle" data-r="${r}"` : "disabled"} role="switch" aria-checked="${on}" aria-label="${esc(rankName(r))} an/aus"><i></i></button>
      <span class="fdesc">${e.fn !== "none" ? esc(FUNCTIONS[e.fn].text) : ""}</span>
    </div>`;
  }).join("");
  return `<h3>Sonderkarten</h3>
    <p class="hint">${edit ? "Lege für jede Karte fest, was sie kann – und schalte die Funktion an oder aus." : "So sind die Sonderkarten an diesem Tisch eingestellt."}</p>
    <div class="settings">${rows}
      <div class="srow ${d.four ? "" : "off"}"><span class="rk">4×</span><span class="fnname">Vier gleiche verbrennen</span>
        <button class="switch ${d.four ? "on" : ""}" ${edit ? `data-act="fourToggle"` : "disabled"} role="switch" aria-checked="${d.four}" aria-label="Vier gleiche verbrennen an/aus"><i></i></button>
        <span class="fdesc">Liegen 4 gleiche hintereinander, wird der Stapel verbrannt.</span></div>
      <div class="srow ${d.decks === 2 ? "" : "off"}"><span class="rk">2×🂠</span><span class="fnname">Doppeltes Deck</span>
        <button class="switch ${d.decks === 2 ? "on" : ""}" ${edit ? `data-act="deckToggle"` : "disabled"} role="switch" aria-checked="${d.decks === 2}" aria-label="Doppeltes Deck an/aus"><i></i></button>
        <span class="fdesc">104 statt 52 Karten – jede Karte gibt es 8× statt 4×. Gut ab 5 Spielern.</span></div>
      <div class="srow ${d.jokers !== false ? "" : "off"}"><span class="rk">🃏</span><span class="fnname">Joker im Spiel</span>
        <button class="switch ${d.jokers !== false ? "on" : ""}" ${edit ? `data-act="jokerToggle"` : "disabled"} role="switch" aria-checked="${d.jokers !== false}" aria-label="Joker an/aus"><i></i></button>
        <span class="fdesc">4 Joker pro Deck (beim doppelten Deck 8). Was der Joker kann, stellst du oben bei „Joker“ ein.</span></div>
    </div>
    ${edit ? `<div class="row"><button class="btn gold grow" data-act="rulesSave">Speichern</button><button class="btn ghost" data-act="rulesReset">Standard</button></div>` : ""}
    <button class="btn ghost" data-act="close">${edit ? "Abbrechen" : "Schließen"}</button>`;
}

function menuSheet() {
  return `<h3>Tisch ${esc(S.code)}</h3>
    <button class="btn gold block" data-act="share">Einladungslink teilen</button>
    ${me() ? `<button class="btn ghost block" data-act="boards">Bestenliste</button>` : ""}
    <button class="btn ghost block" data-act="settings">${isHost() && (S.phase === "lobby" || S.phase === "over") ? "Sonderkarten einstellen" : "Sonderkarten ansehen"}</button>
    <button class="btn ghost block" data-act="snowToggle">Schneebälle: ${snowOn ? "an ❄️ – ausschalten" : "aus – einschalten"}</button>
    ${glOK ? `<button class="btn ghost block" data-act="view3d">${view3d ? "Zur 2D-Ansicht wechseln" : "Zur 3D-Ansicht wechseln (Ich-Perspektive)"}</button>` : ""}
    ${isHost() ? `<button class="btn ghost block" data-act="lobbyconfirm">Spiel beenden &amp; zur Lobby</button>` : ""}
    <button class="btn ghost block" data-act="exit">Zur Startseite</button>
    ${isHost() ? `<p class="hint">Ist jemand weg? Als Gastgeber tippst du auf seinen Namen, um ihn aus der Runde zu nehmen.</p>` : ""}
    <button class="btn ghost" data-act="close">Zurück</button>`;
}

function rulesSheet() {
  return `<div class="rules"><h3>So geht Shithead</h3>
    <p><b>Ziel:</b> Alle Karten loswerden. Wer als Letzter noch Karten hat, ist der <b>Shithead</b> 💩 – und fängt die nächste Runde an.</p>
    <p><b>Austeilen:</b> 3 verdeckte Karten, darauf 3 offene, dazu 3 auf die Hand. Vor dem Start darfst du Handkarten mit deinen offenen Karten tauschen.</p>
    <p><b>Legen:</b> Gleich oder höher als die oberste Karte (Ass ist am höchsten). Mehrere gleiche Karten darfst du zusammen legen. Danach auf 3 Handkarten nachziehen, solange der Stapel reicht. Kannst du nicht legen, nimmst du den ganzen Stapel auf – dann ist der Nächste dran.</p>
    <p><b>Reihenfolge:</b> Erst die Hand, dann (wenn der Nachziehstapel leer ist) deine offenen Karten, zum Schluss die verdeckten – blind, reine Glückssache. Passt die aufgedeckte Karte nicht, nimmst du sie mit dem Stapel auf.</p>
    <div class="powers">
      ${RANKS.filter((r) => fnOf(r, cfg())).map((r) => `<div><b>${esc(rankName(r))}</b> – ${esc(FUNCTIONS[fnOf(r, cfg())].name)}: ${esc(FUNCTIONS[fnOf(r, cfg())].text)}</div>`).join("")}
      ${cfg().four ? `<div><b>4 gleiche</b> hintereinander – verbrennt den Stapel, du bist nochmal dran</div>` : ""}
    </div>
    <p class="hint">Mehrere gleiche Karten legst du zusammen: Antippen wählt automatisch alle gleichen aus. Karten kannst du seitlich ziehen, um sie umzusortieren.</p>
  </div><button class="btn ghost" data-act="close">Schließen</button>`;
}

// ------------------------------------------------------------------ Eingaben
function goToRoom(code) {
  room = code; history.pushState(null, "", `/shithead?r=${code}`);
  S = null; lastLogN = null;
  if (ws) { ws.onclose = null; ws.close(); }
  connect(); render();
}
function goHome() {
  room = "";
  if (ws) { ws.onclose = null; ws.close(); }
  location.href = "/"; // zurück zur Kacki-Royal-Startseite
}
window.addEventListener("popstate", () => { const r = roomFromUrl(); if (r !== room) r ? goToRoom(r) : goHome(); });
let resizeT;
window.addEventListener("resize", () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (!typing()) render(); }, 120); });

$app.addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.dataset.form === "chat") {
    const inp = f.querySelector("input");
    const text = inp.value.trim();
    if (text && sendChat({ text })) { inp.value = ""; ui.chatDraft = ""; ui.f.chattext = ""; }
    return;
  }
  const data = new FormData(f);
  const name = cleanName(data.get("name"));
  const pin = String(data.get("pin") || "").trim();
  const bad = (msg) => { ui.authErr = msg; render(); }; // Fehler steht direkt unter den Feldern
  if (!validName(name)) return bad("Name: 2–16 Zeichen, mit Buchstabe oder Zahl am Anfang.");
  if (!PIN_RE.test(pin)) return bad("Die PIN hat genau 4 Ziffern.");
  if (data.has("pin2") && String(data.get("pin2")).trim() !== pin) return bad("Die beiden PINs sind nicht gleich.");
  myName = name; setSharedName(name);
  ui.authErr = null; ui.f.pin = ""; ui.f.pin2 = "";
  if (f.dataset.form !== "home") { if (!wsOpen) return bad("Keine Verbindung – versuche es gleich nochmal."); send("join", { name, pin }); return; }
  let code;
  if (e.submitter?.value === "join") {
    code = String(data.get("code") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code.length < 4) return toast("Der Code hat mindestens 4 Zeichen.", "error");
  } else {
    const al = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    code = [...crypto.getRandomValues(new Uint8Array(4))].map((x) => al[x % al.length]).join("");
  }
  pendingAuth = { name, pin };
  goToRoom(code);
});

// Eingaben merken (sonst gehen sie beim Neuzeichnen verloren) + prüfen, ob es den Namen schon gibt
let lookupT;
async function lookupName(name) {
  const key = nameKey(name);
  if (!validName(name)) { ui.nameInfo = { key, valid: false, exists: false }; return render(); }
  try {
    const r = await fetch(`/api/user?name=${encodeURIComponent(cleanName(name))}`).then((x) => x.json());
    if (nameKey(ui.f.name ?? myName) === key) { ui.nameInfo = { ...r, key }; render(); }
  } catch {}
}
$app.addEventListener("input", (e) => {
  const el = e.target;
  if (!el.name || !el.closest("form")) return;
  if (el.classList.contains("pin")) { el.value = el.value.replace(/\D/g, "").slice(0, 4); }
  ui.f[el.name] = el.value;
  if (el.name === "chattext") { ui.chatDraft = el.value; return; }
  if (el.name === "name") {
    ui.authErr = null;
    clearTimeout(lookupT);
    lookupT = setTimeout(() => lookupName(el.value), 350);
  }
});

// Tippt man eine Karte an, werden automatisch alle gleichen ausgewählt
function selectRank(card, pool, fresh) {
  if (fresh) ui.sel.clear();
  for (const c of pool) if (c.r === card.r) ui.sel.add(c.id);
}

function playSelected() {
  if (!ui.sel.size) return;
  send("play", { ids: [...ui.sel] });
  ui.sel.clear();
}

let lastTap = { id: null, t: 0 };

// Tauschen vor dem Start: erst Handkarte, dann offene Karte (oder umgekehrt)
function swapTap(key, id) {
  const pick = ui.swapPick || {};
  if (pick[key] === id) { ui.swapPick = null; return; }
  pick[key] = id;
  if (pick.hand && pick.up) { send("swap", { hand: pick.hand, up: pick.up }); ui.swapPick = null; }
  else ui.swapPick = pick;
}
// Karte antippen: wählt alle gleichen aus; zweimal schnell = legen
function tapCard(id) {
  const pool = playablePool();
  const card = pool.find((c) => c.id === id);
  if (!card) return false;
  const t = performance.now();
  const dbl = lastTap.id === id && t - lastTap.t < 380;
  lastTap = { id, t };
  if (dbl) { selectRank(card, pool, true); playSelected(); return false; }
  const selRank = [...ui.sel].map((x) => pool.find((c) => c.id === x)?.r)[0];
  if (selRank === card.r && ui.sel.has(id)) ui.sel.delete(id); // einzelne Karte wieder abwählen
  else selectRank(card, pool, selRank !== card.r);
  return true;
}
let suppressClick = 0, suppressEl = null;
$app.addEventListener("click", async (e) => {
  if (performance.now() < suppressClick && suppressEl?.contains(e.target)) return;
  const el = e.target.closest("[data-act]");
  if (!el || !el.dataset.act) return;
  const act = el.dataset.act;
  if (act === "close" && el.classList.contains("scrim") && e.target !== el) return;
  switch (act) {
    case "close": ui.sheet = null; break;
    case "closeResult": ui.sheet = { type: "none" }; break;
    case "rules": ui.sheet = { type: "rules" }; break;
    case "menu": ui.sheet = { type: "menu" }; break;
    case "exit": goHome(); return;
    case "portraitok": document.body.classList.add("portrait-ok"); store.set("sh_portrait", "1"); return;
    case "boards": send("boards"); return;
    case "login": ui.sheet = { type: "login" }; ui.authErr = null; break;
    case "vote": send("vote", { on: el.dataset.on === "1" }); return;
    case "share": {
      const url = `${location.origin}/shithead?r=${S.code}`;
      try {
        if (navigator.share) await navigator.share({ title: GAME_NAME, text: `Komm an meinen Shithead-Tisch! Code: ${S.code}`, url });
        else { await navigator.clipboard.writeText(url); toast("Link kopiert."); }
      } catch {}
      return;
    }
    case "start": ui.sheet = null; send("start"); return;
    case "lobbyconfirm": if (confirm("Spiel beenden und zurück zur Lobby?")) { ui.sheet = null; send("lobby"); } return;
    case "leave": send("leave"); setTimeout(goHome, 150); return;
    case "kick": { const p = S.players.find((x) => x.id === el.dataset.id); if (p && confirm(`${p.name} entfernen?`)) send("kick", { target: p.id }); return; }
    case "ready": send("ready", { ready: true }); return;
    case "unready": send("ready", { ready: false }); return;
    case "pickUp": send("pickUp"); return;
    case "playDown": send("playDown", { idx: Number(el.dataset.idx) }); return;
    case "play": playSelected(); return;
    case "swapHand": case "swapUp": swapTap(act === "swapHand" ? "hand" : "up", Number(el.dataset.id)); break;
    case "pickCard": if (tapCard(Number(el.dataset.id)) === false) return; break;
    case "view3d": view3d = !view3d; store.set("sh_view", view3d ? "3d" : "2d"); ui.sheet = null; break;
    case "chatToggle": ui.chatOpen = !ui.chatOpen; if (ui.chatOpen) requestAnimationFrame(() => { const l = $app.querySelector(".clog"); if (l) l.scrollTop = l.scrollHeight; }); break;
    case "chat": ui.chatOpen = false; sendChat({ id: el.dataset.id }); break;
    case "nat": send("nat", { nat: el.dataset.nat }); return;
    case "throw": throwAt(el.dataset.id); return;
    case "snowToggle": snowOn = !snowOn; store.set("sh_snowballs", snowOn ? "1" : "0"); ui.sheet = null; toast(snowOn ? "Schneebälle an – tipp auf einen Mitspieler ❄️" : "Schneebälle aus."); break;
    case "sound": soundOn = !soundOn; store.set("sh_sound", soundOn ? "1" : "0"); scene3d?.setSound(soundOn); break;
    case "clearSel": ui.sel.clear(); break;
    case "autosort": ui.custom = false; toast("Karten wieder automatisch sortiert."); break;
    case "settings": ui.sheet = { type: "settings" }; ui.draft = JSON.parse(JSON.stringify(cfg())); break;
    case "fxToggle": { const r = el.dataset.r; ui.draft.fx[r] = ui.draft.fx[r] ?? { fn: "none", on: true }; ui.draft.fx[r].on = !ui.draft.fx[r].on; break; }
    case "fourToggle": ui.draft.four = !ui.draft.four; break;
    case "deckToggle": ui.draft.decks = ui.draft.decks === 2 ? 1 : 2; break;
    case "jokerToggle": ui.draft.jokers = ui.draft.jokers === false; break;
    case "rulesReset": ui.draft = defaultSettings(); break;
    case "rulesSave": send("rules", { settings: ui.draft }); ui.sheet = null; toast("Regeln gespeichert."); break;
    default: return;
  }
  render();
});

$app.addEventListener("change", (e) => {
  const sel = e.target.closest("select[data-fx]");
  if (!sel || !ui.draft) return;
  const r = sel.dataset.fx;
  if (sel.value === "none") delete ui.draft.fx[r];
  else ui.draft.fx[r] = { fn: sel.value, on: true };
  render();
});

// Host nimmt abwesende Spieler über den Namen aus der Runde
$app.addEventListener("click", (e) => {
  const who = e.target.closest(".seat:not(.me) .who");
  if (!who || !isHost() || (S?.phase !== "playing" && S?.phase !== "swap")) return;
  const p = S.players.find((x) => x.id === who.dataset.pid && !x.gone);
  if (p && confirm(`${p.name} aus der Runde nehmen? (z. B. wenn die Person weg ist)`)) send("kick", { target: p.id });
});

// Karten ziehen: nach oben auf den Stapel = legen · seitlich in der Hand = umsortieren
let drag = null;
$app.addEventListener("pointerdown", (e) => {
  const el = e.target.closest('.seat.me .hand .pc[data-id], .seat.me [data-act="pickCard"]');
  if (!el || e.button > 0) return;
  drag = { el, id: Number(el.dataset.id), x: e.clientX, y: e.clientY, pointerId: e.pointerId, active: false, inHand: !!el.dataset.hand };
});
window.addEventListener("pointermove", (e) => {
  if (!drag || e.pointerId !== drag.pointerId) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.active) {
    if (Math.hypot(dx, dy) < 10) return;
    drag.active = true;
    try { drag.el.setPointerCapture(e.pointerId); } catch {}
    drag.el.classList.add("dragging");
    drag.handRect = $app.querySelector(".seat.me .hand")?.getBoundingClientRect();
  }
  e.preventDefault();
  drag.el.style.translate = `${dx}px ${dy}px`;
  drag.el.style.pointerEvents = "none";
  const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest(".pilebox");
  drag.over = !!hit && myTurn();
  $app.querySelector(".pilebox")?.classList.toggle("over", drag.over);
  // Einfügestelle beim Sortieren anzeigen
  const hr = drag.handRect;
  drag.sorting = drag.inHand && !drag.over && hr && e.clientY > hr.top - 40;
  showInsert(drag.sorting ? insertIndex(e.clientX) : -1);
}, { passive: false });

function handCards() { return [...$app.querySelectorAll(".seat.me .hand .pc[data-id]")]; }
function insertIndex(x) {
  const others = handCards().filter((c) => Number(c.dataset.id) !== drag.id);
  let i = 0;
  for (const c of others) { const r = c.getBoundingClientRect(); if (x > r.left + r.width / 2) i++; }
  return i;
}
function showInsert(i) {
  const cards = handCards().filter((c) => Number(c.dataset.id) !== drag?.id);
  cards.forEach((c, k) => c.classList.toggle("shift", i >= 0 && k >= i));
}

function endDrag(e, ok) {
  if (!drag || e.pointerId !== drag.pointerId) return;
  const d = drag; drag = null;
  showInsert(-1);
  if (!d.active) return;
  suppressClick = performance.now() + 350; suppressEl = d.el;
  $app.querySelector(".pilebox")?.classList.remove("over");
  if (ok && d.over) {
    const pool = playablePool();
    const card = pool.find((c) => c.id === d.id);
    if (card && canPlay(card.r, S.pile)) {
      // gezogene Karte + alle bereits ausgewählten gleichen legen
      const selRank = [...ui.sel].map((x) => pool.find((c) => c.id === x)?.r)[0];
      if (selRank !== card.r) { ui.sel.clear(); ui.sel.add(d.id); } else ui.sel.add(d.id);
      d.el.style.visibility = "hidden";
      playSelected();
      return;
    }
    toast(card ? "Die passt gerade nicht." : "Du bist nicht dran.", "error");
  } else if (ok && d.inHand && e.clientY > (d.handRect?.top ?? 0) - 40) {
    // umsortieren
    const at = (() => { drag = d; const i = insertIndex(e.clientX); drag = null; return i; })();
    const order = orderedHand().map((c) => c.id).filter((id) => id !== d.id);
    order.splice(at, 0, d.id);
    ui.order = order; ui.custom = true;
  }
  render();
}
window.addEventListener("pointerup", (e) => endDrag(e, true));
window.addEventListener("pointercancel", (e) => endDrag(e, false));

// Hand an die verfügbare Breite anpassen – so sind immer alle Karten sichtbar
function fitHand() {
  const hand = $app.querySelector(".seat.me .hand");
  if (!hand) return;
  const cards = hand.querySelectorAll(".pc");
  const n = cards.length;
  hand.style.removeProperty("--fit-h");
  hand.style.removeProperty("--ov");
  if (!n) return;
  const avail = hand.clientWidth - 8;
  let h = cards[0].offsetHeight, cw = cards[0].offsetWidth;
  const gap = Math.max(4, cw * .08);
  if (n * cw + (n - 1) * gap <= avail) { hand.style.setProperty("--ov", `${-gap}px`); return; }
  let ov = (n * cw - avail) / (n - 1);
  const minVisible = .3; // mind. 30 % jeder Karte bleibt sichtbar (Ecke mit Wert)
  if (cw - ov < cw * minVisible) {
    cw = Math.max(26, avail / (1 + (n - 1) * minVisible));
    h = cw / .7;
    ov = n > 1 ? (n * cw - avail) / (n - 1) : 0;
    hand.style.setProperty("--fit-h", `${h}px`);
  }
  hand.style.setProperty("--ov", `${ov}px`);
}
window.addEventListener("orientationchange", () => setTimeout(() => { if (!typing()) render(); }, 250));

if (room) pendingAuth = takePendingAuth("shithead", room); // von der Startseite: direkt hinsetzen
if (myName) lookupName(myName);
connect(); render();
