// The best plan for each number of straight legs: 1, 2, 3 … so the page can show what each extra waypoint buys.
//
//   1. Places a turn could be: points along the routed track, the straightest way past the same land and the shortest way by water, and beside them, a few hundred in all.
//   2. Every pair of places joined by a clear straight line is a possible leg. The time along it is worked out at the hour the boat would
//      be there, in the conditions there (sail.js `pace`, remembered by place, hour and course). The best way to each
//      place in 1, 2, 3 … legs follows from the best ways in one leg fewer (dynamic programming), so for these places
//      nothing better is missed.
//   3. Each plan's waypoints are then moved about, ever less, while that saves time, and the plan is sailed in full (sail.js
//      sailPlan). Those are the times shown: every plan, and the routed track too, timed the same way.
// Waypoints the user asked for, and waits for the tide, are always kept. A leg may not cross land, come nearer the shore than the
// clearance (eased where the router had to ease it). Time past the limits (gusts, dangerous chop) is charged heavily, not forbidden, and a plan
// with any is kept only when every plan has some.
import { sailPlan, planLine, shortestLine, pace, beatRoom } from "./sail.js?v=20270102055014";
import { legClearance, tooMuch, tooStrong } from "./router.js?v=20270102055014";
import { ONE } from "./geo.js?v=20270102055014";

const KN = 0.514444, rad = Math.PI / 180, H = 3600e3, dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const OVER = 5;                                                     // an hour past the limits (gusts, dangerous chop) counts as this many more: avoided wherever that's possible

// What a sailed plan costs (hours): its time, plus `engine` hours for each hour under engine, by the goal: 0 fastest; 0.25 balanced (or
// it would pick courses that trip the motor rules to save minutes); 2 most sailing (as compare.js cost)
export const ENGINE = { fastest: 0, rules: 0.25, sail: 2 };
const motorOf = (s) => { let m = 0; for (let i = 1; i < s.pts.length; i++) if (s.pts[i].m?.motor) m += s.pts[i].t - s.pts[i - 1].t; return m / H; };
const costOf = (s, engine) => (s.t1 - s.pts[0].t) / H + engine * motorOf(s);

// → {curve: hours of the routed track sailed the same way (or null), plans: [{n (legs), line, hours, cost}]}, only plans better than every shorter one
export function legPlans(env, boat, opts, route, wps, { maxLegs = 12, engine = 0, nodes = [18, 30, 45], follow = null } = {}) {
  if (!opts.beatRoom) opts = { ...opts, beatRoom: beatRoom(env, opts.limits?.clearKm || 0, wps) };
  const P = route.pts, t0 = P[0].t, HS = Array.from({ length: 36 }, (_, i) => i * 10), lim = opts.limits || {};
  // The passage in parts, between the waypoints asked for: each with its own clearance
  const vias = (route.legs || []).slice(0, -1).map((l) => P.reduce((b, p, i) => (Math.abs(p.t - l.t1) < Math.abs(P[b].t - l.t1) ? i : b), 0));
  const masks = Array.from({ length: vias.length + 1 }, (_, i) => {
    const a = i ? P[vias[i - 1]] : wps[0], lc = legClearance(env, a, wps[i + 1] || wps.at(-1), lim.clearKm || 0, wps);
    return env.passMask(lc.ease ? lim.clearKm || 0 : lc.clearKm, wps, lc.ease || null);
  });
  const clear = (A, B, m) => { const n = Math.max(1, Math.ceil(dist(A, B) / 0.05)); for (let k = 1; k < n; k++) if (!env.passable(A.x + ((B.x - A.x) * k) / n, A.y + ((B.y - A.y) * k) / n, m)) return false; return true; };

  // 1. places. s: how far along (0–1); part: which stretch; must: always passed; main: on the backbone, joined to the next however near the shore
  const holds = []; for (let i = 1; i < P.length; i++) if (P[i].m?.hold) { let j = i; while (j + 1 < P.length && P[j + 1].m?.hold) j++; if (P[j].t - P[i - 1].t > 600e3) holds.push({ i: i - 1, until: P[j].t }); i = j; }
  const spine = planLine(env, { pts: P }, null, wps), total = spine.reduce((a, p, i) => a + (i ? dist(spine[i - 1], p) : 0), 0), found = [], memo = new Map(); let places = 0;
  const musts = [{ x: P[0].x, y: P[0].y }, ...[...vias.map((i) => ({ i })), ...holds].sort((a, b) => a.i - b.i).map((q) => ({ x: P[q.i].x, y: P[q.i].y, i: q.i, waitUntil: q.until, via: vias.includes(q.i) })), { x: P.at(-1).x, y: P.at(-1).y, i: P.length - 1 }];
  if (holds[0]?.i === 0) { musts[0].waitUntil = holds[0].until; musts.splice(1, 1); }
  musts[0].i = 0;
  const extra = musts.length - 2, K = Math.min(40, maxLegs + extra);
  // The routed track itself with its small wiggles taken out: where it bends for wind or current, not only round the land (planLine keeps just those)
  const bends = (a, b, m, tol = Math.max(0.15, 0.006 * total)) => {
    const out = [P[a]];
    const split = (i, j) => {
      const A = P[i], B = P[j], L = dist(A, B) || 1e-9; let f = i + 1, fd = -1;
      for (let k = i + 1; k < j; k++) { const d = L > 1e-6 ? Math.abs((B.x - A.x) * (A.y - P[k].y) - (A.x - P[k].x) * (B.y - A.y)) / L : dist(A, P[k]); if (d > fd) { fd = d; f = k; } }
      if (j - i < 2 || (fd <= tol && clear(A, B, m))) return out.push(B);
      split(i, f); split(f, j);
    };
    if (b > a) split(a, b);
    return out.map(({ x, y }) => ({ x, y }));
  };
  // 2. progress remembered by place, time (20 min) and course (10°); null: outside the forecast. The place squares are fine enough to tell a
  // narrow stream from the slack beside it (0.4 km on a short passage, up to 1.2 km on a long one), and hold their middle's conditions.
  const cell = Math.min(1.2, Math.max(0.4, total / 80));
  const speed = (x, y, t, brg) => {                                 // → [km/h, engine, past the limits, the width her boards want] or null
    const v = speedIn(x, y, t, brg, Infinity); if (!v?.[3]) return v;
    const q = opts.beatRoom(x, y, brg), w = q.l + q.r; return w >= v[3] ? v : speedIn(x, y, t, brg, w < 1 ? Math.round(w * 5) / 5 : Math.round(w * 2) / 2);
  };
  const speedIn = (x, y, t, brg, room) => {
    const X = Math.round(x / cell), Y = Math.round(y / cell), k = `${X},${Y},${Math.round(t / 1200e3)},${Math.round(brg / 10) % 36},${room}`; let v = memo.get(k);
    if (v === undefined) { const c = env.cond(X * cell, Y * cell, t) || env.cond(x, y, t), p = c && pace(boat, opts, c, Math.round(brg / 10) * 10, null, HS, room); v = !c ? null : [p.go?.along >= 0.5 && !tooStrong(c, lim) ? p.go.along * KN * 3.6 : 0, p.eng, !!tooMuch(c, { ...lim, maxCurKn: 0 }), p.need]; memo.set(k, v); }
    return v;
  };
  const ride = (A, B, t) => {                                     // → [arrival, cost in hours] or null (waiting, as sailPlan does, where no way can be made)
    const [sx, sy] = env.scale ? env.scale((A.y + B.y) / 2) : ONE, d = Math.hypot((B.x - A.x) / sx, (B.y - A.y) / sy), n = Math.max(1, Math.ceil(d / Math.max(0.8, cell))), brg = ((Math.atan2((B.x - A.x) / sx, (B.y - A.y) / sy) / rad) + 360) % 360; let T = t, cost = 0, waited = 0;
    for (let k = 0; k < n; k++) {
      const v = speed(A.x + ((B.x - A.x) * (k + 0.5)) / n, A.y + ((B.y - A.y) * (k + 0.5)) / n, T, brg); if (!v) return null;
      if (!v[0]) { if ((waited += 1 / 3) > 7) return null; T += H / 3; cost += (1 / 3) * (1 + (v[2] ? OVER : 0)); k--; continue; }
      const h = d / n / v[0]; T += h * H; cost += h * (1 + (v[1] ? engine : 0) + (v[2] ? OVER : 0));
    }
    return [T, cost];
  };
  for (const fine of nodes) {
    const gap = Math.max(0.8, total / fine);
    const N = []; let part = 0;
    for (let k = 0; k < musts.length - 1; k++) {
      const a = musts[k], b = musts[k + 1], seg = P.slice(a.i, b.i + 1).flatMap((p, i) => [...(i && p.via ? p.via.map(([x, y]) => ({ x, y })) : []), p]); if (a.via) part++;
      const here = planLine(env, { pts: seg }, null, wps, masks[part]);        // (as far off as the clearance asks; the track's own steps where a line can't be)
      N.push({ x: a.x, y: a.y, waitUntil: a.waitUntil, must: true, part, seg: k, s: 0, main: true });
      const add = (Q, main) => {
        const L = Q.reduce((x, p, i) => x + (i ? dist(Q[i - 1], p) : 0), 0) || 1; let gone = 0;
        for (let i = 1; i < Q.length; i++) {
          const A = Q[i - 1], B = Q[i], d = dist(A, B), n = Math.max(1, Math.round(d / gap));
          for (let q = 1; q <= n; q++) {
            if (i === Q.length - 1 && q === n) break;
            const p = { x: A.x + ((B.x - A.x) * q) / n, y: A.y + ((B.y - A.y) * q) / n }, s = (gone + (d * q) / n) / L, w = Math.min(4, Math.max(0.6, 0.035 * total)) * Math.min(1, 4 * s, 4 * (1 - s)), ex = (B.y - A.y) / (d || 1), ey = -(B.x - A.x) / (d || 1);
            N.push({ ...p, part, seg: k, s, main });
            for (const o of main ? [-2, -1, 1, 2] : [-1, 1]) { const z = { x: p.x + ex * o * w, y: p.y + ey * o * w }; if (Math.abs(o * w) > 0.3 && env.passable(z.x, z.y, masks[part]) && clear(p, z, masks[part])) N.push({ ...z, part, seg: k, s }); }
          }
          gone += d;
        }
      };
      add(here, true);
      const own = bends(a.i, b.i, masks[part]); if (own.length > 2) add(own, false);
      if (!holds.length && !vias.length) { const S = shortestLine(env, wps, lim.clearKm || 0); if (S) add(S, false); }
    }
    N.push({ ...musts.at(-1), waitUntil: undefined, must: true, part, seg: musts.length - 1, s: 0, main: true });
    N.sort((a, b) => a.seg - b.seg || a.s - b.s);
    const mains = N.map((n, i) => (n.main ? i : -1)).filter((i) => i >= 0), nextMain = new Map(mains.slice(0, -1).map((i, k) => [i, mains[k + 1]]));

    const can = N.map((A, i) => { const o = []; for (let j = i + 1; j < N.length; j++) {
      // (the track's own next step is always open: the router has checked it, and the backbone has other lines only where they're clear)
      const B = N[j]; if (B.seg > A.seg + 1 || (B.seg > A.seg && !B.must)) break;               // (not past a place that must be passed)
      if ((A.main && nextMain.get(i) === j) || (dist(A, B) > 0.4 && clear(A, B, masks[A.part]))) o.push(j);
    } return o; });
    let got = false; const last = N.length - 1, W = [[{ t: Math.max(t0, N[0].waitUntil || 0), c: 0 }]];
    for (let k = 1; k <= (got ? K : Math.max(40, mains.length)); k++) {                       // (a winding way may need more legs than asked for: on until there is one)
      const row = []; let any = false;
      W[k - 1].forEach((s, i) => { for (const j of can[i]) { const r = ride(N[i], N[j], s.t); if (!r) continue; const c = s.c + r[1]; if (!row[j] || c < row[j].c) { row[j] = { t: Math.max(r[0], N[j].waitUntil || 0), c, from: i }; any = true; } } });
      W.push(row); if (!any) break;
      if (row[last]) { got = true; const L = []; for (let j = last, q = k; q >= 0; j = W[q][j].from, q--) { L.unshift(N[j]); } found.push(L.map((p) => ({ x: p.x, y: p.y, must: p.must, part: p.part, ...(p.waitUntil ? { waitUntil: p.waitUntil } : {}) }))); }
    }
    places += N.length;
  }

  // 3. sail them, nudge them, keep those that earn their legs
  // (waiting in harbor before leaving isn't counted)
  const overOf = (s) => { let o = 0, out = false; for (let i = 1; i < s.pts.length; i++) if ((out ||= !s.pts[i].m?.hold) && s.pts[i].c && tooMuch(s.pts[i].c, lim)) o += s.pts[i].t - s.pts[i - 1].t; return o / H; };
  const price = (s) => (s.ok ? costOf(s, engine) + OVER * overOf(s) : Infinity), whole = (L) => price(sailPlan(env, boat, opts, L, t0));
  const refine = (L) => {
    let best = whole(L), step = Math.min(3, 0.04 * total);
    for (; step > 0.25; step /= 2.2) {
      let t = t0;
      for (let k = 1; k < L.length - 1; k++) {
        const a = L[k - 1], s0 = sailPlan(env, boat, opts, [a, L[k]], t, { stepS: 600 }); if (!s0.ok) break;
        if (!L[k].must) {
          const b = L[k + 1], m = masks[L[k].part], try2 = (p) => { const s = sailPlan(env, boat, opts, [a, p, { x: b.x, y: b.y }], t, { stepS: 600 }); return price(s); };
          const c0 = try2(L[k]); let to = null, tc = c0 - 0.004;
          for (let o = 0; o < 360; o += 45) { const p = { ...L[k], x: L[k].x + Math.sin(o * rad) * step, y: L[k].y + Math.cos(o * rad) * step }; if (!env.passable(p.x, p.y, m) || !clear(a, p, m) || !clear(p, b, m)) continue; const c = try2(p); if (c < tc) { tc = c; to = p; } }
          if (to) { const old = L[k]; L[k] = to; const c = whole(L); if (c < best) best = c; else L[k] = old; }
        }
        t = sailPlan(env, boat, opts, [a, L[k]], t, { stepS: 600 }).t1; if (L[k].waitUntil > t) t = L[k].waitUntil;
      }
    }
    return { L, cost: best };
  };
  // For each number of legs, the best two found and the best plan of one leg more with a waypoint left out
  const byN = new Map(); for (const L of found) { const n = L.length - 1; if (!byN.has(n)) byN.set(n, []); byN.get(n).push({ L, cost: whole(L) }); }
  const all = []; let more = null;
  for (let n = Math.max(1, ...byN.keys()); n > extra; n--) {
    const seeds = (byN.get(n) || []).sort((a, b) => a.cost - b.cost).slice(0, 2).map((q) => q.L);
    if (more) {
      const cut = more.map((p, k) => (k && k < more.length - 1 && !p.must && clear(more[k - 1], more[k + 1], masks[more[k + 1].part === p.part ? p.part : more[k - 1].part]) ? more.filter((_, i) => i !== k) : null)).filter(Boolean).map((L) => ({ L, cost: whole(L) })).sort((a, b) => a.cost - b.cost)[0];
      if (cut) seeds.push(cut.L);
    }
    const top = seeds.map((L) => refine(L.map((p) => ({ ...p })))).sort((a, b) => a.cost - b.cost)[0];
    if (!top || !(top.cost < Infinity)) { more = null; continue; }
    more = top.L;
    // (through a charted channel, bend for bend: those bends are the channel's, not waypoints the search chose)
    const own = top.L, L = follow ? follow(own) : own, run = sailPlan(env, boat, opts, L, t0), best = L.length === own.length && L.every((p, i) => p === own[i]) ? top.cost : price(run), bends = L.filter((p) => p.bend).length; if (!run.ok) continue;
    all.unshift({ n: L.length - 1, ...(bends ? { bends } : {}), line: L.map(({ x, y, waitUntil }) => ({ x, y, ...(waitUntil ? { waitUntil } : {}) })), cost: best, hours: (run.t1 - t0) / H, motorH: motorOf(run), tacks: run.tacks, over: overOf(run) });
  }
  // (one that goes past the limits only if they all do)
  all.sort((a, b) => a.n - b.n || a.cost - b.cost); const clean = all.filter((p) => p.over < 0.01), plans = [];
  for (const p of clean.length ? clean : all) if (p.cost < (plans.at(-1)?.cost ?? Infinity) - 0.5 / 60) plans.push(p);
  // the curving track sailed the same way, with its waits (left out, the straight legs would seem slower by just as long)
  const until = new Map(holds.map((h) => [h.i, h.until])), curve = []; let due = 0;
  P.forEach((p, i) => { const own = !p.m?.hold; if (until.has(i)) due = until.get(i); if (own) curve.push({ x: p.x, y: p.y, ...(until.has(i) ? { waitUntil: due } : {}) }); });
  const raw = sailPlan(env, boat, opts, curve, t0);
  // Straight legs can just miss a tide gate the curving track makes, and wait hours for the next. Then the track's own line, with as few bends as keep its time, is a plan too
  const rawCost = raw.ok && overOf(raw) < 0.01 ? costOf(raw, engine) : Infinity, least = Math.min(Infinity, ...plans.map((p) => (p.over < 0.01 ? p.cost : Infinity)));
  if (rawCost < least - 1 / 6) {
    let own = null;
    for (const tol of [Math.max(0.15, 0.006 * total), 0.15, 0.08, 0.03, 0]) {
      let L = [], part = 0;
      for (let k = 0; k < musts.length - 1; k++) { if (musts[k].via) part++; const Q = bends(musts[k].i, musts[k + 1].i, masks[part], tol); if (musts[k].waitUntil) Q[0].waitUntil = musts[k].waitUntil; L.push(...(k ? Q.slice(1) : Q)); if (k && musts[k].waitUntil) L[L.length - Q.length].waitUntil = musts[k].waitUntil; }
      if (follow) L = follow(L); const run = sailPlan(env, boat, opts, L, t0); if (!run.ok || overOf(run) >= 0.01) continue;
      const q = { L, run, cost: price(run) }; if (q.cost < (own?.cost ?? least) - 1 / 60) own = q; if (q.cost < rawCost + 1 / 12) break;
    }
    if (own && own.cost < least - 1 / 6) { const { L, run, cost } = own, b = L.filter((p) => p.bend).length; plans.push({ n: L.length - 1, ...(b ? { bends: b } : {}), line: L.map(({ x, y, waitUntil }) => ({ x, y, ...(waitUntil ? { waitUntil } : {}) })), cost, hours: (run.t1 - t0) / H, motorH: motorOf(run), tacks: run.tacks, over: 0 }); }
  }
  return { curve: raw.ok ? { hours: (raw.t1 - t0) / H, motorH: motorOf(raw), over: overOf(raw) } : null, plans, places, tried: memo.size };
}

// Which to steer: the fewest hours when every waypoint is charged `gainMin` minutes; at most maxLegs.
// A charted channel's own bends aren't charged for or counted: they have to be there. plans: [{n, bends, cost}] → index
export function pickLegs(plans, gainMin = 5, maxLegs = Infinity) {
  if (!plans.some((p) => p.n - (p.bends || 0) <= maxLegs)) maxLegs = Infinity;          // (none can be that short: the best there is, not merely the shortest)
  let best = plans.findIndex((p) => p.n - (p.bends || 0) <= maxLegs); if (best < 0) best = 0; const own = (p) => p.n - (p.bends || 0), v = (p) => p.cost + (own(p) * gainMin) / 60;
  plans.forEach((p, i) => { if (own(p) <= maxLegs && (v(p) < v(plans[best]) - 1e-9)) best = i; });
  return best;
}
