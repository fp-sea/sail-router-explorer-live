// Tide gates: each current station the plan passes, with the hours its current is under a limit, the slacks and maxima
// around the time you're there, and whether wind meets current. NOAA's station predictions (tide only); no page code here.
import { loadStations, stationSpeed, stationCurrent } from "./currents.js?v=20270102055014";

const H = 3600e3, KM_LAT = 110.574, KT = 0.514444;
const lim360 = (d) => ((d + 540) % 360) - 180;
// A station's place name: "Rich Passage, LB 8" → "Rich Passage"; "Rosario Strait" as it is.
export const gateName = (s) => s.name.replace(/\s*\(estimated\)/, "").split(",")[0].trim();

// Hours when the station runs at limitKn or less, from a to b: [{t0, t1}] (edges to the minute; open at a or b if already so)
export function windows(s, a, b, limitKn, step = 6 * 60e3) {
  const ok = (t) => Math.abs(stationSpeed(s, t)) <= limitKn, edge = (p, q) => { const w = ok(p); while (q - p > 30e3) { const m = (p + q) / 2; if (ok(m) === w) p = m; else q = m; } return (p + q) / 2; };
  const out = []; let open = ok(a) ? a : null;
  for (let t = a; t < b; t += step) { const n = Math.min(b, t + step), x = ok(t), y = ok(n); if (x === y) continue; const e = edge(t, n); if (y) open = e; else { out.push({ t0: open, t1: e }); open = null; } }
  if (open != null) out.push({ t0: open, t1: b });
  return out;
}
const phase = (v) => (Math.abs(v) < 0.2 ? "slack" : v > 0 ? "flood" : "ebb");

// The gates a track passes. pts: [{t, lat, lon, u, v (wind m/s, toward), hs, rating}]. withinKm: how near a station counts.
// minMaxKn: stations whose current never reaches this around then are left out (they gate nothing).
// → [{name, id, station, km, t, kn (flood +), phase, set, along (kn with you +), open, win (the window you're in, or null),
//     next (the window that opens next), wins, ev, max, wac: null | {rating 0–2, windKt, against (°), hs}}], in the order passed
export function gatesOn(stations, pts, { limitKn = 1.5, withinKm = 1.5, minMaxKn = 1, spanH = 7 } = {}) {
  const near = [];
  for (const s of stations) {
    const k = 111.32 * Math.cos((s.lat * Math.PI) / 180); let best = null;
    for (let i = 1; i < pts.length; i++) {                    // (the nearest point of the track, between its points too)
      const a = pts[i - 1], b = pts[i], ax = (a.lon - s.lon) * k, ay = (a.lat - s.lat) * KM_LAT, dx = (b.lon - a.lon) * k, dy = (b.lat - a.lat) * KM_LAT;
      const f = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1e-9))), d = Math.hypot(ax + f * dx, ay + f * dy);
      if (d <= withinKm && (!best || d < best.km)) best = { km: d, t: a.t + f * (b.t - a.t), p: f < 0.5 ? a : b, dx, dy };
    }
    if (best) near.push({ s, ...best });
  }
  // one per place name: the nearest station of it
  const by = new Map();
  for (const g of near) { const n = gateName(g.s); if (!by.has(n) || g.km < by.get(n).km) by.set(n, g); }
  const out = [];
  for (const [name, g] of by) {
    const { s, t, p } = g, a = t - spanH * H, b = t + spanH * H, ev = s.ev.filter((e) => e.t >= a && e.t <= b), max = Math.max(0, ...ev.map((e) => Math.abs(e.v)));
    if (max < minMaxKn) continue;
    const kn = stationSpeed(s, t), c = stationCurrent(s, t), L = Math.hypot(g.dx, g.dy), wins = windows(s, a, b, limitKn), win = wins.find((w) => t >= w.t0 && t <= w.t1) || null;
    const along = L > 1e-6 ? ((c.u * g.dx + c.v * g.dy) / L) / KT : 0;
    let wac = null;
    if (Number.isFinite(p.u) && c.kt >= 0.5) {
      const w = Math.hypot(p.u, p.v), windKt = w / KT, blows = (Math.atan2(p.u, p.v) * 180) / Math.PI, against = Math.abs(lim360(blows - c.set));    // 180: dead against
      if (windKt >= 8 && against >= 120) wac = { rating: p.rating || 0, windKt, against, hs: p.hs || 0 };       // (rating: the router's own, from the chop's steepness there)
    }
    out.push({ name, id: s.id, station: s, km: g.km, t, way: L > 1e-6 ? [g.dx / L, g.dy / L] : [0, 0], lat: s.lat, lon: s.lon, kn, phase: phase(kn), set: c.set, along, open: !!win, win, next: wins.find((w) => w.t0 > t) || null, prev: wins.filter((w) => w.t1 < t).at(-1) || null, wins, ev, max, wac });
  }
  return out.sort((x, y) => x.t - y.t);
}
export const gateStations = (region, pts) => loadStations(region, pts[0].t, pts.at(-1).t);

// How each gate goes on the simulated days. G: gatesOn's; days: [{at: [when she passes each gate, ms, or null], scale, shiftMs (that day's tide against the
// prediction)}] → per gate {name, t (planned), n, p10, p50, p90 (when she's there), open: the share of days it runs at limitKn or less, foul: the share it runs harder than that against her}
export function gateOdds(G, days, limitKn) {
  return G.map((g, k) => {
    const on = days.filter((d) => d.at?.[k] != null), n = on.length, T = on.map((d) => d.at[k]).sort((a, b) => a - b), q = (f) => { const i = (n - 1) * f, lo = Math.floor(i); return T[lo] + ((T[lo + 1] ?? T[lo]) - T[lo]) * (i - lo); };
    let open = 0, foul = 0; for (const d of on) { const c = stationCurrent(g.station, d.at[k] - d.shiftMs), kn = c.kt * d.scale, along = ((c.u * g.way[0] + c.v * g.way[1]) / KT) * d.scale; if (kn <= limitKn) open++; else if (along < -0.3) foul++; }
    return { name: g.name, t: g.t, n, ...(n ? { p10: q(0.1), p50: q(0.5), p90: q(0.9), open: open / n, foul: foul / n } : {}) };
  });
}

// The current through the hours round t as a small picture: flood up, ebb down, the hours under the limit shaded, you as a line.
export function gateSVG(s, t, limitKn, fmt, { spanH = 7, w = 330, h = 84 } = {}) {
  const a = t - spanH * H, b = t + spanH * H, ev = s.ev.filter((e) => e.t >= a && e.t <= b), top = Math.max(1, limitKn * 1.1, ...ev.map((e) => Math.abs(e.v))) * 1.05;
  const X = (x) => ((x - a) / (b - a)) * w, mid = h / 2, Y = (v) => mid - (v / top) * (mid - 15); let d = "";
  for (let x = a; x <= b; x += 10 * 60e3) d += `${d ? "L" : "M"}${X(x).toFixed(1)} ${Y(stationSpeed(s, x)).toFixed(1)}`;
  const lab = ev.map((e) => { const x = X(e.t), an = x < 18 ? "start" : x > w - 18 ? "end" : "middle"; return e.type === "slack" ? `<circle cx="${x.toFixed(1)}" cy="${mid}" r="2.2" fill="currentColor"/>` : `<text x="${x.toFixed(1)}" y="${(e.v > 0 ? Y(e.v) - 4 : Y(e.v) + 11).toFixed(1)}" text-anchor="${an}" font-size="9.5" fill="currentColor">${Math.abs(e.v).toFixed(1)} ${fmt(e.t)}</text>`; }).join("");
  return `<svg class="gatechart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Current through the hours around your passing">${windows(s, a, b, limitKn).map((q) => `<rect x="${X(q.t0).toFixed(1)}" y="0" width="${(X(q.t1) - X(q.t0)).toFixed(1)}" height="${h}" fill="#2e8b57" opacity=".22"/>`).join("")}
    <line x1="0" x2="${w}" y1="${mid}" y2="${mid}" stroke="currentColor" opacity=".35"/><path d="${d}" fill="none" stroke="#1b8f96" stroke-width="2"/>${lab}<line x1="${X(t)}" x2="${X(t)}" y1="0" y2="${h}" stroke="#c8553d" stroke-width="2"/></svg>`;
}
