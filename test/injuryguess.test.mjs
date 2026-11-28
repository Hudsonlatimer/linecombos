import test from "node:test";
import assert from "node:assert/strict";
import { classify, partMentions, readInjuryGame, areaOf } from "../src/lib/injuryguess.mjs";
import { validate } from "../src/lib/injuryai.mjs";

const inj = (body, extra = {}) => ({ name: "Test Player", body, status: "Injured Reserve", date: "2026-11-20T12:00Z", ...extra });

test("body parts count only in an injury context", () => {
  assert.deepEqual(partMentions("Poehling (knee) is expected back in the short term"), ["knee"]);
  assert.deepEqual(partMentions("head coach said he is back in the lineup"), []);
  assert.deepEqual(partMentions("he hurt his wrist").sort(), ["hand"]);
  assert.equal(areaOf("upper body"), "upper");
  assert.equal(areaOf("Ankle"), "lower");
});

test("a disclosed injury is shown as reported, not guessed", () => {
  const r = classify({ inj: inj("knee") });
  assert.equal(r.basis, "reported");
  assert.equal(r.reported.key, "knee");
  assert.equal(r.guesses.length, 0);
});

test("no evidence → no guess", () => {
  const r = classify({ inj: inj("lower body"), texts: [{ text: "He has 4 goals and 23 blocked shots in 13 games.", src: "x" }] });
  assert.equal(r.basis, "none");
});

test("evidence names the injury, within the disclosed area only", () => {
  const r = classify({ inj: inj("lower body"), texts: [{ text: "He was seen in a walking boot after practice.", src: "Reporter", url: "https://bsky.app/x" }] });
  assert.equal(r.guesses[0].key, "foot");
  assert.equal(r.guesses[0].level, "likely");
  const up = classify({ inj: inj("upper body"), texts: [{ text: "He was seen in a walking boot after practice.", src: "Reporter" }] });
  assert.equal(up.basis, "none"); // a boot doesn't fit an upper-body injury
});

test("concussion only with head evidence", () => {
  const r = classify({ inj: inj("upper body"), texts: [{ text: "He is in the concussion protocol after a hit to the head.", src: "Reporter" }] });
  assert.equal(r.guesses[0].key, "head");
});

test("the injury game: left early after blocking a shot", () => {
  const pid = 1;
  const shifts = [{ playerId: pid, typeCode: 517, period: 1, startTime: "00:00", endTime: "00:40" }, { playerId: pid, typeCode: 517, period: 2, startTime: "09:00", endTime: "09:50" }];
  const pbp = { plays: [
    { typeDescKey: "blocked-shot", periodDescriptor: { number: 2 }, timeInPeriod: "09:47", details: { blockingPlayerId: pid } },
    { typeDescKey: "game-end", periodDescriptor: { number: 3 }, timeInPeriod: "20:00", details: {} },
  ] };
  const g = readInjuryGame({ pid, game: { gameId: 9, gameDate: "2026-11-19", opponentAbbrev: "CAR", toi: "9:12" }, pbp, shifts });
  assert.equal(g.leftEarly, true);
  const r = classify({ inj: inj("lower body"), game: g });
  assert.equal(r.guesses[0].key, "foot");
  assert.ok(r.guesses[0].why[0].url.includes("/game/9/"));
});

test("AI answers must use an allowed label and cite real evidence", () => {
  const items = [{ text: "Seen with his arm in a sling.", src: "Reporter" }];
  const allowed = ["head", "face", "neck", "shoulder", "arm", "hand", "chest", "back"];
  assert.equal(validate({ label: "shoulder", level: "likely", evidence: [1], reason: "sling" }, allowed, items).key, "shoulder");
  assert.equal(validate({ label: "knee", level: "likely", evidence: [1] }, allowed, items), null);
  assert.equal(validate({ label: "shoulder", level: "likely", evidence: [5] }, allowed, items), null);
  assert.equal(validate({ label: "head", level: "likely", evidence: [1] }, allowed, items), null); // no head evidence
  assert.equal(validate({ label: "unknown", level: "possible", evidence: [1] }, allowed, items), null);
});

test("hits and boards alone never name a concussion", () => {
  const r = classify({ inj: inj("upper body"), texts: [{ text: "He went hard into the boards in the second period.", src: "NHL.com game recap" }] });
  assert.ok(!r.guesses.some((g) => g.key === "head"));
});

test("timelines come from what reporters said", async () => {
  const { timelineFromText } = await import("../src/lib/injuryguess.mjs");
  const now = Date.parse("2026-11-28");
  assert.equal(timelineFromText("Kovacevic is expected to be sidelined for 4-6 weeks", Date.parse("2026-11-17"), now).said, "4–6 weeks");
  assert.equal(timelineFromText("\"He's close. Would love to see him in by the weekend.\"", Date.parse("2026-11-25"), now).tier, "day-to-day");
  assert.equal(timelineFromText("won't play again in the 2026-27 season", 0, now).tier, "season");
  assert.equal(timelineFromText("was placed on injured reserve Monday.", 0, now), null);
});

test("best guess from the log, never a head injury, and only with enough data", async () => {
  const { bestGuess } = await import("../src/lib/injuryguess.mjs");
  const row = (key, pos = "F", tier = "weeks") => ({ key, area: ["knee", "foot", "groin", "leg"].includes(key) ? "lower" : "upper", pos, tier });
  const log = [...Array(6)].map(() => row("knee")).concat([row("foot"), row("groin", "G"), row("groin", "G"), row("groin", "G")], [...Array(9)].map(() => row("head")), [row("shoulder")]);
  const g = bestGuess({ pos: "C" }, { area: "lower", out: { tier: "weeks" } }, log);
  assert.equal(g.key, "knee");
  assert.equal(g.level, "best guess");
  assert.equal(bestGuess({ pos: "G" }, { area: "lower", out: { tier: "weeks" } }, log).key, "groin");
  const up = bestGuess({ pos: "C" }, { area: "upper", out: null }, log);
  assert.notEqual(up.key, "head"); // never named without head evidence
  assert.ok(up.share < 30); // shares count concussions, so the pick isn't oversold
  assert.ok(up.why.some((w) => /concussions are common/.test(w.text)));
  assert.equal(bestGuess({ pos: "C" }, { area: "lower", out: null }, log.slice(0, 3)), null); // too little data
});
