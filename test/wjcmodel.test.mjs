import test from "node:test";
import assert from "node:assert/strict";
import { fit, predict, cleanHistory, walkForward, DEFAULT_PARAMS } from "../src/lib/wjcmodel.mjs";
import { parseRosters, chooseRoster } from "../src/lib/wjcrosters.mjs";

const g = (a, b, ga, gb, date, year = 2025) => ({ a, b, ga, gb, date, year, host: null });
const games = cleanHistory([g("AAA", "BBB", 6, 1, "2025-01-01"), g("AAA", "CCC", 5, 2, "2025-01-02"), g("BBB", "CCC", 3, 2, "2025-01-03"), g("AAA", "BBB", 4, 2, "2025-01-04"), g("CCC", "BBB", 3, 3, "2025-01-05")]);

test("fit ranks a team that wins big above the rest, and centres ratings", () => {
  const F = fit(games, "2025-02-01", DEFAULT_PARAMS);
  assert.ok(F.rating.AAA > F.rating.BBB && F.rating.AAA > F.rating.CCC);
  const mean = Object.values(F.rating).reduce((s, x) => s + x, 0) / 3;
  assert.ok(Math.abs(mean) < 1e-6);
  assert.ok(predict(F, "AAA", "BBB") > 0.5 && predict(F, "BBB", "AAA") < 0.5);
});

test("a fit never sees games on or after its date", () => {
  const F = fit(games, "2025-01-03", DEFAULT_PARAMS);
  assert.equal(F.n, 2);
});

test("older games count less", () => {
  const old = cleanHistory([g("AAA", "BBB", 8, 0, "2018-01-01", 2018), g("BBB", "AAA", 4, 1, "2025-01-01")]);
  const F = fit(old, "2025-06-01", { ...DEFAULT_PARAMS, halfLife: 1 });
  assert.ok(F.rating.BBB > F.rating.AAA); // last month's win outweighs an old blowout
});

test("walk-forward predictions use only earlier games", () => {
  const h = cleanHistory([g("AAA", "BBB", 6, 1, "2025-01-01"), g("AAA", "BBB", 5, 1, "2025-01-02"), g("AAA", "BBB", 4, 1, "2025-01-03")]);
  const r = walkForward(h, [2025]);
  assert.equal(r.length, 3);
  assert.ok(Math.abs(r[0].p - 0.5) < 1e-9); // nothing known before the first game
  assert.ok(r[2].p > r[1].p);
});

test("Wikipedia roster tables parse, including Switzerland's CHE code", () => {
  const wt = `== Group B ==\n=== {{ihj|CHE|name=Switzerland}} ===\n*'''Head coach''': {{flagicon|SUI}} [[Luca Cereda]]<ref>x</ref>\n{| class="wikitable"\n!Pos.\n|-\n| style="text-align:center;" |[[Goaltender|G]]\n| style="text-align:center;" |1\n|[[Christian Kirsch]]\n|{{flagicon|CAN}} [[Kitchener Rangers]]\n|{{flagicon|CAN}} [[Ontario Hockey League|OHL]]\n|\n|-\n| style="text-align:center;" |[[Defenceman|D]]\n| style="text-align:center;" |4\n|[[Nik Lehmann]]\n|{{flagicon|SUI}} [[SCL Tigers]]\n|{{flagicon|SUI}} [[National League (Switzerland)|NL]]\n|\n|}`;
  const r = parseRosters(wt, new Set(["SUI"]));
  assert.equal(r.SUI.players.length, 2);
  assert.equal(r.SUI.players[0].pos, "G");
  assert.equal(r.SUI.players[1].last, "Lehmann");
  assert.equal(r.SUI.coach, "Luca Cereda");
});

test("a final roster beats a camp list; a hand-written final beats Wikipedia", () => {
  const mk = (status, n) => ({ status, players: Array.from({ length: n }, (_, i) => ({ first: "P", last: String(i) })) });
  assert.equal(chooseRoster(mk("camp", 29), mk("final", 25)).status, "final");
  assert.equal(chooseRoster(mk("final", 25), mk("camp", 29)).status, "final");
  assert.equal(chooseRoster(null, mk("camp", 22)).players.length, 22);
  assert.equal(chooseRoster(mk("camp", 22), null).players.length, 22);
});

import { teamRatings, cleanHistory as _clean } from "../src/lib/wjcmodel.mjs";
test("games played in the tournament move ratings, and analyst/roster terms fade as a team plays", () => {
  const hist = _clean([
    { year: 2026, host: "USA", a: "AAA", b: "BBB", ga: 4, gb: 2, date: "2026-01-02" }, { year: 2026, host: "USA", a: "AAA", b: "CCC", ga: 3, gb: 1, date: "2026-01-03" },
    { year: 2026, host: "USA", a: "BBB", b: "CCC", ga: 3, gb: 2, date: "2026-01-04" },
  ]);
  const base = { hist, codes: ["AAA", "BBB", "CCC"], start: "2026-12-26", asOf: "2026-12-30", params: { halfLife: 4, ridge: 4, live: 6, host: 0.05, analystWeight: 0.2, fade: 6 },
    priors: { AAA: 1, BBB: 0, CCC: -1 }, roster: { AAA: 0.3, BBB: 0, CCC: -0.3 }, hostCode: "ZZZ" };
  const before = teamRatings({ ...base, live: [] }).teams, after = teamRatings({ ...base, live: [{ year: 2027, host: "ZZZ", a: "AAA", b: "BBB", ga: 1, gb: 6, date: "2026-12-27" }] }).teams;
  assert.ok(after.BBB.rating > before.BBB.rating, "the team that won big goes up");
  assert.ok(after.AAA.rating < before.AAA.rating, "the team that lost big goes down");
  assert.equal(after.AAA.gp, 1);
  assert.ok(Math.abs(after.AAA.roster) < Math.abs(before.AAA.roster), "roster term fades after a game");
});
