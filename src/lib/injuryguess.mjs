// Injury read: when a team only says "upper body" or "lower body", work out what it most likely is from the evidence.
// Evidence comes from three places, strongest first:
//   1. what's been written: the injury report's notes and reporters' posts that name the player
//   2. the game he got hurt in: did he leave early, and what happened to him last (hit, blocked shot, fight, penalty drawn)
//   3. the timeline: how long he's expected out
// We only name a specific injury when evidence points to it. No evidence → we show the reported area and say so.
// Every guess lists the evidence behind it, with links. These are estimates, never team reports.

export const LABELS = {
  head: { name: "Head / concussion", area: "upper" },
  face: { name: "Face / mouth", area: "upper" },
  neck: { name: "Neck", area: "upper" },
  shoulder: { name: "Shoulder / collarbone", area: "upper" },
  arm: { name: "Arm / elbow", area: "upper" },
  hand: { name: "Hand / wrist", area: "upper" },
  chest: { name: "Ribs / chest", area: "upper" },
  back: { name: "Back", area: "upper" },
  groin: { name: "Groin / hip", area: "lower" },
  leg: { name: "Hamstring / thigh", area: "lower" },
  knee: { name: "Knee", area: "lower" },
  foot: { name: "Ankle / foot", area: "lower" },
  illness: { name: "Illness", area: "other" },
};

// What a reported body part means in our labels ("specific" = the team or reporters already said it).
const SPECIFIC = [
  [/concuss|head\b/i, "head"], [/\bface|jaw|mouth|teeth|eye|nose|orbital/i, "face"], [/neck/i, "neck"],
  [/shoulder|collarbone|clavicle/i, "shoulder"], [/elbow|\barm\b|bicep|tricep|forearm/i, "arm"], [/hand|wrist|finger|thumb/i, "hand"],
  [/rib|chest|pector|oblique|abdom/i, "chest"], [/back/i, "back"], [/groin|hip|adductor|pelvi/i, "groin"],
  [/hamstring|thigh|quad|\bleg\b|calf|achilles|lower leg|shin/i, "leg"], [/knee|acl|mcl|menisc/i, "knee"], [/ankle|foot|toe|heel/i, "foot"],
  [/illness|sick|flu|virus/i, "illness"],
];
export function specificOf(body) {
  if (!body) return null;
  for (const [re, k] of SPECIFIC) if (re.test(body)) return k;
  return null;
}
export function areaOf(body) {
  const b = String(body ?? "").toLowerCase();
  if (/undisclosed|unknown|not disclosed|injury$/.test(b) || b === "") return "any";
  if (/upper/.test(b)) return "upper";
  if (/lower/.test(b)) return "lower";
  const s = specificOf(b);
  return s ? LABELS[s].area : null;
}

// Phrases in reports and posts, and what they point to. Weight: 3 = near-certain tell, 2 = strong, 1 = hint.
const CLUES = [
  [/concussion protocol|\bprotocol\b|concuss/i, { head: 3 }, "mentions concussion protocol"],
  [/hit (?:to|in) the head|head shot|headshot|hit to the head|head contact|illegal check to the head/i, { head: 3 }, "describes contact to the head"],
  [/\bwalking boot\b|\bin a boot\b|\bboot on\b/i, { foot: 3 }, "seen in a walking boot"],
  [/\bcrutches\b/i, { knee: 2, foot: 2 }, "on crutches"],
  [/\bsling\b/i, { shoulder: 3, arm: 1 }, "seen with his arm in a sling"],
  [/\bcast\b|\bsplint\b/i, { hand: 3, arm: 1 }, "wearing a cast or splint"],
  [/(?:blocking|blocked) (?:a|the) (?:shot|puck)|took (?:a|the) (?:puck|shot) (?:off|to|in) (?:the|his)|hit by (?:a|the) (?:puck|shot)/i, { foot: 2, hand: 2 }, "hurt blocking a shot"],
  [/\bfight\b|fought|dropped the gloves|scrap/i, { hand: 2, face: 1 }, "was in a fight"],
  [/into the boards|boarding|crashed into|hit from behind/i, { shoulder: 2, head: 1, neck: 1 }, "went hard into the boards"],
  [/knee[- ]on[- ]knee|kneeing|clipping|leg got caught|awkward(?:ly)? (?:on|fell)/i, { knee: 3 }, "knee-on-knee or awkward fall"],
  [/high[- ]stick|took a stick to the face|stick to the face|puck to the face|\bvisor\b|stitches/i, { face: 3 }, "took a stick or puck to the face"],
  [/slash(?:ed|ing)? (?:on|across) the (?:hand|wrist)|slash/i, { hand: 2 }, "was slashed"],
  [/pulled up lame|non-contact|skating stride|stretched|tweak/i, { groin: 2, leg: 2 }, "non-contact strain"],
  [/\bsurgery\b/i, {}, "needed surgery"],
];

// Penalties he drew in the injury game, and what they usually hurt.
const PENALTY = {
  "illegal-check-to-head": { head: 3 }, elbowing: { head: 2, face: 1 }, charging: { head: 1, shoulder: 1, knee: 1 },
  boarding: { shoulder: 2, head: 1, neck: 1 }, "checking-from-behind": { neck: 2, back: 1, shoulder: 1 }, "cross-checking": { back: 1, neck: 1 },
  "high-sticking": { face: 3 }, "high-sticking-double-minor": { face: 3 }, slashing: { hand: 2, arm: 1 },
  kneeing: { knee: 3 }, clipping: { knee: 3 }, tripping: { knee: 1, groin: 1 }, "slew-footing": { knee: 1, leg: 1 }, roughing: { face: 1, head: 1 },
  "butt-ending": { chest: 2 }, spearing: { chest: 2 }, "head-butting": { face: 2, head: 1 },
};

// Body parts named in an injury context only, so "back in the lineup" or "head coach" never count.
const PART = "concussion|head|face|jaw|mouth|eye|nose|neck|shoulder|collarbone|clavicle|elbow|arm|bicep|forearm|hand|wrist|finger|thumb|rib|ribs|chest|pectoral|oblique|abdominal|back|groin|hip|adductor|hamstring|thigh|quad|leg|calf|achilles|knee|acl|mcl|ankle|foot|toe|heel";
const PART_RE = new RegExp(String.raw`\((${PART})\)|\b(${PART})(?:[- ](?:injury|injuries|issue|problem|surgery|sprain|strain|fracture|ailment|tweak))\b|\b(?:hurt|injured|tweaked|broke|broken|sprained|strained|fractured|separated|dislocated|bruised) (?:his|a|the) (${PART})\b`, "gi");
export function partMentions(text) {
  const out = new Set();
  for (const m of String(text ?? "").matchAll(PART_RE)) { const k = specificOf(m[1] ?? m[2] ?? m[3]); if (k) out.add(k); }
  if (/concussion/i.test(text)) out.add("head");
  return [...out];
}

const sec = (t) => { const [m, s] = String(t ?? "0:0").split(":").map(Number); return m * 60 + s; };

/**
 * The game he most likely got hurt in, read from play-by-play and shifts.
 * Counts only if he left the game early (last shift well before the end and short TOI), so practice injuries don't borrow game events.
 * → { gameId, date, opp, leftEarly, events: [{ kind, detail, clue, time }] } | null
 */
export function readInjuryGame({ pid, game, pbp, shifts }) {
  if (!pbp?.plays?.length || !shifts?.length) return null;
  const mine = shifts.filter((s) => s.playerId === pid && s.typeCode === 517);
  if (!mine.length) return null;
  const abs = (period, t) => (period - 1) * 1200 + sec(t);
  const lastShift = mine.reduce((a, s) => (abs(s.period, s.endTime) > abs(a.period, a.endTime) ? s : a));
  const lastAt = abs(lastShift.period, lastShift.endTime);
  const endAt = Math.max(...pbp.plays.filter((p) => p.typeDescKey === "game-end" || p.typeDescKey === "period-end").map((p) => abs(p.periodDescriptor?.number ?? 3, p.timeInPeriod)), 3600);
  // Left early: done more than 8 minutes before the end. (A coach benching him is rare; we still need a contact event to point anywhere.)
  const leftEarly = endAt - lastAt > 8 * 60;
  const events = [];
  for (const p of pbp.plays) {
    const at = abs(p.periodDescriptor?.number ?? 1, p.timeInPeriod);
    if (at > lastAt + 5 || at < lastAt - 6 * 60) continue; // the last ~6 minutes he played
    const d = p.details ?? {};
    const when = `P${p.periodDescriptor?.number} ${p.timeInPeriod}`;
    if (p.typeDescKey === "hit" && d.hitteePlayerId === pid) events.push({ kind: "hit", time: when, at, w: { shoulder: 1, head: 1, chest: 1, knee: 0.5 }, text: "took a hit" });
    if (p.typeDescKey === "blocked-shot" && d.blockingPlayerId === pid) events.push({ kind: "block", time: when, at, w: { foot: 2, hand: 1, face: 1 }, text: "blocked a shot" });
    if (p.typeDescKey === "penalty" && d.drawnByPlayerId === pid && PENALTY[d.descKey]) events.push({ kind: "penalty", time: when, at, w: PENALTY[d.descKey], text: `drew a ${String(d.descKey).replace(/-/g, " ")} penalty` });
    if (p.typeDescKey === "penalty" && d.descKey === "fighting" && d.committedByPlayerId === pid) events.push({ kind: "fight", time: when, at, w: { hand: 2, face: 1 }, text: "fought" });
  }
  // The events closest to his last shift matter most.
  events.sort((a, b) => b.at - a.at);
  return { gameId: game.gameId, date: game.gameDate, opp: game.opponentAbbrev, toi: game.toi, leftEarly, events: events.slice(0, 4) };
}

/**
 * The read itself (pure). inj: { body, status, date, returnDate }. texts: [{ text, src, url, date }]. game: readInjuryGame() result.
 * → { area, reported, guesses: [{ key, name, level, why: [...] }], basis, out }
 */
export function classify({ inj, texts = [], game = null, now = Date.now() }) {
  const reported = specificOf(inj.body);
  const area = areaOf(inj.body);
  const out = outlook(inj, now);
  if (reported) return { area: LABELS[reported].area, reported: { key: reported, name: LABELS[reported].name }, guesses: [], basis: "reported", out };
  if (!area || area === "other") return { area, reported: null, guesses: [], basis: "none", out };
  const fits = (k) => area === "any" ? LABELS[k]?.area !== "other" : LABELS[k]?.area === area;

  const score = {}, why = {};
  const add = (k, w, ev) => { if (!fits(k)) return; score[k] = (score[k] ?? 0) + w; (why[k] ??= []).some((e) => e.text === ev.text) || why[k].push(ev); };
  for (const t of texts) {
    for (const [re, w, label] of CLUES) if (re.test(t.text)) for (const [k, v] of Object.entries(w)) add(k, v, { text: label, src: t.src, url: t.url, date: t.date });
    // A reporter naming the body part outright ("Smith (shoulder)", "a knee injury", "hurt his wrist").
    for (const k of partMentions(t.text)) add(k, 3, { text: `a report names his ${LABELS[k].name.split(" /")[0].toLowerCase()}`, src: t.src, url: t.url, date: t.date });
  }
  if (game?.leftEarly) for (const [i, e] of game.events.entries()) for (const [k, v] of Object.entries(e.w)) add(k, v * (i === 0 ? 1.5 : 1), { text: `${e.text} (${e.time}) vs ${game.opp}, then didn't return`, src: "NHL play-by-play", url: `/game/${game.gameId}/`, date: game.date });

  // Never name a head injury without evidence that actually mentions the head (a hit or the boards alone isn't enough).
  if (score.head && !why.head.some((e) => /head|concuss|protocol/i.test(e.text))) delete score.head;
  const ranked = Object.entries(score).sort((a, b) => b[1] - a[1]);
  if (!ranked.length || ranked[0][1] < 2) return { area, reported: null, guesses: [], basis: "none", out };
  const [top, second] = ranked;
  const guesses = [{ key: top[0], name: LABELS[top[0]].name, level: top[1] >= 3 && (!second || top[1] >= second[1] + 1) ? "likely" : "possible", why: why[top[0]] }];
  if (second && second[1] >= 2 && second[1] >= top[1] - 1) guesses.push({ key: second[0], name: LABELS[second[0]].name, level: "possible", why: why[second[0]] });
  return { area, reported: null, guesses, basis: "evidence", out };
}

/** How long he's out, in words, from the injury date and the expected return. */
export function outlook(inj, now = Date.now()) {
  const from = Date.parse(inj.date ?? ""), to = Date.parse(inj.returnDate ?? "");
  const days = Number.isFinite(to) ? Math.round((to - now) / 864e5) : null;
  const sinceDays = Number.isFinite(from) ? Math.max(0, Math.round((now - from) / 864e5)) : null;
  // What the reporters said beats the feed's flags and placeholder return dates.
  const said = timelineFromText(`${inj.short ?? ""} ${inj.long ?? ""}`, from, now);
  if (said) return { days, sinceDays, ...said };
  const lt = /LTIR|IR-LT|long/i.test(inj.status ?? "") || /IR-LT/.test(inj.fantasy ?? "");
  const tier = lt ? "long-term" : days == null ? null : days <= 3 ? "day-to-day" : days <= 14 ? "short-term" : days <= 42 ? "weeks" : "long-term";
  return { days, sinceDays, tier, said: null };
}

const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };
/** "4-6 weeks", "approximately three months", "week-to-week", "season-ending"… → { tier, said } or null. */
export function timelineFromText(text, from, now = Date.now()) {
  const t = String(text ?? "");
  if (!t.trim()) return null;
  if (/season-ending|won'?t play again|out for the (?:rest of the )?season|remainder of the season/i.test(t)) return { tier: "season", said: "out for the season" };
  const n = (s) => NUM[s?.toLowerCase()] ?? Number(s);
  const m = t.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)(?:\s*(?:-|–|to)\s*(\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve))?\s+(day|week|month)s?\b/i);
  if (m && /miss|out|sidelined|recover|absence|expected|approximately|about|re-assessed|reassessed/i.test(t)) {
    const lo = n(m[1]), hi = m[2] ? n(m[2]) : lo, unit = m[3].toLowerCase();
    const perUnit = unit === "day" ? 1 : unit === "week" ? 7 : 30.4;
    const left = Number.isFinite(from) ? (from + hi * perUnit * 864e5 - now) / 864e5 : hi * perUnit;
    const tier = left <= 3 ? "day-to-day" : left <= 14 ? "short-term" : left <= 42 ? "weeks" : "long-term";
    return { tier, said: `${lo}${hi !== lo ? `–${hi}` : ""} ${unit}${hi > 1 ? "s" : ""}` };
  }
  if (/week-to-week/i.test(t)) return { tier: "weeks", said: "week-to-week" };
  if (/day-to-day|game-time decision|he's close|by the weekend|short term|doubtful|questionable|could return|expected to (?:play|return)|cleared to/i.test(t)) return { tier: "day-to-day", said: "close to returning" };
  if (/indefinitely|no timetable|not close to returning|isn'?t close/i.test(t)) return { tier: "indefinite", said: "no timetable" };
  return null;
}

/**
 * Read every injury: gather evidence and classify. deps: { playerLanding, playByPlay, shiftChart } (the NHL helpers).
 * posts: parsed posts (we use those naming the player). Adds `.read` to each injury in place.
 */
export async function readInjuries(injuries, posts, deps, { now = Date.now(), pool } = {}) {
  const run = pool ?? (async (list, _n, fn) => { for (const x of list) await fn(x); });
  await run(injuries, 6, async (inj) => {
    const texts = [];
    const note = [inj.short, inj.long].filter(Boolean).join(" ");
    if (note) texts.push({ text: note, src: "Injury report (ESPN)", url: null, date: inj.date });
    if (inj.id) {
      const since = Date.parse(inj.date ?? "") - 10 * 864e5;
      for (const p of posts) if (p.parsed?.players?.includes(inj.id) && Date.parse(p.createdAt) >= since) texts.push({ text: p.text, src: p.author, url: p.url, date: p.createdAt });
    }
    let game = null;
    const area = areaOf(inj.body);
    if (inj.id && area && area !== "other" && !specificOf(inj.body)) {
      try {
        const l = await deps.playerLanding(inj.id);
        const cutoff = (inj.date ?? "").slice(0, 10) || "9999";
        const g = (l?.last5Games ?? []).find((x) => x.gameDate <= cutoff);
        // Only games within two weeks of the report; older ones say nothing about this injury.
        if (g && Date.parse(cutoff) - Date.parse(g.gameDate) <= 14 * 864e5) {
          const [pbp, shifts] = await Promise.all([deps.playByPlay(g.gameId, true), deps.shiftChart(g.gameId, true)]);
          game = readInjuryGame({ pid: inj.id, game: g, pbp, shifts });
          // NHL.com's recap of that game often says how he got hurt. Keep only sentences naming him with injury words.
          const rc = deps.recapText ? await deps.recapText(g.gameId).catch(() => null) : null;
          const last = inj.name.split(" ").slice(1).join(" ");
          for (const sent of injurySentences(rc?.text, last)) texts.push({ text: sent, src: "NHL.com game recap", url: rc.url, date: g.gameDate });
        }
      } catch {}
    }
    inj.read = classify({ inj, texts, game, now });
    // AI read (when configured): same evidence, the game events written out as items too. It leads only when it cites evidence.
    if (deps.ai && inj.read.basis !== "reported" && ["upper", "lower", "any"].includes(inj.read.area)) {
      const items = [...texts];
      if (game) {
        items.push({ text: `In his last game before the report (vs ${game.opp}, ${game.date}) he played ${game.toi}${game.leftEarly ? " and his last shift came well before the end of the game" : ", finishing the game"}.`, src: "NHL shift chart", url: `/game/${game.gameId}/`, date: game.date });
        for (const e of game.events) items.push({ text: `${e.time}: he ${e.text}.`, src: "NHL play-by-play", url: `/game/${game.gameId}/`, date: game.date });
      }
      const ai = await deps.ai(inj, inj.read.area, items).catch(() => null);
      if (ai) { inj.read.guesses = [ai, ...inj.read.guesses.filter((g) => g.key !== ai.key)].slice(0, 2); inj.read.basis = "ai"; }
    }
    if (game) inj.read.game = { gameId: game.gameId, date: game.date, opp: game.opp, toi: game.toi, leftEarly: game.leftEarly };
    inj.read.sources = texts.filter((t) => t.url).length;
  });
  // Grow the log of named injuries, then give every vague injury without evidence a best guess from it.
  const log = deps.log ? await deps.log(logRows(injuries)) : logRows(injuries);
  for (const inj of injuries) {
    if (inj.read?.basis !== "none" || /suspen|contract|personal|illness|non-roster/i.test(`${inj.body} ${inj.status}`)) continue;
    const g = bestGuess(inj, inj.read, log);
    if (g) { inj.read.guesses = [g]; inj.read.basis = "base"; inj.read.logSize = inj.read.area === "any" ? log.length : log.filter((r) => r.area === inj.read.area).length; }
  }
  return injuries;
}

/** Sentences that name the player and talk about getting hurt. */
export function injurySentences(text, last) {
  if (!text || !last) return [];
  return text.split(/(?<=[.!?”"])\s+/).filter((x) => x.includes(last) && /injur|hurt|left the game|did not return|didn't return|leave the game|helped off|limp|blocked|blocking|protocol|was shaken|went to the locker|went down/i.test(x)).slice(0, 3);
}

// ---------- Best guess when there's no direct evidence ----------
// Built from our own log of injuries that were disclosed (team or reporters named the body part): what "upper body" or
// "lower body" usually turns out to be, adjusted for position and how long he's out. Shown as "best guess", with the counts.
const posGroup = (pos) => (/^G/i.test(pos ?? "") ? "G" : /^[LR]?D$/i.test(pos ?? "") ? "D" : "F");
const TIERS = ["day-to-day", "short-term", "weeks", "long-term", "season", "indefinite"];
const TIER_WORDS = { "day-to-day": "day-to-day", "short-term": "a week or two", weeks: "a few weeks", "long-term": "long term", season: "the season", indefinite: "indefinitely" };

/** Disclosed injuries → log rows (deduped by player + day). */
export function logRows(injuries) {
  return injuries.filter((i) => i.read?.basis === "reported" && LABELS[i.read.reported.key]?.area !== "other")
    .map((i) => ({ k: `${i.id ?? i.name}|${String(i.date ?? "").slice(0, 10)}`, key: i.read.reported.key, area: LABELS[i.read.reported.key].area, pos: posGroup(i.pos), tier: i.read.out?.tier ?? null, date: String(i.date ?? "").slice(0, 10) }));
}

/** Naive-Bayes pick over the log for one vague injury (pure). Never names a head injury without evidence. */
export function bestGuess(inj, read, log) {
  const area = read.area;
  if (!["upper", "lower", "any"].includes(area)) return null;
  const rows = area === "any" ? log : log.filter((r) => r.area === area);
  if (rows.length < 5) return null;
  // Head counts toward the odds (so shares stay honest) but is never the pick without head evidence.
  const labels = Object.keys(LABELS).filter((k) => (area === "any" ? LABELS[k].area !== "other" : LABELS[k].area === area));
  const pos = posGroup(inj.pos), tier = read.out?.tier;
  const n = (f) => rows.filter(f).length;
  const scored = labels.map((k) => {
    const nk = n((r) => r.key === k);
    let p = (nk + 1) / (rows.length + labels.length);
    p *= (n((r) => r.key === k && r.pos === pos) + 1) / (nk + 3);
    if (tier) p *= (n((r) => r.key === k && r.tier === tier) + 1) / (nk + TIERS.length);
    return { k, p, nk };
  }).sort((a, b) => b.p - a.p);
  const total = scored.reduce((s, x) => s + x.p, 0);
  const head = scored.find((x) => x.k === "head");
  const picks = scored.filter((x) => x.k !== "head");
  const top = picks[0], base = [...picks].sort((a, b) => b.nk - a.nk)[0];
  const share = top.p / total;
  const kind = area === "any" ? "" : `${area}-body `;
  const why = [{ text: `${top.nk} of ${rows.length} ${kind}injuries that were later named this season were ${LABELS[top.k].name.toLowerCase()}`, src: "Full Strength injury log", url: null }];
  if (base.k !== top.k) why.push({ text: `the most common overall is ${LABELS[base.k].name.toLowerCase()} (${base.nk}), but ${pos === "G" ? "goalies" : pos === "D" ? "defencemen" : "forwards"}${tier ? ` out ${tier === "day-to-day" ? "day-to-day" : `for ${TIER_WORDS[tier]}`}` : ""} lean this way`, src: "Full Strength injury log", url: null });
  else why.push({ text: `adjusted for position (${pos === "G" ? "goalie" : pos === "D" ? "defenceman" : "forward"})${tier ? ` and timeline (${TIER_WORDS[tier]})` : ""}`, src: "Full Strength injury log", url: null });
  if (head && head.p > top.p) why.push({ text: `concussions are common for ${kind}injuries too (${head.nk} of ${rows.length}), but we only name one when a report points to the head`, src: "Full Strength injury log", url: null });
  return { key: top.k, name: LABELS[top.k].name, level: "best guess", share: Math.round(share * 100), why, base: true, others: picks.slice(1, 3).map((x) => ({ key: x.k, name: LABELS[x.k].name, share: Math.round((x.p / total) * 100) })) };
}
