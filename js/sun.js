// Sun and moon for planning: rise, set, twilights, moon phase. Simplified formulas (NOAA/Meeus): the sun within a minute or
// two, the moon within a few minutes, at these latitudes.
//   sunTimes(ms, lat, lon): ms any instant on the day wanted, best its local noon → {rise, set, noon,
//     civil: {dawn, dusk}, nautical: {dawn, dusk}} (ms; a twilight that doesn't happen: null), or null (polar day or night)
//   moonTimes(a, b, lat, lon) → {rises: [ms], sets: [ms], upAtStart}  ·  moonPhase(ms) → {lit (0–1), age (days), name, waxing}

const rad = Math.PI / 180, DAY = 86400000;
const toJ = (ms) => ms / DAY + 2440587.5;
const fromJ = (j) => (j - 2440587.5) * DAY;

export function sunTimes(ms, lat, lon) {
  const lw = -lon;                                             // longitude west positive
  const n = Math.round(toJ(ms) - 2451545 - 0.0009 - lw / 360);
  const jStar = 2451545 + 0.0009 + lw / 360 + n;               // mean solar noon
  const M = (357.5291 + 0.98560028 * (jStar - 2451545)) % 360;
  const C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad);
  const L = (M + C + 180 + 102.9372) % 360;
  const jTransit = jStar + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * L * rad);
  const dec = Math.asin(Math.sin(L * rad) * Math.sin(23.4397 * rad));
  // half the time the sun spends above an altitude (days): −0.833° its upper limb on the horizon, with refraction
  const half = (alt) => { const c = (Math.sin(alt * rad) - Math.sin(lat * rad) * Math.sin(dec)) / (Math.cos(lat * rad) * Math.cos(dec)); return c < -1 || c > 1 ? null : Math.acos(c) / rad / 360; };
  const w = half(-0.833);
  if (w == null) return null;
  const tw = (alt) => { const h = half(alt); return { dawn: h == null ? null : fromJ(jTransit - h), dusk: h == null ? null : fromJ(jTransit + h) }; };
  return { rise: fromJ(jTransit - w), set: fromJ(jTransit + w), noon: fromJ(jTransit), civil: tw(-6), nautical: tw(-12) };
}

// The moon's main terms (Meeus ch. 47, the largest): longitude, latitude (°), distance (km), and the sun's longitude
function moonPos(ms) {
  const d = toJ(ms) - 2451545, s = (x) => Math.sin(x * rad), c = (x) => Math.cos(x * rad);
  const L = 218.3164 + 13.17639648 * d, D = 297.8502 + 12.19074912 * d, M = 357.5291 + 0.98560028 * d, m = 134.9634 + 13.06499295 * d, F = 93.2721 + 13.22935024 * d;
  const lon = L + 6.289 * s(m) + 1.274 * s(2 * D - m) + 0.658 * s(2 * D) + 0.214 * s(2 * m) - 0.186 * s(M) - 0.114 * s(2 * F) + 0.059 * s(2 * D - 2 * m) + 0.057 * s(2 * D - M - m) + 0.053 * s(2 * D + m) + 0.046 * s(2 * D - M) - 0.041 * s(M - m) - 0.035 * s(D) - 0.030 * s(M + m);
  const lat = 5.128 * s(F) + 0.281 * s(m + F) + 0.278 * s(m - F) + 0.173 * s(2 * D - F) + 0.055 * s(2 * D - m + F) + 0.046 * s(2 * D - m - F) + 0.033 * s(2 * D + F);
  const dist = 385001 - 20905 * c(m) - 3699 * c(2 * D - m) - 2956 * c(2 * D) - 570 * c(2 * m);
  const sun = 280.4665 + 0.98564736 * d + 1.915 * s(M) + 0.02 * s(2 * M);
  return { lon, lat, dist, sun, d };
}
// The moon's altitude above the horizon it rises at (°): refraction, its half-width and parallax taken off
function moonAlt(ms, lat, lon) {
  const p = moonPos(ms), e = 23.4393 * rad, l = p.lon * rad, b = p.lat * rad;
  const ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l)), dec = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
  const H = (280.46062 + 360.98564737 * p.d + lon) * rad - ra, par = Math.asin(6378.14 / p.dist) / rad;
  return Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(H)) / rad - (0.7275 * par - 0.567);
}
// Where they stand in the sky at a moment: altitude and true bearing (°). sunAt's altitude is the sun's middle, with no refraction; moonAt's as moonAlt
const sky = (d, l, b, lat, lon) => {
  const e = 23.4393 * rad, ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l)), dec = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l)), H = (280.46062 + 360.98564737 * d + lon) * rad - ra, f = lat * rad;
  return { alt: Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H)) / rad, az: ((Math.atan2(-Math.sin(H) * Math.cos(dec), Math.cos(f) * Math.sin(dec) - Math.sin(f) * Math.cos(dec) * Math.cos(H)) / rad) + 360) % 360 };
};
export const sunAt = (ms, lat, lon) => { const p = moonPos(ms); return sky(p.d, p.sun * rad, 0, lat, lon); };
export const moonAt = (ms, lat, lon) => { const p = moonPos(ms); return { az: sky(p.d, p.lon * rad, p.lat * rad, lat, lon).az, alt: moonAlt(ms, lat, lon), lit: moonPhase(ms).lit }; };
export function moonTimes(a, b, lat, lon) {
  const rises = [], sets = [], step = 10 * 60e3; let p = moonAlt(a, lat, lon); const upAtStart = p > 0;
  for (let t = a; t < b; t += step) {
    const n = Math.min(b, t + step), q = moonAlt(n, lat, lon);
    if (p > 0 !== q > 0) (q > 0 ? rises : sets).push(t + ((n - t) * p) / (p - q));
    p = q;
  }
  return { rises, sets, upAtStart };
}
const NAMES = ["new moon", "waxing crescent", "first quarter", "waxing gibbous", "full moon", "waning gibbous", "last quarter", "waning crescent"];
export function moonPhase(ms) {
  const p = moonPos(ms), el = (((p.lon - p.sun) % 360) + 360) % 360, lit = (1 - Math.cos(el * rad) * Math.cos(p.lat * rad)) / 2;
  // the four named moments: within about a day; between them, crescent or gibbous
  const q = Math.round(el / 90) % 4, near = Math.abs(((el - q * 90 + 540) % 360) - 180) < 7;
  return { lit, age: (el / 360) * 29.5306, waxing: el < 180, name: near ? NAMES[q * 2] : NAMES[Math.floor(el / 90) * 2 + 1] };
}
