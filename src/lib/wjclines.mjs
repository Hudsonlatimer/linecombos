// World Juniors lines, found automatically. Public places that publish lines are scanned for line charts and the newest one per team wins:
//   1. every post we already keep (Bluesky reporters and your X inbox, data/posts.json), including image alt text,
//   2. NHL.com's World Juniors stories (full text),
//   3. Hockey Canada's own live blog for each game (their site API; read with curl like the rest of their data),
//   4. any RSS/Atom feeds or article pages listed in config/wjc/line-sources.json.
// A report is only accepted when it names several lines of ONE team's roster, so a stray mention never becomes a lineup.
// Nothing is guessed: a team with no report keeps the model's projection and says so.
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { CONFIG, DATA } from "./paths.mjs";
import { get } from "./http.mjs";
const run = promisify(execFile);
const curl = async (url) => { try { return (await run("curl", ["-s", "-m", "20", "-A", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36", url], { maxBuffer: 20e6 })).stdout; } catch { return null; } };

const DAY = 86400e3;
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\s'\u2011-]/g, " ").replace(/\s+/g, " ").trim();
const strip = (h) => String(h ?? "").replace(/<forge-entity[^>]*>([\s\S]*?)<\/forge-entity>/g, "$1").replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, "\n").replace(/<[^>]+>/g, " ")
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\]\([^)]*\)/g, "").replace(/[*_#[\]>]/g, "").replace(/[ \t]+/g, " ");

/** Build a matcher for one roster: token ("Desnoyers", "C. Desnoyers", "Caleb Desnoyers") → the player's full name, or null. */
export function rosterMatcher(roster) {
  const by = new Map();
  for (const p of roster) {
    const last = norm(p.last), first = norm(p.first);
    if (!last) continue;
    (by.get(last) ?? by.set(last, []).get(last)).push({ name: `${p.first} ${p.last}`.trim(), first, last, pos: p.pos });
  }
  const hyph = [...by.keys()].filter((k) => k.includes("-"));
  const find = (tok) => {
    let t = norm(tok).replace(/^#?\d+\s*/, "").replace(/\s+\(.*$/, "").trim();
    if (!t) return null;
    for (const [last, list] of by) {
      if (t === last) return list.length === 1 ? list[0] : null;
      if (t.endsWith(` ${last}`)) {
        const f = t.slice(0, -last.length - 1).replace(/\./g, "").trim();
        const hit = list.filter((x) => x.first === f || (f.length === 1 && x.first.startsWith(f)));
        if (hit.length === 1) return hit[0];
      }
    }
    return null;
  };
  return { find, protect: (text) => hyph.reduce((s, h) => s.replace(new RegExp(h.replace(/-/g, "[-\u2011]"), "gi"), (m) => m.replace(/-/g, "\u2011")), text) };
}

const LABEL = /^(?:l(?:ine)?\s*[1-4]|d\s*[1-3]|[1-4](?:st|nd|rd|th)\s*line|first line|second line|third line|fourth line|[1-4][.):]|f(?:orwards?)?|d(?:efen[cs]e(?:men)?)?|d[- ]?pairs?|pairs?|lines?|(?:d\s*)?[1-3](?:st|nd|rd)?\s*pair)\s*[:.)\-–]?\s+/i;
const GOALIE = /^(?:.{0,24}?\b)?(?:goalies|goalie|goaltenders?|goaltending|netminders?|starter|starting goalie|in goal|in net|g)\s*[:\-–]\s*(.+)$/i;

/** Text → the lines it names for one roster: { lines, pairs, goalies }. Pure. */
export function parseLines(text, roster) {
  const m = rosterMatcher(roster);
  const out = { lines: [], pairs: [], goalies: [] };
  const seen = new Set();
  const tokens = (s) => s.split(/\s*[-–—/·•|]\s*|\s{2,}/).map((t) => t.trim()).filter(Boolean);
  for (let line of m.protect(String(text ?? "")).split(/\n+/)) {
    line = line.trim();
    if (!line || line.length > 260) continue;
    const g = line.match(GOALIE);
    if (g) {
      for (const tok of g[1].split(/\s*(?:,|\/|&|\band\b|\bor\b)\s*/)) { const p = m.find(tok); if (p?.pos === "G" || (p && !p.pos)) if (!out.goalies.includes(p.name)) out.goalies.push(p.name); }
      continue;
    }
    line = line.replace(LABEL, "");
    for (const grp of line.split(/\s*[;,]\s*/)) {
      const toks = tokens(grp);
      const ps = toks.map((t) => m.find(t.replace(/\u2011/g, "-")));
      if (ps.some((p) => !p) || new Set(ps.map((p) => p.name)).size !== ps.length) continue;
      const names = ps.map((p) => p.name), key = names.join("|");
      if (seen.has(key)) continue;
      const isD = ps.every((p) => p.pos === "D"), isF = ps.every((p) => p.pos !== "D" && p.pos !== "G");
      if (ps.length === 3 && isF) { seen.add(key); out.lines.push(names); }
      else if (ps.length === 2 && (isD || ps.every((p) => !p.pos))) { seen.add(key); out.pairs.push(names); }
    }
  }
  out.lines = out.lines.slice(0, 4); out.pairs = out.pairs.slice(0, 3); out.goalies = out.goalies.slice(0, 3);
  return out;
}

/** A parsed report is believable when it names enough of the lineup: at least three lines or pairs, or a full set of forward lines. */
export const believable = (r) => r.lines.length + r.pairs.length >= 3 && r.lines.length >= 1;

/** All the text worth scanning: [{ text, date, source, short, url }]. Only the last six days. */
export async function collectCorpus({ now = Date.now() } = {}) {
  const { loadTourFeed } = await import("./wjcpre.mjs");
  const tourFeed = await loadTourFeed().catch(() => []);
  const out = [], cutoff = now - 6 * DAY;
  const add = (x) => { if (x.text && (!x.date || Date.parse(x.date) >= cutoff)) out.push(x); };
  // 1. posts we already keep
  try {
    for (const p of JSON.parse(await fs.readFile(path.join(DATA, "posts.json"), "utf8")))
      add({ text: `${p.text ?? ""}\n${p.alt ?? ""}\n${p.linkDesc ?? ""}`, date: p.createdAt, source: `${p.author ?? p.handle}`, short: p.author ?? p.handle, url: p.url, kind: "post" });
  } catch {}
  // 2. NHL.com World Juniors stories
  try {
    const j = await get("https://forge-dapi.d3.nhle.com/v2/content/en-us/stories?tags.slug=world-juniors&$limit=30", { ttl: 600 });
    for (const s of (j?.items ?? []).filter((x) => Date.parse(x.contentDate ?? 0) >= cutoff)) {
      const full = await get(s.selfUrl, { ttl: 1800 });
      const text = (full?.parts ?? []).filter((p) => p.type === "markdown").map((p) => strip(p.content)).join("\n");
      add({ text, date: s.contentDate, source: "NHL.com", short: "NHL.com", url: `https://www.nhl.com/news/${s.slug}`, kind: "article" });
    }
  } catch {}
  // 3. Hockey Canada's live blog, game by game (games from yesterday to tomorrow)
  for (const g of tourFeed.filter((x) => x.id && Math.abs(Date.parse(x.utc ?? `${x.date}T12:00:00Z`) - now) < 1.6 * DAY)) {
    const t = await curl(`https://www.hockeycanada.ca/api/getLiveBlog?gameId=${g.id}&lang=en-ca`);
    try {
      for (const it of JSON.parse(t)?.items ?? []) {
        const text = strip(Object.values(it).filter((v) => typeof v === "string").join("\n"));
        add({ text, date: it.publishedDate ?? it.date ?? it.createdAt ?? new Date(now).toISOString(), source: "Hockey Canada live blog", short: "Hockey Canada", url: "https://www.hockeycanada.ca/en-ca/team-canada/men/junior/2026-27/world-championship/stats/schedule", kind: "blog" });
      }
    } catch {}
  }
  // 4. feeds and pages listed in the config
  try {
    const cfg = JSON.parse(await fs.readFile(path.join(CONFIG, "wjc", "line-sources.json"), "utf8"));
    for (const f of cfg.feeds ?? []) {
      const xml = await get(f.url, { ttl: 600, text: true }).catch(() => null);
      for (const it of String(xml ?? "").match(/<(item|entry)\b[\s\S]*?<\/\1>/g) ?? []) {
        const link = (it.match(/<link>([^<]+)<\/link>/) ?? it.match(/<link[^>]*href="([^"]+)"/) ?? [])[1];
        const date = (it.match(/<(?:pubDate|updated|published)>([^<]+)</) ?? [])[1];
        let text = strip(it);
        if (link && /lines|lineup|line combos|projected/i.test(text)) text += "\n" + strip(await get(link, { ttl: 1800, text: true }).catch(() => ""));
        add({ text, date: date ? new Date(date).toISOString() : null, source: f.name ?? new URL(f.url).hostname, short: f.name ?? new URL(f.url).hostname, url: link ?? f.url, kind: "feed" });
      }
    }
    for (const u of cfg.pages ?? []) add({ text: strip(await get(u.url, { ttl: 900, text: true }).catch(() => "")), date: new Date(now).toISOString(), source: u.name ?? new URL(u.url).hostname, short: u.name ?? new URL(u.url).hostname, url: u.url, kind: "page" });
  } catch {}
  return out;
}

/** The newest believable report for a roster: { lines, pairs, goalies, source, short, url, reportedAt } or null. */
export function findLines(corpus, roster) {
  const items = corpus.slice().sort((a, b) => Date.parse(b.date ?? 0) - Date.parse(a.date ?? 0));
  for (const it of items) {
    const r = parseLines(it.text, roster);
    if (believable(r)) return { ...r, source: it.source, short: it.short, url: it.url, kind: "reported", auto: true, reportedAt: (it.date ?? "").slice(0, 10), at: it.date, label: `Posted ${it.date ? new Date(it.date).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Edmonton" }) : ""} by ${it.short}`.trim() };
  }
  return null;
}
