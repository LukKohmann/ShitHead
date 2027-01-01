import { DurableObject } from "cloudflare:workers";
import * as SH from "./sh-game.js";
import * as GK from "./gk-game.js";
import * as CB from "./cb-game.js";
import * as ZK from "./zk-game.js";
import { cleanName, nameKey, validName, groupKey, PIN_RE, GAMES, gameFromCode } from "./account.js";
import { CHAT_BY_ID } from "./chat.js";

const ROOM_RE = /^[A-Z0-9]{4,8}$/;
const CLEANUP_MS = 24 * 60 * 60 * 1000; // leere Räume nach 24 h löschen
const MAX_FAILS = 5;                     // so viele falsche PINs, dann kurze Sperre
const LOCK_MS = 10 * 60 * 1000;
const HIGH_WINS = { glaskugel: true, cambio: false, zahlenkampf: false }; // Glaskugel: meiste Punkte gewinnt, Cambio & Zahlenkampf: wenigste
const ROOM_TTL = 12 * 60 * 60 * 1000;   // Einträge in der Tischliste werden nach 12 h ohne Lebenszeichen gelöscht …
const ROOM_FRESH = 25 * 60 * 1000;      // … und schon nach 25 Minuten nicht mehr angezeigt (Handy weg, ohne sich abzumelden)
const ROOM_BEAT = 10 * 60 * 1000;       // solange jemand verbunden ist, meldet sich der Tisch mindestens so oft

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});
const registry = (env) => env.REGISTRY.get(env.REGISTRY.idFromName("global"));
const ROOM_BINDING = { shithead: "GAME_ROOM", glaskugel: "GLASKUGEL_ROOM", cambio: "CAMBIO_ROOM", zahlenkampf: "ZAHLENKAMPF_ROOM" };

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
    // /ws/<spiel>/<CODE>  (alte Shithead-Links: /ws/<CODE>)
    const m = url.pathname.match(/^\/ws\/(?:(shithead|glaskugel|cambio|zahlenkampf)\/)?([A-Za-z0-9]+)$/);
    if (m) {
      const code = m[2].toUpperCase();
      const game = m[1] || gameFromCode(code) || "shithead";
      if (!ROOM_RE.test(code)) return new Response("Ungültiger Tischcode", { status: 400 });
      if (request.headers.get("Upgrade") !== "websocket") return new Response("WebSocket erwartet", { status: 426 });
      const ns = env[ROOM_BINDING[game]];
      return ns.get(ns.idFromName(code)).fetch(request);
    }
    // Gibt es den Namen schon? (Formular zeigt dann „PIN eingeben“ statt „PIN wählen“)
    if (url.pathname === "/api/user") return json(await registry(env).lookup(url.searchParams.get("name") || ""));
    // Anmelden auf der Startseite (legt neue Namen an, prüft bekannte)
    if (url.pathname === "/api/login") {
      if (request.method !== "POST") return json({ error: "POST erwartet" }, 405);
      let body = {};
      try { body = await request.json(); } catch {}
      return json(await registry(env).auth(body.name, body.pin));
    }
    // Offene Tische und laufende Spiele (für die Startseite)
    if (url.pathname === "/api/rooms") return json(await registry(env).rooms());
    // Bestenlisten eines Namens (alle Spiele)
    if (url.pathname === "/api/stats") return json(await registry(env).allFor(url.searchParams.get("name") || ""));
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
// Registry: EIN zentrales Durable Object für alle Konten und Bilanzen.
//   u:<name klein>          → { name, pin, created, lastSeen, fails, lockUntil }
//   g:<a|b|c>               → Shithead-Kakis { key, members, rounds, kakis: { name klein: n }, since, last, resets }
//   s:<spiel>:<a|b|c>       → Glaskugel/Cambio/Zahlenkampf { game, key, members, played, wins, points, best, since, last, resets }
//   r:<CODE>                → offener oder laufender Tisch { game, code, phase, round, host, players: [{ name, on }], updated }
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
    return { key: groupKey(names), members: names, rounds: 0, kakis: {}, places: {}, placesSince: null, since: null, last: null, resets: 0 };
  }

  async group(names) {
    const key = groupKey(names);
    const g = await this.db.get("g:" + key);
    return g ? { ...g, members: names } : this.blankGroup(names);
  }

  async record(names, loser, places = {}) {
    const key = groupKey(names);
    const g = (await this.db.get("g:" + key)) ?? this.blankGroup(names);
    const t = Date.now();
    g.members = names;
    g.rounds++;
    g.kakis[nameKey(loser)] = (g.kakis[nameKey(loser)] || 0) + 1;
    // Wie oft war wer welcher Platz? (gezählt seit placesSince – ältere Gruppen hatten nur Kakis)
    g.places ??= {};
    g.placesSince ??= t;
    for (const [n, pl] of Object.entries(places)) {
      const k = nameKey(n);
      g.places[k] ??= {};
      g.places[k][pl] = (g.places[k][pl] || 0) + 1;
    }
    g.since ??= t;
    g.last = t;
    await this.db.put("g:" + key, g);
    return g;
  }

  async reset(names) {
    const key = groupKey(names);
    const old = await this.db.get("g:" + key);
    const g = { ...this.blankGroup(names), since: Date.now(), placesSince: Date.now(), last: old?.last ?? null, resets: (old?.resets || 0) + 1 };
    await this.db.put("g:" + key, g);
    return g;
  }

  async groupsFor(name) {
    const k = nameKey(name);
    const all = await this.db.list({ prefix: "g:" });
    return [...all.values()].filter((g) => g.key.split("|").includes(k) && g.rounds > 0)
      .sort((a, b) => (b.last || 0) - (a.last || 0)).slice(0, 30);
  }

  // ---------- Bilanz für Glaskugel & Cambio: s:<spiel>:<a|b|c>
  // played = Partien (Glaskugel) bzw. Runden (Cambio); wins/points/best pro Name (klein)
  blankStats(game, names) {
    return { game, key: groupKey(names), members: names, played: 0, wins: {}, points: {}, best: {}, since: null, last: null, resets: 0 };
  }
  async stats(game, names) {
    const g = await this.db.get(`s:${game}:${groupKey(names)}`);
    return g ? { ...g, members: names } : this.blankStats(game, names);
  }
  async recordStats(game, names, scores) {
    const id = `s:${game}:${groupKey(names)}`;
    const g = (await this.db.get(id)) ?? this.blankStats(game, names);
    const high = HIGH_WINS[game];
    const rows = Object.entries(scores).map(([n, v]) => [nameKey(n), Number(v) || 0]);
    const top = high ? Math.max(...rows.map((r) => r[1])) : Math.min(...rows.map((r) => r[1]));
    for (const [k, v] of rows) {
      g.points[k] = (g.points[k] || 0) + v;
      if (v === top) g.wins[k] = (g.wins[k] || 0) + 1;
      g.best[k] = g.best[k] == null ? v : high ? Math.max(g.best[k], v) : Math.min(g.best[k], v);
    }
    const t = Date.now();
    g.members = names; g.played++; g.since ??= t; g.last = t;
    await this.db.put(id, g);
    return g;
  }
  async resetStats(game, names) {
    const id = `s:${game}:${groupKey(names)}`;
    const old = await this.db.get(id);
    const g = { ...this.blankStats(game, names), since: Date.now(), last: old?.last ?? null, resets: (old?.resets || 0) + 1 };
    await this.db.put(id, g);
    return g;
  }
  async statsFor(game, name) {
    const k = nameKey(name);
    const all = await this.db.list({ prefix: `s:${game}:` });
    return [...all.values()].filter((g) => g.key.split("|").includes(k) && g.played > 0)
      .sort((a, b) => (b.last || 0) - (a.last || 0)).slice(0, 30);
  }
  // Alles für die Startseite: Bestenlisten aller Spiele, in denen dieser Name mitgespielt hat
  async allFor(name) {
    if (!validName(name)) return { valid: false };
    const u = await this.db.get("u:" + nameKey(name));
    return {
      valid: true, exists: !!u, name: u?.name ?? cleanName(name),
      shithead: await this.groupsFor(name), glaskugel: await this.statsFor("glaskugel", name), cambio: await this.statsFor("cambio", name),
      zahlenkampf: await this.statsFor("zahlenkampf", name),
    };
  }

  // ---------- Offene Tische (Startseite): jeder Tisch meldet sich, wenn sich Besetzung, Phase oder Online-Stand ändert
  async roomReport(info) {
    const code = String(info?.code ?? "");
    if (!/^[A-Z0-9]{4,8}$/.test(code)) return;
    if (!info.players?.length) { await this.db.delete("r:" + code); return; }
    await this.db.put("r:" + code, { ...info, code, updated: Date.now() });
  }
  async roomGone(code) { await this.db.delete("r:" + String(code ?? "")); }
  async rooms() {
    const t = Date.now(), out = [];
    for (const [k, r] of await this.db.list({ prefix: "r:" })) {
      if (t - (r.updated || 0) > ROOM_TTL) { await this.db.delete(k); continue; }
      if (!r.players.some((p) => p.on) || t - (r.updated || 0) > ROOM_FRESH) continue; // niemand mehr da → nicht anzeigen
      out.push(r);
    }
    return out.sort((a, b) => (a.phase === "lobby" ? 0 : 1) - (b.phase === "lobby" ? 0 : 1) || b.updated - a.updated).slice(0, 24);
  }

  async admin(body) {
    const op = String(body?.op || "list");
    if (op === "list") {
      const users = [...(await this.db.list({ prefix: "u:" })).values()]
        .map(({ name, pin, created, lastSeen, lockUntil }) => ({ name, pin, created, lastSeen, locked: lockUntil > Date.now() }))
        .sort((a, b) => a.name.localeCompare(b.name, "de"));
      const groups = [...(await this.db.list({ prefix: "g:" })).values()].sort((a, b) => (b.last || 0) - (a.last || 0));
      const stats = [...(await this.db.list({ prefix: "s:" })).values()].sort((a, b) => (b.last || 0) - (a.last || 0));
      return { users, groups, stats };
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
      else await this.db.put("g:" + g.key, { ...g, rounds: 0, kakis: {}, places: {}, placesSince: Date.now(), since: Date.now(), resets: (g.resets || 0) + 1 });
      return { ok: true };
    }
    if (op === "resetstats" || op === "delstats") {
      const id = `s:${String(body.game ?? "")}:${String(body.key ?? "")}`;
      const g = await this.db.get(id);
      if (!g) return { error: "Gruppe nicht gefunden." };
      if (op === "delstats") await this.db.delete(id);
      else await this.db.put(id, { ...this.blankStats(g.game, g.members), since: Date.now(), last: g.last, resets: (g.resets || 0) + 1 });
      return { ok: true };
    }
    return { error: "Unbekannte Aktion." };
  }
}


// ======================================================================
// Spieltische: pro Spiel eine Durable-Object-Klasse, alle mit derselben Grundlage.
// ======================================================================
// Gleiches Konto auf neuem Gerät: alle Stellen, an denen die alte Spieler-ID steht, auf die neue umschreiben
const swapId = (s, oldId, newId) => JSON.parse(JSON.stringify(s).split(oldId).join(newId));

const ADAPTERS = {
  shithead: {
    G: SH,
    rebind: (s, o, n) => { SH.rebind(s, o, n); return s; },
    rename: (s, pid, name) => SH.rename(s, pid, name),
    groupNames: SH.groupNames,
    dispatch(s, pid, msg) {
      switch (msg.type) {
        case "start": SH.startRound(s, pid); break;
        case "leave": SH.leave(s, pid); break;
        case "kick": SH.kick(s, pid, msg.target); break;
        case "lobby": SH.backToLobby(s, pid); break;
        case "rules": SH.setRules(s, pid, msg.settings); break;
        case "swap": SH.swapCards(s, pid, Number(msg.hand), Number(msg.up)); break;
        case "ready": SH.setReady(s, pid, msg.ready !== false); break;
        case "nat": SH.setNat(s, pid, String(msg.nat)); break;
        case "play": SH.play(s, pid, Array.isArray(msg.ids) ? msg.ids.map(Number) : []); break;
        case "playDown": SH.playDown(s, pid, Number(msg.idx)); break;
        case "pickUp": SH.pickUp(s, pid); break;
        case "vote": SH.voteReset(s, pid, msg.on !== false); break;
        default: return false;
      }
      return true;
    },
  },
  glaskugel: {
    G: GK,
    rebind: (s, o, n) => { const t = swapId(s, o, n); const p = t.players.find((x) => x.id === n); if (p?.bot && p.botReason !== "kicked") { p.bot = false; p.botReason = null; } return t; },
    rename: (s, pid, name) => GK.addPlayer(s, pid, name),
    groupNames: (s) => s.players.map((p) => p.name),
    bots: true,
    dispatch(s, pid, msg) {
      switch (msg.type) {
        case "start": GK.startGame(s, pid); break;
        case "leave": GK.leave(s, pid); break;
        case "kick": GK.kick(s, pid, msg.target); break;
        case "lobby": GK.backToLobby(s, pid); break;
        case "rules": GK.setRules(s, pid, msg.settings); break;
        case "trump": GK.chooseTrump(s, pid, msg.suit); break;
        case "wolf": GK.wolf(s, pid, msg.use === true, msg.suit ?? null); break;
        case "bid": GK.bid(s, pid, msg.n); break;
        case "play": GK.play(s, pid, msg.id, { as: msg.as, suit: msg.suit }); break;
        case "juggle": GK.juggle(s, pid, msg.id); break;
        case "cloud": GK.cloud(s, pid, msg.delta); break;
        case "ready": GK.ready(s, pid, msg.force === true); break;
        case "vote": GK.voteReset(s, pid, msg.on !== false); break;
        default: return false;
      }
      return true;
    },
  },
  cambio: {
    G: CB,
    rebind: swapId,
    rename: (s, pid, name) => CB.addPlayer(s, pid, name),
    groupNames: CB.groupNames,
    dispatch(s, pid, msg) {
      switch (msg.type) {
        case "start": CB.startRound(s, pid); break;
        case "leave": CB.leave(s, pid); break;
        case "kick": CB.kick(s, pid, msg.target); break;
        case "lobby": CB.backToLobby(s, pid); break;
        case "setCards": CB.setCards(s, pid, Number(msg.n)); break;
        case "drawDeck": CB.drawDeck(s, pid); break;
        case "takeDiscard": CB.takeDiscard(s, pid); break;
        case "cancelTake": CB.cancelTake(s, pid); break;
        case "swap": CB.swapDrawn(s, pid, msg.key); break;
        case "discard": CB.discardDrawn(s, pid); break;
        case "cambio": CB.callCambio(s, pid); break;
        case "powerPick": CB.powerPick(s, pid, msg); break;
        case "powerDecide": CB.powerDecide(s, pid, !!msg.swap); break;
        case "powerDone": CB.powerDone(s, pid); break;
        case "claim": CB.claimSnap(s, pid); break;
        case "snapPick": CB.snapPick(s, pid, msg); break;
        case "give": CB.giveCard(s, pid, msg.key ?? null); break;
        case "vote": CB.voteReset(s, pid, msg.on !== false); break;
        default: return false;
      }
      return true;
    },
  },
  zahlenkampf: {
    G: ZK,
    rebind: swapId,
    rename: (s, pid, name) => ZK.addPlayer(s, pid, name),
    groupNames: ZK.groupNames,
    dispatch(s, pid, msg) {
      switch (msg.type) {
        case "start": ZK.startRound(s, pid); break;
        case "leave": ZK.leave(s, pid); break;
        case "kick": ZK.kick(s, pid, msg.target); break;
        case "lobby": ZK.backToLobby(s, pid); break;
        case "nat": ZK.setNat(s, pid, String(msg.nat)); break;
        case "flip": ZK.flip(s, pid, Number(msg.idx)); break;
        case "drawDeck": ZK.drawDeck(s, pid); break;
        case "takeDiscard": ZK.takeDiscard(s, pid); break;
        case "cancelTake": ZK.cancelTake(s, pid); break;
        case "swap": ZK.swap(s, pid, Number(msg.idx)); break;
        case "discard": ZK.discardDrawn(s, pid); break;
        case "vote": ZK.voteReset(s, pid, msg.on !== false); break;
        default: return false;
      }
      return true;
    },
  },
};

class TableBase extends DurableObject {
  constructor(ctx, env, game) {
    super(ctx, env);
    this.game = game;
    this.A = ADAPTERS[game];
    this.G = this.A.G;
    this.state = null;
    ctx.blockConcurrencyWhile(async () => { this.state = (await ctx.storage.get("state")) ?? null; });
  }
  get reg() { return registry(this.env); }

  async fetch(request) {
    const code = new URL(request.url).pathname.split("/").pop().toUpperCase();
    if (!this.state) this.state = this.G.createRoom(code);
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ pid: null });
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  online(exclude) {
    const set = new Set();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      const pid = ws.deserializeAttachment()?.pid;
      if (pid) set.add(pid);
    }
    return set;
  }
  send(ws, obj) { try { ws.send(JSON.stringify(obj)); } catch {} }
  broadcast(exclude) {
    const online = this.online(exclude);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      const pid = ws.deserializeAttachment()?.pid;
      if (pid) this.send(ws, { type: "state", state: this.G.viewFor(this.state, pid, online) });
    }
  }
  async save() {
    this.state.lastActivity = Date.now();
    await this.ctx.storage.put("state", this.state);
    await this.ctx.storage.setAlarm(this.G.nextDeadline(this.state) ?? Date.now() + CLEANUP_MS);
    await this.report();
  }
  // Für die Liste „Offene Tische“ auf der Startseite: nur melden, wenn sich etwas Sichtbares geändert hat
  async report(exclude) {
    const s = this.state;
    if (!s?.code) return;
    const online = this.online(exclude);
    const info = {
      game: this.game, code: s.code, phase: s.phase, round: s.round ?? 0,
      host: s.players.find((p) => p.id === s.hostId)?.name ?? null,
      players: s.players.filter((p) => !p.gone).map((p) => ({ name: p.name, on: online.has(p.id) })),
    };
    const key = JSON.stringify(info), t = Date.now();
    if (key === this.repKey && t - (this.repT || 0) < ROOM_BEAT) return;
    this.repKey = key; this.repT = t;
    try { await this.reg.roomReport(info); } catch (e) { console.error(e); this.repKey = null; }
  }
  runBots() {
    if (this.A.bots) for (let i = 0; i < 200 && this.G.botStep(this.state); i++);
  }

  // Anmelden mit Name + PIN und an den Tisch setzen (oder den eigenen Platz von einem anderen Gerät übernehmen)
  async join(ws, pid, name, pin) {
    const r = await this.reg.auth(name, pin);
    if (!r.ok) { this.send(ws, { type: "autherr", msg: r.msg }); return; }
    const s = this.state;
    const mine = s.players.find((p) => p.id === pid);
    const seat = s.players.find((p) => nameKey(p.name) === nameKey(r.name));
    if (seat && seat.id !== pid) {
      if (mine) throw new this.G.GameError(`Du sitzt hier schon als ${mine.name}.`);
      const old = seat.id;
      this.state = this.A.rebind(s, old, pid);
      for (const other of this.ctx.getWebSockets()) {
        if (other !== ws && other.deserializeAttachment()?.pid === old) {
          this.send(other, { type: "replaced", msg: `${r.name} hat sich auf einem anderen Gerät angemeldet.` });
          other.serializeAttachment({ pid: null });
          try { other.close(4001, "replaced"); } catch {}
        }
      }
    } else if (mine) {
      this.A.rename(s, pid, r.name);
    } else if (!this.G.addPlayer(s, pid, r.name)) {
      this.send(ws, { type: "error", msg: "Das Spiel läuft schon – du schaust zu." });
    }
    this.send(ws, { type: "authok", name: r.name, created: r.created });
    if (this.chatLog?.length) this.send(ws, { type: "chatlog", list: this.chatLog });
  }

  // Bilanz/Kakis mit der zentralen Registry abgleichen
  async syncGroup() {
    const s = this.state;
    const reg = this.reg;
    const sh = this.game === "shithead";
    if (s.pendingReset) {
      const names = s.pendingReset; delete s.pendingReset;
      try { s.group = sh ? await reg.reset(names) : await reg.resetStats(this.game, names); } catch (e) { console.error(e); s.pendingReset = names; }
    }
    if (s.pendingRecord) {
      const rec = s.pendingRecord; delete s.pendingRecord;
      try { s.group = sh ? await reg.record(rec.names, rec.loser, rec.places) : await reg.recordStats(this.game, rec.names, rec.scores); } catch (e) { console.error(e); s.pendingRecord = rec; }
    }
    const names = this.A.groupNames(s);
    if (names.length < 2) { s.group = null; return; }
    if (s.group?.key === groupKey(names)) return;
    try { s.group = sh ? await reg.group(names) : await reg.stats(this.game, names); } catch (e) { console.error(e); }
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 4000) return;
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const att = ws.deserializeAttachment() || {};
    const before = groupKey(this.A.groupNames(this.state));
    try {
      this.G.tick(this.state);
      if (msg.type === "hello") {
        const pid = String(msg.pid || "").slice(0, 64);
        if (!/^[A-Za-z0-9_-]{8,64}$/.test(pid)) throw new this.G.GameError("Ungültige Spieler-ID.");
        ws.serializeAttachment({ pid });
        // Wer schon am Tisch sitzt, kommt ohne PIN wieder rein. Alle anderen schauen zu, bis sie sich anmelden.
        const known = this.state.players.find((p) => p.id === pid);
        if (known) { if (this.game === "glaskugel") GK.addPlayer(this.state, pid, ""); }
        else if (msg.name && msg.pin) await this.join(ws, pid, msg.name, msg.pin);
      } else {
        const pid = att.pid;
        if (!pid) throw new this.G.GameError("Bitte erst beitreten.");
        if (msg.type === "join") await this.join(ws, pid, msg.name, msg.pin);
        else if (msg.type === "ping") { this.send(ws, { type: "pong", now: Date.now() }); await this.report(); return; }
        else if (msg.type === "chat" || msg.type === "throw") {
          // Schnellchat, freier Text und Schneebälle: nur wer am Tisch sitzt, mit Bremse. Nichts davon wird gespeichert.
          const t = Date.now();
          this.chatT ??= new Map();
          if (!this.state.players.some((p) => p.id === pid)) return;
          const key = `${msg.type}:${pid}`;
          if (t - (this.chatT.get(key) ?? 0) < (msg.type === "throw" ? 900 : 1200)) return;
          let out;
          if (msg.type === "throw") {
            const to = String(msg.to ?? "");
            if (to === pid || !this.state.players.some((p) => p.id === to)) return;
            out = { type: "throw", from: pid, to };
          } else if (msg.text != null) {
            const text = String(msg.text).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
            if (!text) return;
            out = { type: "chat", pid, text, at: t };
            (this.chatLog ??= []).push(out); if (this.chatLog.length > 40) this.chatLog.shift();
          } else {
            const id = String(msg.id ?? "");
            if (!CHAT_BY_ID.has(id)) return;
            out = { type: "chat", pid, id, at: t };
          }
          this.chatT.set(key, t);
          for (const o of this.ctx.getWebSockets()) if (o.deserializeAttachment()?.pid) this.send(o, out);
          return;
        }
        else if (msg.type === "boards") {
          const p = this.state.players.find((x) => x.id === pid);
          const groups = !p ? [] : this.game === "shithead" ? await this.reg.groupsFor(p.name) : await this.reg.statsFor(this.game, p.name);
          this.send(ws, { type: "boards", groups });
          return;
        } else if (!this.A.dispatch(this.state, pid, msg)) return;
      }
    } catch (e) {
      if (e instanceof this.G.GameError) this.send(ws, { type: "error", msg: e.message });
      else { console.error(e); this.send(ws, { type: "error", msg: "Interner Fehler." }); }
    }
    // Andere Besetzung → laufende Abstimmung zum Zurücksetzen verfällt
    if (groupKey(this.A.groupNames(this.state)) !== before) this.state.resetVotes = [];
    this.runBots();
    await this.syncGroup();
    await this.save();
    this.broadcast();
  }

  async webSocketClose(ws) {
    try { ws.close(1000); } catch {}
    if (this.state) { this.broadcast(ws); await this.report(ws); }
  }
  async webSocketError(ws) { if (this.state) { this.broadcast(ws); await this.report(ws); } }

  async alarm() {
    const s = this.state;
    if (!s) return;
    if (this.G.tick(s)) {
      this.runBots();
      await this.syncGroup();
      await this.save();
      this.broadcast();
      return;
    }
    const dl = this.G.nextDeadline(s);
    if (dl) { await this.ctx.storage.setAlarm(dl); return; }
    if (this.ctx.getWebSockets().length === 0 && Date.now() - (s.lastActivity || 0) > CLEANUP_MS - 60000) {
      try { await this.reg.roomGone(s.code); } catch {}
      await this.ctx.storage.deleteAll();
      this.state = null;
      return;
    }
    await this.ctx.storage.setAlarm(Date.now() + CLEANUP_MS);
  }
}

// Der Klassenname „GameRoom“ bleibt für Shithead – so passt alles zum bisherigen Cloudflare-Speicher.
export class GameRoom extends TableBase { constructor(ctx, env) { super(ctx, env, "shithead"); } }
export class GlaskugelRoom extends TableBase { constructor(ctx, env) { super(ctx, env, "glaskugel"); } }
export class CambioRoom extends TableBase { constructor(ctx, env) { super(ctx, env, "cambio"); } }
export class ZahlenkampfRoom extends TableBase { constructor(ctx, env) { super(ctx, env, "zahlenkampf"); } }
