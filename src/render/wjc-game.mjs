// World Juniors game centers: one page per game (the 12 exhibition games and the 20 group games), the same layout for both:
// scoreboard, win chance, projected / reported lines for both teams, scoring summary, and the box score once Hockey Canada's feed has it.
import { esc, attr, localTime, page, stage } from "./html.mjs";
import { gameCard, projBlock, lineBlock } from "./wjc-pre.mjs";
import { goalsHtml } from "../../public/assets/wjcpre-core.js";

const code = (c) => c.toLowerCase();

/** Every game as { url, kind, ... } in one shape, exhibition and tournament alike. */
export function allGames(ctx) {
  const { cfg, pre, forecast } = ctx.wjc;
  const out = [];
  for (const g of pre.games) out.push({ ...g, key: `pre-${g.n}`, url: `/wjc/game/pre-${g.n}/`, exhibition: true, kind: "Exhibition" });
  const fg = Object.values(forecast.games ?? {});
  for (const s of cfg.schedule) {
    if (!s.a || !s.b) continue;
    const f = fg.find((x) => x.n === s.n) ?? {};
    const res = f.result && f.result.a != null ? { a: f.result.a, b: f.result.b, ot: f.result.ot ?? null } : null;
    const t = Date.parse(s.utc), now = Date.parse(ctx.site.builtAt);
    out.push({ n: s.n, key: `${s.n}`, url: `/wjc/game/${s.n}/`, exhibition: false, kind: s.round, utc: s.utc, a: s.a, b: s.b, city: s.venue, venue: cfg.venues[s.venue] ?? s.venue,
      result: res, live: null, detail: null, p: f.pa ?? null, la: f.la, lb: f.lb, top: f.top, ot: f.ot,
      status: res ? "final" : now >= t && now < t + 3 * 3600e3 ? "live" : now >= t + 3 * 3600e3 ? "awaiting" : "scheduled" });
  }
  return out;
}

const skaterTable = (t, rows) => !rows?.length ? "" : `<div class="table-wrap"><table class="tbl compact"><thead><tr><th>#</th><th>Skater</th><th>Pos</th><th class="n">G</th><th class="n">A</th><th class="n">P</th><th class="n">SOG</th><th class="n">PIM</th></tr></thead><tbody>
  ${rows.slice().sort((a, b) => b.pts - a.pts || b.g - a.g || b.sog - a.sog).map((p) => `<tr${p.pts ? ' class="hot"' : ""}><td>${esc(p.no)}</td><td>${esc(p.name)}</td><td>${esc(p.pos)}</td><td class="n">${p.g}</td><td class="n">${p.a}</td><td class="n">${p.pts}</td><td class="n">${p.sog}</td><td class="n">${p.pim}</td></tr>`).join("")}</tbody></table></div>`;
const goalieTable = (rows) => !rows?.length ? "" : `<div class="table-wrap"><table class="tbl compact"><thead><tr><th>#</th><th>Goalie</th><th class="n">SA</th><th class="n">SV</th><th class="n">SV%</th><th class="n">TOI</th></tr></thead><tbody>
  ${rows.map((p) => `<tr><td>${esc(p.no)}</td><td>${esc(p.name)}</td><td class="n">${p.sa}</td><td class="n">${p.sv}</td><td class="n">${p.svp != null ? p.svp.toFixed(3).replace(/^0/, "") : "–"}</td><td class="n">${esc(p.toi)}</td></tr>`).join("")}</tbody></table></div>`;

export function gamePage(ctx, g) {
  const { cfg, teams, pre } = ctx.wjc;
  const T = Object.fromEntries(cfg.teams.map((t) => [t.code, t]));
  const ta = teams[g.a], tb = teams[g.b];
  const pa = g.p, probBar = pa != null && g.status !== "final" ? `<section class="card gc-prob"><h2>Win chance <span class="muted small">our rating model${g.exhibition ? ", assuming each team's best lineup (exhibition lineups rotate)" : ""}</span></h2>
    <div class="gc-bar"><span style="width:${(pa * 100).toFixed(1)}%"></span></div>
    <div class="gc-bar-l"><b>${T[g.a].flag} ${esc(T[g.a].name)} ${Math.round(pa * 100)}%</b><b>${Math.round((1 - pa) * 100)}% ${esc(T[g.b].name)} ${T[g.b].flag}</b></div>
    ${g.la != null ? `<p class="muted small">Expected score ${g.la.toFixed(1)}–${g.lb.toFixed(1)}${g.top?.[0] ? ` · likeliest ${g.top[0].a}–${g.top[0].b}` : ""}. <a href="/wjc/bracket/">Tournament odds →</a></p>` : ""}</section>` : "";
  const det = g.detail, pl = det?.players;
  const side = (c) => (pl?.[c] ? `<div class="gc-box"><h3>${T[c].flag} ${esc(T[c].name)}</h3>${skaterTable(c, pl[c].skaters)}${goalieTable(pl[c].goalies)}</div>` : "");
  const stats = det ? `<div class="gc-stats">${[["Shots on goal", det.sog?.a, det.sog?.b], ["Penalty minutes", det.pim?.a, det.pim?.b]].filter((r) => r[1] != null).map((r) => `<div><b>${r[1]}</b><span>${r[0]}</span><b>${r[2]}</b></div>`).join("")}</div>` : "";
  const lineCol = (t) => (t.reported ? lineBlock(t) : projBlock(t));
  const hasBox = pl && (pl[g.a]?.skaters?.length || pl[g.b]?.skaters?.length);
  const rec = (c) => { const r = pre.records[c]; return g.exhibition && r ? `${r.w}-${r.l}${r.otl ? `-${r.otl}` : ""} in exhibition` : ""; };
  const sc = g.result ?? g.live;
  const won = (s2) => (sc && (s2 === "a" ? sc.a > sc.b : sc.b > sc.a) ? " won" : "");
  const stTxt = g.status === "final" ? `Final${g.result?.ot ? ` ${g.result.ot}` : ""}` : g.status === "live" ? `<span class="live-dot">${esc(g.live?.label && !/^\d/.test(g.live.label) ? g.live.label : "In progress")}</span>` : g.status === "awaiting" ? "Score pending" : localTime(g.utc, "datetime");
  const tm = (c, k) => `<a class="gb-team pg-team${won(k)}" href="/wjc/${code(c)}/"><span class="gb-flag">${T[c].flag}</span><b>${esc(T[c].name)}</b><span class="muted small">${esc(rec(c))}</span></a>`;
  const board = `<div class="gc-board" ${g.exhibition ? `id="g${g.n}" data-pre-n="${g.n}" data-a="${attr(g.a)}" data-b="${attr(g.b)}" data-utc="${attr(g.utc)}"` : ""} data-status="${g.status}">
    ${tm(g.a, "a")}
    <div class="gb-mid"><span class="pg-kind">${esc(g.kind)}</span><div class="gb-score"><em data-s="a" class="${won("a").trim()}">${sc ? sc.a : ""}</em><i>${sc ? "–" : "vs"}</i><em data-s="b" class="${won("b").trim()}">${sc ? sc.b : ""}</em></div><span class="gb-st pg-st" data-st>${stTxt}</span>${det?.sog?.a != null && g.status !== "scheduled" ? `<span class="pg-foot">Shots ${det.sog.a}–${det.sog.b}</span>` : ""}</div>
    ${tm(g.b, "b")}</div>`;
  const body = `<div class="gc">
    <p class="eyebrow gc-eye"><a href="/wjc/${g.exhibition ? "pre/" : ""}">${g.exhibition ? "Road to World Juniors" : esc(cfg.name)}</a> · ${esc(g.kind)} · game ${g.n}</p>
    <section class="card gc-top">${board}
      <p class="gc-meta muted">${localTime(g.utc, "datetime")} · ${esc(g.venue)}, ${esc(g.city)}${g.exhibition ? " · doesn't count in the tournament standings" : ""}</p></section>
    <div class="gc-two">
      <section class="card"><h2>Scoring</h2><div data-goals="${g.n}">${goalsHtml(det?.goals) || ""}</div>${det?.goals?.length ? "" : `<p class="empty">${g.status === "scheduled" ? "The game hasn't started." : g.status === "final" ? "No goals were scored." : "No goals yet."}</p>`}${stats}</section>
      ${probBar || `<section class="card"><h2>Teams</h2><div class="flag-list">${[g.a, g.b].map((c) => `<a href="/wjc/${code(c)}/">${T[c].flag} ${esc(T[c].name)}</a>`).join("")}</div></section>`}
    </div>
    <h2 class="section-h">Lines <span class="muted small">${g.exhibition ? "reported when a team or reporter publishes them, otherwise built from the final roster" : "projected from the roster"}</span></h2>
    <div class="gc-lines">${lineCol(ta)}${lineCol(tb)}</div>
    ${hasBox ? `<h2 class="section-h">Box score</h2><div class="gc-boxes">${side(g.a)}${side(g.b)}</div><p class="muted small">From Hockey Canada's game sheet; refreshes with each site build.</p>` : ""}
    <h2 class="section-h">More games</h2>
    <div class="wpre-grid">${gamesFor(ctx, g).map((x) => gameCard(cfg, x, { hooks: x.exhibition, href: x.url })).join("")}</div>
    <p class="muted small"><a href="${g.exhibition ? "/wjc/pre/" : "/wjc/"}">${g.exhibition ? "All exhibition games" : "Full schedule"} →</a> · <a href="/wjc/${code(g.a)}/">${esc(T[g.a].name)}</a> · <a href="/wjc/${code(g.b)}/">${esc(T[g.b].name)}</a></p>
  </div>`;
  return page({ site: ctx.site, title: `${T[g.a].name} vs ${T[g.b].name}: World Juniors ${g.exhibition ? "exhibition " : ""}game center`, description: `${T[g.a].name} vs ${T[g.b].name} at the 2027 World Juniors (${g.kind}): live score, scoring, lines for both teams, box score and win chance.`, path: g.url, active: "/wjc/", body });
}

/** The other games involving either team (up to four), nearest first. */
function gamesFor(ctx, g) {
  return allGames(ctx).filter((x) => x.key !== g.key && x.exhibition === g.exhibition && [g.a, g.b].some((c) => x.a === c || x.b === c))
    .sort((a, b) => Math.abs(Date.parse(a.utc) - Date.parse(g.utc)) - Math.abs(Date.parse(b.utc) - Date.parse(g.utc))).slice(0, 4)
    .sort((a, b) => Date.parse(a.utc) - Date.parse(b.utc));
}
