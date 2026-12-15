// Clan HQ: monitoring and reporting for the Avengers clans. Data comes from this site's /api (see lib/collect.js).
const HOST = window.CLASH_HOST;
const $ = (s) => document.getElementById(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR, WEEK = 7 * DAY;
const GI = (n, cls = "") => `<img class="gi ${cls}" src="assets/ui/${n}.webp" alt="" aria-hidden="true">`;
const SK = (w, h, r) => `<span class="sk" style="width:${w};height:${h}px${r ? `;border-radius:${r}px` : ""}"></span>`;
const TH_ICONS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
const thImg = (th, sz = 30) => !th ? "" : TH_ICONS.includes(+th) ? `<img class="thimg" src="assets/th/th${th}.png" width="${sz}" height="${sz}" alt="TH${th}" title="Town Hall ${th}">` : `<span class="thtxt">TH${th}</span>`;
const HERO_IMG = { "Barbarian King": 28000000, "Archer Queen": 28000001, "Grand Warden": 28000002, "Royal Champion": 28000004, "Minion Prince": 28000006, "Dragon Duke": 28000007 };
const badgeImg = (url, sz = 36) => url ? `<img class="cbadge" src="${esc(url)}" width="${sz}" height="${sz}" alt="">` : `<span class="cbadge none" style="width:${sz}px;height:${sz}px"></span>`;
const starsHTML = (n, of = 3) => `<span class="wstars">${"★".repeat(n)}<i>${"★".repeat(Math.max(0, of - n))}</i></span>`;
const num = (n) => (n == null ? "–" : Number(n).toLocaleString());
const short = (n) => n == null ? "–" : n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 1 : 2).replace(/\.?0+$/, "") + "M" : n >= 1e4 ? Math.round(n / 1e3) + "K" : Number(n).toLocaleString();
const pctF = (x) => (x == null || isNaN(x) ? "–" : `${Math.round(x * 100)}%`);
const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" });
const dateFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
const timeFmt = new Intl.DateTimeFormat(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
const monthFmt = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
const monthShort = new Intl.DateTimeFormat(undefined, { month: "short" });
function dur(ms) {
  const s = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}
function ago(t) {
  if (!t) return "–";
  const m = (Date.now() - t) / MIN;
  if (m < 60) return m < 2 ? "now" : `${Math.floor(m)}m`;
  if (m < 1440) return `${Math.floor(m / 60)}h`;
  return `${Math.floor(m / 1440)}d`;
}
function toast(msg) {
  const el = document.createElement("div"); el.className = "toast"; el.textContent = msg;
  document.body.appendChild(el); setTimeout(() => el.remove(), 3200);
}
const ROLE = { leader: "Leader", coLeader: "Co-leader", admin: "Elder", member: "Member" };
const ROLE_RANK = { leader: 0, coLeader: 1, admin: 2, member: 3 };

// ---------- Clan colours: Avengers purple, Mini Avengers blue, Avengers 2 yellow, Camp Avengers red ----------
const CLAN_THEME = { "#2PC2292CP": "#7c4dff", "#2J8VVVV9Y": "#2f80ed", "#2CC9LUJU9": "#e5484d" };
const FALLBACK = ["#14b8a6", "#f97316", "#ec4899", "#84cc16"];
function clanColor(tag) {
  if (CLAN_THEME[tag]) return CLAN_THEME[tag];
  const c = S.clans.find((x) => x.tag === tag), n = String((c && c.name) || "").toLowerCase().replace(/™/g, "").trim();
  if (/^camp avengers/.test(n)) return "#e5484d"; if (/^mini avengers/.test(n)) return "#2f80ed";
  if (/^avengers\s*2/.test(n)) return "#e0a800"; if (/^avengers/.test(n)) return "#7c4dff";
  return FALLBACK[Math.max(0, S.clans.findIndex((x) => x.tag === tag)) % FALLBACK.length];
}
const clanVar = (tag) => tag ? ` style="--clan:${clanColor(tag)}"` : "";
const clanName = (tag) => { const c = S.clans.find((x) => x.tag === tag); return c ? c.name : ""; };
const clanShort = (tag) => clanName(tag).replace(/™/g, "").replace(/^Mini Avengers/i, "Mini").replace(/^Camp Avengers/i, "Camp").replace(/^Avengers\s*2/i, "A2").trim();

// ---------- State ----------
const PREFS_KEY = "clan-hq-prefs";
let prefs = { mode: "members", clan: "all", range: 30, sort: "seen", skin: "", noBg: false, warSort: "stars", raidSort: "looted" };
try { prefs = { ...prefs, ...JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") }; } catch {}
const savePrefs = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch {} };
const S = { me: null, loaded: false, err: null, clans: [], members: [], events: [], cronAt: null, now: Date.now(), hasKey: true };
const cache = {};    // "wars:<since>" / "raids:<since>" -> data
const loading = new Set();
let sheet = null;    // { kind: "member"|"war"|"menu", ... }
let search = "", moveAll = false, refreshing = false;

async function loadState() {
  try {
    const d = await HOST.api("state");
    Object.assign(S, { loaded: true, err: null, clans: d.clans, members: d.members, events: d.events, cronAt: d.cronAt, now: d.now, hasKey: d.hasKey });
  } catch (e) { S.err = e.message; S.loaded = true; }
  render();
}
const dayStart = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
function need(kind, since) {
  const k = `${kind}:${since}`;
  if (cache[k]) return cache[k];
  if (!S.me) return null;
  if (!loading.has(k)) {
    loading.add(k);
    HOST.api(`${kind}?since=${since}`).then((d) => { cache[k] = { ...prep(kind, d), at: Date.now() }; }, (e) => { cache[k] = { err: e.message, at: Date.now() - 4 * MIN }; })
      .finally(() => { loading.delete(k); render(); });
  }
  return null;
}
function prep(kind, d) {
  if (kind === "wars") {
    const by = {};
    for (const w of d.wars) by[w.id] = { w, mem: [], hits: [] };
    for (const [id, tag, name, th, pos, used, allowed] of d.members) if (by[id]) by[id].mem.push({ tag, name, th, pos, used, allowed });
    for (const [id, tag, ord, dth, dpos, stars, pct, fresh, ns] of d.hits) if (by[id]) by[id].hits.push({ tag, ord, dth, dpos, stars, pct, fresh, ns });
    return { list: d.wars.map((w) => by[w.id]), by };
  }
  const by = {};
  for (const r of d.raids) by[`${r.clan}|${r.start}`] = { r, mem: [] };
  for (const [clan, start, tag, name, attacks, lim, looted] of d.members) { const x = by[`${clan}|${start}`]; if (x) x.mem.push({ tag, name, attacks, lim, looted }); }
  return { list: d.raids.map((r) => by[`${r.clan}|${r.start}`]), by };
}
const rangeSince = () => dayStart(Date.now() - (prefs.range || 30) * DAY);

// ---------- Shared bits ----------
const memberByTag = () => Object.fromEntries(S.members.map((m) => [m.tag, m]));
const inFilter = (clan) => prefs.clan === "all" || clan === prefs.clan;
const activeClans = () => S.clans.filter((c) => c.active && inFilter(c.tag));
const current = () => S.members.filter((m) => m.clan && inFilter(m.clan));
const seenAt = (m) => m.last_active || null;
const idleDays = (m) => (Date.now() - (m.last_active || m.first_seen || Date.now())) / DAY;
function seenPill(m) {
  const t = m.last_active, d = idleDays(m);
  const cls = d >= 7 ? "bad" : d >= 3 ? "warn" : d < 1 && t ? "ok" : "";
  return `<span class="seen ${cls}" title="${t ? timeFmt.format(t) : ""}">${GI("clock")}${t ? ago(t) : d >= 1 ? `${Math.floor(d)}d+` : "–"}</span>`;
}
// Away periods from leave/comeback events, so raids and reports don't count time spent outside the family.
function awayPeriods() {
  const by = {};
  for (const e of [...S.events].sort((a, b) => a.at - b.at)) {
    if (e.kind === "leave") (by[e.tag] = by[e.tag] || []).push([e.at, Infinity]);
    else if (e.kind === "join" && by[e.tag] && by[e.tag].length) { const last = by[e.tag][by[e.tag].length - 1]; if (last[1] === Infinity) last[1] = e.at; }
  }
  return by;
}
const awayAt = (away, tag, t) => (away[tag] || []).some(([a, b]) => t >= a && t <= b);
const awayMs = (e) => { const m = /^back:(\d+)/.exec(e.info || ""); return m ? +m[1] : null; };
function tenure(m) {
  const since = m.joined || m.first_seen; if (!since) return "–";
  const d = Math.floor((Date.now() - since) / DAY);
  return d < 31 ? `${d}d` : d < 365 ? `${Math.floor(d / 30.4)}mo` : `${(d / 365).toFixed(1).replace(/\.0$/, "")}y`;
}
const RANGES = [[7, "7d"], [30, "30d"], [90, "90d"]];
const rangeSeg = () => `<div class="seg small" role="group">${RANGES.map(([d, l]) => `<button data-range="${d}" aria-pressed="${prefs.range === d}">${l}</button>`).join("")}</div>`;

const MODES = [["members", "Members"], ["war", "War"], ["raids", "Raids"], ["reports", "Reports"]];
const LOGO = `/*@@LOGO@@*/`;
const REFRESH_ICON = `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 8A5.5 5.5 0 1 1 11.9 4"/><path d="M13.5 2.5V5.5H10.5"/></svg>`;
function appBar() {
  return `<header class="appbar"><a class="brandwrap" href="#" aria-label="Clan HQ"><span class="ab-logo">${LOGO}</span><span class="brand">Clan HQ</span></a>
    <div class="modetabs"><div class="seg" role="tablist" aria-label="View">${MODES.map(([k, l]) => `<button role="tab" data-mode="${k}" aria-selected="${prefs.mode === k}" aria-pressed="${prefs.mode === k}">${l}</button>`).join("")}</div></div>
    <span class="ab-act"><button class="iconbtn viewtgl${refreshing ? " spin" : ""}" data-refresh aria-label="Refresh" title="${S.cronAt ? "Updated " + timeFmt.format(S.cronAt) : "Refresh"}">${REFRESH_ICON}<span>${S.cronAt ? ago(S.cronAt) : ""}</span></button>
    <button class="ab-me" data-menu aria-label="Settings" title="Settings">${esc(((S.me && S.me.username) || "?").charAt(0).toUpperCase())}</button></span></header>`;
}
function clanFilter() {
  const cl = S.clans.filter((c) => c.active);
  if (cl.length < 2) return "";
  const n = (tag) => S.members.filter((m) => m.clan && (tag === "all" || m.clan === tag)).length;
  return `<nav class="cfilter" aria-label="Clan">
    <button class="cf" data-clan="all" aria-pressed="${prefs.clan === "all"}"><span class="cf-n">All</span><b>${n("all")}</b></button>
    ${cl.map((c) => `<button class="cf" data-clan="${esc(c.tag)}" aria-pressed="${prefs.clan === c.tag}"${clanVar(c.tag)}>${badgeImg(c.badge || (c.info && c.info.badge), 22)}<span class="cf-n">${esc(clanShort(c.tag))}</span><b>${n(c.tag)}</b></button>`).join("")}
  </nav>`;
}
const clanDot = (tag) => tag ? `<i class="cdot"${clanVar(tag)} title="${esc(clanName(tag))}"></i>` : `<i class="cdot gone"></i>`;

// ---------- War maths ----------
function warStats(W, keep) {
  const P = {};
  const get = (m, w) => P[m.tag] || (P[m.tag] = { tag: m.tag, name: m.name, th: m.th, wars: 0, used: 0, allowed: 0, missed: 0, stars: 0, three: 0, hits: 0, pct: 0, ns: 0, cwl: 0, last: 0, clan: w.clan });
  for (const x of W) {
    if (keep && !keep(x.w)) continue;
    const ended = x.w.state === "warEnded";
    for (const m of x.mem) {
      const p = get(m, x.w); p.wars++; p.used += m.used; if (ended) { p.allowed += m.allowed; p.missed += Math.max(0, m.allowed - m.used); } else p.allowed += m.used;
      if (x.w.kind === "cwl") p.cwl++;
      if (x.w.prep > p.last) { p.last = x.w.prep; p.name = m.name; p.th = m.th || p.th; p.clan = x.w.clan; }
    }
    for (const h of x.hits) { const p = P[h.tag]; if (!p) continue; p.hits++; p.stars += h.stars; p.ns += h.ns || 0; p.pct += h.pct; if (h.stars === 3) p.three++; }
  }
  return Object.values(P);
}
const warLabel = (w) => w.kind === "cwl" ? `CWL R${w.round || "?"}` : "War";
const resultTag = (w) => w.state !== "warEnded" ? `<span class="wres live">${w.state === "preparation" ? "Prep" : "Live"}</span>`
  : `<span class="wres ${w.result}">${w.result === "win" ? "W" : w.result === "lose" ? "L" : "D"}</span>`;

// ---------- Members ----------
function renderMembers() {
  const now = Date.now(), M = current(), mb = memberByTag();
  const W = need("wars", rangeSince());
  const ws = W && !W.err ? Object.fromEntries(warStats(W.list, (w) => inFilter(w.clan)).map((p) => [p.tag, p])) : null;
  const ev = S.events.filter((e) => (e.kind === "join" || e.kind === "leave" || e.kind === "move") && inFilter(e.clan));
  const wk = ev.filter((e) => e.at > now - WEEK);
  const joined = wk.filter((e) => e.kind === "join" && awayMs(e) == null).length, left = wk.filter((e) => e.kind === "leave" && !(mb[e.tag] && mb[e.tag].clan)).length;
  const inactive = M.filter((m) => idleDays(m) >= 7).length;
  const stats = `<section class="kpis">
    <div class="kpi"><span>${GI("shield")}Members</span><b>${M.length}</b></div>
    <div class="kpi"><span>${GI("up")}Joined 7d</span><b class="${joined ? "good" : ""}">${joined}</b></div>
    <div class="kpi"><span>${GI("down")}Left 7d</span><b class="${left ? "bad" : ""}">${left}</b></div>
    <div class="kpi"><span>${GI("clock")}Inactive 7d+</span><b class="${inactive ? "warn" : ""}">${inactive}</b></div></section>`;
  // A comeback swallows the leave before it: one "Away 2d" line instead of Left + Rejoined.
  const merged = [], hide = new Set();
  for (const e of ev) { // newest first
    if (hide.has(e)) continue;
    if (e.kind === "join" && awayMs(e) != null) { const lv = ev.find((x) => x.kind === "leave" && x.tag === e.tag && x.at < e.at && !hide.has(x)); if (lv) hide.add(lv); }
    merged.push(e);
  }
  const shown = moveAll ? merged : merged.filter((e) => e.at > now - 14 * DAY).slice(0, 8);
  const evRow = (e) => {
    const m = mb[e.tag], kind = e.kind === "move" ? `<span class="evk move">${esc(clanShort(e.info))} → ${esc(clanShort(e.clan))}</span>` : e.kind === "join" ? (awayMs(e) != null ? `<span class="evk away">Away ${dur(awayMs(e)).split(" ")[0]}</span>` : `<span class="evk join">Joined</span>`) : `<span class="evk leave">Left</span>`;
    return `<button class="ev" data-member="${esc(e.tag)}">${clanDot(e.clan)}${thImg(m && m.th, 24)}<span class="ev-n">${esc(e.name)}</span>${kind}<span class="ev-t">${dateFmt.format(e.at)}</span></button>`;
  };
  const movement = `<section class="panel mv"><div class="ph"><h2>${GI("flag")}Movement</h2>${merged.length > shown.length || moveAll ? `<button class="link" data-moveall>${moveAll ? "Less" : `All ${merged.length}`}</button>` : ""}</div>
    ${shown.length ? `<div class="evs">${shown.map(evRow).join("")}</div>` : `<div class="empty">–</div>`}</section>`;
  const sorts = [["seen", "Seen"], ["th", "TH"], ["don", "Donated"], ["war", "War"], ["role", "Role"], ["tenure", "Tenure"]];
  const key = {
    seen: (m) => -(m.last_active || 0), th: (m) => -(m.th || 0) * 1e6 - (m.exp || 0), don: (m) => -(m.don || 0),
    war: (m) => { const p = ws && ws[m.tag]; return p ? -(p.stars * 1000 + p.three) : 1; }, role: (m) => ROLE_RANK[m.role] ?? 9, tenure: (m) => m.joined || m.first_seen || Infinity,
  }[prefs.sort] || ((m) => 0);
  const q = search.trim().toLowerCase();
  const list = M.filter((m) => !q || m.name.toLowerCase().includes(q) || m.tag.toLowerCase().includes(q))
    .sort((a, b) => key(a) - key(b) || (b.th || 0) - (a.th || 0) || a.name.localeCompare(b.name));
  const row = (m) => {
    const p = ws && ws[m.tag], miss = p && p.missed;
    return `<button class="mrow" data-member="${esc(m.tag)}"${clanVar(m.clan)}>
      ${thImg(m.th, 34)}
      <span class="mr-i"><b>${esc(m.name)}</b><small>${ROLE[m.role] || ""}${prefs.clan === "all" ? ` · ${esc(clanShort(m.clan))}` : ""} · ${tenure(m)}</small></span>
      <span class="mr-d" title="Donated / received"><b>${GI("up")}${num(m.don)}</b><small>${num(m.rcv)} rcv</small></span>
      <span class="mr-w" title="War stars · 3★ rate">${p ? `<b>${GI("warstar")}${p.stars}</b><small>${p.hits ? pctF(p.three / p.hits) : "–"}${miss ? `<em> · ${miss} missed</em>` : ""}</small>` : ws ? `<span class="dim">–</span>` : SK("40px", 12)}</span>
      ${seenPill(m)}</button>`;
  };
  const body = !S.loaded ? Array.from({ length: 8 }, () => `<div class="mrow sk-r">${SK("34px", 34, 17)}<span class="sk-col">${SK("50%", 14)}${SK("30%", 10)}</span>${SK("60px", 14)}</div>`).join("")
    : list.length ? list.map(row).join("") : `<div class="empty">${S.clans.length ? (S.cronAt ? "–" : "Waiting for the first data collection…") : "–"}</div>`;
  return `${stats}${movement}
    <section class="panel ml"><div class="ph"><h2>${GI("shield")}Roster</h2><div class="seg small" role="group">${sorts.map(([k, l]) => `<button data-sort="${k}" aria-pressed="${prefs.sort === k}">${l}</button>`).join("")}</div></div>
      <input type="search" id="msearch" class="msearch" placeholder="Search" value="${esc(search)}" autocomplete="off">
      <div class="mlist" id="mlist">${body}</div></section>`;
}

// ---------- War ----------
function liveWarCard(c) {
  const d = c.info || {}, w = d.war, mb = memberByTag();
  const head = `<div class="cc-h">${badgeImg(d.badge || c.badge, 40)}<div class="cc-i"><b class="cc-n">${esc(d.name || c.name)}</b><span>${d.warLeague ? esc(d.warLeague.replace(" League", "")) : ""}${d.warWins != null ? ` · ${d.warWins}W` : ""}${d.warStreak ? ` · ${d.warStreak} streak` : ""}</span></div>
    ${w ? `<span class="wstate ${w.state}">${w.state === "inWar" ? `<i class="live"></i>` : ""}${w.state === "preparation" ? "Prep" : w.state === "inWar" ? "Battle" : "Ended"}${w.kind === "cwl" ? ` · R${w.round}` : ""}</span>` : `<span class="wstate none">${d.warError === "private" ? "Private log" : "No war"}</span>`}</div>`;
  if (!w || !w.clan) return `<article class="cc themed idle"${clanVar(c.tag)}>${head}<div class="cc-war empty">${d.warError === "private" ? "War log is private" : "Not in war"}</div></article>`;
  const prep = w.state === "preparation", live = w.state === "inWar", lead = (w.clan.stars - w.opp.stars) || (w.clan.pct - w.opp.pct);
  const todo = live ? w.clan.members.map((m) => ({ m, left: w.per - m.hits.length })).filter((x) => x.left > 0).sort((a, b) => a.m.pos - b.m.pos) : [];
  return `<article class="cc themed ${w.state}"${clanVar(c.tag)}>${head}
    <div class="cc-war"><div class="cc-vs"><span class="side">${badgeImg(w.clan.badge, 34)}</span>
      <span class="score ${prep ? "" : lead > 0 ? "win" : lead < 0 ? "lose" : ""}"><b>${w.clan.stars}</b><span>★</span><b>${w.opp.stars}</b></span><span class="side">${badgeImg(w.opp.badge, 34)}</span></div>
      <div class="cc-opp">vs <b>${esc(w.opp.name)}</b></div>
      <div class="cc-meta">${w.size}v${w.size}${prep ? "" : ` · ${w.clan.pct.toFixed(1)}% – ${w.opp.pct.toFixed(1)}% · ${w.clan.attacks}/${w.size * w.per}`}</div>
      <div class="cc-time">${prep ? "Battle in" : live ? "Ends in" : "Ended"} <b class="mono">${prep ? dur(w.start - Date.now()) : live ? dur(w.end - Date.now()) : dateFmt.format(w.end)}</b></div></div>
    ${live ? `<div class="todo"><div class="todo-h">${GI("sword")}<b>${todo.reduce((s, x) => s + x.left, 0)}</b> attacks left</div>${todo.length ? `<div class="chips">${todo.map((x) => `<button class="chip due" data-member="${esc(x.m.tag)}">${esc(x.m.name)}${w.per > 1 ? `<b>${x.left}</b>` : ""}</button>`).join("")}</div>` : `<div class="allgood">All attacks used</div>`}</div>` : ""}
    ${prep ? `<div class="todo"><div class="todo-h">${GI("shield")}<b>${w.clan.members.length}</b> in lineup</div><div class="chips">${w.clan.members.sort((a, b) => a.pos - b.pos).map((m) => `<button class="chip" data-member="${esc(m.tag)}">${esc(m.name)}</button>`).join("")}</div></div>` : ""}
    ${w.next ? `<div class="cc-next">Next: vs <b>${esc(w.next.opp.name)}</b> · ${dur(w.next.start - Date.now())}</div>` : ""}
  </article>`;
}
function renderWar() {
  const cl = activeClans();
  const W = need("wars", rangeSince());
  const live = `<section class="cc-grid">${cl.map(liveWarCard).join("") || ""}</section>`;
  if (!W) return live + `<section class="panel">${SK("40%", 18)}<div class="sk-col" style="margin-top:12px">${SK("100%", 14)}${SK("100%", 14)}${SK("80%", 14)}</div></section>`;
  if (W.err) return live + `<section class="panel"><div class="empty">${esc(W.err)}</div></section>`;
  const wars = W.list.filter((x) => inFilter(x.w.clan));
  const P = warStats(wars).filter((p) => p.wars);
  const sortKey = { stars: (p) => -p.stars, rate: (p) => -(p.hits ? p.three / p.hits : -1), missed: (p) => -p.missed, avg: (p) => -(p.hits ? p.stars / p.hits : -1), name: (p) => p.name.toLowerCase() }[prefs.warSort] || ((p) => -p.stars);
  P.sort((a, b) => { const x = sortKey(a), y = sortKey(b); return x < y ? -1 : x > y ? 1 : b.stars - a.stars; });
  const ended = wars.filter((x) => x.w.state === "warEnded");
  const rec = { win: 0, lose: 0, draw: 0 }; ended.forEach((x) => rec[x.w.result] = (rec[x.w.result] || 0) + 1);
  const hits = P.reduce((s, p) => s + p.hits, 0), three = P.reduce((s, p) => s + p.three, 0), missed = P.reduce((s, p) => s + p.missed, 0);
  const th = (k, l) => `<th><button class="thsort${prefs.warSort === k ? " on" : ""}" data-warsort="${k}">${l}</button></th>`;
  const table = P.length ? `<div class="tscroll"><table class="tbl"><thead><tr>${th("name", "Player")}<th class="nm">Wars</th><th>Hits</th>${th("missed", "Missed")}${th("stars", "★")}${th("avg", "Avg").replace("<th>", '<th class="nm">')}${th("rate", "3★")}</tr></thead><tbody>
    ${P.map((p) => `<tr data-member="${esc(p.tag)}"><td class="pn">${clanDot(p.clan)}${thImg(p.th, 22)}<span>${esc(p.name)}</span></td><td class="nm">${p.wars}</td><td>${p.used}/${p.allowed}</td>
      <td class="${p.missed ? "bad" : "dim"}">${p.missed || "–"}</td><td><b>${p.stars}</b></td><td class="nm">${p.hits ? (p.stars / p.hits).toFixed(2) : "–"}</td><td>${p.hits ? pctF(p.three / p.hits) : "–"}</td></tr>`).join("")}</tbody></table></div>` : `<div class="empty">–</div>`;
  const hist = wars.length ? wars.map((x) => { const w = x.w, miss = w.state === "warEnded" ? x.mem.reduce((s, m) => s + Math.max(0, m.allowed - m.used), 0) : 0;
    return `<button class="wrow" data-war="${esc(w.id)}"${clanVar(w.clan)}>${resultTag(w)}<span class="wr-i"><b>vs ${esc(w.opp_name)}</b><small>${prefs.clan === "all" ? esc(clanShort(w.clan)) + " · " : ""}${warLabel(w)} · ${w.size}v${w.size} · ${dateFmt.format(w.end || w.prep)}</small></span>
      <span class="wr-s"><b>${w.stars}</b><span>★</span><b>${w.opp_stars}</b></span><span class="wr-m">${miss ? `<em>${miss} missed</em>` : ""}<small>${(+w.pct || 0).toFixed(0)}%</small></span></button>`; }).join("") : `<div class="empty">–</div>`;
  return `${live}
    <section class="kpis">
      <div class="kpi"><span>${GI("war")}Record</span><b>${rec.win}<small>W</small> ${rec.lose}<small>L</small>${rec.draw ? ` ${rec.draw}<small>D</small>` : ""}</b></div>
      <div class="kpi"><span>${GI("warstar")}3★ rate</span><b>${hits ? pctF(three / hits) : "–"}</b></div>
      <div class="kpi"><span>${GI("sword")}Hits</span><b>${hits}</b></div>
      <div class="kpi"><span>${GI("flag")}Missed</span><b class="${missed ? "bad" : ""}">${missed}</b></div></section>
    <section class="panel"><div class="ph"><h2>${GI("warstar")}Performance</h2>${rangeSeg()}</div>${table}</section>
    <section class="panel"><div class="ph"><h2>${GI("war")}Wars</h2></div><div class="wlist">${hist}</div></section>`;
}
function warSheet(id) {
  let x = null; for (const k of Object.keys(cache)) if (k.startsWith("wars:") && cache[k].by && cache[k].by[id]) { x = cache[k].by[id]; break; }
  if (!x) return `<div class="empty">–</div>`;
  const w = x.w, hitsBy = {};
  for (const h of x.hits) (hitsBy[h.tag] = hitsBy[h.tag] || []).push(h);
  const rows = [...x.mem].sort((a, b) => a.pos - b.pos).map((m) => {
    const hs = (hitsBy[m.tag] || []).sort((a, b) => a.ord - b.ord), miss = w.state === "warEnded" ? m.allowed - m.used : 0;
    return `<button class="wm" data-member="${esc(m.tag)}"><span class="wm-p">${m.pos}</span>${thImg(m.th, 26)}<span class="wm-n">${esc(m.name)}</span>
      <span class="wm-h">${hs.map((h) => `<span class="hit${h.fresh ? "" : " cleanup"}">${starsHTML(h.stars)}<small>${Math.round(h.pct)}% · #${h.dpos || "?"}${h.dth ? ` TH${h.dth}` : ""}</small></span>`).join("")}
      ${miss > 0 ? `<span class="hit miss">${miss > 1 ? `${miss}× ` : ""}Missed</span>` : ""}${w.state === "inWar" && m.allowed - m.used > 0 ? `<span class="hit todo">${m.allowed - m.used} left</span>` : ""}</span></button>`;
  }).join("");
  return `<div class="ws-top"${clanVar(w.clan)}>${badgeImg(w.badge, 44)}<span class="score ${w.result === "win" ? "win" : w.result === "lose" ? "lose" : ""}"><b>${w.stars}</b><span>★</span><b>${w.opp_stars}</b></span>${badgeImg(w.opp_badge, 44)}</div>
    <div class="ws-meta">${esc(clanName(w.clan))} vs <b>${esc(w.opp_name)}</b><br>${warLabel(w)} · ${w.size}v${w.size} · ${(+w.pct).toFixed(1)}% – ${(+w.opp_pct).toFixed(1)}% · ${dayFmt.format(w.end || w.prep)}</div>
    <div class="wms">${rows}</div>`;
}

// ---------- Raids ----------
const RAID_LIMIT = 6;
function renderRaids() {
  const R = need("raids", rangeSince()), mb = memberByTag();
  if (!R) return `<section class="panel">${SK("40%", 18)}<div class="sk-col" style="margin-top:12px">${SK("100%", 14)}${SK("100%", 14)}</div></section>`;
  if (R.err) return `<section class="panel"><div class="empty">${esc(R.err)}</div></section>`;
  // Accounts can raid in any of our clans (e.g. everyone raids in Avengers), so a weekend counts across the family.
  const weekends = {};
  for (const x of R.list) (weekends[x.r.start] = weekends[x.r.start] || []).push(x);
  const starts = Object.keys(weekends).map(Number).sort((a, b) => b - a);
  const latest = starts[0], cur = latest ? weekends[latest] : [];
  const raidersAt = (st) => { const m = {}; for (const x of weekends[st] || []) for (const r of x.mem) { const o = m[r.tag]; if (!o || r.attacks > o.attacks) m[r.tag] = { ...r, clan: x.r.clan }; } return m; };
  let curPanel = "";
  if (latest) {
    const ongoing = cur.some((x) => x.r.state === "ongoing"), by = raidersAt(latest);
    const people = current().map((m) => ({ m, r: by[m.tag] })).sort((a, b) => ((a.r ? a.r.lim - a.r.attacks : RAID_LIMIT) - (b.r ? b.r.lim - b.r.attacks : RAID_LIMIT)) * -1 || a.m.name.localeCompare(b.m.name));
    const notYet = people.filter((p) => !p.r), partial = people.filter((p) => p.r && p.r.attacks < p.r.lim);
    const loot = cur.filter((x) => inFilter(x.r.clan)).reduce((s, x) => s + (x.r.loot || 0), 0);
    const end = Math.max(...cur.map((x) => x.r.end || 0));
    curPanel = `<section class="panel cl-raid"><div class="cr-h"><h2>${GI("raid")}Raid Weekend</h2><span class="cr-t">${ongoing ? `Ends in <b class="mono">${dur(end - Date.now())}</b>` : dateFmt.format(latest)}</span></div>
      <section class="kpis in">
        <div class="kpi"><span>${GI("capgold")}Loot</span><b>${short(loot)}</b></div>
        <div class="kpi"><span>${GI("sword")}Raided</span><b>${people.length - notYet.length}<small>/${people.length}</small></b></div>
        <div class="kpi"><span>${GI("clock")}${ongoing ? "Not yet" : "Skipped"}</span><b class="${notYet.length ? "warn" : ""}">${notYet.length}</b></div></section>
      ${partial.length ? `<div class="todo-h sm">${ongoing ? "Attacks left" : "Unused attacks"}</div><div class="chips">${partial.map((p) => `<button class="chip due" data-member="${esc(p.m.tag)}"${clanVar(p.m.clan)}>${esc(p.m.name)}<b>${p.r.lim - p.r.attacks}</b></button>`).join("")}</div>` : ""}
      ${notYet.length ? `<div class="todo-h sm">${ongoing ? "Not started" : "Didn't raid"}</div><div class="chips">${notYet.map((p) => `<button class="chip${ongoing ? "" : " bad"}" data-member="${esc(p.m.tag)}"${clanVar(p.m.clan)}>${esc(p.m.name)}</button>`).join("")}</div>` : ""}
    </section>`;
  }
  // Per player over the range.
  const P = {};
  for (const st of starts) {
    const by = raidersAt(st);
    for (const [tag, r] of Object.entries(by)) { const p = P[tag] || (P[tag] = { tag, name: r.name, w: 0, att: 0, lim: 0, loot: 0 }); p.w++; p.att += r.attacks; p.lim += r.lim; p.loot += r.looted; }
  }
  const list = current().map((m) => P[m.tag] ? { ...P[m.tag], name: m.name, clan: m.clan, th: m.th } : { tag: m.tag, name: m.name, clan: m.clan, th: m.th, w: 0, att: 0, lim: 0, loot: 0 });
  const tracked = starts.filter((s) => s < Date.now() - 3 * DAY || !weekends[s].some((x) => x.r.state === "ongoing"));
  const away = awayPeriods();
  for (const p of list) { const m = mb[p.tag], since = (m && (m.joined || m.first_seen)) || 0; p.skipped = tracked.filter((s) => s >= since - DAY && !awayAt(away, p.tag, s + DAY) && !raidersAt(s)[p.tag]).length; }
  const sk = { looted: (p) => -p.loot, avg: (p) => -(p.w ? p.loot / p.w : -1), skipped: (p) => -p.skipped, name: (p) => p.name.toLowerCase() }[prefs.raidSort] || ((p) => -p.loot);
  list.sort((a, b) => { const x = sk(a), y = sk(b); return x < y ? -1 : x > y ? 1 : b.loot - a.loot; });
  const th = (k, l) => `<th><button class="thsort${prefs.raidSort === k ? " on" : ""}" data-raidsort="${k}">${l}</button></th>`;
  const table = `<div class="tscroll"><table class="tbl"><thead><tr>${th("name", "Player")}<th class="nm">Weekends</th><th>Attacks</th>${th("skipped", "Skipped")}${th("looted", "Looted")}${th("avg", "Avg").replace("<th>", '<th class="nm">')}</tr></thead><tbody>
    ${list.map((p) => `<tr data-member="${esc(p.tag)}"><td class="pn">${clanDot(p.clan)}${thImg(p.th, 22)}<span>${esc(p.name)}</span></td><td class="nm">${p.w}</td><td>${p.att}/${p.lim || "–"}</td><td class="${p.skipped ? "bad" : "dim"}">${p.skipped || "–"}</td><td><b>${num(p.loot)}</b></td><td class="nm">${p.w ? num(Math.round(p.loot / p.w)) : "–"}</td></tr>`).join("")}</tbody></table></div>`;
  const hist = R.list.filter((x) => inFilter(x.r.clan) && x.mem.length).map((x) => `<div class="wrow static"${clanVar(x.r.clan)}><span class="wres raid">${GI("raid")}</span><span class="wr-i"><b>${esc(clanShort(x.r.clan))}</b><small>${dateFmt.format(x.r.start)} · ${x.mem.length} raiders · ${x.r.raids_done || 0} raids</small></span>
      <span class="wr-s loot">${GI("capgold")}<b>${num(x.r.loot)}</b></span><span class="wr-m"><small>${x.r.attacks || 0} attacks</small></span></div>`).join("");
  return `${curPanel || `<section class="panel"><div class="empty">–</div></section>`}
    <section class="panel"><div class="ph"><h2>${GI("capgold")}Raiders</h2>${rangeSeg()}</div>${table}</section>
    ${hist ? `<section class="panel"><div class="ph"><h2>${GI("raid")}Weekends</h2></div><div class="wlist">${hist}</div></section>` : ""}`;
}

// ---------- Reports (one month at a time) ----------
function monthsBack(n) { const out = [], d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); for (let i = 0; i < n; i++) { out.push(d.getTime()); d.setMonth(d.getMonth() - 1); } return out; }
function reportData(mStart) {
  const mEnd = (() => { const d = new Date(mStart); d.setMonth(d.getMonth() + 1); return d.getTime(); })();
  const W = need("wars", mStart), R = need("raids", mStart - 3 * DAY);
  if (!W || !R) return null;
  if (W.err || R.err) return { err: W.err || R.err };
  const mb = memberByTag(), now = Date.now(), away = awayPeriods();
  const out = [];
  for (const c of S.clans.filter((c) => c.active && inFilter(c.tag))) {
    const wars = W.list.filter((x) => x.w.clan === c.tag && (x.w.end || x.w.prep) >= mStart && (x.w.end || x.w.prep) < mEnd);
    const P = warStats(wars);
    const rec = { win: 0, lose: 0, draw: 0 }; wars.filter((x) => x.w.state === "warEnded").forEach((x) => rec[x.w.result]++);
    const hits = P.reduce((s, p) => s + p.hits, 0), three = P.reduce((s, p) => s + p.three, 0);
    const missers = P.filter((p) => p.missed > 0).sort((a, b) => b.missed - a.missed);
    const ev = S.events.filter((e) => e.clan === c.tag && e.at >= mStart && e.at < mEnd);
    const mem = S.members.filter((m) => m.clan === c.tag);
    // Raids: the weekends that started this month, counted across the family.
    const weeks = {}; for (const x of R.list) if (x.r.start >= mStart && x.r.start < mEnd) (weeks[x.r.start] = weeks[x.r.start] || []).push(x);
    const raidLoot = R.list.filter((x) => x.r.clan === c.tag && x.r.start >= mStart && x.r.start < mEnd).reduce((s, x) => s + (x.r.loot || 0), 0);
    let possible = 0, used = 0; const skip = {};
    for (const st of Object.keys(weeks).map(Number)) {
      const by = {}; for (const x of weeks[st]) for (const r of x.mem) by[r.tag] = Math.max(by[r.tag] || 0, r.attacks);
      const ongoing = weeks[st].some((x) => x.r.state === "ongoing");
      for (const m of mem) { const since = m.joined || m.first_seen || 0; if (since > st + 3 * DAY || awayAt(away, m.tag, st + DAY)) continue;
        possible += RAID_LIMIT; used += Math.min(RAID_LIMIT, by[m.tag] || 0); if (!by[m.tag] && !ongoing) skip[m.tag] = (skip[m.tag] || 0) + 1; }
    }
    const here = new Set(mem.map((m) => m.tag)), topWar = [...P].filter((p) => here.has(p.tag)).sort((a, b) => b.stars - a.stars || b.three - a.three)[0];
    const topDon = [...mem].sort((a, b) => (b.don || 0) - (a.don || 0))[0];
    const inactive = mem.filter((m) => idleDays(m) >= 7).sort((a, b) => idleDays(b) - idleDays(a));
    const skippers = Object.entries(skip).filter(([, n]) => n >= 2).map(([t, n]) => ({ m: mb[t], n })).filter((x) => x.m).sort((a, b) => b.n - a.n);
    out.push({ c, wars, rec, hits, three, missed: P.reduce((s, p) => s + p.missed, 0), missers, joined: ev.filter((e) => (e.kind === "join" && awayMs(e) == null) || e.kind === "move").length,
      left: ev.filter((e) => e.kind === "leave" && !(mb[e.tag] && mb[e.tag].clan)).length + S.events.filter((e) => e.kind === "move" && e.info === c.tag && e.at >= mStart && e.at < mEnd).length,
      members: mem.length, raidLoot, raidRate: possible ? used / possible : null, topWar, topDon, inactive, skippers, cwl: wars.filter((x) => x.w.kind === "cwl").length });
  }
  return { list: out, mStart, mEnd };
}
function renderReports() {
  const months = monthsBack(4);
  if (!months.includes(prefs.month)) prefs.month = months[0];
  const D = reportData(prefs.month);
  const seg = `<div class="seg small" role="group">${months.map((m) => `<button data-month="${m}" aria-pressed="${prefs.month === m}">${monthShort.format(m)}</button>`).join("")}</div>`;
  const head = `<section class="panel rp-head"><div class="ph"><h2>${GI("podium")}${monthFmt.format(prefs.month)}</h2><span class="rp-act">${seg}<button class="iconbtn" data-copyreport title="Copy for Discord" aria-label="Copy for Discord">${COPY_ICON}</button></span></div></section>`;
  if (!D) return head + `<section class="cc-grid">${[1, 2, 3].map(() => `<article class="panel">${SK("50%", 18)}<div class="sk-col" style="margin-top:12px">${SK("100%", 40)}${SK("100%", 14)}${SK("80%", 14)}</div></article>`).join("")}</section>`;
  if (D.err) return head + `<section class="panel"><div class="empty">${esc(D.err)}</div></section>`;
  const names = (arr, f) => arr.length ? `<div class="chips">${arr.map(f).join("")}</div>` : `<div class="allgood">✓</div>`;
  const cards = D.list.map((r) => `<article class="panel rp"${clanVar(r.c.tag)}>
      <div class="cc-h">${badgeImg(r.c.badge || (r.c.info && r.c.info.badge), 40)}<div class="cc-i"><b class="cc-n">${esc(r.c.name)}</b><span>${r.members} members</span></div></div>
      <div class="rp-grid">
        <div><span>${GI("up")}Joined</span><b class="${r.joined ? "good" : ""}">${r.joined}</b></div>
        <div><span>${GI("down")}Left</span><b class="${r.left ? "bad" : ""}">${r.left}</b></div>
        <div><span>${GI("war")}Wars</span><b>${r.rec.win}-${r.rec.lose}${r.rec.draw ? "-" + r.rec.draw : ""}</b></div>
        <div><span>${GI("warstar")}3★ rate</span><b>${r.hits ? pctF(r.three / r.hits) : "–"}</b></div>
        <div><span>${GI("flag")}Missed</span><b class="${r.missed ? "bad" : ""}">${r.missed}</b></div>
        <div><span>${GI("raid")}Raid use</span><b>${pctF(r.raidRate)}</b></div>
        <div><span>${GI("capgold")}Loot</span><b>${short(r.raidLoot)}</b></div>
        <div><span>${GI("trophy")}Top war</span><b class="sm">${r.topWar ? `${esc(r.topWar.name)} <small>${r.topWar.stars}★</small>` : "–"}</b></div>
        <div><span>${GI("up")}Top donor</span><b class="sm">${r.topDon && r.topDon.don ? `${esc(r.topDon.name)} <small>${num(r.topDon.don)}</small>` : "–"}</b></div>
      </div>
      <div class="rp-f"><h3>${GI("clock")}Inactive 7d+</h3>${names(r.inactive, (m) => `<button class="chip bad" data-member="${esc(m.tag)}">${esc(m.name)}<b>${Math.floor(idleDays(m))}d</b></button>`)}</div>
      <div class="rp-f"><h3>${GI("sword")}Missed attacks</h3>${names(r.missers, (p) => `<button class="chip${p.missed >= 2 ? " bad" : " due"}" data-member="${esc(p.tag)}">${esc(p.name)}<b>${p.missed}</b></button>`)}</div>
      <div class="rp-f"><h3>${GI("raid")}Skipped raids 2+</h3>${names(r.skippers, (x) => `<button class="chip bad" data-member="${esc(x.m.tag)}">${esc(x.m.name)}<b>${x.n}</b></button>`)}</div>
    </article>`).join("");
  return head + `<section class="cc-grid">${cards}</section>`;
}
const COPY_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>`;
function reportText() {
  const D = reportData(prefs.month); if (!D || D.err) return "";
  const L = [`**Clan report · ${monthFmt.format(prefs.month)}**`];
  for (const r of D.list) {
    L.push("", `__${r.c.name}__ (${r.members} members)`,
      `Joined ${r.joined} · Left ${r.left}`,
      `Wars ${r.rec.win}W ${r.rec.lose}L${r.rec.draw ? ` ${r.rec.draw}D` : ""} · 3★ ${r.hits ? pctF(r.three / r.hits) : "–"} · Missed ${r.missed}`,
      `Raids: ${pctF(r.raidRate)} of attacks used · ${num(r.raidLoot)} loot`);
    if (r.topWar) L.push(`Top war: ${r.topWar.name} (${r.topWar.stars}★)`);
    if (r.inactive.length) L.push(`Inactive 7d+: ${r.inactive.map((m) => `${m.name} (${Math.floor(idleDays(m))}d)`).join(", ")}`);
    if (r.missers.length) L.push(`Missed attacks: ${r.missers.map((p) => `${p.name} (${p.missed})`).join(", ")}`);
    if (r.skippers.length) L.push(`Skipped raids: ${r.skippers.map((x) => `${x.m.name} (${x.n})`).join(", ")}`);
  }
  return L.join("\n");
}

// ---------- Member sheet ----------
const memberCache = {};
function loadMember(tag) {
  if (memberCache[tag] && Date.now() - memberCache[tag].at < 60000) return;
  HOST.api(`member?tag=${encodeURIComponent(tag)}`).then((d) => { memberCache[tag] = { at: Date.now(), d }; }, (e) => { memberCache[tag] = { at: Date.now(), err: e.message }; })
    .finally(() => { if (sheet && sheet.kind === "member" && sheet.tag === tag) renderSheet(); });
}
function memberSheet(tag) {
  const x = memberCache[tag], base = S.members.find((m) => m.tag === tag);
  const m = (x && x.d && x.d.member) || base;
  if (!m) return x && x.err ? `<div class="empty">${esc(x.err)}</div>` : `<div class="sk-col">${SK("60%", 20)}${SK("100%", 60)}${SK("100%", 120)}</div>`;
  const heroes = (m.heroes || []).filter((h) => HERO_IMG[h[0]]);
  const head = `<div class="mh"${clanVar(m.clan)}>${thImg(m.th, 56)}<div class="mh-i"><h2>${esc(m.name)}</h2>
      <span>${m.clan ? `${clanDot(m.clan)}${esc(clanName(m.clan))} · ${ROLE[m.role] || ""}` : `<b class="bad">Left</b>${m.left_at ? " " + dateFmt.format(m.left_at) : ""}`}</span><span class="mono dim">${esc(m.tag)}</span></div>${seenPill(m)}</div>`;
  const her = heroes.length ? `<div class="heroes">${heroes.map(([n, lv, mx]) => `<span class="hero${lv >= mx ? " max" : ""}" title="${esc(n)}"><img src="assets/heroes/${HERO_IMG[n]}.webp" alt="${esc(n)}" width="40" height="40"><b>${lv}</b></span>`).join("")}</div>` : "";
  const grid = `<div class="rp-grid">
      <div><span>${GI("up")}Donated</span><b>${num(m.don)}</b></div><div><span>${GI("down")}Received</span><b>${num(m.rcv)}</b></div>
      <div><span>${GI("warstar")}War stars</span><b>${num(m.war_stars)}</b></div><div><span>${GI("sword")}Attack wins</span><b>${num(m.attack_wins)}</b></div>
      <div><span>${GI("capgold")}Capital</span><b>${short(m.cap)}</b></div><div><span>${GI("war")}War opt</span><b>${m.war_pref === "in" ? "In" : m.war_pref === "out" ? "Out" : "–"}</b></div>
      ${m.trophies != null ? `<div><span>${GI("trophy")}Trophies</span><b>${num(m.trophies)}</b></div>` : ""}<div><span>${GI("clock")}Active days</span><b>${base ? base.days30 : "–"}<small>/30</small></b></div>
      <div><span>${GI("flag")}In family</span><b>${tenure(m)}<small> ${m.joined ? "" : "+"}</small></b></div></div>`;
  if (!x || !x.d) return head + her + grid + `<div class="sk-col" style="margin-top:14px">${SK("100%", 40)}${SK("100%", 100)}</div>`;
  const d = x.d;
  // Activity: the last 13 weeks, a square per day.
  const set = new Set(d.days), cells = [], today = dayStart(Date.now());
  const startD = today - 90 * DAY, track = dayStart(m.first_seen || today);
  for (let t = startD; t <= today; t += DAY) { const k = new Date(t + 12 * HOUR).toISOString().slice(0, 10); cells.push(`<i class="${set.has(k) ? "on" : t < track ? "na" : ""}" title="${dateFmt.format(t)}"></i>`); }
  const act = `<section class="msec2"><h3>${GI("clock")}Activity</h3><div class="heat">${cells.join("")}</div></section>`;
  const hitsBy = {}; for (const h of d.hits) (hitsBy[h.war_id] = hitsBy[h.war_id] || []).push(h);
  const wars = d.wars.length ? `<div class="mwars">${d.wars.slice(0, 40).map((w) => { const hs = (hitsBy[w.id] || []).sort((a, b) => a.ord - b.ord), miss = w.state === "warEnded" ? w.allowed - w.used : 0;
    return `<button class="mw" data-war="${esc(w.id)}"${clanVar(w.clan)}>${resultTag(w)}<span class="mw-i"><b>vs ${esc(w.opp_name)}</b><small>${warLabel(w)} · ${dateFmt.format(w.end)}</small></span>
      <span class="mw-h">${hs.map((h) => `<span class="hit">${starsHTML(h.stars)}<small>${Math.round(h.pct)}%</small></span>`).join("")}${miss > 0 ? `<span class="hit miss">Missed${miss > 1 ? ` ×${miss}` : ""}</span>` : ""}</span></button>`; }).join("")}</div>` : `<div class="empty">–</div>`;
  const raids = d.raids.length ? `<div class="mraids">${d.raids.slice(0, 16).map((r) => `<span class="mr"${clanVar(r.clan)}><small>${dateFmt.format(r.start)}</small><b>${r.attacks}/${r.lim}</b><span>${GI("capgold")}${num(r.looted)}</span></span>`).join("")}</div>` : `<div class="empty">–</div>`;
  const EVK = { join: "Joined", back: "Back", leave: "Left", move: "Moved", role: "Role", th: "Town Hall", name: "Renamed" };
  const evInfo = (e) => e.kind === "move" ? `${esc(clanShort(e.info))} → ${esc(clanShort(e.clan))}` : e.kind === "role" ? e.info.split(">").map((r) => ROLE[r] || r).join(" → ") : e.kind === "th" ? e.info.replace(">", " → ") : e.kind === "name" ? `was ${esc(e.info)}` : esc(clanShort(e.clan));
  const hist = d.events.length ? `<div class="mhist">${d.events.map((e) => `<div class="mhe">${clanDot(e.clan)}<b>${awayMs(e) != null ? "Back" : EVK[e.kind] || e.kind}</b><span>${awayMs(e) != null ? `away ${dur(awayMs(e)).split(" ")[0]}` : evInfo(e)}</span><small>${dateFmt.format(e.at)}</small></div>`).join("")}</div>` : "";
  return head + her + grid + act + `<section class="msec2"><h3>${GI("war")}Wars</h3>${wars}</section><section class="msec2"><h3>${GI("raid")}Raids</h3>${raids}</section>${hist ? `<section class="msec2"><h3>${GI("flag")}History</h3>${hist}</section>` : ""}`;
}

// ---------- Settings ----------
const THEME_ICON = /*@@THEMEICONS@@*/;
const SKINS = [["frost", "Frost of Zen", "#d6e6f4", "light"], ["elixir", "Shimmering Amethyst", "#f4f4f8", "light"], ["delixir", "Midnight City", "#2c2550", "dark"], ["neon", "Neon Cyan", "#1b1e23", "dark"], ["charcoal", "City Charcoal", "#232427", "dark"]];
function applySkin() {
  const r = document.documentElement, k = SKINS.find((x) => x[0] === prefs.skin) || SKINS[2];
  if (k[0] === "elixir") r.removeAttribute("data-skin"); else r.setAttribute("data-skin", k[0]);
  r.setAttribute("data-theme", k[3]); r.toggleAttribute("data-nobg", !!prefs.noBg);
}
let pwForm = false, addMsg = "", addBusy = false;
function menuSheet() {
  const skin = (SKINS.find((x) => x[0] === prefs.skin) || SKINS[2])[0], inst = HOST.installState();
  return `<section class="msec"><h3>Theme</h3>
      <div class="swatches" role="group" aria-label="Theme">${SKINS.map(([k, l, bg]) => `<button class="swatch" data-skin="${k}" aria-pressed="${skin === k}"><span class="sw" style="background:${bg}">${THEME_ICON[k]}</span>${l}</button>`).join("")}</div>
      <label class="tgl"><span>Theme Background</span><input type="checkbox" role="switch" data-pref="noBg"${prefs.noBg ? "" : " checked"}><i></i></label></section>
    <section class="msec"><h3>Clans</h3>
      <div class="clist">${S.clans.map((c) => `<div class="crow"${clanVar(c.tag)}>${badgeImg(c.badge || (c.info && c.info.badge), 32)}<span class="cr-i"><b>${esc(c.name || c.tag)}</b><small class="mono">${esc(c.tag)}${c.polled ? ` · ${ago(c.polled)}` : ""}</small></span>
        <label class="tgl"><input type="checkbox" role="switch" data-clanactive="${esc(c.tag)}"${c.active ? " checked" : ""}><i></i></label>
        <button class="iconbtn rm" data-clanrm="${esc(c.tag)}" aria-label="Remove ${esc(c.name)}" title="Remove">✕</button></div>`).join("")}</div>
      <form id="addclan" class="addclan" autocomplete="off"><input type="text" id="addtag" placeholder="#CLANTAG" autocapitalize="characters" spellcheck="false"><button class="primary" type="submit"${addBusy ? " disabled" : ""}>${addBusy ? "…" : "Add"}</button></form>
      ${addMsg ? `<p class="msg err">${esc(addMsg)}</p>` : ""}
      ${S.hasKey ? "" : `<p class="msg err">COC_API_KEY missing</p>`}
      <p class="dim small">${S.cronAt ? `Updated ${timeFmt.format(S.cronAt)}` : "Not collected yet"}</p></section>
    <section class="msec"><h3>Account</h3>
      ${inst === "ios" ? `<p class="dim small">Share → Add to Home Screen</p>` : ""}
      ${pwForm ? `<form id="pwform" class="pwform" autocomplete="off">
          <label>Current password<input type="password" id="pwold" autocomplete="current-password"></label>
          <label>New password<input type="password" id="pwnew" minlength="8" autocomplete="new-password"></label>
          <div class="btns"><button class="primary" type="submit">Save password</button><button type="button" data-act="pwcancel">Cancel</button></div></form>`
        : `<div class="btns">${inst === "ready" ? `<button class="primary" data-act="install">Install app</button>` : ""}<button data-act="pw">Change password</button><button class="danger" data-act="signout">Sign out</button></div>`}</section>`;
}

// ---------- Render ----------
function render() {
  applySkin();
  const app = $("app");
  const focus = document.activeElement && document.activeElement.id === "msearch" ? [document.activeElement.selectionStart] : null;
  const body = S.err && !S.clans.length ? `<section class="panel"><div class="empty">${esc(S.err)}</div></section>`
    : prefs.mode === "war" ? renderWar() : prefs.mode === "raids" ? renderRaids() : prefs.mode === "reports" ? renderReports() : renderMembers();
  app.innerHTML = appBar() + clanFilter() + body;
  if (focus) { const s = $("msearch"); s.focus(); try { s.setSelectionRange(focus[0], focus[0]); } catch {} }
  if (sheet) renderSheet();
}
function renderSheet() {
  const root = $("sheetroot");
  if (!sheet) { root.innerHTML = ""; document.documentElement.classList.remove("sheet-on"); return; }
  const scroll = root.querySelector(".list") ? root.querySelector(".list").scrollTop : 0;
  const title = sheet.kind === "menu" ? `<div class="mewho"><span class="mecircle meimg" aria-hidden="true"><span>${esc(((S.me && S.me.username) || "?").charAt(0).toUpperCase())}</span></span><div class="mename"><b>${esc((S.me && S.me.username) || "")}</b></div></div>` : "";
  const inner = sheet.kind === "menu" ? menuSheet() : sheet.kind === "war" ? warSheet(sheet.id) : memberSheet(sheet.tag);
  root.innerHTML = `<div class="scrim" data-close="1"></div>
    <div class="sheet ${sheet.kind === "menu" ? "menusheet" : "detail"}" role="dialog" aria-modal="true">
      <div class="sh">${title}${sheet.back ? `<button class="iconbtn" data-back aria-label="Back">‹</button>` : "<span></span>"}<button data-close="1">Done</button></div>
      <div class="list">${inner}</div></div>`;
  const l = root.querySelector(".list"); if (l && sheet.keepScroll) l.scrollTop = scroll;
  sheet.keepScroll = true;
  document.documentElement.classList.add("sheet-on");
}
function openSheet(s) { s.back = sheet && sheet.kind !== "menu" ? sheet : null; if (s.back) s.back.keepScroll = false; sheet = s; if (s.kind === "member") loadMember(s.tag); renderSheet(); }

// ---------- Events ----------
document.addEventListener("click", async (e) => {
  const t = e.target;
  const mode = t.closest("[data-mode]"); if (mode) { prefs.mode = mode.dataset.mode; savePrefs(); render(); window.scrollTo(0, 0); return; }
  const cf = t.closest("[data-clan]"); if (cf) { prefs.clan = cf.dataset.clan; savePrefs(); render(); return; }
  const rg = t.closest("[data-range]"); if (rg) { prefs.range = +rg.dataset.range; savePrefs(); render(); return; }
  const mo = t.closest("[data-month]"); if (mo) { prefs.month = +mo.dataset.month; savePrefs(); render(); return; }
  const so = t.closest("[data-sort]"); if (so) { prefs.sort = so.dataset.sort; savePrefs(); render(); return; }
  const ws = t.closest("[data-warsort]"); if (ws) { prefs.warSort = ws.dataset.warsort; savePrefs(); render(); return; }
  const rs = t.closest("[data-raidsort]"); if (rs) { prefs.raidSort = rs.dataset.raidsort; savePrefs(); render(); return; }
  if (t.closest("[data-moveall]")) { moveAll = !moveAll; render(); return; }
  if (t.closest("[data-close]")) { sheet = null; renderSheet(); return; }
  if (t.closest("[data-back]")) { sheet = sheet.back; renderSheet(); return; }
  const mb = t.closest("[data-member]"); if (mb) { openSheet({ kind: "member", tag: mb.dataset.member }); return; }
  const wb = t.closest("[data-war]"); if (wb) { openSheet({ kind: "war", id: wb.dataset.war }); return; }
  if (t.closest("[data-menu]")) { addMsg = ""; pwForm = false; openSheet({ kind: "menu" }); return; }
  if (t.closest("[data-copyreport]")) {
    const txt = reportText(); if (!txt) return;
    try { await navigator.clipboard.writeText(txt); toast("Copied"); } catch { toast("Couldn't copy"); }
    return;
  }
  if (t.closest("[data-refresh]")) {
    if (refreshing) return; refreshing = true; render();
    try { const r = await HOST.api("refresh", { method: "POST" }); if (r && r.skipped) toast("Just updated"); } catch (err) { toast(err.message); }
    for (const k of Object.keys(cache)) delete cache[k];
    refreshing = false; await loadState(); return;
  }
  const sw = t.closest(".swatch[data-skin]"); if (sw) { prefs.skin = sw.dataset.skin; savePrefs(); applySkin(); renderSheet(); return; }
  const rm = t.closest("[data-clanrm]");
  if (rm) {
    const c = S.clans.find((x) => x.tag === rm.dataset.clanrm);
    if (!confirm(`Stop tracking ${c ? c.name : rm.dataset.clanrm}? Its history stays.`)) return;
    try { await HOST.api("clans/update", { method: "POST", body: JSON.stringify({ tag: rm.dataset.clanrm, remove: true }) }); if (prefs.clan === rm.dataset.clanrm) prefs.clan = "all"; await loadState(); } catch (err) { toast(err.message); }
    return;
  }
  const act = t.closest("[data-act]");
  if (act) {
    const a = act.dataset.act;
    if (a === "pw") { pwForm = true; renderSheet(); }
    if (a === "pwcancel") { pwForm = false; renderSheet(); }
    if (a === "signout") HOST.signOut();
    if (a === "install") { await HOST.install(); renderSheet(); }
  }
});
document.addEventListener("change", async (e) => {
  const p = e.target.closest("input[data-pref]"); if (p) { prefs[p.dataset.pref] = !p.checked; savePrefs(); applySkin(); return; }
  const ca = e.target.closest("input[data-clanactive]");
  if (ca) { try { await HOST.api("clans/update", { method: "POST", body: JSON.stringify({ tag: ca.dataset.clanactive, active: ca.checked }) }); await loadState(); } catch (err) { toast(err.message); } }
});
document.addEventListener("input", (e) => {
  if (e.target.id !== "msearch") return;
  search = e.target.value; render();
});
document.addEventListener("submit", async (e) => {
  if (e.target.id === "addclan") {
    e.preventDefault(); const tag = $("addtag").value.trim(); if (!tag) return;
    addBusy = true; addMsg = ""; renderSheet();
    try { const r = await HOST.api("clans/add", { method: "POST", body: JSON.stringify({ tag }) }); toast(`${r.clan.name} added`); await loadState(); }
    catch (err) { addMsg = err.message; }
    addBusy = false; renderSheet(); return;
  }
  if (e.target.id === "pwform") {
    e.preventDefault();
    const r = await HOST.changePassword($("pwold").value, $("pwnew").value);
    if (r.ok) { pwForm = false; renderSheet(); toast("Password changed"); } else toast(r.error || "Couldn't change password");
  }
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && sheet) { sheet = null; renderSheet(); } });

// Live data: reload every minute while the app is open; timers redraw each minute.
setInterval(() => { if (document.visibilityState === "visible") loadState(); }, 60000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") loadState(); });
setInterval(() => {
  // Drop range data older than 5 minutes so new wars/raids show up.
  const busy = document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName);
  if (!busy) { for (const k of Object.keys(cache)) if (cache[k] && cache[k].at && Date.now() - cache[k].at > 5 * MIN) delete cache[k]; }
}, MIN);

applySkin();
render();
HOST.me().then((me) => { S.me = me; loadState(); });
