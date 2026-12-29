// World Juniors rating fit, shared by the build (Node) and the browser, so the site can re-rate every team the moment a game ends.
// No imports: this file runs as-is in a page. wjcmodel.mjs re-exports it and adds the backtest helpers.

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


/**
 * The ratings the site shows: the fit, plus the two soft pieces layered on it, for every team.
 *   results  = (1 - analystWeight) x the fit (history since 2018 plus this tournament's games so far, which count `live` times as much)
 *   analysts = analystWeight x public roster-depth views
 *   roster   = how strong the actual lineup looks, scaled by how much of it we know
 * Analysts and roster stand in for a roster we can't see in the results yet, so they fade as a team plays: x 1 / (1 + gamesPlayed / fade).
 * input: { hist (with .t), live ([{a,b,ga,gb,date,host}]), codes, start, asOf, params, priors, proxy, roster: {CODE: unfaded roster term}, hostCode }
 */
export function teamRatings({ hist, live, codes, start, asOf, params, priors, proxy: proxySpec = {}, roster, hostCode }) {
  const liveRows = live.map((g) => ({ ...g, t: dayOf(g.date) }));
  const all = [...hist, ...liveRows].sort((x, y) => x.t - y.t);
  const F = fit(all, asOf < start ? start : asOf, params, { liveFrom: start });
  const F0 = liveRows.length ? fit(hist, start, params) : F; // the same fit without this tournament: the difference is "form so far"
  // A team with no top-division games yet (promoted Norway) starts like the teams that usually sit at the bottom: Denmark, Austria, Kazakhstan.
  const proxy = (R) => { const out = { ...R }; for (const [c, srcs] of Object.entries(proxySpec)) if (out[c] == null) { const v = srcs.map((x) => R[x]).filter((x) => x != null); if (v.length) out[c] = v.reduce((a, b) => a + b, 0) / v.length; } return out; };
  const center = (R0) => { const R = proxy(R0); const m = codes.reduce((s, c) => s + (R[c] ?? 0), 0) / codes.length; return (c) => (R[c] ?? 0) - m; };
  const hR = center(F.rating), h0 = center(F0.rating);
  const pm = codes.reduce((s, c) => s + (priors[c] ?? 0), 0) / codes.length;
  const hostBonus = params.host / C_GAP;
  const gp = Object.fromEntries(codes.map((c) => [c, liveRows.filter((g) => g.a === c || g.b === c).length]));
  const out = {};
  for (const c of codes) {
    const fade = params.fade ? 1 / (1 + gp[c] / params.fade) : 1;
    const results = (1 - params.analystWeight) * hR(c), analysts = fade * params.analystWeight * ((priors[c] ?? 0) - pm);
    const rosterT = fade * (roster[c] ?? 0);
    const prior = results + analysts, form = liveRows.length ? (1 - params.analystWeight) * (hR(c) - h0(c)) : 0;
    const host = c === hostCode ? hostBonus : 0;
    out[c] = { prior, results, analysts, roster: rosterT, form, host, rating: prior + rosterT + host, gp: gp[c] };
  }
  return { teams: out, T: F.T, n: F.n };
}
