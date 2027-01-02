// HRRR for the web page, from the University of Utah's tiled copy (HRRR Zarr, s3://hrrrzarr): squares of 150 by 150 cells, each with every hour
// of the run, so only the two over the Salish Sea are fetched, not the country. Way from Wind Volume Explorer's web/model/hrrrzarr.js.
// It's posted about an hour after NOAA's own files, and starts at hour 1. (The app has NOAA's cut-to-area service, which doesn't answer web pages.)
import { bloscDecode } from "./blosc.js?v=20270102055014";
import { get, target, convert } from "./decode.js?v=20270102055014";

export const BUCKET = "https://hrrrzarr.s3.amazonaws.com", SIDE = 150;
const GRID = { tpl: 30, ni: 1799, nj: 1059, la1: 21.138123, lo1: -122.719528, lov: -97.5, latin1: 38.5, latin2: 38.5, lad: 38.5, dx: 3000, dy: 3000, shape: 6, scan: 64, uvGrid: true };
const VARS = { u10: ["10m_above_ground", "UGRD"], v10: ["10m_above_ground", "VGRD"], gust: ["surface", "GUST"], mslp: ["mean_sea_level", "MSLMA"], vis: ["surface", "VIS"], prate: ["surface", "PRATE"], tcc: ["entire_atmosphere", "TCDC"], t2m: ["2m_above_ground", "TMP"], ltng: ["entire_atmosphere", "LTNG"] };
const base = (c) => { const s = new Date(c).toISOString(), d = s.slice(0, 10).replaceAll("-", ""); return `${BUCKET}/sfc/${d}/${d}_${s.slice(11, 13)}z_fcst.zarr`; };
export const urlOf = (c, f, tile) => { const [l, v] = VARS[f]; return `${base(c)}/${l}/${v}/${l}/${v}/0.${tile}`; };
export function tilesFor(region) {
  const T = target(GRID, region, "hires"), S = new Set();
  for (let k = 0; k < T.I.length; k++) for (const [a, b] of [[0, 0], [1, 1]]) S.add(`${Math.floor((Math.floor(T.J[k]) + b) / SIDE)}.${Math.floor((Math.floor(T.I[k]) + a) / SIDE)}`);
  return [...S].sort();
}
// Is the whole run there? → true, false, or null when the server doesn't answer
export async function posted(c, region) {
  try { const A = await Promise.all(tilesFor(region).flatMap((t) => ["u10", "v10", "gust", "mslp", "vis", "prate", "tcc", "t2m"].map((f) => get(urlOf(c, f, t), { range: [0, 15], tries: 2, ms: 20000 })))); return A.every(Boolean); } catch { return null; }
}
const floats = (u8, T) => new T(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength));
export async function hoursOf(c) {
  const r = await get(`${base(c)}/10m_above_ground/UGRD/forecast_period/0`, { tries: 3, ms: 30000 }); if (!r) throw new Error("this run isn't in the tiled copy yet");
  return Array.from(floats(bloscDecode(await r.arrayBuffer()), BigInt64Array), Number);
}
// One field, every hour, on the region's grid. → {data: Float32Array hours × cells, bytes} or {data: null} if the run hasn't got it
export async function field({ cycle, field: f, region, hours }) {
  const T = target(GRID, region, "hires"), n = T.I.length, by = {}; let bytes = 0;
  for (const t of tilesFor(region)) {
    const r = await get(urlOf(cycle, f, t), { tries: 4 }); if (!r) return { data: null, bytes };
    const b = await r.arrayBuffer(); bytes += b.byteLength; by[t] = floats(bloscDecode(b), Float32Array);
    if (by[t].length !== hours * SIDE * SIDE) throw new Error(`${f}: a tile isn't the size it should be`);
  }
  const data = new Float32Array(hours * n), at = (h, i, j) => { const v = by[`${Math.floor(j / SIDE)}.${Math.floor(i / SIDE)}`][h * SIDE * SIDE + (j % SIDE) * SIDE + (i % SIDE)]; return v === -9999 || v > 1e19 ? NaN : v; };
  for (let k = 0; k < n; k++) {
    const i = Math.floor(T.I[k]), j = Math.floor(T.J[k]), a = T.I[k] - i, b = T.J[k] - j;
    for (let h = 0; h < hours; h++) data[h * n + k] = convert(f, at(h, i, j) * (1 - a) * (1 - b) + at(h, i + 1, j) * a * (1 - b) + at(h, i, j + 1) * (1 - a) * b + at(h, i + 1, j + 1) * a * b);
  }
  return { data, bytes };
}
// The fields together: {f: hours × cells} → for each hour [got, data as decode.js's], winds turned from the grid's axes to true east and north
export function* byHour(F, hours, order, region) {
  const T = target(GRID, region, "hires"), n = T.I.length, got = order.filter((f) => F[f]).sort();
  for (let h = 0; h < hours; h++) {
    const data = new Float32Array(order.length * n).fill(NaN); order.forEach((f, i) => F[f] && data.set(F[f].subarray(h * n, (h + 1) * n), i * n));
    const U = order.indexOf("u10") * n, V = order.indexOf("v10") * n;
    for (let k = 0; k < n; k++) { const c = Math.cos(T.A[k]), s = Math.sin(T.A[k]), u = data[U + k], v = data[V + k]; data[U + k] = c * u + s * v; data[V + k] = -s * u + c * v; }
    yield [got, data, T.grid];
  }
}
