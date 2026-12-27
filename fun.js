// Kacki Royal – Spaß-Effekte: Aufnehm-Gags, Schnellchat-Blasen, Richtungswechsel. Nur DOM + WebAudio, für 2D und 3D.
import { CHAT, CHAT_BY_ID, chatText, UI_TEXT } from "./chat.js";

const reduced = () => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };
const CSS = `
.fun-fx { position: fixed; inset: 0; pointer-events: none; z-index: 62; overflow: hidden; }
.fun-fx > div { position: absolute; }
.gag-emo { line-height: 1; filter: drop-shadow(0 4px 6px rgba(0,0,0,.35)); will-change: transform, opacity; }
.gag-cap { padding: .38em .9em .42em; border-radius: 999px; background: #fbf7ef; color: #1d1220; font: 900 15px/1.1 system-ui, sans-serif; white-space: nowrap;
  border: 3px solid #1d1220; box-shadow: 0 8px 18px rgba(0,0,0,.4); }
.gag-cap.me { border-width: 4px; }
.gag-cloud { line-height: 1; }
.gag-cloud span { display: block; filter: grayscale(.7) brightness(.75) drop-shadow(0 8px 10px rgba(0,0,0,.4)); }
.gag-drop { width: 3px; border-radius: 2px; background: linear-gradient(rgba(190,227,255,0), #8cc8ff 40%, #3f8fd8); }
.gag-gray { inset: 0; background: rgba(40,52,74,.32); }
.gag-bolt { inset: 0; }
.gag-bolt svg { position: absolute; inset: 0; overflow: visible; }
.gag-bolt .glow { fill: none; stroke: #9fd4ff; stroke-width: 14; stroke-linejoin: round; opacity: .55; filter: blur(5px); }
.gag-bolt .core { fill: none; stroke: #fff; stroke-width: 4; stroke-linejoin: round; }
.gag-flash { inset: 0; background: radial-gradient(circle, rgba(255,255,255,.95), rgba(200,230,255,.55) 55%, rgba(200,230,255,0) 72%); }
.gag-orbit { border-radius: 50%; }
.gag-orbit i { position: absolute; left: 50%; top: 50%; width: 15%; height: 21%; border-radius: 3px; background: #1f3a5f; border: 2px solid #fbf7ef; box-shadow: 0 3px 6px rgba(0,0,0,.3);
  transform: translate(-50%, -50%) rotate(var(--a)) translateY(-230%); }
.gag-dir { display: grid; justify-items: center; gap: 4px; }
.gag-dir span { display: block; font: 900 130px/1 system-ui, sans-serif; color: #f2c14e; text-shadow: 0 0 30px rgba(242,193,78,.7), 0 6px 0 #1d1220; }
.gag-dir b { padding: 6px 16px; border-radius: 999px; background: #f2c14e; color: #1d1220; font: 900 20px/1.1 system-ui, sans-serif; white-space: nowrap; box-shadow: 0 8px 20px rgba(0,0,0,.4); }
.chat-emo { font-size: 50px; line-height: 1; filter: drop-shadow(0 6px 8px rgba(0,0,0,.4)); }
.chat-bub { max-width: 230px; padding: 8px 13px 9px; border-radius: 16px; background: #fbf7ef; color: #1d1220; font: 700 14px/1.3 system-ui, sans-serif; text-align: center;
  box-shadow: 0 10px 22px rgba(0,0,0,.4); white-space: normal; width: max-content; }
.chat-bub.long { max-width: 280px; }
.chat-bub b { display: block; font-size: 11px; font-weight: 800; color: #8a5a73; margin-bottom: 1px; }
.chat-bub::after { content: ""; position: absolute; left: 50%; bottom: -7px; width: 14px; height: 14px; background: #fbf7ef; transform: translateX(-50%) rotate(45deg); border-radius: 2px; }
.chat-bub.below::after { bottom: auto; top: -7px; }
.chat-bub.side::after { display: none; }
`;
let layer = null;
function fx() {
  if (layer?.isConnected) return layer;
  if (!document.getElementById("fun-css")) { const st = document.createElement("style"); st.id = "fun-css"; st.textContent = CSS; document.head.appendChild(st); }
  layer = document.createElement("div");
  layer.className = "fun-fx";
  layer.setAttribute("aria-hidden", "true");
  document.body.appendChild(layer);
  return layer;
}
const el = (cls, html = "", style = {}) => { const d = document.createElement("div"); d.className = cls; d.innerHTML = html; Object.assign(d.style, style); fx().appendChild(d); return d; };
const px = (v) => `${Math.round(v)}px`;
const rnd = (a, b) => a + Math.random() * (b - a);

// ------------------------------------------------------------------ Töne
let actx = null, noiseBuf = null;
function ac() {
  try {
    actx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === "suspended") actx.resume();
    if (!noiseBuf) { noiseBuf = actx.createBuffer(1, actx.sampleRate * 2, actx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    return actx;
  } catch { return null; }
}
function tone(type, f0, f1, dur, gain = 0.2, delay = 0, lp = 1800, vib = 0) {
  const c = ac(); if (!c) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  if (vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 6; lg.gain.value = vib; l.connect(lg).connect(o.frequency); l.start(t); l.stop(t + dur); }
  const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = lp;
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.03); g.gain.setValueAtTime(gain, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(f).connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, type, f0, f1, gain = 0.4, delay = 0, q = 1) {
  const c = ac(); if (!c) return;
  const t = c.currentTime + delay;
  const s = c.createBufferSource(); s.buffer = noiseBuf;
  const f = c.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(c.destination); s.start(t); s.stop(t + dur + 0.05);
}
const SFX = {
  plop: (d = 0) => tone("sine", 520, 140, 0.14, 0.22, d, 3000),
  fart: (d = 0) => { const c = ac(); if (!c) return; const t = c.currentTime + d; const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.setValueAtTime(95, t);
    for (let i = 1; i < 12; i++) o.frequency.setValueAtTime(70 + Math.random() * 60, t + i * 0.05); o.frequency.exponentialRampToValueAtTime(45, t + 0.7);
    const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 520; const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.45, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
    o.connect(f).connect(g).connect(c.destination); o.start(t); o.stop(t + 0.8); },
  // „Wah wah wah waaah“
  trombone: () => { [[392, 370], [370, 349], [349, 330]].forEach(([a, b], i) => tone("sawtooth", a, b, 0.42, 0.16, i * 0.45, 1100)); tone("sawtooth", 330, 300, 1.3, 0.16, 1.35, 1100, 9); },
  zap: () => { noise(0.35, "highpass", 6000, 1500, 0.5); noise(0.9, "lowpass", 1200, 80, 0.7, 0.08); tone("square", 1200, 60, 0.3, 0.08); },
  whirl: () => { noise(1.3, "bandpass", 300, 2600, 0.4, 0, 2); noise(0.5, "bandpass", 2600, 500, 0.3, 1.2, 2); },
  sob: () => { for (let i = 0; i < 4; i++) tone("triangle", 700 - i * 30, 420 - i * 30, 0.3, 0.14, i * 0.32, 2500, 14); },
  pop: () => tone("sine", 900, 1500, 0.08, 0.12, 0, 4000),
  swoosh: () => { noise(0.6, "bandpass", 500, 3000, 0.35, 0, 1.5); tone("sine", 600, 1200, 0.35, 0.08, 0.2, 3000); },
};

// ------------------------------------------------------------------ Aufnehm-Gags
// Gleiche Nummer → gleicher Gag auf allen Geräten
export const GAGS = ["poo", "cloud", "zap", "tornado", "cry"];
const CAPTIONS = {
  poo: ["Kacki-Regen!", "Volltreffer 💩", "Das stinkt!"],
  cloud: ["Heute nicht dein Tag …", "Regenwetter …", "Alles grau."],
  zap: ["ZZZAP!", "Getroffen!", "Wie vom Blitz getroffen"],
  tornado: ["Alles deins!", "Einmal alles, bitte!", "Wirbelwind!"],
  cry: ["Mimimi!", "Nicht weinen …", "Taschentuch?"],
  snow: ["PLATSCH!"],
};
export function gagFor(n, winter = false) {
  const pool = winter ? ["snow", ...GAGS] : GAGS;
  const h = Math.abs(Math.sin(Number(n) * 91.17) * 10000) % 1;
  return pool[Math.floor(h * pool.length)];
}
// x, y: Mitte des Spielers auf dem Bildschirm. me: ich selbst → groß über den ganzen Bildschirm.
export function playGag(kind, { x, y, me = false, sound = true, n = 0 } = {}) {
  if (me) { x = innerWidth / 2; y = innerHeight * 0.45; }
  const s = me ? Math.min(2.2, Math.max(1.3, Math.min(innerWidth, innerHeight) / 300)) : 1;
  const capList = CAPTIONS[kind] ?? ["Aufnehmen!"];
  caption(x, y + (me ? 110 : 62) * s, capList[Math.abs(n) % capList.length], s, me);
  ({ poo, cloud, zap, tornado, cry })[kind]?.(x, y, s, sound, me);
}
function caption(x, y, text, s, me) {
  const c = el(`gag-cap ${me ? "me" : ""}`, text, { left: px(x), top: px(y), fontSize: px(15 * Math.min(s, 1.6)) });
  c.animate([{ transform: "translate(-50%,-50%) scale(.3) rotate(-8deg)", opacity: 0 }, { transform: "translate(-50%,-50%) scale(1.12) rotate(3deg)", opacity: 1, offset: 0.12 },
    { transform: "translate(-50%,-50%) scale(1) rotate(-2deg)", opacity: 1, offset: 0.2 }, { transform: "translate(-50%,-50%) scale(1) rotate(-2deg)", opacity: 1, offset: 0.85 }, { transform: "translate(-50%,-70%) scale(.9)", opacity: 0 }],
  { duration: 2200, easing: "ease-out" }).onfinish = () => c.remove();
}
function poo(x, y, s, sound) {
  const n = reduced() ? 4 : 11;
  for (let i = 0; i < n; i++) {
    const tx = x + rnd(-70, 70) * s, ty = y + rnd(-25, 25) * s, d = i * 90 + rnd(0, 60);
    const p = el("gag-emo", "💩", { left: px(tx), top: px(ty), fontSize: px(rnd(26, 40) * s) });
    p.animate([{ transform: `translate(-50%, ${px(-260 * s)}) rotate(${rnd(-60, 60)}deg)`, opacity: 1 }, { transform: "translate(-50%,-50%) scale(1.25,.7)", opacity: 1, offset: 0.45 },
      { transform: `translate(-50%, ${px(-40 * s)}) scale(.95,1.05)`, offset: 0.6 }, { transform: "translate(-50%,-50%) scale(1)", opacity: 1, offset: 0.72 }, { transform: "translate(-50%,-30%) scale(.8)", opacity: 0 }],
    { duration: 1500, delay: d, easing: "cubic-bezier(.5,0,.75,1)", fill: "both" }).onfinish = () => p.remove();
    if (sound && i % 2 === 0) SFX.plop(d / 1000 + 0.65);
  }
  if (sound) SFX.fart(1.3);
}
function cloud(x, y, s, sound, me) {
  const top = y - 95 * s;
  const c = el("gag-cloud", `<span>☁️</span>`, { left: px(x), top: px(top), fontSize: px(90 * s) });
  c.animate([{ transform: "translate(-50%,-50%) scale(.2)", opacity: 0 }, { transform: "translate(-50%,-50%) scale(1.05)", opacity: 1, offset: 0.12 }, { transform: "translate(-52%,-50%) scale(1)", offset: 0.5 },
    { transform: "translate(-48%,-50%) scale(1)", opacity: 1, offset: 0.88 }, { transform: "translate(-50%,-60%) scale(.9)", opacity: 0 }], { duration: 2600, easing: "ease-in-out" }).onfinish = () => c.remove();
  const drops = reduced() ? 6 : 26;
  for (let i = 0; i < drops; i++) {
    const dx = x + rnd(-55, 55) * s, dl = 250 + rnd(0, 1700);
    const d = el("gag-drop", "", { left: px(dx), top: px(top + 25 * s), height: px(14 * s) });
    d.animate([{ transform: "translateY(0)", opacity: 0 }, { opacity: 0.9, offset: 0.1 }, { transform: `translateY(${px(110 * s)})`, opacity: 0.9, offset: 0.9 }, { transform: `translateY(${px(120 * s)})`, opacity: 0 }],
      { duration: 420, delay: dl, easing: "linear", fill: "both" }).onfinish = () => d.remove();
  }
  if (me) { const g = el("gag-gray"); g.animate([{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: 2600 }).onfinish = () => g.remove(); }
  if (sound) SFX.trombone();
}
function zap(x, y, s, sound, me) {
  const sx = x + rnd(-60, 60), w = innerWidth, h = innerHeight;
  let pts = [[sx, -10]], cx = sx, cy = -10;
  const steps = 9;
  for (let i = 1; i <= steps; i++) { const t = i / steps; cy = -10 + (y - 20 * s + 10) * t; cx = sx + (x - sx) * t + (i < steps ? rnd(-28, 28) : 0); pts.push([cx, cy]); }
  const path = pts.map(([a, b], i) => `${i ? "L" : "M"}${a.toFixed(1)} ${b.toFixed(1)}`).join(" ");
  const svg = el("gag-bolt", `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><path d="${path}" class="glow"/><path d="${path}" class="core"/></svg>`);
  svg.animate([{ opacity: 1 }, { opacity: 0.2, offset: 0.15 }, { opacity: 1, offset: 0.25 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], { duration: 650 }).onfinish = () => svg.remove();
  const fl = el("gag-flash", "", me ? {} : { left: px(x), top: px(y), width: px(240 * s), height: px(240 * s), inset: "auto", borderRadius: "50%", transform: "translate(-50%,-50%)" });
  fl.animate([{ opacity: 0.95 }, { opacity: 0 }], { duration: 380 }).onfinish = () => fl.remove();
  for (let i = 0; i < 6; i++) {
    const p = el("gag-emo", "💨", { left: px(x + rnd(-30, 30) * s), top: px(y + rnd(-10, 20) * s), fontSize: px(rnd(24, 36) * s) });
    p.animate([{ transform: "translate(-50%,-50%) scale(.3)", opacity: 0.9 }, { transform: `translate(calc(-50% + ${px(rnd(-70, 70) * s)}), calc(-50% - ${px(rnd(40, 110) * s)})) scale(1.4)`, opacity: 0 }],
      { duration: 1300, delay: 300 + i * 70, easing: "ease-out", fill: "both" }).onfinish = () => p.remove();
  }
  const star = el("gag-emo", "😵‍💫", { left: px(x), top: px(y), fontSize: px(54 * s) });
  star.animate([{ transform: "translate(-50%,-50%) scale(0)", opacity: 0 }, { transform: "translate(-50%,-50%) scale(1.2) rotate(-10deg)", opacity: 1, offset: 0.25 }, { transform: "translate(-50%,-50%) rotate(10deg)", opacity: 1, offset: 0.6 }, { transform: "translate(-50%,-50%) scale(.8)", opacity: 0 }],
    { duration: 1700, delay: 250, fill: "both" }).onfinish = () => star.remove();
  if (sound) SFX.zap();
}
function tornado(x, y, s, sound) {
  const t = el("gag-emo", "🌪️", { left: px(x), top: px(y - 10 * s), fontSize: px(80 * s) });
  t.animate([{ transform: "translate(-50%,-50%) scale(.2)", opacity: 0 }, { transform: "translate(-50%,-50%) scale(1.1)", opacity: 1, offset: 0.2 }, { transform: "translate(-56%,-50%) scale(1)", offset: 0.45 },
    { transform: "translate(-44%,-50%) scale(1)", opacity: 1, offset: 0.7 }, { transform: "translate(-50%,-50%) scale(.1)", opacity: 0 }], { duration: 1900, easing: "ease-in-out" }).onfinish = () => t.remove();
  const ring = el("gag-orbit", Array.from({ length: 8 }, (_, i) => `<i style="--a:${i * 45}deg"></i>`).join(""), { left: px(x), top: px(y), width: px(150 * s), height: px(150 * s) });
  ring.animate([{ transform: "translate(-50%,-50%) rotate(0) scale(1.4)", opacity: 0 }, { opacity: 1, offset: 0.15 }, { transform: "translate(-50%,-50%) rotate(900deg) scale(1)", opacity: 1, offset: 0.7 }, { transform: "translate(-50%,-50%) rotate(1300deg) scale(0)", opacity: 0 }],
    { duration: 1800, easing: "cubic-bezier(.3,0,.6,1)" }).onfinish = () => ring.remove();
  if (sound) SFX.whirl();
}
function cry(x, y, s, sound) {
  const f = el("gag-emo", "😭", { left: px(x), top: px(y - 10 * s), fontSize: px(70 * s) });
  f.animate([{ transform: "translate(-50%,-50%) scale(0)" }, { transform: "translate(-50%,-50%) scale(1.15)", offset: 0.15 }, { transform: "translate(-50%,-50%) scale(1) rotate(-6deg)", offset: 0.4 },
    { transform: "translate(-50%,-50%) scale(1) rotate(6deg)", offset: 0.7 }, { transform: "translate(-50%,-50%) scale(.6)", opacity: 0 }], { duration: 2100, easing: "ease-in-out" }).onfinish = () => f.remove();
  const n = reduced() ? 4 : 16;
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? 1 : -1, dx = side * rnd(60, 130) * s, up = rnd(30, 80) * s;
    const d = el("gag-emo", "💧", { left: px(x + side * 14 * s), top: px(y - 14 * s), fontSize: px(rnd(14, 22) * s) });
    d.animate([{ transform: "translate(-50%,-50%)", opacity: 1 }, { transform: `translate(calc(-50% + ${px(dx * 0.5)}), calc(-50% - ${px(up)}))`, offset: 0.4 }, { transform: `translate(calc(-50% + ${px(dx)}), calc(-50% + ${px(60 * s)}))`, opacity: 0 }],
      { duration: 900, delay: 150 + i * 90, easing: "linear", fill: "both" }).onfinish = () => d.remove();
  }
  if (sound) SFX.sob();
}

// ------------------------------------------------------------------ Schnellchat-Blasen
// x, y: Ankerpunkt (über dem Kopf / Platz). up: Blase nach oben statt nach unten öffnen.
// msg: { id } (Schnellchat, in der Sprache von nat) oder { text } (frei geschrieben)
export function chatBubble(msg, { x, y, name = "", sound = true, below = false, side = false, nat = "de" } = {}) {
  const item = msg.id ? CHAT_BY_ID.get(msg.id) : null;
  const text = item ? chatText(item, nat) : String(msg.text ?? "");
  if (!text) return;
  if (item?.e) {
    const e = el("chat-emo", item.e, { left: px(x), top: px(y) });
    e.animate([{ transform: "translate(-50%,-50%) scale(0)", opacity: 0 }, { transform: "translate(-50%,-80%) scale(1.35)", opacity: 1, offset: 0.15 }, { transform: "translate(-50%,-90%) scale(1)", opacity: 1, offset: 0.3 },
      { transform: "translate(-50%,-150%) scale(1)", opacity: 1, offset: 0.85 }, { transform: "translate(-50%,-190%) scale(.8)", opacity: 0 }], { duration: 2600, easing: "ease-out" }).onfinish = () => e.remove();
  } else {
    const long = text.length > 40;
    const b = el(`chat-bub ${below ? "below" : ""} ${side ? "side" : ""} ${long ? "long" : ""}`, `${name ? `<b>${esc(name)}</b>` : ""}${esc(text)}`, { left: px(Math.max(110, Math.min(innerWidth - 110, x))), top: px(y) });
    b.animate([{ transform: `translate(-50%, ${below ? "0" : "-100%"}) scale(.5)`, opacity: 0 }, { transform: `translate(-50%, ${below ? "0" : "-100%"}) scale(1.06)`, opacity: 1, offset: 0.06 },
      { transform: `translate(-50%, ${below ? "0" : "-100%"}) scale(1)`, opacity: 1, offset: 0.1 }, { transform: `translate(-50%, ${below ? "0" : "-100%"}) scale(1)`, opacity: 1, offset: 0.9 }, { transform: `translate(-50%, ${below ? "8px" : "calc(-100% - 8px)"})`, opacity: 0 }],
    { duration: long ? 5200 : 3400, easing: "ease-out" }).onfinish = () => b.remove();
  }
  if (sound) SFX.pop();
}
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Chat-Panel: Verlauf, Schreibfeld, Smileys und Sprüche in der eigenen Sprache
// log: [{ name, nat, text?, id?, me }]
export function chatPanelHTML({ nat = "de", log = [], draft = "" } = {}) {
  const T = UI_TEXT[nat] ?? UI_TEXT.de;
  const line = (m) => `<div class="cl ${m.me ? "me" : ""}"><b>${esc(m.name)}</b> ${esc(m.id ? chatText(CHAT_BY_ID.get(m.id) ?? {}, m.nat) : m.text)}</div>`;
  return `<div class="chatpanel" role="dialog" aria-label="Chat">
    <div class="clog" aria-live="polite">${log.length ? log.slice(-30).map(line).join("") : `<div class="cl empty">${esc(T.empty)}</div>`}</div>
    <form class="cform" data-form="chat" autocomplete="off"><input name="chattext" maxlength="140" placeholder="${esc(T.ph)}" value="${esc(draft)}" enterkeyhint="send" autocomplete="off"><button class="btn mini" type="submit">${esc(T.send)}</button></form>
    <div class="emos">${CHAT.filter((c) => c.e).map((c) => `<button type="button" data-act="chat" data-id="${c.id}" aria-label="${c.e}">${c.e}</button>`).join("")}</div>
    <div class="lines">${CHAT.filter((c) => c.t).map((c) => `<button type="button" data-act="chat" data-id="${c.id}">${esc(chatText(c, nat))}</button>`).join("")}</div>
  </div>`;
}

// Richtungswechsel: großer Pfeil, der sich umdreht
export function directionFlash(dir, sound = true) {
  const a = el("gag-dir", `<span>${dir === -1 ? "↺" : "↻"}</span><b>Richtung gedreht!</b>`, { left: "50%", top: "42%" });
  a.animate([{ transform: "translate(-50%,-50%) scale(.3)", opacity: 0 }, { transform: "translate(-50%,-50%) scale(1.08)", opacity: 1, offset: 0.25 }, { transform: "translate(-50%,-50%) scale(1)", opacity: 1, offset: 0.8 }, { transform: "translate(-50%,-50%) scale(.85)", opacity: 0 }],
    { duration: 1600, easing: "ease-out" }).onfinish = () => a.remove();
  a.querySelector("span").animate([{ transform: "rotate(0)" }, { transform: `rotate(${dir === -1 ? -360 : 360}deg)` }], { duration: 900, easing: "cubic-bezier(.3,1.3,.5,1)" });
  if (sound) SFX.swoosh();
}
