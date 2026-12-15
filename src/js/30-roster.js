// ---------- Roster: one list, different lenses, filters ----------
const tone = (bad, warn) => bad ? "bad" : warn ? "warn" : "";
const seenTone = (p) => p.idle >= (S.rules.idle || 7) ? "bad" : p.idle >= 3 ? "warn" : p.seen && p.idle < 1 ? "good" : "";
const seenTxt = (p) => p.seen ? ago(p.seen) : p.idle >= 1 ? `${Math.floor(p.idle)}d+` : "–";
const cell = (v, cls = "", sub = "", title = "") => `<span class="c ${cls}"${title ? ` title="${esc(title)}"` : ""}><span>${v}</span>${sub ? `<small>${sub}</small>` : ""}</span>`;
const rkShort = (rk) => !rk ? "–" : rk.level === "ok" ? "✓" : rk.level === "danger" ? (rk.missedDeadline ? "Drops" : "Now!") : rk.level === "warn" ? "Next wk" : rk.open ? "Not yet" : `${rk.missed || 1}w`;

const LENSES = [
  { k: "overview", label: "Overview", icon: "shield", def: ["war", "desc"], cols: [
    { k: "seen", t: "Seen", h: GI("clock"), w: 50, wide: 1, sort: (p) => -p.idle, cell: (p) => cell(seenTxt(p), seenTone(p)) },
    { k: "war", t: "War", h: GI("clanwar"), w: 52, sort: (p) => p.war.allowed ? (p.war.used / p.war.allowed) * 100 - p.war.missed * 10 : -1, cell: (p) => p.war.allowed ? cell(`${p.war.used}/${p.war.allowed}`, tone(p.war.missed)) : cell("–", "dim") },
    { k: "raid", t: "Raid", h: GI("raid"), w: 44, sort: (p) => p.raidLast ? p.raidLast.att : -1, cell: (p) => p.raidLast ? cell(`${p.raidLast.att}/${p.raidLast.lim}`, tone(!p.raidLast.att, p.raidLast.att < (S.rules.raidMin || 6))) : cell("–", "dim") },
    { k: "games", t: "Games", h: GI("games"), w: 50, sort: (p) => gamesShown(p) ?? -1, cell: (p) => { const v = gamesShown(p); return v == null ? cell("–", "dim") : cell(short(v), tone(!v && !model().g.live, v < (S.rules.gamesMin || 1000) && !model().g.live)); } },
    { k: "don", t: "Donated", h: GI("clan_castle"), w: 52, wide: 1, sort: (p) => p.don, cell: (p) => cell(short(p.don)) },
    { k: "hero", t: "Heroes", h: heroImg(28000000, 18), w: 48, wide: 1, sort: (p) => p.hero.pct ?? -1, cell: (p) => cell(pctF(p.hero.pct), tone(false, p.hero.pct != null && p.hero.pct < .8)) },
    { k: "tier", t: "League", h: tierImg(35, 18), w: 44, wide: 1, sort: (p) => p.m.tier || 0, cell: (p) => cell(`${tierImg(p.m.tier, 20)}`, "ic") },
  ] },
  { k: "activity", label: "Activity", icon: "clock", def: ["seen", "desc"], cols: [
    { k: "seen", h: "Seen", w: 56, sort: (p) => -p.idle, cell: (p) => cell(seenTxt(p), seenTone(p)) },
    { k: "days", h: "Days", w: 56, sort: (p) => p.m.days30, cell: (p) => cell(`${p.m.days30}<i>/30</i>`, tone(false, p.m.days30 < 10)) },
    { k: "tenure", h: "Tenure", w: 60, sort: (p) => p.tenure ?? 0, cell: (p) => cell(p.tenure == null ? "–" : daysTxt(p.tenure) + (p.m.joined ? "" : "+"), p.isNew ? "good" : "") },
    { k: "trophies", t: "Trophies", h: GI("trophy"), w: 60, wide: 1, sort: (p) => p.m.trophies || 0, cell: (p) => cell(num(p.m.trophies)) },
  ] },
  { k: "war", label: "War", icon: "clanwar", def: ["rate", "desc"], cols: [
    { k: "hits", h: "Hits", w: 52, sort: (p) => p.war.allowed ? p.war.used / p.war.allowed - p.war.missed / 100 : -1, cell: (p) => p.war.allowed ? cell(`${p.war.used}/${p.war.allowed}`, tone(p.war.missed)) : cell("–", "dim") },
    { k: "avg", h: "Avg★", w: 46, sort: (p) => p.war.hits ? p.war.stars / p.war.hits : -1, cell: (p) => cell(p.war.hits ? fx(p.war.stars / p.war.hits, 2) : "–", p.war.hits ? "" : "dim") },
    { k: "rate", h: "3★", w: 46, sort: (p) => p.war.eqHits ? p.war.eqThree / p.war.eqHits : -1, cell: (p) => cell(p.war.eqHits ? pctF(p.war.eqThree / p.war.eqHits) : "–", p.war.eqHits ? (p.war.eqThree / p.war.eqHits >= .7 ? "good" : p.war.eqThree / p.war.eqHits < .4 ? "warn" : "") : "dim") },
    { k: "miss", h: "Miss", w: 44, wide: 1, sort: (p) => p.war.missed, cell: (p) => cell(p.war.missed || "–", p.war.missed ? "bad" : "dim") },
    { k: "wars", h: "Wars", w: 44, wide: 1, sort: (p) => p.war.wars, cell: (p) => cell(p.war.wars || "–", p.war.wars ? "" : "dim") },
    { k: "pct", h: "Avg %", w: 50, wide: 1, sort: (p) => p.war.hits ? p.war.pct / p.war.hits : -1, cell: (p) => cell(p.war.hits ? Math.round(p.war.pct / p.war.hits) + "%" : "–", p.war.hits ? "" : "dim") },
  ] },
  { k: "don", label: "Donations", icon: "clan_castle", def: ["don", "desc"], cols: [
    { k: "don", h: "Given", w: 56, sort: (p) => p.don, cell: (p) => cell(num(p.don)) },
    { k: "rcv", h: "Got", w: 56, sort: (p) => p.rcv, cell: (p) => cell(num(p.rcv), "dim2") },
    { k: "ratio", h: "Ratio", w: 46, sort: (p) => p.ratio == null ? -1 : Math.min(p.ratio, 99), cell: (p) => cell(p.ratio == null ? "–" : p.ratio === Infinity ? "∞" : fx(p.ratio, 2), p.rcv >= (S.rules.donMinRcv || 500) && p.ratio < (S.rules.donRatio || 0) ? "warn" : "") },
    { k: "prev", h: "Last", w: 56, wide: 1, sort: (p) => p.donPrev ? p.donPrev.don : -1, cell: (p) => cell(p.donPrev ? num(p.donPrev.don) : "–", "dim2") },
  ] },
  { k: "raids", label: "Raids", icon: "raid", def: ["last", "asc"], cols: [
    { k: "last", h: "Last", w: 46, sort: (p) => p.raidLast ? p.raidLast.att : -1, cell: (p) => p.raidLast ? cell(`${p.raidLast.att}/${p.raidLast.lim}`, tone(!p.raidLast.att, p.raidLast.att < (S.rules.raidMin || 6))) : cell("–", "dim") },
    { k: "skip", h: "Skip", w: 42, sort: (p) => p.raidSkipped, cell: (p) => cell(p.raidSkipped ? `${p.raidSkipped}<i>/${p.raids.filter((x) => x.here).length}</i>` : "–", p.raidSkipped ? "bad" : "dim") },
    { k: "loot", t: "Loot", h: GI("capgold"), w: 54, sort: (p) => p.raidLoot4, cell: (p) => cell(p.raidLoot4 ? short(p.raidLoot4) : "–", p.raidLoot4 ? "" : "dim") },
    { k: "now", h: "Now", w: 44, wide: 1, sort: (p) => p.raidNow ? p.raidNow.attacks : -1, cell: (p) => p.raidNow ? cell(`${p.raidNow.attacks}/${p.raidNow.lim || 6}`, p.raidNow.attacks ? "" : "warn") : cell("–", "dim") },
  ] },
  { k: "games", label: "Games", icon: "games", def: ["cur", "asc"], cols: [
    { k: "cur", h: () => seasonShort(gamesWindow().cur.season), w: 56, sort: (p) => p.gamesCur ?? -1, cell: (p) => cell(p.gamesCur == null ? "–" : num(p.gamesCur), p.gamesCur == null ? "dim" : p.gamesCur >= 4000 ? "good" : p.gamesCur < (S.rules.gamesMin || 1000) && !model().g.live ? "bad" : "") },
    { k: "prev", h: () => seasonShort(gamesWindow().prev.season), w: 56, sort: (p) => p.gamesPrev ?? -1, cell: (p) => cell(p.gamesPrev == null ? "–" : num(p.gamesPrev), p.gamesPrev == null ? "dim" : p.gamesPrev >= 4000 ? "good" : p.gamesPrev < (S.rules.gamesMin || 1000) ? "bad" : "") },
  ] },
  { k: "heroes", label: "Heroes", icon: null, img: heroImg(28000001, 18), def: ["pct", "desc"], cols: [
    ...HEROES.map(([n, k, id]) => ({ k, h: heroImg(id, 20), w: 30, sort: (p) => { const h = p.hero.list.find((x) => x.k === k); return h ? h.l : 0; },
      cell: (p) => { const h = p.hero.list.find((x) => x.k === k); return !h || !h.mx ? cell("·", "dim") : cell(h.l || "–", h.l >= h.mx ? "max" : h.l < h.mx * .85 ? "warn" : ""); } })),
    { k: "pct", h: "%", w: 40, wide: 1, sort: (p) => p.hero.pct ?? -1, cell: (p) => cell(pctF(p.hero.pct), tone(false, p.hero.pct != null && p.hero.pct < .8)) },
  ] },
  { k: "ranked", label: "Ranked", icon: null, img: tierImg(35, 18), def: ["tier", "desc"], cols: [
    { k: "tier", h: "League", w: 56, sort: (p) => (p.m.tier || 0) * 1e5 + (p.m.trophies || 0), cell: (p) => cell(`${tierImg(p.m.tier, 20)}<em>${tierShort(p.m.tier)}</em>`, "ic") },
    { k: "trophies", t: "Trophies", h: GI("trophy"), w: 50, sort: (p) => p.m.trophies || 0, cell: (p) => cell(num(p.m.trophies)) },
    { k: "status", h: "Sign-up", w: 58, sort: (p) => !p.rk ? -1 : p.rk.level === "danger" ? 3 : p.rk.level === "warn" ? 2 : p.rk.level === "info" ? 1 : 0,
      cell: (p) => !p.rk ? cell("–", "dim") : cell(p.m.tier === 36 ? "–" : rkShort(p.rk), p.rk.level === "ok" ? (p.m.tier === 36 ? "dim" : "good") : p.rk.level === "danger" ? "bad" : p.rk.level === "warn" ? "warn" : "dim2", "", p.rk.label) },
  ] },
];
function gamesShown(p) { const g = model().g; return g.live ? p.gamesCur ?? 0 : (p.gamesLast ? p.gamesLast.pts : (p.gamesLastHere ? 0 : null)); }
const isWide = () => window.innerWidth >= 760;
const lensOf = () => LENSES.find((l) => l.k === prefs.lens) || LENSES[0];

function rosterRows() {
  const M = model(), f = prefs.f || {}, q = search.trim().toLowerCase();
  const pool = f.status === "left" ? S.members.filter((m) => !m.clan) : q ? S.members.filter((m) => m.clan ? inFilter(m.clan) : true) : current();
  let list = pool.map((m) => M.P[m.tag]).filter(Boolean);
  if (q) list = list.filter((p) => p.m.name.toLowerCase().includes(q) || p.m.tag.toLowerCase().includes(q));
  if (f.th && f.th.length) list = list.filter((p) => f.th.includes(Math.max(15, p.m.th || 0)));
  if (f.role && f.role.length) list = list.filter((p) => f.role.includes(p.m.role));
  if (f.opt) list = list.filter((p) => (p.m.war_pref || "") === f.opt);
  if (f.league === "legend") list = list.filter((p) => (p.m.tier || 0) >= 34); else if (f.league === "below") list = list.filter((p) => (p.m.tier || 0) < 34);
  if (f.status === "flagged") list = list.filter((p) => p.bad);
  else if (f.status === "watch") list = list.filter((p) => p.flags.length && !p.bad);
  else if (f.status === "new") list = list.filter((p) => p.isNew);
  else if (f.status === "idle") list = list.filter((p) => p.idle >= (S.rules.idle || 7));
  else if (f.status === "strikes") list = list.filter((p) => p.strikes);
  return list;
}
const filterCount = () => { const f = prefs.f || {}; return (f.th && f.th.length ? 1 : 0) + (f.role && f.role.length ? 1 : 0) + (f.opt ? 1 : 0) + (f.league ? 1 : 0) + (f.status ? 1 : 0); };

function renderRoster() {
  const M = model(), lens = lensOf(), wide = isWide();
  const cols = lens.cols.filter((c) => wide || !c.wide).map((c) => wide ? { ...c, w: Math.max(c.w, lens.k === "heroes" ? 44 : 76) } : c);
  const srt = (prefs.sort && prefs.sort[lens.k]) || { k: lens.def[0], dir: lens.def[1] };
  const sc = lens.cols.find((c) => c.k === srt.k) || cols[0];
  let list = rosterRows();
  list.sort((a, b) => { const x = sc.sort(a), y = sc.sort(b); return (x < y ? -1 : x > y ? 1 : 0) * (srt.dir === "asc" ? 1 : -1) || (b.m.th || 0) - (a.m.th || 0) || a.m.name.localeCompare(b.m.name); });
  const all = current(), thCount = {}; for (const m of all) { const k = Math.max(15, m.th || 0); thCount[k] = (thCount[k] || 0) + 1; }
  const f = prefs.f || {}, flagged = all.filter((m) => M.P[m.tag] && M.P[m.tag].bad).length;
  const ths = Object.keys(thCount).map(Number).sort((a, b) => b - a);
  const lensBar = `<div class="chips lenses" role="tablist">${LENSES.map((l) => `<button class="fc${l.k === lens.k ? " on" : ""}" data-lens="${l.k}" role="tab" aria-selected="${l.k === lens.k}">${l.icon ? GI(l.icon) : l.img}${l.label}</button>`).join("")}</div>`;
  const quick = `<div class="chips quick">
      ${ths.map((t) => `<button class="fc sm${(f.th || []).includes(t) ? " on" : ""}" data-th="${t}">${thImg(t, 18)}<span>${t === 15 ? "≤15" : t}</span><b>${thCount[t]}</b></button>`).join("")}
      <button class="fc sm${f.status === "flagged" ? " on bad" : ""}" data-status="flagged">${GI("warning")}<b>${flagged}</b></button>
      <button class="fc sm${f.opt === "out" ? " on" : ""}" data-opt="out">${GI("optout")}<b>${all.filter((m) => m.war_pref === "out").length}</b></button>
    </div>`;
  const head = `<div class="rt-h" style="--cols:${cols.map((c) => c.w + "px").join(" ")}"><span></span><span class="c-n">${list.length}${list.length !== all.length ? `<i>/${all.length}</i>` : ""}</span>
    ${cols.map((c) => `<button class="c${c.k === sc.k ? " on " + srt.dir : ""}" data-sort="${c.k}">${typeof c.h === "function" ? c.h() : c.h}${wide && c.t ? `<span class="cl">${c.t}</span>` : ""}</button>`).join("")}</div>`;
  const rows = !S.loaded ? Array.from({ length: 10 }, () => `<div class="rr sk-r">${SK("30px", 30, 15)}<span class="sk-col">${SK("60%", 13)}${SK("40%", 10)}</span></div>`).join("")
    : list.length ? list.map((p) => rosterRow(p, cols, lens)).join("") : `<div class="empty">${S.cronAt ? "–" : "Waiting for the first data collection…"}</div>`;
  return `<div class="ctl"><label class="srch">${SEARCH_ICON}<input type="search" id="msearch" placeholder="Search" value="${esc(search)}" autocomplete="off"></label>
      <button class="fbtn${filterCount() ? " on" : ""}" data-open="filters" aria-label="Filters">${FILTER_ICON}${filterCount() ? `<b>${filterCount()}</b>` : ""}</button>
      <button class="fbtn" data-act="csv" title="Download CSV" aria-label="Download CSV">${DL_ICON}</button></div>
    ${lensBar}${quick}
    <div class="box rt" style="--cols:${cols.map((c) => c.w + "px").join(" ")}">${head}<div class="rt-b">${rows}</div></div>`;
}
function rosterRow(p, cols, lens) {
  const m = p.m, sub = m.clan ? [ROLE_SHORT[m.role], prefs.clan === "all" ? clanShort(m.clan) : "", p.tenure != null ? daysTxt(p.tenure) : ""].filter(Boolean) : [`Left ${m.left_at ? ago(m.left_at) : ""} ago`];
  const flag = p.flags.length ? `<i class="fl ${p.flags.some((x) => x.cls === "bad") ? "bad" : "warn"}" title="${esc(p.flags.map((x) => x.t).join(" · "))}">${p.flags.length}</i>` : "";
  const opt = m.war_pref === "out" ? `<img class="opt" src="assets/ui/optout.webp" alt="" title="War: out">` : "";
  const tags = isWide() && p.flags.length ? `<span class="rr-tags">${p.flags.slice(0, 3).map(tagHTML).join("")}</span>` : "";
  return `<button class="rr${m.clan ? "" : " left"}" data-member="${esc(m.tag)}"${clanVar(m.clan)}>${thImg(m.th, 30)}
    <span class="rr-i"><b><span class="nm">${esc(m.name)}</span>${opt}${isWide() ? "" : flag}${tags}</b><small>${sub.map(esc).join(" · ")}${isWide() || lens.k === "activity" ? "" : ` · <span class="${seenTone(p)}">${GI("clock", "xs")}${seenTxt(p)}</span>`}</small></span>
    ${cols.map((c) => c.cell(p)).join("")}</button>`;
}
const SEARCH_ICON = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>`;
const FILTER_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg>`;

function filterSheet() {
  const f = prefs.f || {}, all = current();
  const tc = {}; for (const m of all) { const k = Math.max(15, m.th || 0); tc[k] = (tc[k] || 0) + 1; }
  const grp = (title, body) => `<section class="msec"><h3>${title}</h3><div class="chips wrap">${body}</div></section>`;
  const tog = (attr, val, on, label, n) => `<button class="fc${on ? " on" : ""}" data-${attr}="${val}">${label}${n != null ? `<b>${n}</b>` : ""}</button>`;
  return grp("Town Hall", Object.keys(tc).map(Number).sort((a, b) => b - a).map((t) => tog("th", t, (f.th || []).includes(t), `${thImg(t, 18)}${t === 15 ? "≤15" : t}`, tc[t])).join(""))
    + grp("Role", ["leader", "coLeader", "admin", "member"].map((r) => tog("role", r, (f.role || []).includes(r), ROLE[r], all.filter((m) => m.role === r).length)).join(""))
    + grp("War", tog("opt", "in", f.opt === "in", `${GI("optin")}In`, all.filter((m) => m.war_pref === "in").length) + tog("opt", "out", f.opt === "out", `${GI("optout")}Out`, all.filter((m) => m.war_pref === "out").length))
    + grp("League", tog("league", "legend", f.league === "legend", `${tierImg(35, 18)}Legend`, all.filter((m) => (m.tier || 0) >= 34).length) + tog("league", "below", f.league === "below", "Below Legend", all.filter((m) => (m.tier || 0) < 34).length))
    + grp("Status", [["flagged", `${GI("warning")}Needs a word`], ["watch", `${GI("clock")}Watch`], ["left", `${GI("down")}Left`], ["idle", `${GI("clock")}Idle`], ["new", `${GI("people")}New`], ["strikes", `${GI("missed")}Strikes`]].map(([k, l]) => tog("status", k, f.status === k, l)).join(""))
    + `<div class="btns sticky-b"><button data-act="fclear">Clear</button><button class="primary" data-close="1">Show ${rosterRows().length}</button></div>`;
}
const DL_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/></svg>`;
// Everything in the roster as a spreadsheet file (the rows currently shown, with every lens's numbers).
function rosterCSV() {
  const rows = rosterRows(), q = (v) => { const t = String(v ?? ""); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const head = ["Name", "Tag", "Clan", "Role", "TH", "Days in family", "Last seen (days)", "Active days /30", "War hits (30d)", "War allowed (30d)", "Missed (30d)", "Avg stars", "3-star rate (same TH+)",
    "Donated", "Received", "Last raid attacks", "Raids skipped (last 4)", "Raid loot (last 4)", "Games this month", "Games last month", "Heroes % of TH max", "League", "Trophies", "War opt", "Flags"];
  const lines = rows.map((p) => { const m = p.m; return [m.name, m.tag, clanName(m.clan), ROLE[m.role] || "", m.th, p.tenure != null ? Math.floor(p.tenure) : "", fx(p.idle, 1), m.days30,
    p.war.used, p.war.allowed, p.war.missed, p.war.hits ? fx(p.war.stars / p.war.hits, 2) : "", p.war.eqHits ? Math.round(p.war.eqThree / p.war.eqHits * 100) + "%" : "",
    p.don, p.rcv, p.raidLast ? p.raidLast.att : "", p.raidSkipped, p.raidLoot4, p.gamesCur ?? "", p.gamesPrev ?? "", p.hero.pct != null ? Math.round(p.hero.pct * 100) + "%" : "",
    tierName(m.tier), m.trophies ?? "", m.war_pref || "", p.flags.map((f) => f.t).join("; ")].map(q).join(","); });
  const blob = new Blob(["\ufeff" + [head.join(","), ...lines].join("\n")], { type: "text/csv" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
  a.download = `clan-hq-${prefs.clan === "all" ? "all" : clanShort(prefs.clan).toLowerCase().replace(/\s+/g, "-")}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
