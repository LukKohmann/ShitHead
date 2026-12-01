import { GAME_NAME, RULES, SPECIAL, canPlay, cardName, rankName, requirementText, rankValue } from "./cards.js";
import { cardFaceSVG } from "./cardart.js";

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
let myName = store.get("sh_name") || "";
if (store.get("sh_portrait") === "1") document.body.classList.add("portrait-ok");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const roomFromUrl = () => (new URLSearchParams(location.search).get("r") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
const touchUI = matchMedia("(pointer: coarse)").matches;

let room = roomFromUrl();
let ws = null, wsOpen = false, retry = 0, everConnected = false;
let S = null, lastLogN = null;
const ui = { sheet: null, sel: new Set(), swapPick: null };
const anim = { lastN: 0, fresh: null, rects: null, seenHand: null };
const COLORS = ["#f2c14e", "#7fd1c7", "#f28c6b", "#b59cf5"];

// ------------------------------------------------------------------ Verbindung
function connect() {
  if (!room) return;
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/ws/${room}`);
  ws.onopen = () => { wsOpen = true; retry = 0; everConnected = true; ws.send(JSON.stringify({ type: "hello", pid, name: myName })); render(); };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.type === "state") onState(m.state);
    else if (m.type === "error") toast(m.msg, "error");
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
  for (const l of fresh) if (["good", "bad", "big", "win", "burn", "skip"].includes(l.kind)) toast(l.text, l.kind);
  anim.fresh = st.last && st.last.n !== anim.lastN && anim.lastN ? st.last : null;
  if (st.last) anim.lastN = st.last.n;
  if (fresh.some((l) => l.kind === "burn")) anim.burn = true;
  // Auswahl bereinigen
  const ids = new Set([...st.hand, ...(me()?.up ?? []).filter(Boolean)].map((c) => c.id));
  for (const id of [...ui.sel]) if (!ids.has(id)) ui.sel.delete(id);
  if (st.phase !== "swap") ui.swapPick = null;
  if (prev && st.current === pid && prev.current !== pid) navigator.vibrate?.(60);
  render();
}

// ------------------------------------------------------------------ Helfer
const me = () => S?.players.find((p) => p.id === pid);
const pname = (id) => (id === pid ? "Du" : S?.players.find((p) => p.id === id)?.name ?? "?");
const isHost = () => S?.hostId === pid;
const myTurn = () => S?.phase === "playing" && S.current === pid;
const colorOf = (id) => COLORS[Math.max(0, S.players.findIndex((p) => p.id === id)) % COLORS.length];
const byRank = (a, b) => rankValue(a.r) - rankValue(b.r) || a.s.localeCompare(b.s);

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
function avatar(id, name) {
  return `<span class="av" style="--c:${colorOf(id)}">${esc((name || "?").slice(0, 1).toUpperCase())}</span>`;
}

// ------------------------------------------------------------------ Rendern
function render() {
  anim.rects = snapshotRects();
  const sh = document.querySelector(".sheet");
  const st = sh ? sh.scrollTop : 0;
  if (!room) $app.innerHTML = homeView();
  else if (!S) $app.innerHTML = `<div class="screen"><div class="home"><h1 class="mark">Shithead</h1><p class="tag">${everConnected ? "Lade Tisch …" : "Verbinde …"}</p></div></div>`;
  else if (S.phase === "lobby") $app.innerHTML = lobbyView();
  else $app.innerHTML = tableView();
  $app.insertAdjacentHTML("beforeend", sheetView());
  if (room && S && !wsOpen) $app.insertAdjacentHTML("beforeend", `<div class="conn">Verbindung weg – verbinde neu …</div>`);
  const sh2 = document.querySelector(".sheet");
  if (sh2) sh2.scrollTop = st;
  if (anim.fresh) { flyMoves(anim.fresh, anim.rects); anim.fresh = null; }
  if (anim.burn) { $app.querySelector(".pilebox")?.classList.add("burning"); anim.burn = false; }
  anim.seenHand = new Set(S?.hand?.map((c) => c.id) ?? []);
}

function homeView() {
  return `<div class="screen"><div class="home">
    <div>
      <h1 class="mark">Shithead</h1>
      <p class="tag">Gleich oder höher legen, clever tauschen – und bloß nicht als Letzter Karten haben.</p>
    </div>
    <form class="panel" data-form="home">
      <label class="field">Dein Name
        <input class="text" name="name" maxlength="16" autocomplete="nickname" value="${esc(myName)}" placeholder="z. B. Lukas" required>
      </label>
      <button class="btn gold block" type="submit" name="act" value="create">Neuen Tisch eröffnen</button>
      <p class="or">oder an einen Tisch setzen</p>
      <div class="row">
        <input class="text code grow" name="code" maxlength="8" placeholder="CODE" autocapitalize="characters" aria-label="Tischcode" value="${esc(roomFromUrl())}">
        <button class="btn" type="submit" name="act" value="join">Hinsetzen</button>
      </div>
    </form>
  </div></div>`;
}

function lobbyView() {
  const inRoom = !!me();
  const n = S.players.length;
  return `<div class="screen"><div class="lobby">
    <div class="lobbyhead">
      <div class="codelbl">Tischcode</div>
      <div class="code">${esc(S.code)}</div>
      <button class="btn gold" data-act="share">Einladungslink teilen</button>
      <button class="btn ghost" data-act="rules">Regeln</button>
    </div>
    <div class="panel">
      <h2>Am Tisch (${n}/${RULES.MAX_PLAYERS})</h2>
      <ul class="plist">${S.players.map((p) => `<li>${avatar(p.id, p.name)}<span class="nm">${esc(p.name)}${p.id === pid ? " (du)" : ""}</span>
        <span class="dot ${p.online ? "" : "off"}"></span>${p.id === S.hostId ? `<span class="badge">Gastgeber</span>` : ""}
        ${isHost() && p.id !== pid ? `<button class="x" data-act="kick" data-id="${p.id}" aria-label="${esc(p.name)} entfernen">✕</button>` : ""}</li>`).join("")}</ul>
      ${!inRoom ? `<form data-form="joinlobby" class="row"><input class="text grow" name="name" maxlength="16" value="${esc(myName)}" placeholder="Dein Name" required><button class="btn gold">Hinsetzen</button></form>` : ""}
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
  const pos = n === 2 ? ["top"] : n === 3 ? ["left", "right"] : ["left", "top", "right"];
  return others.map((p, i) => [p, pos[i]]);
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
  const tags = [
    S.phase === "swap" ? (p.ready ? `<span class="tag ok">bereit</span>` : `<span class="tag">tauscht …</span>`) : "",
    p.place ? `<span class="tag place ${p.place === S.players.length ? "loser" : ""}">${p.place === S.players.length ? "💩 Shithead" : `${p.place}. Platz`}</span>` : "",
    p.gone ? `<span class="tag">raus</span>` : "",
  ].join("");
  const fan = Math.min(p.handCount, 7);
  const backs = Array.from({ length: fan }, (_, j) => `<i style="transform:rotate(${(j - (fan - 1) / 2) * 9}deg)"></i>`).join("");
  const hand = S.phase === "over" && p.hand?.length
    ? `<div class="ohand open">${p.hand.slice().sort(byRank).map((c) => face(c, "mini")).join("")}</div>`
    : `<div class="ohand"><span class="fan">${backs}</span><b>${p.handCount}</b></div>`;
  return `<section class="seat ${pos} ${isTurn ? "turn" : ""} ${p.out ? "out" : ""} ${p.gone ? "gone" : ""}" data-seat="${p.id}">
    <div class="who" data-pid="${p.id}">${avatar(p.id, p.name)}<span class="nm">${esc(p.name)}</span>
      ${p.shitheads ? `<span class="sh" title="So oft Shithead">💩${p.shitheads}</span>` : ""}${p.online ? "" : `<span class="dot off" title="offline"></span>`}${tags}</div>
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
  const req = requirementText(S.pile);
  if (!myTurn()) return { big: `${pname(S.current)} ist dran`, sub: `Gefordert: ${req}` };
  const src = source();
  if (src === "down") return { big: "Blind spielen!", sub: `Tippe eine verdeckte Karte – Glückssache. Gefordert: ${req}`, mine: true };
  if (mustPickUp()) return { big: "Du kannst nicht legen", sub: "Nimm den Stapel auf.", mine: true, bad: true };
  return { big: "Du bist dran", sub: `Gefordert: ${req}${src === "up" ? " · jetzt deine offenen Karten" : ""}`, mine: true };
}

function handHTML() {
  const cards = S.hand.slice().sort(byRank);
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
      `${act ? `data-act="${act}" role="button" tabindex="0"` : ""} data-id="${c.id}" style="--i:${i};--n:${n}"`);
  }).join("");
}

function tableView() {
  const mine = me();
  const seats = seatOrder().map(([p, pos]) => seatHTML(p, pos)).join("");
  const status = statusLine();
  const pile = S.pile;
  const pileHTML = pile.slice(-5).map((c, i, arr) => {
    const k = S.pileCount - arr.length + i;
    const rot = ((k * 37) % 21) - 10;
    const dx = ((k * 53) % 13) - 6;
    return face(c, `p ${c.r === "3" && i === arr.length - 1 ? "ghost" : ""}`, `style="transform:translate(${dx}px, ${-i}px) rotate(${rot}deg)"`);
  }).join("");
  const top = pile[pile.length - 1];
  const special = top && SPECIAL[top.r];

  const selTypes = [...ui.sel].map((id) => [...S.hand, ...(mine?.up ?? [])].find((c) => c && c.id === id)).filter(Boolean);
  let actions = "";
  if (S.phase === "swap" && mine && !mine.gone) actions += mine.ready
    ? `<button class="btn ghost" data-act="unready">Doch noch tauschen</button>`
    : `<button class="btn gold" data-act="ready">Bereit</button>`;
  if (myTurn()) {
    if (selTypes.length) actions += `<button class="btn gold" data-act="play">${selTypes.length > 1 ? `${selTypes.length}× ` : ""}${esc(rankName(selTypes[0].r))} legen</button>`;
    if (mustPickUp()) actions += `<button class="btn hot" data-act="pickUp">Stapel aufnehmen (${S.pileCount})</button>`;
  }
  if (S.phase === "over") actions += isHost() ? `<button class="btn gold" data-act="start">Nächste Runde</button>` : `<span class="hint light">Warte auf ${esc(pname(S.hostId))} …</span>`;

  const canDrop = myTurn() && ui.sel.size > 0;
  const lastLog = S.log.filter((l) => !l.to).slice(-2).map((l) => esc(l.text)).join("<br>");

  return `<div class="table n${S.players.length}">
    <div class="corner l"><button class="btn mini" data-act="menu">☰ ${esc(S.code)}</button></div>
    <div class="corner r"><button class="btn mini" data-act="rules">Regeln</button></div>
    ${seats}
    <div class="center">
      <div class="piles">
        <div class="deck" aria-label="Nachziehstapel">${S.deckCount ? back("", "") + back("", "") : `<span class="pc gap"></span>`}<span class="cnt">${S.deckCount}</span></div>
        <button class="pilebox ${canDrop ? "drop" : ""}" data-act="${canDrop ? "play" : ""}" ${canDrop ? "" : "tabindex=-1"} aria-label="Ablagestapel">
          ${pileHTML || `<span class="pc gap"></span>`}
          <span class="cnt">${S.pileCount ? `${S.pileCount} im Stapel` : "leer"}</span>
        </button>
        <div class="burned" title="Verbrannt">🔥 ${S.burnedCount}</div>
      </div>
      <div class="status ${status.mine ? "mine" : ""} ${status.bad ? "bad" : ""}">
        <div class="big">${esc(status.big)}</div>
        ${status.sub ? `<div class="sub">${esc(status.sub)}</div>` : ""}
        ${special && S.phase === "playing" ? `<div class="special">${esc(rankName(top.r))}: ${esc(special)}</div>` : ""}
        <div class="ticker">${lastLog}</div>
      </div>
    </div>
    ${mine ? `<section class="seat me ${myTurn() ? "turn" : ""} ${mine.out ? "out" : ""}" data-seat="${pid}">
      <div class="who" data-pid="${pid}">${avatar(pid, mine.name)}<span class="nm">Du</span>${mine.shitheads ? `<span class="sh">💩${mine.shitheads}</span>` : ""}
        ${mine.place ? `<span class="tag place ${mine.place === S.players.length ? "loser" : ""}">${mine.place === S.players.length ? "💩 Shithead" : `${mine.place}. Platz`}</span>` : ""}</div>
      <div class="tcards">${tableCards(mine, true)}</div>
      <div class="hand" style="--n:${S.hand.length}">${handHTML()}</div>
    </section>` : `<section class="seat me"><div class="who"><span class="nm">Du schaust zu</span></div></section>`}
    <div class="actions">${actions}</div>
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
  if (S.phase === "over" && !ui.sheet) return wrap(resultSheet());
  if (!ui.sheet) return "";
  if (ui.sheet.type === "rules") return wrap(rulesSheet());
  if (ui.sheet.type === "menu") return wrap(menuSheet());
  return "";
}
const wrap = (inner) => `<div class="scrim" data-act="close"><div class="sheet" role="dialog" aria-modal="true">${inner}</div></div>`;

function resultSheet() {
  const rows = [...S.players].filter((p) => p.place).sort((a, b) => a.place - b.place).map((p) => {
    const last = p.place === S.players.length;
    return `<tr class="${last ? "loser" : p.place === 1 ? "win" : ""}"><td class="num">${last ? "💩" : `${p.place}.`}</td><td>${avatar(p.id, p.name)} ${esc(p.id === pid ? "Du" : p.name)}</td><td class="num">${p.shitheads ? `💩×${p.shitheads}` : ""}</td></tr>`;
  }).join("");
  const loser = S.players.find((p) => p.place === S.players.length);
  return `<h3>${loser ? (loser.id === pid ? "Du bist der Shithead! 💩" : `${esc(loser.name)} ist der Shithead! 💩`) : "Runde vorbei"}</h3>
    <table class="scores"><thead><tr><th class="num">Platz</th><th>Spieler</th><th class="num">Bisher</th></tr></thead><tbody>${rows}</tbody></table>
    ${loser ? `<p class="hint">${esc(loser.id === pid ? "Du fängst" : `${loser.name} fängt`)} die nächste Runde an.</p>` : ""}
    ${isHost() ? `<div class="row"><button class="btn gold grow" data-act="start">Nächste Runde</button><button class="btn ghost" data-act="lobbyconfirm">Zur Lobby</button></div>` : ""}
    <button class="btn ghost" data-act="closeResult">Tisch ansehen</button>`;
}

function menuSheet() {
  return `<h3>Tisch ${esc(S.code)}</h3>
    <button class="btn gold block" data-act="share">Einladungslink teilen</button>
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
      <div><b>2</b> – geht immer, Neustart: danach geht alles</div>
      <div><b>3</b> – geht immer, ist unsichtbar: es gilt die Karte darunter</div>
      <div><b>7</b> – der Nächste muss 7 oder niedriger legen</div>
      <div><b>8</b> – der Nächste setzt aus (auch bei mehreren 8en nur einer)</div>
      <div><b>10</b> – geht immer, verbrennt den Stapel, du bist nochmal dran</div>
      <div><b>4 gleiche</b> hintereinander – verbrennt den Stapel, du bist nochmal dran</div>
    </div>
  </div><button class="btn ghost" data-act="close">Schließen</button>`;
}

// ------------------------------------------------------------------ Eingaben
function goToRoom(code) {
  room = code; history.pushState(null, "", `/?r=${code}`);
  S = null; lastLogN = null;
  if (ws) { ws.onclose = null; ws.close(); }
  connect(); render();
}
function goHome() {
  room = ""; history.pushState(null, "", "/");
  if (ws) { ws.onclose = null; ws.close(); }
  ws = null; S = null; wsOpen = false; ui.sheet = null; render();
}
window.addEventListener("popstate", () => { const r = roomFromUrl(); if (r !== room) r ? goToRoom(r) : goHome(); });
let resizeT;
window.addEventListener("resize", () => { clearTimeout(resizeT); resizeT = setTimeout(render, 120); });

$app.addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  const data = new FormData(f);
  const name = String(data.get("name") || "").trim().slice(0, 16);
  if (!name) return toast("Gib einen Namen ein.", "error");
  myName = name; store.set("sh_name", name);
  if (f.dataset.form === "home") {
    if (e.submitter?.value === "join") {
      const code = String(data.get("code") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (code.length < 4) return toast("Der Code hat mindestens 4 Zeichen.", "error");
      goToRoom(code);
    } else {
      const al = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      goToRoom([...crypto.getRandomValues(new Uint8Array(4))].map((x) => al[x % al.length]).join(""));
    }
  } else if (f.dataset.form === "joinlobby") send("hello", { pid, name });
});

function playSelected() {
  if (!ui.sel.size) return;
  send("play", { ids: [...ui.sel] });
  ui.sel.clear();
}

let lastTap = { id: null, t: 0 };
let suppressClick = 0;
$app.addEventListener("click", async (e) => {
  if (performance.now() < suppressClick) return;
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
    case "share": {
      const url = `${location.origin}/?r=${S.code}`;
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
    case "swapHand": case "swapUp": {
      const id = Number(el.dataset.id);
      const pick = ui.swapPick || {};
      const key = act === "swapHand" ? "hand" : "up";
      if (pick[key] === id) { ui.swapPick = null; break; }
      pick[key] = id;
      if (pick.hand && pick.up) { send("swap", { hand: pick.hand, up: pick.up }); ui.swapPick = null; }
      else ui.swapPick = pick;
      break;
    }
    case "pickCard": {
      const id = Number(el.dataset.id);
      const pool = playablePool();
      const card = pool.find((c) => c.id === id);
      if (!card) return;
      const t = performance.now();
      const dbl = lastTap.id === id && t - lastTap.t < 380;
      lastTap = { id, t };
      if (dbl) { ui.sel.add(id); playSelected(); return; }
      const selRank = [...ui.sel].map((x) => pool.find((c) => c.id === x)?.r)[0];
      if (selRank && selRank !== card.r) ui.sel.clear();
      ui.sel.has(id) ? ui.sel.delete(id) : ui.sel.add(id);
      break;
    }
    default: return;
  }
  render();
});

// Host nimmt abwesende Spieler über den Namen aus der Runde
$app.addEventListener("click", (e) => {
  const who = e.target.closest(".seat:not(.me) .who");
  if (!who || !isHost() || (S?.phase !== "playing" && S?.phase !== "swap")) return;
  const p = S.players.find((x) => x.id === who.dataset.pid && !x.gone);
  if (p && confirm(`${p.name} aus der Runde nehmen? (z. B. wenn die Person weg ist)`)) send("kick", { target: p.id });
});

// Wischen: ausgewählte (oder angefasste) Karte auf den Stapel ziehen
let drag = null;
$app.addEventListener("pointerdown", (e) => {
  const el = e.target.closest('.seat.me [data-act="pickCard"]');
  if (!el || e.button > 0) return;
  drag = { el, id: Number(el.dataset.id), x: e.clientX, y: e.clientY, pointerId: e.pointerId, active: false };
});
window.addEventListener("pointermove", (e) => {
  if (!drag || e.pointerId !== drag.pointerId) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.active) {
    if (Math.hypot(dx, dy) < 10) return;
    drag.active = true;
    try { drag.el.setPointerCapture(e.pointerId); } catch {}
    drag.el.classList.add("dragging");
    drag.base = drag.el.style.transform || "";
  }
  e.preventDefault();
  drag.el.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx * .03}deg) scale(1.08)`;
  drag.el.style.pointerEvents = "none";
  const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest(".pilebox");
  $app.querySelector(".pilebox")?.classList.toggle("over", !!hit);
  drag.over = !!hit;
}, { passive: false });
function endDrag(e, ok) {
  if (!drag || e.pointerId !== drag.pointerId) return;
  const d = drag; drag = null;
  if (!d.active) return;
  suppressClick = performance.now() + 350;
  $app.querySelector(".pilebox")?.classList.remove("over");
  if (ok && d.over && myTurn()) {
    const pool = playablePool();
    const card = pool.find((c) => c.id === d.id);
    const selRank = [...ui.sel].map((x) => pool.find((c) => c.id === x)?.r)[0];
    if (selRank !== card?.r) ui.sel.clear();
    ui.sel.add(d.id);
    d.el.style.visibility = "hidden";
    playSelected();
    return;
  }
  render();
}
window.addEventListener("pointerup", (e) => endDrag(e, true));
window.addEventListener("pointercancel", (e) => endDrag(e, false));

if (room && !myName) { room = ""; render(); setTimeout(() => $app.querySelector('input[name="name"]')?.focus(), 0); }
else { connect(); render(); }
