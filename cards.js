// Gemeinsame Regeln & Kartenwerte – werden von Server UND Browser benutzt.

export const GAME_NAME = "Shithead";

export const RULES = {
  MIN_PLAYERS: 2,
  MAX_PLAYERS: 6,
  HAND: 3,          // so viele Handkarten, solange der Stapel reicht
  TABLE: 3,         // je 3 verdeckte + 3 offene Karten vor jedem Spieler
};

// ---------------------------------------------------------------- Benutzernamen
// Ein Name ist ein Konto (Groß-/Kleinschreibung egal) – geschützt mit einer 4-stelligen PIN.
export const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{1,15}$/u;
export const PIN_RE = /^\d{4}$/;
export const cleanName = (n) => String(n ?? "").replace(/\s+/g, " ").trim().slice(0, 16);
export const nameKey = (n) => cleanName(n).toLocaleLowerCase("de");
export const validName = (n) => NAME_RE.test(cleanName(n));
// Eine Konstellation = genau diese Spieler (Reihenfolge egal)
export const groupKey = (names) => [...new Set(names.map(nameKey))].sort().join("|");

export const SUITS = ["♠", "♥", "♦", "♣"];
export const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
export const RANK_NAME = { A: "Ass", J: "Bube", Q: "Dame", K: "König", X: "Joker" };
export const JOKER = "X"; // Joker – 4 pro Deck
export const ALL_RANKS = [...RANKS, JOKER];
export const RANK_SHORT = { A: "A", J: "J", Q: "D", K: "K", X: "★" }; // Bube = J (Jack)
export const isRed = (c) => c.s === "♥" || c.s === "♦";
export const cardName = (c) => (c.r === "X" ? "Joker" : `${RANK_NAME[c.r] ?? c.r} ${c.s}`);
export const rankName = (r) => RANK_NAME[r] ?? r;

const ORDER = { "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8, "9": 9, "10": 10, J: 11, Q: 12, K: 13, A: 14, X: 15 };
export const rankValue = (r) => ORDER[r];

// ---------------------------------------------------------------- Sonderfunktionen
// Der Gastgeber kann jeder Karte eine dieser Funktionen geben und sie an-/ausschalten.
export const FUNCTIONS = {
  none: { name: "Keine", text: "Normale Karte." },
  reset: { name: "Neustart", text: "Geht immer. Danach ist wieder alles erlaubt.", always: true },
  invisible: { name: "Unsichtbar", text: "Geht immer. Es gilt die Karte darunter.", always: true },
  burn: { name: "Verbrennen", text: "Geht immer. Stapel wird verbrannt, du bist nochmal dran.", always: true },
  lower: { name: "Gleich oder niedriger", text: "Der Nächste muss diese Karte oder niedriger legen." },
  skip: { name: "Aussetzen", text: "Der Nächste setzt aus (auch bei mehreren nur einer)." },
  reverse: { name: "Richtungswechsel", text: "Die Spielrichtung dreht sich. Zu zweit bist du dann nochmal dran." },
};

export function defaultSettings() {
  return {
    fx: {
      "2": { fn: "reset", on: true },
      "3": { fn: "invisible", on: true },
      "7": { fn: "lower", on: true },
      "8": { fn: "skip", on: true },
      "9": { fn: "reverse", on: true },
      "10": { fn: "burn", on: true },
      X: { fn: "invisible", on: true },
    },
    four: true, // 4 gleiche hintereinander verbrennen den Stapel
    decks: 1,   // 2 = doppeltes Deck (104 Karten, jede Karte 8×)
    jokers: true, // 4 Joker pro Deck
  };
}

// Eingehende Einstellungen prüfen und säubern
export function cleanSettings(raw) {
  const out = { fx: {}, four: raw?.four !== false, decks: raw?.decks === 2 ? 2 : 1, jokers: raw?.jokers !== false };
  for (const r of ALL_RANKS) {
    const e = raw?.fx?.[r];
    if (!e || !FUNCTIONS[e.fn] || e.fn === "none") continue;
    out.fx[r] = { fn: e.fn, on: e.on !== false };
  }
  return out;
}

// Aktive Funktion einer Karte (null = normale Karte oder ausgeschaltet)
export function fnOf(rank, cfg) {
  const e = cfg?.fx?.[rank];
  return e && e.on && e.fn !== "none" ? e.fn : null;
}

// Oberste „sichtbare“ Karte: unsichtbare Karten werden übersprungen
export function effectiveTop(pile, cfg) {
  for (let i = pile.length - 1; i >= 0; i--) if (fnOf(pile[i].r, cfg) !== "invisible") return pile[i];
  return null;
}

// Was muss als Nächstes gelegt werden?
export function requirement(pile, cfg) {
  const top = effectiveTop(pile, cfg);
  if (!top) return { kind: "any" };
  const fn = fnOf(top.r, cfg);
  if (fn === "reset") return { kind: "any" };
  if (fn === "lower") return { kind: "max", r: top.r };
  return { kind: "min", r: top.r };
}

export const alwaysPlayable = (rank, cfg) => !!FUNCTIONS[fnOf(rank, cfg)]?.always;

export function canPlay(rank, pile, cfg) {
  if (alwaysPlayable(rank, cfg)) return true;
  const req = requirement(pile, cfg);
  if (req.kind === "any") return true;
  if (req.kind === "max") return rankValue(rank) <= rankValue(req.r);
  return rankValue(rank) >= rankValue(req.r);
}

export function requirementText(pile, cfg) {
  const req = requirement(pile, cfg);
  if (req.kind === "any") return "Alles geht";
  if (req.kind === "max") return `${rankName(req.r)} oder niedriger`;
  return `${rankName(req.r)} oder höher`;
}
