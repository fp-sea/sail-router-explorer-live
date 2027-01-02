// NOAA's US Coast Pilot along a route: the paragraphs on the places and waters she passes, in NOAA's words. Cut into places by tools/build_pilot.py;
// matched by position alone. The marks (Danger, Current…) come from fixed words in the text: they sort the list, and nothing is summed up or reworded.
import { along } from "./notices.js?v=20270102055014";
export const PAGE = "https://nauticalcharts.noaa.gov/publications/coast-pilot/index.html";
export const pdf = (ch) => `https://nauticalcharts.noaa.gov/publications/coast-pilot/files/cp10/CPB10_C${String(ch).padStart(2, "0")}_WEB.pdf`;
// How near a place has to be (nm): a town's or a light's text matters close by, a bay's or an island's from farther
const REACH = { Bay: 1.5, Channel: 1.5, Gut: 1.5, Island: 1.5, Harbor: 1, Cape: 1.5, Cliff: 1.5, Bar: 1.5, Charted: 1.5, Position: 1.5 }, END = 1.2;
export const MARKS = [["Danger", /\bdanger|hazard|\bcaution\b|\bshoals?\b|\breefs?\b|\bledges?\b|\bfoul\b|\brocks?\b(?! (?:and|to) Point)|\bwrecks?\b|breakers|overfalls|not recommended|should (?:not|be avoided)/i],
  ["Current", /\bcurrents?\b|tide rips?|\bedd(?:y|ies)\b|\bebb\b/i], ["Wind and sea", /\bwinds?\b|\bgusts?\b|\bseas\b|\bswells?\b|\bfog\b|\bsurf\b/i], ["Anchorage", /\banchorages?\b|\banchor\b/i],
  ["Rules", /\brestricted\b|\bprohibited\b|speed limit|safety zone|security zone|regulated navigation/i], ["Harbor", /\bmarinas?\b|\bberths?\b|\bmoorage\b|\bfuel\b|\bgasoline\b|boat ramp/i]];
export const marks = (text) => MARKS.filter(([, re]) => re.test(text)).map(([k]) => k);
const miles = (a, b) => 60 * Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((b.lat * Math.PI) / 180));
// The file's pieces put together by place: [{id, name, area or at: [[lat, lon]] (each position given for it) with lat, lon the first, reach (nm), parts: [{sub, ch, paras: [[number, text]]}], marks}]. A name can be two places (two Port Madisons): over 3 nm apart they stay two
export function places(list) {
  const out = [];
  for (const p of list) {
    let o = out.find((x) => x.name === p.name && !!x.area === !!p.area && (p.area || miles(x, p) < 3));
    if (!o) out.push((o = { id: `cp${out.length}`, name: p.name, ...(p.area ? { area: p.area } : { lat: p.lat, lon: p.lon, at: [], reach: 0 }), parts: [] })); if (!p.area) { o.reach = Math.max(o.reach, REACH[p.kind] ?? 1); if (!o.at.some(([a, b]) => a === p.lat && b === p.lon)) o.at.push([p.lat, p.lon]); }
    o.parts.push({ sub: p.sub || "", ch: p.ch, paras: p.paras });
  }
  const first = (x) => { const k = [/current/i, /weather|wind|fog/i, /danger|caution|warning/i].findIndex((re) => re.test(x.sub)); return k < 0 ? 3 : k; };      // (wide waters: what matters under way before the geography)
  for (const o of out) if (o.area) o.parts.sort((a, b) => first(a) - first(b));
  for (const o of out) o.marks = marks(o.parts.map((x) => `${x.sub}. ${x.paras.map((q) => q[1]).join(" ")}`).join(" ")); return out;
}
// P: places(); line: [{lat, lon, t}] → [{p, nm, t, lat, lon, water (she sails on it), end ("start" or "finish": by that harbor)}], as she meets them
export function pilotAlong(P, line) {
  if (!line.length) return [];
  const from = line[0], to = line.at(-1);
  return along(P.map((p) => ({ p, near: 0, parts: p.area ? [["a", p.area]] : [...p.at.map((c) => ["p", [c]])] })), line, 1.5).filter((q) => q.nm <= (q.n.p.area ? 0 : q.n.p.reach) + 1e-9).map((q) => {
    const p = q.n.p, off = (o) => (p.area ? 9 : Math.min(...p.at.map(([lat, lon]) => miles({ lat, lon }, o)))), a = off(from), b = off(to); return { p, nm: q.nm, t: q.t, lat: q.lat, lon: q.lon, water: !!p.area, end: Math.min(a, b) > END ? "" : a <= b ? "start" : "finish" };
  });
}
