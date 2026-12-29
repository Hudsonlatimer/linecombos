// World Juniors team-strength model: a time-weighted Poisson regression fitted on every World Junior game since 2018
// (and on the live tournament as it is played). Each team gets one strength; a goal rate is exp(m + strength gap + host edge).
// Older games count less (rosters turn over every year), games of the current tournament count more, and ridge shrinkage
// pulls thin evidence toward average. The same fit is refreshed on every build, so ratings move as games finish.
import { gameProb } from "../../public/assets/wjcsim.js";
import { C_GAP, DEFAULT_PARAMS, cleanHistory, dayOf, fit, teamRatings } from "../../public/assets/wjcfit.js";
export { C_GAP, DEFAULT_PARAMS, cleanHistory, dayOf, fit, teamRatings };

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
