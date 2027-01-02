// No-go zones on the chart: placing, listing and changing them, and shading the water a plan keeps out of. (What the solver does with them: avoid.js.)
import { readPosition } from "./coords.js?v=20270102055014";
import { readZones, rectangle, shutGrid, closedAreas } from "./avoid.js?v=20270102055014";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), RED = "#b42318";
const HOW = { circle: ["Tap the point to avoid", "Click the point to avoid"], box: ["Tap one corner, then the opposite one", "Click one corner, then the opposite one"], shape: ["Tap round the area, corner by corner", "Click round the area, corner by corner"] };

// Does the outline of these corners cross itself? (Part of the inside would then count as outside.)
export function crossed(P) {
  const side = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])), n = P.length;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; const a = P[i], b = P[i + 1], c = P[j], d = P[(j + 1) % n]; if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true; }
  return false;
}
export class NoGo {
  // map, el: where the list goes, hint: the bar over the chart, key: the storage key, touch(): is it a phone, show(what): "map" or "plan", changed(): the plan is out of date
  constructor({ map, el, hint, key, touch, show, changed, region, box }) {
    Object.assign(this, { map, el, hint, key, touch, show, changed, region, box, drawing: null, chosen: null });
    let kept = null; try { kept = JSON.parse(localStorage.getItem(key)); } catch { /* none, or not readable */ }
    this.zones = readZones(kept); this.g = L.layerGroup().addTo(map); this.h = L.layerGroup().addTo(map);
    map.on("click", (e) => { if (this.drawing) this.tap(e.latlng); else if (this.chosen) { this.chosen = null; this.draw(); } });
    map.on("moveend zoomend", () => { if (this.known) this.names(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && this.drawing && !document.querySelector("dialog[open]")) { e.preventDefault(); this.stop(); } });
    this.draw(); this.list();
  }
  keep(msg) { try { localStorage.setItem(this.key, JSON.stringify(this.zones)); } catch { msg = "This browser can't keep it: it's gone when the page closes."; } this.draw(); this.list(msg); this.changed(); }
  add(list) { let n = 0; for (const z of readZones(list)) { const same = (q) => JSON.stringify([q.kind, q.lat, q.lon, q.nm, q.pts]) === JSON.stringify([z.kind, z.lat, z.lon, z.nm, z.pts]); const old = this.zones.find(same); if (old) { old.on = z.on; continue; } if (this.zones.length >= 100) break; this.zones.push({ ...z, id: this.id() }); n++; } this.keep(); return n; }
  id() { return `z${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`; }
  // ---- placing one
  start(how) {
    this.drawing = { how, pts: [] }; this.chosen = null; this.map.doubleClickZoom.disable(); this.show("map"); this.map.getContainer().style.cursor = "crosshair"; this.bar(); this.draw();
  }
  bar() {
    const d = this.drawing; this.hint.hidden = !d; if (!d) return; const n = d.pts.length;
    this.hint.innerHTML = `<span>${HOW[d.how][this.touch() ? 0 : 1]}${d.how === "shape" && n ? ` (${n})` : ""}</span> ${d.how === "shape" && n >= 3 ? `<button data-z="done" class="primary">Finish</button>` : ""}${n ? `<button data-z="back">Undo</button>` : ""}<button data-z="stop">Cancel</button>`;
    for (const b of this.hint.querySelectorAll("button")) { L.DomEvent.disableClickPropagation(b); b.onclick = () => (b.dataset.z === "done" ? this.finish() : b.dataset.z === "stop" ? this.stop() : (d.pts.pop(), this.bar(), this.draw())); }
  }
  tap(ll) { const d = this.drawing; d.pts.push([+ll.lat.toFixed(5), +ll.lng.toFixed(5)]); if (d.how === "circle" || (d.how === "box" && d.pts.length === 2)) return this.finish(); this.bar(); this.draw(); }
  stop() { this.drawing = null; this.map.getContainer().style.cursor = ""; this.map.doubleClickZoom.enable(); this.hint.hidden = true; this.hint.textContent = ""; this.draw(); this.show("plan"); }
  finish() {
    const d = this.drawing, n = this.zones.length + 1; let z;
    if (d.how === "circle") z = { kind: "circle", lat: d.pts[0][0], lon: d.pts[0][1], nm: 0.25, name: `Point ${n}` };
    else { if (d.how === "shape" && crossed(d.pts)) { this.hint.querySelector("span").textContent = "Its edges cross: undo the last corner"; return; } const p = d.how === "box" ? rectangle({ lat: d.pts[0][0], lng: d.pts[0][1] }, { lat: d.pts[1][0], lng: d.pts[1][1] }) : d.pts; if (d.how === "box" && (p[0][0] === p[2][0] || p[0][1] === p[2][1])) return this.stop(); z = { kind: "area", pts: p, name: `Area ${n}` }; }
    z = { ...z, id: this.id(), on: true }; this.zones.push(z); this.chosen = z.id; this.stop(); this.keep("Placed. Drag its round handles on the chart to change it.");
  }
  // ---- on the chart
  draw() {
    this.g.clearLayers(); this.h.clearLayers(); const still = !!this.drawing;
    for (const z of this.zones) {
      const o = { color: RED, weight: z.id === this.chosen ? 3 : 2, opacity: z.on ? 0.95 : 0.4, dashArray: z.on ? null : "4 5", fillColor: RED, fillOpacity: z.on ? 0.16 : 0.03, interactive: !still };
      const s = (z.kind === "circle" ? L.circle([z.lat, z.lon], { ...o, radius: z.nm * 1852 }) : L.polygon(z.pts, o)).addTo(this.g);
      this.label(s.getBounds().getCenter(), `No-go: ${esc(z.name)}${z.on ? "" : " (off)"}`, RED).addTo(this.g);
      s.on("click", (e) => { L.DomEvent.stop(e); this.chosen = z.id; this.draw(); this.list(); });
      if (z.id === this.chosen && !still) this.handles(z, s);
    }
    const d = this.drawing; if (!d) return;
    for (const p of d.pts) L.circleMarker(p, { radius: 5, color: RED, weight: 2, fillColor: "#fff", fillOpacity: 1, interactive: false }).addTo(this.h);
    if (d.pts.length > 1) L.polygon(d.pts, { color: RED, weight: 2, dashArray: "5 5", fillOpacity: 0.1, interactive: false }).addTo(this.h);
  }
  // A name that stays on the chart, under the waypoints and out of the way of a tap
  label(at, html, color) { return L.marker(at, { icon: L.divIcon({ className: "", html: `<span class="nogo-name" style="color:${color}">${html}</span>`, iconSize: [0, 0] }), interactive: false, keyboard: false, zIndexOffset: -1000 }); }
  // Charted areas' names, on those with room for one at this zoom
  names() {
    this.tags ??= L.layerGroup().addTo(this.map); this.tags.clearLayers(); if (!this.known) return; const view = this.map.getBounds();
    this.known.eachLayer((p) => { const b = p.getBounds(); if (!view.intersects(b)) return; const a = this.map.latLngToLayerPoint(b.getNorthWest()), c = this.map.latLngToLayerPoint(b.getSouthEast()); if (c.x - a.x > 110 && c.y - a.y > 30) this.label(b.getCenter(), esc(p.options.name), p.options.color).addTo(this.tags); });
  }
  handles(z, s) {
    const icon = L.divIcon({ className: "", html: `<span class="grip"></span>`, iconSize: [30, 30], iconAnchor: [15, 15] }), at = (p) => L.marker(p, { icon, draggable: true, keyboard: false }).addTo(this.h), five = (v) => +v.toFixed(5);
    if (z.kind === "circle") {
      const k = 60 * Math.cos((z.lat * Math.PI) / 180), edge = () => [z.lat, z.lon + z.nm / k], c = at([z.lat, z.lon]), r = at(edge());
      c.on("drag", () => { const q = c.getLatLng(); z.lat = five(q.lat); z.lon = five(q.lng); s.setLatLng(q); r.setLatLng(edge()); }).on("dragend", () => this.keep());
      r.on("drag", () => { const q = r.getLatLng(); z.nm = Math.min(20, Math.max(0.02, +Math.hypot((q.lat - z.lat) * 60, (q.lng - z.lon) * k).toFixed(2))); s.setRadius(z.nm * 1852); }).on("dragend", () => this.keep());
    } else z.pts.forEach((p, i) => { const m = at(p); m.on("drag", () => { const q = m.getLatLng(); z.pts[i] = [five(q.lat), five(q.lng)]; s.setLatLngs(z.pts); }).on("dragend", () => this.keep()); });
  }
  // ---- in the panel
  // One typed in: a position and a range, for the keyboard, or from a notice
  typed(text, nm) {
    const p = readPosition(text, this.map.getCenter()), r = +String(nm).replace(",", "."), b = this.box?.();
    if (!p || !(r > 0)) return "Type a position, such as 48 06.25 N 122 45.10 W, and a range in miles.";
    if (this.zones.length >= 100) return "There are 100 zones already: delete one first.";
    if (b && !(p.lat >= b.latMin && p.lat <= b.latMax && p.lon >= b.lonMin && p.lon <= b.lonMax)) return "That position is outside this region: check the degrees.";
    const z = { kind: "circle", lat: +p.lat.toFixed(5), lon: +p.lon.toFixed(5), nm: Math.min(20, Math.max(0.02, r)), name: `Point ${this.zones.length + 1}`, id: this.id(), on: true };
    this.zones.push(z); this.chosen = z.id; this.keep("Added."); this.map.setView([z.lat, z.lon], Math.max(11, this.map.getZoom())); return "";
  }
  list(msg = "") {
    const f = document.activeElement, was = this.el.contains(f) && f.closest(".nogo"), at = was && [+was.dataset.i, [...was.querySelectorAll("input,button")].indexOf(f)];      // (the keyboard stays where it was)
    this.el.innerHTML = this.zones.map((z, i) => `<div class="nogo" data-i="${i}"><input type="checkbox" ${z.on ? "checked" : ""} aria-label="Keep out of ${esc(z.name)}"><input type="text" value="${esc(z.name)}" maxlength="40" aria-label="Name">${z.kind === "circle" ? `<label class="r"><input type="number" value="${z.nm}" min="0.02" max="20" step="0.05" aria-label="Range in miles"> nm</label>` : `<span class="r hint">${z.pts.length} corners</span>`}<button class="icon" data-see title="Show on the chart" aria-label="Show ${esc(z.name)} on the chart">⌖</button><button class="icon" data-del title="Delete" aria-label="Delete ${esc(z.name)}">✕</button></div>`).join("") + (msg ? `<p class="hint">${esc(msg)}</p>` : "");
    for (const row of this.el.querySelectorAll(".nogo")) {
      const z = this.zones[+row.dataset.i], [on, name, nm] = row.querySelectorAll("input");
      on.onchange = () => { z.on = on.checked; this.keep(); }; name.onchange = () => { z.name = readZones([{ ...z, name: name.value }])[0].name; this.keep(); };
      if (nm) nm.onchange = () => { const v = +nm.value; if (v > 0) z.nm = Math.min(20, Math.max(0.02, v)); this.keep(); };
      row.querySelector("[data-see]").onclick = () => { this.chosen = z.id; this.draw(); this.show("map"); const b = z.kind === "circle" ? L.latLng(z.lat, z.lon).toBounds(z.nm * 3704) : L.latLngBounds(z.pts); this.map.fitBounds(b.pad(0.8), { maxZoom: 14 }); };
      row.querySelector("[data-del]").onclick = () => { if (confirm(`Delete the no-go zone “${z.name}”?`)) { this.zones = this.zones.filter((q) => q !== z); this.keep(); } };
    }
    if (at) { const row = this.el.querySelectorAll(".nogo")[Math.min(at[0], this.zones.length - 1)]; (row?.querySelectorAll("input,button")[at[1]] || this.el).focus?.(); }
  }
  // The land, depths and areas, loaded once
  async charts() { try { return (this.R ||= await (this.loading ||= import("./env.js?v=20270102055014").then((m) => m.loadRegion(this.region)))); } catch (e) { this.loading = null; throw e; } }
  // ---- the water shut by the depth limit and the zones, shaded
  async shade(on, minDm, closed = false) {
    const turn = (this.turn = (this.turn || 0) + 1); this.known?.remove(); this.known = null; this.names(); if (!on) { this.over?.remove(); this.over = null; return ""; }
    try { await this.charts(); } catch { return "The depths couldn't be loaded."; }
    if (turn !== this.turn) return "";
    const { land, haz, proj } = this.R, { nx, ny, x0, y0, dxy } = land, S = shutGrid(land, haz, minDm, [...this.zones, ...(closed ? closedAreas(this.R) : [])], proj), a = proj.toLatLon(x0 - dxy / 2, y0 - dxy / 2), b = proj.toLatLon(x0 + (nx - 0.5) * dxy, y0 + (ny - 0.5) * dxy);
    // (the chart stretches north: each row of the picture looked up at its own latitude)
    const merc = (la) => Math.log(Math.tan(Math.PI / 4 + (la * Math.PI) / 360)), m0 = merc(a.lat), m1 = merc(b.lat), c = document.createElement("canvas"); c.width = nx; c.height = ny; const g = c.getContext("2d"), im = g.createImageData(nx, ny);
    for (let r = 0; r < ny; r++) { const la = (Math.atan(Math.exp(m1 - ((m1 - m0) * (r + 0.5)) / ny)) * 360) / Math.PI - 90, j = Math.min(ny - 1, Math.max(0, Math.round((proj.toXY(la, a.lon).y - y0) / dxy))); for (let i = 0; i < nx; i++) { const k = j * nx + i, q = 4 * (r * nx + i); if (S[k] && land.mask[k] !== 1) { im.data[q] = 180; im.data[q + 1] = 35; im.data[q + 2] = 24; im.data[q + 3] = 95; } } }
    g.putImageData(im, 0, 0); const old = this.over; this.over = L.imageOverlay(c.toDataURL(), [[a.lat, a.lon], [b.lat, b.lon]], { interactive: false, className: "shut" }).addTo(this.map); old?.remove();
    // the charted areas by name: closed ones outlined firmly, those with a rule to know about faintly
    if (this.R.areas) this.known = L.layerGroup(this.R.areas.list.filter((z) => closed || z.level !== "closed").map((z) => { const shut = z.level === "closed"; return L.polygon(z.pts, { name: z.name, color: shut ? RED : "#6d28d9", weight: shut ? 1.5 : 1, dashArray: shut ? null : "6 4", fillOpacity: shut ? 0 : 0.03 }).bindTooltip(`<b>${esc(z.name)}</b><br>${esc(z.why)}<br>${esc(z.rule)}`, { sticky: true }); })).addTo(this.map);
    this.names();
    return haz ? "" : "The charted depths couldn't be loaded: only your zones are shaded.";
  }
}
