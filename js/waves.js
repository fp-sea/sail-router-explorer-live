// From Wind Volume Explorer web/model/waves.js (2026-10-02): fetch-limited chop.
// Chop (local wind waves) from the model's 10 m wind and the fetch: how far the wind has blown
// over open water to reach each point (pipeline/ground/fetch.py, 16 directions).
//
// Fetch-limited growth, the JONSWAP relations as the US Army Corps of Engineers' Coastal
// Engineering Manual gives them (CEM 2002, II-2, eqs. II-2-36; deep water):
//   u*² = C_D U10²,  C_D = 0.001 (1.1 + 0.035 U10)
//   g Hm0 / u*² = 4.13e-2 (g F / u*²)^1/2        capped at 211.5 (fully developed)
//   g Tp  / u*  = 0.751   (g F / u*²)^1/3        capped at 239.8
//   duration-limited: the wind has blown for t: effective fetch
//   g F_e / u*² = 5.23e-3 (g t / u*)^3/2  (CEM II-2-38); the smaller of F and F_e is used
// Assumptions: steady wind for the chosen duration (default 12 h),
// deep water, no swell, no currents (tidal currents in the Strait and Puget Sound steepen or
// flatten chop a lot), and the wind at each point standing in for the wind along the fetch.

const G = 9.80665;
export const DURATION = { value: 12 * 3600 };            // the "wind has blown for" setting (s), shared by the layer, probe and inspector

// One point: U10 (m/s), fetch (m), wind duration (s; Infinity = fetch-limited only) → {hs (m), tp (s), limited}.
export function chop(u10, fetchM, durationS = Infinity) {
  if (!(u10 > 0.5) || !(fetchM > 0)) return { hs: 0, tp: 0 };
  const cd = 0.001 * (1.1 + 0.035 * u10), us2 = cd * u10 * u10, us = Math.sqrt(us2);
  const fe = Number.isFinite(durationS) ? 5.23e-3 * ((G * durationS) / us) ** 1.5 * us2 / G : Infinity;
  const limited = fe < fetchM ? "duration" : "fetch";
  const x = (G * Math.min(fetchM, fe)) / us2;
  const hs = Math.min(4.13e-2 * Math.sqrt(x), 211.5) * us2 / G;
  const tp = Math.min(0.751 * Math.cbrt(x), 239.8) * us / G;
  return { hs, tp, limited };
}
export const wavelength = (tp) => (G * tp * tp) / (2 * Math.PI);   // deep water, m

export class FetchGrid {
  // meta: ground.json "fetch" block; data: Uint16Array (0.1 km), [dir][ny][nx].
  constructor(meta, data) { Object.assign(this, meta); this.data = data; }
  // Fetch (km) at scene (x, y) for wind FROM `fromDeg`, interpolated between the two nearest
  // direction bins; 0 on land, NaN off the grid.
  at(x, y, fromDeg) {
    const i = Math.round((x - this.x0) / this.dxy), j = Math.round((y - this.y0) / this.dxy);
    if (i < 0 || j < 0 || i >= this.nx || j >= this.ny) return NaN;
    const step = 360 / this.ndir, f = ((((fromDeg % 360) + 360) % 360) / step), k0 = Math.floor(f) % this.ndir, k1 = (k0 + 1) % this.ndir, w = f - Math.floor(f);
    const n = this.nx * this.ny, c = j * this.nx + i, a = this.data[k0 * n + c], b = this.data[k1 * n + c];
    if (a === 0 && b === 0) return 0;                            // land
    return ((1 - w) * a + w * b) / 10;
  }
}

// Chop at a point from the wind (u east, v north, m/s): {hs, tp, fetchKm, fromDeg} or null (land/off grid).
export function chopAt(fetch, x, y, u, v, durationS = DURATION.value) {
  const spd = Math.hypot(u, v);
  if (!Number.isFinite(spd)) return null;
  const fromDeg = ((Math.atan2(-u, -v) * 180) / Math.PI + 360) % 360, fk = fetch.at(x, y, fromDeg);
  if (!(fk > 0)) return null;
  return { ...chop(spd, fk * 1000, durationS), fetchKm: fk, fromDeg, u10: spd };
}

