// Pre-tournament (exhibition) games for the World Juniors: shared by the build (Node) and the browser.
// Parses the results table on icehockeyworldjuniors.com, matches each row to a scheduled game, and works out each game's status.
export const SOURCE_URL = "https://icehockeyworldjuniors.com/pre-tournament-schedule/";
export const HC_URL = "https://www.hockeycanada.ca/api/getExhibitionData?modelType=scoresAndSchedule&eventId=7&subseasonId=1144&exhibitionId=1168&lang=en-ca";
export const TOUR_URL = "https://www.hockeycanada.ca/api/getExhibitionData?modelType=scoresAndSchedule&eventId=7&subseasonId=1144&lang=en-ca";
export const NAME_TO_CODE = { canada: "CAN", "united states": "USA", usa: "USA", sweden: "SWE", finland: "FIN", czechia: "CZE", "czech republic": "CZE", slovakia: "SVK", switzerland: "SUI", germany: "GER", latvia: "LAT", norway: "NOR" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const GAME_MS = 3 * 3600e3; // a game is "in progress" for three hours after puck drop

const decode = (s) => String(s ?? "").replace(/<[^>]+>/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
  .replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/&ndash;/g, "–").replace(/&#8211;/g, "–").replace(/\s+/g, " ").trim();
const code = (name) => NAME_TO_CODE[String(name).trim().toLowerCase()] ?? null;

/** Mountain Time (UTC-7 in December) calendar date of a UTC time, as "Dec 18". The sources list games in Mountain Time. */
export function mtDate(utc) {
  const d = new Date(Date.parse(utc) - 7 * 3600e3);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** The results table's HTML → [{ date, a, b, sa, sb, ot }] for rows that have a final score. Pure. */
export function parseResults(html) {
  const out = [];
  for (const tr of String(html ?? "").match(/<tr\b[\s\S]*?<\/tr>/gi) ?? []) {
    const td = (tr.match(/<td\b[\s\S]*?<\/td>/gi) ?? []).map(decode);
    if (td.length < 3) continue;
    const date = (td[0].match(/([A-Z][a-z]{2})\w*\.? (\d{1,2})/) ?? []).slice(1, 3).join(" ");
    const m = td[2].match(/^(.+?)\s+(\d+)\s*,\s*(.+?)\s+(\d+)\s*(.*)$/);
    if (!date || !m) continue;
    const a = code(m[1]), b = code(m[3]);
    if (!a || !b) continue;
    const ot = /shoot|\bso\b/i.test(m[5]) ? "SO" : /\bot\b|overtime/i.test(m[5]) ? "OT" : null;
    out.push({ date, a, b, sa: +m[2], sb: +m[4], ot });
  }
  return out;
}

/**
 * Schedule + scraped rows + hand-entered results → games with { status, result }.
 * A hand-entered result wins. A row is matched by the two teams and the Mountain Time date.
 */
export function merge(games, rows, now = Date.now(), hc = []) {
  return games.map((g) => {
    let result = g.result ? { a: g.result.a, b: g.result.b, ot: g.result.ot ?? null, source: "manual" } : null;
    // Hockey Canada's own feed (scores, period, clock, shots, goals) beats the results table when it has the game.
    const h = hc.find((x) => x.date === ymd(g.utc) && ((x.a === g.a && x.b === g.b) || (x.a === g.b && x.b === g.a)));
    const flip = h && h.a !== g.a;
    const side = (o) => (flip ? { a: o.b, b: o.a } : o);
    let live = null, detail = null;
    if (h) {
      detail = { id: h.id, players: h.players, sog: side(h.sog), goals: h.goals.map((x) => ({ ...x, team: x.team })), period: h.period, label: h.label, pim: h.pim ? side(h.pim) : null,
        pens: h.penalties ?? [], periods: h.periods ? side(h.periods) : null, sogP: h.sogP ? side(h.sogP) : null, ppo: h.ppo ? side(h.ppo) : null, home: h.home };
      const sc = side({ a: h.sa, b: h.sb });
      if (h.state === "final" && !result) result = { ...sc, ot: h.ot, source: "hc" };
      else if (h.state === "live") live = { ...sc, label: h.label, period: h.period };
    }
    if (!result) {
      const day = mtDate(g.utc);
      const r = rows.find((x) => x.date === day && ((x.a === g.a && x.b === g.b) || (x.a === g.b && x.b === g.a)));
      if (r) result = x2(r, g);
    }
    const status = live ? "live" : statusOf(g, result, now);
    return { ...g, result, live, detail, status };
  });
}
const x2 = (r, g) => (r.a === g.a ? { a: r.sa, b: r.sb, ot: r.ot, source: "scrape" } : { a: r.sb, b: r.sa, ot: r.ot, source: "scrape" });

export function statusOf(g, result, now = Date.now()) {
  if (result) return "final";
  const t = Date.parse(g.utc);
  if (now >= t && now < t + GAME_MS) return "live";
  if (now >= t + GAME_MS) return "awaiting"; // played, score not posted yet
  return "scheduled";
}

/** Each team's exhibition record from the finished games: { CODE: { gp, w, l, otl, gf, ga } }. */
export function records(games) {
  const r = {};
  const row = (c) => (r[c] ??= { gp: 0, w: 0, l: 0, otl: 0, gf: 0, ga: 0 });
  for (const g of games) if (g.result) {
    for (const [me, op, f, ag] of [[g.a, g.b, g.result.a, g.result.b], [g.b, g.a, g.result.b, g.result.a]]) {
      const x = row(me); x.gp++; x.gf += f; x.ga += ag;
      if (f > ag) x.w++; else if (g.result.ot) x.otl++; else x.l++;
    }
  }
  return r;
}

/** A calendar date in Mountain Time as "2026-12-18" (same -7h shift as mtDate). */
export function ymd(utc) { return new Date(Date.parse(utc) - 7 * 3600e3).toISOString().slice(0, 10); }

/**
 * Hockey Canada's exhibition feed (/api/getExhibitionData) → [{ id, date, a, b, sa, sb, state, label, period, ot, sog, pim, goals }].
 * state: "final" | "live" | "scheduled". Their startDateTime carries a wrong offset, so only its date part is used.
 */
export function parseHC(json) {
  const out = [];
  const walk = (o) => {
    if (!o || typeof o !== "object") return;
    if (o.GameOverview) {
      const ov = o.GameOverview, d = o.GameDetail ?? {};
      const code = (t) => (t?.abbr === "CZE" || t?.abbr ? t.abbr : null);
      const home = ov.home, away = ov.away; if (!code(home) || !code(away)) return;
      const st = String(ov.status ?? "").toLowerCase();
      const state = st === "completed" || st === "final" ? "final" : st === "scheduled" || st === "" ? "scheduled" : "live";
      const tot = (v) => (Array.isArray(v) ? v.reduce((n, x) => n + (+x.value || 0), 0) : v ?? null);
      const abbrOf = { [home.id]: home.abbr, [away.id]: away.abbr };
      const goals = (o.GameSummary ?? []).filter((e) => e.type === "goal").map((e) => ({
        team: abbrOf[e.teamId] ?? null, player: e.player, assists: String(e.details ?? "").replace(/^Assists?:\s*/i, "").replace(/^Unassisted.*$/i, ""),
        period: e.timeInterval, clock: e.clockTimeString, strength: e.strength || "", score: [e.awayTeamScore, e.homeTeamScore],
      }));
      const sk = (x) => ({ name: x.name, no: x.jerseyNumber, pos: x.position, g: x.goals ?? 0, a: x.assists ?? 0, pts: x.points ?? 0, pim: x.pim ?? 0, sog: x.shots ?? 0, pm: x.plusMinus ?? 0, team: x.teamAbbr });
      const gl = (x) => ({ name: x.name, no: x.jerseyNumber, sv: x.saves ?? 0, ga: x.goalsAgainst ?? 0, sa: x.sog ?? 0, svp: x.savePercentage ?? null, toi: x.minutesPlayedString ?? "", start: !!x.start });
      const players = {
        [home.abbr]: { skaters: (d.homeSkaterStats ?? []).map(sk), goalies: (d.homeGoalieStats ?? []).map(gl), pp: [d.homePowerPlayGoals ?? 0, d.homePowerPlayCount ?? 0] },
        [away.abbr]: { skaters: (d.awaySkaterStats ?? []).map(sk), goalies: (d.awayGoalieStats ?? []).map(gl), pp: [d.awayPowerPlayGoals ?? 0, d.awayPowerPlayCount ?? 0] },
      };
      const perArr = (v) => { const r = []; if (Array.isArray(v)) for (const x of v) r[(+x.period || 1) - 1] = +x.value || 0; return r; };
      const penalties = (o.GameSummary ?? []).filter((e) => e.type === "penalty").map((e) => ({
        team: abbrOf[e.teamId] ?? null, player: e.player, desc: String(e.details ?? "").trim(), period: e.timeInterval, clock: e.clockTimeString,
      }));
      const goalsBy = (side) => [1, 2, 3, 4, 5].map((n) => o[`Period${n}${side}`]).map((v) => (v == null ? null : +v)).filter((v, i, arr) => v != null || arr.slice(i).some((x) => x != null));
      out.push({
        penalties, periods: { a: goalsBy("Away"), b: goalsBy("Home") }, sogP: { a: perArr(d.awayShotsOnGoal), b: perArr(d.homeShotsOnGoal) },
        ppo: d.awayPowerPlayCount != null ? { a: [d.awayPowerPlayGoals ?? 0, d.awayPowerPlayCount ?? 0], b: [d.homePowerPlayGoals ?? 0, d.homePowerPlayCount ?? 0] } : null,
        round: ov.round ?? null, gameNo: ov.gameNumber ?? null, home: home.abbr,
        players, id: ov.id, date: String(ov.startDateTime ?? "").slice(0, 10), a: away.abbr, b: home.abbr, sa: away.score ?? 0, sb: home.score ?? 0, state,
        label: ov.gameStatusLabel ?? "", period: d.currentPeriod ?? null, ot: ov.shootout ? "SO" : ov.overtime ? "OT" : null,
        sog: { a: tot(d.awayShotsOnGoal), b: tot(d.homeShotsOnGoal) }, pim: d.awayPimTotal != null ? { a: tot(d.awayPimTotal), b: tot(d.homePimTotal) } : null, goals,
      });
      return;
    }
    for (const v of Object.values(o)) walk(v);
  };
  walk(json);
  return out;
}

const PER = (n) => (n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : n === 4 ? "OT" : n === 5 ? "SO" : `P${n}`);
const e = (x) => String(x ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
/** The scoring summary for one game, as HTML (the build and the browser both use it). Empty string when there are no goals. */
export function goalsHtml(goals) {
  if (!goals?.length) return "";
  return `<ul class="pre-goals">${goals.map((x) => `<li><span class="pg-gt">${PER(x.period)} ${e(x.clock)}</span><b>${e(x.team)}</b> ${e(x.player)}${x.strength ? ` <i>${e(String(x.strength).toUpperCase())}</i>` : ""}${x.assists ? ` <span class="muted">(${e(x.assists)})</span>` : ""}</li>`).join("")}</ul>`;
}

const PERS = ["1st", "2nd", "3rd", "OT", "SO"];
/** Penalties, newest last: "2nd 14:35 CAN Name: Hooking - Minor (2:00)". */
export function penaltiesHtml(pens) {
  if (!pens?.length) return "";
  return `<ul class="pre-goals pre-pens">${pens.map((x) => `<li><span class="pg-gt">${PER(x.period)} ${e(x.clock)}</span><b>${e(x.team)}</b> ${e(x.player)} <span class="muted">${e(x.desc)}</span></li>`).join("")}</ul>`;
}
/** Goals and shots by period (OT/SO columns only when played), two rows per block. d: { periods, sogP } as { a: [..], b: [..] }. */
export function periodsHtml(d, a, b) {
  if (!d || (!d.periods?.a?.length && !d.sogP?.a?.length)) return "";
  const arrs = [d.periods?.a, d.periods?.b, d.sogP?.a, d.sogP?.b];
  let n = 3; for (const arr of arrs) (arr ?? []).forEach((v, i) => { if (i >= 3 && v) n = Math.max(n, i + 1); });
  const cols = Array.from({ length: n }, (_, i) => PERS[i] ?? `P${i + 1}`);
  const sum = (arr) => (arr ?? []).slice(0, n).reduce((x, y) => x + (y || 0), 0);
  const cell = (arr, i) => (arr?.[i] == null ? "–" : arr[i]);
  const row = (t, arr) => `<tr><td><b>${e(t)}</b></td>${cols.map((_, i) => `<td class="n">${cell(arr, i)}</td>`).join("")}<td class="n"><b>${arr?.length ? sum(arr) : "–"}</b></td></tr>`;
  const head = (label) => `<tr class="gc-pgroup"><th>${label}</th>${cols.map((c) => `<th class="n">${c}</th>`).join("")}<th class="n">T</th></tr>`;
  return `<div class="table-wrap"><table class="tbl compact gc-periods"><thead>${head("Goals")}</thead><tbody>${row(a, d.periods?.a)}${row(b, d.periods?.b)}</tbody>${d.sogP?.a?.length ? `<thead>${head("Shots")}</thead><tbody>${row(a, d.sogP.a)}${row(b, d.sogP.b)}</tbody>` : ""}</table></div>`;
}
const sv3 = (v) => (v != null ? Number(v).toFixed(3).replace(/^0/, "") : "–");
/** One team's box score: skaters (points first) and goalies. */
export function teamBoxHtml(label, p) {
  if (!p?.skaters?.length && !p?.goalies?.length) return "";
  const sk = (p.skaters ?? []).slice().sort((x, y) => y.pts - x.pts || y.g - x.g || y.sog - x.sog || (x.no ?? 0) - (y.no ?? 0));
  const sTbl = sk.length ? `<div class="table-wrap"><table class="tbl compact"><thead><tr><th>#</th><th>Skater</th><th>Pos</th><th class="n">G</th><th class="n">A</th><th class="n">P</th><th class="n">SOG</th><th class="n">PIM</th></tr></thead><tbody>${sk.map((x) => `<tr${x.pts ? ' class="hot"' : ""}><td>${e(x.no)}</td><td>${e(x.name)}</td><td>${e(x.pos)}</td><td class="n">${x.g}</td><td class="n">${x.a}</td><td class="n">${x.pts}</td><td class="n">${x.sog}</td><td class="n">${x.pim}</td></tr>`).join("")}</tbody></table></div>` : "";
  const gl = (p.goalies ?? []).filter((x) => x.sa || x.toi || x.start);
  const gTbl = gl.length ? `<div class="table-wrap"><table class="tbl compact"><thead><tr><th>#</th><th>Goalie</th><th class="n">SA</th><th class="n">SV</th><th class="n">GA</th><th class="n">SV%</th><th class="n">TOI</th></tr></thead><tbody>${gl.map((x) => `<tr><td>${e(x.no)}</td><td>${e(x.name)}</td><td class="n">${x.sa}</td><td class="n">${x.sv}</td><td class="n">${x.ga}</td><td class="n">${sv3(x.svp)}</td><td class="n">${e(x.toi)}</td></tr>`).join("")}</tbody></table></div>` : "";
  return `<div class="gc-box"><h3>${label}</h3>${sTbl}${gTbl}</div>`;
}

/** Finished games in the feed → results for the simulation: group games by number (in our a/b order), everything else as playoff results by team pair. */
export function hcResults(cfg, hc) {
  const results = {}, playoffResults = {}, used = new Set();
  for (const s of cfg.schedule) {
    if (!s.a || !s.b || !/^Group/.test(s.round)) continue;
    const h = hc.find((x) => x.date === ymd(s.utc) && ((x.a === s.a && x.b === s.b) || (x.a === s.b && x.b === s.a)));
    if (!h) continue;
    used.add(h.id);
    if (h.state !== "final") continue;
    results[s.n] = h.a === s.a ? { a: h.sa, b: h.sb, ot: h.ot } : { a: h.sb, b: h.sa, ot: h.ot };
  }
  for (const h of hc) if (!used.has(h.id) && h.state === "final") {
    const w = h.sa > h.sb ? h.a : h.b;
    playoffResults[[h.a, h.b].sort().join("|")] = { winner: w, goals: { [h.a]: h.sa, [h.b]: h.sb }, ot: h.ot, date: h.date };
  }
  return { results, playoffResults };
}

/**
 * Group standings from finished group games (IIHF points: 3 for a regulation win, 2 for an OT/shootout win, 1 for an OT/shootout loss).
 * groups: { A: [codes], B: [codes] }, seeds: { CODE: seedNo }, games: [{ a, b, status, result: { a, b, ot } }], rankGroup from wjcsim.js (passed in so this file has no imports). Ordered with the IIHF tiebreakers.
 */
export function standings(groups, seeds, games, rankGroup) {
  const out = {};
  for (const [grp, list] of Object.entries(groups)) {
    const row = Object.fromEntries(list.map((c) => [c, { code: c, gp: 0, w: 0, otw: 0, otl: 0, l: 0, gf: 0, ga: 0, pts: 0 }]));
    const gs = [];
    for (const g of games) {
      if (!row[g.a] || !row[g.b] || g.status !== "final" || !g.result) continue;
      const ga = g.result.a, gb = g.result.b, ot = !!g.result.ot, aw = ga > gb;
      const [W, L] = aw ? [row[g.a], row[g.b]] : [row[g.b], row[g.a]];
      W.gp++; L.gp++; row[g.a].gf += ga; row[g.a].ga += gb; row[g.b].gf += gb; row[g.b].ga += ga;
      if (ot) { W.otw++; L.otl++; W.pts += 2; L.pts += 1; } else { W.w++; L.l++; W.pts += 3; }
      gs.push({ a: g.a, b: g.b, ga, gb, pa: aw ? (ot ? 2 : 3) : ot ? 1 : 0, pb: aw ? (ot ? 1 : 0) : ot ? 2 : 3 });
    }
    out[grp] = rankGroup(list, gs, (c) => seeds[c] ?? 99).map((c) => row[c]);
  }
  return out;
}

const STAND_COLS = ["gp", "w", "otw", "otl", "l", "gf", "ga", "pts"];
/** One group's table. Rows carry data-code so the browser can update them in place as scores come in. */
export function standingsHtml(grp, rows, meta, { advance = 4 } = {}) {
  const e = (x) => String(x).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return `<div class="table-wrap"><table class="tbl compact gc-stand-tbl" data-stand-group="${grp}"><thead><tr><th class="n">#</th><th>Team</th><th class="n">GP</th><th class="n">W</th><th class="n">OTW</th><th class="n">OTL</th><th class="n">L</th><th class="n">GF</th><th class="n">GA</th><th class="n">PTS</th></tr></thead><tbody>${rows.map((r, i) =>
    `<tr data-code="${r.code}" class="${i < advance ? "adv" : "out"}"><td class="n pos">${i + 1}</td><td><a href="/wjc/${r.code.toLowerCase()}/">${meta[r.code]?.flag ?? ""} ${e(meta[r.code]?.name ?? r.code)}</a></td>${STAND_COLS.map((c) => `<td class="n${c === "pts" ? " pts" : ""}" data-c="${c}">${r[c]}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

/** Update server-rendered standings tables in place from the latest games (browser). root: element holding [data-stand-group] tables. */
export function patchStandings(root, groups, seeds, games, rankGroup) {
  const st = standings(groups, seeds, games, rankGroup);
  for (const [grp, rows] of Object.entries(st)) {
    const tb = root.querySelector(`[data-stand-group="${grp}"] tbody`);
    if (!tb) continue;
    const by = Object.fromEntries([...tb.children].map((tr) => [tr.dataset.code, tr]));
    rows.forEach((r, i) => {
      const tr = by[r.code]; if (!tr) return;
      tr.querySelector(".pos").textContent = i + 1;
      tr.className = i < 4 ? "adv" : "out";
      for (const c of STAND_COLS) { const td = tr.querySelector(`[data-c="${c}"]`); if (td && td.textContent !== String(r[c])) td.textContent = r[c]; }
      tb.appendChild(tr);
    });
  }
}
