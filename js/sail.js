// Sails a FIXED plan (straight lines between waypoints) through given conditions, as a crew would who
// follows the plan whatever the weather does: no re-routing. This is what the uncertainty comparison and
// Sensitivity use, so the plan can't change its mind with hindsight.
//
// On each line, every `stepS` seconds:
//   * Under sail, the boat makes the best progress she can along the line in the wind and current she
//     finds there. If one heading holds the line, she steers it; if not (dead upwind, or dead downwind where
//     gybing is faster), she works along it on two headings, a tack or gybe every `BOARD` minutes, or sooner
//     where the water clear of the shore on both sides of the line is too narrow for that (beatRoom).
//     (The best progress is found among all mixes of two headings whose drift off the line cancels.)
//   * The engine follows the boat's own motor rules (router.js boatMove's, plus the two that compare progress
//     along the way), with the same hysteresis; for the fastest route (opts.bothModes) whichever is faster.
//   * If she can't make `minKn` over the ground, or the stream in narrow water is over the limit, she waits (anchored or standing off) for
//     things to ease: where she is, or, in a stream too strong to wait in, before it, at the last place on her way where she could.
// A planned wait lasts until its planned end; arriving late, she doesn't wait.

import { boatMove, legClearance, tooStrong, WAIT_CUR } from "./router.js?v=20270102055014";
import { ONE } from "./geo.js?v=20270102055014";

const KN = 0.514444, rad = Math.PI / 180;
const wrap = (a) => ((a % 360) + 360) % 360;

// The best velocity along bearing brg, from the moves m(h) of every heading, with the current: one heading,
// or two whose cross-drifts cancel. → {along (kn), h, m, two} or null
export function bestAlong(moves, brg, cu, cv) {
  const sx = Math.sin(brg * rad), sy = Math.cos(brg * rad), R = [], L = [];
  for (const [h, m] of moves) {
    if (!(m.bsp > 0.05)) continue;
    const vx = Math.sin(m.cogW * rad) * m.bsp + cu / KN, vy = Math.cos(m.cogW * rad) * m.bsp + cv / KN;
    const q = { h, m, a: vx * sx + vy * sy, c: vx * sy - vy * sx };
    (q.c >= 0 ? R : L).push(q);
  }
  let best = null, one = null;                                     // (one: the best on a single heading)
  for (const r of R) for (const l of L) {
    const d = r.c - l.c, w = d > 1e-9 ? -l.c / d : 0.5, a = w * r.a + (1 - w) * l.a;      // (w: the share of time on r)
    if (!best || a > best.along) best = { along: a, r, l, w };
    if ((!one || a > one.along) && turn(r.h, l.h) <= 11) one = { along: a, r, l, w };
  }
  if (!best) return null;
  const out = asOne(best, brg); if (out.two && one) out.one = asOne(one, brg);
  return out;
}
const turn = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
function asOne(best, brg) {
  const { r, l, w } = best, main = w >= 0.5 ? r : l, gap = turn(r.h, l.h), mix = (a, b) => w * a + (1 - w) * b;
  return { along: best.along, h: gap <= 11 ? wrap(l.h + (((r.h - l.h + 540) % 360) - 180) * w) : main.h, m: gap <= 11 ? { ...main.m, bsp: mix(r.m.bsp, l.m.bsp), lee: mix(r.m.lee || 0, l.m.lee || 0), twa: Math.abs(r.m.twa - l.m.twa) < 30 ? mix(r.m.twa, l.m.twa) : main.m.twa } : main.m, two: gap > 11, tk: gap > 11 ? [main, main === r ? l : r].map((q) => ({ h: q.h, cog: wrap(brg + Math.atan2(q.c, q.a) / rad), sog: Math.hypot(q.a, q.c), stw: q.m.bsp, lee: q.m.lee || 0, twa: q.m.twa })) : null, share: Math.max(w, 1 - w), side: 2 / (1 / Math.max(r.c, 1e-6) + 1 / Math.max(-l.c, 1e-6)) };   // side: the mean speed across the line (kn)
}

export const BOARD = 30, LEAST = 0.1;                               // minutes between tacks in open water; the least width (km) she short-tacks in
// Tacking or gybing in `room` km of clear water: how long the boards are and what the turns cost. Where one heading does better, that.
function inRoom(go, boat, room) {
  if (!go?.two) return go;
  const across = (go.side * KN * 3.6) / 60, board = Math.min(BOARD, Math.max(LEAST, room) / across), lose = (Math.abs(go.m.twa) < 90 ? boat.tackS : boat.gybeS) / 60 || 0;     // (km/min; minutes)
  const along = (go.along * board) / (board + lose);
  return go.one && go.one.along >= along ? go.one : { ...go, along, board: board + lose, width: board * across };
}

// How much clear water lies to the left and right of a point on a line of bearing brg, up to `most` km: as far off the shore as the
// clearance asks, or where the line itself has had to come nearer than that, 0.05 nm. → (x, y, brg) → {l, r} (km), remembered
export function beatRoom(env, clearKm, wps, most = 6) {
  const full = env.passMask(clearKm || 0, wps), least = clearKm > 0.093 ? env.passMask(0.093, wps) : full, memo = new Map();
  return (x, y, brg) => {
    const q = Math.round(brg / 10) % 36, k = `${Math.round(x * 5)},${Math.round(y * 5)},${q}`; let v = memo.get(k); if (v) return v;
    const m = env.passable(x, y, full) ? full : least, ex = Math.cos(q * 10 * rad), ey = -Math.sin(q * 10 * rad);
    const far = (s) => { let d = 0; while (d < most && env.passable(x + ex * s * (d + 0.1), y + ey * s * (d + 0.1), m)) d += 0.1; return d; };
    memo.set(k, v = { l: far(-1), r: far(1) }); return v;
  };
}

// The boat's progress along bearing brg in conditions c, sails or engine as the motor rules say. HS: the headings to try;
// motoring: whether the engine is on already; room: the width of clear water to tack in (km). → {go (bestAlong's, or null), eng, narrow,
// need: the width (km) her boards want, 0 if she needn't tack}
export function pace(boat, opts, c, brg, motoring, HS, room = Infinity) {
  const cu = opts.currents ? c.cu : 0, cv = opts.currents ? c.cv : 0;
  const sailing = inRoom(bestAlong(HS.concat(brg).map((h) => [h, boatMove(boat, { ...c, shore: null }, h, { ...opts, motor: false })]), brg, cu, cv), boat, room);
  const engine = () => bestAlong(HS.concat(brg).map((h) => [h, boatMove(boat, c, h, opts, true)]), brg, cu, cv);
  const narrow = opts.narrowKm > 0 && c.shore != null && c.shore * 2 < opts.narrowKm;
  let go = sailing, eng = false;
  if (narrow) { go = engine(); eng = true; }
  else if (opts.motor) {
    const e = engine(), s = sailing?.along ?? 0, on = !!motoring;
    if (opts.bothModes) eng = !!e && e.along > s + (on ? 0 : 0.25);
    else {
      // the rules read the boat's progress through the water, as the router's do: take the current's part out of both
      const along = (cu * Math.sin(brg * rad) + cv * Math.cos(brg * rad)) / KN, vmg = s - along;
      const own = boatMove(boat, { ...c, shore: null }, brg, opts, false, on).motor;      // (wind or sailing speed under the limits)
      eng = own || (boat.motorVmg > 0 && vmg < boat.motorVmg + (on ? 0.5 : 0)) || (boat.motorSog > 0 && s < boat.motorSog + (on ? 0.5 : 0)) || (boat.motorFaster > 0 && !!e && e.along - s > boat.motorFaster - (on ? 0.5 : 0));
    }
    if (eng) go = e;
  }
  return { go, eng, narrow, need: sailing?.two ? sailing.width : 0 };
}

// Each point carries sog and cog (over the ground; on a beat, those of the longer tack: tk has both, the longer first) and vmg, the
// progress along the line with the time lost in tacks taken off.
// line: [{x, y, waitUntil?}] (scene km; waitUntil: a planned wait there, ms). → {ok, reason, t1, pts: [{x, y, t, h, m, c, sog, side,
// two}], tacks, legs: [{kind, tacks, steer, motor, a, b}]}
export function sailPlan(env, boat, opts, line, t0, how = {}) {
  const waits = new Map();                                        // (which of her points → how long she waits there, ms)
  for (let k = 0; ; k++) {
    const r = sailOnce(env, boat, opts, line, t0, how, waits, k < 12); if (!r.back) return r;
    waits.set(r.back.i, (waits.get(r.back.i) || 0) + r.back.ms);
  }
}
function sailOnce(env, boat, opts, line, t0, { stepS = 300, minKn = 0.5, maxWaitH = 7, dh = 7.5 }, waits, mayGoBack) {
  const HS = []; for (let h = 0; h < 360; h += dh) HS.push(h);
  const scale = env.scale || (() => ONE);                         // (scene km per true km: geo.js)
  const cond = (x, y, t) => env.cond(x, y, t);
  let t = t0, x = line[0].x, y = line[0].y, c = cond(x, y, t), motoring = null, tacks = 0, waited = 0;
  if (!c) return { ok: false, reason: "no forecast at the start" };
  const pts = [{ x, y, t, c, m: { bsp: 0 }, side: 0, sog: 0 }], legs = [];
  const hold = (until) => {
    while (t < until - 1000) {
      const dt = Math.min(until - t, stepS * 1000); t += dt;
      const c1 = cond(x, y, t); if (!c1) return false;
      c = c1; pts.push({ x, y, t, c, m: { hold: true, bsp: 0 }, side: 0, sog: 0 });
    }
    return true;
  };
  const early = () => { const w = waits.get(pts.length - 1); return !w || hold(t + w); }, sum = [...waits.values()].reduce((a, b) => a + b, 0) / 3600e3;
  for (let k = 0; k < line.length - 1; k++) {
    const b = line[k + 1], a0 = { x, y, t }, [sx, sy] = scale((y + b.y) / 2), brg = wrap(Math.atan2((b.x - x) / sx, (b.y - y) / sy) / rad), i0 = pts.length;
    if (line[k].waitUntil > t) { if (!hold(line[k].waitUntil)) return { ok: false, reason: "past the end of the forecast", pts, t1: t }; legs.push({ kind: "hold", tacks: 0, steer: NaN, motor: false, a: { ...a0 }, b: { x, y, t } }); a0.t = t; }
    const far = Math.hypot((b.x - x) / sx, (b.y - y) / sy) || 1, ex = (b.x - x) / far, ey = (b.y - y) / far; let turns = 0, D = far;      // (D: true km to go; ex, ey: the line, in scene km per true km)
    while (D > 1e-4) {
      if (!early()) return { ok: false, reason: "past the end of the forecast", pts, t1: t };
      const side = opts.beatRoom?.(x, y, brg), { go, eng, narrow } = pace(boat, opts, c, brg, motoring, HS, side ? side.l + side.r : Infinity);
      const wild = tooStrong(c, opts.limits);
      if (!go || go.along < minKn || wild) {
        // too strong a stream to wait in: how long until it lets her by, spent before she comes to it
        if (mayGoBack && Math.hypot(c.cu, c.cv) > WAIT_CUR) {
          let i = pts.length - 1; while (i > 0 && Math.hypot(pts[i].c.cu, pts[i].c.cv) > WAIT_CUR) i--;
          let w = 0; for (let ok = false; !ok && w < maxWaitH * 3600; ) { w += 600; const q = cond(x, y, t + w * 1000); if (!q) return { ok: false, reason: "past the end of the forecast", pts, t1: t }; const p = pace(boat, opts, q, brg, motoring, HS, side ? side.l + side.r : Infinity).go; ok = p && p.along >= minKn && !tooStrong(q, opts.limits); }
          if (sum + w / 3600 <= maxWaitH * 2 && w < maxWaitH * 3600) return { back: { i, ms: w * 1000 } };
        }
        waited += stepS / 3600;
        if (waited > maxWaitH) return { ok: false, reason: wild ? "stuck: the stream in the narrows stays over the limit" : go || opts.motor ? "stuck: can't make way against the current" : "stuck: no wind to sail", pts, t1: t };
        if (!hold(t + stepS * 1000)) return { ok: false, reason: "past the end of the forecast", pts, t1: t };
        continue;
      }
      waited = 0;
      let lost = 0;                                                  // seconds: sails up or down; tacks and gybes
      if (motoring != null && motoring !== eng && !narrow) lost += opts.switchS ?? 120;
      motoring = eng;
      const v = (go.along * KN) / 1000, full = (D / v), s = Math.min(Math.hypot(c.cu, c.cv) > 0.77 ? Math.min(60 + lost, stepS) : c.shore < 1 ? Math.min(120 + lost, stepS) : stepS, full + lost), run = Math.max(0, s - lost);
      const beat = go.two && !eng; if (beat) turns += run / 60 / go.board;      // (the turns' time is in go.along)
      const d = Math.min(D, v * run);
      x += ex * d; y += ey * d; t += s * 1000;
      D = Math.hypot((b.x - x) / sx, (b.y - y) / sy); if (D < 0.005) { x = b.x; y = b.y; D = 0; }
      const c1 = cond(x, y, t);
      if (!c1) return { ok: false, reason: "past the end of the forecast", pts, t1: t };
      c = c1;
      pts.push({ x, y, t, h: go.h, m: { ...go.m, narrow }, c, sog: beat ? go.tk[0].sog : go.along, cog: beat ? go.tk[0].cog : brg, vmg: go.along, ...(beat ? { tk: go.tk } : {}), side: go.two ? 0 : go.m.side, two: beat, ...(beat ? { board: go.board, wide: spread(go.width, side) } : {}) });
    }
    const seg = pts.slice(i0).filter((p) => p.h != null), two = seg.filter((p) => p.two).length > seg.length / 2;
    let hx = 0, hy = 0; for (const p of seg) { hx += Math.sin(p.h * rad); hy += Math.cos(p.h * rad); }
    const legTacks = Math.floor(turns + 1e-6), B = seg.filter((p) => p.two); tacks += legTacks;
    legs.push({ kind: two ? "beat" : "leg", tacks: legTacks, ...(two ? { boards: [Math.min(...B.map((p) => p.board)), Math.max(...B.map((p) => p.board))], steers: tacksOf(B, brg), ...(B.reduce((a, p) => a + Math.abs(p.m.twa ?? 0), 0) > 90 * B.length ? { down: true } : {}) } : {}), steer: two ? brg : wrap(Math.atan2(hx, hy) / rad), motor: seg.filter((p) => p.m.motor).length > seg.length / 2, a: { ...a0 }, b: { x, y, t } });
  }
  return { ok: true, t1: t, pts, tacks, legs };                   // (a "beat" with down: she works downwind on two headings, gybing)
}

// The two headings of a beat, averaged over it: [the tack to the left of the line, the one to the right]
function tacksOf(B, brg) {
  const s = [[0, 0], [0, 0]], off = (h) => ((h - brg + 540) % 360) - 180;
  for (const p of B) { const [a, b] = [...p.tk].sort((u, v) => off(u.cog) - off(v.cog)); for (const [k, q] of [[0, a], [1, b]]) { s[k][0] += Math.sin(q.h * rad); s[k][1] += Math.cos(q.h * rad); } }
  return s.map(([x, y]) => wrap(Math.atan2(x, y) / rad));
}

// Where boards `w` km wide lie about the line: evenly, or further to the side that has the room. → [left, right] (km)
function spread(w, side) { const l = side ? Math.max(0, Math.min(side.l, Math.max(w / 2, w - side.r))) : w / 2; return [l, Math.max(0, Math.min(w - l, side ? side.r : w))]; }

// The same leg on one compass heading, never corrected: where the wind and current take her. She starts on the leg's first point and goes on
// until she is abeam of its end. motorAt(t): whether the plan has the engine on. → {pts: [{x, y}], off (km, + to the right of the line,
// when abeam), most (km, the furthest from the line), along (km made along the line, if she met land), end: "abeam" | "land" | "short" (not there in 1½ times the leg's time)} or null
export function driftLeg(env, boat, opts, leg, motorAt = () => false, stepS = 120) {
  const { a, b, steer } = leg, [qx, qy] = env.scale ? env.scale((a.y + b.y) / 2) : ONE, D = Math.hypot(b.x - a.x, b.y - a.y); if (!(D > 0.05) || !Number.isFinite(steer)) return null;
  const sx = (b.x - a.x) / D, sy = (b.y - a.y) / D, tEnd = a.t + 1.5 * (b.t - a.t), pts = [{ x: a.x, y: a.y }]; let { x, y, t } = a, along = 0, off = 0, most = 0;
  while (t < tEnd) {
    const c = env.cond(x, y, t); if (!c) return null;
    const eng = motorAt(t), m = boatMove(boat, eng ? c : { ...c, shore: null }, steer, eng ? opts : { ...opts, motor: false }, eng), v = (m?.bsp || 0) * KN, h = (m?.cogW ?? steer) * rad;
    const u = Math.sin(h) * v + (opts.currents ? c.cu : 0), w = Math.cos(h) * v + (opts.currents ? c.cv : 0);
    let k = stepS / 1000; const da = (u * qx * sx + w * qy * sy) * k; if (along + da >= D) k *= (D - along) / da;
    x += u * qx * k; y += w * qy * k; t += k * 1e6; along = (x - a.x) * sx + (y - a.y) * sy; off = (x - a.x) * sy - (y - a.y) * sx; most = Math.max(most, Math.abs(off));
    pts.push({ x, y });
    if (along >= D - 1e-6) return { pts, off, most, end: "abeam" };
    if (!env.water(x, y)) return { pts, off, most, along, end: "land" };
  }
  return { pts, off, most, end: "short" };
}

// The straight lines of a routed track, each on passable water: the simplified legs (simplify.js); a beat or a leg kept as
// sailed whose straight line would cross land is split where it must be. (its waits kept)
// clearKm: how far off the shore the lines keep (km), or a ready mask (env.passMask). Where a line can't, the track's own steps are kept.
export function planLine(env, route, simple, wps, clearKm = 0.093) {
  const P = route.pts, pm = typeof clearKm === "number" ? env.passMask(clearKm, wps) : clearKm;
  const clear = (A, B) => { const n = Math.max(1, Math.ceil(Math.hypot(B.x - A.x, B.y - A.y) / 0.05)); for (let k = 1; k < n; k++) if (!env.passable(A.x + ((B.x - A.x) * k) / n, A.y + ((B.y - A.y) * k) / n, pm)) return false; return true; };
  const out = [];
  const add = (p) => { const L = out.at(-1); if (!L || Math.hypot(L.x - p.x, L.y - p.y) > 0.02) out.push({ x: p.x, y: p.y }); };
  const split = (Q, a, b) => {
    if (b - a < 2 || clear(Q[a], Q[b])) return add(Q[b]);
    const A = Q[a], B = Q[b], L = Math.hypot(B.x - A.x, B.y - A.y) || 1e-9; let f = a + 1, fd = -1;
    for (let i = a + 1; i < b; i++) { const d = L > 1e-6 ? Math.abs((B.x - A.x) * (A.y - Q[i].y) - (A.x - Q[i].x) * (B.y - A.y)) / L : Math.hypot(Q[i].x - A.x, Q[i].y - A.y); if (d > fd) { fd = d; f = i; } }
    split(Q, a, f); split(Q, f, b);
  };
  add(P[0]);
  const at = (q) => { let b = 0, bd = Infinity; for (let i = 0; i < P.length; i++) { const d = (P[i].x - q.x) ** 2 + (P[i].y - q.y) ** 2; if (d < bd - 1e-9) { bd = d; b = i; } } return b; };
  if (!simple) split(P, 0, P.length - 1);
  else for (const l of simple.legs) {
    if (l.kind === "hold") { out.at(-1).waitUntil = l.b.t; continue; }
    const i = at(l.a), j = at(l.b);
    if (j > i) split(P, i, j); else add(l.b);
  }
  return out;
}

// The shortest way by water through the waypoints, as straight lines (the way a chart and a ruler would give), as far off the shore as
// the clearance asks (eased where the router has to ease it).
export function shortestLine(env, wps, clearKm) {
  const pts = [], pms = [], part = [];
  for (let i = 1; i < wps.length; i++) {
    const lc = legClearance(env, wps[i - 1], wps[i], clearKm, wps), c = lc.ease ? clearKm : lc.clearKm;
    pms.push(env.passMask(c, wps, lc.ease || null));
    const g = env.toGo(wps[i].x, wps[i].y, c, wps, lc.ease || null); let x = wps[i - 1].x, y = wps[i - 1].y; pts.push({ x, y }); part.push(i - 1);
    for (let n = 0; n < 6000 && Math.hypot(x - wps[i].x, y - wps[i].y) > 0.3; n++) {
      let b = null, bd = g(x, y) - 0.02; for (let o = 0; o < 360; o += 15) { const q = [x + Math.sin(o * rad) * 0.25, y + Math.cos(o * rad) * 0.25], d = g(...q); if (d < bd) { bd = d; b = q; } }
      if (!b) return null;
      [x, y] = b; pts.push({ x, y }); part.push(i - 1);
    }
  }
  pts.push({ x: wps.at(-1).x, y: wps.at(-1).y });
  // pull the string tight: from each point straight to the farthest one in the clear
  const clear = (A, B, pm) => { const n = Math.max(1, Math.ceil(Math.hypot(B.x - A.x, B.y - A.y) / 0.05)); for (let k = 1; k < n; k++) if (!env.passable(A.x + ((B.x - A.x) * k) / n, A.y + ((B.y - A.y) * k) / n, pm)) return false; return true; };
  const must = new Set(wps.map((w) => pts.reduce((b, p, i) => (Math.hypot(p.x - w.x, p.y - w.y) < Math.hypot(pts[b].x - w.x, pts[b].y - w.y) ? i : b), 0))), out = [pts[0]];
  for (let i = 0; i < pts.length - 1;) {
    let end = pts.length - 1; for (const m of must) if (m > i && m < end) end = m;
    let j = end; while (j > i + 1 && !clear(pts[i], pts[j], pms[part[i]])) j--;
    out.push(pts[j]); i = j;
  }
  return out;
}

// How far apart two lines run: the mean distance from points along each to the other (km).
export function lineGap(A, B) {
  const walk = (L) => { const o = []; for (let i = 1; i < L.length; i++) { const d = Math.hypot(L[i].x - L[i - 1].x, L[i].y - L[i - 1].y), n = Math.max(1, Math.ceil(d)); for (let k = 0; k < n; k++) o.push([L[i - 1].x + ((L[i].x - L[i - 1].x) * k) / n, L[i - 1].y + ((L[i].y - L[i - 1].y) * k) / n]); } return o; };
  const to = ([x, y], L) => { let m = Infinity; for (let i = 1; i < L.length; i++) { const dx = L[i].x - L[i - 1].x, dy = L[i].y - L[i - 1].y, u = Math.max(0, Math.min(1, ((x - L[i - 1].x) * dx + (y - L[i - 1].y) * dy) / (dx * dx + dy * dy || 1e-9))); m = Math.min(m, Math.hypot(x - L[i - 1].x - u * dx, y - L[i - 1].y - u * dy)); } return m; };
  const mean = (P, L) => P.reduce((a, p) => a + to(p, L), 0) / Math.max(1, P.length);
  return (mean(walk(A), B) + mean(walk(B), A)) / 2;
}

// The wind as the boat's instruments give it, from the wind over the ground and the current (m/s), with her heading h (°T),
// speed through the water stw (kn) and leeway lee (°, + to port, as the wind on starboard gives): the true wind is over the
// water, the apparent wind has her own movement through it taken off. Angles off the bow, + to starboard. → {tws, twa, aws, awa} kt, °
export function instruments({ h, stw, lee = 0 }, u, v, cu = 0, cv = 0) {
  const R = Math.PI / 180, K = 1.943844, off = (x, y) => ((((Math.atan2(-x, -y) / R - h) % 360) + 540) % 360) - 180;
  const x = u - (cu || 0), y = v - (cv || 0), way = (h - (lee || 0)) * R, b = (stw || 0) / K, ax = x - Math.sin(way) * b, ay = y - Math.cos(way) * b;
  return { tws: Math.hypot(x, y) * K, twa: off(x, y), aws: Math.hypot(ax, ay) * K, awa: off(ax, ay) };
}
// The apparent wind in a gust, kt: the gust g (m/s) blowing from where the wind does, on the same heading at the same speed (she hasn't
// answered it yet). null where there's no gust forecast, or it's no more than the wind.
export function gustAboard(boat, u, v, cu, cv, g) {
  const w = Math.hypot(u, v); return g > w && w > 0.1 ? instruments(boat, (u * g) / w, (v * g) / w, cu, cv).aws : null;
}
