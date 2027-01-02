// Water to keep out of: shallower than the limit, near a charted danger, or inside a no-go zone.
//
// NOAA's depths and dangers are packed on the planner's own 200 m squares (tools/build_hazards.py). A square is shut when a quarter of it is
// charted shallower than the limit, or a rock, wreck or obstruction with less water over it than that (or of unknown depth) lies within
// 90 m. Depths are at chart datum (mean lower low water): the tide isn't added, and on the lowest tides there's less.
//
// Where a harbor or pass is shallower than the limit throughout, it is opened just along the deepest way through, and said. A no-go zone
// is never opened. Within 1.5 km of a way opened (S.tight), the router may follow it bend by bend, as it does a narrow channel.
import { waterDistance } from "./env.js?v=20270102055014";

const DRY = 18;                                            // tenths of a metre: a way through the shallows goes far round to stay deeper than this
const NM = 1.852, OPEN = 0.3;                              // km of water opened to either side of a way through the shallows
export const KINDS = ["rock", "wreck", "obstruction"];
export const FT = 3.28084;

// ---- shapes. {id, name, on, kind: "circle", lat, lon, nm} or {kind: "area", pts: [[lat, lon]…]} (a rectangle is an area of four)
const clean = (s) => String(s ?? "").replace(/[\u0000-\u001f<>&"`]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
export function readZones(list) {
  const ok = (a, o) => a != null && o != null && Math.abs(+a) <= 85 && Math.abs(+o) <= 180, out = [];
  for (const z of Array.isArray(list) ? list.slice(0, 100) : []) {
    const base = { id: String(z?.id || out.length + 1).replace(/[^\w-]/g, "").slice(0, 24) || String(out.length + 1), name: clean(z?.name) || "No-go", on: z?.on !== false };
    if (z?.kind === "circle" && ok(z.lat, z.lon) && +z.nm > 0) out.push({ ...base, kind: "circle", lat: +z.lat, lon: +z.lon, nm: Math.min(20, Math.max(0.02, +z.nm)) });
    else if (z?.kind === "area" && Array.isArray(z.pts)) { const pts = z.pts.slice(0, 500).filter((p) => Array.isArray(p) && ok(p[0], p[1])).map(([a, o]) => [+a, +o]); if (pts.length >= 3) out.push({ ...base, kind: "area", pts }); }
  }
  return out;
}
export const rectangle = (a, b) => [[a.lat, a.lng], [a.lat, b.lng], [b.lat, b.lng], [b.lat, a.lng]];
// How far a point (km) is from the inside of a shape: 0 within it
export function outside(shape, x, y) {
  if (shape.r != null) return Math.max(0, Math.hypot(x - shape.x, y - shape.y) - shape.r);
  const P = shape.P; let inside = false, d = Infinity;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [ax, ay] = P[i], [bx, by] = P[j]; if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    const ex = bx - ax, ey = by - ay, u = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1e-12))); d = Math.min(d, Math.hypot(x - ax - u * ex, y - ay - u * ey));
  }
  return inside ? 0 : d;
}
export function shapeOf(z, proj) {
  if (z.kind === "circle") { const c = proj.toXY(z.lat, z.lon), r = z.nm * NM; return { x: c.x, y: c.y, r, box: [c.x - r, c.y - r, c.x + r, c.y + r] }; }
  const P = z.pts.map(([a, o]) => { const c = proj.toXY(a, o); return [c.x, c.y]; }), X = P.map((p) => p[0]), Y = P.map((p) => p[1]); return { P, box: [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)] };
}

// The charted areas a plan keeps out of, and those it only tells of when the way crosses them
export const closedAreas = (R) => (R.areas?.list || []).filter((z) => z.level === "closed");
// every: each time the line goes through one, not only the first. Two visits under half a mile apart are one (a boat tacking along a lane's edge)
//   → also at, at1: where on the line, counted in its points (2.5: halfway from the third to the fourth)
export function areasEvery(R, line) {
  const by = new Map(), km = [0]; for (let n = 1; n < line.length; n++) km.push(km[n - 1] + Math.hypot(line[n].x - line[n - 1].x, line[n].y - line[n - 1].y));
  for (const z of R.areas?.list || []) {
    const s = shapeOf(z, R.proj), [a, b, c, d] = s.box, V = by.get(z.name) || by.set(z.name, []).get(z.name); let on = null;
    for (let n = 1; n < line.length; n++) {
      const p = line[n - 1], q = line[n]; if (Math.max(p.x, q.x) < a || Math.min(p.x, q.x) > c || Math.max(p.y, q.y) < b || Math.min(p.y, q.y) > d) { on = null; continue; }
      const m = Math.max(1, Math.ceil((km[n] - km[n - 1]) / 0.05)); for (let k = 0; k <= m; k++) {
        const x = p.x + ((q.x - p.x) * k) / m, y = p.y + ((q.y - p.y) * k) / m, w = km[n - 1] + ((km[n] - km[n - 1]) * k) / m;
        if (outside(s, x, y) > 0) { on = null; continue; } if (!on) V.push((on = { name: z.name, why: z.why, rule: z.rule, level: z.level, x, y, at: n - 1 + k / m, w })); on.x1 = x; on.y1 = y; on.at1 = n - 1 + k / m; on.w1 = w;
      }
    }
  }
  return [...by.values()].flatMap((V) => V.sort((a, b) => a.w - b.w).reduce((o, v) => { const u = o.at(-1); if (u && v.w - u.w1 < 0.93) { if (v.w1 > u.w1) Object.assign(u, { x1: v.x1, y1: v.y1, at1: v.at1, w1: v.w1 }); } else o.push({ ...v }); return o; }, [])).map(({ w, w1, ...v }) => ({ ...v, nm: (w1 - w) / NM }));
}
export function areasOn(R, line) {
  const out = new Map();
  for (const z of R.areas?.list || []) {
    if (out.has(z.name)) continue; const s = shapeOf(z, R.proj), [a, b, c, d] = s.box;
    let on = null; walk: for (let n = 1; n < line.length; n++) { const p = line[n - 1], q = line[n]; if (Math.max(p.x, q.x) < a || Math.min(p.x, q.x) > c || Math.max(p.y, q.y) < b || Math.min(p.y, q.y) > d) { if (on) break; continue; }
      const m = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 0.05)); for (let k = 0; k <= m; k++) { const x = p.x + ((q.x - p.x) * k) / m, y = p.y + ((q.y - p.y) * k) / m; if (outside(s, x, y) === 0) { on ??= { name: z.name, why: z.why, rule: z.rule, level: z.level, x, y }; on.x1 = x; on.y1 = y; } else if (on) break walk; } }
    if (on) out.set(z.name, on);      // (x, y: where the line comes into it; x1, y1: where it leaves it the first time)
  }
  return [...out.values()];
}

// ---- the squares shut: 1 shallow or a danger, 2 a no-go zone. minDm: the least depth, tenths of a meter (0: any)
export function shutGrid(land, haz, minDm, zones, proj) {
  const { nx, ny, x0, y0, dxy } = land, S = new Uint8Array(nx * ny);
  if (haz && minDm > 0) { S.dry = new Uint8Array(S.length); for (let k = 0; k < S.length; k++) if (haz.depth[k] < minDm || haz.danger[k] < minDm) { S[k] = 1; if (haz.depth[k] < DRY || haz.danger[k] < DRY) S.dry[k] = 1; } }
  for (const z of zones || []) {
    if (!z.on) continue; const s = shapeOf(z, proj), m = dxy / 2, [a, b, c, d] = s.box;                                    // (any square it touches,
    // but for a charted area beside a charted channel, which the squares are too wide to tell apart: the line lies in the channel)
    const way = new Set(); if (z.level === "closed") for (const h of haz?.channels || []) for (const p of h.pts) if (p.x > a - 0.3 && p.x < c + 0.3 && p.y > b - 0.3 && p.y < d + 0.3 && outside(s, p.x, p.y) > 0) way.add(Math.round((p.y - y0) / dxy) * nx + Math.round((p.x - x0) / dxy));
    for (let j = Math.max(0, Math.floor((b - m - y0) / dxy)); j <= Math.min(ny - 1, Math.ceil((d + m - y0) / dxy)); j++) for (let i = Math.max(0, Math.floor((a - m - x0) / dxy)); i <= Math.min(nx - 1, Math.ceil((c + m - x0) / dxy)); i++) if (outside(s, x0 + i * dxy, y0 + j * dxy) <= m * 1.42 && !way.has(j * nx + i)) S[j * nx + i] |= 2;
  }
  return S;
}

// Opens the shallow squares a passage can't do without, along the way through them that is shortest in the shallows. Changes S.
// → {opened: [{x, y, km}] where, round: [{leg, km}] legs that go this much farther to stay out of the shallows, shut: the number (1…) of a leg that a no-go zone closes altogether, or 0}
export function openWays(land, S, wps) {
  const { nx, ny, x0, y0, dxy } = land, at = (p) => Math.min(ny - 1, Math.max(0, Math.round((p.y - y0) / dxy))) * nx + Math.min(nx - 1, Math.max(0, Math.round((p.x - x0) / dxy))), opened = [], round = [];
  for (let n = 1; n < wps.length; n++) {
    const a = wps[n - 1], b = wps[n], deep = waterDistance(land, b.x, b.y, (k) => !S[k]); let k = at(a);
    if (!S[at(b)] && !S[k] && Number.isFinite(deep[k])) {
      const any = waterDistance(land, b.x, b.y, (q) => !(S[q] & 2))[k]; if (deep[k] > any * 1.1 + 1) round.push({ leg: n, km: deep[k] - any }); continue;
    }
    const D = waterDistance(land, b.x, b.y, (q) => !(S[q] & 2), (q) => (S[q] & 1 ? (S.dry?.[q] ? 60 : 12) : 1));
    if (land.mask[k] === 1 || !Number.isFinite(D[k])) { let best = -1; const i0 = k % nx, j0 = (k - i0) / nx; for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) { const i = i0 + di, j = j0 + dj, q = j * nx + i; if (i >= 0 && j >= 0 && i < nx && j < ny && Number.isFinite(D[q]) && (best < 0 || D[q] < D[best])) best = q; } if (best < 0) return { opened, round, shut: n }; k = best; }
    if (S[at(b)] & 2 || S[at(a)] & 2) return { opened, round, shut: n };
    let run = []; S.tight ||= new Uint8Array(nx * ny); const R = Math.ceil(1.5 / dxy), near = (p) => { const pi = p % nx, pj = (p - pi) / nx; for (let j2 = Math.max(0, pj - R); j2 <= Math.min(ny - 1, pj + R); j2++) for (let i2 = Math.max(0, pi - R); i2 <= Math.min(nx - 1, pi + R); i2++) if ((i2 - pi) ** 2 + (j2 - pj) ** 2 <= R * R) S.tight[j2 * nx + i2] = 1; };
    const r = Math.ceil(OPEN / dxy), flush = () => { if (!run.length) return; const q = run[Math.floor(run.length / 2)], i = q % nx; opened.push({ x: x0 + i * dxy, y: y0 + ((q - i) / nx) * dxy, km: run.length * dxy }); const dries = run.some((p) => S.dry?.[p]); /* (a way that stays wet doesn't open the banks that dry beside it) */ for (const p of run) { const pi = p % nx, pj = (p - pi) / nx; for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { const i2 = pi + di, j2 = pj + dj; if (i2 >= 0 && j2 >= 0 && i2 < nx && j2 < ny && di * di + dj * dj <= r * r && (dries || !S.dry?.[j2 * nx + i2])) S[j2 * nx + i2] &= 2; } } for (let q = 0; q < run.length; q += 3) near(run[q]); near(run.at(-1)); run = []; };
    const way = [k]; for (let s = 0; s < nx * ny; s++) { const i = k % nx, j = (k - i) / nx; let best = k; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const i2 = i + di, j2 = j + dj; if (i2 >= 0 && j2 >= 0 && i2 < nx && j2 < ny && D[j2 * nx + i2] < D[best]) best = j2 * nx + i2; } if (best === k) break; way.push((k = best)); }
    way.push(at(b)); const was = way.map((q) => S[q] & 1); way.forEach((q, m) => { if (was[m]) run.push(q); else flush(); }); flush();
  }
  return { opened, round, shut: 0 };
}

// The channels a line follows (openChannels in env.js): most of the narrow part within 250 m of it. line: [{x, y}]
export function followed(channels, line, within = 0.25) {
  const near = (p) => { for (let n = 1; n < line.length; n++) { const a = line[n - 1], b = line[n], ex = b.x - a.x, ey = b.y - a.y, u = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / (ex * ex + ey * ey || 1e-12))); if (Math.hypot(p.x - a.x - ex * u, p.y - a.y - ey * u) <= within) return true; } return false; };
  return (channels || []).filter((c) => (c.parts?.length ? c.parts.some((q) => q.near.length > 6 && q.near.filter(near).length >= 0.7 * q.near.length) : c.pts.length > 6 && c.pts.filter(near).length >= 0.7 * c.pts.length));
}

// The numbered marks a line leaves on the wrong side: it crosses the line from the mark over the shoal it stands for (tools/build_channels.py).
// marks: [{a: the mark, b: the end of its wrong side, name}] → [{mark, i: the point of the line before it, f: how far on to the next}]
export function wrongSide(marks, line) {
  const out = [];
  for (const m of marks || []) { const { a, b } = m, rx = b.x - a.x, ry = b.y - a.y;
    for (let i = 1; i < line.length; i++) { const u = line[i - 1], v = line[i]; if (Math.max(u.x, v.x) < Math.min(a.x, b.x) || Math.min(u.x, v.x) > Math.max(a.x, b.x) || Math.max(u.y, v.y) < Math.min(a.y, b.y) || Math.min(u.y, v.y) > Math.max(a.y, b.y)) continue;
      const ex = v.x - u.x, ey = v.y - u.y, k = ex * ry - ey * rx; if (Math.abs(k) < 1e-12) continue;
      const f = ((a.x - u.x) * ry - (a.y - u.y) * rx) / k, t = ((a.x - u.x) * ey - (a.y - u.y) * ex) / k; if (f >= 0 && f <= 1 && t >= 0 && t <= 1) { out.push({ mark: m, i: i - 1, f }); break; } } }
  return out;
}
// …and the line taken round them, 60 m off (or as near as there's water), where that leaves fewer on the wrong side. As alongChannels.
export function keepSides(line, marks, { clear = () => true } = {}) {
  let L = line, bad = wrongSide(marks, L); const given = new Set();
  for (let n = 0; n < 24; n++) {
    const w = bad.find((q) => !given.has(q.mark)); if (!w) break;
    const { a, b } = w.mark, l = Math.hypot(b.x - a.x, b.y - a.y) || 1, A = L[w.i], B = L[w.i + 1], at0 = (A.bend ? A.at : A.k0) ?? w.i, at1 = (B.bend ? B.at : B.k0) ?? w.i + 1; let best = null;
    for (const off of [0.06, 0.09, 0.03]) { const p = { x: a.x - ((b.x - a.x) / l) * off, y: a.y - ((b.y - a.y) / l) * off, bend: true, at: at0 + (at1 - at0) * w.f }; if (!clear(A, p) || !clear(p, B)) continue;
      const M = [...L.slice(0, w.i + 1), p, ...L.slice(w.i + 1)], q = wrongSide(marks, M); if (q.length < bad.length && (!best || q.length < best.q.length)) best = { M, q }; }
    if (best) { L = best.M; bad = best.q; } else given.add(w.mark);
  }
  return L;
}

// A line put onto the charted channels it goes through. The planner's 200 m squares only say that there's a way; where it lies between the
// marks is in the channel's own trace (openChannels: c.parts, the stretches the squares were too wide for). A stretch of the line within
// 350 m of one, mostly over the squares opened for it, is replaced by it, bend for bend.
// line: [{x, y, …}]; fixed(p): a point that stays (a place asked for, a wait); clear(a, b): a straight line between them is good water.
// → [{x, y, …}]: the points put in have {bend: true, at: where on the line they stand, counted in its points}
export function alongChannels(line, channels, { fixed = () => false, clear = () => true, land } = {}) {
  const near = 0.35, D = (a, b) => Math.hypot(a.x - b.x, a.y - b.y); let L = line.map((p, i) => ({ ...p, at: i, own: true }));
  const square = (p) => Math.round((p.y - land.y0) / land.dxy) * land.nx + Math.round((p.x - land.x0) / land.dxy);
  for (const c of channels || []) for (const { line: S, squares } of c.parts || []) {
    const far = [0]; for (let i = 1; i < S.length; i++) far.push(far[i - 1] + D(S[i - 1], S[i])); const all = far.at(-1);
    const point = (s) => { let i = 1; while (i < S.length - 1 && far[i] < s) i++; const f = (s - far[i - 1]) / (far[i] - far[i - 1] || 1); return { x: S[i - 1].x + (S[i].x - S[i - 1].x) * f, y: S[i - 1].y + (S[i].y - S[i - 1].y) * f }; };
    const on = (p) => { let b = { d: Infinity, s: 0 }; for (let i = 1; i < S.length; i++) { const ex = S[i].x - S[i - 1].x, ey = S[i].y - S[i - 1].y, u = Math.max(0, Math.min(1, ((p.x - S[i - 1].x) * ex + (p.y - S[i - 1].y) * ey) / (ex * ex + ey * ey || 1e-12))), d = Math.hypot(p.x - S[i - 1].x - ex * u, p.y - S[i - 1].y - ey * u); if (d < b.d) b = { d, s: far[i - 1] + u * (far[i] - far[i - 1]) }; } return b; };
    if (all < 0.25 || !L.some((p, i) => i && Math.min(...[0, 0.25, 0.5, 0.75, 1].map((s) => { const q = point(s * all), a = L[i - 1], ex = p.x - a.x, ey = p.y - a.y, u = Math.max(0, Math.min(1, ((q.x - a.x) * ex + (q.y - a.y) * ey) / (ex * ex + ey * ey || 1e-12))); return Math.hypot(q.x - a.x - ex * u, q.y - a.y - ey * u); })) < 0.6)) continue;
    const out = [L[0]];
    for (let a = 0; a < L.length - 1;) {                            // from one point that stays to the next
      let b = a + 1; while (b < L.length - 1 && !fixed(L[b])) b++;
      const Q = []; for (let i = a; i < b; i++) { const n = Math.max(1, Math.ceil(D(L[i], L[i + 1]) / 0.05)); for (let k = i === a ? 0 : 1; k <= n; k++) { const f = k / n, p = { x: L[i].x + (L[i + 1].x - L[i].x) * f, y: L[i].y + (L[i + 1].y - L[i].y) * f, i: i + f, at: L[i].at + (L[i + 1].at - L[i].at) * f }; Q.push({ ...p, ...on(p) }); } }
      let i0 = -1, i1 = -1; for (let q = 0; q < Q.length; q++) if (Q[q].d < near) { if (i0 < 0) i0 = q; i1 = q; }
      const run = i0 < 0 ? [] : Q.slice(i0, i1 + 1); let s0 = run[0]?.s, s1 = run.at(-1)?.s;
      if (run.length > 2 && Math.abs(s1 - s0) > 0.25 && run.filter((p) => squares.has(square(p))).length > 0.4 * run.length) {
        const up = s1 > s0, snap = (s, end, start) => (!end && Math.abs(s - start) < 0.4 ? start : s); s0 = snap(s0, i0 === 0, up ? 0 : all); s1 = snap(s1, i1 === Q.length - 1, up ? all : 0);
        const way = [{ ...point(s0), s: s0 }, ...S.map((p, i) => ({ x: p.x, y: p.y, s: far[i] })).filter((p) => (p.s - s0) * (p.s - s1) < 0 && Math.abs(p.s - s0) > 0.03 && Math.abs(p.s - s1) > 0.03).sort((p, q) => (up ? p.s - q.s : q.s - p.s)), { ...point(s1), s: s1 }];
        const put = way.map((p) => ({ x: p.x, y: p.y, bend: true, at: run[0].at + (run.at(-1).at - run[0].at) * Math.abs((p.s - s0) / (s1 - s0)) }));
        const pre = L.slice(a + 1, b).filter((_, k) => a + 1 + k < Q[i0].i), post = L.slice(a + 1, b).filter((_, k) => a + 1 + k > Q[i1].i), join = (p) => ({ x: p.x, y: p.y, bend: true, at: p.at });
        out.push(...pre); if (i0 > 0 && !clear(out.at(-1), put[0])) out.push(join(Q[i0]));
        out.push(...put); const next = post[0] || L[b]; if (i1 < Q.length - 1 && !clear(put.at(-1), next)) out.push(join(Q[i1]));
        out.push(...post, L[b]);
      } else out.push(...L.slice(a + 1, b + 1));
      a = b;
    }
    L = out.filter((p, i) => !i || i === out.length - 1 || p.own || D(p, out[i - 1]) > 0.02);
    while (L.length > 2 && !L.at(-2).own && D(L.at(-2), L.at(-1)) <= 0.03) L.splice(-2, 1);      // (nor a last leg of a few meters)
  }
  return L.map(({ own, at, ...p }) => (own ? p : { ...p, at }));
}

// A dead end taken out: a point the line runs out to and straight back from, within `most` km. The search ends each part of a trip somewhere near the
// passage asked for, and that spot can lie past the place where the way on turns off. Where the whole way goes in and out again it stays: there, turning back is the plan.
export function noSpurs(line, { fixed = () => false, most = 0.45 } = {}) {
  const D = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), back = (a, b, c) => { const u = D(a, b) * D(b, c); return u > 1e-9 && ((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)) / u < -0.9; };
  let L = line;
  for (let i = 1; i < L.length - 1; i++) {
    const a = L[i - 1], b = L[i], c = L[i + 1]; if (fixed(b) || Math.min(D(a, b), D(b, c)) > most || !back(a, b, c)) continue;
    let M = [...L.slice(0, i), ...L.slice(i + 1)], j = i;                    // (a is now at j − 1, c at j)
    if (D(a, c) < 0.02 && M.length > 2) { if (j < M.length - 1 && !fixed(c)) M.splice(j, 1); else if (j - 1 > 0 && !fixed(a)) { M.splice(j - 1, 1); j--; } }
    if ([j - 1, j].some((k) => k > 0 && k < M.length - 1 && back(M[k - 1], M[k], M[k + 1]))) continue;
    L = M; i = Math.max(0, i - 2);
  }
  return L;
}

// What a line passes: the least charted depth on it, how much of it is over water with no charted depth, and the dangers near it, nearest first.
// line: [{x, y}]; within: km. Dangers deeper than `dm` don't count.
export function passes(land, haz, line, { within = 0.1 * NM, dm = 54 } = {}) {
  const { nx, ny, x0, y0, dxy } = land; let least = 255, where = null, blind = 0, blindAt = null, total = 0; const near = [];
  for (let n = 1; n < line.length; n++) {
    const a = line[n - 1], b = line[n], d = Math.hypot(b.x - a.x, b.y - a.y), m = Math.max(1, Math.ceil(d / 0.1)); total += d;
    for (let q = 0; q <= m; q++) { const x = a.x + ((b.x - a.x) * q) / m, y = a.y + ((b.y - a.y) * q) / m, i = Math.round((x - x0) / dxy), j = Math.round((y - y0) / dxy), v = i >= 0 && j >= 0 && i < nx && j < ny ? haz.depth[j * nx + i] : 255; if (v === 255) { blind += d / (m + 1); blindAt ||= { x, y }; } else if (v < least) { least = v; where = { x, y }; } }
  }
  const X = line.map((p) => p.x), Y = line.map((p) => p.y), box = [Math.min(...X) - within, Math.min(...Y) - within, Math.max(...X) + within, Math.max(...Y) + within];
  for (const h of haz.list) {
    if (h.x < box[0] || h.y < box[1] || h.x > box[2] || h.y > box[3] || (h.dm != null && h.dm >= dm)) continue; let d = Infinity, side = 0, leg = 0;
    for (let n = 1; n < line.length; n++) { const a = line[n - 1], b = line[n], ex = b.x - a.x, ey = b.y - a.y, u = Math.max(0, Math.min(1, ((h.x - a.x) * ex + (h.y - a.y) * ey) / (ex * ex + ey * ey || 1e-12))), q = Math.hypot(h.x - a.x - u * ex, h.y - a.y - u * ey); if (q < d) { d = q; leg = n; side = Math.sign((h.x - a.x) * ey - (h.y - a.y) * ex); } }
    if (d <= within) near.push({ x: h.x, y: h.y, kind: h.kind, dm: h.dm, km: d, side, leg });
  }
  near.sort((a, b) => a.km - b.km); return { least: least === 255 ? null : least, where, blindKm: blind, blindAt, km: total, near };
}
