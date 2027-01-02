// Bridges and overhead wires on the chart: a symbol for each, and its clearance hour by hour with the tide of the station it goes by.
// The clearances, stations and tide are bridges.js's; here they're grouped, drawn and shown.
import { levelAt, highNear, fetchHilo, floorFt } from "./bridges.js?v=20270102055014";
const FT = 3.28084, KM = 111.12, H = 3600e3;
const apart = (a, b) => Math.hypot((a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180), a.lat - b.lat) * KM;

// One place for all the spans and wires within `km` of each other; those with nothing charted about them are left out.
// → [{lat, lon, name, tide, spans: [{kind, clr (m, shut if it opens; null: not charted), opens, open, float}]}], the lowest span first
export function sites(list, km = 0.3) {
  const out = [];
  for (const o of list) {
    if (o.clr == null && !o.opens && !o.float) continue; const m = { lat: (o.box[0] + o.box[2]) / 2, lon: (o.box[1] + o.box[3]) / 2 };
    let g = out.find((q) => apart(q, m) < km); if (!g) out.push(g = { ...m, n: 0, name: "", tide: null, spans: [] });
    g.lat = (g.lat * g.n + m.lat) / (g.n + 1); g.lon = (g.lon * g.n + m.lon) / (g.n + 1); g.n++; g.name ||= o.name || ""; g.tide ||= o.tide || null;
    const s = { kind: o.kind, clr: o.clr ?? null, opens: !!o.opens, open: o.open ?? null, float: !!o.float }; if (!g.spans.some((x) => x.kind === s.kind && x.clr === s.clr && x.opens === s.opens && x.float === s.float)) g.spans.push(s);
  }
  for (const g of out) g.spans.sort((a, b) => (a.clr ?? 1e9) - (b.clr ?? 1e9)); return out;
}
// A footbridge or a creek's road bridge: under 3 m at best, and it doesn't open. No symbol, unless the plan goes under it
export const low = (s) => s.spans.every((x) => !x.opens && !x.float && x.clr != null && x.clr < 3);
// The clearance (m) every `min` minutes: charted, plus how far the tide is under mean high water, less how far it's over
export function series(clr, mhw, hilo, t0, t1, min = 10) { const out = []; for (let t = t0; t <= t1; t += min * 60e3) { const v = levelAt(hilo, t); if (v != null) out.push({ t, m: clr + mhw - v }); } return out; }
// The spells with at least `need` m of it: [[from, to]]
export function spells(S, need) { const out = []; let a = null; for (const p of S) { if (p.m >= need) { a ??= p.t; if (!out.length || out.at(-1)[1] != null) out.push([p.t, null]); } else if (out.length && out.at(-1)[1] == null) out.at(-1)[1] = p.t; } if (out.length && out.at(-1)[1] == null) out.at(-1)[1] = S.at(-1).t; return out; }

// The hours shown: 12 before and 24 after the time asked about; about now, 6 before and 30 after. Now is taken in too when it's within two days of them
export function span(t, now) { if (Math.abs(t - now) < 60e3) return [now - 6 * H, now + 30 * H]; let a = t - 12 * H, b = t + 24 * H; if (now < a && t - now < 48 * H) a = now - 2 * H; if (now > b && now - t < 48 * H) b = now + 2 * H; return [a, b]; }
const W = 300, HT = 150, L = 34, R = 8, T = 12, B = 22;
export function graph(S, { mast = 0, pass = null, now = null, fmt }) {
  const t0 = S[0].t, t1 = S.at(-1).t, v = S.map((p) => p.m * FT), m = mast * FT; let lo = Math.min(...v), hi = Math.max(...v); if (mast && m > lo - 25 && m < hi + 25) { lo = Math.min(lo, m); hi = Math.max(hi, m); }
  const step = hi - lo > 30 ? 10 : hi - lo > 12 ? 5 : 2; lo = Math.floor((lo - 1) / step) * step; hi = Math.ceil((hi + 1) / step) * step;
  const x = (t) => L + ((t - t0) / (t1 - t0)) * (W - L - R), y = (f) => T + ((hi - f) / (hi - lo)) * (HT - T - B), d = S.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)} ${y(p.m * FT).toFixed(1)}`).join(""), g = [];
  for (let f = lo; f <= hi + 1e-6; f += step) g.push(`<line x1="${L}" x2="${W - R}" y1="${y(f)}" y2="${y(f)}" class="bg-grid"/><text x="${L - 5}" y="${y(f) + 4}" text-anchor="end">${f}</text>`);
  for (let t = Math.ceil(t0 / (6 * H)) * 6 * H; t <= t1; t += 6 * H) if (x(t) > L + 12 && x(t) < W - 16) g.push(`<line x1="${x(t)}" x2="${x(t)}" y1="${HT - B}" y2="${HT - B + 4}" class="bg-tick"/><text x="${x(t)}" y="${HT - 6}" text-anchor="middle">${fmt(t)}</text>`);
  const mastOn = mast && m >= lo && m <= hi, at = pass != null && pass >= t0 && pass <= t1 ? S.reduce((a, p) => (Math.abs(p.t - pass) < Math.abs(a.t - pass) ? p : a)) : null;
  return { x, y, t0, t1, L, R, html: `<svg viewBox="0 0 ${W} ${HT}" role="img" aria-label="Clearance in feet, ${fmt(t0)} to ${fmt(t1)}: from ${floorFt(Math.min(...S.map((p) => p.m)))} to ${floorFt(Math.max(...S.map((p) => p.m)))} ft">${g.join("")}
    ${now != null && now > t0 && now < t1 ? `<line x1="${x(now)}" x2="${x(now)}" y1="${T}" y2="${HT - B}" class="bg-now"/><text x="${x(now) + (x(now) > W - R - 28 ? -4 : 4)}" y="${T + 7}" text-anchor="${x(now) > W - R - 28 ? "end" : "start"}" class="bg-nowt">now</text>` : ""}${mastOn ? `<rect x="${L}" y="${y(m)}" width="${W - L - R}" height="${HT - B - y(m)}" class="bg-low"/><line x1="${L}" x2="${W - R}" y1="${y(m)}" y2="${y(m)}" class="bg-mast"/><text x="${W - R - 2}" y="${y(m) + (y(m) > HT - B - 14 ? -4 : 12)}" text-anchor="end">your mast</text>` : ""}
    <path d="${d}" class="bg-line"/>${at ? `<circle cx="${x(at.t)}" cy="${y(at.m * FT)}" r="5" class="bg-pass"/>` : ""}<g class="bg-cross" visibility="hidden"><line y1="${T}" y2="${HT - B}"/><circle r="4"/></g></svg>` };
}

const ICON = { bridge: '<path d="M2 15h20M2 15v4M22 15v4M7 15v5M17 15v5M2 13C6 13 7 6 7 4c1 6 9 6 10 0 0 2 1 9 5 9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>', wire: '<path d="M4 20V5M20 20V5M1.500 7h5M17.500 7h5M4 7c4 7 12 7 16 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' };
// map: Leaflet's; esc, fmtT, fmtH (hour only): the page's; mast(): m; when(): ms, the time to show when no plan goes under it; passing(): the plan's crossings [{c, u, level}]; place(p): where it is, in words
export class BridgeView {
  constructor(o) { Object.assign(this, o); this.group = this.L.layerGroup(); this.tides = new Map(); this.on = false; o.map.on("zoomend", () => this.sift()); }
  set(B) { this.B = B; this.S = B ? sites(B.list) : []; this.draw(); }
  show(on) { this.on = on; if (!on) this.close(); on ? this.group.addTo(this.map) : this.group.remove(); }
  // the plan's crossing at a site, if it goes under there
  under(s) { return (this.passing() || []).filter(({ c }) => apart(c, s) < 0.45).sort((a, b) => (a.c.clr ?? 1e9) - (b.c.clr ?? 1e9))[0] || null; }
  title(s) { return s.name || `${s.spans.every((q) => q.kind === "wire") ? "Overhead wires" : "Bridge"} ${this.place(s)}`; }
  draw() {
    const kept = this.pinned && this.at; this.group.clearLayers(); if (!this.S) return;
    for (const s of this.S) {
      const q = this.under(s); if (!q && low(s)) { s.m = null; continue; } const wire = s.spans.every((x) => x.kind === "wire"), state = q ? q.u.state : "", mark = { bad: "bad", wall: "bad", tight: "warn", opens: "warn", unknown: "warn", ok: "ok" }[state] || "";
      s.m = this.L.marker([s.lat, s.lon], { icon: this.L.divIcon({ className: "br-at", iconSize: [36, 36], html: `<span class="br ${mark}${q ? " mine" : ""}"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">${ICON[wire ? "wire" : "bridge"]}</svg></span>` }), alt: `${this.title(s)}: clearance`, title: "", keyboard: true, zIndexOffset: q ? 500 : 0, riseOnHover: true });
      s.mine = !!q; s.open = () => this.open(s, true);
      s.m.on("click", (e) => { this.L.DomEvent.stop(e); this.open(s, true); }); s.m.on("keypress", (e) => { if (e.originalEvent.key === "Enter") this.open(s, true, true); });
      if (matchMedia("(hover: hover)").matches) { s.m.on("mouseover", () => { if (!this.pinned && !document.querySelector(".br-card.kept")) { clearTimeout(this.wait); this.wait = setTimeout(() => this.open(s, false), 120); } }); s.m.on("mouseout", () => this.leave()); }
    }
    if (kept) { this.at = this.S.includes(kept) ? kept : null; if (this.at && this.card) this.fill(kept); }
    this.sift();
  }
  // The card: on a phone a sheet over the instruments, its map being too short for both; otherwise in a corner of the map, on the side away from the bridge, so neither the map nor the pointer has to move. Under the pointer it goes again; tapped, it stays
  leave() { clearTimeout(this.wait); if (!this.pinned) this.wait = setTimeout(() => this.close(), 300); }
  close() { clearTimeout(this.wait); this.card?.remove(); this.card = null; this.pinned = false; const s = this.at; this.at = null; return s; }
  open(s, pin, focus = false) {
    clearTimeout(this.wait); if (this.at === s && this.card) { this.pinned ||= pin; if (pin) this.card.classList.add("kept"); return; }
    this.close(); this.stop?.(); this.at = s; this.pinned = pin; const box = this.map.getContainer(), c = (this.card = document.createElement("div")), x = this.map.latLngToContainerPoint([s.lat, s.lon]).x; c.className = `br-card${pin ? " kept" : ""} ${x > this.map.getSize().x / 2 ? "left" : "right"}`; c.setAttribute("role", "dialog"); c.setAttribute("aria-label", this.title(s));
    this.L.DomEvent.disableClickPropagation(c); this.L.DomEvent.disableScrollPropagation(c); c.onmouseenter = () => clearTimeout(this.wait); c.onmouseleave = () => this.leave(); c.onpointerdown = () => { this.pinned = true; c.classList.add("kept"); }; c.onkeydown = (e) => { if (e.key === "Escape") { e.stopPropagation(); this.close()?.m.getElement()?.focus(); } };
    (matchMedia("(max-width: 800px), (max-height: 480px) and (pointer: coarse)").matches || document.body.classList.contains("fullmap") ? document.body : box).append(c); this.fill(s); if (focus) c.querySelector("button")?.focus();
  }
  sift() { for (const s of this.S || []) { if (!s.m) continue; const on = s.mine || this.map.getZoom() >= 11; if (on !== this.group.hasLayer(s.m)) on ? (this.group.addLayer(s.m), s.m.getElement()?.setAttribute("aria-label", `${this.title(s)}: clearance`)) : this.group.removeLayer(s.m); } }
  // the site nearest a place: opened from the Summary
  look(p) { const s = (this.S || []).filter((q) => q.m).map((q) => ({ q, d: apart(q, p) })).sort((a, b) => a.d - b.d)[0]; if (!s || s.d > 1) return false; this.map.setView([s.q.lat, s.q.lon], Math.max(14, this.map.getZoom()), { animate: false }); if (!this.on) this.show(true); this.sift(); this.close(); s.q.open(); return true; }
  tide(id, t0, t1) { const k = `${id} ${Math.floor(t0 / 864e5)} ${Math.floor(t1 / 864e5)}`; if (!this.tides.has(k)) this.tides.set(k, this.get(id, t0, t1).catch((e) => { this.tides.delete(k); throw e; })); return this.tides.get(k); }
  get(id, t0, t1) { return fetchHilo(id, t0, t1); }
  async fill(s, pick = null) {
    const card = this.card, mine = (this.asked = (this.asked || 0) + 1); if (pick != null) s.pick = pick; else pick = s.pick ?? null;
    const { esc, fmtT } = this, q = this.under(s), mast = this.mast(), st = this.B.stations[s.tide] || null, C = s.spans.filter((x) => x.clr != null), i = pick ?? Math.max(0, C.findIndex((x) => q && x.clr === q.c.clr)), c = C[i], ft = (m) => `${floorFt(m)} ft`;
    const kinds = (x) => (x.kind === "wire" ? "wires" : x.opens ? "span that opens" : "span"), head = `<div class="br-h"><b>${esc(this.title(s))}</b><button type="button" class="icon" data-shut aria-label="Close">✕</button></div>`, extra = [s.spans.some((x) => x.float) && "Part of it floats on the water: nothing passes there.", s.spans.some((x) => x.opens) && `It opens${s.spans.find((x) => x.open)?.open ? `, to ${ft(s.spans.find((x) => x.open).open)}` : ""}: look up its hours and how to call it in the Coast Pilot. The figures are for it shut.`].filter(Boolean);
    const put = (body, more = "") => { if (this.card !== card || !card || this.asked !== mine) return false; const held = card.contains(document.activeElement) ? document.activeElement.dataset : null, was = card.querySelector("details")?.open; card.innerHTML = `${head}${body}${extra.map((t) => `<p>${t}</p>`).join("")}${more ? `<details${was ? " open" : ""}><summary>How it's worked out</summary><p>${more}</p></details>` : ""}`; card.querySelector("[data-shut]").onclick = () => this.close(); for (const b of card.querySelectorAll("[data-span]")) b.onclick = () => this.fill(s, +b.dataset.span); if (held) (held.span != null && card.querySelector(`[data-span="${held.span}"]`) || card.querySelector("[data-shut]")).focus(); return true; };
    if (!c) return put("<p>No clearance is in NOAA's data for it.</p>");
    const chips = C.length > 1 ? `<div class="br-spans">${C.map((x, k) => `<button type="button" data-span="${k}" aria-pressed="${k === i}">${ft(x.clr)} ${kinds(x)}</button>`).join("")}</div>` : "", charted = `<p>Charted ${ft(c.clr)}${st ? " above mean high water" : ""}.</p>`, over = (m) => (!mast ? "" : m - mast < 0 ? ` <span class="bad">${Math.ceil((mast - m) * FT)} ft too low for your ${Math.round(mast * FT)} ft mast</span>` : ` ${floorFt(m - mast)} ft over your ${Math.round(mast * FT)} ft mast`);
    if (!st) return put(`${chips}<p class="br-n"><b>${ft(c.clr)}</b>${over(c.clr)}</p><p>No tide here: it stays the same, but for the level of the lake or river.</p>`);
    put(`${chips}${charted}<p>Getting the tide…</p>`); const now = Date.now(), t = q ? q.c.t : this.when() ?? now, [a, b] = span(t, now), live = !q && Math.abs(t - now) < 60e3; let hilo; try { hilo = await this.tide(s.tide, a, b); } catch { return put(`${chips}${charted}<p>NOAA's tide couldn't be had. At the year's highest tides there's less room: about ${ft(c.clr - (st.mhw > 1.5 ? 0.85 : 0.45))}.</p>`); }
    const S = series(c.clr, st.mhw, hilo, a, b); if (S.length < 6) return put(`${chips}${charted}<p>NOAA gives no tide for these days.</p>`);
    const least = highNear(hilo, t), m = c.clr + st.mhw - (least ?? st.mhw), lo = S.reduce((p, x) => (x.m < p.m ? x : p)), hi = S.reduce((p, x) => (x.m > p.m ? x : p)), G = graph(S, { mast, pass: q ? t : null, now, fmt: this.fmtH });
    const fits = mast && lo.m < mast + 0.9 ? spells(S, mast + 0.9) : null, short = (x) => fmtT(x);
    put(`${chips}<p class="br-n">${q ? `When you pass, ${short(t)}` : live ? "Now" : `At ${short(t)}`}: <b>${ft(m)}</b>${over(m)}</p>${!live && now > a && now < b ? `<p>Now: ${ft(S.reduce((p, x) => (Math.abs(x.t - now) < Math.abs(p.t - now) ? x : p)).m)}.</p>` : ""}<div class="br-g">${G.html}<p class="br-at-t" aria-live="off">&nbsp;</p></div>
      <p>Least ${ft(lo.m)}, ${short(lo.t)}. Most ${ft(hi.m)}, ${short(hi.t)}.${fits ? ` ${fits.length ? `3 ft or more over the mast: ${fits.slice(0, 4).map(([x, y]) => `${short(x)} to ${short(y)}`).join("; ")}.` : "Never 3 ft over the mast in these hours."}` : ""}</p>`, `Charted ${ft(c.clr)} above mean high water. Tide: NOAA's prediction for ${esc(st.name)}; the figure for passing is the least within half an hour. Wind, rain and low pressure can raise the water a foot or two.`);
    if (this.card !== card || this.asked !== mine) return; const g = card.querySelector("svg"), X = g.querySelector(".bg-cross"), say = card.querySelector(".br-at-t"), move = (e) => { const r = g.getBoundingClientRect(), u = Math.max(0, Math.min(1, (((e.clientX - r.left) / r.width) * W - L) / (W - L - R))), p = S[Math.round(u * (S.length - 1))]; X.setAttribute("visibility", "visible"); X.querySelector("line").setAttribute("x1", G.x(p.t)); X.querySelector("line").setAttribute("x2", G.x(p.t)); X.querySelector("circle").setAttribute("cx", G.x(p.t)); X.querySelector("circle").setAttribute("cy", G.y(p.m * FT)); say.innerHTML = `${short(p.t)}: <b>${ft(p.m)}</b>${over(p.m)}`; };
    g.addEventListener("pointermove", move); g.addEventListener("pointerdown", (e) => { e.stopPropagation(); move(e); }); g.addEventListener("pointerleave", () => { X.setAttribute("visibility", "hidden"); say.innerHTML = "&nbsp;"; });
  }
}
