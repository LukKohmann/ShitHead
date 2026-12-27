// Schnellchat: feste Smileys und Sprüche – in der Sprache des Landes, das der Spieler für die Runde gewählt hat.
// de = Deutsch, at = Österreichisch, it = Italienisch
export const NAT_INFO = {
  it: { flag: "🇮🇹", name: "Italia", de: "Italien" },
  at: { flag: "🇦🇹", name: "Österreich", de: "Österreich" },
  de: { flag: "🇩🇪", name: "Deutschland", de: "Deutschland" },
};
export const CHAT = [
  { id: "e1", e: "😂" }, { id: "e2", e: "😱" }, { id: "e3", e: "😡" }, { id: "e4", e: "🤡" },
  { id: "e5", e: "💩" }, { id: "e6", e: "🔥" }, { id: "e7", e: "😭" }, { id: "e8", e: "🥳" },
  { id: "e9", e: "👏" }, { id: "e10", e: "😈" }, { id: "e11", e: "🙈" }, { id: "e12", e: "❤️" },
  { id: "t1", t: { de: "Nimm das! 😈", at: "Do host! 😈", it: "Prendi questo! 😈" } },
  { id: "t2", t: { de: "Ups 🙈", at: "Hoppala 🙈", it: "Ops 🙈" } },
  { id: "t3", t: { de: "Glück gehabt …", at: "Glück ghobt …", it: "Che fortuna …" } },
  { id: "t4", t: { de: "Der Kaki wartet schon 💩", at: "Da Gaggi wort scho 💩", it: "La cacca ti aspetta 💩" } },
  { id: "t5", t: { de: "Schneller, ich werd alt ⏳", at: "Geh weida, i wer oid ⏳", it: "Dai, sto invecchiando ⏳" } },
  { id: "t6", t: { de: "Respekt 👏", at: "Leiwand 👏", it: "Rispetto 👏" } },
  { id: "t7", t: { de: "Ich hab NIX 😩", at: "I hob NIX 😩", it: "Non ho NIENTE 😩" } },
  { id: "t8", t: { de: "Das gibt Rache!", at: "Des kriagst zruck!", it: "Vendetta!" } },
  { id: "t9", t: { de: "Gut gespielt 🤝", at: "Sauber gspüt 🤝", it: "Ben giocato 🤝" } },
  { id: "t10", t: { de: "Sorry, nicht sorry 😇", at: "Tuat ma ned leid 😇", it: "Scusa, non scusa 😇" } },
  { id: "t11", t: { de: "Wer hat gemischt?!", at: "Wer hot do gmischt?!", it: "Chi ha mescolato?!" } },
  { id: "t12", t: { de: "Ich bin einfach zu gut 😎", at: "I bin afoch z'guat 😎", it: "Sono troppo forte 😎" } },
  { id: "t13", t: { de: "Ordnung muss sein!", at: "Oida!", it: "Mamma mia!" } },
  { id: "t14", t: { de: "Prost! 🍺", at: "Prost! 🍷", it: "Salute! 🍷" } },
  { id: "t15", t: { de: "Na toll.", at: "Heast!", it: "Ma dai!" } },
  { id: "t16", t: { de: "Läuft bei mir 😏", at: "Passt eh 😏", it: "Tutto a posto 😏" } },
];
export const CHAT_BY_ID = new Map(CHAT.map((c) => [c.id, c]));
export const chatText = (item, nat = "de") => item.e ?? item.t?.[nat] ?? item.t?.de ?? "";
export const UI_TEXT = {
  de: { ph: "Nachricht schreiben …", send: "Senden", empty: "Noch nichts geschrieben." },
  at: { ph: "Schreib wos …", send: "Schick's", empty: "No nix gschriebn." },
  it: { ph: "Scrivi un messaggio …", send: "Invia", empty: "Ancora nessun messaggio." },
};
