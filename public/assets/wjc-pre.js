// World Juniors games, live in the browser (tournament and exhibition). Loaded by live.js on every page until the tournament is over.
// 1) scores in the strip and bar, 2) in-place updates of every game card and every game center on the page (score, goals, penalties,
// goals and shots by period, box score), 3) goal and final alerts, 4) a "live" badge.
// Everything comes from Hockey Canada's feed, republished every 30 s by .github/workflows/wjc-live.yml (their site blocks browsers and
// Vercel and has no CORS, so a GitHub job copies it to a branch we can read).
import { parseHC, merge, statusOf, goalsHtml, penaltiesHtml, periodsHtml, teamBoxHtml, patchStandings, GAME_MS } from "./wjcpre-core.js";

const LC = (window.LC ??= {});
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const HC_LIVE = "https://raw.githubusercontent.com/Hudsonlatimer/linecombos/live-data/wjc-tour.json";
const END = Date.parse("2027-01-06T06:00:00Z");
let base = null, games = [], checked = null, announced = new Set(), goalSeen = new Map(), lastOk = null;

const time = (utc) => new Date(utc).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const liveLabel = (g) => (g.live?.label && !/\d{1,2}:\d{2}\s*[ap]m/i.test(g.live.label) ? g.live.label : "In progress");
const statusText = (g) => (g.status === "final" ? `Final${g.result.ot ? ` ${g.result.ot}` : ""}` : g.status === "live" ? "In progress" : g.status === "awaiting" ? "Score pending" : null);
const keyOf = (g) => g.key ?? `pre-${g.n}`;
const gameUrl = (g) => `/wjc/game/${keyOf(g)}/`;
const team = (c) => `${base?.teams?.[c]?.flag ?? ""} ${esc(base?.teams?.[c]?.name ?? c)}`;
const setHtml = (el, html) => { if (el && el.dataset.sig !== html) { el.dataset.sig = html; el.innerHTML = html; } };

let rank = null;
async function patchTables() {
  const box = document.querySelector("[data-standings]");
  if (!box) return;
  try {
    rank ??= (await import("/assets/wjcsim.js" + (new URL(import.meta.url).search || ""))).rankGroup;
    patchStandings(box, JSON.parse(box.dataset.groups), JSON.parse(box.dataset.seeds), games.filter((g) => !String(keyOf(g)).startsWith("pre-")), rank);
  } catch {}
}
function patch() {
  patchTables();
  for (const el of document.querySelectorAll("[data-pre-n]")) {
    const g = games.find((x) => keyOf(x) === el.dataset.preN);
    if (!g) continue;
    const foot = () => { let f = el.querySelector(".pg-foot"); if (!f) { f = document.createElement("span"); f.className = "pg-foot"; (el.querySelector(".gb-mid") ?? el).append(f); } return f; };
    if (el.dataset.status !== g.status) {
      el.dataset.status = g.status;
      const st = el.querySelector("[data-st]"), t = statusText(g);
      if (st && t) st.innerHTML = g.status === "live" ? `<span class="live-dot">${esc(liveLabel(g))}</span>` : esc(t);
      if (g.status === "final") el.querySelector(".pg-foot")?.remove();
      if ((g.status === "live" || g.status === "awaiting") && !g.detail) foot().textContent = "Waiting for the live feed; the score posts right after the final horn.";
    }
    const r = g.result ?? g.live;
    if (g.status === "live") { const st = el.querySelector("[data-st]"); if (st) st.innerHTML = `<span class="live-dot">${esc(liveLabel(g))}</span>`; }
    if (g.detail?.sog?.a != null && g.status !== "scheduled") foot().textContent = `Shots ${g.detail.sog.a}–${g.detail.sog.b}`;
    for (const side of ["a", "b"]) {
      const em = el.querySelector(`[data-s="${side}"]`), tm = em?.closest(".pg-team");
      if (!em) continue;
      em.textContent = r ? r[side] : "";
      const w = !!r && r[side] > r[side === "a" ? "b" : "a"];
      tm?.classList.toggle("won", w); em.classList.toggle("won", w);
      if (!tm) el.querySelector(`.gb-team:${side === "a" ? "first" : "last"}-child`)?.classList.toggle("won", w);
    }
  }
  // Game center: every section re-renders from the feed's detail for this game.
  for (const gc of document.querySelectorAll("[data-gc]")) {
    const g = games.find((x) => keyOf(x) === gc.dataset.gc), d = g?.detail;
    if (!g || !d || !g.fresh) continue; // only a live feed update re-draws a section (the build's copy has no penalties or box score)
    const goals = goalsHtml(d.goals), pens = penaltiesHtml(d.pens);
    setHtml(gc.querySelector("[data-goals]"), goals);
    gc.querySelector("[data-goals-empty]")?.toggleAttribute("hidden", !!d.goals?.length);
    setHtml(gc.querySelector("[data-pens]"), pens);
    gc.querySelector("[data-pens-empty]")?.toggleAttribute("hidden", !!d.pens?.length);
    setHtml(gc.querySelector("[data-periods]"), periodsHtml(d, g.a, g.b));
    const pp = (x) => (x ? `${x[0]}/${x[1]}` : null), row = (l, a, b) => (a == null || b == null ? "" : `<div><b>${a}</b><span>${l}</span><b>${b}</b></div>`);
    setHtml(gc.querySelector("[data-stats]"), row("Shots on goal", d.sog?.a, d.sog?.b) + row("Power plays", pp(d.ppo?.a), pp(d.ppo?.b)) + row("Penalty minutes", d.pim?.a, d.pim?.b));
    const box = gc.querySelector("[data-box]");
    if (box && d.players) {
      setHtml(box, teamBoxHtml(team(g.a), d.players[g.a]) + teamBoxHtml(team(g.b), d.players[g.b]));
      const n = gc.querySelector("[data-box-note]"); if (n) n.textContent = g.status === "final" ? "From Hockey Canada's game sheet" : "Live from Hockey Canada's game sheet";
    }
  }
  const live = games.some((g) => g.status === "live");
  for (const b of document.querySelectorAll("[data-pre-live]")) b.hidden = !live;
  for (const c of document.querySelectorAll("[data-pre-checked]")) c.textContent = checked ? `Last checked ${time(checked)}.` : "";
}

/** Small cards for the score strip (kind "ss") and the score bar (kind "lb"): games on now, starting within a day, or finished today. */
LC.wjcChips = (kind) => {
  if (!base) return "";
  const now = Date.now();
  const show = games.filter((g) => {
    const t = Date.parse(g.utc);
    return g.status === "live" || g.status === "awaiting" || (g.status === "scheduled" && t - now < 24 * 3600e3) || (g.status === "final" && (now - t < 6 * 3600e3 || new Date(t).toDateString() === new Date(now).toDateString()));
  }).sort((a, b) => Date.parse(a.utc) - Date.parse(b.utc));
  const flag = (c) => base.teams[c]?.flag ?? "";
  return show.map((g) => {
    const fin = g.status === "final", live = g.status === "live", r = g.result ?? g.live;
    const st = live ? `<span class="live-dot">${esc(liveLabel(g))}</span>` : fin ? `WJC · Final${r.ot ? ` ${r.ot}` : ""}` : g.status === "awaiting" ? "WJC · pending" : `WJC · ${time(g.utc)}`;
    const sc = (side) => ((fin || live) && r ? `<em>${r[side]}</em>` : "");
    if (kind === "lb") return `<a class="lb-game lb-wjc${live ? " is-live" : ""}" href="${gameUrl(g)}"><span class="lb-t">${flag(g.a)}<b>${esc(g.a)}</b>${sc("a")}</span><span class="lb-t">${flag(g.b)}<b>${esc(g.b)}</b>${sc("b")}</span><span class="lb-st">${st}</span></a>`;
    return `<a class="ss-game ss-wjc${live ? " is-live" : ""}" href="${gameUrl(g)}"><span class="ss-team">${flag(g.a)}<b>${esc(g.a)}</b>${sc("a")}</span><span class="ss-team">${flag(g.b)}<b>${esc(g.b)}</b>${sc("b")}</span><span class="ss-st">${st}</span></a>`;
  }).join("");
};

function refresh(hc = []) {
  const now = Date.now();
  const raw = base.games.map((g) => ({ ...g, result: g.result?.source === "manual" ? { a: g.result.a, b: g.result.b, ot: g.result.ot } : undefined }));
  const before = new Map(games.map((g) => [keyOf(g), g.status]));
  // Games the feed knows (the tournament) take its live state; the rest (finished exhibition games) keep what the build saved.
  const merged = hc.length ? merge(raw, [], now, hc) : [];
  games = base.games.map((g, i) => (merged[i]?.detail || merged[i]?.live ? { ...merged[i], fresh: true } : { ...g, status: statusOf(g, g.result, now) }));
  const kind = (g) => (String(keyOf(g)).startsWith("pre-") ? "World Juniors exhibition" : `World Juniors · ${g.kind ?? "group stage"}`);
  // A game that just finished while this page was open: say so.
  for (const g of games) if (g.status === "final" && before.get(keyOf(g)) && before.get(keyOf(g)) !== "final" && !announced.has(keyOf(g)) && LC.live?.toast) {
    announced.add(keyOf(g));
    LC.live.toast({ kind: "final", title: `Final${g.result.ot ? ` ${g.result.ot}` : ""}: ${g.a} ${g.result.a}, ${g.b} ${g.result.b}`, body: kind(g), href: gameUrl(g) });
  }
  for (const g of games) {
    const n = g.detail?.goals?.length ?? 0, was = goalSeen.get(keyOf(g));
    if (was != null && n > was && LC.live?.toast) { const x = g.detail.goals.at(-1); LC.live.toast({ kind: "goal", title: `GOAL ${x.team}: ${x.player}`, body: `${g.a} ${(g.result ?? g.live)?.a ?? ""}, ${g.b} ${(g.result ?? g.live)?.b ?? ""}${x.assists ? ` · A: ${x.assists}` : ""}`, href: gameUrl(g) }); }
    goalSeen.set(keyOf(g), n);
  }
  patch(); LC.live?.repaint?.();
  window.dispatchEvent(new CustomEvent("wjc-feed", { detail: { hc, games } }));
}

async function poll() {
  if (!base || Date.now() > END) return;
  let hc = [];
  try {
    // A new URL every 30 s gets past the CDN's cache; the job behind it republishes at the same pace.
    const r = await fetch(`${HC_LIVE}?t=${Math.floor(Date.now() / 30000)}`, { cache: "no-store" });
    if (r.ok) { hc = parseHC(await r.json()); if (hc.length) { checked = Date.now(); lastOk = checked; } }
  } catch {}
  refresh(hc);
}

function delay() {
  const now = Date.now();
  const near = games.some((g) => { const t = Date.parse(g.utc); return now > t - 30 * 60e3 && now < t + GAME_MS + 3600e3; });
  return near ? 20e3 : location.pathname.startsWith("/wjc") ? 60e3 : 5 * 60e3;
}

(async function start() {
  try {
    const r = await fetch(`/data/wjc-pre.json?t=${Math.floor(Date.now() / 60000)}`);
    if (!r.ok) return;
    base = await r.json(); games = base.games;
  } catch { return; }
  refresh([]);
  poll();
  (function loop() { setTimeout(() => { if (Date.now() > END) return; if (!document.hidden) poll(); loop(); }, delay()); })();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) poll(); });
})();
