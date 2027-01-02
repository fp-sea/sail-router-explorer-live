// Names on the map when it's zoomed out: waters, islands, points, towns and harbors; and, while a route is built by hand, lines of latitude and longitude to check against a paper chart.
// Closer in, the charts have names of their own. The harbors come from passages.json; the rest is here: [name, lat, lon, from this zoom].
const W = "water", I = "island", P = "point", T = "town";
export const NAMES = {
  "salish-sea": [
    [W, [["Strait of Juan de Fuca", 48.25, -123.75, 6], ["Strait of Georgia", 48.98, -123.24, 6], ["Puget Sound", 47.76, -122.44, 7], ["Pacific Ocean", 48.05, -125.1, 6], ["Haro Strait", 48.55, -123.24, 8], ["Rosario Strait", 48.60, -122.75, 9], ["Admiralty Inlet", 48.10, -122.65, 8], ["Hood Canal", 47.72, -122.78, 8], ["Boundary Pass", 48.73, -123.10, 9], ["Bellingham Bay", 48.71, -122.57, 9], ["Boundary Bay", 48.99, -122.95, 9], ["Saratoga Passage", 48.13, -122.55, 9], ["Possession Sound", 47.94, -122.31, 9], ["Port Susan", 48.13, -122.41, 10], ["Skagit Bay", 48.33, -122.52, 10], ["Padilla Bay", 48.52, -122.54, 10], ["San Juan Channel", 48.54, -122.985, 10], ["President Channel", 48.67, -123.00, 10], ["Lopez Sound", 48.52, -122.85, 11], ["Deception Pass", 48.406, -122.655, 9], ["Discovery Bay", 48.06, -122.89, 10], ["Sequim Bay", 48.06, -123.03, 11], ["Port Townsend Bay", 48.08, -122.75, 11], ["Dabob Bay", 47.75, -122.83, 10], ["Elliott Bay", 47.605, -122.37, 10], ["East Passage", 47.37, -122.35, 10], ["Colvos Passage", 47.44, -122.525, 10], ["Rich Passage", 47.59, -122.545, 10], ["Agate Passage", 47.713, -122.565, 10], ["Commencement Bay", 47.285, -122.46, 11], ["Tacoma Narrows", 47.27, -122.552, 10], ["Carr Inlet", 47.30, -122.72, 10], ["Case Inlet", 47.30, -122.83, 10], ["Nisqually Reach", 47.13, -122.72, 11]]],
    [I, [["Vancouver Island", 48.62, -123.85, 7], ["San Juan Island", 48.54, -123.09, 8], ["Orcas Island", 48.665, -122.93, 8], ["Lopez Island", 48.49, -122.89, 9], ["Whidbey Island", 48.21, -122.69, 8], ["Camano Island", 48.17, -122.49, 9], ["Vashon Island", 47.42, -122.47, 9], ["Bainbridge Island", 47.65, -122.54, 9], ["Fidalgo Island", 48.45, -122.61, 10], ["Guemes Island", 48.55, -122.62, 10], ["Cypress Island", 48.57, -122.71, 10], ["Lummi Island", 48.69, -122.665, 10], ["Shaw Island", 48.57, -122.95, 11], ["Waldron Island", 48.70, -123.03, 11], ["Blakely Island", 48.56, -122.80, 11], ["Decatur Island", 48.505, -122.81, 11], ["Marrowstone Island", 48.05, -122.69, 10], ["Protection Island", 48.127, -122.93, 10], ["Smith Island", 48.32, -122.84, 10], ["Patos Island", 48.785, -122.96, 11], ["Matia Island", 48.747, -122.84, 11], ["Salt Spring Island", 48.80, -123.48, 9], ["Pender Island", 48.77, -123.28, 10], ["Saturna Island", 48.78, -123.17, 10], ["Mayne Island", 48.845, -123.28, 11], ["Galiano Island", 48.93, -123.43, 10], ["Anderson Island", 47.16, -122.70, 10], ["Fox Island", 47.255, -122.63, 11], ["McNeil Island", 47.21, -122.69, 11], ["Olympic Peninsula", 47.90, -123.55, 8], ["Kitsap Peninsula", 47.62, -122.72, 9]]],
    [P, [["Cape Flattery", 48.383, -124.714, 7], ["Point Wilson", 48.144, -122.755, 9], ["Point No Point", 47.912, -122.527, 9], ["Foulweather Bluff", 47.938, -122.605, 10], ["Partridge Point", 48.224, -122.768, 10], ["Dungeness Spit", 48.182, -123.11, 9], ["Race Rocks", 48.298, -123.531, 9], ["Cattle Point", 48.451, -122.963, 10], ["Lime Kiln Point", 48.516, -123.152, 11], ["Turn Point", 48.689, -123.237, 10], ["Iceberg Point", 48.422, -122.895, 11], ["Discovery Island", 48.424, -123.226, 10], ["Marrowstone Point", 48.102, -122.688, 11], ["Double Bluff", 47.968, -122.545, 11], ["Possession Point", 47.906, -122.384, 10], ["Point Jefferson", 47.748, -122.476, 11], ["West Point", 47.662, -122.436, 10], ["Alki Point", 47.576, -122.421, 10], ["Point Robinson", 47.388, -122.374, 10], ["Point Defiance", 47.318, -122.548, 11], ["Point Roberts", 48.975, -123.07, 9]]],
    [T, [["Vancouver", 49.26, -123.12, 6], ["Sequim", 48.08, -123.10, 10], ["Port Hadlock", 48.032, -122.757, 11], ["Silverdale", 47.645, -122.695, 11]]],
  ],
  hawaii: [
    [W, [["Pacific Ocean", 20.05, -157.05, 7], ["ʻAlenuihāhā Channel", 20.42, -156.08, 7], ["ʻAuʻau Channel", 20.86, -156.79, 9], ["Pailolo Channel", 21.07, -156.71, 9], ["Kalohi Channel", 20.99, -156.95, 9], ["Kealaikahiki Channel", 20.64, -156.80, 9], ["ʻAlalākeiki Channel", 20.60, -156.49, 10], ["Kawaihae Bay", 20.02, -155.88, 10], ["Hilo Bay", 19.75, -155.06, 10], ["Māʻalaea Bay", 20.755, -156.50, 10], ["Kahului Bay", 20.915, -156.46, 11], ["Kiholo Bay", 19.86, -155.94, 11], ["Kealakekua Bay", 19.477, -155.935, 11]]],
    [I, [["Hawaiʻi (Big Island)", 19.62, -155.50, 6], ["Maui", 20.77, -156.25, 6], ["Molokaʻi", 21.16, -156.87, 6], ["Lānaʻi", 20.83, -156.93, 7], ["Kahoʻolawe", 20.55, -156.60, 7], ["Molokini", 20.632, -156.496, 11]]],
    [P, [["ʻUpolu Point", 20.268, -155.857, 8], ["Keāhole Point", 19.729, -156.06, 9], ["Ka Lae (South Point)", 18.913, -155.682, 8], ["Cape Kumukahi", 19.517, -154.813, 8], ["Cape Hanamanioa", 20.584, -156.412, 10], ["Kauiki Head", 20.756, -155.978, 11], ["Nākālele Point", 21.028, -156.591, 9], ["Cape Hālawa", 21.163, -156.712, 10], ["ʻĪlio Point", 21.223, -157.254, 9], ["Lāʻau Point", 21.089, -157.308, 9]]],
    [T, []],
  ],
  "vancouver-island": [
    [W, [["Pacific Ocean", 49.05, -127.6, 6], ["Strait of Georgia", 49.3, -123.85, 6], ["Johnstone Strait", 50.47, -126.1, 7], ["Queen Charlotte Strait", 50.83, -127.35, 7], ["Queen Charlotte Sound", 51.05, -128.6, 7], ["Strait of Juan de Fuca", 48.27, -124.0, 7], ["Discovery Passage", 50.2, -125.37, 9], ["Barkley Sound", 48.85, -125.3, 8], ["Clayoquot Sound", 49.2, -126.15, 8], ["Nootka Sound", 49.6, -126.6, 9], ["Kyuquot Sound", 50.0, -127.25, 9], ["Quatsino Sound", 50.45, -127.95, 8], ["Desolation Sound", 50.1, -124.75, 9], ["Jervis Inlet", 49.8, -124.0, 9], ["Howe Sound", 49.45, -123.3, 9], ["Haro Strait", 48.55, -123.22, 9], ["Malaspina Strait", 49.68, -124.35, 10], ["Trincomali Channel", 48.95, -123.55, 10], ["Knight Inlet", 50.68, -125.9, 9], ["Goletas Channel", 50.83, -127.75, 10]]],
    [I, [["Vancouver Island", 49.6, -125.6, 6], ["Texada Island", 49.67, -124.4, 8], ["Quadra Island", 50.2, -125.25, 9], ["Cortes Island", 50.1, -124.97, 9], ["Saltspring Island", 48.8, -123.48, 9], ["Galiano Island", 48.93, -123.44, 10], ["Gabriola Island", 49.16, -123.78, 10], ["Hornby Island", 49.53, -124.67, 10], ["Denman Island", 49.55, -124.8, 10], ["Lasqueti Island", 49.48, -124.27, 10], ["Malcolm Island", 50.65, -127.0, 9], ["Hope Island", 50.92, -127.92, 10], ["Nigei Island", 50.89, -127.73, 10], ["Nootka Island", 49.75, -126.75, 8], ["Flores Island", 49.33, -126.15, 9], ["Vargas Island", 49.18, -126.0, 10], ["Meares Island", 49.17, -125.83, 10], ["Scott Islands", 50.79, -128.85, 8]]],
    [P, [["Cape Scott", 50.783, -128.427, 7], ["Brooks Peninsula", 50.15, -127.75, 7], ["Solander Island", 50.11, -127.94, 9], ["Estevan Point", 49.383, -126.543, 8], ["Cape Beale", 48.787, -125.215, 9], ["Amphitrite Point", 48.921, -125.541, 10], ["Pachena Point", 48.722, -125.097, 10], ["Cape Mudge", 49.998, -125.195, 9], ["Chatham Point", 50.333, -125.44, 10], ["Race Rocks", 48.298, -123.531, 9], ["Cape Cook", 50.13, -127.92, 10], ["Cape Lazo", 49.706, -124.861, 10], ["Point Atkinson", 49.33, -123.265, 10]]],
    [T, [["Vancouver", 49.26, -123.12, 6]]],
  ],
};
const SIZE = { [W]: 13, [I]: 12.5, [P]: 11, [T]: 12, harbour: 12 }, ORDER = { [W]: 0, [T]: 1, [I]: 2, harbour: 3, [P]: 4 };
const FIRST = /^(Seattle|Tacoma|Olympia|Everett|Bellingham|Victoria|Port Angeles|Port Townsend|Friday Harbor|Anacortes|Neah Bay|Nanaimo|Campbell River|Port Hardy|Tofino|Hilo|Kahului|Lahaina|Kawaihae|Honokōhau|Hāna|Kaunakakai)/, OUT = /^(Off |Turnaround|Blake Island)/;
export const short = (n) => n.replace(/\s*\(.*$/, "").replace(/ (Small Boat )?Harbor$/, (m, a) => (a || /^(Hilo|Kahului|Kawaihae|Māʻalaea)/.test(n) ? "" : m));
export function labelList(region, places = []) {
  const L = (NAMES[region] || []).flatMap(([kind, list]) => list.map(([name, lat, lon, z]) => ({ kind, name, lat, lon, z })));
  for (const p of places) if (p.kind !== "via" && !OUT.test(p.name)) L.push({ kind: "harbour", name: short(p.name), full: p.name, lat: p.lat, lon: p.lon, z: FIRST.test(p.name) ? 7 : 9 });
  if (region === "salish-sea") L.push({ kind: "harbour", name: "Blake Island", full: "Blake Island", lat: 47.545, lon: -122.487, z: 10 });
  return L.sort((a, b) => a.z - b.z || ORDER[a.kind] - ORDER[b.kind]);
}
// A long name on two lines, as even as its words allow
const halves = (n) => { const w = n.split(" "); let best = [n]; for (let i = 1; i < w.length; i++) { const r = [w.slice(0, i).join(" "), w.slice(i).join(" ")]; if (Math.max(...r.map((x) => x.length)) < Math.max(...best.map((x) => x.length))) best = r; } return best; };
// Which fit at a zoom, none over another: → [{...label, x, y (its box, px from its place), w, h, dot}]. at: (lat, lon) → {x, y}; wide: (text, px, kind) → px
export function fit(list, zoom, at, wide) {
  const took = [], out = [], hits = (b) => took.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);
  const seen = list.filter((l) => l.z <= zoom); for (const l of seen) if (l.kind === "harbour" || l.kind === P) { const p = at(l.lat, l.lon); took.push([p.x - 4, p.y - 4, p.x + 4, p.y + 4]); }
  for (const l of seen) {
    const p = at(l.lat, l.lon), px = SIZE[l.kind] + (l.kind === W && l.z <= 7 ? 3 : 0), rows = l.name.length > 16 && l.kind !== P && l.kind !== "harbour" ? halves(l.name) : [l.name], w = Math.max(...rows.map((r) => wide(r, px, l.kind))) + 4, h = rows.length * (px + 2), dot = l.kind === "harbour" || l.kind === P;
    for (const [x, y] of dot ? [[7, -h / 2], [-w - 7, -h / 2], [-w / 2, 6], [-w / 2, -h - 6]] : [[0, 0], [0, 14], [0, -14], [22, 0], [-22, 0], [0, 26], [0, -26], [22, 20], [-22, -20]].map(([i, j]) => [i - w / 2, j - h / 2])) { const b = [p.x + x, p.y + y, p.x + x + w, p.y + y + h]; if (hits(b)) continue; took.push(b); out.push({ ...l, rows, x, y, w, h, px, dot }); break; }
  }
  return out;
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// The spacing of the lines, minutes of arc
export const gridStep = (z) => (z <= 6 ? 60 : z <= 8 ? 30 : z <= 9 ? 20 : z <= 10 ? 10 : z <= 11 ? 5 : z <= 12 ? 2 : z <= 14 ? 1 : 0.5);
export const degMin = (v, ns) => { const m = Math.round(Math.abs(v) * 600) / 10, d = Math.floor(m / 60 + 1e-9), r = +(m - d * 60).toFixed(1); return `${d}°${String(r).padStart(2, "0")}′ ${ns ? (v < 0 ? "S" : "N") : v < 0 ? "W" : "E"}`; };

export class Labels {
  // most: () → the last zoom to show names at on the map that's on (0: that map has its own); tap: (place) → true if it was used
  // ports: () → true if the map names no harbors itself, so ours show there as well (to zoom 12)
  constructor(map, region, most, tap, ports = () => false) {
    Object.assign(this, { map, region, most, tap, ports, list: labelList(region), g: L.layerGroup().addTo(map), lines: L.layerGroup().addTo(map), grid: false });
    const pane = map.createPane("names"); pane.style.zIndex = 390; map.createPane("graticule").style.zIndex = 385; map.getPane("graticule").style.pointerEvents = "none";
    this.ctx = document.createElement("canvas").getContext("2d"); map.on("zoomend baselayerchange", () => this.draw()); map.on("moveend", () => this.graticule());
  }
  places(p) { this.list = labelList(this.region, p); this.draw(); }
  build(on) { this.grid = on; this.draw(); this.map.getContainer().classList.toggle("tap-places", on); this.graticule(); }
  draw() {
    this.g.clearLayers(); const z = this.map.getZoom(), own = z > this.most(); if (own && !this.grid && !(this.ports() && z <= 12)) return;          // (this map has names of its own: only the harbors, and only while building)
    const F = { [W]: "italic 500", [I]: "600", [P]: "400", [T]: "700", harbour: "600" }, wide = (t, px, k) => { this.ctx.font = `${F[k]} ${px}px -apple-system, "Segoe UI", sans-serif`; return this.ctx.measureText(t).width + (k === W ? t.length * 0.6 : 0); };
    const list = own ? this.list.filter((l) => l.kind === "harbour") : this.list, put = fit(list, z, (a, b) => this.map.project([a, b], z), wide), has = new Set(put.map((l) => l.name));
    // while building, every harbor has its dot, also where there's no room for its name
    if (this.grid) for (const l of list) if (l.kind === "harbour" && !has.has(l.name)) put.unshift({ ...l, dot: true, bare: true });
    for (const l of put) {
      const html = l.bare ? "<i></i>" : `${l.dot ? "<i></i>" : ""}<span style="left:${l.x}px;top:${l.y}px;width:${l.w}px;font-size:${l.px}px;line-height:${l.px + 2}px">${l.rows.map(esc).join("<br>")}</span>`, live = l.kind === "harbour";
      const m = L.marker([l.lat, l.lon], { pane: "names", interactive: live, keyboard: false, title: live ? l.full : "", icon: L.divIcon({ className: `pl pl-${l.kind}`, html, iconSize: [0, 0] }) }).addTo(this.g);
      if (live) m.on("click", (e) => { if (!this.tap({ lat: l.lat, lon: l.lon, name: l.name })) this.map.fire("click", { latlng: this.map.mouseEventToLatLng(e.originalEvent), originalEvent: e.originalEvent }); });
    }
  }
  graticule() {
    this.lines.clearLayers(); if (!this.grid) return; const b = this.map.getBounds(), s = gridStep(this.map.getZoom()) / 60, o = { pane: "graticule", color: "#24425f", weight: 1, opacity: 0.28, interactive: false }, tag = (at, t, c) => L.marker(at, { pane: "graticule", interactive: false, keyboard: false, icon: L.divIcon({ className: `gr ${c}`, html: `<span>${t}</span>`, iconSize: [0, 0] }) }).addTo(this.lines);
    const sz = this.map.getSize(), edge = this.map.containerPointToLatLng([sz.x - 4, sz.y - 34]);
    for (let k = Math.ceil(b.getSouth() / s); k * s < b.getNorth(); k++) { L.polyline([[k * s, b.getWest()], [k * s, b.getEast()]], o).addTo(this.lines); tag([k * s, edge.lng], degMin(k * s, true), "gr-lat"); }
    for (let k = Math.ceil(b.getWest() / s); k * s < b.getEast(); k++) { L.polyline([[b.getSouth(), k * s], [b.getNorth(), k * s]], o).addTo(this.lines); tag([edge.lat, k * s], degMin(k * s, false), "gr-lon"); }
  }
}
