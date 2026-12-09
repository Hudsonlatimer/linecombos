// Walk-forward backtest of the World Juniors rating model: every game of 2021-2026 predicted from only the games before it.
// Writes config/wjc/backtest.json (shown on the site). Parameters were chosen on 2021-2025; 2026 is the untouched holdout.
import fs from "node:fs";
import { cleanHistory, walkForward, score } from "../src/lib/wjcmodel.mjs";
const games = cleanHistory(JSON.parse(fs.readFileSync("config/wjc/history.json", "utf8")));
const P = { halfLife: 4, ridge: 4, live: 2, host: 0.05 };
const rows = walkForward(games, [2021, 2022, 2023, 2024, 2025, 2026], P);
const grid = [];
if (process.argv.includes("--grid")) {
  for (const halfLife of [0.5, 1, 2, 4, 100]) for (const ridge of [2, 6, 15, 40]) for (const live of [1, 2, 4]) for (const host of [0, 0.1, 0.2])
    grid.push({ P: { halfLife, ridge, live, host }, s: score(walkForward(games, [2021, 2022, 2023, 2024, 2025], { halfLife, ridge, live, host })) });
  grid.sort((a, b) => a.s.logLoss - b.s.logLoss); grid.slice(0, 5).forEach((g) => console.log(JSON.stringify(g.P), g.s.logLoss.toFixed(4)));
}
const by = (y) => score(rows.filter((r) => r.year === y));
const all = score(rows), hold = by(2026);
const buckets = [[0.5, 0.6], [0.6, 0.7], [0.7, 0.8], [0.8, 0.9], [0.9, 1.01]].map(([lo, hi]) => {
  const b = rows.map((x) => ({ p: Math.max(x.p, 1 - x.p), ok: (x.p >= 0.5) === !!x.win })).filter((x) => x.p >= lo && x.p < hi);
  return { range: `${Math.round(lo * 100)}–${Math.min(100, Math.round(hi * 100))}%`, n: b.length, predicted: b.reduce((s, x) => s + x.p, 0) / (b.length || 1), actual: b.filter((x) => x.ok).length / (b.length || 1) };
});
const out = { built: new Date().toISOString().slice(0, 10), params: P, games: all.n, accuracy: all.acc, logLoss: all.logLoss, coinFlip: Math.log(2), holdout2026: { n: hold.n, accuracy: hold.acc, logLoss: hold.logLoss }, byYear: Object.fromEntries([2021, 2022, 2023, 2024, 2025, 2026].map((y) => [y, { n: by(y).n, accuracy: +by(y).acc.toFixed(3), logLoss: +by(y).logLoss.toFixed(4) }])), buckets };
fs.writeFileSync("config/wjc/backtest.json", JSON.stringify(out, null, 1));
console.log(JSON.stringify({ ...out, buckets: undefined, byYear: undefined }), "\n", out.buckets.map((b) => `${b.range} n=${b.n} pred ${(b.predicted * 100).toFixed(0)}% actual ${(b.actual * 100).toFixed(0)}%`).join("\n "));
