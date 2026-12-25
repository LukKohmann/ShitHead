import { GAME_NAME, RULES, POWERS, cardName, cardValue } from "./cb-cards.js";
import { cardFaceSVG } from "./cb-cardart.js";
import { photoFor, sharedName, setSharedName, takePendingAuth, lookupName, authFieldsHTML, readAuthForm, statsPanelHTML, boardsHTML, nameKey } from "./account.js";
import { winterOn, startSnow, screenSplat, throwBall, sounds } from "./winter.js";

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
const pid = store.get("cb_pid") || (() => { const id = makeId(); store.set("cb_pid", id); return id; })();
let myName = sharedName();
let pendingAuth = null; // Name + PIN von der Startseite (wird nie gespeichert)
if (store.get("cb_portrait") === "1") document.body.classList.add("portrait-ok");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const roomFromUrl = () => (new URLSearchParams(location.search).get("r") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);

let room = roomFromUrl();
let ws = null, wsOpen = false, retry = 0, everConnected = false;
let S = null, clockOffset = 0, lastLogN = null;
const ui = { sheet: null, cambioArm: false, f: {}, nameInfo: null, authErr: null };
const anim = { seen: new Set(), lastN: 0, pulse: [], heldId: null, marks: {}, rects: null, fresh: null, prevFrom: null };
const MARK_MS = 4500; // so lange bleiben Tausch-/Anschau-Markierungen sichtbar

const COLORS = ["#e3b04b", "#5ec2b7", "#e07a5f", "#9d8df1"];

// ------------------------------------------------------------------ Verbindung
function connect() {
  if (!room) return;
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/ws/cambio/${room}`);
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
  };
  ws.onclose = () => { wsOpen = false; if (!room) return; render(); setTimeout(connect, Math.min(8000, 800 * 2 ** retry++)); };
}
function send(type, data = {}) {
  if (!wsOpen) { toast("Keine Verbindung – versuche es gleich nochmal.", "error"); return; }
  ws.send(JSON.stringify({ type, ...data }));
}
setInterval(() => { if (wsOpen) ws.send(JSON.stringify({ type: "ping" })); }, 25000);

function onState(st) {
  clockOffset = st.now - Date.now();
  const prev = S;
  S = st;
  const fresh = lastLogN == null ? [] : st.log.filter((l) => l.n > lastLogN);
  lastLogN = st.log.length ? st.log[st.log.length - 1].n : (lastLogN ?? 0);
  for (const l of fresh) if (["good", "bad", "big", "win", "claim", "play", "peek"].includes(l.kind)) toast(l.text, l.kind);
  anim.fresh = null;
  if (st.last && st.last.n !== anim.lastN) {
    if (anim.lastN) {
      const until = Date.now() + MARK_MS;
      for (const k of st.last.keys) anim.marks[k] = { kind: st.last.kind, by: st.last.by, until };
      anim.fresh = st.last;
      clearTimeout(anim.markT);
      anim.markT = setTimeout(render, MARK_MS + 50);
    }
    anim.pulse = st.last.keys; anim.lastN = st.last.n;
  } else anim.pulse = [];
  anim.prevFrom = prev?.turn?.from ?? anim.prevFrom;
  if (!(st.turn?.pid === pid && st.turn.stage === "start")) ui.cambioArm = false;
  if (prev && st.turn?.pid === pid && prev.turn?.pid !== pid) navigator.vibrate?.(60);
  if (st.snap?.claims?.[pid] && !prev?.snap?.claims?.[pid]) navigator.vibrate?.(40);
  render();
}

// ------------------------------------------------------------------ Helfer
const me = () => S?.players.find((p) => p.id === pid);
const pname = (id) => (id === pid ? "Du" : S?.players.find((p) => p.id === id)?.name ?? "?");
const isHost = () => S?.hostId === pid;
const serverNow = () => Date.now() + clockOffset;
const colorOf = (id) => COLORS[Math.max(0, S.players.findIndex((p) => p.id === id)) % COLORS.length];

function toast(text, kind = "info") {
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.textContent = text;
  $toasts.appendChild(el);
  while ($toasts.children.length > 3) $toasts.firstChild.remove();
  setTimeout(() => el.remove(), kind === "error" ? 3200 : 2400);
}

// Welche Karten darf ich gerade antippen – und was passiert dann?
function tapMode() {
  if (!S || S.phase !== "playing") return null;
  const sn = S.snap, pw = S.power, t = S.turn;
  if (sn?.give?.pid === pid) return { act: "give", mine: true };
  if (sn?.claims?.[pid] && !sn.give) return { act: "snap", mine: true, others: true };
  if (pw?.pid === pid && pw.stage === "pick") {
    if (pw.kind === "peekOwn") return { act: "power", mine: true };
    if (pw.kind === "peekOther") return { act: "power", others: true };
    return { act: "power", mine: true, others: true, lockOthers: true };
  }
  if (t?.pid === pid && t.stage === "drawn") return { act: "swap", mine: true };
  return null;
}

function pcHTML(owner, slot, { big = false } = {}) {
  if (!slot) return `<span class="pc gap" aria-hidden="true"></span>`;
  const mode = tapMode();
  const mine = owner === pid;
  const locked = mode?.lockOthers && !mine && S.cambio?.by === owner;
  const can = mode && !locked && ((mine && mode.mine) || (!mine && mode.others));
  const id = `${owner}:${slot.k}`;
  const sel = S.power?.pid === pid && ((S.power.own && `${S.power.own.owner}:${S.power.own.key}` === id) || (S.power.other && `${S.power.other.owner}:${S.power.other.key}` === id));
  const pulse = anim.pulse.includes(id);
  const up = !!slot.card;
  const flip = up && !anim.seen.has(id);
  // Wer schaut gerade / wer hat gerade getauscht? – für alle sichtbar
  const pw = S.power;
  const looking = pw?.looking?.includes(id);
  const picked = pw && pw.stage === "pick" && ((pw.own && `${pw.own.owner}:${pw.own.key}` === id) || (pw.other && `${pw.other.owner}:${pw.other.key}` === id));
  const m = anim.marks[id] && anim.marks[id].until > Date.now() ? anim.marks[id] : null;
  let badge = "", mk = "";
  if (looking) { mk = "mk-peek live"; badge = markBadge("👁", pw.pid, true); }
  else if (picked && pw.pid !== pid) { mk = "mk-pick"; badge = markBadge("☝", pw.pid); }
  else if (m) {
    const icon = { swap: "⇄", draw: "⇄", give: "🎁", peek: "👁", penalty: "+1" }[m.kind];
    if (icon) { mk = `mk-${m.kind === "draw" ? "swap" : m.kind}`; badge = markBadge(icon, m.by); }
  }
  return `<button class="pc ${up ? "up" : "down"} ${can ? "tap" : ""} ${sel ? "sel" : ""} ${pulse ? "pulse" : ""} ${flip ? "flip" : ""} ${mk}" style="${badge ? `--mc:${colorOf(m?.by ?? pw?.pid)}` : ""}"
      data-act="${can ? "slot" : ""}" data-owner="${owner}" data-key="${slot.k}" ${can ? "" : "tabindex=-1"} aria-label="${up ? cardName(slot.card) : "verdeckte Karte"}">
      ${up ? cardFaceSVG(slot.card) : `<span class="back"></span>`}${badge}</button>`;
}

function markBadge(icon, by, live = false) {
  const who = by === pid ? "Du" : S.players.find((p) => p.id === by)?.name?.slice(0, 1).toUpperCase() ?? "?";
  return `<span class="mk ${live ? "live" : ""}" aria-hidden="true"><b>${icon}</b><i>${esc(who)}</i></span>`;
}

function looseCard(c, cls = "") {
  return `<span class="pc up ${cls}">${cardFaceSVG(c)}</span>`;
}

// ------------------------------------------------------------------ 3D-Ansicht (Ich-Perspektive)
const glOK = (() => { try { const c = document.createElement("canvas"); return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl"))); } catch { return false; } })();
let view3d = glOK && store.get("cb_view") !== "2d";
let soundOn = store.get("kr_sound") !== "0";
let scene3d = null, scene3dLoading = null;
// Winter-Special (24.–27.12.): leiser Schneefall über dem Tisch
const WINTER = winterOn();
if (WINTER) startSnow({ density: 0.3, z: 1 });
const stage = (() => { const d = document.createElement("div"); d.id = "stage3d"; d.style.display = "none"; document.body.prepend(d); return d; })();
const in3d = () => view3d && !!S && !!me() && ["memorize", "playing", "scoring"].includes(S.phase);
function ensureScene() {
  if (scene3d || scene3dLoading) return;
  scene3dLoading = import("./cb-3d.js").then((m) => {
    scene3d = m.createTable3D(stage, {
      face: cardFaceSVG, photo: photoFor, color: colorOf, powerName: (kind) => Object.values(POWERS).find((x) => x.kind === kind)?.name ?? "",
      onPick: on3dPick, onDrop: on3dDrop, onCancel: () => render(),
    });
    scene3d.setSound(soundOn);
    window.__cb3d = scene3d; // für Tests
    window.__cbMode = () => tapMode();
    window.__cbState = () => S;
    scene3dLoading = null;
    render();
  }).catch((e) => { console.error(e); view3d = false; scene3dLoading = null; toast("3D geht auf diesem Gerät nicht – zeige 2D.", "error"); render(); });
}
const myStartNow = () => S.phase === "playing" && S.turn?.pid === pid && S.turn.stage === "start" && !S.power && !S.snap;
function view3dState() {
  const t = S.turn;
  const holding = t?.pid === pid && !!t.drawn;
  const top = S.discard[S.discard.length - 1];
  return {
    pid, mode: tapMode(), drawn: holding ? t.drawn : null, holdingMine: holding,
    canDraw: myStartNow(), pileAct: (myStartNow() && !!top) || holding,
  };
}
function slotAct(owner, key) {
  const mode = tapMode();
  if (!mode) return;
  if (mode.act === "swap") send("swap", { key });
  else if (mode.act === "power") send("powerPick", { owner, key });
  else if (mode.act === "snap") send("snapPick", { owner, key });
  else if (mode.act === "give") send("give", { key });
}
function pileAct() {
  const t = S.turn;
  if (t?.pid === pid && t.drawn) send(t.from === "deck" ? "discard" : "cancelTake");
  else if (myStartNow()) send("takeDiscard");
}
function on3dPick(pick) {
  if (!S) return;
  if (pick.kind === "slot") slotAct(pick.owner, pick.key);
  else if (pick.kind === "deck") send("drawDeck");
  else if (pick.kind === "pile") pileAct();
  else if (pick.kind === "held") toast(touchUI ? "Wisch die Karte auf eine deiner Karten oder auf die Ablage." : "Zieh die Karte auf eine deiner Karten oder auf die Ablage.");
}
function on3dDrop(pick, target) {
  const t = S?.turn;
  if (pick.kind !== "held" || t?.pid !== pid || t.stage !== "drawn") { render(); return; }
  if (target.kind === "slot" && target.owner === pid) send("swap", { key: target.key });
  else if (target.kind === "pile") pileAct();
  else render();
}
function hud3dView() {
  const status = statusLine();
  const mine = me();
  const t = S.turn, sn = S.snap;
  const top = S.discard[S.discard.length - 1];
  const holding = t?.pid === pid && t.drawn;
  const power = top && POWERS[top.r];
  let actions = "";
  if (S.phase === "playing" && mine && !mine.gone) {
    if (sn && !sn.give && !sn.claims?.[pid]) actions += `<button class="snapbtn" data-act="claim"><svg class="ring" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" pathLength="100" data-ring data-deadline="${sn.until}" data-span="${RULES.SNAP_MS}"/></svg><span>Hab ich!</span></button>`;
    if (sn?.give?.pid === pid) actions += `<button class="btn ghost" data-act="giveNone">Nichts geben</button>`;
    if (S.power?.pid === pid) {
      if (S.power.stage === "decide") actions += `<button class="btn brass" data-act="swapYes">Tauschen</button><button class="btn ghost" data-act="swapNo">Nicht tauschen</button>`;
      else if (S.power.stage === "show") actions += `<button class="btn brass" data-act="powerDone">Fertig</button>`;
      else actions += `<button class="btn ghost" data-act="powerDone">Verzichten</button>`;
    }
    if (myStartNow() && !S.cambio) actions += `<button class="btn cambio ${ui.cambioArm ? "armed" : ""}" data-act="cambio">${ui.cambioArm ? "Sicher? Cambio!" : "Cambio rufen"}</button>`;
  }
  if (S.phase === "scoring" && ui.sheet?.type === "closedScore") actions += `<button class="btn brass" data-act="close">Ergebnis</button>`;
  const lastLog = S.log.filter((l) => !l.to).slice(-1).map((l) => esc(l.text)).join("");
  const hint = holding ? `${t.from === "deck" && POWERS[t.drawn.r] ? `<b>${esc(POWERS[t.drawn.r].name)}</b> · ` : ""}${touchUI ? "Wischen" : "Ziehen"}: auf deine Karte = tauschen, auf die Ablage = ${t.from === "deck" ? "wegwerfen" : "zurücklegen"}`
    : myStartNow() ? "Tippe auf den Stapel oder die Ablage." : "";
  return `<div class="hud3d">
    <div class="hud-top">
      <button class="btn mini" data-act="menu">☰ ${esc(S.code)}</button>
      <div class="hud-status ${status.mine ? "mine" : ""} ${S.cambio && S.phase === "playing" ? "cam" : ""}">
        ${S.phase === "memorize" ? `<div class="memo">${Math.ceil((S.memorizeUntil - serverNow()) / 1000)}</div>` : ""}
        <div class="big">${esc(status.big)}</div>
        ${status.sub ? `<div class="sub">${esc(status.sub)}</div>` : ""}
        ${status.dl ? `<div class="bar"><i data-deadline="${status.dl}" data-span="${status.span}"></i></div>` : ""}
        ${power && S.phase === "playing" && !S.power && !holding ? `<div class="powerhint">${esc(top.r === "J" ? "Bube" : top.r === "Q" ? "Dame" : top.r)} = ${esc(POWERS[top.r].name)}</div>` : ""}
        <div class="ticker">${lastLog}</div>
      </div>
      <div class="hud-r">
        <button class="btn mini icon" data-act="sound" aria-label="${soundOn ? "Ton aus" : "Ton an"}">${soundOn ? "🔊" : "🔇"}</button>
        <button class="btn mini" data-act="scores">Punkte</button>
      </div>
    </div>
    <div class="hud-bottom">
      ${hint ? `<div class="hud-hint">${hint}</div>` : ""}
      <div class="actions">${actions}</div>
      ${mine ? `<div class="mychip">${avatar(pid, mine.name)}<span>Du</span><b>${mine.total}</b>${S.cambio?.by === pid ? `<span class="tag cambio">Cambio!</span>` : ""}</div>` : ""}
    </div>
  </div>`;
}

// ------------------------------------------------------------------ Rendern
// Neu zeichnen, ohne dass ein Eingabefeld den Fokus verliert (sonst geht am Handy die Tastatur wieder zu)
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
  if (!room) { location.replace("/?spiel=cambio"); return; }
  else if (!S) $app.innerHTML = `<div class="screen"><div class="home"><h1 class="mark">Cambio</h1><p class="tag">${everConnected ? "Lade Tisch …" : "Verbinde …"}</p></div></div>`;
  else if (S.phase === "lobby") $app.innerHTML = lobbyView();
  else if (in3d()) $app.innerHTML = hud3dView();
  else $app.innerHTML = tableView();
  const use3d = !!S && in3d();
  document.body.classList.toggle("is3d", use3d);
  if (use3d) { ensureScene(); scene3d?.show(true); } else scene3d?.show(false);
  if (use3d && scene3d) {
    const hb = $app.querySelector(".hud-bottom");
    scene3d.setInsets(hb ? hb.getBoundingClientRect().height + 8 : 80);
    scene3d.update(S, view3dState()); // vor den Blättern: das Aufdecken startet hier
  }
  $app.insertAdjacentHTML("beforeend", sheetView());
  if (room && S && !wsOpen) $app.insertAdjacentHTML("beforeend", `<div class="conn">Verbindung weg – verbinde neu …</div>`);
  const sh2 = document.querySelector(".sheet");
  if (sh2) sh2.scrollTop = st;
  // gesehene offene Karten merken (für die Umdreh-Animation)
  anim.seen = new Set([...$app.querySelectorAll(".pc.up[data-owner]")].map((e) => `${e.dataset.owner}:${e.dataset.key}`));
  anim.topId = S?.discard?.length ? S.discard[S.discard.length - 1].id : null;
  if (use3d) { anim.fresh = null; return; }
  flyInHeld();
  if (anim.fresh) { flyMoves(anim.fresh, anim.rects); anim.fresh = null; }
}


function avatar(id, name) {
  const photo = photoFor(name);
  if (photo) return `<span class="av photo" style="--c:${colorOf(id)};background-image:url('${photo}')" role="img" aria-label="${esc(name)}"></span>`;
  return `<span class="av" style="--c:${colorOf(id)}">${esc((name || "?").slice(0, 1).toUpperCase())}</span>`;
}

function lobbyView() {
  const inRoom = !!me();
  const n = S.players.length;
  return `<div class="screen"><div class="lobby">
    <div class="lcol">
      <div class="lobbyhead">
        <a class="back" href="/">← Kacki Royal</a>
        <div class="codelbl">Cambio · Tischcode</div>
        <div class="code">${esc(S.code)}</div>
        <div class="row wrap"><button class="btn brass" data-act="share">Einladungslink teilen</button>
        <button class="btn ghost" data-act="rules">Regeln</button>${inRoom ? `<button class="btn ghost" data-act="boards">Bestenliste</button>` : ""}</div>
      </div>
      ${statsPanel()}
    </div>
    <div class="panel">
      <h2>Am Tisch (${n}/${RULES.MAX_PLAYERS})</h2>
      <ul class="plist">${S.players.map((p) => `<li>${avatar(p.id, p.name)}<span class="nm">${esc(p.name)}${p.id === pid ? " (du)" : ""}</span>
        <span class="dot ${p.online ? "" : "off"}"></span>${p.id === S.hostId ? `<span class="badge">Gastgeber</span>` : ""}
        ${isHost() && p.id !== pid ? `<button class="x" data-act="kick" data-id="${p.id}" aria-label="${esc(p.name)} entfernen">✕</button>` : ""}</li>`).join("")}</ul>
      ${!inRoom ? `<form data-form="joinlobby" class="joinform">${authFieldsHTML({ f: ui.f, fallbackName: myName, info: ui.nameInfo, err: ui.authErr })}<button class="btn brass block">Hinsetzen</button></form>` : ""}
      ${cardsSetting()}
      ${isHost()
        ? `<button class="btn brass block" data-act="start" ${n < RULES.MIN_PLAYERS ? "disabled" : ""}>Runde starten</button>
           ${n < RULES.MIN_PLAYERS ? `<p class="hint">Teile den Link – ab ${RULES.MIN_PLAYERS} Spielern geht's los.</p>` : ""}`
        : inRoom ? `<p class="hint">Warte, bis ${esc(pname(S.hostId))} die Runde startet.</p>` : ""}
      ${inRoom ? `<button class="linkish" data-act="leave">Aufstehen</button>` : ""}
    </div>
  </div></div>`;
}

function cardsSetting() {
  const n = S.settings.cards;
  if (!isHost()) return `<p class="hint">Gespielt wird mit ${n} Karten pro Person.</p>`;
  return `<div class="seg" role="group" aria-label="Karten pro Spieler">
    <span>Karten pro Person</span>
    <button class="${n === 4 ? "on" : ""}" data-act="cards" data-n="4">4 <small>2×2</small></button>
    <button class="${n === 6 ? "on" : ""}" data-act="cards" data-n="6">6 <small>2×3</small></button></div>`;
}

// Platz am Tisch für einen Spieler
function seatHTML(p, pos) {
  const cols = Math.max(1, p.rows[0].length, p.rows[1].length);
  const grid = [0, 1].map((r) => {
    const row = p.rows[r];
    return Array.from({ length: cols }, (_, c) => pcHTML(p.id, row[c] ?? null)).join("");
  }).join("");
  const isTurn = S.current === p.id && S.phase === "playing";
  const holding = S.turn?.pid === p.id && S.turn.holding && p.id !== pid;
  const tags = [
    S.cambio?.by === p.id ? `<span class="tag cambio">Cambio!</span>` : "",
    p.gone ? `<span class="tag">raus</span>` : "",
    holding ? `<span class="tag hold">hält ${S.turn.from === "discard" ? "die Ablagekarte" : "eine Karte"}</span>` : "",
  ].join("");
  const result = S.phase === "scoring" ? S.result?.rows.find((r) => r.pid === p.id) : null;
  return `<section class="seat ${pos} ${isTurn ? "turn" : ""} ${p.gone ? "gone" : ""}" style="--cols:${cols};--c:${colorOf(p.id)}">
    <div class="who" data-pid="${p.id}">${avatar(p.id, p.name)}<span class="nm">${esc(p.id === pid ? "Du" : p.name)}</span>
      <span class="pts" title="Gesamtpunkte">${p.total}</span>${p.online || p.id === pid ? "" : `<span class="dot off" title="offline"></span>`}${tags}
      ${result ? `<span class="tag score ${S.result.winners.includes(p.id) ? "win" : ""}">${result.score > 0 ? "+" : ""}${result.score}</span>` : ""}</div>
    <div class="gridbox"><div class="grid">${grid}</div></div>
  </section>`;
}

function seatOrder() {
  const n = S.players.length;
  const mi = Math.max(0, S.players.findIndex((p) => p.id === pid));
  const others = Array.from({ length: n - 1 }, (_, k) => S.players[(mi + 1 + k) % n]);
  const pos = n === 2 ? ["top"] : n === 3 ? ["left", "right"] : ["left", "top", "right"];
  return others.map((p, i) => [p, pos[i]]);
}

function statusLine() {
  const t = S.turn, pw = S.power, sn = S.snap;
  if (S.phase === "memorize") return { big: "Merk dir deine untere Reihe!", sub: "Gleich werden die Karten umgedreht.", dl: S.memorizeUntil, span: RULES.MEMORIZE_MS };
  if (S.phase === "scoring") return { big: "Aufgedeckt!", sub: "Wer am wenigsten Punkte hat, gewinnt die Runde." };
  if (sn?.give) return sn.give.pid === pid
    ? { big: `Gib ${pname(sn.give.to)} eine Karte`, sub: "Tippe eine deiner Karten – oder gib nichts.", dl: sn.give.until, span: RULES.GIVE_MS, mine: true }
    : { big: `${pname(sn.give.pid)} darf eine Karte abgeben …`, dl: sn.give.until, span: RULES.GIVE_MS };
  const claimers = sn ? Object.keys(sn.claims || {}) : [];
  if (sn?.claims?.[pid]) return { big: "Schnell – tippe die Karte!", sub: `Wer zuerst die richtige Karte antippt, gewinnt.${claimers.length > 1 ? ` Auch dabei: ${claimers.filter((x) => x !== pid).map(pname).join(", ")}.` : ""}`, dl: sn.claims[pid], span: RULES.CLAIM_MS, mine: true };
  if (claimers.length) return { big: `${claimers.map(pname).join(" & ")} ${claimers.length > 1 ? "suchen" : "sucht"} …`, sub: "Du kannst auch noch „Hab ich!“ drücken." };
  if (sn) return { big: "Hat jemand den gleichen Wert?", sub: "Schnell „Hab ich!“ drücken.", dl: sn.until, span: RULES.SNAP_MS };
  if (pw) {
    const info = Object.values(POWERS).find((x) => x.kind === pw.kind);
    if (pw.pid !== pid) return { big: `${pname(pw.pid)}: ${info.name}`, dl: pw.deadline, span: RULES.POWER_MS };
    if (pw.stage === "show") return { big: "Präg sie dir ein!", sub: "Tippe auf „Fertig“, wenn du sie dir gemerkt hast.", mine: true, dl: pw.deadline, span: RULES.POWER_MS };
    if (pw.stage === "decide") return { big: "Tauschen?", sub: "Du siehst beide Karten. Willst du sie tauschen?", mine: true, dl: pw.deadline, span: RULES.POWER_MS };
    const sub = {
      peekOwn: "Tippe eine deiner Karten an.",
      peekOther: "Tippe eine Karte eines Mitspielers an.",
      blindSwap: !pw.own ? "Tippe zuerst eine deiner Karten an." : "Jetzt eine Karte eines Mitspielers.",
      queen: !pw.own ? "Tippe zuerst eine deiner Karten an." : "Jetzt eine Karte eines Mitspielers.",
    }[pw.kind];
    return { big: info.name, sub: (pw.own && !pw.other ? "Eigene Karte gewählt. " : "") + sub, mine: true, dl: pw.deadline, span: RULES.POWER_MS };
  }
  if (!t) return { big: "" };
  const cam = S.cambio ? ` · noch ${S.cambio.remaining} ${S.cambio.remaining === 1 ? "Zug" : "Züge"}` : "";
  if (t.pid !== pid) return { big: `${pname(t.pid)} ist dran`, sub: S.cambio ? `Cambio gerufen${cam}` : "" };
  if (t.stage === "start") return S.cambio?.by === pid
    ? { big: "Cambio gerufen!", sub: "Mach jetzt noch deinen Zug – danach ist jeder andere noch einmal dran.", mine: true }
    : { big: "Du bist dran", sub: `Zieh vom Stapel oder nimm die oberste Ablagekarte.${cam}`, mine: true };
  if (t.stage === "drawn") return t.from === "deck"
    ? { big: "Behalten oder wegwerfen?", sub: "Zieh die Karte auf eine deiner Karten – oder auf die Ablage.", mine: true }
    : { big: "Wo soll sie hin?", sub: "Zieh sie auf die Karte, die du dafür ablegst.", mine: true };
  return { big: "" };
}

function tableView() {
  const seats = seatOrder().map(([p, pos]) => seatHTML(p, pos)).join("");
  const mine = me();
  const t = S.turn;
  const myStart = S.phase === "playing" && t?.pid === pid && t.stage === "start" && !S.power && !S.snap;
  const top = S.discard[S.discard.length - 1];
  const under = S.discard[S.discard.length - 2];
  const status = statusLine();
  const power = top && POWERS[top.r];

  // gehaltene Karte (nur ich sehe sie) – liegt bei mir und wird per Wischen eingesetzt
  const holding = t?.pid === pid && t.drawn;
  const held = holding ? `<div class="held">
      <span class="lbl">${t.from === "deck" ? "Gezogen" : "Von der Ablage"}${POWERS[t.drawn.r] && t.from === "deck" ? ` · <b>${POWERS[t.drawn.r].name}</b>` : ""}</span>
      <span class="pc up big" data-drag="held" data-id="${t.drawn.id}" aria-label="${cardName(t.drawn)}">${cardFaceSVG(t.drawn)}</span>
      <span class="how">${touchUI ? "Wischen" : "Ziehen"}: auf deine Karte = tauschen<br>${t.from === "deck" ? "auf die Ablage = wegwerfen" : "auf die Ablage = zurücklegen"}</span>
    </div>` : "";

  // Aktionen rechts unten
  let actions = "";
  let snapBtn = ""; // sitzt direkt neben den eigenen Karten
  const sn = S.snap;
  if (S.phase === "playing" && mine && !mine.gone) {
    if (sn && !sn.give && !sn.claims?.[pid]) snapBtn = `<button class="snapbtn" data-act="claim"><svg class="ring" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" pathLength="100" data-ring data-deadline="${sn.until}" data-span="${RULES.SNAP_MS}"/></svg><span>Hab ich!</span></button>`;
    if (sn?.give?.pid === pid) actions += `<button class="btn ghost" data-act="giveNone">Nichts geben</button>`;
    if (S.power?.pid === pid) {
      if (S.power.stage === "decide") actions += `<button class="btn brass" data-act="swapYes">Tauschen</button><button class="btn ghost" data-act="swapNo">Nicht tauschen</button>`;
      else if (S.power.stage === "show") actions += `<button class="btn brass" data-act="powerDone">Fertig</button>`;
      else actions += `<button class="btn ghost" data-act="powerDone">Verzichten</button>`;
    }
    if (myStart && !S.cambio) actions += `<button class="btn cambio ${ui.cambioArm ? "armed" : ""}" data-act="cambio">${ui.cambioArm ? "Sicher? Cambio!" : "Cambio rufen"}</button>`;
  }
  if (S.phase === "scoring") actions += isHost()
    ? `<button class="btn brass" data-act="start">Nächste Runde</button>`
    : `<span class="hint light">Warte auf ${esc(pname(S.hostId))} …</span>`;

  const lastLog = S.log.filter((l) => !l.to).slice(-2).map((l) => esc(l.text)).join("<br>");

  return `<div class="table n${S.players.length}">
    <div class="corner l"><button class="btn mini" data-act="menu">☰ ${esc(S.code)}</button></div>
    <div class="corner r"><button class="btn mini" data-act="scores">Punkte</button><button class="btn mini" data-act="rules">Regeln</button></div>
    ${seats}
    <div class="center">
      <div class="piles">
        <button class="deck ${myStart ? "can" : ""}" data-act="drawDeck" ${myStart ? "" : "disabled"} aria-label="Vom Stapel ziehen">
          <span class="pc down"><span class="back"></span></span><span class="pc down"><span class="back"></span></span>
          <span class="cnt">${S.deckCount}</span>
        </button>
        <button class="pile ${myStart && top ? "can" : ""} ${holding ? "drop" : ""} ${sn && !sn.give ? "hot" : ""}" data-act="${holding ? (t.from === "deck" ? "discard" : "cancelTake") : "takeDiscard"}" ${(myStart && top) || holding ? "" : "disabled"} aria-label="${holding ? "Karte ablegen" : "Ablagekarte nehmen"}">
          ${under ? looseCard(under, "under") : ""}
          ${top ? looseCard(top, anim.topId != null && anim.topId !== top.id ? "land" : "") : `<span class="pc gap"></span>`}
        </button>
      </div>
      <div class="status ${status.mine ? "mine" : ""}">
        ${S.phase === "memorize" ? `<div class="memo">${Math.ceil((S.memorizeUntil - serverNow()) / 1000)}</div>` : ""}
        <div class="big">${esc(status.big)}</div>
        ${status.sub ? `<div class="sub">${esc(status.sub)}</div>` : ""}
        ${status.dl ? `<div class="bar"><i data-deadline="${status.dl}" data-span="${status.span}"></i></div>` : ""}
        ${power && S.phase === "playing" && !S.power && !holding ? `<div class="powerhint">${esc(top.r === "J" ? "Bube" : top.r === "Q" ? "Dame" : top.r)} = ${esc(POWERS[top.r].name)}</div>` : ""}
        <div class="ticker">${lastLog}</div>
      </div>
    </div>
    ${mine ? seatHTML(mine, "me").replace(/<\/section>$/, `${held}${snapBtn}</section>`) : `<div class="seat me"><div class="who"><span class="nm">Du schaust zu</span></div><button class="btn mini" data-act="login">Das ist mein Platz – anmelden</button></div>`}
    <div class="actions">${actions}</div>
  </div>
  <div class="rotate"><div><span class="phone">📱</span><p>Dreh dein Handy quer – dann siehst du den ganzen Tisch.</p><button class="btn brass" data-act="portraitok">Hochkant weiterspielen</button></div></div>`;
}

// ------------------------------------------------------------------ Dialoge
function sheetView() {
  if (!S) return "";
  if (S.phase === "scoring" && ui.sheet?.type !== "closedScore" && !ui.sheet) {
    // In 3D erst die Karten aufdecken lassen, dann das Ergebnis zeigen
    if (scene3d && in3d() && scene3d.revealing) { clearTimeout(anim.revealT); anim.revealT = setTimeout(render, 400); return ""; }
    return wrap(scoreSheet(true));
  }
  if (!ui.sheet) return "";
  const t = ui.sheet.type;
  if (t === "rules") return wrap(rulesSheet());
  if (t === "scores") return wrap(scoreSheet(false));
  if (t === "menu") return wrap(menuSheet());
  if (t === "boards") return wrap(boardsSheet());
  if (t === "login") return wrap(loginSheet());
  return "";
}
const wrap = (inner) => `<div class="scrim" data-act="close"><div class="sheet" role="dialog" aria-modal="true">${inner}</div></div>`;

function scoreSheet(roundEnd) {
  const res = S.result;
  const rows = [...S.players].sort((a, b) => a.total - b.total).map((p) => {
    const r = res?.rows.find((x) => x.pid === p.id);
    const win = res?.winners.includes(p.id);
    return `<tr class="${win && roundEnd ? "win" : ""}"><td>${avatar(p.id, p.name)} ${esc(p.id === pid ? "Du" : p.name)}${res?.cambioBy === p.id ? ` <span class="tag cambio">Cambio</span>` : ""}</td>
      <td class="num">${r ? (r.score > 0 ? "+" : "") + r.score : "–"}</td><td class="num total">${p.total}</td></tr>`;
  }).join("");
  const ws_ = res?.winners ?? [];
  const head = ws_.length > 1 ? `${ws_.map(pname).join(" & ")} gewinnen` : ws_[0] === pid ? "Du gewinnst" : `${pname(ws_[0])} gewinnt`;
  return `<h3>${roundEnd ? `Runde ${S.round}: ${esc(head)}! 🏆` : "Punktestand"}</h3>
    <table class="scores"><thead><tr><th>Spieler</th><th class="num">Runde</th><th class="num">Gesamt</th></tr></thead><tbody>${rows}</tbody></table>
    ${roundEnd ? `<div class="sheetstats">${statsPanel()}</div>` : ""}
    ${roundEnd && isHost() ? `${cardsSetting()}<div class="row"><button class="btn brass grow" data-act="start">Nächste Runde</button><button class="btn ghost" data-act="lobbyconfirm">Zur Lobby</button></div>` : ""}
    <button class="btn ghost" data-act="${roundEnd ? "closeScore" : "close"}">${roundEnd ? "Tisch ansehen" : "Schließen"}</button>`;
}

function statsPanel() {
  return statsPanelHTML({ game: "cambio", group: S.group, seated: S.players.filter((p) => !p.gone), pid, votes: S.votes, canVote: S.phase === "lobby" || S.phase === "scoring", avatar });
}
function boardsSheet() {
  return `<h3>Bestenliste</h3><p class="hint">Jede Besetzung zählt für sich. Gezählt wird jede Runde – Sieg = wenigste Punkte.</p>
    <div class="boards">${boardsHTML({ game: "cambio", groups: ui.sheet.groups || [], currentKey: S.group?.key })}</div>
    <button class="btn ghost" data-act="close">Schließen</button>`;
}
function loginSheet() {
  return `<h3>Platz übernehmen</h3>
    <p class="hint">Du sitzt schon an diesem Tisch, aber auf einem anderen Gerät? Melde dich an – dann spielst du hier weiter.</p>
    <form data-form="joinlobby" class="joinform">${authFieldsHTML({ f: ui.f, fallbackName: myName, info: ui.nameInfo, err: ui.authErr })}<button class="btn brass block">Anmelden</button></form>
    <button class="btn ghost" data-act="close">Abbrechen</button>`;
}

function menuSheet() {
  return `<h3>Tisch ${esc(S.code)}</h3>
    <button class="btn brass block" data-act="share">Einladungslink teilen</button>
    ${me() ? `<button class="btn ghost block" data-act="boards">Bestenliste</button>` : ""}
    ${isHost() ? `<button class="btn ghost block" data-act="lobbyconfirm">Spiel beenden &amp; zur Lobby</button>` : ""}
    ${glOK && me() ? `<button class="btn ghost block" data-act="view3d">${view3d ? "Zur 2D-Ansicht wechseln" : "Zur 3D-Ansicht wechseln (Ich-Perspektive)"}</button>` : ""}
    <button class="btn ghost block" data-act="exit">Zur Startseite</button>
    ${isHost() ? `<p class="hint">Ist jemand weg? Als Gastgeber tippst du auf seinen Namen, um ihn aus der Runde zu nehmen.</p>` : ""}
    <button class="btn ghost" data-act="close">Zurück</button>`;
}

function rulesSheet() {
  return `<div class="rules"><h3>So geht Cambio</h3>
    <p><b>Ziel:</b> Am Ende einer Runde möglichst wenige Punkte vor dir liegen haben.</p>
    <p><b>Start:</b> Jeder bekommt 4 oder 6 verdeckte Karten in zwei Reihen. Am Anfang darfst du dir ${RULES.MEMORIZE_MS / 1000} Sekunden lang deine untere Reihe ansehen – dann wird alles umgedreht.</p>
    <p><b>Dein Zug:</b> Zieh eine Karte vom Stapel oder nimm die oberste Ablagekarte. Tausch sie gegen eine deiner Karten (die alte kommt offen auf die Ablage) – oder leg eine gezogene Karte direkt ab.</p>
    <p><b>Hab ich!</b> Nach jedem Ablegen haben alle ${RULES.SNAP_MS / 1000} Sekunden: Wer glaubt, eine Karte mit dem gleichen Wert zu kennen, drückt „Hab ich!“ und tippt sie an (${RULES.CLAIM_MS / 1000} Sekunden). Drücken mehrere, gewinnt wer zuerst die richtige Karte antippt. Eigene Karte richtig: du bist sie los. Fremde Karte richtig: sie kommt weg und du darfst dem Spieler eine deiner Karten geben. Falsch: Strafkarte!</p>
    <div class="powers">
      <div><b>8</b> – Spionieren: eine fremde Karte ansehen</div>
      <div><b>9</b> – Nachschauen: eine eigene Karte ansehen</div>
      <div><b>Bube</b> – eine eigene mit einer fremden Karte blind tauschen</div>
      <div><b>Dame</b> – eine eigene und eine fremde Karte ansehen, dann tauschen oder nicht</div>
    </div>
    <p class="hint">Die Kräfte gelten, wenn du am Zug die Karte ablegst – egal ob gezogen oder aus deiner Auslage.</p>
    <p><b>Cambio!</b> Zu Beginn deines Zuges kannst du „Cambio“ rufen. Danach machst du noch deinen Zug, dann hat jeder andere noch einen Zug – und es wird aufgedeckt. Deine Karten sind ab dann vor Bube und Dame geschützt.</p>
    <p><b>Punkte:</b> Ass 1 · 2–10 Augenwert · Bube, Dame, schwarzer König 10 · <b>roter König −1</b>.</p>
  </div><button class="btn ghost" data-act="close">Schließen</button>`;
}

// ------------------------------------------------------------------ Eingaben
function goToRoom(code) {
  room = code;
  history.pushState(null, "", `/cambio?r=${code}`);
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

$app.addEventListener("submit", (e) => {
  e.preventDefault();
  const r = readAuthForm(e.target);
  if (r.error) { ui.authErr = r.error; render(); return; } // Fehler steht direkt unter den Feldern
  myName = r.name; setSharedName(r.name);
  ui.authErr = null; ui.f.pin = ""; ui.f.pin2 = "";
  if (!wsOpen) { ui.authErr = "Keine Verbindung – versuche es gleich nochmal."; render(); return; }
  send("join", { name: r.name, pin: r.pin });
});

// Eingaben merken (sonst gehen sie beim Neuzeichnen verloren) + prüfen, ob es den Namen schon gibt
let lookupT;
async function checkName(name) {
  const r = await lookupName(name);
  if (r && nameKey(ui.f.name ?? myName) === r.key) { ui.nameInfo = r; render(); }
}
$app.addEventListener("input", (e) => {
  const el = e.target;
  if (!el.name || !el.closest("form")) return;
  if (el.classList.contains("pin")) el.value = el.value.replace(/\D/g, "").slice(0, 4);
  ui.f[el.name] = el.value;
  if (el.name === "name") { ui.authErr = null; clearTimeout(lookupT); lookupT = setTimeout(() => checkName(el.value), 350); }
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
    case "boards": send("boards"); return;
    case "login": ui.sheet = { type: "login" }; ui.authErr = null; break;
    case "vote": send("vote", { on: el.dataset.on === "1" }); return;
    case "scores": ui.sheet = { type: "scores" }; break;
    case "menu": ui.sheet = { type: "menu" }; break;
    case "view3d": view3d = !view3d; store.set("cb_view", view3d ? "3d" : "2d"); ui.sheet = null; break;
    case "sound": soundOn = !soundOn; store.set("kr_sound", soundOn ? "1" : "0"); scene3d?.setSound(soundOn); break;
    case "exit": goHome(); return;
    case "portraitok": document.body.classList.add("portrait-ok"); store.set("cb_portrait", "1"); return;
    case "share": {
      const url = `${location.origin}/cambio?r=${S.code}`;
      try {
        if (navigator.share) await navigator.share({ title: GAME_NAME, text: `Setz dich zu mir an den Cambio-Tisch! Code: ${S.code}`, url });
        else { await navigator.clipboard.writeText(url); toast("Link kopiert."); }
      } catch {}
      return;
    }
    case "start": ui.sheet = null; send("start"); return;
    case "cards": send("setCards", { n: Number(el.dataset.n) }); return;
    case "lobbyconfirm": if (confirm("Spiel beenden? Die Punkte werden zurückgesetzt.")) { ui.sheet = null; send("lobby"); } return;
    case "leave": send("leave"); setTimeout(goHome, 150); return;
    case "kick": { const p = S.players.find((x) => x.id === el.dataset.id); if (p && confirm(`${p.name} entfernen?`)) send("kick", { target: p.id }); return; }
    case "drawDeck": send("drawDeck"); return;
    case "takeDiscard": send("takeDiscard"); return;
    case "cancelTake": send("cancelTake"); return;
    case "discard": send("discard"); return;
    case "cambio":
      if (!ui.cambioArm) { ui.cambioArm = true; break; }
      ui.cambioArm = false; send("cambio"); return;
    case "claim": send("claim"); return;
    case "giveNone": send("give", { key: null }); return;
    case "powerDone": send("powerDone"); return;
    case "swapYes": send("powerDecide", { swap: true }); return;
    case "swapNo": send("powerDecide", { swap: false }); return;
    case "slot": {
      const mode = tapMode();
      if (!mode) return;
      const owner = el.dataset.owner, key = el.dataset.key;
      if (mode.act === "swap") send("swap", { key });
      else if (mode.act === "power") send("powerPick", { owner, key });
      else if (mode.act === "snap") send("snapPick", { owner, key });
      else if (mode.act === "give") send("give", { key });
      return;
    }
    default: return;
  }
  render();
});

// Host kann abwesende Spieler über ihren Namen aus der Runde nehmen
$app.addEventListener("click", (e) => {
  const who = e.target.closest(".seat:not(.me) .who");
  if (!who || !isHost() || (S?.phase !== "playing" && S?.phase !== "memorize")) return;
  const p = S.players.find((x) => x.id === who.dataset.pid && !x.gone);
  if (p && confirm(`${p.name} aus der Runde nehmen? (z. B. wenn die Person weg ist)`)) send("kick", { target: p.id });
});

// ------------------------------------------------------------------ Tausch-Animationen: Karten fliegen sichtbar
function snapshotRects() {
  const r = {};
  for (const el of $app.querySelectorAll(".pc[data-owner]")) r[`${el.dataset.owner}:${el.dataset.key}`] = el.getBoundingClientRect();
  for (const [k, sel] of [["@deck", ".deck"], ["@pile", ".pile"], ["@held", '[data-drag="held"]']]) {
    const el = $app.querySelector(sel);
    if (el) r[k] = el.getBoundingClientRect();
  }
  return r;
}
const SEAT_ROT = { top: 180, left: 90, right: -90, me: 0 };
function flyFrom(el, from, { dur = 650, flipBack = false } = {}) {
  if (!el || !from) return;
  const to = el.getBoundingClientRect();
  let dx = from.left + from.width / 2 - (to.left + to.width / 2);
  let dy = from.top + from.height / 2 - (to.top + to.height / 2);
  // Karten in gedrehten Plätzen: Bildschirm-Verschiebung in deren Drehung umrechnen
  const seat = el.closest(".seat");
  const rot = seat ? SEAT_ROT[[...seat.classList].find((c) => c in SEAT_ROT)] ?? 0 : 0;
  if (rot) {
    const a = (-rot * Math.PI) / 180;
    [dx, dy] = [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a)];
  }
  el.style.zIndex = 30;
  el.animate([
    { transform: `translate(${dx}px, ${dy}px) scale(1.15)${flipBack ? " rotateY(180deg)" : ""}`, offset: 0 },
    { transform: `translate(${dx * .5}px, ${dy * .5}px) scale(1.25)`, offset: .45 },
    { transform: "none" },
  ], { duration: dur, easing: "cubic-bezier(.3,.7,.3,1)" }).onfinish = () => { el.style.zIndex = ""; };
}
function flyMoves(last, old) {
  if (!old) return;
  const el = (k) => $app.querySelector(`.pc[data-owner="${k.split(":")[0]}"][data-key="${k.split(":")[1]}"]`);
  const pileTop = $app.querySelector(".pile .pc:last-child");
  const [k1, k2] = last.keys;
  if (last.kind === "swap" && k2) { flyFrom(el(k1), old[k2]); flyFrom(el(k2), old[k1]); }
  else if (last.kind === "draw") {
    const src = last.by === pid ? old["@held"] : old[last.from === "discard" ? "@pile" : "@deck"];
    flyFrom(el(k1), src);
    flyFrom(pileTop, old[k1]);
  } else if (last.kind === "snap") flyFrom(pileTop, old[k1]);
  else if (last.kind === "give" && k2) flyFrom(el(k2), old[k1]);
  else if (last.kind === "penalty") flyFrom(el(k1), old["@deck"], { flipBack: true });
}

// ------------------------------------------------------------------ Gezogene Karte: einfliegen & wischen
const touchUI = matchMedia("(pointer: coarse)").matches;
let drag = null;

function flyInHeld() {
  const el = $app.querySelector('[data-drag="held"]');
  if (!el) { anim.heldId = null; return; }
  const id = Number(el.dataset.id);
  if (anim.heldId === id) return;
  anim.heldId = id;
  const from = $app.querySelector(S.turn?.from === "discard" ? ".pile" : ".deck");
  if (!from) return;
  const a = from.getBoundingClientRect(), b = el.getBoundingClientRect();
  const dx = a.left + a.width / 2 - (b.left + b.width / 2), dy = a.top + a.height / 2 - (b.top + b.height / 2);
  el.animate([
    { transform: `translate(${dx}px, ${dy}px) scale(${a.height / b.height}) rotateY(${S.turn?.from === "deck" ? 180 : 0}deg)`, offset: 0 },
    { transform: "translate(0,0) scale(1.08) rotateY(0deg)", offset: .8 },
    { transform: "none" },
  ], { duration: 520, easing: "cubic-bezier(.2,.8,.3,1)" });
}

function dropTarget(x, y) {
  const hit = document.elementFromPoint(x, y);
  if (!hit) return null;
  const card = hit.closest('.seat.me .pc[data-key]');
  if (card) return { el: card, kind: "swap", key: card.dataset.key };
  const pile = hit.closest(".pile");
  if (pile) return { el: pile, kind: "pile" };
  return null;
}

$app.addEventListener("pointerdown", (e) => {
  const el = e.target.closest('[data-drag="held"]');
  if (!el || e.button > 0) return;
  e.preventDefault();
  drag = { el, x: e.clientX, y: e.clientY, pointerId: e.pointerId, moved: false, target: null };
  try { el.setPointerCapture(e.pointerId); } catch {}
  el.classList.add("dragging");
});
window.addEventListener("pointermove", (e) => {
  if (!drag || e.pointerId !== drag.pointerId) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.hypot(dx, dy) > 6) drag.moved = true;
  drag.el.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx * .04}deg)`;
  drag.el.style.pointerEvents = "none";
  const tgt = dropTarget(e.clientX, e.clientY);
  if (drag.target?.el !== tgt?.el) {
    drag.target?.el.classList.remove("over");
    tgt?.el.classList.add("over");
    drag.target = tgt;
  }
}, { passive: false });
function endDrag(e, ok) {
  if (!drag || e.pointerId !== drag.pointerId) return;
  const d = drag;
  drag = null;
  d.target?.el.classList.remove("over");
  d.el.classList.remove("dragging");
  const t = S?.turn;
  if (ok && d.target && t?.pid === pid && t.stage === "drawn") {
    d.el.style.visibility = "hidden";
    if (d.target.kind === "swap") send("swap", { key: d.target.key });
    else send(t.from === "deck" ? "discard" : "cancelTake");
    return;
  }
  // zurückschnappen
  d.el.style.pointerEvents = "";
  d.el.animate([{ transform: d.el.style.transform || "none" }, { transform: "none" }], { duration: 220, easing: "ease-out" });
  d.el.style.transform = "";
  if (!d.moved) toast(touchUI ? "Wisch die Karte auf eine deiner Karten oder auf die Ablage." : "Zieh die Karte auf eine deiner Karten oder auf die Ablage.");
}
window.addEventListener("pointerup", (e) => endDrag(e, true));
window.addEventListener("pointercancel", (e) => endDrag(e, false));

// Timer (Balken & Ring) flüssig animieren
function animateTimers() {
  for (const el of document.querySelectorAll("[data-deadline]")) {
    const left = Number(el.dataset.deadline) - serverNow();
    const frac = Math.max(0, Math.min(1, left / Number(el.dataset.span)));
    if (el.hasAttribute("data-ring")) {
      el.style.strokeDashoffset = String(100 * (1 - frac));
      if (left <= 0) el.closest(".snapbtn")?.classList.add("gone");
    } else el.style.transform = `scaleX(${frac})`;
  }
  const mem = document.querySelector(".memo");
  if (mem && S?.memorizeUntil) mem.textContent = Math.max(0, Math.ceil((S.memorizeUntil - serverNow()) / 1000));
  requestAnimationFrame(animateTimers);
}
requestAnimationFrame(animateTimers);

if (room) pendingAuth = takePendingAuth("cambio", room); // von der Startseite: direkt hinsetzen
if (myName) checkName(myName);
connect(); render();
