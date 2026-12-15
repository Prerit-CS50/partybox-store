// Clan HQ API: runs on Cloudflare Pages Functions with a D1 database bound as DB.
// Settings (Pages → Settings → Variables and secrets):
//   COC_API_KEY  the Clash of Clans API key (same one as Builder Board; it must allow IP 45.79.218.79 for RoyaleAPI's proxy).
//   SIGNUP_CODE  optional. If set, people need this code to create an account.
//   ADMIN_KEY    optional. If set, /admin.html can reset a forgotten password using this key.
//   MAX_USERS    optional. Most accounts allowed (default 10).

import { ensureTables, cronRun, lookupClan, normTag, getRules, DEFAULT_RULES } from "../../lib/collect.js";

const SESSION_DAYS = 60;
const PBKDF2_ITER = 100000; // Cloudflare's maximum
const MAX_BODY = 8 * 1024 * 1024;
const USERNAME_RE = /^[A-Za-z0-9_.-]{3,24}$/;

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
const fail = (status, error) => json({ error }, status);

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const randomToken = (n = 32) => b64(crypto.getRandomValues(new Uint8Array(n))).replace(/[+/=]/g, (c) => ({ "+": "-", "/": "_", "=": "" }[c]));

async function hashPassword(password, saltB64) {
  const salt = Uint8Array.from(atob(saltB64), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITER }, key, 256);
  return b64(bits);
}
function sameString(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
async function newPasswordRecord(password) {
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, hash: await hashPassword(password, salt) };
}
function checkPassword(p) {
  if (typeof p !== "string" || p.length < 8) return "Password needs at least 8 characters.";
  if (p.length > 200) return "That password is too long.";
  return null;
}

function cookieFor(token, maxAge) {
  return `sid=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
function readCookie(request, name) {
  const c = request.headers.get("cookie") || "";
  const m = c.match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
  return m ? m[1] : null;
}
async function startSession(env, userId) {
  const token = randomToken();
  await env.DB.prepare("INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)")
    .bind(token, userId, Date.now() + SESSION_DAYS * 86400000).run();
  return cookieFor(token, SESSION_DAYS * 86400);
}
async function currentUser(request, env) {
  const token = readCookie(request, "sid");
  if (!token) return null;
  const row = await env.DB.prepare(
    "SELECT u.id, u.username FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ?"
  ).bind(token, Date.now()).first();
  return row || null;
}
async function readBody(request) {
  const len = +(request.headers.get("content-length") || 0);
  if (len > MAX_BODY) throw new Error("too_large");
  const text = await request.text();
  if (text.length > MAX_BODY) throw new Error("too_large");
  return text ? JSON.parse(text) : {};
}


const DAY = 86400000;
const parse = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
const all = async (st) => (await st.all()).results || [];

export async function onRequest(context) {
  const { request, env, params } = context;
  if (!env.DB) return fail(500, "Database not connected. In Cloudflare: Settings → Bindings → add D1 database with variable name DB, then redeploy.");
  const route = (params.path || []).join("/");
  const method = request.method;
  const q = new URL(request.url).searchParams;
  try {
    await ensureTables(env.DB);
    // ---------- Public ----------
    if (route === "config" && method === "GET") {
      return json({ signupCode: !!env.SIGNUP_CODE, adminReset: !!env.ADMIN_KEY });
    }
    if (route === "signup" && method === "POST") {
      const { username, password, code } = await readBody(request);
      if (env.SIGNUP_CODE && !sameString(String(code || ""), env.SIGNUP_CODE)) return fail(403, "Wrong invite code.");
      if (!USERNAME_RE.test(username || "")) return fail(400, "Username: 3–24 letters, numbers, dots, dashes or underscores.");
      const bad = checkPassword(password); if (bad) return fail(400, bad);
      const count = (await env.DB.prepare("SELECT COUNT(*) AS n FROM users").first()).n;
      if (count >= (+env.MAX_USERS || 10)) return fail(403, "This app is full. Ask the owner.");
      const exists = await env.DB.prepare("SELECT 1 FROM users WHERE username = ?").bind(username).first();
      if (exists) return fail(409, "That username is taken.");
      const { salt, hash } = await newPasswordRecord(password);
      const id = crypto.randomUUID();
      await env.DB.prepare("INSERT INTO users (id, username, pw_hash, pw_salt, created) VALUES (?, ?, ?, ?, ?)")
        .bind(id, username, hash, salt, Date.now()).run();
      return json({ id, username }, 200, { "set-cookie": await startSession(env, id) });
    }
    if (route === "login" && method === "POST") {
      const { username, password } = await readBody(request);
      const u = await env.DB.prepare("SELECT * FROM users WHERE username = ?").bind(String(username || "")).first();
      if (!u) { await hashPassword(String(password || "x"), "c2FsdHNhbHRzYWx0c2FsdA=="); return fail(401, "Wrong username or password."); }
      if (u.locked_until > Date.now()) return fail(429, "Too many tries. Wait a few minutes and try again.");
      const ok = sameString(await hashPassword(String(password || ""), u.pw_salt), u.pw_hash);
      if (!ok) {
        const fails = u.fails + 1;
        await env.DB.prepare("UPDATE users SET fails = ?, locked_until = ? WHERE id = ?")
          .bind(fails >= 5 ? 0 : fails, fails >= 5 ? Date.now() + 5 * 60000 : 0, u.id).run();
        return fail(401, "Wrong username or password.");
      }
      await env.DB.prepare("UPDATE users SET fails = 0, locked_until = 0 WHERE id = ?").bind(u.id).run();
      await env.DB.prepare("DELETE FROM sessions WHERE expires < ?").bind(Date.now()).run();
      return json({ id: u.id, username: u.username }, 200, { "set-cookie": await startSession(env, u.id) });
    }
    if (route === "logout" && method === "POST") {
      const token = readCookie(request, "sid");
      if (token) await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(token).run();
      return json({ ok: true }, 200, { "set-cookie": cookieFor("", 0) });
    }
    // Background job (GitHub Actions calls this every 15 minutes). Saves what changed in each clan. Safe to call often.
    if (route === "cron" && (method === "POST" || method === "GET")) {
      if (!env.COC_API_KEY) return fail(501, "No COC_API_KEY.");
      const last = +((await env.DB.prepare("SELECT v FROM meta WHERE k = 'cron_at'").first()) || {}).v || 0;
      if (Date.now() - last < 60000) return json({ skipped: "ran under a minute ago" });
      return json(await cronRun(env));
    }
    if (route === "admin/reset" && method === "POST") {
      const { key, username, password } = await readBody(request);
      if (!env.ADMIN_KEY) return fail(403, "Password reset isn't switched on (no ADMIN_KEY set).");
      if (!sameString(String(key || ""), env.ADMIN_KEY)) return fail(403, "Wrong admin key.");
      const bad = checkPassword(password); if (bad) return fail(400, bad);
      const u = await env.DB.prepare("SELECT id FROM users WHERE username = ?").bind(String(username || "")).first();
      if (!u) return fail(404, "No user with that username.");
      const { salt, hash } = await newPasswordRecord(password);
      await env.DB.batch([
        env.DB.prepare("UPDATE users SET pw_hash = ?, pw_salt = ?, fails = 0, locked_until = 0 WHERE id = ?").bind(hash, salt, u.id),
        env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(u.id),
      ]);
      return json({ ok: true });
    }


    // ---------- Signed in ----------
    const user = await currentUser(request, env);
    if (!user) return fail(401, "Not signed in.");

    if (route === "me" && method === "GET") return json({ id: user.id, username: user.username });
    if (route === "password" && method === "POST") {
      const { old, password } = await readBody(request);
      const u = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(user.id).first();
      if (!sameString(await hashPassword(String(old || ""), u.pw_salt), u.pw_hash)) return fail(403, "Current password is wrong.");
      const bad = checkPassword(password); if (bad) return fail(400, bad);
      const { salt, hash } = await newPasswordRecord(password);
      const token = readCookie(request, "sid");
      await env.DB.batch([
        env.DB.prepare("UPDATE users SET pw_hash = ?, pw_salt = ? WHERE id = ?").bind(hash, salt, user.id),
        env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND token != ?").bind(user.id, token),
      ]);
      return json({ ok: true });
    }


    // Everything the screens need: clans (with live war/raid), members, movement, notes, clan games, rules.
    if (route === "state" && method === "GET") {
      const now = Date.now(), DB = env.DB;
      const [clans, members, events, act, meta, ranks, notes, games, seasons, donPrev, rules] = await Promise.all([
        all(DB.prepare("SELECT tag, name, badge, sort, active, polled, info FROM clans ORDER BY sort, added")),
        all(DB.prepare("SELECT tag, name, clan, role, th, exp, trophies, league, tier, don, rcv, war_pref, heroes, war_stars, attack_wins, cap, rk_signed, rk_prev, first_seen, joined, left_at, last_active, detail_at FROM members WHERE clan IS NOT NULL OR left_at > ?").bind(now - 120 * DAY)),
        all(DB.prepare("SELECT at, clan, tag, name, kind, info FROM events WHERE at > ? ORDER BY at DESC LIMIT 2000").bind(now - 120 * DAY)),
        all(DB.prepare("SELECT tag, COUNT(*) AS n FROM activity WHERE day >= ? GROUP BY tag").bind(new Date(now - 30 * DAY).toISOString().slice(0, 10))),
        DB.prepare("SELECT v FROM meta WHERE k = 'cron_at'").first(),
        DB.prepare("SELECT v FROM meta WHERE k = 'ranks'").first(),
        all(DB.prepare("SELECT id, tag, at, author, kind, text FROM notes WHERE at > ? ORDER BY at DESC LIMIT 600").bind(now - 365 * DAY)),
        all(DB.prepare("SELECT season, tag, clan, name, pts, exact FROM games WHERE season IN (SELECT DISTINCT season FROM games ORDER BY season DESC LIMIT 3)")),
        all(DB.prepare("SELECT DISTINCT clan, season FROM wars WHERE kind = 'cwl' AND season IS NOT NULL ORDER BY season DESC LIMIT 60")),
        all(DB.prepare("SELECT season, tag, don, rcv FROM don_seasons WHERE season = (SELECT MAX(season) FROM don_seasons)")),
        getRules(DB),
      ]);
      const days = Object.fromEntries(act.map((r) => [r.tag, r.n]));
      return json({
        now, cronAt: meta ? +meta.v : null, hasKey: !!env.COC_API_KEY,
        clans: clans.map((c) => ({ ...c, info: parse(c.info) })),
        members: members.map((m) => ({ ...m, heroes: parse(m.heroes) || [], days30: days[m.tag] || 0 })),
        events, notes, games, rules, defaults: DEFAULT_RULES,
        ranks: (parse(ranks && ranks.v) || {}).clans || {},
        cwlSeasons: seasons,
        donPrev,
      });
    }
    // Wars that ended after ?since (and any still running), or one CWL season (?season=2026-12), with every member and hit.
    // Rows point at their war by index to keep this small.
    if (route === "wars" && method === "GET") {
      const DB = env.DB, season = q.get("season");
      const since = +q.get("since") || Date.now() - 30 * DAY;
      const wars = season
        ? await all(DB.prepare("SELECT * FROM wars WHERE kind = 'cwl' AND season = ? ORDER BY prep DESC").bind(season))
        : await all(DB.prepare("SELECT * FROM wars WHERE end >= ? OR state != 'warEnded' ORDER BY prep DESC").bind(since));
      const idx = Object.fromEntries(wars.map((w, i) => [w.id, i]));
      const ids = wars.map((w) => w.id);
      const members = [], hits = [];
      for (let i = 0; i < ids.length; i += 50) {
        const part = ids.slice(i, i + 50), ph = part.map(() => "?").join(",");
        members.push(...await all(DB.prepare(`SELECT war_id, tag, name, th, pos, used, allowed FROM war_members WHERE war_id IN (${ph})`).bind(...part)));
        hits.push(...await all(DB.prepare(`SELECT war_id, tag, ord, def_th, def_pos, stars, pct, fresh, new_stars FROM war_hits WHERE war_id IN (${ph})`).bind(...part)));
      }
      return json({ since, season, wars, members: members.map((m) => [idx[m.war_id], m.tag, m.name, m.th, m.pos, m.used, m.allowed]),
        hits: hits.map((h) => [idx[h.war_id], h.tag, h.ord, h.def_th, h.def_pos, h.stars, Math.round(h.pct), h.fresh, h.new_stars]) });
    }
    // Raid weekends that started after ?since, with every member.
    if (route === "raids" && method === "GET") {
      const since = +q.get("since") || Date.now() - 30 * DAY, DB = env.DB;
      const raids = await all(DB.prepare("SELECT clan, start, end, state, loot, attacks, districts, raids_done, off_reward, def_reward FROM raids WHERE start >= ? ORDER BY start DESC").bind(since));
      const members = await all(DB.prepare("SELECT clan, start, tag, name, attacks, lim, looted FROM raid_members WHERE start >= ?").bind(since));
      return json({ since, raids, members: members.map((m) => [m.clan, m.start, m.tag, m.name, m.attacks, m.lim, m.looted]) });
    }
    // One player: everything stored about them.
    if (route === "member" && method === "GET") {
      const t = normTag(q.get("tag")); if (!t) return fail(400, "That isn't a player tag.");
      const tag = "#" + t, DB = env.DB;
      const m = await DB.prepare("SELECT * FROM members WHERE tag = ?").bind(tag).first();
      if (!m) return fail(404, "Not found.");
      const [hits, wm, raids, events, days, notes, games, dons] = await Promise.all([
        all(DB.prepare("SELECT h.war_id, h.ord, h.def_th, h.def_pos, h.stars, h.pct, h.fresh, h.new_stars FROM war_hits h WHERE h.tag = ?").bind(tag)),
        all(DB.prepare("SELECT w.id, w.clan, w.kind, w.round, w.season, w.state, w.end, w.opp_name, w.result, w.stars, w.opp_stars, wm.th, wm.pos, wm.used, wm.allowed FROM war_members wm JOIN wars w ON w.id = wm.war_id WHERE wm.tag = ? ORDER BY w.prep DESC LIMIT 120").bind(tag)),
        all(DB.prepare("SELECT clan, start, attacks, lim, looted FROM raid_members WHERE tag = ? ORDER BY start DESC LIMIT 60").bind(tag)),
        all(DB.prepare("SELECT at, clan, kind, info, name FROM events WHERE tag = ? ORDER BY at DESC LIMIT 100").bind(tag)),
        all(DB.prepare("SELECT day FROM activity WHERE tag = ? AND day >= ? ORDER BY day").bind(tag, new Date(Date.now() - 91 * DAY).toISOString().slice(0, 10))),
        all(DB.prepare("SELECT id, at, author, kind, text FROM notes WHERE tag = ? ORDER BY at DESC LIMIT 100").bind(tag)),
        all(DB.prepare("SELECT season, pts, exact FROM games WHERE tag = ? ORDER BY season DESC LIMIT 12").bind(tag)),
        all(DB.prepare("SELECT season, don, rcv FROM don_seasons WHERE tag = ? ORDER BY season DESC LIMIT 12").bind(tag)),
      ]);
      return json({ member: { ...m, heroes: parse(m.heroes) || [] }, wars: wm, hits, raids, events, days: days.map((d) => d.day), notes, games, dons });
    }
    // Strikes and notes about a player, written by any leader.
    if (route === "notes/add" && method === "POST") {
      const { tag, kind, text } = await readBody(request);
      const t = normTag(tag); if (!t) return fail(400, "That isn't a player tag.");
      if (kind !== "strike" && kind !== "note") return fail(400, "Bad kind.");
      const txt = String(text || "").trim().slice(0, 300);
      if (kind === "note" && !txt) return fail(400, "Write the note first.");
      const r = await env.DB.prepare("INSERT INTO notes (tag, at, author, kind, text) VALUES (?, ?, ?, ?, ?)").bind("#" + t, Date.now(), user.username, kind, txt).run();
      return json({ ok: true, id: r.meta && r.meta.last_row_id });
    }
    if (route === "notes/delete" && method === "POST") {
      const { id } = await readBody(request);
      await env.DB.prepare("DELETE FROM notes WHERE id = ?").bind(+id || 0).run();
      return json({ ok: true });
    }
    // Clan rules used for the Review flags (shared by every leader).
    if (route === "rules" && method === "POST") {
      const body = await readBody(request), r = {};
      for (const [k, d] of Object.entries(DEFAULT_RULES)) { const v = Number(body[k]); r[k] = Number.isFinite(v) && v >= 0 && v <= 100000 ? v : d; }
      await env.DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('rules', ?)").bind(JSON.stringify(r)).run();
      return json({ ok: true, rules: r });
    }
    // Refresh now (instead of waiting for the next 15-minute run).
    if (route === "refresh" && method === "POST") {
      if (!env.COC_API_KEY) return fail(501, "No COC_API_KEY.");
      const last = +((await env.DB.prepare("SELECT v FROM meta WHERE k = 'cron_at'").first()) || {}).v || 0;
      if (Date.now() - last < 45000) return json({ skipped: true });
      return json(await cronRun(env, { force: true }));
    }
    // ---------- Clans being tracked ----------
    if (route === "clans/lookup" && method === "GET") {
      if (!env.COC_API_KEY) return fail(501, "No COC_API_KEY.");
      const r = await lookupClan(env, q.get("tag"));
      return r.error ? fail(r.error === "bad tag" ? 400 : 404, r.error === "bad tag" ? "That isn't a clan tag." : r.error) : json(r);
    }
    if (route === "clans/add" && method === "POST") {
      const { tag } = await readBody(request);
      if (!env.COC_API_KEY) return fail(501, "No COC_API_KEY.");
      const r = await lookupClan(env, tag);
      if (r.error) return fail(400, r.error === "bad tag" ? "That isn't a clan tag." : r.error);
      const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM clans").first()).n;
      if (n >= 8) return fail(400, "Up to 8 clans.");
      await env.DB.prepare("INSERT INTO clans (tag, name, badge, sort, active, added) VALUES (?, ?, ?, ?, 1, ?) ON CONFLICT (tag) DO UPDATE SET active = 1")
        .bind(r.tag, r.name, r.badge, n + 1, Date.now()).run();
      return json({ ok: true, clan: r });
    }
    if (route === "clans/update" && method === "POST") {
      const { tag, active, remove, order } = await readBody(request);
      if (Array.isArray(order)) {
        await env.DB.batch(order.map((t, i) => env.DB.prepare("UPDATE clans SET sort = ? WHERE tag = ?").bind(i + 1, String(t))));
        return json({ ok: true });
      }
      const c = await env.DB.prepare("SELECT tag FROM clans WHERE tag = ?").bind(String(tag || "")).first();
      if (!c) return fail(404, "Not tracked.");
      if (remove) {
        // History stays; the clan just stops being checked. Its members drop out of the lists.
        await env.DB.batch([env.DB.prepare("DELETE FROM clans WHERE tag = ?").bind(c.tag), env.DB.prepare("UPDATE members SET clan = NULL WHERE clan = ?").bind(c.tag)]);
      } else {
        await env.DB.prepare("UPDATE clans SET active = ? WHERE tag = ?").bind(active ? 1 : 0, c.tag).run();
      }
      return json({ ok: true });
    }
    return fail(404, "Unknown request.");
  } catch (e) {
    if (e && e.message === "too_large") return fail(413, "That's too big to save.");
    if (e instanceof SyntaxError) return fail(400, "Bad request.");
    console.log("API error", e && e.stack || e);
    return fail(500, "Something went wrong on the server.");
  }
}
