// World Juniors forecast (build side): ratings from our prior and each team's projected lineup, results from Wikipedia and
// config/wjc/results.json, then the shared simulation in public/assets/wjcsim.js (the browser runs the same code live).
import fs from "node:fs/promises";
import path from "node:path";
import { CONFIG } from "./paths.mjs";
import { get } from "./http.mjs";
import { gameProb, rates, simulate, parseWiki, matchResults } from "../../public/assets/wjcsim.js";
import { loadTourFeed } from "./wjcpre.mjs";
import { hcResults } from "../../public/assets/wjcpre-core.js";
import { cleanHistory, fit, C_GAP } from "./wjcmodel.mjs";

export { gameProb, rates };
const readJson = async (f, fb) => { try { return JSON.parse(await fs.readFile(f, "utf8")); } catch { return fb; } };
export const WIKI_PAGE = "2027_World_Junior_Ice_Hockey_Championships";
export const WIKI_URL = `https://en.wikipedia.org/w/api.php?action=parse&page=${WIKI_PAGE}&prop=wikitext&format=json&formatversion=2`;

/** Roster strength index from a team's projected lineup (forwards, defence, goalie). */
function rosterIndex(t) {
  const P = t.pool, avg = (ids) => (ids.length ? ids.reduce((s, id) => s + (P[id]?.score ?? 0), 0) / ids.length : 0);
  const F = t.projection.lines.flat(), D = t.projection.pairs.flat(), G = t.projection.goalies[0];
  const parts = { F: avg(F), D: avg(D), G: P[G]?.score ?? 0, nF: F.length, nD: D.length };
  // Missing lines mean a thin pool, not a bad team: weight what we have, and say how complete it is.
  const complete = Math.min(1, (parts.nF + parts.nD * 1.5 + (G ? 3 : 0)) / (12 + 9 + 3));
  return { ...parts, index: 0.5 * parts.F + 0.25 * parts.D + 0.25 * Math.min(parts.G * 1.6, 1), complete };
}

// Parameters picked by walking forward through the 2021-2025 tournaments (scripts/wjc-backtest.mjs): 173 games, 79% of winners
// picked, log loss 0.44 against 0.69 for a coin flip, and well calibrated. 2026 was never used to choose them.
export const MODEL = { halfLife: 4, ridge: 4, live: 2, host: 0.05, analystWeight: 0.2 };

/** This tournament's finished games, in the shape the fit wants. */
function liveGames(cfg, res) {
  const out = [], host = cfg.host ?? "CAN", year = 2027;
  for (const g of cfg.schedule) { const r = res.results?.[g.n]; if (r && g.a && g.b) out.push({ year, host, a: g.a, b: g.b, ga: r.a, gb: r.b, date: g.utc.slice(0, 10) }); }
  for (const [k, r] of Object.entries(res.playoffResults ?? {})) { const [a, b] = k.split("|"); out.push({ year, host, a, b, ga: r.goals?.[a] ?? 0, gb: r.goals?.[b] ?? 0, date: r.date ?? "2027-01-02" }); }
  return out;
}

/**
 * Team ratings, in goals per game vs an average team of the ten. Three parts, each shown on the site:
 *  1. results: a time-weighted Poisson fit on every World Junior game since 2018 plus this tournament as it is played (machine-fitted);
 *  2. analysts: a small pull toward public roster-depth projections (config/wjc/ratings.json), since a new group arrives every year;
 *  3. roster: how strong each team's actual (or projected) lineup is vs the others, scaled by how much of it we know.
 * The host nation also gets a home-ice edge (applied in the simulation, shown separately).
 */
export async function ratings(wjc, res = { results: {}, playoffResults: {} }) {
  const cfgR = await readJson(path.join(CONFIG, "wjc", "ratings.json"), { priors: {}, rosterWeight: 0.4, goalsPerGame: 5.8 });
  const hist = cleanHistory(await readJson(path.join(CONFIG, "wjc", "history.json"), []));
  const live = liveGames(wjc.cfg, res).map((g) => ({ ...g, t: Date.parse(`${g.date}T12:00:00Z`) / 864e5 }));
  const all = [...hist, ...live].sort((x, y) => x.t - y.t);
  const codes = wjc.cfg.teams.map((t) => t.code), start = wjc.cfg.schedule[0].utc.slice(0, 10);
  const asOf = new Date(Date.now() + 864e5).toISOString().slice(0, 10) > "2027-01-08" ? "2027-01-08" : new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  const F = fit(all, asOf < start ? start : asOf, MODEL, { liveFrom: start });
  const F0 = live.length ? fit(hist, start, MODEL) : F; // the same fit without this tournament: the difference is "form so far"
  // A team with no top-division games yet (promoted Norway) starts like the teams that usually sit at the bottom: Denmark, Austria, Kazakhstan.
  const proxy = (R) => { const out = { ...R }; for (const [c, srcs] of Object.entries(cfgR.proxy ?? {})) if (out[c] == null) { const v = srcs.map((x) => R[x]).filter((x) => x != null); if (v.length) out[c] = v.reduce((a, b) => a + b, 0) / v.length; } return out; };
  const center = (R0) => { const R = proxy(R0); const m = codes.reduce((s, c) => s + (R[c] ?? 0), 0) / codes.length; return (c) => (R[c] ?? 0) - m; };
  const hR = center(F.rating), h0 = center(F0.rating);
  const R = Object.fromEntries(codes.map((c) => [c, rosterIndex(wjc.teams[c])]));
  const mean = codes.reduce((s, c) => s + R[c].index, 0) / codes.length;
  const sd = Math.sqrt(codes.reduce((s, c) => s + (R[c].index - mean) ** 2, 0) / codes.length) || 1;
  const pm = codes.reduce((s, c) => s + (cfgR.priors[c] ?? 0), 0) / codes.length;
  const hostBonus = MODEL.host / C_GAP, hostCode = wjc.cfg.host ?? "CAN";
  const out = {};
  for (const c of codes) {
    const results = (1 - MODEL.analystWeight) * hR(c), analysts = MODEL.analystWeight * ((cfgR.priors[c] ?? 0) - pm);
    const z = (R[c].index - mean) / sd;
    const roster = cfgR.rosterWeight * z * 0.9 * R[c].complete;
    const prior = results + analysts, form = live.length ? (1 - MODEL.analystWeight) * (hR(c) - h0(c)) : 0;
    const host = c === hostCode ? hostBonus : 0;
    out[c] = { prior: +prior.toFixed(2), results: +results.toFixed(2), analysts: +analysts.toFixed(2), roster: +roster.toFixed(2), form: +form.toFixed(2), host: +host.toFixed(2),
      rating: +(prior + roster + host).toFixed(3), complete: +R[c].complete.toFixed(2), parts: { F: +R[c].F.toFixed(2), D: +R[c].D.toFixed(2), G: +R[c].G.toFixed(2) } };
  }
  return { teams: out, T: +F.T.toFixed(2), fit: { games: F.n, live: live.length } };
}

/** Finished games: Wikipedia's tournament page first, then config/wjc/results.json (which wins if both have a game). */
export async function loadResults(cfg) {
  const valid = new Set(cfg.teams.map((t) => t.code));
  let parsed = [], source = null;
  try {
    const j = await get(WIKI_URL, { ttl: 300 });
    const wt = j?.parse?.wikitext ?? "";
    parsed = parseWiki(wt, valid);
    source = { name: "Wikipedia", url: `https://en.wikipedia.org/wiki/${WIKI_PAGE}`, games: parsed.length };
  } catch {}
  const m = matchResults(parsed, cfg.schedule);
  // Hockey Canada's feed posts a result within a couple of minutes of the horn; Wikipedia can take much longer, so the feed wins.
  let hcSource = null;
  try {
    const hc = await loadTourFeed();
    if (hc.length) { const r = hcResults(cfg, hc); Object.assign(m.results, r.results); Object.assign(m.playoffResults, r.playoffResults); hcSource = { name: "Hockey Canada", url: "https://www.hockeycanada.ca/en-ca/team-canada/men/junior/2026-27/world-championship/stats/schedule", games: Object.keys(r.results).length + Object.keys(r.playoffResults).length }; }
  } catch {}
  const manual = (await readJson(path.join(CONFIG, "wjc", "results.json"), { results: {} })).results ?? {};
  for (const [n, r] of Object.entries(manual)) m.results[n] = r;
  return { ...m, source: hcSource ?? source };
}

/** Full forecast: per-game probabilities, tournament odds, mock bracket. */
export async function forecast(wjc, { sims = 20000 } = {}) {
  const cfg = wjc.cfg;
  const res = await loadResults(cfg);
  const R = await ratings(wjc, res);
  const ratingOf = Object.fromEntries(Object.entries(R.teams).map(([c, v]) => [c, v.rating]));
  const sim = simulate({ teams: cfg.teams, schedule: cfg.schedule, ratings: ratingOf, results: res.results, playoffResults: res.playoffResults, T: R.T, sims });
  for (const c of Object.keys(sim.odds)) Object.assign(sim.odds[c], { ...R.teams[c] });
  const backtest = await readJson(path.join(CONFIG, "wjc", "backtest.json"), null);
  return { ...sim, backtest, model: { ...MODEL, ...R.fit }, ratings: R.teams, results: res.results, playoffResults: res.playoffResults, resultsSource: res.source, built: new Date().toISOString() };
}
