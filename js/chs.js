// The Canadian Hydrographic Service's current predictions, for the passes round Vancouver Island: asked of its own service
// (https://api-iwls.dfo-mpo.gc.ca) by the page, for the person using it, and kept on their device only. Nothing of theirs is stored with
// the planner or passed on. The service allows 3 requests a second and 30 a minute, so they go one at a time and no faster than that.
import { BASE, openStore } from "./region.js?v=20270102055014";

const API = "https://api-iwls.dfo-mpo.gc.ca/api/v1/stations/", KIND = { SLACK: "slack", EXTREMA_FLOOD: "flood", EXTREMA_EBB: "ebb" };
const key = (region, id, what) => `${BASE}cache/${region}/chs/${id}-${what}.json`;
export const monthsOf = (a, b) => { const out = []; for (let d = new Date(Date.UTC(new Date(a).getUTCFullYear(), new Date(a).getUTCMonth(), 1)); d.getTime() <= b; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) out.push(d.toISOString().slice(0, 7)); return out; };
const nextMonth = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 1)).toISOString().slice(0, 7);

// Their list of slacks and maxima → [[ms, kn (flood +), type]]
export const events = (list) => list.filter((e) => KIND[e.qualifier] && Number.isFinite(e.value)).map((e) => { const k = KIND[e.qualifier]; return [Date.parse(e.eventDate), k === "flood" ? Math.abs(e.value) : k === "ebb" ? -Math.abs(e.value) : 0, k]; }).sort((p, q) => p[0] - q[0]);

const sent = [];
async function ask(path) {
  for (let k = 0; ; k++) {
    const now = Date.now(), min = sent.filter((t) => now - t < 61000), wait = Math.max(0, min.length >= 28 ? min[min.length - 28] + 61000 - now : 0, sent.length ? sent.at(-1) + 400 - now : 0);
    if (wait) await new Promise((r) => setTimeout(r, wait));
    sent.push(Date.now()); if (sent.length > 60) sent.shift();
    const c = new AbortController(), T = setTimeout(() => c.abort(), 20000);
    try {
      const r = await fetch(API + path, { signal: c.signal }); if (r.ok) return await r.json();
      if (r.status !== 429 || k) throw new Error(`the Canadian tide service answered ${r.status}`);
    } finally { clearTimeout(T); }
    await new Promise((r) => setTimeout(r, 15000));
  }
}
const kept = async (s, u) => { const r = await s.match(u); return r ? r.json() : null; };
const store = () => openStore().catch(() => null);

// Fetches what isn't here yet for the stations near the passage's places [{lat, lon}]. → the names of those it couldn't get
export async function fetchChs(region, list, places, a, b, say = () => {}) {
  const s = await store(); if (!s || !places.length) return [];
  const la = places.map((p) => p.lat), lo = places.map((p) => p.lon), D = 0.45, near = list.filter((q) => q.lat > Math.min(...la) - D && q.lat < Math.max(...la) + D && q.lon > Math.min(...lo) - D * 1.5 && q.lon < Math.max(...lo) + D * 1.5);
  const todo = []; for (const q of near) { if (!(await kept(s, key(region, q.id, "about")))) todo.push([q, "about"]); const M = []; for (const m of monthsOf(a, b)) if (!(await kept(s, key(region, q.id, m)))) M.push(m); if (M.length) todo.push([q, M]); }
  const lost = new Set(); let down = 0;
  for (const [i, [q, what]] of todo.entries()) {
    if (down >= 3) { lost.add(q.name); continue; }                      // (it isn't answering: no point waiting for each)
    say(`Asking the Canadian Hydrographic Service for its current predictions: ${i + 1} of ${todo.length}${todo.length > 28 ? " (it takes 30 a minute; once only for these waters this month)" : ""}…`);
    try {
      if (what === "about") { const r = await ask(`${q.id}/metadata`); await s.put(key(region, q.id, what), new Response(JSON.stringify({ flood: r.floodDirection, ebb: r.ebbDirection }))); }
      else {                                                         // (all its missing months in one request, kept by month)
        const ev = events(await ask(`${q.id}/data?time-series-code=wcp1-events&from=${what[0]}-01T00:00:00Z&to=${nextMonth(what.at(-1))}-01T00:00:00Z`));
        for (const m of what) { const E = ev.filter((e) => new Date(e[0]).toISOString().startsWith(m)); if (!E.length) throw new Error("no predictions for that month"); await s.put(key(region, q.id, m), new Response(JSON.stringify({ ev: E }))); }
      }
      down = 0;
    } catch { lost.add(q.name); down++; }
  }
  return [...lost];
}
// The stations whose predictions are here, as currents.js wants them; missing: those that aren't
export async function chsStations(region, list, a, b) {
  const s = await store(), out = [], missing = [];
  for (const q of list || []) {
    const about = s && (await kept(s, key(region, q.id, "about")).catch(() => null)), M = about ? await Promise.all(monthsOf(a, b).map((m) => kept(s, key(region, q.id, m)).catch(() => null))) : [null];
    const ev = M.every(Boolean) ? M.flatMap((d) => d.ev).map(([t, v, type]) => ({ t, v, type })) : [];
    if (ev.length >= 2 && Number.isFinite(about.flood) && Number.isFinite(about.ebb)) out.push({ ...q, id: `chs-${q.id}`, by: "CHS", flood: about.flood, ebb: about.ebb, ev }); else missing.push(q);
  }
  return { stations: out, missing };
}
