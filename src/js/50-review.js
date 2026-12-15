// ---------- Review: who needs a word, who's new, who's ready for Elder ----------
const tagHTML = (x) => `<span class="tag ${x.cls || ""}">${x.icon ? GI(x.icon, "xs") : x.img || ""}${esc(x.t)}</span>`;
function rulesLine() {
  const R = S.rules || {};
  const bits = [[`clock`, `${R.idle}d idle`], [`missed`, `${R.missMin}+ miss / ${R.missDays}d`], [`raidatk`, `${R.raidMin} raid hits`], [`games`, `${short(R.gamesMin)} games`]];
  if (R.donRatio > 0) bits.push([`clan_castle`, `ratio ${R.donRatio}`]);
  return `<button class="rules" data-open="rules">${bits.map(([i, t]) => `<span>${GI(i, "xs")}${t}</span>`).join("")}<b>Edit</b></button>`;
}
function renderReview() {
  const M = model(), all = current().map((m) => M.P[m.tag]).filter(Boolean);
  const flagged = all.filter((p) => p.bad).sort((a, b) => b.sev - a.sev || b.idle - a.idle);
  const watch = all.filter((p) => p.flags.length && !p.bad).sort((a, b) => b.sev - a.sev || b.idle - a.idle);
  const fresh = all.filter((p) => p.isNew).sort((a, b) => a.tenure - b.tenure);
  const promo = all.filter((p) => p.promote).sort((a, b) => b.tenure - a.tenure);
  COPY.review = [...flagged, ...watch].map((p) => `${p.m.name}${prefs.clan === "all" ? ` [${clanShort(p.m.clan)}]` : ""}: ${p.flags.map((f) => f.t).join(", ")}`).join("\n");
  const loadingNote = !M.wReady || !raids() ? `<div class="note-l">${SK("40%", 10)}</div>` : "";
  const rowF = (p) => `<div class="rv"${clanVar(p.m.clan)}><button class="rv-m" data-member="${esc(p.m.tag)}">${thImg(p.m.th, 30)}<span class="rv-i"><b>${esc(p.m.name)}</b><small>${[ROLE_SHORT[p.m.role], prefs.clan === "all" ? clanShort(p.m.clan) : "", p.tenure != null ? daysTxt(p.tenure) : ""].filter(Boolean).map(esc).join(" · ")}</small></span></button>
      <div class="rv-t">${p.flags.map(tagHTML).join("")}</div>
      <button class="ib strike" data-strike="${esc(p.m.tag)}" title="Add strike" aria-label="Add strike for ${esc(p.m.name)}">${GI("warning", "xs")}+</button></div>`;
  const rowN = (p) => { const t = [{ t: daysTxt(p.tenure), cls: "info" }];
    t.push(p.idle < 1 ? { icon: "clock", t: "Active today", cls: "ok" } : { icon: "clock", t: `Seen ${seenTxt(p)}`, cls: p.idle >= 3 ? "warn" : "info" });
    if (p.war.allowed) t.push({ icon: "clanwar", t: `War ${p.war.used}/${p.war.allowed}`, cls: p.war.missed ? "bad" : "ok" });
    if (p.don) t.push({ icon: "clan_castle", t: short(p.don), cls: "info" });
    return `<div class="rv"${clanVar(p.m.clan)}><button class="rv-m" data-member="${esc(p.m.tag)}">${thImg(p.m.th, 30)}<span class="rv-i"><b>${esc(p.m.name)}</b><small>${prefs.clan === "all" ? esc(clanShort(p.m.clan)) : ""}</small></span></button><div class="rv-t">${t.map(tagHTML).join("")}</div></div>`; };
  const rowP = (p) => { const t = [{ t: daysTxt(p.tenure), cls: "info" }, { icon: "clan_castle", t: short(p.don), cls: "ok" }, { icon: "clock", t: `${p.m.days30}/30`, cls: "ok" }];
    if (p.war.allowed) t.push({ icon: "clanwar", t: `${p.war.used}/${p.war.allowed}`, cls: p.war.used >= p.war.allowed ? "ok" : "warn" });
    return `<div class="rv"${clanVar(p.m.clan)}><button class="rv-m" data-member="${esc(p.m.tag)}">${thImg(p.m.th, 30)}<span class="rv-i"><b>${esc(p.m.name)}</b><small>${prefs.clan === "all" ? esc(clanShort(p.m.clan)) : ""}</small></span></button><div class="rv-t">${t.map(tagHTML).join("")}</div></div>`; };
  const notes = S.notes.filter((n) => { const m = S.members.find((x) => x.tag === n.tag); return !m || inFilter(m.clan); }).slice(0, 12);
  const mb = Object.fromEntries(S.members.map((m) => [m.tag, m]));
  const noteRow = (n) => { const m = mb[n.tag]; return `<button class="row nt" data-member="${esc(n.tag)}">${n.kind === "strike" ? GI("warning") : GI("flag")}<span class="row-n"><b>${esc(m ? m.name : n.tag)}</b><small>${esc(n.text || (n.kind === "strike" ? "Strike" : ""))}</small></span><span class="row-t">${esc(n.author || "")}<br>${dateFmt.format(n.at)}</span></button>`; };
  return `${rulesLine()}${loadingNote}
    <section class="sec"><div class="sec-h"><h2>${GI("warning")}Needs a word</h2><span class="sec-c">${flagged.length}</span><span class="sp"></span>${flagged.length ? copyBtn("review", "Copy list") : ""}</div>
      ${flagged.length ? `<div class="box list">${(expanded.has("flagged") ? flagged : flagged.slice(0, 15)).map(rowF).join("")}${flagged.length > 15 && !expanded.has("flagged") ? `<button class="row more" data-more="flagged">+${flagged.length - 15}</button>` : ""}</div>` : `<div class="box empty good">${GI("warstar")}All good</div>`}</section>
    <section class="sec"><div class="sec-h"><h2>${GI("clock")}Keep an eye on</h2><span class="sec-c">${watch.length}</span></div>
      ${watch.length ? `<div class="box list">${(expanded.has("watch") ? watch : watch.slice(0, 8)).map(rowF).join("")}${watch.length > 8 && !expanded.has("watch") ? `<button class="row more" data-more="watch">+${watch.length - 8}</button>` : ""}</div>` : `<div class="box empty">–</div>`}</section>
    <section class="sec"><div class="sec-h"><h2>${GI("people")}New members</h2><span class="sec-c">${fresh.length}</span></div>
      ${fresh.length ? `<div class="box list">${fresh.map(rowN).join("")}</div>` : `<div class="box empty">–</div>`}</section>
    <section class="sec"><div class="sec-h"><h2>${GI("up")}Ready for Elder</h2><span class="sec-c">${promo.length}</span></div>
      ${promo.length ? `<div class="box list">${promo.map(rowP).join("")}</div>` : `<div class="box empty">–</div>`}</section>
    <section class="sec"><div class="sec-h"><h2>${GI("flag")}Strikes &amp; notes</h2><span class="sec-c">${S.notes.length}</span></div>
      ${notes.length ? `<div class="box list">${notes.map(noteRow).join("")}</div>` : `<div class="box empty">–</div>`}</section>`;
}
