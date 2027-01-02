// The results' charts, as SVG text (no page code: they go into the tabs and the printed report alike). Colors are the page's
// --c1…--c5 (checked for contrast and color-blind readers, light and dark); text is always in the text color. Hovering names each mark.
import { quant } from "./compare.js?v=20270102055014";

export const slot = (k) => `var(--c${k + 1})`;
const H = 3600e3, esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const text = (x, y, s, o = {}) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${o.a || "middle"}" font-size="${o.size || 11}"${o.b ? ' font-weight="700"' : ""} fill="currentColor" opacity="${o.op ?? 0.75}">${esc(s)}</text>`;
const vline = (x, y0, y1, o = {}) => `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${y0}" y2="${y1}" stroke="${o.c || "currentColor"}" stroke-width="${o.w || 1}" opacity="${o.op ?? 0.14}"${o.dash ? ` stroke-dasharray="${o.dash}"` : ""}/>`;
const hline = (y, x0, x1, op = 0.14) => `<line x1="${x0}" x2="${x1}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="currentColor" opacity="${op}"/>`;
// On a phone the charts are drawn narrow, so the lettering stays full size and nothing runs off the side
const small = () => typeof matchMedia === "function" && matchMedia("(max-width: 800px)").matches, wide = () => (small() ? 350 : 760);
const svg = (w, h, label, body) => `<svg class="mcchart"${w < 500 ? ' style="max-width:560px"' : ""} viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">${body}</svg>`;
// Whole-hour (or quarter, half…) marks between two times. floor: the clock's "next hour" at or after a time
export function timeTicks(lo, hi, nextHour, most = small() ? 5 : 8) {
  const step = ([0.25, 0.5, 1, 2, 3, 6, 12].find((h) => (hi - lo) / H / h <= most) || 24) * H, out = [];
  for (let t = nextHour(lo - H) - H; t <= hi; t += step) if (t >= lo) out.push(t);
  return out;
}

// Arrivals: a dot per simulated passage, 8 in 10 as a bar, the middle one as a tick. plans: [{name, t: [ms]}]
export function arrivals(plans, { nextHour, fmt, limit = null, limitName = "" }) {
  const all = plans.flatMap((p) => p.t), a = Math.min(...all), z = Math.max(...all), show = limit > a - 2 * H && limit < z + 3 * H, lo = show ? Math.min(a, limit) : a, hi = show ? Math.max(z, limit) : z;
  const W = wide(), X = (t) => 34 + ((t - lo) / Math.max(1, hi - lo)) * (W - 60), row = 28, top = show ? 18 : 6, B = top + plans.length * row;
  return svg(W, B + 22, "Arrival times of each plan on the simulated days", `${timeTicks(lo, hi, nextHour).map((t) => vline(X(t), top, B) + text(X(t), B + 15, fmt(t))).join("")}
    ${show ? vline(X(limit), top - 4, B, { op: 0.8, dash: "4 3", w: 1.5 }) + text(X(limit), 11, limitName, { a: X(limit) > W - 120 ? "end" : X(limit) < 120 ? "start" : "middle" }) : ""}
    ${plans.map((p, k) => { if (!p.t.length) return ""; const y = top + k * row + 14, c = `style="fill:${slot(k)};stroke:${slot(k)}"`, q = [0.1, 0.5, 0.9].map((f) => quant(p.t, f)); return `${text(8, y + 4, p.name, { a: "start", b: 1, size: 13, op: 1 })}<g ${c}>${p.t.map((t) => `<circle cx="${X(t).toFixed(1)}" cy="${y}" r="2.4" stroke="none" opacity=".3"/>`).join("")}<line x1="${X(q[0])}" x2="${X(q[2])}" y1="${y}" y2="${y}" stroke-width="5" stroke-linecap="round" opacity=".6"/><line x1="${X(q[1])}" x2="${X(q[1])}" y1="${y - 8}" y2="${y + 8}" stroke-width="3"/></g><rect x="30" width="${W - 40}" y="${y - 13}" height="26" fill="transparent"><title>${esc(`Plan ${p.name}: middle ${fmt(q[1])}, 8 in 10 between ${fmt(q[0])} and ${fmt(q[2])}`)}</title></rect>`; }).join("")}`);
}

// The chance of being in by each time. plans: [{name, t}], n: simulated passages (one that never arrives counts against it)
export function odds(plans, n, { nextHour, fmt, limit = null, limitName = "" }) {
  const all = plans.flatMap((p) => p.t), a = Math.min(...all), z = Math.max(...all), show = limit > a - 2 * H && limit < z + 2 * H, lo = Math.min(a, show ? limit : a) - 0.1 * H, hi = Math.max(z, show ? limit : z) + 0.1 * H;
  const W = wide(), HH = 190, L = 40, R = W - 12, T = 18, B = HH - 24, X = (t) => L + ((t - lo) / (hi - lo)) * (R - L), Y = (p) => B - p * (B - T), by = (p, t) => p.t.filter((v) => v <= t).length / n, pc = (v) => `${Math.round(v * 100)}%`;
  const curve = (p) => { const s = [...p.t].sort((x, y) => x - y); let d = `M${X(lo).toFixed(1)} ${Y(0)}`; s.forEach((t, i) => { d += `H${X(t).toFixed(1)}V${Y((i + 1) / n).toFixed(1)}`; }); return `${d}H${R}`; };
  const cols = 48, cw = (R - L) / cols;
  return svg(W, HH, "Chance of having arrived by each time, for each plan", `${[0, 0.25, 0.5, 0.75, 1].map((v) => hline(Y(v), L, R) + text(L - 6, Y(v) + 4, pc(v), { a: "end" })).join("")}${timeTicks(lo, hi, nextHour).map((t) => vline(X(t), T, B) + text(X(t), HH - 8, fmt(t))).join("")}
    ${show ? vline(X(limit), T - 4, B, { op: 0.8, dash: "4 3", w: 1.5 }) + text(X(limit), 11, limitName, { a: X(limit) > W - 120 ? "end" : X(limit) < 120 ? "start" : "middle" }) : ""}
    ${plans.map((p, k) => `<path d="${curve(p)}" fill="none" style="stroke:${slot(k)}" stroke-width="${k ? 1.6 : 2.6}"/>`).join("")}
    ${Array.from({ length: cols }, (_, i) => { const t = lo + ((i + 0.5) / cols) * (hi - lo); return `<rect class="hit" x="${(L + i * cw).toFixed(1)}" y="${T}" width="${cw.toFixed(1)}" height="${B - T}"><title>${esc(`In by ${fmt(t)}\n${plans.map((p) => `${p.name}: ${pc(by(p, t))}`).join("\n")}`)}</title></rect>`; }).join("")}`);
}

// Shares side by side: rows [{label, of: [share per plan]}]
export function shares(rows, names) {
  const W = wide(), S = W < 500, L = S ? 26 : 250, R = W - 60, bar = 11, gap = 3, head = S ? 28 : 14, h = names.length * (bar + gap) + head; let y = 4;
  const body = rows.map((r) => { const y0 = y + (S ? 16 : 0); y += h; return `${S ? text(4, y0 - 5, r.label, { a: "start", size: 12, op: 0.9 }) : text(L - 34, y0 + (names.length * (bar + gap)) / 2 + 3, r.label, { a: "end", size: 12, op: 0.9 })}${vline(L, y0 - 1, y0 + names.length * (bar + gap), { op: 0.4 })}${r.of.map((v, k) => { const yy = y0 + k * (bar + gap), w = v * (R - L); return `${text(L - 10, yy + 9.5, names[k], { a: "end", b: 1, op: 0.9 })}${w >= 1 ? `<path d="M${L} ${yy}h${Math.max(0, w - 4).toFixed(1)}q4 0 4 4v${bar - 8}q0 4 -4 4H${L}z" style="fill:${slot(k)}"/>` : ""}${text(L + w + 6, yy + 9.5, v > 0 && v < 0.01 ? "under 1%" : `${Math.round(v * 100)}%`, { a: "start", op: 0.9 })}<rect class="hit" x="${L}" y="${yy}" width="${R - L}" height="${bar + gap}"><title>${esc(`Plan ${names[k]}: ${r.label} in ${Math.round(v * 100)}% of the simulated passages`)}</title></rect>`; }).join("")}`; }).join("");
  return svg(W, y, "How often each plan meets each risk", body);
}

// Wind along the way: lines [{name, color, pts: [{t, v}], end}], kt
export function windLines(lines, { nextHour, fmt }) {
  const P = lines.flatMap((l) => l.pts), lo = Math.min(...P.map((p) => p.t)), hi = Math.max(...P.map((p) => p.t)), top = Math.max(10, Math.ceil(Math.max(...P.map((p) => p.v)) / 5) * 5);
  const W = wide(), HH = 190, L = 34, R = W - 70, T = 8, B = HH - 24, X = (t) => L + ((t - lo) / (hi - lo)) * (R - L), Y = (v) => B - (v / top) * (B - T), step = top > 30 ? 10 : 5;
  const at = (l, t) => { let b = null; for (const p of l.pts) if (!b || Math.abs(p.t - t) < Math.abs(b.t - t)) b = p; return Math.abs(b.t - t) < H / 2 ? b.v : null; };
  const ends = lines.map((l) => ({ l, y: Y(l.pts.at(-1).v) })).sort((a, b) => a.y - b.y); ends.forEach((e, i) => { if (i && e.y < ends[i - 1].y + 13) e.y = ends[i - 1].y + 13; });
  const cols = 48, cw = (R - L) / cols;
  return svg(W, HH, "Wind along the way in each model, knots", `${Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step).map((v) => hline(Y(v), L, R) + text(L - 6, Y(v) + 4, v, { a: "end" })).join("")}${timeTicks(lo, hi, nextHour).map((t) => vline(X(t), T, B) + text(X(t), HH - 8, fmt(t))).join("")}
    ${lines.map((l) => `<path d="${l.pts.map((p, i) => `${i ? "L" : "M"}${X(p.t).toFixed(1)} ${Y(p.v).toFixed(1)}`).join("")}" fill="none" style="stroke:${l.color}" stroke-width="2" stroke-linejoin="round"/><circle cx="${X(l.pts.at(-1).t).toFixed(1)}" cy="${Y(l.pts.at(-1).v).toFixed(1)}" r="4" style="fill:${l.color}"/>`).join("")}${ends.map((e) => text(R + 10, e.y + 4, e.l.name, { a: "start", op: 0.95 })).join("")}
    ${Array.from({ length: cols }, (_, i) => { const t = lo + ((i + 0.5) / cols) * (hi - lo); return `<rect class="hit" x="${(L + i * cw).toFixed(1)}" y="${T}" width="${cw.toFixed(1)}" height="${B - T}"><title>${esc(`${fmt(t)}\n${lines.map((l) => { const v = at(l, t); return `${l.name}: ${v == null ? "arrived" : `${Math.round(v)} kt`}`; }).join("\n")}`)}</title></rect>`; }).join("")}`);
}

// The wind along the plan on the simulated days: pts [{t, v (as forecast), lo, mid, hi}], kt. The band holds 8 days in 10
export function windBand(pts, { nextHour, fmt }) {
  const lo = pts[0].t, hi = pts.at(-1).t, top = Math.max(10, Math.ceil(Math.max(...pts.map((p) => Math.max(p.hi, p.v))) / 5) * 5), step = top > 30 ? 10 : 5;
  const W = wide(), HH = 190, L = 34, R = W - 12, T = 8, B = HH - 24, X = (t) => L + ((t - lo) / Math.max(1, hi - lo)) * (R - L), Y = (v) => B - (v / top) * (B - T), P = (k, a = pts) => a.map((p) => `${X(p.t).toFixed(1)} ${Y(p[k]).toFixed(1)}`).join("L"), cw = (R - L) / pts.length;
  return svg(W, HH, "Wind along your plan on the simulated days, knots", `${Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step).map((v) => hline(Y(v), L, R) + text(L - 6, Y(v) + 4, v, { a: "end" })).join("")}${timeTicks(lo, hi, nextHour).map((t) => vline(X(t), T, B) + text(X(t), HH - 8, fmt(t))).join("")}
    <path d="M${P("hi")}L${P("lo", [...pts].reverse())}Z" style="fill:${slot(0)}" opacity="0.22"/><path d="M${P("v")}" fill="none" style="stroke:${slot(0)}" stroke-width="2.2" stroke-linejoin="round"/>
    ${pts.map((p, i) => `<rect class="hit" x="${(L + i * cw).toFixed(1)}" y="${T}" width="${cw.toFixed(1)}" height="${B - T}"><title>${esc(`${fmt(p.t)}\nforecast ${Math.round(p.v)} kt\n8 days in 10: ${Math.round(p.lo)}–${Math.round(p.hi)} kt`)}</title></rect>`).join("")}`);
}

// Later or sooner than the plan: rows [{label, d (min)}], the largest first
export function laterSooner(rows) {
  const S = [...rows].sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 12), neg = Math.max(0, ...S.map((r) => -r.d)), pos = Math.max(0, ...S.map((r) => r.d)), W = wide(), N = W < 500, L = N ? 40 : 330, R = W - (N ? 44 : 80), k = (R - L - (neg > 0 ? (N ? 20 : 60) : 0)) / Math.max(1, neg + pos), Z0 = L + (neg > 0 ? (N ? 20 : 60) : 0) + neg * k, row = N ? 34 : 19;
  return svg(W, S.length * row + 24, "How much each change moves the arrival, minutes", `${text(Z0 - 6, 11, neg > 0 ? "← sooner" : "", { a: "end" })}${text(Z0 + 6, 11, "later →", { a: "start" })}${vline(Z0, 16, S.length * row + 22, { op: 0.5 })}
    ${S.map((r, i) => { const y = 18 + i * row + (N ? 15 : 0), w = Math.abs(r.d) * k, right = r.d >= 0; return `${N ? text(2, y - 2, r.label.length > 58 ? `${r.label.slice(0, 56)}…` : r.label, { a: "start", op: 0.9 }) : text(L - 8, y + 12, r.label.length > 52 ? `${r.label.slice(0, 50)}…` : r.label, { a: "end", op: 0.9 })}<rect x="${(right ? Z0 : Z0 - w).toFixed(1)}" y="${y + 2}" width="${w.toFixed(1)}" height="13" rx="2" style="fill:${right ? "var(--late)" : "var(--c1)"}"/>${text(right ? Z0 + w + 5 : Z0 - w - 5, y + 12, `${r.d < 0 ? "−" : "+"}${Math.abs(Math.round(r.d))}`, { a: right ? "start" : "end", op: 0.9 })}<rect class="hit" x="0" y="${y}" width="${W}" height="${row}"><title>${esc(`${r.label}: ${Math.abs(Math.round(r.d))} min ${right ? "later" : "sooner"}`)}</title></rect>`; }).join("")}`);
}

// The wind run behind each stretch of a passage, each run once: [{src, t0, t1, a, b}]. t0–t1: the hours it was used,
// blending included (so neighbors overlap); a–b: the same with the change put half way through the blend, for drawing.
export function runSpans(pts) {
  const seg = [];
  for (const p of pts) { if (!p.src) continue; const s = p.src.replace(/ \(member \d+\)/, ""), c = seg.at(-1); if (c?.s === s) c.t1 = p.t; else { if (c) c.t1 = p.t; seg.push({ s, t0: p.t, t1: p.t }); } }
  const out = [], add = (src, t0, t1, a, b) => { const c = out.at(-1); if (c?.src === src) { c.t1 = Math.max(c.t1, t1); c.b = b; } else out.push({ src, t0, t1, a, b }); };
  for (const g of seg) {
    const q = g.s.split(" → "), m = (g.t0 + g.t1) / 2;
    if (q.length < 2) add(g.s, g.t0, g.t1, g.t0, g.t1); else { add(q[0], g.t0, g.t1, g.t0, m); add(q[1], g.t0, g.t1, m, g.t1); }
  }
  return out;
}

// Passage time against number of legs. plans: [{n, hours}]; pick: the one to steer; curve: the routed track's hours; test: [{hours}] on average
// over simulated days
export function legsCurve(plans, { pick, curve = null, test = null, fmt }) {
  const all = [...plans.map((p) => p.hours), ...(test || []).map((p) => p.hours), ...(curve ? [curve] : [])], a = Math.min(...all), z = Math.max(...all), pad = Math.max(2 / 60, (z - a) * 0.12), lo = a - pad, hi = z + pad;
  const W = wide(), HH = 200, L = small() ? 50 : 62, R = W - (small() ? 84 : 130), T = 12, B = HH - 34, n0 = plans[0].n, n1 = Math.max(plans.at(-1).n, n0 + 1), X = (n) => L + 14 + ((n - n0) / (n1 - n0)) * (R - L - 28), Y = (h) => B - ((h - lo) / (hi - lo)) * (B - T);
  const st = [1, 2, 5, 10, 15, 20, 30, 60, 120, 240].find((m) => ((hi - lo) * 60) / m <= 5) || 480, ticks = []; for (let m = Math.ceil((lo * 60) / st) * st; m <= hi * 60; m += st) ticks.push(m / 60);
  const path = (P, k, w) => `<path d="${P.map((p, i) => `${i ? "L" : "M"}${X(plans[i].n).toFixed(1)} ${Y(p.hours).toFixed(1)}`).join("")}" fill="none" style="stroke:${slot(k)}" stroke-width="${w}" stroke-linejoin="round"/>${P.map((p, i) => `<circle cx="${X(plans[i].n).toFixed(1)}" cy="${Y(p.hours).toFixed(1)}" r="4" style="fill:${slot(k)}"/>`).join("")}`;
  const ends = [["as forecast", plans.at(-1).hours], ...(test ? [["simulated days", test.at(-1).hours]] : []), ...(curve ? [["curving track", curve]] : [])].map(([s, h]) => ({ s, y: Y(h) })).sort((p, q) => p.y - q.y); ends.forEach((e, i) => { if (i && e.y < ends[i - 1].y + 13) e.y = ends[i - 1].y + 13; });
  return svg(W, HH, "Passage time against number of straight legs", `${ticks.map((h) => hline(Y(h), L, R) + text(L - 6, Y(h) + 4, fmt(h), { a: "end" })).join("")}
    ${Array.from({ length: n1 - n0 + 1 }, (_, i) => n0 + i).map((n) => text(X(n), B + 15, n)).join("")}${text((L + R) / 2, HH - 4, "straight legs")}
    ${curve ? `<line x1="${L}" x2="${R}" y1="${Y(curve).toFixed(1)}" y2="${Y(curve).toFixed(1)}" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2 4" opacity=".7"/>` : ""}
    ${test ? path(test, 1, 2) : ""}${path(plans, 0, 2.4)}<circle cx="${X(plans[pick].n).toFixed(1)}" cy="${Y(plans[pick].hours).toFixed(1)}" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/>
    ${ends.map((e) => text(R + 8, e.y + 4, e.s, { a: "start", op: 0.95 })).join("")}
    ${plans.map((p, i) => `<rect class="hit" x="${(X(p.n) - 14).toFixed(1)}" y="${T}" width="28" height="${B - T}"><title>${esc(`${p.n} legs: ${fmt(p.hours)}${test ? `\nsimulated days, on average: ${fmt(test[i].hours)}` : ""}${i === pick ? "\nthe plan to steer" : ""}`)}</title></rect>`).join("")}`);
}
