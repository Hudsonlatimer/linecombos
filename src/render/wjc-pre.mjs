// World Juniors pre-tournament (exhibition) games: the /wjc/pre/ page, the home-page card, and the team-page box.
// The markup carries data- hooks (data-pre-n, data-s, data-st) so public/assets/wjc-pre.js can update scores in place.
import { esc, attr, localTime, page, stage } from "./html.mjs";
import { mtDate, goalsHtml, standings, standingsHtml } from "../../public/assets/wjcpre-core.js";
import { rankGroup } from "../../public/assets/wjcsim.js";

const code = (c) => c.toLowerCase();
const WEEKDAY = (utc) => new Date(Date.parse(utc) - 7 * 3600e3).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

const stText = (g) => {
  if (g.status === "final") return `Final${g.result.ot ? ` ${g.result.ot}` : ""}`;
  if (g.status === "live") return `<span class="live-dot">${esc(g.live?.label && !/\d{1,2}:\d{2}\s*[ap]m/i.test(g.live.label) ? g.live.label : "In progress")}</span>`;
  if (g.status === "awaiting") return "Score pending";
  return localTime(g.utc, "datetime");
};

const shots = (g) => (g.detail?.sog?.a != null && g.status !== "scheduled" ? `Shots ${g.detail.sog.a}–${g.detail.sog.b}` : "");

/** One game as a small card: used on the home page, the hub and team pages. */
export function gameCard(cfg, g, { focus = null, big = false, hooks = true, href = null } = {}) {
  const T = Object.fromEntries(cfg.teams.map((t) => [t.code, t]));
  const r = g.result ?? g.live;
  const key = g.key ?? `pre-${g.n}`, tour = !String(key).startsWith("pre-");
  const team = (c, side) => `<span class="pg-team${r && (side === "a" ? r.a > r.b : r.b > r.a) ? " won" : ""}${c === focus ? " me" : ""}"><span class="pg-flag">${T[c].flag}</span><b>${esc(big ? T[c].name : c)}</b><em data-s="${side}">${r ? (side === "a" ? r.a : r.b) : ""}</em></span>`;
  const p = g.p != null && g.status !== "final" ? `<span class="pg-p" title="Our rating model's win chance.${tour ? "" : " It assumes both teams dress their best players; exhibition lineups rotate, so treat it loosely."}">${g.p >= 0.5 ? `${esc(g.a)} ${Math.round(g.p * 100)}%` : `${esc(g.b)} ${Math.round((1 - g.p) * 100)}%`}</span>` : "";
  return `<a class="pg${big ? " pg-lg" : ""}${g.headline ? " pg-hot" : ""}" ${hooks ? `id="${tour ? "gt" : "g"}${g.n}"` : ""} href="${href ?? `/wjc/game/${key}/`}" ${hooks ? `data-pre-n="${key}" data-a="${attr(g.a)}" data-b="${attr(g.b)}" data-utc="${attr(g.utc)}"` : ""} data-status="${g.status}">
    <span class="pg-top"><span class="pg-kind">${esc(g.kind ?? "Exhibition")}</span><span class="pg-st" data-st>${stText(g)}</span><span class="pg-where">${esc(g.city)}</span></span>
    ${team(g.a, "a")}${team(g.b, "b")}${p || shots(g) ? `<span class="pg-foot">${shots(g) || p}</span>` : ""}</a>`;
}

/** Which games to feature right now: anything in progress, then the next few, then the latest finals. */
export function featured(games, max = 4) {
  const live = games.filter((g) => g.status === "live" || g.status === "awaiting");
  const next = games.filter((g) => g.status === "scheduled");
  const done = games.filter((g) => g.status === "final").slice(-2).reverse();
  const out = [...live, ...next.slice(0, Math.max(1, max - live.length - Math.min(done.length, 1))), ...done];
  return out.slice(0, max);
}

const preOn = (pre, now) => pre?.games?.length && now < Date.parse(pre.games.at(-1).utc) + 6 * 3600e3;

const TOUR_END = Date.parse("2027-01-06T06:00:00Z");
const tourOn = (pre, now) => pre?.tour?.length && now > Date.parse(pre.tour[0].utc) - 12 * 3600e3 && now < TOUR_END;

/** The home-page card while the tournament is on: what is live, what is next, what just finished. */
function tourCard(ctx) {
  const { pre, cfg } = ctx.wjc;
  const now = Date.parse(ctx.site.builtAt);
  const live = pre.tour.filter((g) => g.status === "live" || g.status === "awaiting").length;
  const done = pre.tour.filter((g) => g.status === "final").length;
  const today = new Date(now - 7 * 3600e3).toISOString().slice(0, 10);
  const todays = pre.tour.filter((g) => new Date(Date.parse(g.utc) - 7 * 3600e3).toISOString().slice(0, 10) === today);
  const show = todays.length ? [...todays, ...featured(pre.tour.filter((g) => !todays.includes(g)), Math.max(0, 6 - todays.length))].slice(0, 8) : featured(pre.tour, 6);
  return `<section class="card pre-home tour-home" data-pre-wrap>
    <div class="pre-head"><div><p class="eyebrow">2027 World Juniors · Edmonton &amp; Red Deer</p><h2>${live ? "Live now" : todays.length ? "Today's games" : "Next games"} <span class="pre-livebadge" data-pre-live ${live ? "" : "hidden"}>LIVE</span></h2></div><a class="more" href="/wjc/">Groups, lineups &amp; bracket →</a></div>
    <div class="wpre-grid">${show.map((g) => gameCard(cfg, g)).join("")}</div>
    <p class="pre-foot muted small">${done} of ${pre.tour.length} group games played. Scores, goals and penalties update on their own; tap a game for lines and the live box score. <a href="/wjc/bracket/">Bracket &amp; odds →</a></p>
  </section>`;
}

/** The home-page card while the exhibition games are on. */
export function homePreCard(ctx) {
  const { pre, cfg } = ctx.wjc;
  if (tourOn(pre, Date.parse(ctx.site.builtAt))) return tourCard(ctx);
  if (!preOn(pre, Date.parse(ctx.site.builtAt))) return "";
  const show = featured(pre.games, 4);
  const done = pre.games.filter((g) => g.status === "final").length;
  const can = ctx.wjc.teams.CAN;
  return `<section class="card pre-home" data-pre-wrap>
    <div class="pre-head"><div><p class="eyebrow">Road to World Juniors · exhibition games</p><h2>${done} of ${pre.games.length} played <span class="pre-livebadge" data-pre-live hidden>LIVE</span></h2></div><a class="more" href="/wjc/pre/">All games, scores &amp; lineups →</a></div>
    <div class="wpre-grid">${show.map((g) => gameCard(cfg, g)).join("")}</div>
    <p class="pre-foot muted small">Scores post minutes after the final horn and refresh on their own. ${can?.stage === "reported" ? `Canada's lines: <a href="/wjc/can/#lines">see them</a>. ` : ""}The tournament starts <a href="/wjc/">Dec 26 →</a></p>
  </section>`;
}

/** Sidebar box on a team page: that team's exhibition games. */
export function teamPreCard(ctx, t) {
  const { pre, cfg } = ctx.wjc;
  const grp = (pre?.tour ?? []).filter((g) => g.a === t.code || g.b === t.code);
  const mine = (pre?.games ?? []).filter((g) => g.a === t.code || g.b === t.code);
  if (!mine.length && !grp.length) return "";
  const rec = pre.records[t.code];
  const groupBox = grp.length ? `<section class="card pre-team" data-pre-wrap><h2>Group games</h2><div class="pre-stack">${grp.map((g) => gameCard(cfg, g, { focus: t.code })).join("")}</div></section>` : "";
  if (!mine.length) return groupBox;
  return groupBox + `<section class="card pre-team" data-pre-wrap><h2>Exhibition games ${rec ? `<span class="muted small">${rec.w}-${rec.l}${rec.otl ? `-${rec.otl}` : ""}</span>` : ""}</h2>
    <div class="pre-stack">${mine.map((g) => gameCard(cfg, g, { focus: t.code })).join("")}</div>
    <p class="muted small"><a href="/wjc/pre/">All exhibition games →</a></p></section>`;
}

export const projBlock = (t) => {
  const P = t.pool, nm = (id) => (P[id] ? `${P[id].first?.[0] ?? ""}. ${P[id].last}` : "");
  const chips = (ids) => ids.map((id) => `<span class="wchip"><span class="wn">${esc(nm(id))}</span></span>`).join("");
  const pr = t.projection;
  return `<div class="card pre-lines"><h3>${t.flag} ${esc(t.name)} ${stage(t.stage)}</h3>
    <p class="meta">${t.roster?.status === "final" ? "Built from the final roster" : "Projected"} by our model. Replaced by the real lines once they are reported. <a href="/wjc/${code(t.code)}/">Full lineup →</a></p>
    ${pr.lines.map((l, i) => `<div class="wline"><span class="slot">L${i + 1}</span>${chips(l)}</div>`).join("")}
    ${pr.pairs.map((l, i) => `<div class="wline"><span class="slot">D${i + 1}</span>${chips(l)}</div>`).join("")}
    ${pr.goalies.length ? `<div class="wline"><span class="slot">G</span>${chips(pr.goalies)}</div>` : ""}</div>`;
};
export const lineBlock = (t) => {
  const r = t.reported;
  if (!r) return "";
  const ab = (n) => { const w = String(n).trim().split(/\s+/); return w.length > 1 ? `${w[0][0]}. ${w.slice(1).join(" ")}` : n; };
  const names = (l) => l.map((n) => `<span class="wchip" title="${attr(n)}"><span class="wn">${esc(ab(n))}</span></span>`).join("");
  return `<div class="card pre-lines"><h3>${t.flag} ${esc(t.name)} ${stage("reported")}</h3>
    <p class="meta">${esc(r.label ?? r.source ?? "")}${r.url ? ` · <a href="${attr(r.url)}" target="_blank" rel="noopener">source</a>` : ""}${r.reportedAt ? ` · ${esc(String(r.reportedAt).slice(0, 10))}` : ""}</p>
    ${(r.lines ?? []).map((l, i) => `<div class="wline"><span class="slot">L${i + 1}</span>${names(l)}</div>`).join("")}
    ${(r.pairs ?? []).map((l, i) => `<div class="wline"><span class="slot">D${i + 1}</span>${names(l)}</div>`).join("")}
    ${(r.goalies ?? (r.goalie ? [r.goalie] : [])).length ? `<div class="wline"><span class="slot">G</span>${names(r.goalies ?? [r.goalie])}</div>` : ""}
    ${(r.extras ?? []).length ? `<div class="wline"><span class="slot">X</span>${names(r.extras)}</div>` : ""}</div>`;
};

export function prePage(ctx) {
  const { pre, cfg, teams } = ctx.wjc;
  const byDay = new Map();
  for (const g of pre.games) { const k = mtDate(g.utc); (byDay.get(k) ?? byDay.set(k, []).get(k)).push(g); }
  const recRows = cfg.teams.map((t) => ({ t, r: pre.records[t.code] ?? { gp: 0, w: 0, l: 0, otl: 0, gf: 0, ga: 0 } }))
    .sort((a, b) => b.r.w * 2 + b.r.otl - (a.r.w * 2 + a.r.otl) || (b.r.gf - b.r.ga) - (a.r.gf - a.r.ga));
  const withLines = cfg.teams.map((t) => teams[t.code]).sort((a, b) => !!b.reported - !!a.reported);
  const done = pre.games.filter((g) => g.status === "final").length;
  const body = `<section class="hero wjc-hero"><div><p class="eyebrow">Road to World Juniors</p><h1>Pre-tournament games</h1>
    <p class="lede">Twelve exhibition games in six Alberta communities, Dec 17 to 23. They don't count in the standings, but they're the last look at every lineup before puck drop on Dec 26. ${done} of ${pre.games.length} played.</p>
    <p class="pre-live-note muted small" id="pre-live-note">Scores, shots and goals come from Hockey Canada's official feed. This page checks for updates every 20 seconds during games, and the feed itself runs about one to two minutes behind the ice. <span data-pre-checked></span></p>
    <p class="hero-cta"><a class="btn" href="/wjc/">Tournament odds &amp; projected lines →</a></p></div></section>
  <div class="layout"><div>
  ${[...byDay.entries()].map(([day, gs]) => `<h2 class="section-h">${esc(WEEKDAY(gs[0].utc))}</h2><div class="pre-days" data-pre-wrap>${gs.map((g) => `<div class="pre-item">${gameCard(cfg, g, { big: true })}<p class="pre-meta muted small">${esc(g.venue)}, ${esc(g.city)}${g.note ? ` · ${esc(g.note)}` : ""}</p><div data-goals="${g.n}">${goalsHtml(g.detail?.goals)}</div></div>`).join("")}</div>`).join("")}
  ${withLines.length ? `<h2 class="section-h" id="lines">Lines for all 10 teams</h2><div class="pre-lines-grid">${withLines.map((t) => (t.reported ? lineBlock(t) : projBlock(t))).join("")}</div>
    <p class="muted small">Teams marked Reported have lines a team or reporter published (practice lines count). The rest are our projection from each final roster, and switch to the real lines as they are reported.</p>` : ""}
  </div><aside class="side">
    <section class="card"><h2>Exhibition record</h2><div class="table-wrap"><table class="tbl compact"><thead><tr><th>Team</th><th class="n">GP</th><th class="n">W</th><th class="n">L</th><th class="n">OTL</th><th class="n">GF</th><th class="n">GA</th></tr></thead><tbody>
    ${recRows.map(({ t, r }) => `<tr><td><a href="/wjc/${code(t.code)}/">${t.flag} ${esc(t.name)}</a></td><td class="n">${r.gp}</td><td class="n">${r.w}</td><td class="n">${r.l}</td><td class="n">${r.otl}</td><td class="n">${r.gf}</td><td class="n">${r.ga}</td></tr>`).join("")}
    </tbody></table></div></section>
    <section class="card"><h2>About these games</h2><ul class="plain">
      <li>Every team plays at least twice. Canada plays Finland once and Sweden twice.</li>
      <li>Rosters can still change: teams carry extra players until the cut-down before Dec 26.</li>
      <li>Model win chances assume each team's best lineup, so they are rough guides.</li>
      <li>Sources: ${pre.sources.map((s) => `<a href="${attr(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a>`).join(", ")}.</li></ul></section>
  </aside></div>`;
  return page({ site: ctx.site, title: "World Juniors pre-tournament games: scores, schedule and lineups", description: "Every 2027 World Juniors pre-tournament game from Dec 17 to 23: live scores, schedule, results, exhibition records and the lines each team ran.", path: "/wjc/pre/", active: "/wjc/", body });
}

/** Group standings for the tournament (both groups), computed from finished group games; the browser keeps them current. */
export function standingsCard(ctx) {
  const { cfg, pre } = ctx.wjc;
  const groups = { A: [], B: [] }, seeds = {}, meta = {};
  for (const t of cfg.teams) { groups[t.group].push(t.code); seeds[t.code] = t.seed ?? 99; meta[t.code] = { name: t.name, flag: t.flag }; }
  const st = standings(groups, seeds, pre.tour ?? [], rankGroup);
  const played = Object.values(st).flat().reduce((n, r) => n + r.gp, 0) / 2;
  return `<section class="card gc-stand" data-standings data-groups="${attr(JSON.stringify(groups))}" data-seeds="${attr(JSON.stringify(seeds))}">
    <h2>Group standings <span class="muted small">${played ? `${played} of 20 group games played` : "before the first game"} · top four in each group advance</span></h2>
    <div class="stand-grid">${Object.entries(st).map(([g, rows]) => `<div><h3>Group ${g}</h3>${standingsHtml(g, rows, meta)}</div>`).join("")}</div>
    <p class="muted small">Points: 3 for a win in regulation, 2 for an OT or shootout win, 1 for an OT or shootout loss. Ties are broken by head-to-head points, goal difference, goals scored, then pre-tournament seeding.</p></section>`;
}
