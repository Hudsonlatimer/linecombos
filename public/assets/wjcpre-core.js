// Pre-tournament (exhibition) games for the World Juniors: shared by the build (Node) and the browser.
// Parses the results table on icehockeyworldjuniors.com, matches each row to a scheduled game, and works out each game's status.
export const SOURCE_URL = "https://icehockeyworldjuniors.com/pre-tournament-schedule/";
export const NAME_TO_CODE = { canada: "CAN", "united states": "USA", usa: "USA", sweden: "SWE", finland: "FIN", czechia: "CZE", "czech republic": "CZE", slovakia: "SVK", switzerland: "SUI", germany: "GER", latvia: "LAT", norway: "NOR" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const GAME_MS = 3 * 3600e3; // a game is "in progress" for three hours after puck drop

const decode = (s) => String(s ?? "").replace(/<[^>]+>/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
  .replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/&ndash;/g, "–").replace(/&#8211;/g, "–").replace(/\s+/g, " ").trim();
const code = (name) => NAME_TO_CODE[String(name).trim().toLowerCase()] ?? null;

/** Mountain Time (UTC-7 in December) calendar date of a UTC time, as "Dec 18". The sources list games in Mountain Time. */
export function mtDate(utc) {
  const d = new Date(Date.parse(utc) - 7 * 3600e3);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** The results table's HTML → [{ date, a, b, sa, sb, ot }] for rows that have a final score. Pure. */
export function parseResults(html) {
  const out = [];
  for (const tr of String(html ?? "").match(/<tr\b[\s\S]*?<\/tr>/gi) ?? []) {
    const td = (tr.match(/<td\b[\s\S]*?<\/td>/gi) ?? []).map(decode);
    if (td.length < 3) continue;
    const date = (td[0].match(/([A-Z][a-z]{2})\w*\.? (\d{1,2})/) ?? []).slice(1, 3).join(" ");
    const m = td[2].match(/^(.+?)\s+(\d+)\s*,\s*(.+?)\s+(\d+)\s*(.*)$/);
    if (!date || !m) continue;
    const a = code(m[1]), b = code(m[3]);
    if (!a || !b) continue;
    const ot = /shoot|\bso\b/i.test(m[5]) ? "SO" : /\bot\b|overtime/i.test(m[5]) ? "OT" : null;
    out.push({ date, a, b, sa: +m[2], sb: +m[4], ot });
  }
  return out;
}

/**
 * Schedule + scraped rows + hand-entered results → games with { status, result }.
 * A hand-entered result wins. A row is matched by the two teams and the Mountain Time date.
 */
export function merge(games, rows, now = Date.now()) {
  return games.map((g) => {
    let result = g.result ? { a: g.result.a, b: g.result.b, ot: g.result.ot ?? null, source: "manual" } : null;
    if (!result) {
      const day = mtDate(g.utc);
      const r = rows.find((x) => x.date === day && ((x.a === g.a && x.b === g.b) || (x.a === g.b && x.b === g.a)));
      if (r) result = x2(r, g);
    }
    return { ...g, result, status: statusOf(g, result, now) };
  });
}
const x2 = (r, g) => (r.a === g.a ? { a: r.sa, b: r.sb, ot: r.ot, source: "scrape" } : { a: r.sb, b: r.sa, ot: r.ot, source: "scrape" });

export function statusOf(g, result, now = Date.now()) {
  if (result) return "final";
  const t = Date.parse(g.utc);
  if (now >= t && now < t + GAME_MS) return "live";
  if (now >= t + GAME_MS) return "awaiting"; // played, score not posted yet
  return "scheduled";
}

/** Each team's exhibition record from the finished games: { CODE: { gp, w, l, otl, gf, ga } }. */
export function records(games) {
  const r = {};
  const row = (c) => (r[c] ??= { gp: 0, w: 0, l: 0, otl: 0, gf: 0, ga: 0 });
  for (const g of games) if (g.result) {
    for (const [me, op, f, ag] of [[g.a, g.b, g.result.a, g.result.b], [g.b, g.a, g.result.b, g.result.a]]) {
      const x = row(me); x.gp++; x.gf += f; x.ga += ag;
      if (f > ag) x.w++; else if (g.result.ot) x.otl++; else x.l++;
    }
  }
  return r;
}
