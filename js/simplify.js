// A plain version of the optimal route: legs a helmsman (or an autopilot in track/navigation mode)
// can follow, timed again in the same conditions, so the cost of the simplification is known.
//
// The optimal track (positions every time step, over the ground) bends with every change in wind and
// current — detail the models can't place reliably and nobody steers. Here:
//   1. Beats: a stretch where the boat tacks back and forth (two or more tacks without a long leg
//      between) becomes ONE leg, "beat to X, ~N tacks": the tacks depend on wind shifts on the day, so
//      they aren't waypoints. Its time is the optimal track's own.
//   2. Holds (waiting for the tide) stay as they are.
//   3. Everything else is reduced by Douglas–Peucker to the fewest straight lines within tolKm of the
//      track (a line kept only if it stays on passable water), then legs shorter than minKm are merged
//      into their neighbors where the merged line is still clear and within 2 × tolKm (and so are
//      neighbors within 20° of each other). A change
//      between sailing and motoring is not a turn by itself.
//   4. The straight legs are sailed again from the start: the boat steers to make good each leg's line
//      against the cross-set (as an autopilot in track mode does), at the polar speed for that heading
//      (or motoring where the optimal track motored); a leg that can't be held under sail keeps the
//      optimal track's time for that stretch.
// → {pts, turns: [{x, y, t, i}], legs: [{kind: "leg"|"beat"|"hold", tacks, steer (mean heading °T),
//    motor, a, b}], minutes (vs optimal), tolKm}

import { boatMove } from "./router.js?v=20270102055014";
import { ONE } from "./geo.js?v=20270102055014";

const KNKM = 1.852 / 3600, rad = Math.PI / 180;
const wrap = (a) => ((a % 360) + 360) % 360;
const signedDiff = (a, b) => ((a - b + 540) % 360) - 180;
const meanDir = (hs) => { let x = 0, y = 0; for (const h of hs) { x += Math.sin(h * rad); y += Math.cos(h * rad); } return wrap(Math.atan2(x, y) / rad); };

function dp(pts, a, b, tol, ok, keep) {
  let far = -1, fd = 0;
  const A = pts[a], B = pts[b], L = Math.hypot(B.x - A.x, B.y - A.y) || 1e-9;
  for (let i = a + 1; i < b; i++) {
    const d = Math.abs((B.x - A.x) * (A.y - pts[i].y) - (A.x - pts[i].x) * (B.y - A.y)) / L;
    if (d > fd) { fd = d; far = i; }
  }
  if (far < 0 || (fd <= tol && ok(A, B))) return;
  keep.add(far);
  dp(pts, a, far, tol, ok, keep);
  dp(pts, far, b, tol, ok, keep);
}
const devMax = (P, a, b) => { const A = P[a], B = P[b], L = Math.hypot(B.x - A.x, B.y - A.y) || 1e-9; let m = 0; for (let i = a + 1; i < b; i++) m = Math.max(m, Math.abs((B.x - A.x) * (A.y - P[i].y) - (A.x - P[i].x) * (B.y - A.y)) / L); return m; };

export function simplifyRoute(env, boat, opts, route, { tolKm = 0.46, minKm = 2.78, stepS = 120 } = {}) {
  const P = route.pts;
  if (!P || P.length < 3) return null;
  // (a straight leg may come within 0.05 nm of shore: the full clearance closes narrow passes like Rich
  // Passage, where the router itself eased it, and then no line there could ever be straightened)
  const pm = env.passMask ? env.passMask(Math.min(opts.limits?.clearKm || 0, 0.093), route.wps || []) : null;
  const ok = (A, B) => {
    const d = Math.hypot(B.x - A.x, B.y - A.y), n = Math.max(1, Math.ceil(d / 0.1));
    for (let k = 1; k < n; k++) { const x = A.x + ((B.x - A.x) * k) / n, y = A.y + ((B.y - A.y) * k) / n; if (pm ? !env.passable(x, y, pm) : !env.water(x, y)) return false; }
    return true;
  };
  const isTack = (i) => i > 0 && !P[i].m?.motor && !P[i].m?.hold && !P[i - 1].m?.hold && !P[i - 1].m?.motor && P[i - 1].side && P[i].side && P[i].side !== P[i - 1].side;
  // 1. stretches: beats (tack sequences), holds, and the rest
  const tacks = []; for (let i = 1; i < P.length; i++) if (isTack(i)) tacks.push(i);
  const spans = [];                                   // [a, b, kind, nTacks]
  for (let k = 0; k < tacks.length;) {                 // tacks less than ~3 legs of 2 nm apart form a beat
    let j = k; while (j + 1 < tacks.length && Math.hypot(P[tacks[j + 1]].x - P[tacks[j]].x, P[tacks[j + 1]].y - P[tacks[j]].y) < 2 * minKm) j++;
    if (j > k) spans.push([Math.max(0, tacks[k] - 1), Math.min(P.length - 1, tacks[j] + 1), "beat", j - k + 1]);
    k = j + 1;
  }
  for (let i = 1; i < P.length; i++) if (P[i].m?.short > 0) { let j = i, n = P[i].m.short; while (j + 1 < P.length && P[j + 1].m?.short > 0) n += P[++j].m.short; if (n >= 1) spans.push([i - 1, j, "beat", Math.floor(n)]); i = j; }      // (short tacks up a channel, router.js)
  for (let i = 1; i < P.length; i++) if (P[i].m?.hold) { let j = i; while (j + 1 < P.length && P[j + 1].m?.hold) j++; spans.push([i - 1, j, "hold", 0]); i = j; }
  spans.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const s of spans) { const L = merged.at(-1); if (L && s[0] <= L[1]) { L[1] = Math.max(L[1], s[1]); L[3] += s[3]; if (s[2] === "hold") L[2] = "hold"; } else merged.push([...s]); }
  // 2–3. the rest: Douglas–Peucker, then merge short legs
  const keep = new Set([0, P.length - 1]);
  for (const [a, b] of merged) { keep.add(a); keep.add(b); }
  for (const l of route.legs || []) { const i = P.findIndex((p) => p.t >= l.t1); if (i >= 0) keep.add(i); }     // via waypoints
  const fixed = new Set(keep);
  const inSpan = (i) => merged.some(([a, b]) => i > a && i < b);
  let br = [...keep].sort((a, b) => a - b);
  for (let k = 0; k < br.length - 1; k++) { const a = br[k], b = br[k + 1]; if (!merged.some(([x, y]) => x === a && y === b)) dp(P, a, b, tolKm, ok, keep); }
  let idx = [...keep].filter((i) => !inSpan(i)).sort((a, b) => a - b);
  for (let changed = true; changed;) {
    changed = false;
    for (let k = 1; k < idx.length - 1; k++) {
      const i = idx[k]; if (fixed.has(i)) continue;
      const short = Math.min(Math.hypot(P[i].x - P[idx[k - 1]].x, P[i].y - P[idx[k - 1]].y), Math.hypot(P[idx[k + 1]].x - P[i].x, P[idx[k + 1]].y - P[i].y));
      if (short < minKm && ok(P[idx[k - 1]], P[idx[k + 1]]) && devMax(P, idx[k - 1], idx[k + 1]) <= 2 * tolKm) { idx.splice(k, 1); changed = true; break; }
    }
  }
  // …and neighboring legs within 20° of each other, where the joined line stays within 2 × tolKm
  const brgOf = (a, b) => wrap(Math.atan2(P[b].x - P[a].x, P[b].y - P[a].y) / rad);
  for (let changed = true; changed;) {
    changed = false;
    for (let k = 1; k < idx.length - 1; k++) {
      const i = idx[k]; if (fixed.has(i)) continue;
      if (Math.abs(signedDiff(brgOf(idx[k - 1], i), brgOf(i, idx[k + 1]))) < 20 && ok(P[idx[k - 1]], P[idx[k + 1]]) && devMax(P, idx[k - 1], idx[k + 1]) <= 2 * tolKm) { idx.splice(k, 1); changed = true; break; }
    }
  }
  // 4. sail the legs again
  const out = [{ ...P[0] }], legs = [];
  let t = P[0].t;
  for (let k = 0; k < idx.length - 1; k++) {
    const ia = idx[k], ib = idx[k + 1], a = P[ia], b = P[ib], span = merged.find(([x, y]) => x === ia && y === ib);
    const original = (kind, nT) => {                                   // the optimal stretch (its timing moved with t)
      const dt = t - a.t, seg = [];
      for (let i = ia + 1; i <= ib; i++) seg.push({ ...P[i], t: P[i].t + dt, kept: true });
      out.push(...seg); t = b.t + dt;
      const W = kind === "beat" ? seg.filter((p) => p.m?.twa != null && !p.m.motor) : [];
      legs.push({ kind, tacks: nT, ...(W.length && W.reduce((q, p) => q + Math.abs(p.m.twa), 0) > 90 * W.length ? { down: true } : {}), a: { ...a, t: a.t + dt }, b: { ...b, t }, steer: meanDir(seg.filter((p) => p.h != null && !p.m?.hold).map((p) => p.h)), motor: seg.filter((p) => p.m?.motor).length > seg.length / 2 });
    };
    if (span) { original(span[2], span[3]); continue; }
    let x = a.x, y = a.y, guard = 0, failed = false;
    const [sx, sy] = env.scale ? env.scale((a.y + b.y) / 2) : ONE, L0 = Math.hypot((b.x - a.x) / sx, (b.y - a.y) / sy) || 1e-9, ex = (b.x - a.x) / L0, ey = (b.y - a.y) / L0;      // (the line, in scene km per true km)
    const brg = wrap(Math.atan2((b.x - a.x) / sx, (b.y - a.y) / sy) / rad), motorFrac = P.slice(ia + 1, ib + 1).filter((p) => p.m?.motor).length / Math.max(1, ib - ia);
    const seg = [], t0 = t;
    while (Math.hypot(b.x - x, b.y - y) > 0.05 && guard++ < 3000) {
      const c = env.cond(x, y, t);
      if (!c) { failed = true; break; }
      // motor where the optimal track motored over the same part of the leg
      const f = seg.length ? Math.hypot(x - a.x, y - a.y) / Math.max(1e-6, Math.hypot(b.x - a.x, b.y - a.y)) : 0;
      const near = P[Math.min(ib, ia + Math.round(f * (ib - ia)))], motor = !!near?.m?.motor || motorFrac > 0.5 && !near;
      let h = brg, m = null, vx = 0, vy = 0;
      for (let it = 0; it < 4; it++) {                                // the heading that makes good the line
        m = boatMove(boat, c, h, opts, motor);
        if (!(m.bsp > 0.2)) break;
        vx = Math.sin(m.cogW * rad) * m.bsp * KNKM + (opts.currents ? c.cu / 1000 : 0);
        vy = Math.cos(m.cogW * rad) * m.bsp * KNKM + (opts.currents ? c.cv / 1000 : 0);
        h = wrap(h + signedDiff(brg, wrap(Math.atan2(vx, vy) / rad)));
      }
      const along = vx * Math.sin(brg * rad) + vy * Math.cos(brg * rad);
      if (!m || !(m.bsp > 0.2) || along <= 0.02 * KNKM) { failed = true; break; }
      const left = Math.hypot((b.x - x) / sx, (b.y - y) / sy), s = Math.min(stepS, left / along);
      x += ex * along * s; y += ey * along * s; t += s * 1000;
      seg.push({ x, y, t, h, m, c, sog: along / KNKM, side: m.side });
    }
    if (guard >= 3000) failed = true;
    if (failed || !seg.length) { t = t0; original("leg", 0); legs.at(-1).asSailed = true; continue; }
    out.push(...seg.slice(0, -1), { ...seg.at(-1), x: b.x, y: b.y, turn: true });
    legs.push({ kind: "leg", tacks: 0, a: { ...a, t: t0 }, b: { ...b, t }, steer: meanDir(seg.map((p) => p.h)), motor: seg.filter((p) => p.m?.motor).length > seg.length / 2 });
  }
  const turns = [{ x: P[0].x, y: P[0].y, t: P[0].t, i: 0 }, ...legs.map((l, i) => ({ x: l.b.x, y: l.b.y, t: l.b.t, i: i + 1, kind: l.kind }))];
  return { pts: out, turns, legs, minutes: (t - P.at(-1).t) / 60e3, tolKm };
}
