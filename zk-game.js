// Reine Spiellogik für Zahlenkampf – kein Netzwerk, dadurch lokal testbar.
//
// Ablauf einer Partie: mehrere Runden, bis jemand insgesamt 100 oder mehr Punkte hat. Wenigste Punkte gewinnt.
// Runde: 12 verdeckte Karten (3 Reihen × 4 Spalten), zwei davon selbst aufdecken. Reihum ziehen, tauschen, aufdecken.
// Drei gleiche offene Karten in einer Spalte verschwinden. Wer alles offen hat, beendet die Runde – danach ist
// jeder andere noch genau einmal dran.
import { RULES, NATS, deckValues, fmtV } from "./zk-cards.js";
import { nameKey } from "./account.js";

export { NATS };
export class GameError extends Error {}
const fail = (msg) => { throw new GameError(msg); };
const now = () => Date.now();
const VOTE_PHASES = ["lobby", "scoring", "over"];
const SLOTS = RULES.ROWS * RULES.COLS;

function rnd(n) {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] % n;
}
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function createRoom(code) {
  return {
    code, phase: "lobby", hostId: null, players: [], deck: [], discard: [], nextId: 1,
    game: 1, round: 0, current: 0, turn: null, ender: null, finalTodo: [], prevEnder: null,
    last: null, lastN: 0, result: null, log: [], logN: 0, lastActivity: now(),
  };
}

function log(s, text, kind = "info") {
  s.log.push({ n: ++s.logN, text, kind });
  if (s.log.length > 80) s.log.splice(0, s.log.length - 80);
}
const P = (s, id) => s.players.find((p) => p.id === id);
const active = (s) => s.players.filter((p) => !p.gone);
const cur = (s) => s.players[s.current];
const mark = (s, kind, by, extra = {}) => { s.last = { n: ++s.lastN, kind, by, ...extra }; };
const colOf = (i) => i % RULES.COLS;
const allOpen = (p) => p.grid.length > 0 && p.grid.every((sl) => !sl || sl.up);
const openSum = (p) => p.grid.reduce((a, sl) => a + (sl && sl.up ? sl.c.v : 0), 0);
const blank = () => ({ grid: [], scores: [], total: 0, gone: false, nat: null, flips: 0 });

function takeFromDeck(s) {
  if (!s.deck.length) {
    const top = s.discard.pop();
    s.deck = shuffle(s.discard);
    s.discard = top ? [top] : [];
    if (s.deck.length) log(s, "Der Ablagestapel wird neu gemischt.");
  }
  return s.deck.shift() ?? null;
}

// ---------------------------------------------------------------- Lobby

export function addPlayer(s, pid, name) {
  name = String(name || "").trim().slice(0, 16) || "Spieler";
  const ex = P(s, pid);
  if (ex) {
    if (nameKey(ex.name) !== nameKey(name)) {
      if (s.phase !== "lobby") fail("Während des Spiels kannst du den Namen nicht wechseln.");
      if (s.players.some((p) => p !== ex && nameKey(p.name) === nameKey(name))) fail(`${name} sitzt schon am Tisch.`);
    }
    ex.name = name;
    return true;
  }
  // Mitten in einer Partie kommt niemand dazu (die Punkte wären ungleich) – nach Spielende schon
  if (s.phase !== "lobby" && s.phase !== "over") return false;
  if (s.players.some((p) => nameKey(p.name) === nameKey(name))) fail(`${name} sitzt schon am Tisch.`);
  if (s.players.length >= RULES.MAX_PLAYERS) fail(`Der Tisch ist voll (max. ${RULES.MAX_PLAYERS}).`);
  s.players.push({ id: pid, name, ...blank() });
  if (!s.hostId) s.hostId = pid;
  log(s, `${name} setzt sich an den Tisch.`);
  return true;
}

export function leave(s, pid) {
  if (s.phase !== "lobby" && s.phase !== "over") fail("Während der Partie kannst du nicht aufstehen.");
  const i = s.players.findIndex((p) => p.id === pid);
  if (i < 0) return;
  const [p] = s.players.splice(i, 1);
  log(s, `${p.name} ist gegangen.`);
  if (s.hostId === pid) s.hostId = s.players[0]?.id ?? null;
}

export function kick(s, by, target) {
  if (by !== s.hostId) fail("Nur der Gastgeber kann Spieler entfernen.");
  if (target === by) fail("Du kannst dich nicht selbst entfernen.");
  const t = P(s, target);
  if (!t) return;
  if (s.phase === "lobby" || s.phase === "over") { s.players = s.players.filter((p) => p.id !== target); log(s, `${t.name} wurde entfernt.`); return; }
  if (t.gone) return;
  t.gone = true;
  log(s, `${t.name} wurde vom Gastgeber aus der Partie genommen.`);
  s.finalTodo = s.finalTodo.filter((id) => id !== target);
  if (active(s).length < 2) { if (s.phase === "setup" || s.phase === "playing") endRound(s); return; }
  if (s.phase === "setup") { maybeStart(s); return; }
  if (s.phase !== "playing") return;
  if (cur(s)?.id === target) {
    if (s.turn?.drawn) s.discard.push(s.turn.drawn);
    s.turn = null;
    if (s.ender && !s.finalTodo.length) return endRound(s);
    advance(s);
  } else if (s.ender && !s.finalTodo.length) endRound(s);
}

// Neue Runde (aus der Lobby oder nach einer Runde). Nach Spielende beginnt damit eine neue Partie.
export function startRound(s, by) {
  if (by !== s.hostId) fail("Nur der Gastgeber kann starten.");
  if (s.phase === "setup" || s.phase === "playing") fail("Die Runde läuft schon.");
  if (s.phase === "over" || s.phase === "lobby") {
    if (s.phase === "over") s.game++;
    s.round = 0; s.prevEnder = null;
    for (const p of s.players) { p.total = 0; p.scores = []; p.gone = false; }
  }
  const ps = active(s);
  if (ps.length < RULES.MIN_PLAYERS) fail(`Mindestens ${RULES.MIN_PLAYERS} Spieler nötig.`);
  s.deck = shuffle(deckValues()).map((v) => ({ id: s.nextId++, v }));
  for (const p of s.players) {
    p.nat = null; p.flips = 0;
    p.grid = p.gone ? [] : s.deck.splice(0, SLOTS).map((c) => ({ c, up: false }));
  }
  s.discard = [s.deck.shift()];
  s.round++;
  s.phase = "setup";
  s.turn = null; s.ender = null; s.finalTodo = []; s.result = null;
  mark(s, "deal", null);
  log(s, `Runde ${s.round}: Wähl dein Land und deck zwei Karten auf!`, "big");
}

export function backToLobby(s, by) {
  if (by !== s.hostId) fail("Nur der Gastgeber kann das.");
  s.phase = "lobby"; s.round = 0; s.prevEnder = null;
  s.turn = null; s.ender = null; s.finalTodo = []; s.result = null;
  s.deck = []; s.discard = [];
  for (const p of s.players) Object.assign(p, blank());
  log(s, "Zurück in der Lobby – Punkte zurückgesetzt.");
}

export function setNat(s, pid, nat) {
  const p = P(s, pid);
  if (!p || p.gone) fail("Du spielst diese Runde nicht mit.");
  if (s.phase !== "setup") fail("Das Land wählst du vor jeder Runde.");
  if (!NATS.includes(nat)) fail("Unbekanntes Land.");
  p.nat = nat;
  maybeStart(s);
}

// ---------------------------------------------------------------- Konten & Statistik (Kacki Royal)
export const findByName = (s, name) => s.players.find((p) => nameKey(p.name) === nameKey(name));
export const groupNames = (s) => s.players.filter((p) => !p.gone).map((p) => p.name);

export function voteReset(s, pid, on) {
  const p = P(s, pid);
  if (!p || p.gone) fail("Nur wer am Tisch sitzt, kann abstimmen.");
  if (!VOTE_PHASES.includes(s.phase)) fail("Abstimmen geht nur zwischen den Runden.");
  const votes = new Set(s.resetVotes ?? []);
  if (on) votes.add(pid); else votes.delete(pid);
  const voters = s.players.filter((x) => !x.gone);
  s.resetVotes = [...votes].filter((id) => voters.some((x) => x.id === id));
  if (on && voters.length >= 1 && voters.every((x) => votes.has(x.id)) && groupNames(s).length >= 2) {
    s.resetVotes = [];
    s.pendingReset = groupNames(s);
    log(s, "🧽 Alle waren dafür – die Bilanz dieser Besetzung startet wieder bei 0.", "big");
    return true;
  }
  log(s, on ? `${p.name} will die Bilanz zurücksetzen (${s.resetVotes.length}/${voters.length}).` : `${p.name} will die Bilanz doch behalten.`);
  return false;
}

// ---------------------------------------------------------------- Aufdecken zu Beginn

function slotOf(p, idx) {
  if (!Number.isInteger(idx) || idx < 0 || idx >= SLOTS) fail("Diese Stelle gibt es nicht.");
  const sl = p.grid[idx];
  if (!sl) fail("Diese Spalte ist schon abgeräumt.");
  return sl;
}

export function flip(s, pid, idx) {
  const p = P(s, pid);
  if (!p || p.gone) fail("Du spielst diese Runde nicht mit.");
  if (s.phase === "setup") {
    if (p.flips >= 2) fail("Du hast schon zwei Karten aufgedeckt.");
    const sl = slotOf(p, idx);
    if (sl.up) fail("Die ist schon offen.");
    sl.up = true; p.flips++;
    mark(s, "flip", pid, { idx, v: sl.c.v });
    maybeStart(s);
    return;
  }
  assertTurn(s, pid, "flip");
  const sl = slotOf(p, idx);
  if (sl.up) fail("Tippe eine verdeckte Karte an.");
  sl.up = true;
  mark(s, "flip", pid, { idx, v: sl.c.v });
  log(s, `${p.name} deckt eine ${fmtV(sl.c.v)} auf.`, "play");
  afterAction(s, p);
}

// Alle haben ein Land und zwei Karten offen → los geht's
function maybeStart(s) {
  if (s.phase !== "setup") return;
  const ps = active(s);
  if (!ps.every((p) => p.nat && p.flips >= 2)) return;
  let who = s.prevEnder && ps.some((p) => p.id === s.prevEnder) ? P(s, s.prevEnder) : null;
  if (who) log(s, `${who.name} hat die letzte Runde beendet und fängt an.`, "big");
  else {
    const best = Math.max(...ps.map(openSum));
    who = ps.find((p) => openSum(p) === best);
    log(s, `${who.name} hat mit ${fmtV(best)} die höchste Summe und fängt an.`, "big");
  }
  s.phase = "playing";
  s.current = s.players.indexOf(who);
  startTurn(s);
}

// ---------------------------------------------------------------- Zugablauf

function startTurn(s) { s.turn = { pid: cur(s).id, stage: "start", drawn: null, from: null }; }

function nextIndex(s, from) {
  const n = s.players.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    const p = s.players[i];
    if (p.gone) continue;
    if (s.ender && !s.finalTodo.includes(p.id)) continue; // nach dem Rundenende ist jeder nur noch einmal dran
    return i;
  }
  return from;
}
function advance(s) { s.current = nextIndex(s, s.current); startTurn(s); }

function assertTurn(s, pid, stage) {
  if (s.phase !== "playing") fail("Gerade läuft keine Runde.");
  if (!s.turn || s.turn.pid !== pid) fail("Du bist nicht dran.");
  if (stage && s.turn.stage !== stage) fail({ start: "Du hast schon gezogen.", drawn: "Zieh zuerst eine Karte.", flip: "Das geht gerade nicht." }[stage]);
}

export function drawDeck(s, pid) {
  assertTurn(s, pid, "start");
  const card = takeFromDeck(s);
  if (!card) fail("Der Stapel ist leer.");
  Object.assign(s.turn, { stage: "drawn", drawn: card, from: "deck" });
  mark(s, "draw", pid, { v: card.v, id: card.id });
  log(s, `${P(s, pid).name} zieht eine ${fmtV(card.v)}.`);
}

export function takeDiscard(s, pid) {
  assertTurn(s, pid, "start");
  if (!s.discard.length) fail("Der Ablagestapel ist leer.");
  const card = s.discard.pop();
  Object.assign(s.turn, { stage: "drawn", drawn: card, from: "discard" });
  mark(s, "take", pid, { v: card.v, id: card.id });
  log(s, `${P(s, pid).name} nimmt die ${fmtV(card.v)} von der Ablage.`);
}

// Ablagekarte wieder zurücklegen (Versehen) – man muss dann trotzdem noch ziehen
export function cancelTake(s, pid) {
  assertTurn(s, pid, "drawn");
  if (s.turn.from !== "discard") fail("Eine gezogene Karte kannst du nur tauschen oder ablegen.");
  s.discard.push(s.turn.drawn);
  mark(s, "untake", pid, { id: s.turn.drawn.id });
  Object.assign(s.turn, { stage: "start", drawn: null, from: null });
}

export function swap(s, pid, idx) {
  assertTurn(s, pid, "drawn");
  const p = P(s, pid);
  const sl = slotOf(p, idx);
  const old = sl.c, wasUp = sl.up, card = s.turn.drawn;
  p.grid[idx] = { c: card, up: true };
  s.discard.push(old);
  s.turn.drawn = null;
  mark(s, "swap", pid, { idx, id: card.id, v: card.v, old: old.id, oldV: old.v, wasUp, from: s.turn.from });
  log(s, `${p.name} legt die ${fmtV(card.v)} hin und wirft ${wasUp ? "die" : "eine verdeckte"} ${fmtV(old.v)} ab.`, "play");
  afterAction(s, p);
}

export function discardDrawn(s, pid) {
  assertTurn(s, pid, "drawn");
  if (s.turn.from !== "deck") fail("Die Karte von der Ablage musst du gegen eine eigene tauschen.");
  const card = s.turn.drawn;
  s.discard.push(card);
  s.turn.drawn = null;
  mark(s, "discard", pid, { id: card.id, v: card.v });
  const p = P(s, pid);
  log(s, `${p.name} wirft die ${fmtV(card.v)} ab.`, "play");
  if (p.grid.some((sl) => sl && !sl.up)) s.turn.stage = "flip";
  else afterAction(s, p);
}

// Drei gleiche offene Karten in einer Spalte → Spalte weg (Karten auf die Ablage)
function clearColumns(s, p) {
  const out = [];
  for (let c = 0; c < RULES.COLS; c++) {
    const idx = [c, c + RULES.COLS, c + 2 * RULES.COLS];
    const sl = idx.map((i) => p.grid[i]);
    if (sl.every((x) => x && x.up) && sl.every((x) => x.c.v === sl[0].c.v)) {
      for (const i of idx) { s.discard.push(p.grid[i].c); p.grid[i] = null; }
      out.push({ col: c, v: sl[0].c.v, ids: sl.map((x) => x.c.id) });
    }
  }
  return out;
}

function afterAction(s, p) {
  const cols = clearColumns(s, p);
  if (cols.length && s.last) s.last.cols = cols;
  for (const c of cols) log(s, `⚔️ ${p.name} räumt eine Spalte ab (3× ${fmtV(c.v)})!`, "good");
  if (!s.ender && allOpen(p)) {
    const n = s.players.length;
    s.finalTodo = [];
    for (let k = 1; k < n; k++) { const q = s.players[(s.current + k) % n]; if (!q.gone) s.finalTodo.push(q.id); }
    s.ender = p.id;
    log(s, `📣 ${p.name} hat alle Karten offen – jeder andere ist noch genau einmal dran!`, "big");
  }
  endTurn(s);
}

function endTurn(s) {
  const pid = s.turn?.pid;
  s.turn = null;
  if (s.ender) {
    s.finalTodo = s.finalTodo.filter((id) => id !== pid);
    if (!s.finalTodo.length) return endRound(s);
  }
  advance(s);
}

// ---------------------------------------------------------------- Rundenende

function endRound(s) {
  s.turn = null;
  const ps = active(s);
  const revealed = {};
  for (const p of ps) {
    revealed[p.id] = [];
    p.grid.forEach((sl, i) => { if (sl && !sl.up) { sl.up = true; revealed[p.id].push(i); } });
  }
  const rows = ps.map((p) => {
    const cols = clearColumns(s, p); // auch beim Aufdecken am Ende fallen volle Spalten weg
    const raw = openSum(p);
    return { pid: p.id, raw, score: raw, doubled: false, cols, revealed: revealed[p.id] };
  });
  // Wer die Runde beendet hat, muss allein vorne liegen – sonst zählen seine Punkte doppelt (nur wenn sie positiv sind)
  const er = rows.find((r) => r.pid === s.ender);
  if (er && er.raw > 0 && rows.some((r) => r !== er && r.raw <= er.raw)) { er.score = er.raw * 2; er.doubled = true; }
  for (const r of rows) { const p = P(s, r.pid); p.scores.push(r.score); p.total += r.score; }
  for (const p of s.players) if (p.gone && p.scores.length < s.round) p.scores.push(null);
  const best = Math.min(...rows.map((r) => r.score));
  s.result = { round: s.round, rows, ender: s.ender, winners: rows.filter((r) => r.score === best).map((r) => r.pid), over: false };
  s.prevEnder = s.ender;
  s.ender = null; s.finalTodo = [];
  mark(s, "reveal", null, { revealed });
  const names = s.result.winners.map((id) => P(s, id).name).join(" & ");
  log(s, `🏁 Runde ${s.round}: ${names} mit ${fmtV(best)} Punkten am besten.${er?.doubled ? ` ${P(s, er.pid).name} muss doppelt zählen!` : ""}`, "win");
  const hit = ps.filter((p) => p.total >= RULES.END_AT);
  if (hit.length && ps.length >= 1) {
    const low = Math.min(...ps.map((p) => p.total));
    s.result.over = true;
    s.result.gameWinners = ps.filter((p) => p.total === low).map((p) => p.id);
    s.phase = "over";
    // für die Bilanz dieser Besetzung (Kacki Royal): Gesamtpunkte der Partie
    if (ps.length >= 2) s.pendingRecord = { names: ps.map((p) => p.name), scores: Object.fromEntries(ps.map((p) => [p.name, p.total])) };
    log(s, `🏆 ${s.result.gameWinners.map((id) => P(s, id).name).join(" & ")} gewinnt die Partie mit ${fmtV(low)} Punkten!`, "win");
  } else s.phase = "scoring";
}

// ---------------------------------------------------------------- Timer (keine)

export function nextDeadline() { return null; }
export function tick() { return false; }

// ---------------------------------------------------------------- Ansicht pro Spieler

export function viewFor(s, pid, online = new Set()) {
  const open = s.phase === "scoring" || s.phase === "over";
  const players = s.players.map((p) => ({
    id: p.id, name: p.name, total: p.total, scores: p.scores, gone: p.gone, online: online.has(p.id),
    nat: p.nat ?? null, flips: p.flips,
    ready: s.phase === "setup" ? !!p.nat && p.flips >= 2 : undefined,
    grid: p.grid.map((sl) => (sl ? (sl.up || open ? { id: sl.c.id, v: sl.c.v } : { id: sl.c.id }) : null)),
    shown: openSum(p),
  }));
  const t = s.turn;
  return {
    code: s.code, phase: s.phase, hostId: s.hostId, you: pid, game: s.game, round: s.round,
    players,
    current: s.phase === "playing" ? cur(s)?.id ?? null : null,
    turn: t ? { pid: t.pid, stage: t.stage, from: t.from, drawn: t.drawn } : null,
    ender: s.ender, finalTodo: s.finalTodo,
    deckCount: s.deck.length,
    discard: s.discard.slice(-4),
    discardCount: s.discard.length,
    last: s.last,
    result: s.result,
    endAt: RULES.END_AT,
    group: s.group ?? null,
    votes: s.resetVotes ?? [],
    log: s.log.slice(-30),
    now: now(),
  };
}
