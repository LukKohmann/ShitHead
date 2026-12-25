import { GAME_NAME, RULES, SUITS, SUIT_NAME, SPECIALS, SPECIAL_TOGGLES, defaultSettings, maxRounds, legalIds, leadSuit, needsChoice, roundPoints, cardName } from "./gk-cards.js";
import { cardHTML, backHTML, suitIcon } from "./gk-cardart.js";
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
const pid = store.get("gk_pid") || (() => { const id = makeId(); store.set("gk_pid", id); return id; })();
let myName = sharedName();

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const roomFromUrl = () => (new URLSearchParams(location.search).get("r") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);

let room = roomFromUrl();
let ws = null, wsOpen = false, retry = 0, everConnected = false;
let S = null, lastLogN = null;
let pendingAuth = null; // Name + PIN von der Startseite (wird nie gespeichert)
const ui = { sheet: null, sel: null, choice: null, f: {}, draft: null, seenTrick: 0, roundSeen: 0, overSeen: false, nameInfo: null, authErr: null };
const COLORS = ["#ffcf7a", "#7fd3d0", "#f2937a", "#b9a6ff", "#9fd38a", "#f0a6c8"];

// ------------------------------------------------------------------ Verbindung
function connect() {
  if (!room) return;
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/ws/glaskugel/${room}`);
  ws.onopen = () => {
    wsOpen = true; retry = 0; everConnected = true;
    ws.send(JSON.stringify({ type: "hello", pid, ...(pendingAuth ?? {}) }));
    render();
  };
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
  const prev = S;
  S = st;
  const fresh = lastLogN == null ? [] : st.log.filter((l) => l.n > lastLogN);
  lastLogN = st.log.length ? st.log.at(-1).n : (lastLogN ?? 0);
  for (const l of fresh) if (l.to) toast(l.text);              // private Hinweise (z. B. erhaltene Karte)
  if (!st.hand.some((c) => c.id === ui.sel)) ui.sel = null;
  if (ui.choice && (!st.hand.some((c) => c.id === ui.choice.id) || st.phase !== "play")) ui.choice = null;
  // Blinde Karte wurde beim Ausspielen aufgedeckt und braucht noch eine Entscheidung
  if (st.reveal && st.phase === "play" && st.current === pid && st.hand[0] && needsChoice(st.hand[0])) ui.choice = { id: st.hand[0].id, kind: needsChoice(st.hand[0]), revealed: true };
  if (st.phase !== "juggle") ui.juggleSel = null;
  // Ergebnis-Blatt automatisch zeigen
  if (st.phase === "roundEnd" && ui.roundSeen !== st.round) { ui.roundSeen = st.round; ui.sheet = { type: "round" }; }
  if (st.phase === "over" && !ui.overSeen) { ui.overSeen = true; ui.sheet = { type: "over" }; }
  if (st.phase !== "over") ui.overSeen = false;
  if (ui.sheet?.type === "round" && st.phase !== "roundEnd") ui.sheet = null;
  if (ui.sheet?.type === "over" && st.phase !== "over") ui.sheet = null;
  if (prev && st.current === pid && prev.current !== pid) navigator.vibrate?.(50);
  render();
}

// ------------------------------------------------------------------ Helfer
const me = () => S?.players.find((p) => p.id === pid);
const pl = (id) => S?.players.find((p) => p.id === id);
const pname = (id) => (id === pid ? "Du" : pl(id)?.name ?? "?");
const isHost = () => S?.hostId === pid;
const myTurn = () => S?.current === pid;
const colorOf = (id) => COLORS[Math.max(0, S.players.findIndex((p) => p.id === id)) % COLORS.length];
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const leftOf = (id) => { const i = S.players.findIndex((p) => p.id === id); return S.players[(i + 1) % S.players.length]; };

function toast(text, kind = "info") {
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.textContent = text;
  $toasts.appendChild(el);
  while ($toasts.children.length > 3) $toasts.firstChild.remove();
  setTimeout(() => el.remove(), kind === "error" ? 3400 : 2800);
}

function avatar(id, name) {
  const photo = photoFor(name);
  if (photo) return `<span class="av photo" style="--c:${colorOf(id)};background-image:url('${photo}')" role="img" aria-label="${esc(name)}"></span>`;
  return `<span class="av" style="--c:${colorOf(id)}">${esc((name || "?").slice(0, 1).toUpperCase())}</span>`;
}

// Hand sortieren: Zauberer-Artige links, dann Farben (Trumpf zuerst, absteigend), Sonderkarten & Narren rechts
const SORT_SPECIAL = { dragon: 0, Z: 1, shift: 2, juggler: 80, cloud: 81, wolf: 82, bomb: 83, N: 90, fairy: 91 };
function sortedHand() {
  const trump = S.trump;
  const suitRank = (s) => (s === trump ? -1 : SUITS.indexOf(s));
  return [...S.hand].sort((a, b) => {
    const ka = a.k === "num" ? 10 + suitRank(a.s) : SORT_SPECIAL[a.k];
    const kb = b.k === "num" ? 10 + suitRank(b.s) : SORT_SPECIAL[b.k];
    return ka - kb || (b.v ?? 0) - (a.v ?? 0) || a.id - b.id;
  });
}
const legalNow = () => (S.phase === "play" && myTurn() && !S.pause ? legalIds(S.hand, S.trick) : new Set());

// ------------------------------------------------------------------ 3D-Ansicht (Ich-Perspektive)
const glOK = (() => { try { const c = document.createElement("canvas"); return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl"))); } catch { return false; } })();
let view3d = glOK && store.get("gk_view") !== "2d";
let soundOn = store.get("kr_sound") !== "0";
let scene3d = null, scene3dLoading = null;
// Winter-Special (24.–27.12.): leiser Schneefall über dem Tisch
const WINTER = winterOn();
if (WINTER) startSnow({ density: 0.3, z: 1 });
const stage = (() => { const d = document.createElement("div"); d.id = "stage3d"; d.style.display = "none"; document.body.prepend(d); return d; })();
const in3d = () => view3d && !!S && !!me() && S.phase !== "lobby";
function ensureScene() {
  if (scene3d || scene3dLoading) return;
  scene3dLoading = import("./gk-3d.js").then((m) => {
    scene3d = m.createTable3D(stage, { photo: photoFor, color: colorOf, onPick: on3dPick, onSwipe: on3dSwipe });
    scene3d.setSound(soundOn);
    window.__gk3d = scene3d; // für Tests
    window.__gkHint = () => [...view3dState().hint];
    scene3dLoading = null;
    render();
  }).catch((e) => { console.error(e); view3d = false; scene3dLoading = null; toast("3D geht auf diesem Gerät nicht – zeige 2D.", "error"); render(); });
}
function view3dState() {
  const juggling = S.phase === "juggle" && S.juggle?.mine == null;
  const playing = S.phase === "play" && myTurn() && !S.pause && !ui.choice;
  const hint = juggling ? new Set(S.hand.map((c) => c.id)) : playing ? legalNow() : new Set();
  const hand = S.hand.some((c) => c.hidden) ? S.hand : sortedHand();
  return { pid, hand, sel: ui.sel, choice: ui.choice?.id ?? null, juggleSel: ui.juggleSel ?? null, hint, dimOthers: playing };
}
function on3dPick(pick) {
  if (!S || pick.kind !== "hand") return;
  onCard(pick.id);
}
function on3dSwipe(pick) {
  if (S?.phase === "juggle") { onCard(pick.id); return; }
  if (S?.phase !== "play" || !myTurn() || S.pause) { if (S?.phase === "play" && !myTurn()) toast("Du bist noch nicht dran."); render(); return; }
  if (!legalNow().has(pick.id)) { toast(`Du musst ${SUIT_NAME[leadSuit(S.trick)]} bedienen.`, "error"); render(); return; }
  tryPlay(pick.id);
  render();
}
function hud3dView() {
  const m = me();
  const what = S.phase === "trump" ? "wird bestimmt" : S.trump ? SUIT_NAME[S.trump] : "keiner";
  const mine = m.bid == null ? "noch keine Ansage" : S.phase === "bid" ? `du sagst ${m.bid}` : `${m.tricks}/${m.bid} Stiche`;
  const hit = m.bid != null && S.phase !== "bid" && m.tricks === m.bid;
  return `<div class="hud3d">
    <div class="hud-top">
      <button class="btn mini" data-act="menu">☰ ${esc(S.code)}</button>
      <div class="hud-status ${myTurn() ? "mine" : ""}">
        <div class="big">${statusText()}</div>
        <div class="sub">Runde ${S.round} von ${S.maxRounds} · Trumpf: ${what}</div>
      </div>
      <div class="hud-r">
        <button class="btn mini icon" data-act="sound" aria-label="${soundOn ? "Ton aus" : "Ton an"}">${soundOn ? "🔊" : "🔇"}</button>
        <button class="btn mini icon" data-act="block" aria-label="Spielblock">📜</button>
      </div>
    </div>
    <div class="hud-bottom">
      ${promptHTML()}
      <div class="mychip ${hit ? "hit" : ""}">${avatar(pid, m.name)}<span>${mine}</span><b>${m.score} P</b>${S.dealer === pid ? `<span class="tagd">Geber</span>` : ""}</div>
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
  const sh = document.querySelector(".sheet");
  const st = sh ? sh.scrollTop : 0;
  const hadSheet = !!sh;
  if (!room) { location.replace("/?spiel=glaskugel"); return; }
  else if (!S) $app.innerHTML = `<div class="screen"><div class="home"><div class="brand"><div class="ball"></div><h1 class="mark">Glaskugel</h1><p class="tag">${everConnected ? "Lade Tisch …" : "Verbinde …"}</p></div></div></div>`;
  else if (S.phase === "lobby") $app.innerHTML = lobbyView();
  else if (in3d()) $app.innerHTML = hud3dView();
  else $app.innerHTML = tableView();
  const use3d = !!S && in3d();
  document.body.classList.toggle("is3d", use3d);
  if (use3d) { ensureScene(); scene3d?.show(true); } else scene3d?.show(false);
  if (use3d && scene3d) {
    const hb = $app.querySelector(".hud-bottom");
    scene3d.setInsets(hb ? hb.getBoundingClientRect().height + 8 : 80);
    scene3d.update(S, view3dState()); // vor den Blättern: die Szene startet hier ggf. die Siegerfeier
  }
  $app.insertAdjacentHTML("beforeend", sheetView());
  if (room && S && !wsOpen) $app.insertAdjacentHTML("beforeend", `<div class="conn">Verbindung weg – verbinde neu …</div>`);
  const sh2 = document.querySelector(".sheet");
  if (sh2) { sh2.scrollTop = st; if (hadSheet) sh2.style.animation = "none"; }
  if (!use3d) fitHand();
}


function rulesChips() {
  const st = S.settings;
  const on = st.standard ? [] : SPECIAL_TOGGLES.filter((t) => st.specials[t.key]);
  const n = Math.max(RULES.MIN_PLAYERS, S.players.length);
  return `<div class="chips">
    <span class="chip">${maxRounds(n, st)} Runden${S.players.length < RULES.MIN_PLAYERS ? ` bei ${n} Spielern` : ""}</span>
    ${st.standard ? `<span class="chip strong">Glaskugel Standard</span>` : on.length ? on.map((t) => `<span class="chip">${t.icon} ${t.label}</span>`).join("") : `<span class="chip">Ohne Sonderkarten</span>`}
    ${st.noEven ? `<span class="chip">Ansagen dürfen nicht aufgehen</span>` : ""}
    ${st.blindFirst ? `<span class="chip">Runde 1 blind</span>` : ""}
  </div>`;
}

function lobbyView() {
  const inRoom = !!me();
  const players = S.players.map((p) => `<li>${avatar(p.id, p.name)}<span class="nm">${esc(p.name)}${p.id === pid ? " (du)" : ""}</span>
      <span class="dot ${p.online ? "" : "off"}" title="${p.online ? "online" : "offline"}"></span>
      ${p.id === S.hostId ? `<span class="badge">Gastgeber</span>` : ""}
      ${isHost() && p.id !== pid ? `<button class="x" data-act="kick" data-id="${p.id}" aria-label="${esc(p.name)} entfernen">✕</button>` : ""}</li>`).join("");
  const enough = S.players.length >= RULES.MIN_PLAYERS;
  return `<div class="screen"><div class="lobby">
    <div class="lcol">
      <div class="lobbyhead">
        <a class="back" href="/">← Kacki Royal</a>
        <div class="codelbl">Glaskugel · Tischcode</div>
        <div class="code">${esc(S.code)}</div>
        <div class="row wrap"><button class="btn candle" data-act="share">Einladungslink teilen</button><button class="btn ghost" data-act="rules">Regeln</button>${inRoom ? `<button class="btn ghost" data-act="boards">Bestenliste</button>` : ""}</div>
      </div>
      ${statsPanel()}
    </div>
    <div class="panel">
      <h2>Am Tisch (${S.players.length}/${RULES.MAX_PLAYERS})</h2>
      <ul class="plist">${players || `<li class="hint">Noch niemand da.</li>`}</ul>
      ${!inRoom ? `<form data-form="join" class="joinform">${authFieldsHTML({ f: ui.f, fallbackName: myName, info: ui.nameInfo, err: ui.authErr })}<button class="btn candle block">Hinsetzen</button></form>` : ""}
      ${rulesChips()}
      <button class="btn ghost block" data-act="settings">${isHost() ? "Regeln einstellen" : "Regeln ansehen"}</button>
      ${isHost() ? `<button class="btn candle block" data-act="start" ${enough ? "" : "disabled"}>${enough ? "Spiel starten" : `Noch ${RULES.MIN_PLAYERS - S.players.length} ${RULES.MIN_PLAYERS - S.players.length === 1 ? "Person" : "Personen"} fehlen`}</button>`
        : inRoom ? `<p class="hint center">Warte, bis ${esc(pl(S.hostId)?.name ?? "der Gastgeber")} startet …</p>` : ""}
      ${inRoom ? `<button class="linkish" data-act="leave">Aufstehen</button>` : ""}
    </div>
  </div></div>`;
}

// ------------------------------------------------------------------ Spieltisch
function trumpBox() {
  const t = S.trumpCard;
  const what = S.phase === "trump" ? "wird bestimmt …" : S.trump ? `${suitIcon(S.trump, "si tiny")} ${SUIT_NAME[S.trump]}` : "kein Trumpf";
  return `<div class="trumpbox ${S.trump ? `t-${S.trump}` : ""}">
    ${t ? cardHTML(t, null, "mini") : `<span class="card mini empty"></span>`}
    <span class="tlbl"><small>Trumpf</small><b>${what}</b></span></div>`;
}

function statusText() {
  const cur = S.current;
  const who = cur === pid ? "Du bist" : `${esc(pname(cur))} ist`;
  switch (S.phase) {
    case "trump": return cur === pid ? "Du gibst – bestimme den Trumpf." : `${esc(pname(cur))} bestimmt den Trumpf …`;
    case "wolf": return cur === pid ? "Du hast den Werwolf!" : "🐺 Irgendwo heult ein Werwolf …";
    case "bid": return cur === pid ? "Wie viele Stiche holst du?" : `${esc(pname(cur))} sagt an …`;
    case "play": {
      if (S.pause && S.lastTrick) return S.lastTrick.bomb ? "💣 Bombe – der Stich gehört niemandem." : `${S.lastTrick.winner === pid ? "Du gewinnst" : `${esc(pname(S.lastTrick.winner))} gewinnt`} den Stich.`;
      const lead = leadSuit(S.trick);
      return `${who} dran${lead && cur !== pid ? "" : ""}.${lead ? ` Bedient wird ${SUIT_NAME[lead]}.` : ""}`;
    }
    case "juggle": return "🤹 Jeder gibt eine Karte nach links.";
    case "cloud": return S.cloudBy === pid ? "☁️ Du hast die Wolke – ändere deine Ansage." : `☁️ ${esc(pname(S.cloudBy))} ändert die Ansage …`;
    case "roundEnd": return `Runde ${S.round} ist vorbei.`;
    case "over": return "Das Spiel ist aus.";
    default: return "";
  }
}

function statLine(p) {
  if (p.bid == null) return `<span class="stat">${S.phase === "bid" ? (S.current === p.id ? "überlegt …" : "wartet") : "–"}</span>`;
  if (S.phase === "bid") return `<span class="stat" title="Ansage">sagt <b>${p.bid}</b></span>`;
  const hit = p.tricks === p.bid ? "hit" : p.tricks > p.bid ? "over" : "";
  return `<span class="stat ${hit}" title="Stiche / Ansage"><b>${p.tricks}</b><i>/</i>${p.bid}</span>`;
}

function seatHTML(p) {
  const turn = S.current === p.id;
  return `<div class="seat ${turn ? "turn" : ""} ${p.bot ? "isbot" : ""}" data-seat="${p.id}">
    ${avatar(p.id, p.name)}
    <div class="who">
      <span class="nm">${esc(p.name)}${p.bot ? " 🤖" : ""}${!p.online && !p.bot ? ` <span class="off">offline</span>` : ""}</span>
      <span class="meta">${statLine(p)}<span class="pts">${p.score} P</span>${S.dealer === p.id ? `<span class="tagd" title="gibt diese Runde">Geber</span>` : ""}</span>
    </div>
    ${p.shown?.length ? `<span class="fore" title="Diese Karte sieht ${esc(p.name)} selbst nicht">${p.shown.map((c) => cardHTML(c)).join("")}</span>` : `<span class="cnt" title="Karten auf der Hand">${backHTML("micro")}${p.handCount}</span>`}
  </div>`;
}

function orbHTML() {
  const showing = S.pause && S.lastTrick ? S.lastTrick.cards : S.trick;
  const winner = S.pause && S.lastTrick ? S.lastTrick : null;
  let inner;
  if (showing.length) {
    inner = `<div class="trick n${S.players.length}">${showing.map((e, i) => {
      const win = winner && !winner.bomb && e.pid === winner.winner;
      const fresh = !winner && i === showing.length - 1 && ui.seenTrick !== `${S.round}-${S.trick.length}`;
      return `<div class="tc ${win ? "win" : ""} ${winner?.bomb && e.card.k === "bomb" ? "boom" : ""} ${fresh ? "fresh" : ""}">
        ${cardHTML(e.card, e)}<span class="by">${esc(pname(e.pid))}</span></div>`;
    }).join("")}</div>`;
    if (!winner) ui.seenTrick = `${S.round}-${S.trick.length}`;
  } else if (S.phase === "play") {
    inner = `<p class="orbtxt">${S.current === pid ? "Du spielst aus" : `${esc(pname(S.current))} spielt aus`}</p>`;
  } else if (S.phase === "bid" || S.phase === "trump" || S.phase === "wolf") {
    const sum = S.players.reduce((a, p) => a + (p.bid ?? 0), 0);
    inner = `<p class="orbtxt"><span class="big">${sum}</span><span>von ${plural(S.round, "Stich", "Stichen")} angesagt</span></p>`;
  } else inner = `<p class="orbtxt">🔮</p>`;
  return `<div class="orb ${winner ? (winner.bomb ? "bombed" : "won") : ""}">${inner}</div>`;
}

function promptHTML() {
  const p = me();
  if (!p) return `<div class="prompt"><p>Du schaust zu.</p><button class="btn candle mini" data-act="login">Das ist mein Platz – anmelden</button></div>`;
  const suitBtns = (act, extra = "") => SUITS.map((s) => `<button class="btn suit s-${s}" data-act="${act}" data-suit="${s}" ${extra}>${suitIcon(s, "si")}${SUIT_NAME[s]}</button>`).join("");
  if (S.phase === "trump" && myTurn()) {
    return `<div class="prompt glow"><p><b>${esc(cardName(S.trumpCard))}</b> wurde aufgedeckt – du gibst, also bestimmst du den Trumpf:</p><div class="choices">${suitBtns("trump")}</div></div>`;
  }
  if (S.phase === "wolf" && myTurn()) {
    return `<div class="prompt glow"><p>🐺 Werwolf einsetzen? Du tauschst ihn gegen <b>${esc(cardName(S.trumpCard))}</b> und bestimmst den Trumpf neu.</p>
      <div class="choices">${suitBtns("wolf")}<button class="btn" data-act="wolf" data-suit="">Kein Trumpf</button><button class="btn ghost" data-act="wolfno">Nicht einsetzen</button></div></div>`;
  }
  if (S.phase === "bid" && myTurn()) {
    const sum = S.players.reduce((a, x) => a + (x.bid ?? 0), 0);
    const btns = Array.from({ length: S.round + 1 }, (_, n) => `<button class="btn num" data-act="bid" data-n="${n}" ${S.forbidden === n ? `disabled title="Die Ansagen dürfen nicht genau aufgehen"` : ""}>${n}</button>`).join("");
    const rule = S.forbidden != null ? `<p class="warn">Du sagst als Letzter an: <b>${S.forbidden}</b> geht nicht, sonst würden die Ansagen genau aufgehen.</p>` : "";
    const blindHint = S.blind ? `<p class="warn">🔮 Runde 1: Deine eigene Karte siehst du nicht – nur die der anderen.</p>` : "";
    return `<div class="prompt glow"><p>Wie viele Stiche holst du? <span class="soft">Bisher angesagt: ${sum} von ${S.round}</span></p>${blindHint}${rule}<div class="choices nums">${btns}</div></div>`;
  }
  if (S.phase === "play" && ui.choice) {
    const c = S.hand.find((x) => x.id === ui.choice.id);
    const cancel = ui.choice.revealed ? "" : `<button class="btn ghost" data-act="cancel">Abbrechen</button>`;
    const intro = ui.choice.revealed ? `Deine blinde Karte ist ${c.k === "shift" ? "der Gestaltenwandler" : c.k === "juggler" ? "der Jongleur" : "die Wolke"}! ` : "";
    if (ui.choice.kind === "as") return `<div class="prompt glow"><p>${intro}Wie spielst du den Gestaltenwandler?</p><div class="choices">
      <button class="btn" data-act="as" data-as="Z">★ Als Zauberer</button><button class="btn" data-act="as" data-as="N">Als Narr</button>${cancel}</div></div>`;
    return `<div class="prompt glow"><p>${intro}Welche Farbe bekommt ${c.k === "juggler" ? "der Jongleur (7½)" : "die Wolke (9¾)"}?</p><div class="choices">${suitBtns("suitplay")}${cancel}</div></div>`;
  }
  if (S.phase === "play" && myTurn() && !S.pause) {
    const lead = leadSuit(S.trick);
    const must = lead && S.hand.some((c) => c.k === "num" && c.s === lead);
    if (S.blind) return `<div class="prompt glow"><p>Du bist dran. Spiel deine blinde Karte aus – <span class="soft">antippen, nochmal tippen oder nach oben ziehen.</span></p></div>`;
    return `<div class="prompt glow"><p>Du bist dran. ${must ? `Du musst <b>${SUIT_NAME[lead]}</b> bedienen (oder eine Sonderkarte spielen).` : S.trick.length ? "Du darfst jede Karte spielen." : "Spiel eine Karte aus."} <span class="soft">${ui.sel ? "Nochmal tippen zum Ausspielen." : "Antippen, nochmal tippen – oder nach oben ziehen."}</span></p></div>`;
  }
  if (S.phase === "juggle") {
    if (S.juggle?.mine != null) return `<div class="prompt"><p>🤹 Erledigt – warte auf die anderen (${S.juggle.done}/${S.players.length}).</p></div>`;
    return `<div class="prompt glow"><p>🤹 Wähle eine Karte für <b>${esc(leftOf(pid).name)}</b> (links von dir).</p>
      <div class="choices"><button class="btn candle" data-act="juggle" ${ui.juggleSel ? "" : "disabled"}>${ui.juggleSel ? `${esc(cardName(S.hand.find((c) => c.id === ui.juggleSel)))} weitergeben` : "Karte antippen"}</button></div></div>`;
  }
  if (S.phase === "cloud" && S.cloudBy === pid) {
    const opt = (d) => {
      const nb = p.bid + d;
      if (nb < 0) return "";
      const pts = roundPoints(nb, p.tricks);
      return `<button class="btn" data-act="cloud" data-d="${d}">Ansage ${nb} <small>(${pts > 0 ? "+" : ""}${pts} P)</small></button>`;
    };
    return `<div class="prompt glow"><p>☁️ Die Wolke ist in deinen Stichen. Du hast ${plural(p.tricks, "Stich", "Stiche")} bei Ansage ${p.bid} – ändere sie um 1:</p><div class="choices">${opt(-1)}${opt(1)}</div></div>`;
  }
  return "";
}

function handHTML() {
  const legal = legalNow();
  const juggling = S.phase === "juggle" && S.juggle?.mine == null;
  if (S.hand.some((c) => c.hidden)) {
    return `<div class="hrow">${S.hand.map(() => `<span class="card back blind ${legal.size ? "ok" : ""} ${ui.sel === 0 ? "sel" : ""}" data-id="0" role="button" tabindex="0" aria-label="Deine Karte (verdeckt)"><span class="q">?</span></span>`).join("")}</div>`;
  }
  const cards = sortedHand().map((c) => {
    const playable = legal.has(c.id) || juggling;
    const dim = S.phase === "play" && myTurn() && !S.pause && !legal.has(c.id);
    const sel = ui.sel === c.id || ui.juggleSel === c.id || ui.choice?.id === c.id;
    return cardHTML(c, null, `${playable ? "ok" : ""} ${dim ? "dim" : ""} ${sel ? "sel" : ""}`, `data-id="${c.id}" role="button" tabindex="0"`);
  });
  // Sehr viele Karten auf schmalem Bildschirm: zwei versetzte Reihen, damit jede Ecke lesbar bleibt
  const avail = document.documentElement.clientWidth - 24;
  if (cards.length > 10 && avail / cards.length < 30) {
    const half = Math.ceil(cards.length / 2);
    return `<div class="hrow">${cards.slice(0, half).join("")}</div><div class="hrow">${cards.slice(half).join("")}</div>`;
  }
  return `<div class="hrow">${cards.join("")}</div>`;
}

function tableView() {
  const myIdx = S.players.findIndex((p) => p.id === pid);
  const others = myIdx < 0 ? S.players : [...S.players.slice(myIdx + 1), ...S.players.slice(0, myIdx)];
  const m = me();
  return `<div class="table">
    <header class="bar">
      <span class="rnd"><small>Runde</small><b>${S.round}</b><small>von ${S.maxRounds}</small></span>
      ${trumpBox()}
      <span class="status" aria-live="polite">${statusText()}</span>
      <span class="tools"><button class="iconbtn" data-act="block" aria-label="Spielblock">📜</button><button class="iconbtn" data-act="menu" aria-label="Menü">☰</button></span>
    </header>
    <div class="opps n${others.length}">${others.map(seatHTML).join("")}</div>
    <div class="center">${orbHTML()}</div>
    <section class="mine ${m && myTurn() ? "turn" : ""}">
      ${promptHTML()}
      ${m ? `<div class="mybar">${avatar(pid, m.name)}<span class="nm">Du</span>${statLine(m)}<span class="pts">${m.score} Punkte</span>${S.dealer === pid ? `<span class="tagd">Geber</span>` : ""}</div>` : ""}
      <div class="hand">${m ? handHTML() : ""}</div>
    </section>
  </div>`;
}

// ------------------------------------------------------------------ Blätter (Dialoge)
function sheetView() {
  if (!ui.sheet || !S && ui.sheet.type !== "rules") return "";
  const t = ui.sheet.type;
  const inner = t === "round" ? roundSheet() : t === "over" ? overSheet() : t === "block" ? blockSheet() : t === "menu" ? menuSheet()
    : t === "rules" ? rulesSheet() : t === "settings" ? settingsSheet() : t === "boards" ? boardsSheet() : t === "login" ? loginSheet() : "";
  const closable = t !== "round" && t !== "over";
  if (!inner) return "";
  return `<div class="scrim" ${closable ? `data-act="close"` : ""}><div class="sheet ${t}" role="dialog" aria-modal="true">${inner}</div></div>`;
}

function roundSheet() {
  const h = S.history.at(-1);
  if (!h) return "";
  const rows = S.players.map((p) => ({ p, r: h.rows[p.id] })).filter((x) => x.r).sort((a, b) => b.r.total - a.r.total);
  const waiting = S.players.filter((p) => !p.ready && !p.bot);
  const m = me();
  return `<h3>Runde ${h.round} von ${S.maxRounds}</h3>
    <table class="score"><thead><tr><th>Spieler</th><th class="num">Ansage</th><th class="num">Stiche</th><th class="num">Runde</th><th class="num">Gesamt</th></tr></thead><tbody>
    ${rows.map(({ p, r }) => `<tr class="${r.bid === r.tricks ? "hit" : "miss"}"><td>${avatar(p.id, p.name)} ${esc(p.id === pid ? "Du" : p.name)}</td>
      <td class="num">${r.cloud ? `<s>${r.cloud.from}</s> ☁️ ` : ""}${r.bid}</td><td class="num">${r.tricks}</td>
      <td class="num delta">${r.delta > 0 ? "+" : ""}${r.delta}</td><td class="num tot">${r.total}</td></tr>`).join("")}
    </tbody></table>
    ${m ? `<button class="btn candle block" data-act="ready" ${m.ready ? "disabled" : ""}>${m.ready ? "Warte auf die anderen …" : `Weiter zu Runde ${S.round + 1}`}</button>` : ""}
    ${waiting.length && m?.ready ? `<p class="hint center">Noch nicht bereit: ${waiting.map((p) => esc(p.name)).join(", ")}</p>` : ""}
    ${isHost() && waiting.length ? `<button class="linkish" data-act="force">Nicht warten – nächste Runde starten</button>` : ""}
    <button class="linkish" data-act="block">Ganzer Spielblock</button>`;
}

let overT = null;
function overSheet() {
  if (scene3d && in3d() && scene3d.celebrating) { clearTimeout(overT); overT = setTimeout(render, 500); return ""; }
  const ranked = [...S.players].sort((a, b) => b.score - a.score);
  const best = ranked[0]?.score;
  let place = 0, last = null;
  const rows = ranked.map((p, i) => { if (p.score !== last) { place = i + 1; last = p.score; } return `<tr class="${p.score === best ? "hit" : ""}"><td class="num">${p.score === best ? "🔮" : `${place}.`}</td><td>${avatar(p.id, p.name)} ${esc(p.id === pid ? "Du" : p.name)}</td><td class="num tot">${p.score}</td></tr>`; }).join("");
  const winners = ranked.filter((p) => p.score === best).map((p) => (p.id === pid ? "Du" : p.name));
  return `<h3>${winners.length > 1 ? `${winners.map(esc).join(" & ")} gewinnen!` : winners[0] === "Du" ? "Du gewinnst!" : `${esc(winners[0])} gewinnt!`}</h3>
    <p class="hint">Nach ${S.maxRounds} Runden – mit ${best} Punkten.</p>
    <table class="score"><tbody>${rows}</tbody></table>
    <div class="sheetstats">${statsPanel()}</div>
    ${isHost() ? `<button class="btn candle block" data-act="start">Nochmal spielen</button><button class="btn ghost block" data-act="lobby">Zur Lobby (Regeln ändern)</button>` : `<p class="hint center">Der Gastgeber kann eine neue Partie starten.</p>`}
    <button class="linkish" data-act="block">Spielblock ansehen</button>`;
}

function statsPanel() {
  return statsPanelHTML({ game: "glaskugel", group: S.group, seated: S.players, pid, votes: S.votes, canVote: S.phase === "lobby" || S.phase === "over", avatar });
}
function boardsSheet() {
  return `<h3>Bestenliste</h3><p class="hint">Jede Besetzung zählt für sich.</p>
    <div class="boards">${boardsHTML({ game: "glaskugel", groups: ui.sheet.groups || [], currentKey: S.group?.key })}</div>
    <button class="btn ghost block" data-act="close">Schließen</button>`;
}
function loginSheet() {
  return `<h3>Platz übernehmen</h3>
    <p class="hint">Du sitzt schon an diesem Tisch, aber auf einem anderen Gerät? Melde dich an – dann spielst du hier weiter.</p>
    <form data-form="join" class="joinform">${authFieldsHTML({ f: ui.f, fallbackName: myName, info: ui.nameInfo, err: ui.authErr })}<button class="btn candle block">Anmelden</button></form>
    <button class="btn ghost block" data-act="close">Abbrechen</button>`;
}

function blockSheet() {
  const head = S.players.map((p) => `<th>${avatar(p.id, p.name)}<span>${esc(p.id === pid ? "Du" : p.name)}</span></th>`).join("");
  const rows = S.history.map((h) => `<tr><td class="num rn">${h.round}${h.trump ? suitIcon(h.trump, "si tiny") : ""}</td>${S.players.map((p) => {
    const r = h.rows[p.id];
    if (!r) return "<td></td>";
    return `<td class="${r.bid === r.tricks ? "hit" : "miss"}"><span class="bt">${r.bid}/${r.tricks}</span><b>${r.total}</b></td>`;
  }).join("")}</tr>`).join("");
  const live = S.phase !== "roundEnd" && S.phase !== "over" && S.phase !== "lobby"
    ? `<tr class="live"><td class="num rn">${S.round}</td>${S.players.map((p) => `<td><span class="bt">${p.bid ?? "–"}/${p.tricks}</span><b>…</b></td>`).join("")}</tr>` : "";
  return `<h3>Spielblock</h3>
    <p class="hint">Pro Runde: Ansage/Stiche und der Gesamtstand. Richtig = 20 + 10 pro Stich, daneben = −10 pro Stich Abweichung.</p>
    <div class="blockwrap"><table class="block"><thead><tr><th></th>${head}</tr></thead><tbody>${rows}${live}</tbody></table></div>
    <button class="btn ghost block" data-act="close">Schließen</button>`;
}

function menuSheet() {
  const kick = isHost() ? S.players.filter((p) => p.id !== pid && !(p.bot && p.botReason === "kicked")).map((p) => `<button class="btn ghost block" data-act="kick" data-id="${p.id}">${esc(p.name)} entfernen${S.phase !== "lobby" ? " (Computer übernimmt)" : ""}</button>`).join("") : "";
  return `<h3>Menü</h3>
    <button class="btn ghost block" data-act="block">Spielblock</button>
    ${me() ? `<button class="btn ghost block" data-act="boards">Bestenliste</button>` : ""}
    <button class="btn ghost block" data-act="rules">Regeln</button>
    ${glOK && me() ? `<button class="btn ghost block" data-act="view3d">${view3d ? "Zur 2D-Ansicht wechseln" : "Zur 3D-Ansicht wechseln (Ich-Perspektive)"}</button>` : ""}
    <button class="btn ghost block" data-act="share">Einladungslink teilen</button>
    ${kick}
    ${isHost() && S.phase !== "lobby" ? `<button class="btn ghost block" data-act="lobbyconfirm">Spiel abbrechen (zur Lobby)</button>` : ""}
    ${me() ? `<button class="btn ghost block" data-act="leave">Tisch verlassen</button>` : `<button class="btn ghost block" data-act="home">Zur Startseite</button>`}
    <button class="btn block" data-act="close">Zurück zum Spiel</button>`;
}

function settingsSheet() {
  const st = ui.draft ?? S.settings;
  const edit = isHost() && S.phase === "lobby";
  const n = Math.max(RULES.MIN_PLAYERS, S.players.length);
  const all = maxRounds(n, { ...st, rounds: 0 });
  const cur = st.rounds > 0 && st.rounds < all ? st.rounds : 0;
  const roundOpts = [0, ...Array.from({ length: all - 1 }, (_, i) => i + 1)]
    .map((r) => `<option value="${r}" ${cur === r ? "selected" : ""}>${r === 0 ? `Alle (${all})` : `${r} ${r === 1 ? "Runde" : "Runden"}`}</option>`).join("");
  const sw = (key, checked, label, hint, icon = "") => `<label class="srow"><span class="sl"><span class="sic">${icon}</span><span><b>${label}</b><small>${hint}</small></span></span>
    <input type="checkbox" class="switch" data-set="${key}" ${checked ? "checked" : ""} ${edit ? "" : "disabled"}></label>`;
  return `<h3>Regeln</h3>
    ${edit ? "" : `<p class="hint">Nur der Gastgeber kann die Regeln vor dem Spiel ändern.</p>`}
    <div class="modes" role="radiogroup" aria-label="Spielvariante">
      <button class="mode ${st.standard ? "" : "on"}" data-act="mode" data-standard="0" role="radio" aria-checked="${!st.standard}" ${edit ? "" : "disabled"}><b>🔮 Glaskugel</b><small>Mit Sonderkarten</small></button>
      <button class="mode ${st.standard ? "on" : ""}" data-act="mode" data-standard="1" role="radio" aria-checked="${st.standard}" ${edit ? "" : "disabled"}><b>Glaskugel Standard</b><small>4 Zauberer, 4 Narren, 1–13</small></button>
    </div>
    ${st.standard ? "" : `<h4>Sonderkarten</h4>
    ${SPECIAL_TOGGLES.map((t) => sw("sp:" + t.key, st.specials[t.key], t.label, t.hint, t.icon)).join("")}`}
    <h4>Ablauf</h4>
    <label class="srow"><span class="sl"><span class="sic">🔁</span><span><b>Runden</b><small>Frei wählbar von 1 bis ${all} (bei ${n} Spielern). Es geht immer bei 1 Karte los.</small></span></span>
      <select data-set="rounds" ${edit ? "" : "disabled"}>${roundOpts}</select></label>
    ${sw("noEven", st.noEven, "Ansagen dürfen nicht aufgehen", "Wer zuletzt ansagt, darf die Summe nicht genau auf die Kartenzahl bringen.", "⚖️")}
    ${sw("blindFirst", st.blindFirst, "Runde 1 blind", "Man sieht nur die Karten der anderen, nicht die eigene.", "🙈")}
    ${edit ? `<div class="row"><button class="btn ghost grow" data-act="defaults">Standard</button><button class="btn candle grow" data-act="saverules">Speichern</button></div>` : `<button class="btn block" data-act="close">Schließen</button>`}`;
}

function rulesSheet() {
  return `<h3>So geht Glaskugel</h3>
  <div class="rules">
    <p><b>Ziel:</b> Möglichst genau vorhersagen, wie viele Stiche du in jeder Runde holst.</p>
    <p><b>Runden:</b> In Runde 1 bekommt jeder 1 Karte, in Runde 2 zwei Karten und so weiter. Die oberste Karte vom Rest bestimmt den Trumpf. Zauberer & Co.: Der Geber wählt. Narr, Fee, Bombe: kein Trumpf.</p>
    <p><b>Ansagen:</b> Reihum, links vom Geber beginnend, sagt jeder seine Stiche an (auch 0). Zusammen dürfen die Ansagen nicht genau aufgehen.</p>
    <p><b>Runde 1 ist blind:</b> Du siehst die Karten der anderen, aber nicht deine eigene. Ab Runde 2 ist alles normal.</p>
    <p><b>Ausspielen:</b> Die erste Zahlenkarte bestimmt die Farbe – wer sie hat, muss bedienen. Zauberer, Narren und Sonderkarten gehen immer.</p>
    <p><b>Stich:</b> Erster Zauberer gewinnt. Sonst der höchste Trumpf, sonst die höchste Karte der ausgespielten Farbe. Nur Narren: der erste Narr. Wer gewinnt, spielt aus.</p>
    <p><b>Punkte:</b> Richtig: 20 + 10 pro Stich. Daneben: −10 pro Stich Abweichung.</p>
    <h4>Sonderkarten</h4>
    <p class="hint">In „Glaskugel Standard“ gibt es keine Sonderkarten – nur 4 Zauberer, 4 Narren und 1–13 in vier Farben.</p>
    <p>🎭 <b>Gestaltenwandler</b> – Zauberer oder Narr, du entscheidest beim Ausspielen.</p>
    <p>🐉 <b>Drache</b> – höher als jeder Zauberer. Nur die 🧚 <b>Fee</b> schlägt ihn, wenn beide im selben Stich liegen. Sonst verliert die Fee immer.</p>
    <p>💣 <b>Bombe</b> – den Stich bekommt niemand. Wer ihn ohne Bombe gewonnen hätte, spielt aus.</p>
    <p>🐺 <b>Werwolf</b> – vor den Ansagen gegen die Trumpfkarte tauschen und den Trumpf neu bestimmen (oder keinen). Wird er nicht eingesetzt, zählt er beim Ausspielen wie ein Narr.</p>
    <p>🤹 <b>Jongleur</b> – Wert 7½ in einer Farbe deiner Wahl. Danach gibt jeder eine Karte nach links (nicht im letzten Stich).</p>
    <p>☁️ <b>Wolke</b> – Wert 9¾ in einer Farbe deiner Wahl. Wer sie am Ende in seinen Stichen hat, ändert seine Ansage um +1 oder −1.</p>
  </div>
  <button class="btn block" data-act="close">Schließen</button>`;
}

// ------------------------------------------------------------------ Navigation
function goToRoom(code) {
  room = code; history.pushState(null, "", `/glaskugel?r=${code}`);
  S = null; lastLogN = null; ui.sheet = null;
  if (ws) { ws.onclose = null; ws.close(); }
  if (room) pendingAuth = takePendingAuth("glaskugel", room); // von der Startseite: direkt hinsetzen
if (myName) checkName(myName);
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
window.addEventListener("orientationchange", () => setTimeout(() => { if (!typing()) render(); }, 250));

// ------------------------------------------------------------------ Eingaben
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

$app.addEventListener("submit", (e) => {
  e.preventDefault();
  const r = readAuthForm(e.target);
  if (r.error) { ui.authErr = r.error; render(); return; } // Fehler steht direkt unter den Feldern
  myName = r.name; setSharedName(r.name);
  ui.authErr = null; ui.f.pin = ""; ui.f.pin2 = "";
  if (!wsOpen) { ui.authErr = "Keine Verbindung – versuche es gleich nochmal."; render(); return; }
  send("join", { name: r.name, pin: r.pin });
});

function tryPlay(id) {
  const c = S.hand.find((x) => x.id === id);
  if (!c) return;
  const kind = needsChoice(c);
  if (kind) { ui.choice = { id, kind }; ui.sel = id; render(); return; }
  send("play", { id });
  ui.sel = null;
}

function onCard(id) {
  if (S.phase === "juggle" && S.juggle?.mine == null) { ui.juggleSel = ui.juggleSel === id ? null : id; render(); return; }
  if (S.phase !== "play") return;
  if (!myTurn()) return toast(S.pause ? "Moment – der Stich wird eingesammelt." : "Du bist noch nicht dran.");
  if (S.pause) return;
  if (!legalNow().has(id)) return toast(`Du musst ${SUIT_NAME[leadSuit(S.trick)]} bedienen.`, "error");
  if (ui.sel === id) tryPlay(id);
  else { ui.sel = id; ui.choice = null; render(); }
}

let suppressClick = 0;
$app.addEventListener("click", async (e) => {
  if (Date.now() < suppressClick) return;
  const card = e.target.closest(".hand .card[data-id]");
  if (card) { onCard(Number(card.dataset.id)); return; }
  const el = e.target.closest("[data-act]");
  if (!el) return;
  if (el.classList.contains("scrim") && e.target !== el) return; // Klick im Blatt schließt nicht
  const act = el.dataset.act;
  switch (act) {
    case "close": ui.sheet = null; ui.draft = null; break;
    case "share": {
      const url = `${location.origin}/glaskugel?r=${S.code}`;
      try { if (navigator.share) await navigator.share({ title: GAME_NAME, text: `Spiel Glaskugel mit mir – Tisch ${S.code}`, url }); else { await navigator.clipboard.writeText(url); toast("Link kopiert!"); } }
      catch { try { await navigator.clipboard.writeText(url); toast("Link kopiert!"); } catch { toast(url); } }
      return;
    }
    case "rules": ui.sheet = { type: "rules" }; break;
    case "boards": send("boards"); return;
    case "login": ui.sheet = { type: "login" }; ui.authErr = null; break;
    case "vote": send("vote", { on: el.dataset.on === "1" }); return;
    case "settings": ui.draft = structuredClone(S.settings); ui.sheet = { type: "settings" }; break;
    case "defaults": ui.draft = defaultSettings(); break;
    case "mode": if (ui.draft) ui.draft.standard = el.dataset.standard === "1"; break;
    case "saverules": send("rules", { settings: ui.draft }); ui.sheet = null; ui.draft = null; return;
    case "start": send("start"); ui.sheet = null; return;
    case "kick": send("kick", { target: el.dataset.id }); if (ui.sheet?.type === "menu") ui.sheet = null; return;
    case "leave": send("leave"); goHome(); return;
    case "home": goHome(); return;
    case "lobby": send("lobby"); ui.sheet = null; return;
    case "lobbyconfirm": if (confirm("Spiel wirklich abbrechen? Der Punktestand geht verloren.")) { send("lobby"); ui.sheet = null; } else return; break;
    case "menu": ui.sheet = { type: "menu" }; break;
    case "block": ui.sheet = { type: "block" }; break;
    case "view3d": view3d = !view3d; store.set("gk_view", view3d ? "3d" : "2d"); ui.sheet = null; break;
    case "sound": soundOn = !soundOn; store.set("kr_sound", soundOn ? "1" : "0"); scene3d?.setSound(soundOn); break;
    case "trump": send("trump", { suit: el.dataset.suit }); return;
    case "wolf": send("wolf", { use: true, suit: el.dataset.suit || null }); return;
    case "wolfno": send("wolf", { use: false }); return;
    case "bid": send("bid", { n: Number(el.dataset.n) }); return;
    case "as": send("play", { id: ui.choice.id, as: el.dataset.as }); ui.choice = null; ui.sel = null; return;
    case "suitplay": send("play", { id: ui.choice.id, suit: el.dataset.suit }); ui.choice = null; ui.sel = null; return;
    case "cancel": ui.choice = null; ui.sel = null; break;
    case "juggle": if (ui.juggleSel) send("juggle", { id: ui.juggleSel }); return;
    case "cloud": send("cloud", { delta: Number(el.dataset.d) }); return;
    case "ready": send("ready"); return;
    case "force": send("ready", { force: true }); return;
    default: return;
  }
  render();
});

$app.addEventListener("change", (e) => {
  const el = e.target.closest("[data-set]");
  if (!el || !ui.draft) return;
  const k = el.dataset.set;
  if (k.startsWith("sp:")) ui.draft.specials[k.slice(3)] = el.checked;
  else if (k === "rounds") ui.draft.rounds = Number(el.value);
  else if (k === "noEven") ui.draft.noEven = el.checked;
  else if (k === "blindFirst") ui.draft.blindFirst = el.checked;
  render();
});

$app.addEventListener("keydown", (e) => {
  const card = e.target.closest?.(".hand .card[data-id]");
  if (card && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onCard(Number(card.dataset.id)); }
  if (e.key === "Escape" && ui.sheet && ui.sheet.type !== "round" && ui.sheet.type !== "over") { ui.sheet = null; render(); }
});

// Karte nach oben ziehen = ausspielen
let drag = null;
$app.addEventListener("pointerdown", (e) => {
  const card = e.target.closest(".hand .card[data-id]");
  if (!card || S?.phase !== "play" || !myTurn() || S.pause) return;
  drag = { el: card, id: Number(card.dataset.id), x: e.clientX, y: e.clientY, moved: false };
});
window.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 10) return;
  drag.moved = true;
  drag.el.classList.add("dragging");
  drag.el.style.transform = `translate(${dx}px, ${Math.min(0, dy)}px)`;
});
function endDrag(e, ok) {
  if (!drag) return;
  const d = drag; drag = null;
  if (!d.moved) return;
  suppressClick = Date.now() + 350;
  d.el.classList.remove("dragging");
  d.el.style.transform = "";
  if (ok && e.clientY - d.y < -60) {
    if (!legalNow().has(d.id)) { toast(`Du musst ${SUIT_NAME[leadSuit(S.trick)]} bedienen.`, "error"); return; }
    tryPlay(d.id);
  }
}
window.addEventListener("pointerup", (e) => endDrag(e, true));
window.addEventListener("pointercancel", (e) => endDrag(e, false));

// Hand an die verfügbare Breite anpassen – so sind immer alle Karten sichtbar
function fitHand() {
  const hand = $app.querySelector(".mine .hand");
  if (!hand) return;
  const rows = [...hand.querySelectorAll(".hrow")];
  hand.classList.toggle("two", rows.length > 1);
  const cards = hand.querySelectorAll(".card");
  const n = Math.max(0, ...rows.map((r) => r.children.length));
  hand.style.removeProperty("--fit");
  hand.style.removeProperty("--ov");
  if (!n) return;
  const avail = hand.clientWidth - 12;
  let cw = cards[0].offsetWidth;
  const gap = Math.max(4, cw * .07);
  if (n * cw + (n - 1) * gap <= avail) { hand.style.setProperty("--ov", `${gap}px`); return; }
  let ov = (n * cw - avail) / (n - 1);
  const minVisible = .34; // Ecke mit Wert bleibt immer sichtbar
  if (cw - ov < cw * minVisible) {
    cw = Math.max(30, avail / (1 + (n - 1) * minVisible));
    hand.style.setProperty("--fit", `${cw}px`);
    ov = n > 1 ? (n * cw - avail) / (n - 1) : 0;
  }
  hand.style.setProperty("--ov", `${-ov}px`);
}

if (room) pendingAuth = takePendingAuth("glaskugel", room); // von der Startseite: direkt hinsetzen
if (myName) checkName(myName);
connect(); render();
