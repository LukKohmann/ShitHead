// Spielkarten als SVG – eigenes, schlichtes Design mit großen Indizes (auch klein gut lesbar).
import { RANK_SHORT, isRed, cardName } from "./sh-cards.js";

const INK = "#13201f";
const RED = "#c8283c";

// Farbsymbole im 10×10-Raster
const SUIT_PATH = {
  "♥": `<path d="M5 9.4 C1.2 6.6 0 4.6 0 2.8 C0 1.1 1.2 0 2.6 0 C3.8 0 4.6 .8 5 1.8 C5.4 .8 6.2 0 7.4 0 C8.8 0 10 1.1 10 2.8 C10 4.6 8.8 6.6 5 9.4Z"/>`,
  "♦": `<path d="M5 0 L9 5 L5 10 L1 5Z"/>`,
  "♠": `<path d="M5 0 C6.2 2 10 3.9 10 6.5 C10 8 8.9 9 7.6 9 C6.8 9 6.1 8.6 5.7 8 L6.4 10 L3.6 10 L4.3 8 C3.9 8.6 3.2 9 2.4 9 C1.1 9 0 8 0 6.5 C0 3.9 3.8 2 5 0Z"/>`,
  "♣": `<circle cx="5" cy="2.6" r="2.4"/><circle cx="2.4" cy="6.2" r="2.4"/><circle cx="7.6" cy="6.2" r="2.4"/><path d="M4.4 6 L3.5 10 L6.5 10 L5.6 6Z"/>`,
};

const suit = (s, x, y, size, fill) =>
  `<g transform="translate(${x} ${y}) scale(${size / 10})" fill="${fill}">${SUIT_PATH[s]}</g>`;

// Bildkarten-Motive (eigene, schlichte Zeichnung)
function figure(r, col) {
  const st = `stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"`;
  if (r === "K") return `<path d="M13 40 L13 26 L19.5 33 L25 22 L30.5 33 L37 26 L37 40 Z" fill="${col}" ${st}/>
    <rect x="13" y="40" width="24" height="4.5" rx="1" fill="#e3b04b" ${st}/>
    <circle cx="13" cy="25" r="2" fill="#e3b04b" ${st}/><circle cx="25" cy="21" r="2" fill="#e3b04b" ${st}/><circle cx="37" cy="25" r="2" fill="#e3b04b" ${st}/>`;
  if (r === "Q") return `<path d="M12 42 Q12 30 25 24 Q38 30 38 42 Z" fill="${col}" ${st}/>
    <path d="M14 42 Q25 36 36 42" fill="none" stroke="#e3b04b" stroke-width="2.2"/>
    <circle cx="25" cy="30" r="3" fill="#e3b04b" ${st}/><circle cx="18" cy="35" r="1.6" fill="#fff" ${st}/><circle cx="32" cy="35" r="1.6" fill="#fff" ${st}/>`;
  return `<path d="M12 42 Q11 30 23 29 Q35 28 37 42 Z" fill="${col}" ${st}/>
    <path d="M33 31 Q41 20 46 21 Q42 25 37 34" fill="#e3b04b" ${st}/>
    <rect x="11" y="40" width="27" height="4" rx="1.5" fill="#e3b04b" ${st}/>`;
}

// Joker: eigene Zeichnung (Narrenkappe mit Glöckchen)
function jokerSVG(c) {
  const col = isRed(c) ? RED : INK;
  const word = `<text font-size="6.2" font-weight="800" fill="${col}" font-family="Archivo, system-ui, sans-serif" letter-spacing=".3">`;
  const vert = (x, y, rot) => `<g transform="translate(${x} ${y}) rotate(${rot})">${word}JOKER</text></g>`;
  return `<svg viewBox="0 0 50 70" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Joker">
    ${vert(6.5, 4.5, 90)}${vert(43.5, 65.5, -90)}
    <g stroke="${INK}" stroke-width="1.5" stroke-linejoin="round" transform="translate(25 36) scale(.78) translate(-25 -34)">
      <path d="M13 44 Q14 30 10 22 Q19 28 25 20 Q31 28 40 22 Q36 30 37 44 Z" fill="${col}"/>
      <path d="M25 20 Q24 30 25 44" fill="none"/>
      <rect x="12" y="43" width="26" height="5" rx="2" fill="#e3b04b"/>
      <circle cx="10" cy="21" r="2.6" fill="#e3b04b"/><circle cx="25" cy="19" r="2.6" fill="#e3b04b"/><circle cx="40" cy="21" r="2.6" fill="#e3b04b"/>
    </g>
    <text x="25" y="58" text-anchor="middle" font-size="9" fill="${col}">★</text>
  </svg>`;
}

export function cardFaceSVG(c) {
  if (c.r === "X") return jokerSVG(c);
  const col = isRed(c) ? RED : INK;
  const idx = RANK_SHORT[c.r] ?? c.r;
  const narrow = idx.length > 1 ? ` textLength="11" lengthAdjust="spacingAndGlyphs"` : "";
  let center;
  if (c.r === "J" || c.r === "Q" || c.r === "K") center = `<g transform="translate(0 4)">${figure(c.r, col)}</g>`;
  else if (c.r === "A") center = suit(c.s, 13, 22, 24, col);
  else center = suit(c.s, 15, 25, 20, col);
  const badge = "";
  return `<svg viewBox="0 0 50 70" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${cardName(c)}">
    <text x="4" y="14.5" font-size="13" font-weight="800" fill="${col}" font-family="Archivo, system-ui, sans-serif" font-stretch="75%"${narrow}>${idx}</text>
    ${suit(c.s, 4.2, 17.5, 7.5, col)}
    ${center}
    <g transform="rotate(180 25 35)">
      <text x="4" y="14.5" font-size="13" font-weight="800" fill="${col}" font-family="Archivo, system-ui, sans-serif" font-stretch="75%"${narrow}>${idx}</text>
      ${suit(c.s, 4.2, 17.5, 7.5, col)}
    </g>${badge}</svg>`;
}
