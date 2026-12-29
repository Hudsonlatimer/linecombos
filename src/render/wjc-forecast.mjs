// World Juniors forecast pages: tournament odds, win probability for every game, the mock bracket, team forecasts.
import { esc, attr, localTime, page } from "./html.mjs";

const pc = (x, d = 0) => (x > 0 && x < 0.005 && d === 0 ? "<1%" : `${(x * 100).toFixed(d)}%`);
const lc = (c) => c.toLowerCase();
const byCode = (cfg) => Object.fromEntries(cfg.teams.map((t) => [t.code, t]));
const tl = (T, c, { link = true } = {}) => (c ? `${link ? `<a href="/wjc/${lc(c)}/">` : ""}<span class="flag">${T[c].flag}</span> ${esc(T[c].name)}${link ? "</a>" : ""}` : `<span class="muted">TBD</span>`);

/** Two-sided win-probability bar. */
function bar(pa, a, b, T) {
  const ca = "var(--wjc-a, #3b82f6)", cb = "var(--wjc-b, #ef4444)";
  return `<span class="wb" role="img" aria-label="${attr(`${T[a].name} ${pc(pa)}, ${T[b].name} ${pc(1 - pa)}`)}"><b class="wb-p">${pc(pa)}</b><span class="wb-t"><i style="width:${(pa * 100).toFixed(1)}%;background:${ca}"></i><i style="width:${((1 - pa) * 100).toFixed(1)}%;background:${cb}"></i></span><b class="wb-p">${pc(1 - pa)}</b></span>`;
}


/** One plain-English line on why the model leans the way it does: the biggest rating differences between the two teams. */
function whyLine(F, a, b, T) {
  const A = F.ratings?.[a], B = F.ratings?.[b];
  if (!A || !B) return "";
  const parts = [["World Junior record", (A.results ?? 0) - (B.results ?? 0)], ["lineup", A.roster - B.roster], ["home ice", (A.host ?? 0) - (B.host ?? 0)], ["analysts' depth views", (A.analysts ?? 0) - (B.analysts ?? 0)], ["this tournament so far", (A.form ?? 0) - (B.form ?? 0)]]
    .filter(([, d]) => Math.abs(d) >= 0.1).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, 3);
  if (!parts.length) return `<span class="muted small">Why: the two are rated about even.</span>`;
  const gap = A.rating - B.rating, lead = gap >= 0 ? a : b;
  const txt = parts.map(([k, d]) => `${k} (${d > 0 ? T[a].name : T[b].name} +${Math.abs(d).toFixed(1)})`).join(", ");
  return `<span class="muted small why-line">Why ${esc(T[lead].name)}: ${txt}.</span>`;
}

/** Every game: date, teams, win probability, projected score, overtime chance. Played games show the result. */
export function gamesTable(ctx, { focus = null } = {}) {
  const { cfg, forecast: F } = ctx.wjc, T = byCode(cfg), B = F.bracket;
  const proj = { 21: B.relegation, 22: B.qf[0], 23: B.qf[1], 24: B.qf[2], 25: B.qf[3], 26: B.sf[0], 27: B.sf[1], 28: B.bronze, 29: B.final };
  const rows = cfg.schedule.filter((g) => !focus || g.a === focus || g.b === focus || !g.a).map((g) => {
    const f = F.games[g.n], pj = proj[g.n];
    if (f) {
      const res = f.result;
      const mid = res ? `<b class="wscore">${res.a}–${res.b}${res.ot ? ` ${esc(res.ot)}` : ""}</b>` : bar(f.pa, g.a, g.b, T);
      const sub = res ? `<span class="muted small">Final</span>` : `<span class="muted small">Projected ${f.la.toFixed(1)}–${f.lb.toFixed(1)} · OT ${pc(f.ot)}</span><br>${whyLine(F, g.a, g.b, T)}`;
      return `<tr><td>${localTime(g.utc, "datetime")}</td><td class="muted">${esc(g.round.replace("Group ", "Gp "))}</td><td class="wg">${tl(T, g.a)}<span class="muted"> vs </span>${tl(T, g.b)}<a class="gc-link" href="/wjc/game/${g.n}/">Game center</a></td><td class="wp-cell">${mid}${sub}</td></tr>`;
    }
    const lbl = pj ? `<span class="muted small">Projected matchup: ${tl(T, pj.a, { link: false })} vs ${tl(T, pj.b, { link: false })}</span>` : "";
    const mid = pj ? bar(pj.pa, pj.a, pj.b, T) : `<span class="muted">Set after the group stage</span>`;
    return `<tr class="tbd"><td>${localTime(g.utc, "datetime")}</td><td class="muted">${esc(g.round)}</td><td class="wg">${lbl || '<span class="muted">TBD</span>'}</td><td class="wp-cell">${mid}</td></tr>`;
  }).join("");
  return `<div class="table-wrap"><table class="tbl wjc-games"><thead><tr><th>When</th><th>Round</th><th>Game</th><th>Win chance</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

/** The tournament odds table for all ten teams. */
export function oddsTable(ctx) {
  const { cfg, forecast: F } = ctx.wjc, T = byCode(cfg);
  const rows = Object.values(F.odds).sort((a, b) => b.gold - a.gold || b.medal - a.medal);
  const max = Math.max(...rows.map((o) => o.gold), 0.01);
  const body = rows.map((o) => `<tr>
    <td><a class="team-cell" href="/wjc/${lc(o.code)}/"><span class="flag">${T[o.code].flag}</span><b>${esc(T[o.code].name)}</b></a></td>
    <td class="n muted">${o.group}</td>
    <td class="n" title="Goals per game vs an average team: ${o.results >= 0 ? "+" : ""}${o.results.toFixed(2)} from World Junior results since 2018 (fitted), ${o.analysts >= 0 ? "+" : ""}${o.analysts.toFixed(2)} from analysts' depth views, ${o.roster >= 0 ? "+" : ""}${o.roster.toFixed(2)} from the lineup, ${o.host >= 0 ? "+" : ""}${o.host.toFixed(2)} home ice.">${o.rating >= 0 ? "+" : ""}${o.rating.toFixed(2)}</td>
    <td class="n">${pc(o.winGroup)}</td><td class="n">${pc(o.qf)}</td><td class="n">${pc(o.sf)}</td><td class="n">${pc(o.final)}</td>
    <td class="n gold-cell"><span class="gold-bar"><i style="width:${(o.gold / max) * 100}%"></i></span><b>${pc(o.gold, 1)}</b></td>
    <td class="n">${pc(o.medal)}</td><td class="n ${o.rel >= 0.15 ? "down" : "muted"}">${pc(o.rel)}</td></tr>`).join("");
  return `<div class="table-wrap"><table class="tbl sortable compact wjc-odds"><thead><tr><th>Team</th><th class="n">Gp</th><th class="n" title="Goals per game vs an average team">Rating</th><th class="n">Win group</th><th class="n">Quarters</th><th class="n">Semis</th><th class="n">Final</th><th class="n">Gold</th><th class="n">Medal</th><th class="n" title="Finishing fifth in the group and losing the relegation game">Relegated</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

const matchCard = (T, m, tag) => {
  const row = (c, p, seed) => `<div class="bk-t${m.win === c ? " win" : ""}"><span class="bk-s">${seed ?? ""}</span><span class="flag">${T[c].flag}</span><b>${esc(T[c].name)}</b><em>${pc(p)}</em></div>`;
  return `<div class="bk-m"><div class="bk-h"><span>${esc(m.label)}</span><span class="muted">${m.la}–${m.lb}</span></div>${row(m.a, m.pa, tag?.[0])}${row(m.b, 1 - m.pa, tag?.[1])}</div>`;
};

/** /wjc/bracket/: the mock bracket, the likeliest matchups, and group finish odds. */
export function bracketPage(ctx) {
  const { cfg, forecast: F } = ctx.wjc, T = byCode(cfg), B = F.bracket;
  const seed = { qf: [["A1", "B4"], ["B2", "A3"], ["B1", "A4"], ["A2", "B3"]] };
  const title = (c) => `<span class="flag">${T[c].flag}</span> <b>${esc(T[c].name)}</b>`;
  const slotList = (key, label) => `<div class="slot"><h4>${esc(label)}</h4>${(F.slots[key] ?? []).map((s) => `<div class="slot-row">${title(s.pair[0])} <span class="muted">vs</span> ${title(s.pair[1])}<em>${pc(s.p)}</em></div>`).join("")}</div>`;
  const groupTbl = (g) => {
    const ts = Object.values(F.odds).filter((o) => o.group === g).sort((a, b) => b.pts - a.pts);
    return `<section class="card"><h2>Group ${g} <span class="muted small">${g === "A" ? "Red Deer" : "Edmonton"} · projected finish</span></h2>
      <div class="table-wrap"><table class="tbl compact"><thead><tr><th>Team</th><th class="n">Proj. pts</th>${[1, 2, 3, 4, 5].map((i) => `<th class="n">${i}${["st", "nd", "rd", "th", "th"][i - 1]}</th>`).join("")}</tr></thead><tbody>
      ${ts.map((o) => `<tr><td>${tl(T, o.code)}</td><td class="n"><b>${o.pts.toFixed(1)}</b></td>${o.rank.map((p, i) => `<td class="n heat" style="--h:${Math.min(1, p * 1.4).toFixed(2)}">${pc(p)}${i === 3 ? "" : ""}</td>`).join("")}</tr>`).join("")}
      </tbody></table></div></section>`;
  };
  const champ = Object.values(F.odds).sort((a, b) => b.gold - a.gold).slice(0, 5);
  const body = `<section class="hero wjc-hero"><div><p class="eyebrow"><a href="/wjc/">${esc(cfg.name)}</a> · mock bracket</p><h1>Projected World Juniors bracket</h1>
    <p class="lede">We play the whole tournament ${F.sims.toLocaleString()} times from team ratings built on recent results, public roster projections and each team's projected lineup. Until a group is finished, this bracket seeds it by its average finish; once all of a group's games are played it switches to the real standings. It takes the favourite in each game. The odds below show how often each result really happens.</p></div></section>
  <div id="wjc-ctl"></div>
  <div class="rec-tiles" id="wjc-tiles"><div class="tile-stat"><b>${T[B.champion].flag} ${esc(T[B.champion].name)}</b><span>Projected gold · ${pc(F.odds[B.champion].gold)} to win it</span></div>
    <div class="tile-stat"><b>${T[B.silver].flag} ${esc(T[B.silver].name)}</b><span>Projected silver · ${pc(F.odds[B.silver].medal)} to medal</span></div>
    <div class="tile-stat"><b>${T[B.bronzeWinner].flag} ${esc(T[B.bronzeWinner].name)}</b><span>Projected bronze · ${pc(F.odds[B.bronzeWinner].medal)} to medal</span></div>
    <div class="tile-stat"><b>${T[B.relegation.a === B.relegation.win ? B.relegation.b : B.relegation.a].flag} ${esc(T[B.relegation.a === B.relegation.win ? B.relegation.b : B.relegation.a].name)}</b><span>Projected relegation · ${pc(F.odds[B.relegation.a === B.relegation.win ? B.relegation.b : B.relegation.a].rel)} chance</span></div></div>
  <section class="card bk-card" id="wjc-bracket"><h2>Mock bracket <span class="muted small">favourite advances · win chance in each game</span></h2>
    <div class="bk">
      <div class="bk-col"><h3>Quarterfinals</h3>${B.qf.map((m, i) => matchCard(T, m, seed.qf[i])).join("")}</div>
      <div class="bk-col mid"><h3>Semifinals</h3>${B.sf.map((m) => matchCard(T, m)).join("")}</div>
      <div class="bk-col end"><h3>Gold medal</h3>${matchCard(T, B.final)}<h3 class="sub">Bronze medal</h3>${matchCard(T, B.bronze)}<h3 class="sub">Relegation game</h3>${matchCard(T, B.relegation, ["5A", "5B"])}</div>
    </div>
    ${B.groupsDone?.A && B.groupsDone?.B ? `<p class="src-note"><b>Group stage finished.</b> Seeds and quarterfinal matchups come from the real standings; the semifinals are reseeded from the actual quarterfinal winners as they finish.</p>` : B.groupsDone?.A || B.groupsDone?.B ? `<p class="src-note"><b>Group ${B.groupsDone.A ? "A" : "B"} is finished</b>, so its seeds are the real standings; the other group is still a projection.</p>` : ""}
    <p class="src-note">Quarterfinals follow the usual IIHF pairings (A1–B4, B2–A3, B1–A4, A2–B3); the schedule doesn't say which game is which, so the order is our assumption. The semifinals are reseeded, not drawn from the bracket: the four quarterfinal winners are ranked by group finish, then points, goal difference, goals scored and pre-tournament seeding, and the best plays the lowest (Semifinal 1) while the middle two meet (Semifinal 2). Which semifinal gets which slot is our assumption. The two fifth-place teams play one relegation game on Jan 2.</p></section>
  <h2 class="section-h">Who wins gold</h2>
  <section class="card">${champ.map((o) => `<div class="odds-bar"><span class="flag">${T[o.code].flag}</span><span class="ob-name">${esc(T[o.code].name)}</span><span class="ob-track"><span style="width:${(o.gold / champ[0].gold) * 100}%"></span></span><b>${pc(o.gold, 1)}</b></div>`).join("")}</section>
  <h2 class="section-h">Tournament odds</h2><section class="card" id="wjc-odds">${oddsTable(ctx)}</section>
  <div class="gc-grid" style="margin-top:20px">${groupTbl("A")}${groupTbl("B")}</div>
  <h2 class="section-h">Likeliest matchups</h2>
  <section class="card"><div class="slots">${["QF1", "QF2", "QF3", "QF4", "SF1", "SF2", "Final", "Bronze"].map((k) => slotList(k, { QF1: "Quarterfinal 1 (A1–B4)", QF2: "Quarterfinal 2 (B2–A3)", QF3: "Quarterfinal 3 (B1–A4)", QF4: "Quarterfinal 4 (A2–B3)", SF1: "Semifinal 1 (best-ranked winner vs lowest)", SF2: "Semifinal 2 (the middle two winners)", Final: "Gold medal game", Bronze: "Bronze medal game" }[k])).join("")}</div></section>
  <h2 class="section-h">All games</h2><section class="card" id="wjc-games">${gamesTable(ctx)}</section>
  <div style="margin-top:20px">${modelCard(ctx)}</div>`;
  return page({ site: ctx.site, title: "World Juniors 2027 mock bracket and predictions", description: "Projected 2027 World Juniors bracket: win probability for every game, medal and relegation odds for all ten teams from 20,000 simulated tournaments.", path: "/wjc/bracket/", active: "/wjc/", body, scripts: ["/assets/wjc-live.js#module"] });
}


/** How the forecast is made, and how the same model did on past World Juniors. */
export function modelCard(ctx) {
  const F = ctx.wjc.forecast, b = F.backtest, m = F.model ?? {};
  const st = ctx.wjc.cfg.teams.map((t) => ctx.wjc.teams[t.code]?.roster?.status);
  const known = st.filter((x) => x === "final").length, camp = st.filter((x) => x === "camp").length;
  const bt = b ? `<p><b>How it has done.</b> Replaying 2021–2026 one game at a time, using only the games played before each one, it picked ${(b.accuracy * 100).toFixed(0)}% of ${b.games} winners (the 2026 tournament, never used to set the model: ${(b.holdout2026.accuracy * 100).toFixed(0)}% of ${b.holdout2026.n}). Its log loss was ${b.logLoss.toFixed(2)} against ${b.coinFlip.toFixed(2)} for a coin flip (lower is better).</p>
    <div class="table-wrap"><table class="tbl compact"><thead><tr><th>Favourite's chance</th><th>Games</th><th>Predicted</th><th>Won</th></tr></thead><tbody>${b.buckets.map((x) => `<tr><td>${x.range}</td><td class="n">${x.n}</td><td class="n">${(x.predicted * 100).toFixed(0)}%</td><td class="n">${(x.actual * 100).toFixed(0)}%</td></tr>`).join("")}</tbody></table></div>` : "";
  return `<section class="card"><h2>How the forecast works</h2>
    <p><b>Team strength is learned from results.</b> A Poisson regression is fitted on every World Junior game since 2018 (${m.games ?? "?"} games, plus this tournament as it is played): each team gets one strength, and a team's goals in a game follow from the gap between the two strengths. Older games count less (half-life ${m.halfLife ?? 4} years, because every roster is new) and games from this tournament count ${m.live ?? 6} times as much as a past one, so ratings move after every game (and the page re-rates every team in your browser the minute a result comes in). A ridge penalty stops a few blowouts from over-rating a team.</p>
    <p><b>Then the lineup.</b> Each team's named roster (${known} confirmed, ${camp} still at camp or preliminary; ${10 - known - camp} not yet announced and projected from NHL draft picks, junior and pro production and last year's team) is scored on production, draft pedigree and ice time, and moves the rating by up to about a goal a game, less when we know little of it. Reporters' depth views get a 20% say. Both of these stand in for a roster we haven't seen play yet, so they fade as a team plays: after 6 games they count half as much. The host (Canada) gets a small home-ice edge.</p>
    <p><b>Then the tournament.</b> The groups, quarterfinals, relegation game and medal games are played ${F.sims.toLocaleString("en-US")} times, using results already in. Rosters refresh from Wikipedia and federation announcements, results from Wikipedia, and the model is refitted on every site build.</p>
    ${bt}
    <p class="muted small">A forecast, not a betting line: a tournament is 29 games and the playoffs are single games. Code and data: <code>src/lib/wjcmodel.mjs</code>, <code>config/wjc/history.json</code>, <code>scripts/wjc-backtest.mjs</code>.</p></section>`;
}

/** A team page's forecast card. */
export function teamForecast(ctx, t) {
  const { cfg, forecast: F } = ctx.wjc, T = byCode(cfg), o = F.odds[t.code];
  const rank = o.rank;
  const stat = (k, v) => `<div class="tile-stat"><b>${v}</b><span>${k}</span></div>`;
  return `<section class="card card-accent"><h2>${esc(t.name)} tournament forecast</h2>
    <div class="rec-tiles">${stat("Gold", pc(o.gold, 1))}${stat("Medal", pc(o.medal))}${stat("Reach semis", pc(o.sf))}${stat(o.rel >= 0.05 ? "Relegation risk" : "Win group", o.rel >= 0.05 ? pc(o.rel) : pc(o.winGroup))}</div>
    <h3>Group ${t.group} finish</h3><div class="finish">${rank.map((p, i) => `<div class="fin" title="${i + 1}${["st", "nd", "rd", "th", "th"][i]} place: ${pc(p, 1)}"><i style="height:${Math.max(3, p * 100)}%"></i><span>${i + 1}</span><em>${pc(p)}</em></div>`).join("")}</div>
    <h3>Rating</h3><p class="muted small">${o.rating >= 0 ? "+" : ""}${o.rating.toFixed(2)} goals per game vs an average team, built from: <b>${o.results >= 0 ? "+" : ""}${o.results.toFixed(2)}</b> World Junior results since 2018 (recent years count more${o.form ? `; <b>${o.form >= 0 ? "+" : ""}${o.form.toFixed(2)}</b> of it from this tournament so far` : ""}), <b>${o.analysts >= 0 ? "+" : ""}${o.analysts.toFixed(2)}</b> from reporters' depth views, <b>${o.roster >= 0 ? "+" : ""}${o.roster.toFixed(2)}</b> from the ${o.complete >= 0.9 ? "named" : "projected"} lineup (${Math.round(o.complete * 100)}% of it known)${o.host ? `, <b>+${o.host.toFixed(2)}</b> for home ice` : ""}. The results part is refit on every build, so it moves as games finish.</p>
    <h3>Games</h3>${gamesTable(ctx, { focus: t.code })}
    <p class="muted small"><a href="/wjc/bracket/">Full mock bracket and tournament odds →</a></p></section>`;
}
