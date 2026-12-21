// Gemeinsame Regeln & Kartenwerte – werden von Server UND Browser benutzt.

export const GAME_NAME = "Cambio";

export const RULES = {
  MIN_PLAYERS: 2,
  MAX_PLAYERS: 4,
  MEMORIZE_MS: 15000,  // Zeit zum Einprägen der unteren Reihe
  SNAP_MS: 5000,       // Zeit für „Hab ich!“ nach jedem Ablegen
  CLAIM_MS: 7000,      // Zeit, um nach „Hab ich!“ die Karte anzutippen
  GIVE_MS: 12000,      // Zeit, um eine eigene Karte abzugeben
  POWER_MS: 40000,     // Zeit für eine Kartenkraft (8, 9, Bube, Dame)
  FLASH_MS: 3000,      // so lange wird eine falsch angetippte Karte allen gezeigt
};

export const SUITS = ["♠", "♥", "♦", "♣"];
export const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
export const RANK_NAME = { A: "Ass", J: "Bube", Q: "Dame", K: "König" };
export const RANK_SHORT = { A: "A", J: "B", Q: "D", K: "K" }; // deutsche Bildkarten-Buchstaben

export const isRed = (c) => c.s === "♥" || c.s === "♦";

export function cardValue(c) {
  if (!c) return 0;
  if (c.r === "A") return 1;
  if (c.r === "K") return isRed(c) ? -1 : 10;
  if (c.r === "J" || c.r === "Q") return 10;
  return Number(c.r);
}

export const cardName = (c) => `${RANK_NAME[c.r] ?? c.r} ${c.s}`;

// Kräfte – gelten nur, wenn der Spieler am Zug die Karte ablegt
export const POWERS = {
  "8": { kind: "peekOther", name: "Spionieren", text: "Schau dir eine Karte eines Mitspielers an." },
  "9": { kind: "peekOwn", name: "Nachschauen", text: "Schau dir eine deiner eigenen Karten an." },
  J: { kind: "blindSwap", name: "Blind tauschen", text: "Tausche eine deiner Karten mit der Karte eines Mitspielers – ohne hinzuschauen." },
  Q: { kind: "queen", name: "Schauen & tauschen", text: "Schau dir eine deiner Karten und eine eines Mitspielers an. Dann darfst du sie tauschen." },
};
