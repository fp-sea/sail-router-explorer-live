// The current as moving flow: particles drifting with it over the chart, colored by speed, each with a short
// fading trail. (After Salish Sea Flow Explorer web/layers/curflow.js: the same pace — 1 m/s, ~2 kt, crosses 8% of
// the view a second — and more particles where it runs faster.) The field is the one the routing uses, sampled by
// a worker for the view and time (worker.js sampleField): {nx, ny, lat0, lat1, lon0, lon1, cur: [u, v] per cell, NaN off the water}.

import { curColour } from "./overlay.js?v=20270102055014";

const KT = 1.943844;

// The current (m/s) at grid position (fi, fj) in cells: bilinear over the wet cells; null off the water.
export function flowAt(d, fi, fj) {
  const i = Math.floor(fi), j = Math.floor(fj);
  if (i < 0 || j < 0 || i >= d.nx - 1 || j >= d.ny - 1) return null;
  const a = fi - i, b = fj - j; let u = 0, v = 0, w = 0;
  for (const [di, dj, q] of [[0, 0, (1 - a) * (1 - b)], [1, 0, a * (1 - b)], [0, 1, (1 - a) * b], [1, 1, a * b]]) {
    const k = 2 * ((j + dj) * d.nx + i + di);
    if (q > 0 && Number.isFinite(d.cur[k])) { u += d.cur[k] * q; v += d.cur[k + 1] * q; w += q; }
  }
  return w > 0.4 ? [u / w, v / w] : null;
}

export const FlowOverlay = L.Layer.extend({
  onAdd(map) {
    this._map = map;
    if (!map.getPane("fields")) { map.createPane("fields"); map.getPane("fields").style.zIndex = 380; map.getPane("fields").style.pointerEvents = "none"; }
    this._c = L.DomUtil.create("canvas", "field-canvas", map.getPane("fields"));
    map.on("zoomstart", this._hide, this); map.on("moveend resize", this._place, this);      // (a drag carries the canvas along; a zoom ends with a moveend)
    addEventListener("sre-wake", this._wake = () => this._place());
    this._place();
  },
  onRemove(map) { removeEventListener("sre-wake", this._wake); map.off("zoomstart", this._hide, this); map.off("moveend resize", this._place, this); cancelAnimationFrame(this._raf); this._raf = 0; this._c.remove(); },
  // New data for the view it's already over: the particles go on from where they are, those that had no water under them are set down afresh
  setData(d) {
    const was = this.data; this.data = d; if (!this._map) return;
    if (!was || !this._p || !this._raf) return this._place();
    this._fit(); if (["lat0", "lat1", "lon0", "lon1"].some((k) => was[k] !== d[k])) { for (const p of this._p) if (!p.on) this._spawn(p, true); this._run(); }
  },
  // where the field's corners are in the canvas's pixels
  _fit() {
    const map = this._map, d = this.data, sz = map.getSize(), a = map.latLngToContainerPoint([d.lat0, d.lon0]), b = map.latLngToContainerPoint([d.lat1, d.lon1]);
    this._m = { x0: a.x, y0: a.y, sx: d.nx / (b.x - a.x), sy: d.ny / (b.y - a.y), w: sz.x, h: sz.y };
  },
  // a second of drift at once, so the trails are there from the first picture
  _run() { for (let k = 0; k < 25; k++) this._step(0.04, Math.exp(-0.04 / 0.55)); },
  clear() { this.data = null; if (this._map) this._place(); },
  _hide() { cancelAnimationFrame(this._raf); this._raf = 0; this._c.style.opacity = 0; },
  // The canvas over the view; the field's corners in its pixels (web mercator is close enough to linear in
  // latitude over one view).
  _place() {
    const map = this._map, c = this._c, sz = map.getSize(), dpr = Math.min(2, devicePixelRatio || 1);
    cancelAnimationFrame(this._raf); this._raf = 0;
    c.width = sz.x * dpr; c.height = sz.y * dpr; c.style.width = `${sz.x}px`; c.style.height = `${sz.y}px`; c.style.opacity = 1;
    L.DomUtil.setPosition(c, map.containerPointToLayerPoint([0, 0]));
    const g = this._g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const d = this.data;
    if (!d) return;
    this._fit(); this._p = Array.from({ length: Math.min(900, Math.round((sz.x * sz.y) / 900)) }, () => this._spawn({}, true));
    // (reduced motion: the trails are drawn once and stay still)
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { for (let k = 0; k < 40; k++) this._step(0.04, 1); return; }
    this._run(); this._last = 0; this._raf = requestAnimationFrame((t) => this._frame(t));
  },
  _at(x, y) { const m = this._m; return flowAt(this.data, (x - m.x0) * m.sx - 0.5, (y - m.y0) * m.sy - 0.5); },
  _spawn(p, any = false) {
    const m = this._m;
    p.on = false;
    for (let k = 0; k < 12; k++) {
      const x = Math.random() * m.w, y = Math.random() * m.h, c = this._at(x, y), s = c ? Math.hypot(c[0], c[1]) : 0;
      if (s > 0.04 && (k > 8 || Math.random() < Math.max(0.15, s / 0.6))) { Object.assign(p, { x, y, on: true }); break; }
    }
    p.life = 3 + Math.random() * 5; p.age = any ? Math.random() * p.life : 0;
    return p;
  },
  _frame(t) {
    const dt = this._last ? Math.min(0.06, (t - this._last) / 1000) : 0.016; this._last = t;
    this._step(dt, Math.exp(-dt / 0.55));
    this._raf = globalThis.sreResting ? 0 : requestAnimationFrame((q) => this._frame(q));      // (covered by the app's Underway screen: still, to spare the battery)
  },
  _step(dt, keep) {
    const g = this._g, m = this._m, K = 0.08 * Math.max(m.w, m.h) * dt;
    if (keep < 1) { g.globalCompositeOperation = "destination-in"; g.fillStyle = `rgba(0,0,0,${keep})`; g.fillRect(0, 0, m.w, m.h); g.globalCompositeOperation = "source-over"; }
    const by = new Map();                                          // strokes grouped by colour: one path each
    for (const p of this._p) {
      p.age += dt;
      const c = p.on ? this._at(p.x, p.y) : null;
      if (!c || p.age > p.life || p.x < 0 || p.y < 0 || p.x > m.w || p.y > m.h) { this._spawn(p); continue; }
      const x = p.x + c[0] * K, y = p.y - c[1] * K, col = curColour(Math.hypot(c[0], c[1]) * KT);
      if (!by.has(col)) by.set(col, []);
      by.get(col).push(p.x, p.y, x, y); p.x = x; p.y = y;
    }
    g.lineWidth = 2; g.lineCap = "round";
    for (const [col, s] of by) { g.strokeStyle = col; g.beginPath(); for (let i = 0; i < s.length; i += 4) { g.moveTo(s[i], s[i + 1]); g.lineTo(s[i + 2], s[i + 3]); } g.stroke(); }
  },
});
