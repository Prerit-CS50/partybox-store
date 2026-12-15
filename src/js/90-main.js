// ---------- Frame: app bar, clan switcher, tabs ----------
const TABS = [["live", "Live", "clanwar"], ["roster", "Roster", "people"], ["war", "War", "war"], ["review", "Review", "warning"]];
const LOGO = `/*@@LOGO@@*/`;
const REFRESH_ICON = `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 8A5.5 5.5 0 1 1 11.9 4"/><path d="M13.5 2.5V5.5H10.5"/></svg>`;
function appBar() {
  const M = S.loaded ? model() : null, flagged = M ? current().filter((m) => M.P[m.tag] && M.P[m.tag].bad).length : 0;
  return `<header class="hq-bar"><a class="hq-brand" href="#" aria-label="Clan HQ"><span class="hq-logo">${LOGO}</span><b>Clan HQ</b></a>
    <nav class="hq-tabs" role="tablist">${TABS.map(([k, l]) => `<button role="tab" data-tab="${k}" aria-selected="${prefs.tab === k}">${l}${k === "review" && flagged ? `<i class="nb">${flagged}</i>` : ""}</button>`).join("")}</nav>
    <span class="hq-act"><button class="ib refresh${refreshing ? " spin" : ""}" data-refresh aria-label="Refresh" title="${S.cronAt ? "Updated " + timeFmt.format(S.cronAt) : "Refresh"}">${REFRESH_ICON}<small>${S.cronAt ? ago(S.cronAt) : ""}</small></button>
    <button class="hq-me" data-menu aria-label="Settings" title="Settings">${esc(((S.me && S.me.username) || "?").charAt(0).toUpperCase())}</button></span></header>`;
}
function bottomNav() {
  const M = S.loaded ? model() : null, flagged = M ? current().filter((m) => M.P[m.tag] && M.P[m.tag].bad).length : 0;
  const c = S.clans.find((x) => x.tag === prefs.clan) || activeClans()[0], badge = c && (c.badge || (c.info && c.info.badge));
  const icon = (k, i) => k === "live" && badge ? `<img class="gi" src="${esc(badge)}" alt="" aria-hidden="true">` : GI(i);
  return `<nav class="hq-nav" role="tablist">${TABS.map(([k, l, i]) => `<button role="tab" data-tab="${k}" aria-selected="${prefs.tab === k}">${icon(k, i)}<span>${l}</span>${k === "review" && flagged ? `<i class="nb">${flagged}</i>` : ""}</button>`).join("")}</nav>`;
}
function clanBar() {
  const cl = activeClans();
  if (cl.length < 2) return "";
  const n = (tag) => S.members.filter((m) => m.clan && (tag === "all" || m.clan === tag)).length;
  return `<nav class="hq-clans" aria-label="Clan">
    <button class="cf" data-clan="all" aria-pressed="${prefs.clan === "all"}"><span class="cf-all">${cl.slice(0, 3).map((c) => badgeImg(c.badge || (c.info && c.info.badge), 18)).join("")}</span><span class="cf-n">All</span><b>${n("all")}</b></button>
    ${cl.map((c) => `<button class="cf" data-clan="${esc(c.tag)}" aria-pressed="${prefs.clan === c.tag}"${clanVar(c.tag)}>${badgeImg(c.badge || (c.info && c.info.badge), 22)}<span class="cf-n">${esc(clanShort(c.tag))}</span><b>${n(c.tag)}</b></button>`).join("")}
  </nav>`;
}

function render() {
  applySkin();
  const app = $("app");
  const fe = document.activeElement, focus = fe && fe.id === "msearch" ? [fe.selectionStart] : null;
  const scX = {}; app.querySelectorAll(".chips").forEach((c, i) => scX[i] = c.scrollLeft);
  const body = S.err && !S.clans.length ? `<div class="box empty">${esc(S.err)}</div>`
    : prefs.tab === "roster" ? renderRoster() : prefs.tab === "war" ? renderWar() : prefs.tab === "review" ? renderReview() : renderLive();
  app.innerHTML = appBar() + clanBar() + `<main class="hq-main tab-${prefs.tab}">${body}</main>` + bottomNav();
  app.querySelectorAll(".chips").forEach((c, i) => { if (scX[i]) c.scrollLeft = scX[i]; });
  if (focus) { const s = $("msearch"); s.focus(); try { s.setSelectionRange(focus[0], focus[0]); } catch {} }
  if (sheet) renderSheet();
}

// ---------- Events ----------
const toggleIn = (arr, v) => { const a = Array.isArray(arr) ? [...arr] : []; const i = a.indexOf(v); if (i >= 0) a.splice(i, 1); else a.push(v); return a; };
function setFilter(fn) { prefs.f = { ...(prefs.f || {}) }; fn(prefs.f); savePrefs(); render(); }
document.addEventListener("click", async (e) => {
  const t = e.target;
  const tab = t.closest("[data-tab]"); if (tab) { prefs.tab = tab.dataset.tab; savePrefs(); render(); window.scrollTo(0, 0); return; }
  const go = t.closest("[data-go]"); if (go) { prefs.tab = go.dataset.go; savePrefs(); render(); window.scrollTo(0, 0); return; }
  const cf = t.closest("[data-clan]"); if (cf) { prefs.clan = cf.dataset.clan; savePrefs(); ver++; render(); return; }
  const ln = t.closest("[data-lens]"); if (ln) { prefs.lens = ln.dataset.lens; savePrefs(); render(); return; }
  const so = t.closest("[data-sort]");
  if (so) { const L = lensOf(), cur = (prefs.sort && prefs.sort[L.k]) || { k: L.def[0], dir: L.def[1] };
    prefs.sort = { ...(prefs.sort || {}), [L.k]: cur.k === so.dataset.sort ? { k: cur.k, dir: cur.dir === "asc" ? "desc" : "asc" } : { k: so.dataset.sort, dir: "desc" } }; savePrefs(); render(); return; }
  const ss = t.closest("[data-statsort]");
  if (ss) { const cur = prefs.statSort || { k: "rate", dir: "desc" }; prefs.statSort = cur.k === ss.dataset.statsort ? { k: cur.k, dir: cur.dir === "asc" ? "desc" : "asc" } : { k: ss.dataset.statsort, dir: "desc" }; savePrefs(); render(); return; }
  const th = t.closest("[data-th]"); if (th) { setFilter((f) => f.th = toggleIn(f.th, +th.dataset.th)); return; }
  const ro = t.closest("[data-role]"); if (ro) { setFilter((f) => f.role = toggleIn(f.role, ro.dataset.role)); return; }
  const op = t.closest("[data-opt]"); if (op) { setFilter((f) => f.opt = f.opt === op.dataset.opt ? "" : op.dataset.opt); return; }
  const lg = t.closest("[data-league]"); if (lg) { setFilter((f) => f.league = f.league === lg.dataset.league ? "" : lg.dataset.league); return; }
  const st = t.closest("[data-status]"); if (st) { setFilter((f) => f.status = f.status === st.dataset.status ? "" : st.dataset.status); return; }
  const wv = t.closest("[data-warview]"); if (wv) { prefs.warView = wv.dataset.warview; savePrefs(); render(); return; }
  const wk = t.closest("[data-warkind]"); if (wk) { prefs.warKind = wk.dataset.warkind; savePrefs(); render(); return; }
  const sk = t.closest("[data-statkind]"); if (sk) { prefs.statKind = sk.dataset.statkind; savePrefs(); render(); return; }
  const sd = t.closest("[data-statdays]"); if (sd) { prefs.statDays = +sd.dataset.statdays; savePrefs(); render(); return; }
  if (t.closest("[data-statcur]")) { prefs.statCur = !prefs.statCur; savePrefs(); render(); return; }
  const cs = t.closest("[data-cwlseason]"); if (cs) { prefs.cwlSeason = cs.dataset.cwlseason; savePrefs(); render(); return; }
  const lk = t.closest("[data-logkind]"); if (lk) { sheet.kind2 = lk.dataset.logkind; sheet.keepScroll = false; renderSheet(); return; }
  const mo = t.closest("[data-more]"); if (mo) { expanded.add(mo.dataset.more); render(); return; }
  const cp = t.closest("[data-copy]"); if (cp) { const txt = COPY[cp.dataset.copy]; if (txt) copyText(txt); return; }
  const ctg = t.closest("[data-copytag]"); if (ctg) { copyText(ctg.dataset.copytag); return; }
  if (t.closest("[data-close]")) { sheet = null; renderSheet(); return; }
  if (t.closest("[data-back]")) { sheet = sheet.back; renderSheet(); return; }
  const sk2 = t.closest("[data-strike]"); if (sk2) { openSheet({ kind: "member", tag: sk2.dataset.strike, compose: "strike", focusCompose: true }); return; }
  const mb = t.closest("[data-member]"); if (mb) { openSheet({ kind: "member", tag: mb.dataset.member }); return; }
  const wb = t.closest("[data-war]"); if (wb) { openSheet({ kind: "war", id: wb.dataset.war }); return; }
  const opn = t.closest("[data-open]"); if (opn) { openSheet({ kind: opn.dataset.open }); return; }
  if (t.closest("[data-menu]")) { addMsg = ""; pwForm = false; openSheet({ kind: "menu" }); return; }
  if (t.closest("[data-refresh]")) {
    if (refreshing) return; refreshing = true; render();
    try { const r = await HOST.api("refresh", { method: "POST" }); if (r && r.skipped) toast("Just updated"); } catch (err) { toast(err.message); }
    for (const k of Object.keys(cache)) delete cache[k];
    refreshing = false; await loadState(); return;
  }
  const sw = t.closest(".swatch[data-skin]"); if (sw) { prefs.skin = sw.dataset.skin; savePrefs(); applySkin(); renderSheet(); return; }
  const dn = t.closest("[data-delnote]");
  if (dn) { if (!confirm("Delete this?")) return; try { await HOST.api("notes/delete", { method: "POST", body: JSON.stringify({ id: +dn.dataset.delnote }) }); loadMember(sheet.tag, true); await loadState(); } catch (err) { toast(err.message); } return; }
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
    if (a === "strike" || a === "note") { sheet.compose = a; sheet.focusCompose = true; renderSheet(); }
    if (a === "ccancel") { sheet.compose = null; renderSheet(); }
    if (a === "fclear") { prefs.f = {}; savePrefs(); render(); }
    if (a === "csv") rosterCSV();
    if (a === "rulesreset") { S.rules = { ...S.defaults }; sheet.keepScroll = true; renderSheet(); }
  }
});
document.addEventListener("change", async (e) => {
  const p = e.target.closest("input[data-pref]"); if (p) { prefs[p.dataset.pref] = !p.checked; savePrefs(); applySkin(); return; }
  const ca = e.target.closest("input[data-clanactive]");
  if (ca) { try { await HOST.api("clans/update", { method: "POST", body: JSON.stringify({ tag: ca.dataset.clanactive, active: ca.checked }) }); await loadState(); } catch (err) { toast(err.message); } }
});
document.addEventListener("input", (e) => { if (e.target.id === "msearch") { search = e.target.value; render(); } });
document.addEventListener("submit", async (e) => {
  const id = e.target.id;
  if (id === "addclan") {
    e.preventDefault(); const tag = $("addtag").value.trim(); if (!tag) return;
    addBusy = true; addMsg = ""; renderSheet();
    try { const r = await HOST.api("clans/add", { method: "POST", body: JSON.stringify({ tag }) }); toast(`${r.clan.name} added`); await loadState(); }
    catch (err) { addMsg = err.message; }
    addBusy = false; renderSheet(); return;
  }
  if (id === "pwform") {
    e.preventDefault();
    const r = await HOST.changePassword($("pwold").value, $("pwnew").value);
    if (r.ok) { pwForm = false; renderSheet(); toast("Password changed"); } else toast(r.error || "Couldn't change password");
    return;
  }
  if (id === "compose") {
    e.preventDefault();
    const kind = e.target.dataset.kind, text = $("ctext").value.trim();
    try { await HOST.api("notes/add", { method: "POST", body: JSON.stringify({ tag: sheet.tag, kind, text }) }); sheet.compose = null; toast(kind === "strike" ? "Strike added" : "Note saved"); loadMember(sheet.tag, true); await loadState(); }
    catch (err) { toast(err.message); }
    return;
  }
  if (id === "rulesform") {
    e.preventDefault();
    const fd = new FormData(e.target), body = {};
    for (const [k] of RULE_FIELDS) body[k] = fd.get(k);
    body.ranked = fd.get("ranked") ? 1 : 0;
    try { const r = await HOST.api("rules", { method: "POST", body: JSON.stringify(body) }); S.rules = r.rules; ver++; toast("Rules saved"); sheet = null; renderSheet(); render(); }
    catch (err) { toast(err.message); }
  }
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && sheet) { sheet = null; renderSheet(); } });
let rsz = null; window.addEventListener("resize", () => { clearTimeout(rsz); rsz = setTimeout(() => { if (!document.activeElement || document.activeElement.tagName !== "INPUT") render(); }, 150); });

// Live data: reload every minute while open; wars/raids every 5 minutes.
setInterval(() => {
  if (document.visibilityState !== "visible") return;
  const busy = document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName);
  for (const k of Object.keys(cache)) if (cache[k] && cache[k].at && Date.now() - cache[k].at > 5 * MIN && !busy) delete cache[k];
  if (!busy && !(sheet && sheet.compose)) loadState();
}, 60000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") loadState(); });

applySkin();
render();
HOST.me().then((me) => { S.me = me; loadState(); });
