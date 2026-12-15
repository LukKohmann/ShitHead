import { DurableObject } from "cloudflare:workers";
import * as G from "./game.js";
import { cleanName, nameKey, validName, groupKey, PIN_RE } from "./cards.js";

const ROOM_RE = /^[A-Z0-9]{4,8}$/;
const CLEANUP_MS = 24 * 60 * 60 * 1000; // leere Räume nach 24 h löschen
const MAX_FAILS = 5;                     // so viele falsche PINs, dann kurze Sperre
const LOCK_MS = 10 * 60 * 1000;

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});
const registry = (env) => env.REGISTRY.get(env.REGISTRY.idFromName("global"));

// Vergleich ohne Zeit-Verrat (für den Admin-Schlüssel)
function sameText(a, b) {
  a = String(a ?? ""); b = String(b ?? "");
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const m = url.pathname.match(/^\/ws\/([A-Za-z0-9]+)$/);
    if (m) {
      const code = m[1].toUpperCase();
      if (!ROOM_RE.test(code)) return new Response("Ungültiger Raumcode", { status: 400 });
      if (request.headers.get("Upgrade") !== "websocket") return new Response("WebSocket erwartet", { status: 426 });
      const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(code));
      return stub.fetch(request);
    }
    // Gibt es den Namen schon? (Startseite zeigt dann „PIN eingeben“ statt „PIN wählen“)
    if (url.pathname === "/api/user") {
      return json(await registry(env).lookup(url.searchParams.get("name") || ""));
    }
    // Admin: PINs nachschauen und zurücksetzen – nur mit dem geheimen ADMIN_KEY
    if (url.pathname === "/api/admin") {
      if (request.method !== "POST") return json({ error: "POST erwartet" }, 405);
      if (!env.ADMIN_KEY) return json({ error: "ADMIN_KEY ist in Cloudflare noch nicht gesetzt (Worker → Settings → Variables and Secrets)." }, 503);
      const given = decodeURIComponent(request.headers.get("x-admin-key") || "").trim();
      if (!sameText(given, String(env.ADMIN_KEY).trim())) return json({ error: `Falscher Admin-Schlüssel (du hast ${given.length} Zeichen eingegeben, hinterlegt sind ${String(env.ADMIN_KEY).trim().length}).` }, 401);
      let body = {};
      try { body = await request.json(); } catch {}
      return json(await registry(env).admin(body));
    }
    return env.ASSETS.fetch(request);
  },
};

// ======================================================================
// Registry: EIN zentrales Durable Object für alle Konten und Kaki-Stände.
//   u:<name klein>   → { name, pin, created, lastSeen, fails, lockUntil }
//   g:<a|b|c>        → { key, members, rounds, kakis: { name klein: n }, since, last, resets }
// ======================================================================
export class Registry extends DurableObject {
  get db() { return this.ctx.storage; }

  async lookup(name) {
    name = cleanName(name);
    if (!validName(name)) return { valid: false, exists: false };
    const u = await this.db.get("u:" + nameKey(name));
    return { valid: true, exists: !!u, name: u?.name ?? name };
  }

  async auth(name, pin) {
    name = cleanName(name);
    pin = String(pin ?? "");
    if (!validName(name)) return { ok: false, msg: "Name: 2–16 Zeichen, mit Buchstabe oder Zahl am Anfang." };
    if (!PIN_RE.test(pin)) return { ok: false, msg: "Die PIN hat genau 4 Ziffern." };
    const key = "u:" + nameKey(name);
    const t = Date.now();
    const u = await this.db.get(key);
    if (!u) {
      await this.db.put(key, { name, pin, created: t, lastSeen: t, fails: 0, lockUntil: 0 });
      return { ok: true, name, created: true };
    }
    if (u.lockUntil > t) return { ok: false, msg: `Zu viele falsche PINs für ${u.name}. Versuch es in ${Math.ceil((u.lockUntil - t) / 60000)} Min. nochmal.` };
    if (u.pin !== pin) {
      u.fails = (u.fails || 0) + 1;
      let msg = `Falsche PIN für ${u.name}. Noch ${MAX_FAILS - u.fails} ${MAX_FAILS - u.fails === 1 ? "Versuch" : "Versuche"}.`;
      if (u.fails >= MAX_FAILS) { u.fails = 0; u.lockUntil = t + LOCK_MS; msg = `Falsche PIN – ${u.name} ist jetzt 10 Minuten gesperrt.`; }
      await this.db.put(key, u);
      return { ok: false, msg };
    }
    u.fails = 0; u.lastSeen = t;
    await this.db.put(key, u);
    return { ok: true, name: u.name, created: false };
  }

  blankGroup(names) {
    return { key: groupKey(names), members: names, rounds: 0, kakis: {}, since: null, last: null, resets: 0 };
  }

  async group(names) {
    const key = groupKey(names);
    const g = await this.db.get("g:" + key);
    return g ? { ...g, members: names } : this.blankGroup(names);
  }

  async record(names, loser) {
    const key = groupKey(names);
    const g = (await this.db.get("g:" + key)) ?? this.blankGroup(names);
    const t = Date.now();
    g.members = names;
    g.rounds++;
    g.kakis[nameKey(loser)] = (g.kakis[nameKey(loser)] || 0) + 1;
    g.since ??= t;
    g.last = t;
    await this.db.put("g:" + key, g);
    return g;
  }

  async reset(names) {
    const key = groupKey(names);
    const old = await this.db.get("g:" + key);
    const g = { ...this.blankGroup(names), since: Date.now(), last: old?.last ?? null, resets: (old?.resets || 0) + 1 };
    await this.db.put("g:" + key, g);
    return g;
  }

  async groupsFor(name) {
    const k = nameKey(name);
    const all = await this.db.list({ prefix: "g:" });
    return [...all.values()].filter((g) => g.key.split("|").includes(k) && g.rounds > 0)
      .sort((a, b) => (b.last || 0) - (a.last || 0)).slice(0, 30);
  }

  async admin(body) {
    const op = String(body?.op || "list");
    if (op === "list") {
      const users = [...(await this.db.list({ prefix: "u:" })).values()]
        .map(({ name, pin, created, lastSeen, lockUntil }) => ({ name, pin, created, lastSeen, locked: lockUntil > Date.now() }))
        .sort((a, b) => a.name.localeCompare(b.name, "de"));
      const groups = [...(await this.db.list({ prefix: "g:" })).values()].sort((a, b) => (b.last || 0) - (a.last || 0));
      return { users, groups };
    }
    const ukey = "u:" + nameKey(body.name);
    if (op === "setpin") {
      const u = await this.db.get(ukey);
      if (!u) return { error: "Name nicht gefunden." };
      if (!PIN_RE.test(String(body.pin ?? ""))) return { error: "Die PIN hat genau 4 Ziffern." };
      Object.assign(u, { pin: String(body.pin), fails: 0, lockUntil: 0 });
      await this.db.put(ukey, u);
      return { ok: true };
    }
    if (op === "deluser") { await this.db.delete(ukey); return { ok: true }; }
    if (op === "resetgroup" || op === "delgroup") {
      const g = await this.db.get("g:" + String(body.key ?? ""));
      if (!g) return { error: "Gruppe nicht gefunden." };
      if (op === "delgroup") await this.db.delete("g:" + g.key);
      else await this.db.put("g:" + g.key, { ...g, rounds: 0, kakis: {}, since: Date.now(), resets: (g.resets || 0) + 1 });
      return { ok: true };
    }
    return { error: "Unbekannte Aktion." };
  }
}

// ======================================================================
// Ein Durable Object = ein Spielraum. Hält den kompletten Spielstand.
// ======================================================================
export class GameRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.state = null;
    ctx.blockConcurrencyWhile(async () => {
      this.state = (await ctx.storage.get("state")) ?? null;
    });
  }

  get reg() { return registry(this.env); }

  async fetch(request) {
    const code = new URL(request.url).pathname.split("/").pop().toUpperCase();
    if (!this.state) this.state = G.createRoom(code);
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ pid: null });
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  connectedPids(exclude) {
    const set = new Set();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      const pid = ws.deserializeAttachment()?.pid;
      if (pid) set.add(pid);
    }
    return set;
  }

  send(ws, obj) {
    try { ws.send(JSON.stringify(obj)); } catch {}
  }

  broadcast(exclude) {
    const online = this.connectedPids(exclude);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      const pid = ws.deserializeAttachment()?.pid;
      if (pid) this.send(ws, { type: "state", state: G.viewFor(this.state, pid, online) });
    }
  }

  async save() {
    this.state.lastActivity = Date.now();
    await this.ctx.storage.put("state", this.state);
    const dl = G.nextDeadline(this.state);
    await this.ctx.storage.setAlarm(dl ?? Date.now() + CLEANUP_MS);
  }

  // Anmelden mit Name + PIN und an den Tisch setzen (oder den eigenen Platz von einem anderen Gerät übernehmen)
  async join(ws, pid, name, pin) {
    const r = await this.reg.auth(name, pin);
    if (!r.ok) { this.send(ws, { type: "autherr", msg: r.msg }); return; }
    const s = this.state;
    const mine = s.players.find((p) => p.id === pid);
    const seat = G.findByName(s, r.name);
    if (seat && seat.id !== pid) {
      if (mine) throw new G.GameError(`Du sitzt hier schon als ${mine.name}.`);
      const old = seat.id;
      G.rebind(s, old, pid);
      for (const other of this.ctx.getWebSockets()) {
        if (other !== ws && other.deserializeAttachment()?.pid === old) {
          this.send(other, { type: "replaced", msg: `${r.name} hat sich auf einem anderen Gerät angemeldet.` });
          other.serializeAttachment({ pid: null });
          try { other.close(4001, "replaced"); } catch {}
        }
      }
    } else if (mine) {
      G.rename(s, pid, r.name);
    } else if (!G.addPlayer(s, pid, r.name)) {
      this.send(ws, { type: "error", msg: "Die Runde läuft schon – du schaust zu." });
    }
    this.send(ws, { type: "authok", name: r.name, created: r.created });
  }

  // Kaki-Stand mit der zentralen Registry abgleichen
  async syncGroup() {
    const s = this.state;
    const reg = this.reg;
    if (s.pendingReset) {
      const names = s.pendingReset; delete s.pendingReset;
      try { s.group = await reg.reset(names); } catch (e) { console.error(e); s.pendingReset = names; }
    }
    if (s.pendingRecord) {
      const rec = s.pendingRecord; delete s.pendingRecord;
      try { s.group = await reg.record(rec.names, rec.loser); } catch (e) { console.error(e); s.pendingRecord = rec; }
    }
    const names = G.groupNames(s);
    if (names.length < 2) { s.group = null; return; }
    if (s.group?.key === groupKey(names)) return;
    try { s.group = await reg.group(names); } catch (e) { console.error(e); }
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 4000) return;
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const s = this.state;
    const att = ws.deserializeAttachment() || {};

    try {
      if (msg.type === "hello") {
        const pid = String(msg.pid || "").slice(0, 64);
        if (!/^[A-Za-z0-9_-]{8,64}$/.test(pid)) throw new G.GameError("Ungültige Spieler-ID.");
        ws.serializeAttachment({ pid });
        // Wer schon am Tisch sitzt, kommt ohne PIN wieder rein. Alle anderen schauen zu, bis sie sich anmelden.
        const known = s.players.some((p) => p.id === pid);
        if (!known && msg.name && msg.pin) await this.join(ws, pid, msg.name, msg.pin);
      } else {
        const pid = att.pid;
        if (!pid) throw new G.GameError("Bitte erst beitreten.");
        G.tick(s);
        switch (msg.type) {
          case "join": await this.join(ws, pid, msg.name, msg.pin); break;
          case "start": G.startRound(s, pid); break;
          case "leave": G.leave(s, pid); break;
          case "kick": G.kick(s, pid, msg.target); break;
          case "lobby": G.backToLobby(s, pid); break;
          case "rules": G.setRules(s, pid, msg.settings); break;
          case "swap": G.swapCards(s, pid, Number(msg.hand), Number(msg.up)); break;
          case "ready": G.setReady(s, pid, msg.ready !== false); break;
          case "play": G.play(s, pid, Array.isArray(msg.ids) ? msg.ids.map(Number) : []); break;
          case "playDown": G.playDown(s, pid, Number(msg.idx)); break;
          case "pickUp": G.pickUp(s, pid); break;
          case "vote": G.voteReset(s, pid, msg.on !== false); break;
          case "boards": {
            const p = s.players.find((x) => x.id === pid);
            const groups = p ? await this.reg.groupsFor(p.name) : [];
            this.send(ws, { type: "boards", groups });
            return;
          }
          case "ping": this.send(ws, { type: "pong", now: Date.now() }); return;
          default: return;
        }
      }
    } catch (e) {
      if (e instanceof G.GameError) this.send(ws, { type: "error", msg: e.message });
      else { console.error(e); this.send(ws, { type: "error", msg: "Interner Fehler." }); }
    }
    await this.syncGroup();
    await this.save();
    this.broadcast();
  }

  async webSocketClose(ws) {
    try { ws.close(1000); } catch {}
    if (this.state) this.broadcast(ws);
  }

  async webSocketError(ws) {
    if (this.state) this.broadcast(ws);
  }

  async alarm() {
    if (!this.state) return;
    const s = this.state;
    if (G.tick(s)) {
      await this.save();
      this.broadcast();
      return;
    }
    const dl = G.nextDeadline(s);
    if (dl) { await this.ctx.storage.setAlarm(dl); return; }
    if (this.ctx.getWebSockets().length === 0 && Date.now() - s.lastActivity > CLEANUP_MS - 60000) {
      await this.ctx.storage.deleteAll();
      this.state = null;
      return;
    }
    await this.ctx.storage.setAlarm(Date.now() + CLEANUP_MS);
  }
}
