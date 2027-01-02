// The printable passage report: a planning chart in paper-chart style (NOAA chart imagery under the
// route, graticule, compass rose, scale, title block), the legs, the tidal gates on the way (NOAA's
// predicted slack and maximum times at each current station the route passes), bail-out harbors, and
// the planner's own tables (why, caveats, data used, hour by hour, sensitivity, Monte Carlo).
// Opened as a page of its own (Print / Save as PDF from there); a copy is kept in output/.

import { LIVE } from "./config.js?v=20270102055014";
import { north } from "./north.js?v=20270102055014";
import { tileUrl } from "./region.js?v=20270102055014";
import { staticUrl } from "./region.js?v=20270102055014";

const KT = 1.943844, NM = 1.852, rad = Math.PI / 180;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---- web mercator --------------------------------------------------------------------------------
const TS = 256;
const mx = (lon, z) => ((lon + 180) / 360) * TS * 2 ** z;
const my = (lat, z) => ((1 - Math.log(Math.tan(lat * rad) + 1 / Math.cos(lat * rad)) / Math.PI) / 2) * TS * 2 ** z;
const lonOf = (x, z) => (x / (TS * 2 ** z)) * 360 - 180;
const latOf = (y, z) => { const n = Math.PI - (2 * Math.PI * y) / (TS * 2 ** z); return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); };
const img = (src) => new Promise((res) => { const i = new Image(); if (LIVE) i.crossOrigin = "anonymous"; i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
const dm = (x, pos, neg, prec = 1) => { const a = Math.abs(x), d = Math.floor(a), m = (a - d) * 60; return `${d}°${m.toFixed(prec).padStart(prec ? 3 + prec : 2, "0")}′${x >= 0 ? pos : neg}`; };

// The chart: route points [{lat, lon, motor, hold}], legs [{a, b, crs (°T), mag, nm, kind, tacks}],
// marks [{lat, lon, label, sub}] (waypoints), title lines. → {url (PNG data URL), w, h}
// The zoom that fits a lat/lon box in the chart frame (W × H less the border margin).
export const M = 90;
export function fitZoom(b, W = 2000, H = 1400) {
  let z = 15;
  while (z > 7 && (mx(b.lo1, z) - mx(b.lo0, z) > W - 2 * M || my(b.la0, z) - my(b.la1, z) > H - 2 * M)) z--;
  return z;
}
// Large-scale panels along the route: consecutive stretches of the track that each fit the frame at
// zoom zp (13 ≈ harbor-chart detail, ~12 × 8 nm); they overlap by a point. → [{la0, la1, lo0, lo1, i0, i1}]
export function routePanels(pts, zp = 13, W = 2000, H = 1400, maxPanels = 8) {
  const box = (a, b) => { let la0 = 90, la1 = -90, lo0 = 180, lo1 = -180; for (let i = a; i <= b; i++) { const p = pts[i]; la0 = Math.min(la0, p.lat); la1 = Math.max(la1, p.lat); lo0 = Math.min(lo0, p.lon); lo1 = Math.max(lo1, p.lon); } return { la0: la0 - 0.012, la1: la1 + 0.012, lo0: lo0 - 0.018, lo1: lo1 + 0.018 }; };
  const fits = (b) => mx(b.lo1, zp) - mx(b.lo0, zp) <= W - 2 * M - 40 && my(b.la0, zp) - my(b.la1, zp) <= H - 2 * M - 40;
  const out = [];
  for (let i0 = 0; i0 < pts.length - 1 && out.length <= maxPanels;) {
    let j = i0 + 1;
    while (j + 1 < pts.length && fits(box(i0, j + 1))) j++;
    out.push({ ...box(i0, j), i0, i1: j });
    i0 = j;
  }
  return out.length > maxPanels ? null : out;
}

export async function planningChart({ pts, legs, marks, title, subtitle, magvar, W = 2000, H = 1400, onProgress, bounds = null, zoom = null, insets = [] }) {
  const lats = pts.map((p) => p.lat), lons = pts.map((p) => p.lon);
  let la0, la1, lo0, lo1;
  if (bounds) ({ la0, la1, lo0, lo1 } = bounds);
  else {
    la0 = Math.min(...lats); la1 = Math.max(...lats); lo0 = Math.min(...lons); lo1 = Math.max(...lons);
    const padLa = Math.max(0.03, (la1 - la0) * 0.12), padLo = Math.max(0.05, (lo1 - lo0) * 0.12);
    la0 -= padLa; la1 += padLa; lo0 -= padLo; lo1 += padLo;
  }
  const z = zoom ?? fitZoom({ la0, la1, lo0, lo1 }, W, H);
  // center the area in the frame
  const cx = (mx(lo0, z) + mx(lo1, z)) / 2, cy = (my(la0, z) + my(la1, z)) / 2;
  const X0 = cx - W / 2, Y0 = cy - H / 2, X = (lon) => mx(lon, z) - X0, Y = (lat) => my(lat, z) - Y0;
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const g = cv.getContext("2d");
  // paper
  g.fillStyle = "#f3ead3"; g.fillRect(0, 0, W, H);
  // NOAA chart tiles, toned like paper
  const tx0 = Math.floor((X0 + M) / TS), tx1 = Math.floor((X0 + W - M) / TS), ty0 = Math.floor((Y0 + M) / TS), ty1 = Math.floor((Y0 + H - M) / TS);
  const jobs = []; for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) jobs.push([tx, ty]);
  g.save(); g.beginPath(); g.rect(M, M, W - 2 * M, H - 2 * M); g.clip();
  g.filter = "sepia(0.45) saturate(0.75) contrast(0.95) brightness(1.02)";
  let done = 0;
  for (let i = 0; i < jobs.length; i += 8) {
    const tiles = await Promise.all(jobs.slice(i, i + 8).map(([tx, ty]) => img(tileUrl("noaa", z, tx, ty)).then((im) => [tx, ty, im])));
    for (const [tx, ty, im] of tiles) if (im) g.drawImage(im, tx * TS - X0, ty * TS - Y0);
    done += tiles.length; onProgress?.(`Drawing the chart: ${done}/${jobs.length} tiles…`);
  }
  g.filter = "none";
  // graticule: lines every `step` minutes, ticks every minute on the border
  const spanMin = (latOf(Y0 + M, z) - latOf(Y0 + H - M, z)) * 60;
  const step = [1, 2, 5, 10, 15, 30, 60].find((s) => spanMin / s <= 8) || 60;
  g.strokeStyle = "rgba(90, 60, 30, 0.35)"; g.lineWidth = 1;
  const latTop = latOf(Y0 + M, z), latBot = latOf(Y0 + H - M, z), lonL = lonOf(X0 + M, z), lonR = lonOf(X0 + W - M, z);
  for (let m = Math.ceil(latBot * 60 / step) * step; m <= latTop * 60; m += step) { const y = Y(m / 60); g.beginPath(); g.moveTo(M, y); g.lineTo(W - M, y); g.stroke(); }
  for (let m = Math.ceil(lonL * 60 / step) * step; m <= lonR * 60; m += step) { const x = X(m / 60); g.beginPath(); g.moveTo(x, M); g.lineTo(x, H - M); g.stroke(); }
  g.restore();
  // neat lines and the minute scale on the border (latitude scale = nautical miles)
  g.strokeStyle = "#3b2a17"; g.lineWidth = 3; g.strokeRect(M, M, W - 2 * M, H - 2 * M);
  g.lineWidth = 1; g.strokeRect(M - 14, M - 14, W - 2 * M + 28, H - 2 * M + 28);
  g.fillStyle = "#3b2a17"; g.font = "15px Georgia, serif";
  for (let m = Math.ceil(latBot * 60); m <= latTop * 60; m++) {
    const y = Y(m / 60), big = m % step === 0;
    for (const xx of [M - 14, W - M]) { g.fillRect(xx, y - 0.5, 14, 1); if (m % 2 === 0 || step === 1) g.fillRect(xx, y - (big ? 1 : 0.5), big ? 14 : 7, big ? 2 : 1); }
    if (big) { g.save(); g.translate(M - 22, y); g.rotate(-Math.PI / 2); g.textAlign = "center"; g.fillText(dm(m / 60, "N", "S", 0), 0, 0); g.restore(); }
  }
  for (let m = Math.ceil(lonL * 60); m <= lonR * 60; m++) {
    const x = X(m / 60), big = m % step === 0;
    for (const yy of [M - 14, H - M]) g.fillRect(x - 0.5, yy, 1, big ? 14 : 7);
    if (big) { g.textAlign = "center"; g.fillText(dm(m / 60, "E", "W", 0), x, H - M + 34); }
  }
  // the route: motoring dashed, sailing solid, in pencil-red
  const ink = "#9b2c1f";
  g.lineCap = "round"; g.lineJoin = "round";
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    g.strokeStyle = ink; g.globalAlpha = 0.45; g.lineWidth = 3; g.setLineDash(b.motor ? [10, 7] : []);
    g.beginPath(); g.moveTo(X(a.lon), Y(a.lat)); g.lineTo(X(b.lon), Y(b.lat)); g.stroke();
  }
  g.globalAlpha = 1; g.setLineDash([]);
  // the legs to steer, labeled along the line: "323°M · 11.7 nm"
  for (const [k, l] of legs.entries()) {
    const ax = X(l.a.lon), ay = Y(l.a.lat), bx = X(l.b.lon), by = Y(l.b.lat), len = Math.hypot(bx - ax, by - ay);
    g.strokeStyle = "#1f2a3a"; g.lineWidth = 2.2; g.setLineDash(l.kind === "beat" ? [3, 6] : []);
    g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke(); g.setLineDash([]);
    if (len < 60) continue;
    let ang = Math.atan2(by - ay, bx - ax); if (ang > Math.PI / 2 || ang < -Math.PI / 2) ang += Math.PI;
    const text = l.kind === "beat" ? `${k + 1} · ${l.down ? "downwind" : "beat"} ~${l.tacks} ${l.down ? "gybes" : "tacks"} · ${l.nm.toFixed(1)} nm` : l.kind === "hold" ? `${k + 1} · wait` : `${k + 1} · ${north.text(l.crs, magvar, "°")} · ${l.nm.toFixed(1)} nm`;
    g.save(); g.translate((ax + bx) / 2, (ay + by) / 2); g.rotate(ang);
    g.font = "bold 17px Georgia, serif"; const tw = g.measureText(text).width;
    if (tw < len - 20) { g.fillStyle = "rgba(243, 234, 211, 0.85)"; g.fillRect(-tw / 2 - 5, -26, tw + 10, 21); g.fillStyle = "#1f2a3a"; g.textAlign = "center"; g.fillText(text, 0, -10); }
    g.restore();
  }
  // the large-scale panels' areas (on the overview)
  for (const b of insets) {
    const x0 = X(b.lo0), x1 = X(b.lo1), y0 = Y(b.la1), y1 = Y(b.la0);
    g.strokeStyle = "#1f4e79"; g.lineWidth = 2.5; g.setLineDash([12, 6]); g.strokeRect(x0, y0, x1 - x0, y1 - y0); g.setLineDash([]);
    g.font = "bold 20px Georgia, serif"; const lab = b.label, w = g.measureText(lab).width;
    g.fillStyle = "#1f4e79"; g.fillRect(x0, y0, w + 14, 28); g.fillStyle = "#f3ead3"; g.textAlign = "left"; g.fillText(lab, x0 + 7, y0 + 20);
  }
  // waypoints
  for (const mk of marks) {
    const x = X(mk.lon), y = Y(mk.lat);
    g.fillStyle = "#f3ead3"; g.strokeStyle = "#1f2a3a"; g.lineWidth = 2;
    g.beginPath(); g.arc(x, y, mk.big ? 11 : 9, 0, 2 * Math.PI); g.fill(); g.stroke();
    g.beginPath(); g.arc(x, y, 2.5, 0, 2 * Math.PI); g.fillStyle = "#1f2a3a"; g.fill();
    g.font = "bold 18px Georgia, serif"; g.textAlign = "left";
    const lab = mk.label + (mk.sub ? `  ${mk.sub}` : "");
    const w = g.measureText(lab).width;
    g.fillStyle = "rgba(243, 234, 211, 0.85)"; g.fillRect(x + 13, y - 30, w + 8, 22);
    g.fillStyle = "#1f2a3a"; g.fillText(lab, x + 17, y - 13);
  }
  // compass rose (true outside, magnetic inside, turned by the variation)
  const rx = W - M - 150, ry = H - M - 150, R = 120;
  g.save(); g.translate(rx, ry); g.strokeStyle = "#5a3e1f"; g.fillStyle = "#5a3e1f"; g.globalAlpha = 0.85;
  g.lineWidth = 1.5; g.beginPath(); g.arc(0, 0, R, 0, 2 * Math.PI); g.stroke(); g.beginPath(); g.arc(0, 0, R * 0.72, 0, 2 * Math.PI); g.stroke();
  for (let d = 0; d < 360; d += 5) { const r0 = d % 30 === 0 ? R - 14 : d % 10 === 0 ? R - 9 : R - 5, a = d * rad; g.beginPath(); g.moveTo(Math.sin(a) * r0, -Math.cos(a) * r0); g.lineTo(Math.sin(a) * R, -Math.cos(a) * R); g.stroke(); }
  g.font = "13px Georgia, serif"; g.textAlign = "center";
  for (let d = 0; d < 360; d += 30) { const a = d * rad; g.fillText(String(d).padStart(3, "0"), Math.sin(a) * (R + 16), -Math.cos(a) * (R + 16) + 5); }
  g.rotate(magvar * rad);
  for (let d = 0; d < 360; d += 10) { const r0 = d % 30 === 0 ? R * 0.72 - 12 : R * 0.72 - 6, a = d * rad; g.beginPath(); g.moveTo(Math.sin(a) * r0, -Math.cos(a) * r0); g.lineTo(Math.sin(a) * R * 0.72, -Math.cos(a) * R * 0.72); g.stroke(); }
  g.beginPath(); g.moveTo(0, -R * 0.72 + 12); g.lineTo(-7, -R * 0.4); g.lineTo(7, -R * 0.4); g.closePath(); g.fill();
  g.font = "italic 12px Georgia, serif"; g.fillText("magnetic", 0, -R * 0.25);
  g.restore();
  g.save(); g.translate(rx, ry); g.fillStyle = "#5a3e1f"; g.beginPath(); g.moveTo(0, -R + 2); g.lineTo(-9, -R + 34); g.lineTo(9, -R + 34); g.closePath(); g.fill();
  g.font = "12px Georgia, serif"; g.textAlign = "center"; g.fillText(`VAR ${magvar.toFixed(1)}°E (2026)`, 0, R * 0.25); g.restore();
  // scale bar in nautical miles (from the latitude scale at the chart's middle)
  const midLat = (latTop + latBot) / 2, pxPerNm = Y(midLat - 1 / 120) - Y(midLat + 1 / 120);
  const nmBar = [1, 2, 5, 10, 20].find((n) => n * pxPerNm > 120) || 20;
  const sx = M + 30, sy = H - M - 40;
  g.fillStyle = "rgba(243, 234, 211, 0.9)"; g.fillRect(sx - 10, sy - 30, nmBar * pxPerNm + 60, 50);
  g.strokeStyle = "#3b2a17"; g.fillStyle = "#3b2a17"; g.lineWidth = 1.5;
  for (let i = 0; i < nmBar; i++) { if (i % 2 === 0) g.fillRect(sx + i * pxPerNm, sy - 6, pxPerNm, 6); }
  g.strokeRect(sx, sy - 6, nmBar * pxPerNm, 6);
  g.font = "14px Georgia, serif"; g.textAlign = "left"; g.fillText(`${nmBar} nautical mile${nmBar > 1 ? "s" : ""}`, sx, sy - 12);
  // title block
  g.font = "bold 26px Georgia, serif"; let tw = Math.max(g.measureText(title).width, 380);
  g.font = "15px Georgia, serif"; tw = Math.max(tw, g.measureText(subtitle).width); g.font = "italic 13px Georgia, serif"; tw = Math.max(tw, g.measureText("Planning only — not for navigation. NOAA chart data; route by Sail Router Explorer.").width);
  g.font = "bold 26px Georgia, serif";
  const bx = M + 24, by = M + 24, bw = tw + 40, bh = 96;
  g.fillStyle = "rgba(243, 234, 211, 0.93)"; g.fillRect(bx, by, bw, bh);
  g.strokeStyle = "#3b2a17"; g.lineWidth = 2; g.strokeRect(bx, by, bw, bh); g.lineWidth = 1; g.strokeRect(bx + 5, by + 5, bw - 10, bh - 10);
  g.fillStyle = "#3b2a17"; g.textAlign = "left"; g.fillText(title, bx + 20, by + 38);
  g.font = "15px Georgia, serif"; g.fillText(subtitle, bx + 20, by + 62);
  g.font = "italic 13px Georgia, serif"; g.fillText("Planning only — not for navigation. NOAA chart data; route by Sail Router Explorer.", bx + 20, by + 82);
  return { url: cv.toDataURL("image/jpeg", 0.88), w: W, h: H, z };
}

// Harbors within `nm` of the route, with when the route passes them (for a change of plan).
export function bailouts(pts, places, fmtT, nm = 3) {
  const out = [];
  for (const h of places) {
    let best = null;
    for (const p of pts) { const d = Math.hypot((p.lat - h.lat) * 60, (p.lon - h.lon) * 60 * Math.cos(h.lat * rad)); if (d < nm && (!best || d < best.d)) best = { d, p }; }
    if (best) out.push({ h, ...best });
  }
  out.sort((a, b) => a.p.t - b.p.t);
  return out.length ? `<table><tr><th>Harbor</th><th>Passing${fmtT.zone ? ` ${fmtT.zone()}` : ""}</th><th>Off the route</th></tr>${out.map((o) => `<tr><td>${esc(o.h.name)}</td><td>${fmtT(o.p.t)}</td><td>${o.d.toFixed(1)} nm</td></tr>`).join("")}</table>` : `<p class="hint">No harbor in the list within ${nm} nm of the route.</p>`;
}

// The whole report page.
export function reportPage({ title, subtitle, charts, sections, generated, file = "report" }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(file)}</title>
<style>
@page { size: letter; margin: 12mm; }
@page chart { size: letter landscape; margin: 8mm; }
body { font: 12px/1.45 Georgia, "Times New Roman", serif; color: #1b2430; background: #e9e4d8; margin: 0; }
.sheet { background: #fff; max-width: 1050px; margin: 16px auto; padding: 24px 30px; box-shadow: 0 2px 8px rgb(0 0 0 / .15); }
.chart { page: chart; padding: 10px; background: #f3ead3; }
.chart img { width: 100%; display: block; }
:root { --c1: #257de0; --c2: #f47230; --c3: #00b894; --c4: #f2a600; --c5: #ee7fac; --late: #dc3c3d; }
.mcchart { width: 100%; height: auto; } .mcchart .hit { fill: transparent; } .keys span { margin-right: 14px; } .keys i { display: inline-block; width: 14px; height: 3px; margin-right: 5px; vertical-align: middle; } i.dot { display: inline-block; width: 8px; height: 8px; margin-right: 5px; }
h1 { font-size: 22px; margin: 0 0 2px; } h2 { font-size: 16px; border-bottom: 1px solid #c9bfa8; padding-bottom: 3px; margin: 22px 0 8px; } h4 { font-size: 13px; margin: 14px 0 6px; }
.sub { color: #5d6877; margin-bottom: 10px; }
table { border-collapse: collapse; width: 100%; font: 11px/1.35 -apple-system, "Segoe UI", sans-serif; }
th, td { text-align: left; padding: 3px 6px; border-bottom: 1px solid #e3ddcf; vertical-align: top; }
th { color: #5d6877; font-weight: 600; }
.caution { border-left: 3px solid #b7791f; padding: 2px 0 2px 10px; margin: 0 0 10px; } .hint { color: #5d6877; } .bad { color: #b83227; } .warn { color: #b7791f; } .good { color: #2e7d4f; }
.kpis { display: flex; flex-wrap: wrap; gap: 8px; margin: 6px 0 10px; } .kpi { border: 1px solid #e3ddcf; border-radius: 6px; padding: 4px 8px; } .kpi .v { font-size: 15px; font-weight: 700; } .kpi .l { font-size: 10px; color: #5d6877; }
.notes { margin: 4px 0; padding-left: 18px; } i.dot { display: inline-block; width: 8px; height: 8px; border-radius: 2px; margin-right: 4px; }
.bar { position: sticky; top: 0; background: #1b2430; color: #fff; padding: 8px 16px; display: flex; gap: 12px; align-items: center; font: 13px -apple-system, sans-serif; z-index: 5; }
.bar button { font: inherit; padding: 4px 12px; border-radius: 5px; border: 0; cursor: pointer; }
.break { break-before: page; }
tr { break-inside: avoid; }
@media (max-width: 800px) { .sheet { padding: 14px; margin: 8px 0; overflow-x: auto; } .bar { flex-wrap: wrap; } }
@media print { .sheet { overflow: visible !important; } body { background: #fff; } .bar { display: none; } .sheet { box-shadow: none; margin: 0; max-width: none; padding: 0; } }
</style></head><body>
<div class="bar"><b>${esc(title)}</b><span style="flex:1"></span><button onclick="print()" title="In the print window, choose Save as PDF">Save as PDF / print</button><button onclick="const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['<!doctype html>'+document.documentElement.outerHTML],{type:'text/html'}));a.download='${esc(file)}.html';a.click()">Download HTML</button></div>
${charts.map((c) => `<div class="sheet chart"><img src="${c.url}" alt="${esc(c.alt || "Planning chart")}"></div>`).join("\n")}
${sections.map((s, i) => `<div class="sheet ${i ? "" : "break"}"><h2>${s.h}</h2>${i ? "" : `<p class="caution">For planning, not navigation. Forecasts, currents and charts can be wrong or out of date. Check the official ones before you go; the boat is the skipper's responsibility.</p>`}${s.html}</div>`).join("\n")}
<div class="sheet"><p class="hint">${esc(subtitle)} · Report made ${esc(generated)} by Sail Router Explorer. For planning only, not for navigation: check the official forecasts, the tide and current tables and the chart before you go.</p></div>
</body></html>`;
}
