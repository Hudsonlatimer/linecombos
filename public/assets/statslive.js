// Live numbers straight from the NHL (through the /live/ proxy), so these pages don't wait for the next site build:
//  - /stats/   the skater table (top 150 by points) is rebuilt in the new order
//  - /goalies/ each starter's SV%, GAA and W-L-OT
//  - team pages: the record line under the team name
// Checks every minute while the tab is visible; anything that fails just leaves the built numbers in place.
(() => {
  const season = document.querySelector("[data-season]")?.dataset.season;
  const etDate = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const signed = (n) => (n > 0 ? `+${n}` : `${n}`);
  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
  const sv = (v) => (v == null ? "—" : Number(v).toFixed(3).replace(/^0/, ""));
  const stamp = (el, extra = "") => { if (el) el.textContent = `Live from the NHL · checked ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}${extra}`; };
  const flash = (el) => { el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); };
  const get = async (url) => { const r = await fetch(url, { cache: "no-store" }); if (!r.ok) throw new Error(r.status); return r.json(); };
  const report = (kind, name, q, extra = "") => get(`/live/${kind}/${name}/?cayenneExp=${encodeURIComponent(q)}${extra}`).then((j) => j.data ?? []);
  const jobs = [];

  // ---- Stats page: skater table ----
  const skTable = document.querySelector("table#skaters[data-live]");
  if (skTable && season) jobs.push(async () => {
    if (skTable.querySelector("th[aria-sort]")) return; // reader sorted it; don't reshuffle under them
    const sort = encodeURIComponent(JSON.stringify([{ property: "points", direction: "DESC" }, { property: "goals", direction: "DESC" }, { property: "gamesPlayed", direction: "ASC" }]));
    // The NHL caps a request at 100 rows, so ask for two pages.
    const q = `seasonId=${season} and gameTypeId=2`;
    const rows = (await Promise.all([0, 100].map((start) => report("skater", "summary", q, `&sort=${sort}&start=${start}&limit=${start ? 50 : 100}`)))).flat();
    if (rows.length < 50) return;
    const old = new Map([...skTable.tBodies[0].rows].map((tr) => [tr.dataset.pid, tr.children[6]?.textContent]));
    let changed = 0;
    skTable.tBodies[0].innerHTML = rows.map((s) => {
      const moved = old.has(String(s.playerId)) && old.get(String(s.playerId)) !== String(s.points);
      if (moved) changed++;
      return `<tr data-pid="${s.playerId}"><td><a href="/players/${s.playerId}/">${esc(s.skaterFullName)}</a></td><td>${esc(String(s.teamAbbrevs).split(",").at(-1))}</td><td>${esc(s.positionCode)}</td><td class="n">${s.gamesPlayed}</td><td class="n">${s.goals}</td><td class="n">${s.assists}</td><td class="n${moved ? " flash" : ""}"><b>${s.points}</b></td><td class="n">${Number(s.pointsPerGame).toFixed(2)}</td><td class="n">${s.ppPoints}</td><td class="n">${s.shots}</td><td class="n">${s.shootingPct != null ? (s.shootingPct * 100).toFixed(1) : "—"}</td><td class="n">${signed(s.plusMinus)}</td><td class="n">${mmss(s.timeOnIcePerGame)}</td></tr>`;
    }).join("");
    stamp(document.getElementById("stats-live"), changed ? ` · ${changed} player${changed === 1 ? "" : "s"} gained points` : "");
  });

  // ---- Goalies page ----
  const glRows = [...document.querySelectorAll("tr[data-gid]")];
  if (glRows.length && season) jobs.push(async () => {
    const ids = [...new Set(glRows.map((tr) => tr.dataset.gid))].join(",");
    const rows = await report("goalie", "summary", `seasonId=${season} and gameTypeId=2 and playerId in (${ids})`);
    const by = Object.fromEntries(rows.map((r) => [String(r.playerId), r]));
    for (const tr of glRows) {
      const s = by[tr.dataset.gid]; if (!s) continue;
      const vals = { sv: sv(s.savePct), gaa: Number(s.goalsAgainstAverage).toFixed(2), rec: `${s.wins}-${s.losses}-${s.otLosses}` };
      for (const td of tr.querySelectorAll("td[data-k]")) { const v = vals[td.dataset.k]; if (v && td.textContent !== v) { td.textContent = v; flash(td); } }
    }
    stamp(document.getElementById("goalies-live"));
  });

  // ---- Team page header: record, points, division rank, L10, streak ----
  const head = document.querySelector(".team-head [data-rec]");
  if (head) jobs.push(async () => {
    const data = await get(`/live/standings/${etDate()}/`);
    const t = (data.standings ?? []).find((x) => x.teamAbbrev?.default === head.dataset.rec);
    if (!t) return;
    const txt = `${t.wins}-${t.losses}-${t.otLosses} · ${t.points} pts · ${t.divisionName} #${t.divisionSequence} · L10 ${t.l10Wins}-${t.l10Losses}-${t.l10OtLosses}${t.streakCode ? ` · ${t.streakCode}${t.streakCount}` : ""}`;
    if (head.textContent !== txt) { head.textContent = txt; flash(head); }
  });

  if (!jobs.length) return;
  const tick = () => { if (!document.hidden) for (const j of jobs) j().catch(() => {}); };
  tick();
  setInterval(tick, 60000);
  document.addEventListener("visibilitychange", tick);
})();
