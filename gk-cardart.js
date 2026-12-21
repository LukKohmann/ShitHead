// Kartenbilder als HTML (skaliert über --cw)
import { SPECIALS, SUIT_NAME } from "./gk-cards.js";

// Ein Symbol pro Farbe: Tropfen, Flamme, Stern, Blatt
export const SUIT_SVG = {
  blau: '<path d="M12 2.5C9.6 6 5.5 10.6 5.5 14.6a6.5 6.5 0 0 0 13 0C18.5 10.6 14.4 6 12 2.5z"/>',
  rot: '<path d="M12.6 2c.6 3.4 4.9 5.8 4.9 11.2A5.5 5.5 0 0 1 6.5 13.6c0-2.4 1.2-4 2.3-5 .1 1.9.8 3.1 2 3.4-.4-3.4.3-6.6 1.8-10z"/>',
  gelb: '<path d="M12 2.6l2.75 5.9 6.45.75-4.8 4.4 1.3 6.35L12 16.8 6.3 20l1.3-6.35-4.8-4.4 6.45-.75z"/>',
  gruen: '<path d="M20.5 3.5C10.8 3.4 4.2 8.3 4.2 15.3c0 1.6.4 3 1 4.2 1.2-4.6 4.6-8.3 9-10.6-3.6 3-6.2 6.7-7.2 11 8.3 1.6 13.8-4.5 13.5-16.4z"/>',
};
export const suitIcon = (s, cls = "si") => `<svg class="${cls} s-${s}" viewBox="0 0 24 24" aria-hidden="true">${SUIT_SVG[s]}</svg>`;

const STAR = '<svg viewBox="0 0 24 24" class="wiz" aria-hidden="true"><path d="M12 1.5l2.4 7.1 7.4.2-5.9 4.5 2.1 7.2L12 16.2l-6 4.3 2.1-7.2L2.2 8.8l7.4-.2z"/></svg>';
const BELL = '<svg viewBox="0 0 24 24" class="fool" aria-hidden="true"><path d="M4 9c2-4 5-5 8-2 3-3 6-2 8 2-2 0-3.5 1-4 3l-1 6H9l-1-6c-.5-2-2-3-4-3z"/><circle cx="4" cy="8.5" r="1.6"/><circle cx="20" cy="8.5" r="1.6"/><circle cx="12" cy="5.2" r="1.6"/></svg>';

// play: { as, s } für Gestaltenwandler / Jongleur / Wolke auf dem Tisch
export function cardHTML(c, play = null, cls = "", attrs = "") {
  const label = `aria-label="${cardLabel(c, play)}"`;
  if (c.k === "num") {
    return `<span class="card num s-${c.s} ${cls}" data-cid="${c.id}" ${label} ${attrs}>
      <span class="cv tl">${c.v}</span>${suitIcon(c.s, "si big")}<span class="cv br">${c.v}</span></span>`;
  }
  if (c.k === "Z") return `<span class="card wizard ${cls}" data-cid="${c.id}" ${label} ${attrs}><span class="cv tl">Z</span>${STAR}<span class="nm">Zauberer</span></span>`;
  if (c.k === "N") return `<span class="card fool ${cls}" data-cid="${c.id}" ${label} ${attrs}><span class="cv tl">N</span>${BELL}<span class="nm">Narr</span></span>`;
  const sp = SPECIALS[c.k];
  const val = c.k === "juggler" ? "7½" : c.k === "cloud" ? "9¾" : "";
  const tag = play?.as ? `<span class="as">${play.as === "Z" ? "als Zauberer" : "als Narr"}</span>`
    : play?.s ? `<span class="as">${suitIcon(play.s, "si tiny")}${SUIT_NAME[play.s]}</span>` : "";
  return `<span class="card special sp-${c.k} ${cls}" data-cid="${c.id}" ${label} ${attrs}>
    ${val ? `<span class="cv tl">${val}</span>` : ""}<span class="ic">${sp.icon}</span><span class="nm">${sp.name}</span>${tag}</span>`;
}
export function cardLabel(c, play) {
  if (c.k === "num") return `${SUIT_NAME[c.s]} ${c.v}`;
  const n = SPECIALS[c.k]?.name ?? "";
  if (play?.as) return `${n} als ${SPECIALS[play.as].name}`;
  if (play?.s) return `${n} in ${SUIT_NAME[play.s]}`;
  return n;
}
export const backHTML = (cls = "") => `<span class="card back ${cls}" aria-hidden="true"></span>`;
