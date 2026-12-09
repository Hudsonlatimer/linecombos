// World Juniors team-strength model: a time-weighted Poisson regression fitted on every World Junior game since 2018
// (and on the live tournament as it is played). Each team gets one strength; a goal rate is exp(m + strength gap + host edge).
// Older games count less (rosters turn over every year), games of the current tournament count more, and ridge shrinkage
// pulls thin evidence toward average. The same fit is refreshed on every build, so ratings move as games finish.
import { gameProb } from "../../public/assets/wjcsim.js";

export const C_GAP = 0.2; // must match public/assets/wjcsim.js: rates = T/2 · exp(C_GAP · rating gap)
export const DEFAULT_PARAMS = { halfLife: 2.0, ridge: 6, live: 2, host: 0.12 };

const DAY = 864e5;
export const dayOf = (d) => Date.parse(`${d}T12:00:00Z`) / DAY;

/** Games → one row per team-goal count. Annulled December 2021 games (the tournament was restarted in August 2022) are dropped. */
export function cleanHistory(games) {
  return games.filter((g) => g.date && !(g.year === 2022 && g.date < "2022-06-01") && g.ga != null)
    .map((g) => ({ ...g, t: dayOf(g.date) })).sort((a, b) => a.t - b.t);
}

/**
 * Fit strengths. games: [{ a, b, ga, gb, date, host }] (host = code of the host nation or null); asOf = "YYYY-MM-DD".
 * liveFrom: games on/after this date belong to the tournament being played and get the `live` weight multiplier.
 * Returns { rating (goals-per-game style scale used by the simulator), theta, m, T, hostEdge, n }.
 */
export function fit(games, asOf, P = DEFAULT_PARAMS, { liveFrom = null } = {}) {
  const t0 = dayOf(asOf), codes = new Set(), rows = [];
  for (const g of games) {
    if (g.t >= t0) continue;
    const age = (t0 - g.t) / 365.25, w = 0.5 ** (age / P.halfLife) * (liveFrom && g.date >= liveFrom ? P.live : 1);
    codes.add(g.a); codes.add(g.b);
    const ha = g.host === g.a ? 1 : g.host === g.b ? -1 : 0;
    rows.push({ s: g.a, c: g.b, y: g.ga, w, h: ha }, { s: g.b, c: g.a, y: g.gb, w, h: -ha });
  }
  const list = [...codes], theta = Object.fromEntries(list.map((c) => [c, 0]));
  let m = Math.log(2.9);
  const by = Object.fromEntries(list.map((c) => [c, rows.filter((r) => r.s === c || r.c === c)]));
  const lam = (r) => Math.exp(m + theta[r.s] - theta[r.c]); // host edge is applied as a fixed, pre-fitted constant (P.host)
  for (let it = 0; it < 60; it++) {
    // Intercept
    let g1 = 0, h1 = 0; for (const r of rows) { const l = lam(r) * Math.exp(P.host * r.h); g1 += r.w * (r.y - l); h1 += r.w * l; }
    if (h1 > 0) m += g1 / h1;
    for (const c of list) {
      let g = -P.ridge * theta[c], h = P.ridge;
      for (const r of by[c]) { const l = lam(r) * Math.exp(P.host * r.h), sgn = r.s === c ? 1 : -1; g += sgn * r.w * (r.y - l); h += r.w * l; }
      theta[c] += g / h;
    }
    const mean = list.reduce((s, c) => s + theta[c], 0) / (list.length || 1);
    for (const c of list) theta[c] -= mean; // identifiable
  }
  const rating = Object.fromEntries(list.map((c) => [c, theta[c] / C_GAP]));
  return { rating, theta, m, T: 2 * Math.exp(m), hostEdge: P.host, n: rows.length / 2 };
}

/** Win probability for A (overtime included) from a fit, with a host edge applied to whichever side is hosting. */
export function predict(F, a, b, { host = null, P = DEFAULT_PARAMS } = {}) {
  const ra = (F.rating[a] ?? 0) + (host === a ? P.host / C_GAP : 0), rb = (F.rating[b] ?? 0) + (host === b ? P.host / C_GAP : 0);
  return gameProb(ra, rb, { T: F.T }).win;
}

const clip = (p) => Math.min(0.97, Math.max(0.03, p));
/** Walk forward: every game of the listed tournaments is predicted from only the games played before it. */
export function walkForward(games, years, P = DEFAULT_PARAMS) {
  const out = [];
  for (const y of years) {
    const cur = games.filter((g) => g.year === y), first = cur[0].date;
    for (const g of cur) {
      const F = fit(games, g.date, P, { liveFrom: first });
      const p = predict(F, g.a, g.b, { host: g.host, P });
      const gf = gameProb((F.rating[g.a] ?? 0) + (g.host === g.a ? P.host / C_GAP : 0), (F.rating[g.b] ?? 0) + (g.host === g.b ? P.host / C_GAP : 0), { T: F.T });
      out.push({ year: y, a: g.a, b: g.b, p, win: g.ga > g.gb ? 1 : 0, ga: g.ga, gb: g.gb, la: gf.la, lb: gf.lb });
    }
  }
  return out;
}

export function score(rows) {
  let ll = 0, br = 0, ok = 0, nll = 0;
  for (const r of rows) {
    const p = clip(r.p); ll -= r.win ? Math.log(p) : Math.log(1 - p); br += (p - r.win) ** 2; if ((p >= 0.5) === !!r.win) ok++;
    // scoring-rate error: how well do expected goals match actual goals
    nll += (r.la - r.ga * Math.log(r.la)) + (r.lb - r.gb * Math.log(r.lb));
  }
  const n = rows.length || 1;
  return { n: rows.length, logLoss: ll / n, brier: br / n, acc: ok / n, goalNll: nll / n };
}
