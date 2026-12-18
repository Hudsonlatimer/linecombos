// Pre-tournament games (build side): the schedule in config/wjc/pretournament.json, plus final scores scraped from
// icehockeyworldjuniors.com (the browser repeats the same scrape through /live/wjc-pre/ so scores show up between builds).
import fs from "node:fs/promises";
import path from "node:path";
import { CONFIG } from "./paths.mjs";
import { get } from "./http.mjs";
import { SOURCE_URL, parseResults, merge, records } from "../../public/assets/wjcpre-core.js";

export async function loadPre(now = Date.now()) {
  let conf = { games: [], sources: [] };
  try { conf = JSON.parse(await fs.readFile(path.join(CONFIG, "wjc", "pretournament.json"), "utf8")); } catch {}
  let rows = [], ok = false;
  try { const html = await get(SOURCE_URL, { ttl: 120, text: true }); ok = html != null; rows = parseResults(html ?? ""); } catch {}
  const games = merge(conf.games, rows, now);
  return { games, records: records(games), sources: conf.sources ?? [], scrape: { ok, rows: rows.length, url: SOURCE_URL }, built: new Date(now).toISOString() };
}
