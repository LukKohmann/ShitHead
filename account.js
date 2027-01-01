// Kacki Royal – gemeinsame Konten für alle Spiele (wird von Server UND Browser benutzt)

// ---------------------------------------------------------------- Spiele
export const SITE_NAME = "Kacki Royal";
export const GAMES = {
  shithead: { name: "Shithead", letter: "S", path: "/shithead", players: "2–6" },
  glaskugel: { name: "Glaskugel", letter: "G", path: "/glaskugel", players: "2–6" },
  cambio: { name: "Cambio", letter: "C", path: "/cambio", players: "2–4" },
  zahlenkampf: { name: "Zahlenkampf", letter: "Z", path: "/zahlenkampf", players: "2–6" },
};
// Der erste Buchstabe des Tischcodes verrät das Spiel (S…, G…, C…, Z…)
export const gameFromCode = (code) => Object.keys(GAMES).find((g) => GAMES[g].letter === String(code || "")[0]) ?? null;
export function newCode(game) {
  const al = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return GAMES[game].letter + [...crypto.getRandomValues(new Uint8Array(4))].map((x) => al[x % al.length]).join("");
}

// ---------------------------------------------------------------- Benutzernamen
// Ein Name ist ein Konto (Groß-/Kleinschreibung egal) – geschützt mit einer 4-stelligen PIN.
export const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{1,15}$/u;
export const PIN_RE = /^\d{4}$/;
export const cleanName = (n) => String(n ?? "").replace(/\s+/g, " ").trim().slice(0, 16);
export const nameKey = (n) => cleanName(n).toLocaleLowerCase("de");
export const validName = (n) => NAME_RE.test(cleanName(n));
// Eine Konstellation = genau diese Spieler (Reihenfolge egal)
export const groupKey = (names) => [...new Set(names.map(nameKey))].sort().join("|");

// ---------------------------------------------------------------- Profilbilder
export const PHOTOS = { raffi: "/avatar-raffi.jpg", lauren: "/avatar-lauren.jpg", demi: "/avatar-demi.jpg", lukas: "/avatar-lukas.jpg" };
export const photoFor = (name) => PHOTOS[nameKey(name)] ?? null;

// ---------------------------------------------------------------- nur im Browser
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};
// Ein Name für alle Spiele (übernimmt den alten Namen aus Shithead/Glaskugel/Cambio)
export function sharedName() {
  return ls.get("kr_name") || ls.get("sh_name") || ls.get("gk_name") || ls.get("cb_name") || "";
}
export function setSharedName(n) { ls.set("kr_name", n); }

// Name + PIN von der Startseite an die Spielseite übergeben (nur einmal lesbar, nach 2 Minuten ungültig)
export function setPendingAuth(game, code, name, pin) {
  try { sessionStorage.setItem("kr_auth", JSON.stringify({ game, code, name, pin, t: Date.now() })); } catch {}
}
export function takePendingAuth(game, code) {
  try {
    const raw = sessionStorage.getItem("kr_auth");
    sessionStorage.removeItem("kr_auth");
    const a = JSON.parse(raw || "null");
    if (a && a.game === game && a.code === code && Date.now() - a.t < 120000) return { name: a.name, pin: a.pin };
  } catch {}
  return null;
}

export async function lookupName(name) {
  const key = nameKey(name);
  if (!validName(name)) return { key, valid: false, exists: false };
  try {
    const r = await fetch(`/api/user?name=${encodeURIComponent(cleanName(name))}`).then((x) => x.json());
    return { ...r, key };
  } catch { return null; }
}

const escA = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Name + PIN-Felder. Neuer Name → PIN wählen (2×), bekannter Name → PIN eingeben.
// f = gemerkte Eingaben, info = Ergebnis von lookupName, err = Fehlermeldung
export function authFieldsHTML({ f = {}, fallbackName = "", info = null, err = null }) {
  const typed = f.name ?? fallbackName;
  const known = info && info.key === nameKey(typed) ? info : null;
  const isNew = !!known && known.valid && !known.exists;
  let hint = "Dein Name ist dein Konto – geschützt mit einer 4-stelligen PIN.";
  if (known) hint = !known.valid ? "2–16 Zeichen, Buchstaben oder Zahlen." : known.exists ? `Willkommen zurück, ${known.name}! Gib deine PIN ein.` : "Neuer Name – wähl eine 4-stellige PIN und merk sie dir.";
  const pinInput = (n, label) => `<label class="field">${label}<input class="text pin" name="${n}" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" placeholder="••••" value="${escA(f[n] ?? "")}" required></label>`;
  return `<label class="field">Dein Name
      <input class="text" name="name" maxlength="16" autocomplete="nickname" autocapitalize="words" value="${escA(typed)}" placeholder="z. B. Lukas" required>
    </label>
    <div class="pinrow">${pinInput("pin", isNew ? "Neue PIN" : "PIN")}${isNew ? pinInput("pin2", "PIN wiederholen") : ""}</div>
    <p class="authhint ${err ? "err" : ""}" aria-live="polite">${escA(err || hint)}</p>`;
}
// Prüft die Felder; gibt { name, pin } oder { error } zurück
export function readAuthForm(form) {
  const data = new FormData(form);
  const name = cleanName(data.get("name"));
  const pin = String(data.get("pin") || "").trim();
  if (!validName(name)) return { error: "Name: 2–16 Zeichen, mit Buchstabe oder Zahl am Anfang." };
  if (!PIN_RE.test(pin)) return { error: "Die PIN hat genau 4 Ziffern." };
  if (data.has("pin2") && String(data.get("pin2")).trim() !== pin) return { error: "Die beiden PINs sind nicht gleich." };
  return { name, pin };
}

// ---------------------------------------------------------------- Bilanz pro Besetzung (Glaskugel & Cambio)
const STAT_TXT = {
  glaskugel: { one: "Partie", many: "Partien", best: "Rekord", rule: "Gezählt wird jede fertig gespielte Partie. Sieg = meiste Punkte." },
  cambio: { one: "Runde", many: "Runden", best: "Beste", rule: "Gezählt wird jede Runde. Sieg = wenigste Punkte." },
  zahlenkampf: { one: "Partie", many: "Partien", best: "Beste", rule: "Gezählt wird jede fertige Partie (bis jemand 100 Punkte hat). Sieg = wenigste Punkte." },
};
export function fmtDate(t) {
  if (!t) return "";
  const d = new Date(t);
  return d.toLocaleDateString("de-DE", { day: "numeric", month: "short", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
}
const pl = (n, a, b) => `${n} ${n === 1 ? a : b}`;
function statRows(game, g, names) {
  const high = game === "glaskugel";
  return names.map((n) => {
    const k = nameKey(n);
    const avg = g.played ? (g.points[k] || 0) / g.played : 0;
    return { n, k, wins: g.wins[k] || 0, avg, best: g.best[k] };
  }).sort((a, b) => b.wins - a.wins || (high ? b.avg - a.avg : a.avg - b.avg) || a.n.localeCompare(b.n, "de"));
}
const fmtAvg = (v) => (Math.round(v * 10) / 10).toLocaleString("de-DE");

// seated = [{ id, name }] der Leute am Tisch, votes = Spieler-IDs, die zurücksetzen wollen
export function statsPanelHTML({ game, group: g, seated, pid, votes = [], canVote, avatar }) {
  const T = STAT_TXT[game];
  if (!g) return `<div class="stats"><h3>🏆 Bilanz</h3><p class="khint">Sobald mindestens zwei am Tisch sitzen, siehst du hier, wie es in genau dieser Besetzung bisher lief.</p></div>`;
  const fresh = !g.played;
  const byName = Object.fromEntries(seated.map((p) => [nameKey(p.name), p]));
  const rows = statRows(game, g, seated.map((p) => p.name));
  const vs = new Set(votes);
  const iVoted = vs.has(pid);
  const inRoom = seated.some((p) => p.id === pid);
  const vote = !fresh && inRoom && canVote ? `<div class="kvote">
      <button class="btn mini ${iVoted ? "on" : ""}" data-act="vote" data-on="${iVoted ? 0 : 1}">${iVoted ? "Stimme zurücknehmen" : "Für Neustart stimmen"}</button>
      <span class="khint">${vs.size ? `${vs.size} von ${seated.length} wollen die Bilanz auf 0 setzen: ${escA(seated.filter((p) => vs.has(p.id)).map((p) => (p.id === pid ? "du" : p.name)).join(", "))}` : "Auf 0 gesetzt wird nur, wenn alle am Tisch zustimmen."}</span>
    </div>` : "";
  const sub = fresh ? (g.resets ? `Auf 0 gesetzt am ${fmtDate(g.since)}` : "Neue Besetzung") : `${pl(g.played, T.one, T.many)} seit ${fmtDate(g.since)}`;
  const body = fresh
    ? `<p class="khint">${g.resets ? "Alle haben zugestimmt – ihr fangt wieder bei 0 an." : "In genau dieser Besetzung habt ihr hier noch nicht gespielt."} ${T.rule}</p>`
    : `<table class="stab"><thead><tr><th></th><th class="num">Siege</th><th class="num">Ø Punkte</th><th class="num">${T.best}</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td><span class="pwho">${avatar(byName[r.k]?.id ?? r.k, r.n)}<span class="nm">${escA(r.n)}</span></span></td><td class="num w">${r.wins}</td><td class="num">${fmtAvg(r.avg)}</td><td class="num">${r.best ?? "–"}</td></tr>`).join("")}
      </tbody></table>`;
  return `<div class="stats"><div class="khead"><h3>🏆 Bilanz</h3><span class="ksub">${sub}</span></div>${body}${vote}</div>`;
}

// Alle Besetzungen eines Spielers (Bestenliste)
export function boardsHTML({ game, groups, currentKey }) {
  const T = STAT_TXT[game];
  if (!groups.length) return `<p class="hint">Mit dir wurde hier noch nichts zu Ende gespielt.</p>`;
  return groups.map((g) => {
    const rows = statRows(game, g, g.members);
    return `<div class="board ${g.key === currentKey ? "now" : ""}">
      <div class="bhead"><b>${escA(g.members.join(", "))}</b><span>${pl(g.played, T.one, T.many)}${g.since ? ` seit ${fmtDate(g.since)}` : ""}</span></div>
      <table class="stab"><thead><tr><th></th><th class="num">Siege</th><th class="num">Ø Punkte</th><th class="num">${T.best}</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td><span class="nm">${escA(r.n)}</span></td><td class="num w">${r.wins}</td><td class="num">${fmtAvg(r.avg)}</td><td class="num">${r.best ?? "–"}</td></tr>`).join("")}
      </tbody></table>
      ${g.key === currentKey ? `<span class="nowtag">sitzt gerade am Tisch</span>` : ""}
    </div>`;
  }).join("");
}
