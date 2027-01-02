// The routing environment for router.js: land and water (Wind Volume Explorer's 200 m grid from NOAA ENC
// depth areas), the wind from the chosen model runs in priority order (blended over 3 h where one
// hands over to the next), the tidal currents (SSCOFS and/or NOAA's station predictions), and the chop
// (fetch-limited, steepened by a foul current). Everything in scene km (geo.js), times in ms.
//
// Adapted from Wind Volume Explorer web/route/env.js and web/model/sscofs.js (2026-10-02, 6302594):
// the distance and current-field code is theirs unchanged; wind sources are this app's regular lat/lon
// grids (server/grib.py), SSCOFS is read from the local mirror, and the currents can be smoothed to damp
// eddies the model can't place exactly (smoothKm).

import { readWalls } from "./walls.js?v=20270102055014";
import { readBridges } from "./bridges.js?v=20270102055014";
import { chopAt, FetchGrid } from "./waves.js?v=20270102055014";
import { stationCurrent, chopOnCurrent } from "./currents.js?v=20270102055014";
import { Projection, ONE } from "./geo.js?v=20270102055014";
import { staticUrl, cacheUrl, loadRegionSettings, getFile } from "./region.js?v=20270102055014";

export async function gunzipBuf(url) {
  const r = await getFile(url);
  if (!r.ok) throw new Error(`${r.status} for ${url}`);
  let buf = await r.arrayBuffer();
  const h = new Uint8Array(buf, 0, 2);
  if (h[0] === 0x1f && h[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  return buf;
}

// The region, its projection, the 200 m water grid (with the narrow cuts opened) and the fetch grid.
export async function loadRegion(id) {
  const region = await loadRegionSettings(id);
  const proj = new Projection(region);
  const meta = await fetch(staticUrl(id, "route-land.json")).then((r) => r.json());
  const bits = new Uint8Array(await gunzipBuf(staticUrl(id, meta.file))), n = meta.nx * meta.ny, mask = new Uint8Array(n);
  for (let k = 0; k < n; k++) mask[k] = (bits[k >> 3] >> (k & 7)) & 1;
  const qp = await fetch(staticUrl(id, "passages.json")).then((r) => r.json());
  for (const cut of qp.cuts || []) {                    // channels narrower than the grid: opened along their lines
    const P = cut.pts.map(([la, lo]) => proj.toXY(la, lo));
    for (let s = 1; s < P.length; s++) {
      const a0 = P[s - 1], b0 = P[s], steps = Math.ceil(Math.hypot(b0.x - a0.x, b0.y - a0.y) / (meta.dxy / 4));
      for (let k = 0; k <= steps; k++) {
        const x = a0.x + ((b0.x - a0.x) * k) / steps, y = a0.y + ((b0.y - a0.y) * k) / steps, i = Math.round((x - meta.x0) / meta.dxy), j = Math.round((y - meta.y0) / meta.dxy);
        for (const [di, dj] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < meta.nx && jj < meta.ny) mask[jj * meta.nx + ii] = 0; }
      }
    }
  }
  const u8 = new Uint8Array(await gunzipBuf(staticUrl(id, meta.distFile))), dist = new Float32Array(n);
  for (let k = 0; k < n; k++) dist[k] = mask[k] === 1 ? 0 : Math.max(u8[k] * 0.02, 0.01);
  const fm = region.fetch, fetchGrid = new FetchGrid(fm, new Uint16Array(await gunzipBuf(staticUrl(id, fm.file))));
  // Charted depths and dangers (avoid.js). Without them the planner still works, and says it knows no depths
  const haz = await loadHazards(id, proj, n).catch(() => null);
  // The deep channels into harbors that the squares are too wide to show (tools/build_channels.py): let through at the depth charted in them
  const chan = haz && await fetch(staticUrl(id, "channels.json")).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (Array.isArray(chan?.list)) haz.channels = openChannels(chan.list, { ...meta, mask, dist }, haz, proj);
  if (Array.isArray(chan?.marks)) haz.marks = chan.marks.map(([la, lo, lb, lp, name]) => ({ a: proj.toXY(la, lo), b: proj.toXY(lb, lp), name }));   // (the numbered marks, each with the end of its wrong side)
  // charted areas closed to passing boats, or with a rule to know about (tools/build_areas.py); null if they can't be had
  const areas = await fetch(staticUrl(id, "areas.json")).then((r) => (r.ok ? r.json() : null)).then((a) => a && Array.isArray(a.areas) ? { fetched: a.fetched, only: a.only, list: a.areas.filter((z) => z.pts?.length >= 3).map((z) => ({ ...z, kind: "area", on: true })) } : null).catch(() => null);
  const bridges = await fetch(staticUrl(id, "bridges.json")).then((r) => (r.ok ? r.json() : null)).then((d) => d && readBridges(d)).catch(() => null);
  // piers and breakwaters, with the shore near them (tools/build_walls.py); null where none are known
  const walls = await gunzipBuf(staticUrl(id, "walls.json.gz")).then((b) => readWalls(JSON.parse(new TextDecoder().decode(b)), proj)).catch(() => null);
  return { id, region, proj, land: { ...meta, mask, dist }, fetchGrid, places: qp, haz, areas, bridges, walls };
}
// Each square a channel crosses takes the least depth charted in the channel there. The squares join by their sides (the router passes no corner gap).
// → the channels that changed any square: {name, least, pts: [{x, y}]}
export function openChannels(list, land, haz, proj) {
  const { nx, ny, x0, y0, dxy, mask, dist } = land, out = [];
  for (const c of list) {
    const P = (c.pts || []).map(([la, lo, dm]) => ({ ...proj.toXY(la, lo), dm })), least = new Map(); let was = -1;
    const put = (i, j, dm) => { if (i < 0 || j < 0 || i >= nx || j >= ny) return; const k = j * nx + i; least.set(k, Math.min(least.get(k) ?? 254, dm)); };
    for (let n = 1; n < P.length; n++) for (let q = 0; q <= 8; q++) {
      const a = P[n - 1], b = P[n], u = q / 8, i = Math.round((a.x + (b.x - a.x) * u - x0) / dxy), j = Math.round((a.y + (b.y - a.y) * u - y0) / dxy), dm = Math.min(a.dm, b.dm), k = j * nx + i;
      if (was >= 0 && was !== k) { const i0 = was % nx, j0 = (was - i0) / nx; if (i0 !== i && j0 !== j) { const e = j0 * nx + i, f = j * nx + i0; haz.depth[e] >= haz.depth[f] && mask[e] !== 1 ? put(i, j0, dm) : put(i0, j, dm); } }
      put(i, j, dm); was = k;
    }
    let changed = false; const shut = new Set();
    // (a channel shoaler than 1.8 m isn't opened: it only says where the way runs, if the planner has to open one there)
    if (c.least != null && c.least < 18) { for (const k of least.keys()) if (mask[k] === 1 || haz.depth[k] < 54 || haz.danger[k] < 54) shut.add(k); least.clear(); changed = shut.size > 0; }
    for (const [k, dm] of least) {
      if (mask[k] === 1) { mask[k] = 0; dist[k] = Math.max(dist[k], 0.01); haz.depth[k] = dm; haz.danger[k] = Math.max(haz.danger[k], dm); changed = true; shut.add(k); }
      else if (haz.depth[k] < dm || haz.danger[k] < dm) { haz.depth[k] = Math.max(haz.depth[k], dm); haz.danger[k] = Math.max(haz.danger[k], dm); changed = true; shut.add(k); }
    }
    if (changed) out.push({ name: c.name, least: c.least, pts: P, parts: tightParts(P, shut, (p) => Math.round((p.y - y0) / dxy) * nx + Math.round((p.x - x0) / dxy)) });
  }
  return out;
}
// The stretches of a channel the squares were too wide for, with 300 m more at each end: [{line (its bends), near (its points), squares}]
function tightParts(P, shut, square) {
  const far = [0]; for (let i = 1; i < P.length; i++) far.push(far[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y));
  const runs = []; P.forEach((p, i) => { if (!shut.has(square(p))) return; const a = far[i] - 0.3, b = far[i] + 0.3; if (runs.length && a <= runs.at(-1)[1] + 0.4) runs.at(-1)[1] = b; else runs.push([a, b]); });
  return runs.map(([a, b]) => { const near = P.filter((_, i) => far[i] >= a && far[i] <= b), keep = new Set([0, near.length - 1]);
    const split = (i, j) => { const A = near[i], B = near[j], L = Math.hypot(B.x - A.x, B.y - A.y) || 1e-9; let f = -1, fd = 0.012; for (let k = i + 1; k < j; k++) { const d = Math.abs((B.x - A.x) * (A.y - near[k].y) - (A.x - near[k].x) * (B.y - A.y)) / L; if (d > fd) { fd = d; f = k; } } if (f > 0) { keep.add(f); split(i, f); split(f, j); } };
    if (near.length > 2) split(0, near.length - 1); return { line: near.filter((_, i) => keep.has(i)).map(({ x, y }) => ({ x, y })), near, squares: shut }; }).filter((q) => q.line.length > 1);
}
export async function loadHazards(id, proj, n) {
  const m = await fetch(staticUrl(id, "hazards.json")).then((r) => { if (!r.ok) throw new Error("no depths"); return r.json(); });
  const [d, g, l] = await Promise.all([m.depthFile, m.dangerFile, m.listFile].map((f) => gunzipBuf(staticUrl(id, f)))), depth = new Uint8Array(d), danger = new Uint8Array(g);
  if (depth.length !== n || danger.length !== n) throw new Error("the depths don't fit the grid");
  return { charted: m.charted, model: m.chart === false, depth, danger, list: JSON.parse(new TextDecoder().decode(l)).map(([lat, lon, dm, kind]) => ({ ...proj.toXY(lat, lon), dm, kind })) };
}

// Distance to land (km) for every cell of a land mask (1 = land), by a two-pass chamfer transform.
export function shoreDistance(mask, nx, ny, dxy) {
  const D = new Float32Array(nx * ny), BIG = 1e9, a = dxy, b = dxy * Math.SQRT2;
  for (let k = 0; k < D.length; k++) D[k] = mask[k] === 1 ? 0 : BIG;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i; let d = D[k];
    if (i > 0) d = Math.min(d, D[k - 1] + a);
    if (j > 0) { d = Math.min(d, D[k - nx] + a); if (i > 0) d = Math.min(d, D[k - nx - 1] + b); if (i < nx - 1) d = Math.min(d, D[k - nx + 1] + b); }
    D[k] = d;
  }
  for (let j = ny - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) {
    const k = j * nx + i; let d = D[k];
    if (i < nx - 1) d = Math.min(d, D[k + 1] + a);
    if (j < ny - 1) { d = Math.min(d, D[k + nx] + a); if (i < nx - 1) d = Math.min(d, D[k + nx + 1] + b); if (i > 0) d = Math.min(d, D[k + nx - 1] + b); }
    D[k] = d;
  }
  return D;
}

// Distance by water (km) from every cell of the land mask to a target point, going round the
// land (Dijkstra over the 8-neighbour grid). → Float32Array (Infinity where unreachable).
// ok(k): an optional extra test for a cell (the router's clearance), so the guide and the router
// agree on which passes are open. No squeezing diagonally between two land cells that touch at a
// corner.
// cost(k): optional, how many times its length a step into cell k counts (to prefer some water).
export function waterDistance(land, tx, ty, ok = null, cost = null) {
  const { mask, nx, ny, x0, y0, dxy } = land, N = nx * ny, D = new Float64Array(N).fill(Infinity);   // (64-bit: a float32 store rounds and the heap skips nodes)
  let ti = Math.round((tx - x0) / dxy), tj = Math.round((ty - y0) / dxy);
  if (ti < 0 || tj < 0 || ti >= nx || tj >= ny) return D;
  // (a target just on a land cell at this resolution: start from the nearest water cell)
  if (mask[tj * nx + ti] === 1) { let best = null; for (let r = 1; r < 15 && !best; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { const i = ti + di, j = tj + dj; if (i >= 0 && j >= 0 && i < nx && j < ny && mask[j * nx + i] !== 1 && !best) best = [i, j]; } if (best) [ti, tj] = best; }
  // A binary heap in typed arrays (millions of cells).
  let cap = 1 << 16, hk = new Float64Array(cap), hv = new Int32Array(cap), n = 0;
  const push = (d, k) => {
    if (n === cap) { cap *= 2; const a = new Float64Array(cap), b = new Int32Array(cap); a.set(hk); b.set(hv); hk = a; hv = b; }
    let i = n++; while (i) { const p = (i - 1) >> 1; if (hk[p] <= d) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = d; hv[i] = k;
  };
  const pop = () => {
    const k = hv[0], d = hk[--n], v = hv[n];
    let i = 0; for (;;) { const l = 2 * i + 1; if (l >= n) break; const r = l + 1, m = r < n && hk[r] < hk[l] ? r : l; if (hk[m] >= d) break; hk[i] = hk[m]; hv[i] = hv[m]; i = m; }
    hk[i] = d; hv[i] = v;
    return k;
  };
  const S2 = Math.SQRT2 * dxy;
  D[tj * nx + ti] = 0; push(0, tj * nx + ti);
  while (n) {
    const dk = hk[0], k = pop();
    if (dk > D[k]) continue;
    const i = k % nx, j = (k - i) / nx;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
      const q = b * nx + a;
      if (mask[q] === 1 || (ok && !ok(q))) continue;
      if (di && dj && (mask[j * nx + a] === 1 || mask[b * nx + i] === 1)) continue;   // (a corner gap: closed)
      const nd = dk + (di && dj ? S2 : dxy) * (cost ? cost(q) : 1);
      if (nd < D[q]) { D[q] = nd; push(nd, q); }
    }
  }
  return D;
}

// A current field from the stations, over a regular grid (the land mask's cells): each water
// cell takes the stations within R km that it can see across water (no land between), weighted
// by a smooth falloff; farther than R from every station it's blank. Built once per region and
// station list: weights per cell (up to 4 stations); the currents at a time are then cheap.
export class CurrentField {
  // (land: the planner's 200 m water mask, so narrow channels like Deception Pass and Agate Passage
  // get their stations' currents; weights and station numbers are kept in bytes to stay small.)
  constructor(stations, land, R = 5) {
    const { mask, nx, ny, x0, y0, dxy } = land, N = nx * ny, K = 4, S = stations.length;
    Object.assign(this, { stations, nx, ny, x0, y0, dxy, R });
    const none = S < 255 ? 255 : -1, idx = S < 255 ? new Uint8Array(N * K).fill(255) : new Int16Array(N * K).fill(-1);
    const bd = new Float32Array(N * K).fill(Infinity), wt = new Uint8Array(N * K), reach = new Uint8Array(N);
    const seesWater = (ax, ay, bx, by) => {                      // no land on the straight line
      const d = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(d / (dxy * 0.7)));
      for (let s = 1; s < n; s++) { const x = ax + ((bx - ax) * s) / n, y = ay + ((by - ay) * s) / n, i = Math.round((x - x0) / dxy), j = Math.round((y - y0) / dxy); if (i >= 0 && j >= 0 && i < nx && j < ny && mask[j * nx + i] === 1) return false; }
      return true;
    };
    // Per station, the cells within R it can see across water; each cell keeps its K nearest.
    stations.forEach((s, si) => {
      const R = s.km || this.R;                                   // (a narrow pass's stream doesn't hold for 5 km)
      const i0 = Math.max(0, Math.floor((s.x - R - x0) / dxy)), i1 = Math.min(nx - 1, Math.ceil((s.x + R - x0) / dxy));
      const j0 = Math.max(0, Math.floor((s.y - R - y0) / dxy)), j1 = Math.min(ny - 1, Math.ceil((s.y + R - y0) / dxy));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const c = j * nx + i;
        if (mask[c] === 1) continue;
        const x = x0 + i * dxy, y = y0 + j * dxy, d = Math.hypot(x - s.x, y - s.y), o = c * K;
        if (d > R || d >= bd[o + K - 1] || !seesWater(s.x, s.y, x, y)) continue;
        let m = K - 1; while (m > 0 && bd[o + m - 1] > d) { bd[o + m] = bd[o + m - 1]; idx[o + m] = idx[o + m - 1]; m--; }
        bd[o + m] = d; idx[o + m] = si;
      }
    });
    for (let c = 0; c < N; c++) {
      const o = c * K;
      if (idx[o] === none) continue;
      let tot = 0; const w = [0, 0, 0, 0];
      for (let m = 0; m < K && idx[o + m] !== none; m++) { const d = bd[o + m], R = stations[idx[o + m]].km || this.R; w[m] = Math.max(1e-3, 1 - (d / R) ** 2) ** 2 / Math.max(0.3, d); tot += w[m]; }
      for (let m = 0; m < K; m++) wt[o + m] = Math.round((w[m] / (tot || 1)) * 255);
      reach[c] = Math.round((1 - Math.min(1, bd[o] / (stations[idx[o]].km || R))) * 255);   // 1 at a station, 0 at R: for fading the display
    }
    Object.assign(this, { K, idx, wt, reach, none });
    this.tKey = null;
  }
  // Every station's current on a time grid from tA to tB (ms, every stepMs), for long runs of
  // samples (routing, departure sweeps): then at(t) interpolates in time instead of walking the
  // predictions each time.
  prepare(tA, tB, stepMs = 600e3) {
    if (this.pre && this.pre.tA <= tA && this.pre.tB >= tB && this.pre.step === stepMs) return;
    const n = Math.ceil((tB - tA) / stepMs) + 1, S = this.stations.length, U = new Float32Array(n * S), V = new Float32Array(n * S);
    this.stations.forEach((st, k) => { for (let i = 0; i < n; i++) { const c = stationCurrent(st, tA + i * stepMs); U[i * S + k] = c.u; V[i * S + k] = c.v; } });
    this.pre = { tA, tB: tA + (n - 1) * stepMs, step: stepMs, n, U, V };
    this.tKey = null;
  }
  // The stations' currents at time t: [{u, v}] (cached for the last time asked).
  at(t) {
    if (this.tKey === t) return this.su;
    this.tKey = t;
    const P = this.pre, S = this.stations.length;
    if (P && t >= P.tA && t <= P.tB) {
      const f = (t - P.tA) / P.step, i = Math.min(P.n - 2, Math.floor(f)), a = f - i;
      this.su = this.stations.map((_, k) => ({ u: P.U[i * S + k] * (1 - a) + P.U[(i + 1) * S + k] * a, v: P.V[i * S + k] * (1 - a) + P.V[(i + 1) * S + k] * a }));
    } else this.su = this.stations.map((st) => stationCurrent(st, t));
    return this.su;
  }
  // Current (u, v m/s) at scene (x, y), time t, or null outside every station's reach.
  sample(x, y, t) {
    const i = Math.round((x - this.x0) / this.dxy), j = Math.round((y - this.y0) / this.dxy);
    if (i < 0 || j < 0 || i >= this.nx || j >= this.ny) return null;
    const c = j * this.nx + i, K = this.K, none = this.none;
    if (this.idx[c * K] === none) return null;
    let u = 0, v = 0;
    const P = this.pre;
    if (P && t >= P.tA && t <= P.tB) {                             // straight from the time grid: only the stations used here
      const f = (t - P.tA) / P.step, i = Math.min(P.n - 2, Math.floor(f)), a = f - i, S = this.stations.length;
      for (let m = 0; m < K; m++) { const s = this.idx[c * K + m]; if (s === none) break; const w = this.wt[c * K + m] / 255;
        u += (P.U[i * S + s] * (1 - a) + P.U[(i + 1) * S + s] * a) * w; v += (P.V[i * S + s] * (1 - a) + P.V[(i + 1) * S + s] * a) * w; }
    } else {
      const su = this.at(t);
      for (let m = 0; m < K; m++) { const s = this.idx[c * K + m]; if (s === none) break; const w = this.wt[c * K + m] / 255; u += su[s].u * w; v += su[s].v * w; }
    }
    return { u, v, reach: this.reach[c] / 255, sure: this.stations[this.idx[c * K]].by === "CHS" };
  }
}


// ---- SSCOFS (from the local mirror of fp-sea/salish-currents; see server/sscofs.py) -----------------
const SSC = cacheUrl("salish-sea", "sscofs/");            // (NOAA runs SSCOFS for the Salish Sea only)
const KN = 0.0514444;                                   // 0.1 kt → m/s
const WEAK_KM = 1.2;                                    // around a station where the run is far off NOAA: NOAA's predictions

export class SscofsField {
  // cycle: "YYYYMMDDHH" of a cached run
  static async open(cycle, land, proj, { onProgress } = {}) {
    const m = await getFile(`${SSC}${cycle}/meta.json`).then((r) => (r.ok ? r.json() : null));
    if (!m) return null;
    m.hourFiles = m.t1; m.cycleDate = new Date(m.cycle); m.t0 = m.cycleDate.getTime() + m.leads[0] * 3600e3; m.t1 = m.cycleDate.getTime() + m.leads.at(-1) * 3600e3;
    const f = new SscofsField(m, land);
    await f.index(proj, onProgress);
    await f.loadSkill(proj);
    return f;
  }
  constructor(meta, land) {
    Object.assign(this, { meta, land, frames: new Map(), loading: new Map() });
    this.label = `SSCOFS ${String(meta.cycleDate.getUTCHours()).padStart(2, "0")}Z ${meta.cycle.slice(5, 10)}`;
    this.stations = [];
  }
  // Each water cell's nearest element: elements bucketed by 1 km, 3×3 buckets searched.
  async index(proj, onProgress) {
    const m = this.meta, L = this.land, n = m.elements;
    const [nb, vb] = await Promise.all([gunzipBuf(`${SSC}${m.mesh}/nodes.f32.gz`), gunzipBuf(`${SSC}${m.mesh}/nv.u32.gz`)]);
    const nodes = new Float32Array(nb), nv = new Uint32Array(vb);
    onProgress?.("Placing the SSCOFS mesh on the water…");
    const ex = new Float32Array(n), ey = new Float32Array(n);
    for (let k = 0; k < n; k++) {                         // element centre = mean of its three nodes
      const a = nv[3 * k], b = nv[3 * k + 1], c = nv[3 * k + 2];
      const p = proj.toXY((nodes[2 * a + 1] + nodes[2 * b + 1] + nodes[2 * c + 1]) / 3, (nodes[2 * a] + nodes[2 * b] + nodes[2 * c]) / 3);
      ex[k] = p.x; ey[k] = p.y;
    }
    const B = 1.0, bx0 = L.x0, by0 = L.y0, bnx = Math.ceil((L.nx * L.dxy) / B) + 1, bny = Math.ceil((L.ny * L.dxy) / B) + 1;
    const head = new Int32Array(bnx * bny).fill(-1), next = new Int32Array(n).fill(-1);
    for (let k = 0; k < n; k++) { const i = Math.floor((ex[k] - bx0) / B), j = Math.floor((ey[k] - by0) / B); if (i < 0 || j < 0 || i >= bnx || j >= bny) continue; const b = j * bnx + i; next[k] = head[b]; head[b] = k; }
    const N = L.nx * L.ny, idx = new Int32Array(N).fill(-1), R2 = 1.5 * 1.5;
    for (let c = 0; c < N; c++) {
      if (L.mask[c] === 1) continue;
      const i = c % L.nx, j = (c - i) / L.nx, x = L.x0 + i * L.dxy, y = L.y0 + j * L.dxy, bi = Math.floor((x - bx0) / B), bj = Math.floor((y - by0) / B);
      let best = -1, bd = R2;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const a = bi + di, b = bj + dj; if (a < 0 || b < 0 || a >= bnx || b >= bny) continue;
        for (let k = head[b * bnx + a]; k >= 0; k = next[k]) { const d = (ex[k] - x) ** 2 + (ey[k] - y) ** 2; if (d < bd) { bd = d; best = k; } }
      }
      idx[c] = best;
      if ((c & 0x3ffff) === 0) await new Promise((r) => setTimeout(r, 0));   // (the page breathes)
    }
    this.idx = idx;
  }
  covers(t) { return t >= this.meta.t0 && t <= this.meta.t1; }
  // The run's skill against NOAA (optional): the flagged stations, placed on the scene.
  async loadSkill(proj) {
    this.weak = [];
    if (!this.meta.skill) return;
    try {
      const sk = await getFile(`${SSC}${this.meta.skill}`).then((r) => (r.ok ? r.json() : null));
      for (const s of sk?.stations || []) if (s.flag) { const p = proj.toXY(s.lat, s.lon); this.weak.push({ ...s, x: p.x, y: p.y }); }
    } catch { /* no skill: SSCOFS everywhere */ }
  }
  // The flagged station within WEAK_KM of scene (x, y), or null.
  weakAt(x, y) { for (const s of this.weak || []) if (Math.hypot(s.x - x, s.y - y) <= WEAK_KM) return s; return null; }
  // Load the hours for tA..tB (a few at a time). → how many
  async prepare(tA, tB) {
    const m = this.meta, c = m.cycleDate.getTime(), leads = m.leads.filter((l) => c + l * 3600e3 >= tA - 3600e3 && c + l * 3600e3 <= tB + 3600e3);
    const need = leads.filter((l) => !this.frames.has(l));
    for (let i = 0; i < need.length; i += 6) await Promise.all(need.slice(i, i + 6).map((l) => this.frame(l).catch((e) => console.warn(`SSCOFS hour ${l}: ${e.message}`))));      // (an hour that didn't come: the stations' currents there)
    this.lost = leads.filter((l) => !this.frames.has(l)).length; this.needed = leads.length;
    return leads.length;
  }
  frame(l) {
    if (this.frames.has(l)) return Promise.resolve(this.frames.get(l));
    if (!this.loading.has(l)) this.loading.set(l, gunzipBuf(`${SSC}${this.meta.hourFiles.file.replace("{lead:03d}", String(l).padStart(3, "0"))}`).then((buf) => {
      // Surface u, v (0.1 kt) after the int16 water levels; values past ±12.7 kt from the overflow list.
      const N = this.meta.nodes, n = this.meta.elements, off = 2 * N, q = new Int8Array(buf, off, 4 * n);
      const u = new Float32Array(n), v = new Float32Array(n);
      for (let k = 0; k < n; k++) { u[k] = q[k]; v[k] = q[n + k]; }
      const dv = new DataView(buf), base = off + 4 * n, cnt = dv.getUint32(base, true);
      for (let i = 0; i < cnt; i++) {
        const j = dv.getUint32(base + 4 + 4 * i, true), val = dv.getInt16(base + 4 + 4 * cnt + 2 * i, true);
        if (j < n) u[j] = val; else if (j < 2 * n) v[j - n] = val;
      }
      const f = { u, v };
      this.frames.set(l, f); this.loading.delete(l); return f;
    }).catch((e) => { this.loading.delete(l); throw e; }));
    return this.loading.get(l);
  }
  // Current (u, v m/s) at scene (x, y), time t: null outside the model's area, hours or loaded frames.
  sample(x, y, t) {
    const L = this.land, i = Math.round((x - L.x0) / L.dxy), j = Math.round((y - L.y0) / L.dxy);
    if (i < 0 || j < 0 || i >= L.nx || j >= L.ny) return null;
    const e = this.idx[j * L.nx + i];
    if (e < 0) return null;
    const c = this.meta.cycleDate.getTime(), h = (t - c) / 3600e3, l0 = Math.floor(h), l1 = l0 + 1, a = this.frames.get(l0), b = this.frames.get(l1) || (h === l0 ? a : null);
    if (!a || !b) return null;
    const f = h - l0;
    return { u: (a.u[e] * (1 - f) + b.u[e] * f) * KN, v: (a.v[e] * (1 - f) + b.v[e] * f) * KN, reach: 1 };
  }
}

// SSCOFS where it has the time and place, the stations' field elsewhere (past its hours, outside
// its area) and round the stations where this run is far off NOAA's predictions (skill.json): the
// planner's current field when SSCOFS is chosen. usedNoaa: the flagged stations a sample fell back on.
export class MixedField {
  constructor(sscofs, stations) { Object.assign(this, { sscofs, fallback: stations, stations: stations?.stations || [], label: sscofs.label, usedNoaa: new Set() }); }
  prepare(tA, tB, step) { this.fallback?.prepare?.(tA, tB, step); }
  sample(x, y, t) {
    if (this.sscofs.covers(t)) {
      const w = this.sscofs.weakAt(x, y), n = w && this.fallback?.sample(x, y, t);
      if (n) { this.usedNoaa.add(w.name); return n; }
      const s = this.sscofs.sample(x, y, t); if (s) return s;
    }
    return this.fallback?.sample(x, y, t) || null;
  }
  // "…; NOAA's predictions at Deception Pass (Narrows), … (SSCOFS far off there)" for labels.
  weakNote() { const w = [...(this.sscofs.weak || [])].sort((a, b) => Math.abs(Math.log(b.ratio)) - Math.abs(Math.log(a.ratio))); return w.length ? `; NOAA's predictions round ${w.length} station${w.length > 1 ? "s" : ""} where this run is far off them (${w.slice(0, 4).map((s) => s.name.split(",")[0]).join(", ")}${w.length > 4 ? ", …" : ""})` : ""; }
}

// ---- smoothing: eddies the model resolves but can't be relied on to place --------------------------
// Each sample is a weighted mean of the field at the point and at six points on a ring of radius r
// (half weight at the point); a ring point on land, or across land from the point, is left out. In
// narrow water the ring shrinks to the local half-width, so a pass keeps its own current.
export class SmoothedField {
  constructor(field, land, r) { Object.assign(this, { field, land, r, label: field.label, stations: field.stations }); }
  prepare(...a) { return this.field.prepare?.(...a); }
  weakNote() { return this.field.weakNote?.() || ""; }
  get usedNoaa() { return this.field.usedNoaa; }
  sample(x, y, t) {
    const c0 = this.field.sample(x, y, t);
    if (!c0 || !(this.r > 0)) return c0;
    const L = this.land, i = Math.round((x - L.x0) / L.dxy), j = Math.round((y - L.y0) / L.dxy);
    const k = i >= 0 && j >= 0 && i < L.nx && j < L.ny ? j * L.nx + i : -1;
    const r = k < 0 ? this.r : Math.min(this.r, Math.max(0.1, L.dist[k] * 0.9));
    let u = c0.u * 3, v = c0.v * 3, w = 3;
    for (let a = 0; a < 6; a++) {
      const px = x + r * Math.cos(a * Math.PI / 3), py = y + r * Math.sin(a * Math.PI / 3);
      const pi = Math.round((px - L.x0) / L.dxy), pj = Math.round((py - L.y0) / L.dxy);
      if (pi < 0 || pj < 0 || pi >= L.nx || pj >= L.ny || L.mask[pj * L.nx + pi] === 1) continue;
      const c = this.field.sample(px, py, t);
      if (c) { u += c.u; v += c.v; w += 1; }
    }
    return { u: u / w, v: v / w, reach: c0.reach };
  }
}

// SSCOFS and NOAA's station predictions together: near a station the two are blended, NOAA's weight
// wMax × reach² (reach: 1 at the station, 0 at 5 km, from CurrentField), the model's the rest; away from
// stations the model alone. NOAA's predictions come from years of measurements at the station, so they
// are the better tidal current there; the model brings the current between stations and its wind- and
// river-driven part. (The model field here is already the MixedField: NOAA's alone round stations
// where the run is far off them.)
export class BlendField {
  constructor(model, noaa, wMax = 0.8) { Object.assign(this, { model, noaa, wMax, label: `${model.label} + NOAA stations`, stations: noaa.stations }); }
  prepare(...a) { this.noaa.prepare?.(...a); }
  get usedNoaa() { return this.model.usedNoaa; }
  sample(x, y, t) {
    const m = this.model.sample(x, y, t), n = this.noaa.sample(x, y, t);
    if (!n) return m;
    if (!m) return n;
    // (the Canadian model is far too weak in the passes: by one of that service's stations its prediction is taken whole)
    const w = n.sure ? Math.min(1, (n.reach ?? 0) * 1.6) : this.wMax * (n.reach ?? 0) ** 2;
    return { u: m.u + (n.u - m.u) * w, v: m.v + (n.v - m.v) * w, reach: 1 };
  }
}

// ---- PacIOOS's models on their own grids (Hawaiʻi; server/pacioos.py) -----------------------------------
// ROMS surface current: a source from loadWindSource with fields u, v, every 3 hours. Interpolated in time with a
// curve through the four nearest hours (Catmull–Rom): a straight line between 3-hourly values would cut the peaks
// off a 12-hour tide by about a quarter; the curve still loses up to about 10% midway between hours.
export class RomsField {
  constructor(S, proj) { Object.assign(this, { S, proj, label: S.label, stations: [], t0: S.times[0], t1: S.times.at(-1) }); }
  covers(t) { return t >= this.t0 && t <= this.t1; }
  sample(x, y, t) {
    const S = this.S, sp = srcSpan(S, t);
    if (!sp) return null;
    const [k, s] = sp, T = S.times, ll = this.proj.toLatLon(x, y), near = (i, j) => i >= 0 && i < T.length && Math.abs(T[i] - T[j]) <= S.maxGap;
    const at = (f, i) => gridValue(S, f, ll.lat, ll.lon, S.frames.get(T[i])), out = {};
    for (const f of ["u", "v"]) {
      const p1 = at(f, k - 1), p2 = at(f, k);
      if (!Number.isFinite(p1) || !Number.isFinite(p2)) return null;
      const p0 = near(k - 2, k - 1) ? at(f, k - 2) : 2 * p1 - p2, p3 = near(k + 1, k) ? at(f, k + 1) : 2 * p2 - p1;
      out[f] = p1 + 0.5 * s * (p2 - p0 + s * (2 * p0 - 5 * p1 + 4 * p2 - p3 + s * (3 * (p1 - p2) + p3 - p0)));
    }
    return { u: out.u, v: out.v, reach: 1 };
  }
}
// A model where it has a value, the stations elsewhere (past its last hour, off its grid).
export class ModelOrStations {
  constructor(model, noaa) { Object.assign(this, { model, noaa, label: model.label, stations: noaa.stations }); }
  prepare(...a) { this.noaa.prepare?.(...a); }
  sample(x, y, t) { return this.model.sample(x, y, t) || this.noaa.sample(x, y, t); }
}
// WaveWatch III: the whole sea's height (hs, m) and the main swell's height, period and direction.
// open (a coarse ocean model, in waters with straits and inlets): the fetch grid. The swell is cut to the share of it, spread some 45° either
// side of its direction, that comes from open ocean at that place: whole off the coast, a little way in at an entrance, none behind an island.
const OCEAN_KM = 250, SPREAD = [[-45, 0.1], [-22.5, 0.24], [0, 0.32], [22.5, 0.24], [45, 0.1]];
export class SwellField {
  constructor(S, proj, open = null) { Object.assign(this, { S, proj, open, label: S.label, t0: S.times[0], t1: S.times.at(-1) }); }
  hs(x, y, t) { const sp = srcSpan(this.S, t); if (!sp) return 0; const ll = this.proj.toLatLon(x, y), v = srcValue(this.S, "hs", ll.lat, ll.lon, ...sp); return Number.isFinite(v) ? v * (this.open ? this.exposed(x, y, this.from(ll, sp)) : 1) : 0; }
  from(ll, sp) { const f = (n) => srcValue(this.S, n, ll.lat, ll.lon, ...sp); return ((Math.atan2(f("sx"), f("sy")) * 180) / Math.PI + 360) % 360; }
  exposed(x, y, dir) { if (!Number.isFinite(dir)) return 0; let e = 0; for (const [d, w] of SPREAD) if (this.open.at(x, y, dir + d) >= OCEAN_KM) e += w; return Math.sqrt(e); }
  // → {hs, sh (m), sp (s), sd (° it comes from)} or null
  full(x, y, t) {
    const sp = srcSpan(this.S, t); if (!sp) return null;
    const ll = this.proj.toLatLon(x, y), f = (n) => srcValue(this.S, n, ll.lat, ll.lon, ...sp), hs = f("hs"), sh = f("sh"), sd = this.from(ll, sp), e = this.open ? this.exposed(x, y, sd) : 1;
    return Number.isFinite(hs) ? { hs: hs * e, sh: sh * e, sp: f("sp"), sd } : null;
  }
}

// A current field scaled (sensitivity runs) or shifted in time (the tide ±).
export class ScaledField {
  constructor(field, scale = 1, shiftMs = 0) { Object.assign(this, { field, scale, shiftMs, label: field.label, stations: field.stations }); }
  prepare(tA, tB, s) { return this.field.prepare?.(tA - this.shiftMs, tB - this.shiftMs, s); }
  sample(x, y, t) { const c = this.field.sample(x, y, t - this.shiftMs); return c ? { u: c.u * this.scale, v: c.v * this.scale, reach: c.reach } : null; }
}

// The model's current with its eddies moved, stretched and made stronger or weaker: smooth random displacements (sd `km` in
// each direction, alike over about corrKm and two days) and a smooth random strength (sd `strength`). A model can put an
// eddy miles from where it is; how far is an assumption (region.json "eddies"). The move is at most `near` of the
// distance to land (tidal streams keep to their channels), so it never reaches over land into the next channel.
export class ShiftedField {
  constructor(field, land, box, tA, tB, { seed, km, corrKm = 50, tauH = 48, strength = 0.25, near = 1 }) {
    const r = rng(seed * 40503 + 977), N = () => new SmoothNoise(r, box, tA, tB, corrKm, tauH, 32, true);
    Object.assign(this, { field, land, km, strength, near: Math.min(1, near), X: N(), Y: N(), S: N(), label: field.label, stations: field.stations });
  }
  prepare(...a) { return this.field.prepare?.(...a); }
  get usedNoaa() { return this.field.usedNoaa; }
  sample(x, y, t) {
    const L = this.land, i = Math.round((x - L.x0) / L.dxy), j = Math.round((y - L.y0) / L.dxy);
    const shore = i >= 0 && j >= 0 && i < L.nx && j < L.ny ? L.dist[j * L.nx + i] : 0;
    let dx = this.km * this.X.at(x, y, t), dy = this.km * this.Y.at(x, y, t);
    const f = Math.min(1, (this.near * shore) / (Math.hypot(dx, dy) || 1)); dx *= f; dy *= f;
    let c = null;
    for (let n = 0; n < 5 && !c; n++, dx /= 2, dy /= 2) {
      const p = Math.round((x + dx - L.x0) / L.dxy), q = Math.round((y + dy - L.y0) / L.dxy);
      if (p >= 0 && q >= 0 && p < L.nx && q < L.ny && L.mask[q * L.nx + p] !== 1) c = this.field.sample(x + dx, y + dy, t);
    }
    c ||= this.field.sample(x, y, t);
    const s = Math.max(0.3, 1 + this.strength * this.S.at(x, y, t));
    return c ? { u: c.u * s, v: c.v * s, reach: c.reach } : null;
  }
}

// ---- wind: the chosen model runs (server/runs.py cache) ------------------------------------------
// A source: {id, label, model, cycle, grid {lat0, dlat, ny, lon0, dlon, nx}, fields [...], times [ms],
// frames Map(ms → Float32Array of all fields)}.
export async function loadWindSource(region, model, cycle, short, tA, tB, { onProgress, quarter = false } = {}) {
  const meta = await getFile(cacheUrl(region, `${model}/${cycle}/meta.json`)).then((r) => (r.ok ? r.json() : null));
  if (!meta) throw new Error(`${model} ${cycle} isn't downloaded`);
  const c = Date.UTC(+cycle.slice(0, 4), +cycle.slice(4, 6) - 1, +cycle.slice(6, 8), +cycle.slice(8, 10));
  const leads = Object.keys(meta.leads).map(Number).sort((a, b) => a - b);
  // the leads inside tA..tB plus one either side
  let use = leads.filter((l) => c + l * 3600e3 >= tA && c + l * 3600e3 <= tB);
  const before = leads.filter((l) => c + l * 3600e3 < tA).at(-1), after = leads.find((l) => c + l * 3600e3 > tB);
  use = [...(before != null ? [before] : []), ...use, ...(after != null ? [after] : [])];
  const frames = new Map(), G = meta.grid, n = G.ny * G.nx;
  let done = 0;
  for (let i = 0; i < use.length; i += 8) {
    await Promise.all(use.slice(i, i + 8).map(async (l) => {
      const r = await getFile(cacheUrl(region, `${model}/${cycle}/f${String(l).padStart(3, "0")}.f32`));
      if (!r.ok) return;                                           // (a missing hour: left out, never read as data)
      const buf = await r.arrayBuffer();
      if (buf.byteLength !== meta.fields.length * n * 4) return;
      frames.set(c + l * 3600e3, new Float32Array(buf));
      onProgress?.(++done, use.length);
    }));
  }
  const times = [...frames.keys()].sort((a, b) => a - b);
  // longer than the model's own step between loaded hours = a hole (1 h; GFS 3 h; ECMWF 3 h, 6 h past 144 h)
  // (the ensemble is hourly from NOAA and 3-hourly from Canada: told by the hours themselves)
  const step = Math.min(...times.slice(1).map((t, i) => t - times[i])) / 3600e3;
  const maxGap = ({ gfs: 3.5, ecmwf: 6.5, roms: 3.5, ww3: 3.5, refs: step === 3 ? 3.5 : 1.5 }[model] ?? 1.5) * 3600e3;
  const fi = Object.fromEntries(meta.fields.map((f, k) => [f, k * n]));
  // Wind and gust every 15 minutes, for the hours that have it: a second set of times, for the wind alone. The weather stays by the hour
  let fine = null;
  if (quarter && meta.quarters && ["u10", "v10", "gust"].every((f, k) => fi[f] === k * n)) {
    const F = new Map(frames);
    await Promise.all(use.filter((l) => meta.quarters[l] && frames.has(c + l * 3600e3) && frames.has(c + (l - 1) * 3600e3)).map(async (l) => {
      const r = await getFile(cacheUrl(region, `${model}/${cycle}/q${String(l).padStart(3, "0")}.f32`)).catch(() => null), b = r?.ok ? await r.arrayBuffer() : null; if (b?.byteLength !== 9 * n * 4) return;
      for (let k = 0; k < 3; k++) F.set(c + (l - 1) * 3600e3 + (k + 1) * 900e3, new Float32Array(b, k * 3 * n * 4, 3 * n));
    }));
    if (F.size > frames.size) fine = { grid: G, fi, frames: F, times: [...F.keys()].sort((a, b) => a - b), maxGap };
  }
  return { fine, maxGap, id: `${model}-${cycle}`, model, cycle, label: `${short} ${cycle.slice(8, 10)}Z ${cycle.slice(4, 6)}/${cycle.slice(6, 8)}`, grid: G, fields: meta.fields, fi, n, times, frames, cycleMs: c };
}

// One source's value of field f at (lat, lon) and time t: bilinear in space, linear in time; NaN
// outside its area or span.
function srcValue(S, f, lat, lon, k, s) {
  const p = gridValue(S, f, lat, lon, S.frames.get(S.times[k - 1])), q = gridValue(S, f, lat, lon, S.frames.get(S.times[k]));
  return p + (q - p) * s;
}
// Field f at (lat, lon) in one loaded hour A: bilinear; NaN outside the grid.
function gridValue(S, f, lat, lon, A) {
  const G = S.grid, gi = (lon - G.lon0) / G.dlon, gj = (lat - G.lat0) / G.dlat;
  if (!(gi >= 0 && gj >= 0 && gi <= G.nx - 1 && gj <= G.ny - 1)) return NaN;
  const i0 = Math.min(G.nx - 2, Math.floor(gi)), j0 = Math.min(G.ny - 2, Math.floor(gj)), a = gi - i0, b = gj - j0, off = S.fi[f];
  if (off == null) return NaN;
  const c = off + j0 * G.nx + i0;
  return A[c] * (1 - a) * (1 - b) + A[c + 1] * a * (1 - b) + A[c + G.nx] * (1 - a) * b + A[c + G.nx + 1] * a * b;
}
function srcSpan(S, t) {
  const T = S.times;
  if (T.length < 2 || t < T[0] || t > T.at(-1)) return null;
  let k = 1; while (k < T.length - 1 && T[k] < t) k++;
  if (S.maxGap && T[k] - T[k - 1] > S.maxGap) return null;      // a hole in the downloaded hours: not interpolated across
  return [k, Math.min(1, Math.max(0, (t - T[k - 1]) / (T[k] - T[k - 1])))];
}

const BLEND = 3 * 3600e3;
// The wind (and weather fields) at scene (x, y), time t from the sources in priority order.
export function makeWind(sources, proj, { scale = 1, veerDeg = 0 } = {}) {
  const cr = Math.cos(veerDeg * Math.PI / 180), sr = Math.sin(veerDeg * Math.PI / 180);
  const one = (S, lat, lon, t) => {
    const W = S.fine || S, sp = srcSpan(W, t);
    if (!sp) return null;
    const u = srcValue(W, "u10", lat, lon, ...sp), v = srcValue(W, "v10", lat, lon, ...sp);
    if (!Number.isFinite(u) || !Number.isFinite(v)) return null;
    const g = srcValue(W, "gust", lat, lon, ...sp), sp0 = Math.hypot(u, v);
    return { u, v, g: Number.isFinite(g) ? Math.max(g, sp0) : sp0 * 1.3 };
  };
  const at = (x, y, t) => {
    const ll = proj.toLatLon(x, y);
    for (let k = 0; k < sources.length; k++) {
      const S = sources[k], a = one(S, ll.lat, ll.lon, t);
      if (!a) continue;
      let r = { ...a, src: S.label, S };
      const end = Math.max(S.times.at(-1), S.runEnd || 0), N = sources.slice(k + 1).find((Q) => Q.times.length > 1 && Q.times[0] <= t && Q.times.at(-1) >= t);
      if (N && t > end - BLEND) {
        const b = one(N, ll.lat, ll.lon, t);
        if (b) { const w = (t - (end - BLEND)) / BLEND; r = { u: a.u + (b.u - a.u) * w, v: a.v + (b.v - a.v) * w, g: a.g + (b.g - a.g) * w, src: `${S.label} → ${N.label}`, S }; }
      }
      // sensitivity: stronger/lighter and veered/backed (veer: clockwise, the wind FROM further right)
      const u = (r.u * cr + r.v * sr) * scale, v = (-r.u * sr + r.v * cr) * scale;
      return { u, v, g: r.g * scale, src: r.src, S: r.S };
    }
    return null;
  };
  // The weather fields at a point from the source that gives its wind: {mslp, vis, prate, tcc, t2m, ltng}
  const wx = (x, y, t) => {
    const ll = proj.toLatLon(x, y);
    for (const S of sources) {
      const sp = srcSpan(S, t);
      if (!sp) continue;
      const out = {};
      for (const f of ["mslp", "vis", "prate", "tcc", "t2m", "ltng"]) { const v = srcValue(S, f, ll.lat, ll.lon, ...sp); if (Number.isFinite(v)) out[f] = v; }
      out.src = S.label;
      return out;
    }
    return null;
  };
  return { at, wx, tMax: Math.max(0, ...sources.map((S) => S.times.at(-1) ?? 0)), tMin: Math.min(...sources.map((S) => S.times[0] ?? Infinity)) };
}

// env for router.js. R: loadRegion(); wind: makeWind(); field: a current field or null.
// swell: a SwellField or null. shut: the squares to keep out of besides the land (avoid.js shutGrid), or null.
export function makeEnv(R, wind, field, swell = null, shut = null) {
  const land = R.land, dist = land.dist, F = R.fetchGrid;
  const cellOf = (G) => (x, y) => { const i = Math.round((x - G.x0) / G.dxy), j = Math.round((y - G.y0) / G.dxy); return i >= 0 && j >= 0 && i < G.nx && j < G.ny ? j * G.nx + i : -1; };
  const cell = cellOf(land);
  const current = (x, y, t) => (field ? field.sample(x, y, t) : null);
  const B = R.proj?.box, S0 = B ? Math.floor(B.y0 / 2) - 5 : 0, SC = B ? Array.from({ length: Math.ceil((B.y1 - B.y0) / 2) + 12 }, (_, i) => R.proj.scale((S0 + i) * 2)) : [ONE];
  return {
    // scene km per true km there, [east, north] (every 2 km of latitude: the change between is under 0.05%)
    scale: (y) => SC[Math.max(0, Math.min(SC.length - 1, Math.round(y / 2) - S0))],
    tMax: wind.tMax,
    wind, field, swell, shoals: !!shut,
    water: (x, y) => { const c = cell(x, y); return c >= 0 && land.mask[c] !== 1; },
    clear: (x, y) => { const c = cell(x, y); return c >= 0 ? dist[c] : 0; },
    // Clear enough of the shore? (Where a clearance would close the natural way through narrow
    // passes, router.legClearance eases it for that leg and says so.)
    clearOk(x, y, clearKm) { const c = cell(x, y); return c >= 0 && dist[c] >= clearKm; },
    current,
    // Distance by water to a target (km), for guiding the search (cached per target).
    // Where the boat may be: water, clear enough of the shore (narrowing in passes), or anywhere on
    // the water near a waypoint (harbors). One byte per fine cell, built once per clearance and
    // waypoint set: the router's move checks and the guide both read it.
    passMask(clearKm = 0, wps = [], ease = null) {
      if (ease) return this._ease.get(ease.key);                    // (a leg's locally eased mask: easeFor)
      const key = `${clearKm}|${wps.map((w) => `${w.x.toFixed(2)},${w.y.toFixed(2)}`).join(";")}`;
      this._pass ||= new Map();
      if (this._pass.has(key)) return this._pass.get(key);
      const m = new Uint8Array(land.nx * land.ny), R = clearKm + 1.5;
      for (let k = 0; k < m.length; k++) m[k] = land.mask[k] !== 1 && !shut?.[k] && (clearKm <= 0 || dist[k] >= clearKm) ? 1 : 0;
      if (clearKm > 0) for (const w of wps) {                         // near each waypoint: all water
        const i0 = Math.round((w.x - land.x0) / land.dxy), j0 = Math.round((w.y - land.y0) / land.dxy), r = Math.ceil(R / land.dxy);
        for (let j = Math.max(0, j0 - r); j <= Math.min(land.ny - 1, j0 + r); j++) for (let i = Math.max(0, i0 - r); i <= Math.min(land.nx - 1, i0 + r); i++) {
          const k = j * land.nx + i; if (land.mask[k] !== 1 && !shut?.[k] && (i - i0) ** 2 + (j - j0) ** 2 <= r * r) m[k] = 1;
        }
      }
      this._pass.set(key, m); if (this._pass.size > 6) this._pass.delete(this._pass.keys().next().value);
      return m;
    },
    // Where a leg has to go closer to land than clearKm (a narrow pass or inlet), found as the way
    // by water at clearance c that keeps the full clearance wherever it can (a step closer than
    // clearKm counts 1.5 times its length, so it keeps clear unless that costs much), traced from a to b; its stretches inside clearKm, away
    // from the waypoints, are the narrow places. The eased mask is the full one plus the water at
    // least c from land within 1.5 km of those stretches: the clearance holds everywhere else.
    // → {c, key, spots: [{x, y}] (the middle of each narrow stretch)} for passMask/toGo, or null.
    easeFor(a, b, clearKm, c, wps = []) {
      const full = this.passMask(clearKm, wps), low = this.passMask(c, wps), { nx, ny } = land;
      const D = waterDistance(land, b.x, b.y, (k) => low[k] === 1, (k) => (full[k] ? 1 : this.easePenalty ?? 1.5));
      let k = cell(a.x, a.y);
      if (k < 0 || !Number.isFinite(D[k])) return null;
      const path = [k];
      for (let n = 0; n < nx * ny && D[k] > 0; n++) {                // steepest descent to b
        const i = k % nx, j = (k - i) / nx; let best = k;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const a2 = i + di, b2 = j + dj; if (a2 < 0 || b2 < 0 || a2 >= nx || b2 >= ny) continue; const q = b2 * nx + a2; if (D[q] < D[best]) best = q; }
        if (best === k) break;
        path.push((k = best));
      }
      const choke = path.map((q, n) => [q, n]).filter(([q]) => !full[q]);
      if (!choke.length) return null;
      const r = Math.ceil(1.5 / land.dxy), m = Uint8Array.from(full), spots = [];
      for (const [q] of choke) {
        const i0 = q % nx, j0 = (q - i0) / nx;
        for (let j = Math.max(0, j0 - r); j <= Math.min(ny - 1, j0 + r); j++) for (let i = Math.max(0, i0 - r); i <= Math.min(nx - 1, i0 + r); i++) { const k2 = j * nx + i; if (low[k2] && (i - i0) ** 2 + (j - j0) ** 2 <= r * r) m[k2] = 1; }
      }
      // (the narrow stretches: runs along the path, split where they're more than 2 km apart)
      let run = [choke[0]];
      const flush = () => { const [q] = run[Math.floor(run.length / 2)], i = q % nx, j = (q - i) / nx; spots.push({ x: land.x0 + i * land.dxy, y: land.y0 + j * land.dxy }); };
      for (let n = 1; n < choke.length; n++) { if ((choke[n][1] - choke[n - 1][1]) * land.dxy > 2) { flush(); run = []; } run.push(choke[n]); }
      flush();
      const key = `ease|${clearKm}|${c}|${a.x.toFixed(2)},${a.y.toFixed(2)}|${b.x.toFixed(2)},${b.y.toFixed(2)}|${wps.length}`;
      this._ease ||= new Map(); this._ease.set(key, m); if (this._ease.size > 12) this._ease.delete(this._ease.keys().next().value);
      return { c, key, spots };
    },
    // Why a place on the water is shut: "shallow", "zone", or "" if it isn't
    shutAt(x, y) { const c = shut ? cell(x, y) : -1, s = c >= 0 ? shut[c] : 0; return s & 2 ? "zone" : s ? "shallow" : ""; },
    tight(x, y) { const c = shut?.tight ? cell(x, y) : -1; return c >= 0 && shut.tight[c] === 1; },
    passable(x, y, m) { const c = cell(x, y); return c >= 0 && m[c] === 1; },
    // The guide: distance by water within the passable cells, so it never leads into a pass the
    // router can't use.
    toGo(tx, ty, clearKm = 0, wps = [], ease = null) {
      const key = `${tx.toFixed(3)},${ty.toFixed(3)}|${clearKm}|${wps.map((w) => `${w.x.toFixed(2)},${w.y.toFixed(2)}`).join(";")}|${ease?.key || ""}`;
      this._togo ||= new Map();
      const pm = this.passMask(clearKm, wps, ease), ok = (k) => pm[k] === 1;
      if (!this._togo.has(key)) this._togo.set(key, waterDistance(land, tx, ty, ok));
      const D = this._togo.get(key);
      const go = (x, y) => { const c = cell(x, y); return c < 0 ? Infinity : D[c]; }, { nx, ny, x0, y0, dxy } = land;
      // The next place along the way, from any square with one: down the guide square by square, up to five, as far as a straight line stays in
      // passable water. (Steps of a fixed length jam where a channel one square wide turns a corner.) null at the end, or where there's no way
      go.next = (x, y) => {
        let k = cell(x, y), got = null; if (k < 0) return null;
        for (let n = 0; n < 5; n++) {
          const i = k % nx, j = (k - i) / nx; let best = -1, bd = Infinity;
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
            if (!di && !dj) continue; const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= ny) continue; const q = b * nx + a; if (!(D[q] < D[k])) continue;
            if (di && dj && (land.mask[j * nx + a] === 1 || land.mask[b * nx + i] === 1)) continue; const d = D[q] + (di && dj ? Math.SQRT2 : 1) * dxy; if (d < bd) { bd = d; best = q; }
          }
          if (best < 0) break; k = best; const px = x0 + (k % nx) * dxy, py = y0 + Math.floor(k / nx) * dxy, m = Math.ceil(Math.hypot(px - x, py - y) / 0.04);
          if (got) { let ok = true; for (let q = 1; q < m && ok; q++) ok = Number.isFinite(go(x + ((px - x) * q) / m, y + ((py - y) * q) / m)); if (!ok) break; }
          got = [px, py];
        }
        return got;
      };
      return go;
    },
    // (noCur: as if there were no tidal current: no drift, and the chop not changed by it)
    cond(x, y, t, noCur = false) {
      const cur = noCur ? null : current(x, y, t), cu = cur?.u || 0, cv = cur?.v || 0;
      const w = wind.at(x, y, t);
      if (!w) return null;
      const ch = F ? chopAt(F, x, y, w.u - cu, w.v - cv) : null;
      let hs = ch?.hs || 0, rating = 0;
      // The swell: whatever of the wave model's sea our own chop doesn't already account for, so the two together are
      // never less than the model's sea and the local wind's waves aren't counted twice.
      const sea = swell ? swell.hs(x, y, t) : 0, swell2 = sea > hs ? sea * sea - hs * hs : 0;
      if (ch && hs > 0 && cur) { const ru = w.u - cu, rv = w.v - cv, rm = Math.hypot(ru, rv) || 1, r = chopOnCurrent(hs, ch.tp, ru / rm, rv / rm, cu, cv); hs = r.hs; rating = r.rating; }
      const k = cell(x, y), shore = k >= 0 ? dist[k] : null;
      return { u: w.u, v: w.v, g: w.g, src: w.src, shore, cu, cv, hs, tp: ch?.tp || 0, from: ch?.fromDeg ?? ((Math.atan2(-w.u, -w.v) * 180) / Math.PI + 360) % 360, rating, swell2 };
    },
  };
}

// ---- Monte Carlo members (stage 2) -----------------------------------------------------------------
// One member's wind: the planned wind (or REFS's mean) plus a smooth random error, and/or a different
// model in each block of hours. See guide.html "Monte Carlo" for the reasoning.
//
//   error:   u' = u + σu·A(x, y, t),  v' = v + σv·B(x, y, t). σu, σv: REFS's spread of the east and north
//            components where REFS covers the time; else how far the ticked models disagree there; else a
//            spread growing with the forecast's lead (0.6 m/s + 0.035 m/s per hour, at most 3.5).
//            A and B: independent smooth Gaussian fields (mean 0, sd 1), correlated over L km and τ hours
//            (random Fourier features, precomputed on a 5 km × 1 h grid), so a member that is windier
//            than forecast stays windier over a region and for hours, as real forecast errors do.
//   mix:     each member believes one run for the whole passage: the plan's own chain, or another run for the same hours
//            (older ones, the other model), drawn equally or by age (1/σ², σ from the lead as above). With "both",
//            the random error is reduced by the runs' own differences, so the spread isn't counted twice.
//   gust:    the member's speed × the planned wind's gust factor (1.1–2.0).

export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const gauss = (r) => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());

export class SmoothNoise {
  constructor(r, box, tA, tB, Lkm = 60, tauH = 6, M = 32, direct = false) {      // (direct: worked out where asked, no grid: cheaper for a few hundred points)
    const dx = 5, nx = Math.ceil((box.x1 - box.x0) / dx) + 1, ny = Math.ceil((box.y1 - box.y0) / dx) + 1, nt = Math.ceil((tB - tA) / 3600e3) + 2;
    const kx = [], ky = [], om = [], ph = [];
    for (let m = 0; m < M; m++) { kx.push(gauss(r) / Lkm); ky.push(gauss(r) / Lkm); om.push(gauss(r) / tauH); ph.push(r() * 2 * Math.PI); }
    const norm = Math.sqrt(2 / M);
    if (direct) { Object.assign(this, { waves: { kx, ky, om, ph, M, norm }, box, tA }); return; }
    const A = new Float32Array(nx * ny * nt);
    for (let k = 0; k < nt; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = box.x0 + i * dx, y = box.y0 + j * dx; let s = 0;
      for (let m = 0; m < M; m++) s += Math.cos(kx[m] * x + ky[m] * y + om[m] * k + ph[m]);
      A[(k * ny + j) * nx + i] = s * norm;
    }
    Object.assign(this, { A, nx, ny, nt, dx, box, tA });
  }
  at(x, y, t) {
    if (this.waves) { const { kx, ky, om, ph, M, norm } = this.waves, h = (t - this.tA) / 3600e3; let s = 0; for (let m = 0; m < M; m++) s += Math.cos(kx[m] * x + ky[m] * y + om[m] * h + ph[m]); return s * norm; }
    const { nx, ny, nt, dx, box, A } = this;
    const fi = Math.min(nx - 1.001, Math.max(0, (x - box.x0) / dx)), fj = Math.min(ny - 1.001, Math.max(0, (y - box.y0) / dx)), fk = Math.min(nt - 1.001, Math.max(0, (t - this.tA) / 3600e3));
    const i = Math.floor(fi), j = Math.floor(fj), k = Math.floor(fk), a = fi - i, b = fj - j, c = fk - k;
    const v = (kk) => { const o = (kk * ny + j) * nx + i; return (A[o] * (1 - a) + A[o + 1] * a) * (1 - b) + (A[o + nx] * (1 - a) + A[o + nx + 1] * a) * b; };
    return v(k) * (1 - c) + v(k + 1) * c;
  }
}

// One source's field f at (x, y) scene km and time t, or NaN.
export function sampleSource(S, f, proj, x, y, t) {
  const sp = srcSpan(S, t);
  if (!sp) return NaN;
  const ll = proj.toLatLon(x, y);
  return srcValue(S, f, ll.lat, ll.lon, ...sp);
}
const lead = (S, t) => (t - S.cycleMs) / 3600e3;
const growth = (h) => Math.min(3.5, 0.6 + 0.035 * Math.max(0, h));

// Random errors in east and north make the wind stronger on average than what they were added to (5 kt with 4.4 kt either way averages
// 7.2 kt), most in light air: the days would sail too fast and motor too little. How far to turn the speed down again, so that over many days it
// averages the forecast's own (m/s; the direction isn't touched). In a near calm the days average about 1.5 kt: a forecast of no wind
// is seldom exactly right.
// The mean of speed s with errors of sd each way (Rice's distribution), with e^-z·I0(z) and e^-z·I1(z) by Abramowitz & Stegun 9.8.
export function meanSpeed(s, sd) {
  if (!(sd > 1e-6)) return s;
  const z = (s * s) / (4 * sd * sd), P = (c, t) => c.reduceRight((a, k) => a * t + k, 0); let i0, i1;
  if (z < 3.75) { const t = (z / 3.75) ** 2, e = Math.exp(-z); i0 = e * P([1, 3.5156229, 3.0899424, 1.2067492, 0.2659732, 0.0360768, 0.0045813], t); i1 = e * z * P([0.5, 0.87890594, 0.51498869, 0.15084934, 0.02658733, 0.00301532, 0.00032411], t); }
  else { const t = 3.75 / z, q = Math.sqrt(z); i0 = P([0.39894228, 0.01328592, 0.00225319, -0.00157565, 0.00916281, -0.02057706, 0.02635537, -0.01647633, 0.00392377], t) / q; i1 = P([0.39894228, -0.03988024, -0.00362018, 0.00163801, -0.01031555, 0.02282967, -0.02895312, 0.01787654, -0.00420059], t) / q; }
  return sd * Math.sqrt(Math.PI / 2) * ((1 + 2 * z) * i0 + 2 * z * i1);
}
const CALM = 0.77;                                                  // (m/s: 1.5 kt)
export const levelled = (s, sd) => Math.min(1, Math.hypot(s, CALM) / Math.max(1e-6, meanSpeed(s, sd)));

// extra: other runs for the same hours (older ones, the other model), beside the plan's own chain (sources).
export function makeMemberWind(sources, refs, proj, mc, tA, tB, extra = []) {
  const base = makeWind(sources, proj), r = rng(mc.seed * 2654435761 + 12345);
  const noisy = mc.method !== "mix", mixing = mc.method !== "refs";
  const N = () => new SmoothNoise(r, proj.box, tA, tB, mc.Lkm || 60, mc.tauH || 6, 32, !!mc.direct);
  const NA = noisy ? N() : null, NB = noisy ? N() : null;
  // The run this member believes for the whole passage: the plan's chain or one of the others that cover its middle.
  const tm = mc.tMid ?? (tA + tB) / 2, covers = (S) => S.times.length > 1 && S.times[0] <= tm && S.times.at(-1) >= tm;
  const first = sources.find(covers) || sources[0], sig = (S) => { const s = growth(lead(S, tm)) + (S.grid.dlat > 0.1 && lead(S, tm) < 72 ? 0.5 : 0); return 1 / (s * s); };
  const cand = mixing ? [{ S: first, wind: base, plan: true }, ...extra.filter(covers).map((S) => ({ S, wind: makeWind([S, ...sources], proj) }))] : [];
  for (const c of cand) c.w = mc.weights === "equal" ? 1 : sig(c.S);
  const sum = cand.reduce((a, c) => a + c.w, 0); let pick = null;
  if (cand.length > 1) { let u = r() * sum, k = 0; while (k < cand.length - 1 && (u -= cand[k].w) > 0) k++; pick = cand[k]; }
  const one = (S, x, y, t) => { const u = sampleSource(S, "u10", proj, x, y, t), v = sampleSource(S, "v10", proj, x, y, t); return Number.isFinite(u) && Number.isFinite(v) ? { u, v } : null; };
  const all = [...sources, ...extra];
  const sigma = (x, y, t, S0) => {
    if (refs && refs.times[0] <= t && refs.times.at(-1) >= t) {
      const su = sampleSource(refs, "su", proj, x, y, t), sv = sampleSource(refs, "sv", proj, x, y, t);
      if (Number.isFinite(su) && Number.isFinite(sv)) return [su, sv, "REFS spread"];
    }
    const vals = all.map((S) => one(S, x, y, t)).filter(Boolean), g = growth(S0 ? lead(S0, t) : 24);
    if (vals.length >= 2) {
      const mu = vals.reduce((a, c) => a + c.u, 0) / vals.length, mv = vals.reduce((a, c) => a + c.v, 0) / vals.length;
      const su = Math.sqrt(vals.reduce((a, c) => a + (c.u - mu) ** 2, 0) / (vals.length - 1)), sv = Math.sqrt(vals.reduce((a, c) => a + (c.v - mv) ** 2, 0) / (vals.length - 1));
      return [Math.max(su, g * 0.5), Math.max(sv, g * 0.5), "model spread"];
    }
    return [g, g, "lead-time spread"];
  };
  const at = (x, y, t) => {
    const b = base.at(x, y, t);
    if (!b) return null;
    let u = b.u, v = b.v, src = b.src, vu = 0, vv = 0;
    if (mc.centre === "refs" && refs) { const q = one(refs, x, y, t); if (q) { u = q.u; v = q.v; src = refs.label + " mean"; } }
    if (pick) {
      const W = cand.map((c) => (c.plan ? b : c.wind.at(x, y, t)) || b), mu = W.reduce((a, q, k) => a + q.u * cand[k].w, 0) / sum, mv = W.reduce((a, q, k) => a + q.v * cand[k].w, 0) / sum;
      W.forEach((q, k) => { vu += (cand[k].w / sum) * (q.u - mu) ** 2; vv += (cand[k].w / sum) * (q.v - mv) ** 2; });
      const q = W[cand.indexOf(pick)]; u += q.u - b.u; v += q.v - b.v; if (!pick.plan) src = pick.S.label;
    }
    // (the runs' differences are part of the forecast's spread, so the random error makes up the rest of it, at least half)
    if (noisy) { const [su, sv] = sigma(x, y, t, b.S), left = (s, k) => Math.sqrt(Math.max(0.25 * s * s, s * s - k)); const eu = left(su, vu), ev = left(sv, vv), k = levelled(Math.hypot(u, v), Math.sqrt((eu * eu + ev * ev) / 2)); u = k * (u + eu * NA.at(x, y, t)); v = k * (v + ev * NB.at(x, y, t)); }
    const sp0 = Math.hypot(b.u, b.v), gf = sp0 > 1 ? Math.min(2, Math.max(1.1, b.g / sp0)) : 1.3;
    return { u, v, g: Math.hypot(u, v) * gf, src: `${src} (member ${mc.seed})`, S: b.S };
  };
  return { at, wx: base.wx, tMax: base.tMax, tMin: base.tMin, sigma, run: pick ? pick.S.label : null };
}
