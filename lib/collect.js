// Clan HQ collector: reads the official Clash API (through RoyaleAPI's fixed-IP proxy) and keeps history in D1.
// The Clash API only shows "right now", so every 15 minutes this saves what changed: members joining/leaving,
// donations, war and CWL attacks, raid weekend attacks, clan games points, ranked sign-ups and signs of activity.

const DEFAULT_BASE = "https://cocproxy.royaleapi.dev/v1";
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
// Cloudflare's free plan allows 50 outside requests per call; keep a few spare.
const BUDGET = 45;

const cleanKey = (k) => String(k || "").trim().replace(/^["']|["']$/g, "");
export function normTag(t) { const s = String(t || "").toUpperCase().replace(/^#/, "").replace(/O/g, "0"); return /^[0289PYLQGRJCUV]{3,15}$/.test(s) ? s : null; }
export const scTime = (s) => { const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)/.exec(s || ""); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : 0; };
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
const monthOf = (ms) => new Date(ms).toISOString().slice(0, 7);
const tierOf = (lg) => { const n = (+(lg && lg.id) || 0) - 105000000; return n >= 1 && n <= 36 ? n : 0; };

// Clan games run from the 22nd 08:00 UTC to the 28th 08:00 UTC each month.
export function gamesWindow(now = Date.now()) {
  const d = new Date(now), y = d.getUTCFullYear(), m = d.getUTCMonth();
  return { season: monthOf(Date.UTC(y, m, 15)), start: Date.UTC(y, m, 22, 8), end: Date.UTC(y, m, 28, 8) };
}

// Achievements that move without the player doing anything (defences, records) don't count as activity.
const PASSIVE_ACH = new Set(["Unbreakable", "Sweet Victory!", "Champion Builder", "League All-Star", "Hidden Treasures", "Well Seasoned"]);

export const DEFAULT_RULES = {
  idle: 7,            // flag after this many days with no sign of activity
  missDays: 14,       // look back this many days for missed war attacks
  missMin: 1,         // flag at this many missed attacks
  raidMin: 6,         // raid attacks expected each weekend
  gamesMin: 1000,     // clan games points expected
  donRatio: 0.2,      // flag when donated / received is below this...
  donMinRcv: 500,     // ...and they've received at least this many
  strikeDays: 60,     // strikes count for this many days
  newDays: 14,        // members are "new" for this many days
  promoteDays: 30,    // Elder: at least this long in the family
  promoteDon: 500,    // Elder: donated at least this many this season
  promoteActive: 18,  // Elder: active on at least this many of the last 30 days
  ranked: 1,          // flag ranked sign-up problems (1 = on)
};

export const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, pw_hash TEXT NOT NULL, pw_salt TEXT NOT NULL, fails INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id)",
  "CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)",
  "CREATE TABLE IF NOT EXISTS clans (tag TEXT PRIMARY KEY, name TEXT, badge TEXT, sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, added INTEGER, polled INTEGER, info TEXT)",
  "CREATE TABLE IF NOT EXISTS members (tag TEXT PRIMARY KEY, name TEXT, clan TEXT, role TEXT, th INTEGER, exp INTEGER, trophies INTEGER, bb INTEGER, league TEXT, league_id INTEGER, tier INTEGER, don INTEGER, rcv INTEGER, war_pref TEXT, heroes TEXT, war_stars INTEGER, attack_wins INTEGER, ach INTEGER, cap INTEGER, cg INTEGER, cg_at INTEGER, rk_signed INTEGER, rk_prev INTEGER, first_seen INTEGER, joined INTEGER, left_at INTEGER, last_active INTEGER, detail_at INTEGER, updated INTEGER)",
  "CREATE INDEX IF NOT EXISTS members_clan ON members(clan)",
  "CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, clan TEXT, tag TEXT, name TEXT, kind TEXT NOT NULL, info TEXT)",
  "CREATE INDEX IF NOT EXISTS events_at ON events(at)",
  "CREATE INDEX IF NOT EXISTS events_tag ON events(tag)",
  "CREATE TABLE IF NOT EXISTS activity (tag TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (tag, day))",
  "CREATE TABLE IF NOT EXISTS wars (id TEXT PRIMARY KEY, clan TEXT NOT NULL, kind TEXT, season TEXT, round INTEGER, war_tag TEXT, state TEXT, prep INTEGER, start INTEGER, end INTEGER, size INTEGER, per INTEGER, opp_tag TEXT, opp_name TEXT, opp_badge TEXT, badge TEXT, stars INTEGER, pct REAL, attacks INTEGER, opp_stars INTEGER, opp_pct REAL, opp_attacks INTEGER, result TEXT, updated INTEGER)",
  "CREATE INDEX IF NOT EXISTS wars_end ON wars(end)",
  "CREATE TABLE IF NOT EXISTS war_members (war_id TEXT NOT NULL, tag TEXT NOT NULL, name TEXT, th INTEGER, pos INTEGER, used INTEGER, allowed INTEGER, PRIMARY KEY (war_id, tag))",
  "CREATE INDEX IF NOT EXISTS war_members_tag ON war_members(tag)",
  "CREATE TABLE IF NOT EXISTS war_hits (war_id TEXT NOT NULL, tag TEXT NOT NULL, ord INTEGER NOT NULL, def_tag TEXT, def_th INTEGER, def_pos INTEGER, stars INTEGER, pct REAL, secs INTEGER, fresh INTEGER, new_stars INTEGER, PRIMARY KEY (war_id, tag, ord))",
  "CREATE INDEX IF NOT EXISTS war_hits_tag ON war_hits(tag)",
  "CREATE TABLE IF NOT EXISTS cwl_tags (war_tag TEXT PRIMARY KEY, season TEXT, clan TEXT, round INTEGER, ours INTEGER, ended INTEGER)",
  "CREATE TABLE IF NOT EXISTS raids (clan TEXT NOT NULL, start INTEGER NOT NULL, end INTEGER, state TEXT, loot INTEGER, attacks INTEGER, districts INTEGER, raids_done INTEGER, off_reward INTEGER, def_reward INTEGER, updated INTEGER, PRIMARY KEY (clan, start))",
  "CREATE TABLE IF NOT EXISTS raid_members (clan TEXT NOT NULL, start INTEGER NOT NULL, tag TEXT NOT NULL, name TEXT, attacks INTEGER, lim INTEGER, looted INTEGER, PRIMARY KEY (clan, start, tag))",
  "CREATE INDEX IF NOT EXISTS raid_members_tag ON raid_members(tag)",
  "CREATE TABLE IF NOT EXISTS games (season TEXT NOT NULL, tag TEXT NOT NULL, clan TEXT, name TEXT, base INTEGER, pts INTEGER, exact INTEGER, updated INTEGER, PRIMARY KEY (season, tag))",
  "CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY AUTOINCREMENT, tag TEXT NOT NULL, at INTEGER NOT NULL, author TEXT, kind TEXT NOT NULL, text TEXT)",
  "CREATE INDEX IF NOT EXISTS notes_tag ON notes(tag)",
  "CREATE TABLE IF NOT EXISTS don_seasons (season TEXT NOT NULL, tag TEXT NOT NULL, don INTEGER, rcv INTEGER, PRIMARY KEY (season, tag))",
];
// Columns added after the first version: added to older databases on start.
const MEMBER_COLS = { tier: "INTEGER", cg: "INTEGER", cg_at: "INTEGER", rk_signed: "INTEGER", rk_prev: "INTEGER" };
let ready = false;
export async function ensureTables(DB) {
  if (ready) return;
  await DB.batch(SCHEMA.map((s) => DB.prepare(s)));
  const cols = new Set(((await DB.prepare("PRAGMA table_info(members)").all()).results || []).map((c) => c.name));
  for (const [c, t] of Object.entries(MEMBER_COLS)) if (!cols.has(c)) { try { await DB.prepare(`ALTER TABLE members ADD COLUMN ${c} ${t}`).run(); } catch {} }
  // First start: the Avengers family. More clans can be added in Settings.
  const n = (await DB.prepare("SELECT COUNT(*) AS n FROM clans").first()).n;
  if (!n) {
    const now = Date.now();
    await DB.batch([["#2PC2292CP", "Avengers", 1], ["#2J8VVVV9Y", "Mini Avengers", 2], ["#2CC9LUJU9", "Camp Avengers", 3]]
      .map(([t, nm, s]) => DB.prepare("INSERT OR IGNORE INTO clans (tag, name, sort, active, added) VALUES (?, ?, ?, 1, ?)").bind(t, nm, s, now)));
  }
  ready = true;
}
export async function getRules(DB) {
  const r = await DB.prepare("SELECT v FROM meta WHERE k = 'rules'").first();
  let saved = {}; try { saved = r ? JSON.parse(r.v) : {}; } catch {}
  return { ...DEFAULT_RULES, ...saved };
}

function api(env) {
  let used = 0;
  const get = async (path, ttl = 60) => {
    used++;
    const r = await fetch((env.COC_API_BASE || DEFAULT_BASE) + path, {
      headers: { authorization: `Bearer ${cleanKey(env.COC_API_KEY)}`, accept: "application/json" },
      cf: { cacheTtlByStatus: { "200-299": ttl, "400-599": 0 }, cacheEverything: true },
    });
    let body = null; try { body = await r.json(); } catch {}
    return r.ok ? { ok: true, data: body } : { ok: false, status: r.status, why: body ? [body.reason, body.message].filter(Boolean).join(": ") : "" };
  };
  return { get, left: () => BUDGET - used, used: () => used };
}
const T = (tag) => encodeURIComponent(tag);

// ---------- Members (from each clan's member list) ----------
function activitySigns(old, m) {
  if (!old) return false;
  return (m.donations > (old.don || 0)) || (m.donationsReceived > (old.rcv || 0)) || (old.bb != null && m.builderBaseTrophies !== old.bb)
    || (m.expLevel > (old.exp || 0)) || (old.name && m.name !== old.name) || (old.th && m.townHallLevel > old.th);
}
async function syncMembers(DB, lists, now) {
  // lists: [{ clan, firstTime, items }] for clans that answered this time.
  const ok = new Set(lists.map((l) => l.clan));
  const rows = (await DB.prepare("SELECT * FROM members").all()).results || [];
  const byTag = Object.fromEntries(rows.map((r) => [r.tag, r]));
  const seen = new Map();
  for (const l of lists) for (const m of l.items) seen.set(m.tag, { m, clan: l.clan, first: l.firstTime });
  const w = [], active = [];
  const ev = (at, clan, tag, name, kind, info = null) => w.push(DB.prepare("INSERT INTO events (at, clan, tag, name, kind, info) VALUES (?, ?, ?, ?, ?, ?)").bind(at, clan, tag, name, kind, info));
  for (const [tag, { m, clan, first }] of seen) {
    const o = byTag[tag], lg = m.leagueTier || m.league || null;
    const moved = o && o.clan && o.clan !== clan, rejoined = o && !o.clan, isNew = !o;
    if (!first) {
      // A comeback keeps their original join date; the event records how long they were away.
      if (isNew || rejoined) ev(now, clan, tag, m.name, "join", rejoined ? `back:${o.left_at ? now - o.left_at : 0}` : null);
      else if (moved) ev(now, clan, tag, m.name, "move", o.clan);
      if (o && o.clan === clan && o.role && o.role !== m.role) ev(now, clan, tag, m.name, "role", `${o.role}>${m.role}`);
      if (o && o.th && m.townHallLevel > o.th) ev(now, clan, tag, m.name, "th", `${o.th}>${m.townHallLevel}`);
      if (o && o.name && o.name !== m.name) ev(now, clan, tag, m.name, "name", o.name);
    }
    // Season donations reset each month: keep the finished season's totals.
    if (o && o.don > 0 && (m.donations ?? 0) < o.don && o.don - (m.donations ?? 0) > 20) {
      w.push(DB.prepare("INSERT OR REPLACE INTO don_seasons (season, tag, don, rcv) VALUES (?, ?, ?, ?)").bind(monthOf(now - 3 * DAY), tag, o.don, o.rcv || 0));
    }
    const act = activitySigns(o, m);
    if (act) active.push(tag);
    // Time in the family never resets: leaving and coming back, or moving between our clans, keeps the first join date.
    const joined = o ? o.joined : first ? null : now;
    w.push(DB.prepare(`INSERT INTO members (tag, name, clan, role, th, exp, trophies, bb, league, league_id, tier, don, rcv, war_pref, first_seen, joined, left_at, last_active, updated)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, NULL, NULL, ?15)
      ON CONFLICT (tag) DO UPDATE SET name = ?2, clan = ?3, role = ?4, th = ?5, exp = ?6, trophies = ?7, bb = ?8, league = ?9, league_id = ?10, tier = ?11, don = ?12, rcv = ?13,
        war_pref = COALESCE(?14, war_pref), joined = ?16, left_at = NULL, last_active = CASE WHEN ?17 THEN ?15 ELSE last_active END, updated = ?15`)
      .bind(tag, m.name, clan, m.role, m.townHallLevel || null, m.expLevel || null, m.trophies ?? null, m.builderBaseTrophies ?? null, lg ? lg.name : null, lg ? lg.id : null, tierOf(lg) || null,
        m.donations ?? 0, m.donationsReceived ?? 0, m.warPreference || null, now, joined, act ? 1 : 0));
  }
  // Gone from a clan that answered, and not seen in any of our other clans: left the family.
  for (const r of rows) if (r.clan && ok.has(r.clan) && !seen.has(r.tag)) {
    ev(now, r.clan, r.tag, r.name, "leave");
    w.push(DB.prepare("UPDATE members SET clan = NULL, left_at = ?, updated = ? WHERE tag = ?").bind(now, now, r.tag));
  }
  for (const t of active) w.push(DB.prepare("INSERT OR IGNORE INTO activity (tag, day) VALUES (?, ?)").bind(t, dayOf(now)));
  for (let i = 0; i < w.length; i += 80) await DB.batch(w.slice(i, i + 80));
}

// ---------- Player details (heroes, war opt, achievements, clan games, ranked sign-up) ----------
async function syncPlayer(DB, p, now) {
  const o = await DB.prepare("SELECT clan, name, attack_wins, ach, war_stars, cap, cg, cg_at FROM members WHERE tag = ?").bind(p.tag).first();
  const achs = (p.achievements || []).filter((a) => a.village !== "builderBase");
  const ach = achs.filter((a) => !PASSIVE_ACH.has(a.name)).reduce((s, a) => s + (+a.value || 0), 0);
  const cgA = achs.find((a) => a.name === "Games Champion"), cg = cgA ? +cgA.value || 0 : null;
  const heroes = (p.heroes || []).filter((h) => h.village === "home").map((h) => [h.name, h.level, h.maxLevel]);
  const act = o && ((o.attack_wins != null && p.attackWins > o.attack_wins) || (o.ach != null && ach > o.ach) || (o.war_stars != null && p.warStars > o.war_stars)
    || (o.cap != null && p.clanCapitalContributions > o.cap));
  const signed = p.currentLeagueGroupTag && p.currentLeagueSeasonId ? 1 : 0;
  const w = [DB.prepare(`UPDATE members SET heroes = ?, war_stars = ?, attack_wins = ?, ach = ?, cap = ?, detail_at = ?, war_pref = COALESCE(?, war_pref),
      cg = COALESCE(?, cg), cg_at = CASE WHEN ? IS NULL THEN cg_at ELSE ? END, rk_signed = ?, rk_prev = COALESCE(?, rk_prev), tier = COALESCE(?, tier),
      last_active = CASE WHEN ? THEN ? ELSE last_active END WHERE tag = ?`)
    .bind(JSON.stringify(heroes), p.warStars ?? null, p.attackWins ?? null, ach, p.clanCapitalContributions ?? null, now, p.warPreference || null,
      cg, cg, now, signed, +p.previousLeagueSeasonId || null, tierOf(p.leagueTier || p.league) || null, act ? 1 : 0, now, p.tag)];
  if (act) w.push(DB.prepare("INSERT OR IGNORE INTO activity (tag, day) VALUES (?, ?)").bind(p.tag, dayOf(now)));
  // Clan games points: the "Games Champion" achievement counts every point ever earned, so points this month
  // are its value now minus its value just before the games started.
  const g = gamesWindow(now);
  if (cg != null && o && o.clan && now >= g.start && now < g.end + 3 * HOUR) {
    const row = await DB.prepare("SELECT base FROM games WHERE season = ? AND tag = ?").bind(g.season, p.tag).first();
    if (row) w.push(DB.prepare("UPDATE games SET pts = ?, clan = ?, name = ?, updated = ? WHERE season = ? AND tag = ?").bind(Math.max(0, cg - row.base), o.clan, p.name, now, g.season, p.tag));
    else {
      const before = o.cg != null && o.cg_at && o.cg_at < g.start;
      const base = before ? o.cg : cg;
      w.push(DB.prepare("INSERT INTO games (season, tag, clan, name, base, pts, exact, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(g.season, p.tag, o.clan, p.name, base, Math.max(0, cg - base), before && g.start - o.cg_at < 2 * DAY ? 1 : 0, now));
    }
  }
  await DB.batch(w);
}

// ---------- Wars ----------
const slimSide = (s) => s ? { tag: s.tag, name: s.name, badge: s.badgeUrls && (s.badgeUrls.small || s.badgeUrls.medium), stars: s.stars || 0, pct: s.destructionPercentage || 0, attacks: s.attacks || 0,
  members: (s.members || []).map((m) => ({ tag: m.tag, name: m.name, th: m.townhallLevel || m.townHallLevel || null, pos: m.mapPosition, hits: (m.attacks || []).map((a) => [a.stars, a.destructionPercentage]) })) } : null;
export function slimWar(w, ours, kind, round) {
  if (!w || !w.state || w.state === "notInWar") return null;
  const flip = w.opponent && w.opponent.tag === ours;
  return { kind, round: round || null, state: w.state, size: w.teamSize, per: w.attacksPerMember || (kind === "cwl" ? 1 : 2), prep: scTime(w.preparationStartTime), start: scTime(w.startTime), end: scTime(w.endTime),
    clan: slimSide(flip ? w.opponent : w.clan), opp: slimSide(flip ? w.clan : w.opponent) };
}
async function storeWar(DB, w, ours, kind, extra, now) {
  const flip = w.opponent && w.opponent.tag === ours, us = flip ? w.opponent : w.clan, them = flip ? w.clan : w.opponent;
  if (!us || !them) return [];
  const prep = scTime(w.preparationStartTime), id = `${ours}|${prep}`, per = w.attacksPerMember || (kind === "cwl" ? 1 : 2);
  const ended = w.state === "warEnded";
  const result = !ended ? null : us.stars > them.stars ? "win" : us.stars < them.stars ? "lose" : (us.destructionPercentage || 0) > (them.destructionPercentage || 0) ? "win" : (us.destructionPercentage || 0) < (them.destructionPercentage || 0) ? "lose" : "draw";
  const prev = await DB.prepare("SELECT tag, COUNT(*) AS n FROM war_hits WHERE war_id = ? GROUP BY tag").bind(id).all();
  const had = Object.fromEntries(((prev.results) || []).map((r) => [r.tag, r.n]));
  const st = [DB.prepare(`INSERT INTO wars (id, clan, kind, season, round, war_tag, state, prep, start, end, size, per, opp_tag, opp_name, opp_badge, badge, stars, pct, attacks, opp_stars, opp_pct, opp_attacks, result, updated)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24)
      ON CONFLICT (id) DO UPDATE SET state = ?7, stars = ?17, pct = ?18, attacks = ?19, opp_stars = ?20, opp_pct = ?21, opp_attacks = ?22, result = ?23, updated = ?24, opp_name = ?14, opp_badge = ?15, badge = ?16`)
    .bind(id, ours, kind, extra.season || null, extra.round || null, extra.warTag || null, w.state, prep, scTime(w.startTime), scTime(w.endTime), w.teamSize, per,
      them.tag, them.name, them.badgeUrls && (them.badgeUrls.small || them.badgeUrls.medium), us.badgeUrls && (us.badgeUrls.small || us.badgeUrls.medium),
      us.stars || 0, us.destructionPercentage || 0, us.attacks || 0, them.stars || 0, them.destructionPercentage || 0, them.attacks || 0, result, now)];
  // Our hits in attack order, so we know which were fresh and how many new stars each added.
  const defs = Object.fromEntries((them.members || []).map((m) => [m.tag, m]));
  const hits = [];
  for (const m of us.members || []) for (const a of m.attacks || []) hits.push({ m, a });
  hits.sort((x, y) => x.a.order - y.a.order);
  const best = {}, active = [];
  for (const { m, a } of hits) {
    const b = best[a.defenderTag] || 0, d = defs[a.defenderTag] || {};
    st.push(DB.prepare("INSERT OR REPLACE INTO war_hits (war_id, tag, ord, def_tag, def_th, def_pos, stars, pct, secs, fresh, new_stars) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, m.tag, a.order, a.defenderTag, d.townhallLevel || null, d.mapPosition || null, a.stars, a.destructionPercentage, a.duration || null, a.defenderTag in best ? 0 : 1, Math.max(0, a.stars - b)));
    best[a.defenderTag] = Math.max(b, a.stars);
  }
  for (const m of us.members || []) {
    const used = (m.attacks || []).length;
    if (used > (had[m.tag] || 0)) active.push(m.tag);
    st.push(DB.prepare("INSERT OR REPLACE INTO war_members (war_id, tag, name, th, pos, used, allowed) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(id, m.tag, m.name, m.townhallLevel || null, m.mapPosition, used, per));
  }
  await DB.batch(st);
  return active;
}

// ---------- Raid weekends ----------
async function storeRaids(DB, clan, items, now) {
  const active = [];
  for (const s of items || []) {
    const start = scTime(s.startTime);
    const prev = await DB.prepare("SELECT tag, attacks FROM raid_members WHERE clan = ? AND start = ?").bind(clan, start).all();
    const had = Object.fromEntries(((prev.results) || []).map((r) => [r.tag, r.attacks]));
    const st = [DB.prepare(`INSERT INTO raids (clan, start, end, state, loot, attacks, districts, raids_done, off_reward, def_reward, updated) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
        ON CONFLICT (clan, start) DO UPDATE SET end = ?3, state = ?4, loot = ?5, attacks = ?6, districts = ?7, raids_done = ?8, off_reward = ?9, def_reward = ?10, updated = ?11`)
      .bind(clan, start, scTime(s.endTime), s.state, s.capitalTotalLoot || 0, s.totalAttacks || 0, s.enemyDistrictsDestroyed || 0, s.raidsCompleted || 0, s.offensiveReward || 0, s.defensiveReward || 0, now)];
    for (const m of s.members || []) {
      if (s.state === "ongoing" && m.attacks > (had[m.tag] || 0)) active.push(m.tag);
      st.push(DB.prepare("INSERT OR REPLACE INTO raid_members (clan, start, tag, name, attacks, lim, looted) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .bind(clan, start, m.tag, m.name, m.attacks || 0, (m.attackLimit || 0) + (m.bonusAttackLimit || 0), m.capitalResourcesLooted || 0));
    }
    await DB.batch(st);
  }
  return active;
}

async function markActive(DB, tags, now) {
  const u = [...new Set(tags)]; if (!u.length) return;
  const st = [];
  for (const t of u) {
    st.push(DB.prepare("UPDATE members SET last_active = ? WHERE tag = ?").bind(now, t));
    st.push(DB.prepare("INSERT OR IGNORE INTO activity (tag, day) VALUES (?, ?)").bind(t, dayOf(now)));
  }
  for (let i = 0; i < st.length; i += 80) await DB.batch(st.slice(i, i + 80));
}

// ---------- One clan: info + members, war or CWL, raids ----------
async function pollClan(env, A, clan, now) {
  const DB = env.DB, tag = clan.tag, out = { tag, active: [] };
  const ci = await A.get(`/clans/${T(tag)}`, 60);
  if (!ci.ok) { out.error = `clan ${ci.status}`; return out; }
  const c = ci.data;
  out.list = { clan: tag, firstTime: !clan.polled, items: c.memberList || [] };
  const info = { name: c.name, badge: c.badgeUrls && (c.badgeUrls.medium || c.badgeUrls.small), level: c.clanLevel, members: c.members,
    warLeague: c.warLeague && c.warLeague.name, capitalLeague: c.capitalLeague && c.capitalLeague.name, capitalHall: c.clanCapital && c.clanCapital.capitalHallLevel,
    location: c.location ? { id: c.location.id, name: c.location.name, code: c.location.countryCode || null } : null,
    warWins: c.warWins, warLosses: c.warLosses, warTies: c.warTies, warStreak: c.warWinStreak, isWarLogPublic: c.isWarLogPublic, points: c.clanPoints,
    war: null, warError: null, cwl: null, raid: null };

  // CWL first: during league week, /currentwar says notInWar.
  const lg = await A.get(`/clans/${T(tag)}/currentwar/leaguegroup`, 120);
  if (lg.ok && lg.data && Array.isArray(lg.data.rounds)) {
    const season = lg.data.season, rounds = lg.data.rounds.map((r) => (r.warTags || []).filter((t) => t && t !== "#0"));
    info.cwl = { state: lg.data.state, season, rounds: lg.data.rounds.length };
    const known = Object.fromEntries((((await DB.prepare("SELECT war_tag, ours, ended, round FROM cwl_tags WHERE season = ? AND clan = ?").bind(season, tag).all()).results) || []).map((r) => [r.war_tag, r]));
    let current = null, next = null;
    for (let i = 0; i < rounds.length; i++) {
      // Our war this round: already known, or look through the round's wars until we find it.
      let mine = rounds[i].find((t) => known[t] && known[t].ours);
      if (!mine) {
        for (const wt of rounds[i]) {
          if (known[wt]) continue;
          if (A.left() < 6) break;
          const r = await A.get(`/clanwarleagues/wars/${T(wt)}`, 60);
          if (!r.ok) continue;
          const isOurs = (r.data.clan && r.data.clan.tag === tag) || (r.data.opponent && r.data.opponent.tag === tag);
          const ended = r.data.state === "warEnded" ? 1 : 0;
          await DB.prepare("INSERT OR REPLACE INTO cwl_tags (war_tag, season, clan, round, ours, ended) VALUES (?, ?, ?, ?, ?, ?)").bind(wt, season, tag, i + 1, isOurs ? 1 : 0, ended).run();
          known[wt] = { ours: isOurs ? 1 : 0, ended, round: i + 1 };
          if (isOurs) { mine = wt; out.active.push(...await storeWar(DB, r.data, tag, "cwl", { season, round: i + 1, warTag: wt }, now));
            const s = slimWar(r.data, tag, "cwl", i + 1); if (s.state === "preparation") next = s; else current = s; break; }
        }
        continue;
      }
      if (known[mine].ended) continue;
      if (A.left() < 4) break;
      const r = await A.get(`/clanwarleagues/wars/${T(mine)}`, 60);
      if (!r.ok) continue;
      out.active.push(...await storeWar(DB, r.data, tag, "cwl", { season, round: i + 1, warTag: mine }, now));
      if (r.data.state === "warEnded") await DB.prepare("UPDATE cwl_tags SET ended = 1 WHERE war_tag = ?").bind(mine).run();
      const s = slimWar(r.data, tag, "cwl", i + 1);
      if (s.state === "preparation") next = s; else current = s;
    }
    info.war = current || next; if (info.war && current && next) info.war.next = { opp: { name: next.opp.name, badge: next.opp.badge }, start: next.start };
  }
  if (!info.war && A.left() > 3) {
    const cw = await A.get(`/clans/${T(tag)}/currentwar`, 60);
    if (cw.ok) {
      if (cw.data && cw.data.state && cw.data.state !== "notInWar") { out.active.push(...await storeWar(DB, cw.data, tag, "war", {}, now)); info.war = slimWar(cw.data, tag, "war"); }
    } else info.warError = cw.status === 403 ? "private" : `HTTP ${cw.status}`;
  }
  if (A.left() > 2) {
    const rs = await A.get(`/clans/${T(tag)}/capitalraidseasons?limit=2`, 60);
    if (rs.ok && rs.data) {
      out.active.push(...await storeRaids(DB, tag, rs.data.items, now));
      const s = rs.data.items && rs.data.items[0];
      if (s) info.raid = { state: s.state, start: scTime(s.startTime), end: scTime(s.endTime), loot: s.capitalTotalLoot, attacks: s.totalAttacks, districts: s.enemyDistrictsDestroyed, raids: s.raidsCompleted };
    }
  }
  out.info = info;
  return out;
}

// Where each clan ranks in its country (checked once an hour).
async function updateRanks(env, A, now) {
  const DB = env.DB;
  const m = await DB.prepare("SELECT v FROM meta WHERE k = 'ranks'").first();
  let ranks = {}; try { ranks = m ? JSON.parse(m.v) : {}; } catch {}
  if (ranks.at && now - ranks.at < HOUR) return;
  const clans = ((await DB.prepare("SELECT tag, info FROM clans WHERE active = 1").all()).results) || [];
  const locs = new Map();
  for (const c of clans) { let i = null; try { i = JSON.parse(c.info || "null"); } catch {} if (i && i.location && i.location.id) { if (!locs.has(i.location.id)) locs.set(i.location.id, []); locs.get(i.location.id).push(c.tag); } }
  const out = { at: now, clans: {} };
  for (const [loc, tags] of locs) {
    if (A.left() < 3) return;
    const r = await A.get(`/locations/${loc}/rankings/clans?limit=200`, 1800);
    if (!r.ok || !r.data) continue;
    for (const it of r.data.items || []) if (tags.includes(it.tag)) out.clans[it.tag] = { rank: it.rank, prev: it.previousRank || null, points: it.clanPoints };
  }
  await DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('ranks', ?)").bind(JSON.stringify(out)).run();
}

// ---------- Background run (every 15 min from GitHub Actions; also the Refresh button) ----------
export async function cronRun(env, { force = false } = {}) {
  const DB = env.DB, now = Date.now(), A = api(env);
  const clans = (await DB.prepare("SELECT * FROM clans WHERE active = 1 ORDER BY COALESCE(polled, 0)").all()).results || [];
  const due = clans.filter((c) => force || !c.polled || now - c.polled > 8 * MIN);
  const done = [], lists = [], active = [];
  for (const c of due) {
    if (A.left() < 8) break;
    try {
      const r = await pollClan(env, A, c, now);
      if (r.error) { done.push(`${c.name || c.tag}: ${r.error}`); continue; }
      lists.push(r.list); active.push(...r.active);
      await DB.prepare("UPDATE clans SET name = ?, badge = ?, polled = ?, info = ? WHERE tag = ?").bind(r.info.name, r.info.badge, now, JSON.stringify(r.info), c.tag).run();
      done.push(r.info.name);
    } catch (e) { console.log("poll", c.tag, e && e.stack || e); done.push(`${c.tag}: failed`); }
  }
  if (lists.length) await syncMembers(DB, lists, now);
  await markActive(DB, active, now);
  try { await updateRanks(env, A, now); } catch (e) { console.log("ranks", e && e.message); }
  // Player details with whatever is left, oldest first. Around clan games' start, refresh everyone sooner.
  let players = 0;
  const left = A.left() - 1;
  if (left > 0) {
    const g = gamesWindow(now), nearStart = now > g.start - 6 * HOUR && now < g.start + 2 * HOUR;
    const due2 = ((await DB.prepare("SELECT tag FROM members WHERE clan IS NOT NULL AND (detail_at IS NULL OR detail_at < ?) ORDER BY COALESCE(detail_at, 0) LIMIT ?")
      .bind(now - (nearStart ? 15 : 40) * MIN, left).all()).results) || [];
    const got = await Promise.all(due2.map((r) => A.get(`/players/${T(r.tag)}`, 60)));
    for (const g2 of got) if (g2.ok && g2.data) { try { await syncPlayer(DB, g2.data, now); players++; } catch (e) { console.log("player", e && e.message); } }
  }
  await DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('cron_at', ?)").bind(String(now)).run();
  // Tidy: activity days older than a year.
  if (Math.random() < 0.02) await DB.prepare("DELETE FROM activity WHERE day < ?").bind(dayOf(now - 365 * DAY)).run();
  return { clans: done, players, requests: A.used() };
}

// Look up a clan before adding it in Settings.
export async function lookupClan(env, rawTag) {
  const tag = normTag(rawTag); if (!tag) return { error: "bad tag" };
  const r = await api(env).get(`/clans/%23${tag}`, 300);
  if (!r.ok) return { error: r.status === 404 ? "No clan with that tag." : `Clash API ${r.status}${r.why ? ": " + r.why : ""}` };
  return { tag: r.data.tag, name: r.data.name, badge: r.data.badgeUrls && (r.data.badgeUrls.medium || r.data.badgeUrls.small), members: r.data.members };
}
