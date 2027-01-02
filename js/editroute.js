// The planned route changed by hand: its waypoints dragged, added or taken out on the chart. Each change is sailed through the same forecast at once (the page lends sail()),
// and its legs are looked at for land, shallows and closed areas. The start and the finish stay where they are.
import { checkLegs } from "./manual.js?v=20270102055014";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), NM = 1.852, five = (q) => ({ lat: +q.lat.toFixed(5), lon: +(q.lon ?? q.lng).toFixed(5) });

// One change to a line, as a new line: { move: i, to }, { add: i, to } (a point put in before i), { remove: i }. The ends can't be moved or removed. A planned wait stays with its waypoint
export function changed(line, { move, add, remove, to }) {
  const L = line.map((p) => ({ ...p })), n = L.length, inner = (i) => Number.isInteger(i) && i > 0 && i < n - 1;
  if (inner(move)) Object.assign(L[move], five(to)); else if (Number.isInteger(add) && add > 0 && add < n) L.splice(add, 0, five(to)); else if (inner(remove)) L.splice(remove, 1);
  return L;
}
export const sameLine = (a, b) => a.length === b.length && a.every((p, i) => Math.abs(p.lat - b[i].lat) < 1e-5 && Math.abs(p.lon - b[i].lon) < 1e-5);
// The same two ends (to about 0.3 nm): an edit of one plan can be laid over another
export const sameEnds = (a, b) => [[a[0], b[0]], [a.at(-1), b.at(-1)]].every(([p, q]) => Math.abs(p.lat - q.lat) < 0.005 && Math.abs(p.lon - q.lon) < 0.008);

// Which legs of a line are the plan's own, untouched. → per leg true or false
export const kept = (line, base) => line.slice(1).map((b, i) => base.some((q, k) => k && sameLine([line[i], b], [base[k - 1], q])));

// What's wrong with each leg, as checkLegs has it, and where one comes nearer land than you asked. → per leg { bad, note }
export function legFaults(R, line, limits) {
  const C = checkLegs(R, line, limits), want = (limits.clearNm || 0) * NM, { land, proj } = R; if (!want || !land.dist) return C;
  const P = line.map((p) => proj.toXY(p.lat, p.lon)), ends = [P[0], P.at(-1)];
  return C.map((c, n) => {
    const a = P[n], b = P[n + 1], km = Math.hypot(b.x - a.x, b.y - a.y), m = Math.max(1, Math.ceil(km / 0.1)); let least = Infinity;
    for (let k = 0; k <= m; k++) {
      const x = a.x + ((b.x - a.x) * k) / m, y = a.y + ((b.y - a.y) * k) / m; if (ends.some((e) => Math.hypot(e.x - x, e.y - y) < want + 1.5)) continue;      // (the way in and out of a harbor)
      const i = Math.round((x - land.x0) / land.dxy), j = Math.round((y - land.y0) / land.dxy); if (i >= 0 && j >= 0 && i < land.nx && j < land.ny) least = Math.min(least, land.dist[j * land.nx + i]);
    }
    return least < want - 0.05 && !c.bad.some((t) => t.includes("land")) ? { ...c, note: [...c.note, `${least / NM < 0.05 ? "under 0.1" : (least / NM).toFixed(1)} nm off land (you asked for ${limits.clearNm})`] } : c;
  });
}

export class RouteEdit {
  // map, bar (the panel over the chart), and what the page lends: sail(line) → a route or { ok: false, reason }, charts() → loadRegion's, limits(), letter(i), figures(route, base) → markup, use(line, route, faults), closed(used)
  constructor(o) {
    Object.assign(this, o); this.g = L.layerGroup(); this.on = false; this.map.on("zoomend", () => this.on && this.draw());
    document.addEventListener("keydown", (e) => { const k = e.key.toLowerCase(); if (!this.on || !(e.ctrlKey || e.metaKey) || e.altKey || (k !== "z" && k !== "y") || document.querySelector("dialog[open]") || e.target.closest?.("input, textarea, select")) return; e.preventDefault(); k === "y" || e.shiftKey ? this.redo() : this.undo(); });
  }
  // The layout changes, and what's on the chart stays where it was on the screen, at the same zoom
  hold(change) {
    const m = this.map, box = () => m.getContainer().getBoundingClientRect(), a = box(), c = m.getCenter(), z = m.getZoom(); change(); m.invalidateSize({ animate: false, pan: false }); const b = box(); if (!a.width || !b.width) return;
    const by = L.point(b.left + b.width / 2 - (a.left + a.width / 2), b.top + b.height / 2 - (a.top + a.height / 2)); m.setView(m.unproject(m.project(c, z).add(by), z), z, { animate: false });
  }
  inView(line) { const P = line.map((p) => this.map.latLngToContainerPoint([p.lat, p.lon])), B = L.bounds([0, 0], this.map.getSize()); return P.some((p, i) => i && L.LineUtil.clipSegment(P[i - 1], p, B)); }
  // line: the one to change; base: the planned one it's compared with; last: an earlier edit that could be used again, or null; whole: show all of it, rather than keep to what's in view
  start({ line, base, last = null, whole = false }) {
    const fit = whole || !this.inView(line);
    this.on = true; this.line = line.map((p) => ({ ...p })); this.base = base; this.last = last; this.past = []; this.next = []; this.faults = []; this.route = null; this.why = "";
    this.hold(() => { document.body.classList.add("mode-edit"); this.bar.hidden = false; }); this.g.addTo(this.map); if (fit) this.map.fitBounds(L.latLngBounds(line.map((p) => [p.lat, p.lon])), { animate: false, paddingTopLeft: [30, 64], paddingBottomRight: [30, 190] }); this.again();
  }
  close(used = false) { if (!this.on) return; this.on = false; this.turn = (this.turn || 0) + 1; this.g.clearLayers(); this.g.remove(); this.hold(() => { this.bar.hidden = true; document.body.classList.remove("mode-edit"); }); this.closed(used); }
  set(line) { if (sameLine(line, this.line)) return this.draw(); this.past.push(this.line); this.next = []; this.line = line; this.again(); }
  undo() { if (this.past.length) { this.next.push(this.line); this.line = this.past.pop(); this.again(); } }
  redo() { if (this.next.length) { this.past.push(this.line); this.line = this.next.pop(); this.again(); } }
  async again() {
    const turn = (this.turn = (this.turn || 0) + 1), line = this.line; this.route = null; this.why = ""; this.faults = []; this.draw(); this.tell();
    this.charts().then((R) => { if (turn !== this.turn) return; this.faults = legFaults(R, line, this.limits()); this.checked = true; this.draw(); this.tell(); }, () => { if (turn === this.turn) { this.checked = false; this.tell(); } });
    let r; try { r = await this.sail(line); } catch (e) { r = { ok: false, reason: e.message === "stopped" ? "it was stopped: change something to try again" : e.message }; }
    if (turn !== this.turn) return; if (r?.ok) this.route = r; else this.why = r?.reason || "it can't be sailed"; this.tell();
  }
  draw() {
    const g = this.g, P = this.line, at = (p) => [p.lat, p.lon], stop = (e) => L.DomEvent.stopPropagation(e), icon = (html, size) => L.divIcon({ className: "", html, iconSize: [size, size], iconAnchor: [size / 2, size / 2] }), px = (p) => this.map.latLngToLayerPoint(at(p)); g.clearLayers();
    if (!sameLine(P, this.base)) L.polyline(this.base.map(at), { color: "#1b2430", weight: 2, opacity: 0.55, dashArray: "2 6", interactive: false }).addTo(g);
    L.polyline(P.map(at), { color: "#fff", weight: 7, opacity: 0.85, interactive: false }).addTo(g); const lines = [];
    for (let i = 1; i < P.length; i++) {
      const f = this.faults[i - 1], bad = f?.bad.length, seg = [at(P[i - 1]), at(P[i])]; lines[i] = L.polyline(seg, { color: bad ? "#b3261e" : "#a3157f", weight: 3.5, dashArray: bad ? "8 6" : null, interactive: false }).addTo(g);
      L.polyline(seg, { color: "#000", opacity: 0, weight: 24 }).on("click", (e) => { stop(e); this.set(changed(this.line, { add: i, to: e.latlng })); }).addTo(g);
      if (px(P[i - 1]).distanceTo(px(P[i])) < 56) continue;           // (no room for a handle at this zoom: the line itself can still be pressed)
      const m = L.marker([(P[i - 1].lat + P[i].lat) / 2, (P[i - 1].lon + P[i].lon) / 2], { icon: icon('<span class="mr-mid">+</span>', 34), draggable: true, keyboard: false, title: "Drag to add a waypoint" }).addTo(g), add = () => this.set(changed(this.line, { add: i, to: m.getLatLng() }));
      m.on("click", (e) => { stop(e); add(); }).on("drag", () => lines[i].setLatLngs([seg[0], m.getLatLng(), seg[1]])).on("dragend", add);
    }
    // where on a red leg the trouble is: a ring on it, a red stretch through an area, with its name when there's room
    this.faults.forEach((f) => { if (!f.bad.length) return; for (const q of f.at || []) {
      if (q.end && px(q).distanceTo(this.map.latLngToLayerPoint(q.end)) > 8) L.polyline([at(q), q.end], { color: "#b3261e", weight: 12, opacity: 0.4, interactive: false }).addTo(g);
      L.circleMarker(at(q), { radius: 11, color: "#b3261e", weight: 3, fillColor: "#fff", fillOpacity: 0.25, interactive: false }).bindTooltip(esc(q.say), { permanent: true, direction: "right", className: "spot", offset: [12, 0] }).addTo(g);
    } });
    P.forEach((p, i) => {
      const end = i === 0 || i === P.length - 1; if (end) { L.circleMarker(at(p), { radius: 7, color: "#fff", weight: 2, fillColor: i ? "#b83227" : "#2e7d4f", fillOpacity: 1, interactive: false }).addTo(g); return; }
      const m = L.marker(at(p), { icon: icon(`<span class="wp-mark">${this.letter(i - 1)}</span>`, 0), draggable: true, title: `Waypoint ${this.letter(i - 1)}: drag to move it`, alt: `Waypoint ${this.letter(i - 1)}`, zIndexOffset: 500 }).addTo(g), box = document.createElement("div");
      box.className = "mr-pop"; box.innerHTML = `<b>Waypoint ${this.letter(i - 1)}</b><div><button>Remove</button></div>`; box.querySelector("button").onclick = () => { this.map.closePopup(); this.set(changed(this.line, { remove: i })); };
      m.bindPopup(box, { closeButton: false, offset: [0, -8] }).on("drag", () => { const q = m.getLatLng(); lines[i].setLatLngs([at(P[i - 1]), q]); lines[i + 1].setLatLngs([q, at(P[i + 1])]); }).on("dragend", () => this.set(changed(this.line, { move: i, to: m.getLatLng() })));
    });
  }
  tell() {
    const same = sameLine(this.line, this.base), F = this.faults, K = kept(this.line, this.base), words = (k, old) => F.map((f, i) => K[i] === old && f[k].length && `Leg ${i + 1} ${f[k].join("; ")}`).filter(Boolean), bad = words("bad", false), note = words("note", false), was = words("bad", true), legs = (a) => a.map((t) => esc(t).replace(/^Leg (\d+)/, '<a href="#map" class="goto" data-leg="$1">$&</a>')).join(". "), dis = (x) => (x ? " disabled" : "");
    const head = this.why ? `<span class="bad">This line can't be sailed: ${esc(this.why)}.</span>` : !this.route ? "Working out the times…" : same ? "Drag a waypoint, or a <b>+</b> to add one. Tap a waypoint to remove it." : this.figures(this.route);
    this.bar.innerHTML = `<div class="eb-say" aria-live="polite">${head}${bad.length ? `<div class="bad">${legs(bad.slice(0, 3))}${bad.length > 3 ? `, and ${bad.length - 3} more leg${bad.length === 4 ? "" : "s"}` : ""}.</div>` : note.length ? `<div class="hint">${legs(note.slice(0, 2))}.</div>` : was.length ? `<div class="hint">Already in the plan: ${legs(was.slice(0, 2))}.</div>` : ""}${this.checked === false ? '<div class="warn">The charts couldn\'t be read, so land and depths aren\'t checked.</div>' : ""}</div>
      <div class="eb-do"><button data-e="undo"${dis(!this.past.length)}>Undo</button><button data-e="redo"${dis(!this.next.length)}>Redo</button>${same && this.last && !sameLine(this.last, this.base) ? '<button data-e="last">My last edit</button>' : `<button data-e="reset"${dis(same)}>Reset</button>`}<button data-e="cancel">Cancel</button><button class="primary" data-e="use"${dis(!this.route)}>Use it</button></div>`;
    const D = { undo: () => this.undo(), redo: () => this.redo(), reset: () => this.set(this.base.map((p) => ({ ...p }))), last: () => this.set(this.last.map((p) => ({ ...p }))), cancel: () => this.close(), use: () => this.use(this.line, this.route, { bad, note, checked: this.checked }) };
    for (const b of this.bar.querySelectorAll("[data-e]")) b.onclick = D[b.dataset.e];
    for (const a of this.bar.querySelectorAll("[data-leg]")) a.onclick = (e) => { e.preventDefault(); const n = +a.dataset.leg, Q = this.faults[n - 1]?.bad.length ? this.faults[n - 1].at : null; if (Q?.length) return void this.map.fitBounds(L.latLngBounds(Q.flatMap((q) => [[q.lat, q.lon], ...(q.end ? [q.end] : [])])), { paddingTopLeft: [60, 90], paddingBottomRight: [60, this.bar.offsetHeight + 60], maxZoom: 15 }); if (this.line[n]) this.map.fitBounds(L.latLngBounds([this.line[n - 1], this.line[n]].map((p) => [p.lat, p.lon])), { paddingTopLeft: [40, 70], paddingBottomRight: [40, this.bar.offsetHeight + 40], maxZoom: 15 }); };
  }
}
