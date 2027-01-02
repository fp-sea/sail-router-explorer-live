// A route made by hand: points typed from a paper chart or dropped on the map, in any order, with no forecast needed. It can be kept in the
// library, sent to another app as GPX, given to the planner, and (in the iPhone app) steered by.
import { parts, fmtLat, fmtLon, fromParts, readPosition, readMinutes, leg, nearestLeg } from "./coords.js?v=20270102055014";
import { readLibrary, readPts, merge, readGpx, MOST } from "./library.js?v=20270102055014";
import { areasOn, passes, FT, KINDS } from "./avoid.js?v=20270102055014";
import { builtSpots } from "./walls.js?v=20270102055014";
import { crossings, under, highest, floorFt } from "./bridges.js?v=20270102055014";
import { gpxText, plain, shortName } from "./names.js?v=20270102055014";
import { north } from "./north.js?v=20270102055014";
import { landCut, packPlan } from "./underway.js?v=20270102055014";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), NM = 1.852, H = 3600e3, DAY = 24 * H;
const span = (h) => { const m = Math.round(h * 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; }, nmText = (v) => `${v < 9.95 ? v.toFixed(2) : v.toFixed(1)} nm`;

// What each leg passes: land, water shallower than the limit, charted dangers, closed areas and your own zones. R: loadRegion's.
// → per leg {bad: [words], note: [words]}, and for what has a place, at: [{lat, lon, say, end}] (end: where an area is left again)
export function checkLegs(R, pts, { minDm = 36, zones = [], closed = true, mast = 0 } = {}) {
  const { land, haz, proj } = R, B = proj.box, P = pts.map((p) => proj.toXY(p.lat, p.lon)), out = [], piers = builtSpots(R.walls, P);
  for (let n = 1; n < P.length; n++) {
    const a = P[n - 1], b = P[n], km = Math.hypot(b.x - a.x, b.y - a.y), m = Math.max(1, Math.ceil(km / 0.05)), bad = [], note = [], at = []; let dry = 0, off = 0; const spot = (q, say) => { const v = proj.toLatLon(q.x, q.y), e = q.x1 == null ? null : proj.toLatLon(q.x1, q.y1); at.push({ lat: v.lat, lon: v.lon, say, ...(e ? { end: [e.lat, e.lon] } : {}) }); };
    for (let k = 0; k <= m; k++) {
      const x = a.x + ((b.x - a.x) * k) / m, y = a.y + ((b.y - a.y) * k) / m, s = (km * k) / m; if (x < B.x0 || x > B.x1 || y < B.y0 || y > B.y1) { off++; continue; }
      if ((n === 1 && s < 0.28) || (n === P.length - 1 && km - s < 0.28)) continue;               // (the harbors at either end: smaller than the grid)
      const i = Math.round((x - land.x0) / land.dxy), j = Math.round((y - land.y0) / land.dxy); if (i >= 0 && j >= 0 && i < land.nx && j < land.ny && land.mask[j * land.nx + i] === 1 && !dry++) spot({ x, y }, "Land");
    }
    const met = piers.filter((h) => h.i === n - 1), pier = met.filter((h) => !h.shore); if (pier.length) bad.push("crosses a pier or breakwater"); for (const h of met) spot(h, h.shore ? "Shoreline" : "Pier or breakwater");
    if (met.length > pier.length && !dry) bad.push("crosses the shoreline");
    if (dry) bad.push("crosses land"); if (off) note.push("partly beyond the charts here: not checked");
    for (const z of [...areasOn({ areas: { list: zones.filter((q) => q.on).map((q) => ({ ...q, level: "closed" })) }, proj }, [a, b]), ...(closed ? areasOn(R, [a, b]).filter((q) => q.level === "closed") : [])]) { bad.push(`crosses ${z.name}`); spot(z, z.name); }
    if (haz && minDm > 0) {
      const q = passes(land, haz, [a, b], { dm: minDm }), ft = (v) => `${Math.max(0, Math.floor((v / 10) * FT))} ft`; if (q.least != null && q.least < minDm && !dry) { bad.push(`charted as shallow as ${ft(q.least)}`); spot(q.where, `Charted ${ft(q.least)}`); }
      if (q.near[0]) { const k = KINDS[q.near[0].kind] || q.near[0].kind; spot(q.near[0], `${k[0].toUpperCase()}${k.slice(1)}${q.near[0].dm == null ? "" : `, ${ft(q.near[0].dm)} over it`}`); }
      if (q.near[0]) bad.push(`${KINDS[q.near[0].kind] || q.near[0].kind}${q.near[0].dm == null ? "" : ` with ${ft(q.near[0].dm)} over it`} within ${(Math.max(0.01, q.near[0].km / NM)).toFixed(2)} nm`);
      if (km > 0.3 && q.blindKm > km * 0.3 && !off) note.push(q.blindKm > km * 0.95 ? "no charted depths here" : "charted depths for only part of it");
    }
    // (a route by hand has no day to it, so the room is judged at the year's highest tides)
    for (const c of R.bridges ? crossings(R.bridges.list, [{ ...pts[n - 1], t: 0 }, { ...pts[n], t: 1 }]) : []) {
      const mhw = R.bridges.stations?.[c.tide]?.mhw ?? null, u = under(c, mast, highest(mhw), mhw), what = c.name || (c.kind === "wire" ? "overhead wires" : "a bridge"), ft = c.clr == null ? "" : `${floorFt(c.clr)} ft at mean high water${c.opens ? " when shut" : ""}`;
      if (u.state === "wall") { bad.push(`crosses the floating part of ${what}`); continue; }
      (u.state === "ok" || u.state === "unasked" ? note : bad).push(`under ${what}: ${c.clr == null ? "no clearance charted" : ft}${{ bad: ", too low for your mast at the highest tides", tight: ", little or no room over your mast at the highest tides", opens: ", has to open", unasked: "; put your mast height in Limits" }[u.state] || ""}`);
    }
    out.push({ bad, note, ...(at.length ? { at } : {}) });
  }
  return out;
}

// The route as a file to steer by. No forecast: a steady speed, and wind and current left empty, so the guidance learns the set from her track.
export function packRoute({ id, title, region, tz, magvar, pts, names, knots, R, minDm = 36, shutAt = null, clearNm = 0.1, t0 = Date.now(), app = "" }) {
  let t = t0; const legs = pts.slice(1).map((b, i) => { const a = pts[i], q = { kind: "leg", motor: false, a: { lat: a.lat, lon: a.lon, t }, b: null }; t += (leg(a, b).nm / knots) * H; q.b = { lat: b.lat, lon: b.lon, t }; return q; });
  const n = 32, stations = legs.flatMap((l, i) => [{ leg: i, d: 0 }, { leg: i, d: +leg(l.a, l.b).nm.toFixed(3) }]), all = stations.length * n, fill = (v) => new Array(all).fill(v), brg = legs.map((l) => Math.round(leg(l.a, l.b).brg * 10));
  const table = { stations, t0: Math.round((t0 - DAY) / 1000), dt: 86400, n, offsets: [-0.5, 0, 0.5], along: fill(Math.round(knots * 10)), stw: fill(Math.round(knots * 10)), hdg: stations.flatMap((s) => new Array(n).fill(brg[s.leg])), lee: fill(0), eng: fill(0), two: fill(0), tacks: new Array(all * 6).fill(null), wu: fill(null), wv: fill(null), gust: fill(null), cu: [fill(0), fill(0), fill(0)], cv: [fill(0), fill(0), fill(0)] };
  const L = R.land, cell = (x, y) => { const i = Math.round((x - L.x0) / L.dxy), j = Math.round((y - L.y0) / L.dxy); return i >= 0 && j >= 0 && i < L.nx && j < L.ny ? j * L.nx + i : -1; }, toXY = (a, b) => R.proj.toXY(a, b), end = pts.length - 1;
  return { ...packPlan({ id, title: plain(title), region, tz, magvar, legs, marks: pts.map((p, i) => ({ tag: i === 0 ? "Start" : i === end ? "Finish" : String(i + 1), name: names[i], lat: p.lat, lon: p.lon, t: i ? legs[i - 1].b.t : t0 })), table,
    land: landCut((x, y) => { const k = cell(x, y); return k < 0 || L.mask[k] !== 1; }, toXY, pts), shoal: R.haz && shutAt ? landCut((x, y) => { const k = cell(x, y); return k < 0 || !shutAt(k); }, toXY, pts) : null,
    about: { boat: "", goal: "by hand", models: [], currents: "none", app }, stations: [], pts: legs.flatMap((l) => [l.a, l.b]), limitKn: 1.5, clearNm, motorKn: knots, made: t0 }), forecast: false };
}

export class ManualRoute {
  // map, el (the panel's section), hint (the bar over the chart), region (its settings), app: in the iPhone app; and what the page lends: touch(), show(view), places(), landmarks(),
  // charts() → loadRegion's, limits(), shut(R) → squares kept out of, save(name, text), ask(title, html, ok) → true/false, here(ok), plan(pts), follow(), go(): the button at the foot changed
  constructor(o) {
    Object.assign(this, o); this.key = `sre.manual.${this.region.region}`; this.libKey = `sre.library.${this.region.region}`; const get = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
    const d = get(this.key) || {}; this.r = { name: String(d.name || "").slice(0, 60), pts: readPts(d.pts), knots: +d.knots > 0 && +d.knots <= 40 ? +d.knots : 6, from: d.from || null }; this.lib = readLibrary(get(this.libKey)); this.past = []; this.next = []; this.on = false; this.dropping = false; this.open = -1; this.at = null; this.checks = [];
    this.g = L.layerGroup(); this.saved = L.layerGroup(); this.shell(); this.draw();
    // Ctrl or Cmd with Z, and with Shift (or Ctrl Y) to do it again; a box being typed in keeps its own
    document.addEventListener("keydown", (e) => { const k = e.key.toLowerCase(); if (!this.on || !(e.ctrlKey || e.metaKey) || e.altKey || (k !== "z" && k !== "y") || document.querySelector("dialog[open]") || e.target.closest?.("input, textarea, select, [contenteditable]")) return; e.preventDefault(); k === "y" || e.shiftKey ? this.redo() : this.undo(); });
    this.map.on("click", (e) => { if (this.on && this.dropping) this.put({ lat: e.latlng.lat, lon: e.latlng.lng }); });
  }
  q(s) { return this.el.querySelector(s); }
  go2(better) { if (!this.ready()) return; const N = this.names(); this.sail(this.r.pts.map((p, i) => ({ ...p, name: N[i] })), this.title(), better); }
  id() { return `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`; }
  store() { try { localStorage.setItem(this.key, JSON.stringify(this.r)); return true; } catch { return false; } }
  storeLib() { try { localStorage.setItem(this.libKey, JSON.stringify(this.lib)); this.filed?.(this.lib); return true; } catch { this.say("There's no room to keep it here: export the library to a file."); return false; } }
  say(t) { this.q(".mr-say").textContent = t; }
  enter(on) { this.on = on; if (on) { this.q(".mr-dep").value = this.depart(); this.g.addTo(this.map); this.saved.addTo(this.map); this.draw(); if (this.r.pts.length) this.fit(); } else { this.g.remove(); this.saved.remove(); this.drop(false); } }
  fit() { const P = this.r.pts; if (!P.length) return; const b = L.latLngBounds(P.map((p) => [p.lat, p.lon])); for (const s of [-1, 1]) b.extend([P[0].lat + s * 0.02, P[0].lon + s * 0.03]); this.see(b.pad(0.25)); }
  names() { const seen = new Map(); return this.r.pts.map((p) => { const n = p.name || shortName(this.landmarks(), p.lat, p.lon), k = (seen.get(n) || 0) + 1; seen.set(n, k); return k > 1 ? `${n} (${k})` : n; }); }
  title() { const N = this.names(); return this.r.name || (N.length > 1 ? `${N[0]} - ${N.at(-1)}` : "Route"); }
  total() { let nm = 0; for (let i = 1; i < this.r.pts.length; i++) nm += leg(this.r.pts[i - 1], this.r.pts[i]).nm; return nm; }

  // ---- changing it: every change can be undone, and done again until something else is changed
  now() { return JSON.stringify({ name: this.r.name, pts: this.r.pts, from: this.r.from, knots: this.r.knots }); }
  change(f) { this.next = []; this.past.push(this.now()); if (this.past.length > 100) this.past.shift(); f(this.r.pts); this.after(); }
  after() { this.checks = []; this.keep(); if (!this.store()) this.say("This browser can't keep it: save it as a GPX file before you close the page."); this.draw(); if (this.on && this.touch() && document.body.dataset.view !== "map") this.fit(); }   // (on a phone the chart opens on the route)
  undo() { this.step(this.past, this.next); }
  redo() { this.step(this.next, this.past); }
  step(from, to) { const s = from.pop(); if (!s) return; to.push(this.now()); Object.assign(this.r, JSON.parse(s)); this.open = -1; this.at = null; this.q(".mr-name").value = this.r.name; this.q(".mr-kn input").value = this.r.knots; this.after(); this.place(); }
  outside(p) { const B = this.region.bbox; return p.lat < B.latMin || p.lat > B.latMax || p.lon < B.lonMin || p.lon > B.lonMax; }
  put(p, name = "") {
    if (this.r.pts.length >= MOST.pts) return this.say(`A route holds ${MOST.pts} waypoints at most.`);
    const i = this.at ?? this.r.pts.length, q = { lat: +p.lat.toFixed(6), lon: +p.lon.toFixed(6), name }; this.open = -1;
    this.change((P) => P.splice(i, 0, q)); if (this.at != null) this.at = i + 1; this.place(); return true;
  }
  remove(i) { this.open = -1; if (this.at != null && this.at > i) this.at--; this.change((P) => P.splice(i, 1)); this.place(); }
  move(i, to) { if (to < 0 || to >= this.r.pts.length || to === i) return; this.at = null; this.open = this.open === i ? to : -1; this.goTo_ = to; this.change((P) => P.splice(to, 0, P.splice(i, 1)[0])); this.goTo_ = null; this.place(); }
  drop(on) { this.dropping = on; this.map.getContainer().style.cursor = on ? "crosshair" : ""; if (on) { this.map.doubleClickZoom.disable(); this.show("map"); const P = this.r.pts; if (P.length && !P.some((p) => this.map.getBounds().contains([p.lat, p.lon]))) { this.fit(); this.show("map"); } } else this.map.doubleClickZoom.enable(); this.bar(); const b = this.q("[data-do=drop]"); b.setAttribute("aria-pressed", on); }
  bar() {
    if (!this.on || !this.dropping) { if (this.barOn) { this.hint.hidden = true; this.barOn = false; } return; } this.barOn = true; this.hint.hidden = false; const n = this.r.pts.length;
    this.hint.innerHTML = `<span>${n > 1 ? `${n} points, ${nmText(this.total())}` : `${this.touch() ? "Tap" : "Click"} the chart ${this.at != null ? "to insert a point" : n ? "for the next point" : "where the route starts"}`}</span>${this.past.length || this.next.length ? `<button data-b="undo"${this.past.length ? "" : " disabled"}>Undo</button><button data-b="redo"${this.next.length ? "" : " disabled"}>Redo</button>` : ""}${n ? `<button data-b="empty" aria-label="Clear all waypoints">Clear</button>` : ""}<button data-b="done" class="primary">Done</button>`;
    for (const b of this.hint.querySelectorAll("button")) { L.DomEvent.disableClickPropagation(b); b.onclick = () => (b.dataset.b === "undo" ? this.undo() : b.dataset.b === "redo" ? this.redo() : b.dataset.b === "empty" ? this.empty() : (this.drop(false), this.show("plan"))); }
  }

  // ---- the panel: what stays, then what's redrawn
  shell() {
    this.el.innerHTML = `<label>Route name <input type="text" class="mr-name" maxlength="60" placeholder="From the waypoints, if left empty" value="${esc(this.r.name)}"></label>
      <div class="mr-sum"></div><div class="mr-row mr-undo"><button data-do="undo">Undo</button><button data-do="redo">Redo</button><button data-do="empty">Clear all waypoints</button></div><div class="mr-list"></div>
      <form class="mr-add" autocomplete="off"><div class="mr-head"><b class="mr-where"></b><button type="button" class="link" data-do="atEnd" hidden>Add at the end instead</button></div>
        <div class="mr-pos"><span>Lat</span><input class="d" name="ad" inputmode="numeric" maxlength="2" aria-label="Latitude, degrees">°<input class="m" name="am" inputmode="decimal" placeholder="00.000" aria-label="Latitude, minutes">′<button type="button" name="ah" aria-label="North or south"></button></div>
        <div class="mr-pos"><span>Long</span><input class="d" name="od" inputmode="numeric" maxlength="3" aria-label="Longitude, degrees">°<input class="m" name="om" inputmode="decimal" placeholder="00.000" aria-label="Longitude, minutes">′<button type="button" name="oh" aria-label="East or west"></button></div>
        <div class="mr-read hint"></div>
        <div class="mr-row"><input type="text" name="nm" maxlength="40" placeholder="Name (optional)" aria-label="Name"><button type="submit" class="primary">Add</button></div></form>
      <div class="mr-row"><button data-do="drop" aria-pressed="false">Add on the map</button><button data-do="here">My position</button></div>
      <label>Or a place or saved waypoint <select class="mr-pick"></select></label>
      <label class="mr-kn">Speed for the times (kn) <input type="number" min="0.5" max="40" step="0.5" value="${this.r.knots}"></label>
      <div class="mr-try"><label>Leave <input type="datetime-local" class="mr-dep"></label>
        <div class="rowbtns"><button data-do="sail" class="primary">See how it does on the forecast</button><button data-do="better">Find a better route</button></div>
        <p class="hint">The first sails it just as you drew it, through the wind and current for that time. The second also shows the router's own route beside it.</p></div>
      <div class="hint mr-say" role="status" aria-live="polite"></div>
      <p class="hint">Kept in the Library as you draw.</p><div class="rowbtns"><button data-do="library">Open the Library</button><button data-do="gpx">${this.app ? "Send to Orca" : "Save as GPX"}</button><label class="file btn">Import a route (GPX)<input type="file" accept=".gpx,application/gpx+xml,text/xml,application/xml"></label><button data-do="plan">Plan through these points</button><button data-do="reverse">Reverse</button><button data-do="new">Start a new one</button></div>`;
    const F = (this.f = this.q("form").elements), D = { sail: () => this.go2(false), better: () => this.go2(true), undo: () => this.undo(), redo: () => this.redo(), drop: () => this.drop(!this.dropping), here: () => this.here((p) => this.put(p, "")), atEnd: () => { this.at = null; this.place(true); this.draw(); }, library: () => this.shelf?.(), gpx: () => this.gpx(), plan: () => this.ready() && this.plan(this.r.pts.map((p, i) => ({ ...p, name: this.names()[i] }))),
      reverse: () => { this.open = -1; this.at = null; this.change((P) => P.reverse()); this.place(); }, new: () => this.clear(), empty: () => this.empty() };
    this.el.addEventListener("click", (e) => { const b = e.target.closest("[data-do]"); if (b && D[b.dataset.do]) { this.say(""); D[b.dataset.do](); } });
    this.q(".mr-name").onchange = (e) => { this.next = []; this.past.push(this.now()); this.r.name = e.target.value.trim().slice(0, 60); this.keep(); this.store(); this.q("[data-do=undo]").disabled = false; this.q("[data-do=redo]").disabled = true; };          // (nothing is redrawn: a click that ended the typing must still land)
    this.q(".mr-kn input").onchange = (e) => { const v = +e.target.value; if (v >= 0.5 && v <= 40) { if (v !== this.r.knots) this.change(() => { this.r.knots = v; }); } else e.target.value = this.r.knots; };
    this.q(".mr-dep").onchange = (e) => e.target.value && this.setDepart(e.target.value);
    for (const b of this.el.querySelectorAll("input[type=file]")) b.onchange = async (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) this.bring(f.size > 5e6 ? "" : await f.text()); };
    this.q(".mr-pick").onchange = (e) => { const p = this.pick[+e.target.value]; e.target.value = ""; if (p) this.put(p, p.name.replace(/ \(.*$/, "").slice(0, 40)); };
    // the four boxes: figures only are needed; full minutes go on to the next box, Enter too, and anything longer pasted into any of them is read whole
    const boxes = [F.ad, F.am, F.od, F.om], go = (b) => { this.old = b.value ? b : null; this.moved = true; b.focus(); this.moved = false; }, next = (i) => (i === 1 && F.od.value ? F.om : boxes[i + 1] || F.nm);      // (the degrees are usually right already)
    for (const b of [F.ah, F.oh]) b.onclick = () => { b.textContent = { N: "S", S: "N", E: "W", W: "E" }[b.textContent]; this.readBoxes(); };
    // On a phone the cursor stays in the latitude and what's typed next flows into the longitude: iOS loses keys for up to a second when the cursor is moved for you.
    const full = /^\d\d?[.,]\d{3}$|^\d{5}$/, flow = (on) => { this.flows = on; this.old = on && F.om.value ? F.om : null; F.om.classList.toggle("now", on); }; this.flow = flow;
    F.am.addEventListener("beforeinput", (e) => {
      if (!this.flows) return; if (e.inputType.startsWith("delete")) { if (!F.om.value || this.old) return flow(false); e.preventDefault(); F.om.value = F.om.value.slice(0, -1); }
      else { e.preventDefault(); const t = (e.data || "").replace(/[^\d.,]/g, ""); if (this.old) { F.om.value = ""; this.old = null; } for (const c of t) if (!full.test(F.om.value)) F.om.value += c; }
      this.readBoxes();
    });
    F.am.addEventListener("pointerdown", () => flow(false)); F.am.addEventListener("blur", () => flow(false));
    boxes.forEach((b, i) => {
      b.addEventListener("paste", (e) => { const t = e.clipboardData?.getData("text") || "", p = readPosition(t, this.home()); if (p) { e.preventDefault(); this.fill(p); this.readBoxes(); F.nm.focus(); } else if (/\D{2,}|\d\s+\d/.test(t.trim())) { e.preventDefault(); this.q(".mr-read").textContent = "That isn't a whole position. Like this: 48 06.250 N 122 45.100 W"; } });
      b.oninput = () => { this.readBoxes(); if (i % 2 ? full.test(b.value) : b.value.length === b.maxLength) this.touch() ? i === 1 && flow(true) : go(next(i)); };
      // Tapped into, a box is selected whole. Moved on to, it isn't: WebKit selects a moment late, and the first digit typed would be lost. There the old figures go as the first new one comes.
      b.addEventListener("beforeinput", (e) => { if (this.flows) return; if (this.old === b && e.inputType.startsWith("insert")) b.value = ""; this.old = null; }); b.onfocus = () => { if (!this.moved && b.value) b.select(); }; b.onkeydown = (e) => { if (e.key === "Enter" && i < 3) { e.preventDefault(); go(next(i)); } };
    });
    this.q("form").onsubmit = async (e) => {
      e.preventDefault(); const p = this.readBoxes(true); if (!p) return; if (this.outside(p) && !(await this.ask("Add a waypoint that far away?", `<p>${fmtLat(p.lat)} ${fmtLon(p.lon)} is outside ${esc(this.region.label)}. Check the degrees, and N or S, E or W.</p>`, "Add it anyway"))) return void F.ad.focus(); const n = F.nm.value.trim(); if (!this.put(p, n)) return; flow(false); F.am.value = F.om.value = F.nm.value = ""; this.readBoxes(); this.moved = true; F.am.focus({ preventScroll: true }); this.moved = false; const see = () => {
        const f = this.q("form"), box = this.el.closest(".panel"), v = window.visualViewport; if (!this.touch() || !box) return f.scrollIntoView({ block: "nearest" });
        box.scrollTop += f.getBoundingClientRect().top - Math.max((v ? v.offsetTop : 0) + 120, box.getBoundingClientRect().top + 64);      // (with the keyboard up iOS slides the whole page, so it's worked out from what can be seen)
      }; see(); if (this.touch()) setTimeout(see, 350);      // (again once the leg's warnings are in)
    };
    this.sort(); this.place();
  }
  home() { const P = this.r.pts, q = P[(this.at ?? P.length) - 1] || P[0] || this.region.home; return { lat: q.lat, lon: q.lon }; }
  fill(p) { const F = this.f, a = parts(p.lat), o = parts(p.lon); F.ad.value = a.deg; F.am.value = a.min; F.ah.textContent = a.neg ? "S" : "N"; F.od.value = o.deg; F.om.value = o.min; F.oh.textContent = o.neg ? "W" : "E"; }
  // Where the next one goes, with the degrees filled in from its neighbor
  place(see = false) {
    const F = this.f, a = parts(this.home().lat), o = parts(this.home().lon), n = this.r.pts.length; if (!F.am.value && !F.om.value) { F.ad.value = a.deg; F.od.value = o.deg; F.ah.textContent = a.neg ? "S" : "N"; F.oh.textContent = o.neg ? "W" : "E"; }
    this.q(".mr-where").textContent = this.at != null ? (this.at === 0 ? "Insert before 1" : `Insert between ${this.at} and ${this.at + 1}`) : n ? "Next waypoint" : "First waypoint"; if (this.at != null && this.at >= n) { this.at = null; this.q(".mr-where").textContent = "Next waypoint"; }
    this.q("[data-do=atEnd]").hidden = this.at == null; if (see) { this.q("form").scrollIntoView({ block: "center" }); if (!this.touch()) F.am.focus(); }
  }
  readBoxes(final = false) {
    const F = this.f, la = fromParts(F.ad.value, F.am.value, F.ah.textContent === "S", 85), lo = fromParts(F.od.value, F.om.value, F.oh.textContent === "W", 180), el = this.q(".mr-read"); el.classList.remove("warn");
    const why = (d, m, v, what, top) => (v != null ? "" : m && readMinutes(m) == null ? `${what}: minutes go from 0 to 59.999.` : final && !m ? `${what}: enter the minutes.` : final || (d && +d > top) ? `${what}: enter 0 to ${top} degrees.` : ""), w = why(F.ad.value, F.am.value, la, "Latitude", 85) || why(F.od.value, F.om.value, lo, "Longitude", 180);
    if (w) { el.textContent = w; el.classList.add("warn"); return null; } if (la == null || lo == null) { el.textContent = la != null ? fmtLat(la) : lo != null ? fmtLon(lo) : ""; return null; }
    const out = this.outside({ lat: la, lon: lo }); el.textContent = `${fmtLat(la)}  ${fmtLon(lo)}${out ? `. That's outside ${this.region.label}: check the degrees.` : ""}`; el.classList.toggle("warn", out); return { lat: la, lon: lo };
  }

  // ---- the list and the chart, drawn again after every change
  draw() {
    const had = this.held(), P = this.r.pts, N = this.names(), kn = this.r.knots, list = this.q(".mr-list"), nm = this.total(), here = `<button class="mr-ins" data-ins`;
    this.q(".mr-sum").innerHTML = P.length > 1 ? `<b>${nmText(nm)}</b> · ${span(nm / kn)} at ${kn} kn · ${P.length} waypoints` : "";
    list.innerHTML = P.length ? P.map((p, i) => {
      const l = i ? leg(P[i - 1], p) : null, c = this.checks[i - 1];
      return `${i ? `<div class="mr-leg" data-leg="${i}"><span>${north.text(l.brg, this.magvar, "°")} · ${nmText(l.nm)} · ${span(l.nm / kn)}</span>${here}="${i}" title="Insert a waypoint here" aria-label="Insert a waypoint between ${i} and ${i + 1}"${this.at === i ? ' aria-pressed="true"' : ""}>+</button><em class="mr-check"></em></div>` : ""}
      <div class="mr-pt${this.open === i ? " open" : ""}" data-i="${i}"><span class="mr-grip" title="Drag to change the order" aria-hidden="true">≡</span><button class="mr-main" aria-expanded="${this.open === i}"><i>${i + 1}</i><span><b>${esc(N[i])}</b><small>${fmtLat(p.lat)}&ensp;${fmtLon(p.lon)}</small>${this.outside(p) ? `<small class="bad">Outside ${esc(this.region.label)}: check the degrees</small>` : ""}</span></button><button class="icon" data-del aria-label="Remove ${i + 1}, ${esc(N[i])}" title="Remove">✕</button>
      ${this.open === i ? `<div class="mr-edit"><label>Name <input type="text" data-e="name" maxlength="40" value="${esc(p.name)}" placeholder="${esc(N[i])}"></label><label>Position <input type="text" data-e="pos" value="${esc(`${fmtLat(p.lat)} ${fmtLon(p.lon)}`)}" inputmode="text" autocapitalize="characters" spellcheck="false"></label><div class="rowbtns"><button data-up${i ? "" : " disabled"}>Move up</button><button data-down${i < P.length - 1 ? "" : " disabled"}>Move down</button><button data-see>Show on the map</button><button data-star>Save this waypoint</button>${i ? "" : "<button data-before>Insert before</button>"}</div></div>` : ""}</div>`; }).join("") : `<p class="hint">Type positions from a chart below, or add points on the map. No forecast is needed.</p>`;
    for (const b of list.querySelectorAll("[data-ins]")) b.onclick = () => { this.at = +b.dataset.ins; this.draw(); this.place(true); };
    for (const row of list.querySelectorAll(".mr-pt")) {
      const i = +row.dataset.i, on = (s, f) => { const b = row.querySelector(s); if (b) b.onclick = f; };
      on(".mr-main", () => { this.open = this.open === i ? -1 : i; this.draw(); }); on("[data-del]", () => this.remove(i)); on("[data-up]", () => this.move(i, i - 1)); on("[data-down]", () => this.move(i, i + 1)); on("[data-before]", () => { this.at = 0; this.draw(); this.place(true); });
      on("[data-see]", () => { this.show("map"); this.map.setView([P[i].lat, P[i].lon], Math.max(13, this.map.getZoom())); }); on("[data-star]", () => this.star(P[i], N[i]));
      const nm = row.querySelector("[data-e=name]"), pos = row.querySelector("[data-e=pos]"); if (!nm) continue;
      nm.onchange = () => this.change((Q) => { Q[i].name = readPts([{ ...Q[i], name: nm.value }])[0].name; });
      pos.onchange = () => { const v = readPosition(pos.value, P[i]); if (!v) { pos.value = `${fmtLat(P[i].lat)} ${fmtLon(P[i].lon)}`; return this.say("That position couldn't be read, so it stays as it was. Like this: 48 06.250 N 122 45.100 W"); } this.say(""); this.change((Q) => Object.assign(Q[i], v)); };
    }
    this.q("[data-do=undo]").disabled = !this.past.length; this.q("[data-do=redo]").disabled = !this.next.length; this.q("[data-do=empty]").disabled = !P.length; this.q(".mr-undo").hidden = !P.length && !this.past.length && !this.next.length; for (const k of ["gpx", "plan", "reverse"]) this.q(`[data-do=${k}]`).disabled = P.length < 2;
    this.picks(); this.bar(); if (this.on) this.chart(N); this.check(); this.go(); this.back(had);
  }
  // The list is made anew after each change: whoever goes by keyboard or VoiceOver stays on the button they were on, or on the row that took its place
  held() {
    const a = document.activeElement; if (!a || !this.el.contains(a)) return null; const row = a.closest(".mr-pt"), leg_ = a.closest("[data-ins]");
    if (row) return { i: +row.dataset.i, s: ["data-del", "data-up", "data-down", "data-see", "data-star", "data-before"].map((k) => `[${k}]`).find((k) => a.matches(k)) || (a.dataset.e ? `[data-e=${a.dataset.e}]` : ".mr-main") };
    return leg_ ? { ins: leg_.dataset.ins } : a.dataset.do === "undo" || a.dataset.do === "redo" ? { do: a.dataset.do } : null;
  }
  back(h) {
    if (!h || document.activeElement !== document.body && this.el.contains(document.activeElement) && !document.activeElement.disabled) return; const can = (b) => b && !b.disabled && b;
    if (h.do) return void (can(this.q(`[data-do=${h.do}]`)) || can(this.q(`[data-do=${h.do === "undo" ? "redo" : "undo"}]`)) || this.q(".mr-name")).focus({ preventScroll: true });
    if (h.ins) return void this.q(`[data-ins="${h.ins}"]`)?.focus({ preventScroll: true });
    const n = this.r.pts.length, i = Math.min(this.goTo_ ?? h.i, n - 1), row = this.q(`.mr-pt[data-i="${i}"]`); (row ? can(row.querySelector(h.s)) || row.querySelector(".mr-main") : this.f.am).focus({ preventScroll: true });
  }
  // Dragging a row by its handle, by finger or mouse
  sort() {
    const list = this.q(".mr-list");
    list.addEventListener("pointerdown", (e) => {
      const row = e.target.closest(".mr-grip")?.closest(".mr-pt"); if (!row) return; e.preventDefault(); const from = +row.dataset.i, rows = [...list.querySelectorAll(".mr-pt")], mid = rows.map((r) => { const b = r.getBoundingClientRect(); return b.top + b.height / 2; }), y0 = e.clientY; let to = from; row.setPointerCapture?.(e.pointerId); row.classList.add("held");
      const mv = (q) => { row.style.transform = `translateY(${q.clientY - y0}px)`; const y = mid[from] + q.clientY - y0; to = mid.filter((m, k) => k !== from && m < y).length; rows.forEach((r, k) => { r.classList.toggle("above", k !== from && k === (to < from ? to : -1)); r.classList.toggle("below", k !== from && k === (to > from ? to : -1)); }); };
      const up = (q) => { row.removeEventListener("pointermove", mv); row.removeEventListener("pointerup", up); row.removeEventListener("pointercancel", up); row.classList.remove("held"); row.style.transform = ""; for (const r of rows) r.classList.remove("above", "below"); if (q.type === "pointerup") this.move(from, to); };
      row.addEventListener("pointermove", mv); row.addEventListener("pointerup", up); row.addEventListener("pointercancel", up);
    });
  }
  chart(N) {
    this.g.clearLayers(); this.saved.clearLayers(); const P = this.r.pts, five = (q) => ({ lat: +q.lat.toFixed(6), lon: +q.lng.toFixed(6) }), stop = (e) => L.DomEvent.stop(e);
    const dot = (html, size) => L.divIcon({ className: "", html, iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
    for (const m of this.lib.marks) if (!P.some((p) => Math.abs(p.lat - m.lat) + Math.abs(p.lon - m.lon) < 1e-5)) L.marker([m.lat, m.lon], { icon: dot('<span class="mr-star">★</span>', 28), keyboard: false }).bindTooltip(`${esc(m.name)}<br><span style="opacity:.7">${this.touch() ? "tap" : "click"} to add it to the route</span>`).on("click", (e) => { stop(e); this.put(m, m.name); }).addTo(this.saved);
    if (P.length > 1) {
      const line = P.map((p) => [p.lat, p.lon]); L.polyline(line, { color: "#fff", weight: 7, opacity: 0.8, interactive: false }).addTo(this.g); this.lines = [];
      for (let i = 1; i < P.length; i++) { const seg = [line[i - 1], line[i]]; this.lines[i] = L.polyline(seg, { color: "#1d4e89", weight: 3.5, interactive: false }).addTo(this.g);
        L.polyline(seg, { color: "#000", opacity: 0, weight: 26 }).on("click", (e) => { stop(e); const at = this.at; this.at = nearestLeg(P, { lat: e.latlng.lat, lon: e.latlng.lng }).i; this.put({ lat: e.latlng.lat, lon: e.latlng.lng }); this.at = at != null ? at + 1 : null; this.draw(); this.place(); }).addTo(this.g); }
      // half-way along each leg, a handle to pull a new point out of it
      for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], px = this.map.latLngToLayerPoint([a.lat, a.lon]).distanceTo(this.map.latLngToLayerPoint([b.lat, b.lon])); if (px < 60) continue; const m = L.marker([(a.lat + b.lat) / 2, (a.lon + b.lon) / 2], { icon: dot('<span class="mr-mid">+</span>', 34), draggable: true, keyboard: false }).addTo(this.g);
        const add = (q) => { const at = this.at; this.at = i; this.put(five(q)); this.at = at != null ? at + 1 : null; this.draw(); this.place(); }; m.on("click", (e) => { stop(e); add(m.getLatLng()); }).on("drag", () => this.lines[i].setLatLngs([[a.lat, a.lon], m.getLatLng(), [b.lat, b.lon]])).on("dragend", () => add(m.getLatLng())); }
    }
    P.forEach((p, i) => {
      const m = L.marker([p.lat, p.lon], { icon: dot(`<span class="mr-dot">${i + 1}</span>`, 36), draggable: true, title: N[i], alt: `Waypoint ${i + 1}, ${N[i]}`, zIndexOffset: 500 }).addTo(this.g), box = document.createElement("div");
      box.className = "mr-pop"; box.innerHTML = `<b>${i + 1}. ${esc(N[i])}</b><span>${fmtLat(p.lat)}<br>${fmtLon(p.lon)}</span><div><button data-p="edit">Edit</button><button data-p="del">Remove</button></div>`; m.bindPopup(box, { closeButton: false, offset: [0, -8] });
      box.querySelector("[data-p=del]").onclick = () => this.remove(i); box.querySelector("[data-p=edit]").onclick = () => { this.open = i; this.drop(false); this.draw(); this.show("plan"); this.q(`.mr-pt[data-i="${i}"]`)?.scrollIntoView({ block: "center" }); };
      m.on("drag", () => { const q = m.getLatLng(); if (i) this.lines[i]?.setLatLngs([[P[i - 1].lat, P[i - 1].lon], q]); if (i < P.length - 1) this.lines[i + 1]?.setLatLngs([q, [P[i + 1].lat, P[i + 1].lon]]); }).on("dragend", () => this.change((Q) => Object.assign(Q[i], five(m.getLatLng()))));
    });
    this.tint(); if (!this.zoomed) { this.zoomed = true; this.map.on("zoomend", () => this.on && this.chart(this.names())); }
  }
  tint() { this.checks.forEach((c, i) => this.lines?.[i + 1]?.setStyle({ color: c.bad.length ? "#b3261e" : "#1d4e89", dashArray: c.bad.length ? "8 6" : null })); }
  async check() {
    const turn = (this.turn = (this.turn || 0) + 1), P = this.r.pts.map((p) => ({ ...p })); if (P.length < 2 || !this.on) return; let R; try { R = await this.charts(); } catch { this.checks = []; this.q(".mr-sum").insertAdjacentHTML("beforeend", `<br><span class="hint warn">The charts couldn't be loaded: the legs aren't checked.</span>`); return; }
    if (turn !== this.turn) return; this.checks = checkLegs(R, P, this.limits()); let bad = 0;
    this.checks.forEach((c, i) => { const el = this.q(`.mr-leg[data-leg="${i + 1}"] .mr-check`); if (c.bad.length) bad++; if (el) { el.textContent = [...c.bad, ...c.note].join("; "); el.classList.toggle("bad", !!c.bad.length); } }); this.tint();
    const old = this.q(".mr-sum .mr-tell"); old?.remove(); this.q(".mr-sum").insertAdjacentHTML("beforeend", `<div class="mr-tell ${bad ? "bad" : "hint"}">${bad ? `Look at ${bad === 1 ? "one leg" : `${bad} legs`}, marked in red below` : "Nothing found in the way on the charts here. Look along it yourself too."}</div>`);
  }
  ready() { if (this.r.pts.length > 1) return true; this.say("A route needs two waypoints or more."); return false; }

  // ---- the library
  // Kept as it's drawn: from the second waypoint on, every change goes to the library too. Undo takes it back there as well; New begins another.
  keep() {
    if (this.r.pts.length < 2) return; const L_ = this.lib.routes, old = this.r.from && L_.find((r) => r.id === this.r.from), one = { name: this.title().slice(0, 60), pts: readPts(this.r.pts.map((p, i) => ({ ...p, name: this.names()[i] }))), knots: this.r.knots }, same = (a, b) => JSON.stringify([a.name, a.pts, a.knots]) === JSON.stringify([b.name, b.pts, b.knots]);
    if (old && same(old, one)) return; if (!old && L_.length >= MOST.routes) return this.say(`The Library holds ${MOST.routes} routes, so this one isn't kept there: delete one you don't need.`);
    if (old) Object.assign(old, one, { saved: Date.now() }); else L_.unshift({ id: (this.r.from ||= this.id()), ...one, saved: Date.now() });
    if (this.storeLib()) this.changed?.();
  }
  star(p, name) { if (this.lib.marks.some((m) => Math.abs(m.lat - p.lat) + Math.abs(m.lon - p.lon) < 2e-5)) return this.say("That waypoint is already saved."); if (this.lib.marks.length >= MOST.marks) return this.say("The library is full of waypoints: delete some first."); this.lib.marks.push({ id: this.id(), name, lat: p.lat, lon: p.lon, saved: Date.now() }); if (this.storeLib()) { this.changed?.(); this.picks(); this.say(`“${name}” is saved as a waypoint.`); } }
  // Every waypoint gone, the name and speed kept. Undo has them back at once, so it doesn't ask first.
  empty() { const n = this.r.pts.length; if (!n) return; this.open = -1; this.at = null; this.change((P) => P.splice(0)); this.place(); this.say(`${n === 1 ? "The waypoint is" : `All ${n} waypoints are`} cleared. Undo brings ${n === 1 ? "it" : "them"} back.`); }
  // (the one before is in the library, and Undo brings it back here)
  clear() { this.load({ name: "", pts: [], id: null, knots: this.r.knots }); this.say("A new route. The last one is in the Library."); }
  // (named in the Library while it's open here)
  rename(n) { this.r.name = n; this.q(".mr-name").value = n; this.store(); }
  load(r) { this.open = -1; this.at = null; this.change(() => { this.r.pts = readPts(r.pts); this.r.name = r.name; this.r.from = r.id; if (r.knots) this.r.knots = r.knots; }); this.q(".mr-name").value = r.name; this.q(".mr-kn input").value = this.r.knots; this.place(); if (r.pts.length) this.fit(); }
  picks() {
    const all = this.places(), M = this.lib.marks, group = (t, l, k) => (l.length ? `<optgroup label="${t}">${l.map((p, i) => `<option value="${k + i}">${esc(p.name)}</option>`).join("")}</optgroup>` : ""), H_ = all.filter((p) => p.kind === "place"), V = all.filter((p) => p.kind === "via"); this.pick = [...M, ...H_, ...V];
    this.q(".mr-pick").innerHTML = `<option value="">Choose…</option>${group("Saved waypoints", M, 0)}${group("Harbors", H_, M.length)}${group("Waypoints to pass", V, M.length + H_.length)}`;
  }
  bring(text) {
    const had = new Set(this.lib.routes.map((r) => r.id));
    let g; try { g = readGpx(text); } catch (e) { return this.say(`That file couldn't be read: ${e.message}.`); }
    const far = g.routes.filter((r) => r.pts.every((p) => this.outside(p))).length, bad = `${g.skipped.slice(0, 3).map((q) => ` “${q.name}” wasn't taken: ${q.why}.`).join("")}${g.skipped.length > 3 ? ` ${g.skipped.length - 3} more weren't taken either.` : ""}${g.badMarks ? ` ${g.badMarks === 1 ? "One waypoint" : `${g.badMarks} waypoints`} had no position that can be read.` : ""}`; const n = merge(this.lib, g, () => this.id()); if (!this.storeLib()) return; this.changed?.(); this.draw();
    { const fresh = this.lib.routes.filter((r) => !had.has(r.id)), one = fresh.length === 1 ? fresh[0] : g.routes.length === 1 ? this.lib.routes.find((r) => r.pts.length === g.routes[0].pts.length && r.pts.every((p, i) => Math.abs(p.lat - g.routes[0].pts[i].lat) < 2e-5 && Math.abs(p.lon - g.routes[0].pts[i].lon) < 2e-5)) : null; if (one && !far && !g.skipped.length) { this.load(one); return this.say(`${fresh.length ? `Opened “${one.name}”, and kept it in the library.` : `That route is in the library already, as “${one.name}”: it's open now.`}${bad}${g.tracks ? " Tracks were left out." : ""} Now see how it does on the forecast, or find a better route.`); } }
    const s = (k, w) => `${k} ${w}${k === 1 ? "" : "s"}`; this.say(n.routes || n.marks ? `Added ${s(n.routes, "route")} and ${s(n.marks, "waypoint")}.${bad}${far ? ` ${s(far, "route")} outside ${this.region.label}.` : ""}${g.tracks ? " Tracks were left out." : ""}` : g.routes.length || g.marks.length ? `Everything ${bad ? "else " : ""}in that file is here already.${bad}` : bad ? `Nothing was added.${bad}` : g.tracks ? "That file has only a recorded track, no route or waypoints." : "There are no routes or waypoints in that file.");
  }

  // ---- out of here
  gpx() { if (!this.ready()) return; const N = this.names(), P = this.r.pts, t = this.title(); this.save(`${plain(t).replace(/[^\w-]+/g, "_") || "Route"}.gpx`, gpxText({ title: t, desc: "Made by hand: not for navigation.", points: P.map((p, i) => ({ ...p, name: `${String(i + 1).padStart(2, "0")} ${N[i]}`, desc: i ? `${north.text(leg(P[i - 1], p).brg, this.magvar)} ${leg(P[i - 1], p).nm.toFixed(1)} nm from ${i}` : "Start" })) })); }
  // To steer by. → the plan's text, null if there's nothing to follow, undefined if it was thought better of
  async pack() {
    if (this.r.pts.length < 2) return null; const R = await this.charts(), W = this.limits(), C = checkLegs(R, this.r.pts, W), bad = C.map((c, i) => (c.bad.length ? `<li>${i + 1} to ${i + 2}: ${esc(c.bad.join("; "))}</li>` : "")).join("");
    if (bad && !(await this.ask("Follow it as it is?", `<p>On the charts here:</p><ul>${bad}</ul><p>The guidance will warn as you come to these, but it steers along the route you drew.</p>`, "Follow it"))) return undefined;
    const S = this.shut(R); return JSON.stringify(packRoute({ id: `m-${this.id()}`, title: this.title(), region: this.region.region, tz: this.region.tz, magvar: this.magvar, pts: this.r.pts, names: this.names(), knots: this.r.knots, R, shutAt: (k) => S[k], app: this.version() }));
  }
}
