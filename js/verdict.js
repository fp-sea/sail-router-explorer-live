// The Summary's first line (how hard the passage looks), the last check on a finished plan, and a channel's many short bends as one row.
// Pure: figures in, figures and plain words out.
import { areasOn } from "./avoid.js?v=20270102055014";
const KT = 1.943844, FT = 3.281, NM = 1.852, H = 3600e3;

// How hard it looks by the forecast, whatever the skipper's own limits allow: a limit set high must not make a hard day look mild.
//   easy: gusts under 15 kt, chop under 2 ft, swell under 6 ft, no wind against current; demanding: gusts of 25, chop of 4 ft, swell of 9 ft or dangerous wind against current; the rest is moderate
export function verdict(pts, { dark = false, darkOut = false } = {}) {
  const P = pts.filter((p) => Number.isFinite(p.u)); if (P.length < 2) return null;
  const top = (f) => Math.max(0, ...P.map((p) => f(p) || 0)), gust = top((p) => p.g * KT), chop = top((p) => p.hs * FT), swell = top((p) => p.sh * FT), rating = top((p) => p.rating);
  const level = gust >= 25 || chop >= 4 || swell >= 9 || rating >= 2 ? "demanding" : gust < 15 && chop < 2 && swell < 6 && !rating ? "easy" : "moderate";
  const say = [`gusts to ${Math.round(gust)} kt`, `chop to ${chop.toFixed(1)} ft`, swell >= 3 && `swell to ${Math.round(swell)} ft`, rating >= 2 ? "dangerous wind against current" : rating >= 1 && "some steep chop", darkOut && dark ? "leaves and arrives in the dark" : dark ? "arrives in the dark" : darkOut && "leaves in the dark"].filter(Boolean);
  return { level, gust, chop, swell, rating, text: `<b>${{ easy: "Looks easy", moderate: "Looks moderate", demanding: "Looks demanding" }[level]}</b> by this forecast: ${say.join(", ")}.` };
}

// How far a line runs over the land squares, km, leaving out the harbors at its two ends (smaller than the grid)
export function overLand({ land, proj }, line, ends = 0.28) {
  const P = line.map((p) => proj.toXY(p.lat, p.lon)), legs = [], A = P[0], Z = P.at(-1);
  for (let n = 1; n < P.length; n++) {
    const a = P[n - 1], b = P[n], km = Math.hypot(b.x - a.x, b.y - a.y), m = Math.max(1, Math.ceil(km / 0.02)); let dry = 0;
    for (let k = 0; k < m; k++) {
      const u = (k + 0.5) / m, x = a.x + (b.x - a.x) * u, y = a.y + (b.y - a.y) * u; if (Math.hypot(x - A.x, y - A.y) < ends || Math.hypot(x - Z.x, y - Z.y) < ends) continue;
      const i = Math.round((x - land.x0) / land.dxy), j = Math.round((y - land.y0) / land.dxy); if (i >= 0 && j >= 0 && i < land.nx && j < land.ny && land.mask[j * land.nx + i] === 1) dry += km / m;
    }
    legs.push(dry);
  }
  return legs;
}
// The last check on a finished plan, worked out again from the legs themselves, not from how they were found.
// legs: [{kind, a: {lat, lon, t}, b}], t0, t1 (ms), R: the charts (land, proj), zones: the no-go zones. → what's wrong, in words; [] when nothing is
export function proof({ legs, t0, t1, R = null, zones = [], name = (k) => `Leg ${k + 1}` }) {
  const out = [], gap = (a, b) => Math.hypot((a.lat - b.lat) * 60, (a.lon - b.lon) * 60 * Math.cos(a.lat * Math.PI / 180));
  legs.forEach((l, k) => {
    if (!(l.b.t >= l.a.t)) out.push(`${name(k)} ends before it begins`);
    if (k && (Math.abs(l.a.t - legs[k - 1].b.t) > 60e3 || gap(l.a, legs[k - 1].b) > 0.05)) out.push(`${name(k)} doesn't begin where and when the one before it ends`);
  });
  if (legs.length && (Math.abs(legs[0].a.t - t0) > 60e3 || Math.abs(legs.at(-1).b.t - t1) > 60e3)) out.push("the legs' times don't add up to the passage");
  if (R && legs.length) {
    const line = [legs[0].a, ...legs.map((l) => l.b)];
    overLand(R, line).forEach((km, k) => { if (km > 0.1) out.push(`${name(k)} crosses ${(km / NM).toFixed(2)} nm of land`); });      // (under 100 m is the corner of a 200 m square)
    legs.forEach((l, k) => { for (const z of l.kind === "hold" ? [] : areasOn({ areas: { list: zones.map((q) => ({ ...q, level: "closed" })) }, proj: R.proj }, [R.proj.toXY(l.a.lat, l.a.lon), R.proj.toXY(l.b.lat, l.b.lon)])) out.push(`${name(k)} crosses your no-go zone ${z.name || ""}`.trim()); });
  }
  return out;
}

// Runs of short legs that only follow a channel round: [{from, to (leg numbers, 0…), nm, h}], each of at least `least` legs of at most `most` nm
export function bends(legs, { most = 0.5, least = 4 } = {}) {
  const out = []; let a = -1; const short = (l) => l && l.kind !== "hold" && l.kind !== "beat" && l.nm <= most;
  for (let k = 0; k <= legs.length; k++) {
    if (short(legs[k])) { if (a < 0) a = k; continue; }
    if (a >= 0 && k - a >= least) { const Q = legs.slice(a, k); out.push({ from: a, to: k - 1, nm: Q.reduce((s, l) => s + l.nm, 0), h: (Q.at(-1).b.t - Q[0].a.t) / H }); } a = -1;
  }
  return out;
}

// What belongs to the boat and her skipper, not to a region: one set, used in every region.
export const HERS = ["boat", "eff", "tackS", "minAws", "kite", "motorKn", "fuelGph", "airFt", "minDepth", "maxGust"];
// The first time: from each region's own settings, this region's first, and the careful side of any that differ: the tallest mast, the deepest water, the lowest gust limit
export function hersFrom(here, others) {
  const out = {}, all = [here, ...others]; for (const f of HERS) { const v = all.map((s) => s?.[f]).find((x) => x != null && x !== ""); if (v != null) out[f] = v; }
  const n = (f) => all.map((s) => s?.[f]).filter((x) => x != null && x !== "" && Number.isFinite(+x)).map(Number);
  if (n("airFt").length) out.airFt = String(Math.max(...n("airFt"))); if (n("minDepth").length) out.minDepth = String(Math.max(...n("minDepth"))); if (n("maxGust").length) out.maxGust = String(Math.min(...n("maxGust")));
  return out;
}
