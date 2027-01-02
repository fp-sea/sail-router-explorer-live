// Wind and current across the chart at one time (the timeline's), drawn on a canvas over the map:
// wind as barbs (from where it blows; pennant 50 kt, full barb 10, half barb 5; colored by speed),
// current as arrows (toward where it flows; length and color by speed; water only).
// Data: {nx, ny, lat0, lat1, lon0, lon1, wind: Float32Array [u, v, g]×cells, cur: Float32Array [u, v]×cells}
// from the routing worker (worker.js sampleField), requested by app.js for the map's view.

const KT = 1.943844;
// Wind runs gray to red to plum and the current teal to violet, so the two are told apart by color as well as by mark.
export const windColour = (kt) => (kt < 10 ? "#5f6670" : kt < 15 ? "#97651a" : kt < 20 ? "#c4551a" : kt < 25 ? "#cc2f2f" : kt < 34 ? "#a01555" : "#5a1040");
// A small barb for the key
export function barbIcon(kt) {
  const n = Math.round(kt / 5), L = []; let y = 3; for (let k = 0; k < Math.floor(n / 2); k++, y += 4) L.push(`M5 ${y} L13 ${y - 2}`); if (n % 2) L.push(`M5 ${y + (n === 1 ? 4 : 0)} L9.5 ${y - 1 + (n === 1 ? 4 : 0)}`);
  return `<svg width="15" height="20" viewBox="0 0 15 20"><path d="M5 19 L5 3 ${L.join(" ")}" fill="none" stroke="${windColour(kt)}" stroke-width="1.7"/></svg>`;
}
export const curColour = (kn) => (kn < 0.5 ? "#7fb6b6" : kn < 1 ? "#2aa198" : kn < 2 ? "#0a7f86" : kn < 3 ? "#1f5fa8" : "#6a2ca0");

export const FieldOverlay = L.Layer.extend({
  initialize(kind) { this.kind = kind; this.data = null; },
  onAdd(map) {
    this._map = map;
    if (!map.getPane("fields")) { map.createPane("fields"); map.getPane("fields").style.zIndex = 380; map.getPane("fields").style.pointerEvents = "none"; }
    this._c = L.DomUtil.create("canvas", "field-canvas", map.getPane("fields"));
    map.on("moveend zoomend resize", this._draw, this);
    this._draw();
  },
  onRemove(map) { map.off("moveend zoomend resize", this._draw, this); this._c.remove(); },
  setData(d) { this.data = d; if (this._map) this._draw(); },
  _draw() {
    const map = this._map, c = this._c, sz = map.getSize(), dpr = devicePixelRatio || 1;
    c.width = sz.x * dpr; c.height = sz.y * dpr; c.style.width = `${sz.x}px`; c.style.height = `${sz.y}px`;
    L.DomUtil.setPosition(c, map.containerPointToLayerPoint([0, 0]));
    const g = c.getContext("2d"); g.scale(dpr, dpr); g.clearRect(0, 0, sz.x, sz.y);
    const d = this.data;
    if (!d) return;
    const both = this.other && map.hasLayer(this.other);
    for (let j = 0; j < d.ny; j++) for (let i = 0; i < d.nx; i++) {
      if (both && (i + j) % 2 !== (this.kind === "wind" ? 0 : 1)) continue;          // both on: alternate cells
      const k = j * d.nx + i, lat = d.lat0 + ((d.lat1 - d.lat0) * (j + 0.5)) / d.ny, lon = d.lon0 + ((d.lon1 - d.lon0) * (i + 0.5)) / d.nx;
      const p = map.latLngToContainerPoint([lat, lon]);
      if (this.kind === "wind") { const u = d.wind[3 * k], v = d.wind[3 * k + 1]; if (Number.isFinite(u)) barb(g, p.x, p.y, u, v); }
      else { const u = d.cur[2 * k], v = d.cur[2 * k + 1]; if (Number.isFinite(u)) arrow(g, p.x, p.y, u, v); }
    }
  },
});

// A wind barb at (x, y): the staff points to where the wind comes from.
function barb(g, x, y, u, v) {
  const kt = Math.hypot(u, v) * KT, col = windColour(kt);
  g.shadowColor = "#fff"; g.shadowBlur = 3; g.globalAlpha = kt < 10 ? 0.6 : 0.9;                        // (light winds stay in the background; a light edge, to read over the chart and the moving current)
  g.strokeStyle = col; g.fillStyle = col; g.lineWidth = kt < 10 ? 1.4 : 1.8;
  if (kt < 2.5) { g.beginPath(); g.arc(x, y, 3.5, 0, 2 * Math.PI); g.stroke(); g.globalAlpha = 1; return; }
  const from = Math.atan2(-u, -v), L = 24;                       // radians clockwise from north
  g.save(); g.translate(x, y); g.rotate(from);
  g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -L); g.stroke();
  let n = Math.round(kt / 5) * 5, pos = -L;
  const tip = (dy) => [8, dy + 4];                                // barbs on the right of the staff, slanted
  while (n >= 50) { g.beginPath(); g.moveTo(0, pos); g.lineTo(9, pos + 3); g.lineTo(0, pos + 6); g.closePath(); g.fill(); pos += 7; n -= 50; }
  while (n >= 10) { const [tx, ty] = tip(pos); g.beginPath(); g.moveTo(0, pos); g.lineTo(tx, pos - 4); g.stroke(); pos += 4; n -= 10; void ty; }
  if (n >= 5) { if (pos === -L) pos += 4; g.beginPath(); g.moveTo(0, pos); g.lineTo(4.5, pos - 2); g.stroke(); }
  g.beginPath(); g.arc(0, 0, 1.6, 0, 2 * Math.PI); g.fill();
  g.restore(); g.globalAlpha = 1;
}

// A current arrow at (x, y), toward where it flows; longer and darker when stronger.
function arrow(g, x, y, u, v) {
  const kn = Math.hypot(u, v) * KT;
  if (kn < 0.15) { g.fillStyle = "#7fb6b6"; g.fillRect(x - 1, y - 1, 2, 2); return; }
  const to = Math.atan2(u, v), L = Math.min(34, 7 + kn * 9), col = curColour(kn);
  g.save(); g.translate(x, y); g.rotate(to);
  g.strokeStyle = col; g.fillStyle = col; g.lineWidth = kn > 2 ? 2.6 : 2;
  g.beginPath(); g.moveTo(0, L / 2); g.lineTo(0, -L / 2 + 4); g.stroke();
  g.beginPath(); g.moveTo(0, -L / 2 - 2); g.lineTo(-4.5, -L / 2 + 6); g.lineTo(4.5, -L / 2 + 6); g.closePath(); g.fill();
  g.restore();
  if (kn >= 1.5) { g.font = "600 10px -apple-system, sans-serif"; g.fillStyle = col; g.fillText(kn.toFixed(1), x + 6, y + 12); }
}
