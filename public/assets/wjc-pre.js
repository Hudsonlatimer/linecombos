// World Juniors exhibition games, live in the browser. Loaded by live.js on every page until the games are over.
// 1) scores in the strip, 2) in-place updates of every game card on the page, 3) a "live" badge.
// Results come from icehockeyworldjuniors.com through /live/wjc-pre/ (a proxy on this site), repeated every minute while a game is on.
import { parseResults, merge, statusOf, GAME_MS } from "./wjcpre-core.js";

const LC = (window.LC ??= {});
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const END = Date.parse("2026-12-24T14:00:00Z");
let base = null, games = [], checked = null, announced = new Set();

const time = (utc) => new Date(utc).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const statusText = (g) => (g.status === "final" ? `Final${g.result.ot ? ` ${g.result.ot}` : ""}` : g.status === "live" ? "In progress" : g.status === "awaiting" ? "Score pending" : null);

function patch() {
  for (const el of document.querySelectorAll("[data-pre-n]")) {
    const g = games.find((x) => x.n === +el.dataset.preN);
    if (!g) continue;
    if (el.dataset.status !== g.status) {
      el.dataset.status = g.status;
      const st = el.querySelector("[data-st]"), t = statusText(g);
      if (st && t) st.innerHTML = g.status === "live" ? `<span class="live-dot">${t}</span>` : esc(t);
      if (g.status === "final") el.querySelector(".pg-foot")?.remove();
      if (g.status === "live" || g.status === "awaiting") {
        let f = el.querySelector(".pg-foot"); if (!f) { f = document.createElement("span"); f.className = "pg-foot"; el.append(f); }
        f.textContent = "No live feed for exhibitions: the score posts right after the final horn.";
      }
    }
    const r = g.result;
    for (const side of ["a", "b"]) {
      const em = el.querySelector(`[data-s="${side}"]`), team = em?.closest(".pg-team");
      if (!em) continue;
      em.textContent = r ? r[side] : "";
      team?.classList.toggle("won", !!r && r[side] > r[side === "a" ? "b" : "a"]);
    }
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
    return g.status === "live" || g.status === "awaiting" || (g.status === "scheduled" && t - now < 24 * 3600e3) || (g.status === "final" && now - t < 18 * 3600e3);
  }).sort((a, b) => Date.parse(a.utc) - Date.parse(b.utc));
  const flag = (c) => base.teams[c]?.flag ?? "";
  return show.map((g) => {
    const fin = g.status === "final", live = g.status === "live", r = g.result;
    const st = live ? `<span class="live-dot">Exhibition</span>` : fin ? `Exhibition · Final${r.ot ? ` ${r.ot}` : ""}` : g.status === "awaiting" ? "Exhibition · pending" : `Exhibition · ${time(g.utc)}`;
    const sc = (side) => (fin ? `<em>${r[side]}</em>` : "");
    if (kind === "lb") return `<a class="lb-game lb-wjc${live ? " is-live" : ""}" href="/wjc/pre/#g${g.n}"><span class="lb-t">${flag(g.a)}<b>${esc(g.a)}</b>${sc("a")}</span><span class="lb-t">${flag(g.b)}<b>${esc(g.b)}</b>${sc("b")}</span><span class="lb-st">${st}</span></a>`;
    return `<a class="ss-game ss-wjc${live ? " is-live" : ""}" href="/wjc/pre/#g${g.n}"><span class="ss-team">${flag(g.a)}<b>${esc(g.a)}</b>${sc("a")}</span><span class="ss-team">${flag(g.b)}<b>${esc(g.b)}</b>${sc("b")}</span><span class="ss-st">${st}</span></a>`;
  }).join("");
};

function refresh(rows) {
  const now = Date.now();
  const raw = base.games.map((g) => ({ ...g, result: g.result?.source === "manual" ? { a: g.result.a, b: g.result.b, ot: g.result.ot } : undefined }));
  const before = new Map(games.map((g) => [g.n, g.status]));
  games = rows ? merge(raw, rows, now) : base.games.map((g) => ({ ...g, status: statusOf(g, g.result, now) }));
  // A game that just finished while this page was open: say so.
  for (const g of games) if (g.status === "final" && before.get(g.n) && before.get(g.n) !== "final" && !announced.has(g.n) && LC.live?.toast) {
    announced.add(g.n);
    LC.live.toast({ kind: "final", title: `Final${g.result.ot ? ` ${g.result.ot}` : ""}: ${g.a} ${g.result.a}, ${g.b} ${g.result.b}`, body: "World Juniors exhibition", href: `/wjc/pre/#g${g.n}` });
  }
  patch(); LC.live?.repaint?.();
}

async function poll() {
  if (!base || Date.now() > END) return;
  let rows = null;
  try {
    const r = await fetch(`/live/wjc-pre/?t=${Math.floor(Date.now() / 10000)}`, { cache: "no-store" });
    if (r.ok) { rows = parseResults(await r.text()); checked = Date.now(); }
  } catch {}
  refresh(rows);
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
