// The sums behind the guide's demos: small made-up cases, worked out with the app's own code wherever it has any. No page code here
// (demos.js draws them), so the tests can check them.
import { makeBoat, BUILTIN } from "./polars.js?v=20270102055014";
import { boatMove, planRoute } from "./router.js?v=20270102055014";
import { legPlans } from "./legs.js?v=20270102055014";
import { SmoothNoise, rng } from "./env.js?v=20270102055014";
import { quant, Z } from "./compare.js?v=20270102055014";
import { chop } from "./waves.js?v=20270102055014";
import { chopOnCurrent } from "./currents.js?v=20270102055014";

const KT = 1.943844, R = Math.PI / 180, H = 3600e3, TIDE = 12.42;
export const boatOf = (key, o = {}) => makeBoat(BUILTIN[key], { efficiency: 100, minAws: 4, motorKn: BUILTIN[key].motorKn, lwl: BUILTIN[key].lwl, ...o });

// Holding a line across a current. set: which way it flows, ° clockwise from the line. → {crab (° to point, + clockwise), sog, drift1h (nm off the line in an hour if you only point at the mark)} or null when it can't be held
export function steer(stw, kn, set) {
  const across = kn * Math.sin(set * R), along = kn * Math.cos(set * R); if (Math.abs(across) >= stw) return null;
  const crab = -Math.asin(across / stw) / R, sog = stw * Math.cos(crab * R) + along;
  return sog > 0.05 ? { crab, sog, drift1h: Math.abs(across) } : null;
}
// Along a tidal channel: hours to go nm at stw kn, leaving `leave` hours after slack, with a current of max·sin (fair first). null if not there in 24 h
export function tideRun(nm, stw, max, leave) {
  let d = 0; const dt = 1 / 60;
  for (let t = 0; t < 24; t += dt) { d += (stw + max * Math.sin((2 * Math.PI * (leave + t + dt / 2)) / TIDE)) * dt; if (d >= nm) return t + dt; }
  return null;
}
// A made-up tide-gate station, in the shape gates.js reads: slack at hour 0, then flood, slack, ebb …
export function gateStation(max, hours = 26) {
  const ev = []; for (let k = 0, h = 0; h <= hours; k++, h = (k * TIDE) / 4) ev.push(k % 2 ? { t: h * H, v: k % 4 === 1 ? max : -max, type: k % 4 === 1 ? "flood" : "ebb" } : { t: h * H, v: 0, type: "slack" });
  return { name: "Example Narrows", ev, flood: 0, ebb: 180 };
}
// Which run covers what, for the usual age of the newest finished run (hours ahead of now it still reaches). leave, hours: from now → {wind: [{name, ext, a, b}], refs, cur}
export const REACH = { salish: [["HRRR", 16], ["HRRR extended", 43], ["RRFS extended", 78], ["ECMWF", 226]], hawaii: [["RRFS", 15], ["RRFS extended", 78], ["ECMWF", 226]], refs: 52, sscofs: 65 };
export function runsFor(region, leave, hours) {
  const out = [], end = leave + hours; let at = leave;
  for (const [name, r] of REACH[region]) { if (r <= at) continue; const b = Math.min(end, r); out.push({ name, a: at, b }); at = b; if (at >= end) break; }
  return { wind: out, end, refs: Math.max(0, Math.min(end, REACH.refs) - leave) / hours, cur: Math.max(0, Math.min(end, REACH.sscofs) - leave) / hours };
}
// The boat at every angle in one wind (north wind, so heading = wind angle): sail and engine speeds, and the best angles for getting up- and downwind
export function boatAt(boat, tws, hsM = 0, motorSail = true) {
  const c = { u: 0, v: -tws / KT, cu: 0, cv: 0, hs: hsM, from: 0 }, o = { currents: false, motorSail }, rows = [];
  for (let a = 0; a <= 180; a += 2.5) rows.push({ a, sail: boatMove(boat, c, a, o).bsp, motor: boatMove(boat, c, a, o, true).bsp });
  const top = (f) => rows.reduce((q, r) => (f(r) > f(q) ? r : q)), up = top((r) => r.sail * Math.cos(r.a * R)), down = top((r) => -r.sail * Math.cos(r.a * R));
  return { rows, up: { a: up.a, vmg: up.sail * Math.cos(up.a * R) }, down: { a: down.a, vmg: -down.sail * Math.cos(down.a * R) }, at: (a) => ({ sail: boatMove(boat, c, a, o).bsp, motor: boatMove(boat, c, a, o, true).bsp }) };
}
// Wind waves (wind kt, fetch nm, 12 h of it) meeting a current (kn, + with them)
export function seaOn(kt, nm, kn) { const w = chop(kt / KT, nm * 1852, 12 * 3600); return { ...w, ...chopOnCurrent(w.hs, w.tp, 1, 0, kn / KT, 0), hs0: w.hs, L0: (9.80665 * w.tp ** 2) / (2 * Math.PI) }; }

// Made-up water, 36 km from start to mark: an island in the way and a stream to one side of it
export const SEA = { A: { x: 0, y: 0 }, B: { x: 36, y: 0 }, island: { x: 18, y: 0, r: 3.2 }, stream: { y0: 4.5, y1: 10 }, box: { x0: -4, x1: 40, y0: -13, y1: 13 } };
export function toySea({ from = 90, kt = 12, stream = 0 }) {
  const { island: I, stream: S } = SEA, d = (x, y) => Math.hypot(x - I.x, y - I.y) - I.r, cur = (y) => (y > S.y0 && y < S.y1 ? stream / KT : 0), u = (-Math.sin(from * R) * kt) / KT, v = (-Math.cos(from * R) * kt) / KT;
  // the shortest way by water: straight, or along the island's edge between the two points where a line just touches it
  const way = (x, y, tx, ty, r) => {
    const a = Math.hypot(x - I.x, y - I.y), b = Math.hypot(tx - I.x, ty - I.y), L = Math.hypot(tx - x, ty - y); if (a < r) return Infinity;
    const f = Math.max(0, Math.min(1, ((I.x - x) * (tx - x) + (I.y - y) * (ty - y)) / (L * L || 1))); if (b <= r || Math.hypot(x + (tx - x) * f - I.x, y + (ty - y) * f - I.y) >= r) return L;
    const turn = Math.acos(Math.max(-1, Math.min(1, ((x - I.x) * (tx - I.x) + (y - I.y) * (ty - I.y)) / (a * b)))) - Math.acos(r / a) - Math.acos(r / b);
    return Math.sqrt(a * a - r * r) + Math.sqrt(b * b - r * r) + r * Math.max(0, turn);
  };
  return { tMax: 4 * 86400e3, cond: (x, y) => ({ u, v, g: (kt * 1.3) / KT, cu: cur(y), cv: 0, hs: 0, tp: 0, from, rating: 0 }), current: (x, y) => ({ u: cur(y), v: 0 }), water: (x, y) => d(x, y) > 0, clear: d,
    passMask: (c) => ({ c }), passable: (x, y, m) => d(x, y) > (m?.c || 0), toGo: (tx, ty, c = 0) => (x, y) => way(x, y, tx, ty, I.r + c) };
}
// The app's own search and straight legs on it → {hours, fronts: [[{x, y}]], pts, plans, curve}
export async function planToy(o) {
  const env = toySea(o), boat = boatOf("psc37", { minAws: 0 }), opts = { dtMin: 10, dhDeg: 5, currents: true, motor: false, limits: { clearKm: 0.37 } }, wps = [SEA.A, SEA.B], fronts = [];
  const r = await planRoute(env, boat, opts, wps, 0, { onProgress: ({ front }) => fronts.push(front.map((p) => ({ x: p.x, y: p.y }))) });
  if (!r.ok) return { ok: false, reason: r.reason };
  const q = legPlans(env, boat, opts, r, wps, { maxLegs: 8 });
  return { ok: true, hours: r.pts.at(-1).t / H, pts: r.pts, fronts, plans: q.plans, curve: q.curve };
}

const BOX = { x0: 0, x1: 50, y0: 0, y1: 1 };
// n made-up days of a 50 km passage at 5.5 kn, the wind out by sd kt in patches L km across: each day's minutes
export function patchDays(L, sd, n = 200, seed = 7) {
  const r = rng(seed), K = 50, out = [];
  for (let d = 0; d < n; d++) { const f = new SmoothNoise(r, BOX, 0, 1, L, 6, 32, true); let t = 0; for (let k = 0; k < K; k++) t += 1 / 1.852 / Math.max(1.5, 5.5 + 0.15 * sd * f.at(k + 0.5, 0, t * H)); out.push(t * 60); }
  return out;
}
export const summary = (a) => ({ p10: quant(a, 0.1), p50: quant(a, 0.5), p90: quant(a, 0.9) });
const gauss = (r) => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length, sdOf = (a) => { const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / Math.max(1, a.length - 1)); };
// Is plan B quicker than A by `gain` min? Days differ by `day` min, the plans by `own` min on the same day. The same days for both, and different days for each: mean difference (− is quicker) and its standard error
export function twoPlans(gain, n, day = 25, seed = 1, own = 6) {
  const r = rng(seed * 7919 + 13), base = Array.from({ length: n }, () => day * gauss(r)), A = base.map((b) => 360 + b), B = base.map((b) => 360 + b - gain + own * gauss(r)), C = base.map(() => 360 + day * gauss(r) - gain + own * gauss(r));
  const d = B.map((b, i) => b - A[i]), same = { mean: mean(d), se: sdOf(d) / Math.sqrt(n) }, apart = { mean: mean(C) - mean(A), se: Math.sqrt((sdOf(A) ** 2 + sdOf(C) ** 2) / n) };
  for (const q of [same, apart]) q.pick = -q.mean > Math.max(5, Z * q.se);                     // (the app's rule: 5 minutes, and 2.5 standard errors)
  return { same, apart };
}
// The share worked out from n days, `reps` times over, when the truth is p
export function shares(p, n, reps = 80, seed = 3) { const r = rng(seed); return Array.from({ length: reps }, () => { let k = 0; for (let i = 0; i < n; i++) if (r() < p) k++; return k / n; }); }

// Under engine from A to B on the same sea by way of one waypoint, y km to the side of the island: {h, nm, land} (land: a leg crosses the island)
export function viaTime(y, stream, stw = 6) {
  const { A, B, island: I, stream: S } = SEA, W = { x: (A.x + B.x) / 2, y }; let h = 0, km = 0, land = false;
  for (const [p, q] of [[A, W], [W, B]]) {
    const L = Math.hypot(q.x - p.x, q.y - p.y), n = 200, ux = (q.x - p.x) / L, uy = (q.y - p.y) / L; km += L;
    for (let i = 0; i < n; i++) { const f = (i + 0.5) / n, x = p.x + (q.x - p.x) * f, yy = p.y + (q.y - p.y) * f, c = yy > S.y0 && yy < S.y1 ? stream : 0; if (Math.hypot(x - I.x, yy - I.y) < I.r) land = true; h += L / n / 1.852 / (c * ux + Math.sqrt(stw * stw - (c * uy) ** 2)); }
  }
  return { h, nm: km / 1.852, land };
}
