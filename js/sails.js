// Which sails for the wind: looks up web/js/sailplans.js (Sail Physics Explorer's steady solutions) and turns a route into
// spells of the same sails. No page code here.
import { SAIL_TABLES } from "./sailplans.js?v=20270102055014";
const KT = 0.514444;

// The table for a boat, by its polar's name; null if there's none.
export const sailTable = (name) => (/psc ?-?_?37|ps ?37|pacific seacraft 37/i.test(name) ? SAIL_TABLES.psc37 : /cg ?-?_?31|cape george 31/i.test(name) ? SAIL_TABLES.cg31 : null);

// The wind to dress for: half way from the mean to the gust.
export const dressFor = (tws, gust) => tws + 0.5 * Math.max(0, (gust || tws) - tws);

// Sails for a wind (kt) and true wind angle: the next wind up in the table (so never too much), the nearest course.
// → {sails, i, heel (° or null), hard (nothing holds her in hand)}
export function sailsFor(T, w, twa) {
  let k = T.tws.findIndex((x) => x >= w - 0.5); const past = k < 0; if (past) k = T.tws.length - 1;
  const a = Math.min(180, Math.abs(twa)); let j = 0; for (let q = 1; q < T.twa.length; q++) if (Math.abs(T.twa[q] - a) < Math.abs(T.twa[j] - a)) j = q;
  const [i, heel, hard] = T.grid[k][j];
  return { sails: T.sets[i], i, heel, hard: !!hard || past };
}

// Motor-sailing is done under the main alone, reefed as it would be for the wind; the headsails are furled.
export const mainAlone = (sails) => `${sails.split(" + ")[0]}, no headsail`;

// A route as spells of one set of sails: [{t0, t1, sails, motor, hard, w0, w1 (kt), a0, a1 (° true wind angle)}]. Changes that would last
// under minMin are left out (but never one between sailing and the engine), keeping the smaller sails (sets are listed from most sail to least within a course):
// a spell of a quarter of an hour or more that calls for less sail than those either side of it is always said.
export function sailSpells(T, pts, { minMin = 30 } = {}) {
  const S = [];
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i], a = pts[i - 1]; if (!(p.t > a.t)) continue;
    const tws = Math.hypot(p.u, p.v) / KT, w = dressFor(tws, p.g / KT); let q;
    if (p.hold) q = { sails: "waiting", rank: -1, wait: true };
    else if (p.motor && !p.motorSail) q = { sails: "engine", rank: -1, eng: true };
    else if (p.twa == null) continue;
    else if (p.motorSail) { const f = sailsFor(T, w, p.twa); q = { sails: mainAlone(f.sails), hard: f.hard, rank: w, eng: true }; }
    else { const f = sailsFor(T, w, p.twa); q = { sails: p.kite ? "full main + asymmetric" : f.sails, hard: f.hard && !p.kite, rank: p.kite ? 0 : w }; }
    const n = { ...q, motor: !!p.motorSail, t0: a.t, t1: p.t, w0: tws, w1: Math.max(tws, p.g / KT), a0: Math.abs(p.twa ?? 0), a1: Math.abs(p.twa ?? 0) }, L = S.at(-1);
    if (L && L.sails === n.sails && L.motor === n.motor) join(L, n); else S.push(n);
  }
  const near = (a, b) => b && (a.wait || b.wait || !!a.eng === !!b.eng);
  for (;;) {                                                     // the shortest spell under minMin goes into the neighbor set for more wind
    const least = (i) => !S[i].wait && [S[i - 1], S[i + 1]].filter((q) => near(S[i], q)).every((q) => q.wait || S[i].rank > q.rank), dur = (i) => S[i].t1 - S[i].t0, now = (i, j) => (least(i) !== least(j) ? !least(i) : dur(i) < dur(j));      // (spells of more sail go first: two short reefs with a lull between are one)
    let k = -1; for (let i = 0; i < S.length; i++) if ((near(S[i], S[i - 1]) || near(S[i], S[i + 1])) && dur(i) < (least(i) ? Math.min(15, minMin) : minMin) * 60e3 && (k < 0 || now(i, k))) k = i;
    if (k < 0) break;
    const A = near(S[k], S[k - 1]) ? S[k - 1] : null, B = near(S[k], S[k + 1]) ? S[k + 1] : null, to = !A ? B : !B ? A : A.rank >= B.rank ? A : B; join(to, S[k]); S.splice(k, 1);
    for (let i = S.length - 1; i > 0; i--) if (S[i].sails === S[i - 1].sails && S[i].motor === S[i - 1].motor) { join(S[i - 1], S[i]); S.splice(i, 1); }
  }
  return S;
}
function join(a, b) {
  a.t0 = Math.min(a.t0, b.t0); a.t1 = Math.max(a.t1, b.t1); a.w0 = Math.min(a.w0, b.w0); a.w1 = Math.max(a.w1, b.w1); a.a0 = Math.min(a.a0, b.a0); a.a1 = Math.max(a.a1, b.a1); a.hard ||= b.hard; a.rank = Math.max(a.rank, b.rank);
}
