// Zahlenkampf – Karten, Farben und Grundregeln (Server UND Browser)
export const GAME_NAME = "Zahlenkampf";
export const RULES = { MIN_PLAYERS: 2, MAX_PLAYERS: 6, ROWS: 3, COLS: 4, END_AT: 100 };
export const NATS = ["it", "at", "de"];

// 150 Karten wie bei Skyjo: 5× −2, 10× −1, 15× 0, je 10× 1 bis 12
export const DECK_COUNTS = { "-2": 5, "-1": 10, "0": 15, ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [String(i + 1), 10])) };
export function deckValues() {
  const out = [];
  for (const [v, n] of Object.entries(DECK_COUNTS)) for (let i = 0; i < n; i++) out.push(Number(v));
  return out;
}

// Farbe nach Wert: dunkelblau (−2, −1), hellblau (0), grün (1–4), gelb (5–8), rot (9–12)
export const TONES = {
  navy: { bg: "#2f4fb0", deep: "#1c2f73", ink: "#ffffff", name: "dunkelblau" },
  sky: { bg: "#5cc6e8", deep: "#2a8fb3", ink: "#0c2a3a", name: "hellblau" },
  green: { bg: "#5fb85a", deep: "#2f7d33", ink: "#ffffff", name: "grün" },
  yellow: { bg: "#f5c947", deep: "#c98f12", ink: "#3a2600", name: "gelb" },
  red: { bg: "#e5533f", deep: "#a02a1c", ink: "#ffffff", name: "rot" },
};
export const toneOf = (v) => (v < 0 ? "navy" : v === 0 ? "sky" : v <= 4 ? "green" : v <= 8 ? "yellow" : "red");
export const fmtV = (v) => (v < 0 ? `−${-v}` : String(v));

// Karte für die 2D-Ansicht (reines HTML + CSS, siehe zk-style.css)
export function faceHTML(v) {
  return `<span class="zf t-${toneOf(v)}"><i class="tl">${fmtV(v)}</i><b>${fmtV(v)}</b><i class="br">${fmtV(v)}</i></span>`;
}
