// Reine Spiellogik für Shithead – kein Netzwerk, dadurch lokal testbar.
import { RULES, SUITS, RANKS, canPlay, cardName, rankName, fnOf, defaultSettings, cleanSettings, nameKey, groupKey } from "./sh-cards.js";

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
    code, phase: "lobby", hostId: null, players: [], deck: [], pile: [], burned: [],
    nextId: 1, round: 0, current: 0, dir: 1, order: [], starter: null, settings: defaultSettings(),
    last: null, lastN: 0, log: [], logN: 0, lastActivity: now(),
  };
}

function log(s, text, kind = "info", to = null) {
  s.log.push({ n: ++s.logN, text, kind, ...(to ? { to } : {}) });
  if (s.log.length > 80) s.log.splice(0, s.log.length - 80);
}
const mark = (s, kind, by, extra = {}) => { s.last = { n: ++s.lastN, kind, by, ...extra }; };

const P = (s, id) => s.players.find((p) => p.id === id);
const cur = (s) => s.players[s.current];
const inGame = (p) => !p.out && !p.gone;
const ups = (p) => p.up.filter(Boolean);
const downs = (p) => p.down.filter(Boolean);
const cardCount = (p) => p.hand.length + ups(p).length + downs(p).length;
const plural = (n, a, b) => (n === 1 ? a : b);

// Woher spielt der Spieler gerade? Hand → offene Karten → verdeckte Karten
export function sourceOf(p) {
  if (p.hand.length) return "hand";
  if (ups(p).length) return "up";
  if (downs(p).length) return "down";
  return null;
}

// ---------------------------------------------------------------- Lobby

export function addPlayer(s, pid, name) {
  name = String(name || "").trim().slice(0, 16) || "Spieler";
  const ex = P(s, pid);
  if (ex) return true;
  if (s.phase !== "lobby") return false;
  if (findByName(s, name)) fail(`${name} sitzt schon am Tisch.`);
  if (s.players.length >= RULES.MAX_PLAYERS) fail(`Der Tisch ist voll (max. ${RULES.MAX_PLAYERS}).`);
  s.players.push({ id: pid, name, hand: [], up: [], down: [], ready: false, out: false, place: null, gone: false, shitheads: 0 });
  if (!s.hostId) s.hostId = pid;
  s.resetVotes = [];
  log(s, `${name} setzt sich an den Tisch.`);
  return true;
}

export const findByName = (s, name) => s.players.find((p) => nameKey(p.name) === nameKey(name));

// Wer gerade zusammen am Tisch sitzt (ohne rausgenommene Spieler)
export const groupNames = (s) => s.players.filter((p) => !p.gone).map((p) => p.name);
export const currentGroupKey = (s) => groupKey(groupNames(s));

// Gleiches Konto auf einem anderen Gerät: übernimmt den Platz (inkl. Karten)
export function rebind(s, oldId, newId) {
  const p = P(s, oldId);
  if (!p || oldId === newId) return;
  if (P(s, newId)) fail("Du sitzt hier schon unter einem anderen Namen.");
  p.id = newId;
  if (s.hostId === oldId) s.hostId = newId;
  if (s.starter === oldId) s.starter = newId;
  s.order = s.order.map((id) => (id === oldId ? newId : id));
  if (s.last?.by === oldId) s.last.by = newId;
  for (const l of s.log) if (l.to) l.to = l.to.map((id) => (id === oldId ? newId : id));
  s.resetVotes = (s.resetVotes ?? []).map((id) => (id === oldId ? newId : id));
}

// Gleiches Gerät, anderer Name (nur in der Lobby)
export function rename(s, pid, name) {
  const p = P(s, pid);
  if (!p || nameKey(p.name) === nameKey(name)) { if (p) p.name = name; return; }
  if (s.phase !== "lobby") fail("Während der Runde kannst du den Namen nicht wechseln.");
  if (findByName(s, name)) fail(`${name} sitzt schon am Tisch.`);
  log(s, `${p.name} heißt jetzt ${name}.`);
  p.name = name;
  s.resetVotes = [];
}

// Kakis zurücksetzen – nur wenn alle am Tisch dafür sind. Gibt true zurück, sobald es einstimmig ist.
export function voteReset(s, pid, on) {
  const p = P(s, pid);
  if (!p || p.gone) fail("Nur wer am Tisch sitzt, kann abstimmen.");
  if (s.phase !== "lobby" && s.phase !== "over") fail("Abstimmen geht nur zwischen den Runden.");
  const votes = new Set(s.resetVotes ?? []);
  if (on) votes.add(pid); else votes.delete(pid);
  const voters = s.players.filter((x) => !x.gone);
  s.resetVotes = [...votes].filter((id) => voters.some((x) => x.id === id));
  if (on && voters.length >= RULES.MIN_PLAYERS && voters.every((x) => votes.has(x.id))) {
    s.resetVotes = [];
    s.pendingReset = groupNames(s);
    log(s, "🧽 Alle waren dafür – die Kakis stehen wieder auf 0.", "big");
    return true;
  }
  log(s, on ? `${p.name} will die Kakis zurücksetzen (${s.resetVotes.length}/${voters.length}).` : `${p.name} will die Kakis doch behalten.`);
  return false;
}

export function leave(s, pid) {
  if (s.phase !== "lobby") fail("Während des Spiels kannst du nicht aufstehen.");
  const i = s.players.findIndex((p) => p.id === pid);
  if (i < 0) return;
  const [p] = s.players.splice(i, 1);
  s.resetVotes = [];
  log(s, `${p.name} ist gegangen.`);
  if (s.hostId === pid) s.hostId = s.players[0]?.id ?? null;
}

export function kick(s, by, target) {
  if (by !== s.hostId) fail("Nur der Gastgeber kann Spieler entfernen.");
  if (target === by) fail("Du kannst dich nicht selbst entfernen.");
  const t = P(s, target);
  if (!t) return;
  if (s.phase === "lobby") { s.players = s.players.filter((p) => p.id !== target); s.resetVotes = []; log(s, `${t.name} wurde entfernt.`); return; }
  if (t.gone) return;
  const wasCurrent = s.phase === "playing" && cur(s).id === target;
  t.gone = true;
  s.resetVotes = [];
  s.burned.push(...t.hand, ...ups(t), ...downs(t));
  t.hand = []; t.up = [null, null, null]; t.down = [null, null, null];
  log(s, `${t.name} wurde vom Gastgeber aus der Runde genommen.`);
  if (s.phase === "swap") return maybeStart(s);
  if (s.phase === "playing") {
    if (checkOver(s)) return;
    if (wasCurrent) advance(s, 0);
  }
}

export function startRound(s, by) {
  if (by !== s.hostId) fail("Nur der Gastgeber kann starten.");
  if (s.phase === "swap" || s.phase === "playing") fail("Die Runde läuft schon.");
  for (const p of s.players) p.gone = false;
  if (s.players.length < RULES.MIN_PLAYERS) fail(`Mindestens ${RULES.MIN_PLAYERS} Spieler nötig.`);
  const deck = [];
  const decks = s.settings?.decks === 2 ? 2 : 1;
  for (let d = 0; d < decks; d++) {
    for (const su of SUITS) for (const r of RANKS) deck.push({ id: s.nextId++, r, s: su });
    if (s.settings?.jokers !== false) for (const su of ["♥", "♠", "♦", "♣"]) deck.push({ id: s.nextId++, r: "X", s: su }); // 4 Joker (2 rot, 2 schwarz)
  }
  s.deck = shuffle(deck);
  for (const p of s.players) {
    p.down = s.deck.splice(0, RULES.TABLE);
    p.up = s.deck.splice(0, RULES.TABLE);
    p.hand = s.deck.splice(0, RULES.HAND);
    p.ready = false; p.out = false; p.place = null; p.nat = null; // Land wird jede Runde neu gewählt
  }
  s.pile = []; s.burned = []; s.order = []; s.last = null; s.dir = 1;
  if (!s.settings) s.settings = defaultSettings();
  s.round++;
  s.phase = "swap";
  log(s, `Runde ${s.round}${decks === 2 ? " (doppeltes Deck)" : ""}: Tausch deine besten Karten nach vorne!`, "big");
}

export function backToLobby(s, by) {
  if (by !== s.hostId) fail("Nur der Gastgeber kann das.");
  s.phase = "lobby"; s.round = 0; s.starter = null;
  s.deck = []; s.pile = []; s.burned = []; s.order = []; s.last = null;
  for (const p of s.players) Object.assign(p, { hand: [], up: [], down: [], ready: false, out: false, place: null, gone: false, shitheads: 0 });
  log(s, "Zurück in der Lobby.");
}

export function setRules(s, by, raw) {
  if (by !== s.hostId) fail("Nur der Gastgeber kann die Regeln ändern.");
  if (s.phase !== "lobby" && s.phase !== "over") fail("Regeln kann man nur zwischen den Runden ändern.");
  s.settings = cleanSettings(raw);
}

// ---------------------------------------------------------------- Tauschphase

export function swapCards(s, pid, handId, upId) {
  if (s.phase !== "swap") fail("Tauschen geht nur vor dem Start.");
  const p = P(s, pid);
  if (!p || p.gone) fail("Du spielst nicht mit.");
  if (p.ready) fail("Du bist schon bereit.");
  const hi = p.hand.findIndex((c) => c.id === handId);
  const ui = p.up.findIndex((c) => c && c.id === upId);
  if (hi < 0 || ui < 0) fail("Wähle eine Handkarte und eine offene Karte.");
  [p.hand[hi], p.up[ui]] = [p.up[ui], p.hand[hi]];
}

// Land für diese Runde: bestimmt Aussehen der Figur und Sprache der Schnellchats
export const NATS = ["it", "at", "de"];
export function setNat(s, pid, nat) {
  const p = P(s, pid);
  if (!p || p.gone) fail("Du spielst nicht mit.");
  if (!NATS.includes(nat)) fail("Unbekanntes Land.");
  if (s.phase === "playing") fail("Das Land wählt man vor der Runde.");
  p.nat = nat;
}

export function setReady(s, pid, ready = true) {
  if (s.phase !== "swap") fail("Gerade gibt es nichts vorzubereiten.");
  const p = P(s, pid);
  if (!p || p.gone) fail("Du spielst nicht mit.");
  if (ready && !p.nat) fail("Wähl zuerst dein Land: Italien, Österreich oder Deutschland.");
  p.ready = !!ready;
  if (p.ready) log(s, `${p.name} ist bereit.`);
  maybeStart(s);
}

function maybeStart(s) {
  const act = s.players.filter((p) => !p.gone);
  if (act.length < 2 || !act.every((p) => p.ready)) return;
  s.phase = "playing";
  let i = s.players.findIndex((p) => p.id === s.starter && !p.gone);
  if (i < 0) i = s.players.indexOf(act[rnd(act.length)]);
  s.current = i;
  log(s, `Los geht's! ${cur(s).name} fängt an.`, "big");
}

// ---------------------------------------------------------------- Spielen

function assertTurn(s, pid) {
  if (s.phase !== "playing") fail("Gerade läuft keine Runde.");
  if (cur(s).id !== pid) fail("Du bist nicht dran.");
}

function refill(s, p) {
  let n = 0;
  while (p.hand.length < RULES.HAND && s.deck.length) { p.hand.push(s.deck.shift()); n++; }
  return n;
}

function nextIndex(s, from) {
  const n = s.players.length;
  for (let k = 1; k <= n; k++) {
    const i = (((from + k * (s.dir || 1)) % n) + n) % n;
    if (inGame(s.players[i])) return i;
  }
  return from;
}

function advance(s, skip) {
  let i = nextIndex(s, s.current);
  if (skip) {
    const skipped = s.players[i];
    i = nextIndex(s, i);
    if (skipped.id !== cur(s).id) log(s, `⏭ ${skipped.name} setzt aus.`, "skip");
  }
  s.current = i;
}

function checkOver(s) {
  const left = s.players.filter(inGame);
  if (left.length > 1) return false;
  const loser = left[0];
  s.phase = "over";
  if (loser) {
    loser.place = s.order.length + 1;
    loser.shitheads++;
    s.starter = loser.id;
    const names = groupNames(s);
    const places = Object.fromEntries(s.players.filter((p) => !p.gone && p.place).map((p) => [p.name, p.place]));
    if (names.length >= RULES.MIN_PLAYERS) s.pendingRecord = { names, loser: loser.name, places };
    log(s, `💩 ${loser.name} ist der Shithead!`, "win");
  }
  return true;
}

const fourOnTop = (pile) => pile.length >= 4 && pile.slice(-4).every((c) => c.r === pile[pile.length - 1].r);

function afterPlay(s, p, rank) {
  const fn = fnOf(rank, s.settings);
  const burn = fn === "burn" || (s.settings.four && fourOnTop(s.pile));
  if (burn) {
    s.burned.push(...s.pile);
    s.pile = [];
    log(s, fn === "burn" ? `🔥 Verbrannt! ${p.name} ist nochmal dran.` : `🔥 Vier ${rankName(rank)}! Verbrannt – ${p.name} ist nochmal dran.`, "burn");
  }
  if (!cardCount(p) && !s.deck.length) {
    p.out = true;
    s.order.push(p.id);
    p.place = s.order.length;
    log(s, `🎉 ${p.name} ist fertig – Platz ${p.place}!`, "good");
    if (checkOver(s)) return;
    return advance(s, !burn && turnEffect(s, fn));
  }
  if (burn) {
    // Nochmal dran – nur wenn die Hand leer ist, wird schon jetzt nachgezogen
    if (!p.hand.length) refill(s, p);
    return;
  }
  refill(s, p);
  advance(s, turnEffect(s, fn));
}

// Aussetzen / Richtungswechsel. Gibt true zurück, wenn der Nächste übersprungen wird.
function turnEffect(s, fn) {
  if (fn === "skip") return true;
  if (fn === "reverse") {
    s.dir *= -1;
    const two = s.players.filter(inGame).length === 2;
    log(s, two ? "🔄 Richtungswechsel – zu zweit heißt das: nochmal dran!" : `🔄 Richtungswechsel!`, "skip");
    return two; // zu zweit wirkt die Umkehr wie Aussetzen
  }
  return false;
}

export function play(s, pid, ids) {
  assertTurn(s, pid);
  const p = cur(s);
  const src = sourceOf(p);
  if (src === "down") fail("Jetzt kommen die verdeckten Karten – tippe eine an.");
  if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length) fail("Wähle eine Karte.");
  const pool = src === "hand" ? p.hand : p.up;
  const cards = ids.map((id) => pool.find((c) => c && c.id === id));
  if (cards.some((c) => !c)) fail(src === "up" ? "Erst die Hand, dann die offenen Karten." : "Diese Karte hast du nicht auf der Hand.");
  const rank = cards[0].r;
  if (cards.some((c) => c.r !== rank)) fail("Mehrere Karten nur, wenn sie gleich sind.");
  if (!canPlay(rank, s.pile, s.settings)) fail("Die passt nicht.");
  for (const c of cards) {
    if (src === "hand") p.hand.splice(p.hand.indexOf(c), 1);
    else p.up[p.up.indexOf(c)] = null;
    s.pile.push(c);
  }
  mark(s, "play", pid, { ids: cards.map((c) => c.id), src });
  log(s, `${p.name} legt ${cards.length > 1 ? `${cards.length}× ` : ""}${rankName(rank)}${src === "up" ? " (offen)" : ""}.`, "play");
  afterPlay(s, p, rank);
}

export function playDown(s, pid, idx) {
  assertTurn(s, pid);
  const p = cur(s);
  if (sourceOf(p) !== "down") fail("Erst die Hand und die offenen Karten.");
  const c = p.down[idx];
  if (!c) fail("Da liegt keine Karte.");
  p.down[idx] = null;
  if (canPlay(c.r, s.pile, s.settings)) {
    s.pile.push(c);
    mark(s, "play", pid, { ids: [c.id], src: "down", idx });
    log(s, `🎲 ${p.name} deckt ${cardName(c)} auf – passt!`, "play");
    afterPlay(s, p, c.r);
  } else {
    const n = s.pile.length;
    p.hand.push(...s.pile, c);
    s.pile = [];
    mark(s, "pickup", pid, { reveal: c, idx });
    log(s, `🎲 ${p.name} deckt ${cardName(c)} auf – passt nicht! Nimmt ${n + 1} ${plural(n + 1, "Karte", "Karten")} auf.`, "bad");
    advance(s, false);
  }
}

export function pickUp(s, pid) {
  assertTurn(s, pid);
  const p = cur(s);
  const src = sourceOf(p);
  if (src === "down") fail("Tippe eine deiner verdeckten Karten an.");
  const pool = src === "hand" ? p.hand : ups(p);
  if (pool.some((c) => canPlay(c.r, s.pile, s.settings))) fail("Du kannst noch legen.");
  if (!s.pile.length) fail("Der Stapel ist leer.");
  const n = s.pile.length;
  p.hand.push(...s.pile);
  s.pile = [];
  mark(s, "pickup", pid);
  log(s, `😩 ${p.name} muss ${n} ${plural(n, "Karte", "Karten")} aufnehmen.`, "bad");
  advance(s, false);
}

// ---------------------------------------------------------------- Ansicht pro Spieler

export function viewFor(s, pid, online = new Set()) {
  const me = P(s, pid);
  return {
    code: s.code, phase: s.phase, hostId: s.hostId, you: pid, round: s.round,
    settings: s.settings ?? defaultSettings(), dir: s.dir ?? 1,
    players: s.players.map((p) => ({
      id: p.id, name: p.name, online: online.has(p.id), gone: p.gone, out: p.out, place: p.place,
      ready: p.ready, shitheads: p.shitheads, handCount: p.hand.length, nat: p.nat ?? null,
      up: p.up.map((c) => c ?? null),
      down: p.down.map((c) => (c ? (s.phase === "over" ? c : true) : null)),
      hand: s.phase === "over" ? p.hand : undefined,
    })),
    hand: me ? me.hand : [],
    current: s.phase === "playing" ? cur(s).id : null,
    deckCount: s.deck.length,
    pile: s.pile.slice(-8),
    pileCount: s.pile.length,
    burnedCount: s.burned.length,
    order: s.order,
    last: s.last,
    group: s.group ?? null,           // Kaki-Stand dieser Konstellation (kommt vom Server)
    votes: s.resetVotes ?? [],
    log: s.log.filter((l) => !l.to || l.to.includes(pid)).slice(-30),
    now: now(),
  };
}

// Keine Zeitlimits in diesem Spiel – Timer-Schnittstelle für den Server
export const nextDeadline = () => null;
export const tick = () => false;
