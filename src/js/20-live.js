// ---------- Live: what's happening now in each clan, and who still has to do their part ----------
function clanMeta(c) {
  const d = c.info || {}, rk = S.ranks[c.tag], mem = S.members.filter((m) => m.clan === c.tag);
  const legend = mem.filter((m) => (m.tier || 0) >= 34).length;
  const bits = [];
  if (d.warLeague) bits.push(`<span>${cwlImg(d.warLeague, 18)}${esc(d.warLeague.replace(" League", ""))}</span>`);
  if (rk && rk.rank) bits.push(`<span title="${esc(d.location ? d.location.name : "")}">${d.location && d.location.code === "AU" ? GI("au", "flag") : GI("planet")}#${rk.rank}${rk.prev && rk.prev !== rk.rank ? `<small class="${rk.prev > rk.rank ? "good" : "bad"}">${rk.prev > rk.rank ? "▲" : "▼"}${Math.abs(rk.prev - rk.rank)}</small>` : ""}</span>`);
  bits.push(`<span title="Legend League">${tierImg(35, 18)}${legend}/${mem.length}</span>`);
  return bits.join("");
}
const expanded = new Set();
function whoList(items, key) {
  // items: [{ m, right, tone }]. Long lists show 12 names and a "+N" button.
  const cut = key && items.length > 14 && !expanded.has(key), shown = cut ? items.slice(0, 12) : items;
  return `<div class="who">${shown.map((x) => `<button class="wh ${x.tone || ""}" data-member="${esc(x.m.tag)}">${thImg(x.m.th, 20)}<span class="wh-n">${esc(x.m.name)}</span><span class="wh-r">${x.right}</span></button>`).join("")}
    ${cut ? `<button class="wh more" data-more="${esc(key)}">+${items.length - 12}</button>` : ""}</div>`;
}
const copyBtn = (key, title = "Copy names") => `<button class="ib" data-copy="${esc(key)}" title="${title}" aria-label="${title}">${COPY_ICON}</button>`;
const COPY_ICON = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>`;
const COPY = {}; // key -> text, filled while rendering

function warCard(c, M) {
  const d = c.info || {}, w = d.war, mb = Object.fromEntries(S.members.map((m) => [m.tag, m]));
  if (!w || !w.clan) {
    const last = M.wReady && M.wReady.list.find((x) => x.w.clan === c.tag && x.w.state === "warEnded");
    const body = last ? (() => { const lw = last.w, miss = last.mem.filter((m) => m.allowed > m.used);
      COPY[`lastwar${c.tag}`] = miss.map((m) => `${m.name} (${m.allowed - m.used})`).join(", ");
      return `<div class="ev-sum">${resPill(lw)}<span>vs <b>${esc(lw.opp_name)}</b> · ${lw.stars}–${lw.opp_stars}</span><small>${dateFmt.format(lw.end)}</small></div>
        ${miss.length ? `<div class="ev-sub"><span class="bad">${GI("missed")}${miss.length} missed</span>${copyBtn(`lastwar${c.tag}`)}</div>${whoList(miss.map((m) => ({ m: mb[m.tag] || m, right: `<b class="bad">${m.allowed - m.used}</b>` })), `lw${c.tag}`)}` : `<div class="ev-ok">${GI("warstar")}Every attack used</div>`}`; })()
      : `<div class="ev-none">${d.warError === "private" ? "War log is private" : "–"}</div>`;
    return `<article class="ev-card"><header class="ev-h">${GI("clanwar")}<b>${d.warError === "private" ? "War" : "Last war"}</b></header>${body}</article>`;
  }
  const prep = w.state === "preparation", live = w.state === "inWar", lead = (w.clan.stars - w.opp.stars) || (w.clan.pct - w.opp.pct);
  const todo = live ? w.clan.members.map((m) => ({ m: { ...(mb[m.tag] || {}), ...m, th: m.th }, left: w.per - m.hits.length })).filter((x) => x.left > 0).sort((a, b) => a.m.pos - b.m.pos) : [];
  const ended = w.state === "warEnded";
  const missedEnd = ended ? w.clan.members.filter((m) => m.hits.length < w.per) : [];
  COPY[`war${c.tag}`] = (live ? todo.map((x) => `${x.m.name}${w.per > 1 ? ` (${x.left})` : ""}`) : missedEnd.map((m) => m.name)).join(", ");
  const left = todo.reduce((s, x) => s + x.left, 0);
  return `<article class="ev-card ${w.state}">
    <header class="ev-h">${w.kind === "cwl" ? GI("cwlicon") : GI("clanwar")}<b>${w.kind === "cwl" ? `CWL · Round ${w.round}` : "War"}</b>
      <span class="ev-t">${live ? `<i class="dot live"></i>${dur(w.end - Date.now())}` : prep ? `Starts ${dur(w.start - Date.now())}` : "Ended"}</span></header>
    <div class="score-row"><span class="sr-side">${badgeImg(w.clan.badge, 30)}</span>
      <span class="score ${prep ? "" : lead > 0 ? "win" : lead < 0 ? "lose" : ""}"><b>${w.clan.stars}</b><i>★</i><b>${w.opp.stars}</b></span>
      <span class="sr-side">${badgeImg(w.opp.badge, 30)}</span></div>
    <div class="ev-vs">vs <b>${esc(w.opp.name)}</b> · ${w.size}v${w.size}${prep ? "" : ` · ${fx(w.clan.pct)}% – ${fx(w.opp.pct)}%`}</div>
    ${live ? `<div class="ev-sub"><span>${GI("sword")}<b>${left}</b> attack${left === 1 ? "" : "s"} left</span>${todo.length ? copyBtn(`war${c.tag}`) : ""}</div>
      ${todo.length ? whoList(todo.map((x) => ({ m: x.m, right: w.per > 1 ? pips(x.left, w.per) : "" })), `w${c.tag}`) : `<div class="ev-ok">${GI("warstar")}Every attack used</div>`}` : ""}
    ${prep ? `<div class="ev-sub"><span>${GI("shield")}Lineup</span></div>${thMix(w.clan.members)}<div class="ev-sub"><span>${badgeImg(w.opp.badge, 16)}${esc(w.opp.name)}</span></div>${thMix(w.opp.members)}` : ""}
    ${ended ? (missedEnd.length ? `<div class="ev-sub"><span class="bad">${GI("missed")}${missedEnd.length} missed</span>${copyBtn(`war${c.tag}`)}</div>${whoList(missedEnd.map((m) => ({ m: { ...(mb[m.tag] || {}), ...m }, right: `<b class="bad">${w.per - m.hits.length}</b>` })), `we${c.tag}`)}` : `<div class="ev-ok">${GI("warstar")}Every attack used</div>`) : ""}
    ${w.next ? `<div class="ev-foot">Next: vs <b>${esc(w.next.opp.name)}</b> · ${dur(w.next.start - Date.now())}</div>` : ""}
  </article>`;
}
function thMix(members) {
  const n = {}; for (const m of members || []) n[m.th || 0] = (n[m.th || 0] || 0) + 1;
  return `<div class="thmix">${Object.entries(n).sort((a, b) => b[0] - a[0]).map(([th, k]) => `<span>${thImg(+th, 22)}<b>${k}</b></span>`).join("")}</div>`;
}
const resPill = (w) => w.state !== "warEnded" ? `<span class="res live">${w.state === "preparation" ? "Prep" : "Live"}</span>` : `<span class="res ${w.result}">${w.result === "win" ? "W" : w.result === "lose" ? "L" : "D"}</span>`;

function raidCard(c, M) {
  const RD = raids(), R = S.rules;
  if (!RD) return `<article class="ev-card">${SK("50%", 16)}<div class="sk-col">${SK("100%", 12)}${SK("80%", 12)}</div></article>`;
  const rw = raidWindow(), mem = S.members.filter((m) => m.clan === c.tag), live = M.weeks.find((w) => w.live);
  if (live) {
    const rows = mem.map((m) => ({ m, r: live.by[m.tag] })).map((x) => ({ ...x, att: x.r ? x.r.attacks : 0, lim: x.r ? x.r.lim : 6 }));
    const todo = rows.filter((x) => x.att < x.lim).sort((a, b) => a.att - b.att || a.m.name.localeCompare(b.m.name));
    const done = rows.length - todo.length;
    COPY[`raid${c.tag}`] = todo.map((x) => `${x.m.name} (${x.lim - x.att})`).join(", ");
    return `<article class="ev-card live">
      <header class="ev-h">${GI("raid")}<b>Raid weekend</b><span class="ev-t"><i class="dot live"></i>${dur(live.end - Date.now())}</span></header>
      <div class="bar"><i style="width:${rows.length ? Math.round(done / rows.length * 100) : 0}%"></i></div>
      <div class="ev-sub"><span><b>${done}</b>/${rows.length} done · <b>${todo.filter((x) => !x.att).length}</b> not started</span>${todo.length ? copyBtn(`raid${c.tag}`) : ""}</div>
      ${todo.length ? whoList(todo.map((x) => ({ m: x.m, right: x.att ? `<b>${x.att}</b>/${x.lim}` : `<b class="bad">0</b>/${x.lim}`, tone: x.att ? "" : "zero" })), `r${c.tag}`) : `<div class="ev-ok">${GI("raidmedal")}Everyone finished</div>`}
    </article>`;
  }
  const last = M.ended[0];
  const P = M.P, under = mem.filter((m) => P[m.tag] && P[m.tag].raidLast && P[m.tag].raidLast.start === (last && last.start) && P[m.tag].raidLast.att < (R.raidMin || 6))
    .sort((a, b) => P[a.tag].raidLast.att - P[b.tag].raidLast.att);
  COPY[`raid${c.tag}`] = under.map((m) => `${m.name} (${P[m.tag].raidLast.att}/${P[m.tag].raidLast.lim})`).join(", ");
  return `<article class="ev-card">
    <header class="ev-h">${GI("raid")}<b>Raid weekend</b><span class="ev-t">${dayFmt.format(rw.next)}</span></header>
    ${last ? `<div class="ev-sub"><span>${dateFmt.format(last.start)} · ${under.length ? `<b class="bad">${under.length}</b> under ${R.raidMin || 6}` : "all done"}</span>${under.length ? copyBtn(`raid${c.tag}`) : ""}</div>
      ${under.length ? whoList(under.map((m) => ({ m, right: `<b class="${P[m.tag].raidLast.att ? "" : "bad"}">${P[m.tag].raidLast.att}</b>/${P[m.tag].raidLast.lim}` })), `rl${c.tag}`) : `<div class="ev-ok">${GI("raidmedal")}Everyone did ${R.raidMin || 6}+</div>`}` : `<div class="ev-none">–</div>`}
  </article>`;
}

function gamesCard(c, M) {
  const g = M.g, R = S.rules, mem = S.members.filter((m) => m.clan === c.tag), P = M.P, target = R.gamesMin || 1000;
  if (g.live) {
    const rows = mem.map((m) => ({ m, pts: P[m.tag] ? P[m.tag].gamesCur || 0 : 0 })).sort((a, b) => a.pts - b.pts || a.m.name.localeCompare(b.m.name));
    const total = rows.reduce((s, x) => s + x.pts, 0), under = rows.filter((x) => x.pts < target), maxed = rows.filter((x) => x.pts >= 4000).length;
    COPY[`games${c.tag}`] = under.map((x) => `${x.m.name} (${x.pts})`).join(", ");
    return `<article class="ev-card live">
      <header class="ev-h">${GI("games")}<b>Clan games</b><span class="ev-t"><i class="dot live"></i>${dur(g.cur.end - Date.now())}</span></header>
      <div class="ev-big"><b>${num(total)}</b><small>points · ${maxed} maxed</small></div>
      <div class="ev-sub"><span><b class="${under.length ? "bad" : ""}">${under.length}</b> under ${short(target)}</span>${under.length ? copyBtn(`games${c.tag}`) : ""}</div>
      ${under.length ? whoList(under.map((x) => ({ m: x.m, right: `<b class="${x.pts ? "" : "bad"}">${num(x.pts)}</b>`, tone: x.pts ? "" : "zero" })), `g${c.tag}`) : `<div class="ev-ok">${GI("games")}Everyone past ${short(target)}</div>`}
    </article>`;
  }
  const recent = g.done && Date.now() - g.cur.end < 10 * DAY;
  if (recent) {
    const rows = mem.filter((m) => P[m.tag] && P[m.tag].gamesLastHere).map((m) => ({ m, pts: P[m.tag].gamesLast ? P[m.tag].gamesLast.pts : 0 }));
    const under = rows.filter((x) => x.pts < target).sort((a, b) => a.pts - b.pts);
    COPY[`games${c.tag}`] = under.map((x) => `${x.m.name} (${x.pts})`).join(", ");
    return `<article class="ev-card">
      <header class="ev-h">${GI("games")}<b>Clan games</b><span class="ev-t">${dateFmt.format(g.next)}</span></header>
      <div class="ev-sub"><span>${seasonShort(g.cur.season)} · ${under.length ? `<b class="bad">${under.length}</b> under ${short(target)}` : "all done"}</span>${under.length ? copyBtn(`games${c.tag}`) : ""}</div>
      ${under.length ? whoList(under.map((x) => ({ m: x.m, right: `<b class="${x.pts ? "" : "bad"}">${num(x.pts)}</b>` })), `gl${c.tag}`) : `<div class="ev-ok">${GI("games")}Everyone past ${short(target)}</div>`}
    </article>`;
  }
  return `<article class="ev-card slim"><header class="ev-h">${GI("games")}<b>Clan games</b><span class="ev-t">${dayFmt.format(g.next)}</span></header></article>`;
}

function movesCard() {
  const since = Date.now() - 3 * DAY, mb = Object.fromEntries(S.members.map((m) => [m.tag, m]));
  const ev = S.events.filter((e) => e.at > since && inFilter(e.clan) && ["join", "leave", "move"].includes(e.kind));
  const rows = mergeMoves(ev).slice(0, 10);
  return `<section class="sec"><div class="sec-h"><h2>${GI("people")}Moves</h2><span class="sec-c">3d</span><span class="sp"></span><button class="lk" data-open="log">Log</button></div>
    ${rows.length ? `<div class="box list">${rows.map((e) => moveRow(e, mb)).join("")}</div>` : `<div class="box empty">–</div>`}</section>`;
}
// A comeback swallows the leave before it: one "Back · away 2d" line instead of Left + Joined.
function mergeMoves(ev) {
  const out = [], hide = new Set();
  for (const e of ev) {
    if (hide.has(e)) continue;
    if (e.kind === "join" && awayMs(e) != null) { const lv = ev.find((x) => x.kind === "leave" && x.tag === e.tag && x.at < e.at && !hide.has(x)); if (lv) hide.add(lv); }
    out.push(e);
  }
  return out;
}
function moveRow(e, mb) {
  const m = mb[e.tag];
  const tag = e.kind === "move" ? `<span class="tag info">${esc(clanShort(e.info))} → ${esc(clanShort(e.clan))}</span>`
    : e.kind === "join" ? (awayMs(e) != null ? `<span class="tag warn">Back · ${daysTxt(awayMs(e) / DAY)}</span>` : `<span class="tag ok">Joined</span>`)
    : e.kind === "leave" ? `<span class="tag bad">Left</span>`
    : e.kind === "role" ? `<span class="tag info">${e.info.split(">").map((r) => ROLE[r] || r).join(" → ")}</span>`
    : e.kind === "th" ? `<span class="tag info">TH ${e.info.replace(">", " → ")}</span>` : `<span class="tag info">was ${esc(e.info)}</span>`;
  return `<button class="row" data-member="${esc(e.tag)}">${clanDot(e.clan)}${thImg(m && m.th, 24)}<span class="row-n">${esc(e.name)}</span>${tag}<span class="row-t">${ago(e.at)}</span></button>`;
}

function renderLive() {
  const M = model(), cl = shownClans();
  if (!S.loaded) return `<div class="sk-col">${SK("100%", 120, 16)}${SK("100%", 120, 16)}</div>`;
  if (!cl.length) return `<div class="box empty">–</div>`;
  if (!S.cronAt && !S.members.length) return `<div class="box first">${GI("clanwar", "big")}<b>Waiting for the first data collection</b><button class="primary" data-refresh>${REFRESH_ICON} Collect now</button></div>`;
  for (const k of Object.keys(COPY)) delete COPY[k];
  const P = M.P;
  const out = cl.map((c) => {
    const d = c.info || {}, mem = S.members.filter((m) => m.clan === c.tag);
    const flagged = mem.filter((m) => P[m.tag] && P[m.tag].bad).length, fresh = mem.filter((m) => P[m.tag] && P[m.tag].isNew).length, promo = mem.filter((m) => P[m.tag] && P[m.tag].promote).length;
    return `<section class="clan"${clanVar(c.tag)}>
      <header class="clan-h">${badgeImg(c.badge || d.badge, 44)}<div class="clan-i"><h2>${esc(c.name || d.name || c.tag)}</h2><div class="clan-m">${clanMeta(c)}</div></div>
        <div class="glance">
          <button class="gl ${flagged ? "bad" : ""}" data-go="review" title="Needs a word">${GI("warning")}<b>${flagged}</b><span>flagged</span></button>
          <button class="gl" data-go="review" title="New members">${GI("people")}<b>${fresh}</b><span>new</span></button>
          <button class="gl ${promo ? "good" : ""}" data-go="review" title="Ready for Elder">${GI("up")}<b>${promo}</b><span>Elder</span></button>
        </div>
        <a class="ib open" href="${gameLink(c.tag, true)}" target="_blank" rel="noopener" title="Open in game" aria-label="Open in game">${OPEN_ICON}</a></header>
      <div class="ev-grid">${warCard(c, M)}${raidCard(c, M)}${gamesCard(c, M)}</div>
    </section>`;
  }).join("");
  return out + movesCard();
}
const OPEN_ICON = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>`;
