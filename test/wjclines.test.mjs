import test from "node:test";
import assert from "node:assert/strict";
import { parseLines, believable, findLines, rosterMatcher } from "../src/lib/wjclines.mjs";

const mk = (names, pos) => names.map((n) => { const [first, ...r] = n.split(" "); return { first, last: r.join(" "), pos }; });
const roster = [
  ...mk(["Caleb Desnoyers", "Cole Reschny", "Dima Zhilkin", "Caleb Malhotra", "Braeden Cootes", "Mathis Preston", "Maddox Schultz", "Tynan Lawrence", "Beckett Hamilton", "Maddox Dagenais", "Jack Nesbitt", "Tommy Lafreniere"], "F"),
  ...mk(["Carson Carels", "Landon DuPont", "Cameron Reid", "Daxon Rudolph", "Ryan Lin", "Keaton Verhoeff"], "D"),
  ...mk(["Jack Ivankovic", "William Lacelle"], "G"),
];

test("a line chart in a post is read: forward lines, pairs and goalies", () => {
  const post = `Canada's lines vs. Switzerland:
Desnoyers - Reschny - Zhilkin
Malhotra – Cootes – Preston
Schultz-Lawrence-Hamilton
Dagenais / Nesbitt / Lafreniere
D: Carels-DuPont, Reid-Rudolph, Lin-Verhoeff
G: Ivankovic`;
  const r = parseLines(post, roster);
  assert.equal(r.lines.length, 4);
  assert.deepEqual(r.lines[0], ["Caleb Desnoyers", "Cole Reschny", "Dima Zhilkin"]);
  assert.deepEqual(r.pairs, [["Carson Carels", "Landon DuPont"], ["Cameron Reid", "Daxon Rudolph"], ["Ryan Lin", "Keaton Verhoeff"]]);
  assert.deepEqual(r.goalies, ["Jack Ivankovic"]);
  assert.ok(believable(r));
});

test("labels, initials and numbering are tolerated", () => {
  const r = parseLines("L1: C. Desnoyers - C. Reschny - D. Zhilkin\nL2: Malhotra-Cootes-Preston\nL3: Schultz-Lawrence-Hamilton\nD1: Carels-DuPont\nGoalies: Ivankovic, Lacelle", roster);
  assert.equal(r.lines.length, 3);
  assert.equal(r.pairs.length, 1);
  assert.deepEqual(r.goalies, ["Jack Ivankovic", "William Lacelle"]);
});

test("a stray mention is not a lineup", () => {
  assert.equal(believable(parseLines("Desnoyers and Reschny led Canada. Zhilkin scored twice.", roster)), false);
  assert.equal(believable(parseLines("Desnoyers - Reschny - Zhilkin was the best line tonight", roster)), false);
});

test("hyphenated surnames survive the separator split", () => {
  const r2 = [...roster, ...mk(["Niklas Aaram-Olsen", "Jon Smith", "Tim Jones"], "F")];
  const r = parseLines("Aaram-Olsen - Smith - Jones", r2);
  assert.deepEqual(r.lines[0], ["Niklas Aaram-Olsen", "Jon Smith", "Tim Jones"]);
});

test("the newest believable report wins", () => {
  const old = `Desnoyers-Reschny-Zhilkin\nMalhotra-Cootes-Preston\nSchultz-Lawrence-Hamilton`;
  const fresh = `Reschny-Desnoyers-Zhilkin\nMalhotra-Cootes-Preston\nSchultz-Lawrence-Hamilton\nCarels-DuPont\nReid-Rudolph`;
  const f = findLines([{ text: old, date: "2026-12-25T12:00:00Z", short: "A", source: "A", url: "u1" }, { text: fresh, date: "2026-12-26T12:00:00Z", short: "B", source: "B", url: "u2" }], roster);
  assert.equal(f.short, "B");
  assert.equal(f.lines[0][0], "Cole Reschny");
  assert.equal(findLines([{ text: "nothing here", date: "2026-12-26T12:00:00Z" }], roster), null);
});

import { standings } from "../public/assets/wjcpre-core.js";
import { rankGroup } from "../public/assets/wjcsim.js";
test("group standings use 3-2-1-0 points and the IIHF tiebreakers", () => {
  const groups = { B: ["CZE", "NOR", "SUI"] };
  const games = [
    { a: "CZE", b: "NOR", status: "final", result: { a: 4, b: 1 } },
    { a: "NOR", b: "SUI", status: "final", result: { a: 3, b: 2, ot: "OT" } },
    { a: "SUI", b: "CZE", status: "scheduled" },
  ];
  const st = standings(groups, { CZE: 1, NOR: 2, SUI: 3 }, games, rankGroup).B;
  assert.deepEqual(st.map((r) => [r.code, r.pts, r.gp]), [["CZE", 3, 1], ["NOR", 2, 2], ["SUI", 1, 1]]);
  assert.equal(st[1].otw, 1); assert.equal(st[2].otl, 1);
});
