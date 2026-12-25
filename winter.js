// Kacki Royal – Winter-Special (24.–27. Dezember): Schnee, Schneebälle, Glöckchen.
// Testen außerhalb der Tage: ?winter=1 (wieder aus: ?winter=0)

const FROM = "2026-12-24", TO = "2026-12-27";

export function winterOn() {
  try {
    const q = new URLSearchParams(location.search).get("winter");
    if (q === "1" || q === "0") localStorage.setItem("kr_winter", q);
    const o = localStorage.getItem("kr_winter");
    if (o === "1") return true;
    if (o === "0") return false;
  } catch {}
  const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());
  return day >= FROM && day <= TO;
}

const reduced = () => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };

// ------------------------------------------------------------------ Stil (einmal einhängen)
let styled = false;
function style() {
  if (styled) return; styled = true;
  const css = `
  .kr-snow { position: fixed; inset: 0; pointer-events: none; }
  .kr-fx { position: fixed; inset: 0; pointer-events: none; z-index: 60; overflow: hidden; }
  .kr-ball { position: absolute; width: 34px; height: 34px; margin: -17px 0 0 -17px; border-radius: 50%;
    background: radial-gradient(circle at 35% 30%, #fff 0 30%, #e6f0ff 55%, #b9cbe4 100%); box-shadow: 0 4px 10px rgba(0,0,0,.25); }
  .kr-splat { position: absolute; transform: translate(-50%, -50%); }
  .kr-splat svg { display: block; width: 100%; height: 100%; filter: drop-shadow(0 3px 6px rgba(0,0,0,.25)); }
  .kr-splat b { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%) rotate(-8deg); font: 900 clamp(26px, 7vw, 54px)/1 system-ui, sans-serif;
    color: #2b5a8a; letter-spacing: -.02em; white-space: nowrap; }
  .kr-drip { position: absolute; width: 10px; border-radius: 0 0 6px 6px; background: rgba(244,248,255,.95); }
  .kr-heartlet { position: absolute; font-size: 22px; line-height: 1; will-change: transform, opacity; }`;
  const s = document.createElement("style"); s.textContent = css; document.head.appendChild(s);
}
function fxLayer() {
  style();
  let l = document.querySelector(".kr-fx");
  if (!l) { l = document.createElement("div"); l.className = "kr-fx"; document.body.appendChild(l); }
  return l;
}

// ------------------------------------------------------------------ Töne (im Browser erzeugt)
let actx = null;
function ac() {
  try { actx ??= new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === "suspended") actx.resume(); return actx; } catch { return null; }
}
function bell(f, t0, dur = 0.9, gain = 0.16) {
  const c = ac(); if (!c) return;
  const t = c.currentTime + t0;
  for (const [mul, g] of [[1, 1], [2.76, 0.35], [5.4, 0.12]]) {
    const o = c.createOscillator(); o.type = "sine"; o.frequency.value = f * mul;
    const v = c.createGain(); v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(gain * g, t + 0.01); v.gain.exponentialRampToValueAtTime(0.0001, t + dur / mul ** 0.3);
    o.connect(v).connect(c.destination); o.start(t); o.stop(t + dur + 0.05);
  }
}
export const sounds = {
  // „Jingle Bells“ (Volksweise): E E E – E E E – E G C D E
  jingle() {
    const E = 659.3, G = 784, C = 523.3, D = 587.3;
    const notes = [[E, 0], [E, 0.2], [E, 0.4], [E, 0.8], [E, 1.0], [E, 1.2], [E, 1.6], [G, 1.8], [C, 2.1], [D, 2.3], [E, 2.5]];
    for (const [f, t] of notes) bell(f, t, 0.8);
    for (let i = 0; i < 12; i++) bell(2600 + Math.random() * 900, i * 0.23, 0.18, 0.025); // Schellen
  },
  chime() { bell(1046.5, 0, 1); bell(1568, 0.09, 1, 0.1); bell(2093, 0.18, 1, 0.06); },
  splat() {
    const c = ac(); if (!c) return;
    const t = c.currentTime;
    const b = c.createBuffer(1, c.sampleRate * 0.5, c.sampleRate); const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    const s = c.createBufferSource(); s.buffer = b;
    const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.setValueAtTime(2400, t); f.frequency.exponentialRampToValueAtTime(300, t + 0.4);
    const g = c.createGain(); g.gain.value = 0.7;
    s.connect(f).connect(g).connect(c.destination); s.start(t);
  },
  whoosh() {
    const c = ac(); if (!c) return;
    const t = c.currentTime;
    const b = c.createBuffer(1, c.sampleRate * 0.45, c.sampleRate); const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource(); s.buffer = b;
    const f = c.createBiquadFilter(); f.type = "bandpass"; f.Q.value = 1.4; f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(2200, t + 0.4);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    s.connect(f).connect(g).connect(c.destination); s.start(t);
  },
};

// ------------------------------------------------------------------ Schneefall
// density: Flocken pro 10 000 px², pile: Schnee sammelt sich unten, z: Ebene
export function startSnow({ density = 1, pile = false, z = 1 } = {}) {
  style();
  const cv = document.createElement("canvas");
  cv.className = "kr-snow"; cv.style.zIndex = z; cv.setAttribute("aria-hidden", "true");
  document.body.appendChild(cv);
  const g = cv.getContext("2d");
  let w = 0, h = 0, dpr = 1, flakes = [], extra = [], heap = [], wind = 0, windT = 0, lastX = null, running = true, prev = performance.now();
  const calm = reduced();
  const make = (top) => ({ x: Math.random() * w, y: top ? -10 - Math.random() * h * 0.2 : Math.random() * h, r: 1 + Math.random() * 2.6, v: 18 + Math.random() * 42, ph: Math.random() * 6.28, sw: 8 + Math.random() * 22, a: 0.55 + Math.random() * 0.45 });
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    w = innerWidth; h = innerHeight;
    cv.width = w * dpr; cv.height = h * dpr; cv.style.width = w + "px"; cv.style.height = h + "px";
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(((w * h) / 10000) * density * (calm ? 0.3 : 1));
    while (flakes.length < n) flakes.push(make(false));
    flakes.length = Math.min(flakes.length, n);
    const cols = Math.ceil(w / 6) + 1;
    if (heap.length !== cols) heap = Array.from({ length: cols }, (_, i) => heap[i] ?? 0);
  }
  resize();
  addEventListener("resize", resize);
  const onMove = (e) => { if (lastX != null) { wind = Math.max(-120, Math.min(120, wind + (e.clientX - lastX) * 0.8)); windT = 1; } lastX = e.clientX; };
  addEventListener("pointermove", onMove, { passive: true });
  const vis = () => { if (!document.hidden && running) { prev = performance.now(); requestAnimationFrame(tick); } };
  document.addEventListener("visibilitychange", vis);
  const maxHeap = Math.min(26, h * 0.04);
  function tick(now) {
    if (!running || document.hidden) return;
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    if (windT > 0) windT -= dt; else wind *= 1 - dt * 1.5;
    g.clearRect(0, 0, w, h);
    g.fillStyle = "#fff";
    for (const f of flakes) {
      f.ph += dt * 1.3;
      f.y += f.v * dt * (calm ? 0.5 : 1);
      f.x += (Math.sin(f.ph) * f.sw * 0.6 + wind * (f.r / 3)) * dt;
      const ground = pile ? h - (heap[Math.max(0, Math.min(heap.length - 1, Math.round(f.x / 6)))] || 0) : h + 5;
      if (f.y > ground) {
        if (pile && f.x > 0 && f.x < w) { const i = Math.round(f.x / 6); for (let k = -2; k <= 2; k++) if (heap[i + k] != null) heap[i + k] = Math.min(maxHeap * (0.75 + 0.25 * Math.sin((i + k) * 0.21)), heap[i + k] + 0.22 * (1 - Math.abs(k) * 0.3)); }
        Object.assign(f, make(true));
      }
      if (f.x < -10) f.x = w + 10; else if (f.x > w + 10) f.x = -10;
      g.globalAlpha = f.a; g.beginPath(); g.arc(f.x, f.y, f.r, 0, 6.283); g.fill();
    }
    for (let i = extra.length - 1; i >= 0; i--) {
      const f = extra[i];
      f.vy += 260 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.life -= dt;
      g.globalAlpha = Math.max(0, f.life); g.beginPath(); g.arc(f.x, f.y, f.r, 0, 6.283); g.fill();
      if (f.life <= 0) extra.splice(i, 1);
    }
    g.globalAlpha = 1;
    if (pile) {
      g.beginPath(); g.moveTo(0, h);
      heap.forEach((y, i) => g.lineTo(i * 6, h - y));
      g.lineTo(w, h); g.closePath();
      const grd = g.createLinearGradient(0, h - maxHeap, 0, h); grd.addColorStop(0, "#ffffff"); grd.addColorStop(1, "#dce8f7");
      g.fillStyle = grd; g.shadowColor = "rgba(0,0,0,.25)"; g.shadowBlur = 8; g.fill(); g.shadowBlur = 0;
    }
  }
  requestAnimationFrame(tick);
  return {
    burst(x, y, n = 26) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = 60 + Math.random() * 220; extra.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 120, r: 1.5 + Math.random() * 3, life: 0.7 + Math.random() * 0.6 }); } },
    stop() { running = false; cv.remove(); removeEventListener("resize", resize); removeEventListener("pointermove", onMove); document.removeEventListener("visibilitychange", vis); },
  };
}

// ------------------------------------------------------------------ Schneebälle
const BLOB = (seed = Math.random()) => {
  const pts = [], n = 14;
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, r = 36 + ((Math.sin(seed * 99 + i * 2.7) + 1) / 2) * 12 + (i % 3 === 0 ? 8 : 0); pts.push([50 + Math.cos(a) * r, 50 + Math.sin(a) * r]); }
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n; i++) { const p = pts[(i + 1) % n], q = pts[i]; d += ` Q${q[0] + (p[0] - q[0]) * 0.5 + (Math.random() - 0.5) * 6},${q[1] + (p[1] - q[1]) * 0.5 + (Math.random() - 0.5) * 6} ${p[0]},${p[1]}`; }
  const dots = Array.from({ length: 7 }, () => { const a = Math.random() * 6.28, r = 50 + Math.random() * 10; return `<circle cx="${50 + Math.cos(a) * r}" cy="${50 + Math.sin(a) * r}" r="${2 + Math.random() * 4}"/>`; }).join("");
  return `<svg viewBox="-12 -12 124 124" aria-hidden="true"><g fill="#f4f8ff" stroke="#c9d8ec" stroke-width="1.5"><path d="${d} Z"/>${dots}</g><ellipse cx="40" cy="38" rx="16" ry="9" fill="#fff" opacity=".9"/></svg>`;
};
// Platsch an einer Stelle (x, y in px)
export function splatAt(x, y, { size = 90, sound = true, text = "", hold = 900 } = {}) {
  const l = fxLayer();
  const el = document.createElement("div");
  el.className = "kr-splat";
  Object.assign(el.style, { left: x + "px", top: y + "px", width: size + "px", height: size + "px" });
  el.innerHTML = BLOB() + (text ? `<b>${text}</b>` : "");
  l.appendChild(el);
  if (sound) sounds.splat();
  el.animate([{ transform: "translate(-50%,-50%) scale(.2)", opacity: 1 }, { transform: "translate(-50%,-50%) scale(1.08)", offset: 0.15 }, { transform: "translate(-50%,-50%) scale(1)", opacity: 1, offset: 0.25 }, { transform: "translate(-50%, -40%) scale(1)", opacity: 1, offset: 0.8 }, { transform: "translate(-50%, -30%) scale(.95)", opacity: 0 }],
    { duration: hold + 900, easing: "ease-out" }).onfinish = () => el.remove();
  if (size > 150) for (let i = 0; i < 5; i++) {
    const d = document.createElement("div"); d.className = "kr-drip";
    Object.assign(d.style, { left: x - size * 0.3 + Math.random() * size * 0.6 + "px", top: y + size * 0.15 + "px", height: "0px" });
    l.appendChild(d);
    d.animate([{ height: "0px", opacity: 1 }, { height: 30 + Math.random() * 60 + "px", opacity: 1, offset: 0.7 }, { height: 80 + "px", opacity: 0 }], { duration: hold + 900, delay: 200 + Math.random() * 300, easing: "ease-in", fill: "both" }).onfinish = () => d.remove();
  }
  return el;
}
// Schneeball fliegt von (fx, fy) nach (x, y) und platscht
export function throwBall(x, y, { from, sound = true, size = 90, text = "", onHit } = {}) {
  const l = fxLayer();
  const f = from ?? { x: Math.random() < 0.5 ? -40 : innerWidth + 40, y: innerHeight * (0.55 + Math.random() * 0.3) };
  const b = document.createElement("div"); b.className = "kr-ball"; l.appendChild(b);
  if (sound) sounds.whoosh();
  const dur = reduced() ? 1 : 520;
  const peak = Math.min(f.y, y) - 120;
  const frames = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10, px = f.x + (x - f.x) * t, py = (1 - t) * (1 - t) * f.y + 2 * (1 - t) * t * peak + t * t * y;
    frames.push({ left: px + "px", top: py + "px", transform: `scale(${0.7 + t * 0.6}) rotate(${t * 540}deg)` });
  }
  b.animate(frames, { duration: dur, easing: "linear", fill: "forwards" }).onfinish = () => { b.remove(); splatAt(x, y, { size, sound, text }); onHit?.(); };
}
// Treffer mitten ins Gesicht (eigener Bildschirm)
export function screenSplat({ sound = true } = {}) {
  const x = innerWidth * (0.4 + Math.random() * 0.2), y = innerHeight * (0.38 + Math.random() * 0.15);
  const size = Math.min(innerWidth, innerHeight) * 0.62;
  splatAt(x, y, { size, sound, text: "PLATSCH!", hold: 1300 });
}
// Kleine Herzchen in den Flaggenfarben steigen auf
export function heartlets(x, y, n = 12) {
  const l = fxLayer();
  const glyphs = ["❤️", "🤍", "❤️", "🖤", "💛", "❤️"];
  for (let i = 0; i < n; i++) {
    const s = document.createElement("span"); s.className = "kr-heartlet"; s.textContent = glyphs[i % glyphs.length];
    Object.assign(s.style, { left: x + "px", top: y + "px" });
    l.appendChild(s);
    const dx = (Math.random() - 0.5) * 220, dy = -120 - Math.random() * 160, r = (Math.random() - 0.5) * 60;
    s.animate([{ transform: "translate(-50%,-50%) scale(.4)", opacity: 1 }, { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(${0.8 + Math.random() * 0.7}) rotate(${r}deg)`, opacity: 0 }],
      { duration: 1100 + Math.random() * 600, easing: "cubic-bezier(.2,.7,.3,1)" }).onfinish = () => s.remove();
  }
}
