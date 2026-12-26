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

import { parseHC, goalsHtml } from "../public/assets/wjcpre-core.js";
const HC = { dateGames: [{ games: [{
  GameOverview: { id: 1, status: "completed", gameStatusLabel: "Final", home: { id: 10, abbr: "SUI", score: 2 }, away: { id: 20, abbr: "GER", score: 1 }, startDateTime: "2026-12-17T19:00:00-06:00", overtime: true },
  GameDetail: { currentPeriod: 4, awayShotsOnGoal: [{ period: "1", value: 3 }, { period: "2", value: 4 }], homeShotsOnGoal: 20 },
  GameSummary: [{ type: "penalty" }, { type: "goal", teamId: 10, player: "A Skater", timeInterval: 4, clockTimeString: "01:10", details: "Assists: B One, C Two", strength: "pp", awayTeamScore: 1, homeTeamScore: 2 }],
}] }] };
test("Hockey Canada feed: state, orientation, shots and goals", () => {
  const [h] = parseHC(HC);
  assert.equal(h.state, "final"); assert.equal(h.ot, "OT"); assert.deepEqual(h.sog, { a: 7, b: 20 });
  assert.equal(h.goals.length, 1); assert.equal(h.goals[0].team, "SUI");
  const g = merge([{ n: 1, utc: "2026-12-18T02:00:00Z", a: "SUI", b: "GER" }], [], Date.parse("2026-12-18T12:00:00Z"), [h])[0];
  assert.deepEqual(g.result, { a: 2, b: 1, ot: "OT", source: "hc" }); // flipped into schedule order
  assert.deepEqual(g.detail.sog, { a: 20, b: 7 });
  assert.match(goalsHtml(g.detail.goals), /OT 01:10.*SUI.*A Skater.*PP/);
});
test("a game Hockey Canada marks as anything but scheduled/completed is live", () => {
  const live = JSON.parse(JSON.stringify(HC)); live.dateGames[0].games[0].GameOverview.status = "in progress"; live.dateGames[0].games[0].GameOverview.gameStatusLabel = "2nd 12:00";
  const g = merge([{ n: 1, utc: "2026-12-18T02:00:00Z", a: "GER", b: "SUI" }], [], Date.parse("2026-12-18T03:00:00Z"), parseHC(live))[0];
  assert.equal(g.status, "live"); assert.equal(g.live.label, "2nd 12:00"); assert.equal(g.result, null);
});

import { parseHC as _parseHC, hcResults, periodsHtml, penaltiesHtml, teamBoxHtml } from "../public/assets/wjcpre-core.js";
const feedGame = (id, home, away, hs, as, status, extra = {}) => ({
  GameOverview: { id, status, gameStatusLabel: status === "completed" ? "Final" : "2nd Period", startDateTime: extra.start ?? "2026-12-26T19:30:00-06:00", home: { id: home.id, abbr: home.abbr, score: hs }, away: { id: away.id, abbr: away.abbr, score: as }, overtime: !!extra.ot, shootout: false },
  GameSummary: [
    { type: "goal", player: "Sam Scorer", details: "Assists: A One, B Two", timeInterval: 1, clockTimeString: "05:00", teamId: home.id, strength: "", awayTeamScore: 0, homeTeamScore: 1 },
    { type: "penalty", player: "Pat Penalty", details: "Hooking - Minor (2:00)", timeInterval: 2, clockTimeString: "10:30", teamId: away.id },
  ],
  GameDetail: { currentPeriod: 2, homeShotsOnGoal: [{ period: "1", value: 12 }, { period: "2", value: 9 }], awayShotsOnGoal: [{ period: "1", value: 7 }, { period: "2", value: 5 }], homePowerPlayGoals: 1, homePowerPlayCount: 2, awayPowerPlayGoals: 0, awayPowerPlayCount: 1, homePimTotal: 0, awayPimTotal: 2, homeSkaterStats: [{ name: "Sam Scorer", jerseyNumber: 9, position: "F", goals: 1, assists: 0, points: 1, shots: 3, pim: 0 }], awaySkaterStats: [], homeGoalieStats: [{ name: "Gil Goalie", jerseyNumber: 30, saves: 5, goalsAgainst: 0, sog: 5, savePercentage: 1, minutesPlayedString: "40:00", start: true }], awayGoalieStats: [] },
  Period1Home: 1, Period2Home: 0, Period3Home: null, Period1Away: 0, Period2Away: 0, Period3Away: null,
});
const USA = { id: 109, abbr: "USA" }, GER = { id: 325, abbr: "GER" };

test("tournament feed: penalties, period scores, shots by period and box score are parsed", () => {
  const [g] = _parseHC({ dateGames: [{ games: [feedGame(5806, GER, USA, 1, 0, "inprogress")] }] });
  assert.equal(g.state, "live");
  assert.deepEqual(g.penalties.map((p) => [p.team, p.player, p.period, p.clock]), [["USA", "Pat Penalty", 2, "10:30"]]);
  assert.deepEqual(g.periods, { a: [0, 0], b: [1, 0] }); // a = away (USA), b = home (GER); the unplayed 3rd period is dropped
  assert.deepEqual(g.sogP, { a: [7, 5], b: [12, 9] });
  assert.deepEqual(g.ppo, { a: [0, 1], b: [1, 2] });
  assert.equal(g.players.GER.skaters[0].name, "Sam Scorer");
});

test("hcResults: group finals become results in schedule order, other finals become playoff results", () => {
  const cfg = { schedule: [{ n: 4, utc: "2026-12-27T02:30:00Z", a: "USA", b: "GER", round: "Group A" }] };
  const hc = _parseHC({ dateGames: [{ games: [feedGame(5806, GER, USA, 1, 3, "completed"), feedGame(5900, { id: 168, abbr: "FIN" }, { id: 169, abbr: "SWE" }, 2, 1, "completed", { ot: true, start: "2027-01-02T12:00:00-06:00" })] }] });
  const r = hcResults(cfg, hc);
  assert.deepEqual(r.results[4], { a: 3, b: 1, ot: null }); // USA 3, GER 1 even though GER is the feed's home team
  assert.equal(r.playoffResults["FIN|SWE"].winner, "FIN");
  assert.equal(r.playoffResults["FIN|SWE"].ot, "OT");
});

test("period table, penalty list and box score render", () => {
  const html = periodsHtml({ periods: { a: [0, 2, 1], b: [1, 0, 0] }, sogP: { a: [7, 5, 8], b: [12, 9, 3] } }, "USA", "GER");
  assert.match(html, /Goals/); assert.match(html, /Shots/); assert.doesNotMatch(html, />OT</);
  assert.match(periodsHtml({ periods: { a: [0, 0, 0, 1], b: [0, 0, 0, 0] } }, "USA", "GER"), />OT</);
  assert.match(penaltiesHtml([{ team: "USA", player: "Pat", desc: "Hooking - Minor (2:00)", period: 2, clock: "10:30" }]), /2nd 10:30/);
  assert.match(teamBoxHtml("Germany", { skaters: [{ name: "Sam", no: 9, pos: "F", g: 1, a: 0, pts: 1, sog: 3, pim: 0 }], goalies: [{ name: "Gil", no: 30, sa: 5, sv: 5, ga: 0, svp: 1, toi: "60:00" }] }), /Sam/);
});
