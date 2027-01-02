// How far off the wind forecast has been lately: runs of the same model made as far ahead as the plan's, on the last few days at the same hours,
// against what NOAA's stations measured. On demand only. Observations: the Weather Service's API (it keeps about a week, and web pages may read it).
import { quant } from "./compare.js?v=20270102055014";

const H = 3600e3, DAY = 24 * H, KT = 1.943844;
// Buoys measure at about 4 m; forecasts are for 10 m. Over water, in neutral air, 10 m has about 9% more (log profile, roughness 0.2 mm)
export const BUOY = Math.log(10 / 0.0002) / Math.log(4 / 0.0002);

// The days to look at: the plan's middle hours, moved back whole days until they're past. run: the plan's own {cycleMs}
export function checkDays(cycleMs, mid, now, { days = 3, half = 1.5 * H, back = 6 } = {}) {
  const out = [];
  for (let d = 1; d <= 14 && out.length < days; d++) { const a = mid - half - d * DAY, b = mid + half - d * DAY; if (b < now - H && a > now - back * DAY) out.push({ cycleMs: cycleMs - d * DAY, t0: a, t1: b }); }
  return out;
}
// The API's answer → [{t, u, v}] m/s, toward. Calm has no direction; readings it marks as bad are left out
export function readings(json) {
  return (json?.features || []).map(({ properties: p }) => {
    const s = p?.windSpeed, d = p?.windDirection?.value, k = /km_h/.test(s?.unitCode || "") ? 1 / 3.6 : 1; if (s?.value == null || /[XQ]/.test(s.qualityControl || "") || (d == null && s.value > 0)) return null;
    const r = ((d || 0) * Math.PI) / 180, w = s.value * k; return { t: Date.parse(p.timestamp), u: -w * Math.sin(r), v: -w * Math.cos(r) };
  }).filter((q) => q && Number.isFinite(q.t));
}
// The mean of the readings within 20 minutes of t: {u, v, s (mean speed)}, or null
export function around(R, t, by = 1) {
  const N = R.filter((q) => Math.abs(q.t - t) <= H / 3), n = N.length; if (!n) return null;
  const m = (f) => (by * N.reduce((a, q) => a + f(q), 0)) / n; return { u: m((q) => q.u), v: m((q) => q.v), s: m((q) => Math.hypot(q.u, q.v)) };
}
// pairs: [{id, name, day, f: {u, v}, o: {u, v, s}}] (m/s) → knots: per station and overall {n, f, o (mean speeds), bias, miss (sd each way, east and north
// taken together: what the Monte Carlo calls the wind error)}, and how many days there are
export function score(pairs) {
  const sum = (P) => { const n = P.length, a = (f) => (KT * P.reduce((q, p) => q + f(p), 0)) / n; return { n, f: a((p) => Math.hypot(p.f.u, p.f.v)), o: a((p) => p.o.s), bias: a((p) => Math.hypot(p.f.u, p.f.v) - p.o.s), miss: KT * Math.sqrt(P.reduce((q, p) => q + (p.f.u - p.o.u) ** 2 + (p.f.v - p.o.v) ** 2, 0) / (2 * n)) }; };
  if (!pairs.length) return null;
  const by = new Map(); for (const p of pairs) by.set(p.id, [...(by.get(p.id) || []), p]);
  const days = new Map(); for (const p of pairs) days.set(p.day, [...(days.get(p.day) || []), p]);
  const list = [...by.values()].map((P) => ({ id: P[0].id, name: P[0].name, km: P[0].km, ...sum(P) }));
  return { all: sum(pairs), typical: quant(list.map((s) => s.miss), 0.5), list, days: [...days].map(([day, P]) => ({ day, ...sum(P) })) };
}
export async function observed(id, t0, t1) {
  const z = (t) => new Date(t).toISOString().slice(0, 19) + "Z", r = await fetch(`https://api.weather.gov/stations/${id}/observations?start=${z(t0 - H / 2)}&end=${z(t1 + H / 2)}&limit=200`, { headers: { Accept: "application/geo+json" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${id}: ${r.status}`);
  return readings(await r.json());
}
