// Ported from Wind Volume Explorer web/route/router.js (fp-sea/wind-volume-explorer, 2026-10-02, 6302594).
// Sail Router Explorer changes: motor rules (with hysteresis once the engine is on, and a sail↔motor changeover time); for the fastest route both sailing and motoring on every heading (opts.bothModes) (below a true wind speed, below a sailing VMG toward the mark, or
// below a sailing speed or a progress over the ground: boat.motorTws / motorVmg / motorBelow / motorSog), a steadier-helm option (opts.turnPenaltyS:
// time lost for each change of heading over opts.turnDeg, so the route doesn't weave after every eddy),
// and opts.windScale/windVeer/currentScale/boatScale for the sensitivity runs (env variants do the rest).
// Passage routing: the fastest way through a list of waypoints in changing conditions.
//
// Method: isochrones, the standard one for weather routing. From the start, every few minutes
// (the time step), each point on the current front tries headings in a fan (every few degrees
// round the bearing to the next waypoint); where each would get to comes from the boat's speed
// in the conditions there and then (polar speed at the true wind angle, less the waves, or the
// engine) plus the current's set and drift. The new front steps on until one reaches the waypoint
// (heading straight for it, allowing for the current, once it's in reach). Pruning: one point
// per ~0.8 km cell (the one with the least distance to go by water, round the land), and a beam
// of the best few hundred; in waters full of islands this finds the way round where the textbook
// "farthest from the start in each direction" loses it. Moves that cross land,
// come closer to shore than the clearance, or end in conditions past the limits (gust, sea
// height, a dangerous wind-against-current spot) are dropped. A tack or gybe costs time.
// Legs are routed in turn, each starting when the last arrives.
//
// env (built from the explorer, route/env.js), all in scene km, times in ms:
//   cond(x, y, t) → {u, v (10 m wind m/s, toward), g (gust m/s), cu, cv (current m/s), hs, tp,
//                    from (° the chop comes from), rating (0-2 wind against current)} or null
//   water(x, y) → bool;  clear(x, y) → km to land;  tMax: the forecast's end (ms)
// boat: {key, polar(tws kt, twa °) → kn, lwl m, motorKn, motorBelow, tackS, gybeS, noGo °}

import { ONE } from "./geo.js?v=20270102055014";
import { pace, beatRoom } from "./sail.js?v=20270102055014";         // (each uses the other, but only once both are loaded)

const KNKM = 1.852 / 3600;                        // knots → km/s
const rad = Math.PI / 180;
const wrap = (a) => ((a % 360) + 360) % 360;
const signedDiff = (a, b) => ((a - b + 540) % 360) - 180;          // a − b in −180…180
const bearing = (x0, y0, x1, y1) => wrap(Math.atan2(x1 - x0, y1 - y0) / rad);

// Leeway (°) sailing at twa (°): a few degrees on the wind, none off it (a heavy full keel).
const leewayAt = (twa) => { const a = Math.abs(twa); return a >= 110 ? 0 : 5 * Math.min(1, (110 - a) / 60); };

// The boat's best speed under sail in true wind tws (kt), on its fastest point of sail (per boat,
// by the half knot).
const best = new WeakMap();
export function bestSail(boat, tws) {
  let m = best.get(boat); if (!m) best.set(boat, (m = new Map()));
  const k = Math.round(tws * 2);
  let v = m.get(k);
  if (v === undefined) { v = 0; for (let a = Math.max(45, boat.noGo || 0); a <= 180; a += 7.5) v = Math.max(v, boat.polar(k / 2, a)); m.set(k, v); }
  return v;
}

// The boat through the water from a point with conditions c, on heading h (°): speed (kn), the
// course through the water (°), whether motoring, and which side the wind is on (+1 starboard).
export function boatMove(boat, c, h, opts, forceMotor = false, hyst = false) {
  if (opts.fixedKn) return { bsp: opts.fixedKn, cogW: h, motor: false, side: 0, twa: NaN, tws: NaN, loss: 0 };
  const wu = c.u - (opts.currents ? c.cu : 0), wv = c.v - (opts.currents ? c.cv : 0);           // wind over the water
  const tws = Math.hypot(wu, wv) * 1.943844, from = wrap(Math.atan2(-wu, -wv) / rad);
  const twa = signedDiff(from, h), side = twa >= 0 ? 1 : -1, dressed = c.g > 0 ? tws + 0.5 * Math.max(0, c.g * 1.943844 - tws) : tws;      // (a light sail isn't set in gusts it can't stand)
  let bsp = Math.abs(twa) < boat.noGo ? 0 : boat.polar(tws, Math.abs(twa), dressed);
  // Waves: speed lost in proportion to height² over waterline length, full in head seas.
  const head = Math.cos(signedDiff(c.from ?? from, h) * rad), f = ((1 + head) / 2) ** 2;
  const loss = Math.min(0.45, (0.5 * ((c.hs || 0) ** 2 * f + (c.swell2 || 0) * 0.25)) / boat.lwl);
  bsp *= 1 - loss;
  // Apparent wind: the wind over the water less the boat's own motion. Too little and the sails won't
  // fill (light air downwind: 5 kt true behind the boat is ~2 kt across the deck): can't sail this heading.
  const hr = h * rad, bv = bsp * 0.514444, au = wu - Math.sin(hr) * bv, av = wv - Math.cos(hr) * bv, aws = Math.hypot(au, av) * 1.943844;
  if (boat.minAws > 0 && aws < boat.minAws) bsp = 0;
  // Motoring: when the boat can't sail at motorBelow on any point of sail in this wind (light air),
  // not merely on this heading (to windward it would otherwise motor whenever that beat tacking).
  // (hyst: already motoring, so the engine stays on until the wind is clearly up: +2 kt, +0.5 kn)
  if (forceMotor || (opts.motor && boat.motorBelow > 0 && bestSail(boat, tws) * (1 - loss) < boat.motorBelow + (hyst ? 0.5 : 0)) || (opts.motor && boat.motorTws > 0 && tws < boat.motorTws + (hyst ? 2 : 0))) return motorMove(boat, h, twa, tws, loss, opts);
  // Narrow channels (under opts.narrowKm wide: Agate Passage, Port Townsend Canal, Deception Pass,
  // the Swinomish Channel, tight harbor entrances): no room to sail or tack, so the engine, even
  // with light-air motoring off. (c.shore: the distance to shore here, so the width is about twice it.)
  if (opts.narrowKm > 0 && c.shore != null && c.shore * 2 < opts.narrowKm) return { ...motorMove(boat, h, twa, tws, loss, opts), narrow: true };
  return { bsp, cogW: h - side * leewayAt(twa), lee: side * leewayAt(twa), motor: false, side, twa, tws, aws, loss, kite: bsp > 0 && boat.flying ? boat.flying(tws, Math.abs(twa), dressed) : null };
}

// Under engine: at the motor speed, less half the wave loss, less what the wind on the bow takes off: the drag of hull and rig grows with
// its square (10 kt dead ahead costs 4% of the speed, 20 kt 16%, 30 kt 35%). Motor-sailing (opts.motorSail: main up, jib furled), with
// the wind 35°+ off the bow: the main alone would give about 70% of the sailing speed. The two pushes add, but the hull's drag
// grows with about the fourth power of speed, so 6 kn of engine and 4.5 kn of sail make 6.5 kn, not more than hull speed (1.34 √LWL ft).
// The side the wind is on is kept, so tack penalties don't apply under engine.
function motorMove(boat, h, twa, tws, loss, opts) {
  const ahead = Number.isFinite(twa) ? Math.max(0, tws * Math.cos(twa * rad)) : 0;
  let bsp = boat.motorKn * (1 - loss * 0.5) * Math.max(0.3, 1 - 0.35 * (ahead / 30) ** 2), ms = false;
  if (opts.motorSail && Number.isFinite(twa) && Math.abs(twa) >= 35) {
    const hull = 1.34 * Math.sqrt((boat.lwl || 8) * 3.281);
    const main = 0.7 * boat.polar(tws, Math.abs(twa)) * (1 - loss), both = (bsp ** 4 + main ** 4) ** 0.25;
    if (main > 1) { bsp = Math.max(bsp, Math.min(hull, both)); ms = true; }
  }
  return { bsp, cogW: h, motor: true, motorSail: ms, side: 0, twa, tws, loss };
}

// Is the straight move from (x0, y0) to (x1, y1) on water and clear of the shore? (sampled every
// 0.1 km; in narrow passes the clearance narrows (env.clearOk); within the clearance + 1.5 km of a waypoint it's waived: harbors are near land)
function clearPath(env, x0, y0, x1, y1, clearKm, wps, ease = null) {
  const d = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(d / 0.1));
  const pm = env.passMask ? env.passMask(clearKm, wps, ease) : null;
  for (let k = 1; k <= n; k++) {
    const x = x0 + ((x1 - x0) * k) / n, y = y0 + ((y1 - y0) * k) / n;
    if (pm) { if (!env.passable(x, y, pm)) return env.water(x, y) ? env.shutAt?.(x, y) || "clearance" : "land"; continue; }
    if (!env.water(x, y)) return "land";
    if (clearKm > 0 && !(env.clearOk ? env.clearOk(x, y, clearKm) : env.clear(x, y) >= clearKm) && !wps.some((w) => Math.hypot(w.x - x, w.y - y) < clearKm + 1.5)) return "clearance";
  }
  return true;
}

// Conditions past the limits? → the limit's name, or "" if within them.
export function tooMuch(c, lim) {
  if (!c) return "outside the forecast";
  if (lim.maxGustKt && (c.g ?? Math.hypot(c.u, c.v)) * 1.943844 > lim.maxGustKt) return "gust";
  if (lim.maxHsM && Math.sqrt((c.hs || 0) ** 2 + (c.swell2 || 0)) > lim.maxHsM) return "seas";
  if (lim.avoidDanger && c.rating >= 2) return "dangerous wind against current";
  if (tooStrong(c, lim)) return "stream";
  return "";
}
// A stream stronger than the skipper will take through narrow water (a shore within 1 km), with her or against her: overfalls and whirlpools
export const tooStrong = (c, lim) => !!lim?.maxCurKn && c.shore != null && c.shore < 1 && Math.hypot(c.cu || 0, c.cv || 0) * 1.943844 > lim.maxCurKn;
// Where she could wait, at anchor or standing off: no more stream than this (m/s, 2.5 kn)
export const WAIT_CUR = 1.29;
const WHY = { land: "land", shallow: "shallow water or a charted danger", zone: "a no-go zone", clearance: "the clearance off land", gust: "gusts over the limit", seas: "seas over the limit", "dangerous wind against current": "dangerous wind against current", stream: "a stream over the limit in narrow water", "outside the forecast": "the edge of the forecast area" };

// One leg, from `a` at time t0 to `b`. → {ok, pts: [{x, y, t, ...conditions and move}], reason}
// gateKm: for a waypoint to be rounded rather than touched: arriving anywhere within it (the leg
// then ends where it passed). → also, when it can't finish, `partial` (the route to the point that
// got nearest) and `why` (what stopped the last moves most, and where).
export async function routeLeg(env, boat, opts, a, b, t0, { wps = [a, b], onStep, signal, gateKm = 0, first = true, last = true } = {}) {
  const dt = (opts.dtMin || 10) * 60e3, dh = opts.dhDeg || 5, lim = opts.limits || {};
  // Progress is measured as distance to go by water (round the land) when env knows it.
  const togo = env.toGo ? env.toGo(b.x, b.y, lim.clearKm || 0, wps, lim.ease) : (x, y) => Math.hypot(x - b.x, y - b.y);
  // Tide gates on this leg (narrow water on the way by water): the boat may hold at their
  // approaches for the current to ease or turn. Holding and pushing on both go forward, and
  // whichever gets there first wins: through against a foul current when the boat still makes good
  // progress, waiting when the turn comes soon enough to pay.
  const gates = opts.allowGateHold === false ? [] : findGates(env, togo, a, b, Math.max(opts.narrowKm || 0, GATE_KM), { first, last });
  const start = { x: a.x, y: a.y, t: t0, parent: null, side: 0, c: env.cond(a.x, a.y, t0) };
  if (!start.c) return { ok: false, reason: "no forecast at the start (outside the model's area or time)" };
  // How far apart the points kept are: a bit under half of what she covers in a step. (Fixed at 0.8 km, a short step or a slow boat gained
  // too little in a step to leave its square, and good ways were thrown out.) More, smaller squares: more points kept.
  const usual = opts.fixedKn || Math.max(3, bestSail(boat, Math.max(10, Math.hypot(start.c.u, start.c.v) * 1.943844)), opts.motor || opts.bothModes ? boat.motorKn || 0 : 0), stepKm = usual * KNKM * dt / 1000;
  const cellKm = opts.cellKm || Math.min(1.2, Math.max(0.25, 0.45 * stepKm)), beam = opts.beam || Math.round(400 * Math.min(2.5, Math.max(1, 0.8 / cellKm)));
  // Progress on short tacks where there's too little room for boards as long as a step: worked out as the plan itself will be (sail.js pace:
  // the boards the water allows, the turns' cost, the engine by its rules), remembered by place, time (10 min), course and engine.
  const room = opts.beatRoom || (env.passMask && env.passable ? beatRoom(env, lim.clearKm || 0, wps) : null), HS = Array.from({ length: 36 }, (_, i) => i * 10), paced = new Map();
  const paceAt = (x, y, tt, brg, eng) => {
    const w = room(x, y, brg), q = Math.round(brg / 10) % 36, k = `${Math.round(x / 0.3)},${Math.round(y / 0.3)},${Math.round(tt / 600e3)},${q},${eng ? 1 : 0}`; let v = paced.get(k);
    if (v === undefined) { const c = env.cond(x, y, tt); paced.set(k, v = c ? pace(boat, opts, c, q * 10, eng, HS, w.l + w.r) : null); }
    return v;
  };
  // Where a move under way ends: the course and speed through the water held, the current that of each place and moment on the way (every
  // ~0.6 km), not only of where it starts: at a tide gate that is the difference between meeting the stream and jumping over it.
  const scale = env.scale || (() => ONE);                         // (scene km per true km: geo.js)
  const drift = (p, m, s0, run) => {
    const [sx, sy] = scale(p.y), wx = Math.sin(m.cogW * rad) * m.bsp * KNKM, wy = Math.cos(m.cogW * rad) * m.bsp * KNKM; let x = p.x, y = p.y;
    const n = Math.max(1, Math.min(8, Math.round((Math.hypot(wx, wy) * run) / 0.6))), h = run / n; let cu = p.c.cu / 1000, cv = p.c.cv / 1000;
    for (let i = 0; i < n; i++) { const q = env.current(x + (wx + cu) * h / 2, y + (wy + cv) * h / 2, s0 + (i + 0.5) * h * 1000); if (q) { cu = q.u / 1000; cv = q.v / 1000; } x += (wx + cu) * h * sx; y += (wy + cv) * h * sy; }
    return [x, y];
  };
  let front = [start], rej = {}, recent = [], bestD2 = Infinity, bestAt = 0;
  const nearest = () => front.reduce((q, p) => (p.d2 ?? Infinity) < (q.d2 ?? Infinity) ? p : q, front[0]);
  const fail = (reason) => { const n = nearest(), all = {}; for (const r of [...recent, rej]) for (const [k, v] of Object.entries(r)) all[k] = (all[k] || 0) + v; const rank = Object.entries(all).sort((p, q) => q[1] - p[1]), sum = rank.reduce((s, q) => s + q[1], 0);
    // (land and shallows turn moves back on every trip: a limit of the skipper's that turned back a tenth of them is the one to tell)
    const top = rank.find(([k, v]) => ["gust", "seas", "dangerous wind against current", "stream"].includes(k) && v >= sum / 10) || rank[0]; return { ok: false, reason, partial: n && n !== start ? trace(n) : null, why: top ? { what: WHY[top[0]] || top[0], x: n?.x, y: n?.y, t: n?.t } : null }; };
  const maxSteps = Math.ceil((opts.maxHours || 96) * 3600e3 / dt);
  for (let step = 0; step < maxSteps; step++) {
    if (signal?.aborted) return { ok: false, reason: "stopped" };
    const t = t0 + step * dt;
    if (t + dt > env.tMax) return { ...fail("the passage runs past the end of the forecast"), until: env.tMax };
    const next = new Map();
    recent.push(rej); if (recent.length > Math.max(2, 3600e3 / dt)) recent.shift();   // (the last hour's rejections, for the "why")
    rej = {};
    let arrive = null;
    for (const p of front) {
      const c = p.c, [sx, sy] = scale(p.y), brg = bearing(p.x / sx, p.y / sy, b.x / sx, b.y / sy), dist = Math.hypot(b.x - p.x, b.y - p.y);
      // Waiting in harbor (at anchor or alongside) near the leg's start, for a fair tide or a
      // better wind: kept when sailing about gets no nearer.
      if (opts.allowWait !== false && Math.hypot(p.x - a.x, p.y - a.y) < 1.5) {
        const d2 = togo(p.x, p.y), k = `${Math.floor(p.x / cellKm)},${Math.floor(p.y / cellKm)}`, prev = next.get(k), c1 = env.cond(p.x, p.y, t + dt);
        if (c1 && (!prev || prev.d2 > d2 - 0.2)) next.set(k, { x: p.x, y: p.y, t: t + dt, parent: p, h: p.h, m: { hold: true, bsp: 0, motor: false, side: p.side }, side: p.side, c: c1, d2, sog: 0 });
      }
      // Holding (anchored, or standing off out of the stream) for the current to ease or turn: at a
      // tide gate's approach, or wherever a strong current (0.8 kt+) is foul along the way within
      // ~2 nm of shore; never in narrow water itself; up to 7 h (about a tide) at a time, and as
      // often as it pays. One holding point per cell, apart from the moving ones.
      if (opts.allowHold !== false && Math.hypot(p.x - a.x, p.y - a.y) >= 1.5) {
        const roomy = c.shore == null || c.shore * 2 >= HOLD_ROOM_KM, since = p.m?.gate ? p.holdT0 : t;
        if (roomy && t + dt - since <= 7 * 3600e3) {
          const gate = gates.find((g) => Math.hypot(g.x - p.x, g.y - p.y) < 3);
          let foul = false;
          // (strong enough to matter: a third of the boat's motoring speed, and at least 0.8 kt)
          const strong = Math.max(0.41, 0.35 * (boat.motorKn || 5) * KNKM * 1000);
          // (where she is, or 1.5 km on: she stops before a stream too strong to wait in, not in it)
          if (!gate && opts.currents && c.shore != null && c.shore <= 3.7) {
            const e = 0.3, gx = togo(p.x + e, p.y) - togo(p.x - e, p.y), gy = togo(p.x, p.y + e) - togo(p.x, p.y - e), gl = Math.hypot(gx, gy);
            if (Number.isFinite(gl) && gl > 0) {                                             // (the way on is down the guide)
              const against = (q) => q && (q.cu * -gx + q.cv * -gy) / gl < -strong, on = env.current?.(p.x - (gx / gl) * 1.5, p.y - (gy / gl) * 1.5, t);
              foul = against(c) || against(on && { cu: on.u, cv: on.v });
            }
          }
          if (gate || foul) {
            const d2 = togo(p.x, p.y), k = `${Math.floor(p.x / cellKm)},${Math.floor(p.y / cellKm)}|h`, prev = next.get(k), c1 = env.cond(p.x, p.y, t + dt);
            const bad = tooMuch(c1, lim); if (bad) rej[bad] = (rej[bad] || 0) + 1;          // (the limits hold for waiting out there too)
            if (c1 && !bad && Math.hypot(c1.cu || 0, c1.cv || 0) <= WAIT_CUR && Number.isFinite(d2) && (!prev || prev.d2 > d2)) next.set(k, { x: p.x, y: p.y, t: t + dt, parent: p, h: p.h, m: { hold: true, gate: true, gateAt: gate ? { x: gate.x, y: gate.y } : null, bsp: 0, motor: false, side: p.side }, side: p.side, c: c1, d2, sog: 0, holdT0: since });
          }
        }
      }
      const hs = [];
      for (let o = -150; o <= 150; o += dh) hs.push(wrap(brg + o));
      // Motor when the best the boat can make toward the mark under sail (through the water, along the
      // way by water where that bends round land) is under boat.motorVmg.
      let forceMotor = false;
      const wasMotor = !!(p.m?.motor && !p.m?.narrow);
      if (opts.motor && (boat.motorVmg > 0 || boat.motorFaster > 0 || boat.motorSog > 0)) {
        const e = 0.3, gx = togo(p.x + e, p.y) - togo(p.x - e, p.y), gy = togo(p.x, p.y + e) - togo(p.x, p.y - e), gl = Math.hypot(gx, gy);
        const way = Number.isFinite(gl) && gl > 0 ? wrap(Math.atan2(-gx, -gy) / rad) : brg;
        let vmg = 0;
        for (const h of hs) { const m = boatMove(boat, c, h, { ...opts, motor: false }); if (m.bsp > 0) vmg = Math.max(vmg, m.bsp * Math.cos(signedDiff(h, way) * rad)); }
        if (boat.motorVmg > 0 && vmg < boat.motorVmg + (wasMotor ? 0.5 : 0)) forceMotor = true;
        // (over the ground: with the current's part along the way)
        if (boat.motorSog > 0 && vmg + (opts.currents ? ((c.cu || 0) * Math.sin(way * rad) + (c.cv || 0) * Math.cos(way * rad)) / 1000 / KNKM : 0) < boat.motorSog + (wasMotor ? 0.5 : 0)) forceMotor = true;
        // "Motor when it's faster by more than X kn": the engine's speed toward the mark (motor-sailing
        // where that applies, heading straight down the way by water) against the best under sail
        // (once motoring, it stays on until sailing is within X − 0.5 kn of it).
        if (boat.motorFaster > 0) {
          const mv = boatMove(boat, c, way, opts, true).bsp;
          if (mv - vmg > boat.motorFaster - (wasMotor ? 0.5 : 0)) forceMotor = true;
        }
      }
      // Straight for the waypoint, allowing for the current, when it's within a step or two.
      let direct = null;
      if (dist < 2.5 * 9 * KNKM * (dt / 1000)) {                    // (within 2½ steps at 9 kn)
        let h = brg;
        for (let k = 0; k < 3; k++) {
          const m = boatMove(boat, c, h, opts, forceMotor, wasMotor);
          if (!(m.bsp > 0)) break;
          const vx = Math.sin(m.cogW * rad) * m.bsp * KNKM + (opts.currents ? c.cu / 1000 : 0), vy = Math.cos(m.cogW * rad) * m.bsp * KNKM + (opts.currents ? c.cv / 1000 : 0);
          h = wrap(h + signedDiff(brg, bearing(0, 0, vx, vy)));
        }
        direct = h; hs.push(h);
      }
      // In a narrow channel: motor along it, following the way by water (the guide), for the
      // distance this step covers (with the current along the way), not in straight lines that
      // can't stay in a winding channel (the Swinomish Channel).
      // tacking: on short tacks along it instead, or the engine if its rules say so (paceAt).
      const follow = (tacking = false) => {
        let m = tacking ? null : boatMove(boat, c, brg, opts, !!opts.motor); if (m && !(m.bsp > 0) && inChannel) m = boatMove(boat, c, brg, opts, true);       // (no room to tack: the engine, as in any narrow channel)
        const st = 0.2, V = tacking ? 0 : m.bsp * KNKM; if (!tacking && !(V > 0)) return;       // (km/s)
        let on = wasMotor, engS = 0, turns = 0, sailM = null, engM = null;
        let x = p.x, y = p.y, h0 = null, gone = 0, used = 0;          // (km, seconds)
        const via = [], head = () => (tacking ? { ...(engS > used / 2 ? engM : sailM || engM), motor: engS > used / 2, lee: 0, side: 0, short: turns } : { ...m, motor: true, narrow: true, side: 0 });                      // via: the channel's bends on the way (for drawing the track)
        for (let n = 0; n < 200 && used < dt / 1000 - 1; n++) {
          let bx = null, bd = togo(x, y) - 0.05, len = st; const nx = togo.next?.(x, y);
          if (nx) { const ex = nx[0] - x, ey = nx[1] - y; len = Math.hypot(ex / sx, ey / sy); if (len > 1e-6) bx = [ex, ey, wrap(Math.atan2(ex / sx, ey / sy) / rad)]; }
          // (without a grid to walk: each short step over water all the way; only where there's no such step, one that clips a corner of the grid)
          else for (const strict of [true, false]) {
            if (!bx) for (let o = 0; o < 360; o += 22.5) { const sx = Math.sin(o * rad) * st, sy = Math.cos(o * rad) * st, d = togo(x + sx, y + sy); if (d < bd && (!strict || [0.25, 0.5, 0.75].every((u) => Number.isFinite(togo(x + sx * u, y + sy * u))))) { bd = d; bx = [sx, sy, o]; } }
          }
          if (!bx) break;
          // the stream is that of this place and moment: in a pass it changes from one step to the next. One she can't stem stops her.
          let over;
          if (tacking) {
            const g = paceAt(x, y, t + used * 1000, bx[2], on); if (!(g?.go?.along >= 0.5)) break;
            if (g.eng !== on && (n || (p.m && !p.m.hold)) && !g.narrow) used += opts.switchS ?? 120;
            if ((on = g.eng)) engM = { ...g.go.m, narrow: g.narrow }; else sailM = { ...g.go.m };
            over = g.go.along * KNKM; const left = dt / 1000 - used; if (left <= 1) break;
            const s = Math.min(left, len / over); if (on) engS += s; else if (g.go.two) turns += s / 60 / g.go.board;
          } else {
          const q = opts.currents && env.current ? env.current(x, y, t + used * 1000) : null, cu = (q?.u || 0) / 1000, cv = (q?.v || 0) / 1000, sn = bx[0] / sx / len, cs = bx[1] / sy / len, across = cu * cs - cv * sn;
          over = Math.abs(across) < V ? Math.sqrt(V * V - across * across) + cu * sn + cv * cs : 0; if (over < 0.2 * KNKM) break;
          }
          if (h0 == null) h0 = bx[2];
          const f = Math.min(1, (dt / 1000 - used) / (len / over));
          x += bx[0] * f; y += bx[1] * f; gone += len * f; used += (len * f) / over; via.push([x, y, t + used * 1000]);
          if (Math.hypot(x - b.x, y - b.y) < 0.25) {
            const ta = t + used * 1000;
            if ((!arrive || ta < arrive.t) && !tooMuch(env.cond(x, y, ta), lim)) arrive = { x: b.x, y: b.y, t: ta, parent: p, h: h0, m: head(), side: p.side, sog: gone / used / KNKM, via };
            return;
          }
        }
        if (gone > 0.02 && !arrive) {
          const te = t + dt, d2 = togo(x, y), k = `${Math.floor(x / cellKm)},${Math.floor(y / cellKm)}`, prev = next.get(k), c1 = env.cond(x, y, te), bad = c1 && tooMuch(c1, lim);
          if (bad) { rej[bad] = (rej[bad] || 0) + 1; return; }
          if (c1 && Number.isFinite(d2) && (!prev || prev.d2 > d2)) next.set(k, { x, y, t: te, parent: p, h: h0, m: head(), side: p.side, c: c1, d2, sog: gone / used / KNKM, via: via.slice(0, -1) });
          return here - d2;
        }
      };
      const inChannel = opts.narrowKm > 0 && ((c.shore != null && c.shore * 2 < opts.narrowKm) || env.tight?.(p.x, p.y)), here = togo(p.x, p.y); let gain = 0;
      if (inChannel) follow();
      // The moves to try: per heading, the engine as the motor rules decide — or, for the fastest route
      // (opts.bothModes), sailing AND motoring (motor-sailing where it applies) on every heading, the
      // isochrones keeping whichever gets furthest: a route can then sail one stretch and motor the next.
      const moves = [];
      for (const h of hs) {
        if (opts.bothModes) { moves.push([h, boatMove(boat, c, h, { ...opts, motor: false })]); moves.push([h, boatMove(boat, c, h, opts, true)]); }
        else moves.push([h, boatMove(boat, c, h, opts, forceMotor, wasMotor)]);
      }
      for (const [h, m] of moves) {
        if (!(m.bsp > 0.2)) continue;
        // (a tack or gybe only between two sailing steps: after motoring, the sails go up on whichever side)
        let pen = !m.motor && !p.m?.motor && !p.m?.hold && p.side && m.side && m.side !== p.side ? (Math.abs(m.twa) < 90 ? boat.tackS : boat.gybeS) * 1000 : 0;
        // Engine on or off (sails up or down): opts.switchS (default 120 s), so it isn't toggled every step.
        if (p.m && !p.m.hold && !m.narrow && !p.m.narrow && !!p.m.motor !== !!m.motor) pen += (opts.switchS ?? 120) * 1000;
        // Steadier helm: a change of heading over turnDeg costs turnPenaltyS (not on top of a tack).
        if (!pen && opts.turnPenaltyS > 0 && p.h != null && Math.abs(signedDiff(h, p.h)) > (opts.turnDeg || 20)) pen = opts.turnPenaltyS * 1000;
        const run = Math.max(0, dt - pen) / 1000;
        const vx = Math.sin(m.cogW * rad) * m.bsp * KNKM + (opts.currents ? c.cu / 1000 : 0), vy = Math.cos(m.cogW * rad) * m.bsp * KNKM + (opts.currents ? c.cv / 1000 : 0);
        const [x, y] = opts.currents && env.current ? drift(p, m, t + pen, run) : [p.x + vx * run * sx, p.y + vy * run * sy];
        // Reaching the waypoint on this move: the closest approach of the track to it.
        const L2 = (x - p.x) ** 2 + (y - p.y) ** 2, u = L2 > 0 ? Math.max(0, Math.min(1, ((b.x - p.x) * (x - p.x) + (b.y - p.y) * (y - p.y)) / L2)) : 0;
        const miss = Math.hypot(p.x + u * (x - p.x) - b.x, p.y + u * (y - p.y) - b.y);
        // (Caught when the move passes within ~60% of its own length; tacking up to a waypoint the
        // moves step past it otherwise. The small gap left is covered at the boat's speed.)
        const segLen = Math.sqrt(L2), catchKm = Math.max(gateKm, h === direct ? 0.12 : Math.max(0.35, 0.6 * segLen)), sogKmS = segLen / Math.max(1, run);
        // the seconds that gap takes: at her speed through the water with the current's help or hindrance toward the mark; under sail no faster than this move
        const gapS = () => {
          const ex = (b.x - p.x - u * (x - p.x)) / sx, ey = (b.y - p.y - u * (y - p.y)) / sy, d = Math.hypot(ex, ey); if (d < 1e-6) return 0;
          const w = m.bsp * KNKM, cu = opts.currents ? c.cu / 1000 : 0, cv = opts.currents ? c.cv / 1000 : 0, on = (cu * ex + cv * ey) / d, off = (cu * ey - cv * ex) / d, made = Math.abs(off) < w ? on + Math.sqrt(w * w - off * off) : 0;
          return d / Math.max(1e-4, m.motor ? made : Math.min(made, sogKmS));
        };
        if (u < 1 && miss < catchKm) {
          // A gate: the leg ends where the move passes it; a waypoint: at the point itself.
          const gx = p.x + u * (x - p.x), gy = p.y + u * (y - p.y), within = gateKm > 0 && miss <= gateKm;
          const ta = t + pen + u * run * 1000 + (within ? 0 : gapS() * 1000);
          if (!arrive || ta < arrive.t) {
            if (clearPath(env, p.x, p.y, within ? gx : b.x, within ? gy : b.y, 0, wps) === true && !tooMuch(env.cond(gx, gy, ta) || c, lim)) arrive = { x: within ? gx : b.x, y: within ? gy : b.y, t: ta, parent: p, h, m, side: m.side || p.side, sog: Math.hypot((x - p.x) / sx, (y - p.y) / sy) / Math.max(1, run) / KNKM };
          }
          continue;
        }
        // One point per ~0.8 km cell: the one with the least distance to go.
        const d2 = togo(x, y);
        if (!Number.isFinite(d2)) continue;
        const k = `${Math.floor(x / cellKm)},${Math.floor(y / cellKm)}`, prev = next.get(k);
        if (prev && (prev.d2 <= d2 || (prev.m?.hold && prev.d2 <= d2 + 0.2))) { if (!prev.m?.hold) gain = Math.max(gain, here - prev.d2); continue; }
        const cp = clearPath(env, p.x, p.y, x, y, lim.clearKm || 0, wps, lim.ease);
        if (cp !== true) { rej[cp] = (rej[cp] || 0) + 1; continue; }
        const c1 = env.cond(x, y, t + dt), bad = tooMuch(c1, lim);
        if (bad) { rej[bad] = (rej[bad] || 0) + 1; continue; }
        next.set(k, { x, y, t: t + dt, parent: p, h, m, side: m.side || p.side, c: c1, d2, sog: Math.hypot((x - p.x) / sx, (y - p.y) / sy) / Math.max(1, run) / KNKM }); gain = Math.max(gain, here - d2);
      }
      // Too little room for boards as long as a step (or, between shoals, for a straight step at all): on short tacks along the way, bend by bend
      if (!inChannel && !arrive && room) {
        const nx = togo.next?.(p.x, p.y), wb = nx ? bearing(p.x, p.y, nx[0], nx[1]) : brg;
        const w = room(p.x, p.y, wb); if (gain < 0.25 * stepKm || (w.l + w.r < 1.2 * stepKm && paceAt(p.x, p.y, t, wb, wasMotor)?.need)) follow(true);
      }
    }
    if (arrive) { arrive.c = env.cond(arrive.x, arrive.y, arrive.t) || arrive.parent.c; return { ok: true, pts: trace(arrive) }; }
    // The beam: the best points by distance to go, and none that have wandered far behind the best.
    const prevFront = front;
    front = [...next.values()].sort((p, q) => p.d2 - q.d2);
    if (front.length) {
      const lim2 = front[0].d2 + 30;
      // (at most 40 of the beam holding: where currents run strong along many shores (SSCOFS) the
      // holds would otherwise crowd out the moving points and slow the search right down)
      let held = 0; front = front.filter((p) => p.d2 <= lim2 && (!(p.m?.hold && p.m.gate) || ++held <= 40));
      // (boats still in harbor stay, however many are out: leaving later may be the only way there)
      const inside = (p) => p.m?.hold && !p.m.gate; front = front.filter((p, i) => i < beam || inside(p));
    }
    if (!front.length) { front = prevFront; const f = fail("no way through"); return f; }
    // Stuck: no nearer by 0.5 km in 6 hours (other than waiting in harbor).
    const moving = front.find((p) => !p.m?.hold), waiting = front.some((p) => p.m?.hold);
    if (moving && moving.d2 < bestD2 - 0.5) { bestD2 = moving.d2; bestAt = step; }
    else if (moving && !waiting && (step - bestAt) * dt > 6 * 3600e3) return fail("stuck: no progress for 6 hours");
    onStep?.(step, front, rej);
    if (step % 4 === 3) await new Promise((r) => setTimeout(r, 0));   // keep the page responsive
  }
  return fail(`not there after ${opts.maxHours || 96} h`);
}
// Narrow water (under wKm wide) on the way by water from a to b, away from both ends: the first
// point of each stretch (its approach from a), following the guide's descent in 0.2 km steps.
const GATE_KM = 0.926, HOLD_ROOM_KM = 0.55;
// (Harbor entrances at the passage's start and end aren't gates; a pass at a via waypoint is.)
function findGates(env, togo, a, b, wKm, { first = true, last = true } = {}) {
  if (!env.clear) return [];
  const out = []; let x = a.x, y = a.y, prev = null;
  for (let n = 0; n < 4000; n++) {
    let bx = null, bd = togo(x, y) - 0.05;
    for (let o = 0; o < 360; o += 22.5) { const nx = x + Math.sin(o * rad) * 0.2, ny = y + Math.cos(o * rad) * 0.2, d = togo(nx, ny); if (d < bd) { bd = d; bx = [nx, ny]; } }
    if (togo.next) bx = togo.next(x, y);
    if (!bx) break;
    [x, y] = bx;
    if ((first && Math.hypot(x - a.x, y - a.y) < 2) || (last && Math.hypot(x - b.x, y - b.y) < 2)) continue;
    if (env.clear(x, y) * 2 < wKm) { if (!prev || Math.hypot(x - prev.x, y - prev.y) > 2) out.push({ x, y }); prev = { x, y }; }
  }
  return out;
}
function trace(p) { const out = []; for (let q = p; q; q = q.parent) out.push(q); return out.reverse().map(({ parent, d2, ...q }) => q); }

// The whole route through the waypoints. → {ok, pts, legs: [{from, to, t0, t1}], reason}
// The clearance for a leg: the one asked for, unless it closes the passes the natural way goes
// through; then the largest of ½, 0.1 nm, 0.05 nm (or none) whose way by water is within ~15%
// (+1 km) of the way with no clearance at all, eased only near the narrow places (env.easeFor:
// within 1.5 km of them; the full clearance holds elsewhere), or for the whole leg where that
// can't be found. → {clearKm, ease, eased: {from, to, extraKm, spots} | null}
export function legClearance(env, a, b, clearKm, wps) {
  if (!env.toGo || !(clearKm > 0)) return { clearKm: clearKm || 0, eased: null };
  const d = (c) => env.toGo(b.x, b.y, c, wps)(a.x, a.y), d0 = d(0), dc = d(clearKm);
  if (!Number.isFinite(d0) || dc <= d0 * 1.15 + 1) return { clearKm, eased: null };
  const extraKm = Number.isFinite(dc) ? dc - d0 : Infinity;
  for (const c of [clearKm / 2, 0.185, 0.093, 0].filter((c) => c < clearKm)) {
    const dcc = c ? d(c) : d0;
    if (dcc > d0 * 1.15 + 1) continue;
    const ease = env.easeFor?.(a, b, clearKm, c, wps);
    if (ease && env.toGo(b.x, b.y, clearKm, wps, ease)(a.x, a.y) <= dcc * 1.15 + 1) return { clearKm, ease, eased: { from: clearKm, to: c, extraKm, spots: ease.spots } };
    return { clearKm: c, eased: { from: clearKm, to: c, extraKm } };
  }
  return { clearKm: 0, eased: { from: clearKm, to: 0, extraKm } };
}

export async function planRoute(env, boat, opts, wps, t0, { onProgress, signal } = {}) {
  let t = t0, pts = [];
  const legs = [], eased = [];
  for (let i = 0; i < wps.length - 1; i++) {
    const from = i ? pts.at(-1) : wps[0], last = i === wps.length - 2;
    const lc = legClearance(env, from, wps[i + 1], opts.limits?.clearKm || 0, wps);
    if (lc.eased) eased.push({ leg: i + 1, ...lc.eased });
    const legOpts = lc.eased ? { ...opts, limits: { ...opts.limits, clearKm: lc.clearKm, ease: lc.ease || null } } : opts;
    const r = await routeLeg(env, boat, legOpts, { x: from.x, y: from.y }, wps[i + 1], t, { wps, signal, gateKm: last ? 0 : opts.gateKm || 0, first: i === 0, last, onStep: (s, front, refused) => onProgress?.({ leg: i, step: s, front, refused }) });
    if (!r.ok) return { ok: false, reason: wps.length > 2 ? `leg ${i + 1}: ${r.reason}` : r.reason, why: r.why, until: r.until, legs, pts, eased, partial: r.partial ? (pts.length ? pts.concat(r.partial.slice(1)) : r.partial) : pts.length ? pts : null };
    legs.push({ from: i, to: i + 1, t0: t, t1: r.pts[r.pts.length - 1].t });
    pts = pts.length ? pts.concat(r.pts.slice(1)) : r.pts;
    t = r.pts[r.pts.length - 1].t;
  }
  return { ok: true, pts, legs, eased };
}

// Along a fixed track (points {x, y}), at a steady speed through the water (kn), holding the track
// against the current's cross-set: the time taken, starting at t0. → {t1, foulMin, fairMin, maxFoulKt}
// (ms, minutes against / with more than ½ kt of current). null if a stretch can't be made good
// (a cross-set stronger than the boat, or a foul current faster than it).
export function alongTrack(env, track, kn, t0, { currents = true } = {}) {
  let t = t0, foul = 0, fair = 0, maxFoul = 0;
  const V = kn * 0.514444;
  for (let i = 0; i < track.length - 1; i++) {
    const a = track[i], b = track[i + 1], [sx, sy] = env.scale ? env.scale((a.y + b.y) / 2) : ONE, d = Math.hypot((b.x - a.x) / sx, (b.y - a.y) / sy) * 1000;
    if (d < 1) continue;
    const n = Math.max(1, Math.ceil(d / 600)), ex = (b.x - a.x) / sx / (d / 1000), ey = (b.y - a.y) / sy / (d / 1000);
    for (let k = 0; k < n; k++) {
      const f = (k + 0.5) / n, x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f;
      const c = currents ? env.current(x, y, t) : null, cu = c?.u || 0, cv = c?.v || 0;
      const along = cu * ex + cv * ey, cross = -cu * ey + cv * ex;
      if (Math.abs(cross) >= V) return null;
      const sog = Math.sqrt(V * V - cross * cross) + along;
      if (sog <= 0.1) return null;
      const s = d / n / sog;
      if (along < -0.257) foul += s; else if (along > 0.257) fair += s;
      maxFoul = Math.max(maxFoul, -along * 1.943844);
      t += s * 1000;
    }
  }
  return { t1: t, foulMin: foul / 60, fairMin: fair / 60, maxFoulKt: maxFoul };
}
