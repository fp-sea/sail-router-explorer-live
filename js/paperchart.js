// A chart drawn here in the manner of a printed one, from NOAA's ENC data (tools/build_paper_chart.py), at any zoom: buff land, green flats, blue shallows, contours, soundings,
// marks with their lights, lanes, rocks, the nature of the bottom and names. Signs follow U.S. Chart No. 1. Not for navigation.
// From far off (zooms 8 to 11) it draws the coastal charts from one file; nearer, the most detailed there are, in pieces fetched as they come into view.
const FONT = `"Helvetica Neue", Helvetica, Arial, sans-serif`, SERIF = `Georgia, "Times New Roman", serif`;
const C = { land: "#f6e7b8", town: "#edd491", flat: "#c3d9a4", shoal: "#a9d6ec", shallow: "#d3eaf6", deep: "#fdfefb", ink: "#1f2326", soft: "#5d6b73", line: "#7b98a8", mag: "#b0338c", tint2: "rgba(176,51,140,.2)", red: "#d4356f", green: "#1f9a5a", yellow: "#f0c419" };
const mx = (lon) => (lon + 180) / 360, my = (lat) => { const s = Math.sin((lat * Math.PI) / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };

// A depth in meters as the chart's own whole feet: ENC keeps the feet cut to a tenth of a meter, so 1.8 is 6 ft. A depth surveyed in meters is rounded to the shallow side.
export function feet(m) { const n = Math.ceil(m / 0.3048 - 1e-6); return Math.floor(n * 3.048 + 1e-6) === Math.round(m * 10) ? n : Math.floor(m / 0.3048 + 1e-6); }
// → [main, small]: fathoms and feet to 11 fathoms, then whole fathoms. Over a danger, always rounded down, as NOAA does
export function sounding(m, unit, danger = false) { const f = danger ? Math.floor(m / 0.3048 + 1e-6) : feet(m); if (unit !== "fathoms") return [String(Math.abs(f)), ""]; const a = Math.abs(f), k = Math.floor(a / 6); return [String(k), k < 11 && a % 6 ? String(a % 6) : ""]; }

const LINE = ["coast", "wall", "cable", "ferry", "lane", "prec", "area", "limit", "shore", "foul", "bridge", "wire"], FILL = ["land", "lake", "built", "pier", "span", "kelp", "marsh", "zone"], SPOT = ["arrow", "sounding", "bed", "rock", "wreck", "obst", "weed", "rip", "hill", "mark", "aid", "name", "pile", "clear"];
export function unpack(d) {
  const line = (c) => { const p = new Float64Array(c.length); let x = 0, y = 0, b = [9, 9, -9, -9]; for (let i = 0; i < c.length; i += 2) { x += c[i]; y += c[i + 1]; const u = (p[i] = mx(x / 1e5)), v = (p[i + 1] = my(y / 1e5)); b = [Math.min(b[0], u), Math.min(b[1], v), Math.max(b[2], u), Math.max(b[3], v)]; } return { p, b }; };
  const poly = (R) => { const r = R.map(line); return { r, b: r[0].b }; }, o = { kept: new Map() };
  for (const k of FILL) o[k] = (d[k] || []).map(poly); for (const k of LINE) o[k] = (d[k] || []).map(line);
  for (const k of SPOT) o[k] = (d[k] || []).map((a) => [mx(a[0]), my(a[1]), ...a.slice(2)]);
  o.depth = (d.depth || []).map(([a, b, R]) => ({ ...poly(R), a, z: b })); o.contour = (d.contour || []).map(([v, c]) => ({ ...line(c), v })); return o;
}
// Which pieces a stretch of the chart needs (longitudes and latitudes), of those there are
export function pieces(all, w, s, e, n) {
  const [W, S] = all.box, [dx, dy] = all.step, L = []; for (let i = Math.floor((w - W) / dx); i <= Math.floor((e - W) / dx); i++) for (let j = Math.floor((s - S) / dy); j <= Math.floor((n - S) / dy); j++) if (all.there.has(`${i}_${j}`)) L.push(`${i}_${j}`); return L;
}
const gunzip = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`a piece of the chart isn't here (${r.status})`); let b = await r.arrayBuffer(); const h = new Uint8Array(b, 0, 2); if (h[0] === 0x1f && h[1] === 0x8b) b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(); return JSON.parse(new TextDecoder().decode(b)); };

// ---- the signs, each at 0,0
const dot = (g, r, c) => { g.beginPath(); g.arc(0, 0, r, 0, 7); g.fillStyle = c; g.fill(); };
const flare = (g) => { g.save(); g.rotate(Math.PI / 4); g.beginPath(); g.moveTo(2, 0); g.quadraticCurveTo(12, -6.5, 19, 0); g.quadraticCurveTo(12, 6.5, 2, 0); g.fillStyle = "rgba(176,51,140,.75)"; g.fill(); g.restore(); };
const dots = (g, r, ry = r) => { g.save(); g.setLineDash([0.5, 3]); g.lineCap = "round"; g.lineWidth = 1.5; g.beginPath(); g.ellipse(0, 0, r, ry, 0, 0, 7); g.stroke(); g.restore(); };
const hue = (c) => (c[0] === "B" && c[1] !== "u" ? C.ink : /^(RW|WR)/.test(c) ? "#fff" : c[0] === "R" ? C.red : c[0] === "G" ? C.green : c[0] === "Y" ? C.yellow : c.includes("Or") ? "#f08a24" : "#fff");
const SIGN = {
  buoy(g, a) { if (a[5]) { g.beginPath(); g.arc(0, 0, 5.5, 0, 7); g.fillStyle = "rgba(176,51,140,.55)"; g.fill(); } g.beginPath(); g.moveTo(0, -2); g.lineTo(-3.8, -9); g.lineTo(0, -16); g.lineTo(3.8, -9); g.closePath(); g.fillStyle = hue(a[3]); g.fill(); g.lineWidth = 0.9; g.strokeStyle = C.ink; g.stroke(); if (/^(RW|WR)/.test(a[3])) { g.beginPath(); g.moveTo(0, -2); g.lineTo(-3.8, -9); g.lineTo(0, -16); g.closePath(); g.fillStyle = C.red; g.fill(); } g.beginPath(); g.arc(0, 0, 1.8, 0, 7); g.fillStyle = "#fff"; g.fill(); g.stroke(); },
  beacon(g, a) { if (a[5]) flare(g); g.beginPath(); if (a[3][0] === "R") { g.moveTo(0, -5.5); g.lineTo(5, 3.5); g.lineTo(-5, 3.5); g.closePath(); } else g.rect(-4, -4, 8, 8); g.fillStyle = hue(a[3]); g.fill(); g.lineWidth = 0.9; g.strokeStyle = C.ink; g.stroke(); if (a[5]) dot(g, 1.4, C.ink); },
  light(g) { flare(g); dot(g, 2, C.ink); },
  rock(g, w) { g.strokeStyle = C.ink; g.lineWidth = 1.1; g.beginPath(); if (w === 4) for (let i = 0; i < 3; i++) { const t = (i * Math.PI) / 3 + Math.PI / 2; g.moveTo(4 * Math.cos(t), 4 * Math.sin(t)); g.lineTo(-4 * Math.cos(t), -4 * Math.sin(t)); } else { g.moveTo(-4, 0); g.lineTo(4, 0); g.moveTo(0, -4); g.lineTo(0, 4); } g.stroke(); if (w === 5) for (const [x, y] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) { g.beginPath(); g.arc(x, y, 0.8, 0, 7); g.fillStyle = C.ink; g.fill(); } },
  wreck(g, w, bad) { g.strokeStyle = C.ink; g.lineWidth = 1.1; g.beginPath(); if (w === 3 || w == null) { g.moveTo(-7, 0); g.lineTo(7, 0); for (const [x, h] of [[-3.5, 2.5], [0, 4], [3.5, 2.5]]) { g.moveTo(x, -h); g.lineTo(x, h); } g.stroke(); if (bad) dots(g, 10, 7); } else { g.moveTo(-8, 1); g.lineTo(8, 1); g.moveTo(-6, 1); g.quadraticCurveTo(-2, 6, 5, 1); g.moveTo(-1, 1); g.lineTo(2, -7); g.stroke(); } },
  weed(g) { g.strokeStyle = "#4d7f57"; g.lineWidth = 1.1; g.beginPath(); g.moveTo(-7, 0); g.bezierCurveTo(-4, -4, -2, 4, 1, 0); g.bezierCurveTo(3, -3, 5, 3, 7, 0); for (const x of [-4, 0, 4]) { g.moveTo(x, -0.5); g.lineTo(x + 2, -4); } g.stroke(); },
  // (where ships call the traffic service: its number in a ring, a point for each way they're going)
  call(g, n, ways) { g.strokeStyle = g.fillStyle = C.mag; g.lineWidth = 1.3; for (const a of ways) { g.save(); g.rotate((a * Math.PI) / 180); g.beginPath(); g.moveTo(-5, -9); g.lineTo(0, -16); g.lineTo(5, -9); g.closePath(); g.fill(); g.restore(); } g.beginPath(); g.arc(0, 0, 8.5, 0, 7); g.fillStyle = "#fff"; g.fill(); g.stroke(); g.fillStyle = C.mag; g.font = `700 10px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(n || "C", 0, 0.5); },
  rip(g) { g.strokeStyle = C.soft; g.lineWidth = 1; for (const y of [-3, 1, 5]) { g.beginPath(); for (let x = -10; x < 10; x += 5) { g.moveTo(x, y); g.quadraticCurveTo(x + 2.5, y - 4, x + 5, y); } g.stroke(); } },
  mark(g, k) { g.strokeStyle = C.ink; g.lineWidth = 1; if (k === "chimney" || k === "mast" || k === "tower") { g.beginPath(); g.moveTo(-3.5, 0); g.lineTo(3.5, 0); g.moveTo(-2.2, 0); g.lineTo(-0.9, -10); g.lineTo(0.9, -10); g.lineTo(2.2, 0); g.stroke(); } else { g.beginPath(); g.arc(0, 0, 3.4, 0, 7); g.stroke(); } dot(g, 0.9, C.ink); },
  arrow(g, turn) { g.rotate((turn * Math.PI) / 180); g.beginPath(); g.moveTo(-3.5, 24); g.lineTo(-3.5, -10); g.lineTo(-9, -10); g.lineTo(0, -24); g.lineTo(9, -10); g.lineTo(3.5, -10); g.lineTo(3.5, 24); g.strokeStyle = C.mag; g.lineWidth = 1.2; g.stroke(); },
};
// Two rings: true outside, magnetic within
function rose(g, r, v) {
  g.save(); g.strokeStyle = g.fillStyle = C.mag; g.textAlign = "center"; g.textBaseline = "middle"; g.globalAlpha = 0.8;
  for (const [R, turn, big] of [[r, 0, 1], [r * 0.7, v, 0]]) {
    g.save(); g.rotate((turn * Math.PI) / 180); g.lineWidth = 0.7; g.beginPath(); for (let a = 0; a < 360; a += r > 90 ? 1 : 5) { const l = a % 10 === 0 ? 0.09 : a % 5 === 0 ? 0.06 : 0.035, t = (a * Math.PI) / 180; g.moveTo(R * Math.sin(t), -R * Math.cos(t)); g.lineTo(R * (1 - l) * Math.sin(t), -R * (1 - l) * Math.cos(t)); } g.stroke();
    g.font = `${Math.max(7, r * 0.085)}px ${FONT}`; for (let a = 0; a < 360; a += 30) { g.save(); g.rotate((a * Math.PI) / 180); g.fillText(String(a), 0, -R * (big ? 0.85 : 0.84)); g.restore(); }
    if (!big) { g.beginPath(); g.moveTo(0, -R); g.lineTo(0, R); g.moveTo(-R * 0.08, -R * 0.62); g.lineTo(0, -R * 0.72); g.stroke(); g.save(); g.fillText(`VAR ${Math.floor(v)}°${String(Math.round((v % 1) * 60)).padStart(2, "0")}′E`, 0, R * 0.3); g.restore(); }
    else { g.beginPath(); for (let k = 0; k < 5; k++) { const t = (k * 4 * Math.PI) / 5, q = r * 0.07; g[k ? "lineTo" : "moveTo"](q * Math.sin(t), -r * 1.09 - q * Math.cos(t)); } g.closePath(); g.fill(); }
    g.restore();
  }
  g.restore();
}

const NEAR = 12;                                  // from this zoom in, the detailed pieces
export const PaperChart = typeof L === "undefined" ? null : L.GridLayer.extend({
  options: { tileSize: 512, minZoom: 8, maxZoom: 17, pane: "tilePane", zIndex: 3, unit: "feet", updateWhenZooming: false, attribution: "Drawn here from NOAA ENC data (not for navigation)" },
  initialize(dir, o) { L.setOptions(this, o); this.dir = dir; this.got = new Map(); },
  // names the map itself writes at the harbors to zoom 12: not twice
  without(names) { this.skip = new Set(names); this.d?.kept.clear(); if (this._map && this.d) this.redraw(); },
  // the whole region's marks and names; then the pieces, each fetched once and kept while it's among the last 200 looked at
  load() { return (this.wait ||= gunzip(`${this.dir}/all.json.gz`).then(async (d) => {
    // what ships go by, kept apart from the rest (tools/build_areas.py): where they call the traffic services, and the two-way routes
    const q = await fetch(`${this.dir}/../traffic.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null) || {}, path = (P) => { const p = new Float64Array(P.flatMap(([x, y]) => [mx(x), my(y)])), X = p.filter((_, i) => !(i % 2)), Y = p.filter((_, i) => i % 2); return { p, b: [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)] }; };
    return (this.d = { ...d, ...unpack(d), there: new Set(d.pieces), call: (q.call || []).map((a) => [mx(a[0]), my(a[1]), ...a.slice(2)]), report: (q.lines || []).map(path), two: (q.two || []).map(path) });
  }).catch((e) => { this.wait = null; throw e; })); },
  piece(k) {
    let p = this.got.get(k); if (p) this.got.delete(k); else { p = gunzip(`${this.dir}/${k}.json.gz`).then((d) => { const o = unpack(d); if (k !== "far") { const [i, j] = k.split("_").map(Number), [W, S] = this.d.box, [dx, dy] = this.d.step; o.b = [mx(W + i * dx), my(S + (j + 1) * dy), mx(W + (i + 1) * dx), my(S + j * dy)]; } return o; }); p.catch(() => { if (this.got.get(k) === p) this.got.delete(k); }); }
    this.got.set(k, p); if (this.got.size > 200) this.got.delete(this.got.keys().next().value); return p;
  },
  units(u) { this.options.unit = u; this.d?.kept.clear(); for (const p of this.got.values()) p.then((o) => o.kept.clear(), () => {}); this.redraw(); },
  createTile(at, done) {
    const t = document.createElement("canvas"), n = this.getTileSize().x, k = Math.min(3, Math.max(1, window.devicePixelRatio || 1)); t.width = t.height = n * k; t.style.width = t.style.height = `${n}px`;
    this.load().then(() => {
      const K = 256 * 2 ** at.z, m = 40, lon = (x) => (x / K) * 360 - 180, lat = (y) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / K))) * 180) / Math.PI;
      return Promise.all((at.z < NEAR ? ["far"] : pieces(this.d, lon(at.x * n - m), lat((at.y + 1) * n + m), lon((at.x + 1) * n + m), lat(at.y * n - m))).map((q) => this.piece(q)));
    }).then((parts) => { const g = t.getContext("2d"); g.scale(k, k); this.paint(g, at.x * n, at.y * n, n, n, at.z, parts); done(null, t); }).catch((e) => done(e, t)); return t;
  },

  // Where every sign, number and name goes at this zoom, none over another: the ones that matter most first. Marks, dangers and names are placed over the whole region (no part given), and a
  // piece's own soundings and figures then find room between them, so nothing changes at the joins.
  place(z, part = null) {
    const d = part || this.d; if (d.kept.has(z)) return d.kept.get(z); const base = part && this.place(z);
    const K = 256 * 2 ** z, fm = this.options.unit === "fathoms", items = [], grid = new Map(), ctx = (this.ctx ||= document.createElement("canvas").getContext("2d")), wide = (t, f) => ((ctx.font = f), ctx.measureText(t).width), G = 64;
    const clash = (b, pad = 0) => { if (base?.clash(b, pad)) return true; for (let i = Math.floor((b[0] - pad) / G); i <= Math.floor((b[2] + pad) / G); i++) for (let j = Math.floor((b[1] - pad) / G); j <= Math.floor((b[3] + pad) / G); j++) for (const q of grid.get(i * 1e7 + j) || []) if (b[0] - pad < q[2] && b[2] + pad > q[0] && b[1] - pad < q[3] && b[3] + pad > q[1]) return true; return false; };
    const take = (b) => { for (let i = Math.floor(b[0] / G); i <= Math.floor(b[2] / G); i++) for (let j = Math.floor(b[1] / G); j <= Math.floor(b[3] / G); j++) { const k = i * 1e7 + j; grid.has(k) ? grid.get(k).push(b) : grid.set(k, [b]); } };
    const add = (b, draw, { force = false, pad = 0, hold = true } = {}) => { if (!force && clash(b, pad)) return false; if (hold) take(b); items.push({ b, draw }); return true; }, sign = (x, y, f) => (g) => { g.save(); g.translate(x, y); f(g); g.restore(); };
    const word = (x, y, t, font, colour, { halo = "rgba(255,255,255,.75)", space = 0 } = {}) => (g) => { g.font = font; g.textAlign = "left"; g.textBaseline = "middle"; if ("letterSpacing" in g) g.letterSpacing = `${space}px`; g.lineWidth = 2.5; g.strokeStyle = halo; g.lineJoin = "round"; g.strokeText(t, x, y); g.fillStyle = colour; g.fillText(t, x, y); if ("letterSpacing" in g) g.letterSpacing = "0px"; };
    const keep = () => { if (d.kept.size > 3) d.kept.delete(d.kept.keys().next().value); const o = { items, clash }; d.kept.set(z, o); return o; };
    if (part) { this.fit(part, z, { K, fm, add, sign, word, wide, take }); return keep(); }
    // marks and lights, with what's printed by them on whichever side is clear
    const aids = d.aid.filter((a) => (a[8] ? z >= 14 : a[5] || a[2] === "buoy" ? z >= 11 : z >= 13)).sort((a, b) => a[8] - b[8] || (b[2] === "light") - (a[2] === "light") || !!b[5] - !!a[5]);
    const later = []; for (const a of aids) { const x = a[0] * K, y = a[1] * K, b = a[2] === "buoy" ? [x - 6, y - 16, x + 6, y + 6] : [x - 5, y - 6, x + 6, y + 6]; if (add(b, sign(x, y, (g) => SIGN[a[2]](g, a)), { force: !a[8], pad: 1 })) later.push([a, x, y]); }
    for (const [a, x, y] of later) {
      if (z < 12 && !a[5]) continue; const buoy = a[2] === "buoy", f = `${buoy ? "italic " : ""}${z < 13 ? 9.5 : 10.5}px ${FONT}`, L1 = [a[8] ? "" : a[3], a[4]].filter(Boolean).join(" "), rows = z < 12.5 ? [a[5] || L1] : [L1 && a[5] ? `${L1} ${a[5]}` : L1 || a[5], a[6]]; const R = rows.filter(Boolean); if (!R.length) continue;
      const w = Math.max(...R.map((t) => wide(t, f))), h = R.length * 11.5; for (const [ax, ay] of [[9, -h / 2 - 3], [-w - 8, -h / 2 - 3], [-w / 2, 9], [-w / 2, -h - 18], [12, 6]]) { const b = [x + ax, y + ay, x + ax + w, y + ay + h]; if (add(b, (g) => R.forEach((t, i) => word(b[0], b[1] + 6 + i * 11.5, t, f, C.ink)(g)))) break; }
    }
    for (const c of d.call || []) if (z >= 10) { const x = c[0] * K, y = c[1] * K, t = c[3] ? `VHF ${c[3]}` : "", f = `9.5px ${FONT}`; if (add([x - 16, y - 16, x + 16, y + 16], sign(x, y, (g) => SIGN.call(g, c[2], c[4])), { force: true }) && t && z >= 11) for (const [ox, oy] of [[18, 0], [-18 - wide(t, f), 0]]) if (add([x + ox, y + oy - 6, x + ox + wide(t, f), y + oy + 6], word(x + ox, y + oy, t, f, C.mag))) break; }
    const over = (x, y, m, t) => { const [a, s] = sounding(m, this.options.unit, true), f = `600 10px ${FONT}`, r = Math.max(8, wide(a + s, f) / 2 + 3.5); add([x - r, y - 8, x + r, y + 8], sign(x, y, (g) => { g.beginPath(); g.ellipse(0, 0, r, 8, 0, 0, 7); g.fillStyle = C.shoal; g.fill(); g.strokeStyle = C.ink; dots(g, r, 8); g.font = f; g.fillStyle = C.ink; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(a, s ? -2 : 0, 0); if (s) { g.font = `600 7.5px ${FONT}`; g.fillText(s, wide(a, f) / 2 + 1.5, 3); } }), { force: true }); if (z >= 13) add([x + r + 2, y - 5, x + r + 2 + wide(t, `italic 9px ${FONT}`), y + 5], word(x + r + 2, y, t, `italic 9px ${FONT}`, C.ink)); };
    // (dangers with a charted depth over them always show it, shallowest on top)
    const danger = [...d.rock.map((r) => [r[0], r[1], r[3], "Rk"]), ...d.wreck.map((r) => [r[0], r[1], r[3], "Wk"]), ...d.obst.map((r) => [r[0], r[1], r[3], r[4]])].filter((r) => r[2] > 0 && r[2] < (z < 13 ? 18.3 : 37)).sort((a, b) => b[2] - a[2]); if (z >= 12) for (const r of danger) over(r[0] * K, r[1] * K, r[2], r[3]);
    for (const r of d.wreck) { if (r[3] > 0 && r[3] < 37) continue; const x = r[0] * K, y = r[1] * K; if (z >= 12) add([x - 10, y - 7, x + 10, y + 7], sign(x, y, (g) => SIGN.wreck(g, r[2], r[4])), { force: z >= 14 }); }
    for (const r of [...d.rock].sort((a, b) => (b[3] ?? 0) - (a[3] ?? 0))) { const x = r[0] * K, y = r[1] * K, deep = r[3] != null && r[3] > 0; if (z < 12 || deep) continue; add([x - 4, y - 4, x + 4, y + 4], sign(x, y, (g) => SIGN.rock(g, r[2])), { force: z >= 14 }); }
    // names
    for (const n of [...d.name].sort((a, b) => b[4] - a[4])) {
      const [u, v, kind, t, size] = n, sea = kind === "sea", least = /Anchorage/.test(t) ? 13 : sea ? (size > 40000 ? 9 : size > 4000 ? 10 : size > 700 ? 11 : size > 100 ? 12.5 : 14) : kind === "town" ? (size > 200 ? 10 : 13) : size > 1000 ? 11 : z >= 13 ? 12 : 13; if (z < least || (z <= 12 && this.skip?.has(t))) continue;
      const s = Math.min(sea ? 22 : 15, (sea ? (size > 8000 ? 15 : size > 700 ? 12.5 : 11) : size > 1000 ? 12.5 : 11) + (z - least) * 0.8), sp = sea && size > 8000 ? s * 0.25 : 0, f = `${sea ? "italic " : kind === "town" ? "600 " : ""}${s}px ${sea ? SERIF : FONT}`, W = wide(t, f) + sp * t.length, x = u * K, y = v * K;
      for (const [ox, oy] of [[0, 0], [0, 18], [0, -18], [W * 0.4, 0], [-W * 0.4, 0], [0, 36], [0, -36]]) if (add([x + ox - W / 2, y + oy - s * 0.6, x + ox + W / 2, y + oy + s * 0.6], word(x + ox - W / 2, y + oy, t, f, sea ? "#24505f" : C.ink, { space: sp, halo: sea ? "rgba(255,255,255,.8)" : "rgba(250,240,205,.85)" }))) break;
    }
    for (const a of d.arrow) if (z >= 11) add([a[0] * K - 12, a[1] * K - 24, a[0] * K + 12, a[1] * K + 24], sign(a[0] * K, a[1] * K, (g) => SIGN.arrow(g, a[2])));
    for (const m of d.mark) if (z >= 13) { const x = m[0] * K, y = m[1] * K; if (add([x - 5, y - 10, x + 5, y + 4], sign(x, y, (g) => SIGN.mark(g, m[2])))) { const t = m[2].toUpperCase(), f = `9px ${FONT}`; add([x + 7, y - 8, x + 7 + wide(t, f), y + 2], word(x + 7, y - 3, t, f, C.ink)); } }
    for (const r of d.rip) if (z >= 12) add([r[0] * K - 11, r[1] * K - 7, r[0] * K + 11, r[1] * K + 7], sign(r[0] * K, r[1] * K, (g) => SIGN.rip(g)));
    if (z >= 13) for (const o of d.obst) { if (o[3] > 0 && o[3] < 37) continue; const x = o[0] * K, y = o[1] * K; add([x - 5, y - 5, x + 5, y + 5], sign(x, y, (g) => { g.strokeStyle = C.ink; dots(g, 4.5); }), { force: z >= 15 }) && z >= 15 && add([x + 7, y - 5, x + 7 + wide(o[4], `italic 9px ${FONT}`), y + 5], word(x + 7, y, o[4], `italic 9px ${FONT}`, C.ink)); }
    return keep();
  },
  // A piece's own figures. The soundings come first and carry the zoom they show from, chosen shallowest first over the whole region, so a shoal is never the one left out. The rest is put only where it's
  // clear of the piece's edge, since the next piece can't know of it.
  fit(d, z, { K, fm, add, sign, word, wide }) {
    const sf = z < 12 ? 9.5 : z < 14 ? 10.5 : 11.5, font = `${sf}px ${FONT}`; for (const s of d.sounding) {
      if (s[3] > z) continue; const x = s[0] * K, y = s[1] * K, [a, b] = sounding(s[2], this.options.unit), w = a.length * sf * 0.56, w2 = b ? sf * 0.42 : 0; add([x - w / 2, y - sf / 2, x + w / 2 + w2, y + sf / 2], (g) => { g.font = font; g.fillStyle = C.ink; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(a, x, y); if (b) { g.font = `${sf * 0.75}px ${FONT}`; g.textAlign = "left"; g.fillText(b, x + w / 2, y + sf * 0.35); } }, { pad: 2 });
    }
    if (z < NEAR) return; const e = d.b.map((v) => v * K), put = (b, draw, o) => b[0] > e[0] && b[1] > e[1] && b[2] < e[2] && b[3] < e[3] && add(b, draw, o);
    if (z >= 13) for (const c of d.clear) { const x = c[0] * K, y = c[1] * K, ft = (v) => Math.floor(v / 0.3048 + 1e-6), t = c[4] ? `opens; shut ${ft(c[2])} ft${c[5] != null ? `, open ${ft(c[5])}` : ""}` : `${c[3] ? "wires" : "clear"} ${ft(c[2])} ft`, f = `600 9.5px ${FONT}`, w = wide(t, f); for (const [ox, oy] of [[0, -11], [0, 11], [w * 0.6 + 8, 0], [-w * 0.6 - 8, 0]]) if (put([x + ox - w / 2, y + oy - 6, x + ox + w / 2, y + oy + 6], word(x + ox - w / 2, y + oy, t, f, C.mag))) break; }
    // the figures along the contours
    const own = `${z < 13 ? 8.5 : 9.5}px ${FONT}`; for (const c of d.contour) {
      const p = c.p; let len = 0; for (let i = 2; i < p.length; i += 2) len += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]) * K; if (len < 150 || c.v <= 0) continue; const t = fm ? String(Math.floor(feet(c.v) / 6)) : String(feet(c.v)), w = wide(t, own); let run = 0, next = Math.min(len / 2, 160);
      for (let i = 2; i < p.length; i += 2) { const dx = (p[i] - p[i - 2]) * K, dy = (p[i + 1] - p[i - 1]) * K, l = Math.hypot(dx, dy); if (run + l >= next) { const q = l ? (next - run) / l : 0, x = p[i - 2] * K + dx * q, y = p[i - 1] * K + dy * q, r = Math.max(w, 9) / 2; let a = Math.atan2(dy, dx); if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI; put([x - r, y - r, x + r, y + r], sign(x, y, (g) => { g.rotate(a); g.font = own; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 4; g.strokeStyle = "#f3f9fb"; g.strokeText(t, 0, 0); g.fillStyle = "#4f7185"; g.fillText(t, 0, 0); }), { pad: 3 }); next += 520; } run += l; }
    }
    if (z >= 13) {
      const f = `italic 9.5px ${FONT}`; for (const b of d.bed) { const w = wide(b[2], f), x = b[0] * K, y = b[1] * K; put([x - w / 2, y - 5, x + w / 2, y + 5], word(x - w / 2, y, b[2], f, C.soft), { pad: 3 }); }
      for (const w of d.weed) put([w[0] * K - 8, w[1] * K - 5, w[0] * K + 8, w[1] * K + 5], sign(w[0] * K, w[1] * K, (g) => SIGN.weed(g)), { pad: 2 });
      for (const h of d.hill) { const x = h[0] * K, y = h[1] * K, t = String(Math.round(h[2] * 3.28084)); put([x - 3, y - 6, x + 26, y + 6], (g) => { sign(x, y, (q) => dot(q, 1.4, C.soft))(g); word(x + 4, y, t, `9px ${FONT}`, C.soft, { halo: "rgba(250,240,205,.8)" })(g); }); }
    }
  },

  // The piece of the chart from X, Y (map pixels at zoom z), w by h
  paint(g, X, Y, w, h, z, parts) {
    const A = this.d, K = 256 * 2 ** z, sees = (b, m = 4) => b[2] * K > X - m && b[0] * K < X + w + m && b[3] * K > Y - m && b[1] * K < Y + h + m, d = {}; for (const k of [...FILL, ...LINE, "depth", "contour", "pile"]) d[k] = parts.flatMap((p) => p[k]);
    const trace = (p) => { for (let i = 0; i < p.length; i += 2) i ? g.lineTo(p[i] * K, p[i + 1] * K) : g.moveTo(p[i] * K, p[i + 1] * K); }, shape = (o) => { g.beginPath(); for (const r of o.r) { trace(r.p); g.closePath(); } };
    const fill = (L_, c, edge = null, lw = 0.7) => { for (const o of L_) if (sees(o.b)) { shape(o); g.fillStyle = c; g.fill("evenodd"); if (edge) { g.strokeStyle = edge; g.lineWidth = lw; g.stroke(); } } }, stroke = (L_, c, lw, dash = []) => { g.strokeStyle = c; g.lineWidth = lw; g.setLineDash(dash); g.beginPath(); for (const o of L_) if (sees(o.b)) trace(o.p); g.stroke(); g.setLineDash([]); };
    g.save(); g.translate(-X, -Y); g.lineJoin = g.lineCap = "round";
    for (const o of d.depth) { if (!sees(o.b)) continue; const c = o.z != null && o.z <= 0 ? C.flat : o.a < 5.4 ? C.shoal : o.a < 9.1 ? C.shallow : C.deep; shape(o); g.fillStyle = c; g.fill("evenodd"); g.strokeStyle = c; g.lineWidth = 0.8; g.stroke(); }      // (the thin edge closes the seams; where nothing is charted the sea map shows, never blank white water)
    fill(d.zone, C.tint2); fill(d.land, C.land, C.land); fill(d.marsh, "rgba(120,160,90,.28)"); fill(d.built, C.town, C.town); fill(d.lake, C.shallow, C.shallow); stroke(d.shore, C.line, 0.7); fill(d.kelp, "rgba(90,140,100,.25)");
    stroke(d.contour.filter((c) => c.v > 0 && (z >= NEAR || c.v >= 5)), C.line, z < 13 ? 0.6 : 0.8); stroke(d.contour.filter((c) => c.v <= 0), "#6d8f58", 0.6, [2, 2]);
    // the grid of latitude and longitude, with its figures where every other line crosses
    const step = z < 9 ? 30 : z < 11 ? 10 : z < 13 ? 5 : z < 14 ? 2 : 1, lon = (x) => (x / K) * 21600 - 10800, lat = (y) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / K))) * 10800) / Math.PI, run = (a, b) => { const o = []; for (let m = Math.ceil(a / step) * step; m <= b; m += step) o.push(m); return o; }; const box = A.box.map((v) => v * 60), lons = run(Math.max(box[0], lon(X - 60)), Math.min(box[2], lon(X + w + 60))), lats = run(Math.max(box[1], lat(Y + h + 60)), Math.min(box[3], lat(Y - 60)));
    g.strokeStyle = "rgba(40,50,60,.35)"; g.lineWidth = 0.6; g.beginPath(); const y0 = Math.max(Y - 9, my(A.box[3]) * K), y1 = Math.min(Y + h + 9, my(A.box[1]) * K), x0 = Math.max(X - 9, mx(A.box[0]) * K), x1 = Math.min(X + w + 9, mx(A.box[2]) * K);
    if (y1 > y0 && x1 > x0) { for (const m of lons) { g.moveTo(mx(m / 60) * K, y0); g.lineTo(mx(m / 60) * K, y1); } for (const m of lats) { g.moveTo(x0, my(m / 60) * K); g.lineTo(x1, my(m / 60) * K); } g.stroke(); }
    stroke(d.coast, C.ink, z < 12 ? 0.8 : 1.2); fill(d.pier, "#8d8468", C.ink); if (z >= NEAR) stroke(d.wall, C.ink, 1.1);
    if (z >= NEAR) { stroke(d.foul, C.ink, 1.3, [0.5, 3.5]); fill(d.span, "#b9b3a2", C.ink); stroke(d.bridge, C.ink, 2.4); stroke(d.wire, C.mag, 0.9, [8, 3, 2, 3]); }
    stroke(A.two || [], C.mag, 1, [9, 5]); stroke(A.report || [], C.mag, 1.3, [2, 3]); stroke(d.lane, C.mag, z < 11 ? 1.2 : 1.4, [9, 5]); stroke(d.prec, C.mag, 1, [9, 5]); stroke(d.limit, C.mag, 1, [6, 3, 1.5, 3]); if (z >= NEAR) stroke(d.area, C.mag, 0.8, [4, 4]); if (z >= 14) stroke(d.cable, C.mag, 0.7, [3, 2, 1, 2]); stroke(d.ferry, C.mag, 0.9, [12, 4, 2, 4]);
    if (z >= 14) for (const p of d.pile) { const x = p[0] * K, y = p[1] * K; if (x > X - 4 && x < X + w + 4 && y > Y - 4 && y < Y + h + 4) { g.beginPath(); g.arc(x, y, z < 15 ? 1.3 : 1.8, 0, 7); g.fillStyle = "#fff"; g.fill(); g.strokeStyle = C.ink; g.lineWidth = 0.8; g.stroke(); } }
    const r = 0.0000262 * K; if (r > 45 && r < 700) for (const [a, b] of A.roses) { const u = mx(a), v = my(b); if (sees([u, v, u, v], r * 1.3)) { g.save(); g.translate(u * K, v * K); rose(g, r, A.var); g.restore(); } }
    g.font = `9.5px ${FONT}`; g.textBaseline = "middle"; const f = (m, p, q) => { const v = Math.abs(m), D = Math.floor(v / 60 + 1e-9); return `${D}°${String(Math.round(v - D * 60)).padStart(2, "0")}′${m < 0 ? q : p}`; }, tag = (t, x, y, side) => { g.textAlign = side; g.lineWidth = 3; g.strokeStyle = "rgba(255,255,255,.7)"; g.strokeText(t, x, y); g.fillStyle = C.soft; g.fillText(t, x, y); };
    for (const m of lons) for (const n of lats) if (m % (step * 2) === 0 && n % (step * 2) === 0) { const x = mx(m / 60) * K, y = my(n / 60) * K; tag(f(n, "N", "S"), x + 4, y - 6, "left"); tag(f(m, "E", "W"), x + 4, y + 7, "left"); }
    for (const o of [...parts.map((p) => this.place(z, p)), this.place(z)]) for (const q of o.items) if (q.b[2] > X - 26 && q.b[0] < X + w + 26 && q.b[3] > Y - 26 && q.b[1] < Y + h + 26) q.draw(g);
    g.restore();
  },
});
