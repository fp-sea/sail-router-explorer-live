// Ships by AIS on the chart, as the iPhone app has them under way (ios/Shared/Ships.swift): from ais.openwaters.io, volunteers' receivers ashore, asked straight from the browser.
// Only while switched on and in sight, for the part of the chart in view. Where they are now, whatever the time slider says. Late, full of gaps, and many small boats send nothing:
// never a reason to say it's clear. No CPA here: a planning page doesn't know where the boat is.
export const STILL = 0.5, CARRY = 180, OLD = 900, EVERY = 30, NEAR = 9;      // kn: under this it's lying still; s: how long it's carried on from its last report, and kept at all; s between looks; the zoom it takes
const URL_ = "https://ais.openwaters.io/v1/vessels", R = Math.PI / 180, CREDIT = 'Ships: <a href="https://openwaters.io/ais/" target="_blank" rel="noopener">Open Waters AIS</a> contributors (ODbL)';
const num = (v, a, b) => (typeof v === "number" && v >= a && v <= b ? v : null);

// What the service sends: one that can't be read is left out, not the lot. null: not its answer at all. now: ms
export function readShips(d, now) {
  if (!Array.isArray(d?.features)) return null;
  return d.features.flatMap((q) => {
    const p = q?.properties, c = q?.geometry?.coordinates, at = Date.parse(p?.position_at);
    if (!p || !Array.isArray(c) || num(c[1], -85, 85) == null || num(c[0], -180, 180) == null || !Number.isInteger(p.mmsi) || ["aton", "base", "gear"].includes(p.kind) || !(now - at <= OLD * 1000)) return [];
    return [{ id: p.mmsi, name: String(p.name ?? "").replace(/\s+/g, " ").trim().slice(0, 24), type: p.type, status: p.nav_status, length: num(p.length, 1, 500), lat: c[1], lon: c[0], at: Math.min(at, now), sog: num(p.sog, 0, 102), cog: num(p.cog, 0, 359.99), heading: num(p.heading, 0, 359.99) }];
  });
}
export const moving = (s) => s.sog >= STILL && s.cog != null;
const ahead = (p, s, hours) => ({ lat: p.lat + (s.sog * Math.cos(s.cog * R) * hours) / 60, lon: p.lon + (s.sog * Math.sin(s.cog * R) * hours) / 60 / Math.cos(p.lat * R) });
// Where it is by now, as a plotter does between two reports; and where it will be in 6 minutes
export const placeNow = (s, now) => (moving(s) ? ahead(s, s, Math.min(CARRY, Math.max(0, (now - s.at) / 1000)) / 3600) : { lat: s.lat, lon: s.lon });
export const soon = (s, now) => ahead(placeNow(s, now), s, 0.1);
export function kindOf(t) {
  return { 30: "Fishing boat", 31: "Tug or towing", 32: "Tug or towing", 52: "Tug or towing", 33: "Dredger", 34: "Diving", 35: "Military", 36: "Sailboat", 37: "Pleasure boat", 50: "Pilot boat", 51: "Search and rescue", 55: "Law enforcement" }[t]
    || { 4: "High-speed craft", 6: "Passenger ship or ferry", 7: "Cargo ship", 8: "Tanker" }[Math.floor(t / 10)] || "Vessel, kind not given";
}
export const ago = (s) => (s < 90 ? `${Math.round(s)} s` : `${Math.round(s / 60)} min`);
// The area asked for: the chart in view and a little round it, widened to whole tenths of a degree. → [south, west, north, east]
export function boxFor(v) { const y = (v.n - v.s) * 0.1, x = (v.e - v.w) * 0.1, dn = (a) => Math.floor(a * 10 + 1e-6) / 10, up = (a) => Math.ceil(a * 10 - 1e-6) / 10; return [dn(v.s - y), dn(v.w - x), up(v.n + y), up(v.e + x)]; }
const within = (v, b) => b && v.s >= b[0] && v.w >= b[1] && v.n <= b[2] && v.e <= b[3];
// Lying still, only the large ones are drawn until you look closer: a marina would hide the chart
export const drawn = (s, zoom) => moving(s) || zoom >= 13 || s.length > 50;

export class Ships {
  // dir: a direction in words; busy: is the chart being tapped for something else; said: what's known has changed; seen: is the chart in sight
  constructor({ L, map, esc, dir, busy, said, seen }) { Object.assign(this, { L, map, esc, dir, busy, said, seen, on: false, list: [], marks: new Map(), heard: 0, state: "looking", next: 0, box: null }); map.on("moveend", () => this.on && (this.draw(), this.soon())); map.on("popupclose", (e) => { if (e.popup === this.pop) this.picked = null; }); document.addEventListener("visibilitychange", () => this.on && this.beat()); }
  turn(yes) {
    if (yes === this.on) return; this.on = yes; clearInterval(this.timer); this.ask?.abort();
    if (yes) { this.group = this.L.layerGroup().addTo(this.map); this.map.attributionControl?.addAttribution(CREDIT); this.state = "looking"; this.next = 0; this.timer = setInterval(() => this.beat(), 5000); this.beat(); } else { this.pop?.remove(); this.group.remove(); this.marks.clear(); this.map.attributionControl?.removeAttribution(CREDIT); this.list = []; this.heard = 0; this.box = null; }
    this.said();
  }
  get view() { const b = this.map.getBounds(); return { s: Math.max(-85, b.getSouth()), w: b.getWest(), n: Math.min(85, b.getNorth()), e: b.getEast() }; }
  get far() { return this.map.getZoom() < NEAR; }
  // (the chart moved past what was asked for: ask again, but not at each nudge. The service allows 20 looks a minute)
  soon() { if (!within(this.view, this.box)) { clearTimeout(this.wait); this.wait = setTimeout(() => { if (this.on && !within(this.view, this.box) && this.state !== "failed") { this.next = Math.max(this.last + 4000 || 0, 0); this.beat(); } }, 700); } this.said(); }
  beat() { if (!this.on || document.hidden || !this.seen()) return; this.draw(); this.said(); if (!this.far && Date.now() >= this.next) this.look(); }
  async look() {
    const box = boxFor(this.view); this.ask?.abort(); const c = this.ask = new AbortController(), t = setTimeout(() => c.abort("slow"), 20000); this.last = Date.now(); this.next = this.last + EVERY * 1000;
    try {
      const r = await fetch(`${URL_}?bbox=${box.map((v) => v.toFixed(1)).join(",")}&max_age=${OLD}&max_age_moving=${OLD}`, { signal: c.signal, cache: "no-store", referrerPolicy: "origin" }), S = r.ok ? readShips(await r.json().catch(() => null), Date.now()) : null;
      if (this.ask !== c || !this.on) return;
      if (S) { this.list = S; this.box = box; this.heard = Date.now(); this.state = "fine"; } else { this.state = "failed"; this.why = "the AIS service is having trouble"; this.next = Date.now() + Math.min(3600, Math.max(60, +r.headers.get("Retry-After") || 60)) * 1000; }
    } catch { if (this.ask !== c || !this.on) return; this.state = "failed"; this.why = navigator.onLine === false ? "no connection" : "no answer"; } finally { clearTimeout(t); }
    this.draw(); this.said();
  }
  // In words, for the line under the buttons
  get says() {
    if (!this.on) return ""; if (this.far) return "Ships: zoom in to see them"; const now = Date.now();
    if (this.state === "failed") return `Ships: ${this.why}${this.heard ? `. These are from ${ago((now - this.heard) / 1000)} ago` : ""}`; if (!this.heard) return "Ships: looking…";
    const v = this.view, here = this.list.filter((s) => now - s.at <= OLD * 1000 && s.lat >= v.s && s.lat <= v.n && s.lon >= v.w && s.lon <= v.e), n = here.filter(moving).length;
    return n ? `Ships now: ${n} under way here. Late, and not every boat` : `Ships now: none heard ${here.length ? "under way " : ""}here. There may be ships`;
  }
  draw() {
    const now = Date.now(), z = this.map.getZoom(), v = this.map.getBounds().pad(0.15), keep = new Set();
    for (const s of this.far ? [] : this.list) {
      const p = placeNow(s, now); if (now - s.at > OLD * 1000 || !(drawn(s, z) || s.id === this.picked) || !v.contains([p.lat, p.lon])) continue; keep.add(s.id);
      const go = moving(s), name = go && z >= 12 && s.name, look = `${go}|${Math.round(s.heading ?? s.cog ?? 0)}|${now - s.at > CARRY * 1000}|${name}`; let m = this.marks.get(s.id);
      if (!m) {
        m = { at: this.L.marker([p.lat, p.lon], { keyboard: true, alt: `Ship: ${s.name || s.id}`, riseOnHover: true, zIndexOffset: -200 }), way: this.L.polyline([], { color: "#111", weight: 1.5, interactive: false }), halo: this.L.polyline([], { color: "#fff", weight: 4, opacity: 0.85, interactive: false }) }; this.marks.set(s.id, m);
        const open = (e) => (this.busy() ? this.map.fire("click", { latlng: e.latlng || m.at.getLatLng(), originalEvent: e.originalEvent }) : this.show(s.id)); m.at.on("click", (e) => { this.L.DomEvent.stop(e); open(e); }).on("keypress", (e) => { if (e.originalEvent.key === "Enter") this.show(s.id); });
      }
      if (m.look !== look) { m.look = look; const body = go ? `<svg viewBox="-9 -12 18 24" width="18" height="24" style="transform:rotate(${Math.round(s.heading ?? s.cog)}deg)"><path d="M0 -10 L6 7 L-6 7 Z"/></svg>` : '<svg viewBox="-9 -9 18 18" width="18" height="18"><circle r="3.5"/></svg>'; m.at.setIcon(this.L.divIcon({ className: `ship${go ? "" : " still"}${now - s.at > CARRY * 1000 ? " late" : ""}`, iconSize: [26, 26], html: `${body}${name ? `<b>${this.esc(name)}</b>` : ""}` })); }
      m.at.setLatLng([p.lat, p.lon]); if (!this.group.hasLayer(m.at)) m.at.addTo(this.group);
      if (go) { const q = soon(s, now), P = [[p.lat, p.lon], [q.lat, q.lon]]; m.halo.setLatLngs(P).addTo(this.group); m.way.setLatLngs(P).addTo(this.group); } else { m.halo.remove(); m.way.remove(); }
    }
    for (const [id, m] of this.marks) if (!keep.has(id)) { for (const l of [m.at, m.way, m.halo]) this.group.removeLayer(l); this.marks.delete(id); }
    if (this.picked) this.tell(now);
  }
  show(id) { this.pop ??= this.L.popup({ autoPan: false, maxWidth: 260, offset: [0, -6] }); const s = this.list.find((q) => q.id === id); if (!s) return; const p = placeNow(s, Date.now()); this.pop.setLatLng([p.lat, p.lon]).setContent(this.card(s, Date.now())).openOn(this.map); this.picked = id; }
  tell(now) { const s = this.list.find((q) => q.id === this.picked); if (!s || now - s.at > OLD * 1000) return void this.pop.remove(); const p = placeNow(s, now); this.pop.setLatLng([p.lat, p.lon]).setContent(this.card(s, now)); }
  card(s, now) {
    const st = { 1: ", at anchor", 2: ", not under command", 3: ", restricted in her ability to maneuver", 5: ", moored" }[s.status] || "";
    return `<div class="shipcard"><b>${this.esc(s.name || `MMSI ${s.id}`)}</b><br>${kindOf(s.type)}${s.length ? `, ${Math.round(s.length * 3.28084)} ft` : ""}${st}<br>${moving(s) ? `SOG ${s.sog.toFixed(1)} kn, COG ${this.dir(s.cog)}` : "Lying still"}<br><span class="hint">Report ${ago(Math.max(0, now - s.at) / 1000)} old</span></div>`;
  }
}
