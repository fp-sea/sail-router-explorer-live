// A routing worker: builds the environment once (land, wind runs, currents), then routes on request.
// Several run side by side for departure sweeps and sensitivity runs (pool.js).
//
// Messages in:  {type: "init", cfg}  → {type: "ready", info}
//               {type: "route", id, task}  → {type: "result", id, result} (or {type: "error", id, error})
// cfg: {region: its id, sources: [{model, cycle, short}], tA, tB, currents: "sscofs"|"sscofs-only"|"noaa"|"none",
//       sscofsCycle, romsCycle, swellCycle, smoothKm, noWind: true to plan at a steady speed with no wind forecast (opts.fixedKn)}   (currents "roms": PacIOOS's model alone; "blend": the region's model + stations)
// (sim.gates: [{lat, lon}]: for the first line, when it passes each)
// task: {wps: [{lat, lon, name}], t0, boat (settings + polar), opts, variant: {windScale, windVeer,
//        currentScale, currentShiftMin, currents (other source), sources (subset by index), boatScale},
//        simplify: {tolKm} | null, keepPts: bool, line: {tolKm} (also return the route as straight lines to sail)}
//        straight: {maxLegs, engine, gainMin, most, nodes, full}: the best plan for each number of straight legs (legs.js), `line` the one
//          picked; full: that plan in the route's place → straight {plans, pick, curve}, curve {track, hours, motorH, nm}}
//   or, with `sim`: {lines: [[{lat, lon, waitUntil?}]], full: bool}: sail those fixed plans, not a new route → {runs: [per line]};
//   or `shortest: true` → {line}: the shortest way by water. cfg.extra: other wind runs for the uncertainty runs only.
//   variant.eddies: {seed, km, corrKm}: the model's current with its eddies moved (env.js ShiftedField)

import { BUILD } from "./region.js?v=20270102055014";
import { loadRegion, CurrentField, SscofsField, MixedField, SmoothedField, ScaledField, BlendField, RomsField, ModelOrStations, SwellField, loadWindSource, makeWind, makeEnv, makeMemberWind, sampleSource, ShiftedField } from "./env.js?v=20270102055014";
import { loadStations } from "./currents.js?v=20270102055014";
import { planRoute } from "./router.js?v=20270102055014";
import { makeBoat } from "./polars.js?v=20270102055014";
import { simplifyRoute } from "./simplify.js?v=20270102055014";
import { legPlans, pickLegs } from "./legs.js?v=20270102055014";
import { guideTable, landCut, glassAlong } from "./underway.js?v=20270102055014";
import { boatTable, sampleAround } from "./around.js?v=20270102055014";
import { floatWalls } from "./bridges.js?v=20270102055014";
import { roundWalls, builtSpots } from "./walls.js?v=20270102055014";
import { shutGrid, openWays, passes, followed, alongChannels, noSpurs, keepSides, wrongSide, closedAreas, areasEvery } from "./avoid.js?v=20270102055014";
import { trueKm } from "./geo.js?v=20270102055014";
import { sailPlan, driftLeg, planLine, shortestLine, beatRoom } from "./sail.js?v=20270102055014";

let SW = null, R = null, W = null, X = [], REFS = null, CH = null, fields = {}, cfg = null;
const log = (msg) => postMessage({ type: "progress", msg });

// No wind forecast: nothing blows, and nothing is said of the wind
const CALM = () => ({ at: () => ({ u: 0, v: 0, g: 0, src: "", S: null }), wx: () => null, tMin: cfg.tA, tMax: cfg.tB });
async function init(c) {
  cfg = c;
  if (R?.id !== c.region) R = await loadRegion(c.region);
  W = []; const NM = R.region.names || {};                       // (what the ensemble, current and swell models are called here)
  for (const s of c.sources) {
    const S = await loadWindSource(c.region, s.model, s.cycle, s.short, c.tA, c.tB, { quarter: !!c.quarter }); W.push(S);
    // where the run itself ends, when it's loaded only for this passage: the next one fades in before that, not before the end of what's loaded
    if (S?.times?.length && s.end > S.times.at(-1) && S.times.at(-1) >= c.tB) S.runEnd = s.end;
  }
  X = (await Promise.all((c.extra || []).map((s) => loadWindSource(c.region, s.model, s.cycle, s.short, c.tA, c.tB).catch(() => null)))).filter((S) => S?.times.length > 1);
  REFS = c.refs ? await loadWindSource(c.region, "refs", c.refs, NM.refs || "REFS", c.tA, c.tB).catch(() => null) : null;
  CH = c.chances ? await loadWindSource(c.region, "chances", c.chances, "REFS", c.tA, c.tB).catch(() => null) : null;
  if (CH && CH.times.length < 2) CH = null;
  fields = {};
  const st = await loadStations(c.region, c.tA, c.tB);
  for (const s of st) { const p = R.proj.toXY(s.lat, s.lon); s.x = p.x; s.y = p.y; }
  const noaa = new CurrentField(st, R.land, 5);
  noaa.prepare(c.tA - 3600e3, c.tB + 3600e3, 600e3);
  fields.noaa = noaa;
  if (c.sscofsCycle) {                                    // (loaded whatever the mode: sensitivity compares the sources)
    log("Placing the SSCOFS mesh on the water…");
    const sc = await SscofsField.open(c.sscofsCycle, R.land, R.proj);
    if (sc) {
      await sc.prepare(c.tA, c.tB);
      fields.sscofsOnly = new MixedField({ ...sc, weakAt: () => null, covers: (t) => sc.covers(t), sample: (...a) => sc.sample(...a), label: sc.label, weak: [] }, noaa);
      fields.sscofs = new MixedField(sc, noaa);
      fields.sscofsMeta = { label: sc.label, t0: sc.meta.t0, t1: sc.meta.t1, lost: sc.lost, needed: sc.needed, shared: !!sc.meta.shared, weak: (sc.weak || []).map((w) => ({ name: w.name, ratio: w.ratio, lat: w.lat, lon: w.lon })) };
    }
  }
  if (c.romsCycle) {
    // (hours either side, for the curve through time)
    const S = await loadWindSource(c.region, "roms", c.romsCycle, NM.roms || "ROMS", c.tA - 4 * 3600e3, c.tB + 4 * 3600e3).catch(() => null);
    if (S?.times.length > 1) { const f = new RomsField(S, R.proj); fields.roms = new ModelOrStations(f, noaa); fields.romsMeta = { label: S.label, t0: f.t0, t1: f.t1 }; }
  }
  const sw = c.swellCycle ? await loadWindSource(c.region, "ww3", c.swellCycle, NM.ww3 || "WW3", c.tA, c.tB).catch(() => null) : null;
  SW = sw?.times.length > 1 ? new SwellField(sw, R.proj, R.region.swellShelter ? R.fetchGrid : null) : null;
  return {
    roms: fields.romsMeta || null, swell: SW ? { label: SW.label, t0: SW.t0, t1: SW.t1 } : null,
    sources: W.map((S) => { const q = S.fine?.times.filter((t) => t % 3600e3); return { id: S.id, label: S.label, t0: S.times[0], t1: S.times.at(-1), quarter: q?.length ? [q[0] - 900e3, q.at(-1) + 900e3] : null }; }),
    extra: X.map((S) => ({ label: S.label, t0: S.times[0], t1: S.times.at(-1) })),
    refs: REFS ? { label: REFS.label, t0: REFS.times[0], t1: REFS.times.at(-1), fields: REFS.fields } : null,
    chances: CH ? { label: CH.label, t0: CH.times[0], t1: CH.times.at(-1) } : null,
    stations: st.length, stationsUntil: st.until, unpredicted: [...(st.missing || []).map((q) => ({ ...q, lost: true })), ...(st.bare || [])], sscofs: fields.sscofsMeta || null,
  };
}

// eddies: {seed, km, corrKm}: the model's eddies moved about (not the stations' predictions)
function fieldFor(mode, smoothKm, eddies = null) {
  const moved = (f) => (eddies && f && f !== fields.noaa ? new ShiftedField(f, R.land, R.proj.box, cfg.tA, cfg.tB, eddies) : f);
  if (fields.roms && (mode === "roms" || mode === "blend")) return mode === "blend" ? new BlendField(moved(fields.roms), fields.noaa) : moved(fields.roms);
  let f = mode === "none" ? null : mode === "noaa" ? fields.noaa : mode === "sscofs-only" ? (fields.sscofsOnly || fields.noaa) : (fields.sscofs || fields.noaa);
  if (f && smoothKm > 0 && f !== fields.noaa) f = new SmoothedField(f, R.land, smoothKm);    // (smooth the model, not the stations)
  f = moved(f);
  if (mode === "blend" && fields.sscofs) f = new BlendField(f, fields.noaa);
  return f;
}

// The wind and current on a lat/lon grid at time t, for the chart's overlay:
// {nx, ny, lat0, lat1, lon0, lon1, wind: [u, v, g] per cell (m/s, NaN outside the data), cur: [u, v] (m/s, NaN on land)}
function sampleField(f) {
  const field = fieldFor(cfg.currents, cfg.smoothKm);
  if (f.curOnly) {                                          // (the moving flow: a fine grid, only the current)
    const { nx, ny } = f, cur = new Float32Array(nx * ny * 2).fill(NaN), env = makeEnv(R, { tMax: 0 }, field);
    for (let k = 0; field && k < nx * ny; k++) {
      const p = R.proj.toXY(f.lat0 + ((f.lat1 - f.lat0) * (Math.floor(k / nx) + 0.5)) / ny, f.lon0 + ((f.lon1 - f.lon0) * ((k % nx) + 0.5)) / nx);
      const c = env.water(p.x, p.y) ? field.sample(p.x, p.y, f.t) : null;
      if (c) { cur[2 * k] = c.u; cur[2 * k + 1] = c.v; }
    }
    return { ...f, cur };
  }
  const wind = cfg.noWind ? { at: () => null, wx: () => null, tMin: cfg.tA, tMax: cfg.tB } : makeWind(W, R.proj), env = makeEnv(R, wind, field);
  const { nx, ny, lat0, lat1, lon0, lon1, t } = f, wv = new Float32Array(nx * ny * 3).fill(NaN), cv = new Float32Array(nx * ny * 2).fill(NaN);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const lat = lat0 + ((lat1 - lat0) * (j + 0.5)) / ny, lon = lon0 + ((lon1 - lon0) * (i + 0.5)) / nx, p = R.proj.toXY(lat, lon), k = j * nx + i;
    // (wind marks only where there's water in or beside the cell: the land stays clear)
    const near = [[0, 0], [-0.4, 0], [0.4, 0], [0, -0.4], [0, 0.4]].some(([a, b]) => { const q = R.proj.toXY(lat + (a * (lat1 - lat0)) / ny, lon + (b * (lon1 - lon0)) / nx); return env.water(q.x, q.y); });
    const w = near && wind.at(p.x, p.y, t);
    if (w) { wv[3 * k] = w.u; wv[3 * k + 1] = w.v; wv[3 * k + 2] = w.g; }
    if (field && env.water(p.x, p.y)) { const c = field.sample(p.x, p.y, t); if (c) { cv[2 * k] = c.u; cv[2 * k + 1] = c.v; } }
  }
  return { ...f, wind: wv, cur: cv, src: wind.at(R.proj.toXY((lat0 + lat1) / 2, (lon0 + lon1) / 2).x, R.proj.toXY((lat0 + lat1) / 2, (lon0 + lon1) / 2).y, t)?.src || "" };
}

// The squares to keep out of for a passage, with the ways it needs opened: the same for every variant of it
const SHUT = new Map();
function shutFor(limits, wps) {
  const dm = R.haz ? +limits?.minDm || 0 : 0, zones = [...(limits?.zones || []).filter((z) => z.on), ...(limits?.closed ? closedAreas(R) : [])]; const mast = +limits?.mast || 0, W = R.bridges && floatWalls(R.bridges.list, R.land, R.proj, mast, R.bridges.stations);
  if (!dm && !zones.length && !W) return { grid: null, opened: [], round: [], shut: 0 };
  const key = JSON.stringify([R.id, dm, !!limits?.closed, limits?.zones, mast, wps.map((w) => [w.x.toFixed(2), w.y.toFixed(2)])]); let v = SHUT.get(key);
  if (!v) {
    const make = (Q) => { const grid = shutGrid(R.land, R.haz, dm, zones, R.proj); if (Q) { for (const k of Q.shut) grid[k] |= 2; grid.tight = new Uint8Array(grid.length); for (const k of Q.near) grid.tight[k] = 1; } return { grid, ...openWays(R.land, grid, wps) }; };
    v = make(W); if (v.shut && W?.low) v = make(floatWalls(R.bridges.list, R.land, R.proj, mast, R.bridges.stations, false));       // (no way but under one too low: planned all the same, and the Summary says she doesn't fit)
    SHUT.set(key, v); if (SHUT.size > 4) SHUT.delete(SHUT.keys().next().value); }
  return v;
}

async function route(task) {
  if (task.field) return sampleField(task.field);
  if (task.around) {                                                            // (the forecast round one place: around.js)
    const w = cfg.noWind || !W.length ? null : makeWind(W, R.proj), field = fieldFor(cfg.currents, cfg.smoothKm), e = makeEnv(R, w || CALM(), field), S = shutGrid(R.land, R.haz, R.haz ? +task.around.minDm || 0 : 0, [...(task.around.zones || []), ...(task.around.closed ? closedAreas(R) : [])], R.proj), L = R.land;
    return { ok: true, around: sampleAround({ mb: w && ((x, y, t) => w.wx(x, y, t)?.mslp), wind: w && ((x, y, t) => w.at(x, y, t)), current: field && ((x, y, t) => field.sample(x, y, t)), wet: e.water, toXY: (a, b) => R.proj.toXY(a, b), shut: (x, y) => { const i = Math.round((x - L.x0) / L.dxy), j = Math.round((y - L.y0) / L.dxy); return i >= 0 && j >= 0 && i < L.nx && j < L.ny && !!S[j * L.nx + i]; } }, task.around), ...(task.boat ? { table: boatTable(makeBoat(task.boat.polar, task.boat)) } : {}) };
  }
  const v = task.variant || {};
  fields.sscofs?.usedNoaa?.clear?.();
  const srcs = v.sources ? v.sources.map((i) => W[i]).filter(Boolean) : W;
  const wind = cfg.noWind ? CALM() : v.mc ? makeMemberWind(srcs, REFS, R.proj, { ...v.mc, direct: !!task.sim }, cfg.tA, cfg.tB, X) : makeWind(srcs, R.proj, { scale: v.windScale ?? 1, veerDeg: v.windVeer ?? 0 });
  let field = fieldFor(v.currents || cfg.currents, v.smoothKm ?? cfg.smoothKm, v.eddies || null);
  if (field && ((v.currentScale ?? 1) !== 1 || v.currentShiftMin)) field = new ScaledField(field, v.currentScale ?? 1, (v.currentShiftMin || 0) * 60e3);
  let env = makeEnv(R, wind, field, v.noSwell ? null : SW);
  // (sensitivity: another polar for the same boat, v.polar)
  const boat = makeBoat(v.polar || task.boat.polar, { ...task.boat, ...(v.boat || {}), efficiency: (task.boat.efficiency ?? 100) * (v.boatScale ?? 1),
    overlay: v.overlayToggle ? (task.boat.overlay ? null : task.boat.overlayAvail) : task.boat.overlay });
  const opts = { ...task.opts, ...(v.motorOff ? { motor: false } : {}), ...(v.motorOn ? { motor: true } : {}), currents: !!field };
  // A waypoint on land in the 200 m grid can never be reached (the router would circle it): moved to the
  // nearest water at least 50 m off, within 1.6 km, and reported.
  const snapped = [];
  const wps = task.wps.map((w) => {
    const p = { ...w, ...R.proj.toXY(w.lat, w.lon) };
    if (w.pass) {                                                                // (a named passage: onto its charted channel, where there's one within half a kilometer)
      let b = null, bd = 0.5; for (const c of R.haz?.channels || []) for (const q of c.pts) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd && env.water(q.x, q.y)) { bd = d; b = q; } }
      if (b) return { ...p, x: b.x, y: b.y };
    }
    if (env.water(p.x, p.y) && env.clear(p.x, p.y) >= 0.05) return p;
    for (let r = 0.1; r <= 1.6; r += 0.1) {
      let best = null;
      for (let a = 0; a < 360; a += 10) { const x = p.x + r * Math.sin(a * Math.PI / 180), y = p.y + r * Math.cos(a * Math.PI / 180); if (env.water(x, y) && env.clear(x, y) >= 0.05 && (!best || env.clear(x, y) > env.clear(best.x, best.y))) best = { x, y }; }
      if (best) { snapped.push({ name: w.name, km: Math.round(r * 10) / 10 }); return { ...p, ...best }; }
    }
    return p;
  });
  const t0 = task.t0, AV = shutFor(opts.limits, wps);
  if (AV.shut) return { ok: false, reason: `leg ${AV.shut}: a no-go zone, a charted closed area or a floating bridge is in the way: ${wps[AV.shut - 1].name || "its start"} to ${wps[AV.shut].name || "its end"}`, zone: true, snapped };
  if (AV.grid) env = makeEnv(R, wind, field, v.noSwell ? null : SW, AV.grid);
  opts.beatRoom = beatRoom(env, opts.limits?.clearKm || 0, wps);                // (how wide the boards of a beat can be)
  if (task.guide) {                                                             // (the plan on screen, packed to steer by: underway.js)
    const legs = task.guide.map((l) => ({ ...l, a: { ...l.a, ...R.proj.toXY(l.a.lat, l.a.lon) }, b: { ...l.b, ...R.proj.toXY(l.b.lat, l.b.lon) } }));
    const where = (t) => { const l = legs.find((q) => t <= q.b.t) || legs.at(-1), f = l.b.t > l.a.t ? Math.min(1, Math.max(0, (t - l.a.t) / (l.b.t - l.a.t))) : 0; return { x: l.a.x + (l.b.x - l.a.x) * f, y: l.a.y + (l.b.y - l.a.y) * f }; };
    return { ok: true, glass: glassAlong(where, (x, y, t) => wind.wx?.(x, y, t)?.mslp, legs[0].a.t, legs.at(-1).b.t), table: guideTable(env, boat, opts, legs), land: landCut(env.water, (a, b) => R.proj.toXY(a, b), legs.flatMap((l) => [l.a, l.b])), shoal: AV.grid ? landCut((x, y) => !env.shutAt(x, y), (a, b) => R.proj.toXY(a, b), legs.flatMap((l) => [l.a, l.b])) : null };
  }
  if (t0 < wind.tMin) return { ok: false, reason: "the wind forecast for the departure isn't here", early: wind.tMin };
  // Narrow passes the plan could take instead: those with a way through within these limits that isn't much farther → [{i, leg, km (more)}]
  if (task.passes) {
    const far = (a, b) => env.toGo(b.x, b.y, 0, wps)(a.x, a.y), d = wps.slice(1).map((w, i) => far(wps[i], w)), all = d.reduce((a, b) => a + b, 0), found = [];
    task.passes.forEach((q, i) => { const v = R.proj.toXY(q.lat, q.lon); let best = null; for (let k = 1; k < wps.length; k++) { const g = env.toGo(v.x, v.y, 0, wps), km = g(wps[k - 1].x, wps[k - 1].y) + g(wps[k].x, wps[k].y) - d[k - 1]; if (Number.isFinite(km) && (!best || km < best.km)) best = { i, leg: k, km }; } if (best && best.km < 0.08 * all + 1) found.push(best); });
    return { ok: true, passes: found };
  }
  if (task.shortest) { const L = shortestLine(env, wps, opts.limits.clearKm || 0); return { ok: !!L, line: L && toLL(L), snapped }; }
  // (sim.along: [{lat, lon, t}]: the day's wind at those places and times, kt)
  const along = task.sim?.along?.map((p) => { const q = R.proj.toXY(p.lat, p.lon), w = wind.at(q.x, q.y, p.t); return w ? Math.hypot(w.u, w.v) * 1.943844 : null; });
  if (task.sim) return { ok: true, run: wind.run || null, ...(along ? { along } : {}), runs: task.sim.lines.map((L, i) => simulate(env, boat, opts, L, t0, wps, task.sim.full, AV, i ? null : task.sim.gates)) };
  // For Details: where the search had got to each hour (up to 150 points of it), and what it refused
  const how = task.keepPts !== false ? { fronts: [], places: 0, steps: 0, refused: {} } : null; let nextFront = 0;
  const watch = ({ front, refused }) => {
    how.steps++; how.places += front.length; for (const [k, v] of Object.entries(refused)) how.refused[k] = (how.refused[k] || 0) + v;
    const t = front[0]?.t; if (!(t >= nextFront)) return; nextFront = t + 3600e3;
    const F = front.filter((p) => !p.m?.hold), by = Math.max(1, F.length / 150), at = []; for (let i = 0; i < F.length; i += by) { const q = R.proj.toLatLon(F[Math.floor(i)].x, F[Math.floor(i)].y); at.push([+q.lat.toFixed(4), +q.lon.toFixed(4)]); }
    if (at.length) how.fronts.push({ t, at });
  };
  const r = await planRoute(env, boat, opts, wps, t0, how ? { onProgress: watch } : {});
  r.wps = wps;
  // onto the charted channels, where it goes through one (avoid.js: alongChannels)
  const open = env.passMask(0, wps), clearLine = (A, B) => { const n = Math.max(1, Math.ceil(Math.hypot(B.x - A.x, B.y - A.y) / 0.05)); for (let k = 1; k < n; k++) if (!env.passable(A.x + ((B.x - A.x) * k) / n, A.y + ((B.y - A.y) * k) / n, open)) return false; return true; };
  const asked = (p) => !!p.waitUntil || !!p.must || wps.some((w) => Math.hypot(w.x - p.x, w.y - p.y) < 0.02), stays = (p) => !!p.waitUntil || wps.some((w) => !w.pass && Math.hypot(w.x - p.x, w.y - p.y) < 0.02), whole = (L) => walled(noSpurs(follow(L.map(tag)), { fixed: stays }), asked).map(untag), follow = (L, fixed = asked) => keepSides(alongChannels(L, R.haz?.channels, { fixed, clear: clearLine, land: R.land }), R.haz?.marks, { clear: clearLine });
  // …and round anything built that the squares are too wide to show (walls.js)
  const L0 = R.land, sq = (x, y) => { const i = Math.round((x - L0.x0) / L0.dxy), j = Math.round((y - L0.y0) / L0.dxy); return i < 0 || j < 0 || i >= L0.nx || j >= L0.ny ? -1 : j * L0.nx + i; }, least = opts.limits?.minDm || 54;
  const dear = (x, y) => { const k = sq(x, y); return k < 0 || L0.mask[k] === 1 ? 4 : R.haz && R.haz.depth[k] < least ? 2.5 : 1; }, spots = (R.haz?.list || []).filter((h) => h.dm == null || h.dm < least), tag = (p, i) => (p.bend ? p : { ...p, k0: i }), untag = ({ k0, ...p }) => p;
  const walled = (L, fixed) => roundWalls(L, R.walls, { fixed, cost: dear, marks: R.haz?.marks || [], spots, lanes: (R.haz?.channels || []).map((c) => c.pts) });
  const onto = (Q) => {                                                           // (a track: the points put in take their time from where they stand on it, all else from the nearest of its points)
    let i = -1; const held = (p) => !!p.m?.hold || asked(p); return walled(follow(Q.map(tag), held), held).map(untag).map((p) => { if (!p.bend) return p; i = Math.min(Q.length - 1, Math.floor(p.at)); const a = Q[i], b = Q[Math.min(Q.length - 1, i + 1)], t = a.t + (b.t - a.t) * (p.at - i), q = p.at - i < 0.5 ? a : b; return { ...q, x: p.x, y: p.y, t, c: env.cond(p.x, p.y, t) || q.c, via: undefined }; });
  };
  // (the bends inside a step too: without them a straight leg could cut the corner of a winding channel)
  const bent = r.ok ? { ...r, pts: expand(r.pts) } : r;
  const steeredXY = () => whole(planLine(env, bent, simplifyRoute(env, boat, opts, bent, task.line), wps, opts.limits.clearKm || 0)), steered = () => toLL(steeredXY());
  // straight legs: the best plan for each number of them, and the one the settings pick
  const Q = task.straight && r.ok ? legPlans(env, boat, opts, r, wps, { ...task.straight, follow: whole }) : null;
  // none found, on a very winding way: the track's own line, which is clear of land, is the plan to steer
  if (Q && !Q.plans.length) { const L = steeredXY(), s = sailPlan(env, boat, opts, L, t0); if (s.ok) { const st = stats(s.pts, opts); Q.plans.push({ n: L.length - 1, bends: L.filter((p) => p.bend).length, line: L.map(({ x, y, waitUntil }) => ({ x, y, ...(waitUntil ? { waitUntil } : {}) })), cost: st.hours, hours: st.hours, motorH: st.motorH, tacks: s.tacks, over: 0 }); } }
  const pick = Q?.plans.length ? pickLegs(Q.plans, task.straight.gainMin, task.straight.most || Infinity) : -1;
  const chosen = pick >= 0 ? toLL(Q.plans[pick].line) : null;
  const own = task.fixed && r.ok ? chosen || steered() : null;
  const out = { ok: r.ok, reason: r.reason, why: r.why, until: r.until, legs: r.legs, eased: r.eased, t0, snapped, how };
  if (task.fixed) { out.fixedRun = simulate(env, boat, opts, task.fixed, t0, wps); out.ownRun = own && simulate(env, boat, opts, own, t0, wps); }     // (the plan kept, and the new route, both sailed line by line: like with like)
  const pts = r.ok ? onto(expand(r.pts)) : expand(r.partial);
  if (pts?.length) {
    out.t1 = pts.at(-1).t;
    out.stats = stats(pts, opts);
    // the shortest way by water through the waypoints (round islands, not across them), for "how directly"
    let wkm = 0;
    for (let i = 1; i < wps.length; i++) wkm += byWater(env, wps[i - 1], wps[i], wps);
    out.stats.waterNm = wkm / 1.852;
    if (task.keepPts !== false) out.pts = describeCurrent(pts, pts.map((p) => pack(p, env, R)));
    else out.track = pts.map((p) => { const ll = R.proj.toLatLon(p.x, p.y); return [ll.lat, ll.lon, p.t]; });   // (every point: thinned tracks cut corners over land)
    if (task.gates) out.sig = signature(pts, task.gates);
    if (r.ok && task.line) out.line = chosen || steered();
    if (r.ok && task.simplify) {
      const s = simplifyRoute(env, boat, opts, bent, task.simplify);
      const ll = (q) => R.proj.toLatLon(q.x, q.y);
      if (s) out.simple = { minutes: s.minutes, tolKm: s.tolKm, t1: s.pts.at(-1).t, pts: describeCurrent(s.pts, s.pts.map((p) => pack(p, env, R))), turns: s.turns.map((q) => ({ ...ll(q), t: q.t, kind: q.kind })),
        legs: s.legs.map((l) => ({ kind: l.kind, down: !!l.down, tacks: l.tacks, steer: l.steer, motor: l.motor, asSailed: !!l.asSailed, a: { ...ll(l.a), t: l.a.t }, b: { ...ll(l.b), t: l.b.t } })) };
    }
  }
  // the plan to steer takes the place of the curving track, which is kept beside it
  if (chosen && task.straight.full) {
    const s = simulate(env, boat, opts, chosen, t0, wps, true);
    if (s.ok) { delete s.fixed; Object.assign(out, s, { eased: out.eased, snapped: out.snapped, stats: { ...s.stats, waterNm: out.stats.waterNm }, curve: { track: out.pts.map((p) => [p.lat, p.lon]), hours: out.stats.hours, motorH: out.stats.motorH, nm: out.stats.nm }, straight: { ...Q, pick, best: pick, plans: Q.plans.map((p) => ({ ...p, line: toLL(p.line) })) } }); }
  }
  // (departures and destinations compared: the time of the plan that would be steered, not the search's track)
  if (chosen && task.straight.timed) {
    const L = Q.plans[pick].line, s = sailPlan(env, boat, opts, L, t0);
    if (s.ok) { out.t1 = s.t1; out.stats = { ...stats(s.pts, opts), tacks: s.tacks, waterNm: out.stats.waterNm }; out.track = s.pts.map((p) => { const q = R.proj.toLatLon(p.x, p.y); return [q.lat, q.lon, p.t]; }); }
  }
  if (task.keepPts !== false) charts(out, opts, AV);
  if (["sscofs", "blend"].includes(v.currents || cfg.currents) && fields.sscofs?.usedNoaa?.size) out.usedNoaa = [...fields.sscofs.usedNoaa];
  return out;
}

const toLL = (L) => L.map((p) => { const ll = R.proj.toLatLon(p.x, p.y); return { lat: ll.lat, lon: ll.lon, ...(p.waitUntil ? { waitUntil: p.waitUntil } : {}) }; });

// What the charts say of the water a route passes over (avoid.js), put on it
function charts(out, opts, AV) {
  if (!(out.pts?.length > 1)) return;
  const dm = +opts.limits?.minDm || 0, ll = (p) => R.proj.toLatLon(p.x, p.y);
  out.areas = R.areas ? { fetched: R.areas.fetched, only: R.areas.only, on: areasEvery(R, out.pts.map((p) => R.proj.toXY(p.lat, p.lon))).map(({ at, at1, ...a }) => { const q = ll({ x: a.x1, y: a.y1 }), T = (v) => { const i = Math.min(out.pts.length - 2, Math.floor(v)), u = out.pts[i].t, w = out.pts[i + 1].t; return u == null || w == null ? null : u + (w - u) * (v - i); }; return { ...a, ...ll(a), lat1: q.lat, lon1: q.lon, t: T(at), t1: T(at1) }; }) } : null;
  const built = R.walls && [...new Map([out.pts, ...(out.line ? [out.line] : [])].flatMap((L) => builtSpots(R.walls, L.map((p) => R.proj.toXY(p.lat, p.lon)))).map((h) => [`${Math.round(h.x * 10)},${Math.round(h.y * 10)}`, { ...ll(h), shore: h.shore }])).values()]; out.built = built || null;      // (null: no piers known for this region)
  if (!R.haz) out.charted = { none: true };
  else { const c = passes(R.land, R.haz, out.pts.map((p) => R.proj.toXY(p.lat, p.lon)), { dm: dm || 54 }); out.charted = { on: R.haz.charted, model: R.haz.model, dm, least: c.least, where: c.where && ll(c.where), blindNm: c.blindKm / 1.852, blind: c.blindAt && ll(c.blindAt), near: c.near.slice(0, 200).sort((a, b) => a.leg - b.leg).map((h) => ({ ...ll(h), kind: h.kind, dm: h.dm, nm: h.km / 1.852, side: h.side })), count: c.near.length, ways: followed(R.haz.channels, out.pts.map((p) => R.proj.toXY(p.lat, p.lon))).map((w) => ({ name: w.name, least: w.least, ...ll(w.pts[w.pts.length >> 1]) })), marks: wrongSide(R.haz.marks, out.pts.map((p) => R.proj.toXY(p.lat, p.lon))).map((q) => ({ ...ll(q.mark.a), name: q.mark.name })), marked: !!R.haz.marks, opened: AV.opened.map((o) => ({ ...ll(o), nm: o.km / 1.852 })), round: AV.round.map((o) => ({ leg: o.leg, nm: o.km / 1.852 })) }; }
}

// One fixed plan sailed (sail.js). full: in the shape of a route, for the page to show; else its figures.
// gates: [{lat, lon}]: also when she passes nearest each (at)
function simulate(env, boat, opts, L, t0, wps, full, AV = null, gates = null) {
  const line = L.map((p) => ({ ...R.proj.toXY(p.lat, p.lon), waitUntil: p.waitUntil })), s = sailPlan(env, boat, opts, line, t0);
  const st = s.pts?.length > 1 ? { ...stats(s.pts, opts), tacks: s.tacks ?? 0 } : null;
  if (!full) return { ok: s.ok, reason: s.reason, t0, t1: s.t1, stats: st, ...(gates && s.ok ? { at: gates.map((g) => passedAt(s.pts, R.proj.toXY(g.lat, g.lon))) } : {}) };
  if (!s.ok) return { ok: false, reason: s.reason, t0, legs: [], pts: [] };
  const ll = (q) => R.proj.toLatLon(q.x, q.y), pts = describeCurrent(s.pts, s.pts.map((p) => pack(p, env, R)));
  let km = 0; for (let i = 1; i < wps.length; i++) km += byWater(env, wps[i - 1], wps[i], wps);
  const engineAt = (t) => { const p = s.pts.find((q) => q.t >= t && q.h != null); return !!p?.m?.motor; };
  const drift = (l) => { const d = l.kind === "leg" ? driftLeg(env, boat, opts, l, engineAt) : null; return d && { off: d.off, most: d.most, along: d.along, end: d.end, track: d.pts.map((p) => { const q = ll(p); return [q.lat, q.lon]; }) }; };
  // the water a beat's boards need, as an outline: out along one side of the line and back along the other
  const zone = (l) => {
    if (l.kind !== "beat") return null;
    const d = Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y) || 1, ex = (l.b.y - l.a.y) / d, ey = -(l.b.x - l.a.x) / d, L = [], Rt = []; let from = l.a, most = [0, 0];
    for (const p of s.pts) if (p.t > l.a.t && p.t <= l.b.t) { const [a, b] = p.wide || [0, 0]; for (const q of [from, p]) { L.push(ll({ x: q.x - ex * a, y: q.y - ey * a })); Rt.unshift(ll({ x: q.x + ex * b, y: q.y + ey * b })); } most = [Math.max(most[0], a), Math.max(most[1], b)]; from = p; }
    return { ring: [...L, ...Rt].map((q) => [q.lat, q.lon]), most };
  };
  const legs = s.legs.map((l) => ({ drift: drift(l), zone: zone(l), boards: l.boards, steers: l.steers, kind: l.kind, down: !!l.down, tacks: l.tacks, steer: l.steer, motor: l.motor, a: { ...ll(l.a), t: l.a.t }, b: { ...ll(l.b), t: l.b.t } }));
  const out = { ok: true, fixed: true, t0, t1: s.t1, stats: { ...st, waterNm: km / 1.852 }, pts, legs: [{ from: 0, to: wps.length - 1, t0, t1: s.t1 }], eased: [], snapped: [], line: L,
    simple: { minutes: 0, tolKm: 0, t1: s.t1, pts, legs, turns: [{ ...ll(line[0]), t: t0 }, ...legs.map((l) => ({ ...l.b, kind: l.kind }))] } };
  if (AV) charts(out, opts, AV);
  return out;
}

// When a track is nearest to a place
function passedAt(P, q) {
  let best = Infinity, t = null;
  for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], dx = b.x - a.x, dy = b.y - a.y, f = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy || 1e-9))), d = Math.hypot(a.x + f * dx - q.x, a.y + f * dy - q.y); if (d < best) { best = d; t = a.t + f * (b.t - a.t); } }
  return t;
}

// The named passages a track goes through (within 2 km of the gate's point), in order: how the
// Monte Carlo groups members by the way they went.
function signature(pts, gates) {
  const G = gates.map((g) => ({ ...g, ...R.proj.toXY(g.lat, g.lon) })), out = [];
  for (const p of pts) for (const g of G) if (Math.hypot(p.x - g.x, p.y - g.y) < 2 && out.at(-1) !== g.name && !out.includes(g.name)) out.push(g.name);
  return out;
}

// The bends a narrow-channel move followed (router: p.via) put back as points, so the track drawn stays in
// the channel.
function expand(pts) {
  if (!pts) return pts;
  const out = [];
  for (const p of pts) {
    for (const [x, y, t] of p.via || []) out.push({ ...p, x, y, t, via: undefined });
    out.push(p);
  }
  return out;
}

const thin = (pts) => pts.filter((_, i) => i % 3 === 0 || i === pts.length - 1);

// A route point for the page: position, time, the move, and the conditions there (wind, current, waves, weather).
// For each point: the current along the way the boat is going (its course made good to the next point;
// + with it), and the tide's phase from the nearest NOAA station within 8 km (its flood direction):
// curAlong (kn), curCross (kn), curFav ("favorable" | "unfavorable" | "cross" | "slack"),
// curPhase ("flood" | "ebb" | "slack" | null), curStation (name).
function describeCurrent(raw, packed) {
  const st = fields.noaa?.stations || [];
  return packed.map((q, i) => {
    const a = raw[Math.max(0, i - (i === raw.length - 1 ? 1 : 0))], b = raw[Math.min(raw.length - 1, i + (i === raw.length - 1 ? 0 : 1))];
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy), cu = q.cu || 0, cv = q.cv || 0, spd = Math.hypot(cu, cv) * 1.943844;
    let along = 0, cross = 0;
    if (L > 0.01) { along = ((cu * dx + cv * dy) / L) * 1.943844; cross = ((cu * dy - cv * dx) / L) * 1.943844; }
    const fav = q.noCur ? null : spd < 0.2 ? "slack" : along >= 0.25 ? "favorable" : along <= -0.25 ? "unfavorable" : "cross";
    let near = null, nd = 8;
    for (const s of st) { const d = Math.hypot(s.x - raw[i].x, s.y - raw[i].y); if (d < nd) { nd = d; near = s; } }
    let phase = null;
    if (near && spd >= 0.2) { const r = near.flood * Math.PI / 180, f = cu * Math.sin(r) + cv * Math.cos(r); phase = f >= 0 ? "flood" : "ebb"; }
    else if (near && !q.noCur) phase = "slack";
    return { ...q, curAlong: along, curCross: cross, curFav: fav, curPhase: phase, curStation: near?.name || null };
  });
}

function pack(p, env, R) {
  const ll = R.proj.toLatLon(p.x, p.y), c = p.c || env.cond(p.x, p.y, p.t) || {};
  const wx = env.wind.wx(p.x, p.y, p.t) || {};
  for (const [S, F] of [[CH, ["p20", "p35", "pfog1", "pltng"]], [REFS, ["sspd", "wspd"]]]) if (S) for (const f of F) { const v = sampleSource(S, f, R.proj, p.x, p.y, p.t); if (Number.isFinite(v)) wx[f] = v; }
  const m = p.m || {}, bare = !!cfg.noWind, sw = env.swell?.full(p.x, p.y, p.t) || {};
  // over the ground: from the line sailed, or the course through the water (heading less leeway) and the current
  const hw = ((p.h ?? 0) - (m.lee || 0)) * Math.PI / 180, b = (m.bsp || 0) * 0.514444, cog = p.cog ?? (p.h == null || !b ? null : (Math.atan2(Math.sin(hw) * b + (env.current ? c.cu || 0 : 0), Math.cos(hw) * b + (env.current ? c.cv || 0 : 0)) * 180 / Math.PI + 360) % 360);
  return {
    cog, lee: p.h == null || m.motor ? null : Math.abs(m.lee || 0), vmg: p.vmg ?? null, tk: p.tk || null,
    sea: env.swell && !bare ? Math.sqrt((c.hs || 0) ** 2 + (c.swell2 || 0)) : null, sh: sw.sh, sp: sw.sp, sd: sw.sd,
    lat: ll.lat, lon: ll.lon, t: p.t, h: p.h ?? null, sog: p.sog ?? 0,
    bsp: m.bsp ?? 0, twa: m.twa ?? null, tws: bare ? null : m.tws ?? null, aws: m.aws ?? null, kite: m.kite || null, motor: !!m.motor, motorSail: !!m.motorSail, narrow: !!m.narrow, hold: !!m.hold, gate: !!m.gate, side: p.side || 0,
    noCur: env.field && env.current(p.x, p.y, p.t) ? undefined : true,       // (no current is known here: the route took it as still water, which is not the same as slack)
    ...(bare ? { u: NaN, v: NaN, g: NaN, hs: NaN, rating: 0 } : { u: c.u, v: c.v, g: c.g, hs: c.hs, rating: c.rating }), cu: c.cu, cv: c.cv, src: c.src, shore: c.shore,
    mslp: wx.mslp, vis: wx.vis, prate: wx.prate, tcc: wx.tcc, t2m: wx.t2m, ltng: wx.ltng,
    p20: wx.p20, p35: wx.p35, pfog1: wx.pfog1, pltng: wx.pltng, sspd: wx.sspd, wspd: wx.wspd,
  };
}

const scaleAt = (y) => R.proj.scale(y);
// By water between two waypoints in true km (the guide's distance, at the scale of the straight line between them)
function byWater(env, a, b, wps) { const d = env.toGo(b.x, b.y, 0, wps)(a.x, a.y), s = Math.hypot(b.x - a.x, b.y - a.y), k = s > 0.01 ? trueKm(scaleAt, a.x, a.y, b.x, b.y) / s : 1; return k * (Number.isFinite(d) ? d : s); }
function stats(pts, opts) {
  let beat = 0, reach = 0, run = 0, kite = 0;
  const winds = [];                                              // true wind at each step (kt): median and quartiles
  let dist = 0, motor = 0, hold = 0, tacks = 0, maxTws = 0, maxGust = 0, maxCur = 0, foul = 0, fair = 0, danger = 0, steep = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dt = (b.t - a.t) / 3600e3, m = b.m || {}, c = b.c || {};
    dist += trueKm(scaleAt, a.x, a.y, b.x, b.y);
    if (m.hold) hold += dt; else if (m.motor) motor += dt;
    else { const ta = Math.abs(m.twa ?? 90); if (ta < 65) beat += dt; else if (ta <= 125) reach += dt; else run += dt; if (m.kite) kite += dt; }
    if (!m.motor && !m.hold && !a.m?.motor && !a.m?.hold && a.side && b.side && a.side !== b.side) tacks++;
    maxTws = Math.max(maxTws, (m.tws || 0)); maxGust = Math.max(maxGust, (c.g || 0) * 1.943844);
    if (Number.isFinite(c.u)) winds.push(Math.hypot(c.u, c.v) * 1.943844);
    const cs = Math.hypot(c.cu || 0, c.cv || 0) * 1.943844; maxCur = Math.max(maxCur, cs);
    // fair / foul: the current along the way made good (a → b), while moving (not holding)
    const dl = Math.hypot(b.x - a.x, b.y - a.y);
    if (opts.currents && !m.hold && dl > 0.01) { const along = ((c.cu || 0) * (b.x - a.x) + (c.cv || 0) * (b.y - a.y)) / dl * 1.943844; if (along < -0.5) foul += dt; else if (along > 0.5) fair += dt; }
    if (c.rating >= 2) danger += dt; else if (c.rating >= 1) steep += dt;
  }
  const P0 = pts[0], P1 = pts.at(-1), straight = trueKm(scaleAt, P0.x, P0.y, P1.x, P1.y) / 1.852;
  winds.sort((a, b) => a - b);
  const q = (f) => (winds.length ? winds[Math.min(winds.length - 1, Math.floor(f * (winds.length - 1) + 0.5))] : NaN);
  return { kiteH: kite, windP25: q(0.25), windP50: q(0.5), windP75: q(0.75), beatH: beat, reachH: reach, runH: run, straightNm: straight, nm: dist / 1.852, hours: (pts.at(-1).t - pts[0].t) / 3600e3, motorH: motor, holdH: hold, tacks, maxTws, maxGust, maxCur, foulH: foul, fairH: fair, dangerH: danger, steepH: steep };
}

onmessage = async (e) => {
  const d = e.data;
  try {
    if (BUILD !== new URL(globalThis.location?.href ?? import.meta.url).searchParams.get("v")) throw new Error("a newer version of this page has been published. Reload the page, then plan again");
    if (d.type === "init") postMessage({ type: "ready", info: await init(d.cfg) });
    else if (d.type === "route") postMessage({ type: "result", id: d.id, result: await route(d.task) });
  } catch (err) {
    console.error(err);                                              // (Safari's stack leaves the message out: the words go to the page, the stack here)
    postMessage({ type: "error", id: d.id, error: err?.message || String(err) });
  }
};
