// Environment and Climate Change Canada's forecasts from its map server GeoMet, as server/geomet.py reads them for the local app
// (tests/geomet.test.mjs holds the two together). A request names a layer, a run, an hour, a box and a size, and gets one small NetCDF file.
// Data Source: Environment and Climate Change Canada, under its Data Services End-use Licence.
import { get } from "./decode.js?v=20270102055014";
import { parseNetcdf } from "./netcdf.js?v=20270102055014";
import { fill } from "./fill.js?v=20270102055014";

export const URL_ = "https://geo.weather.gc.ca/geomet?service=WCS&version=2.0.1&request=GetCoverage&format=image/netcdf&subsettingcrs=EPSG:4326";
const H = 3600e3, z = (t) => `${new Date(t).toISOString().slice(0, 19)}Z`;

// Cell centers on whole steps, `margin` degrees past the region
export function grid(B, [dy, dx], margin) {
  const down = (v, s) => Math.floor(v / s + 1e-9), up = (v, s) => Math.ceil(v / s - 1e-9);
  const j0 = down(B.latMin - margin, dy), j1 = up(B.latMax + margin, dy), i0 = down(B.lonMin - margin, dx), i1 = up(B.lonMax + margin, dx);
  return { lat0: j0 * dy, dlat: dy, ny: j1 - j0 + 1, lon0: i0 * dx, dlon: dx, nx: i1 - i0 + 1 };
}
export const inner = (A, B) => ({ latMin: Math.max(A.latMin, B.latMin), latMax: Math.min(A.latMax, B.latMax), lonMin: Math.max(A.lonMin, B.lonMin), lonMax: Math.min(A.lonMax, B.lonMax) });
export function url(layer, c, lead, g) {
  const f = (v) => v.toFixed(4);
  return `${URL_}&coverageid=${layer}&subset=x(${f(g.lon0 - g.dlon / 2)},${f(g.lon0 + (g.nx - 0.5) * g.dlon)})&subset=y(${f(g.lat0 - g.dlat / 2)},${f(g.lat0 + (g.ny - 0.5) * g.dlat)})&SCALESIZE=x(${g.nx}),y(${g.ny})&TIME=${z(c + lead * H)}&DIM_REFERENCE_TIME=${z(c)}`;
}
// The newest run whose last hour is there, from the layer's own list of times → its start, ms
export function newest(xml, last) {
  const span = (k) => xml.match(new RegExp(`<Dimension name="${k}"[^>]*>([^<]+)<`))[1].split("/"), end = Date.parse(span("time")[1]), runs = span("reference_time");
  const c = Date.parse(runs.length === 3 ? runs[1] : runs.at(-1));
  return (end - c) / H < last ? end - last * H : c;                  // (still being posted: the one before is whole)
}
export async function latest(m) {
  const r = await get(`https://geo.weather.gc.ca/geomet?service=WMS&version=1.3.0&request=GetCapabilities&layer=${m.probe}`, { tries: 2, ms: 40000 }); if (!r) throw new Error("GeoMet has no such forecast");
  return newest(await r.text(), m.leads(0).at(-1));
}
// A file's one field, row 0 south, blank cells NaN
export function field(buf, g) {
  if (new TextDecoder().decode(new Uint8Array(buf, 0, Math.min(3, buf.byteLength))) !== "CDF") throw new Error(`GeoMet: ${(new TextDecoder().decode(buf).match(/<ogc:ServiceException[^>]*>([^<]*)/)?.[1] || "no data").split("/").at(-1).trim().slice(0, 120)}`);
  const V = parseNetcdf(buf), la = V.lat.data, k = Object.keys(V).find((q) => V[q].dims.length >= 2), [ny, nx] = V[k].dims.slice(-2), a = V[k].data;
  if (ny !== g.ny || nx !== g.nx) throw new Error(`GeoMet sent ${ny} by ${nx}, not ${g.ny} by ${g.nx}`);
  const out = new Float64Array(ny * nx), up = la.at(-1) > la[0];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const v = a[(up ? j : ny - 1 - j) * nx + i]; out[j * nx + i] = Math.abs(v) > 1e6 ? NaN : v; }
  return out;
}
// What GeoMet calls things → our fields and units
export function fields(m, raw, g) {
  const out = {}, map = (a, f) => a.map(f), R = Math.PI / 180;
  if (m.id === "hrdps") {
    if (raw.WSPD && raw.WD) { out.u10 = map(raw.WSPD, (s, k) => -s * Math.sin(raw.WD[k] * R)); out.v10 = map(raw.WSPD, (s, k) => -s * Math.cos(raw.WD[k] * R)); }
    for (const [f, n, k] of [["gust", "gust", 1], ["mslp", "PN", 0.01], ["vis", "vis", 0.001], ["prate", "RT", 3600], ["tcc", "NT", 1], ["t2m", "TT", 1]]) if (raw[n]) out[f] = map(raw[n], (v) => v * k);
  } else if (m.id === "refs") Object.assign(out, { wspd: raw.mean, sspd: raw.std, su: raw.std, sv: raw.std });
  else if (m.id === "ww3") {                                           // (0 height: land)
    const wet = (a) => fill(map(a, (v, k) => (raw.hs[k] > 0 ? v : NaN)), g.ny, g.nx, 6);
    Object.assign(out, { hs: wet(raw.hs), sh: wet(raw.sh), sp: wet(raw.sp), sx: wet(map(raw.sh, (h, k) => h * Math.sin(raw.dir[k] * R))), sy: wet(map(raw.sh, (h, k) => h * Math.cos(raw.dir[k] * R))) });
  }
  return out;
}
// Field a on grid g at grid `to`'s points: bilinear, NaN past its edge or by a blank cell
export function finer(a, g, to) {
  const out = new Float64Array(to.ny * to.nx).fill(NaN), e = 1e-6;
  for (let q = 0; q < to.ny; q++) {
    const y = (to.lat0 + q * to.dlat - g.lat0) / g.dlat; if (y < -e || y > g.ny - 1 + e) continue;
    const j = Math.min(g.ny - 2, Math.max(0, Math.floor(y))), v = y - j;
    for (let p = 0; p < to.nx; p++) {
      const x = (to.lon0 + p * to.dlon - g.lon0) / g.dlon; if (x < -e || x > g.nx - 1 + e) continue;
      const i = Math.min(g.nx - 2, Math.max(0, Math.floor(x))), u = x - i, k = j * g.nx + i;
      out[q * to.nx + p] = (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + g.nx] * (1 - u) + a[k + g.nx + 1] * u) * v;
    }
  }
  return out;
}
// One hour → {got: {field: values}, grid, bytes}
export async function hour(m, rg, c, lead, want, ask = get) {
  const G = grid(rg.bbox, m.step, m.margin), lost = []; let bytes = 0;
  const one = async (layer, g, must = true) => {
    for (let k = 0; ; k++) {                                            // (an error comes as a page of text, not a status)
      try { const r = await ask(url(layer, c, lead, g), { tries: 3 }); if (!r) throw new Error("GeoMet hasn't this hour"); const b = await r.arrayBuffer(); bytes += b.byteLength; return field(b, g); }
      catch (e) { if (!must && (lead === 0 || k === 2)) { if (lead) lost.push(layer); return null; } if (k === 2) throw e; await new Promise((r) => setTimeout(r, 1000 + 2000 * k)); }
    }
  };
  if (m.id === "roms") {                                                 // currents: the 500 m model where it reaches, the 2 km one elsewhere
    const g2 = grid(rg.bbox, m.coarse, m.margin), g5 = grid(inner(rg.bbox, m.fineBox), m.step, 0), got = {}, wet = (a) => a.map((v) => (v === 0 ? NaN : v));      // (land comes as exactly 0)
    for (const [f, L] of Object.entries(m.fields)) {
      const a = finer(fill(wet(await one(L[1], g2)), g2.ny, g2.nx, 2), g2, G), b = fill(wet(await one(L[0], g5)), g5.ny, g5.nx, 1), j0 = Math.round((g5.lat0 - G.lat0) / G.dlat), i0 = Math.round((g5.lon0 - G.lon0) / G.dlon);
      for (let j = 0; j < g5.ny; j++) for (let i = 0; i < g5.nx; i++) { const v = b[j * g5.nx + i]; if (Number.isFinite(v)) a[(j + j0) * G.nx + i + i0] = v; }
      got[f] = a;
    }
    return { got, grid: G, bytes };
  }
  const raw = {};
  for (const [name, [layer, our]] of Object.entries(m.layers)) if (our === "*" || want.includes(our)) { const a = await one(layer, G, our === "*"); if (a) raw[name] = a; }
  return { got: fields(m, raw, G), grid: G, bytes, lost };
}
