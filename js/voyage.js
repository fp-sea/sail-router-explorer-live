// A planned passage as something to watch: where the boat is, how she's going and what the sea and sky are like, every few minutes, for a program that
// draws it (Sail Route Visualizer, a project of its own). This file's format is the whole of what the two share: change it by adding, and count the
// version up only when an old reader would be misled. Times are in seconds since 1970, directions in degrees true, null where nothing is known.
import { sunAt, moonAt } from "./sun.js?v=20270102055014";

export const FORMAT = "sail-router-voyage", FORMAT_VERSION = 1;
export const UNITS = { t: "s since 1970, UTC", lat: "deg", lon: "deg", directions: "deg true", heading: "way the bow points", cog: "way she goes over the ground", speeds: "kn", leeway: "deg, + to starboard", heel: "deg, upright 0",
  angles: "deg off the bow, + to starboard", wind_from: "way it blows from", current_to: "way it flows to", heights: "m, significant", periods: "s", swell_from: "way it comes from", cloud: "% of the sky", rain: "mm an hour", visibility: "km", temperature: "deg C", pressure: "hPa", altitude: "deg above the horizon", lit: "0 to 1" };
const KT = 1.943844, rad = Math.PI / 180, wrap = (a) => ((a % 360) + 360) % 360;
const n = (v, k = 1) => (v != null && Number.isFinite(v) ? Math.round(v * 10 ** k) / 10 ** k : null), from = (u, v) => wrap(Math.atan2(-u, -v) / rad), toward = (u, v) => wrap(Math.atan2(u, v) / rad);
const between = (a, b, f) => (Number.isFinite(a) && Number.isFinite(b) ? a + (b - a) * f : Number.isFinite(a) && f < 0.5 ? a : Number.isFinite(b) && f >= 0.5 ? b : null);

// The plan at a time: what changes smoothly is drawn between its neighbors, what doesn't (tack, engine, sails) is the stretch's own
export function moment(pts, t) {
  let k = pts.findIndex((p) => p.t >= t); if (k < 0) k = pts.length - 1; if (k === 0) return { ...pts[0], t };
  const a = pts[k - 1], b = pts[k], f = Math.min(1, Math.max(0, (t - a.t) / Math.max(1, b.t - a.t))), o = { ...b, t };
  for (const q of ["lat", "lon", "u", "v", "g", "cu", "cv", "hs", "sea", "sh", "sp", "mslp", "vis", "prate", "tcc", "t2m", "ltng"]) o[q] = between(a[q], b[q], f);
  return o;
}

// legs: [{kind, motor, a, b}]; marks: [{tag, name, lat, lon, t}]; look(p) → { aws, awa, tws, twa, sails, heel } of a moment, from the planner's own instruments
export function packVoyage({ title, region, tz, magvar, app = "", boat, sources = {}, pts, legs, marks, look = () => ({}), noWind = false, notes = [], everyMin = 5, made = Date.now() }) {
  const t0 = pts[0].t, t1 = pts.at(-1).t, step = Math.max(1, everyMin) * 60e3, T = new Set([t0, t1, ...marks.map((m) => m.t)]); for (let t = t0; t < t1; t += step) T.add(t);
  const s = (t) => Math.round(t / 1000), steps = [...T].filter((t) => t >= t0 && t <= t1).sort((a, b) => a - b).map((t) => {
    const p = moment(pts, t), q = look(p) || {}, i = legs.findIndex((l) => t < l.b.t), sun = sunAt(t, p.lat, p.lon), moon = moonAt(t, p.lat, p.lon), still = !!p.hold;
    return { t: s(t), lat: n(p.lat, 6), lon: n(p.lon, 6), leg: i < 0 ? legs.length - 1 : i, doing: still ? "waiting" : p.motorSail ? "motor-sailing" : p.motor || noWind ? "motoring" : "sailing",
      heading: still ? null : n(p.h ?? p.cog, 0), cog: still ? null : n(p.cog ?? p.h, 0), sog: still ? 0 : n(p.sog), stw: still ? 0 : n(p.bsp), leeway: p.motor || p.lee == null ? 0 : n(Math.abs(p.lee) * ((p.twa ?? 0) < 0 ? 1 : -1)), sails: q.sails || null, heel: n(q.heel, 0),
      wind: noWind ? null : { from: n(from(p.u, p.v), 0), speed: n(Math.hypot(p.u, p.v) * KT), gust: n(p.g * KT) }, true_wind: noWind ? null : { angle: n(q.twa, 0), speed: n(q.tws) }, apparent: noWind ? null : { angle: n(q.awa, 0), speed: n(q.aws) },
      current: p.noCur ? null : { to: n(toward(p.cu || 0, p.cv || 0), 0), speed: n(Math.hypot(p.cu || 0, p.cv || 0) * KT) },
      sea: noWind ? null : { height: n(p.sea ?? p.hs, 2), wind_wave: n(p.hs, 2), swell: p.sh ? { height: n(p.sh, 2), period: n(p.sp), from: n(p.sd, 0) } : null },
      sky: { cloud: n(p.tcc, 0), rain: n(p.prate), visibility: n(p.vis), temperature: n(p.t2m), pressure: n(p.mslp), lightning: (p.ltng || 0) > 0.05 }, sun: { altitude: n(sun.alt), bearing: n(sun.az) }, moon: { altitude: n(moon.alt), bearing: n(moon.az), lit: n(moon.lit, 2) } };
  });
  return { format: FORMAT, version: FORMAT_VERSION, made: s(made), app, title, region, tz, magnetic_variation: magvar, forecast: !noWind, boat, sources, units: UNITS, depart: s(t0), arrive: s(t1),
    marks: marks.map((m) => ({ tag: m.tag, name: m.name, lat: n(m.lat, 6), lon: n(m.lon, 6), t: s(m.t) })), legs: legs.map((l, i) => ({ from: i, to: i + 1, kind: l.kind, ...(l.down ? { downwind: true } : {}), engine: !!l.motor, start: s(l.a.t), end: s(l.b.t) })), steps, notes,
    caution: "A forecast drawn as a picture, not a chart: not for navigation." };
}
