// ---------- Derived numbers per member (rebuilt when data changes) ----------
const inFilter = (clan) => prefs.clan === "all" || clan === prefs.clan;
const activeClans = () => S.clans.filter((c) => c.active);
const shownClans = () => activeClans().filter((c) => inFilter(c.tag));
const idleDays = (m) => (Date.now() - (m.last_active || m.first_seen || Date.now())) / DAY;
const tenureDays = (m) => { const s = m.joined || m.first_seen; return s ? (Date.now() - s) / DAY : null; };
const awayMs = (e) => { const x = /^back:(\d+)/.exec(e.info || ""); return x ? +x[1] : null; };

function awayPeriods() {
  const by = {};
  for (const e of [...S.events].sort((a, b) => a.at - b.at)) {
    if (e.kind === "leave") (by[e.tag] = by[e.tag] || []).push([e.at, Infinity]);
    else if (e.kind === "join" && by[e.tag] && by[e.tag].length) { const last = by[e.tag][by[e.tag].length - 1]; if (last[1] === Infinity) last[1] = e.at; }
  }
  return by;
}
const wasAway = (away, tag, t) => (away[tag] || []).some(([a, b]) => t >= a && t <= b);
const presentAt = (m, away, t) => (m.joined || m.first_seen || 0) <= t && !wasAway(away, m.tag, t);

function heroInfo(m) {
  const lv = Object.fromEntries((m.heroes || []).map(([n, l]) => [n, l]));
  const max = HERO_MAX[m.th] || HERO_MAX[19];
  let have = 0, cap = 0;
  const list = HEROES.map(([n, k, id]) => { const l = lv[n] || 0, mx = max ? max[k] || 0 : 0; if (mx) { have += Math.min(l, mx); cap += mx; } return { n, k, id, l, mx }; });
  return { list, pct: cap && (m.heroes || []).length ? have / cap : null };
}

// War record for one member over a time window.
function warRecord(W, tag, since) {
  const r = { wars: 0, used: 0, allowed: 0, missed: 0, hits: 0, stars: 0, three: 0, eqHits: 0, eqThree: 0, pct: 0, cwl: 0, ns: 0, last: null };
  if (!W) return r;
  for (const x of W.list) {
    const w = x.w; if ((w.end || w.prep) < since) continue;
    const m = x.mem.find((y) => y.tag === tag); if (!m) continue;
    const ended = w.state === "warEnded";
    r.wars++; r.used += m.used; r.allowed += ended ? m.allowed : m.used; if (ended) r.missed += Math.max(0, m.allowed - m.used);
    if (w.kind === "cwl") r.cwl++;
    if (!r.last || w.prep > r.last.w.prep) r.last = { w, m };
    for (const h of x.hits) if (h.tag === tag) {
      r.hits++; r.stars += h.stars; r.pct += h.pct; r.ns += h.ns || 0; if (h.stars === 3) r.three++;
      if (!h.dth || !h.th || h.dth >= h.th) { r.eqHits++; if (h.stars === 3) r.eqThree++; }
    }
  }
  return r;
}

// Raid weekends (counted across the family: an account can raid in any of our clans).
function raidWeekends(R) {
  const wk = {};
  if (!R || R.err) return [];
  for (const x of R.list) {
    const k = x.r.start, o = wk[k] || (wk[k] = { start: k, end: x.r.end, live: false, by: {}, loot: 0, attacks: 0 });
    if (x.r.state === "ongoing") o.live = true;
    o.loot += x.r.loot || 0; o.attacks += x.r.attacks || 0;
    for (const r of x.mem) { const p = o.by[r.tag]; if (!p || r.attacks > p.attacks) o.by[r.tag] = { ...r, clan: x.r.clan }; }
  }
  return Object.values(wk).sort((a, b) => b.start - a.start);
}

let MODEL = null, MODEL_VER = -1;
function model() {
  if (MODEL && MODEL_VER === ver) return MODEL;
  const now = Date.now(), R = S.rules || {}, W = wars(), RD = raids(), away = awayPeriods();
  const wReady = W && !W.err ? W : null, weeks = raidWeekends(RD && !RD.err ? RD : null);
  const ended = weeks.filter((w) => !w.live && w.end <= now);
  const g = gamesWindow(now);
  const gBy = {}; for (const r of S.games) (gBy[r.season] = gBy[r.season] || {})[r.tag] = r;
  const strikeSince = now - (R.strikeDays || 60) * DAY;
  const notesBy = {}; for (const n of S.notes) (notesBy[n.tag] = notesBy[n.tag] || []).push(n);
  const donPrev = Object.fromEntries((S.donPrev || []).map((d) => [d.tag, d]));
  const P = {};
  for (const m of S.members) {
    const p = { m, tag: m.tag };
    p.idle = idleDays(m); p.tenure = tenureDays(m); p.seen = m.last_active;
    p.hero = heroInfo(m);
    p.war = warRecord(wReady, m.tag, now - 30 * DAY);
    p.warMiss = wReady ? warRecord(wReady, m.tag, now - (R.missDays || 14) * DAY).missed : 0;
    // Raids: the last finished weekend they were around for, plus how many of the last 4 they skipped.
    p.raids = ended.slice(0, 4).map((w) => ({ start: w.start, here: presentAt(m, away, w.start + 6 * HOUR), r: w.by[m.tag] || null }));
    const lastR = p.raids.find((x) => x.here);
    p.raidLast = lastR ? { start: lastR.start, att: lastR.r ? lastR.r.attacks : 0, lim: lastR.r ? lastR.r.lim : 6, loot: lastR.r ? lastR.r.looted : 0 } : null;
    p.raidSkipped = p.raids.filter((x) => x.here && !x.r).length;
    p.raidLoot4 = p.raids.reduce((s, x) => s + (x.r ? x.r.looted : 0), 0);
    const liveW = weeks.find((w) => w.live);
    p.raidNow = liveW ? (liveW.by[m.tag] || { attacks: 0, lim: 6, looted: 0 }) : null;
    // Clan games: this month's (live or just finished) and the one before.
    const cur = gBy[g.cur.season] && gBy[g.cur.season][m.tag], prv = gBy[g.prev.season] && gBy[g.prev.season][m.tag];
    p.gamesCur = cur ? cur.pts : null; p.gamesPrev = prv ? prv.pts : null;
    const lastSeason = g.done ? g.cur : g.prev;
    p.gamesLast = (gBy[lastSeason.season] || {})[m.tag] || null;
    p.gamesLastHere = presentAt(m, away, lastSeason.start + 12 * HOUR) && (m.first_seen || 0) < lastSeason.start;
    p.don = m.don || 0; p.rcv = m.rcv || 0; p.ratio = p.rcv ? p.don / p.rcv : p.don ? Infinity : null;
    p.donPrev = donPrev[m.tag] || null;
    p.rk = rankedStatus(m);
    p.notes = notesBy[m.tag] || [];
    p.strikes = p.notes.filter((n) => n.kind === "strike" && n.at >= strikeSince).length;
    // Flags: things a leader should look at, by the clan rules in Settings.
    const f = [];
    if (m.clan) {
      if (p.idle >= (R.idle || 7)) f.push({ k: "idle", sev: 3 + Math.min(4, p.idle / 7), icon: "clock", t: `Idle ${Math.floor(p.idle)}d`, cls: "bad" });
      if (p.warMiss >= (R.missMin || 1)) f.push({ k: "miss", sev: 2 + p.warMiss, icon: "missed", t: `Missed ${p.warMiss} hit${p.warMiss > 1 ? "s" : ""}`, cls: "bad" });
      if (p.raidLast && p.raidLast.att < (R.raidMin || 6)) f.push({ k: "raid", sev: p.raidLast.att ? 1 : 2, icon: "raidatk", t: `Raid ${p.raidLast.att}/${p.raidLast.lim || 6}`, cls: p.raidLast.att ? "warn" : "bad" });
      const gl = p.gamesLast;
      if (p.gamesLastHere && (!g.live) && now - (g.done ? g.cur.end : g.prev.end) < 20 * DAY && (!gl || gl.pts < (R.gamesMin || 1000)))
        f.push({ k: "games", sev: gl && gl.pts ? 1 : 2, icon: "games", t: `Games ${short(gl ? gl.pts : 0)}`, cls: gl && gl.pts ? "warn" : "bad" });
      if (R.donRatio > 0 && p.rcv >= (R.donMinRcv || 500) && p.ratio < R.donRatio) f.push({ k: "don", sev: 1, icon: "clan_castle", t: `Ratio ${fx(p.ratio, 2)}`, cls: "warn" });
      if (R.ranked && p.rk && (p.rk.level === "danger" || p.rk.level === "warn")) f.push({ k: "ranked", sev: p.rk.level === "danger" ? 3 : 1, img: tierImg(m.tier, 16), t: p.rk.label, cls: p.rk.level === "danger" ? "bad" : "warn" });
      if (p.strikes) f.push({ k: "strike", sev: 2 * p.strikes, icon: "warning", t: `${p.strikes} strike${p.strikes > 1 ? "s" : ""}`, cls: "bad" });
    }
    p.flags = f; p.sev = f.reduce((s, x) => s + x.sev, 0); p.bad = f.some((x) => x.cls === "bad");
    p.isNew = m.clan && m.joined && p.tenure != null && p.tenure < (R.newDays || 14);
    p.promote = m.clan && m.role === "member" && !f.length && (p.tenure || 0) >= (R.promoteDays || 30) && p.idle < 3
      && p.don >= (R.promoteDon || 500) && ((m.first_seen && now - m.first_seen < 30 * DAY) || m.days30 >= (R.promoteActive || 18));
    P[m.tag] = p;
  }
  MODEL = { P, weeks, ended, g, wReady, now }; MODEL_VER = ver;
  return MODEL;
}
const current = () => S.members.filter((m) => m.clan && inFilter(m.clan));
