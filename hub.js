// Kacki Royal – Startseite: Spiel wählen, anmelden, Tisch eröffnen oder beitreten
import { GAMES, gameFromCode, newCode, sharedName, setSharedName, setPendingAuth, lookupName, authFieldsHTML, readAuthForm, nameKey, photoFor, fmtDate } from "./account.js";

const $app = document.getElementById("app");
const $toasts = document.getElementById("toasts");
const params = new URLSearchParams(location.search);

// Alte Einladungslinks (/?r=CODE) zum richtigen Spiel weiterleiten
const oldCode = (params.get("r") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
if (oldCode) location.replace(`${GAMES[gameFromCode(oldCode) || "shithead"].path}?r=${oldCode}`);

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ui = {
  game: GAMES[params.get("spiel")] ? params.get("spiel") : (() => { try { return localStorage.getItem("kr_game"); } catch { return null; } })() || "shithead",
  f: {}, info: null, err: null, busy: false, stats: null,
};
let myName = sharedName();

const BLURB = {
  shithead: "Werd deine Karten los – wer zuletzt noch welche hat, ist der Shithead und kassiert ein Kaki.",
  glaskugel: "Sag voraus, wie viele Stiche du holst. Mit Drache, Fee, Bombe & Co. – oder ganz klassisch.",
  cambio: "Merk dir deine Karten, tausch clever und ruf „Cambio!“ – wenigste Punkte gewinnen.",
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
  return `<span class="grid4"><i></i><i></i><i></i><i></i></span>`;
}

function statsView() {
  const st = ui.stats;
  if (!st || !st.exists) return `<section class="boards hint"><h2>🏆 Bestenlisten</h2><p class="sub">Gib deinen Namen ein – dann siehst du hier, wie es in jeder Besetzung bisher lief: Kakis in Shithead, Siege in Glaskugel und Cambio.</p></section>`;
  const g = ui.game;
  const list = st[g] || [];
  const groups = list.slice(0, 4).map((grp) => {
    if (g === "shithead") {
      const rows = grp.members.map((n) => ({ n, v: grp.kakis[nameKey(n)] || 0, x: grp.places?.[nameKey(n)]?.[1] || 0 })).sort((a, b) => b.v - a.v || a.x - b.x);
      return groupCard(grp.members, `${grp.rounds} ${grp.rounds === 1 ? "Runde" : "Runden"}`, rows, "💩", true, true);
    }
    const rows = grp.members.map((n) => ({ n, v: grp.wins[nameKey(n)] || 0 })).sort((a, b) => b.v - a.v);
    const unit = g === "glaskugel" ? (grp.played === 1 ? "Partie" : "Partien") : (grp.played === 1 ? "Runde" : "Runden");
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
        <p class="fine">Der Code steht im Einladungslink. S… = Shithead, G… = Glaskugel, C… = Cambio.</p>
      </form>
      ${statsView()}
    </section>
    <footer class="foot"><a href="/admin">Admin</a></footer>
  </main>`;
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
  // PIN hier schon prüfen – dann steht ein Fehler direkt unter dem Feld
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
});

if (!oldCode) {
  render();
  if (myName) refreshName(myName);
}
