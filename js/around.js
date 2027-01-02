// The forecast and the water round one place, for when no plan is being followed: "where I am now" on the page, and the same on the iPhone and
// the watch, which keep it and read it with no signal (ios/Shared/Around.swift reads this file's format).
//
// Wind every 5 nm in half knots, current every nautical mile in tenths of a knot, each hour: a byte a figure, -128 where nothing is known.
import { landCut } from "./underway.js?v=20270102055014";
import { boatMove } from "./router.js?v=20270102055014";

export const AROUND = "sail-router-around", AROUND_VERSION = 1, NONE = -128;
const KT = 1.943844, H = 3600e3, rad = Math.PI / 180;
const byte = (v, k) => (Number.isFinite(v) ? Math.max(-127, Math.min(127, Math.round(v * KT * k))) : NONE);
const pack = (a) => { const b = new Uint8Array(a.buffer); let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
export const unpack = (s) => Int8Array.from(atob(s), (c) => c.charCodeAt(0));
const OPEN = new WeakMap();
const grid = (lat, lon, nm, step) => { const n = Math.round((2 * nm) / step) + 1, dlat = step / 60, dlon = step / 60 / Math.cos(lat * rad); return { lat0: lat - ((n - 1) / 2) * dlat, lon0: lon - ((n - 1) / 2) * dlon, dlat, dlon, nx: n, ny: n }; };

// The boat's speeds, for tacks and the best progress toward a waypoint with no plan (ios/Shared/Vmg.swift): her polar at your Polar %, sails only, no waves.
// Hundredths of a knot for each wind and each 5° off the bow; leeway in tenths of a degree
export const TABLE_TWS = [4, 6, 8, 10, 12, 14, 16, 20, 25, 30];
export function boatTable(boat, name = null) {
  const A = [...Array(37).keys()].map((i) => i * 5), at = (w, a) => boatMove(boat, { u: 0, v: -w / KT, g: 0, cu: 0, cv: 0 }, a, { motor: false, currents: false });
  return { name, tws: TABLE_TWS, step: 5, stw: TABLE_TWS.map((w) => A.map((a) => Math.round(100 * (at(w, a).bsp || 0)))), lee: A.map((a) => Math.round(10 * Math.abs(at(12, a).lee || 0))) };
}

// In the worker, which has the data. wind(x, y, t) and current(x, y, t) → {u, v(, g, src)} in m/s or null; wet(x, y); shut(x, y): kept out of
export function sampleAround({ mb, wind, current, wet, shut, toXY }, { lat, lon, t0, hours = 18, nm = 25 }) {
  const n = hours + 1, W = grid(lat, lon, nm, 5), C = grid(lat, lon, nm, 1), each = (g, f) => { for (let j = 0, k = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++, k++) { const p = toXY(g.lat0 + j * g.dlat, g.lon0 + i * g.dlon); f(p.x, p.y, k); } };
  const w = new Int8Array(W.nx * W.ny * n * 3).fill(NONE), c = new Int8Array(C.nx * C.ny * n * 2).fill(NONE), runs = [], here = toXY(lat, lon);
  if (wind) each(W, (x, y, k) => { for (let h = 0; h < n; h++) { const q = wind(x, y, t0 + h * H), o = (h * W.nx * W.ny + k) * 3; if (q) { w[o] = byte(q.u, 2); w[o + 1] = byte(q.v, 2); w[o + 2] = byte(q.g, 2); } } });
  if (current) each(C, (x, y, k) => { if (wet(x, y)) for (let h = 0; h < n; h++) { const q = current(x, y, t0 + h * H), o = (h * C.nx * C.ny + k) * 2; if (q) { c[o] = byte(q.u, 10); c[o + 1] = byte(q.v, 10); } } });
  for (let h = 0; h < n; h++) runs.push(wind?.(here.x, here.y, t0 + h * H)?.src || "");
  const v = runs.map((_, h) => { const p = mb?.(here.x, here.y, t0 + h * H); return Number.isFinite(p) ? Math.round(p * 10) : null; }), glass = v.filter((q) => q != null).length >= 3 ? { glass: { t0: Math.round(t0 / 1000), dt: 3600, v } } : {};      // (the pressure expected here: Glass in ios/Shared/Pressure.swift)
  const box = [{ lat: W.lat0, lon: W.lon0 }, { lat: W.lat0 + (W.ny - 1) * W.dlat, lon: W.lon0 + (W.nx - 1) * W.dlon }];
  return { ...glass, lat, lon, nm, t0: Math.round(t0 / 1000), dt: 3600, n, wind: { ...W, d: pack(w) }, current: { ...C, d: pack(c) }, runs, land: landCut(wet, toXY, box, { margin: 0 }), shoal: shut ? landCut((x, y) => !shut(x, y), toXY, box, { margin: 0 }) : null };
}

// What it says of a place and time (ms). → { wind: {from (°T), kt, gust} | null, current: {to (°T), kt} | null, src }, or null outside its area or hours
export function readAround(A, lat, lon, t) {
  const x = (t / 1000 - A.t0) / A.dt, h = Math.min(A.n - 2, Math.max(0, Math.floor(x))), f = x - h; if (x < -0.01 || x > A.n - 1 + 0.01) return null;
  if (Math.abs(lat - A.lat) * 60 > A.nm || Math.abs(lon - A.lon) * 60 * Math.cos(A.lat * rad) > A.nm) return null;
  const mix = (g, parts, k) => {
    let D = OPEN.get(g); if (!D) OPEN.set(g, (D = unpack(g.d))); const a = (lat - g.lat0) / g.dlat, b = (lon - g.lon0) / g.dlon, j = Math.min(g.ny - 2, Math.max(0, Math.floor(a))), i = Math.min(g.nx - 2, Math.max(0, Math.floor(b))), fa = a - j, fb = b - i, out = new Array(parts).fill(0); let sum = 0;
    for (const [dj, di, dh, q] of [[0, 0, 0, (1 - fa) * (1 - fb) * (1 - f)], [0, 1, 0, (1 - fa) * fb * (1 - f)], [1, 0, 0, fa * (1 - fb) * (1 - f)], [1, 1, 0, fa * fb * (1 - f)], [0, 0, 1, (1 - fa) * (1 - fb) * f], [0, 1, 1, (1 - fa) * fb * f], [1, 0, 1, fa * (1 - fb) * f], [1, 1, 1, fa * fb * f]]) {
      const o = (((h + dh) * g.ny + j + dj) * g.nx + i + di) * parts; if (q <= 0 || D[o] === NONE) continue; sum += q; for (let p = 0; p < parts; p++) out[p] += (D[o + p] / k) * q; }
    return sum > 0.2 ? out.map((v) => v / sum) : null;                     // (a corner or two on land doesn't silence it; nearly all of them does)
  };
  const w = mix(A.wind, 3, 2), c = mix(A.current, 2, 10), deg = (u, v) => ((Math.atan2(u, v) / rad) % 360 + 360) % 360;
  return { wind: w && { from: deg(-w[0], -w[1]), kt: Math.hypot(w[0], w[1]), gust: Math.max(w[2], Math.hypot(w[0], w[1])) }, current: c && { to: deg(c[0], c[1]), kt: Math.hypot(c[0], c[1]) }, src: A.runs[Math.min(A.n - 1, Math.round(x))] || "" };
}
