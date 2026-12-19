// World Juniors exhibition games, live in the browser. Loaded by live.js on every page until the games are over.
// 1) scores in the strip, 2) in-place updates of every game card on the page, 3) a "live" badge.
// Results come from icehockeyworldjuniors.com through /live/wjc-pre/ (a proxy on this site), repeated every minute while a game is on.
import { parseResults, parseHC, merge, statusOf, goalsHtml, GAME_MS } from "./wjcpre-core.js";

const LC = (window.LC ??= {});
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
// Hockey Canada's feed, republished every 30 s by .github/workflows/wjc-live.yml (their site blocks browsers and Vercel, and has no CORS).
const HC_LIVE = "https://raw.githubusercontent.com/Hudsonlatimer/linecombos/live-data/wjc-hc.json";
const END = Date.parse("2026-12-24T14:00:00Z");
let base = null, games = [], checked = null, announced = new Set(), goalSeen = new Map(), source = "";

const time = (utc) => new Date(utc).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const liveLabel = (g) => (g.live?.label && !/^\d/.test(g.live.label) ? g.live.label : "In progress");
const statusText = (g) => (g.status === "final" ? `Final${g.result.ot ? ` ${g.result.ot}` : ""}` : g.status === "live" ? "In progress" : g.status === "awaiting" ? "Score pending" : null);

function patch() {
  for (const el of document.querySelectorAll("[data-pre-n]")) {
    const g = games.find((x) => x.n === +el.dataset.preN);
    if (!g) continue;
    if (el.dataset.status !== g.status) {
      el.dataset.status = g.status;
      const st = el.querySelector("[data-st]"), t = statusText(g);
      if (st && t) st.innerHTML = g.status === "live" ? `<span class="live-dot">${esc(liveLabel(g))}</span>` : esc(t);
      if (g.status === "final") el.querySelector(".pg-foot")?.remove();
      if (g.status === "live" || g.status === "awaiting") {
        let f = el.querySelector(".pg-foot"); if (!f) { f = document.createElement("span"); f.className = "pg-foot"; (el.querySelector(".gb-mid") ?? el).append(f); }
        if (!g.detail) f.textContent = "No live feed right now: the score posts right after the final horn.";
      }
    }
    const r = g.result ?? g.live;
    if (g.status === "live") { const st = el.querySelector("[data-st]"); if (st) st.innerHTML = `<span class="live-dot">${esc(liveLabel(g))}</span>`; }
    if (g.detail?.sog?.a != null && g.status !== "scheduled") {
      let f = el.querySelector(".pg-foot"); if (!f) { f = document.createElement("span"); f.className = "pg-foot"; (el.querySelector(".gb-mid") ?? el).append(f); }
      f.textContent = `Shots ${g.detail.sog.a}–${g.detail.sog.b}`;
    }
    for (const side of ["a", "b"]) {
      const em = el.querySelector(`[data-s="${side}"]`), team = em?.closest(".pg-team");
      if (!em) continue;
      em.textContent = r ? r[side] : "";
      const w = !!r && r[side] > r[side === "a" ? "b" : "a"];
      team?.classList.toggle("won", w); em.classList.toggle("won", w);
      if (!team) el.querySelector(`.gb-team:${side === "a" ? "first" : "last"}-child`)?.classList.toggle("won", w);
    }
  }
  for (const box of document.querySelectorAll("[data-goals]")) {
    const g = games.find((x) => x.n === +box.dataset.goals), h = goalsHtml(g?.detail?.goals);
    if (g && box.dataset.sig !== h) { box.dataset.sig = h; box.innerHTML = h; }
  }
  const live = games.some((g) => g.status === "live");
  for (const b of document.querySelectorAll("[data-pre-live]")) b.hidden = !live;
  for (const c of document.querySelectorAll("[data-pre-checked]")) c.textContent = checked ? `Last checked ${time(checked)}.` : "";
}

/** Small cards for the score strip (kind "ss") and the score bar (kind "lb"): games on now, starting within a day, or finished within 18 hours. */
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
    if (kind === "lb") return `<a class="lb-game lb-wjc${live ? " is-live" : ""}" href="/wjc/game/pre-${g.n}/"><span class="lb-t">${flag(g.a)}<b>${esc(g.a)}</b>${sc("a")}</span><span class="lb-t">${flag(g.b)}<b>${esc(g.b)}</b>${sc("b")}</span><span class="lb-st">${st}</span></a>`;
    return `<a class="ss-game ss-wjc${live ? " is-live" : ""}" href="/wjc/game/pre-${g.n}/"><span class="ss-team">${flag(g.a)}<b>${esc(g.a)}</b>${sc("a")}</span><span class="ss-team">${flag(g.b)}<b>${esc(g.b)}</b>${sc("b")}</span><span class="ss-st">${st}</span></a>`;
  }).join("");
};

function refresh(rows, hc = []) {
  const now = Date.now();
  const raw = base.games.map((g) => ({ ...g, result: g.result?.source === "manual" ? { a: g.result.a, b: g.result.b, ot: g.result.ot } : undefined }));
  const before = new Map(games.map((g) => [g.n, g.status]));
  games = rows || hc.length ? merge(raw, rows ?? [], now, hc) : base.games.map((g) => ({ ...g, status: statusOf(g, g.result, now) }));
  // A game that just finished while this page was open: say so.
  for (const g of games) if (g.status === "final" && before.get(g.n) && before.get(g.n) !== "final" && !announced.has(g.n) && LC.live?.toast) {
    announced.add(g.n);
    LC.live.toast({ kind: "final", title: `Final${g.result.ot ? ` ${g.result.ot}` : ""}: ${g.a} ${g.result.a}, ${g.b} ${g.result.b}`, body: "World Juniors exhibition", href: `/wjc/game/pre-${g.n}/` });
  }
  for (const g of games) {
    const n = g.detail?.goals?.length ?? 0, was = goalSeen.get(g.n);
    if (was != null && n > was && LC.live?.toast) { const x = g.detail.goals.at(-1); LC.live.toast({ kind: "goal", title: `GOAL ${x.team}: ${x.player}`, body: `${g.a} ${(g.result ?? g.live)?.a ?? ""}, ${g.b} ${(g.result ?? g.live)?.b ?? ""}${x.assists ? ` · A: ${x.assists}` : ""}`, href: `/wjc/game/pre-${g.n}/` }); }
    goalSeen.set(g.n, n);
  }
  patch(); LC.live?.repaint?.();
}

async function poll() {
  if (!base || Date.now() > END) return;
  let rows = null, hc = [];
  try {
    const r = await fetch(`${HC_LIVE}?t=${Math.floor(Date.now() / 60000)}`, { cache: "no-store" });
    if (r.ok) { hc = parseHC(await r.json()); if (hc.length) { checked = Date.now(); source = "hc"; } }
  } catch {}
  if (!hc.length) {
    try {
      const r = await fetch(`/live/wjc-pre/?t=${Math.floor(Date.now() / 10000)}`, { cache: "no-store" });
      if (r.ok) { rows = parseResults(await r.text()); checked = Date.now(); source = "table"; }
    } catch {}
  }
  refresh(rows, hc);
}

function delay() {
  const now = Date.now();
  const near = games.some((g) => { const t = Date.parse(g.utc); return now > t - 30 * 60e3 && now < t + GAME_MS + 3600e3; });
  return near ? 20e3 : location.pathname.startsWith("/wjc/pre") ? 60e3 : 5 * 60e3;
}

(async function start() {
  try {
    const r = await fetch(`/data/wjc-pre.json?t=${Math.floor(Date.now() / 60000)}`);
    if (!r.ok) return;
    base = await r.json(); games = base.games;
  } catch { return; }
  refresh(null);
  poll();
  (function loop() { setTimeout(() => { if (Date.now() > END) return; if (!document.hidden) poll(); loop(); }, delay()); })();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) poll(); });
})();
