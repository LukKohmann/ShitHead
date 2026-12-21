// Glaskugel – Spiellogik. Läuft nur auf dem Server; jeder bekommt per viewFor nur seine eigenen Karten zu sehen.
import {
  RULES, SUITS, SUIT_NAME, deckSpec, maxRounds, cardName, defaultSettings, cleanSettings,
  legalIds, needsChoice, winnerIndex, hasBomb, trumpFrom, roundPoints, eff, leadSuit,
} from "./gk-cards.js";
import { nameKey } from "./account.js";
const VOTE_PHASES = ["lobby", "over"];

export class GameError extends Error {}
const fail = (m) => { throw new GameError(m); };
export const TRICK_PAUSE = 2200; // so lange bleibt ein fertiger Stich liegen

const P = (s, id) => s.players.find((p) => p.id === id);
const idx = (s, id) => s.players.findIndex((p) => p.id === id);
const at = (s, i) => s.players[((i % s.players.length) + s.players.length) % s.players.length];
const nm = (s, id) => P(s, id)?.name ?? "?";

function shuffle(a, rnd = Math.random) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function log(s, text, kind = "info", to = null) {
  s.logN = (s.logN || 0) + 1;
  s.log.push({ n: s.logN, text, kind, ...(to ? { to } : {}) });
  if (s.log.length > 60) s.log.splice(0, s.log.length - 60);
}

// Runde 1 „an der Stirn“: Man sieht die Karten der anderen, die eigene nicht
export const blindRound = (s) => s.round === 1 && s.settings.blindFirst !== false;
const blindNow = (s) => blindRound(s) && ["trump", "wolf", "bid", "play"].includes(s.phase);

// ---------------------------------------------------------------- Raum & Lobby
export function createRoom(code) {
  return {
    code, phase: "lobby", players: [], hostId: null, settings: defaultSettings(),
    round: 0, maxRounds: 0, dealer: 0, trumpCard: null, trump: null, trumpBy: null,
    trick: [], leader: 0, current: 0, tricksPlayed: 0, lastTrick: null, pause: null,
    juggle: null, cloudBy: null, history: [], games: 0, log: [], logN: 0, rnd: null,
  };
}

export function addPlayer(s, pid, name) {
  const given = String(name || "").replace(/\s+/g, " ").trim().slice(0, 16);
  name = given || "Spieler";
  const ex = P(s, pid);
  if (ex) {
    if (given && s.phase === "lobby" && given !== ex.name) {
      if (s.players.some((p) => p !== ex && nameKey(p.name) === nameKey(given))) fail(`${given} sitzt schon am Tisch.`);
      ex.name = given;
    }
    if (ex.botReason === "left") { ex.bot = false; ex.botReason = null; log(s, `${ex.name} spielt wieder selbst.`); }
    return true;
  }
  if (s.phase !== "lobby") return false;
  if (s.players.some((p) => nameKey(p.name) === nameKey(name))) fail(`${name} sitzt schon am Tisch.`);
  if (s.players.length >= RULES.MAX_PLAYERS) fail(`Der Tisch ist voll (max. ${RULES.MAX_PLAYERS}).`);
  s.players.push(blankPlayer(pid, name));
  if (!s.hostId) s.hostId = pid;
  log(s, `${name} setzt sich an den Tisch.`);
  return true;
}
const blankPlayer = (id, name) => ({ id, name, hand: [], bid: null, tricks: 0, won: [], score: 0, ready: false, bot: false, botReason: null });

// Gleicher Name auf einem anderen Gerät übernimmt den Platz – nur wenn der alte Platz gerade offline ist
export function takeOver(s, pid, name, online) {
  const seat = s.players.find((p) => p.name.toLowerCase() === String(name || "").trim().toLowerCase());
  if (!seat || seat.id === pid) return false;
  if (online.has(seat.id) && !seat.bot) fail(`${seat.name} ist gerade online – der Platz ist besetzt.`);
  if (P(s, pid)) fail("Du sitzt hier schon unter einem anderen Namen.");
  const old = seat.id;
  seat.id = pid;
  seat.bot = false; seat.botReason = null;
  if (s.hostId === old) s.hostId = pid;
  if (s.cloudBy === old) s.cloudBy = pid;
  for (const e of s.trick) if (e.pid === old) e.pid = pid;
  if (s.lastTrick) { for (const e of s.lastTrick.cards) if (e.pid === old) e.pid = pid; if (s.lastTrick.winner === old) s.lastTrick.winner = pid; }
  if (s.juggle?.picks[old] != null) { s.juggle.picks[pid] = s.juggle.picks[old]; delete s.juggle.picks[old]; }
  for (const h of s.history) if (h.rows[old]) { h.rows[pid] = h.rows[old]; delete h.rows[old]; }
  for (const l of s.log) if (l.to) l.to = l.to.map((x) => (x === old ? pid : x));
  log(s, `${seat.name} spielt jetzt auf einem anderen Gerät weiter.`);
  return true;
}

function newHost(s) {
  const h = s.players.find((p) => !p.bot);
  s.hostId = h?.id ?? s.players[0]?.id ?? null;
}

export function leave(s, pid) {
  const p = P(s, pid);
  if (!p) return;
  if (s.phase === "lobby") {
    s.players = s.players.filter((x) => x.id !== pid);
    log(s, `${p.name} ist gegangen.`);
  } else {
    p.bot = true; p.botReason = "left";
    log(s, `${p.name} ist gegangen – der Computer spielt für ${p.name} weiter.`);
  }
  if (s.hostId === pid) newHost(s);
}

export function kick(s, host, target) {
  if (s.hostId !== host) fail("Nur der Gastgeber kann Spieler entfernen.");
  const t = P(s, target);
  if (!t || target === host) return;
  if (s.phase === "lobby") { s.players = s.players.filter((x) => x.id !== target); log(s, `${t.name} wurde entfernt.`); return; }
  t.bot = true; t.botReason = "kicked";
  log(s, `${t.name} wurde entfernt – der Computer spielt den Platz zu Ende.`);
}

export function setRules(s, host, raw) {
  if (s.hostId !== host) fail("Nur der Gastgeber kann die Regeln ändern.");
  if (s.phase !== "lobby") fail("Regeln gehen nur vor dem Spiel zu ändern.");
  s.settings = cleanSettings(raw);
  log(s, "Die Regeln wurden geändert.");
}

// ---------------------------------------------------------------- Spielablauf
export function startGame(s, host, rnd = Math.random) {
  if (s.hostId !== host) fail("Nur der Gastgeber kann das Spiel starten.");
  if (s.phase !== "lobby" && s.phase !== "over") fail("Das Spiel läuft schon.");
  if (s.players.length < RULES.MIN_PLAYERS) fail(`Ihr braucht mindestens ${RULES.MIN_PLAYERS} Spieler.`);
  for (const p of s.players) Object.assign(p, { score: 0, hand: [], bid: null, tricks: 0, won: [], ready: false });
  s.history = [];
  s.maxRounds = maxRounds(s.players.length, s.settings);
  s.round = 0;
  s.dealer = Math.floor(rnd() * s.players.length) - 1; // wird in deal() eins weitergerückt
  s.games = (s.games || 0) + 1;
  log(s, `Das Spiel beginnt – ${s.maxRounds} Runden.`, "big");
  nextRound(s, rnd);
}

function nextRound(s, rnd = Math.random) {
  s.round++;
  s.dealer = (s.dealer + 1) % s.players.length;
  const deck = shuffle(deckSpec(s.settings).map((c, i) => ({ ...c, id: i + 1 })), rnd);
  for (const p of s.players) {
    p.hand = deck.splice(0, s.round);
    Object.assign(p, { bid: null, tricks: 0, won: [], ready: false });
  }
  s.trumpCard = deck.length ? deck[0] : null;
  s.trump = trumpFrom(s.trumpCard);
  s.trumpBy = null;
  s.trick = []; s.tricksPlayed = 0; s.lastTrick = null; s.pause = null; s.juggle = null; s.cloudBy = null;
  const dealer = at(s, s.dealer);
  log(s, `Runde ${s.round}: ${dealer.name} gibt ${s.round} ${s.round === 1 ? "Karte" : "Karten"}.`, "round");
  if (s.trump === "choose") {
    s.trump = null;
    s.phase = "trump";
    s.current = s.dealer;
    log(s, `Aufgedeckt: ${cardName(s.trumpCard)} – ${dealer.name} bestimmt den Trumpf.`);
  } else {
    log(s, s.trumpCard ? `Aufgedeckt: ${cardName(s.trumpCard)} – ${s.trump ? `Trumpf ist ${SUIT_NAME[s.trump]}` : "kein Trumpf"}.` : "Keine Karte übrig – diese Runde gibt es keinen Trumpf.");
    afterTrump(s);
  }
}

export function chooseTrump(s, pid, suit) {
  if (s.phase !== "trump") fail("Gerade wird kein Trumpf bestimmt.");
  if (at(s, s.current).id !== pid) fail("Der Geber bestimmt den Trumpf.");
  if (!SUITS.includes(suit)) fail("Wähle eine Farbe.");
  s.trump = suit; s.trumpBy = pid;
  log(s, `${nm(s, pid)} bestimmt ${SUIT_NAME[suit]} als Trumpf.`);
  afterTrump(s);
}

function afterTrump(s) {
  const holder = s.trumpCard && !blindRound(s) ? s.players.findIndex((p) => p.hand.some((c) => c.k === "wolf")) : -1;
  if (holder >= 0) { s.phase = "wolf"; s.current = holder; return; }
  startBidding(s);
}

// Werwolf: gegen die Trumpfkarte tauschen und den Trumpf neu bestimmen (auch „kein Trumpf“)
export function wolf(s, pid, use, suit) {
  if (s.phase !== "wolf") fail("Der Werwolf ist gerade nicht dran.");
  const p = at(s, s.current);
  if (p.id !== pid) fail("Du hast den Werwolf nicht.");
  if (use) {
    if (suit !== null && !SUITS.includes(suit)) fail("Wähle eine Farbe oder „kein Trumpf“.");
    const i = p.hand.findIndex((c) => c.k === "wolf");
    const [w] = p.hand.splice(i, 1);
    p.hand.push(s.trumpCard);
    log(s, `Du nimmst ${cardName(s.trumpCard)} auf die Hand.`, "info", [pid]);
    s.trumpCard = w;
    s.trump = suit; s.trumpBy = pid;
    log(s, `🐺 ${p.name} tauscht den Werwolf gegen die Trumpfkarte: ${suit ? `Trumpf ist jetzt ${SUIT_NAME[suit]}` : "kein Trumpf"}!`, "big");
  }
  startBidding(s);
}

function startBidding(s) {
  s.phase = "bid";
  s.current = (s.dealer + 1) % s.players.length;
}

export function forbiddenBid(s) {
  if (!s.settings.noEven) return null;
  const left = s.players.filter((p) => p.bid == null).length;
  if (left !== 1) return null;
  const sum = s.players.reduce((a, p) => a + (p.bid ?? 0), 0);
  const f = s.round - sum;
  return f >= 0 ? f : null;
}

export function bid(s, pid, n) {
  if (s.phase !== "bid") fail("Gerade wird nicht angesagt.");
  const p = at(s, s.current);
  if (p.id !== pid) fail("Du bist noch nicht dran mit Ansagen.");
  n = Number(n);
  if (!Number.isInteger(n) || n < 0 || n > s.round) fail(`Sag zwischen 0 und ${s.round} Stiche an.`);
  if (forbiddenBid(s) === n) fail(`${n} geht nicht – die Ansagen dürfen nicht genau aufgehen.`);
  p.bid = n;
  log(s, `${p.name} sagt ${n} ${n === 1 ? "Stich" : "Stiche"} an.`);
  if (s.players.every((x) => x.bid != null)) {
    const sum = s.players.reduce((a, x) => a + x.bid, 0);
    log(s, `Zusammen angesagt: ${sum} von ${s.round} – ${sum > s.round ? "da muss jemand danebenliegen" : sum < s.round ? "da bleiben Stiche übrig" : "geht genau auf"}.`);
    s.phase = "play";
    s.leader = s.current = (s.dealer + 1) % s.players.length;
    s.trick = [];
  } else s.current = (s.current + 1) % s.players.length;
}

export function play(s, pid, cardId, choice = {}, now = Date.now()) {
  if (s.phase !== "play") fail("Gerade wird nicht ausgespielt.");
  if (s.pause) fail("Moment – der Stich wird gerade eingesammelt.");
  const p = at(s, s.current);
  if (p.id !== pid) fail("Du bist nicht dran.");
  // Blinde Runde: Die eigene Karte kennt man nicht – „0“ heißt „meine einzige Karte“
  const card = Number(cardId) === 0 && blindRound(s) && p.hand.length === 1 ? p.hand[0] : p.hand.find((c) => c.id === Number(cardId));
  if (!card) fail("Diese Karte hast du nicht.");
  if (!legalIds(p.hand, s.trick).has(card.id)) fail(`Du musst ${SUIT_NAME[leadSuit(s.trick)]} bedienen.`);
  const e = { pid, card };
  const need = needsChoice(card);
  // Blind gespielte Karte braucht eine Entscheidung → erst aufdecken, dann wählen lassen
  if (need && blindRound(s) && choice[need === "as" ? "as" : "suit"] == null) { s.reveal = pid; return; }
  if (need === "as") { if (!["Z", "N"].includes(choice.as)) fail("Zauberer oder Narr?"); e.as = choice.as; }
  if (need === "suit") { if (!SUITS.includes(choice.suit)) fail("Welche Farbe soll die Karte haben?"); e.s = choice.suit; }
  p.hand = p.hand.filter((c) => c !== card);
  s.reveal = null;
  s.trick.push(e);
  if (s.trick.length < s.players.length) { s.current = (s.current + 1) % s.players.length; return; }
  // Stich ist voll
  const wi = winnerIndex(s.trick, s.trump);
  const winner = s.trick[wi].pid;
  const bomb = hasBomb(s.trick);
  s.lastTrick = { cards: s.trick, winner: bomb ? null : winner, next: winner, bomb, n: s.tricksPlayed + 1 };
  s.pause = { until: now + TRICK_PAUSE };
  log(s, bomb ? `💣 Bombe! Den Stich bekommt niemand – ${nm(s, winner)} spielt als Nächstes aus.` : `${nm(s, winner)} gewinnt den Stich mit ${cardName(s.trick[wi].card, s.trick[wi])}.`, bomb ? "bomb" : "trick");
}

// Nach der Pause: Stich einsammeln
export function collect(s) {
  if (!s.pause) return false;
  const t = s.lastTrick;
  s.pause = null;
  const wIdx = idx(s, t.next);
  if (!t.bomb) { const w = s.players[wIdx]; w.tricks++; w.won.push(...t.cards.map((e) => e.card)); }
  s.tricksPlayed++;
  s.trick = [];
  s.leader = s.current = wIdx;
  const last = s.tricksPlayed >= s.round;
  if (!last && t.cards.some((e) => e.card.k === "juggler")) {
    s.phase = "juggle";
    s.juggle = { picks: {} };
    log(s, "🤹 Jongleur! Jeder gibt eine Handkarte verdeckt nach links weiter.", "big");
    return true;
  }
  if (last) endRound(s);
  return true;
}

export function juggle(s, pid, cardId) {
  if (s.phase !== "juggle") fail("Gerade wird nicht weitergegeben.");
  const p = P(s, pid);
  if (!p) fail("Du spielst nicht mit.");
  if (!p.hand.some((c) => c.id === Number(cardId))) fail("Diese Karte hast du nicht.");
  s.juggle.picks[pid] = Number(cardId);
  if (s.players.every((x) => s.juggle.picks[x.id] != null)) {
    const give = s.players.map((x) => { const c = x.hand.find((h) => h.id === s.juggle.picks[x.id]); x.hand = x.hand.filter((h) => h !== c); return c; });
    s.players.forEach((x, i) => {
      const from = at(s, i - 1);
      const c = give[(i - 1 + s.players.length) % s.players.length];
      x.hand.push(c);
      log(s, `Du bekommst ${cardName(c)} von ${from.name}.`, "info", [x.id]);
    });
    log(s, "Alle Karten sind weitergegeben.");
    s.juggle = null;
    s.phase = "play";
  }
}

function endRound(s) {
  const c = s.players.find((p) => p.won.some((x) => x.k === "cloud"));
  if (c) {
    s.phase = "cloud"; s.cloudBy = c.id; s.current = idx(s, c.id);
    log(s, `☁️ ${c.name} hat die Wolke gewonnen und muss die Ansage um 1 ändern.`, "big");
    return;
  }
  score(s);
}

export function cloud(s, pid, delta) {
  if (s.phase !== "cloud") fail("Gerade gibt es keine Wolke.");
  if (s.cloudBy !== pid) fail("Die Wolke hat jemand anderes.");
  delta = Number(delta);
  const p = P(s, pid);
  if (![1, -1].includes(delta)) fail("+1 oder −1?");
  if (p.bid + delta < 0) fail("Weniger als 0 geht nicht.");
  p.cloud = { from: p.bid, to: p.bid + delta };
  p.bid += delta;
  log(s, `☁️ ${p.name} ändert die Ansage auf ${p.bid}.`);
  score(s);
}

function score(s) {
  const rows = {};
  for (const p of s.players) {
    const delta = roundPoints(p.bid, p.tricks);
    p.score += delta;
    rows[p.id] = { bid: p.bid, tricks: p.tricks, delta, total: p.score, ...(p.cloud ? { cloud: p.cloud } : {}) };
    p.cloud = null;
    p.ready = false;
  }
  s.history.push({ round: s.round, trump: s.trump, rows });
  s.cloudBy = null;
  const hits = s.players.filter((p) => p.bid === p.tricks).map((p) => p.name);
  log(s, `Runde ${s.round} vorbei – ${hits.length ? `richtig lagen: ${hits.join(", ")}` : "niemand lag richtig"}.`, "round");
  if (s.round >= s.maxRounds) {
    s.phase = "over";
    const best = Math.max(...s.players.map((p) => p.score));
    const win = s.players.filter((p) => p.score === best).map((p) => p.name);
    log(s, `🔮 Spielende! ${win.join(" & ")} ${win.length > 1 ? "gewinnen" : "gewinnt"} mit ${best} Punkten.`, "win");
    // für die Bilanz dieser Besetzung (Kacki Royal)
    s.pendingRecord = { names: s.players.map((p) => p.name), scores: Object.fromEntries(s.players.map((p) => [p.name, p.score])) };
  } else s.phase = "roundEnd";
}

// Nächste Runde, sobald alle „Weiter“ gedrückt haben (der Gastgeber kann vorziehen)
export function ready(s, pid, force = false, rnd = Math.random) {
  if (s.phase !== "roundEnd") return;
  const p = P(s, pid);
  if (!p) return;
  if (force && s.hostId !== pid) fail("Nur der Gastgeber kann vorziehen.");
  p.ready = true;
  if (force || s.players.every((x) => x.ready || x.bot)) nextRound(s, rnd);
}

export function backToLobby(s, pid) {
  if (s.hostId !== pid) fail("Nur der Gastgeber kann zurück in die Lobby.");
  s.players = s.players.filter((p) => !p.bot || p.botReason === "left");
  for (const p of s.players) Object.assign(p, { hand: [], bid: null, tricks: 0, won: [], score: 0, ready: false, bot: false, botReason: null });
  Object.assign(s, { phase: "lobby", round: 0, trick: [], trumpCard: null, trump: null, lastTrick: null, pause: null, juggle: null, cloudBy: null, history: [] });
  newHost(s);
  log(s, "Zurück in der Lobby.");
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

// ---------------------------------------------------------------- Computer-Spieler (für entfernte Spieler)
function botBid(s, p) {
  let n = 0;
  for (const c of p.hand) {
    if (["Z", "dragon"].includes(c.k)) n += 1;
    else if (c.k === "num" && c.s === s.trump && c.v >= 10) n += 1;
    else if (c.k === "num" && c.v === 13) n += .6;
  }
  n = Math.min(s.round, Math.round(n));
  if (forbiddenBid(s) === n) n = n > 0 ? n - 1 : 1;
  return n;
}
function botCard(s, p) {
  const legal = p.hand.filter((c) => legalIds(p.hand, s.trick).has(c.id));
  const want = p.tricks < p.bid;
  const val = (c) => (c.k === "num" ? c.v + (c.s === s.trump ? 20 : 0) : { Z: 40, dragon: 50, shift: 30, juggler: 8, cloud: 10, N: 0, fairy: -1, bomb: 0, wolf: 0 }[c.k] ?? 0);
  const sorted = [...legal].sort((a, b) => val(a) - val(b));
  return want ? sorted[sorted.length - 1] : sorted[0];
}
const most = (hand) => SUITS.map((s) => [s, hand.filter((c) => c.s === s).length]).sort((a, b) => b[1] - a[1])[0][0];

// Führt EINE Aktion für einen Computer-Spieler aus. true, wenn etwas passiert ist.
export function botStep(s, rnd = Math.random) {
  if (s.pause) return false;
  const cur = ["trump", "wolf", "bid", "play", "cloud"].includes(s.phase) ? at(s, s.current) : null;
  if (cur?.bot) {
    if (s.phase === "trump") chooseTrump(s, cur.id, most(cur.hand));
    else if (s.phase === "wolf") wolf(s, cur.id, false);
    else if (s.phase === "bid") bid(s, cur.id, botBid(s, cur));
    else if (s.phase === "play") {
      const c = botCard(s, cur);
      play(s, cur.id, c.id, { as: cur.tricks < cur.bid ? "Z" : "N", suit: s.trump || most(cur.hand) || "rot" });
    } else if (s.phase === "cloud") cloud(s, cur.id, cur.bid + 1 === cur.tricks || cur.bid === 0 ? 1 : -1);
    return true;
  }
  if (s.phase === "juggle") {
    const b = s.players.find((p) => p.bot && s.juggle.picks[p.id] == null);
    if (b) { const low = [...b.hand].sort((x, y) => (x.v ?? 0) - (y.v ?? 0))[0]; juggle(s, b.id, low.id); return true; }
  }
  if (s.phase === "roundEnd" && s.players.some((p) => !p.bot) && s.players.every((p) => p.ready || p.bot)) { ready(s, s.players.find((p) => !p.bot).id, false, rnd); return true; }
  return false;
}

// ---------------------------------------------------------------- Zeit
export const nextDeadline = (s) => s.pause?.until ?? null;
export function tick(s, now = Date.now()) {
  if (s.pause && now >= s.pause.until) return collect(s);
  return false;
}

// ---------------------------------------------------------------- Ansicht pro Spieler
export function viewFor(s, pid, online = new Set()) {
  const meP = P(s, pid);
  const hideWolf = s.phase === "wolf" && at(s, s.current).id !== pid; // niemand soll erfahren, wer den Werwolf hat
  const blind = blindNow(s);
  return {
    code: s.code, phase: s.phase, hostId: s.hostId, settings: s.settings,
    round: s.round, maxRounds: s.maxRounds,
    dealer: at(s, s.dealer)?.id ?? null,
    current: s.phase === "lobby" || s.phase === "roundEnd" || s.phase === "over" || s.phase === "juggle" || hideWolf ? null : at(s, s.current)?.id ?? null,
    leader: s.phase === "play" ? at(s, s.leader)?.id ?? null : null,
    trumpCard: s.trumpCard, trump: s.trump, trumpBy: s.trumpBy,
    trick: s.trick, lastTrick: s.lastTrick, pause: !!s.pause,
    forbidden: s.phase === "bid" && at(s, s.current)?.id === pid ? forbiddenBid(s) : null,
    juggle: s.juggle ? { mine: s.juggle.picks[pid] ?? null, done: Object.keys(s.juggle.picks).length } : null,
    cloudBy: s.cloudBy,
    players: s.players.map((p) => ({
      id: p.id, name: p.name, bot: p.bot, online: online.has(p.id),
      handCount: p.hand.length, bid: p.bid, tricks: p.tricks, score: p.score, ready: p.ready,
      shown: blind && p.id !== pid ? p.hand : null,   // Runde 1: Karten der anderen sind sichtbar
    })),
    blind,
    reveal: s.reveal === pid,
    hand: meP ? (blind && s.reveal !== pid ? meP.hand.map(() => ({ id: 0, hidden: true })) : meP.hand) : [],
    history: s.history,
    group: s.group ?? null,           // Bilanz dieser Besetzung (kommt vom Server)
    votes: s.resetVotes ?? [],
    log: s.log.filter((l) => !l.to || l.to.includes(pid)).slice(-25),
  };
}
