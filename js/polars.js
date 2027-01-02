// Boat polars: boat speed (kn) by true wind speed (kn) and true wind angle (°).
//
// Built in: estimates, NOT measured or ORC polars. The PSC 37's is the old one from Wind Volume Explorer (kept for
// comparison; the owner's PSC 37 polars are in polars/PSC 37). Load a real polar to replace them.
//
// Files read (parsePolar):
//   * grid (.pol, .csv, .txt; OpenCPN/qtVlm/ORC style): header "TWA\TWS" (or "twa/tws") then the wind
//     speeds; each row a TWA then a speed per wind speed. Tabs, commas, semicolons or spaces.
//   * Expedition (.txt): each line "TWS  TWA1 BSP1  TWA2 BSP2 …" (no header).
//   * JSON: {name, twa: [...], tws: [...], bsp: [[per tws row: speed per twa]]}.
// Zero or blank cells are left out (gaps are bridged by interpolation).

const TWA = [45, 52, 60, 75, 90, 110, 120, 135, 150, 165, 180];
const TWS = [6, 8, 10, 12, 14, 16, 20, 25];
const OLD = [
  [3.0, 3.5, 3.9, 4.3, 4.5, 4.4, 4.2, 3.8, 3.3, 2.9, 2.7],
  [3.9, 4.5, 4.9, 5.3, 5.5, 5.4, 5.2, 4.8, 4.3, 3.8, 3.6],
  [4.6, 5.2, 5.6, 6.0, 6.2, 6.1, 6.0, 5.6, 5.1, 4.6, 4.3],
  [5.0, 5.6, 6.0, 6.3, 6.5, 6.5, 6.4, 6.1, 5.7, 5.2, 4.9],
  [5.2, 5.8, 6.2, 6.5, 6.7, 6.7, 6.7, 6.5, 6.1, 5.7, 5.4],
  [5.3, 5.9, 6.3, 6.6, 6.8, 6.9, 6.9, 6.8, 6.5, 6.1, 5.8],
  [5.2, 5.9, 6.3, 6.7, 6.9, 7.1, 7.2, 7.1, 6.9, 6.6, 6.3],
  [4.8, 5.6, 6.1, 6.6, 6.9, 7.2, 7.4, 7.4, 7.2, 7.0, 6.7],
];

// Cape George 31, white sails, clean bottom, flat water: the "Reference" polar worked out in Sail Physics Explorer
// (data/boats/cg31.json: its model of the boat, corrected by how the Cape George 36 compares with the same model). The 40° and
// 45° rows come from its beat angle and VMG. A calculation, not a measurement.
const CG31_TWA = [40, 45, 52, 60, 75, 90, 110, 120, 135, 150, 165, 180];
const CG31_TWS = [6, 8, 10, 12, 15, 18, 20, 25, 30];
const CG31 = [
  [3.44, 4.14, 4.67, 4.96, 5.16, 5.07, 4.56, 4.42, 3.92, 3.36, 2.90, 2.77],   // 6 kt
  [4.38, 4.95, 5.52, 5.79, 5.96, 5.93, 5.55, 5.37, 4.93, 4.37, 3.84, 3.68],   // 8 kt
  [5.02, 5.53, 6.04, 6.23, 6.39, 6.39, 6.20, 6.16, 5.72, 5.19, 4.68, 4.50],   // 10 kt
  [5.41, 5.87, 6.39, 6.56, 6.72, 6.77, 6.69, 6.59, 6.24, 5.87, 5.42, 5.20],   // 12 kt
  [5.76, 6.17, 6.67, 6.82, 7.00, 7.13, 7.17, 7.08, 6.78, 6.57, 6.26, 6.12],   // 15 kt
  [5.84, 6.27, 6.79, 6.97, 7.26, 7.35, 7.51, 7.47, 7.28, 7.01, 6.70, 6.78],   // 18 kt
  [5.91, 6.34, 6.88, 7.05, 7.29, 7.51, 7.78, 7.75, 7.52, 7.26, 7.06, 6.94],   // 20 kt
  [5.83, 6.43, 7.04, 7.12, 7.49, 8.10, 8.43, 8.47, 8.19, 7.86, 7.67, 7.61],   // 25 kt
  [5.44, 6.27, 6.83, 7.25, 7.61, 8.33, 8.95, 9.34, 8.86, 8.49, 8.26, 8.09],   // 30 kt
];

export const BUILTIN = {
  psc37: { name: "Pacific Seacraft 37 (estimate)", estimate: true, twa: TWA, tws: TWS, bsp: OLD.map((r) => r.map((v) => +(v * 1.05).toFixed(2))), lwl: 8.43, motorKn: 6.0 },
  cg31: { name: "Cape George 31 (model estimate)", estimate: true, twa: CG31_TWA, tws: CG31_TWS, bsp: CG31, lwl: 8.38, motorKn: 5.5 },
};

// How a file's columns are parted: one way for the whole file, so an empty cell keeps its place and a decimal comma isn't taken for a column
function splitter(lines) {
  const every = (c) => lines.filter((l) => l.includes(c)).length >= Math.max(1, lines.length * 0.6), c = every("\t") ? "\t" : every(";") ? ";" : null;
  if (c) return (l) => l.split(c).map((v) => v.trim().replace(/^(-?\d+),(\d+)$/, "$1.$2"));
  if (every(",")) return (l) => l.split(",").map((v) => v.trim());
  return (l) => l.split(/ +/).map((v) => v.replace(/^(-?\d+),(\d+)$/, "$1.$2"));
}
const num = (v) => (v === "" || v == null ? NaN : +v);

export function parsePolar(text, name = "polar") {
  const t = text.trim();
  if (t.startsWith("{")) {
    const j = JSON.parse(t);
    return normalise({ name: j.name || name, twa: j.twa, tws: j.tws, bsp: j.bsp });
  }
  // (only line ends are cut: a blank corner is a cell)
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).map((l) => l.replace(/ +$/, "").replace(/^ +/, "")).filter((l) => l.trim() && !/^\s*[#!]/.test(l)), cut = splitter(lines), first = lines.length ? cut(lines[0]) : [];
  // a grid has a title or nothing in its corner; or a number there (often 0) with rows as wide as the head that rise as angles do
  const rowsIn = lines.slice(1).map(cut), grid = first.length > 2 && (isNaN(num(first[0])) || (num(first[0]) === 0 && rowsIn.length > 2 && rowsIn.every((r, i) => num(r[0]) > (i ? num(rowsIn[i - 1][0]) : -1))));
  if (grid) {
    // grid: header row of wind speeds; rows of TWA then speeds
    while (first.length > 2 && first.at(-1) === "") first.pop();
    const tws = first.slice(1).map(num);
    if (tws.some((v) => !(v >= 0))) throw new Error("the wind speeds along the top aren't all numbers");
    const twa = [], rows = [];
    for (const l of lines.slice(1)) {
      const v = cut(l).map(num);
      if (!v.length || isNaN(v[0])) continue;
      twa.push(v[0]); rows.push(v.slice(1));
    }
    // rows are by TWA here: transpose to bsp[tws][twa]
    const bsp = tws.map((_, i) => rows.map((r) => r[i]));
    return normalise({ name, twa, tws, bsp });
  }
  // Expedition: TWS then (TWA, BSP) pairs per line
  const angles = new Set(), byTws = [];
  for (const l of lines) {
    const v = cut(l).filter((q) => q !== "").map(num);
    if (v.length < 3 || v.some(isNaN)) continue;
    const m = new Map();
    for (let k = 1; k + 1 < v.length; k += 2) { m.set(v[k], v[k + 1]); angles.add(v[k]); }
    byTws.push([v[0], m]);
  }
  if (!byTws.length) throw new Error("couldn't read this polar (expected a TWA×TWS grid, Expedition lines, or JSON)");
  const twa = [...angles].sort((a, b) => a - b);
  // each wind speed's own angles are interpolated onto the common set
  const bsp = byTws.map(([, m]) => {
    const a = [...m.keys()].sort((p, q) => p - q);
    return twa.map((x) => { if (m.has(x)) return m.get(x); const i = a.findIndex((y) => y > x); if (i <= 0) return NaN; const p = a[i - 1], q = a[i]; return m.get(p) + ((m.get(q) - m.get(p)) * (x - p)) / (q - p); });
  });
  return normalise({ name, twa, tws: byTws.map(([s]) => s), bsp });
}

// Sorted axes, gaps (0 / NaN) between two speeds filled along each row by interpolation, angles 0–180. Before a row's first speed and after its last it stays 0:
// closer to the wind than she's known to sail (or past a sail's range), not as fast as at the next angle. Angles with no speed in any wind are left out.
function normalise(P) {
  const oa = P.twa.map((a, i) => [a, i]).filter(([a, i]) => a > 0 && a <= 180 && P.bsp.some((r) => +r?.[i] > 0)).sort((p, q) => p[0] - q[0]);
  const os = P.tws.map((s, i) => [s, i]).filter(([s]) => s > 0).sort((p, q) => p[0] - q[0]);
  const twa = oa.map(([a]) => a), tws = os.map(([s]) => s);
  const bsp = os.map(([, si]) => {
    const row = oa.map(([, ai]) => { const v = +P.bsp[si]?.[ai]; return v > 0 ? v : NaN; });
    for (let i = 0; i < row.length; i++) if (!(row[i] > 0)) {
      let a = i - 1; while (a >= 0 && !(row[a] > 0)) a--;
      let b = i + 1; while (b < row.length && !(row[b] > 0)) b++;
      row[i] = a >= 0 && b < row.length ? row[a] + ((row[b] - row[a]) * (twa[i] - twa[a])) / (twa[b] - twa[a]) : 0;
    }
    return row;
  });
  if (twa.length < 3 || tws.length < 2) throw new Error("polar has too few angles or wind speeds");
  const top = Math.max(...bsp.flat()); if (!(top > 1 && top < 45)) throw new Error(`its fastest speed reads as ${Number.isFinite(top) ? top : "nothing"} kn: check how its columns are parted, and that speeds are in knots`);
  if (tws.some((s, i) => bsp[i].every((v) => v === 0))) throw new Error("a wind speed in it has no boat speeds");
  return { name: P.name, twa, tws, bsp };
}

// Speed (kn) at tws (kn), twa (°): bilinear; below the lightest wind scaled toward 0; held at the
// strongest; below the polar's lowest angle, 0 (can't point there).
export function polarSpeed(P, tws, twa) {
  const a = Math.min(180, Math.abs(twa));
  if (a < P.twa[0]) return 0;
  const idx = (arr, x) => { let i = 0; while (i < arr.length - 2 && arr[i + 1] < x) i++; return [i, Math.max(0, Math.min(1, (x - arr[i]) / (arr[i + 1] - arr[i])))]; };
  const [ia, fa] = idx(P.twa, a), s = Math.max(0, tws);
  // (between an angle with no speed and the first with one: none)
  const row = (r) => { const p = P.bsp[r][ia], q = P.bsp[r][ia + 1]; return (!p && fa < 1) || (!q && fa > 0) ? 0 : p + (q - p) * fa; };
  if (s <= P.tws[0]) return row(0) * (s / P.tws[0]);
  const [is, fs] = idx(P.tws, Math.min(s, P.tws.at(-1)));
  return row(is) + (row(is + 1) - row(is)) * fs;
}

// A sail polar that covers only some angles and winds (an asymmetric spinnaker, a code zero): its
// file name says so. It adds to the boat's main polar, flown where it's faster, within its own range.
export const isSailOverlay = (name) => /asym|spinn|kite|code ?0|gennaker|screecher/i.test(name);
// dressed: the wind she's dressed for (half way from the mean to the gusts, as in sails.js), which has to be within its table too
export function overlaySpeed(O, tws, twa, dressed = tws) {
  const a = Math.abs(twa);
  if (a < O.twa[0] - 1 || a > O.twa.at(-1) + 1 || Math.max(tws, dressed) > O.tws.at(-1) * 1.05) return 0;    // (not flown outside its table)
  return polarSpeed(O, tws, a);
}

// The boat object router.js expects, from a polar and the settings (s.overlay: a sail flown when faster).
export function makeBoat(P, s) {
  const eff = (s.efficiency ?? 100) / 100, O = s.overlay || null;
  const base = (tws, twa) => polarSpeed(P, tws, twa), kite = (tws, twa, w) => (O ? overlaySpeed(O, tws, twa, w) : 0);
  return {
    key: P.name + (O ? `+${O.name}` : ""), name: P.name, estimate: !!P.estimate, overlay: O?.name || null,
    polar: (tws, twa, dressed) => Math.max(base(tws, twa), kite(tws, twa, dressed)) * eff,
    flying: (tws, twa, dressed) => (O && kite(tws, twa, dressed) > base(tws, twa) ? O.name : null),   // which extra sail is up
    noGo: Math.max(s.noGo ?? P.twa[0], P.twa[0]),
    lwl: s.lwl ?? P.lwl ?? 8,
    motorKn: s.motorKn ?? 5.5,
    motorBelow: s.motorBelow ?? 0,         // motor when the best sailing speed in this wind is under this (kn)
    motorTws: s.motorTws ?? 0,             // motor when the true wind is under this (kt)
    motorVmg: s.motorVmg ?? 0,             // motor when the best VMG toward the mark under sail is under this (kn)
    motorSog: s.motorSog ?? 0,             // motor when the progress over the ground toward the mark under sail (current included) is under this (kn)
    motorFaster: s.motorFaster ?? 0,       // motor when the engine makes this much more toward the mark (kn)
    tackS: s.tackS ?? 45, gybeS: s.gybeS ?? 30,
    minAws: s.minAws ?? 4,                 // sails need at least this apparent wind (kt) to drive the boat
  };
}
