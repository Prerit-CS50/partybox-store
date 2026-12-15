// Clan HQ: monitoring for the Avengers clans. Data comes from this site's /api (see lib/collect.js).
// Source is split into src/js/*.js and joined by build.py in file-name order.
const HOST = window.CLASH_HOST;
const $ = (s) => document.getElementById(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR, WEEK = 7 * DAY;

// ---------- Icons (Supercell art) ----------
const GI = (n, cls = "") => `<img class="gi ${cls}" src="assets/ui/${n}.webp" alt="" aria-hidden="true">`;
const SK = (w, h, r) => `<span class="sk" style="width:${w};height:${h}px${r ? `;border-radius:${r}px` : ""}"></span>`;
const TH_ICONS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
const thImg = (th, sz = 30) => !th ? `<span class="thtxt" style="width:${sz}px">?</span>` : TH_ICONS.includes(+th)
  ? `<img class="thimg" src="assets/th/th${th}.png" width="${sz}" height="${sz}" alt="TH${th}" title="Town Hall ${th}" loading="lazy">` : `<span class="thtxt">TH${th}</span>`;
const LEAGUE_WORDS = ["Skeleton", "Barbarian", "Archer", "Wizard", "Valkyrie", "Witch", "Golem", "P.E.K.K.A", "Titan", "Dragon", "Electro"];
const tierName = (t) => !t ? "Unranked" : t >= 34 ? "Legend " + ["III", "II", "I"][t - 34] : `${LEAGUE_WORDS[Math.floor((t - 1) / 3)] || ""} ${t}`;
const tierShort = (t) => !t ? "–" : t >= 34 ? "L" + ["3", "2", "1"][t - 34] : String(t);
const tierImg = (t, sz = 22) => t ? `<img class="tierimg" src="assets/tiers/${t}.webp" width="${sz}" height="${sz}" alt="" title="${esc(tierName(t))}" loading="lazy">` : "";
const HEROES = [["Barbarian King", "BK", 28000000], ["Archer Queen", "AQ", 28000001], ["Minion Prince", "MP", 28000006], ["Grand Warden", "GW", 28000002], ["Royal Champion", "RC", 28000004], ["Dragon Duke", "DD", 28000007]];
const heroImg = (id, sz = 22) => `<img class="heroimg" src="assets/heroes/${id}.webp" width="${sz}" height="${sz}" alt="" loading="lazy">`;
const HERO_MAX = /*@@HEROMAX@@*/;
const badgeImg = (url, sz = 36) => url ? `<img class="cbadge" src="${esc(url)}" width="${sz}" height="${sz}" alt="" loading="lazy">` : `<span class="cbadge none" style="width:${sz}px;height:${sz}px"></span>`;
const ROMAN = { I: 1, II: 2, III: 3 };
const leagueSlug = (name) => { const m = /^(\w+) League(?: (I{1,3}))?$/.exec(String(name || "")); return m ? (m[2] ? `${m[1].toLowerCase()}_league_${ROMAN[m[2]]}` : `${m[1].toLowerCase()}_league`) : "unranked"; };
const cwlImg = (name, sz = 20) => name ? `<img class="lgimg" src="assets/cwl/${leagueSlug(name)}.webp" width="${sz}" height="${sz}" alt="" title="${esc(name)}">` : "";
const stars = (n, of = 3) => `<span class="st">${"★".repeat(Math.max(0, n))}<i>${"★".repeat(Math.max(0, of - n))}</i></span>`;
const pips = (left, of) => `<span class="pp">${Array.from({ length: of }, (_, i) => `<i class="${i < left ? "on" : ""}"></i>`).join("")}</span>`;

// ---------- Numbers and time ----------
const num = (n) => (n == null || isNaN(n) ? "–" : Number(n).toLocaleString());
const short = (n) => n == null || isNaN(n) ? "–" : Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 1 : 2).replace(/\.?0+$/, "") + "M" : Math.abs(n) >= 1e4 ? Math.round(n / 1e3) + "k" : Math.abs(n) >= 1000 ? (n / 1e3).toFixed(1).replace(/\.0$/, "") + "k" : String(Math.round(n));
const pctF = (x) => (x == null || isNaN(x) ? "–" : `${Math.round(x * 100)}%`);
const fx = (n, d = 1) => (n == null || isNaN(n) ? "–" : n.toFixed(d));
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
const daysTxt = (d) => d < 1 ? "<1d" : d < 31 ? `${Math.floor(d)}d` : d < 365 ? `${Math.floor(d / 30.4)}mo` : `${(d / 365).toFixed(1).replace(/\.0$/, "")}y`;
const seasonLabel = (s) => { const [y, m] = String(s || "").split("-").map(Number); return y ? monthFmt.format(Date.UTC(y, m - 1, 15)) : s; };
const seasonShort = (s) => { const [y, m] = String(s || "").split("-").map(Number); return y ? monthShort.format(Date.UTC(y, m - 1, 15)) : s; };
function toast(msg) {
  const el = document.createElement("div"); el.className = "toast"; el.textContent = msg;
  document.body.appendChild(el); setTimeout(() => el.remove(), 2600);
}
async function copyText(txt) {
  try { await navigator.clipboard.writeText(txt); toast("Copied"); return; } catch {}
  const t = document.createElement("textarea"); t.value = txt; t.style.position = "fixed"; t.style.opacity = "0"; document.body.appendChild(t); t.select();
  try { document.execCommand("copy"); toast("Copied"); } catch { toast("Couldn't copy"); } t.remove();
}
const ROLE = { leader: "Leader", coLeader: "Co-leader", admin: "Elder", member: "Member" };
const ROLE_SHORT = { leader: "Lead", coLeader: "Co", admin: "Elder", member: "" };
const ROLE_RANK = { leader: 0, coLeader: 1, admin: 2, member: 3 };
const gameLink = (tag, clan) => `https://link.clashofclans.com/en?action=${clan ? "OpenClanProfile" : "OpenPlayerProfile"}&tag=${encodeURIComponent(String(tag).replace(/^#/, ""))}`;

// ---------- Game calendar (UTC) ----------
// Raid weekend: Friday 07:00 → Monday 07:00. Clan games: 22nd 08:00 → 28th 08:00. Ranked week: Monday 05:00.
function raidWindow(now = Date.now()) {
  const d = new Date(now), dow = d.getUTCDay(), back = (dow + 2) % 7; // days since Friday
  let start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back, 7);
  if (start > now) start -= WEEK;
  const end = start + 3 * DAY;
  return { start, end, live: now >= start && now < end, next: now < end ? start + WEEK : start + WEEK };
}
function gamesWindow(now = Date.now()) {
  const d = new Date(now), y = d.getUTCFullYear(), m = d.getUTCMonth();
  const cur = { season: `${y}-${String(m + 1).padStart(2, "0")}`, start: Date.UTC(y, m, 22, 8), end: Date.UTC(y, m, 28, 8) };
  const pm = new Date(Date.UTC(y, m - 1, 15)), prev = { season: `${pm.getUTCFullYear()}-${String(pm.getUTCMonth() + 1).padStart(2, "0")}`, start: Date.UTC(pm.getUTCFullYear(), pm.getUTCMonth(), 22, 8), end: Date.UTC(pm.getUTCFullYear(), pm.getUTCMonth(), 28, 8) };
  const nm = new Date(Date.UTC(y, m + 1, 15)), next = { start: Date.UTC(nm.getUTCFullYear(), nm.getUTCMonth(), 22, 8) };
  return { cur, prev, live: now >= cur.start && now < cur.end, done: now >= cur.end, next: now < cur.start ? cur.start : next.start,
    last: now >= cur.end ? cur : prev };
}
function rankWeek(now = Date.now()) {
  const d = new Date(now), day = (d.getUTCDay() + 6) % 7;
  let start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day, 5);
  if (start > now) start -= WEEK;
  return { start, end: start + WEEK };
}
// Ranked sign-up: a week without sign-up counts as inactive; after 4 inactive weeks you drop a league
// (sign-up closes Friday 05:00 UTC). Legend I doesn't need sign-up.
const SIGNUP_CLOSE = 4 * DAY;
const TH_FLOOR = { 16: 20, 17: 23, 18: 26 };
function rankedStatus(m) {
  const t = m.tier; if (!t || !m.detail_at) return null;
  if (t === 36) return { level: "ok", label: "Legend I" };
  if (m.rk_signed) return { level: "ok", label: "Signed up" };
  const now = Date.now(), W = rankWeek().start, S = (+m.rk_prev || 0) * 1000, open = now < W + SIGNUP_CLOSE;
  if (!S) return { level: "info", label: open ? "Not signed up" : "Missed sign-up", open };
  const missed = Math.max(0, Math.round((W - S) / WEEK) - 1) + (open ? 0 : 1);
  let L = S + 4 * WEEK; while (L + WEEK <= now) L += 4 * WEEK;
  const deadline = L + SIGNUP_CLOSE, dropAt = L + WEEK, missedDeadline = now >= deadline, weeksLeft = Math.round((L - W) / WEEK);
  const level = missedDeadline || weeksLeft <= 0 ? "danger" : weeksLeft === 1 ? "warn" : "info";
  const floor = TH_FLOOR[m.th], to = floor && t <= floor ? "Unranked" : tierName(t - 1);
  const label = missedDeadline ? `Drops ${dateFmt.format(dropAt)}` : weeksLeft <= 0 ? `Sign up by ${timeFmt.format(deadline)}` : weeksLeft === 1 ? "Sign up next week" : open ? "Not signed up" : `${missed}w inactive`;
  return { level, label, missed, deadline, dropAt, to, open };
}

// ---------- Clan colours: Avengers purple, Mini Avengers blue, Avengers 2 yellow, Camp Avengers red ----------
const CLAN_THEME = { "#2PC2292CP": "#8b5cf6", "#2J8VVVV9Y": "#3b82f6", "#2CC9LUJU9": "#ef4444" };
const FALLBACK = ["#14b8a6", "#f97316", "#ec4899", "#84cc16"];
function clanColor(tag) {
  if (CLAN_THEME[tag]) return CLAN_THEME[tag];
  const c = S.clans.find((x) => x.tag === tag), n = String((c && c.name) || "").toLowerCase().replace(/™/g, "").trim();
  if (/^camp avengers/.test(n)) return "#ef4444"; if (/^mini avengers/.test(n)) return "#3b82f6";
  if (/^avengers\s*2/.test(n)) return "#eab308"; if (/^avengers/.test(n)) return "#8b5cf6";
  return FALLBACK[Math.max(0, S.clans.findIndex((x) => x.tag === tag)) % FALLBACK.length];
}
const onColor = (hex) => { const n = parseInt(String(hex).slice(1), 16), r = n >> 16, g = n >> 8 & 255, b = n & 255; return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? "#111" : "#fff"; };
const clanVar = (tag) => tag ? ` style="--clan:${clanColor(tag)}"` : "";
const clanName = (tag) => { const c = S.clans.find((x) => x.tag === tag); return c ? c.name : ""; };
const clanShort = (tag) => clanName(tag).replace(/™/g, "").replace(/^Mini Avengers/i, "Mini").replace(/^Camp Avengers/i, "Camp").replace(/^Avengers\s*2/i, "A2").trim();
const clanDot = (tag) => tag ? `<i class="cdot"${clanVar(tag)} title="${esc(clanName(tag))}"></i>` : `<i class="cdot gone" title="Left"></i>`;

// ---------- State ----------
const PREFS_KEY = "clan-hq-prefs";
let prefs = { tab: "live", clan: "all", lens: "overview", sort: null, f: {}, warView: "log", warKind: "all", statKind: "all", statDays: 30, statCur: true, cwlSeason: null, skin: "black", noBg: true };
try { prefs = { ...prefs, ...JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") }; } catch {}
if (!prefs.f || typeof prefs.f !== "object") prefs.f = {};
const savePrefs = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch {} };
const S = { me: null, loaded: false, err: null, clans: [], members: [], events: [], notes: [], games: [], rules: {}, defaults: {}, ranks: {}, cwlSeasons: [], donPrev: [], cronAt: null, hasKey: true };
const cache = {};    // "wars:<since>" / "raids:<since>" / "cwl:<season>" -> data
const loading = new Set();
let ver = 0;         // bumps whenever data changes, so derived numbers are rebuilt
let sheet = null;    // the open bottom sheet / drawer
let search = "", refreshing = false;

async function loadState() {
  try {
    const d = await HOST.api("state");
    Object.assign(S, { loaded: true, err: null, ...d });
  } catch (e) { S.err = e.message; S.loaded = true; }
  ver++; render();
}
const dayStart = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
// Wars and raids for the last 100 days are loaded once and shared by every screen.
const HISTORY = () => dayStart(Date.now() - 100 * DAY);
function need(kind, key) {
  const k = `${kind}:${key}`;
  if (cache[k]) return cache[k];
  if (!S.me) return null;
  if (!loading.has(k)) {
    loading.add(k);
    const path = kind === "cwl" ? `wars?season=${encodeURIComponent(key)}` : `${kind}?since=${key}`;
    HOST.api(path).then((d) => { cache[k] = { ...prep(kind === "cwl" ? "wars" : kind, d), at: Date.now() }; }, (e) => { cache[k] = { err: e.message, at: Date.now() - 4 * MIN }; })
      .finally(() => { loading.delete(k); ver++; render(); });
  }
  return null;
}
function prep(kind, d) {
  if (kind === "wars") {
    const list = d.wars.map((w) => ({ w, mem: [], hits: [] })), by = {};
    for (const x of list) by[x.w.id] = x;
    for (const [i, tag, name, th, pos, used, allowed] of d.members) if (list[i]) list[i].mem.push({ tag, name, th, pos, used, allowed });
    for (const [i, tag, ord, dth, dpos, st, pct, fresh, ns] of d.hits) if (list[i]) list[i].hits.push({ tag, ord, dth, dpos, stars: st, pct, fresh, ns });
    for (const x of list) { const th = Object.fromEntries(x.mem.map((m) => [m.tag, m.th])); for (const h of x.hits) h.th = th[h.tag]; }
    return { list, by };
  }
  const by = {};
  for (const r of d.raids) by[`${r.clan}|${r.start}`] = { r, mem: [] };
  for (const [clan, start, tag, name, attacks, lim, looted] of d.members) { const x = by[`${clan}|${start}`]; if (x) x.mem.push({ tag, name, attacks, lim, looted }); }
  return { list: d.raids.map((r) => by[`${r.clan}|${r.start}`]), by };
}
const wars = () => need("wars", HISTORY());
const raids = () => need("raids", HISTORY());
