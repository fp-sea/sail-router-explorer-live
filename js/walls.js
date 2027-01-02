// Piers, breakwaters and the shoreline (tools/build_walls.py, from NOAA's charts): no leg goes through one.
// The planner's squares are 200 m wide, so a pier or a narrow point doesn't show in them, and a straight leg between two good squares can lie across it. Here every leg is
// held to the charted lines themselves, and taken round the end of one on 12.5 m squares of its own.
const CELL = 0.25, H = 0.0125;                             // km: the index's squares; the detour's

export function readWalls(d, proj) {
  const S = [], at = new Map();
  for (const [kind, L] of [[1, d?.walls], [2, d?.coast]]) for (const v of L || []) {
    let lo = 0, la = 0, p = null; for (let i = 0; i + 1 < v.length; i += 2) { lo += v[i]; la += v[i + 1]; const q = proj.toXY(la / 1e5, lo / 1e5); if (p) S.push([p.x, p.y, q.x, q.y, kind]); p = q; }
  }
  S.forEach((s, n) => { for (let j = Math.floor(Math.min(s[1], s[3]) / CELL); j <= Math.floor(Math.max(s[1], s[3]) / CELL); j++) for (let i = Math.floor(Math.min(s[0], s[2]) / CELL); i <= Math.floor(Math.max(s[0], s[2]) / CELL); i++) { const k = `${i},${j}`; at.get(k)?.push(n) || at.set(k, [n]); } });
  return { S, at };
}
const inBox = (W, x0, y0, x1, y1) => { const out = new Set(); for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++) for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (const n of W.at.get(`${i},${j}`) || []) out.add(n); return out; };
// Where a straight leg goes through one: [{x, y, f: how far along it, shore: or else built}], in order
export function through(W, a, b) {
  const out = [], ex = b.x - a.x, ey = b.y - a.y, L = Math.hypot(ex, ey), m = Math.max(1, Math.ceil(L / CELL)), seen = new Set();
  for (let k = 0; k < m; k++) { const x0 = a.x + (ex * k) / m, y0 = a.y + (ey * k) / m, x1 = a.x + (ex * (k + 1)) / m, y1 = a.y + (ey * (k + 1)) / m;
    for (const n of inBox(W, Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1))) { const s = W.S[n]; if (seen.has(n)) continue; seen.add(n);
      const rx = s[2] - s[0], ry = s[3] - s[1], c = ex * ry - ey * rx; if (Math.abs(c) < 1e-14) continue;
      const f = ((s[0] - a.x) * ry - (s[1] - a.y) * rx) / c, t = ((s[0] - a.x) * ey - (s[1] - a.y) * ex) / c; if (f >= 0 && f <= 1 && t >= 0 && t <= 1) out.push({ x: a.x + ex * f, y: a.y + ey * f, f, shore: s[4] === 2 }); } }
  return out.sort((p, q) => p.f - q.f);
}
// …and where a whole line does: [{x, y, i: the point before, f, s: km along the line}]
export function builtOn(W, line) {
  const out = []; let s = 0; for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i], d = Math.hypot(b.x - a.x, b.y - a.y); for (const h of through(W, a, b)) out.push({ ...h, i: i - 1, s: s + h.f * d }); s += d; }
  return out;
}

// Where a line comes within `d` km of one, away from its ends, at the nearest: [{x, y, i, s, d}]
export function closeTo(W, line, d = 0.05, ends = 0.28) {
  const out = []; let s = 0, now = null, len = 0; for (let i = 1; i < line.length; i++) len += Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y);
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], l = Math.hypot(b.x - a.x, b.y - a.y), m = Math.max(1, Math.ceil(l / 0.0125));
    for (let k = 0; k < m; k++) { const t = s + (l * k) / m; if (t < ends || t > len - ends) continue; const x = a.x + ((b.x - a.x) * k) / m, y = a.y + ((b.y - a.y) * k) / m; let near = d;
      for (const n of inBox(W, x - d, y - d, x + d, y + d)) { const q = W.S[n], ex = q[2] - q[0], ey = q[3] - q[1], u = Math.max(0, Math.min(1, ((x - q[0]) * ex + (y - q[1]) * ey) / (ex * ex + ey * ey || 1e-12))); near = Math.min(near, Math.hypot(x - q[0] - ex * u, y - q[1] - ey * u)); }
      if (near >= d) { now = null; continue; } if (!now) out.push((now = { x, y, i: i - 1, s: t, d: near })); else if (near < now.d) Object.assign(now, { x, y, i: i - 1, s: t, d: near }); }
    s += l;
  }
  return out;
}
// …one for each pier or breakwater: hits within 100 m of each other are one. ends: km at each end that don't count (in a harbor the line isn't to be steered)
export function builtSpots(W, line, ends = 0.28) {
  if (!W) return []; let len = 0; for (let i = 1; i < line.length; i++) len += Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y);
  return builtOn(W, line).filter((h) => h.s >= ends && h.s <= len - ends).filter((h, k, all) => !k || h.s - all[k - 1].s > 0.1);
}

// The line taken round whatever it goes through. fixed(p): a point that stays. cost(x, y): how many times its length a step there counts (shallows and land dear).
// marks: lines not to cross either (a numbered mark's wrong side); spots: dangers to keep off; lanes: traced channels ([{x, y}…] each), which come before a berth. As alongChannels: the points put in have bend and at. Where there's no way round, it's left as it was.
export function roundWalls(line, W, { fixed = () => false, cost = () => 1, marks = [], spots = [], lanes = [], reach = 0.35 } = {}) {
  if (!W) return line;
  let L = line; const given = [], idx = (p, i) => (p.bend ? p.at : p.k0) ?? i;
  const back = (i, x, y, dir, far) => { let left = far, p = { x, y }, k = dir < 0 ? i : i + 1; for (;;) { const q = L[k], d = Math.hypot(q.x - p.x, q.y - p.y); if (d >= left) return { k: dir < 0 ? k + 1 : k - 1, x: p.x + ((q.x - p.x) * left) / d, y: p.y + ((q.y - p.y) * left) / d, at: null, near: [q, p, left / d] }; left -= d; p = q; if (k === 0 || k === L.length - 1 || fixed(q)) return { k, x: q.x, y: q.y, own: q }; k += dir; } };
  const around = (h, last, far, pad, berths) => {
    const u = back(h.i, h.x, h.y, -1, far), v = back(last.i, last.x, last.y, 1, far), way = detour(W, u, v, { cost, marks, spots, pad, berths }); if (!way) return null;
    const a = u.own ? u.k : u.k - 1, b = v.own ? v.k : v.k + 1, t0 = idx(L[a], a), t1 = idx(L[b], b), P = [...(u.own ? [] : [u]), ...way, ...(v.own ? [] : [v])], run = [0]; let p = L[a]; for (const q of [...P, L[b]]) { run.push(run.at(-1) + Math.hypot(q.x - p.x, q.y - p.y)); p = q; }
    return [...L.slice(0, a + 1), ...P.map((q, i) => ({ x: q.x, y: q.y, bend: true, at: t0 + ((t1 - t0) * run[i + 1]) / (run.at(-1) || 1) })), ...L.slice(b)];
  };
  for (let n = 0; n < 12; n++) {
    const all = builtOn(W, L), h = all.find((q) => !given.some((g) => Math.hypot(g.x - q.x, g.y - q.y) < 0.03)); if (!h) break;
    // all of one pier, or two side by side, are gone round together
    // (and over land, as far as the shore on the other side)
    let last = h, dry = h.shore; for (const q of all) if (q.s > last.s && q.s - last.s < (dry ? 1.5 : reach)) { last = q; if (q.shore) dry = !dry; }
    // (from a little way off first; then from farther, for a long spit)
    let next = null; for (const [far, pad] of [[reach, 0.5], [1, 1], [1.8, 1.8]]) { const M = around(h, last, far, pad, [0.075, 0.03, 0.0125]); if (M && builtOn(W, M).length < all.length) { next = M; break; } }
    if (next) L = next; else given.push(h);
  }
  // then a berth, where there's room for one and it costs little: a leg may pass close by without touching
  const size = (Q) => { let s = 0; for (let i = 1; i < Q.length; i++) s += Math.hypot(Q[i].x - Q[i - 1].x, Q[i].y - Q[i - 1].y); return s; }, left = [];
  const inLane = (p) => lanes.some((P) => { for (let i = 1; i < P.length; i++) { const a = P[i - 1], ex = P[i].x - a.x, ey = P[i].y - a.y; if (Math.abs(p.x - a.x) > 0.3 || Math.abs(p.y - a.y) > 0.3) continue; const u = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / (ex * ex + ey * ey || 1e-12))); if (Math.hypot(p.x - a.x - ex * u, p.y - a.y - ey * u) < 0.03) return true; } return false; });
  const loose = (q) => q.d < 0.02 || !inLane(q);
  for (let n = 0; n < 12; n++) {
    const all = closeTo(W, L).filter(loose), h = all.find((q) => !left.some((g) => Math.hypot(g.x - q.x, g.y - q.y) < 0.05)); if (!h) break;
    let last = h; for (const q of all) if (q.s > last.s && q.s - last.s < reach) last = q;
    const M = around(h, last, reach, 0.5, [0.075]); if (M && size(M) < size(L) + 0.2 && builtOn(W, M).length <= builtOn(W, L).length && closeTo(W, M).filter(loose).length < all.length) L = M; else left.push(h);
  }
  return L;
}
// A way from u to v that touches nothing built and no shore, as its bends; null if there's none within `pad` km of them
function detour(W, u, v, { cost, marks, spots, pad, berths }) {
  const x0 = Math.min(u.x, v.x) - pad, y0 = Math.min(u.y, v.y) - pad, nx = Math.ceil((Math.abs(u.x - v.x) + 2 * pad) / H), ny = Math.ceil((Math.abs(u.y - v.y) + 2 * pad) / H), x1 = x0 + nx * H, y1 = y0 + ny * H, N = nx * ny, C = new Float32Array(N);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) C[j * nx + i] = cost(x0 + (i + 0.5) * H, y0 + (j + 0.5) * H);
  const off = new Float32Array(N).fill(9), put = (ax, ay, bx, by, r) => { const ex = bx - ax, ey = by - ay, l = ex * ex + ey * ey || 1e-12; for (let j = Math.max(0, Math.floor((Math.min(ay, by) - r - y0) / H)); j <= Math.min(ny - 1, Math.floor((Math.max(ay, by) + r - y0) / H)); j++) for (let i = Math.max(0, Math.floor((Math.min(ax, bx) - r - x0) / H)); i <= Math.min(nx - 1, Math.floor((Math.max(ax, bx) + r - x0) / H)); i++) { const x = x0 + (i + 0.5) * H, y = y0 + (j + 0.5) * H, t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / l)), d = Math.hypot(x - ax - ex * t, y - ay - ey * t), k = j * nx + i; if (d < off[k]) off[k] = d; } };
  for (const n of inBox(W, x0, y0, x1, y1)) { const s = W.S[n]; put(s[0], s[1], s[2], s[3], 0.12); }
  for (const { a, b } of marks) if (Math.max(a.x, b.x) > x0 && Math.min(a.x, b.x) < x1 && Math.max(a.y, b.y) > y0 && Math.min(a.y, b.y) < y1) put(a.x, a.y, b.x, b.y, 0.03);
  for (const s of spots) if (s.x > x0 && s.x < x1 && s.y > y0 && s.y < y1) put(s.x, s.y, s.x, s.y, 0.08);
  const cell = (p) => Math.min(ny - 1, Math.max(0, Math.floor((p.y - y0) / H))) * nx + Math.min(nx - 1, Math.max(0, Math.floor((p.x - x0) / H)));
  for (const keep of berths) {              // (75 m off where there's room; then 30; then 12)
    const w = new Float32Array(N), g = new Float64Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), done = new Uint8Array(N), A = cell(u), B = cell(v), open = (p) => { const r = Math.ceil(keep / H) + 1, i0 = p % nx, j0 = (p - i0) / nx; for (let j = Math.max(0, j0 - r); j <= Math.min(ny - 1, j0 + r); j++) for (let i = Math.max(0, i0 - r); i <= Math.min(nx - 1, i0 + r); i++) { const k = j * nx + i; if (!w[k] && off[k] >= 0.0095) w[k] = C[k] * 6; } };
    for (let k = 0; k < N; k++) w[k] = off[k] < keep ? 0 : C[k] * (off[k] < 0.11 ? 1 + (0.11 - off[k]) * 40 : 1);
    open(A); open(B); if (!w[A] || !w[B]) continue;
    const Q = []; const push = (d, k) => { let i = Q.push([d, k]) - 1; while (i) { const p = (i - 1) >> 1; if (Q[p][0] <= d) break; Q[i] = Q[p]; i = p; } Q[i] = [d, k]; }, pop = () => { const t = Q[0], e = Q.pop(); if (Q.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= Q.length) break; if (c + 1 < Q.length && Q[c + 1][0] < Q[c][0]) c++; if (Q[c][0] >= e[0]) break; Q[i] = Q[c]; i = c; } Q[i] = e; } return t; };
    g[A] = 0; push(0, A);
    while (Q.length) { const [d, k] = pop(); if (done[k]) continue; done[k] = 1; if (k === B) break; const i = k % nx, j = (k - i) / nx; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const i2 = i + di, j2 = j + dj; if ((!di && !dj) || i2 < 0 || j2 < 0 || i2 >= nx || j2 >= ny) continue; const q = j2 * nx + i2; if (!w[q] || done[q]) continue; if (di && dj && !(w[j * nx + i2] && w[j2 * nx + i])) continue; const e = d + (di && dj ? Math.SQRT2 : 1) * (w[k] + w[q]) / 2; if (e < g[q]) { g[q] = e; from[q] = k; push(e, q); } } }
    if (!Number.isFinite(g[B])) continue;
    const way = []; for (let k = B; k >= 0; k = from[k]) way.push(k); way.reverse();
    const P = way.map((k) => ({ x: x0 + ((k % nx) + 0.5) * H, y: y0 + (Math.floor(k / nx) + 0.5) * H })); P[0] = { x: u.x, y: u.y }; P[P.length - 1] = { x: v.x, y: v.y };
    // the fewest bends that keep to water as good as the way found
    const line = (a, b) => { const m = Math.max(1, Math.ceil((Math.hypot(b.x - a.x, b.y - a.y) / H) * 2)); let sum = 0; for (let k = 0; k <= m; k++) { const q = w[cell({ x: a.x + ((b.x - a.x) * k) / m, y: a.y + ((b.y - a.y) * k) / m })]; if (!q) return Infinity; sum += q; } return (sum / (m + 1)) * (Math.hypot(b.x - a.x, b.y - a.y) / H); };
    const out = []; for (let i = 0; i < P.length - 1;) { let j = P.length - 1; while (j > i + 1 && !(line(P[i], P[j]) <= 1.08 * (g[way[j]] - g[way[i]]) + 1.5)) j = j - i > 24 ? j - 4 : j - 1; if (j < P.length - 1) out.push(P[j]); i = j; }
    return out;
  }
  return null;
}
