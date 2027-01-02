// The plan packed for steering by it: what the iPhone app's Underway screen (and the watch) needs to guide the boat with no planner and no
// signal. The guidance itself is ios/Shared/Guide.swift, which reads this file's format.
//
// Besides the waypoints it carries, for places along the straight legs and times from before the start to hours after the end, the
// planner's own boat speed, heading and progress there, and the current, also to either side of the line. So a boat that runs late is
// timed through the tide she'll really meet.
import { pace } from "./sail.js?v=20270102055014";
import { ONE, trueKm } from "./geo.js?v=20270102055014";
import { gatesOn } from "./gates.js?v=20270102055014";
import { stationCurrent } from "./currents.js?v=20270102055014";
import { sunTimes } from "./sun.js?v=20270102055014";

export const FORMAT = "sail-router-underway", FORMAT_VERSION = 1;
export const OFFSETS = [-1.5, -0.5, 0, 0.5, 1.5];                    // nm to the right of the line, for the current
const KN = 0.514444, NM = 1.852, H = 3600e3, rad = Math.PI / 180;
const wrap = (a) => ((a % 360) + 360) % 360, r = (v, k) => (Number.isFinite(v) ? Math.round(v * k) : null);

// In the worker, which has the data. legs: [{kind, motor, a, b}] with x, y (scene km) and t. → stations along them, times, and the cells,
// station by station (every time of the first, then of the second…): whole numbers in tenths of a knot or degree
export function guideTable(env, boat, opts, legs, { before = 2, after = 6, most = 140, minMin = 15, columns = 40 } = {}) {
  const HS = []; for (let h = 0; h < 360; h += 7.5) HS.push(h);
  const bearing = (l) => { const [sx, sy] = env.scale ? env.scale((l.a.y + l.b.y) / 2) : ONE; return wrap(Math.atan2((l.b.x - l.a.x) / sx, (l.b.y - l.a.y) / sy) / rad); };
  const sail = legs.map((l, i) => ({ ...l, i, km: trueKm(env.scale, l.a.x, l.a.y, l.b.x, l.b.y) })).filter((l) => l.kind !== "hold" && l.km > 0.01), total = sail.reduce((a, l) => a + l.km, 0), step = Math.max(0.5 * NM, total / most);
  const t0 = legs[0].a.t - before * H, t1 = legs.at(-1).b.t + after * H, dt = Math.max(minMin * 60e3, Math.ceil((t1 - t0) / columns / 300e3) * 300e3), stations = [], times = [];
  for (let t = t0; t <= t1 + dt / 2; t += dt) times.push(t);
  for (const l of sail) { const n = Math.max(1, Math.ceil(l.km / step)); for (let k = 0; k <= n; k++) stations.push({ leg: l.i, d: (l.km * k) / n / NM, x: l.a.x + ((l.b.x - l.a.x) * k) / n, y: l.a.y + ((l.b.y - l.a.y) * k) / n, brg: bearing(l), motor: l.motor }); }
  const out = { along: [], stw: [], hdg: [], lee: [], eng: [], two: [], tacks: [], wu: [], wv: [], gust: [], cu: OFFSETS.map(() => []), cv: OFFSETS.map(() => []) };
  for (const s of stations) {
    const side = opts.beatRoom?.(s.x, s.y, s.brg), room = side ? side.l + side.r : Infinity, ex = Math.cos(s.brg * rad) * NM, ey = -Math.sin(s.brg * rad) * NM;
    for (const t of times) {
      const c = t <= env.tMax ? env.cond(s.x, s.y, t) : null, p = c && pace(boat, opts, c, s.brg, s.motor, HS, room), go = p?.go, two = !!go?.two && !p.eng;
      out.along.push(r(go?.along ?? (c ? 0 : NaN), 10)); out.stw.push(r(go?.m.bsp, 10)); out.hdg.push(r(go?.h, 10)); out.lee.push(r(go ? go.m.lee || 0 : NaN, 10)); out.eng.push(p?.eng ? 1 : 0); out.two.push(two ? 1 : 0);
      if (two) out.tacks.push(...go.tk.flatMap((q) => [r(q.h, 10), r(q.stw, 10), r(q.lee, 10)])); else out.tacks.push(null, null, null, null, null, null);
      out.wu.push(r(c?.u / KN, 10)); out.wv.push(r(c?.v / KN, 10)); out.gust.push(r(c?.g / KN, 10));
      OFFSETS.forEach((o, k) => { const x = s.x + ex * o, y = s.y + ey * o, q = c && opts.currents && (o === 0 || env.water(x, y)) ? (o === 0 ? { u: c.cu, v: c.cv } : env.current(x, y, t)) : null; out.cu[k].push(opts.currents ? r(q?.u / KN, 10) : 0); out.cv[k].push(opts.currents ? r(q?.v / KN, 10) : 0); });
    }
  }
  return { stations: stations.map(({ leg, d }) => ({ leg, d: +d.toFixed(3) })), t0: Math.round(t0 / 1000), dt: Math.round(dt / 1000), n: times.length, offsets: OFFSETS, ...out };
}

// The pressure the forecast expects where the boat should be, each hour from before the start to after the end, in tenths of a millibar: for the
// barometer aboard to be held against. where(t) → {x, y}; mb(x, y, t) → hPa or undefined. null: the forecast has none
export function glassAlong(where, mb, t0, t1, { before = 3, after = 6 } = {}) {
  const a = Math.floor(t0 / H - before) * H, v = []; for (let t = a; t <= t1 + after * H; t += H) { const p = where(Math.min(t1, Math.max(t0, t))); v.push(r(mb(p.x, p.y, t), 10)); }
  return v.filter((q) => q != null).length >= 3 ? { t0: Math.round(a / 1000), dt: 3600, v } : null;
}

// The places added to pass, with the leg each is on and when she should be there, so a route worked out anew under way still goes by those ahead.
// pts: the way sailed, in order, {lat, lon, t}
export function placesOn(vias, pts, legs) {
  let i = 0; return vias.map((p) => { let k = i, d = Infinity; for (let j = i; j < pts.length; j++) { const q = Math.hypot(pts[j].lat - p.lat, (pts[j].lon - p.lon) * Math.cos(p.lat * rad)); if (q < d) { d = q; k = j; } } i = k;
    const t = pts[k].t, n = legs.findIndex((l) => t <= l.b.t); return { name: p.name, lat: p.lat, lon: p.lon, t: Math.round(t / 1000), leg: n < 0 ? legs.length - 1 : n }; });
}

// The water and land round the legs, on a latitude/longitude grid: one bit a cell, 1 = land, from the south-west, row by row
export function landCut(water, toXY, pts, { margin = 3, cellKm = 0.2, mostCells = 1.2e6 } = {}) {
  const la = pts.map((p) => p.lat), lo = pts.map((p) => p.lon), mid = (Math.min(...la) + Math.max(...la)) / 2, kx = 60 * Math.cos(mid * rad);
  const lat0 = Math.min(...la) - margin / 60, lat1 = Math.max(...la) + margin / 60, lon0 = Math.min(...lo) - margin / kx, lon1 = Math.max(...lo) + margin / kx;
  let nm = cellKm / NM; const size = () => [Math.ceil((lon1 - lon0) * kx / nm), Math.ceil((lat1 - lat0) * 60 / nm)]; while (size()[0] * size()[1] > mostCells) nm *= 1.2;
  const [nx, ny] = size(), dlat = (lat1 - lat0) / ny, dlon = (lon1 - lon0) / nx, bits = new Uint8Array(Math.ceil((nx * ny) / 8));
  for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) { const p = toXY(lat0 + (j + 0.5) * dlat, lon0 + (i + 0.5) * dlon); if (!water(p.x, p.y)) bits[k >> 3] |= 1 << (k & 7); }
  let s = ""; for (let i = 0; i < bits.length; i += 8192) s += String.fromCharCode(...bits.subarray(i, i + 8192));
  return { lat0, lon0, dlat, dlon, nx, ny, bits: btoa(s) };
}

// The Summary's lines on the hardest stretch and on turning back, for a small screen: {title, text}, plain words
export function planNotes(lines) {
  const plain = (h) => h.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c)).trim(), up = (s) => s && s[0].toUpperCase() + s.slice(1);
  return lines.filter(Boolean).map((h) => { const m = h.match(/<b>(.*?)<\/b>/), title = m ? plain(m[1]) : "", text = plain(m ? h.slice(m.index + m[0].length) : h).replace(/^[,:.\s]+/, ""); return { title, text: up(text) }; });
}

// On the page: the whole file. table, land: the worker's; marks: the names, in the order of the legs' ends (the start first)
export function packPlan({ id, title, region, tz, magvar, legs, marks, table, land, shoal = null, about = null, setup = null, notes = [], glass = null, vias = [], stations, pts, limitKn, clearNm, motorKn, made = Date.now() }) {
  const s = (t) => Math.round(t / 1000), sun = [-1, 0, 1, 2, 3].map((d) => sunTimes(legs[0].a.t + d * 24 * H, marks[0].lat, marks[0].lon)).filter((d) => Number.isFinite(d.rise) && Number.isFinite(d.set)), gates = gatesOn(stations || [], pts, { limitKn, spanH: 12 });
  return { format: FORMAT, version: FORMAT_VERSION, id, made: s(made), title, region, tz, magvar, motorKn, clearNm, sun: sun.map((d) => [s(d.rise), s(d.set)]),
    marks: marks.map((m) => ({ tag: m.tag, name: m.name, lat: m.lat, lon: m.lon, t: s(m.t) })),
    legs: legs.map((l) => ({ kind: l.kind, ...(l.down ? { down: true } : {}), motor: !!l.motor, left: l.zone ? l.zone.most[0] / NM : 0, right: l.zone ? l.zone.most[1] / NM : 0 })), table, land, ...(shoal ? { shoal } : {}), ...(about ? { about } : {}), ...(setup ? { setup } : {}), ...(notes.length ? { notes } : {}), ...(glass ? { glass } : {}), ...(vias.length ? { vias } : {}),
    gates: gates.map((g) => ({ name: g.name, lat: g.lat, lon: g.lon, limit: limitKn, from: s(g.t - 12 * H), to: s(g.t + 12 * H), open: g.wins.map((w) => [s(w.t0), s(w.t1)]), events: g.ev.map((e) => [s(e.t), Math.round(e.v * 10)]), along: g.ev.map((e) => { const c = stationCurrent(g.station, e.t); return Math.round((c.u * g.way[0] + c.v * g.way[1]) * 19.43844); }) })) };
}
