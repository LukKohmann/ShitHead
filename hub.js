// Kacki Royal – Startseite: Spiel wählen, anmelden, Tisch eröffnen oder beitreten
import { GAMES, gameFromCode, newCode, sharedName, setSharedName, setPendingAuth, lookupName, authFieldsHTML, readAuthForm, nameKey, photoFor, fmtDate } from "./account.js";
import { winterOn, startSnow, throwBall, heartlets, sounds } from "./winter.js";

const $app = document.getElementById("app");
const $toasts = document.getElementById("toasts");
const params = new URLSearchParams(location.search);

// Alte Einladungslinks (/?r=CODE) zum richtigen Spiel weiterleiten
const oldCode = (params.get("r") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
if (oldCode) location.replace(`${GAMES[gameFromCode(oldCode) || "shithead"].path}?r=${oldCode}`);

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ui = {
  game: GAMES[params.get("spiel")] ? params.get("spiel") : (() => { try { return localStorage.getItem("kr_game"); } catch { return null; } })() || "shithead",
  f: {}, info: null, err: null, busy: false, stats: null, rooms: [],
};
let myName = sharedName();

const BLURB = {
  shithead: "Werd deine Karten los – wer zuletzt noch welche hat, ist der Shithead und kassiert ein Kaki.",
  glaskugel: "Sag voraus, wie viele Stiche du holst. Mit Drache, Fee, Bombe & Co. – oder ganz klassisch.",
  cambio: "Merk dir deine Karten, tausch clever und ruf „Cambio!“ – wenigste Punkte gewinnen.",
  zahlenkampf: "Zwölf Karten von −2 bis 12: tauschen, aufdecken, drei gleiche in einer Spalte abräumen. Bei 100 ist Schluss.",
};

function toast(text, kind = "info") {
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.textContent = text;
  $toasts.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

// ------------------------------------------------------------------ Ansicht
function render() {
  const a = document.activeElement;
  const keep = a && $app.contains(a) && a.name ? { name: a.name, start: a.selectionStart, end: a.selectionEnd } : null;
  $app.innerHTML = view();
  if (keep) {
    const el = $app.querySelector(`[name="${keep.name}"]`);
    if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(keep.start, keep.end); } catch {} }
  }
}

function tile(key) {
  const g = GAMES[key];
  const on = ui.game === key;
  return `<button class="tile t-${key} ${on ? "on" : ""}" data-game="${key}" role="radio" aria-checked="${on}">
    <span class="art" aria-hidden="true">${art(key)}</span>
    <span class="tname">${g.name}</span>
    <span class="tmeta">${g.players} Spieler</span>
    <span class="tblurb">${BLURB[key]}</span>
  </button>`;
}
function art(key) {
  if (key === "shithead") return `<span class="fan"><i></i><i></i><i></i></span><span class="poo">💩</span>`;
  if (key === "glaskugel") return `<span class="orb"></span>`;
  if (key === "zahlenkampf") return `<span class="nums"><i class="n1">−2</i><i class="n2">5</i><i class="n3">12</i><i class="n4">0</i><i class="n5">7</i><i class="n6">7</i></span>`;
  return `<span class="grid4"><i></i><i></i><i></i><i></i></span>`;
}

function statsView() {
  const st = ui.stats;
  if (!st || !st.exists) return `<section class="boards hint"><h2>🏆 Bestenlisten</h2><p class="sub">Gib deinen Namen ein – dann siehst du hier, wie es in jeder Besetzung bisher lief: Kakis in Shithead, Siege in Glaskugel, Cambio und Zahlenkampf.</p></section>`;
  const g = ui.game;
  const list = st[g] || [];
  const groups = list.slice(0, 4).map((grp) => {
    if (g === "shithead") {
      const rows = grp.members.map((n) => ({ n, v: grp.kakis[nameKey(n)] || 0, x: grp.places?.[nameKey(n)]?.[1] || 0 })).sort((a, b) => b.v - a.v || a.x - b.x);
      return groupCard(grp.members, `${grp.rounds} ${grp.rounds === 1 ? "Runde" : "Runden"}`, rows, "💩", true, true);
    }
    const rows = grp.members.map((n) => ({ n, v: grp.wins[nameKey(n)] || 0 })).sort((a, b) => b.v - a.v);
    const unit = g === "cambio" ? (grp.played === 1 ? "Runde" : "Runden") : (grp.played === 1 ? "Partie" : "Partien");
    return groupCard(grp.members, `${grp.played} ${unit}`, rows, "🏆", false);
  }).join("");
  const label = g === "shithead" ? "Kakis (wie oft Shithead) und 🥇 erste Plätze" : "Siege";
  return `<section class="boards">
    <h2>Deine Bestenlisten · ${GAMES[g].name}</h2>
    <p class="sub">${label} in jeder Besetzung, in der ${esc(st.name)} mitgespielt hat.</p>
    ${groups || `<p class="sub empty">In ${GAMES[g].name} hast du noch keine Runde zu Ende gespielt.</p>`}
  </section>`;
}
function groupCard(members, meta, rows, icon, badIsHigh, firsts = false) {
  const max = Math.max(1, ...rows.map((r) => r.v));
  return `<div class="gcard">
    <div class="ghead"><b>${esc(members.join(", "))}</b><span>${meta}</span></div>
    <ol>${rows.map((r, i) => `<li class="${i === 0 && r.v > 0 ? (badIsHigh ? "worst" : "best") : ""}">${av(r.n)}<span class="n">${esc(r.n)}</span><span class="bar"><i style="width:${(r.v / max) * 100}%"></i></span><b>${r.v}</b><span class="ic">${icon}</span>${firsts ? `<span class="fx" title="so oft Erster">🥇${r.x}</span>` : `<span></span>`}</li>`).join("")}</ol>
  </div>`;
}
function av(name) {
  const p = photoFor(name);
  return p ? `<span class="av photo" style="background-image:url('${p}')"></span>` : `<span class="av">${esc(name.slice(0, 1).toUpperCase())}</span>`;
}

function view() {
  const g = GAMES[ui.game];
  return `<main class="page">
    <header class="hero">
      <div class="crest" aria-hidden="true"><span class="crown">👑</span><span class="poo">💩</span></div>
      <h1>Kacki Royal</h1>
      <p class="tag">Euer Spieletisch für den Abend. Spiel aussuchen, anmelden, Link in die Gruppe – los geht's.</p>
    </header>

    ${roomsView()}

    <section class="pick" role="radiogroup" aria-label="Spiel auswählen">
      ${Object.keys(GAMES).map(tile).join("")}
    </section>

    <section class="desk">
      <form class="panel" data-form="open" novalidate>
        <h2>Wer spielt?</h2>
        ${authFieldsHTML({ f: ui.f, fallbackName: myName, info: ui.info, err: ui.err })}
        <button class="btn gold block" type="submit" name="act" value="create" ${ui.busy ? "disabled" : ""}>${g.name}-Tisch eröffnen</button>
        <div class="or"><span>oder mit Code an einen Tisch</span></div>
        <div class="row">
          <input class="text code grow" name="code" maxlength="8" placeholder="CODE" autocapitalize="characters" aria-label="Tischcode" value="${esc(ui.f.code ?? "")}">
          <button class="btn" type="submit" name="act" value="join" ${ui.busy ? "disabled" : ""}>Beitreten</button>
        </div>
        <p class="fine">Der Code steht im Einladungslink. S… = Shithead, G… = Glaskugel, C… = Cambio, Z… = Zahlenkampf.</p>
      </form>
      ${statsView()}
    </section>
    <footer class="foot"><a href="/admin">Admin</a></footer>
  </main>`;
}

// ------------------------------------------------------------------ Offene Tische (live)
const PHASE_TXT = { swap: "tauscht", setup: "deckt auf", memorize: "merkt sich Karten", scoring: "zählt Punkte", over: "Partie vorbei" };
function roomsView() {
  const list = ui.rooms;
  if (!list.length) return "";
  const me = nameKey(ui.f.name ?? myName);
  return `<section class="live" aria-label="Offene Tische">
    <div class="livehead"><h2>Gerade am Tisch</h2><span class="pulse" aria-hidden="true"></span><p class="sub">Tippe einen Tisch an, um dich dazuzusetzen oder weiterzuspielen.</p></div>
    <ul class="rooms">${list.map((r) => roomRow(r, me)).join("")}</ul>
  </section>`;
}
function roomRow(r, me) {
  const g = GAMES[r.game];
  if (!g) return "";
  const max = Number(String(g.players).split("–")[1]) || 6;
  const lobby = r.phase === "lobby";
  const mine = !!me && r.players.some((p) => nameKey(p.name) === me);
  const full = lobby && r.players.length >= max;
  const state = lobby ? `wartet · ${r.players.length} von ${max} Plätzen` : `läuft${r.round ? ` · Runde ${r.round}` : ""}${PHASE_TXT[r.phase] ? ` · ${PHASE_TXT[r.phase]}` : ""}`;
  const label = mine ? "Weiterspielen" : lobby ? (full ? "Voll" : "Hinsetzen") : "Zuschauen";
  const who = r.players.slice(0, 6).map((p) => `<span class="rp ${p.on ? "on" : ""}" title="${esc(p.name)}${p.on ? " (online)" : ""}">${av(p.name)}</span>`).join("");
  return `<li><button class="room t-${r.game} ${lobby ? "open" : "running"} ${mine ? "mine" : ""}" data-room="${esc(r.code)}" data-game="${esc(r.game)}" ${full && !mine ? "disabled" : ""}>
    <span class="rart" aria-hidden="true">${art(r.game)}</span>
    <span class="rtxt"><b>${g.name}</b><span class="rstate">${esc(state)}</span><span class="rnames">${esc(r.players.map((p) => p.name).join(", "))}</span></span>
    <span class="rwho">${who}</span>
    <span class="rgo">${label}</span>
  </button></li>`;
}
let roomsT = null, roomsKey = "";
async function loadRooms() {
  clearTimeout(roomsT);
  try {
    const list = await fetch("/api/rooms", { cache: "no-store" }).then((x) => x.json());
    const key = JSON.stringify(list);
    if (Array.isArray(list) && key !== roomsKey) { roomsKey = key; ui.rooms = list; render(); }
  } catch {}
  if (!document.hidden) roomsT = setTimeout(loadRooms, 8000);
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) loadRooms(); });
// Tisch aus der Liste: mit Name + PIN direkt hinsetzen, sonst einfach hingehen (dort kann man sich anmelden)
async function openRoom(game, code) {
  const form = $app.querySelector('form[data-form="open"]');
  const r = form ? readAuthForm(form) : { error: true };
  if (r.error) { location.href = `${GAMES[game].path}?r=${code}`; return; }
  await login(r, game, code);
}

// ------------------------------------------------------------------ Eingaben
let lookupT;
async function refreshName(name) {
  const r = await lookupName(name);
  if (!r || nameKey(ui.f.name ?? myName) !== r.key) return;
  ui.info = r;
  ui.stats = null;
  if (r.exists) {
    try { ui.stats = await fetch(`/api/stats?name=${encodeURIComponent(name)}`).then((x) => x.json()); } catch {}
  }
  render();
}

$app.addEventListener("input", (e) => {
  const el = e.target;
  if (!el.name) return;
  if (el.classList.contains("pin")) el.value = el.value.replace(/\D/g, "").slice(0, 4);
  if (el.name === "code") el.value = el.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  ui.f[el.name] = el.value;
  if (el.name === "name") { ui.err = null; clearTimeout(lookupT); lookupT = setTimeout(() => refreshName(el.value), 350); }
});

$app.addEventListener("click", (e) => {
  const rm = e.target.closest("[data-room]");
  if (rm) { openRoom(rm.dataset.game, rm.dataset.room); return; }
  const t = e.target.closest("[data-game]");
  if (!t) return;
  ui.game = t.dataset.game;
  try { localStorage.setItem("kr_game", ui.game); } catch {}
  render();
});

$app.addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target;
  const r = readAuthForm(form);
  if (r.error) { ui.err = r.error; render(); return; }
  let game = ui.game, code;
  if (e.submitter?.value === "join") {
    code = String(new FormData(form).get("code") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code.length < 4) { ui.err = "Gib den Tischcode ein (steht im Einladungslink)."; render(); return; }
    game = gameFromCode(code) || game;
  } else code = newCode(game);
  await login(r, game, code);
});

// PIN hier schon prüfen – dann steht ein Fehler direkt unter dem Feld
async function login(r, game, code) {
  ui.busy = true; ui.err = null; render();
  let res;
  try {
    res = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: r.name, pin: r.pin }) }).then((x) => x.json());
  } catch { res = { ok: false, msg: "Keine Verbindung – versuche es gleich nochmal." }; }
  ui.busy = false;
  if (!res.ok) { ui.err = res.msg; ui.f.pin = ""; render(); return; }
  setSharedName(res.name);
  setPendingAuth(game, code, res.name, r.pin);
  location.href = `${GAMES[game].path}?r=${code}`;
}

if (!oldCode) {
  render();
  if (myName) refreshName(myName);
  loadRooms();
}

// ------------------------------------------------------------------ Winter-Special (24.–27. Dezember)
const HEART = "M50 88 C 20 66, 2 48, 2 28 C 2 12, 14 2, 28 2 C 38 2, 46 8, 50 16 C 54 8, 62 2, 72 2 C 86 2, 98 12, 98 28 C 98 48, 80 66, 50 88 Z";
const heartSVG = `<svg viewBox="-4 -4 108 100" aria-hidden="true">
  <defs><clipPath id="hc"><path d="${HEART}"/></clipPath>
    <radialGradient id="hg" cx=".3" cy=".25" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
  <g clip-path="url(#hc)">
    <rect x="0" y="0" width="50" height="30.7" fill="#c8102e"/><rect x="0" y="30.7" width="50" height="30.6" fill="#fff"/><rect x="0" y="61.3" width="50" height="31" fill="#c8102e"/>
    <rect x="50" y="0" width="50" height="30.7" fill="#000"/><rect x="50" y="30.7" width="50" height="30.6" fill="#dd0000"/><rect x="50" y="61.3" width="50" height="31" fill="#ffce00"/>
    <rect x="49" y="0" width="2" height="92" fill="#f4e7c6" opacity=".9"/>
    <rect x="0" y="0" width="100" height="92" fill="url(#hg)"/>
  </g>
  <path d="${HEART}" fill="none" stroke="#e9b949" stroke-width="3"/>
</svg>`;
const flag = (cls, label) => `<div class="flag ${cls}" role="img" aria-label="${label}"><span class="pole"></span><span class="cloth">${Array.from({ length: 12 }, (_, i) => `<i style="--i:${i}"></i>`).join("")}</span></div>`;
// Draht läuft im Zickzack durch die Fassungen (oben 8 px, unten 22 px)
const wire = () => { let d = "M0 4"; for (let i = 0; i < 20; i++) { const x = 25 + i * 50, y = i % 2 ? 22 : 8; d += ` Q${x - 25} ${i % 2 ? 26 : 18} ${x} ${y}`; } return d + " Q987 14 1000 4"; };
const bulbs = (n) => Array.from({ length: n }, (_, i) => `<i style="--i:${i}"></i>`).join("");
const snowmanSVG = `<svg viewBox="0 0 120 170" aria-hidden="true">
  <ellipse cx="60" cy="162" rx="44" ry="6" fill="rgba(0,0,0,.25)"/>
  <g class="sm-body">
    <path class="sm-armL" d="M38 76 L8 58 M18 64 L10 52 M18 64 L4 66" stroke="#5b3a1e" stroke-width="4" stroke-linecap="round" fill="none"/>
    <circle cx="60" cy="122" r="38" fill="#fff" stroke="#cfdcec" stroke-width="2"/>
    <circle cx="60" cy="76" r="27" fill="#fff" stroke="#cfdcec" stroke-width="2"/>
    <circle cx="60" cy="68" r="3.2" fill="#2a2326"/><circle cx="60" cy="80" r="3.2" fill="#2a2326"/><circle cx="60" cy="112" r="3.6" fill="#2a2326"/><circle cx="60" cy="126" r="3.6" fill="#2a2326"/>
    <path d="M38 55 Q60 64 82 55 L82 62 Q60 71 38 62 Z" fill="#c8102e"/><path d="M70 60 L78 84 L70 86 L64 62 Z" fill="#a50d26"/>
    <g class="sm-head"><circle cx="60" cy="36" r="20" fill="#fff" stroke="#cfdcec" stroke-width="2"/>
      <circle cx="53" cy="32" r="2.6" fill="#2a2326"/><circle cx="67" cy="32" r="2.6" fill="#2a2326"/>
      <path d="M59 37 L78 41 L59 41 Z" fill="#f08a24"/>
      <path class="sm-mouth" d="M51 45 Q60 51 69 45" stroke="#2a2326" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-dasharray="1 4.5"/>
      <g class="sm-hat"><path d="M40 22 Q58 -14 86 6 Q76 6 74 14 Z" fill="#c8102e"/><circle cx="87" cy="6" r="6" fill="#fff"/><rect x="38" y="17" width="44" height="9" rx="4.5" fill="#fff"/></g>
    </g>
    <g class="sm-armR"><path d="M82 76 L110 56 M100 63 L106 50 M100 63 L114 66" stroke="#5b3a1e" stroke-width="4" stroke-linecap="round" fill="none"/></g>
  </g>
</svg>`;
const hatSVG = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 44"><path d="M6 34 Q24 -8 52 8 Q44 9 42 18 Z" fill="#c8102e"/><circle cx="53" cy="8" r="6" fill="#fff"/><rect x="2" y="30" width="46" height="11" rx="5.5" fill="#fff"/></svg>`)}`;

function setupWinter() {
  document.body.classList.add("winter");
  document.documentElement.style.setProperty("--hat", `url("${hatSVG}")`);
  const fl = document.createElement("link"); fl.rel = "stylesheet";
  fl.href = "https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@1,9..144,700;1,9..144,900&display=swap";
  document.head.appendChild(fl);
  const back = startSnow({ density: 1.2, pile: true, z: -1 });
  startSnow({ density: 0.18, z: 6 });

  const box = document.createElement("section");
  box.className = "xmas";
  box.setAttribute("aria-label", "Weihnachtsgruß");
  box.innerHTML = `
    <div class="garland" aria-hidden="true"><svg viewBox="0 0 1000 40" preserveAspectRatio="none"><path d="${wire()}" stroke="#2f4a2a" stroke-width="3" fill="none" vector-effect="non-scaling-stroke"/></svg><div class="bulbs">${bulbs(20)}</div></div>
    <div class="xm-row">
      ${flag("at", "Flagge Österreich")}
      <button class="xm-heart" type="button" aria-label="Herz in den Farben von Österreich und Deutschland">${heartSVG}</button>
      ${flag("de", "Flagge Deutschland")}
    </div>
    <h2 class="xm-title">Frohe Weihnachten!</h2>
    <p class="xm-sub">Von Österreich bis Deutschland – schöne Feiertage, ihr Lieben.</p>
    <p class="xm-hint">Tipp aufs Herz, auf den Schneemann – oder wirf einen Schneeball in den Schnee.</p>`;
  document.body.insertBefore(box, $app);

  const man = document.createElement("div");
  man.className = "snowman";
  man.innerHTML = `<div class="sm-say" role="status" aria-live="polite"></div><button type="button" class="sm-btn" aria-label="Schneemann">${snowmanSVG}</button>`;
  document.body.appendChild(man);
  const say = man.querySelector(".sm-say");
  const name = () => (myName || "").trim();
  const LINES = [
    () => `Frohe Weihnachten${name() ? `, ${name()}` : ""}! ⛄`,
    () => "Servus und Moin – Österreich und Deutschland an einem Tisch!",
    () => "Wer beim Shithead den Stapel aufnehmen muss, kriegt von mir einen Schneeball.",
    () => "Noch eine Runde? Ich hab Zeit – ich schmelz erst im März.",
    () => "Pass auf … gleich fliegt was! ❄️",
    () => "Kekse? Ich nehm die mit Schokolade. Aber nicht weitersagen.",
  ];
  let li = 0, sayT;
  const speak = (t) => { say.textContent = t; say.classList.add("on"); clearTimeout(sayT); sayT = setTimeout(() => say.classList.remove("on"), 3800); };
  setTimeout(() => speak(LINES[0]()), 1600);
  const hand = () => { const r = man.querySelector(".sm-armR").getBoundingClientRect(); return { x: r.right - 6, y: r.top + 6 }; };
  man.querySelector(".sm-btn").addEventListener("click", () => {
    man.classList.remove("wave"); void man.offsetWidth; man.classList.add("wave");
    const line = LINES[li++ % LINES.length]();
    speak(line);
    sounds.jingle();
    if (/fliegt/.test(line)) setTimeout(() => { const x = innerWidth * (0.2 + Math.random() * 0.5), y = innerHeight * (0.25 + Math.random() * 0.3); throwBall(x, y, { from: hand(), onHit: () => back.burst(x, y) }); }, 600);
  });

  let beats = 0;
  box.querySelector(".xm-heart").addEventListener("click", (e) => {
    const h = e.currentTarget;
    h.classList.remove("beat"); void h.offsetWidth; h.classList.add("beat");
    const r = h.getBoundingClientRect();
    heartlets(r.left + r.width / 2, r.top + r.height / 2, 14);
    sounds.chime();
    if (++beats % 5 === 0) speak("Österreich ❤️ Deutschland – passt einfach zusammen.");
  });

  // Tipp irgendwo in den Hintergrund: der Schneemann wirft dorthin
  document.addEventListener("click", (e) => {
    if (e.target.closest("button, a, input, label, select, textarea, form, .tile, .gcard, .boards, .flag, .xm-title")) return;
    const x = e.clientX, y = e.clientY;
    man.classList.remove("throw"); void man.offsetWidth; man.classList.add("throw");
    throwBall(x, y, { from: hand(), size: 70, onHit: () => back.burst(x, y) });
  });
}
if (winterOn()) setupWinter();
