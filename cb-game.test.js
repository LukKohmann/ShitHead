import { test } from "node:test";
import assert from "node:assert/strict";
import * as G from "./cb-game.js";
import { cardValue, RULES } from "./cb-cards.js";

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const total = (s) => s.deck.length + s.discard.length + (s.turn?.drawn ? 1 : 0)
  + s.players.reduce((a, p) => a + p.rows.flat().filter(Boolean).length, 0);
const slots = (p) => p.rows.flatMap((row, r) => row.map((c, i) => (c ? `${r}-${i}` : null))).filter(Boolean);

function setup(n, cards = 4) {
  const s = G.createRoom("T");
  for (let i = 0; i < n; i++) G.addPlayer(s, "player" + i + "xxxx", "P" + i);
  G.setCards(s, s.hostId, cards);
  G.startRound(s, s.hostId);
  return s;
}

function simulate(n, cards) {
  const s = setup(n, cards);
  let t = Date.now();
  G.tick(s, (t += RULES.MEMORIZE_MS + 1));
  for (let step = 0; step < 4000 && s.phase === "playing"; step++) {
    t += 50;
    const alive = s.players.filter((p) => !p.gone);
    try {
      if (s.power) {
        const pw = s.power, me = s.players.find((p) => p.id === pw.pid);
        const others = alive.filter((p) => p.id !== me.id && slots(p).length);
        const r = Math.random();
        if (r < 0.1) G.powerDone(s, me.id);
        else if (pw.stage === "pick") {
          if ((pw.kind === "peekOwn" || ((pw.kind === "blindSwap" || pw.kind === "queen") && !pw.own)) && slots(me).length) G.powerPick(s, me.id, { owner: me.id, key: pick(slots(me)) });
          else if (others.length) { const o = pick(others); G.powerPick(s, me.id, { owner: o.id, key: pick(slots(o)) }); }
          else G.powerDone(s, me.id);
        } else if (pw.stage === "decide") G.powerDecide(s, me.id, Math.random() < 0.5);
        else G.powerDone(s, me.id);
      } else if (s.snap) {
        const sn = s.snap;
        if (sn.give) {
          const me = s.players.find((p) => p.id === sn.give.pid);
          G.giveCard(s, me.id, Math.random() < 0.7 && slots(me).length ? pick(slots(me)) : null);
        } else if (Object.keys(sn.claims).length && Math.random() < 0.8) {
          const withCards = alive.filter((p) => slots(p).length);
          const who = pick(Object.keys(sn.claims));
          if (Math.random() < 0.15 || !withCards.length) G.tick(s, (t = Math.min(...Object.values(sn.claims))));
          else { const o = pick(withCards); G.snapPick(s, who, { owner: o.id, key: pick(slots(o)) }); }
        } else if (Math.random() < 0.35) G.claimSnap(s, pick(alive).id);
        else if (Object.keys(sn.claims).length) G.tick(s, (t = Math.min(...Object.values(sn.claims))));
        else G.tick(s, (t = sn.until));
      } else if (s.turn) {
        const me = s.players.find((p) => p.id === s.turn.pid);
        if (s.turn.stage === "start") {
          const r = Math.random();
          if (r < 0.03 && !s.cambio) G.callCambio(s, me.id);
          else if (r < 0.25) G.takeDiscard(s, me.id);
          else G.drawDeck(s, me.id);
        } else if (s.turn.stage === "drawn") {
          if (s.turn.from === "deck" && (Math.random() < 0.4 || !slots(me).length)) G.discardDrawn(s, me.id);
          else if (!slots(me).length) G.cancelTake(s, me.id), G.callCambio(s, me.id);
          else G.swapDrawn(s, me.id, pick(slots(me)));
        }
      }
      if (Math.random() < 0.01 && s.flash) G.tick(s, (t = s.flash.until));
    } catch (e) { if (!(e instanceof G.GameError)) throw e; }
    assert.equal(total(s), 52, "Karten dürfen nicht verschwinden");
  }
  return s;
}

test("viele Zufallsrunden laufen sauber durch", () => {
  let done = 0;
  for (let i = 0; i < 400; i++) {
    const s = simulate(2 + (i % 3), i % 2 ? 6 : 4);
    if (s.phase === "scoring") {
      done++;
      for (const r of s.result.rows) {
        const p = s.players.find((x) => x.id === r.pid);
        assert.equal(r.score, p.rows.flat().filter(Boolean).reduce((a, c) => a + cardValue(c), 0));
      }
    }
  }
  assert.ok(done > 300, `nur ${done} Runden beendet`);
});

test("Kartenwerte", () => {
  assert.equal(cardValue({ r: "K", s: "♥" }), -1);
  assert.equal(cardValue({ r: "K", s: "♦" }), -1);
  assert.equal(cardValue({ r: "K", s: "♠" }), 10);
  assert.equal(cardValue({ r: "Q", s: "♥" }), 10);
  assert.equal(cardValue({ r: "J", s: "♣" }), 10);
  assert.equal(cardValue({ r: "A", s: "♣" }), 1);
  assert.equal(cardValue({ r: "7", s: "♣" }), 7);
});

test("Merkphase zeigt nur die eigene untere Reihe", () => {
  const s = setup(3, 6);
  const v = G.viewFor(s, s.players[0].id);
  assert.ok(v.players[0].rows[1].every((x) => x.card));
  assert.ok(v.players[0].rows[0].every((x) => !x.card));
  assert.ok(v.players[1].rows.flat().every((x) => !x.card));
  G.tick(s, Date.now() + RULES.MEMORIZE_MS + 1);
  const v2 = G.viewFor(s, s.players[0].id);
  assert.ok(v2.players[0].rows.flat().every((x) => !x.card));
});

test("Hab ich: richtig ablegen, Karte abgeben; falsch = Strafkarte", () => {
  const s = setup(2);
  G.tick(s, Date.now() + RULES.MEMORIZE_MS + 1);
  const [a, b] = s.players;
  s.current = 0; s.turn = { pid: a.id, stage: "start", drawn: null, from: null };
  s.deck.unshift({ id: 900, r: "5", s: "♠" });
  b.rows[1][0] = { id: 901, r: "5", s: "♥" };
  a.rows[0][0] = { id: 902, r: "2", s: "♣" };
  G.drawDeck(s, a.id); G.discardDrawn(s, a.id);
  assert.ok(s.snap);
  G.claimSnap(s, a.id);
  G.snapPick(s, a.id, { owner: b.id, key: "1-0" });
  assert.equal(b.rows[1][0], null);
  assert.equal(s.snap.give.to, b.id);
  G.giveCard(s, a.id, "0-0");
  assert.equal(b.rows[1][0].id, 902);
  assert.equal(a.rows[0][0], null);
  // falsch
  const before = b.rows.flat().filter(Boolean).length;
  G.claimSnap(s, b.id);
  const wrong = b.rows.flatMap((row, r) => row.map((c, i) => (c && c.r !== "5" ? `${r}-${i}` : null))).find(Boolean);
  G.snapPick(s, b.id, { owner: b.id, key: wrong });
  assert.equal(b.rows.flat().filter(Boolean).length, before + 1);
  assert.ok(s.flash);
});

test("Dame: erst schauen, dann tauschen; Cambio-Rufer geschützt", () => {
  const s = setup(3);
  G.tick(s, Date.now() + RULES.MEMORIZE_MS + 1);
  const [a, b, c] = s.players;
  s.current = 0; s.turn = { pid: a.id, stage: "start", drawn: null, from: null };
  s.cambio = { by: c.id, remaining: 2 };
  s.deck.unshift({ id: 950, r: "Q", s: "♠" });
  G.drawDeck(s, a.id); G.discardDrawn(s, a.id);
  assert.equal(s.power.kind, "queen");
  assert.throws(() => G.powerPick(s, a.id, { owner: c.id, key: "0-0" }), /geschützt/);
  const ca = a.rows[0][0], cb = b.rows[1][1];
  G.powerPick(s, a.id, { owner: a.id, key: "0-0" });
  G.powerPick(s, a.id, { owner: b.id, key: "1-1" });
  const v = G.viewFor(s, a.id);
  assert.ok(v.players[0].rows[0][0].card && v.players[1].rows[1][1].card);
  assert.ok(!G.viewFor(s, b.id).players[1].rows[1][1].card, "andere sehen nichts");
  assert.equal(s.snap, null, "Hab-ich erst nach der Dame");
  G.powerDecide(s, a.id, true);
  assert.equal(a.rows[0][0], cb); assert.equal(b.rows[1][1], ca);
  assert.ok(s.snap);
});

test("Cambio: Rufer macht noch seinen Zug, dann jeder andere genau einen", () => {
  const s = setup(3);
  let t = Date.now() + RULES.MEMORIZE_MS + 1;
  G.tick(s, t);
  const caller = s.turn.pid;
  G.callCambio(s, caller);
  assert.equal(s.turn.pid, caller, "Rufer ist noch dran");
  assert.throws(() => G.callCambio(s, caller));
  const seen = [];
  while (s.phase === "playing" && seen.length < 10) {
    seen.push(s.turn.pid);
    G.drawDeck(s, s.turn.pid); G.discardDrawn(s, s.turn.pid);
    if (s.power) G.powerDone(s, s.power.pid);
    G.tick(s, (t = s.snap.until + 1));
  }
  assert.equal(seen.length, 3);
  assert.equal(seen[0], caller);
  assert.ok(!seen.slice(1).includes(caller));
  assert.equal(s.phase, "scoring");
});

test("Hab ich: zwei drücken – wer zuerst richtig antippt, gewinnt", () => {
  const s = setup(3);
  G.tick(s, Date.now() + RULES.MEMORIZE_MS + 1);
  const [a, b, c] = s.players;
  s.current = 0; s.turn = { pid: a.id, stage: "start", drawn: null, from: null };
  s.deck.unshift({ id: 990, r: "2", s: "♠" });
  b.rows[1][0] = { id: 991, r: "2", s: "♥" };
  G.drawDeck(s, a.id); G.discardDrawn(s, a.id);
  G.claimSnap(s, b.id);
  G.claimSnap(s, c.id);
  assert.deepEqual(Object.keys(s.snap.claims).sort(), [b.id, c.id].sort());
  // c tippt zuerst Bs 2 an
  G.snapPick(s, c.id, { owner: b.id, key: "1-0" });
  assert.equal(b.rows[1][0], null);
  assert.equal(s.snap.give.pid, c.id);
  // b ist zu spät
  assert.throws(() => G.snapPick(s, b.id, { owner: b.id, key: "1-0" }), /Zu spät/);
  assert.deepEqual(s.snap.claims, {});
});
