import { test } from "node:test";
import assert from "node:assert/strict";
import * as G from "./sh-game.js";
import { canPlay as cp, requirement as rq, defaultSettings } from "./sh-cards.js";
const CFG = defaultSettings();
const canPlay = (r, pile, cfg = CFG) => cp(r, pile, cfg);
const requirement = (pile, cfg = CFG) => rq(pile, cfg);

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const c = (r, id) => ({ id: id ?? 10000 + Math.floor(Math.random() * 1e6), r, s: "♠" });
const total = (s) => s.deck.length + s.pile.length + s.burned.length
  + s.players.reduce((a, p) => a + p.hand.length + p.up.filter(Boolean).length + p.down.filter(Boolean).length, 0);

function setup(n) {
  const s = G.createRoom("T");
  for (let i = 0; i < n; i++) G.addPlayer(s, "player" + i + "xxxx", "P" + i);
  G.startRound(s, s.hostId);
  return s;
}
function startPlaying(s) { for (const p of s.players) { G.setNat(s, p.id, "de"); G.setReady(s, p.id); } }

function simulate(n, cfg) {
  const s = G.createRoom("T");
  for (let i = 0; i < n; i++) G.addPlayer(s, "player" + i + "xxxx", "P" + i);
  if (cfg) G.setRules(s, s.hostId, cfg);
  G.startRound(s, s.hostId);
  // zufällig tauschen
  for (const p of s.players) if (Math.random() < .7) G.swapCards(s, p.id, p.hand[0].id, p.up[1].id);
  startPlaying(s);
  for (let step = 0; step < 3000 && s.phase === "playing"; step++) {
    const p = s.players[s.current];
    const src = G.sourceOf(p);
    if (src === "down") {
      const idx = pick(p.down.map((x, i) => (x ? i : -1)).filter((i) => i >= 0));
      G.playDown(s, p.id, idx);
    } else {
      const pool = src === "hand" ? p.hand : p.up.filter(Boolean);
      const ok = pool.filter((x) => canPlay(x.r, s.pile, s.settings));
      if (!ok.length) G.pickUp(s, p.id);
      else {
        // niedrigste passende Karte, ggf. alle gleichen
        ok.sort((a, b) => "2345678910JQKA".indexOf(a.r) - "2345678910JQKA".indexOf(b.r));
        const r = Math.random() < .3 ? pick(ok).r : ok[0].r;
        const same = pool.filter((x) => x.r === r);
        G.play(s, p.id, (Math.random() < .6 ? same : [same[0]]).map((x) => x.id));
      }
    }
    assert.equal(total(s), (52 + (s.settings.jokers !== false ? 4 : 0)) * (s.settings.decks === 2 ? 2 : 1), "Karten dürfen nicht verschwinden");
    if (s.phase === "playing") assert.ok(!s.players[s.current].out, "Aktueller Spieler darf nicht fertig sein");
    for (const q of s.players) if (s.deck.length && !q.out && s.players[s.current] !== q) assert.ok(q.hand.length >= 3, "mind. 3 Handkarten solange Stapel da");
  }
  return s;
}

test("viele Zufallsrunden laufen sauber durch", () => {
  let done = 0;
  for (let i = 0; i < 400; i++) {
    const s = simulate(2 + (i % 3));
    if (s.phase === "over") {
      done++;
      const places = s.players.map((p) => p.place).sort();
      assert.deepEqual(places, s.players.map((_, k) => k + 1));
      assert.equal(s.players.filter((p) => p.shitheads === 1).length, 1);
    }
  }
  assert.ok(done > 380, `nur ${done} Runden beendet`);
});

test("Regeln: 2, 3, 10 immer; 3 unsichtbar; 7 = 7 oder niedriger", () => {
  assert.ok(canPlay("4", [c("2")]));
  assert.ok(!canPlay("8", [c("9")]));
  assert.ok(canPlay("9", [c("9")]));
  assert.ok(canPlay("A", [c("K")]));
  assert.ok(canPlay("2", [c("A")]) && canPlay("3", [c("A")]) && canPlay("10", [c("A")]));
  assert.ok(!canPlay("8", [c("9"), c("3")]), "3 ist unsichtbar");
  assert.ok(canPlay("K", [c("9"), c("3")]));
  assert.ok(canPlay("5", [c("7")]) && canPlay("7", [c("7")]) && !canPlay("8", [c("7")]) && !canPlay("A", [c("7")]));
  assert.ok(!canPlay("9", [c("7"), c("3")]), "3 auf 7: weiter 7 oder niedriger");
  assert.ok(canPlay("10", [c("7")]));
  assert.ok(!canPlay("7", [c("8")]), "7 nur auf 7 oder niedriger");
  assert.equal(requirement([]).kind, "any");
});

test("10 verbrennt, Spieler ist nochmal dran, zieht erst danach nach", () => {
  const s = setup(2);
  startPlaying(s);
  const [a, b] = s.players;
  s.current = 0;
  a.hand = [c("10", 1), c("5", 2), c("6", 3)];
  s.pile = [c("K"), c("A")];
  const deckBefore = s.deck.length;
  G.play(s, a.id, [1]);
  assert.equal(s.pile.length, 0);
  assert.equal(s.players[s.current].id, a.id);
  assert.equal(a.hand.length, 2, "kein Nachziehen vor dem nächsten Legen");
  assert.equal(s.deck.length, deckBefore);
  G.play(s, a.id, [2]);
  assert.equal(a.hand.length, 3, "jetzt aufgefüllt");
  assert.equal(s.players[s.current].id, b.id);
});

test("Vier gleiche verbrennen", () => {
  const s = setup(2);
  startPlaying(s);
  const [a] = s.players;
  s.current = 0;
  a.hand = [c("6", 1), c("6", 2), c("9", 3)];
  s.pile = [c("6"), c("6")];
  G.play(s, a.id, [1, 2]);
  assert.equal(s.pile.length, 0);
  assert.equal(s.players[s.current].id, a.id);
});

test("8: genau einer setzt aus – auch bei mehreren 8en", () => {
  const s = setup(3);
  startPlaying(s);
  const [a, b, d] = s.players;
  s.current = 0;
  a.hand = [c("8", 1), c("8", 2), c("4", 3)];
  s.pile = [];
  G.play(s, a.id, [1, 2]);
  assert.equal(s.players[s.current].id, d.id);
  assert.notEqual(s.players[s.current].id, b.id);
});

test("Nicht bedienen → Stapel aufnehmen, dann ist der Nächste dran", () => {
  const s = setup(2);
  startPlaying(s);
  const [a, b] = s.players;
  s.current = 0;
  a.hand = [c("4", 1), c("5", 2), c("6", 3)];
  s.pile = [c("K"), c("A")];
  assert.throws(() => G.play(s, a.id, [1]), /passt nicht/);
  G.pickUp(s, a.id);
  assert.equal(a.hand.length, 5);
  assert.equal(s.players[s.current].id, b.id);
  // aufnehmen geht nicht, wenn man legen kann
  b.hand = [c("2", 7), c("5", 8), c("6", 9)];
  s.pile = [c("K")];
  assert.throws(() => G.pickUp(s, b.id), /noch legen/);
});

test("Verdeckte Karte passt nicht → Stapel + Karte auf die Hand", () => {
  const s = setup(2);
  startPlaying(s);
  const [a, b] = s.players;
  s.current = 0; s.deck = [];
  a.hand = []; a.up = [null, null, null]; a.down = [c("4", 1), c("9", 2), null];
  s.pile = [c("K")];
  G.playDown(s, a.id, 0);
  assert.equal(a.hand.length, 2);
  assert.equal(s.pile.length, 0);
  assert.equal(s.players[s.current].id, b.id);
});

test("Tauschen vor dem Start", () => {
  const s = setup(2);
  const a = s.players[0];
  const h = a.hand[0], u = a.up[2];
  G.swapCards(s, a.id, h.id, u.id);
  assert.equal(a.up[2], h); assert.ok(a.hand.includes(u));
  assert.equal(s.phase, "swap");
  startPlaying(s);
  assert.equal(s.phase, "playing");
  assert.throws(() => G.swapCards(s, a.id, a.hand[0].id, a.up[0].id));
});

test("Zufallsrunden auch mit umgestellten Regeln", () => {
  const cfgs = [
    { fx: {}, four: false },
    { fx: { "5": { fn: "burn", on: true }, K: { fn: "lower", on: true }, "4": { fn: "reverse", on: true }, A: { fn: "invisible", on: true } }, four: true },
    { fx: { "2": { fn: "reset", on: false }, "9": { fn: "reverse", on: true } }, four: true },
  ];
  for (let i = 0; i < 300; i++) {
    const s = simulate(2 + (i % 3), cfgs[i % 3]);
    if (s.phase === "over") assert.equal(s.players.filter((p) => p.shitheads === 1).length, 1);
  }
});

test("Einstellungen: Funktion ausschalten und umverteilen", () => {
  const off = { fx: { "8": { fn: "skip", on: false }, "10": { fn: "burn", on: true }, "5": { fn: "lower", on: true } }, four: false };
  assert.ok(!cp("2", [c("A")], off), "2 ohne Funktion geht nicht mehr immer");
  assert.ok(cp("10", [c("A")], off));
  assert.ok(cp("4", [c("5")], off) && !cp("6", [c("5")], off), "5 = gleich oder niedriger");
  const s = setup(3);
  assert.throws(() => G.setRules(s, s.players[1].id, off), /Gastgeber/);
});

test("9 = Richtungswechsel; zu zweit nochmal dran; Vierling verbrennt trotzdem", () => {
  let s = setup(3);
  startPlaying(s);
  let [a, b, d] = s.players;
  s.current = 0;
  a.hand = [c("9", 1), c("4", 2), c("5", 3)];
  s.pile = [];
  G.play(s, a.id, [1]);
  assert.equal(s.players[s.current].id, d.id, "Richtung gedreht: der vorherige ist dran");
  // zu zweit
  s = setup(2);
  startPlaying(s);
  [a, b] = s.players;
  s.current = 0;
  a.hand = [c("9", 1), c("4", 2), c("5", 3)];
  s.pile = [];
  G.play(s, a.id, [1]);
  assert.equal(s.players[s.current].id, a.id, "zu zweit wieder dran");
  // vier 9en verbrennen
  a.hand = [c("9", 11), c("9", 12), c("9", 13), c("6", 14)];
  s.pile = [c("9")];
  G.play(s, a.id, [11, 12, 13]);
  assert.equal(s.pile.length, 0);
  assert.equal(s.players[s.current].id, a.id);
});

test("Doppeltes Deck: 104 Karten, jede 8×, bis zu 6 Spieler", () => {
  for (let i = 0; i < 150; i++) {
    const n = 2 + (i % 5); // 2–6 Spieler
    const s = simulate(n, { fx: { "2": { fn: "reset", on: true }, "3": { fn: "invisible", on: true }, "10": { fn: "burn", on: true }, "9": { fn: "reverse", on: true }, "8": { fn: "skip", on: true }, "7": { fn: "lower", on: true } }, four: true, decks: 2 });
    if (s.phase === "over") assert.equal(s.players.filter((p) => p.shitheads === 1).length, 1);
  }
  const s = G.createRoom("T");
  for (let i = 0; i < 6; i++) G.addPlayer(s, "player" + i + "xxxx", "P" + i);
  assert.throws(() => G.addPlayer(s, "player7xxxxx", "P7"), /voll/);
  G.setRules(s, s.hostId, { fx: {}, four: true, decks: 2 });
  G.startRound(s, s.hostId);
  const all = [...s.deck, ...s.players.flatMap((p) => [...p.hand, ...p.up, ...p.down])];
  assert.equal(all.length, 104 + 8, "104 Karten + 8 Joker");
  assert.equal(all.filter((c) => c.r === "A").length, 8);
  assert.equal(all.filter((c) => c.r === "X").length, 8);
  assert.equal(new Set(all.map((c) => c.id)).size, 112, "jede Karte hat eine eigene ID");
});

test("Joker: 4 pro Deck, abschaltbar, Funktion einstellbar", () => {
  let s = G.createRoom("T");
  for (let i = 0; i < 3; i++) G.addPlayer(s, "player" + i + "xxxx", "P" + i);
  G.startRound(s, s.hostId);
  assert.equal(total(s), 56);
  s = G.createRoom("T");
  for (let i = 0; i < 3; i++) G.addPlayer(s, "player" + i + "xxxx", "P" + i);
  G.setRules(s, s.hostId, { fx: {}, four: true, decks: 1, jokers: false });
  G.startRound(s, s.hostId);
  assert.equal(total(s), 52);
  // Standard: Joker unsichtbar → geht immer, darunter gilt weiter
  assert.ok(canPlay("X", [c("A")]));
  assert.ok(!canPlay("8", [c("9"), c("X")]));
  // Joker ohne Funktion = höchste Karte
  const none = { fx: {}, four: true };
  assert.ok(cp("X", [c("A")], none) && !cp("A", [c("X")], none));
});

// ---------------------------------------------------------------- Konten & Kakis
test("Konto: Name ist pro Tisch nur einmal da (Groß-/Kleinschreibung egal)", () => {
  const s = G.createRoom("T");
  G.addPlayer(s, "aaaaaaaa1", "Raffi"); G.addPlayer(s, "aaaaaaaa2", "Demi");
  assert.throws(() => G.addPlayer(s, "aaaaaaaa3", "raffi"), /sitzt schon/);
  assert.equal(s.players.length, 2);
});

test("Kakis: Abstimmen zum Zurücksetzen nur einstimmig", () => {
  const s = G.createRoom("T");
  G.addPlayer(s, "cccccccc1", "Raffi"); G.addPlayer(s, "cccccccc2", "Demi"); G.addPlayer(s, "cccccccc3", "Lauren");
  assert.equal(G.voteReset(s, "cccccccc1", true), false);
  assert.equal(G.voteReset(s, "cccccccc2", true), false);
  assert.deepEqual(s.resetVotes.sort(), ["cccccccc1", "cccccccc2"]);
  G.voteReset(s, "cccccccc2", false);
  assert.deepEqual(s.resetVotes, ["cccccccc1"]);
  // Neuer Spieler → Stimmen verfallen (andere Besetzung)
  G.addPlayer(s, "cccccccc4", "Lukas");
  assert.deepEqual(s.resetVotes, []);
  G.leave(s, "cccccccc4");
  for (const id of ["cccccccc1", "cccccccc2"]) G.voteReset(s, id, true);
  assert.equal(G.voteReset(s, "cccccccc3", true), true);
  assert.deepEqual(s.pendingReset.sort(), ["Demi", "Lauren", "Raffi"]);
  assert.deepEqual(s.resetVotes, []);
  G.startRound(s, "cccccccc1");
  assert.throws(() => G.voteReset(s, "cccccccc1", true), /zwischen den Runden/);
});

test("Kakis: Shithead wird mit Namen für die Besetzung vermerkt", () => {
  let unfinished = 0;
  for (let k = 0; k < 20; k++) {
    const s = G.createRoom("T");
    G.addPlayer(s, "dddddddd1", "Raffi"); G.addPlayer(s, "dddddddd2", "Demi"); G.addPlayer(s, "dddddddd3", "Lauren");
    G.startRound(s, "dddddddd1");
    for (const p of s.players) { G.setNat(s, p.id, "it"); G.setReady(s, p.id, true); }
    let guard = 0;
    while (s.phase === "playing" && guard++ < 20000) {
      const p = s.players[s.current];
      const v = G.viewFor(s, p.id);
      const pool = p.hand.length ? p.hand : p.up.filter(Boolean);
      const okAll = pool.filter((c) => canPlay(c.r, s.pile, s.settings));
      const ok = okAll[Math.floor(Math.random() * okAll.length)];
      if (ok) G.play(s, p.id, [ok.id]);
      else if (!pool.length) G.playDown(s, p.id, p.down.findIndex(Boolean));
      else G.pickUp(s, p.id);
    }
    if (s.phase !== "over") { unfinished++; continue; } // zwei Zufalls-Bots können ewig Stapel aufnehmen
    const loser = s.players.find((p) => p.place === 3);
    assert.deepEqual(s.pendingRecord.names, ["Raffi", "Demi", "Lauren"]);
    assert.equal(s.pendingRecord.loser, loser.name);
    // alle Plätze 1–3 genau einmal, der Shithead ist Platz 3
    assert.deepEqual(Object.values(s.pendingRecord.places).sort(), [1, 2, 3]);
    assert.equal(s.pendingRecord.places[loser.name], 3);
    assert.equal(G.currentGroupKey(s), "demi|lauren|raffi");
  }
  assert.ok(unfinished <= 5, "zu viele Partien nicht fertig geworden");
});

test("Konto: gleicher Name auf neuem Gerät übernimmt den Platz", () => {
  const s = G.createRoom("T");
  G.addPlayer(s, "eeeeeeee1", "Raffi"); G.addPlayer(s, "eeeeeeee2", "Demi");
  G.startRound(s, "eeeeeeee1");
  const hand = s.players[0].hand.map((c) => c.id);
  G.rebind(s, "eeeeeeee1", "ffffffff9");
  assert.equal(s.hostId, "ffffffff9");
  assert.deepEqual(G.viewFor(s, "ffffffff9").hand.map((c) => c.id), hand);
  assert.throws(() => G.rebind(s, "eeeeeeee2", "ffffffff9"), /schon/);
  // Umbenennen nur in der Lobby
  assert.throws(() => G.rename(s, "eeeeeeee2", "Lauren"), /Runde/);
  G.backToLobby(s, "ffffffff9");
  G.rename(s, "eeeeeeee2", "Lauren");
  assert.equal(s.players[1].name, "Lauren");
  assert.throws(() => G.rename(s, "eeeeeeee2", "RAFFI"), /sitzt schon/);
});
