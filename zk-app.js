// Zahlenkampf – Browser: Verbindung, 2D-Tisch, Bedienleiste für 3D, Dialoge
import { GAME_NAME, RULES, faceHTML, fmtV } from "./zk-cards.js";
import { photoFor, sharedName, setSharedName, takePendingAuth, lookupName, authFieldsHTML, readAuthForm, statsPanelHTML, boardsHTML, nameKey } from "./account.js";
import { winterOn, startSnow, screenSplat, throwBall, sounds } from "./winter.js";
import { chatBubble, chatPanelHTML } from "./fun.js";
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
const pid = store.get("zk_pid") || (() => { const id = makeId(); store.set("zk_pid", id); return id; })();
let myName = sharedName();
if (store.get("zk_portrait") === "1") document.body.classList.add("portrait-ok");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const roomFromUrl = () => (new URLSearchParams(location.search).get("r") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);

let room = roomFromUrl();
let ws = null, wsOpen = false, retry = 0, everConnected = false;
let S = null, lastLogN = null;
const ui = { sheet: null, f: {}, nameInfo: null, authErr: null, chatOpen: false, chatDraft: "" };
let pendingAuth = null;
const anim = { seen: new Set(), lastN: 0 };
const COLORS = ["#f2c14e", "#7fd1c7", "#f28c6b", "#b59cf5", "#9fd36a", "#f291c4"];

// ------------------------------------------------------------------ Verbindung
function connect() {
  if (!room) return;
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/ws/zahlenkampf/${room}`);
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
    } else if (m.type === "authok") {
      pendingAuth = null; ui.authErr = null; myName = m.name; setSharedName(m.name);
      if (ui.sheet?.type === "login") ui.sheet = null;
      if (m.created) toast(`Willkommen, ${m.name}! Merk dir deine PIN gut.`);
      render();
    } else if (m.type === "replaced") { toast(m.msg, "error"); setTimeout(goHome, 1200); }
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
  for (const l of fresh) if (["good", "big"].includes(l.kind)) toast(l.text, l.kind);
  anim.freshLog = fresh.length > 0;
  if (prev && st.turn?.pid === pid && prev.turn?.pid !== pid) navigator.vibrate?.(60);
  if (st.phase !== prev?.phase && st.phase !== "scoring" && st.phase !== "over" && ui.sheet?.type === "closedScore") ui.sheet = null;
  if (snowOn && st.phase === "playing" && prev?.phase !== "playing" && !store.get("sh_snowtip")) { store.set("sh_snowtip", "1"); setTimeout(() => toast("Tipp: Tipp auf einen Mitspieler, um ihn mit einem Schneeball abzuwerfen ❄️ (abschaltbar im Menü)"), 1500); }
  render();
}

// ------------------------------------------------------------------ Helfer
const me = () => S?.players.find((p) => p.id === pid);
const pname = (id) => (id === pid ? "Du" : S?.players.find((p) => p.id === id)?.name ?? "?");
const isHost = () => S?.hostId === pid;
const colorOf = (id) => COLORS[Math.max(0, S.players.findIndex((p) => p.id === id)) % COLORS.length];
const myTurn = () => S?.phase === "playing" && S.turn?.pid === pid;
const topCard = () => S?.discard?.[S.discard.length - 1] ?? null;
const downIdx = (p) => p.grid.map((c, i) => (c && c.v === undefined ? i : -1)).filter((i) => i >= 0);
const liveIdx = (p) => p.grid.map((c, i) => (c ? i : -1)).filter((i) => i >= 0);
const signed = (v) => (v > 0 ? `+${fmtV(v)}` : fmtV(v));
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

function toast(text, kind = "info") {
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.textContent = text;
  $toasts.appendChild(el);
  while ($toasts.children.length > 3) $toasts.firstChild.remove();
  setTimeout(() => el.remove(), kind === "error" ? 3200 : 2600);
}
function avatar(id, name) {
  const photo = photoFor(name);
  if (photo) return `<span class="av photo" style="--c:${colorOf(id)};background-image:url('${photo}')" role="img" aria-label="${esc(name)}"></span>`;
  return `<span class="av" style="--c:${colorOf(id)}">${esc((name || "?").slice(0, 1).toUpperCase())}</span>`;
}

// Was darf ich gerade antippen?
function tapInfo() {
  const m = me(), none = { slots: new Set(), deck: false, pile: false, hot: false };
  if (!S || !m || m.gone) return none;
  if (S.phase === "setup" && m.flips < 2) return { ...none, slots: new Set(downIdx(m)), hot: true };
  if (!myTurn()) return none;
  const t = S.turn;
  if (t.stage === "start") return { ...none, deck: S.deckCount > 0, pile: !!topCard() };
  if (t.stage === "drawn") return { ...none, slots: new Set(liveIdx(m)), pile: true };
  if (t.stage === "flip") return { ...none, slots: new Set(downIdx(m)), hot: true };
  return none;
}
function tapSlot(idx) {
  const m = me();
  if (!S || !m) return;
  if (S.phase === "setup") {
    if (m.flips >= 2) return toast("Du hast schon zwei Karten aufgedeckt.");
    if (m.grid[idx]?.v !== undefined) return toast("Die ist schon offen – nimm eine verdeckte.");
    send("flip", { idx }); return;
  }
  if (S.phase !== "playing") return;
  if (!myTurn()) return toast(`${pname(S.turn?.pid)} ist dran.`);
  const t = S.turn;
  if (t.stage === "start") return toast("Zieh zuerst: tippe auf den Stapel oder die Ablage.");
  if (t.stage === "drawn") { send("swap", { idx }); return; }
  if (t.stage === "flip") {
    if (m.grid[idx]?.v !== undefined) return toast("Tippe eine verdeckte Karte an.");
    send("flip", { idx });
  }
}
function tapDeck() {
  if (!myTurn()) return S?.phase === "playing" ? toast(`${pname(S.turn?.pid)} ist dran.`) : null;
  if (S.turn.stage !== "start") return toast(S.turn.stage === "drawn" ? "Du hast schon eine Karte – tausch sie oder wirf sie ab." : "Deck jetzt eine deiner Karten auf.");
  send("drawDeck");
}
function tapPile() {
  if (!myTurn()) return S?.phase === "playing" ? toast(`${pname(S.turn?.pid)} ist dran.`) : null;
  const t = S.turn;
  if (t.stage === "start") { if (topCard()) send("takeDiscard"); return; }
  if (t.stage === "drawn") { send(t.from === "deck" ? "discard" : "cancelTake"); return; }
  toast("Deck jetzt eine deiner verdeckten Karten auf.");
}

// ------------------------------------------------------------------ 3D-Ansicht (Ich-Perspektive)
const glOK = (() => { try { const c = document.createElement("canvas"); return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl"))); } catch { return false; } })();
let view3d = glOK && store.get("zk_view") !== "2d";
let snowOn = store.get("sh_snowballs") !== "0";
let soundOn = store.get("sh_sound") !== "0";
let scene3d = null, scene3dLoading = null;
const WINTER = winterOn();
if (WINTER) startSnow({ density: 0.3, z: 1 });
const stage = (() => { const d = document.createElement("div"); d.id = "stage3d"; d.style.display = "none"; document.body.prepend(d); return d; })();
const in3d = () => view3d && !!S && !!me() && ["setup", "playing", "scoring", "over"].includes(S.phase);
function ensureScene() {
  if (scene3d || scene3dLoading) return;
  const fonts = Promise.race([Promise.all(["800 40px Cinzel", "800 40px 'Exo 2'", "700 13px 'Exo 2'"].map((f) => document.fonts?.load(f))).catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
  scene3dLoading = fonts.then(() => import("./zk-3d.js")).then((m) => {
    scene3d = m.createTable3D(stage, { photo: photoFor, onPick: on3dPick, snowOn: () => snowOn });
    scene3d.setSound(soundOn);
    window.__zk3d = scene3d; window.__zkS = () => S; window.__zkTap = () => tapInfo(); // für Tests
    scene3dLoading = null;
    render();
  }).catch((e) => { console.error(e); view3d = false; scene3dLoading = null; toast("3D geht auf diesem Gerät nicht – zeige 2D.", "error"); render(); });
}
const view3dState = () => ({ pid, color: colorOf, tap: tapInfo() });
function on3dPick(pick) {
  if (!S) return;
  if (pick.kind === "avatar") return throwAt(pick.id);
  if (pick.kind === "slot") return tapSlot(pick.idx);
  if (pick.kind === "deck") return tapDeck();
  if (pick.kind === "pile") return tapPile();
  if (pick.kind === "held") toast(S.turn?.from === "deck" ? "Tippe eine deiner Karten zum Tauschen – oder die Ablage zum Abwerfen." : "Tippe die Karte an, die du dafür abwirfst.");
}

// ------------------------------------------------------------------ Chat, Länder & Schneebälle (wie bei Shithead)
let chatT = 0;
function sendChat(data) {
  const t = Date.now();
  if (t - chatT < 1300) { toast("Nicht so schnell 😄"); return false; }
  chatT = t; send("chat", data); return true;
}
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
function anchor2d(id) {
  const el = $app.querySelector(`[data-seat="${id}"] .who`) ?? $app.querySelector(`[data-seat="${id}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, top: r.top };
}
function showChat(id, item) {
  const p = S?.players.find((x) => x.id === id);
  if (!p) return;
  if (id === pid) {
    const hb = $app.querySelector(in3d() ? ".hud-bottom" : ".seat.me") ?? $app.querySelector(".seat.me");
    const r = hb?.getBoundingClientRect();
    chatBubble(item, { x: innerWidth / 2, y: r ? r.top - 8 : innerHeight * 0.7, name: "Du", sound: soundOn, nat: myNat() });
    return;
  }
  const a = in3d() ? scene3d?.anchorOf(id) : anchor2d(id);
  if (!a) return;
  const nat = p.nat ?? "de";
  if (a.top < 110) chatBubble(item, { x: a.x + (a.x < innerWidth / 2 ? 165 : -165), y: Math.max(8, a.top), name: p.name, sound: soundOn, below: true, side: true, nat });
  else chatBubble(item, { x: a.x, y: a.top - 6, name: p.name, sound: soundOn, nat });
}
let throwT = 0;
function throwAt(id) {
  if (!snowOn || id === pid || !S || S.phase === "lobby") return;
  const t = Date.now();
  if (t - throwT < 900) return;
  throwT = t; send("throw", { to: id });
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
const chatOK = () => !!me() && S && S.phase !== "lobby";
const chatBtn = () => (chatOK() ? `<button class="btn mini icon chatbtn ${ui.chatOpen ? "on" : ""}" data-act="chatToggle" aria-label="Chat" aria-expanded="${!!ui.chatOpen}">💬</button>` : "");
const chatPanel = () => (ui.chatOpen && chatOK() ? chatPanelHTML({ nat: myNat(), log: chatLog, draft: ui.chatDraft ?? "" }) : "");
const natPickHTML = () => {
  const mine = me();
  if (!mine || S.phase !== "setup" || mine.gone) return "";
  return `<div class="natpick ${mine.nat ? "done" : ""}">${mine.nat ? "" : `<span class="natq">Für wen spielst du diese Runde?</span>`}
    ${Object.entries(NAT_INFO).map(([k, n]) => `<button class="natbtn ${mine.nat === k ? "on" : ""}" data-act="nat" data-nat="${k}" aria-pressed="${mine.nat === k}"><span>${n.flag}</span>${n.name}</button>`).join("")}</div>`;
};

// ------------------------------------------------------------------ Status
function statusLine() {
  const m = me();
  if (S.phase === "setup") {
    if (!m || m.gone) return { big: "Die anderen decken auf …" };
    const waiting = S.players.filter((p) => !p.gone && !p.ready && p.id !== pid).map((p) => p.name);
    if (m.ready) return { big: "Bereit!", sub: waiting.length ? `Warte auf ${waiting.join(", ")} …` : "Gleich geht's los." };
    const need = [!m.nat && "dein Land", m.flips < 2 && `${2 - m.flips === 2 ? "zwei Karten" : "noch eine Karte"} aufdecken`].filter(Boolean);
    return { big: m.flips < 2 ? "Deck zwei Karten auf" : "Wähl dein Land", sub: `Noch offen: ${need.join(" und ")}. Die höchste Summe fängt an.`, mine: true };
  }
  if (S.phase === "scoring") return { big: `Runde ${S.round} vorbei`, sub: "Alle Karten sind aufgedeckt." };
  if (S.phase === "over") return { big: "Partie vorbei!", sub: `Jemand hat ${S.endAt} Punkte erreicht.` };
  const t = S.turn;
  if (!t) return { big: "" };
  const last = S.ender ? (S.ender === pid ? "Du hast alles offen – die anderen sind noch einmal dran." : `${pname(S.ender)} hat alles offen – noch ${plural(S.finalTodo.length, "Zug", "Züge")}.`) : "";
  if (t.pid !== pid) {
    const hold = t.drawn ? ` · hält eine ${fmtV(t.drawn.v)}` : "";
    return { big: `${pname(t.pid)} ist dran${hold}`, sub: last };
  }
  const lastTurn = S.ender ? "Dein letzter Zug! " : "";
  if (t.stage === "start") return { big: S.ender ? "Letzter Zug!" : "Du bist dran", sub: `${lastTurn}Zieh vom Stapel oder nimm die ${fmtV(topCard()?.v ?? 0)} von der Ablage.`, mine: true };
  if (t.stage === "drawn") return t.from === "deck"
    ? { big: `Du hast eine ${fmtV(t.drawn.v)}`, sub: "Tippe eine deiner Karten zum Tauschen – oder die Ablage zum Abwerfen.", mine: true }
    : { big: `Wohin mit der ${fmtV(t.drawn.v)}?`, sub: "Tippe die Karte, die du dafür abwirfst.", mine: true };
  return { big: "Deck eine Karte auf", sub: "Tippe eine deiner verdeckten Karten an.", mine: true, bad: false };
}

function actionsHTML() {
  const t = S.turn;
  let out = "";
  if (S.phase === "setup") out += natPickHTML();
  if (myTurn() && t.stage === "drawn") out += t.from === "deck"
    ? `<button class="btn ghost" data-act="pile">Abwerfen &amp; aufdecken</button>`
    : `<button class="btn ghost" data-act="pile">Zurücklegen</button>`;
  if ((S.phase === "scoring" || S.phase === "over") && ui.sheet?.type === "closedScore") out += `<button class="btn gold" data-act="close">Ergebnis</button>`;
  return out;
}
function myChip() {
  const m = me();
  if (!m) return "";
  const res = S.result && (S.phase === "scoring" || S.phase === "over") ? S.result.rows.find((r) => r.pid === pid) : null;
  return `<div class="mychip">${avatar(pid, m.name)}<span>${m.nat ? NAT_INFO[m.nat].flag + " " : ""}Du</span>${S.phase === "playing" ? `<small>offen ${fmtV(m.shown)}</small>` : ""}${res ? `<small>Runde ${signed(res.score)}${res.doubled ? " (×2)" : ""}</small>` : ""}<b title="Gesamtpunkte">${fmtV(m.total)}</b></div>`;
}

function hud3dView() {
  const status = statusLine();
  const lastLog = S.log.slice(-1).map((l) => esc(l.text)).join("");
  return `<div class="hud3d zkhud">
    <div class="hud-top">
      <button class="btn mini" data-act="menu">☰ ${esc(S.code)}</button>
      <div class="hud-status ${status.mine ? "mine" : ""}">
        <div class="big">${esc(status.big)}</div>
        ${status.sub ? `<div class="sub">${esc(status.sub)}</div>` : ""}
        <div class="ticker ${anim.freshLog ? "fresh" : ""}">${lastLog}</div>
      </div>
      <div class="hud-r">
        ${chatBtn()}
        <button class="btn mini icon" data-act="sound" aria-label="${soundOn ? "Ton aus" : "Ton an"}">${soundOn ? "🔊" : "🔇"}</button>
        <button class="btn mini" data-act="scores">Punkte</button>
        <button class="btn mini" data-act="rules">Regeln</button>
        ${chatPanel()}
      </div>
    </div>
    <div class="hud-bottom">
      <div class="actions">${actionsHTML()}</div>
      ${myChip()}
    </div>
  </div>`;
}

// ------------------------------------------------------------------ Rendern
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
  const sh = document.querySelector(".sheet");
  const st = sh ? sh.scrollTop : 0, hadSheet = !!sh;
  if (!room) { location.replace("/?spiel=zahlenkampf"); return; }
  else if (!S) $app.innerHTML = `<div class="screen"><div class="home"><h1 class="mark">Zahlenkampf</h1><p class="tag">${everConnected ? "Lade Tisch …" : "Verbinde …"}</p></div></div>`;
  else if (S.phase === "lobby") $app.innerHTML = lobbyView();
  else if (in3d()) $app.innerHTML = hud3dView();
  else $app.innerHTML = tableView();
  const use3d = !!S && in3d();
  document.body.classList.toggle("is3d", use3d);
  if (use3d) { ensureScene(); scene3d?.show(true); } else scene3d?.show(false);
  if (use3d && scene3d) {
    const hb = $app.querySelector(".hud-bottom");
    scene3d.setInsets(hb ? hb.getBoundingClientRect().height + 8 : 80);
    const hs = $app.querySelector(".hud-status")?.getBoundingClientRect();
    const top = hs && hs.top < innerHeight * 0.3;
    const bar = [...$app.querySelectorAll(".hud-top > .btn, .hud-r")].map((e) => e.getBoundingClientRect());
    const barBottom = Math.max(40, ...bar.map((r) => r.bottom));
    const rect = (r) => ({ x: r.left, y: r.top, w: r.width, h: r.height });
    scene3d.setHud({ top: barBottom, rects: [...bar, ...(hs ? [hs] : [])].map(rect), pad: (top ? hs.bottom : barBottom) + 8 });
    scene3d.setSideInset(hs && !top ? hs.right + 10 : 0);
    scene3d.update(S, view3dState());
  }
  $app.insertAdjacentHTML("beforeend", sheetView());
  if (room && S && !wsOpen) $app.insertAdjacentHTML("beforeend", `<div class="conn">Verbindung weg – verbinde neu …</div>`);
  const sh2 = document.querySelector(".sheet");
  if (sh2) { sh2.scrollTop = st; if (hadSheet) sh2.style.animation = "none"; }
  anim.seen = new Set([...$app.querySelectorAll(".zc.up[data-cid]")].map((e) => e.dataset.cid));
}

// ------------------------------------------------------------------ Lobby
function lobbyView() {
  const inRoom = !!me();
  const n = S.players.length;
  return `<div class="screen"><div class="lobby">
    <div class="lcol">
      <div class="lobbyhead">
        <a class="back" href="/">← Kacki Royal</a>
        <div class="codelbl">Zahlenkampf · Tischcode</div>
        <div class="code">${esc(S.code)}</div>
        <div class="row wrap"><button class="btn gold" data-act="share">Einladungslink teilen</button>
        <button class="btn ghost" data-act="rules">Regeln</button>${inRoom ? `<button class="btn ghost" data-act="boards">Bestenliste</button>` : ""}</div>
      </div>
      ${statsPanel()}
    </div>
    <div class="panel">
      <h2>Am Tisch (${n}/${RULES.MAX_PLAYERS})</h2>
      <ul class="plist">${S.players.map((p) => `<li>${avatar(p.id, p.name)}<span class="nm">${esc(p.name)}${p.id === pid ? " (du)" : ""}</span>
        <span class="dot ${p.online ? "" : "off"}"></span>${p.id === S.hostId ? `<span class="badge">Gastgeber</span>` : ""}
        ${isHost() && p.id !== pid ? `<button class="x" data-act="kick" data-id="${p.id}" aria-label="${esc(p.name)} entfernen">✕</button>` : ""}</li>`).join("")}</ul>
      ${!inRoom ? `<form data-form="joinlobby" class="joinform">${authFieldsHTML({ f: ui.f, fallbackName: myName, info: ui.nameInfo, err: ui.authErr })}<button class="btn gold block">Hinsetzen</button></form>` : ""}
      <p class="hint">Gespielt wird, bis jemand ${RULES.END_AT} Punkte hat. Wenigste Punkte gewinnt.</p>
      ${isHost()
        ? `<button class="btn gold block" data-act="start" ${n < RULES.MIN_PLAYERS ? "disabled" : ""}>Karten austeilen</button>
           ${n < RULES.MIN_PLAYERS ? `<p class="hint">Teile den Link – ab ${RULES.MIN_PLAYERS} Spielern geht's los.</p>` : ""}`
        : inRoom ? `<p class="hint">Warte, bis ${esc(pname(S.hostId))} austeilt.</p>` : ""}
      ${inRoom ? `<button class="linkish" data-act="leave">Aufstehen</button>` : ""}
    </div>
  </div></div>`;
}
function statsPanel() {
  return statsPanelHTML({ game: "zahlenkampf", group: S.group, seated: S.players.filter((p) => !p.gone), pid, votes: S.votes, canVote: ["lobby", "scoring", "over"].includes(S.phase), avatar });
}

// ------------------------------------------------------------------ 2D-Tisch
function cardHTML(owner, c, i, tap) {
  if (!c) return `<span class="zc gap" aria-hidden="true"></span>`;
  const up = c.v !== undefined;
  const can = owner === pid && tap.slots.has(i);
  const flip = up && anim.seen.size && !anim.seen.has(String(c.id));
  const last = S.last && S.last.by === owner && S.last.idx === i && ["swap", "flip"].includes(S.last.kind);
  return `<button class="zc ${up ? "up" : "down"} ${can ? "tap" : ""} ${can && tap.hot ? "hot" : ""} ${flip ? "flip" : ""} ${last ? "fresh" : ""}" data-cid="${c.id}" ${can ? `data-act="slot" data-idx="${i}"` : "tabindex=-1"} aria-label="${up ? `Karte ${fmtV(c.v)}` : "verdeckte Karte"}">${up ? faceHTML(c.v) : `<span class="back"></span>`}</button>`;
}
function gridHTML(p, tap) {
  return `<div class="zgrid">${p.grid.map((c, i) => cardHTML(p.id, c, i, tap)).join("")}</div>`;
}
function seatHTML(p, pos, tap) {
  const turn = S.phase === "playing" && S.turn?.pid === p.id;
  const res = S.result && (S.phase === "scoring" || S.phase === "over") ? S.result.rows.find((r) => r.pid === p.id) : null;
  const tags = [
    S.phase === "setup" ? (p.ready ? `<span class="tag ok">bereit</span>` : `<span class="tag">${p.nat ? `${p.flips}/2` : "Land?"}</span>`) : "",
    S.ender === p.id ? `<span class="tag ender">alles offen</span>` : "",
    S.phase === "playing" && S.ender && S.finalTodo?.includes(p.id) ? `<span class="tag">letzter Zug</span>` : "",
    res ? `<span class="tag score ${S.result.winners.includes(p.id) ? "win" : ""} ${res.doubled ? "dbl" : ""}">${signed(res.score)}${res.doubled ? " ×2" : ""}</span>` : "",
    p.gone ? `<span class="tag">raus</span>` : "",
  ].join("");
  return `<section class="seat ${pos} ${turn ? "turn" : ""} ${p.gone ? "gone" : ""}" data-seat="${p.id}" style="--c:${colorOf(p.id)}">
    <div class="who" data-pid="${p.id}" ${snowOn && p.id !== pid ? `data-act="throw" data-id="${p.id}" title="Schneeball werfen"` : ""}>${avatar(p.id, p.name)}<span class="nm">${p.nat ? `${NAT_INFO[p.nat].flag} ` : ""}${esc(p.id === pid ? "Du" : p.name)}</span>
      <span class="pts" title="Gesamtpunkte">${fmtV(p.total)}</span>${S.phase === "playing" ? `<span class="open" title="Summe der offenen Karten">offen ${fmtV(p.shown)}</span>` : ""}${p.online || p.id === pid ? "" : `<span class="dot off" title="offline"></span>`}${tags}</div>
    ${gridHTML(p, tap)}
  </section>`;
}
function seatOrder() {
  const n = S.players.length;
  const mi = Math.max(0, S.players.findIndex((p) => p.id === pid));
  const others = Array.from({ length: n - 1 }, (_, k) => S.players[(mi + 1 + k) % n]);
  const pos = { 2: ["top"], 3: ["left", "right"], 4: ["left", "top", "right"], 5: ["left", "top", "top", "right"], 6: ["left", "top", "top", "top", "right"] }[n] ?? [];
  if (matchMedia("(orientation: portrait)").matches) return others.map((p) => [p, "top"]);
  return others.map((p, i) => [p, pos[i] ?? "top"]);
}
function tableView() {
  const tap = tapInfo();
  const order = seatOrder();
  const seats = order.filter(([, pos]) => pos !== "top").map(([p, pos]) => seatHTML(p, pos, tap)).join("")
    + `<div class="topseats">${order.filter(([, pos]) => pos === "top").map(([p]) => seatHTML(p, "top", tap)).join("")}</div>`;
  const status = statusLine();
  const t = S.turn, top = topCard(), under = S.discard[S.discard.length - 2];
  const held = t?.drawn ? `<div class="held ${t.pid === pid ? "mine" : ""}"><span class="lbl">${t.pid === pid ? (t.from === "deck" ? "Gezogen" : "Von der Ablage") : `${esc(pname(t.pid))} hält`}</span><span class="zc up big">${faceHTML(t.drawn.v)}</span></div>` : "";
  const mine = me();
  return `<div class="table zk n${S.players.length}">
    <div class="corner l"><button class="btn mini" data-act="menu">☰ ${esc(S.code)}</button></div>
    <div class="corner r">${chatBtn()}<button class="btn mini" data-act="scores">Punkte</button><button class="btn mini" data-act="rules">Regeln</button>${chatPanel()}</div>
    ${seats}
    <div class="center">
      <div class="piles">
        <button class="deck ${tap.deck ? "can" : ""}" data-act="deck" ${tap.deck ? "" : "tabindex=-1"} aria-label="Vom Stapel ziehen">
          <span class="zc down"><span class="back"></span></span><span class="zc down"><span class="back"></span></span><span class="cnt">${S.deckCount}</span></button>
        <button class="pile ${tap.pile ? "can" : ""}" data-act="pile" ${tap.pile ? "" : "tabindex=-1"} aria-label="Ablage">
          ${under ? `<span class="zc up under">${faceHTML(under.v)}</span>` : ""}${top ? `<span class="zc up">${faceHTML(top.v)}</span>` : `<span class="zc gap"></span>`}<span class="cnt">Ablage</span></button>
        ${held}
      </div>
      <div class="status ${status.mine ? "mine" : ""}">
        <div class="big">${esc(status.big)}</div>
        ${status.sub ? `<div class="sub">${esc(status.sub)}</div>` : ""}
        <div class="ticker ${anim.freshLog ? "fresh" : ""}">${S.log.slice(-2).map((l) => esc(l.text)).join("<br>")}</div>
      </div>
    </div>
    ${mine ? seatHTML(mine, "me", tap).replace(/<\/section>$/, `<div class="actions">${actionsHTML()}</div></section>`)
      : `<section class="seat me"><div class="who"><span class="nm">Du schaust zu</span></div><div class="actions"><button class="btn mini" data-act="login">${S.phase === "over" ? "Bei der nächsten Partie mitspielen" : "Das ist mein Platz – anmelden"}</button></div></section>`}
  </div>
  <div class="rotate"><div><span class="phone">📱</span><p>Dreh dein Handy quer – dann siehst du den ganzen Tisch. Oder nimm die 3D-Ansicht.</p><button class="btn gold" data-act="portraitok">Hochkant weiterspielen</button></div></div>`;
}

// ------------------------------------------------------------------ Dialoge
function sheetView() {
  if (!S) return "";
  if ((S.phase === "scoring" || S.phase === "over") && !ui.sheet) {
    if (scene3d && in3d() && scene3d.revealing) { clearTimeout(anim.revealT); anim.revealT = setTimeout(render, 400); return ""; }
    return wrap(resultSheet());
  }
  if (!ui.sheet) return "";
  const t = ui.sheet.type;
  if (t === "rules") return wrap(rulesSheet());
  if (t === "scores") return wrap(scoreTable(false));
  if (t === "menu") return wrap(menuSheet());
  if (t === "boards") return wrap(boardsSheet());
  if (t === "login") return wrap(loginSheet());
  return "";
}
const wrap = (inner) => `<div class="scrim" data-act="close"><div class="sheet" role="dialog" aria-modal="true">${inner}</div></div>`;

function scoreTable(withRound) {
  const res = S.result;
  const rounds = Math.max(0, ...S.players.map((p) => p.scores.length));
  const from = Math.max(0, rounds - 8);
  const ps = [...S.players].sort((a, b) => a.total - b.total);
  const rows = ps.map((p) => {
    const r = withRound ? res?.rows.find((x) => x.pid === p.id) : null;
    const win = S.phase === "over" && res?.gameWinners?.includes(p.id);
    const bar = Math.min(100, Math.max(0, (p.total / S.endAt) * 100));
    return `<tr class="${win ? "win" : r && res.winners.includes(p.id) ? "rwin" : ""} ${p.gone ? "gone" : ""}">
      <td><span class="pwho">${avatar(p.id, p.name)}<span class="nm">${esc(p.id === pid ? "Du" : p.name)}${win ? " 🏆" : ""}</span></span></td>
      ${p.scores.slice(from).map((v, i) => `<td class="num r ${from + i === rounds - 1 ? "now" : ""}">${v == null ? "–" : fmtV(v)}</td>`).join("")}${Array.from({ length: rounds - from - p.scores.slice(from).length }, () => `<td class="num r">–</td>`).join("")}
      <td class="num total"><b>${fmtV(p.total)}</b><span class="tbar"><i style="width:${bar}%"></i></span></td></tr>`;
  }).join("");
  const head = `<tr><th></th>${Array.from({ length: rounds - from }, (_, i) => `<th class="num">R${from + i + 1}</th>`).join("")}<th class="num">Gesamt</th></tr>`;
  const title = withRound ? "" : `<h3>Punktestand · Runde ${S.round || 1}</h3><p class="hint">Bei ${S.endAt} Punkten ist Schluss – wenigste Punkte gewinnt.</p>`;
  return `${title}<div class="scrollx"><table class="scores zscores"><thead>${head}</thead><tbody>${rows}</tbody></table></div>
    ${withRound ? "" : `<button class="btn ghost" data-act="close">Schließen</button>`}`;
}

function resultSheet() {
  const res = S.result;
  const over = S.phase === "over";
  const rows = res.rows.slice().sort((a, b) => a.score - b.score).map((r) => {
    const p = S.players.find((x) => x.id === r.pid);
    const best = res.winners.includes(r.pid);
    return `<li class="${best ? "best" : ""} ${r.doubled ? "dbl" : ""}">${avatar(r.pid, p?.name)}<span class="nm">${esc(pname(r.pid))}${res.ender === r.pid ? ` <span class="tag ender">hat beendet</span>` : ""}</span>
      <span class="calc">${r.doubled ? `${fmtV(r.raw)} × 2 =` : ""}${r.cols?.length ? ` <small>⚔️ ${r.cols.length}× Spalte weg</small>` : ""}</span><b>${signed(r.score)}</b></li>`;
  }).join("");
  const ender = res.rows.find((r) => r.pid === res.ender);
  let head;
  if (over) {
    const w = res.gameWinners ?? [];
    head = w.includes(pid) ? (w.length > 1 ? `Ihr gewinnt die Partie: ${w.map(pname).join(" & ")}! 🏆` : "Du gewinnst die Partie! 🏆") : `${w.map(pname).join(" & ")} ${w.length > 1 ? "gewinnen" : "gewinnt"} die Partie! 🏆`;
  } else head = `Runde ${res.round}: ${res.winners.map(pname).join(" & ")} ${res.winners.length > 1 ? "sind" : res.winners[0] === pid ? "bist" : "ist"} am besten`;
  const note = ender?.doubled ? `<p class="hint">${esc(pname(res.ender))} hat die Runde beendet, lag aber nicht allein vorne – die Punkte zählen doppelt.</p>`
    : ender ? `<p class="hint">${esc(pname(res.ender))} hat die Runde beendet${ender.raw > 0 && res.rows.some((r) => r !== ender && r.raw <= ender.raw) ? "" : " und lag allein vorne"}.</p>` : "";
  return `<h3>${esc(head)}</h3>
    <ol class="rres">${rows}</ol>
    ${note}
    ${scoreTable(true)}
    ${over ? `<div class="sheetstats">${statsPanel()}</div>` : ""}
    ${isHost() ? `<div class="row"><button class="btn gold grow" data-act="start">${over ? "Neue Partie" : "Nächste Runde"}</button>${over ? `<button class="btn ghost" data-act="lobbyconfirm">Zur Lobby</button>` : ""}</div>` : `<p class="hint">Warte auf ${esc(pname(S.hostId))} …</p>`}
    <button class="btn ghost" data-act="closeScore">Tisch ansehen</button>`;
}
function boardsSheet() {
  return `<h3>Bestenliste</h3><p class="hint">Jede Besetzung zählt für sich. Gezählt wird jede fertige Partie – Sieg = wenigste Punkte.</p>
    <div class="boards">${boardsHTML({ game: "zahlenkampf", groups: ui.sheet.groups || [], currentKey: S.group?.key })}</div>
    <button class="btn ghost" data-act="close">Schließen</button>`;
}
function loginSheet() {
  const next = S.phase === "over";
  return `<h3>${next ? "Mitspielen" : "Platz übernehmen"}</h3>
    <p class="hint">${next ? "Melde dich an – bei der nächsten Partie bist du dabei." : "Du sitzt schon an diesem Tisch, aber auf einem anderen Gerät? Melde dich an – dann spielst du hier weiter."}</p>
    <form data-form="joinlobby" class="joinform">${authFieldsHTML({ f: ui.f, fallbackName: myName, info: ui.nameInfo, err: ui.authErr })}<button class="btn gold block">Anmelden</button></form>
    <button class="btn ghost" data-act="close">Abbrechen</button>`;
}
function menuSheet() {
  return `<h3>Tisch ${esc(S.code)}</h3>
    <button class="btn gold block" data-act="share">Einladungslink teilen</button>
    ${me() ? `<button class="btn ghost block" data-act="boards">Bestenliste</button>` : ""}
    <button class="btn ghost block" data-act="snowToggle">Schneebälle: ${snowOn ? "an ❄️ – ausschalten" : "aus – einschalten"}</button>
    ${glOK && me() ? `<button class="btn ghost block" data-act="view3d">${view3d ? "Zur 2D-Ansicht wechseln" : "Zur 3D-Ansicht wechseln (Ich-Perspektive)"}</button>` : ""}
    ${isHost() ? `<button class="btn ghost block" data-act="lobbyconfirm">Partie beenden &amp; zur Lobby</button>` : ""}
    <button class="btn ghost block" data-act="exit">Zur Startseite</button>
    ${kickList()}
    <button class="btn ghost" data-act="close">Zurück</button>`;
}
// Ist jemand weg? Der Gastgeber kann ihn aus der Partie nehmen, damit es weitergeht.
function kickList() {
  if (!isHost() || !["setup", "playing"].includes(S.phase)) return "";
  const others = S.players.filter((p) => p.id !== pid && !p.gone);
  if (!others.length) return "";
  return `<div class="kicks"><p class="hint">Ist jemand weg? Nimm ihn aus der Partie, damit es weitergeht:</p>
    ${others.map((p) => `<button class="btn ghost mini" data-act="kick" data-id="${p.id}">${esc(p.name)}${p.online ? "" : " (offline)"} rausnehmen</button>`).join("")}</div>`;
}
function rulesSheet() {
  const chip = (v) => `<span class="zc up mini">${faceHTML(v)}</span>`;
  return `<div class="rules"><h3>So geht Zahlenkampf</h3>
    <p><b>Ziel:</b> Über mehrere Runden möglichst wenige Punkte sammeln. Sobald jemand insgesamt ${RULES.END_AT} oder mehr hat, ist die Partie vorbei – die niedrigste Gesamtpunktzahl gewinnt.</p>
    <div class="zrow">${[-2, -1, 0, 3, 7, 12].map(chip).join("")}</div>
    <p class="hint">150 Karten von −2 bis 12. Die Farbe zeigt, wie teuer eine Karte ist.</p>
    <p><b>Vorbereitung:</b> Jeder bekommt 12 verdeckte Karten in 3 Reihen × 4 Spalten und deckt zwei davon auf. Wer die höchste Summe hat, fängt an. In den nächsten Runden beginnt, wer die letzte beendet hat.</p>
    <p><b>Dein Zug</b> (im Uhrzeigersinn) – eine von zwei Möglichkeiten:</p>
    <p><b>A · Vom Stapel ziehen:</b> Du siehst die Karte und tauschst sie gegen eine beliebige eigene Karte (die alte kommt offen auf die Ablage) – oder du wirfst sie ab und deckst dafür eine deiner verdeckten Karten auf.</p>
    <p><b>B · Von der Ablage nehmen:</b> Die oberste Ablagekarte musst du gegen eine eigene Karte tauschen. Einfach wieder ablegen geht nicht (zurücklegen, solange du noch nicht getauscht hast, schon).</p>
    <p><b>Spalte weg:</b> Drei gleiche offene Karten übereinander verschwinden sofort und zählen nicht mehr.</p>
    <p><b>Rundenende:</b> Hat jemand alle Karten offen (oder abgeräumt), ist jeder andere noch genau einmal dran. Dann wird alles aufgedeckt und gezählt.</p>
    <p><b>Aufgepasst:</b> Wer die Runde beendet, muss allein die wenigsten Punkte haben – sonst zählen seine Punkte doppelt (nur wenn sie positiv sind).</p>
  </div><button class="btn ghost" data-act="close">Schließen</button>`;
}

// ------------------------------------------------------------------ Eingaben
function goHome() {
  room = "";
  if (ws) { ws.onclose = null; ws.close(); }
  location.href = "/";
}
window.addEventListener("popstate", () => { if (roomFromUrl() !== room) location.reload(); });
let resizeT;
window.addEventListener("resize", () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (!typing()) render(); }, 120); });
window.addEventListener("orientationchange", () => setTimeout(() => { if (!typing()) render(); }, 250));

$app.addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.dataset.form === "chat") {
    const inp = f.querySelector("input");
    const text = inp.value.trim();
    if (text && sendChat({ text })) { inp.value = ""; ui.chatDraft = ""; ui.f.chattext = ""; }
    return;
  }
  const r = readAuthForm(f);
  if (r.error) { ui.authErr = r.error; render(); return; }
  myName = r.name; setSharedName(r.name);
  ui.authErr = null; ui.f.pin = ""; ui.f.pin2 = "";
  if (!wsOpen) { ui.authErr = "Keine Verbindung – versuche es gleich nochmal."; render(); return; }
  send("join", { name: r.name, pin: r.pin });
});

let lookupT;
async function refreshName(name) {
  const r = await lookupName(name);
  if (!r || nameKey(ui.f.name ?? myName) !== r.key) return;
  ui.nameInfo = r; render();
}
$app.addEventListener("input", (e) => {
  const el = e.target;
  if (!el.name || !el.closest("form")) return;
  if (el.classList.contains("pin")) el.value = el.value.replace(/\D/g, "").slice(0, 4);
  ui.f[el.name] = el.value;
  if (el.name === "chattext") { ui.chatDraft = el.value; return; }
  if (el.name === "name") { ui.authErr = null; clearTimeout(lookupT); lookupT = setTimeout(() => refreshName(el.value), 350); }
});

$app.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-act]");
  if (!el || !el.dataset.act) return;
  const act = el.dataset.act;
  if (act === "close" && el.classList.contains("scrim") && e.target !== el) return;
  switch (act) {
    case "close": ui.sheet = null; break;
    case "closeScore": ui.sheet = { type: "closedScore" }; break;
    case "rules": ui.sheet = { type: "rules" }; break;
    case "scores": ui.sheet = { type: "scores" }; break;
    case "menu": ui.sheet = { type: "menu" }; break;
    case "exit": goHome(); return;
    case "portraitok": document.body.classList.add("portrait-ok"); store.set("zk_portrait", "1"); return;
    case "boards": send("boards"); return;
    case "login": ui.sheet = { type: "login" }; ui.authErr = null; break;
    case "vote": send("vote", { on: el.dataset.on === "1" }); return;
    case "share": {
      const url = `${location.origin}/zahlenkampf?r=${S.code}`;
      try {
        if (navigator.share) await navigator.share({ title: GAME_NAME, text: `Komm an meinen Zahlenkampf-Tisch! Code: ${S.code}`, url });
        else { await navigator.clipboard.writeText(url); toast("Link kopiert."); }
      } catch {}
      return;
    }
    case "start": ui.sheet = null; send("start"); return;
    case "lobbyconfirm": if (confirm("Partie beenden und zurück zur Lobby? Die Punkte gehen verloren.")) { ui.sheet = null; send("lobby"); } return;
    case "leave": send("leave"); setTimeout(goHome, 150); return;
    case "kick": { const p = S.players.find((x) => x.id === el.dataset.id); if (p && confirm(S.phase === "lobby" || S.phase === "over" ? `${p.name} entfernen?` : `${p.name} aus der Partie nehmen? Die Punkte zählen dann nicht mehr.`)) { ui.sheet = null; send("kick", { target: p.id }); render(); } return; }
    case "slot": tapSlot(Number(el.dataset.idx)); return;
    case "deck": tapDeck(); return;
    case "pile": tapPile(); return;
    case "nat": send("nat", { nat: el.dataset.nat }); return;
    case "view3d": view3d = !view3d; store.set("zk_view", view3d ? "3d" : "2d"); ui.sheet = null; break;
    case "chatToggle": ui.chatOpen = !ui.chatOpen; if (ui.chatOpen) requestAnimationFrame(() => { const l = $app.querySelector(".clog"); if (l) l.scrollTop = l.scrollHeight; }); break;
    case "chat": ui.chatOpen = false; sendChat({ id: el.dataset.id }); break;
    case "throw": throwAt(el.dataset.id); return;
    case "snowToggle": snowOn = !snowOn; store.set("sh_snowballs", snowOn ? "1" : "0"); ui.sheet = null; toast(snowOn ? "Schneebälle an – tipp auf einen Mitspieler ❄️" : "Schneebälle aus."); break;
    case "sound": soundOn = !soundOn; store.set("sh_sound", soundOn ? "1" : "0"); scene3d?.setSound(soundOn); break;
    default: return;
  }
  render();
});

window.__zkS = () => S; // für Tests
if (room) pendingAuth = takePendingAuth("zahlenkampf", room);
if (myName) refreshName(myName);
connect(); render();
