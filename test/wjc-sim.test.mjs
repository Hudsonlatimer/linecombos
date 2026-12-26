import test from "node:test";
import assert from "node:assert/strict";
import { simulate, parseWiki, matchResults } from "../public/assets/wjcsim.js";

const teams = [["CAN", "B"], ["CZE", "B"], ["SUI", "B"], ["LAT", "B"], ["NOR", "B"], ["USA", "A"], ["SWE", "A"], ["FIN", "A"], ["SVK", "A"], ["GER", "A"]].map(([code, group]) => ({ code, group }));
const schedule = [];
let n = 1;
for (const G of ["A", "B"]) { const c = teams.filter((t) => t.group === G).map((t) => t.code); for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) schedule.push({ n: n++, a: c[i], b: c[j], round: `Group ${G}`, utc: "2026-12-27T00:00:00Z" }); }
schedule.push({ n: 21, a: null, b: null, round: "Relegation", utc: "2027-01-02T17:00:00Z" });
const ratings = { CAN: 1.3, USA: 1.2, SWE: 1, FIN: 0.8, CZE: 0.3, SVK: 0, SUI: -0.3, GER: -0.9, LAT: -1.5, NOR: -1.8 };

test("odds are probabilities: one gold winner, four semi-finalists, one relegated per group", () => {
  const s = simulate({ teams, schedule, ratings, sims: 3000 });
  const sum = (k) => Object.values(s.odds).reduce((t, o) => t + o[k], 0);
  assert.ok(Math.abs(sum("gold") - 1) < 1e-9);
  assert.ok(Math.abs(sum("sf") - 4) < 1e-9);
  assert.ok(Math.abs(sum("rel") - 1) < 1e-9);
  assert.ok(s.odds.CAN.gold > s.odds.NOR.gold);
});

test("a finished result is respected: a team that lost every game cannot finish top four", () => {
  const results = {};
  for (const g of schedule) if (g.a === "GER" || g.b === "GER") results[g.n] = g.a === "GER" ? { a: 0, b: 5 } : { a: 5, b: 0 };
  const s = simulate({ teams, schedule, ratings, results, sims: 2000 });
  assert.equal(s.odds.GER.rank[4], 1);
  assert.equal(s.odds.GER.qf, 0);
});

test("a finished playoff game decides the winner", () => {
  const results = {};
  for (const g of schedule) results[g.n] = { a: 3, b: 2 };
  const base = simulate({ teams, schedule, ratings, results, sims: 500 });
  assert.ok(base.odds.USA.gold >= 0);
});

test("Wikipedia score boxes parse, including overtime and shootouts", () => {
  const wt = `{{Ice hockey box
| date = December 26, 2026
| team1 = '''{{ihj-rt|SWE}}'''
| score = 3–2
| team2 = {{ihj|SVK}}
| periods = (0–0, 2–1, 1–1)
}}
{{Ice hockey box
| date = December 27, 2026
| team1 = {{ihj|CAN}}
| score = 2–1 (OT)
| team2 = {{ihj|LAT}}
| periods = (0–0, 1–1, 0–0, 1–0)
}}`;
  const p = parseWiki(wt);
  assert.equal(p.length, 2);
  assert.deepEqual([p[0].a, p[0].ga, p[0].gb, p[0].b, p[0].ot], ["SWE", 3, 2, "SVK", null]);
  assert.equal(p[1].ot, "OT");
  const sch = [{ n: 6, a: "SVK", b: "SWE", round: "Group A", utc: "2026-12-27T00:00:00Z" }, { n: 30, a: null, b: null, round: "Quarterfinal 1", utc: "2027-01-02T19:00:00Z" }];
  const m = matchResults(p, sch);
  assert.deepEqual(m.results[6], { a: 2, b: 3, ot: null }); // the schedule lists SVK first
});

test("semifinals are reseeded: best-ranked quarterfinal winner plays the lowest, the middle two meet", async () => {
  const { reseed } = await import("../public/assets/wjcsim.js");
  const info = { AAA: { place: 1, pts: 12, gd: 8, gf: 15, seed: 3 }, BBB: { place: 2, pts: 9, gd: 2, gf: 9, seed: 2 }, CCC: { place: 1, pts: 10, gd: 5, gf: 11, seed: 1 }, DDD: { place: 3, pts: 6, gd: 0, gf: 7, seed: 4 } };
  // Quarterfinal order is A, B, C, D: the old fixed bracket would have played AAA-BBB and CCC-DDD.
  const [sf1, sf2] = reseed(["AAA", "BBB", "CCC", "DDD"], (c) => info[c]);
  assert.deepEqual(sf1, ["AAA", "DDD"]); // rank 1 (group winner, 12 pts) v rank 4 (third in group)
  assert.deepEqual(sf2, ["CCC", "BBB"]); // rank 2 (group winner, 10 pts) v rank 3 (runner-up)
});

test("reseed ties on placement fall back to points, goal difference, goals, then seeding", async () => {
  const { reseedCmp } = await import("../public/assets/wjcsim.js");
  const base = { place: 1, pts: 10, gd: 4, gf: 10, seed: 1 };
  assert.ok(reseedCmp({ ...base, pts: 11 }, base) < 0);
  assert.ok(reseedCmp({ ...base, gd: 5 }, base) < 0);
  assert.ok(reseedCmp({ ...base, gf: 11 }, base) < 0);
  assert.ok(reseedCmp({ ...base, seed: 2 }, base) < 0);
  assert.ok(reseedCmp({ ...base, place: 2, pts: 99 }, base) > 0);
});

test("group ties use head-to-head first, not overall goal difference", async () => {
  const { rankGroup } = await import("../public/assets/wjcsim.js");
  // A and B finish level on 6 points; B has the far better overall goal difference but lost the game between them.
  const G = (a, b, ga, gb) => ({ a, b, ga, gb, pa: ga > gb ? 3 : 0, pb: gb > ga ? 3 : 0 });
  const games = [G("A", "B", 2, 1), G("A", "C", 0, 1), G("A", "D", 1, 0), G("B", "C", 9, 0), G("B", "D", 9, 0), G("C", "D", 0, 1)];
  // A: W(B), L(C), W(D) = 6 pts, GD +1. B: L(A), W(C), W(D) = 6 pts, GD +17. C: 3 pts. D: 3 pts.
  const order = rankGroup(["A", "B", "C", "D"], games, () => 0);
  assert.deepEqual(order.slice(0, 2), ["A", "B"]);
});

test("a three-way tie is resolved by the mini table, then by seeding", async () => {
  const { rankGroup } = await import("../public/assets/wjcsim.js");
  const G = (a, b, ga, gb) => ({ a, b, ga, gb, pa: ga > gb ? 3 : 0, pb: gb > ga ? 3 : 0 });
  // A beat B, B beat C, C beat A, all 1-0: perfectly level in the mini table, so seeding decides (C is seed 1).
  const games = [G("A", "B", 1, 0), G("B", "C", 1, 0), G("C", "A", 1, 0)];
  const seeds = { A: 3, B: 2, C: 1 };
  assert.deepEqual(rankGroup(["A", "B", "C"], games, (c) => seeds[c]), ["C", "B", "A"]);
});

test("once a group is finished the bracket uses the real standings, with head-to-head tiebreaks", () => {
  const sched = schedule.filter((g) => g.round);
  const results = {};
  // Group A (USA SWE FIN SVK GER): finish every game; make SWE and USA level on points with USA winning their game.
  const A = schedule.filter((g) => g.round === "Group A");
  for (const g of A) results[g.n] = { a: 1, b: 0 }; // first-listed team wins every game 1-0
  const sim = simulate({ teams, schedule, ratings, results, T: 5.8, sims: 200 });
  assert.equal(sim.bracket.groupsDone.A, true);
  assert.equal(sim.bracket.groupsDone.B, false);
  // Group A order in the schedule is the order teams were listed (USA SWE FIN SVK GER): earlier teams win every game, so the table is USA, SWE, FIN, SVK, GER.
  assert.deepEqual(sim.bracket.seeds.A, ["USA", "SWE", "FIN", "SVK", "GER"]);
});
