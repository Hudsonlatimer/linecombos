// Pre-tournament games (build side): the schedule in config/wjc/pretournament.json, plus final scores scraped from
// icehockeyworldjuniors.com (the browser repeats the same scrape through /live/wjc-pre/ so scores show up between builds).
import fs from "node:fs/promises";
import path from "node:path";
import { CONFIG } from "./paths.mjs";
import { get } from "./http.mjs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile);
// Hockey Canada's site turns away Node's fetch (it checks the TLS fingerprint) but not curl, so its feed is read with curl.
const curl = async (url) => { try { return (await run("curl", ["-s", "-m", "20", "-A", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36", url], { maxBuffer: 20e6 })).stdout; } catch { return null; } };
import { SOURCE_URL, HC_URL, parseResults, parseHC, merge, records } from "../../public/assets/wjcpre-core.js";

export async function loadPre(now = Date.now()) {
  let conf = { games: [], sources: [] };
  try { conf = JSON.parse(await fs.readFile(path.join(CONFIG, "wjc", "pretournament.json"), "utf8")); } catch {}
  let rows = [], ok = false;
  try { const html = await get(SOURCE_URL, { ttl: 120, text: true }); ok = html != null; rows = parseResults(html ?? ""); } catch {}
  let hc = [], hcOk = false;
  try {
    const t = await curl(HC_URL);
    if (t) { hc = parseHC(JSON.parse(t)); hcOk = hc.length > 0; }
  } catch {}
  const games = merge(conf.games, rows, now, hc);
  return { games, records: records(games), sources: conf.sources ?? [], scrape: { ok, rows: rows.length, url: SOURCE_URL }, hc: { ok: hcOk, games: hc.length, url: HC_URL }, built: new Date(now).toISOString() };
}
