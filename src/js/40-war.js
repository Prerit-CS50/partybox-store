// ---------- War: log, CWL seasons (for bonus picks), player stats ----------
const warLabel = (w) => w.kind === "cwl" ? `CWL R${w.round || "?"}` : "War";

function renderWar() {
  const v = prefs.warView || "log";
  const seg = `<div class="seg wide" role="tablist">${[["log", "Wars"], ["cwl", "CWL"], ["stats", "Players"]].map(([k, l]) => `<button data-warview="${k}" aria-pressed="${v === k}">${l}</button>`).join("")}</div>`;
  return seg + (v === "cwl" ? renderCwl() : v === "stats" ? renderStats() : renderLog());
}

function renderLog() {
  const W = wars();
  const kinds = `<div class="chips">${[["all", "All"], ["war", "War"], ["cwl", "CWL"]].map(([k, l]) => `<button class="fc sm${prefs.warKind === k ? " on" : ""}" data-warkind="${k}">${k === "war" ? GI("clanwar") : k === "cwl" ? GI("cwlicon") : ""}${l}</button>`).join("")}</div>`;
  if (!W) return kinds + skList(6);
  if (W.err) return kinds + `<div class="box empty">${esc(W.err)}</div>`;
  const list = W.list.filter((x) => inFilter(x.w.clan) && (prefs.warKind === "all" || x.w.kind === prefs.warKind));
  const ended = list.filter((x) => x.w.state === "warEnded"), rec = { win: 0, lose: 0, draw: 0 };
  ended.forEach((x) => rec[x.w.result] = (rec[x.w.result] || 0) + 1);
  const rows = list.map((x) => { const w = x.w, miss = w.state === "warEnded" ? x.mem.reduce((s, m) => s + Math.max(0, m.allowed - m.used), 0) : 0;
    return `<button class="wr" data-war="${esc(w.id)}"${clanVar(w.clan)}>${resPill(w)}${badgeImg(w.opp_badge, 26)}
      <span class="wr-i"><b>${esc(w.opp_name)}</b><small>${prefs.clan === "all" ? esc(clanShort(w.clan)) + " · " : ""}${warLabel(w)} · ${w.size}v${w.size} · ${dateFmt.format(w.end || w.prep)}</small></span>
      <span class="wr-s"><b>${w.stars}</b><i>–</i><b>${w.opp_stars}</b><small>${Math.round(w.pct)}%${miss ? ` · <em>${miss} miss</em>` : ""}</small></span></button>`; }).join("");
  return kinds + `<div class="sum-line"><span class="good">${rec.win}W</span><span class="bad">${rec.lose}L</span>${rec.draw ? `<span>${rec.draw}D</span>` : ""}<span class="dim">· 100 days</span></div>`
    + (rows ? `<div class="box list">${rows}</div>` : `<div class="box empty">–</div>`);
}
const skList = (n) => `<div class="box list">${Array.from({ length: n }, () => `<div class="row">${SK("26px", 26, 13)}<span class="sk-col" style="flex:1">${SK("50%", 13)}${SK("30%", 10)}</span></div>`).join("")}</div>`;

// CWL: one grid per clan per season: who attacked each round and how many stars. Sorted for bonus picks.
function renderCwl() {
  const seasons = [...new Set((S.cwlSeasons || []).filter((x) => inFilter(x.clan)).map((x) => x.season))].sort().reverse();
  if (!seasons.length) return `<div class="box empty">${GI("cwlicon")} –</div>`;
  if (!seasons.includes(prefs.cwlSeason)) prefs.cwlSeason = seasons[0];
  const seg = `<div class="chips">${seasons.slice(0, 6).map((s) => `<button class="fc sm${prefs.cwlSeason === s ? " on" : ""}" data-cwlseason="${s}">${seasonShort(s)}${s.slice(0, 4) !== String(new Date().getFullYear()) ? ` '${s.slice(2, 4)}` : ""}</button>`).join("")}</div>`;
  const D = need("cwl", prefs.cwlSeason);
  if (!D) return seg + skList(8);
  if (D.err) return seg + `<div class="box empty">${esc(D.err)}</div>`;
  const byClan = {};
  for (const x of D.list) if (inFilter(x.w.clan)) (byClan[x.w.clan] = byClan[x.w.clan] || []).push(x);
  const clans = S.clans.filter((c) => byClan[c.tag]);
  if (!clans.length) return seg + `<div class="box empty">–</div>`;
  return seg + clans.map((c) => cwlGrid(c, byClan[c.tag].sort((a, b) => (a.w.round || 0) - (b.w.round || 0)))).join("");
}
function cwlGrid(c, list) {
  const rounds = Math.max(7, ...list.map((x) => x.w.round || 0)), byRound = {};
  for (const x of list) byRound[x.w.round] = x;
  const mb = Object.fromEntries(S.members.map((m) => [m.tag, m]));
  const P = {};
  for (const x of list) {
    const hitsBy = {}; for (const h of x.hits) hitsBy[h.tag] = h;
    for (const m of x.mem) {
      const p = P[m.tag] || (P[m.tag] = { tag: m.tag, name: m.name, th: m.th, r: {}, stars: 0, pct: 0, used: 0, in: 0, miss: 0, three: 0 });
      const h = hitsBy[m.tag], ended = x.w.state === "warEnded";
      p.in++; p.th = m.th || p.th; p.name = m.name;
      if (h) { p.r[x.w.round] = { s: h.stars, pct: h.pct, up: h.dth && m.th ? h.dth - m.th : 0 }; p.stars += h.stars; p.pct += h.pct; p.used++; if (h.stars === 3) p.three++; }
      else p.r[x.w.round] = ended ? { miss: 1 } : { wait: 1 };
      if (!h && ended) p.miss++;
    }
  }
  const rows = Object.values(P).sort((a, b) => b.stars - a.stars || b.pct - a.pct || a.miss - b.miss);
  const head = Array.from({ length: rounds }, (_, i) => { const x = byRound[i + 1]; if (!x) return `<span class="cr">${i + 1}</span>`;
    const w = x.w; return `<button class="cr ${w.state === "warEnded" ? w.result : "live"}" data-war="${esc(w.id)}" title="vs ${esc(w.opp_name)} · ${w.stars}–${w.opp_stars}">${i + 1}</button>`; }).join("");
  const done = list.filter((x) => x.w.state === "warEnded"), rec = { win: 0, lose: 0, draw: 0 }; done.forEach((x) => rec[x.w.result]++);
  const totalStars = list.reduce((s, x) => s + (x.w.stars || 0), 0);
  COPY[`cwl${c.tag}`] = `${c.name} · CWL ${seasonLabel(prefs.cwlSeason)}\n` + rows.map((p, i) => `${i + 1}. ${p.name} — ${p.stars}★ (${p.used}/${p.in})${p.miss ? ` · ${p.miss} missed` : ""}`).join("\n");
  return `<section class="sec"${clanVar(c.tag)}><div class="sec-h clanline">${badgeImg(c.badge, 26)}<h2>${esc(c.name)}</h2>
      <span class="sec-c">${rec.win}W ${rec.lose}L${rec.draw ? ` ${rec.draw}D` : ""} · ${totalStars}★</span><span class="sp"></span>${copyBtn(`cwl${c.tag}`, "Copy ranking")}</div>
    <div class="box cwl" style="--r:${rounds}">
      <div class="cw-h"><span>#</span><span></span>${head}<span>★</span><span class="nw">%</span></div>
      ${rows.map((p, i) => `<button class="cw-r" data-member="${esc(p.tag)}"><span class="cw-k">${i + 1}</span><span class="cw-n">${thImg(p.th, 20)}<b>${esc(p.name)}</b>${mb[p.tag] && mb[p.tag].clan ? "" : `<i class="gone">left</i>`}</span>
        ${Array.from({ length: rounds }, (_, j) => { const r = p.r[j + 1]; return !r ? `<span class="cc0"></span>` : r.miss ? `<span class="cc miss">✕</span>` : r.wait ? `<span class="cc wait">·</span>` : `<span class="cc s${r.s}${r.up > 0 ? " up" : r.up < 0 ? " dn" : ""}" title="${r.pct}%">${r.s}</span>`; }).join("")}
        <span class="cw-t">${p.stars}</span><span class="cw-p nw">${p.used ? Math.round(p.pct / p.used) : "–"}</span></button>`).join("")}
    </div></section>`;
}

// Player stats over a window, with type (war / CWL) and "current members only" filters.
function renderStats() {
  const W = wars();
  const ctl = `<div class="chips">${[["all", "All"], ["war", "War"], ["cwl", "CWL"]].map(([k, l]) => `<button class="fc sm${prefs.statKind === k ? " on" : ""}" data-statkind="${k}">${l}</button>`).join("")}
    <span class="chip-sep"></span>${[[14, "14d"], [30, "30d"], [90, "90d"]].map(([d, l]) => `<button class="fc sm${prefs.statDays === d ? " on" : ""}" data-statdays="${d}">${l}</button>`).join("")}
    <span class="chip-sep"></span><button class="fc sm${prefs.statCur ? " on" : ""}" data-statcur="1">${GI("people")}Current</button></div>`;
  if (!W) return ctl + skList(8);
  if (W.err) return ctl + `<div class="box empty">${esc(W.err)}</div>`;
  const since = Date.now() - prefs.statDays * DAY, mb = Object.fromEntries(S.members.map((m) => [m.tag, m]));
  const P = {};
  for (const x of W.list) {
    const w = x.w; if ((w.end || w.prep) < since || !inFilter(w.clan) || (prefs.statKind !== "all" && w.kind !== prefs.statKind)) continue;
    const ended = w.state === "warEnded";
    for (const m of x.mem) { const p = P[m.tag] || (P[m.tag] = { tag: m.tag, name: m.name, th: m.th, wars: 0, used: 0, allowed: 0, miss: 0, hits: 0, stars: 0, three: 0, eqH: 0, eq3: 0, pct: 0, ns: 0, up: 0, dn: 0 });
      p.wars++; p.used += m.used; p.allowed += ended ? m.allowed : m.used; if (ended) p.miss += Math.max(0, m.allowed - m.used); p.th = Math.max(p.th || 0, m.th || 0); }
    for (const h of x.hits) { const p = P[h.tag]; if (!p) continue; p.hits++; p.stars += h.stars; p.pct += h.pct; p.ns += h.ns || 0; if (h.stars === 3) p.three++;
      if (!h.dth || !h.th || h.dth >= h.th) { p.eqH++; if (h.stars === 3) p.eq3++; } if (h.dth && h.th) { if (h.dth > h.th) p.up++; else if (h.dth < h.th) p.dn++; } }
  }
  let list = Object.values(P);
  if (prefs.statCur) list = list.filter((p) => mb[p.tag] && mb[p.tag].clan);
  const wide = isWide();
  const cols = [
    { k: "hits", h: "Hits", w: 50, sort: (p) => p.allowed ? p.used / p.allowed : -1, cell: (p) => cell(`${p.used}/${p.allowed}`, tone(p.miss)) },
    { k: "avg", h: "Avg★", w: 46, sort: (p) => p.hits ? p.stars / p.hits : -1, cell: (p) => cell(p.hits ? fx(p.stars / p.hits, 2) : "–", p.hits ? "" : "dim") },
    { k: "rate", h: "3★", w: 44, sort: (p) => p.eqH ? p.eq3 / p.eqH : -1, cell: (p) => cell(p.eqH ? pctF(p.eq3 / p.eqH) : "–", p.eqH ? (p.eq3 / p.eqH >= .7 ? "good" : p.eq3 / p.eqH < .4 ? "warn" : "") : "dim") },
    { k: "miss", h: "Miss", w: 40, sort: (p) => p.miss, cell: (p) => cell(p.miss || "–", p.miss ? "bad" : "dim") },
    { k: "stars", h: "★", w: 40, wide: 1, sort: (p) => p.stars, cell: (p) => cell(p.stars) },
    { k: "new", h: "New★", w: 46, wide: 1, sort: (p) => p.ns, cell: (p) => cell(p.ns) },
    { k: "pct", h: "Avg %", w: 50, wide: 1, sort: (p) => p.hits ? p.pct / p.hits : -1, cell: (p) => cell(p.hits ? Math.round(p.pct / p.hits) + "%" : "–") },
    { k: "updn", h: "Up/Dn", w: 52, wide: 1, sort: (p) => p.up - p.dn, cell: (p) => cell(`<span class="good">${p.up}</span>/<span class="${p.dn ? "warn" : ""}">${p.dn}</span>`) },
    { k: "wars", h: "Wars", w: 44, wide: 1, sort: (p) => p.wars, cell: (p) => cell(p.wars) },
  ].filter((c) => wide || !c.wide);
  const srt = prefs.statSort || { k: "rate", dir: "desc" }, sc = cols.find((c) => c.k === srt.k) || cols[0];
  list.sort((a, b) => { const x = sc.sort(a), y = sc.sort(b); return (x < y ? -1 : x > y ? 1 : 0) * (srt.dir === "asc" ? 1 : -1) || b.stars - a.stars; });
  const head = `<div class="rt-h"><span></span><span class="c-n">${list.length}</span>${cols.map((c) => `<button class="c${c.k === sc.k ? " on " + srt.dir : ""}" data-statsort="${c.k}">${c.h}</button>`).join("")}</div>`;
  const rows = list.map((p) => { const m = mb[p.tag];
    return `<button class="rr" data-member="${esc(p.tag)}"${clanVar(m && m.clan)}>${thImg(p.th, 30)}<span class="rr-i"><b>${esc(p.name)}</b><small>${[m && m.clan ? (prefs.clan === "all" ? esc(clanShort(m.clan)) : "") : `<span class="bad">Left</span>`, `${p.wars} war${p.wars === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}</small></span>${cols.map((c) => c.cell(p)).join("")}</button>`; }).join("");
  return ctl + `<div class="box rt" style="--cols:${cols.map((c) => c.w + "px").join(" ")}">${head}<div class="rt-b">${rows || `<div class="empty">–</div>`}</div></div>`;
}

function warSheet(id) {
  let x = null; for (const k of Object.keys(cache)) if (cache[k] && cache[k].by && cache[k].by[id] && cache[k].by[id].w) { x = cache[k].by[id]; break; }
  if (!x) return `<div class="empty">–</div>`;
  const w = x.w, hitsBy = {}, mb = Object.fromEntries(S.members.map((m) => [m.tag, m]));
  for (const h of x.hits) (hitsBy[h.tag] = hitsBy[h.tag] || []).push(h);
  const live = w.state === "inWar";
  const rows = [...x.mem].sort((a, b) => a.pos - b.pos).map((m) => {
    const hs = (hitsBy[m.tag] || []).sort((a, b) => a.ord - b.ord), left = m.allowed - m.used;
    return `<button class="wm" data-member="${esc(m.tag)}"><span class="wm-p">${m.pos}</span>${thImg(m.th, 26)}<span class="wm-n">${esc(m.name)}${mb[m.tag] && mb[m.tag].clan ? "" : ` <i class="gone">left</i>`}</span>
      <span class="wm-h">${hs.map((h) => { const d = h.dth && m.th ? h.dth - m.th : 0;
        return `<span class="hit${h.fresh ? "" : " cl"}">${stars(h.stars)}<small>${h.pct}% · #${h.dpos || "?"}</small>${d ? `<small class="${d > 0 ? "good" : "warn"}">${d > 0 ? "▲" : "▼"}${h.dth}</small>` : ""}</span>`; }).join("")}
      ${left > 0 && w.state === "warEnded" ? `<span class="hit miss">${GI("missed", "xs")}${left > 1 ? `${left}× ` : ""}missed</span>` : ""}${live && left > 0 ? `<span class="hit todo">${left} left</span>` : ""}</span></button>`;
  }).join("");
  return `<div class="ws-top"${clanVar(w.clan)}>${badgeImg(w.badge, 44)}<span class="score ${w.result === "win" ? "win" : w.result === "lose" ? "lose" : ""}"><b>${w.stars}</b><i>★</i><b>${w.opp_stars}</b></span>${badgeImg(w.opp_badge, 44)}</div>
    <div class="ws-meta">${esc(clanName(w.clan))} vs <b>${esc(w.opp_name)}</b><br>${warLabel(w)} · ${w.size}v${w.size} · ${fx(+w.pct)}% – ${fx(+w.opp_pct)}% · ${dayFmt.format(w.end || w.prep)}</div>
    <div class="wms">${rows}</div>`;
}
