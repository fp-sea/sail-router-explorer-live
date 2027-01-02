// One forecast hour, from the source's public bucket to the region's grid, as server/grib.py does it: the index, only the wanted
// messages by byte range, decoded, winds turned to true east/north, cut to the region. Runs in leadworker.js (and in Node for tests).
import { decodeMessage } from "./grib2.js?v=20270102055014";
import { LambertGrid } from "./lambert.js?v=20270102055014";
import { MercatorGrid } from "./mercator.js?v=20270102055014";
import { QUARTER, model, copies, fieldKind, orderFields, CUT } from "./models.js?v=20270102055014";
import { APP, BASE } from "../region.js?v=20270102055014";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// A GET with retries. → Response, or null for a file that isn't there. (ECMWF's bucket answers 503 when busy: try again.)
// (A server that has just given nothing in all its tries gets two a file for the next 5 minutes, so one that's down doesn't hold a plan up.)
const down = new Map();
// No signal, by the look of it: two servers out of reach within seconds. For the next 15 s each file is tried once, without retries. (Once, not never:
// two overloaded servers look the same from here, and then the backups must still be asked.)
const lost = new Map(), offline = () => globalThis.navigator?.onLine === false, noSignal = () => [...lost.values()].filter((t) => Date.now() - t < 15e3).length >= 2;
export const resting = (host) => Date.now() - (down.get(host) || 0) < 300e3, hostOf = (url) => { const u = new URL(url), q = u.pathname.endsWith("/get/") && u.searchParams.get("u"); return new URL(q || url).hostname; };      // (the app's own pass-through: the server behind it)
// The addresses of one file, best first: a server that has just failed goes last
export const inOrder = (copies) => [...copies.filter((q) => !resting(hostOf(q.url))), ...copies.filter((q) => resting(hostOf(q.url)))];
export async function get(url, { range = null, tries = 6, ms = 90000 } = {}) {
  let last; const host = hostOf(url);
  if (resting(host)) tries = Math.min(tries, 2);
  const shy = host === "nomads.ncep.noaa.gov";      // (a 403 there is "you ask too often", not "not posted")
  for (let k = 0; k < tries; k++) {
    if (offline() || (k && noSignal())) throw new Error(`no connection to ${host}`);
    try {
      const r = await fetch(url, { headers: range ? { Range: `bytes=${range[0]}-${range[1] ?? ""}` } : {}, signal: AbortSignal.timeout(ms) });
      if (r.status === 404 || (r.status === 403 && !shy)) return null;
      if (r.ok) { down.delete(host); lost.clear(); return r; }
      last = `HTTP ${r.status}`;
    } catch (e) { last = e.name === "TimeoutError" ? "no answer" : "no connection"; if (last === "no connection") lost.set(host, Date.now()); }
    if (k < tries - 1 && !noSignal()) await wait(Math.min(15000, 800 * 2 ** k) * (0.7 + 0.6 * Math.random()));
  }
  down.set(host, Date.now()); throw new Error(`${last} from ${host}`);
}

// → {field: [start, end inclusive | null]}
export function ranges(format, text, wanted) {
  const out = {};
  if (format === "ecmwf") {
    for (const l of text.split("\n")) {
      let j; try { j = JSON.parse(l); } catch { continue; }
      for (const [f, p] of Object.entries(wanted)) if (j.param === p && j.levtype === "sfc" && !out[f]) out[f] = [j._offset, j._offset + j._length - 1];
    }
    return out;
  }
  const lines = text.split("\n").filter((l) => l.trim()), off = lines.map((l) => +l.split(":")[1]);
  for (const [f, p] of Object.entries(wanted)) { const rx = new RegExp(p), i = lines.findIndex((l) => rx.test(l)); if (i >= 0) out[f] = [off[i], i + 1 < off.length ? off[i + 1] - 1 : null]; }
  return out;
}

async function messages(url, rng, tries) {
  const items = Object.entries(rng).sort((a, b) => a[1][0] - b[1][0]), groups = [];
  for (const it of items) { const g = groups.at(-1), e = g?.at(-1)[1][1]; if (g && e != null && it[1][0] === e + 1) g.push(it); else groups.push([it]); }
  const out = {}; let bytes = 0;
  await Promise.all(groups.map(async (g) => {
    const a = g[0][1][0], b = g.at(-1)[1][1], r = await get(url, { range: [a, b], tries });
    if (!r) throw new Error("file not posted");
    const buf = new Uint8Array(await r.arrayBuffer()); bytes += buf.length;
    for (const [f, [s, e]] of g) { const m = buf.subarray(s - a, e == null ? buf.length : e - a + 1); if (m[0] !== 0x47 || m[1] !== 0x52) throw new Error(`${f}: not a GRIB message`); out[f] = m; }
  }));
  return [out, bytes];
}

export const convert = (f, v) => (f === "mslp" ? v / 100 : f === "vis" ? v / 1000 : f === "prate" ? v * 3600 : f === "t2m" ? v - 273.15 : v);

// Where the region's grid points fall in the model's grid: {grid, at(k) → [i, j, angle]} worked out once per model grid.
const targets = new Map();
export function target(g, region, kind) {
  const key = [region.region, kind, g.tpl, g.ni, g.nj, g.la1, g.lo1].join();
  if (targets.has(key)) return targets.get(key);
  let T;
  if (kind === "global") {
    const B = region.bbox, m = 0.3 + 1e-9, d = g.di, lat0 = Math.ceil((B.latMin - m) / d) * d, lon0 = Math.ceil((B.lonMin - m) / d) * d, ny = Math.floor((B.latMax + m - lat0) / d) + 1, nx = Math.floor((B.lonMax + m - lon0) / d) + 1;
    const n = ny * nx, I = new Float64Array(n), J = new Float64Array(n);
    for (let k = 0; k < n; k++) { I[k] = Math.round((((lon0 + (k % nx) * d - g.lo1) % 360) + 360) % 360 / d) % g.ni; J[k] = Math.round((g.la1 - (lat0 + Math.floor(k / nx) * d)) / d); }
    T = { grid: { lat0, dlat: d, ny, lon0, dlon: d, nx }, I, J, A: null };
  } else {
    const G = region.hiresGrid, P = g.tpl === 30 ? new LambertGrid(g) : new MercatorGrid(g), n = G.ny * G.nx, I = new Float64Array(n), J = new Float64Array(n), A = g.tpl === 30 ? new Float64Array(n) : null;
    P.check();
    for (let k = 0; k < n; k++) { const p = P.ij(G.lat0 + Math.floor(k / G.nx) * G.dlat, G.lon0 + (k % G.nx) * G.dlon); I[k] = p.i; J[k] = p.j; if (A) A[k] = P.turnAt(p.i, p.j); }
    T = { grid: { lat0: G.lat0, dlat: G.dlat, ny: G.ny, lon0: G.lon0, dlon: G.dlon, nx: G.nx }, I, J, A };
  }
  targets.set(key, T);
  return T;
}
function sample(T, g, v) {
  const n = T.I.length, out = new Float32Array(n), ni = g.ni, nj = g.nj;
  for (let k = 0; k < n; k++) {
    const x = T.I[k], y = T.J[k];
    if (!(x >= 0 && y >= 0 && x <= ni - 1 && y <= nj - 1)) { out[k] = NaN; continue; }
    const i = Math.min(ni - 2, Math.floor(x)), j = Math.min(nj - 2, Math.floor(y)), a = x - i, b = y - j, c = j * ni + i;
    out[k] = a === 0 && b === 0 ? v[c] : v[c] * (1 - a) * (1 - b) + v[c + 1] * a * (1 - b) + v[c + ni] * (1 - a) * b + v[c + ni + 1] * a * b;
  }
  return out;
}

// {field: message} → {grid, got: [fields], data: Float32Array of every field of the model, NaN where there's none}
export function decodeLead(msgs, m, region) {
  const F = {}; let grid = null, A = null;
  for (const [f, msg] of Object.entries(msgs)) {
    const { grid: g, values } = decodeMessage(msg), T = target(g, region, m.kind);
    if (f === "tcc") { let hi = -Infinity; for (const v of values) if (v > hi) hi = v; if (hi <= 1.01 && m.idx === "ecmwf") for (let k = 0; k < values.length; k++) values[k] *= 100; }
    F[f] = sample(T, g, values); grid = T.grid; A = g.tpl === 30 && g.uvGrid ? T.A : A;
    if (["mslp", "vis", "prate", "t2m"].includes(f)) for (let k = 0; k < F[f].length; k++) F[f][k] = convert(f, F[f][k]);
  }
  if (A) for (let k = 0; k < A.length; k++) {                       // along the grid's axes → true east and north
    const c = Math.cos(A[k]), s = Math.sin(A[k]);
    if (F.u10 && F.v10) { const u = F.u10[k], v = F.v10[k]; F.u10[k] = c * u + s * v; F.v10[k] = -s * u + c * v; }
    if (F.su && F.sv) { const u = F.su[k] ** 2, v = F.sv[k] ** 2; F.su[k] = Math.sqrt(u * c * c + v * s * s); F.sv[k] = Math.sqrt(u * s * s + v * c * c); }
  }
  const order = orderFields(m), n = grid.ny * grid.nx, data = new Float32Array(order.length * n).fill(NaN);
  order.forEach((f, i) => F[f] && data.set(F[f], i * n));
  return { grid, got: Object.keys(F).sort(), data };
}

// A file of several messages → {field: message}, by each one's numbers (models.js CUT)
export function split(buf, fields) {
  const out = {}, dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  for (let a = 0; a + 16 < buf.length;) {
    if (dv.getUint32(a) !== 0x47524942) throw new Error("not a GRIB file");
    const n = dv.getUint32(a + 12); let p = a + 16, id = null;
    while (p < a + n - 4 && !id) { if (buf[p + 4] === 4) id = [buf[a + 6], buf[p + 9], buf[p + 10], buf[p + 22]].join(); p += dv.getUint32(p); }
    for (const f of fields) if (CUT[f][2] === id && !out[f]) out[f] = buf.subarray(a, a + n);
    a += n;
  }
  return out;
}
export const CUT_DOWN = "NOAA's cut-to-area service";
async function cutLead(m, c, L, fields, region) {
  let msgs; const want = fields.filter((f) => m.fields[f]);
  try {
    const r = await get(`${BASE}get/?u=${encodeURIComponent(m.cut(c, L, want, region.bbox))}`, { tries: 3, ms: 40000 }), buf = r && new Uint8Array(await r.arrayBuffer());
    if (!buf) throw new Error("no file"); msgs = split(buf, want); if (!msgs.u10 || !msgs.v10) throw new Error("no wind in it");
    return { ...decodeLead(msgs, m, region), bytes: buf.length };
  } catch (e) { throw new Error(`${CUT_DOWN}: hour ${L}, ${e.message}`); }
}

// The same for a file of several times: {minute → {field: message}}, of values at a moment only (the averages over 15 minutes beside them are left out)
export function splitTimes(buf, fields) {
  const out = {}, dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  for (let a = 0; a + 16 < buf.length;) {
    if (dv.getUint32(a) !== 0x47524942) throw new Error("not a GRIB file");
    const n = dv.getUint32(a + 12); let p = a + 16; while (p < a + n - 4 && buf[p + 4] !== 4) p += dv.getUint32(p);
    const f = p < a + n - 4 && dv.getUint16(p + 7) === 0 && fields.find((q) => CUT[q][2] === [buf[a + 6], buf[p + 9], buf[p + 10], buf[p + 22]].join()), unit = buf[p + 17];
    if (f && unit < 2) { const t = dv.getUint32(p + 18) * (unit ? 60 : 1); (out[t] ||= {})[f] ||= buf.subarray(a, a + n); }
    a += n;
  }
  return out;
}
// The quarters of the hour that ends at L: wind and gust at 45, 30 and 15 minutes before it, one after another → {data, grid, bytes}
export async function quarters({ model: id, cycle, lead: L, region }) {
  const m = model(id, region.domain || "conus"), c = new Date(cycle), T = [45, 30, 15].map((b) => L * 60 - b); let M = {}, bytes = 0;
  if (m.quarter.cut) {
    const r = await get(`${BASE}get/?u=${encodeURIComponent(m.cut(c, L, QUARTER, region.bbox, true))}`, { tries: 2, ms: 40000 }), buf = r && new Uint8Array(await r.arrayBuffer());
    if (!buf) throw new Error("no file"); bytes = buf.length; M = splitTimes(buf, QUARTER);
  } else {
    const want = Object.fromEntries(T.flatMap((t) => [[`u10@${t}`, `:UGRD:10 m above ground:${t} min fcst:`], [`v10@${t}`, `:VGRD:10 m above ground:${t} min fcst:`], [`gust@${t}`, `:GUST:surface:${t} min fcst:`]])), u = m.quarter.url(c, L);
    const r = await get(`${u}.idx`, { ms: 30000, tries: 2 }); if (!r) throw new Error("no file"); const [got, n] = await messages(u, ranges("ncep", await r.text(), want), 2); bytes = n;
    for (const [k, msg] of Object.entries(got)) { const [f, t] = k.split("@"); (M[t] ||= {})[f] = msg; }
  }
  let data = null, grid = null;
  T.forEach((t, k) => {
    if (!QUARTER.every((f) => M[t]?.[f])) throw new Error(`no wind at ${t} min`); const d = decodeLead(M[t], m, region), n = d.grid.ny * d.grid.nx, order = orderFields(m);
    grid = d.grid; data ||= new Float32Array(9 * n); QUARTER.forEach((f, i) => data.set(d.data.subarray(order.indexOf(f) * n, (order.indexOf(f) + 1) * n), (k * 3 + i) * n));
  });
  return { data, grid, bytes };
}

// One hour of a run, fetched and decoded. region: its settings (region.json)
export async function lead({ model: id, cycle, lead: L, fields, region, whole = false }) {
  const m = model(id, region.domain || "conus"), c = new Date(cycle), by = {}, msgs = {}; let bytes = 0;
  if (APP && m.cut && !whole) return cutLead(m, c, L, fields, region);
  for (const f of fields) if (m.fields[f]) { const [k, p] = fieldKind(m, f); (by[k] ||= {})[f] = p; }
  for (const [kind, wanted] of Object.entries(by)) {
    const must = kind === "main" || kind === "mean", C = inOrder(copies(m, c, L, kind)); let why = null, done = false, absent = false;
    // One server after another, each with its own index: the copies aren't always laid out alike
    for (const [k, q] of C.entries()) try {
      const tries = k < C.length - 1 ? 2 : 6, r = await get(q.idx, { ms: 30000, tries }); if (!r) { absent = true; continue; }
      const rng = ranges(m.idx, await r.text(), wanted);
      if (must && !(rng.u10 && rng.v10)) throw new Error(`hour ${L}: no wind in the file`);
      const [got, n] = await messages(q.url, rng, tries); Object.assign(msgs, got); bytes += n; done = true; break;
    } catch (e) { why ||= e; }
    if (!done && why && !absent) throw why;
    if (!done && must) throw new Error(`hour ${L} isn't posted`);
  }
  return { ...decodeLead(msgs, m, region), bytes };
}
