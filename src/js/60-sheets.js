// ---------- Sheets: player, war, filters, log, rules, settings ----------
const memberCache = {};
function loadMember(tag, force) {
  if (!force && memberCache[tag] && Date.now() - memberCache[tag].at < 60000) return;
  HOST.api(`member?tag=${encodeURIComponent(tag)}`).then((d) => { memberCache[tag] = { at: Date.now(), d }; }, (e) => { memberCache[tag] = { at: Date.now(), err: e.message }; })
    .finally(() => { if (sheet && sheet.kind === "member" && sheet.tag === tag) renderSheet(); });
}
function memberSheet(tag) {
  const x = memberCache[tag], base = S.members.find((m) => m.tag === tag), M = model(), p = M.P[tag];
  const m = { ...(base || {}), ...((x && x.d && x.d.member) || {}) };
  if (!m.tag) return x && x.err ? `<div class="empty">${esc(x.err)}</div>` : `<div class="sk-col">${SK("60%", 20)}${SK("100%", 60)}${SK("100%", 120)}</div>`;
  const hero = heroInfo(m), rk = p ? p.rk : rankedStatus(m);
  const head = `<div class="ph"${clanVar(m.clan)}>${thImg(m.th, 58)}<div class="ph-i"><h2>${esc(m.name)}</h2>
      <span>${m.clan ? `${clanDot(m.clan)}${esc(clanName(m.clan))} · ${ROLE[m.role] || ""}` : `<b class="bad">Left${m.left_at ? " " + dateFmt.format(m.left_at) : ""}</b>`}</span>
      <span class="dim"><button class="tagbtn mono" data-copytag="${esc(m.tag)}">${esc(m.tag)}</button>${p && p.tenure != null ? ` · ${daysTxt(p.tenure)}${m.joined ? "" : "+"} in family` : ""}</span></div>
      <div class="ph-r">${p ? `<span class="seen ${seenTone(p)}">${GI("clock", "xs")}${seenTxt(p)}</span>` : ""}<a class="ib" href="${gameLink(m.tag)}" target="_blank" rel="noopener" title="Open in game" aria-label="Open in game">${OPEN_ICON}</a></div></div>`;
  const chips = `<div class="ph-chips">${m.tier ? `<span class="pc">${tierImg(m.tier, 22)}${esc(tierName(m.tier))}${m.trophies != null ? ` · ${num(m.trophies)}` : ""}</span>` : ""}
      ${m.war_pref ? `<span class="pc">${GI(m.war_pref === "in" ? "optin" : "optout")}War ${m.war_pref === "in" ? "in" : "out"}</span>` : ""}
      ${rk && rk.level !== "ok" ? `<span class="pc ${rk.level === "danger" ? "bad" : rk.level === "warn" ? "warn" : ""}">${tierImg(m.tier, 18)}${esc(rk.label)}</span>` : ""}
      ${m.exp ? `<span class="pc">${GI("xp")}${m.exp}</span>` : ""}</div>`;
  const flags = p && p.flags.length ? `<div class="ph-flags">${p.flags.map(tagHTML).join("")}</div>` : "";
  const compose = sheet.compose ? `<form class="compose" id="compose" data-kind="${sheet.compose}"><textarea id="ctext" rows="2" maxlength="300" placeholder="${sheet.compose === "strike" ? "Reason" : "Note"}"></textarea>
      <div class="btns"><button type="button" data-act="ccancel">Cancel</button><button class="primary ${sheet.compose === "strike" ? "danger-b" : ""}" type="submit">${sheet.compose === "strike" ? "Add strike" : "Save note"}</button></div></form>`
    : `<div class="ph-act"><button data-act="strike">${GI("warning", "xs")}Strike</button><button data-act="note">${GI("flag", "xs")}Note</button></div>`;
  const heroes = hero.list.filter((h) => h.mx || h.l).length ? `<div class="heroes">${hero.list.filter((h) => h.mx || h.l).map((h) => `<span class="hero${h.mx && h.l >= h.mx ? " max" : ""}" title="${esc(h.n)}">${heroImg(h.id, 34)}<b>${h.l || "–"}</b><small>${h.mx || ""}</small><i style="width:${h.mx ? Math.min(100, Math.round(h.l / h.mx * 100)) : 0}%"></i></span>`).join("")}</div>` : "";
  const w = p ? p.war : null;
  const tiles = p ? `<div class="tiles">
      <div class="tile"><span>${GI("clanwar", "xs")}War · 30d</span><b class="${p.war.missed ? "bad" : ""}">${w.allowed ? `${w.used}/${w.allowed}` : "–"}</b><small>${w.hits ? `${fx(w.stars / w.hits, 2)}★ · ${pctF(w.eqHits ? w.eqThree / w.eqHits : null)} 3★` : ""}</small></div>
      <div class="tile"><span>${GI("clan_castle", "xs")}Donations</span><b>${short(p.don)}</b><small>got ${short(p.rcv)}${p.donPrev ? ` · last ${short(p.donPrev.don)}` : ""}</small></div>
      <div class="tile"><span>${GI("raid", "xs")}Raids</span><b class="${p.raidLast && p.raidLast.att < (S.rules.raidMin || 6) ? "warn" : ""}">${p.raidLast ? `${p.raidLast.att}/${p.raidLast.lim}` : "–"}</b><small class="rboxes">${p.raids.map((r) => `<i class="${!r.here ? "na" : !r.r ? "bad" : r.r.attacks >= (S.rules.raidMin || 6) ? "ok" : "warn"}" title="${dateFmt.format(r.start)}${r.r ? ` · ${r.r.attacks}/${r.r.lim}` : ""}"></i>`).join("")}</small></div>
      <div class="tile"><span>${GI("games", "xs")}Clan games</span><b>${p.gamesCur != null ? num(p.gamesCur) : p.gamesPrev != null ? num(p.gamesPrev) : "–"}</b><small>${p.gamesCur != null ? seasonShort(model().g.cur.season) : p.gamesPrev != null ? seasonShort(model().g.prev.season) : ""}${p.gamesCur != null && p.gamesPrev != null ? ` · ${seasonShort(model().g.prev.season)} ${num(p.gamesPrev)}` : ""}</small></div>
      <div class="tile"><span>${GI("clock", "xs")}Active days</span><b>${m.days30 ?? (base && base.days30) ?? "–"}<i>/30</i></b><small>${p.seen ? timeFmt.format(p.seen) : ""}</small></div>
      <div class="tile"><span>${GI("warstar", "xs")}War stars</span><b>${num(m.war_stars)}</b><small>${m.attack_wins != null ? `${num(m.attack_wins)} attack wins` : ""}</small></div>
    </div>` : "";
  if (!x || !x.d) return head + chips + flags + compose + heroes + tiles + `<div class="sk-col" style="margin-top:14px">${SK("100%", 40)}${SK("100%", 100)}</div>`;
  const d = x.d;
  const set = new Set(d.days), cells = [], today = dayStart(Date.now()), track = dayStart(m.first_seen || today);
  for (let t = today - 90 * DAY; t <= today; t += DAY) { const k = new Date(t + 12 * HOUR).toISOString().slice(0, 10); cells.push(`<i class="${set.has(k) ? "on" : t < track ? "na" : ""}" title="${dateFmt.format(t)}"></i>`); }
  const act = `<section class="psec"><h3>${GI("clock", "xs")}Activity</h3><div class="heat">${cells.join("")}</div></section>`;
  const hitsBy = {}; for (const h of d.hits) (hitsBy[h.war_id] = hitsBy[h.war_id] || []).push(h);
  const warsHTML = d.wars.length ? `<div class="mwars">${d.wars.slice(0, 20).map((w) => { const hs = (hitsBy[w.id] || []).sort((a, b) => a.ord - b.ord), miss = w.state === "warEnded" ? w.allowed - w.used : 0;
    return `<button class="mw" data-war="${esc(w.id)}"${clanVar(w.clan)}>${resPill(w)}<span class="mw-i"><b>vs ${esc(w.opp_name)}</b><small>${warLabel(w)} · ${dateFmt.format(w.end)}</small></span>
      <span class="mw-h">${hs.map((h) => { const dd = h.def_th && w.th ? h.def_th - w.th : 0; return `<span class="hit">${stars(h.stars)}<small>${Math.round(h.pct)}%</small>${dd ? `<small class="${dd > 0 ? "good" : "warn"}">${dd > 0 ? "▲" : "▼"}${h.def_th}</small>` : ""}</span>`; }).join("")}${miss > 0 ? `<span class="hit miss">${GI("missed", "xs")}missed${miss > 1 ? ` ×${miss}` : ""}</span>` : ""}${w.state === "inWar" && w.allowed > w.used ? `<span class="hit todo">${w.allowed - w.used} left</span>` : ""}</span></button>`; }).join("")}</div>` : `<div class="empty">–</div>`;
  const gamesHTML = d.games.length ? `<div class="gm">${d.games.slice(0, 6).map((g) => `<span class="${g.pts >= 4000 ? "max" : g.pts < (S.rules.gamesMin || 1000) ? "bad" : ""}"><small>${seasonShort(g.season)}</small><b>${num(g.pts)}</b></span>`).join("")}</div>` : "";
  const raidsHTML = d.raids.length ? `<div class="gm">${d.raids.slice(0, 8).map((r) => `<span class="${r.attacks >= (S.rules.raidMin || 6) ? "" : r.attacks ? "warn" : "bad"}"${clanVar(r.clan)}><small>${dateFmt.format(r.start)}</small><b>${r.attacks}/${r.lim}</b><em>${short(r.looted)}</em></span>`).join("")}</div>` : "";
  const notesHTML = d.notes.length ? `<div class="notes">${d.notes.map((n) => `<div class="note ${n.kind}">${n.kind === "strike" ? GI("warning", "xs") : GI("flag", "xs")}<div><b>${n.kind === "strike" ? "Strike" : "Note"}</b>${n.text ? ` · ${esc(n.text)}` : ""}<small>${esc(n.author || "")} · ${dateFmt.format(n.at)}</small></div><button class="ib xs" data-delnote="${n.id}" aria-label="Delete">✕</button></div>`).join("")}</div>` : "";
  const EVK = { join: "Joined", leave: "Left", move: "Moved", role: "Role", th: "Town Hall", name: "Renamed" };
  const evInfo = (e) => e.kind === "move" ? `${esc(clanShort(e.info))} → ${esc(clanShort(e.clan))}` : e.kind === "role" ? e.info.split(">").map((r) => ROLE[r] || r).join(" → ") : e.kind === "th" ? e.info.replace(">", " → ") : e.kind === "name" ? `was ${esc(e.info)}` : esc(clanShort(e.clan));
  const hist = d.events.length ? `<div class="mhist">${d.events.map((e) => `<div class="mhe">${clanDot(e.clan)}<b>${awayMs(e) != null ? "Back" : EVK[e.kind] || e.kind}</b><span>${awayMs(e) != null ? `away ${daysTxt(awayMs(e) / DAY)}` : evInfo(e)}</span><small>${dateFmt.format(e.at)}</small></div>`).join("")}</div>` : "";
  return head + chips + flags + compose + heroes + tiles + notesHTML + act
    + `<section class="psec"><h3>${GI("clanwar", "xs")}Wars</h3>${warsHTML}</section>`
    + (raidsHTML ? `<section class="psec"><h3>${GI("raid", "xs")}Raids</h3>${raidsHTML}</section>` : "")
    + (gamesHTML ? `<section class="psec"><h3>${GI("games", "xs")}Clan games</h3>${gamesHTML}</section>` : "")
    + (hist ? `<section class="psec"><h3>${GI("people", "xs")}History</h3>${hist}</section>` : "");
}

function logSheet() {
  const kinds = [["all", "All"], ["join", "Joined"], ["leave", "Left"], ["back", "Back"], ["move", "Moved"], ["role", "Role"], ["th", "TH"]];
  const k = sheet.kind2 || "all", mb = Object.fromEntries(S.members.map((m) => [m.tag, m]));
  let ev = S.events.filter((e) => inFilter(e.clan));
  ev = mergeMoves(ev);
  if (k === "back") ev = ev.filter((e) => e.kind === "join" && awayMs(e) != null);
  else if (k === "join") ev = ev.filter((e) => e.kind === "join" && awayMs(e) == null);
  else if (k !== "all") ev = ev.filter((e) => e.kind === k);
  return `<div class="chips wrap">${kinds.map(([v, l]) => `<button class="fc sm${k === v ? " on" : ""}" data-logkind="${v}">${l}</button>`).join("")}</div>
    ${ev.length ? `<div class="list">${ev.slice(0, 400).map((e) => moveRow(e, mb).replace('class="row-t">' + ago(e.at), 'class="row-t">' + dateFmt.format(e.at))).join("")}</div>` : `<div class="empty">–</div>`}`;
}

const RULE_FIELDS = [
  ["idle", "clock", "Idle after", "days"], ["missMin", "missed", "Missed attacks", "or more"], ["missDays", "clanwar", "…within", "days"],
  ["raidMin", "raidatk", "Raid attacks", "per weekend"], ["gamesMin", "games", "Clan games", "points"],
  ["donRatio", "clan_castle", "Donation ratio below", "0 = off"], ["donMinRcv", "clan_castle", "…once received", "troops"],
  ["strikeDays", "warning", "Strikes last", "days"], ["newDays", "people", "New for", "days"],
  ["promoteDays", "up", "Elder: in family", "days"], ["promoteDon", "up", "Elder: donated", "this season"], ["promoteActive", "up", "Elder: active", "of 30 days"],
];
function rulesSheet() {
  const R = S.rules || {};
  return `<form id="rulesform" class="rulesform">${RULE_FIELDS.map(([k, i, l, u]) => `<label class="rf">${GI(i, "xs")}<span>${l}</span><input type="number" inputmode="decimal" step="any" min="0" name="${k}" value="${esc(R[k])}"><small>${u}</small></label>`).join("")}
    <label class="rf tg">${tierImg(35, 18)}<span>Ranked sign-up warnings</span><input type="checkbox" name="ranked"${R.ranked ? " checked" : ""}></label>
    <div class="btns sticky-b"><button type="button" data-act="rulesreset">Defaults</button><button class="primary" type="submit">Save</button></div></form>`;
}

const THEME_ICON = /*@@THEMEICONS@@*/;
const SKINS = [["black", "Avengers Black", "#0b0b0d", "dark"], ["charcoal", "City Charcoal", "#232427", "dark"], ["delixir", "Midnight City", "#2c2550", "dark"], ["neon", "Neon Cyan", "#1b1e23", "dark"], ["frost", "Frost of Zen", "#d6e6f4", "light"], ["elixir", "Shimmering Amethyst", "#f4f4f8", "light"]];
function applySkin() {
  const r = document.documentElement, k = SKINS.find((x) => x[0] === prefs.skin) || SKINS[0];
  if (k[0] === "elixir") r.removeAttribute("data-skin"); else r.setAttribute("data-skin", k[0]);
  r.setAttribute("data-theme", k[3]); r.toggleAttribute("data-nobg", !!prefs.noBg || k[0] === "black");
  const c = prefs.clan !== "all" ? clanColor(prefs.clan) : "#8b5cf6";
  r.style.setProperty("--clan-accent", c); r.style.setProperty("--clan-on", onColor(c));
}
let pwForm = false, addMsg = "", addBusy = false;
function menuSheet() {
  const skin = (SKINS.find((x) => x[0] === prefs.skin) || SKINS[0])[0], inst = HOST.installState();
  const icon = (k) => THEME_ICON[k] || `<i style="background:var(--clan-accent)"></i>`;
  return `<section class="msec"><h3>Theme</h3>
      <div class="swatches" role="group" aria-label="Theme">${SKINS.map(([k, l, bg]) => `<button class="swatch" data-skin="${k}" aria-pressed="${skin === k}"><span class="sw" style="background:${bg}">${icon(k)}</span>${l}</button>`).join("")}</div>
      ${skin !== "black" ? `<label class="tgl"><span>Theme Background</span><input type="checkbox" role="switch" data-pref="noBg"${prefs.noBg ? "" : " checked"}><i></i></label>` : ""}</section>
    <section class="msec"><h3>Clans</h3>
      <div class="clist">${S.clans.map((c) => `<div class="crow"${clanVar(c.tag)}>${badgeImg(c.badge || (c.info && c.info.badge), 32)}<span class="cr-i"><b>${esc(c.name || c.tag)}</b><small class="mono">${esc(c.tag)}${c.polled ? ` · ${ago(c.polled)}` : ""}</small></span>
        <label class="sw2"><input type="checkbox" role="switch" data-clanactive="${esc(c.tag)}"${c.active ? " checked" : ""}><i></i></label>
        <button class="ib rm" data-clanrm="${esc(c.tag)}" aria-label="Remove ${esc(c.name)}" title="Remove">✕</button></div>`).join("")}</div>
      <form id="addclan" class="addclan" autocomplete="off"><input type="text" id="addtag" placeholder="#CLANTAG" autocapitalize="characters" spellcheck="false"><button class="primary" type="submit"${addBusy ? " disabled" : ""}>${addBusy ? "…" : "Add"}</button></form>
      ${addMsg ? `<p class="msg err">${esc(addMsg)}</p>` : ""}${S.hasKey ? "" : `<p class="msg err">COC_API_KEY missing</p>`}
      <p class="dim small">${S.cronAt ? `Updated ${timeFmt.format(S.cronAt)}` : "Not collected yet"}</p></section>
    <section class="msec"><h3>Rules</h3><button class="rules" data-open="rules">${rulesLine().replace(/^<button[^>]*>|<\/button>$/g, "")}</button></section>
    <section class="msec"><h3>Account</h3>
      ${inst === "ios" ? `<p class="dim small">Share → Add to Home Screen</p>` : ""}
      ${pwForm ? `<form id="pwform" class="pwform" autocomplete="off">
          <label>Current password<input type="password" id="pwold" autocomplete="current-password"></label>
          <label>New password<input type="password" id="pwnew" minlength="8" autocomplete="new-password"></label>
          <div class="btns"><button class="primary" type="submit">Save password</button><button type="button" data-act="pwcancel">Cancel</button></div></form>`
        : `<div class="btns">${inst === "ready" ? `<button class="primary" data-act="install">Install app</button>` : ""}<button data-act="pw">Change password</button><button class="danger" data-act="signout">Sign out</button></div>`}</section>`;
}

function renderSheet() {
  const root = $("sheetroot");
  if (!sheet) { root.innerHTML = ""; document.documentElement.classList.remove("sheet-on"); return; }
  const prevList = root.querySelector(".list.sl"), scroll = prevList ? prevList.scrollTop : 0;
  const k = sheet.kind;
  const title = k === "menu" ? `<div class="mewho"><span class="hq-me big" aria-hidden="true">${esc(((S.me && S.me.username) || "?").charAt(0).toUpperCase())}</span><b>${esc((S.me && S.me.username) || "")}</b></div>`
    : k === "filters" ? `<h2 class="sh-t">${FILTER_ICON}Filters</h2>` : k === "log" ? `<h2 class="sh-t">${GI("people")}Moves</h2>` : k === "rules" ? `<h2 class="sh-t">${GI("warning")}Rules</h2>` : "";
  const inner = k === "menu" ? menuSheet() : k === "war" ? warSheet(sheet.id) : k === "filters" ? filterSheet() : k === "log" ? logSheet() : k === "rules" ? rulesSheet() : memberSheet(sheet.tag);
  root.innerHTML = `<div class="scrim" data-close="1"></div>
    <div class="sheet hq-sheet sh-${k}" role="dialog" aria-modal="true">
      <div class="sh">${sheet.back ? `<button class="ib back" data-back aria-label="Back">‹</button>` : ""}${title}<span class="sp"></span><button class="done" data-close="1">Done</button></div>
      <div class="list sl">${inner}</div></div>`;
  const l = root.querySelector(".list.sl"); if (l && sheet.keepScroll) l.scrollTop = scroll;
  sheet.keepScroll = true;
  document.documentElement.classList.add("sheet-on");
  const ct = $("ctext"); if (ct && sheet.focusCompose) { ct.focus(); sheet.focusCompose = false; }
}
function openSheet(s) {
  s.back = sheet && (sheet.kind === "member" || sheet.kind === "war") && (s.kind === "member" || s.kind === "war") ? sheet : null;
  if (s.back) s.back.keepScroll = false;
  sheet = s; if (s.kind === "member") loadMember(s.tag); renderSheet();
}
