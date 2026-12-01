// Gemeinsame Regeln & Kartenwerte – werden von Server UND Browser benutzt.

export const GAME_NAME = "Shithead";

export const RULES = {
  MIN_PLAYERS: 2,
  MAX_PLAYERS: 4,
  HAND: 3,          // so viele Handkarten, solange der Stapel reicht
  TABLE: 3,         // je 3 verdeckte + 3 offene Karten vor jedem Spieler
};

export const SUITS = ["♠", "♥", "♦", "♣"];
export const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
export const RANK_NAME = { A: "Ass", J: "Bube", Q: "Dame", K: "König" };
export const RANK_SHORT = { A: "A", J: "B", Q: "D", K: "K" };
export const isRed = (c) => c.s === "♥" || c.s === "♦";
export const cardName = (c) => `${RANK_NAME[c.r] ?? c.r} ${c.s}`;
export const rankName = (r) => RANK_NAME[r] ?? r;

const ORDER = { "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8, "9": 9, "10": 10, J: 11, Q: 12, K: 13, A: 14 };
export const rankValue = (r) => ORDER[r];

export const ALWAYS = new Set(["2", "3", "10"]); // gehen immer

// Oberste „sichtbare“ Karte: 3er sind unsichtbar
export function effectiveTop(pile) {
  for (let i = pile.length - 1; i >= 0; i--) if (pile[i].r !== "3") return pile[i];
  return null;
}

// Was muss als Nächstes gelegt werden?
export function requirement(pile) {
  const top = effectiveTop(pile);
  if (!top || top.r === "2") return { kind: "any" };
  if (top.r === "7") return { kind: "max", r: "7" };
  return { kind: "min", r: top.r };
}

export function canPlay(rank, pile) {
  if (ALWAYS.has(rank)) return true;
  const req = requirement(pile);
  if (req.kind === "any") return true;
  if (req.kind === "max") return rankValue(rank) <= 7;
  return rankValue(rank) >= rankValue(req.r);
}

export function requirementText(pile) {
  const req = requirement(pile);
  if (req.kind === "any") return "Alles geht";
  if (req.kind === "max") return "7 oder niedriger";
  return `${rankName(req.r)} oder höher`;
}

export const SPECIAL = {
  "2": "Neustart – danach geht alles",
  "3": "Unsichtbar – es gilt die Karte darunter",
  "7": "Der Nächste muss 7 oder niedriger legen",
  "8": "Der Nächste setzt aus",
  "10": "Stapel wird verbrannt – du bist nochmal dran",
};
