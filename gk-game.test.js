import { test } from "node:test";
import assert from "node:assert/strict";
import * as G from "./gk-game.js";
import { deckSpec, maxRounds, defaultSettings, winnerIndex, legalIds, roundPoints, hasBomb, trumpFrom } from "./gk-cards.js";

const NONE = { specials: { shift: false, dragonFairy: false, bomb: false, wolf: false, juggler: false, cloud: false }, rounds: 0, noEven: false };
function seeded(seed) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
const n = (s, v, id = s + v) => ({ id, k: "num", s, v });
const sp = (k, id = k) => ({ id, k });
const T = (...cards) => cards.map((c, i) => (c.card ? c : { pid: "p" + i, card: c }));

test("Deck: 60 Karten + 7 Sonderkarten, Rundenzahl", () => {
  assert.equal(deckSpec(defaultSettings()).length, 67);
  assert.equal(deckSpec(NONE).length, 60);
  assert.deepEqual([2, 3, 4, 5, 6].map((k) => maxRounds(k, defaultSettings())), [33, 22, 16, 13, 11]);
  assert.deepEqual([2, 3, 4, 5, 6].map((k) => maxRounds(k, NONE)), [30, 20, 15, 12, 10]);
  // Glaskugel Standard: Sonderkarten-Schalter werden ignoriert
  const std = { ...defaultSettings(), standard: true };
  assert.equal(deckSpec(std).length, 60);
  assert.deepEqual([2, 3, 4, 5, 6].map((k) => maxRounds(k, std)), [30, 20, 15, 12, 10]);
  const cards = deckSpec(std);
  assert.equal(cards.filter((c) => c.k === "Z").length, 4);
  assert.equal(cards.filter((c) => c.k === "N").length, 4);
  assert.equal(cards.filter((c) => c.k === "num").length, 52);
  assert.equal(maxRounds(4, { ...defaultSettings(), rounds: 8 }), 8);
});

test("Trumpf aus der aufgedeckten Karte", () => {
  assert.equal(trumpFrom(n("rot", 5)), "rot");
  for (const k of ["Z", "shift", "dragon", "wolf", "juggler", "cloud"]) assert.equal(trumpFrom(sp(k)), "choose", k);
  for (const k of ["N", "fairy", "bomb"]) assert.equal(trumpFrom(sp(k)), null, k);
});

test("Stichwertung", () => {
  // Zauberer gewinnt, der erste von mehreren
  assert.equal(winnerIndex(T(n("rot", 13), sp("Z", 1), sp("Z", 2)), "blau"), 1);
  // Drache schlägt Zauberer, Fee schlägt Drache
  assert.equal(winnerIndex(T(sp("Z"), sp("dragon"), n("rot", 3)), null), 1);
  assert.equal(winnerIndex(T(sp("dragon"), n("rot", 3), sp("fairy")), null), 2);
  // Fee verliert sonst immer, auch gegen Narren
  assert.equal(winnerIndex(T(sp("fairy"), sp("N")), null), 1);
  // Höchster Trumpf, sonst höchste ausgespielte Farbe
  assert.equal(winnerIndex(T(n("rot", 13), n("blau", 2), n("blau", 9)), "blau"), 2);
  assert.equal(winnerIndex(T(n("rot", 4), n("gelb", 13), n("rot", 11)), "blau"), 2);
  // Nur Narren: erster Narr
  assert.equal(winnerIndex(T(sp("N", 1), sp("N", 2), sp("N", 3)), "rot"), 0);
  // Narr vorne → erste Zahl bestimmt die Farbe
  assert.equal(winnerIndex(T(sp("N"), n("gelb", 3), n("rot", 12)), "blau"), 1);
  // Gestaltenwandler als Zauberer / als Narr
  assert.equal(winnerIndex(T(n("rot", 13), { pid: "x", card: sp("shift"), as: "Z" }), "rot"), 1);
  assert.equal(winnerIndex(T(n("rot", 2), { pid: "x", card: sp("shift"), as: "N" }), "rot"), 0);
  // Jongleur 7½ in angesagter Farbe, Wolke 9¾
  assert.equal(winnerIndex(T(n("rot", 7), { pid: "x", card: sp("juggler"), s: "rot" }, n("rot", 6)), null), 1);
  assert.equal(winnerIndex(T(n("rot", 8), { pid: "x", card: sp("juggler"), s: "rot" }), null), 0);
  assert.equal(winnerIndex(T(n("gelb", 13), { pid: "x", card: sp("cloud"), s: "blau" }), "blau"), 1);
  assert.equal(winnerIndex(T(n("blau", 10), { pid: "x", card: sp("cloud"), s: "blau" }), "blau"), 0);
  // Bombe: wer hätte ohne sie gewonnen?
  const b = T(sp("bomb"), n("rot", 5), n("rot", 9));
  assert.ok(hasBomb(b));
  assert.equal(winnerIndex(b, null), 2);
});

test("Bedienen", () => {
  const hand = [n("rot", 2), n("blau", 9), sp("Z"), sp("cloud")];
  assert.deepEqual([...legalIds(hand, T(n("rot", 10)))].sort(), ["Z", "cloud", "rot2"].sort());
  assert.equal(legalIds(hand, T(n("gelb", 10))).size, 4, "Farbe nicht da → alles erlaubt");
  assert.equal(legalIds(hand, T(sp("Z", "z1"))).size, 4, "Zauberer vorne → frei");
  assert.equal(legalIds(hand, T(sp("dragon"), n("blau", 3))).size, 4, "Drache vorne → frei");
  assert.equal(legalIds(hand, T(sp("N"), n("blau", 3))).size, 3, "Narr vorne, dann Blau → Blau bedienen");
  assert.equal(legalIds(hand, T({ pid: "x", card: sp("juggler"), s: "rot" })).size, 3, "Jongleur Rot vorne → Rot bedienen");
  assert.equal(legalIds(hand, []).size, 4);
});

test("Punkte", () => {
  assert.equal(roundPoints(3, 3), 50);
  assert.equal(roundPoints(2, 3), -10);
  assert.equal(roundPoints(4, 2), -20);
  assert.equal(roundPoints(0, 0), 20);
});

function room(k = 3, settings) {
  const s = G.createRoom("T");
  for (let i = 0; i < k; i++) G.addPlayer(s, "p" + i, "Spieler" + i);
  if (settings) s.settings = settings;
  return s;
}
// Spielt bis zur angegebenen Phase mit Computer-Spielern
function runBots(s, rnd, until = () => false) {
  let guard = 0;
  while (s.phase !== "over" && !until(s) && guard++ < 100000) {
    if (s.pause) { G.tick(s, Infinity); continue; }
    if (s.phase === "roundEnd") { G.ready(s, s.hostId, true, rnd); continue; }
    if (!G.botStep(s, rnd)) throw new Error("hängt in Phase " + s.phase);
  }
}

test("Komplette Spiele mit 2–6 Spielern, mit und ohne Sonderkarten: keine Karte geht verloren", () => {
  for (const k of [2, 3, 4, 5, 6]) for (const st of [defaultSettings(), NONE, { ...defaultSettings(), standard: true }]) for (let seed = 1; seed <= 6; seed++) {
    const rnd = seeded(seed * 31 + k);
    const s = room(k, st);
    for (const p of s.players) p.bot = true;
    G.startGame(s, s.hostId, rnd);
    let lastRound = 0;
    let guard = 0;
    while (s.phase !== "over" && guard++ < 100000) {
      if (s.round !== lastRound) {
        lastRound = s.round;
        assert.ok(s.players.every((p) => p.hand.length === s.round));
        const all = [...s.players.flatMap((p) => p.hand), ...(s.trumpCard ? [s.trumpCard] : [])].map((c) => c.id);
        assert.equal(new Set(all).size, all.length, "doppelte Karte");
      }
      if (s.pause) { G.tick(s, Infinity); continue; }
      if (s.phase === "roundEnd") {
        const h = s.history.at(-1);
        const sum = Object.values(h.rows).reduce((a, r) => a + r.tricks, 0);
        assert.ok(sum <= s.round, "zu viele Stiche");
        G.ready(s, s.hostId, true, rnd); continue;
      }
      assert.ok(G.botStep(s, rnd), "hängt in " + s.phase);
    }
    assert.equal(s.phase, "over");
    assert.equal(s.history.length, maxRounds(k, st));
    for (const p of s.players) assert.equal(p.score, s.history.reduce((a, h) => a + h.rows[p.id].delta, 0));
  }
});

test("Bombe: niemand bekommt den Stich, der Beinahe-Gewinner spielt aus", () => {
  const s = room(3);
  G.startGame(s, "p0", seeded(5));
  // feste Runde bauen
  Object.assign(s, { phase: "play", round: 2, trump: "rot", trick: [], tricksPlayed: 0, current: 0, leader: 0 });
  s.players[0].hand = [sp("bomb", 101), n("gelb", 1, 102)];
  s.players[1].hand = [n("blau", 5, 103), n("gelb", 2, 104)];
  s.players[2].hand = [n("blau", 9, 105), n("gelb", 3, 106)];
  for (const p of s.players) { p.bid = 0; p.tricks = 0; p.won = []; }
  G.play(s, "p0", 101); G.play(s, "p1", 103); G.play(s, "p2", 105);
  assert.equal(s.lastTrick.winner, null);
  assert.ok(s.pause);
  assert.throws(() => G.play(s, "p0", 102), /eingesammelt/);
  G.tick(s, Infinity);
  assert.equal(s.players.reduce((a, p) => a + p.tricks, 0), 0);
  assert.equal(s.current, 2, "Blau 9 hätte gewonnen");
  assert.equal(s.tricksPlayed, 1);
});

test("Jongleur: jeder gibt eine Karte nach links", () => {
  const s = room(3);
  G.startGame(s, "p0", seeded(9));
  Object.assign(s, { phase: "play", round: 2, trump: null, trick: [], tricksPlayed: 0, current: 0, leader: 0 });
  s.players[0].hand = [sp("juggler", 201), n("gelb", 1, 202)];
  s.players[1].hand = [n("blau", 5, 203), n("gelb", 2, 204)];
  s.players[2].hand = [n("blau", 9, 205), n("gelb", 3, 206)];
  for (const p of s.players) { p.bid = 0; p.tricks = 0; p.won = []; }
  assert.throws(() => G.play(s, "p0", 201), /Farbe/);
  G.play(s, "p0", 201, { suit: "blau" }); G.play(s, "p1", 203); G.play(s, "p2", 205);
  G.tick(s, Infinity);
  assert.equal(s.phase, "juggle");
  G.juggle(s, "p0", 202); G.juggle(s, "p1", 204);
  assert.equal(s.phase, "juggle");
  G.juggle(s, "p2", 206);
  assert.equal(s.phase, "play");
  assert.deepEqual(s.players.map((p) => p.hand.map((c) => c.id)), [[206], [202], [204]]);
  assert.equal(s.current, 2, "Blau 9 gewinnt und spielt aus");
});

test("Jongleur im letzten Stich: kein Weitergeben", () => {
  const s = room(3);
  G.startGame(s, "p0", seeded(9));
  Object.assign(s, { phase: "play", round: 1, trump: null, trick: [], tricksPlayed: 0, current: 0, leader: 0, maxRounds: 5 });
  s.players[0].hand = [sp("juggler", 201)]; s.players[1].hand = [n("blau", 5, 203)]; s.players[2].hand = [n("blau", 9, 205)];
  for (const p of s.players) { p.bid = 0; p.tricks = 0; p.won = []; }
  G.play(s, "p0", 201, { suit: "rot" }); G.play(s, "p1", 203); G.play(s, "p2", 205);
  G.tick(s, Infinity);
  assert.equal(s.phase, "roundEnd");
});

test("Wolke: Ansage ±1, dann Wertung; mit Bombe im Stich entfällt sie", () => {
  const s = room(3);
  G.startGame(s, "p0", seeded(3));
  Object.assign(s, { phase: "play", round: 1, trump: null, trick: [], tricksPlayed: 0, current: 0, leader: 0, maxRounds: 5 });
  s.players[0].hand = [sp("cloud", 301)]; s.players[1].hand = [n("blau", 5, 303)]; s.players[2].hand = [n("blau", 9, 305)];
  s.players[0].bid = 0; s.players[1].bid = 0; s.players[2].bid = 1;
  for (const p of s.players) { p.tricks = 0; p.won = []; p.score = 0; }
  s.history = [];
  G.play(s, "p0", 301, { suit: "blau" }); G.play(s, "p1", 303); G.play(s, "p2", 305);
  G.tick(s, Infinity);
  assert.equal(s.phase, "cloud");
  assert.equal(s.cloudBy, "p0");
  assert.throws(() => G.cloud(s, "p0", -1), /0/);
  G.cloud(s, "p0", 1);
  assert.equal(s.history.at(-1).rows.p0.bid, 1);
  assert.equal(s.history.at(-1).rows.p0.delta, 30);
  assert.deepEqual(s.history.at(-1).rows.p0.cloud, { from: 0, to: 1 });

  const t = room(3);
  G.startGame(t, "p0", seeded(3));
  Object.assign(t, { phase: "play", round: 1, trump: null, trick: [], tricksPlayed: 0, current: 0, leader: 0, maxRounds: 5 });
  t.players[0].hand = [sp("cloud", 301)]; t.players[1].hand = [sp("bomb", 303)]; t.players[2].hand = [n("blau", 9, 305)];
  for (const p of t.players) { p.bid = 0; p.tricks = 0; p.won = []; }
  G.play(t, "p0", 301, { suit: "blau" }); G.play(t, "p1", 303); G.play(t, "p2", 305);
  G.tick(t, Infinity);
  assert.equal(t.phase, "roundEnd");
});

test("Werwolf: tauscht mit der Trumpfkarte und bestimmt neu (auch kein Trumpf)", () => {
  const s = room(3);
  G.startGame(s, "p0", seeded(11));
  s.players[1].hand = [sp("wolf", 401)];
  s.trumpCard = n("rot", 4, 402); s.trump = "rot";
  s.phase = "wolf"; s.current = 1;
  const v0 = G.viewFor(s, "p0");
  assert.equal(v0.current, null, "andere sehen nicht, wer den Werwolf hat");
  assert.throws(() => G.wolf(s, "p0", true, "blau"), /Werwolf/);
  G.wolf(s, "p1", true, null);
  assert.equal(s.trump, null);
  assert.equal(s.trumpCard.k, "wolf");
  assert.deepEqual(s.players[1].hand.map((c) => c.id), [402]);
  assert.equal(s.phase, "bid");
});

test("Variante: Ansagen dürfen nicht aufgehen", () => {
  const s = room(3);
  s.settings = { ...defaultSettings(), noEven: true };
  G.startGame(s, "p0", seeded(2));
  Object.assign(s, { phase: "bid", round: 3, current: 0 });
  for (const p of s.players) p.bid = null;
  G.bid(s, "p0", 1); G.bid(s, "p1", 1);
  assert.equal(G.forbiddenBid(s), 1);
  assert.throws(() => G.bid(s, "p2", 1), /aufgehen/);
  G.bid(s, "p2", 2);
  assert.equal(s.phase, "play");
});

test("Nur der Geber bestimmt den Trumpf, nur wer dran ist sagt an", () => {
  const s = room(4);
  G.startGame(s, "p0", seeded(4));
  Object.assign(s, { phase: "trump", current: 2, dealer: 2, trump: null });
  for (const p of s.players) p.hand = [];
  assert.throws(() => G.chooseTrump(s, "p1", "rot"), /Geber/);
  G.chooseTrump(s, "p2", "gruen");
  assert.equal(s.trump, "gruen");
  assert.equal(s.phase, "bid");
  assert.equal(s.current, 3);
  assert.throws(() => G.bid(s, "p0", 0), /dran/);
});

test("Entfernte Spieler spielt der Computer weiter; Rückkehr möglich", () => {
  const s = room(3);
  G.startGame(s, "p0", seeded(6));
  G.leave(s, "p1");
  assert.equal(s.players[1].bot, true);
  G.addPlayer(s, "p1", "egal");
  assert.equal(s.players[1].bot, false);
  G.kick(s, "p0", "p2");
  assert.equal(s.players[2].botReason, "kicked");
  // Gleicher Name, neues Gerät, alter Platz offline
  assert.ok(G.takeOver(s, "neu123456", "spieler1", new Set()));
  assert.equal(s.players[1].id, "neu123456");
  assert.throws(() => G.takeOver(s, "neu999999", "Spieler0", new Set(["p0"])), /online/);
});

test("Standard: Ansagen dürfen nicht aufgehen, auch in Runde 1", () => {
  assert.equal(defaultSettings().noEven, true);
  const s = room(3);
  G.startGame(s, "p0", seeded(8));
  Object.assign(s, { phase: "bid", round: 1, current: 0 });
  for (const p of s.players) p.bid = null;
  G.bid(s, "p0", 0); G.bid(s, "p1", 0);
  assert.equal(G.viewFor(s, "p2").forbidden, 1);
  assert.equal(G.viewFor(s, "p0").forbidden, null, "nur der Letzte sieht die Sperre");
  assert.throws(() => G.bid(s, "p2", 1), /aufgehen/);
  G.bid(s, "p2", 0);
  assert.equal(s.phase, "play");
  // Mehr angesagt als Stiche da sind → keine Sperre nötig
  const t = room(3);
  G.startGame(t, "p0", seeded(8));
  Object.assign(t, { phase: "bid", round: 2, current: 0 });
  for (const p of t.players) p.bid = null;
  G.bid(t, "p0", 2); G.bid(t, "p1", 1);
  assert.equal(G.forbiddenBid(t), null);
});

test("Runde 1 blind: eigene Karte verdeckt, die der anderen sichtbar", () => {
  const s = room(3);
  G.startGame(s, "p0", seeded(12));
  assert.equal(s.round, 1);
  // Werwolf wird in Runde 1 nie abgefragt
  assert.notEqual(s.phase, "wolf");
  if (s.phase === "trump") G.chooseTrump(s, G.viewFor(s, "p0").current ?? s.players[s.current].id, "rot");
  const v = G.viewFor(s, "p0");
  assert.ok(v.blind);
  assert.deepEqual(v.hand, [{ id: 0, hidden: true }], "eigene Karte bleibt verdeckt – auch die id verrät nichts");
  assert.equal(v.players.find((p) => p.id === "p0").shown, null);
  for (const p of v.players.filter((x) => x.id !== "p0")) assert.equal(p.shown.length, 1);
  // Ansagen und blind ausspielen
  for (let i = 0; i < 3; i++) { const cur = s.players[s.current]; G.bid(s, cur.id, G.forbiddenBid(s) === 0 ? 1 : 0); }
  const first = s.players[s.current];
  const real = first.hand[0];
  first.hand[0] = { id: real.id, k: "cloud" };
  G.play(s, first.id, 0);
  assert.equal(s.trick.length, 0, "Wolke braucht erst eine Farbe");
  assert.equal(G.viewFor(s, first.id).reveal, true);
  assert.equal(G.viewFor(s, first.id).hand[0].k, "cloud", "jetzt aufgedeckt");
  G.play(s, first.id, real.id, { suit: "gelb" });
  assert.equal(s.trick.length, 1);
  const second = s.players[s.current];
  G.play(s, second.id, 0);
  assert.equal(s.trick.length, 2);
  // Ab Runde 2 normal
  const t = room(3);
  G.startGame(t, "p0", seeded(3));
  t.phase = "roundEnd";
  G.ready(t, "p0", true);
  assert.equal(t.round, 2);
  const w = G.viewFor(t, "p0");
  assert.equal(w.blind, false);
  assert.equal(w.hand.length, 2);
  assert.ok(w.hand.every((c) => c.k));
  assert.ok(w.players.every((p) => p.shown === null));
  // Abschaltbar
  const u = room(3);
  u.settings = { ...defaultSettings(), blindFirst: false };
  G.startGame(u, "p0", seeded(3));
  assert.equal(G.viewFor(u, "p0").blind, false);
});

test("Zu zweit: Spiel starten, Jongleur tauscht je eine Karte", () => {
  const s = room(2);
  G.startGame(s, "p0", seeded(21));
  assert.equal(s.maxRounds, 33);
  Object.assign(s, { phase: "play", round: 2, trump: null, trick: [], tricksPlayed: 0, current: 0, leader: 0 });
  s.players[0].hand = [sp("juggler", 501), n("gelb", 1, 502)];
  s.players[1].hand = [n("blau", 5, 503), n("gelb", 2, 504)];
  for (const p of s.players) { p.bid = 0; p.tricks = 0; p.won = []; }
  G.play(s, "p0", 501, { suit: "blau" }); G.play(s, "p1", 503);
  G.tick(s, Infinity);
  assert.equal(s.phase, "juggle");
  G.juggle(s, "p0", 502); G.juggle(s, "p1", 504);
  assert.deepEqual(s.players.map((p) => p.hand.map((c) => c.id)), [[504], [502]]);
  const solo = room(1);
  assert.throws(() => G.startGame(solo, "p0"), /mindestens 2/);
});

test("Glaskugel Standard im Spiel: keine Sonderkarte wird ausgeteilt", () => {
  for (let seed = 1; seed <= 5; seed++) {
    const s = room(3, { ...defaultSettings(), standard: true });
    G.startGame(s, "p0", seeded(seed));
    s.phase = "roundEnd"; s.round = 19;
    G.ready(s, "p0", true, seeded(seed));
    assert.equal(s.round, 20);
    const all = s.players.flatMap((p) => p.hand);
    assert.equal(all.length, 60);
    assert.ok(all.every((c) => ["num", "Z", "N"].includes(c.k)));
    assert.equal(s.trumpCard, null, "letzte Runde: keine Karte übrig, kein Trumpf");
  }
});
