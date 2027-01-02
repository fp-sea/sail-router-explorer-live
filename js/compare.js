// Which plan holds up? A few fixed plans, all sailed through the same made-up worlds (worker.js `sim`): the
// choosing of candidates and the comparison. No page code here, so the tests can run it.
import { lineGap } from "./sail.js?v=20270102055014";
import { ENGINE } from "./legs.js?v=20270102055014";

const xy = (L) => { const k = 111.32 * Math.cos(L[0].lat * Math.PI / 180), la = L[0].lat; return (M) => M.map((p) => ({ x: p.lon * k, y: (p.lat - la) * 110.574 })); };
export const quant = (a, q) => { const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * q, lo = Math.floor(i); return s[lo] + (s[Math.min(s.length - 1, lo + 1)] - s[lo]) * (i - lo); };

// Different ways out of many lines: a line within gapKm of one already kept counts toward it. lines: [{line, key}] in order of
// preference → [{line, key, n}] (n: how many lines went about that way)
export function ways(lines, gapKm) {
  const P = xy(lines[0].line), out = [];
  for (const l of lines) {
    const q = P(l.line), same = out.find((o) => lineGap(o.q, q) < gapKm);
    if (same) same.n++; else out.push({ ...l, q, n: 1 });
  }
  return out.map(({ q, ...o }) => o);
}
// What a plan costs in one world, in hours: its time, plus the goal's charge for each hour of engine, the same as the straight legs are chosen by
// (legs.js ENGINE: fastest 0, balanced ¼, most sailing 2).
export const cost = (r, goal) => r.stats.hours + (ENGINE[goal] ?? 0) * r.stats.motorH;

// worlds: [world][plan] → run ({ok, t1, stats}). A plan that doesn't get there costs 3 h more than the slowest that does.
// → per plan {ok, mean, p10, p50, p90, a10, a50, a90, motor50, wins, diff: {mean, se, faster} (against plan 0, in hours)}
export function compare(worlds, goal) {
  const n = worlds[0].length, C = worlds.map((W) => {
    const c = W.map((r) => (r.ok ? cost(r, goal) : null)), worst = Math.max(0, ...c.filter((v) => v != null));
    return c.map((v) => v ?? worst + 3);
  });
  return Array.from({ length: n }, (_, k) => {
    const ok = worlds.map((W) => W[k]).filter((r) => r.ok), h = ok.map((r) => r.stats.hours), t = ok.map((r) => r.t1), d = C.map((c) => c[k] - c[0]);
    const mean = C.reduce((a, c) => a + c[k], 0) / C.length, md = d.reduce((a, v) => a + v, 0) / d.length, sd = Math.sqrt(d.reduce((a, v) => a + (v - md) ** 2, 0) / Math.max(1, d.length - 1));
    const q = (a, f) => (a.length ? quant(a, f) : NaN);
    return { ok: ok.length, n: worlds.length, mean, p10: q(h, 0.1), p50: q(h, 0.5), p90: q(h, 0.9), a10: q(t, 0.1), a50: q(t, 0.5), a90: q(t, 0.9), motor50: q(ok.map((r) => r.stats.motorH), 0.5), motor10: q(ok.map((r) => r.stats.motorH), 0.1), motor90: q(ok.map((r) => r.stats.motorH), 0.9),
      wins: C.filter((c, i) => worlds[i][k].ok && c[k] <= Math.min(...c) + 1e-9).length / C.length, diff: { mean: md, se: sd / Math.sqrt(d.length), faster: d.filter((v) => v < -1 / 60).length / d.length } };
  });
}
// The plan to recommend: the best on average, but only if it beats plan 0 by 5 minutes and by Z times the comparison's own
// error (2.5 rather than 2: up to four alternatives get the chance to look better by luck).
export const Z = 2.5;
export function recommend(S) {
  let k = 0;
  S.forEach((s, i) => { if (i && s.mean < S[k].mean && -s.diff.mean > Math.max(5 / 60, Z * s.diff.se)) k = i; });
  return k;
}
// Where a line runs farthest from the plan: {nm, toward (°)}
export function widest(line, plan) {
  const P = xy(plan), A = P(line), B = P(plan); let best = { d: 0 };
  for (let i = 1; i < A.length; i++) for (let k = 0; k <= 10; k++) {
    const x = A[i - 1].x + ((A[i].x - A[i - 1].x) * k) / 10, y = A[i - 1].y + ((A[i].y - A[i - 1].y) * k) / 10; let m = { d: Infinity };
    for (let j = 1; j < B.length; j++) { const dx = B[j].x - B[j - 1].x, dy = B[j].y - B[j - 1].y, u = Math.max(0, Math.min(1, ((x - B[j - 1].x) * dx + (y - B[j - 1].y) * dy) / (dx * dx + dy * dy || 1e-9))), ex = x - B[j - 1].x - u * dx, ey = y - B[j - 1].y - u * dy, d = Math.hypot(ex, ey); if (d < m.d) m = { d, ex, ey }; }
    if (m.d > best.d) best = m;
  }
  return { nm: best.d / 1.852, toward: ((Math.atan2(best.ex || 0, best.ey || 0) * 180) / Math.PI + 360) % 360 };
}
// Two plans side by side. a, b: what compare() gives for each; shares: [{label, of: [a's, b's], up: true if more is better}].
// → rows {label, kind: "time" | "hours" | "share", v: [a, b], say: b against a in words, good: true, false or null (the same)}. Differences are of the rounded figures, so they match what's shown.
export function sideBySide(a, b, shares = []) {
  const min = (h) => { const m = Math.round(Math.abs(h)); return m < 90 ? `${m} min` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`; };
  const row = (label, kind, x, y, d, less, more, up = false) => ({ label, kind, v: [x, y], say: !Number.isFinite(d) ? "" : d === 0 ? "the same" : d < 0 ? less(d) : more(d), good: !d || !Number.isFinite(d) ? null : d > 0 === up });
  const m = (t) => Math.floor(t / 60e3), hm = (h) => Math.round(h * 60), pts = (v) => Math.round(v * 100);
  return [
    row("Typical arrival", "time", a.a50, b.a50, m(b.a50) - m(a.a50), (d) => `${min(d)} sooner`, (d) => `${min(d)} later`),
    row("Late arrival (1 day in 10 is later)", "time", a.a90, b.a90, m(b.a90) - m(a.a90), (d) => `${min(d)} sooner`, (d) => `${min(d)} later`),
    row("Engine", "hours", a.motor50, b.motor50, hm(b.motor50) - hm(a.motor50), (d) => `${min(d)} less`, (d) => `${min(d)} more`),
    ...shares.filter((s) => s.of[0] > 0 || s.of[1] > 0).map((s) => row(s.label, "share", ...s.of, pts(s.of[1]) - pts(s.of[0]), () => "fewer days", () => "more days", !!s.up)),
  ];
}
// Two routes sailed once each on the same forecast. a, b: their stats with t1; gph: fuel an engine hour (0: not shown). bare: no wind was known.
// → rows {label, kind: "time" | "hours" | "nm" | "kt" | "gal", v: [a, b], say, good}, differences of the rounded figures. A row that's nought in both is left out.
export function pairRows(a, b, { gph = 0, bare = false } = {}) {
  const min = (m) => (m < 90 ? `${m} min` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`), row = (label, kind, x, y, d, less, more) => ({ label, kind, v: [x, y], say: !d ? "the same" : d < 0 ? less(-d) : more(d), good: !d ? null : d < 0 });
  const hm = (h) => Math.round(h * 60), hrs = (label, x, y) => row(label, "hours", x, y, hm(y) - hm(x), (d) => `${min(d)} less`, (d) => `${min(d)} more`), tenth = (v) => Math.round(v * 10) / 10, R = [];
  R.push(row("Arrive", "time", a.t1, b.t1, Math.floor(b.t1 / 60e3) - Math.floor(a.t1 / 60e3), (d) => `${min(d)} sooner`, (d) => `${min(d)} later`), row("Distance", "nm", a.nm, b.nm, tenth(tenth(b.nm) - tenth(a.nm)), (d) => `${d} nm less`, (d) => `${d} nm more`));
  if (!bare) {
    R.push(hrs("Engine", a.motorH, b.motorH)); if (gph > 0) R.push(row("Fuel", "gal", a.motorH * gph, b.motorH * gph, tenth(tenth(b.motorH * gph) - tenth(a.motorH * gph)), (d) => `${d} gal less`, (d) => `${d} gal more`));
    R.push(row("Strongest gust", "kt", a.maxGust, b.maxGust, Math.round(b.maxGust) - Math.round(a.maxGust), (d) => `${d} kt less`, (d) => `${d} kt more`), hrs("Steep or dangerous chop", a.steepH + a.dangerH, b.steepH + b.dangerH));
  }
  R.push(hrs("Current against you", a.foulH, b.foulH), hrs("Waiting", a.holdH, b.holdH));
  return R.filter((q) => q.v.some((v) => (q.kind === "hours" ? hm(v) > 0 : q.kind === "gal" ? v >= 0.05 : true)));
}
// The place on a line that's farthest from another line: where its name can't be taken for the other's
export function apart(line, other) {
  const fine = (P) => P.flatMap((p, i) => (i ? Array.from({ length: 20 }, (_, k) => ({ lat: P[i - 1].lat + ((p.lat - P[i - 1].lat) * (k + 1)) / 20, lon: P[i - 1].lon + ((p.lon - P[i - 1].lon) * (k + 1)) / 20 })) : [{ lat: p.lat, lon: p.lon }]));
  const A = fine(line), B = fine(other), kx = Math.cos((A[0].lat * Math.PI) / 180); let best = A[A.length >> 1], far = -1;
  for (const a of A) { let d = Infinity; for (const b of B) d = Math.min(d, (a.lat - b.lat) ** 2 + ((a.lon - b.lon) * kx) ** 2); if (d > far) { far = d; best = a; } }
  return best;
}
