// Rosters from Wikipedia's "2027 World Junior Ice Hockey Championships rosters" page, which fills in as federations announce.
// Returns { CODE: { status, source, url, updated, players: [{ first, last, pos, club, league, rights }] } } for every team with a table.
// A hand-written config/wjc/rosters/<CODE>.json is used instead when it is a final roster, or when Wikipedia has nothing yet.
import { get } from "./http.mjs";

export const ROSTER_PAGE = "2027_World_Junior_Ice_Hockey_Championships_rosters";
const URL = `https://en.wikipedia.org/w/api.php?action=parse&page=${ROSTER_PAGE}&prop=wikitext&format=json&formatversion=2`;
const link = (s) => { const m = String(s ?? "").match(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/); return m ? (m[2] ?? m[1]).replace(/\s*\(.*?\)\s*$/, "").trim() : ""; };

/** Wikitext → { CODE: roster }. Pure, so it is unit-tested. */
export function parseRosters(wt, validCodes) {
  const out = {}, secs = String(wt ?? "").split(/\n===\s*\{\{\s*ihj\s*\|\s*/).slice(1);
  for (const sec of secs) {
    let code = (sec.match(/^([A-Z]{3})/) ?? [])[1]; if (code === "CHE") code = "SUI";
    if (!code || (validCodes && !validCodes.has(code))) continue;
    const players = [];
    for (const row of sec.split(/\n\|-\s*\n/).slice(1)) {
      const c = row.split("\n").map((x) => x.replace(/^\|\s*/, "").replace(/\|\}.*$/, ""));
      const pos = (c[0] ?? "").match(/\|\s*([GDF])\s*\]\]/)?.[1] ?? (c[0] ?? "").match(/^\W*([GDFCLRW]{1,2})\W*$/)?.[1];
      const name = link(c[2]); if (!pos || !name) continue;
      const [first, ...rest] = name.split(" ");
      players.push({ first, last: rest.join(" "), pos: pos === "F" ? "F" : pos, club: link(c[3]).replace(/^University of /, ""), league: link(c[4]), rights: link(c[5]) || null });
    }
    if (!players.length) continue;
    const coach = link((sec.match(/Head coach'''[^\n]*/) ?? [""])[0]);
    out[code] = { players, coach: coach || null };
  }
  return out;
}

export async function loadWikiRosters(validCodes) {
  let parsed = {};
  try { const j = await get(URL, { ttl: 600 }); parsed = parseRosters(j?.parse?.wikitext, validCodes); } catch {}
  const today = new Date().toISOString().slice(0, 10);
  return Object.fromEntries(Object.entries(parsed).map(([code, r]) => [code, {
    status: r.players.length >= 22 ? "final" : "camp", source: "Wikipedia (federation announcement)", url: `https://en.wikipedia.org/wiki/${ROSTER_PAGE}`, updated: today, coach: r.coach, players: r.players,
  }]));
}

/** Which roster to use for a team: a final one beats a camp one; ties go to the hand-written file, which can be fresher. */
export function chooseRoster(manual, wiki) {
  const has = (r) => r?.players?.length;
  if (!has(manual)) return has(wiki) ? wiki : manual ?? null;
  if (!has(wiki)) return manual;
  if (manual.status === "final") return manual;
  if (wiki.status === "final") return wiki;
  return wiki.players.length > manual.players.length ? wiki : manual;
}
