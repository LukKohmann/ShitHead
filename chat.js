// Schnellchat: feste Smileys und Sprüche (kein freier Text – nichts zu moderieren)
export const CHAT = [
  { id: "e1", e: "😂" }, { id: "e2", e: "😱" }, { id: "e3", e: "😡" }, { id: "e4", e: "🤡" },
  { id: "e5", e: "💩" }, { id: "e6", e: "🔥" }, { id: "e7", e: "😭" }, { id: "e8", e: "🥳" },
  { id: "e9", e: "👏" }, { id: "e10", e: "😈" }, { id: "e11", e: "🙈" }, { id: "e12", e: "❤️" },
  { id: "t1", t: "Nimm das! 😈" }, { id: "t2", t: "Ups 🙈" }, { id: "t3", t: "Glück gehabt …" },
  { id: "t4", t: "Der Kaki wartet schon 💩" }, { id: "t5", t: "Schneller, ich werd alt ⏳" }, { id: "t6", t: "Respekt 👏" },
  { id: "t7", t: "Ich hab NIX 😩" }, { id: "t8", t: "Das gibt Rache!" }, { id: "t9", t: "Gut gespielt 🤝" },
  { id: "t10", t: "Sorry, nicht sorry 😇" }, { id: "t11", t: "Wer hat gemischt?!" }, { id: "t12", t: "Ich bin einfach zu gut 😎" },
];
export const CHAT_BY_ID = new Map(CHAT.map((c) => [c.id, c]));
