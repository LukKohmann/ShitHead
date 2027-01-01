import { test } from "node:test";
import assert from "node:assert/strict";
import * as G from "./zk-game.js";
import { deckValues, RULES } from "./zk-cards.js";

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const inPlay = (s) => s.deck.length + s.discard.length + (s.turn?.drawn ? 1 : 0)
  + s.players.reduce((a, p) => a + p.grid.filter(Boolean).length, 0);
const downIdx = (p) => p.grid.map((sl, i) => (sl && !sl.up ? i : -1)).filter((i) => i >= 0);
const liveIdx = (p) => p.grid.map((sl, i) => (sl ? i : -1)).filter((i) => i >= 0);
const id = (i) => "player" + i + "xxxxxx";
// Reihe 1: x 0 0 0 · Reihe 2: 1 1 1 1 · Reihe 3: −1 −1 −1 −1 → Summe x, keine gleiche Spalte
const fill = (p, x, base) => p.grid.forEach((sl, i) => { sl.c = { id: base + i, v: i === 0 ? x : i < 4 ? 0 : i < 8 ? 1 : -1 }; });
const setVals = (p, vals, base) => p.grid.forEach((sl, i) => { sl.c = { id: base + i, v: vals[i] }; });

function setup(n) {
  const s = G.createRoom("Z1234");
  for (let i = 0; i < n; i++) G.addPlayer(s, id(i), "P" + i);
  G.startRound(s, s.hostId);
  return s;
}
// alle wählen ein Land und decken zwei Karten auf
function ready(s) {
  for (const p of s.players.filter((x) => !x.gone)) {
    G.setNat(s, p.id, pick(G.NATS));
    while (p.flips < 2) G.flip(s, p.id, pick(downIdx(p)));
  }
}
// eine zufällige, aber gültige Aktion für den Spieler am Zug
function step(s) {
  const t = s.turn, p = s.players.find((x) => x.id === t.pid);
  if (t.stage === "start") return Math.random() < 0.6 ? G.drawDeck(s, p.id) : G.takeDiscard(s, p.id);
  if (t.stage === "drawn") {
    if (t.from === "deck" && Math.random() < 0.4) return G.discardDrawn(s, p.id);
    // meistens eine verdeckte Karte ersetzen – so endet die Runde irgendwann
    const d = downIdx(p);
    return G.swap(s, p.id, d.length && Math.random() < 0.8 ? pick(d) : pick(liveIdx(p)));
  }
  return G.flip(s, p.id, pick(downIdx(p)));
}

test("Kartensatz: 150 Karten wie Skyjo", () => {
  const v = deckValues();
  assert.equal(v.length, 150);
  assert.equal(v.filter((x) => x === -2).length, 5);
  assert.equal(v.filter((x) => x === -1).length, 10);
  assert.equal(v.filter((x) => x === 0).length, 15);
  for (let i = 1; i <= 12; i++) assert.equal(v.filter((x) => x === i).length, 10);
});

test("Austeilen: 12 verdeckte Karten, eine offene Ablage", () => {
  const s = setup(3);
  assert.equal(s.phase, "setup");
  for (const p of s.players) { assert.equal(p.grid.length, 12); assert.ok(p.grid.every((sl) => sl && !sl.up)); }
  assert.equal(s.discard.length, 1);
  assert.equal(inPlay(s), 150);
  // verdeckte Karten sind in der Ansicht unsichtbar
  const v = G.viewFor(s, id(0));
  assert.ok(v.players[1].grid.every((c) => c && c.v === undefined));
});

test("Vor dem Start: Land wählen + genau zwei Karten aufdecken, höchste Summe fängt an", () => {
  const s = setup(3);
  const [a, b, c] = s.players;
  G.flip(s, a.id, 0); G.flip(s, a.id, 1);
  assert.throws(() => G.flip(s, a.id, 2), /schon zwei/);
  assert.throws(() => G.drawDeck(s, a.id), G.GameError);
  G.setNat(s, a.id, "at");
  assert.throws(() => G.setNat(s, a.id, "fr"), /Unbekannt/);
  for (const p of [b, c]) { G.flip(s, p.id, 5); G.flip(s, p.id, 6); }
  assert.equal(s.phase, "setup"); // b und c haben noch kein Land
  G.setNat(s, b.id, "it"); G.setNat(s, c.id, "de");
  assert.equal(s.phase, "playing");
  const sum = (p) => p.grid.reduce((x, sl) => x + (sl.up ? sl.c.v : 0), 0);
  const best = Math.max(...s.players.map(sum));
  assert.equal(sum(s.players[s.current]), best);
  assert.equal(s.players.find((p) => sum(p) === best), s.players[s.current]);
});

test("Zug A: ziehen und tauschen – alte Karte offen auf die Ablage", () => {
  const s = setup(2); ready(s);
  const p = s.players[s.current];
  G.drawDeck(s, p.id);
  const drawn = s.turn.drawn;
  const old = p.grid[7].c;
  G.swap(s, p.id, 7);
  assert.equal(p.grid[7].c, drawn);
  assert.equal(p.grid[7].up, true);
  assert.equal(s.discard.at(-1), old);
  assert.notEqual(s.turn.pid, p.id);
  assert.equal(inPlay(s), 150);
});

test("Zug A: ziehen, ablegen, dann eine verdeckte Karte aufdecken", () => {
  const s = setup(2); ready(s);
  const p = s.players[s.current];
  G.drawDeck(s, p.id);
  const drawn = s.turn.drawn;
  G.discardDrawn(s, p.id);
  assert.equal(s.discard.at(-1), drawn);
  assert.equal(s.turn.stage, "flip");
  const up = p.grid.findIndex((sl) => sl.up);
  assert.throws(() => G.flip(s, p.id, up), /verdeckte/);
  const d = downIdx(p)[0];
  G.flip(s, p.id, d);
  assert.equal(p.grid[d].up, true);
  assert.notEqual(s.turn.pid, p.id);
});

test("Zug B: Ablagekarte muss getauscht werden (zurücklegen geht, ablegen nicht)", () => {
  const s = setup(2); ready(s);
  const p = s.players[s.current];
  const top = s.discard.at(-1);
  G.takeDiscard(s, p.id);
  assert.equal(s.turn.drawn, top);
  assert.throws(() => G.discardDrawn(s, p.id), /tauschen/);
  G.cancelTake(s, p.id);
  assert.equal(s.turn.stage, "start");
  assert.equal(s.discard.at(-1), top);
  G.takeDiscard(s, p.id);
  G.swap(s, p.id, 3);
  assert.equal(p.grid[3].c, top);
});

test("Nur wer dran ist, darf ziehen", () => {
  const s = setup(3); ready(s);
  const other = s.players.find((p) => p.id !== s.turn.pid);
  assert.throws(() => G.drawDeck(s, other.id), /nicht dran/);
  assert.throws(() => G.swap(s, s.turn.pid, 0), /Zieh zuerst/);
});

test("Drei gleiche offene Karten in einer Spalte verschwinden", () => {
  const s = setup(2); ready(s);
  const p = s.players[s.current];
  // Spalte 1 = Plätze 1, 5, 9: zwei offene 7er hinlegen, die dritte kommt per Tausch
  p.grid[1] = { c: { id: 9001, v: 7 }, up: true };
  p.grid[5] = { c: { id: 9002, v: 7 }, up: true };
  s.discard.push({ id: 9003, v: 7 });
  G.takeDiscard(s, p.id);
  G.swap(s, p.id, 9);
  assert.equal(p.grid[1], null); assert.equal(p.grid[5], null); assert.equal(p.grid[9], null);
  assert.deepEqual(s.last.cols.map((c) => c.col), [1]);
  assert.ok([9001, 9002, 9003].every((x) => s.discard.some((c) => c.id === x)));
  // abgeräumte Stellen kann man nicht mehr antippen
  const q = s.players[s.current];
  G.drawDeck(s, q.id); G.discardDrawn(s, q.id); G.flip(s, q.id, downIdx(q)[0]);
  G.drawDeck(s, p.id);
  assert.throws(() => G.swap(s, p.id, 5), /abgeräumt/);
});

test("Rundenende: alle anderen noch einmal, dann aufdecken und zählen – Beender zahlt doppelt, wenn nicht allein vorne", () => {
  const s = setup(3); ready(s);
  const [a, b, c] = s.players;
  // a hat gleich alles offen außer Platz 11
  setVals(a, [5, 6, 7, 8, 6, 7, 8, 5, 7, 8, 5, 6], 8000);
  a.grid.forEach((sl, i) => { sl.up = i !== 11; });
  fill(b, 3, 8100); fill(c, 12, 8200);
  s.current = 0; s.turn = { pid: a.id, stage: "start", drawn: null, from: null };
  s.deck.unshift({ id: 8999, v: 6 });
  G.drawDeck(s, a.id); G.swap(s, a.id, 11);
  assert.equal(s.ender, a.id);
  assert.deepEqual(s.finalTodo, [b.id, c.id]);
  assert.equal(s.turn.pid, b.id);
  G.drawDeck(s, b.id); G.discardDrawn(s, b.id); G.flip(s, b.id, downIdx(b)[0]);
  assert.equal(s.phase, "playing");
  assert.equal(s.turn.pid, c.id);
  G.drawDeck(s, c.id); G.discardDrawn(s, c.id); G.flip(s, c.id, downIdx(c)[0]);
  assert.notEqual(s.phase, "playing");
  const row = (p) => s.result.rows.find((r) => r.pid === p.id);
  assert.equal(row(a).raw, 3 * (5 + 6 + 7 + 8));
  assert.equal(row(a).doubled, true);
  assert.equal(row(a).score, 2 * 78);
  assert.equal(row(b).score, 3);
  assert.equal(row(c).score, 12);
  assert.equal(a.total, 156);
  assert.ok(s.players.every((p) => p.grid.every((sl) => !sl || sl.up)));
  // 156 ≥ 100 → Partie vorbei, b gewinnt
  assert.equal(s.phase, "over");
  assert.deepEqual(s.result.gameWinners, [b.id]);
  assert.deepEqual(s.pendingRecord.scores, { P0: 156, P1: 3, P2: 12 });
});

test("Beender allein vorne: keine Verdopplung; negative Punkte werden nie verdoppelt", () => {
  for (const [mine, theirs, doubled] of [[2, 5, false], [5, 5, true], [7, 3, true], [-3, -5, false]]) {
    const s = setup(2); ready(s);
    const [a, b] = s.players;
    fill(a, mine, 7000); fill(b, theirs, 7100);
    a.grid.forEach((sl, i) => { sl.up = i !== 11; });
    s.current = 0; s.turn = { pid: a.id, stage: "start", drawn: null, from: null };
    s.deck.unshift({ id: 7999, v: -1 });
    G.drawDeck(s, a.id); G.swap(s, a.id, 11);
    G.drawDeck(s, b.id); G.discardDrawn(s, b.id); G.flip(s, b.id, downIdx(b)[0]);
    const ra = s.result.rows.find((r) => r.pid === a.id);
    assert.equal(ra.raw, mine, `Rohpunkte ${mine}`);
    assert.equal(ra.doubled, doubled, `${mine} gegen ${theirs}`);
    assert.equal(ra.score, doubled ? mine * 2 : mine);
  }
});

test("Am Ende aufgedeckte Spalten fallen auch weg", () => {
  const s = setup(2); ready(s);
  const [a, b] = s.players;
  fill(a, 0, 6000);
  a.grid.forEach((sl, i) => { sl.up = i !== 0; });
  // b: Spalte 2 = drei 9er, alles verdeckt
  setVals(b, [4, 5, 9, 6, 5, 6, 9, 4, 6, 4, 9, 5], 6100);
  b.grid.forEach((sl) => { sl.up = false; });
  s.current = 0; s.turn = { pid: a.id, stage: "start", drawn: null, from: null };
  s.deck.unshift({ id: 6999, v: 0 });
  G.drawDeck(s, a.id); G.swap(s, a.id, 0);
  G.drawDeck(s, b.id); G.discardDrawn(s, b.id); G.flip(s, b.id, 0);
  const rb = s.result.rows.find((r) => r.pid === b.id);
  assert.equal(rb.cols.length, 1);
  assert.equal(rb.cols[0].v, 9);
  assert.equal(rb.raw, 45);
});

test("Zweite Runde: wer die letzte beendet hat, fängt an", () => {
  const s = setup(3); ready(s);
  for (let i = 0; i < 3000 && s.phase === "playing"; i++) step(s);
  assert.equal(s.phase === "scoring" || s.phase === "over", true);
  if (s.phase === "over") return;
  const ender = s.result.ender;
  G.startRound(s, s.hostId);
  assert.equal(s.phase, "setup");
  assert.ok(s.players.every((p) => p.nat === null && p.flips === 0));
  ready(s);
  assert.equal(s.turn.pid, ender);
});

test("Gastgeber nimmt jemanden raus – das Spiel geht weiter", () => {
  const s = setup(3); ready(s);
  const host = s.hostId;
  const victim = s.players.find((p) => p.id !== host);
  while (s.turn.pid !== victim.id) { G.drawDeck(s, s.turn.pid); G.discardDrawn(s, s.turn.pid); const q = s.players.find((p) => p.id === s.turn.pid); G.flip(s, q.id, downIdx(q)[0]); }
  G.drawDeck(s, victim.id);
  G.kick(s, host, victim.id);
  assert.equal(victim.gone, true);
  assert.notEqual(s.turn.pid, victim.id);
  assert.equal(inPlay(s), 150);
  for (let i = 0; i < 3000 && s.phase === "playing"; i++) step(s);
  assert.ok(!s.result.rows.some((r) => r.pid === victim.id));
});

test("Zufallspartien: Karten bleiben vollständig, Partie endet bei 100", () => {
  for (let n = 2; n <= RULES.MAX_PLAYERS; n++) {
    const s = setup(n);
    for (let round = 0; round < 60 && s.phase !== "over"; round++) {
      if (round) G.startRound(s, s.hostId);
      ready(s);
      for (let i = 0; i < 5000 && s.phase === "playing"; i++) { step(s); assert.equal(inPlay(s), 150); }
      assert.ok(["scoring", "over"].includes(s.phase));
      for (const p of s.players) assert.equal(p.total, p.scores.reduce((a, b) => a + (b ?? 0), 0));
    }
    assert.equal(s.phase, "over");
    assert.ok(s.players.some((p) => p.total >= 100));
    const low = Math.min(...s.players.map((p) => p.total));
    assert.ok(s.result.gameWinners.every((pid) => s.players.find((p) => p.id === pid).total === low));
    // neue Partie: Punkte zurück auf 0
    G.startRound(s, s.hostId);
    assert.ok(s.players.every((p) => p.total === 0 && p.scores.length === 0));
    assert.equal(s.game, 2);
  }
});

test("Lobby: beitreten, voll, Abstimmung", () => {
  const s = G.createRoom("Z9999");
  for (let i = 0; i < 6; i++) G.addPlayer(s, id(i), "P" + i);
  assert.throws(() => G.addPlayer(s, id(7), "P7"), /voll/);
  assert.throws(() => G.addPlayer(s, id(8), "p0"), /sitzt schon/);
  G.startRound(s, s.hostId);
  assert.equal(G.addPlayer(s, id(9), "Neu"), false); // mitten in der Partie: nur zuschauen
  assert.throws(() => G.voteReset(s, id(0), true), /zwischen/);
  G.backToLobby(s, s.hostId);
  for (let i = 0; i < 6; i++) G.voteReset(s, id(i), true);
  assert.deepEqual(s.pendingReset, ["P0", "P1", "P2", "P3", "P4", "P5"]);
});
