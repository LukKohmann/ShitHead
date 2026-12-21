// Reine Spiellogik für Cambio – kein Netzwerk, dadurch lokal testbar.
import { RULES, SUITS, RANKS, POWERS, cardValue, cardName } from "./cb-cards.js";
import { nameKey } from "./account.js";
const VOTE_PHASES = ["lobby", "scoring"];

export class GameError extends Error {}
const fail = (msg) => { throw new GameError(msg); };
const now = () => Date.now();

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
    code, phase: "lobby", hostId: null, players: [], settings: { cards: 4 },
    deck: [], discard: [], nextId: 1, round: 0, current: 0,
    turn: null, power: null, snap: null, cambio: null, flash: null, last: null, lastN: 0,
    memorizeUntil: null, result: null, log: [], logN: 0, lastActivity: now(),
  };
}

function log(s, text, kind = "info", to = null) {
  s.log.push({ n: ++s.logN, text, kind, ...(to ? { to } : {}) });
  if (s.log.length > 80) s.log.splice(0, s.log.length - 80);
}

const P = (s, id) => s.players.find((p) => p.id === id);
const active = (s) => s.players.filter((p) => !p.gone);
const cur = (s) => s.players[s.current];

// Slot-Schlüssel: "zeile-spalte". Zeile 1 = untere Reihe (nah am Spieler), Zeile 0 = obere.
function parseKey(key) {
  const m = /^([01])-(\d{1,2})$/.exec(String(key));
  if (!m) fail("Ungültige Karte.");
  return [Number(m[1]), Number(m[2])];
}
function slotGet(p, key) {
  const [r, c] = parseKey(key);
  return p.rows[r]?.[c] ?? null;
}
function slotSet(p, key, card) {
  const [r, c] = parseKey(key);
  if (!p.rows[r] || c >= p.rows[r].length) fail("Diese Stelle gibt es nicht.");
  p.rows[r][c] = card;
}
const cardsOf = (p) => p.rows.flat().filter(Boolean);
const mark = (s, kind, keys, by, extra = {}) => { s.last = { n: ++s.lastN, kind, keys, by, ...extra }; };

function takeFromDeck(s) {
  if (!s.deck.length) {
    const top = s.discard.pop();
    s.deck = shuffle(s.discard);
    s.discard = top ? [top] : [];
    if (s.deck.length) log(s, "Der Ablagestapel wird neu gemischt.");
  }
  return s.deck.shift() ?? null;
}

// Strafkarte in eine Lücke legen, sonst an die kürzere Reihe anhängen
function addPenalty(s, p) {
  const card = takeFromDeck(s);
  if (!card) return null;
  for (let r = 1; r >= 0; r--) {
    const c = p.rows[r].indexOf(null);
    if (c >= 0) { p.rows[r][c] = card; return `${r}-${c}`; }
  }
  const r = p.rows[1].length <= p.rows[0].length ? 1 : 0;
  p.rows[r].push(card);
  return `${r}-${p.rows[r].length - 1}`;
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
  if (s.phase !== "lobby") return false;
  if (s.players.some((p) => nameKey(p.name) === nameKey(name))) fail(`${name} sitzt schon am Tisch.`);
  if (s.players.length >= RULES.MAX_PLAYERS) fail(`Der Tisch ist voll (max. ${RULES.MAX_PLAYERS}).`);
  s.players.push({ id: pid, name, rows: [[], []], total: 0, gone: false });
  if (!s.hostId) s.hostId = pid;
  log(s, `${name} setzt sich an den Tisch.`);
  return true;
}

export function leave(s, pid) {
  if (s.phase !== "lobby") fail("Während des Spiels kannst du nicht aufstehen.");
  const i = s.players.findIndex((p) => p.id === pid);
  if (i < 0) return;
  const [p] = s.players.splice(i, 1);
  log(s, `${p.name} ist gegangen.`);
  if (s.hostId === pid) s.hostId = s.players[0]?.id ?? null;
}

export function setCards(s, by, n) {
  if (by !== s.hostId) fail("Nur der Gastgeber kann das einstellen.");
  if (s.phase !== "lobby" && s.phase !== "scoring") fail("Geht nur zwischen den Runden.");
  if (n !== 4 && n !== 6) fail("4 oder 6 Karten.");
  s.settings.cards = n;
}

export function kick(s, by, target) {
  if (by !== s.hostId) fail("Nur der Gastgeber kann Spieler entfernen.");
  if (target === by) fail("Du kannst dich nicht selbst entfernen.");
  const t = P(s, target);
  if (!t) return;
  if (s.phase === "lobby") { s.players = s.players.filter((p) => p.id !== target); log(s, `${t.name} wurde entfernt.`); return; }
  if (t.gone) return;
  t.gone = true;
  for (const c of cardsOf(t)) s.discard.unshift(c);
  t.rows = [[], []];
  log(s, `${t.name} wurde vom Gastgeber aus der Runde genommen.`);
  if (s.snap?.claims) delete s.snap.claims[target];
  if (s.snap?.give && (s.snap.give.pid === target || s.snap.give.to === target)) s.snap.give = null;
  if (s.cambio?.by === target) s.cambio = null;
  if (active(s).length < 2) return endRound(s);
  if (s.phase === "memorize") return;
  if (cur(s).id === target) {
    if (s.turn?.drawn) s.discard.push(s.turn.drawn);
    s.turn = null; s.power = null; s.snap = null;
    advance(s);
  }
}

export function startRound(s, by) {
  if (by !== s.hostId) fail("Nur der Gastgeber kann starten.");
  if (s.phase === "memorize" || s.phase === "playing") fail("Die Runde läuft schon.");
  for (const p of s.players) p.gone = false;
  if (s.players.length < RULES.MIN_PLAYERS) fail(`Mindestens ${RULES.MIN_PLAYERS} Spieler nötig.`);
  const deck = [];
  for (const su of SUITS) for (const r of RANKS) deck.push({ id: s.nextId++, r, s: su });
  s.deck = shuffle(deck);
  const per = s.settings.cards / 2;
  for (const p of s.players) p.rows = [s.deck.splice(0, per), s.deck.splice(0, per)];
  s.discard = [s.deck.shift()];
  s.round++;
  s.current = (s.round - 1) % s.players.length;
  s.turn = null; s.power = null; s.snap = null; s.cambio = null; s.flash = null; s.last = null; s.result = null;
  s.phase = "memorize";
  s.memorizeUntil = now() + RULES.MEMORIZE_MS;
  log(s, `Runde ${s.round}: Präg dir deine untere Reihe ein!`, "big");
}

export function backToLobby(s, by) {
  if (by !== s.hostId) fail("Nur der Gastgeber kann das.");
  s.phase = "lobby"; s.round = 0;
  s.turn = null; s.power = null; s.snap = null; s.cambio = null; s.flash = null; s.result = null;
  s.deck = []; s.discard = [];
  for (const p of s.players) { p.rows = [[], []]; p.total = 0; p.gone = false; }
  log(s, "Zurück in der Lobby – Punkte zurückgesetzt.");
}


// ---------------------------------------------------------------- Konten & Statistik (Kacki Royal)
export const findByName = (s, name) => s.players.find((p) => nameKey(p.name) === nameKey(name));
export const groupNames = (s) => s.players.filter((p) => !p.gone).map((p) => p.name);

// Statistik dieser Besetzung zurücksetzen – nur wenn alle am Tisch dafür sind. true, sobald einstimmig.
export function voteReset(s, pid, on) {
  const p = s.players.find((x) => x.id === pid);
  if (!p || p.gone) fail("Nur wer am Tisch sitzt, kann abstimmen.");
  if (!VOTE_PHASES.includes(s.phase)) fail("Abstimmen geht nur zwischen den Spielen.");
  const votes = new Set(s.resetVotes ?? []);
  if (on) votes.add(pid); else votes.delete(pid);
  const voters = s.players.filter((x) => !x.gone && !x.bot);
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

// ---------------------------------------------------------------- Zugablauf

function startTurn(s) {
  s.turn = { pid: cur(s).id, stage: "start", drawn: null, from: null };
}

function nextIndex(s, from) {
  const n = s.players.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    const p = s.players[i];
    if (!p.gone && p.id !== s.cambio?.by) return i;
  }
  return from;
}

function advance(s) {
  s.current = nextIndex(s, s.current);
  startTurn(s);
}

function endTurn(s) {
  const pid = s.turn?.pid;
  s.turn = null; s.power = null; s.snap = null;
  if (s.cambio) {
    if (pid !== s.cambio.by) s.cambio.remaining--;
    if (s.cambio.remaining <= 0) return endRound(s);
  }
  advance(s);
}

function assertTurn(s, pid, stage) {
  if (s.phase !== "playing") fail("Gerade läuft keine Runde.");
  if (!s.turn || s.turn.pid !== pid) fail("Du bist nicht dran.");
  if (stage && s.turn.stage !== stage) fail("Das geht gerade nicht.");
}

export function drawDeck(s, pid) {
  assertTurn(s, pid, "start");
  const card = takeFromDeck(s);
  if (!card) fail("Der Stapel ist leer.");
  Object.assign(s.turn, { stage: "drawn", drawn: card, from: "deck" });
  log(s, `${P(s, pid).name} zieht vom Stapel.`);
}

export function takeDiscard(s, pid) {
  assertTurn(s, pid, "start");
  if (!s.discard.length) fail("Der Ablagestapel ist leer.");
  const card = s.discard.pop();
  Object.assign(s.turn, { stage: "drawn", drawn: card, from: "discard" });
  log(s, `${P(s, pid).name} nimmt ${cardName(card)} vom Ablagestapel.`);
}

export function cancelTake(s, pid) {
  assertTurn(s, pid, "drawn");
  if (s.turn.from !== "discard") fail("Eine gezogene Karte kannst du nur ablegen oder tauschen.");
  s.discard.push(s.turn.drawn);
  Object.assign(s.turn, { stage: "start", drawn: null, from: null });
}

export function swapDrawn(s, pid, key) {
  assertTurn(s, pid, "drawn");
  const p = P(s, pid);
  const old = slotGet(p, key);
  if (!old) fail("Da liegt keine Karte.");
  slotSet(p, key, s.turn.drawn);
  s.turn.drawn = null;
  s.discard.push(old);
  mark(s, "draw", [`${pid}:${key}`], pid, { from: s.turn.from });
  log(s, `${p.name} tauscht eine Karte und legt ${cardName(old)} ab.`, "play");
  afterDiscard(s, pid, old);
}

export function discardDrawn(s, pid) {
  assertTurn(s, pid, "drawn");
  if (s.turn.from !== "deck") fail("Eine Karte vom Ablagestapel musst du eintauschen.");
  const card = s.turn.drawn;
  s.turn.drawn = null;
  s.discard.push(card);
  log(s, `${P(s, pid).name} legt ${cardName(card)} ab.`, "play");
  afterDiscard(s, pid, card);
}

export function callCambio(s, pid) {
  assertTurn(s, pid, "start");
  if (s.cambio) fail("Cambio wurde schon gerufen.");
  const others = active(s).filter((p) => p.id !== pid).length;
  s.cambio = { by: pid, remaining: others };
  log(s, `📣 ${P(s, pid).name} ruft CAMBIO! Danach hat jeder noch einen Zug.`, "big");
  // Der Rufer macht seinen Zug trotzdem noch ganz normal (ziehen / tauschen).
}

function afterDiscard(s, pid, card) {
  s.turn.stage = "done";
  const pw = POWERS[card.r];
  if (pw) {
    s.power = { pid, kind: pw.kind, stage: "pick", own: null, other: null, reveal: [], deadline: now() + RULES.POWER_MS };
    log(s, `${P(s, pid).name} darf: ${pw.name}.`);
  } else openSnap(s);
}

// ---------------------------------------------------------------- Kräfte

const isLocked = (s, owner) => s.cambio?.by === owner; // Karten des Cambio-Rufers sind geschützt

export function powerPick(s, pid, { owner, key } = {}) {
  const pw = s.power;
  if (s.phase !== "playing" || !pw || pw.pid !== pid) fail("Du hast gerade keine Kraft.");
  if (pw.stage !== "pick") fail("Erst bestätigen.");
  const o = P(s, owner);
  if (!o || o.gone) fail("Wähle eine Karte am Tisch.");
  if (!slotGet(o, key)) fail("Da liegt keine Karte.");
  const ref = { owner, key };
  const me = P(s, pid);

  if (pw.kind === "peekOwn") {
    if (owner !== pid) fail("Wähle eine deiner eigenen Karten.");
    pw.reveal = [ref]; pw.stage = "show"; pw.deadline = now() + RULES.POWER_MS;
    mark(s, "peek", [`${owner}:${key}`], pid);
    log(s, `👁 ${me.name} schaut sich eine eigene Karte an.`, "peek");
    return;
  }
  if (pw.kind === "peekOther") {
    if (owner === pid) fail("Wähle eine Karte eines Mitspielers.");
    pw.reveal = [ref]; pw.stage = "show"; pw.deadline = now() + RULES.POWER_MS;
    mark(s, "peek", [`${owner}:${key}`], pid);
    log(s, `👁 ${me.name} schaut sich eine Karte von ${o.name} an.`, "peek");
    return;
  }
  // Bube & Dame: je eine eigene + eine fremde Karte wählen
  if (owner === pid) pw.own = ref;
  else {
    if (isLocked(s, owner)) fail(`${o.name} hat Cambio gerufen – die Karten sind geschützt.`);
    pw.other = ref;
  }
  if (!pw.own || !pw.other) return;
  if (pw.kind === "blindSwap") {
    doSwap(s, pw.own, pw.other);
    log(s, `🔀 ${me.name} tauscht blind eine Karte mit ${P(s, pw.other.owner).name}.`, "play");
    endPower(s);
  } else {
    pw.reveal = [pw.own, pw.other]; pw.stage = "decide"; pw.deadline = now() + RULES.POWER_MS;
    mark(s, "peek", [`${pw.own.owner}:${pw.own.key}`, `${pw.other.owner}:${pw.other.key}`], pid);
    log(s, `👁 ${me.name} schaut sich eine eigene Karte und eine von ${P(s, pw.other.owner).name} an.`, "peek");
  }
}

function doSwap(s, a, b) {
  const pa = P(s, a.owner), pb = P(s, b.owner);
  const ca = slotGet(pa, a.key), cb = slotGet(pb, b.key);
  slotSet(pa, a.key, cb);
  slotSet(pb, b.key, ca);
  mark(s, "swap", [`${a.owner}:${a.key}`, `${b.owner}:${b.key}`], s.power?.pid);
}

export function powerDecide(s, pid, swap) {
  const pw = s.power;
  if (!pw || pw.pid !== pid || pw.stage !== "decide") fail("Gerade gibt es nichts zu entscheiden.");
  if (swap) {
    doSwap(s, pw.own, pw.other);
    log(s, `🔀 ${P(s, pid).name} tauscht mit ${P(s, pw.other.owner).name}.`, "play");
  } else log(s, `${P(s, pid).name} tauscht nicht.`);
  endPower(s);
}

export function powerDone(s, pid) {
  const pw = s.power;
  if (!pw || pw.pid !== pid) fail("Du hast gerade keine Kraft.");
  if (pw.stage === "pick") log(s, `${P(s, pid).name} verzichtet auf die Kraft.`);
  endPower(s);
}

function endPower(s) {
  s.power = null;
  openSnap(s);
}

// ---------------------------------------------------------------- „Hab ich!“ – schnell ablegen

function openSnap(s) {
  s.snap = { until: now() + RULES.SNAP_MS, claims: {}, give: null };
}

export function claimSnap(s, pid) {
  const sn = s.snap;
  if (s.phase !== "playing" || !sn) fail("Gerade kann niemand ablegen.");
  if (sn.give) fail("Moment – gerade wird eine Karte abgegeben.");
  const p = P(s, pid);
  if (!p || p.gone) fail("Du spielst nicht mit.");
  if (sn.claims[pid]) return;
  // Mehrere dürfen gleichzeitig „Hab ich!“ drücken – wer zuerst richtig antippt, gewinnt.
  sn.claims[pid] = now() + RULES.CLAIM_MS;
  log(s, `✋ ${p.name}: Hab ich!`, "claim");
}

export function snapPick(s, pid, { owner, key } = {}) {
  const sn = s.snap;
  if (!sn?.claims?.[pid]) fail(sn?.give ? "Zu spät – jemand anderes war schneller." : "Drück erst auf „Hab ich!“.");
  const o = P(s, owner);
  if (!o || o.gone) fail("Wähle eine Karte am Tisch.");
  const card = slotGet(o, key);
  if (!card) fail("Zu spät – die Karte ist schon weg.");
  const me = P(s, pid);
  const top = s.discard[s.discard.length - 1];
  delete sn.claims[pid];
  if (top && card.r === top.r) {
    // Treffer: alle anderen, die noch suchen, waren zu langsam
    for (const other of Object.keys(sn.claims)) log(s, "Zu spät – jemand anderes war schneller.", "bad", [other]);
    sn.claims = {};
    slotSet(o, key, null);
    s.discard.push(card);
    mark(s, "snap", [`${owner}:${key}`], pid);
    if (owner === pid) {
      log(s, `✅ ${me.name} legt ${cardName(card)} ab!`, "good");
    } else {
      log(s, `✅ ${me.name} erwischt ${cardName(card)} bei ${o.name}!`, "good");
      if (cardsOf(me).length) sn.give = { pid, to: owner, key, until: now() + RULES.GIVE_MS };
    }
  } else {
    s.flash = { owner, key, card, until: now() + RULES.FLASH_MS };
    const pk = addPenalty(s, me);
    if (pk) mark(s, "penalty", [`${pid}:${pk}`], pid);
    log(s, `❌ Falsch! Das war ${cardName(card)}. ${me.name} bekommt eine Strafkarte.`, "bad");
  }
  sn.until = now() + RULES.SNAP_MS;
}

export function giveCard(s, pid, key) {
  const sn = s.snap;
  if (!sn?.give || sn.give.pid !== pid) fail("Du musst gerade nichts abgeben.");
  const g = sn.give;
  sn.give = null;
  if (key != null) {
    const me = P(s, pid), to = P(s, g.to);
    const card = slotGet(me, key);
    if (!card) { sn.give = g; fail("Da liegt keine Karte."); }
    if (to && !to.gone) {
      slotSet(me, key, null);
      slotSet(to, g.key, card);
      mark(s, "give", [`${pid}:${key}`, `${g.to}:${g.key}`], pid);
      log(s, `🎁 ${me.name} schiebt ${to.name} eine Karte rüber.`, "play");
    }
  }
  sn.until = now() + RULES.SNAP_MS;
}

// ---------------------------------------------------------------- Rundenende

function endRound(s) {
  s.phase = "scoring";
  s.turn = null; s.power = null; s.snap = null; s.flash = null;
  const rows = s.players.filter((p) => !p.gone).map((p) => ({ pid: p.id, score: cardsOf(p).reduce((a, c) => a + cardValue(c), 0) }));
  for (const r of rows) P(s, r.pid).total += r.score;
  const best = Math.min(...rows.map((r) => r.score));
  s.result = { rows, winners: rows.filter((r) => r.score === best).map((r) => r.pid), cambioBy: s.cambio?.by ?? null };
  const names = s.result.winners.map((id) => P(s, id).name).join(" & ");
  // für die Bilanz dieser Besetzung (Kacki Royal)
  if (rows.length >= 2) s.pendingRecord = { names: rows.map((r) => P(s, r.pid).name), scores: Object.fromEntries(rows.map((r) => [P(s, r.pid).name, r.score])) };
  log(s, `🏆 Runde ${s.round}: ${names} mit ${best} Punkten!`, "win");
}

// ---------------------------------------------------------------- Timer

export function nextDeadline(s) {
  const ds = [];
  if (s.phase === "memorize") ds.push(s.memorizeUntil);
  if (s.phase === "playing") {
    if (s.power) ds.push(s.power.deadline);
    if (s.snap) {
      const c = Object.values(s.snap.claims);
      ds.push(s.snap.give?.until ?? (c.length ? Math.min(...c) : s.snap.until));
    }
    if (s.flash) ds.push(s.flash.until);
  }
  return ds.length ? Math.min(...ds) : null;
}

export function tick(s, t = now()) {
  let changed = false;
  for (let guard = 0; guard < 30; guard++) {
    if (s.phase === "memorize" && s.memorizeUntil <= t) {
      s.phase = "playing"; s.memorizeUntil = null;
      log(s, "Los geht's! Karten sind verdeckt.", "big");
      if (cur(s).gone) s.current = nextIndex(s, s.current);
      startTurn(s);
      changed = true; continue;
    }
    if (s.phase !== "playing") break;
    if (s.flash && s.flash.until <= t) { s.flash = null; changed = true; continue; }
    const pw = s.power;
    if (pw && pw.deadline <= t) { endPower(s); changed = true; continue; }
    const sn = s.snap;
    if (sn) {
      if (sn.give && sn.give.until <= t) { sn.give = null; sn.until = t + RULES.SNAP_MS; changed = true; continue; }
      const late = Object.entries(sn.claims).find(([, u]) => u <= t);
      if (!sn.give && late) {
        log(s, `${P(s, late[0])?.name ?? "?"} war zu langsam.`);
        delete sn.claims[late[0]]; sn.until = Math.max(sn.until, t + 1500); changed = true; continue;
      }
      if (!sn.give && !Object.keys(sn.claims).length && sn.until <= t) { endTurn(s); changed = true; continue; }
    }
    break;
  }
  return changed;
}

// ---------------------------------------------------------------- Ansicht pro Spieler

export function viewFor(s, pid, online = new Set()) {
  const pw = s.power;
  const visible = (owner, r, c) => {
    const key = `${r}-${c}`;
    if (s.phase === "scoring") return true;
    if (s.phase === "memorize" && owner === pid && r === 1) return true;
    if (s.flash && s.flash.owner === owner && s.flash.key === key) return true;
    if (pw && pw.pid === pid && pw.reveal.some((x) => x.owner === owner && x.key === key)) return true;
    return false;
  };
  const players = s.players.map((p) => ({
    id: p.id, name: p.name, total: p.total, gone: p.gone, online: online.has(p.id),
    rows: p.rows.map((row, r) => row.map((card, c) => (card ? { k: `${r}-${c}`, card: visible(p.id, r, c) ? card : null } : null))),
    count: cardsOf(p).length,
  }));
  const t = s.turn;
  const sn = s.snap;
  return {
    code: s.code, phase: s.phase, hostId: s.hostId, you: pid, round: s.round, settings: s.settings,
    players,
    current: s.phase === "playing" ? cur(s).id : null,
    turn: t ? { pid: t.pid, stage: t.stage, from: t.from, drawn: t.pid === pid ? t.drawn : null, holding: !!t.drawn } : null,
    power: pw ? {
      pid: pw.pid, kind: pw.kind, stage: pw.stage, deadline: pw.deadline,
      own: pw.own, other: pw.other,
      looking: pw.stage === "show" || pw.stage === "decide" ? pw.reveal.map((r) => `${r.owner}:${r.key}`) : [],
    } : null,
    snap: sn ? { until: sn.until, claims: sn.claims, give: sn.give } : null,
    cambio: s.cambio ? { by: s.cambio.by, remaining: s.cambio.remaining } : null,
    memorizeUntil: s.memorizeUntil,
    deckCount: s.deck.length,
    discard: s.discard.slice(-3),
    discardCount: s.discard.length,
    last: s.last,
    result: s.result,
    group: s.group ?? null,           // Bilanz dieser Besetzung (kommt vom Server)
    votes: s.resetVotes ?? [],
    log: s.log.filter((l) => !l.to || l.to.includes(pid)).slice(-30),
    now: now(),
  };
}
