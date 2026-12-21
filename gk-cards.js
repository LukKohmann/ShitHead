// Glaskugel – Karten & Regeln (wird von Server UND Browser benutzt)

export const GAME_NAME = "Glaskugel";
export const RULES = { MIN_PLAYERS: 2, MAX_PLAYERS: 6 };

// Vier Farben mit eigenem Symbol (auch für Farbenblinde unterscheidbar)
export const SUITS = ["blau", "rot", "gelb", "gruen"];
export const SUIT_NAME = { blau: "Blau", rot: "Rot", gelb: "Gelb", gruen: "Grün" };

// Sonderkarten
export const SPECIALS = {
  Z: { name: "Zauberer", short: "Z" },
  N: { name: "Narr", short: "N" },
  shift: { name: "Gestaltenwandler", icon: "🎭" },
  dragon: { name: "Drache", icon: "🐉" },
  fairy: { name: "Fee", icon: "🧚" },
  bomb: { name: "Bombe", icon: "💣" },
  wolf: { name: "Werwolf", icon: "🐺" },
  juggler: { name: "Jongleur", icon: "🤹", v: 7.5 },
  cloud: { name: "Wolke", icon: "☁️", v: 9.75 },
};
// Schalter in den Einstellungen (Drache und Fee gibt es nur zusammen)
export const SPECIAL_TOGGLES = [
  { key: "shift", label: "Gestaltenwandler", icon: "🎭", hint: "Zauberer oder Narr – du entscheidest beim Ausspielen." },
  { key: "dragonFairy", label: "Drache & Fee", icon: "🐉🧚", hint: "Drache schlägt alles – außer die Fee im selben Stich." },
  { key: "bomb", label: "Bombe", icon: "💣", hint: "Der Stich gehört niemandem." },
  { key: "wolf", label: "Werwolf", icon: "🐺", hint: "Tauscht vor den Ansagen die Trumpfkarte aus." },
  { key: "juggler", label: "Jongleur", icon: "🤹", hint: "7½ – danach gibt jeder eine Karte nach links." },
  { key: "cloud", label: "Wolke", icon: "☁️", hint: "9¾ – wer sie gewinnt, ändert seine Ansage um 1." },
];

export function defaultSettings() {
  return {
    standard: false,  // true = Glaskugel Standard: nur Zauberer, Narren und 1–13
    specials: { shift: true, dragonFairy: true, bomb: true, wolf: true, juggler: true, cloud: true },
    rounds: 0,        // 0 = alle möglichen Runden
    noEven: true,     // Ansagen dürfen zusammen nicht genau aufgehen
    blindFirst: true, // Runde 1: eigene Karte nicht sehen, nur die der anderen
  };
}
export function cleanSettings(raw) {
  const d = defaultSettings();
  d.standard = raw?.standard === true;
  const sp = raw?.specials ?? {};
  for (const k of Object.keys(d.specials)) if (typeof sp[k] === "boolean") d.specials[k] = sp[k];
  const r = Number(raw?.rounds);
  if (Number.isInteger(r) && r >= 0 && r <= 40) d.rounds = r;
  if (typeof raw?.noEven === "boolean") d.noEven = raw.noEven;
  if (typeof raw?.blindFirst === "boolean") d.blindFirst = raw.blindFirst;
  return d;
}
export const anySpecial = (st) => !st.standard && Object.values(st.specials).some(Boolean);

// ---------------------------------------------------------------- Deck
export function deckSpec(st) {
  const cards = [];
  for (const s of SUITS) for (let v = 1; v <= 13; v++) cards.push({ k: "num", s, v });
  for (let i = 0; i < 4; i++) cards.push({ k: "Z" }, { k: "N" });
  if (st.standard) return cards;
  const sp = st.specials;
  if (sp.shift) cards.push({ k: "shift" });
  if (sp.dragonFairy) cards.push({ k: "dragon" }, { k: "fairy" });
  if (sp.bomb) cards.push({ k: "bomb" });
  if (sp.wolf) cards.push({ k: "wolf" });
  if (sp.juggler) cards.push({ k: "juggler" });
  if (sp.cloud) cards.push({ k: "cloud" });
  return cards;
}
// Mit Sonderkarten bleibt auch in der letzten Runde eine Karte für den Trumpf übrig
export function maxRounds(n, st) {
  const size = deckSpec(st).length;
  const all = Math.floor((size - (anySpecial(st) ? 1 : 0)) / n);
  return st.rounds > 0 ? Math.min(st.rounds, all) : all;
}

export function cardName(c, play) {
  if (!c) return "";
  if (c.k === "num") return `${SUIT_NAME[c.s]} ${c.v}`;
  const base = SPECIALS[c.k]?.name ?? "?";
  if (play?.as) return `${base} als ${SPECIALS[play.as].name}`;
  if (play?.s) return `${base} (${SUIT_NAME[play.s]})`;
  return base;
}

// ---------------------------------------------------------------- Ausspielen
// Was eine gespielte Karte „ist“: Gestaltenwandler → Zauberer/Narr, Jongleur/Wolke → Zahl in der angesagten Farbe,
// ein nicht eingesetzter Werwolf zählt wie ein Narr.
export function eff(e) {
  const c = e.card;
  if (c.k === "shift") return { k: e.as === "Z" ? "Z" : "N" };
  if (c.k === "juggler" || c.k === "cloud") return { k: "num", s: e.s, v: SPECIALS[c.k].v };
  if (c.k === "wolf") return { k: "N" };
  return c;
}
// Sonderkarten (alles außer normalen Zahlen) dürfen immer gespielt werden
export const isSpecial = (c) => c.k !== "num";
export const needsChoice = (c) => (c.k === "shift" ? "as" : c.k === "juggler" || c.k === "cloud" ? "suit" : null);

// Zauberer oder Drache vorne: Es muss nichts bedient werden
export const freeTrick = (trick) => trick.length > 0 && ["Z", "dragon"].includes(eff(trick[0]).k);
export function leadSuit(trick) {
  if (freeTrick(trick)) return null;
  for (const e of trick) { const x = eff(e); if (x.k === "num") return x.s; }
  return null;
}
export function legalIds(hand, trick) {
  const lead = leadSuit(trick);
  const follow = lead && hand.some((c) => c.k === "num" && c.s === lead);
  return new Set(hand.filter((c) => isSpecial(c) || !follow || c.s === lead).map((c) => c.id));
}

// Wer hätte den Stich (ohne Bombe) gewonnen? Gibt den Index in trick zurück.
export function winnerIndex(trick, trump) {
  const xs = trick.map((e, i) => ({ i, x: eff(e) })).filter((o) => o.x.k !== "bomb");
  if (!xs.length) return 0;
  const fairy = xs.find((o) => o.x.k === "fairy");
  const dragon = xs.find((o) => o.x.k === "dragon");
  if (dragon && fairy) return fairy.i;
  if (dragon) return dragon.i;
  const wiz = xs.find((o) => o.x.k === "Z");
  if (wiz) return wiz.i;
  const nums = xs.filter((o) => o.x.k === "num");
  const best = (list) => list.reduce((a, b) => (b.x.v > a.x.v ? b : a));
  if (trump) {
    const t = nums.filter((o) => o.x.s === trump);
    if (t.length) return best(t).i;
  }
  if (nums.length) return best(nums.filter((o) => o.x.s === nums[0].x.s)).i;
  const fool = xs.find((o) => o.x.k === "N");
  return (fool ?? xs[0]).i;
}
export const hasBomb = (trick) => trick.some((e) => e.card.k === "bomb");

// Trumpf aus der aufgedeckten Karte: Farbe, "choose" (Geber bestimmt) oder null (kein Trumpf)
export function trumpFrom(c) {
  if (!c) return null;
  if (c.k === "num") return c.s;
  if (["N", "fairy", "bomb"].includes(c.k)) return null;
  return "choose";
}

// Punkte einer Runde
export const roundPoints = (bid, tricks) => (bid === tricks ? 20 + 10 * tricks : -10 * Math.abs(bid - tricks));
