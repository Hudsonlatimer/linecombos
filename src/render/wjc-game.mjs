// World Juniors game centers: one page per game (the 12 exhibition games and the 20 group games), the same layout for both:
// scoreboard, goals by period, scoring and penalties, win chance, lines for both teams, and the full box score.
// Everything between the hero and the lines is a live container: public/assets/wjc-pre.js re-renders it from Hockey Canada's feed
// (republished every 30 s), so a game page fills in goal by goal without a site build.
import { esc, attr, localTime, page } from "./html.mjs";
import { gameCard, projBlock, lineBlock } from "./wjc-pre.mjs";
import { goalsHtml, penaltiesHtml, periodsHtml, teamBoxHtml } from "../../public/assets/wjcpre-core.js";

const code = (c) => c.toLowerCase();

/** Every game as { url, kind, ... } in one shape, exhibition and tournament alike. */
export function allGames(ctx) {
  const { pre, forecast } = ctx.wjc;
  const out = [];
  for (const g of pre.games) out.push({ ...g, key: `pre-${g.n}`, url: `/wjc/game/pre-${g.n}/`, exhibition: true, kind: "Exhibition" });
  const fg = forecast.games ?? {};
  for (const t of pre.tour ?? []) {
    const f = fg[t.n] ?? {};
    // A result from Wikipedia or a hand entry counts even if Hockey Canada's feed hasn't posted the game yet.
    const res = t.result ?? (f.result && f.result.a != null ? { a: f.result.a, b: f.result.b, ot: f.result.ot ?? null } : null);
    out.push({ ...t, url: `/wjc/game/${t.n}/`, exhibition: false, result: res, status: res ? "final" : t.status, p: t.p ?? f.pa ?? null, la: f.la, lb: f.lb, top: f.top, ot: f.ot });
  }
  return out;
}

const statRow = (label, a, b) => (a == null || b == null ? "" : `<div><b>${a}</b><span>${label}</span><b>${b}</b></div>`);
/** Shots, power plays and penalty minutes as a three-column strip. */
export function statsHtml(d) {
  if (!d) return "";
  const pp = (x) => (x ? `${x[0]}/${x[1]}` : null);
  return [statRow("Shots on goal", d.sog?.a, d.sog?.b), statRow("Power plays", pp(d.ppo?.a), pp(d.ppo?.b)), statRow("Penalty minutes", d.pim?.a, d.pim?.b)].join("");
}

export function gamePage(ctx, g) {
  const { cfg, teams, pre } = ctx.wjc;
  const T = Object.fromEntries(cfg.teams.map((t) => [t.code, t]));
  const ta = teams[g.a], tb = teams[g.b];
  const key = g.key, det = g.detail, pl = det?.players;
  const pa = g.p;
  const probBar = pa != null && g.status !== "final" ? `<section class="card gc-prob"><h2>Win chance <span class="muted small">our rating model${g.exhibition ? ", assuming each team's best lineup (exhibition lineups rotate)" : ""}</span></h2>
    <div class="gc-bar"><span style="width:${(pa * 100).toFixed(1)}%"></span></div>
    <div class="gc-bar-l"><b>${T[g.a].flag} ${esc(T[g.a].name)} ${Math.round(pa * 100)}%</b><b>${Math.round((1 - pa) * 100)}% ${esc(T[g.b].name)} ${T[g.b].flag}</b></div>
    ${g.la != null ? `<p class="muted small">Expected score ${g.la.toFixed(1)}–${g.lb.toFixed(1)}${g.top?.[0] ? ` · likeliest ${g.top[0].a}–${g.top[0].b}` : ""}. <a href="/wjc/bracket/">Tournament odds →</a></p>` : ""}</section>` : "";
  const lineCol = (t) => (t.reported ? lineBlock(t) : projBlock(t));
  const rec = (c) => { const r = pre.records[c]; return g.exhibition && r ? `${r.w}-${r.l}${r.otl ? `-${r.otl}` : ""} in exhibition` : ""; };
  const sc = g.result ?? g.live;
  const won = (s2) => (sc && (s2 === "a" ? sc.a > sc.b : sc.b > sc.a) ? " won" : "");
  const stTxt = g.status === "final" ? `Final${g.result?.ot ? ` ${g.result.ot}` : ""}` : g.status === "live" ? `<span class="live-dot">${esc(g.live?.label && !/\d{1,2}:\d{2}\s*[ap]m/i.test(g.live.label) ? g.live.label : "In progress")}</span>` : g.status === "awaiting" ? "Score pending" : localTime(g.utc, "datetime");
  const tm = (c, k) => `<a class="gb-team pg-team${won(k)}" href="/wjc/${code(c)}/"><span class="gb-flag">${T[c].flag}</span><b>${esc(T[c].name)}</b><span class="muted small">${esc(rec(c))}</span></a>`;
  const board = `<div class="gc-board" id="gc-board" data-pre-n="${attr(key)}" data-a="${attr(g.a)}" data-b="${attr(g.b)}" data-utc="${attr(g.utc)}" data-status="${g.status}">
    ${tm(g.a, "a")}
    <div class="gb-mid"><span class="pg-kind">${esc(g.kind)}</span><div class="gb-score"><em data-s="a" class="${won("a").trim()}">${sc ? sc.a : ""}</em><i>${sc ? "–" : "vs"}</i><em data-s="b" class="${won("b").trim()}">${sc ? sc.b : ""}</em></div><span class="gb-st pg-st" data-st>${stTxt}</span>${det?.sog?.a != null && g.status !== "scheduled" ? `<span class="pg-foot">Shots ${det.sog.a}–${det.sog.b}</span>` : ""}</div>
    ${tm(g.b, "b")}</div>`;
  const started = g.status !== "scheduled";
  const body = `<div class="gc" data-gc="${attr(key)}">
    <p class="eyebrow gc-eye"><a href="/wjc/${g.exhibition ? "pre/" : ""}">${g.exhibition ? "Road to World Juniors" : esc(cfg.name)}</a> · ${esc(g.kind)} · game ${g.n}</p>
    <section class="card gc-top">${board}
      <p class="gc-meta muted">${localTime(g.utc, "datetime")} · ${esc(g.venue)}${g.exhibition ? `, ${esc(g.city)}` : ""}${g.exhibition ? " · doesn't count in the tournament standings" : ""}</p>
      <p class="gc-livebar" data-pre-live hidden><span class="live-dot">Live</span> This page updates by itself, about every 20 seconds. <span data-pre-checked></span></p></section>
    <div class="gc-two">
      <section class="card"><h2>Scoring</h2><div data-goals="${attr(key)}">${goalsHtml(det?.goals)}</div><p class="empty" data-goals-empty ${det?.goals?.length ? "hidden" : ""}>${g.status === "scheduled" ? "The game hasn't started." : g.status === "final" ? "No goals were scored." : "No goals yet."}</p>
        <div data-periods="${attr(key)}">${periodsHtml(det, g.a, g.b)}</div>
        <div class="gc-stats" data-stats="${attr(key)}">${statsHtml(det)}</div></section>
      <section class="card"><h2>Penalties</h2><div data-pens="${attr(key)}">${penaltiesHtml(det?.pens)}</div><p class="empty" data-pens-empty ${det?.pens?.length ? "hidden" : ""}>${started && det ? "No penalties yet." : "Penalties appear here as they are called."}</p></section>
    </div>
    ${probBar}
    <h2 class="section-h">Lines <span class="muted small">${g.exhibition ? "reported when a team or reporter publishes them, otherwise built from the final roster" : "reported when a reporter or the team publishes them, otherwise projected from the roster"}</span></h2>
    <div class="gc-lines">${lineCol(ta)}${lineCol(tb)}</div>
    <h2 class="section-h">Box score <span class="muted small" data-box-note>${pl ? "From Hockey Canada's game sheet" : "Fills in once the game starts"}</span></h2>
    <div class="gc-boxes" data-box="${attr(key)}">${pl ? teamBoxHtml(`${T[g.a].flag} ${esc(T[g.a].name)}`, pl[g.a]) + teamBoxHtml(`${T[g.b].flag} ${esc(T[g.b].name)}`, pl[g.b]) : ""}</div>
    <h2 class="section-h">More games</h2>
    <div class="wpre-grid">${gamesFor(ctx, g).map((x) => gameCard(cfg, x, { hooks: true, href: x.url })).join("")}</div>
    <p class="muted small"><a href="${g.exhibition ? "/wjc/pre/" : "/wjc/"}">${g.exhibition ? "All exhibition games" : "Full schedule"} →</a> · <a href="/wjc/${code(g.a)}/">${esc(T[g.a].name)}</a> · <a href="/wjc/${code(g.b)}/">${esc(T[g.b].name)}</a> · <a href="/wjc/bracket/">Bracket and odds</a></p>
  </div>`;
  return page({ site: ctx.site, title: `${T[g.a].name} vs ${T[g.b].name}: World Juniors ${g.exhibition ? "exhibition " : ""}game center`, description: `${T[g.a].name} vs ${T[g.b].name} at the 2027 World Juniors (${g.kind}): live score, goals, penalties, lines for both teams, box score and win chance.`, path: g.url, active: "/wjc/", body });
}

/** The other games involving either team (up to four), nearest first. */
function gamesFor(ctx, g) {
  return allGames(ctx).filter((x) => x.key !== g.key && x.exhibition === g.exhibition && [g.a, g.b].some((c) => x.a === c || x.b === c))
    .sort((a, b) => Math.abs(Date.parse(a.utc) - Date.parse(g.utc)) - Math.abs(Date.parse(b.utc) - Date.parse(g.utc))).slice(0, 4)
    .sort((a, b) => Date.parse(a.utc) - Date.parse(b.utc));
}
