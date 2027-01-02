// Bridges and overhead wires a route passes under: their charted clearance, the tide when she gets there, and what that leaves over the mast.
// The clearances are NOAA's (tools/build_paper_chart.py → bridges.json), in meters above mean high water, the level bridge heights are charted from; so there's more room
// at any lower tide, and less on the highest ones. The tide is NOAA's prediction for the nearest station: weather can add or take a foot or two.
export const MARGIN = 0.9;                        // m to spare that's worth a warning (3 ft: masts have aerials, and tides aren't exact)
// How far the year's highest tides stand over mean high water (m): 0.7–0.84 at Port Townsend, Seattle and Tacoma, 0.37–0.43 in Hawaiʻi (NOAA's highest astronomical tide).
// Used when the tide at the hour isn't known, so that the room is never made out to be more than it could be.
export const highest = (mhw) => (mhw == null ? null : mhw + (mhw > 1.5 ? 0.85 : 0.45));
const LOWEST = 1.2;                               // the lowest tides, under the chart's datum (m)
const FT = 3.28084, KM = 111.12;
export const floorFt = (m) => Math.floor(m * FT + 1e-6);

// The ways through a floating bridge: its raised spans and the part that opens, each with its middle. The rest of it lies on the water: nothing passes.
const mid = (o) => ({ lat: (o.box[0] + o.box[2]) / 2, lon: (o.box[1] + o.box[3]) / 2 }), apart = (a, b) => Math.hypot((a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180), a.lat - b.lat) * KM;
const ways = (list, p, km) => list.filter((o) => o.kind === "bridge" && !o.float && (o.opens || o.clr != null)).map((o) => ({ o, ...mid(o), km: apart(p, mid(o)) })).filter((w) => w.km < km).sort((a, b) => a.km - b.km);
// The squares of the routing grid a floating bridge closes (true), but for its ways through; the part that opens is left shut if the mast fits under a raised span.
// near: the squares within 1.5 km of a way through, to be followed closely. null if there are no floating bridges
// low: also bridges and wires too low for the mast at any tide (stations: for their mean high water), with the spans of unknown height beside them
export function floatWalls(list, land, proj, mast = 0, stations = {}, low = true) {
  const F = list.filter((o) => o.float), never = (o) => mast > 0 && !o.opens && o.clr != null && o.clr + (stations[o.tide]?.mhw ?? 0) + (o.tide ? LOWEST : 0) < mast;
  const L0 = low ? list.filter((o) => !o.float && never(o)) : [], beside = L0.length ? list.filter((o) => !o.float && !o.opens && o.clr == null && L0.some((q) => q.kind === o.kind && q.lines.some((P) => P.some((p) => apart({ lat: p[0], lon: p[1] }, mid(o)) < 0.3)))) : [];
  if (!F.length && !L0.length) return null; const { nx, ny, x0, y0, dxy } = land, shut = new Set(), open = new Set(), near = new Set(), seen = new Set();
  const each = (P, r, f) => { const xs = P.map((p) => p.x), ys = P.map((p) => p.y); for (let j = Math.max(0, Math.floor((Math.min(...ys) - r - y0) / dxy)); j <= Math.min(ny - 1, Math.ceil((Math.max(...ys) + r - y0) / dxy)); j++) for (let i = Math.max(0, Math.floor((Math.min(...xs) - r - x0) / dxy)); i <= Math.min(nx - 1, Math.ceil((Math.max(...xs) + r - x0) / dxy)); i++) {
    const x = x0 + i * dxy, y = y0 + j * dxy; let d = Infinity; for (let k = 1; k < Math.max(2, P.length); k++) { const a = P[k - 1], b = P[k] || a, dx = b.x - a.x, dy = b.y - a.y, s = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1))); d = Math.min(d, Math.hypot(x - a.x - s * dx, y - a.y - s * dy)); } if (d <= r) f(j * nx + i); } };
  for (const o of F) {
    for (const L of o.lines) each(L.map(([la, lo]) => proj.toXY(la, lo)), dxy * 0.71, (k) => shut.add(k));
    const W = ways(list, mid(o), 3), fits = mast > 0 && W.some((w) => !w.o.opens && w.o.clr >= mast + MARGIN);
    for (const w of W) { if (seen.has(w.o) || (w.o.opens && fits) || (!w.o.opens && mast > 0 && w.o.clr + 2.5 < mast)) continue; seen.add(w.o); const c = [proj.toXY(w.lat, w.lon)]; each(c, dxy * 0.75, (k) => open.add(k)); each(c, 1.5, (k) => near.add(k)); }
  }
  for (const k of open) shut.delete(k); for (const o of [...L0, ...beside]) for (const L of o.lines) each(L.map(([la, lo]) => proj.toXY(la, lo)), dxy * 0.71, (k) => shut.add(k));
  return { shut, near, low: L0.length > 0 };
}

// A span's own line, carried on 0.15 km past both ends: the route is drawn on a 200 m grid, and can slip past the end of a short bridge that it really goes under
const REACH = 0.15;
function axis(o) {
  if (o.axis) return o.axis; const P = o.lines.flat(), k = Math.cos((P[0][0] * Math.PI) / 180), far = (p) => P.reduce((a, q) => (Math.hypot((q[1] - p[1]) * k, q[0] - p[0]) > Math.hypot((a[1] - p[1]) * k, a[0] - p[0]) ? q : a), p), a = far(P[0]), b = far(a), len = Math.hypot((b[1] - a[1]) * k, b[0] - a[0]) * KM || 1e-9, f = REACH / len;
  return (o.axis = len < 0.005 ? [a, b] : [[a[0] - (b[0] - a[0]) * f, a[1] - (b[1] - a[1]) * f], [b[0] + (b[0] - a[0]) * f, b[1] + (b[1] - a[1]) * f]]);
}
// Where a line crosses them, in order. line: [{lat, lon, t}]; those within 0.2 km of each other are one place. clr: meters, shut if it opens; null if none is charted
export function crossings(list, line) {
  const hits = []; let run = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], k = Math.cos((a.lat * Math.PI) / 180), dx = (b.lon - a.lon) * k * KM, dy = (b.lat - a.lat) * KM, len = Math.hypot(dx, dy), lo = [Math.min(a.lat, b.lat), Math.min(a.lon, b.lon)], hi = [Math.max(a.lat, b.lat), Math.max(a.lon, b.lon)];
    for (const o of list) {
      if (o.box[0] - 0.0015 > hi[0] || o.box[2] + 0.0015 < lo[0] || o.box[1] - 0.0025 > hi[1] || o.box[3] + 0.0025 < lo[1]) continue; let first = Infinity, past = false;
      for (const P of o.float ? o.lines : [...o.lines, axis(o)]) { if (P === o.axis && first <= 1) break; past = P === o.axis; for (let j = 1; j < P.length; j++) {
        const px = (P[j - 1][1] - a.lon) * k * KM, py = (P[j - 1][0] - a.lat) * KM, ex = (P[j][1] - P[j - 1][1]) * k * KM, ey = (P[j][0] - P[j - 1][0]) * KM, det = dx * ey - dy * ex; if (Math.abs(det) < 1e-12) continue;
        const s = (px * ey - py * ex) / det, u = (px * dy - py * dx) / det; if (s >= 0 && s <= 1 && u >= 0 && u <= 1) first = Math.min(first, s);
      } }
      if (first <= 1) hits.push({ o, past, km: run + first * len, lat: a.lat + (b.lat - a.lat) * first, lon: a.lon + (b.lon - a.lon) * first, t: a.t + (b.t - a.t) * first });
    }
    run += len;
  }
  hits.sort((p, q) => p.km - q.km); const G = []; for (const h of hits) { const g = G.at(-1); if (g && h.km - g.at(-1).km < 0.2 && h.o.kind === g[0].o.kind) g.push(h); else G.push([h]); }
  return G.map((all) => {
    const sure = all.filter((h) => !h.past), g = sure.some((h) => h.o.clr != null || h.o.opens || h.o.float) ? sure : all;          // (what it really crosses counts before what it only just misses)
    const known = g.filter((h) => h.o.clr != null).sort((p, q) => p.o.clr - q.o.clr), h = known[0] || g[0], o = h.o, k = Math.cos((h.lat * Math.PI) / 180);
    // (a lower span close by, in case the way through isn't quite where the line is)
    const beside = list.filter((q) => q.kind === o.kind && q.clr != null && (o.clr == null || q.clr < o.clr - 0.3) && !g.some((x) => x.o === q) && q.lines.some((P) => P.some((p) => Math.hypot((p[1] - h.lon) * k, p[0] - h.lat) * KM < 0.25))).sort((p, q) => p.clr - q.clr)[0];
    // (on the floating part: a way through close by is the one meant, the grid being coarse; otherwise it can't be done)
    if (g.some((x) => x.o.float) && !known.length && !g.some((x) => x.o.opens)) {
      const W = ways(list, h, 3), w = W[0]?.km < 0.35 ? W[0] : null, name = g.map((x) => x.o.name).find(Boolean) || W.map((x) => x.o.name).find(Boolean) || "", base = { kind: "bridge", name, lat: h.lat, lon: h.lon, t: h.t, beside: null, tide: o.tide ?? null };
      return w ? { ...base, clr: w.o.clr ?? null, opens: !!w.o.opens, open: w.o.open ?? null, via: { lat: w.lat, lon: w.lon } } : { ...base, clr: null, opens: false, open: null, float: true, ways: W.map((x) => ({ lat: x.lat, lon: x.lon, clr: x.o.clr ?? null, opens: !!x.o.opens })).filter((x, i, A) => A.findIndex((y) => apart(x, y) < 0.15) === i) };
    }
    return { kind: o.kind, name: g.map((x) => x.o.name).find(Boolean) || "", lat: h.lat, lon: h.lon, t: h.t, clr: o.clr ?? null, opens: g.some((x) => x.o.opens), open: o.open ?? null, beside: beside ? beside.clr : null, tide: o.tide ?? null };
  });
}

// NOAA's high and low waters → the level at a time, meters above MLLW: a cosine from each to the next. null outside them
// (against NOAA's own six-minute predictions for Seattle, Port Townsend and Bowman Bay over 6 days: within 0.23 m, 0.07 m rms; MARGIN is far wider)
export function levelAt(hilo, t) {
  for (let i = 1; i < hilo.length; i++) { const a = hilo[i - 1], b = hilo[i]; if (t >= a.t && t <= b.t && b.t - a.t < 16 * 3600e3) return (a.v + b.v) / 2 + ((a.v - b.v) / 2) * Math.cos((Math.PI * (t - a.t)) / (b.t - a.t)); }
  return null;
}
// (the highest within half an hour either side: a passage is seldom on time to the minute)
export const highNear = (hilo, t) => { const L = [-30, -15, 0, 15, 30].map((m) => levelAt(hilo, t + m * 60e3)); return L.includes(null) ? null : Math.max(...L); };
export const readHilo = (d) => { if (!Array.isArray(d?.predictions)) throw new Error("no tides came back"); return d.predictions.map((p) => ({ t: Date.parse(`${p.t.replace(" ", "T")}Z`), v: +p.v })).filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v)); };
export async function fetchHilo(id, t0, t1) {
  const day = (t) => new Date(t).toISOString().slice(0, 10).replace(/-/g, ""), u = `https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=predictions&application=web_services&begin_date=${day(t0 - 864e5)}&end_date=${day(t1 + 864e5)}&datum=MLLW&station=${id}&time_zone=gmt&units=metric&interval=hilo&format=json`;
  for (let k = 0; ; k++) { try { if (k) await new Promise((r) => setTimeout(r, 1500)); const r = await fetch(u, { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error(String(r.status)); return readHilo(await r.json()); } catch (e) { if (k) throw e; } }
}

// What's left over the mast (m). mast: meters, 0 if it isn't given. level: meters above MLLW when she's there, or null to count from mean high water
// → {room, clear, state}: state "wall" (a floating bridge), "bad" (she doesn't fit), "opens" (only with the bridge open), "tight", "ok", "unknown" (no clearance charted) or "unasked" (no mast height)
export function under(c, mast, level, mhw) {
  if (c.float) return { room: null, clear: null, state: "wall" };
  if (c.clr == null) return { room: null, clear: null, state: c.opens ? "opens" : "unknown" };
  const clear = c.clr + (level == null || mhw == null ? 0 : mhw - level); if (!mast) return { room: null, clear, state: "unasked" };
  const room = clear - mast; return { room, clear, state: room >= MARGIN ? "ok" : c.opens ? (c.open != null && c.open + clear - c.clr - mast < 0 ? "bad" : "opens") : room < 0 ? "bad" : "tight" };
}
export const readBridges = (d) => ({ made: d.made, stations: d.stations, list: d.list.map((o) => { let b = [90, 180, -90, -180]; for (const P of o.lines) for (const [la, lo] of P) b = [Math.min(b[0], la), Math.min(b[1], lo), Math.max(b[2], la), Math.max(b[3], lo)]; return { ...o, box: b }; }) });
