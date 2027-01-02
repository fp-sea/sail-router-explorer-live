// The hardest stretch of a plan, where it can still be turned back or left for a harbor, and the watch card: one page for whoever takes over.
// Pure: figures in, figures or markup out. The page (app.js) runs the routes back and to the harbors in the routing workers.
import { north } from "./north.js?v=20270102055014";
const KT = 1.943844, FT = 3.281, H = 3600e3, NM_DEG = 60, rad = Math.PI / 180;
export const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const nmTo = (a, b) => Math.hypot((a.lat - b.lat) * NM_DEG, (a.lon - b.lon) * NM_DEG * Math.cos(a.lat * rad));
const gust = (p) => (Number.isFinite(p.g) ? p.g * KT : 0), chop = (p) => (p.hs || 0) * FT, swell = (p) => (p.sh || 0) * FT;
const beating = (p) => !p.motor && !p.hold && p.twa != null && Math.abs(p.twa) < 65;

// How hard a moment is: gusts against the skipper's own limit (squared, as the force goes), wind against current, the height of the chop, the ocean swell, and beating into it
export const strain = (p, limKt = 30) => (gust(p) / (limKt || 30)) ** 2 + 0.6 * (p.rating || 0) + 0.7 * Math.min(1, chop(p) / 6) + 0.5 * Math.min(1.5, swell(p) / 10) + (beating(p) ? 0.2 : 0);

// → { t0, t1, p (the worst moment), gust, chop, rating, against (kn), beat, even (much the same all the way), easy }, or null
export function hardest(pts, limKt = 30) {
  const P = pts.filter((p) => Number.isFinite(p.u)); if (P.length < 2) return null;
  const S = P.map((p) => strain(p, limKt)), k = S.indexOf(Math.max(...S)), over = (i) => S[i] >= 0.85 * S[k]; let a = k, b = k;
  while (a > 0 && over(a - 1)) a--; while (b < P.length - 1 && over(b + 1)) b++;
  const Q = P.slice(a, b + 1), top = (f) => Math.max(0, ...Q.map(f)), g = top(gust), c = top(chop), rating = top((p) => p.rating || 0);
  const all = (f) => Math.max(0, ...P.map(f)), G = all(gust), C = all(chop), W = all(swell), easy = G < 15 && C < 2 && W < 6 && !all((p) => p.rating || 0);      // ("nothing hard" is said of the whole way, so it's counted over the whole way)
  return { t0: P[a].t, t1: P[b].t, p: P[k], gust: easy ? G : g, chop: easy ? C : c, swell: easy ? W : top(swell), every: Q.reduce((x, p) => (swell(p) > swell(x) ? p : x), Q[0]).sp || 0, rating, against: top((p) => -(p.curAlong || 0)), beat: Q.filter(beating).length > Q.length / 2, even: P[b].t - P[a].t >= 0.7 * (P.at(-1).t - P[0].t), easy };
}
export function hardestText(h, { fmtT, place = "", limKt }) {
  if (!h) return "";
  if (h.easy) return `<b>Nothing hard in the wind or sea</b>: gusts to ${Math.round(h.gust)} kt, chop to ${h.chop.toFixed(1)} ft${h.swell >= 1 ? `, ocean swell to ${Math.round(h.swell)} ft` : ""}.`;
  const say = [`gusts to ${Math.round(h.gust)} kt${limKt ? ` (your limit is ${limKt})` : ""}`, `${h.chop.toFixed(1)} ft chop${h.rating >= 2 ? ", <b class=\"bad\">dangerous: wind against current</b>" : h.rating >= 1 ? `, steep${h.t1 - h.t0 < 12 * 60e3 ? " for a few minutes" : ""}: wind against current` : ""}`, h.swell >= 3 && `ocean swell to ${Math.round(h.swell)} ft${h.every ? ` every ${Math.round(h.every)} s` : ""}`, h.against >= 0.5 && `${h.against.toFixed(1)} kn of current against you`, h.beat && "beating"].filter(Boolean).join("; ");
  return h.even ? `<b>Much the same all the way</b>, worst about ${fmtT(h.p.t)}${place ? ` ${esc(place)}` : ""}: ${say}.` : `<b>Hardest stretch</b>: ${h.t1 - h.t0 < 60e3 ? `about ${fmtT(h.p.t)}` : `${fmtT(h.t0)}–${fmtT(h.t1)}`}${place ? `, ${esc(place)}` : ""}: ${say}.`;
}

// Where along the plan to ask "could we still get out of this?": every 20 min or so (at most `most` places), and just as the hardest stretch begins
export function askAt(pts, hard, { everyMin = 20, most = 9 } = {}) {
  const t0 = pts[0].t, t1 = pts.at(-1).t, n = Math.max(1, Math.min(most, Math.ceil((t1 - t0) / 60e3 / everyMin) - 1)), I = new Set();
  const near = (t) => pts.reduce((b, p, i) => (Math.abs(p.t - t) < Math.abs(pts[b].t - t) ? i : b), 0);
  for (let i = 1; i <= n; i++) I.add(near(t0 + ((t1 - t0) * i) / (n + 1)));
  const h = hard && !hard.easy && !hard.even ? near(hard.t0) : -1; if (h > 0) I.add(h);
  return [...I].filter((i) => i > 0 && i < pts.length - 1).sort((a, b) => a - b).map((i) => ({ ...pts[i], hard: i === h }));
}
// The harbors nearest a place, but not the two ends of the passage
export const shelters = (places, p, ends, { most = 3, withinNm = 20 } = {}) => places.filter((h) => ends.every((e) => nmTo(h, e) > 0.7)).map((h) => ({ h, d: nmTo(p, h) })).filter((q) => q.d <= withinNm).sort((a, b) => a.d - b.d).slice(0, most).map((q) => q.h);

const unknown = (r) => !!r && !r.ok && (r.until != null || /forecast/.test(r.reason || ""));
// A: the places asked about; R[i]: { back, out: [{ name, r }] } (routes: { ok, t1, reason, why, until }); t1: when the plan arrives
// → { rows: [{ t, on (h), back: { h, t1 } | { no } | { dunno }, to: { name, h, t1 } | null, stuck, hard }], quicker (going on is quicker from here), lastBack, noBack, far, stuck: [t0, t1] | null }
export function digest(A, R, t1) {
  const rows = A.map((p, i) => {
    const q = R[i], b = q.back, B = b.ok ? { h: (b.t1 - p.t) / H, t1: b.t1 } : unknown(b) ? { dunno: true } : { no: b.why?.what || b.reason || "your limits" };
    const best = q.out.filter((o) => o.r.ok).sort((x, y) => x.r.t1 - y.r.t1)[0], to = best ? { name: best.name, h: (best.r.t1 - p.t) / H, t1: best.r.t1, lat: best.lat, lon: best.lon } : null;
    return { t: p.t, lat: p.lat, lon: p.lon, hard: !!p.hard, on: (t1 - p.t) / H, back: B, to, dunno: !to && (B.dunno || q.out.some((o) => unknown(o.r))), stuck: !to && !!B.no && !q.out.some((o) => unknown(o.r)) };
  });
  const k = rows.findIndex((q) => q.back.no), out = (q) => Math.min(q.on, q.back.h ?? Infinity, q.to?.h ?? Infinity), S = rows.filter((q) => q.stuck);
  // when going on first becomes the quicker: between two of the places tried, where the two times cross
  const w = rows.findIndex((q) => q.back.h == null || q.on <= q.back.h), a = rows[w - 1], z = rows[w], gap = (q) => q.on - q.back.h, turnAt = !z ? null : a && z.back.h != null ? Math.round((a.t + ((z.t - a.t) * gap(a)) / (gap(a) - gap(z))) / 300e3) * 300e3 : z.t;
  return { rows, quicker: z || null, turnAt, lastBack: k > 0 ? rows[k - 1] : null, noBack: k >= 0 ? rows[k] : null, far: rows.reduce((a, q) => (!a || out(q) > out(a) ? q : a), null), farH: rows.length ? Math.max(...rows.map(out)) : 0, stuck: S.length ? [S[0].t, S.at(-1).t] : null };
}
// The few sentences that matter, worst first
export function turnBackLines(D, { fmtT, dur, home, dest, placeOf }) {
  const L = [], h = D.rows.find((q) => q.hard), way = (q) => [`${esc(dest)} is ${dur(q.on)} on`, q.to && `${esc(q.to.name)} ${dur(q.to.h)} away (${fmtT(q.to.t1)})`, q.back.h != null && `${esc(home)} ${dur(q.back.h)} back (${fmtT(q.back.t1)})`].filter(Boolean).join(", ");
  if (D.stuck) L.push(`<span class="bad"><b>No way out within your limits</b> ${D.stuck[0] === D.stuck[1] ? `about ${fmtT(D.stuck[0])}` : `${fmtT(D.stuck[0])}–${fmtT(D.stuck[1])}`}</span>: from there neither ${esc(home)} nor the harbors tried can be reached, only ${esc(dest)}.`);
  if (h && !h.stuck) L.push(`<b>Decide by ${fmtT(h.t)}</b>${placeOf(h) ? `, ${esc(placeOf(h))}` : ""}, before the hardest stretch. From there ${way(h)}.`);
  if (D.noBack) L.push(`<b>${D.lastBack ? `Last way back about ${fmtT(D.lastBack.t)}` : "No way back once you've left"}</b>: ${D.lastBack ? "after that " : ""}${esc(home)} can't be reached within your limits (${esc(D.noBack.back.no)}).`);
  const q = D.quicker; if (q && q.back.h != null) L.push(q === D.rows[0] ? `Going on is quicker than going back almost from the start.` : `Going back is quicker until about ${fmtT(D.turnAt ?? q.t)}; after that, going on is.`);
  else if (!q) L.push("Going back is quicker than going on nearly all the way: a foul wind or tide ahead.");
  if (D.far && Number.isFinite(D.farH)) L.push(`Never more than about ${dur(D.farH)} from ${esc(home)}, ${esc(dest)} or a harbor on the way (longest from ${fmtT(D.far.t)}).`);
  return L;
}
export function turnBackTable(D, { fmtT, dur, home, dest, dark = () => false, placeOf }) {
  const cell = (q) => (q ? `${dur(q.h)}, ${fmtT(q.t1)}${dark(q) ? ' <span class="warn">after dark</span>' : ""}` : "–");
  return `<table class="data"><tr><th>At${fmtT.zone ? ` ${fmtT.zone()}` : ""}</th><th>Where</th><th>On to ${esc(dest)}</th><th>Back to ${esc(home)}</th><th>Nearest harbor by time</th></tr>${D.rows.map((q) => `<tr><td>${fmtT(q.t)}${q.hard ? "<br><b>hardest stretch begins</b>" : ""}</td><td>${esc(placeOf(q))}</td><td>${dur(q.on)}</td><td>${q.back.h != null ? cell(q.back) : q.back.dunno ? '<span class="hint">past the forecast</span>' : `<span class="bad">no: ${esc(q.back.no)}</span>`}</td><td>${q.to ? `${esc(q.to.name)}: ${cell(q.to)}` : q.dunno ? '<span class="hint">past the forecast</span>' : '<span class="bad">none within your limits</span>'}</td></tr>`).join("")}</table>`;
}

// The watch card: one printed page. d: { title, sub, now, legs: [{ n, t, to, steer, nm, how, wind, shelter }], hard, back: [..], gates: [..], sun, orders: [..], file, made }
export function watchCard(d) {
  const li = (A) => A.map((x) => `<li>${x}</li>`).join(""), blank = '<td></td>'.repeat(8);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(d.file)}</title><style>
@page { size: letter; margin: 10mm; }
* { box-sizing: border-box; } body { font: 13px/1.4 -apple-system, "Segoe UI", sans-serif; color: #111; background: #e9ebee; margin: 0; }
.bar { position: sticky; top: 0; background: #1b2430; color: #fff; padding: 8px 16px; display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; } .bar span { flex: 1; min-width: 180px; } .bar button { font: inherit; min-height: 40px; padding: 4px 14px; border: 0; border-radius: 6px; cursor: pointer; }
main { background: #fff; max-width: 820px; margin: 14px auto; padding: 18px 22px; }
h1 { font-size: 21px; margin: 0; } h2 { font-size: 14px; margin: 12px 0 3px; border-bottom: 1.5px solid #111; } p { margin: 3px 0; } ul { margin: 3px 0; padding-left: 18px; } .sub { color: #444; }
table { width: 100%; border-collapse: collapse; } th, td { text-align: left; vertical-align: top; padding: 3px 6px; border-bottom: 1px solid #bbb; } th { font-size: 11.5px; color: #444; } .cts { font-size: 17px; font-weight: 700; white-space: nowrap; } .log td { height: 25px; border: 1px solid #999; } .log th { border: 1px solid #999; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 0 22px; } .hint { color: #555; font-size: 11.5px; } .bad { color: #a11; } .warn { color: #7a4d0a; } .scroll { overflow-x: auto; } [contenteditable] { outline: 1px dashed #aaa; outline-offset: 3px; }
@media (max-width: 700px) { main { margin: 0; padding: 14px; } .two { grid-template-columns: 1fr; } }
@media print { body { background: #fff; font-size: ${d.legs.length > 9 ? 9.5 : 10.5}px; line-height: 1.3; } th, td { padding: 2px 5px; } .cts { font-size: 14px; } .log td { height: 21px; } th, .hint { font-size: 9.5px; } h1 { font-size: 17px; } .bar { display: none; } main { margin: 0; padding: 0; max-width: none; } .two { grid-template-columns: 1fr 1fr; } [contenteditable] { outline: 0; } h2 { margin-top: 7px; font-size: 12px; } tr { break-inside: avoid; } }
</style></head><body>
<div class="bar"><span>Watch card. The orders can be changed here: click and type.</span><button onclick="print()">Print or save as PDF</button><button onclick="const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['<!doctype html>'+document.documentElement.outerHTML],{type:'text/html'}));a.download='${esc(d.file)}.html';a.click()">Download</button></div>
<main><h1>${esc(d.title)}</h1><p class="sub">${esc(d.sub)}</p>
<h2>What to steer</h2><div class="scroll"><table><tr><th>Leg</th><th>CTS, ${north.word}</th><th>To</th><th>Arrive${d.zone ? ` ${esc(d.zone)}` : ""}</th><th>Sails or engine</th><th>Wind</th><th>Nearest harbor</th></tr>
${d.legs.map((l) => `<tr><td>${l.n}</td><td class="cts">${esc(l.steer)}</td><td><b>${esc(l.to)}</b>, ${esc(l.nm)}</td><td><b>${esc(l.at)}</b></td><td>${esc(l.how)}</td><td>${esc(l.wind)}</td><td>${esc(l.shelter)}</td></tr>`).join("")}</table></div>
<p class="hint">Courses are ${north.true ? "true (T), not what the compass reads: allow for variation and the compass's own deviation" : "magnetic (M), before the compass's own deviation"}. The forecast's leeway and current are allowed for. Check them against the COG, and steer to stay on the route.</p>
<div class="two"><div><h2>What to expect</h2><ul>${li([...(d.gaps || []), d.hard, ...d.gates, d.sun].filter(Boolean))}</ul></div><div><h2>If it has to stop</h2><ul>${li(d.back.length ? d.back : ["Turn-back points weren't worked out for this plan."])}</ul></div></div>
<h2>Call the skipper at once if</h2><ul contenteditable="true">${li(d.orders.map(esc))}</ul>
<h2>In distress</h2><p>VHF channel 16, high power: “Mayday, mayday, mayday, this is ______________ (boat’s name, three times)”. Then the position from the GPS, what’s wrong, and how many are aboard. Life jackets on.</p>
<h2>At each change of watch</h2><table class="log"><tr><th>Time${d.zone ? ` ${esc(d.zone)}` : ""}</th><th>Position</th><th>Steering</th><th>SOG</th><th>Wind</th><th>Sails, engine</th><th>Ships, hazards near</th><th>Who’s on</th></tr>${`<tr>${blank}</tr>`.repeat(5)}</table>
<p class="hint">Made ${esc(d.made)} by Sail Router Explorer, from a forecast. For planning, not for navigation: the chart, the lookout and the skipper come first.</p></main></body></html>`;
}
