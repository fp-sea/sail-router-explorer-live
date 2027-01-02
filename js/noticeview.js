// The Coast Guard's notices on the chart: a symbol for each, its line or area for those along the route, and its words in a card.
import { middle } from "./notices.js?v=20270102055014";
const ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 9v6h3l7 4V5L7 9H4Zm13 0c1.500 1.500 1.500 4.500 0 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>', COL = "#7a3e9d";
// The Coast Pilot's places are drawn the same way, with their own look (icon, cls, label), and only those in view (far: from which zoom) as there are hundreds.
// L, map: Leaflet's; near(): the plan's (notices.along); body(n, q): a card's words; stop: what else has a card open
export class NoticeView {
  constructor(o) { Object.assign(this, { icon: ICON, cls: "", label: "Coast Guard notice", far: 11, list: [], S: [] }, o); this.group = this.L.layerGroup(); this.on = false; this.S = []; o.map.on(this.inView ? "moveend" : "zoomend", () => this.on && this.sift()); }
  set(list) { this.list = list || []; this.draw(); }
  show(on) { this.on = on; if (!on) this.close(); on ? this.group.addTo(this.map) : this.group.remove(); }
  draw() {
    const kept = this.at?.n.id; this.group.clearLayers(); const near = new Map((this.near() || []).map((q) => [q.n.id, q]));
    this.S = this.list.map((n) => {
      const q = near.get(n.id), at = q && n.parts[0][0] !== "p" ? [q.lat, q.lon] : middle(n), s = { n, q, at };
      s.m = this.L.marker(at, { icon: this.L.divIcon({ className: "nt-at", iconSize: [34, 34], html: `<span class="nt ${this.cls}${q ? " mine" : ""}${q?.warn ? " warn" : ""}">${this.icon}</span>` }), keyboard: true, title: "", alt: this.title(n), zIndexOffset: q ? 450 : -100, riseOnHover: true });
      s.m.on("click", (e) => { this.L.DomEvent.stop(e); this.open(s); }); s.m.on("keypress", (e) => { if (e.originalEvent.key === "Enter") this.open(s, true); }); this.hover(s.m, () => s);
      s.shape = this.L.layerGroup(n.parts.filter(([t, c]) => t !== "p" && c.length > 1).map(([t, c]) => (t === "a" ? this.L.polygon : this.L.polyline)(c, { color: COL, weight: 1.5, dashArray: "5 4", fillOpacity: 0.05, interactive: false }))); return s;
    });
    this.sift(); if (kept) { const s = this.S.find((x) => x.n.id === kept); s && this.card ? this.fill(s) : this.close(); }
  }
  title(n) { return `${this.label}: ${n.name}${n.where ? `, ${n.where}` : ""}`; }
  // (gap: symbols nearer each other than this many pixels are thinned out, the route's own never)
  sift() { const P = []; const clear = (s) => { if (!this.gap) return true; const p = this.map.latLngToLayerPoint(s.at); if (!s.q && P.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < this.gap)) return false; P.push(p); return true; }, S = this.gap ? [...this.S].sort((a, b) => !!b.q - !!a.q) : this.S; const z = this.map.getZoom(), V = this.inView && this.map.getBounds().pad(0.2); for (const s of S) { const on = s.q ? clear(s) : (z >= this.far && (!V || V.contains(s.at)) && clear(s)) || s === this.at, sh = s === this.at || (s.q && z >= 10); if (on !== this.group.hasLayer(s.m)) { on ? this.group.addLayer(s.m) : this.group.removeLayer(s.m); if (on) s.m.getElement()?.setAttribute("aria-label", this.title(s.n)); } if (!!sh !== this.group.hasLayer(s.shape)) sh ? this.group.addLayer(s.shape) : this.group.removeLayer(s.shape); } }
  // With a mouse, resting on a symbol shows its card, and it goes when the mouse does; a click keeps it. (never in place of one that's kept)
  hover(m, of) {
    m.on("mouseover", () => { if (!matchMedia("(hover: hover) and (pointer: fine)").matches || document.querySelector(".br-card.kept")) return; clearTimeout(this.wait); this.wait = setTimeout(() => this.open(of(), false, false), 150); });
    m.on("mouseout", () => this.away());
  }
  away() { clearTimeout(this.wait); this.wait = setTimeout(() => { if (this.card && !this.card.classList.contains("kept") && !this.card.matches(":hover")) this.close(); }, 250); }
  close() { clearTimeout(this.wait); this.card?.remove(); this.card = null; const s = this.at; this.at = null; if (s) { this.sift(); this.shut?.(s); } return s; }
  open(s, focus = false, keep = true) {
    if (this.at === s && this.card) { if (keep) this.card.classList.add("kept"); return; } this.close(); this.stop?.(); this.at = s; const c = (this.card = document.createElement("div")), box = this.map.getContainer(), x = this.map.latLngToContainerPoint(s.at).x;
    c.onmouseenter = () => clearTimeout(this.wait); c.onmouseleave = () => this.away(); c.onpointerdown = () => c.classList.add("kept"); c.className = `br-card nt-card${keep ? " kept" : ""} ${x > this.map.getSize().x / 2 ? "left" : "right"}`; c.setAttribute("role", "dialog"); c.setAttribute("aria-label", this.title(s.n)); this.L.DomEvent.disableClickPropagation(c); this.L.DomEvent.disableScrollPropagation(c);
    c.onkeydown = (e) => { if (e.key === "Escape") { e.stopPropagation(); this.close()?.m.getElement()?.focus(); } };
    (matchMedia("(max-width: 800px), (max-height: 480px) and (pointer: coarse)").matches || document.body.classList.contains("fullmap") ? document.body : box).append(c); this.fill(s); this.sift(); if (focus) c.querySelector("button")?.focus();
  }
  fill(s) { this.at = s; this.card.innerHTML = `<div class="br-h"><b>${this.esc(s.n.name)}</b><button type="button" class="icon" data-shut aria-label="Close">✕</button></div>${this.body(s.n, s.q)}`; this.card.querySelector("[data-shut]").onclick = () => this.close(); this.filled?.(this.card, s); }
  // from the Summary: the map goes there, with its card
  look(id) { const s = this.S.find((x) => x.n.id === id); if (!s) return; if (!this.on) this.show(true); const B = this.L.latLngBounds([s.at, ...(s.n.parts.flatMap(([, c]) => c))]); s.q && s.n.parts[0][0] !== "p" ? this.map.setView(s.at, Math.max(12, Math.min(13, this.map.getZoom())), { animate: false }) : this.map.fitBounds(B, { maxZoom: 14, padding: [40, 40], animate: false }); this.close(); this.open(s); }
}
