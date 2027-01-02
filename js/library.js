// Routes and waypoints kept to use again, by region. On this device; the whole library goes out and comes in as GPX, which other
// navigation apps read and write too.
import { plain } from "./names.js?v=20270102055014";

export const MOST = { routes: 300, marks: 1000, pts: 200 };
const clean = (s, n = 40) => String(s ?? "").replace(/[\u0000-\u001f<>&"`]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const ok = (p) => p && p.lat != null && p.lon != null && p.lat !== "" && p.lon !== "" && Math.abs(+p.lat) <= 85 && Math.abs(+p.lon) <= 180;
export const readPts = (list) => (Array.isArray(list) ? list : []).filter(ok).slice(0, MOST.pts).map((p) => ({ lat: +(+p.lat).toFixed(6), lon: +(+p.lon).toFixed(6), name: clean(p.name) }));
const memo = (x) => String(x ?? "").replace(/[\u0000-\u0009\u000b-\u001f<>]/g, " ").slice(0, 2000), yours = (x) => ({ ...(x?.notes ? { notes: memo(x.notes) } : {}), ...(x?.star ? { star: true } : {}) });      // (notes and star: only where there are some)
export function readLibrary(d) {
  const id = (x, i) => String(x?.id || `i${i}`).replace(/[^\w-]/g, "").slice(0, 24) || `i${i}`;
  return { routes: (Array.isArray(d?.routes) ? d.routes : []).map((r, i) => ({ id: id(r, i), name: clean(r?.name, 60) || "Route", pts: readPts(r?.pts), knots: +r?.knots > 0 && +r.knots <= 40 ? +r.knots : null, saved: +r?.saved || 0, ...yours(r) })).filter((r) => r.pts.length > 1).slice(0, MOST.routes),
    marks: (Array.isArray(d?.marks) ? d.marks : []).filter(ok).map((m, i) => ({ id: id(m, i), name: clean(m.name) || "Waypoint", lat: +m.lat, lon: +m.lon, ...(+m.saved > 0 ? { saved: +m.saved } : {}), ...yours(m) })).slice(0, MOST.marks) };
}
const same = (a, b) => Math.abs(a.lat - b.lat) < 2e-5 && Math.abs(a.lon - b.lon) < 2e-5;
// Adds what isn't there yet; a route of the same name but another line gets a number. → how many of each were new
export function merge(lib, more, newId) {
  let routes = 0, marks = 0;
  for (const r of more.routes) { if (lib.routes.some((q) => q.pts.length === r.pts.length && q.pts.every((p, i) => same(p, r.pts[i])))) continue; let n = r.name, k = 2; while (lib.routes.some((q) => q.name === n)) n = `${r.name} (${k++})`; if (lib.routes.length < MOST.routes) { lib.routes.push({ ...r, name: n, id: newId() }); routes++; } }
  for (const m of more.marks) if (!lib.marks.some((q) => same(q, m)) && lib.marks.length < MOST.marks) { lib.marks.push({ ...m, id: newId() }); marks++; }
  return { routes, marks };
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"), at = (p) => `lat="${(+p.lat).toFixed(6)}" lon="${(+p.lon).toFixed(6)}"`;
export function libraryGpx({ routes, marks }, made = Date.now()) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Sail Router Explorer" xmlns="http://www.topografix.com/GPX/1/1">
 <metadata><name>Routes and waypoints</name><desc>Not for navigation.</desc><time>${new Date(made).toISOString()}</time></metadata>
${[...marks.map((m) => ` <wpt ${at(m)}><name>${esc(plain(m.name))}</name></wpt>`), ...routes.map((r) => ` <rte><name>${esc(plain(r.name))}</name>\n${r.pts.map((p) => `  <rtept ${at(p)}><name>${esc(plain(p.name))}</name></rtept>`).join("\n")}\n </rte>`)].join("\n")}
</gpx>`;
}
// Routes and waypoints from a GPX file of any make. A track isn't a route: it's left out, and counted. → {routes, marks, tracks}
export function readGpx(text) {
  const t = String(text).replace(/<!--[\s\S]*?-->/g, ""); if (!/<(\w+:)?gpx[\s>]/i.test(t)) throw new Error("it isn't a GPX file");
  const un = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&#x([\da-f]+);/gi, (_, h) => String.fromCodePoint(Math.min(0x10ffff, parseInt(h, 16)))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Math.min(0x10ffff, +d))).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  const all = (s, tag) => [...s.matchAll(new RegExp(`<(?:\\w+:)?${tag}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${tag}>)`, "gi"))].map((m) => ({ at: m[1], in: m[2] || "" }));
  // (a coordinate is read whole or not at all: "47,6867" is 47.6867, and what can't be read is never guessed)
  const name = (s) => un(s.match(/<(?:\w+:)?name>([\s\S]*?)<\/(?:\w+:)?name>/i)?.[1] || ""), num = (s, k) => { const v = (s.match(new RegExp(`\\b${k}\\s*=\\s*(["'])(.*?)\\1`, "i"))?.[2] ?? "").trim().replace(/^([+-]?\d+),(\d+)$/, "$1.$2"); return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(v) ? +v : null; }, pt = (q) => ({ lat: num(q.at, "lat"), lon: num(q.at, "lon"), name: name(q.in) });
  const routes = all(t, "rte").map((r) => ({ name: name(r.in.replace(/<(?:\w+:)?rtept[\s\S]*$/i, "")), pts: all(r.in, "rtept").map(pt) }));
  // A route with a point missing is another route, maybe over what that point went round: it's left out, and said
  const skipped = [], whole = routes.filter((r) => { const n = r.pts.length, bad = r.pts.findIndex((p) => !ok(p)), why = bad >= 0 ? `point ${bad + 1} of ${n} has no position that can be read` : n > MOST.pts ? `it has ${n} points, and a route here holds ${MOST.pts}` : ""; if (why) skipped.push({ name: clean(r.name, 60) || "Route", why }); return !why; }), marks = all(t, "wpt").map(pt);
  return { ...readLibrary({ routes: whole, marks }), tracks: all(t, "trk").length, skipped, badMarks: marks.filter((m) => !ok(m)).length };
}
