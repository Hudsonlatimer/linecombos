import test from "node:test";
import assert from "node:assert/strict";
import { parseResults, merge, mtDate, records, statusOf } from "../public/assets/wjcpre-core.js";

const HTML = `<table><tbody><tr><th>Date</th><th>Game</th><th>Final Score</th></tr>
<tr><td>Thu, Dec 17</td><td>Germany vs Switzerland</td><td>Germany 0, Switzerland 6</td></tr>
<tr><td>Fri, Dec 18</td><td>Canada v Finland</td><td>Canada 4, Finland 3 (OT)</td></tr>
<tr><td>Sat, Dec 19</td><td>Switzerland vs Slovakia</td><td>&#8211;</td></tr>
<tr><td>Sun, Dec 20</td><td>Canada v Sweden</td><td>Sweden 2, Canada 1 (SO)</td></tr></tbody></table>`;
const G = [
  { n: 1, utc: "2026-12-18T02:00:00Z", a: "GER", b: "SUI" },
  { n: 2, utc: "2026-12-19T02:30:00Z", a: "CAN", b: "FIN" },
  { n: 3, utc: "2026-12-19T20:00:00Z", a: "SUI", b: "SVK" },
  { n: 5, utc: "2026-12-21T00:00:00Z", a: "CAN", b: "SWE" },
  { n: 9, utc: "2026-12-23T00:00:00Z", a: "CAN", b: "SWE" },
];

test("results table is parsed, blank rows are skipped", () => {
  const r = parseResults(HTML);
  assert.equal(r.length, 3);
  assert.deepEqual(r[0], { date: "Dec 17", a: "GER", b: "SUI", sa: 0, sb: 6, ot: null });
  assert.equal(r[1].ot, "OT");
  assert.equal(r[2].ot, "SO");
});

test("Mountain Time date, not UTC date, is used to match rows", () => {
  assert.equal(mtDate("2026-12-19T02:30:00Z"), "Dec 18"); // 7:30 pm MT on Dec 18
  assert.equal(mtDate("2026-12-23T00:00:00Z"), "Dec 22"); // the second Canada-Sweden game, not the Dec 20 one
});

test("merge keeps team order, picks the right one of two Canada-Sweden games, and sets status", () => {
  const now = Date.parse("2026-12-21T12:00:00Z");
  const m = merge(G, parseResults(HTML), now);
  assert.deepEqual(m[0].result, { a: 0, b: 6, ot: null, source: "scrape" });
  assert.deepEqual(m[1].result, { a: 4, b: 3, ot: "OT", source: "scrape" });
  assert.equal(m[2].status, "awaiting"); // played, no score posted yet
  assert.deepEqual(m[3].result, { a: 1, b: 2, ot: "SO", source: "scrape" }); // Sweden 2, Canada 1: flipped to schedule order
  assert.equal(m[4].result, null);
  assert.equal(m[4].status, "scheduled");
});

test("a hand-entered result beats the scrape; live window is three hours", () => {
  const g = [{ n: 1, utc: "2026-12-18T02:00:00Z", a: "GER", b: "SUI", result: { a: 1, b: 2 } }];
  assert.equal(merge(g, parseResults(HTML))[0].result.a, 1);
  assert.equal(statusOf(G[1], null, Date.parse("2026-12-19T03:00:00Z")), "live");
  assert.equal(statusOf(G[1], null, Date.parse("2026-12-19T02:00:00Z")), "scheduled");
});

test("records: overtime loss is not a regulation loss", () => {
  const r = records(merge(G, parseResults(HTML), Date.parse("2026-12-24T00:00:00Z")));
  assert.deepEqual(r.FIN, { gp: 1, w: 0, l: 0, otl: 1, gf: 3, ga: 4 });
  assert.deepEqual(r.SUI, { gp: 1, w: 1, l: 0, otl: 0, gf: 6, ga: 0 });
  assert.equal(r.GER.l, 1);
});
