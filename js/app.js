// Sail Router Explorer: the page. Settings → data check (newer runs? download only what's needed) → routing in
// workers (pool.js) → the route on the chart, a timeline of the conditions along it, tables, exports.

import { Pool } from "./pool.js?v=20270102055014";
import { BUILTIN, parsePolar, isSailOverlay } from "./polars.js?v=20270102055014";
import { planningChart, bailouts, reportPage, routePanels, fitZoom } from "./report.js?v=20270102055014";
import { FieldOverlay, curColour, barbIcon } from "./overlay.js?v=20270102055014";
import { FlowOverlay } from "./flow.js?v=20270102055014";
import { ways, compare, recommend, sideBySide, pairRows, apart, widest, quant, Z } from "./compare.js?v=20270102055014";
import { rng, loadWindSource, sampleSource } from "./env.js?v=20270102055014";
import { Projection } from "./geo.js?v=20270102055014";
import { BUOY, checkDays, observed, around, score } from "./check.js?v=20270102055014";
import { sunTimes, moonPhase, moonTimes } from "./sun.js?v=20270102055014";
import { sailTable, sailsFor, sailSpells, dressFor, mainAlone } from "./sails.js?v=20270102055014";
import { arrivals, odds, shares, windLines, windBand, laterSooner, slot, runSpans, legsCurve } from "./charts.js?v=20270102055014";
import { ENGINE, pickLegs } from "./legs.js?v=20270102055014";
import { against, wayText } from "./renewal.js?v=20270102055014";
import { gatesOn, gateOdds, gateStations, gateSVG, gateName } from "./gates.js?v=20270102055014";
import { loadRegions, staticUrl, cacheUrl, openStore, api, tileUrl, APP, BASE } from "./region.js?v=20270102055014";
import { startApp, shareFile, getPosition } from "./native.js?v=20270102055014";
import { packPlan, planNotes, placesOn } from "./underway.js?v=20270102055014";
import { packVoyage } from "./voyage.js?v=20270102055014";
import { landmarkList, nearestMark, routeNames, gpxText, plain } from "./names.js?v=20270102055014";
import { instruments, gustAboard } from "./sail.js?v=20270102055014";
import { SETTINGS, writePassage, readPassage, settingsFor, samePlace } from "./passage.js?v=20270102055014";
import { cycMs, overlaps, missingLeads, pickRun, stale as tooOld, windSlots, chainOf, hereChain, isNewer } from "./runs.js?v=20270102055014";
import { LIVE, LNM_HELPER } from "./config.js?v=20270102055014";
import { Clock, zoneTag, zoneNote, inCanada, canadaPart } from "./clock.js?v=20270102055014";
import { NoGo } from "./nogo.js?v=20270102055014";
import { ManualRoute, packRoute } from "./manual.js?v=20270102055014";
import { leg as straight } from "./coords.js?v=20270102055014";
import { PaperChart } from "./paperchart.js?v=20270102055014";
import { fetchChs } from "./chs.js?v=20270102055014";
import { Labels } from "./labels.js?v=20270102055014";
import { panel, dialKey } from "./panel.js?v=20270102055014";
import { north } from "./north.js?v=20270102055014";
import { isBackup, pack, unpack, addPassages, addLibrary, MOST as BACKUP_MOST } from "./backup.js?v=20270102055014";
import { readLibrary } from "./library.js?v=20270102055014";
import { Shelf } from "./shelf.js?v=20270102055014";
import { tripKey, newId, mark, nameOf, newest, mainRun, dayText, timeText, writeRun, readRunFile, together, partsOf } from "./trips.js?v=20270102055014";
import { LibraryView } from "./libraryview.js?v=20270102055014";
import { against as setAgainst, pieces as trackPieces, figures as trackFigures, writeGpx, nameOfId } from "./tracks.js?v=20270102055014";
import { RouteEdit, sameLine, sameEnds, legFaults } from "./editroute.js?v=20270102055014";
import { AROUND, AROUND_VERSION, readAround } from "./around.js?v=20270102055014";
import { hardest, hardestText, askAt, shelters, digest, turnBackLines, turnBackTable, watchCard } from "./handover.js?v=20270102055014";
import { crossings, highNear, highest, fetchHilo, under, floorFt } from "./bridges.js?v=20270102055014";
import { along as noticesAlong, gather as gatherNotices, noMail, stale as noticesOld, PAGE as LNM, SOURCE as LNM_FILES } from "./notices.js?v=20270102055014";
import { NoticeView } from "./noticeview.js?v=20270102055014";
import { places as pilotPlaces, pilotAlong, PAGE as PILOT_PAGE, pdf as pilotPdf } from "./pilot.js?v=20270102055014";
import { KNOWN, search } from "./find.js?v=20270102055014";
import { BridgeView } from "./bridgeview.js?v=20270102055014";
import { Ships } from "./ships.js?v=20270102055014";
import { verdict, proof, bends, HERS, hersFrom } from "./verdict.js?v=20270102055014";
import { readPosition } from "./coords.js?v=20270102055014";
import { KINDS, FT, shutGrid, closedAreas } from "./avoid.js?v=20270102055014";

const $ = (id) => document.getElementById(id);
// The region being planned (data/static/<id>/region.json), set at the start; its time zone, magnetic
// variation (°E) and clock. Changing region reloads the page.
let REGION, TZ, MAGVAR, clock;
// British Columbia: Canada's models and charts. What each of the ensemble, current and swell models is called here; whose current predictions these are
const inBC = () => REGION.domain === "bc", modelName = (id) => REGION.names?.[id] || { refs: "REFS", roms: "ROMS", ww3: "WaveWatch III" }[id];
const seers = () => (inBC() ? "NOAA's and the Canadian Hydrographic Service's" : "NOAA's");
const KT = 1.943844, NM = 1.852;
const REGION_KEY = "salishRouter.region";
let STORE = "salishRouter.v1";             // settings, kept per region
const state = { gen: 0, catalog: null, places: [], polars: { ...BUILTIN }, pool: new Pool(), result: null, cfg: null, sweep: null, sens: null, layers: {}, busy: false, custom: {} };
addEventListener("sre-rest", () => state.pool.trim());                // (covered by the app's Underway screen: its memory is better left to the guidance)

// ---------------------------------------------------------------- formatting
const fmtT = (t, o = {}) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false, ...o }).format(new Date(t)) + (shifts() ? ` ${zoneTag(TZ, t)}` : "");
// The clock a time is on: a plan's times all say it where the clocks change on the way, and otherwise the headings do
const zn = (t) => zoneTag(TZ, t ?? state.result?.t0 ?? (departMs() || Date.now())), shifts = () => { const r = state.result; return !!(r?.ok && r.t1) && zoneTag(TZ, r.t0) !== zoneTag(TZ, r.t1); };
fmtT.zone = () => (shifts() ? "" : zn());
// Said with a plan that touches British Columbia, or one on its clock, when Washington's reads differently
const borderNote = (r) => (TZ === "America/Vancouver" || (r?.pts || []).some((p) => inCanada(p.lat, p.lon)) ? zoneNote(TZ, r.t0) : "");
const fmtD = (t) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric" }).format(new Date(t));
const fmtDur = (h) => { if (h == null || !isFinite(h)) return "–"; const m = Math.round(h * 60); return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`; };
const dir = (d) => north.text(d, MAGVAR, "°");      // (every direction carries its letter, and goes by the same north as the courses)
const from = (u, v) => (Math.atan2(-u, -v) * 180 / Math.PI + 360) % 360;
const toward = (u, v) => (Math.atan2(u, v) * 180 / Math.PI + 360) % 360;
const dm = (x, pos, neg) => { const a = Math.round(Math.abs(x) * 6000), d = Math.floor(a / 6000), m = (a % 6000) / 100; return `${d}°${m.toFixed(2).padStart(5, "0")}′${x >= 0 ? pos : neg}`; };
const latlon = (la, lo) => `${dm(la, "N", "S")} ${dm(lo, "E", "W")}`;
// "1.4 kn flood, favorable +1.2" — the tide's phase and what it does for the boat
const curKt = (p) => (p.noCur ? NaN : Math.hypot(p.cu || 0, p.cv || 0) * KT);
const curText = (p, short = false) => {
  if (p.noCur) return "no data";
  const kt = Math.hypot(p.cu || 0, p.cv || 0) * KT;
  if (kt < 0.2) return short ? "slack" : "slack (under 0.2 kn)";
  const ph = p.curPhase && p.curPhase !== "slack" ? ` ${p.curPhase}` : "";
  const fav = p.curFav === "favorable" ? `favorable +${f1(p.curAlong)}` : p.curFav === "unfavorable" ? `unfavorable ${f1(p.curAlong)}` : p.curFav === "cross" ? "across the course" : "";
  return short ? `${f1(kt)}${ph}, ${fav.replace("across the course", "cross")}` : `${f1(kt)} kn${ph} toward ${dir(toward(p.cu, p.cv))} · ${fav}`;
};
const f1 = (x) => (x == null || !isFinite(x) ? "–" : x.toFixed(1));
const f0 = (x) => (x == null || !isFinite(x) ? "–" : Math.round(x).toString());
// Date-and-time boxes hold the region's local time (not this computer's).
const localInput = (t) => clock.input(t);
const timeOf = (id) => clock.parse($(id).value);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// A progress line from a running action; ignored once Stop (or a new action) has superseded it.
let progressGen = 0;
function progress(msg) { if (progressGen === state.gen) { $("status").setAttribute("aria-live", "off"); status(msg, true); } }      // (a count going up isn't read out, only what comes after)
function status(msg, busy = false) { const s = $("status"); if (!busy) s.setAttribute("aria-live", "polite"); s.textContent = msg; s.classList.toggle("busy", busy);
  if (/newer version of this page/.test(msg)) { const b = document.createElement("button"); b.type = "button"; b.className = "ghost"; b.textContent = "Reload"; b.onclick = () => location.reload(); s.append(" ", b); } }

// ---------------------------------------------------------------- settings
const FIELDS = ["from", "to", "boat", "eff", "tackS", "minAws", "kite", "motor", "motorSail", "motorKn", "fuelGph", "motorTws", "motorVmg", "motorSog", "motorBelow", "motorFaster", "mWindOn", "mVmgOn", "mSogOn", "mBelowOn", "mFasterOn", "weather", "quarter", "windUse", "steadyKn", "windOrder", "swellMode", "curMode", "smooth", "clearNm", "minDepth", "closedAreas", "maxGust", "maxCur", "airFt", "dtMin", "legGain", "legMax", "avoidDanger", "steady", "hold", "swStep", "swBy", "goal", "autoSens", "dayArrive", "dayMargin", "dayLeave", "dsStep", "dsBy", "dsMaxNm", "dsMinNm", "dsMaxH", "dsReturn", "refs", "mcMethod", "mcN", "mcRuns", "mcEddy", "gateKn", "mcCentre", "mcWeights", "mcL", "mcTau"];
// Points put on the map are in the lists only while the passage uses them: change From to a harbor and its point is gone from the lists too. (One to keep
// is saved among your own waypoints, in Build a route.) After the change is through: some come in several steps
let sweeping = 0;
function sweepPoints() {
  clearTimeout(sweeping); sweeping = setTimeout(() => {
    const L_ = [$("from"), $("to"), ...document.querySelectorAll(".via select")], used = new Set(L_.map((s) => s.value)), gone = Object.keys(state.custom).filter((id) => !used.has(id)); if (state.busy || !gone.length) return;
    for (const id of gone) delete state.custom[id];
    for (const s of L_) placeOptions(s, s.value); save();
  }, 300);
}
function save() {
  if (state.viewing) return;                                       // (a kept trip's settings are only shown: yours stay as they were)
  sweepPoints();
  const s = { v022: true, v047: true, v056: true, v080: true, v094: true, v095: true, v0921: true, mode: load().mode, folded: load().folded, vias: viaValues(), custom: state.custom };
  for (const f of FIELDS) { const el = $(f); s[f] = el.type === "checkbox" ? el.checked : el.value; }
  { const t = state.dep0 == null ? load().leave : departMs(); s.leave = Number.isFinite(t) && t !== state.dep0 ? t : null; }      // (a departure you chose, not the one it opens with)
  try { localStorage.setItem(STORE, JSON.stringify(s)); localStorage.setItem(BOAT_KEY, JSON.stringify(Object.fromEntries(HERS.map((f) => [f, s[f]])))); } catch { /* private window */ }
}
// The boat's own facts and her skipper's limits (verdict.js: HERS) go from region to region
const BOAT_KEY = "sre.boat";
function hers(s) {
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const kept = read(BOAT_KEY); if (kept) return kept;
  const R0 = [...$("region").options].map((o) => `salishRouter.v1${o.value === "salish-sea" ? "" : `.${o.value}`}`).filter((k) => k !== STORE).map(read).filter(Boolean);
  return R0.length ? hersFrom(s, R0) : {};
}
function load() { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } }

// ---------------------------------------------------------------- places
const NOW = { "p:Sucia Island (Fossil Bay)": "p:Sucia Island (Echo Bay)" };      // (a harbor moved since a browser remembered it)
function placeOptions(sel, value) {
  value = NOW[value] || value;
  const h = [], C = Object.entries(state.custom);
  h.push(`<optgroup label="Harbors">${state.places.filter((p) => p.kind === "place").map((p) => `<option value="${esc(p.id)}">${esc(p.name)}${p.edited ? " ✎" : ""}</option>`).join("")}</optgroup>`);
  h.push(`<optgroup label="Waypoints to pass">${state.places.filter((p) => p.kind === "via").map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</optgroup>`);
  if (C.length) h.push(`<optgroup label="Map points">${C.map(([id, p]) => `<option value="${esc(id)}">${esc(p.name)}</option>`).join("")}</optgroup>`);
  sel.innerHTML = (value === "" ? '<option value="">Choose…</option>' : "") + h.join("");      // ("": none yet, after Clear plan)
  if (value != null) sel.value = value;
}
function place(id) { return state.custom[id] || state.places.find((p) => p.id === id); }
function viaValues() { return [...document.querySelectorAll(".via select")].map((s) => s.value); }
function addVia(v) {
  const d = document.createElement("div");
  d.className = "via";
  d.innerHTML = `<span class="hint">via</span><select aria-label="Waypoint to pass"></select><button class="icon" title="Remove" aria-label="Remove this waypoint">✕</button>`;
  $("vias").append(d);
  placeOptions(d.querySelector("select"), v || state.places.find((p) => p.kind === "via")?.id);
  d.querySelector("button").onclick = () => { d.remove(); save(); drawWaypoints(); };
  d.querySelector("select").onchange = () => { save(); drawWaypoints(); };
}
// A row that does something when clicked does it by the keyboard too
function rowsDo(rows, fn) { for (const tr of rows) { tr.tabIndex = 0; tr.onclick = () => fn(tr); tr.onkeydown = (e) => { if (e.target === tr && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); fn(tr); } }; } }
// (with no finish chosen, only the start, so that nothing is planned to a place meant to be passed; all: those to pass too, to draw)
function waypoints(all = false) {
  return ($("to").value || all ? [$("from").value, ...viaValues(), $("to").value] : [$("from").value]).map(place).filter(Boolean).map((p) => ({ lat: p.lat, lon: p.lon, name: p.name, ...(p.kind === "via" ? { pass: true } : {}) }));      // (pass: a named passage, gone through by its channel, not a spot to touch)
}

// The label by the tabs: always of the plan on show
function chip(r) {
  const n = (w) => esc((w?.name || "").split(" (")[0]), w = placesOf(r); $("planChip").innerHTML = !r?.ok ? "" : `Plan: <b>${r.mine?.name && !r.edited?.base ? esc(r.mine.name) : `${n(w[0])} → ${n(w.at(-1))}`}</b>${r.mine && !r.edited?.base ? ", your route" : r.edited?.base ? ", edited by you" : ""} · ${fmtT(r.t0)} ${fmtD(r.t0)}`;
}
// The places a plan was made for: the form may have been changed since
const placesOf = (r) => (state.guideOf?.r === r && state.guideOf.wps) || waypoints();

// ---------------------------------------------------------------- waypoint names
// Waypoints are lettered (A, B, C… between the start and the finish) and described by the nearest named
// place: a harbor or passage from the lists, or a NOAA current station's name (its landmark).
const letter = (i) => (i < 26 ? String.fromCharCode(65 + i) : `A${String.fromCharCode(65 + i - 26)}`);
const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
function landmark(lat, lon) {
  const m = nearestMark(state.landmarks || [], lat, lon); if (!m) return "";
  return m.d < 0.3 || m.water ? `off ${m.name}` : `${f1(m.d)} nm ${COMPASS[Math.round(m.brg / 22.5) % 16]} of ${m.name}`;
}
async function loadLandmarks() {
  let st = []; try { st = (await fetch(staticUrl(REGION.region, "currents.json")).then((r) => r.json())).stations; } catch { /* the lists alone */ }
  state.landmarks = landmarkList(state.places, st);
}
// The names of a route's turns, start and finish included: "Cattle Pt 0.5 NW" (names.js)
const turnsOf = (r) => (r.simple?.turns?.length ? r.simple.turns : [r.pts[0], r.pts.at(-1)]);
const turnNames = (r) => r.mine && r.mine.points.length === turnsOf(r).length ? r.mine.points.map((p) => p.name) : routeNames(state.landmarks || [], turnsOf(r), r.asked || r.mine?.points || placesOf(r));

// ---------------------------------------------------------------- map
let map;
// The longest of 1, 2, 3 or 5 (tens, tenths…) that fits
const roundNm = (nm) => { const p = 10 ** Math.floor(Math.log10(nm)), d = nm / p; return +((d >= 5 ? 5 : d >= 3 ? 3 : d >= 2 ? 2 : 1) * p).toPrecision(1); };
function initMap() {
  map = L.map("map", { zoomControl: true, attributionControl: true, minZoom: 5, maxZoom: 17 }).setView([REGION.home.lat, REGION.home.lon], REGION.home.zoom);
  if (PHONE.matches) map.attributionControl.setPrefix(false);
  window.salishMap = map;                                        // (for debugging from the console)
  // Chart tiles come from this same server by its other name (localhost / 127.0.0.1): a browser opens only six
  // connections to a name, and a new area's slow tiles would otherwise hold up the forecasts and places.
  const T = `${location.protocol}//${location.hostname === "localhost" ? "127.0.0.1" : "localhost"}:${location.port}`;
  const layer = (src, o) => { const l = L.tileLayer("", o); l.getTileUrl = (c) => (LIVE ? "" : T) + tileUrl(src, c.z, c.x, c.y); return l; };
  const noaa = layer("noaa", { maxNativeZoom: 16, maxZoom: 17, attribution: "Charts: NOAA Chart Display Service: depths in feet (not for navigation)" });
  const enc = layer("enc", { maxNativeZoom: 16, maxZoom: 17, attribution: "NOAA ENC Online: depths in meters (not for navigation)" });
  const chs = layer("chs", { maxNativeZoom: 16, maxZoom: 17, attribution: "Canadian Hydrographic Service: depths in meters (not for navigation). Contains information licensed under the Open Government Licence – Canada" });
  const ocean = layer("esri-ocean", { maxNativeZoom: 13, maxZoom: 17, attribution: "Esri, GEBCO, NOAA, Garmin, HERE" });
  const osm = layer("osm", { maxZoom: 17, attribution: "© OpenStreetMap contributors" });
  // from the start: a plain map of the sea until you zoom in, then the chart (which NOAA draws only coarsely when it's small)
  const mix = L.layerGroup([layer("esri-ocean", { maxZoom: 11, attribution: "Esri, GEBCO, NOAA, Garmin, HERE" }), layer("noaa", { minZoom: 12, maxNativeZoom: 16, maxZoom: 17, attribution: inBC() ? "" : "NOAA charts, depths in feet (not for navigation)" }), ...(inBC() ? [layer("chs", { minZoom: 12, maxNativeZoom: 16, maxZoom: 17, attribution: "Charts: NOAA (feet), Canadian Hydrographic Service (meters) under the Open Government Licence – Canada; not for navigation" })] : [])]);
  state.windLayer = new FieldOverlay("wind"); state.curLayer = new FieldOverlay("current");
  state.flowLayer = new FlowOverlay();
  state.windLayer.other = state.curLayer; state.curLayer.other = state.windLayer;
  // a chart drawn here in the manner of a printed one, with the sea map where nothing is charted
  const paper = new PaperChart(staticUrl(REGION.region, "paper")), printed = L.layerGroup([layer("esri-ocean", { maxNativeZoom: 13, maxZoom: 17, attribution: "Esri, GEBCO, NOAA, Garmin, HERE" }), paper]);
  state.paper = paper;
  const depths = L.control({ position: "topright" }); { const u = depths; u.onAdd = () => { const b = L.DomUtil.create("button", "chart-unit"); L.DomEvent.disableClickPropagation(b); const say = () => { b.textContent = `Depths: ${paper.options.unit}`; }; say(); b.onclick = () => { paper.units(paper.options.unit === "feet" ? "fathoms" : "feet"); say(); }; return b; };
    map.on("baselayerchange", (e) => { if (e.layer !== printed) return void u.remove(); u.addTo(map); if (map.getZoom() < 8) map.setZoom(8); }); paper.on("tileerror", (e) => status(`Part of the paper-style chart couldn't be loaded: ${e.error.message}`)); }
  const bases = { ...(inBC() ? {} : { "Paper-style chart, drawn here": printed }), "Sea map, chart when zoomed in": mix, "NOAA chart, paper-like (feet)": noaa, "NOAA ENC (meters)": enc, ...(REGION.region !== "hawaii" ? { "Canadian ENC (meters)": chs } : {}), "Ocean": ocean, "OpenStreetMap": osm };
  // the chart drawn here to begin with, where there is one: its pieces are ours and small, so it's there at once. Another choice is remembered
  let base = null; try { base = bases[localStorage.getItem(`sre.base.${REGION.region}`)]; } catch { /* private window */ } base ??= inBC() ? mix : printed; base.addTo(map);
  map.on("baselayerchange", (e) => { try { localStorage.setItem(`sre.base.${REGION.region}`, e.name); } catch { /* */ } });
  L.control.layers(bases, { "Current as still arrows, not streaks": state.curLayer }, { position: "topright" }).addTo(map); if (base === printed) depths.addTo(map);
  // The Wind and Current buttons: either, both or neither (remembered)
  let on = ["wind", "current"]; try { on = JSON.parse(localStorage.getItem("sre.fields")) || on; } catch { /* private window */ }
// The current is drawn one way at a time: moving streaks, or still arrows when the layers menu says so (remembered)
  let still = false, own = false; try { still = localStorage.getItem("sre.still") === "1"; } catch { /* */ }
  const put = (l, yes) => { if (yes) l.addTo(map); else l.remove(); };
  const show = (what, yes) => {
    own = true;                                                        // (these changes are ours, not a tick in the menu)
    if (what === "wind") put(state.windLayer, yes); else { put(state.flowLayer, yes && !still); put(state.curLayer, yes && still); }
    own = false; document.querySelector(`[data-field=${what}]`).setAttribute("aria-pressed", yes);
  };
  const keep = () => { try { localStorage.setItem("sre.still", still ? "1" : "0"); localStorage.setItem("sre.fields", JSON.stringify([...document.querySelectorAll("[data-field][aria-pressed=true]")].map((x) => x.dataset.field))); } catch { /* */ } };
  map.on("overlayadd overlayremove", (e) => { if (own || e.layer !== state.curLayer) return; still = e.type === "overlayadd"; show("current", true); keep(); });
  for (const w of ["wind", "current"]) show(w, on.includes(w));
  for (const b of document.querySelectorAll("[data-field]")) b.onclick = () => { show(b.dataset.field, b.getAttribute("aria-pressed") !== "true"); keep(); fieldKey(); requestField(); };
  map.on("overlayadd overlayremove", () => { fieldKey(); requestField(); state.windLayer._map && state.windLayer._draw(); state.curLayer._map && state.curLayer._draw(); });
  map.on("moveend", () => requestField());
  new ResizeObserver(() => map.invalidateSize({ animate: false })).observe($("map"));      // (its keys, below it on smaller windows, come and go)
  // the scale in nautical miles, like every distance here
  const bar = L.control.scale({ imperial: true, metric: false }); bar._updateImperial = function (m) { const v = roundNm(m / 1852); this._updateScale(this._iScale, `${v} nm`, v / (m / 1852)); }; bar.addTo(map);
  // names of waters, islands and harbors, on the maps that have none of their own; a harbor's name can be tapped while adding points by hand
  state.labels = new Labels(map, REGION.region, () => (map.hasLayer(mix) ? 11 : map.hasLayer(ocean) ? 13 : map.hasLayer(printed) ? 7 : 0), (p) => { const m = state.manual; if (!m?.on && !state.picking && !state.nogo?.drawing) { tapped({ latlng: L.latLng(p.lat, p.lon) }); return true; } if (!m?.on || !m.dropping) return false; m.put(p, p.name); return true; }, () => map.hasLayer(printed));
  state.layers.wps = L.layerGroup().addTo(map);
  state.layers.route = L.layerGroup().addTo(map);
  state.layers.alt = L.layerGroup().addTo(map);
  state.layers.boat = L.layerGroup().addTo(map);
  // bridges and wires, each with its clearance hour by hour (bridgeview.js)
  state.bridgeView = new BridgeView({ L, map, esc, stop: () => { state.noticeView?.close(); state.pilotView?.close(); state.warnView?.close(); }, fmtT: (t) => fmtT(t), fmtH: (t) => fmtT(t, { weekday: undefined }), mast: () => +$("airFt").value / FT, when: () => { if (!state.result?.ok) return null; const t = departMs(); return state.fieldT || (Number.isFinite(t) ? t : null); }, passing: () => (state.result?.ok ? bridgesOn(state.result) : null), place: (p) => byWhere(p) });
  // ships by AIS (ships.js): off until switched on, and remembered. The iPhone app has its own, on Underway's Chart page
  $("shipsBtn").hidden = APP; if (!APP) {
    state.ships = new Ships({ L, map, esc, dir, said: () => srcTag(), seen: () => $("map").offsetHeight > 0 && getComputedStyle($("map")).visibility !== "hidden", busy: () => state.picking || state.nogo?.drawing || state.manual?.on && state.manual.dropping });
    const set = (yes) => { $("shipsBtn").setAttribute("aria-pressed", yes); state.ships.turn(yes); }; let was = false; try { was = localStorage.getItem("sre.ships") === "1"; } catch { /* */ } map.whenReady(() => set(was));
    $("shipsBtn").onclick = () => { set(!state.ships.on); try { localStorage.setItem("sre.ships", state.ships.on ? "1" : "0"); } catch { /* */ } };
  }
  map.on("click", (e) => { if (state.picking) pickAt(e.latlng); else tapped(e); });
  let open = false; map.on("preclick", () => { open = !!document.querySelector(".leaflet-popup"); }); map.on("dblclick movestart", () => clearTimeout(tapWait));
  // A tap on the open chart while planning: make it the start, a place to pass or the finish. (Not on a route, a pin or a mark, nor while something's being drawn or worked out)
  let tapWait = 0; const tapped = (e) => {
    clearTimeout(tapWait); const c = document.body.classList; if (open || state.busy || state.edit?.on || state.nogo?.drawing || c.contains("mode-where") || c.contains("mode-manual") || e.originalEvent?.target?.closest?.(".leaflet-interactive, .leaflet-control")) return;
    tapWait = setTimeout(() => putHere(e.latlng), 260);                    // (a double tap zooms)
  };
  state.nogo = new NoGo({ map, el: $("nogoList"), hint: $("maphint"), key: `sre.nogo.${REGION.region}`, region: REGION.region, box: () => REGION.bbox, touch: () => PHONE.matches, show: (v) => view(v), changed: () => { if (state.places) { sums(); stale(); } shadeShut(); } });
  for (const b of document.querySelectorAll("[data-nogo]")) b.onclick = () => { state.picking = null; state.nogo.start(b.dataset.nogo); };
  $("nogoType").onclick = () => { $("nogoSay").textContent = state.nogo.typed($("nogoPos").value, $("nogoNm").value); if (!$("nogoSay").textContent) $("nogoPos").value = ""; };
  for (const k of ["nogoPos", "nogoNm"]) $(k).onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); $("nogoType").click(); } };
  $("showShut").onchange = shadeShut; for (const id of ["minDepth", "closedAreas"]) $(id).addEventListener("change", shadeShut);
}
async function shadeShut() { const on = $("showShut").checked; $("shutNote").textContent = on ? "Loading the depths…" : ""; $("shutNote").textContent = (await state.nogo.shade(on, +$("minDepth").value, $("closedAreas").checked)) || ""; }
function pickAt(ll) {
  const id = `map:${ll.lat.toFixed(4)},${ll.lng.toFixed(4)}`;
  state.custom[id] = { id, name: `Map point ${latlon(ll.lat, ll.lng)}`, lat: ll.lat, lon: ll.lng, kind: "custom" };
  const target = state.picking;
  state.picking = null; view("plan"); $("maphint").hidden = true; map.getContainer().style.cursor = "";
  for (const s of [$("from"), $("to"), ...document.querySelectorAll(".via select")]) placeOptions(s, s.value);
  $(target).value = id;
  save(); drawWaypoints();
}
// What a tapped place can be. A harbor within a fingertip is meant, not the water beside it
function putHere(ll) {
  const at = map.latLngToContainerPoint(ll), near = state.places.map((p) => ({ p, d: at.distanceTo(map.latLngToContainerPoint([p.lat, p.lon])) })).filter((q) => q.d < 18).sort((a, b) => a.d - b.d)[0]?.p;
  const d = document.createElement("div"); d.className = "puthere"; d.innerHTML = `<b>${esc(near ? near.name : latlon(ll.lat, ll.lng))}</b>${[["from", "Start here"], ["via", "Pass here"], ["to", "Finish here"]].map(([k, t]) => `<button type="button" data-put="${k}">${t}</button>`).join("")}`;
  const pop = L.popup({ closeButton: false, minWidth: 150, autoPanPadding: [20, 60] }).setLatLng(near ? [near.lat, near.lon] : ll).setContent(d).openOn(map);
  for (const b of d.querySelectorAll("button")) b.onclick = () => {
    map.closePopup(pop); useAs(b.dataset.put, near ? near.id : ownPlace({ lat: ll.lat, lon: ll.lng, name: `Map point ${latlon(ll.lat, ll.lng)}` }));
  };
}
// A place made the start (from), the finish (to) or a point to pass (via), and the plan offered over the map
function useAs(k, id) {
    if (k !== "via") { placeOptions($(k), id); $(k).dispatchEvent(new Event("change", { bubbles: true })); }
    else {      // (where it adds least to the way)
      const V = viaValues(), P = [$("from").value, ...V, $("to").value].map(place).filter(Boolean), n = place(id), far = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(a.lat * Math.PI / 180)); let i = 0, least = Infinity;
      for (let j = 0; j < P.length - 1; j++) { const more = far(P[j], n) + far(n, P[j + 1]) - far(P[j], P[j + 1]); if (more < least) { least = more; i = j; } }
      if (!$("to").value) i = V.length;
      V.splice(i, 0, id); $("vias").innerHTML = ""; for (const v of V) addVia(v); $("from").dispatchEvent(new Event("change", { bubbles: true }));
    }
    const w = waypoints(), h = $("maphint"), nm = (p) => esc(p.name.split(" (")[0].replace("Map point ", "")); if (w.length < 2) return status("Now choose where to: in the panel, or on the map."); h.innerHTML = `${nm(w[0])} → ${nm(w.at(-1))}${w.length > 2 ? `, ${w.length - 2} to pass` : ""} <button type="button">Plan route</button>`; h.hidden = false; h.querySelector("button").onclick = () => { h.hidden = true; $("plan").click(); };
}
// ---------------------------------------------------------------- the search (find.js): everything there is to go to, or to open
const FOUND = { place: "Harbor", via: "Pass", mark: "Your waypoint", land: "Landmark", route: "Your route", saved: "Trip", known: "Often sailed", other: "", spot: "Position" };
function findable() {
  const lib = state.manual?.lib || { routes: [], marks: [] }, short = (n) => n.split(" (")[0], P = state.places, by = (n) => P.find((p) => p.name === n), names = new Set(P.map((p) => short(p.name)));
  const known = (KNOWN[REGION.region] || []).filter((K) => K.every(by)).map(([a, b, ...v]) => ({ kind: "known", name: `${short(a)} to ${short(b)}`, also: [a, b, ...v].join(" "), note: v.length ? `by ${v.map(short).join(", ")}` : "", ids: [a, ...v, b].map((n) => by(n).id) }));
  return [...P.map((p) => ({ kind: p.kind, name: p.name, id: p.id, lat: p.lat, lon: p.lon })), ...lib.marks.map((p) => ({ kind: "mark", name: p.name, lat: p.lat, lon: p.lon })), ...(state.shelf?.trips || []).map((t) => ({ kind: "saved", name: nameOf(t), also: `${t.from} ${t.to} ${t.notes}`, trip: t.id, note: `planned ${fmtD(newest(t).at)}` })).reverse(),
    ...lib.routes.map((r) => ({ kind: "route", name: r.name, also: r.pts.map((p) => p.name).join(" "), route: r, note: `${r.pts.length} waypoints` })), ...known,
    ...(state.landmarks || []).filter((p) => !names.has(p.name) && p.sure).map((p) => ({ kind: "land", name: p.name, lat: p.lat, lon: p.lon })), ...(state.elsewhere || [])];
}
async function elsewhere() {                                       // (the other regions' harbors, read once the box is used)
  if (state.elsewhere) return; state.elsewhere = [];
  for (const o of $("region").options) if (o.value !== REGION.region) try { const q = await (await fetch(staticUrl(o.value, "passages.json"))).json(); state.elsewhere.push(...q.places.filter((p) => !state.places.some((x) => Math.hypot(x.lat - p.lat, x.lon - p.lon) < 0.02)).map((p) => ({ kind: "other", name: p.name, region: o.value, label: o.text }))); } catch { /* without them */ }
  if (document.activeElement === $("find")) found();
}
function found() {
  const box = $("found"), typed = $("find").value.trim(), manual = document.body.classList.contains("mode-manual"), where = document.body.classList.contains("mode-where"), all = findable();
  let L_ = typed ? search(all, typed) : all.filter((q) => ["saved", "route", "known"].includes(q.kind)).slice(0, 14);
  const at = /\d/.test(typed) ? readPosition(typed, map.getCenter()) : null, B = REGION.bbox; if (at) L_ = [{ kind: "spot", name: latlon(at.lat, at.lon), lat: at.lat, lon: at.lon, out: !(at.lat >= B.latMin && at.lat <= B.latMax && at.lon >= B.lonMin && at.lon <= B.lonMax) }];
  const uses = manual ? [["add", "Add"]] : where ? [["from", "Start"]] : [["from", "Start"], ["via", "Pass"], ["to", "Finish"]];
  box.innerHTML = `${typed ? "" : `<p class="hint">Type a name or a position, or open one of these:</p>`}${L_.map((q, i) => `<div class="fnd" role="group" aria-label="${esc(q.name)}"><span><b>${esc(q.name)}</b><span class="hint">${esc([FOUND[q.kind] || q.label, q.note].filter(Boolean).join(", "))}</span></span><span class="fnd-b">${q.out ? `<span class="hint">outside this region</span>`
    : q.kind === "other" ? `<button data-i="${i}" data-as="go">Go there</button>` : ["route", "saved", "known"].includes(q.kind) ? `<button data-i="${i}" data-as="open">Open</button>` : uses.map(([k, t]) => `<button data-i="${i}" data-as="${k}">${t}</button>`).join("")}</span></div>`).join("") || `<p class="hint" role="status">Nothing by that name here. A position works too, such as 48 06.25 N 122 45.10 W, or tap the map.</p>`}`;
  box.hidden = false;
  for (const b of box.querySelectorAll("button")) b.onclick = () => pickFound(L_[+b.dataset.i], b.dataset.as);
}
const shutFind = () => { $("found").hidden = true; $("find").value = ""; $("find").blur(); };
function pickFound(q, as) {
  if (state.busy) return status("Wait for the plan to finish, or press Stop.");
  if (q.kind === "other") { try { localStorage.setItem(REGION_KEY, q.region); sessionStorage.setItem("sre.find", q.name); } catch { return status(`Choose ${q.label} under Region first.`); } return void location.reload(); }
  shutFind();
  if (q.kind === "saved") return void openTrip(q.trip);
  if (q.kind === "route") { setMode("manual"); state.manual.load(q.route); return state.manual.say(`“${q.name}” is open.`); }
  if (q.kind === "known") {
    if (document.body.classList.contains("mode-manual")) { for (const id of q.ids) { const p = place(id); state.manual.put(p, p.name.replace(/ \(.*$/, "").slice(0, 40)); } return; }
    setMode("plan"); placeOptions($("from"), q.ids[0]); placeOptions($("to"), q.ids.at(-1)); $("vias").innerHTML = ""; for (const v of q.ids.slice(1, -1)) addVia(v); $("from").dispatchEvent(new Event("change", { bubbles: true })); return status(`${q.name}: set the departure and press Plan route.`);
  }
  if (as === "add") return state.manual.put(q, q.kind === "spot" ? "" : q.name.replace(/ \(.*$/, "").slice(0, 40));
  useAs(as, q.id || ownPlace({ lat: q.lat, lon: q.lon, name: q.kind === "spot" ? `Map point ${q.name}` : q.name }));
  status(`${as === "from" ? "Starts from" : as === "to" ? "Finishes at" : "Passes"} ${q.name.split(" (")[0]}.`);
}
function wireFind() {
  const f = $("find"), box = $("findBox"); f.onfocus = () => { found(); elsewhere(); }; f.oninput = found;
  f.onkeydown = (e) => { if (e.key === "Escape") { e.preventDefault(); shutFind(); } else if (e.key === "ArrowDown" || e.key === "Enter") { const b = $("found").querySelector("button"); if (b) { e.preventDefault(); b.focus(); } } };
  $("found").onkeydown = (e) => { const B = [...$("found").querySelectorAll("button")], i = B.indexOf(document.activeElement), row = (j, d) => { while (B[j] && B[j].dataset.i === B[i].dataset.i) j += d; return B[j]; }; if (e.key === "Escape") { shutFind(); f.focus(); $("found").hidden = true; } else if (i >= 0 && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); (row(i, e.key === "ArrowDown" ? 1 : -1) || (e.key === "ArrowUp" ? f : B[i])).focus(); } };
  document.addEventListener("pointerdown", (e) => { if (!box.contains(e.target)) $("found").hidden = true; });
  let q = null; try { q = sessionStorage.getItem("sre.find"); sessionStorage.removeItem("sre.find"); } catch { /* */ } if (q) { f.value = q; found(); }
}
// Start from where the device is. Asked for only on the button; the position stays in this browser.
function fromHere() {
  if (!APP && !navigator.geolocation) return status("This browser can't give its position: pick the start on the map.");
  status("Finding where you are…", true);
  getPosition(({ coords: c }) => {
    const B = REGION.bbox;
    if (c.latitude < B.latMin || c.latitude > B.latMax || c.longitude < B.lonMin || c.longitude > B.lonMax) return status(`You're outside ${REGION.label}: choose a harbor, or pick the start on the map.`);
    const id = `map:${c.latitude.toFixed(4)},${c.longitude.toFixed(4)}`, off = c.accuracy > 200 ? `, to within ${c.accuracy > 1852 ? `${f1(c.accuracy / 1852)} nm` : `${Math.round(c.accuracy / 50) * 50} m`}` : "";
    state.custom[id] = { id, name: `My position ${latlon(c.latitude, c.longitude)}`, lat: c.latitude, lon: c.longitude, kind: "custom" };
    for (const s of [$("from"), $("to"), ...document.querySelectorAll(".via select")]) placeOptions(s, s.value);
    $("from").value = id; save(); drawWaypoints(); status(`Starting from your position${off}. On land, the plan starts from the nearest water.`);
  }, (e) => status(e.code === 1 ? `Location is blocked: allow it in ${APP ? "the phone's Settings" : "the browser's settings"}, or pick the start on the map.` : "Your position couldn't be found: pick the start on the map."));
}
function drawWaypoints() {
  const g = state.layers.wps; g.clearLayers();
  const w = waypoints(true);
  // pins: drag a harbor's pin to correct its position (the marina entrance, your anchorage) for good
  const ids = [$("from").value, ...viaValues(), $("to").value];
  const seeking = document.body.classList.contains("mode-where") && !state.selDest;      // (Where to go: only the start, until a harbor is chosen)
  w.forEach((p, i) => {
    if (seeking && i) return;
    const color = i === 0 ? "#2e7d4f" : i === w.length - 1 && $("to").value ? "#b83227" : "#1d4e89", pl = place(ids[i]), named = pl && pl.kind !== "custom";
    const icon = L.divIcon({ className: "", html: `<span class="pin" style="background:${color}"></span>`, iconSize: [16, 16], iconAnchor: [8, 8] });
    const mk = L.marker([p.lat, p.lon], { icon, draggable: !!named, autoPan: true }).bindTooltip(`${esc(p.name)}${pl?.edited ? " ✎ (your position)" : ""}${named ? "<br><span style='opacity:.7'>drag to correct its position</span>" : ""}`).addTo(g);
    mk.getElement()?.setAttribute("aria-label", `${i === 0 ? "Start" : i === w.length - 1 ? "Finish" : "Pass"}: ${p.name}`);
    if (named) mk.on("dragend", async () => {
      const ll = mk.getLatLng();
      if (!confirm(`Move ${pl.name} to ${latlon(ll.lat, ll.lng)} for all future plans?\n(Put it where you'd tie up or anchor, on open water: routes end there. You can undo it from the pin's menu.)`)) { drawWaypoints(); return; }
      await api("/api/places", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ region: REGION.region, name: pl.name, lat: ll.lat, lon: ll.lng }) });
      if (!pl.orig) pl.orig = { lat: pl.lat, lon: pl.lon };
      Object.assign(pl, { lat: ll.lat, lon: ll.lng, edited: true }); loadLandmarks(); drawWaypoints();
      status(`${pl.name} moved: plans from now on use your position.`);
    });
    // the harbor's marina or anchorage itself, where it differs from the route's end point (its approach)
    const bth = pl?.berth;
    if (bth && !pl.edited && Math.hypot((bth.lat - p.lat) * 110.6, (bth.lon - p.lon) * 111.3 * Math.cos(p.lat * Math.PI / 180)) > 0.08) {
      L.polyline([[p.lat, p.lon], [bth.lat, bth.lon]], { color: color, weight: 1.5, dashArray: "3 4", opacity: 0.8, interactive: false }).addTo(g);
      L.marker([bth.lat, bth.lon], { icon: L.divIcon({ className: "", html: `<span class="berth">⚓</span>`, iconSize: [16, 16], iconAnchor: [8, 8] }) })
        .bindTooltip(`${esc(bth.source.replace("OpenStreetMap: ", ""))}<br><span style="opacity:.7">the route ends at its approach, on open water (the pin)</span>`).addTo(g);
    }
    if (pl?.edited) mk.on("contextmenu", async () => {
      if (!confirm(`Put ${pl.name} back at its original position?`)) return;
      await api("/api/places", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ region: REGION.region, name: pl.name, reset: true }) });
      Object.assign(pl, { ...pl.orig, edited: false }); loadLandmarks(); drawWaypoints(); status(`${pl.name} is back at its original position.`);
    });
  });
  if (!byHand() && !state.result && !state.dest && w.length >= 2) fitMap(L.latLngBounds(w.map((p) => [p.lat, p.lon])).pad(0.3));
}

// ---------------------------------------------------------------- boats
async function loadPolars() {
  try {
    const files = await api("/api/polars").then((r) => r.json());
    for (const f of files) {
      const stem = f.split("/").pop().replace(/\.[^.]+$/, ""), folder = f.includes("/") ? f.split("/").slice(0, -1).join("/") : "";
      try { const P = parsePolar(await api(`/polars/${f.split("/").map(encodeURIComponent).join("/")}`).then((r) => r.text()), stem); Object.assign(P, { folder, file: f, overlay: isSailOverlay(stem) }); state.polars[`file:${f}`] = P; }
      catch (e) { console.warn("polar", f, e); }
    }
  } catch { /* server without polars */ }
  const sel = $("boat");
  let v = sel.value || hers(load()).boat || load().boat;
  // the boat list: full polars grouped by folder (sail add-ons like an asymmetric are offered separately)
  const groups = new Map([["Built-in estimates", []]]);
  for (const [k, P] of Object.entries(state.polars)) { if (P.overlay) continue; const g = P.estimate ? "Built-in estimates" : P.folder || "Polars"; if (!groups.has(g)) groups.set(g, []); groups.get(g).push([k, P]); }
  sel.innerHTML = [...groups.entries()].filter(([, L_]) => L_.length).sort((a, b) => (a[0] === "Built-in estimates") - (b[0] === "Built-in estimates")).map(([g, L_]) => `<optgroup label="${esc(g)}">${L_.map(([k, P]) => `<option value="${esc(k)}">${esc(P.name)}</option>`).join("")}</optgroup>`).join("");
  // first time measured PSC 37 polars are here: plan with the Reference one instead of the estimate
  const ref = Object.keys(state.polars).find((k) => /psc ?37.*reference/i.test(state.polars[k].name));
  if (ref && (!v || v === "psc37") && !(LIVE ? load().v080 : load().v056)) { v = ref; status(`Now planning with ${state.polars[ref].name} (the PSC 37 polars); the estimate is still in the list.`); }
  if (v && state.polars[v]) sel.value = v;
  boatWarn();
}
// The sail add-on for the chosen polar (an asymmetric in the same folder), if any.
function overlayFor(key) {
  const P = state.polars[key];
  if (!P || P.estimate) return null;
  return Object.values(state.polars).find((O) => O.overlay && O.folder === P.folder) || null;
}
function boatWarn() {
  const P = state.polars[$("boat").value], O = overlayFor($("boat").value);
  $("boatWarn").innerHTML = P?.estimate ? "Estimated polar, not measured: load the boat's own polar for real numbers." : +$("eff").value < 100 ? `This polar already describes a loading condition: Polar % ${$("eff").value} scales it down again (100% to use it as it is).` : "";
  const ST = sailTable(P?.name || ""); $("sailBox").hidden = !ST; if (ST) $("sailTable").innerHTML = sailTableHTML(ST);
  $("kiteBox").hidden = !O;
  if (O) $("kiteLabel").textContent = `Fly the ${O.name.replace(/^.*?_/, "").replace(/_/g, " ")} when faster (wind ${O.twa[0]}–${O.twa.at(-1)}° off the bow, up to ${O.tws.at(-1)} kt)`;
}
// The motor rules for the route goal: fastest (motor whenever it's quicker), the panel's rules, or sail
// as much as possible (engine only when there's almost no wind or no progress).
function motorRules() {
  const g = state.goalOverride || $("goal").value;
  if (g === "fastest") return { on: true, both: true, motorTws: 0, motorVmg: 0, motorBelow: 0, motorFaster: 0 };   // (the router tries both on every heading)
  if (g === "sail") return { on: true, motorTws: 0, motorVmg: 2, motorSog: 1, motorBelow: 2.5, motorFaster: 0 };   // (+ the apparent-wind floor)
  // Balanced: the ticked rules (an unticked one is off; its value is kept for next time)
  const on = $("motor").checked, use = (id, v) => (on && $(id).checked ? +$(v).value : 0);
  return { on, motorTws: use("mWindOn", "motorTws"), motorVmg: use("mVmgOn", "motorVmg"), motorSog: use("mSogOn", "motorSog"), motorBelow: use("mBelowOn", "motorBelow"), motorFaster: use("mFasterOn", "motorFaster") };
}
// Fuel for so many engine hours, in words; "" when none is set
const gallons = (h) => h * (+$("fuelGph").value || 0), galText = (h) => { const g = gallons(h); return g > 0.05 ? `about ${g < 10 ? f1(g) : f0(g)} gal` : ""; };
// One line saying which rules are in force, under the goal.
function goalText() {
  const g = $("goal").value, m = motorRules(), parts = [];
  if (g === "fastest") return "Sails, motors or motor-sails — whichever is quickest at each moment, mixed along the way (or motoring all the way, if that's quickest); 2 min per changeover.";
  if (g === "sail") return `Sails whenever it makes reasonable progress: the engine when progress toward the mark under sail is under 2 kn, or under 1 kn over the ground against a current, sailing speed under 2.5 kn, or there's under ${$("minAws").value} kt of apparent wind (light air downwind).`;
  if (!m.on) return "No engine (except in narrow channels).";
  if (m.motorTws) parts.push(`wind under ${m.motorTws} kt`);
  if (m.motorVmg) parts.push(`VMG under ${m.motorVmg} kn`);
  if (m.motorSog) parts.push(`progress over the ground under ${m.motorSog} kn`);
  if (m.motorBelow) parts.push(`sailing under ${m.motorBelow} kn`);
  if (m.motorFaster) parts.push(`engine ${m.motorFaster} kn+ faster`);
  return parts.length ? `Motors when ${parts.join(", or ")}.` : "Engine allowed but no rule ticked: it will hardly ever start.";
}

function boatSettings() {
  const P = state.polars[$("boat").value], M = motorRules();
  const O = $("kite").checked ? overlayFor($("boat").value) : null;
  return { polar: P, overlay: O, overlayAvail: overlayFor($("boat").value), efficiency: +$("eff").value, minAws: +$("minAws").value, tackS: +$("tackS").value, gybeS: +$("tackS").value * 0.6, motorKn: +$("motorKn").value,
    motorTws: M.motorTws, motorVmg: M.motorVmg, motorSog: M.motorSog || 0, motorBelow: M.motorBelow, motorFaster: M.motorFaster, lwl: P.lwl };
}
const zonesOn = () => (state.viewing?.zones || state.nogo?.zones || []).filter((z) => z.on).map(({ name, ...z }) => ({ ...z, name: "" }));      // (a new name changes no plan)
// What on the panel can't be planned with, said plainly; "" if nothing. (An emptied box isn't a nought: no limit is a choice, not a slip)
function wrongInput() {
  for (const e of document.querySelectorAll(".panel input[type=number]")) {
    if (!FIELDS.includes(e.id)) continue; const v = e.value === "" ? NaN : +e.value, lo = e.min === "" ? -Infinity : +e.min, hi = e.max === "" ? Infinity : +e.max;
    if (Number.isFinite(v) && v >= lo && v <= hi) continue;
    const s = control(e.id)?.standard, name = (Object.values(SETTINGS).find(([id]) => id === e.id) || [0, "A setting"])[1];
    return `${name}: ${Number.isFinite(v) ? `${v} is outside ${lo} to ${hi}` : "the box is empty"}. Enter ${lo > -Infinity && hi < Infinity ? `${lo} to ${hi}` : "a number"}${s ? ` (standard ${s})` : ""}.`;
  }
  if (!Number.isFinite(departMs())) return "Choose a departure date and time.";
  if (!document.body.classList.contains("mode-where")) { const w = waypoints(); for (let i = 1; i < w.length; i++) if (Math.hypot((w[i].lat - w[i - 1].lat) * 60, (w[i].lon - w[i - 1].lon) * 60 * Math.cos((w[i].lat * Math.PI) / 180)) < 0.1) return `${w[i - 1].name.split(" (")[0]} comes twice running: choose two different places.`; }
  return "";
}
function refused() { const m = wrongInput(); if (m) { status(m); dialog("Can't plan with this yet", `<p>${esc(m)}</p>`, "Close"); } return !!m; }
// No wind forecast: chosen on the panel, or for this one plan when none could be had
const bare = () => (state.force ? state.force === "none" : state.bare || $("windUse").value === "none"), steadyKn = () => Math.min(15, Math.max(1, +$("steadyKn").value || 5));
function routeOpts() {
  if (bare()) return { ...(state.frozen?.opts || windyOpts()), fixedKn: steadyKn(), motor: false, bothModes: false, motorSail: false, narrowKm: 0 };
  return state.frozen?.opts || windyOpts();
}
function windyOpts() {
  return { motor: motorRules().on, bothModes: !!motorRules().both, motorSail: $("motorSail").checked && motorRules().on, switchS: 120, dtMin: +$("dtMin").value, dhDeg: 5, maxHours: 96, narrowKm: 0.46, gateKm: 0.5,
    allowWait: $("hold").checked, allowHold: $("hold").checked, turnPenaltyS: $("steady").checked ? 40 : 0, turnDeg: 20,
    limits: { mast: +$("airFt").value / FT, clearKm: +$("clearNm").value * NM, minDm: +$("minDepth").value, zones: zonesOn(), closed: $("closedAreas").checked, maxGustKt: +$("maxGust").value, maxCurKn: +$("maxCur").value, avoidDanger: $("avoidDanger").checked } };
}

// ---------------------------------------------------------------- data: catalog, freshness, downloads
async function loadCatalog(probe, w = dataWindow()) {
  const q = new URLSearchParams({ region: REGION.region, t0: new Date(w.tA).toISOString(), t1: new Date(w.tB).toISOString(), probe: probe ? "1" : "0" });
  // (under way a look costs data: only what the plan goes by is asked about. The others' lists of files come to a megabyte)
  if (probe && state.lean && state.catalog) q.set("only", [...windModels().map((m) => m.id), ...state.catalog.models.filter((m) => m.role !== "wind" && !["refs", "chances"].includes(m.id)).map((m) => m.id)].join(","));
  state.catalog = await api(`/api/catalog?${q}`).then((r) => r.json());
  $("ver").textContent = `v${state.catalog.version}`;
  renderModels();
}
// The data a passage needs: from an hour before departure to a generous guess at its end (straight-line
// distance at 3.5 kn, half as long again, plus 4 h; 8–72 h). The router stops at the end of the data.
function passageHours() {
  const w = waypoints(); let nm = 0;
  for (let i = 1; i < w.length; i++) nm += Math.hypot((w[i].lat - w[i - 1].lat) * 60, (w[i].lon - w[i - 1].lon) * 60 * Math.cos(w[i].lat * Math.PI / 180));
  return Math.max(6, Math.min(96, (nm / 4) * 1.3 + 3 + (state.extraH || 0)));        // (more fetched if the route needs it)
}
// The data a plan needs. A passage whose length is already known (a row picked in Where to go or Best
// departure) needs only to its arrival, plus 2 hours.
function dataWindow(t0 = departMs(), t1 = t0) {
  if (state.auto?.hours) return aheadWindow(t0, state.auto.hours + (state.extraH || 0));      // (under way: the time left by the guidance, which knows the wind and how she goes)
  const h = state.knownEnd && state.knownEnd.t0 === t0 && !state.extraH ? (state.knownEnd.t1 - t0) / 3600e3 + 2 : passageHours();
  return { tA: t0 - 3600e3, tB: t1 + h * 3600e3 };
}
// Under way: nothing of the past but the hour she's in
const aheadWindow = (t0, hours) => ({ tA: t0 - 5 * 60e3, tB: t0 + hours * 3600e3 });
// The hours a plan needs: with sensitivity after every plan, also those of leaving 2 h earlier or later.
const planWindow = (t0 = departMs()) => ($("autoSens").checked && !state.auto ? dataWindow(t0 - 2 * 3600e3, t0 + 2 * 3600e3) : dataWindow(t0));
function departMs() { return timeOf("depart"); }

// The hours of a run still to download for a span, and their size: the panel and the plan both ask this, so they
// agree. Hours stored without the weather count as missing when it's wanted; ROMS needs 4 h either side (the
// current is drawn as a curve through the hours round each moment).
// Why an hour has no chances of 20+ kt and fog: each reason only when it's the one
function noChances(P) {
  if (inBC() || !P.some((p) => p.p20 == null)) return "";
  const off = [!$("refs").checked && "REFS", !$("weather").checked && "“Also weather”"].filter(Boolean);
  if (!state.cfg?.chances) return off.length ? `They're blank because ${off.join(" and ")} ${off.length > 1 ? "are" : "is"} switched off: tick ${off.length > 1 ? "them" : "it"} under <b>Forecasts</b> and plan again to have them.` : "They're blank because this plan was made without them: plan again to have them.";
  return P.every((p) => p.p20 == null) ? "They're blank because they couldn't be downloaded: plan again to try once more." : "A dash is an hour past the end of the REFS run, which goes 60 hours ahead.";
}
const wantsWeather = (m) => $("weather").checked && m.role === "wind";          // (the ensemble's chances come as a run of their own)
// quarter: the wind every 15 minutes wanted too, up to this time (0: not)
function toGet(m, run, t0, t1, wx = wantsWeather(m), quarter = 0) {
  const g = hoursToGet(m, run, t0, t1, wx), Q = m.quarter; if (!quarter || !Q || run.offline || (Q.cut && cycMs(run.cycle) < Math.floor(Date.now() / 864e5 - 1) * 864e5)) return g;
  const have = m.cached.find((c) => c.cycle === run.cycle), n = Math.max(0, missingLeads(run.leads || have?.leads, cycMs(run.cycle), { t0, t1: Math.min(t1, quarter) }).slice(1).filter((l) => l > 0 && l <= Q.last && !have?.quarters?.includes(l)).length);
  return { ...g, n: g.n + n, mb: g.mb + n * Q.mb, quarter: n ? quarter : 0 };
}
function hoursToGet(m, run, t0, t1, wx) {
  const have = m.cached.find((c) => c.cycle === run.cycle), pad = m.id === "roms" ? 4 * 3600e3 : 0;
  const span = pad ? { t0: Math.max(t0 - pad, Date.parse(run.t0)), t1: Math.min(t1 + pad, Date.parse(run.t1)) } : { t0, t1 };
  const got = have ? (wx ? have.wxLeads : have.leads) || [] : [];
  const miss = run.offline ? [] : missingLeads(run.leads || have?.leads, cycMs(run.cycle), span, got);
  // (NOAA's cut-to-area copies go back to yesterday, UTC: an older run comes whole)
  const old = cycMs(run.cycle) < Math.floor(Date.now() / 864e5 - 1) * 864e5;
  // (the web page's HRRR comes as the whole run at once, for its own area: tiles.js)
  if (m.mbRun && miss.length) return { n: miss.length, mb: m.mbRun[(run.maxLead || have?.maxLead || 18) > 18 ? 48 : 18][wx ? 1 : 0], span };
  return { n: miss.length, mb: miss.length * ((old && m.mbWhole) || m.mbPerLead)[wx ? 1 : 0], span };
}

const cycLabel = (c) => `${c.slice(8, 10)}Z ${c.slice(4, 6)}/${c.slice(6, 8)}`;

const windUI = () => { const off = $("windUse").value === "none"; $("steadyBox").hidden = !off; $("windRow").hidden = off; $("swellRow").hidden = off || !REGION.swellModel; };
function renderModels() {
  sums(); windUI();
  const C = state.catalog, w = planWindow(), Q = C.models.filter((m) => m.quarter); $("quarterRow").hidden = !Q.length; $("quarterNote").textContent = Q.length ? `: ${Q.map((m) => m.short).join(" and ")}, the first ${Q[0].quarter.last} hours of each run (${Q[0].quarter.mb} MB more an hour)` : "";
  api("/api/cache").then((r) => r.json()).then((c) => {
    const mb = (x) => (x < 1000 ? `${Math.round(x)} MB` : `${(x / 1000).toFixed(1)} GB`);
    $("cacheLine").innerHTML = LIVE ? `Forecasts kept in this browser: ${mb(c.total)} (each run until its forecast has ended). <a href="#" id="cacheClean">Clear downloads…</a> · <a href="#" id="dlHist">Recent downloads</a><br>Charts come from ${inBC() ? "the Canadian Hydrographic Service and NOAA" : "NOAA"} as you look at them: this page needs a connection.` : `Model data here: ${mb(c.total - c.tiles)} (each run kept until its forecast has ended). <a href="#" id="cacheClean">Clear downloads…</a> · <a href="#" id="dlHist">Recent downloads</a><br>
      Charts here: ${mb(c.tiles)}, kept for good (refreshed when older than 30 days and online).${` For offline use, download ${inBC() ? "the Canadian" : "NOAA"} charts for the whole region to
      <a href="#" data-pre="11">overview detail (~20 MB)</a> · <a href="#" data-pre="12">planning detail (~${inBC() ? 40 : 80} MB)</a> · <a href="#" data-pre="13">harbor detail (~${inBC() ? "200 MB, an hour or more" : "300 MB, ~30 min"})</a>.${inBC() ? " They stop at the border." : ""}`}`;
    for (const a of document.querySelectorAll("[data-pre]")) a.onclick = async (e) => {
      e.preventDefault();
      const { job } = await api("/api/charts/precache", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ region: REGION.region, zmax: +a.dataset.pre, src: inBC() ? "chs" : "noaa" }) }).then((r) => r.json());
      const tick = async () => { const j = await api(`/api/job?id=${job}`).then((r) => r.json()); status(`Charts for offline use: ${j.done}/${j.total} tiles (${j.fetched} new, ${Math.round(j.bytes / 1e6)} MB)…`, j.state === "running"); if (j.state === "running") setTimeout(tick, 2000); else { status(j.missed ? `Charts for offline use: ${j.missed} of ${j.total} tiles couldn't be fetched, so they aren't complete. Try again with a good connection.` : `Charts for offline use: done (${j.fetched} new tiles).`); loadCatalog(false); } };
      tick();
    };
    $("dlHist").onclick = async (e) => {
      e.preventDefault();
      const L_ = await api("/api/downloads").then((r) => r.json());
      const when = (run) => { const m = run.match(/^(\d{4})(\d\d)(\d\d)_(\d\d)(\d\d)/); return m ? `${m[2]}/${m[3]} ${m[4]}:${m[5]}` : run; };
      const span = (l) => (l.length ? (l.length > 1 ? `${l[0]}–${l.at(-1)} h (${l.length})` : `${l[0]} h`) : "–");
      const day = (d) => { const m = d.run.match(/^(\d{4})(\d\d)(\d\d)/); return m ? Date.UTC(+m[1], m[2] - 1, +m[3]) : 0; }, sum = (days) => L_.filter((d) => day(d) > Date.now() - (days + 1) * 864e5).reduce((a, d) => a + (+d.mb || 0), 0);
      await dialog("Recent downloads", `<p><b>${mb(sum(1))}</b> since yesterday, <b>${mb(sum(7))}</b> in the last 7 days, <b>${mb(sum(30))}</b> in the last 30, of those listed. Charts aren't counted.</p><p class="hint">Every download job, newest first, with the action that asked for it and when.</p>
        <div style="max-height:55vh;overflow:auto"><table><tr><th>When ${fmtT.zone()}</th><th>What</th><th>Hours of the run</th><th>MB</th><th>For</th><th>Why</th></tr>${L_.map((d) => `<tr><td>${when(d.run)}</td><td>${esc(d.job)}</td><td>${span(d.leads)}</td><td>${d.mb}</td><td>${esc(d.trigger === "unknown" ? "" : d.trigger) || '<span class="hint">not recorded</span>'}</td><td class="hint">${esc(d.why)}${d.errors ? ` <span class="bad">${d.errors} error(s)</span>` : ""}</td></tr>`).join("")}</table></div>`, "Close");
    };
    $("cacheClean").onclick = (e) => { e.preventDefault(); clearDownloads(); };
  }).catch(() => {});
  // What each row will use for this passage: the run, the hours it's used for, and whether it's here.
  const span = (a, b) => `${fmtT(a)} → ${fmtT(b)}`, reach = (b) => (b < departMs() ? `<span class="warn">Ends ${fmtT(b)}, before this departure.</span>` : b < w.tB ? `Forecast ends ${fmtT(b)}.` : "");
  const line = (m, run, a, b) => {
    const g = toGet(m, run, a, b);
    return `${g.n ? `<span class="new">↓ ${esc(m.short)} ${cycLabel(run.cycle)}</span>` : `<span class="ok">✓ ${esc(m.short)} ${cycLabel(run.cycle)}</span>`}${isExt(`${m.short} ${cycLabel(run.cycle)}`) ? ` <span class="ext">extended run, to ${EXT_H[m.short]} h</span>` : ""} (${ago(run.cycle)}): ${span(a, b)}${g.n ? `, ${mbText(g.mb)} to download` : ", here already"}`;
  };
  const failed = (m) => ((m.upstream || [])[0]?.error ? '<span class="new">Couldn\'t check for newer runs (offline?).</span>' : "");
  const wind = windModels(), slots = windSlots(wind, w.tA, w.tB, keepGet()), chain = chainOf(slots, w.tA, w.tB), end = chain.length ? Math.max(...chain.map((c) => c.t1)) : 0;
  $("modelsHelp").innerHTML = modelsHelp(C);
  const uses = {};
  for (const m of wind) { const mine = chain.filter((c) => c.m === m); uses[m.id] = mine.length ? mine.map((c) => line(m, c.run, c.t0, c.t1)).join("<br>") : failed(m) || (() => { const e = Math.max(0, ...(m.upstream || m.cached).filter((q) => q.t1).map((q) => Date.parse(q.t1))); return !e ? "" : e < w.tA + 3600e3 ? `Ends ${fmtT(e)}, before this departure.` : "Not needed: a model above covers this passage."; })(); }
  drawWindPicks(uses);
  $("windStatus").innerHTML = [chain.length ? reach(end) : `<span class="warn">No ticked model's run reaches this departure${wind.length ? (inBC() ? " (HRDPS goes 2 days ahead, ECMWF and GFS 10)" : " (HRRR goes 2 days ahead, RRFS 3½, ECMWF and GFS 10)") : ""}.</span>`].filter(Boolean).join("<br>");
  const one = (role) => {                                           // a single run for the whole passage (ROMS, WW3, REFS)
    const m = C.models.find((x) => x.role === role); if (!m) return "";
    const pk = pickRun(m.id, m.short, (m.upstream || []).find((r) => r.cycle), m.cached, w.tA, w.tB, keepGet());
    if (!pk) return failed(m) || `<span class="warn">No ${esc(m.short)} run reaches this departure.</span>`;
    const a = Math.max(w.tA, Date.parse(pk.use.t0)), b = Math.min(w.tB, Date.parse(pk.use.t1));
    return [line(m, pk.use, a, b), b < w.tB ? reach(b) : ""].filter(Boolean).join("<br>");
  };
  $("refsStatus").innerHTML = $("refs").checked ? `${one("ensemble")}<br>Downloaded only when you run Monte Carlo.${inBC() ? "" : " The chances of 20+ kt and fog come with the weather."}` : inBC() ? "Off: Monte Carlo guesses the wind's error from its age." : "Off: Monte Carlo guesses the wind's error from its age, and there are no chances of 20+ kt or fog. Tick it for both: a bigger download.";
  if (REGION.swellModel) $("swellStatus").innerHTML = $("swellMode").value === "on" ? one("swell") : "Seas from the local wind only.";
  const S = C.sscofs, su = S.upstream, mode = $("curMode").value, model = mode !== "noaa" && mode !== "none", bits = [];
  $("smoothBox").hidden = REGION.currentModel !== "sscofs" || !model;
  if (model && REGION.currentModel === "sscofs") {
    // (SSCOFS isn't among the models listed: its own run and hours)
    const m = { short: "SSCOFS", role: "current", cached: S.cached.map((c) => ({ ...c, maxLead: 72 })), mbPerLead: [S.upstream?.mbPerHour || 5.4, S.upstream?.mbPerHour || 5.4] }, all = Array.from({ length: 73 }, (_, i) => i);
    const pk = pickRun("sscofs", "SSCOFS", su?.cycle ? { ...su, maxLead: 72, leads: all } : null, m.cached, w.tA, w.tB, keepGet());
    if (pk) { const e = Math.min(w.tB, Date.parse(pk.use.t1)); bits.push(line(m, pk.use, w.tA, e), e < w.tB ? reach(e) : ""); }
    else bits.push(su?.error ? `<span class="warn">Couldn't check NOAA for SSCOFS (${esc(su.error).slice(0, 60)})</span>` : '<span class="warn">No SSCOFS run reaches this departure: NOAA stations only.</span>');
  } else if (model) bits.push(one("current"));
  if (mode === "blend") bits.push(inBC() ? `+ ${C.stations.n} NOAA stations, and the Canadian ones near your passage, asked for as you plan` : `+ ${C.stations.n} NOAA stations, within 3 nm of each`);
  if (mode === "noaa") bits.push(`${C.stations.n} NOAA stations, stored to ${C.stations.until}: tide only, blank over 3 nm from a station`);
  if (mode === "none") bits.push('<span class="warn">Routes ignore the current.</span>');
  $("curStatus").innerHTML = bits.filter(Boolean).join("<br>");
}
const mbText = (mb) => (mb < 1 ? "under 1 MB" : `~${Math.round(mb)} MB`);

// The wind models the panel's choice uses, in order ("hrrr+rrfs": HRRR as far as it goes, then RRFS); all: every one offered.
function windModels(all = false) {
  const W = state.catalog.models.filter((m) => m.role === "wind"), ids = $("windOrder").value.split("+");
  const mine = ids.map((i) => W.find((m) => m.id === i)).filter(Boolean);
  return all ? [...mine, ...W.filter((m) => !mine.includes(m))] : mine;
}
// The wind models as a list to tick and order (#windMode keeps the ticked ones, in order: "hrrr+rrfs+ecmwf+gfs").
let WIND_ALL = [], windOrder = null;
const WIND_INFO = { hrdps: ["HRDPS", "2.5 km, Canada's, to 2 days, every 6 h"], hrrr: ["HRRR", "3 km, to 2 days, hourly runs"], rrfs: ["RRFS", "to 3½ days, hourly runs"], ecmwf: ["ECMWF", "25 km, to 10 days"], gfs: ["GFS", "25 km, to 10 days"] };
function drawWindPicks(uses = {}) {
  const on = $("windOrder").value.split("+").filter((m) => WIND_ALL.includes(m)), fine = REGION.domain === "hi" ? "2.5" : "3";
  if (!windOrder) { windOrder = [...on]; for (const m of WIND_ALL) if (!on.includes(m)) { const k = WIND_ALL.indexOf(m), after = windOrder.findIndex((q) => WIND_ALL.indexOf(q) > k); windOrder.splice(after < 0 ? windOrder.length : after, 0, m); } }
  $("windPicks").innerHTML = windOrder.map((m, i) => `<div class="pick"><label class="check"><input type="checkbox" data-wind="${m}"${on.includes(m) ? " checked" : ""}> <b>${WIND_INFO[m][0]}</b> <span class="hint">${m === "rrfs" ? `${fine} km, ` : ""}${WIND_INFO[m][1]}</span></label>${i ? `<button class="icon" data-up="${m}" title="Use ${WIND_INFO[m][0]} before ${WIND_INFO[windOrder[i - 1]][0]}" aria-label="Move ${WIND_INFO[m][0]} up">↑</button>` : ""}<div class="runs">${on.includes(m) ? uses[m] || "" : ""}</div></div>`).join("");
  const set = () => { const v = windOrder.filter((m) => $("windPicks").querySelector(`[data-wind="${m}"]`).checked); if (!v.length) { status("Keep at least one wind model ticked."); drawWindPicks(uses); return; } $("windOrder").value = v.join("+"); $("windOrder").dispatchEvent(new Event("change", { bubbles: true })); };
  for (const c of $("windPicks").querySelectorAll("[data-wind]")) c.onchange = set;
  for (const c of $("windPicks").querySelectorAll("[data-up]")) c.onclick = () => { const i = windOrder.indexOf(c.dataset.up), on1 = new Set($("windOrder").value.split("+")); [windOrder[i - 1], windOrder[i]] = [windOrder[i], windOrder[i - 1]]; $("windOrder").value = windOrder.filter((m) => on1.has(m)).join("+"); $("windOrder").dispatchEvent(new Event("change", { bubbles: true })); };
}
// The panel's choices for this region.
function modelChoices() {
  const hi = REGION.domain === "hi", has = (m) => REGION.models.includes(m), opt = (L_) => L_.map(([v, t]) => `<option value="${v}">${t}</option>`).join("");
  WIND_ALL = ["hrrr", "hrdps", "rrfs", "ecmwf", "gfs"].filter(has); $("windOrder").value ||= REGION.defaults.wind || WIND_ALL.join("+"); $("refs").checked = REGION.defaults.refs ?? true; drawWindPicks();
  $("curMode").innerHTML = opt(Object.entries(currentsHere()).map(([v, c]) => [v, c.pick]));
  windUI();
  $("mcEddy").value = REGION.eddies?.km ?? 0; $("mcEddyBox").hidden = !REGION.eddies;
  $("refsLabel").textContent = `${modelName("refs")} ${inBC() ? "10" : hi ? "2.5" : "3"} km, for Monte Carlo`;
  $("swellMode").options[0].text = inBC() ? "GDWPS 25 km (Canada)" : "WaveWatch III 5 km (PacIOOS)";
  $("mcMembersBox").hidden = !has("refsm1"); if (inBC()) $("mcMembers").checked = false; $("mcCentre").querySelector("[value=refs]").text = `${modelName("refs")} mean`; if (inBC()) { $("mcCentre").querySelector("[value=refs]").remove(); }
  $("chk").hidden = !REGION.windStations?.length;
  $("smoothBox").hidden = REGION.currentModel !== "sscofs";
}
// The panel's "Which model covers which hours": each model's detail, runs, newest run, reach and size, and the hand-off.
function modelsHelp(C) {
  const hi = REGION.domain === "hi", has = (m) => REGION.models.includes(m), wx = $("weather").checked ? 1 : 0, T = (t) => fmtT(Date.parse(t));
  const every = inBC() ? { hrdps: "every 6 h: 48 h ahead", refs: "every 6 h: 72 h ahead (3 days)", roms: "every 6 h: 48 h ahead", ww3: "every 12 h: 10 days ahead", ecmwf: "every 12 h: 10 days ahead", gfs: "every 6 h: 10 days ahead" } : { hrdps: "every 6 h: 48 h ahead", hrrr: "every hour: 18 h ahead; 00, 06, 12, 18Z: 48 h", rrfs: "every hour: 18 h ahead; 00, 06, 12, 18Z: 84 h (3½ days)", refs: "every 6 h: 60 h ahead (2½ days)", chances: "every 6 h: 60 h ahead (2½ days)", ecmwf: "every 12 h: 10 days ahead", gfs: "every 6 h: 10 days ahead", sscofs: "every 6 h: 72 h ahead", roms: "every day: about 7 days ahead", ww3: "every day: about 7 days ahead" };
  const use = { hrdps: inBC() ? "Today and tomorrow" : "Today and tomorrow, after HRRR; a second opinion", hrrr: "Today and tomorrow", rrfs: hi ? "The first 3½ days" : "After HRRR ends, to 3½ days", refs: "Monte Carlo's wind error. Never the plan's own wind", chances: "The chances of 20+ kt, 35+ kt, fog and lightning, with “Also weather” ticked", ecmwf: "After the fine models end", gfs: "After those above it end; a second opinion in Monte Carlo", roms: "Currents", ww3: "Swell", sscofs: "Currents" };
  const mb = (x) => (x < 0.95 ? "under 1 MB" : `${x < 10 ? f1(x) : f0(x)} MB`), age = (h) => (h < 1.5 ? `${f0(h * 60)} min` : `${f0(h)} h`);
  const run = (q) => `${cycLabel(q.cycle)}, ${age(ageH(q.cycle))} old, to ${T(q.t1)}`;
  const post = (p) => (p ? `<br><span class="warn">${cycLabel(p.cycle)} is still being posted (${p.have} of ${p.of} hours): not used until it's complete</span>` : "");
  const list = [...C.models.filter((m) => m.role !== "member"), ...(C.sscofs?.upstream ? [{ id: "sscofs", short: "SSCOFS", res: "0.1–0.5 km", mbPerLead: [C.sscofs.upstream.mbPerHour || 5.4, C.sscofs.upstream.mbPerHour || 5.4], upstream: C.sscofs.upstream.cycle ? [C.sscofs.upstream] : [{ error: 1 }] }] : [])];
  const rows = list.map((m) => { const up = (m.upstream || []).filter((q) => q.cycle), n = m.kind === "global" ? 6 : m.role === "swell" || m.id === "roms" ? 7 : 13, one = m.mbPerLead[wx && m.role === "wind" ? 1 : 0], all = m.mbRun && Object.entries(m.mbRun).map(([h, q]) => `${mb(q[wx])} (${h} h)`).join("<br>");
    return `<tr><td><b>${esc(m.short)}</b><br>${esc(m.res || "")}</td><td>${every[m.id] || ""}</td><td>${up.length ? up.map(run).join("<br>") : '<span class="warn">couldn\'t check</span>'}${post(m.posting)}</td><td>${all ? "whole run at once" : mb(one)}</td><td>${all || mb(one * n)}</td><td>${use[m.id] || ""}</td></tr>`; });
  return `<p>Each hour of a plan uses the <b>first ticked model that reaches it</b>, from its newest complete run, then hands over to the next model where that one ends${inBC() ? ": HRDPS, then ECMWF and GFS" : has("hrrr") ? ": the newest HRRR, the newest 48-hour HRRR, HRDPS, RRFS, then ECMWF and GFS" : ": the newest RRFS, the newest 84-hour RRFS, then ECMWF and GFS"}. Only the hours you need are downloaded. Over the last 3 hours of a run its wind blends into the next one's, so it doesn't jump.</p>
    <table class="models"><tr><th>Model, detail</th><th>New runs, and how far</th><th>Newest complete run</th><th>Size per step*</th><th>12-hour passage</th><th>Used for</th></tr>${rows.join("")}</table>
    <p>* One forecast time: hourly for ${inBC() ? "HRDPS and CIOPS" : "HRRR, RRFS and REFS"}, every 3 hours for the rest. ${wx ? "With" : "Without"} the weather fields${wx ? " (untick “Also weather” to cut the wind models by about two thirds)" : " (ticking “Also weather” makes the wind models two to three times as large)"}.${hi || inBC() ? "" : `${C.models.some((m) => m.mbRun) ? " HRRR comes as tiles for these waters, every hour of the run at once: a later departure costs nothing more. NOAA offers RRFS and REFS" : C.models.some((m) => m.id === "hrrr" && m.mbPerLead[1] < 1) ? " NOAA cuts HRRR down to these waters. It offers RRFS and REFS" : " NOAA offers the fine models"} only as files of the whole country, so they're big; just the region is kept.`}</p>
    <p><b>Newer runs:</b> checked when the app opens and with "check for newer". A run is used only when every one of its hours is posted. If you already have an older run that covers the passage, one question asks whether to keep it or take the newest, with the size of each. ✓ is a run already here; ↓ is one to download.</p>
    <p><b>Beyond ${inBC() ? "2" : "3½"} days</b> only the 25 km models are left. They show the weather pattern, not ${hi ? "the channels' acceleration, the lee of the islands or the headlands" : "the channels, headlands and wind shadows"}: use them to choose a day, then plan again when the fine models reach it.${hi ? "" : ` The current model reaches ${inBC() ? "2" : "3"} days; after that, ${seers()} tidal stations.`}</p>`;
}
// Each region's current sources: pick (in the panel), name (short), long (in tables).
const NOAA_ONLY = { noaa: { pick: "NOAA tidal stations only", name: "NOAA stations", long: "NOAA station predictions only" }, none: { pick: "No currents", name: "none", long: "none" } };
const CURRENTS = {
  sscofs: {
    blend: { pick: "SSCOFS + NOAA (default)", name: "SSCOFS + NOAA stations", long: "SSCOFS model + NOAA station predictions, blended within 5 km of stations" },
    sscofs: { pick: "SSCOFS, NOAA where far off", name: "SSCOFS", long: "SSCOFS model (NOAA predictions only where the model is far off)" },
    "sscofs-only": { pick: "SSCOFS model only", name: "SSCOFS", long: "SSCOFS model only" }, ...NOAA_ONLY },
  roms: {
    blend: { pick: "ROMS + NOAA (default)", name: "ROMS + NOAA stations", long: "ROMS model (PacIOOS) + NOAA station predictions, blended within 5 km of stations" },
    roms: { pick: "ROMS model only", name: "ROMS", long: "ROMS model (PacIOOS); NOAA stations past its last hour" }, ...NOAA_ONLY },
  none: NOAA_ONLY,
};
CURRENTS.bc = {
  blend: { pick: "CIOPS + stations (default)", name: "CIOPS + stations", long: "CIOPS model (Canada) + Canadian and NOAA station predictions, which take over in the passes" },
  roms: { pick: "CIOPS model only", name: "CIOPS", long: "CIOPS model (Canada) alone: far too weak in the passes" },
  noaa: { pick: "Tidal stations only", name: "stations", long: "Canadian and NOAA station predictions only" }, none: NOAA_ONLY.none };
const currentsHere = () => (inBC() ? CURRENTS.bc : CURRENTS[REGION.currentModel] || CURRENTS.none), curName = (mode) => currentsHere()[mode]?.name || mode, curLong = (mode) => currentsHere()[mode]?.long || mode;

// Which runs to use for tA..tB.
//  1. For each wind model of the panel's choice (in order) and each of its run lengths (HRRR: 18 h and 48 h), the
//     run to use: the newest posted one — unless an older run of the same length is already downloaded
//     and reaches the passage, in which case that one is kept unless you choose the newer (asked once
//     per newer run: a "keep cached" answer is remembered until an even newer run is out). Offline: the
//     cached runs.
//  2. The chain: each chosen run is used from where the runs before it end (less the 3 h blend) until it
//     ends (or, when comparing, every model for the whole passage); the hours it needs that aren't
//     downloaded are listed for confirmation.
// → {sources: [{model, cycle, short}], downloads: [{model, cycle, t0, t1, mb, label}], sscofs, refs} or null
let KEEP_KEY = "salishRouter.keep";
const keepGet = () => { try { return JSON.parse(localStorage.getItem(KEEP_KEY)) || {}; } catch { return {}; } };
const keepSet = (k) => { try { localStorage.setItem(KEEP_KEY, JSON.stringify(k)); } catch { /* */ } };
const ageH = (cycle) => (Date.now() - cycMs(cycle)) / 3600e3;
const ago = (cycle) => { const h = ageH(cycle); return h < 1.5 ? `${Math.round(h * 60)} min ago` : `${Math.round(h)} h ago`; };

// Clear downloads: every run kept here, by region, to tick. Earlier runs the plan on screen doesn't use are ticked to start with.
async function clearDownloads() {
  if (state.busy) return status("Wait for the plan to finish, then clear downloads.");
  const L_ = await api("/api/cache/runs").then((r) => r.json());
  if (!L_.length) return dialog("Clear downloads", "<p>No forecasts are kept here.</p>", "Close");
  const c = state.cfg, id = (q) => `${q.region}/${q.model}/${q.cycle}`, mine = new Set(c && state.result ? [...c.sources, ...(c.extra || []), { model: "sscofs", cycle: c.sscofsCycle }, { model: "roms", cycle: c.romsCycle }, { model: "ww3", cycle: c.swellCycle }, { model: "refs", cycle: c.refs }, { model: "chances", cycle: c.chances }].map((q) => id({ region: c.region, ...q })) : []);
  const older = (q) => !mine.has(id(q)) && L_.some((p) => p.region === q.region && p.model === q.model && p.maxLead >= q.maxLead && p.cycle > q.cycle);
  const regionsHere = [...new Set(L_.map((q) => q.region))], name = (r) => [...$("region").options].find((o) => o.value === r)?.text || r;
  const ends = (q) => cycMs(q.cycle) + q.maxLead * 3600e3, when = fmtD;
  const html = `<p>Ticked forecasts are deleted from ${LIVE ? "this browser" : "this computer"}. A later plan downloads what it needs again.</p>
    <p class="hint"><a href="#" data-pick="older">Earlier runs only</a> · <a href="#" data-pick="all">Everything</a> · <a href="#" data-pick="none">Nothing</a></p>
    <div style="max-height:45vh;overflow:auto">${regionsHere.map((r) => `<div class="choice"><b>${esc(name(r))}</b>${L_.filter((q) => q.region === r).map((q) => `<label><input type="checkbox" name="run" value="${id(q)}" data-mb="${q.mb}"${q.busy ? " disabled" : older(q) ? " checked data-older" : ""}> <span>${esc(q.short)} ${cycLabel(q.cycle)}, ${mbText(q.mb).replace("~", "")} <span class="hint">${q.busy ? "downloading now" : mine.has(id(q)) ? "used by the plan on screen" : ends(q) < Date.now() ? "forecast has ended" : `reaches ${when(ends(q))}`}</span></span></label>`).join("")}</div>`).join("")}</div>
    <p class="hint">Your settings, harbor positions, polars${LIVE ? " and the Library" : ", the Library, reports and offline charts"} stay.</p>`;
  const ans = await dialog("Clear downloads", html, "Clear", (d) => {
    const B = [...d.querySelectorAll("input[name=run]")], sum = () => { const on = B.filter((q) => q.checked); $("dlgOk").textContent = on.length ? `Clear ${on.length} (${mbText(on.reduce((a, q) => a + +q.dataset.mb, 0)).replace("~", "")})` : "Close"; };
    for (const q of B) q.onchange = sum;
    for (const a of d.querySelectorAll("[data-pick]")) a.onclick = (e) => { e.preventDefault(); for (const q of B) if (!q.disabled) q.checked = a.dataset.pick === "all" || (a.dataset.pick === "older" && "older" in q.dataset); sum(); };
    sum();
  });
  const runs = ans ? ans.getAll("run").map((v) => { const [region, model, cycle] = v.split("/"); return { region, model, cycle }; }) : [];
  if (!runs.length) return;
  const r = await api("/api/cache/clear", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ runs }) }).then((x) => x.json());
  status(r.error ? `Couldn't clear: ${r.error}` : `Cleared ${r.cleared} download${r.cleared === 1 ? "" : "s"}: ${mbText(r.freedMb).replace("~", "")} freed.${r.busy ? ` ${r.busy} still downloading: kept.` : ""}`);
  loadCatalog(false);
}

// The hours of the shared currents that are kept here: Map(run → [hour])
async function storedFlow() {
  const M = new Map(); if (!LIVE) return M;
  try { for (const q of await (await openStore()).keys()) { const k = q.url.match(/\/sscofs\/(\d{10})\/t1-f(\d{3})\./); if (k) M.set(k[1], [...(M.get(k[1]) || []), +k[2]]); } } catch { /* counted as not here */ }
  return M;
}
async function planData(tA, tB, o = {}) {
  const C = state.catalog, weather = $("weather").checked, compare = !!o.compare, keep = keepGet(), kept = state.fresh || state.lean ? {} : keep;      // (run again on fresh forecasts: an earlier "keep" doesn't count)
  // comparing: every model of the detail the passage is planned with (the 25 km ones only where the fine ones don't reach)
  let W0 = windModels(compare && !o.ticked);
  if (compare && !o.ticked) { const mine = windModels(), fine = W0.filter((m) => m.kind !== "global"); if (Math.max(0, ...fine.flatMap((m) => (m.upstream || m.cached).filter((q) => q.t1).map((q) => Date.parse(q.t1)))) >= tB) W0 = W0.filter((m) => m.kind !== "global" || mine[0] === m); }
  const gave = o.without || []; if (gave.length) {
    W0 = W0.filter((m) => !gave.includes(m.id)); const far = (m) => Math.max(0, ...[...(m.upstream || []), ...m.cached].filter((q) => q.t1).map((q) => Date.parse(q.t1)));
    if (Math.max(0, ...W0.map(far)) < tB) W0 = [...W0, ...windModels(true).filter((m) => !gave.includes(m.id) && !W0.includes(m) && far(m))];
  }
  if (bare()) W0 = [];
  const slots = windSlots(W0, tA, tB, kept, compare);
  // one run for the whole passage: the current model (ROMS) and the swell
  const single = (role, want) => { const m = want && C.models.find((x) => x.role === role); return m ? { m, pk: pickRun(m.id, m.short, (m.upstream || []).find((r) => r.cycle), m.cached, tA, tB, kept) } : null; };
  const cm = $("curMode").value, ocean = { roms: single("current", cm !== "none" && cm !== "noaa"), ww3: single("swell", !bare() && $("swellMode").value === "on") };
  const gone = [["roms", "currents"], ["ww3", "swell"]].filter(([k]) => ocean[k] && !ocean[k].pk);
  if (gone.length && !state.toldGone) {
    const what = gone.map((q) => q[1]).join(" or "), err = gone.some(([k]) => (ocean[k].m.upstream || [])[0]?.error);
    if (!(await dialog(`No ${what} right now`, `<p>${err ? `${inBC() ? "Canada's forecast server" : "PacIOOS's server"}, where the current and swell models come from, isn't answering, and no earlier run is stored here` : "No run of the current or swell model reaches these hours"}.</p><p>You can plan without: ${gone.some(([k]) => k === "roms") ? inBC() ? "the currents will be the tidal stations' alone, with none far from them" : "the route will take the water as still, so times and courses can be well off, most of all across the channels" : "seas will be from the local wind alone"}.</p>`, "Plan without"))) return null;
    state.toldGone = true;
  }
  const RF = C.models.find((m) => m.id === "refs"), wantRefs = RF && !bare() && $("refs").checked && o.refs !== false;
  // REFS is downloaded only for the Monte Carlo (o.refs === true); a plan uses a REFS run already here
  const refsCached = RF?.cached.filter((c) => overlaps(c, tA, tB)).sort((x, y) => (x.cycle < y.cycle ? 1 : -1))[0];
  const refsPick = !wantRefs ? null : o.refs === true ? pickRun("refs", modelName("refs"), (RF.upstream || []).find((r) => r.cycle), RF.cached, tA, tB, kept) : refsCached ? { use: { ...refsCached, offline: true } } : null;
  const S = C.sscofs, mode = $("curMode").value, wantS = REGION.currentModel === "sscofs" && mode !== "none" && mode !== "noaa";
  const ALL72 = Array.from({ length: 73 }, (_, i) => i);
  const sUp = S.upstream?.cycle ? { ...S.upstream, maxLead: 72, leads: ALL72 } : null;
  const sPick = wantS ? pickRun("sscofs", "SSCOFS", sUp, S.cached.map((c) => ({ ...c, maxLead: 72 })), tA, tB, kept) : null;
  // Under way: a daily run of the currents will do for two days, as they're mostly tide; the newest from NOAA itself is 3.4 MB an hour. Hours of the shared copy are counted too
  const held = state.lean && sPick?.choice && !sPick.choice.short && ageH(sPick.choice.cached.cycle) < 48; if (held) { sPick.use = { ...sPick.choice.cached, keep: true }; sPick.choice = null; }
  const stay = state.lean ? hereChain(W0, tA, tB) : null, flow = state.lean && wantS ? await storedFlow() : null;
  const every = [...slots.map((x) => x.pk), refsPick, sPick, ocean.roms?.pk, ocean.ww3?.pk].filter(Boolean), asks = every.some((p) => p.choice), picks = every.filter((p) => { if (asks && !p.choice && p.held) { p.choice = p.held; p.choice.held = true; } return p.choice; }), choices = picks.map((p) => p.choice);
  const choose = (old) => { for (const p of picks) p.use = old(p.choice) ? { ...p.choice.cached, keep: true } : p.choice.newer; return build(); };
  // 2. the chain, and the hours to download, for the runs chosen
  function build(chain = chainOf(slots, tA, tB, compare), here = false) {
  const sources = [], downloads = [];
  const need = (m, run, { t0, t1 }, why) => {
    // (under way for the next 6 hours: they come again with every newer run, and minutes further off than that are beyond any forecast)
    const g = toGet(m, run, t0, t1, undefined, $("quarter").checked && m.role === "wind" && !(state.lean && run.keep) ? (state.lean ? Math.min(t1, Date.now() + 6 * 3600e3) : t1) : 0);
    if (g.n) downloads.push({ model: m.id, cycle: run.cycle, short: m.short, ...g.span, quarter: g.quarter, mb: g.mb, label: `${m.short} ${cycLabel(run.cycle)}${run.keep ? " (missing hours of the kept run)" : ""}`, why });
  };
  for (const { m, run, t0, t1 } of chain) {
    sources.push({ model: m.id, cycle: run.cycle, short: m.short, end: Date.parse(run.t1) });
    need(m, run, { t0, t1 }, o.why || (gave.length ? `instead of ${gave.map((i) => WIND_INFO[i]?.[0] || i).join(" and ")}, which couldn't be downloaded` : compare && m.id !== slots[0]?.m.id ? "to compare models" : "the route's wind"));
  }
  // Other forecasts of the same hours, for the uncertainty runs only (o.runs: how many older runs): the other wind model where
  // there is one, and older runs of the model that covers the middle of the passage. Wind only.
  const extra = [];
  if (o.runs) {
    const mid = o.tMid ?? (tA + tB) / 2, reach = (c, L) => cycMs(c) <= mid && cycMs(c) + L * 3600e3 >= mid;
    const idOf = (ms) => new Date(ms).toISOString().slice(0, 13).replace(/[-T]/g, "");
    const add = (m, cycle, L, why) => {
      if (extra.some((e) => e.model === m.id && e.cycle === cycle) || sources.some((q) => q.model === m.id && q.cycle === cycle) || !reach(cycle, L)) return;
      extra.push({ model: m.id, cycle, short: m.short });
      const t0 = new Date(cycMs(cycle)).toISOString(), t1 = new Date(cycMs(cycle) + L * 3600e3).toISOString(), g = toGet(m, { cycle, t0, t1, leads: m.kind === "global" ? (m.upstream || []).find((q) => q.maxLead === L)?.leads || long(m).leads : Array.from({ length: L + 1 }, (_, i) => i) }, Math.max(tA, cycMs(cycle)), Math.min(tB, cycMs(cycle) + L * 3600e3), false);
      if (g.n) downloads.push({ model: m.id, cycle, short: m.short, ...g.span, mb: g.mb, label: `${m.short} ${cycLabel(cycle)}`, why, optional: true, weather: false });
    };
    const long = (m) => [...(m.upstream || []).filter((q) => q.cycle), ...m.cached].sort((p, q) => q.maxLead - p.maxLead || (p.cycle < q.cycle ? 1 : -1))[0];
    const W = windModels(), main = W.find((m) => long(m) && reach(long(m).cycle, long(m).maxLead)) || W[0];
    for (const m of W) if (m !== main && (m.kind === "global") === (main?.kind === "global") && long(m)) add(m, long(m).cycle, long(m).maxLead, "the other model's view");
    if (main && long(main)) for (let k = 1; k <= o.runs; k++) add(main, idOf(cycMs(long(main).cycle) - k * (main.id === "ecmwf" ? 12 : 6) * 3600e3), long(main).maxLead, "an older run, to see how the forecast has moved");
  }
  // REFS's five members, each as another forecast of the same hours (o.members): from the REFS run in use
  if (o.members) {
    const run = refsPick?.use || (RF?.upstream || []).find((r) => r.cycle) || refsCached; let n = 0;
    if (run) for (const m of C.models.filter((x) => x.role === "member")) {
      const t0 = Math.max(tA, cycMs(run.cycle)), t1 = Math.min(tB, cycMs(run.cycle) + 60 * 3600e3); if (!(t1 > t0)) continue;
      const g = toGet(m, { cycle: run.cycle, leads: Array.from({ length: 61 }, (_, i) => i), offline: run.offline }, t0, t1, false); if (run.offline && !m.cached.some((c) => c.cycle === run.cycle)) continue;
      extra.push({ model: m.id, cycle: run.cycle, short: m.short }); n++;
      if (g.n) downloads.push({ model: m.id, cycle: run.cycle, short: m.short, ...g.span, mb: g.mb, label: `${m.short} ${cycLabel(run.cycle)}`, why: "one of the ensemble's own forecasts", optional: true, weather: false });
    }
    if (!n) state.dlNotes = [...(state.dlNotes || []), "No REFS run with its members reaches these hours: done without them"];
  }
  let refs = null;
  if (refsPick) { const run = refsPick.use; refs = run.cycle; need(RF, run, { t0: Math.max(tA, Date.parse(run.t0)), t1: Math.min(tB, Date.parse(run.t1)) }, "ensemble spread for the Monte Carlo"); }
  // The chances of strong wind and fog: with the weather, from the newest run. One already here that covers the passage will do for 12 hours.
  let chances = null;
  const CM = C.models.find((m) => m.role === "chances");
  if (CM && weather && !bare() && $("refs").checked) {
    const up = (CM.upstream || []).find((r) => r.cycle), clip = (r) => ({ t0: Math.max(tA, Date.parse(r.t0)), t1: Math.min(tB, Date.parse(r.t1)) }), full = (r) => !toGet(CM, { ...r, leads: up?.leads }, clip(r).t0, clip(r).t1).n;
    const here = CM.cached.filter((r) => overlaps(r, tA, tB)).sort((x, y) => (x.cycle < y.cycle ? 1 : -1)), ok = here.find((r) => ageH(r.cycle) < 12 && Date.parse(r.t1) >= Math.min(tB, up ? Date.parse(up.t1) : 0) && full(r));
    const run = ok || (up && overlaps(up, tA, tB) ? up : here[0] ? { ...here[0], offline: true } : null);
    if (run) { chances = run.cycle; const n0 = downloads.length; need(CM, run, clip(run), "chances of strong wind and fog"); if (downloads.length > n0) downloads.at(-1).optional = true; }
  }
  const cycles = {};
  for (const [k, x] of Object.entries(ocean)) if (x?.pk) {
    const run = x.pk.use; cycles[k] = run.cycle;
    need(x.m, run, { t0: Math.max(tA, Date.parse(run.t0)), t1: Math.min(tB, Date.parse(run.t1)) }, k === "roms" ? "currents" : "swell");
  }
  let sscofs = null;
  if (sPick) {
    const lacks = (c) => missingLeads(ALL72, cycMs(c.cycle), { t0: tA, t1: tB }, c.shared ? flow?.get(c.cycle) || [] : c.leads).length, mine = here && flow ? S.cached.find((c) => cycMs(c.cycle) <= tA && cycMs(c.cycle) + 72 * 3600e3 >= tB && !lacks(c)) : null;
    const run = mine ? { ...mine, offline: true } : sPick.use; sscofs = run.cycle;
    const have = S.cached.find((c) => c.cycle === run.cycle), lack = (h) => missingLeads(ALL72, cycMs(run.cycle), { t0: tA, t1: tB }, h), some = run.offline ? [] : lack(have?.leads || []), miss = some.length && have?.gone ? lack([]) : some;      // (gone: begun from the shared copy, which has moved on, so all of it is read again)
    if (miss.length) downloads.push({ model: "sscofs", cycle: run.cycle, t0: tA, t1: tB, mb: Math.round(miss.length * (have?.mbPerHour || S.upstream?.mbPerHour || 5.4)), label: `SSCOFS ${cycLabel(run.cycle)}`, why: "currents" });
  }
  const also = flow && S.cached.find((c) => c.cycle === sscofs)?.shared ? missingLeads(ALL72, cycMs(sscofs), { t0: tA, t1: tB }, flow.get(sscofs) || []).length * 0.21 : 0;      // (MB of the shared currents, read as the plan is made)
  return { also, sources, extra, downloads, sscofs, refs, chances, weather, roms: cycles.roms || null, swell: cycles.ww3 || null };
  }
  // 3. one question for both: which runs (once per newer run), and the download that goes with them
  const newest = !!state.fresh || choices.some((q) => tooOld(q.key.split(":")[0], q.cached.cycle, q.newer.cycle) || q.short);                                  // (a saved passage opened to run again: the newest are chosen to start with)
  let plan_ = choose(() => true);
  const mb = (p) => p.downloads.reduce((x, q) => x + q.mb, p.also || 0), mine = () => { const a = choose(() => true), b = stay && build(stay, true); return b && mb(b) <= mb(a) ? b : a; };
  if (o.peek) { const a = mine(), b = choose(() => false); return { keep: mb(a), fresh: mb(b), newer: isNewer(chainOf(slots, tA, tB), W0, Date.now()) || [sPick, ocean.roms?.pk, ocean.ww3?.pk].some((p) => p?.choice), reach: a.sources.length > 0, runs: b.sources.map((q) => `${q.short} ${cycLabel(q.cycle)}`) }; }
  // (asked for from the Underway screen, which has said how much it is: no questions here)
  if (state.auto) {
    plan_ = state.auto.fresh ? choose(() => false) : mine(); const all = mb(plan_) + (state.auto.used || 0);      // (fetched in two goes: both count)
    if (all > state.auto.mb + 0.5) throw new Error(`it needs ${mbText(all)} of forecast, more than allowed`); state.auto.used = all; return plan_;
  }
  if (!choices.length && !plan_.downloads.length) return plan_;
  const size = (p) => (p.downloads.length ? `downloads ${mbText(mb(p))}` : "nothing to download");
  const list = (p) => (p.downloads.length ? `<p>${compare ? "Every wind model for the whole passage, to compare them" : "To download, only the hours that aren't here yet"}:</p><ul class="notes">${p.downloads.map((q) => `<li>${esc(q.label)}: ${fmtT(q.t0)} → ${fmtT(q.t1)}, ${mbText(q.mb)} <span class="hint">— ${esc(q.why || "")}</span></li>`).join("")}</ul>` : `<p class="hint">Nothing to download.</p>`);
  const okText = (p) => (p.downloads.length ? `Download ${mbText(mb(p))} and continue` : "Continue");
  const oldest = Math.max(0, ...choices.map((q) => ageH(q.cached.cycle))), sizeNew = choices.length ? size(choose(() => false)) : "", sizeOld = size(choose(() => true)); if (choices.length) plan_ = choose((q) => q.held || !newest);      // (one kept before by choice stays kept until it's changed here, and its age is said)
  const heldNow = choices.filter((q) => q.held), first = (q) => q.held || !newest;
  const html = (choices.length ? `<div class="choice"><label><input type="radio" name="runs" value="old"${newest ? "" : " checked"}> <span><b>Keep the forecasts already here</b><br><span class="hint">issued up to ${Math.round(oldest)} h ago; ${sizeOld}</span>${choices.filter((q) => q.short).map((q) => `<br><span class="warn">${esc(q.label)} then ends ${fmtT(cycMs(q.cached.cycle) + q.cached.maxLead * 3600e3)}, which may be before you arrive</span>`).join("")}</span></label>
      <label><input type="radio" name="runs" value="new"${newest && !heldNow.length ? " checked" : ""}> <span><b>Use the newest</b><br><span class="hint">${sizeNew}</span></span></label></div>
      ${heldNow.length ? `<p class="warn">${heldNow.map((q) => `${esc(q.label)} stays at ${cycLabel(q.cached.cycle)}, issued ${ago(q.cached.cycle)}`).join("; ")}: you chose to keep it before. Change it under each model below.</p>` : ""}
      <details class="each"${heldNow.length ? " open" : ""}><summary>Choose model by model</summary>${choices.map((q) => `<div class="choice"><b>${esc(q.label)}${q.newer.maxLead ? ` (${q.newer.maxLead} h runs)` : ""}</b>
        <label><input type="radio" name="${q.key}" value="old"${first(q) ? " checked" : ""}> Keep ${cycLabel(q.cached.cycle)} (issued ${ago(q.cached.cycle)}, to ${fmtT(Date.parse(q.cached.t1))})</label>
        <label><input type="radio" name="${q.key}" value="new"${first(q) ? "" : " checked"}> Newer: ${cycLabel(q.newer.cycle)} (issued ${ago(q.newer.cycle)}, to ${fmtT(Date.parse(q.newer.t1))})</label></div>`).join("")}</details>` : "") +
    `<div data-list>${list(plan_)}</div>`;
  const ans = await dialog(choices.length ? "Which forecasts?" : `Download for ${state.action || "this plan"}?`, html, okText(plan_), (dl) => {
    const radios = [...dl.querySelectorAll(".each input[type=radio]")], both = [...dl.querySelectorAll("input[name=runs]")];
    const redo = () => { const old = new Set(radios.filter((r) => r.checked && r.value === "old").map((r) => r.name)); plan_ = choose((q) => old.has(q.key)); dl.querySelector("[data-list]").innerHTML = list(plan_); $("dlgOk").textContent = okText(plan_); both.forEach((r) => (r.checked = r.value === "old" ? old.size === choices.length : old.size === 0)); };
    for (const r of both) r.onchange = () => { for (const q of radios) q.checked = q.value === r.value; redo(); };
    for (const r of radios) r.onchange = redo;
  });
  if (!ans) return null;
  for (const q of choices) { if (ans.get(q.key) === "old") keep[q.key] = { cached: q.cached.cycle, declined: q.newer.cycle, at: Date.now() }; else delete keep[q.key]; }
  if (choices.length) keepSet(keep);
  return plan_;
}

const AGREE = "I understand";
// What this is and isn't: once, the first time it's opened. (1: asked again only if what it says changes)
async function firstWord() {
  try { if (localStorage.getItem("sre.agreed") === "1") return; } catch { return; }      // (a private window would ask every time; the line under the plan stays)
  const ok = await dialog("Before you use it", `<p>Sail Router Explorer helps you <b>plan</b> a passage${APP ? " and <b>steer by the plan</b>" : ""}. It is <b>not for navigation</b>.</p>
    <ul><li>Forecasts, currents, depths and charts here can be wrong, old or missing.</li><li>It doesn't see traffic, debris or your boat's condition.</li><li>Check official charts, forecasts and notices, and keep a proper lookout.</li></ul>
    <p>You're responsible for your boat and everyone aboard. <a href="guide.html#disclaimer" target="_blank" rel="noopener">Read more</a></p>`, AGREE);
  if (ok) try { localStorage.setItem("sre.agreed", "1"); } catch { /* */ }
}
function dialog(title, html, ok = "Continue", setup = null) {
  if (state.auto) { const d = document.createElement("div"); d.innerHTML = html; const go = /^No .* right now$/.test(title); if (!go) state.auto.said = `${title.replace(/\?$/, "")}. ${d.textContent}`; return Promise.resolve(go ? new FormData() : null); }      // (nobody can see it: said by the Underway screen instead)
  return new Promise((res) => {
    const d = $("dlg");
    $("dlgTitle").textContent = title; $("dlgBody").innerHTML = html; $("dlgOk").textContent = ok; d.querySelector("menu .ghost").hidden = ok === "Close" || ok === AGREE;      // (nothing to cancel)
    d.returnValue = "";                                   // (Esc must cancel, not repeat the last answer)
    setup?.(d);
    d.onclose = () => res(d.returnValue === "ok" ? new FormData(d.querySelector("form")) : null);
    d.showModal();
  });
}

async function download(list, g = state.gen, quiet = false) {
  if (!list.length) return true;
  const jobs = [];
  for (const d of list) {
    const r = await api("/api/download", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ region: REGION.region, model: d.model, cycle: d.cycle, t0: new Date(d.t0).toISOString(), t1: new Date(d.t1).toISOString(), weather: d.weather ?? $("weather").checked, ...(d.quarter ? { quarter: new Date(d.quarter).toISOString() } : {}), trigger: state.action || "", why: d.why || "" }) }).then((r) => r.json());
    if (r.job) jobs.push({ id: r.job, label: d.label, optional: d.optional });
  }
  for (;;) {
    const st = await Promise.all(jobs.map((j) => api(`/api/job?id=${j.id}`).then((r) => r.json())));
    const done = st.reduce((a, s) => a + (s.done || 0), 0), total = st.reduce((a, s) => a + (s.total || 0), 0), mb = st.reduce((a, s) => a + (s.bytes || 0), 0) / 1e6;
    status(`Downloading ${jobs.map((j) => j.label).join(", ")}: ${done}/${total} parts, ${mb.toFixed(0)} MB${st.some((s) => s.note && s.state === "running") ? `. ${st.find((s) => s.note).note}` : ""}`, true);
    live(g);                                                       // (Stop: the server finishes its downloads; the page moves on)
    if (st.every((s) => s.state !== "running")) {
      for (const s of st) if (s.error === "no such job") Object.assign(s, { state: "failed", errors: [], error: "the local app was restarted during it" });
      const bad = st.map((s, i) => [s, jobs[i]]).filter(([s]) => s.state === "failed" || s.errors?.length);
      if (bad.length) console.warn("download problems", bad);
      const failed = bad.filter(([s, j]) => s.state === "failed" && !j.optional);      // (an older run that's gone from NOAA: done without)
      state.dlNotes = bad.filter(([, j]) => !j.optional).map(([s, j]) => `${j.label}${s.state === "failed" ? "" : `: ${s.errors.length} of ${s.total} hours`} couldn't be downloaded${/50[03]|slow down|no connection|no answer|failed to fetch|load failed|networkerror/i.test(`${s.error || ""} ${s.errors?.[0] || ""}`) ? " (its server is busy or out of reach: try again in a few minutes)" : ""}`);
      if (failed.length === jobs.length && !quiet) await dialog("Download failed", `<ul class="notes">${state.dlNotes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>`, "Close");
      return failed.length < jobs.length;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

// Data ready for tA..tB → the workers set up with it. → info or null
// (what a browser says when there's no signal is no help: "Load failed", "Failed to fetch")
// Why there's no wind forecast: the server, a departure gone by, or one too far ahead
function noWindWhy(tA) {
  const lost = windModels().filter((m) => (m.upstream || [])[0]?.error || !(m.upstream || []).some((q) => q.cycle));
  if (tA < Date.now() - 24 * 3600e3 && departMs() < Date.now() - 12 * 3600e3) return "This departure is in the past, and no forecast kept here covers it. Choose a later one.";
  if (lost.length) return `${lost.map((m) => esc(m.short)).join(" and ")} couldn't be reached just now, and no earlier run here covers this departure. Try again in a few minutes, or tick another model under <b>Forecasts</b>.`;
  return `No wind forecast reaches this departure yet. ${inBC() ? "HRDPS goes 2 days ahead" : REGION.domain === "hi" ? "RRFS goes 3½ days ahead" : "HRRR goes 2 days ahead and RRFS 3½"}; ECMWF and GFS go 10, less finely: tick one under <b>Forecasts</b>, or choose an earlier departure.`;
}
const wentWrong = (e) => (/not valid json|unexpected token|JSON\.parse|string did not match/i.test(e.message) ? "The forecast helper gave an answer that couldn't be read. Try again; if it goes on, restart the app." : /load failed|failed to fetch|networkerror|not connected to the internet/i.test(e.message) ? "No signal, and the forecasts stored here don't cover all of this plan. Try an earlier departure or a shorter passage, or plan again with a signal." : `Error: ${e.message}`);
async function prepare(tA, tB, o = {}) {
  const g = state.gen; state.dlNotes = [];
  status("Checking the model runs…", true);
  await loadCatalog(true, o.pool ? { tA, tB } : undefined); live(g);
  // A wind model none of whose servers will give it is done without: planned again with the others you tick, then with any that reach (each asked first).
  const without = [], notes = []; let p;
  for (;;) {
    p = await planData(tA, tB, { ...o, without }); live(g);
    if (!p) { status("Canceled."); return null; }
    const ok = await download(p.downloads, g, p.sources.length > 0 && without.length < 3); live(g); notes.push(...state.dlNotes); state.dlNotes = [...new Set(notes)];
    if (!p.downloads.length) break;
    await loadCatalog(false, o.pool ? { tA, tB } : undefined); live(g);
    const lost = p.sources.filter((q) => !state.catalog?.models.find((m) => m.id === q.model)?.cached.some((c) => c.cycle === q.cycle)); if (!lost.length) { if (!ok && !p.sources.length) { status("Download failed."); return null; } break; }
    if (without.length >= 3) { status("Download failed."); return null; }
    without.push(...lost.map((q) => q.model));
  }
  if (!p.sources.length && !bare()) { status("No forecast reaches this departure."); if (o.bareOk) return null; await dialog("No wind forecast for this departure", `<p>${noWindWhy(tA)}</p>`, "Close"); return null; }
  const cfg = { region: REGION.region, sources: p.sources, quarter: $("quarter").checked, tA, tB, currents: $("curMode").value, sscofsCycle: p.sscofs, romsCycle: p.roms, swellCycle: p.swell, extra: p.extra, smoothKm: +$("smooth").value, refs: p.refs, chances: p.chances, noWind: bare() }; if (!o.pool) state.cfg = cfg;
  // the Canadian stations' predictions near the passage, asked of their own service and kept here (chs.js)
  if (inBC() && cfg.currents !== "none") { state.chs ||= (await fetch(staticUrl(REGION.region, "currents.json")).then((r) => r.json()).catch(() => ({}))).chs || []; await fetchChs(REGION.region, state.chs, o.near || waypoints().filter((w) => Number.isFinite(w.lat)), tA - 24 * 3600e3, tB + 24 * 3600e3, (m) => status(m, true)).catch(() => []); live(g); }
  status("Loading the data into the routers…", true);
  const info = await (o.pool || state.pool).init(cfg, (m) => status(m, true));
  live(g); if (o.pool) return info;
  state.info = info;
  if (LIVE && info?.sscofs?.lost && info.sscofs.shared) api("/api/currents/lost").catch(() => {});      // (the next plan asks NOAA itself)
  requestField();                                                // (the moving current, now there's data)
  return info;
}

// As prepare, for one route: with no wind forecast to be had (too far ahead, or no signal), it can still be planned at a steady speed. Asked, never done unasked.
async function prepareOr(tA, tB) {
  const g = state.gen; let why = "";
  try { const i = await prepare(tA, tB, { bareOk: true }); if (i || bare() || !/^(No forecast reaches|Download failed)/.test($("status").textContent)) return i; why = $("status").textContent.startsWith("No forecast") ? noWindWhy(tA) : "The wind forecast couldn't be downloaded."; }
  catch (e) { if (e instanceof Stopped || e.message === "stopped" || bare() || !/^No signal/.test(wentWrong(e))) throw e; why = "There's no signal, and the wind forecasts kept here don't cover this passage."; }
  live(g); if (!(await dialog("Plan without a wind forecast?", `<p>${why}</p><p>You can still have a route: the quickest safe way by water at a steady ${steadyKn()} kn, with the tidal currents that are here. It says nothing of wind, seas or sails. Plan again when there's a forecast.</p>`, "Plan without it"))) { status("Canceled."); return null; }
  live(g); state.bare = true; return prepare(tA, tB);
}

// ---------------------------------------------------------------- where I am now, with no plan (around.js)
// The forecast round a place for the next 18 hours. From the data already loaded when that covers it; else what's missing is fetched: by the usual question on the
// page, or (state.auto) as the Underway screen said. With no wind forecast to be had, the currents alone.
const inRegion = (lat, lon) => { const B = REGION.bbox; if (!(lat >= B.latMin && lat <= B.latMax && lon >= B.lonMin && lon <= B.lonMax)) throw new Error(`the planner is set to ${REGION.label}, and you're outside it. Change the region on the planner`); };
async function forecastRound(lat, lon, { fresh = false } = {}) {
  const now = Date.now(), near = [{ lat, lon }], C = state.pool.cfg, L = (state.nogo?.zones || []).filter((z) => z.on);
  inRegion(lat, lon); const T = (hours) => ({ first: true, boat: boatSettings(), around: { lat, lon, t0: now, hours, minDm: +$("minDepth").value, zones: L, closed: $("closedAreas").checked } }); let q = null;
  if (!fresh && C && !C.noWind && C.sources.length && C.region === REGION.region && C.currents === $("curMode").value && C.tA <= now && C.tB >= now + 6 * 3600e3 && (!state.busy || state.after)) q = await state.pool.run(T(Math.min(18, Math.floor((C.tB - now) / 3600e3))));
  else {
    if (!(await putOff())) throw new Error("the planner is still working: try again in a moment");
    progressGen = state.gen; state.action = "the forecast where you are"; const turn = busy(true); const pool = new Pool(1), o = { pool, near, refs: false, bareOk: true };
    try {
      let i = null; state.force = "wind"; try { i = await prepare(now - 3600e3, now + 19 * 3600e3, o); } catch (e) { if (e instanceof Stopped || e.message === "stopped" || state.auto) throw e; }
      if (!i) { if ($("status").textContent === "Canceled.") return null; state.force = "none"; if (!(await prepare(now - 3600e3, now + 19 * 3600e3, o))) return null; }
      status("Reading the forecast round you…", true); q = await pool.run(T(18));
    } finally { state.force = null; pool.terminate(); busy(false, turn); status(ready()); }
  }
  if (!q?.ok) throw new Error(q?.reason || "it couldn't be read");
  const s = (t) => Math.round(t / 1000), sun = [-1, 0, 1, 2, 3].map((d) => sunTimes(now + d * 24 * 3600e3, lat, lon)).filter((d) => Number.isFinite(d?.rise) && Number.isFinite(d?.set)).map((d) => [s(d.rise), s(d.set)]);
  const seen = new Set(), places = [...(state.manual?.lib.marks || []), ...(state.manual?.r.pts || []).filter((p) => p.name), ...Object.values(state.custom), ...state.places].filter((p) => Number.isFinite(p.lat) && p.name && !/^My position/.test(p.name)).map((p) => ({ name: plain(p.name.split(" (")[0]).slice(0, 40), lat: +p.lat.toFixed(5), lon: +p.lon.toFixed(5) })).filter((p) => { const k = `${p.name}|${p.lat.toFixed(3)}|${p.lon.toFixed(3)}`; return !seen.has(k) && seen.add(k); }).slice(0, 400);
  return { format: AROUND, version: AROUND_VERSION, made: s(now), region: REGION.region, label: REGION.label, tz: REGION.tz, magvar: MAGVAR, currents: curName((C && q.around.n < 19 ? C : { currents: $("curMode").value }).currents), sun, places, ...q.around, ...(q.table ? { boat: { ...q.table, name: state.polars[$("boat").value]?.name || null } } : {}) };
}
// On the page (web, Mac and phone): found, read, and shown in a table
function whereNow() {
  if (!APP && !navigator.geolocation) return status("This browser can't give its position.");
  status("Finding where you are…", true);
  getPosition(async ({ coords: c }) => { try { const A = await forecastRound(c.latitude, c.longitude); if (A) { showRound(A, c); status(ready()); } } catch (e) { if (!(e instanceof Stopped) && e.message !== "stopped") { console.error(e); status(`No forecast for where you are: ${e.message}.`); } } },
    (e) => status(e.code === 1 ? `Location is blocked: allow it in ${APP ? "the device's Settings" : "the browser's settings"}.` : "Your position couldn't be found."));
}
function showRound(A, c) {
  const at = (h) => readAround(A, c.latitude, c.longitude, Date.now() + h * 3600e3), q = at(0), m = magOf, wind = (w) => (w ? `${m(w.from)} ${f0(w.kt)} kt` : "–"), cur = (v) => (!v ? "no data" : v.kt < 0.1 ? "slack" : `${f1(v.kt)} kn to ${m(v.to)}`), rows = [...Array(Math.min(13, A.n)).keys()].map((h) => [h, at(h)]).filter(([, r]) => r);
  state.meAt ||= L.circleMarker([0, 0], { radius: 7, color: "#fff", weight: 2, fillColor: "#1d4e89", fillOpacity: 1, interactive: false }).addTo(map); state.meAt.setLatLng([c.latitude, c.longitude]); map.panTo([c.latitude, c.longitude]);
  dialog("Where you are now", `<p>${latlon(c.latitude, c.longitude)}</p><div class="kpis">${kpi(q?.wind ? `${f0(q.wind.kt)} kt` : "–", q?.wind ? `wind from ${m(q.wind.from)}, gusts ${f0(q.wind.gust)}` : "no wind forecast here")}${kpi(q?.current ? (q.current.kt < 0.1 ? "slack" : `${f1(q.current.kt)} kn`) : "–", q?.current ? (q.current.kt < 0.1 ? "current" : `current toward ${m(q.current.to)}`) : "no current known here")}</div>
    <table><tr><th>Time ${zn(Date.now())}</th><th>Wind from</th><th>Gust</th><th>Current</th></tr>${rows.map(([h, r]) => `<tr><td>${h ? fmtT(Date.now() + h * 3600e3) : "Now"}</td><td>${wind(r.wind)}</td><td>${r.wind ? f0(r.wind.gust) : "–"}</td><td>${cur(r.current)}</td></tr>`).join("")}</table>
    <p class="hint">Forecast, not measured: ${esc(q?.src || "no wind forecast")}${A.currents ? `; current: ${esc(A.currents)}` : ""}. Directions are ${north.word}.</p>`, "Close");
}
// What the Underway screen asks of the planner, which is behind it (UnderwayScreen.swift, Renew.swift). Each answers, or throws with the reason in words.
// mb: how much may be downloaded for it
const forApp = {
  // what it would take: { keep, fresh (MB), newer, runs }, for a passage of so many hours from now
  async peek({ hours = 12, around = false, lat, lon, setup = "", planners = false }) {      // planners: by the settings on the planner now; what differs from the plan's is said all the same
    inRegion(lat, lon);
    const now = Date.now(), w = around ? { tA: now - 3600e3, tB: now + hours * 3600e3 } : aheadWindow(now, hours); if (state.busy && !state.after) throw new Error("the planner is still working"); if (around) state.force = "wind";
    const differs = setupOf(setup)?.names || []; state.lean = true;
    try { return await madeWith(planners ? "" : setup, async () => { await loadCatalog(true, w); const p = await planData(w.tA, w.tB, { peek: true, refs: false }); return { ...(p?.fresh != null ? p : { keep: 0, fresh: 0, newer: false, reach: true, runs: [] }), differs }; }); } finally { state.force = null; state.lean = false; }
  },
  async around({ lat, lon, fresh = false, mb = 0 }) { state.auto = { fresh, mb, said: "" }; state.lean = true; try { const A = await forecastRound(lat, lon, { fresh }); if (!A) throw new Error(state.auto.said || "no forecast could be had"); return JSON.stringify(A); } finally { state.auto = null; state.lean = false; } },
  // A new plan from where the boat is to where she's going, by the settings her plan was made with (setup; "": by those on the planner now), and against the line
  // she has → { plan, must, gain, left, apart, arrive } (renewal.js)
  async renew({ lat, lon, to, line = [], via = [], fresh = false, mb = 0, hours = 0, setup = "" }) {
    if (!(await putOff())) throw new Error("the planner is still working: try again in a moment"); const before = state.result; state.auto = { fresh, mb, hours, said: "" }; state.lean = true; state.under = tripOf(setup) || state.under || "-";
    try { return await madeWith(setup, async (keep) => {
      inRegion(lat, lon); { const Z = setupOf(setup)?.zones || []; if (Z.length) state.nogo.add(Z); }
      setMode("plan"); endsOnly([{ lat, lon, name: "My position" }, ...via, to]); for (const p of via) addVia(ownPlace(p)); drawWaypoints(); $("depart").value = localInput(Math.floor(Date.now() / 60e3) * 60e3); await plan(); const r = state.result;
      if (r === before || !r?.ok) throw new Error(r !== before && r?.reason || state.auto.said || $("status").textContent);
      // the line she has, sailed from here on the same forecast: the fair comparison, if it's clear water
      let shut = ""; if (line.length > 1) try { shut = legFaults(await state.nogo.charts(), line, { mast: +$("airFt").value / FT, minDm: +$("minDepth").value, zones: state.nogo.zones, closed: $("closedAreas").checked, clearNm: 0 }).flatMap((f) => f.bad)[0] || ""; } catch { /* no chart: compared as drawn */ }
      const q = line.length > 1 && !r.noWind && !shut ? (await state.pool.run({ ...task(r.t0, null, false), sim: { lines: [line], full: true } })).runs?.[0] : null, T = (t) => fmtT(t, { weekday: undefined }), m = q?.ok ? Math.round((q.t1 - r.t1) / 60e3) : 0, e = q?.ok ? q.stats.motorH - r.stats.motorH : 0;
      const o = JSON.parse(await packUnderway()); o.instead = `Arrive ${T(r.t1)}${shut ? `. The route you have isn't clear: ${/^crosses/.test(shut) ? `it ${shut}` : /^under/.test(shut) ? `it goes ${shut}` : /^charted/.test(shut) ? `it's ${shut}` : `there's a ${shut}`}` : !q ? "" : q.ok ? `, ${Math.abs(m) < 3 ? "about the same as" : `${durMin(Math.abs(m) / 60)} ${m > 0 ? "sooner" : "later"} than`} on the route you have` : ". The route you have can't be sailed from here on this forecast"}.${Math.abs(e) > 0.15 ? ` Engine ${durMin(Math.abs(e))} ${e > 0 ? "less" : "more"}.` : ""}`;
      const A = against(r, lineOf(r), q, line, { goal: $("goal").value, shut }); o.instead += wayText(A.apart, r.stats.nm); keep(); return { plan: JSON.stringify(o), ...A, arrive: T(r.t1) };
    }); } finally { state.auto = null; state.lean = false; state.under = null; if (globalThis.sreResting) state.pool.trim(); }      // (at once: with the phone locked next, iOS stops the page before its minute is up)
  },
};

// ---------------------------------------------------------------- saved passages (passage.js holds the file's own rules)
const SAVED = "sre.saved", TO_OPEN = "sre.toOpen";
const savedAll = () => { try { return JSON.parse(localStorage.getItem(SAVED)) || []; } catch { return []; } };
const shortName2 = (w) => `${w[0].name.split(" (")[0]} to ${w.at(-1).name.split(" (")[0]}`;
const samePolar = (a, b) => JSON.stringify([a.twa, a.tws, a.bsp]) === JSON.stringify([b.twa, b.tws, b.bsp]);
function passageText() {
  const w = waypoints(), P = state.polars[$("boat").value], r = state.result, fresh = r?.ok && state.planKey === settingsKey(), t = departMs();
  return JSON.stringify(writePassage({ app: state.catalog?.version || "", region: REGION.region, points: w, departLocal: $("depart").value, departUtc: Number.isFinite(t) ? new Date(t).toISOString() : null,
    boat: P ? { name: P.name, polar: { twa: P.twa, tws: P.tws, bsp: P.bsp } } : null, get: (id) => { const e = $(id); return !e ? undefined : e.type === "checkbox" ? e.checked : e.type === "number" && e.value !== "" ? +e.value : e.value; },
    result: fresh ? { depart: new Date(r.t0).toISOString(), hours: +r.stats.hours.toFixed(3), nm: +r.stats.nm.toFixed(2), motor_h: +r.stats.motorH.toFixed(3), max_gust_kt: +r.stats.maxGust.toFixed(1) } : null, zones: state.viewing?.zones || state.nogo?.zones || [] }), null, 1);
}
// The settings a plan is made with go with it to the Underway screen, so a new route from under way is made with the same ones, whatever the planner shows by then
function setupText() { try { const o = JSON.parse(passageText()); delete o.result; return JSON.stringify(o); } catch { return ""; } }
// → what setting the planner to them takes: { ids: [id, value], key (the boat), zones, names (of what differs now) }, or null
function setupOf(text) {
  if (!text) return null; let F; try { F = readPassage(text); } catch { return null; } if (F.region !== REGION.region) return null;
  const has = Object.fromEntries(Object.entries(F.settings).filter(([k]) => PLAN_FIELDS.includes(SETTINGS[k][0]))), val = (e) => (e.type === "checkbox" ? e.checked : e.value), ids = settingsFor(has, control).set.filter(([id]) => Object.keys(has).some((k) => SETTINGS[k][0] === id));
  const key = Object.keys(state.polars).find((k) => state.polars[k].name === F.boat.name && !state.polars[k].overlay), same = (e, v) => (e.type === "number" ? +e.value === +v : val(e) === v), on = (z) => JSON.stringify([z.kind, z.lat, z.lon, z.nm, z.pts]), Z = F.zones.filter((z) => z.on), now = new Set(zonesOn().map(on));
  return { ids, key, zones: Z, names: [...(key && key !== $("boat").value ? ["Boat"] : []), ...Object.values(SETTINGS).filter(([id]) => ids.some(([q, v]) => q === id && !same($(id), v))).map((q) => q[1]), ...(Z.some((z) => !now.has(on(z))) ? ["No-go zones"] : [])] };
}
// The planner as the plan was made, for as long as f works: put back after, unless f says to keep it. Your no-go zones now stay, and the plan's are added
async function madeWith(text, f) {
  const S = setupOf(text); if (!S || !S.names.length) return f(() => {});
  const was = [["boat", $("boat").value], ...S.ids.map(([id]) => [id, $(id).type === "checkbox" ? $(id).checked : $(id).value])], put = (L_) => { for (const [id, v] of L_) { const e = $(id); if (e.type === "checkbox") e.checked = v; else e.value = v; } windOrder = null; drawWindPicks(); }; let keep = false;
  put([...(S.key ? [["boat", S.key]] : []), ...S.ids]);
  try { return await f(() => { keep = true; }); } finally { if (keep) { save(); boatWarn(); for (const id of ["goal", "motor", "dayArrive"]) $(id).dispatchEvent(new Event("change", { bubbles: true })); } else put(was); }
}
function exportPassage() {
  const w = waypoints(); if (w.length < 2) return alert("Choose where from and where to first.");
  saveFile(`${shortName2(w)}-passage.json`.normalize("NFD").replace(/[\u0300-\u036fʻ]/g, "").replace(/[^\w.-]+/g, "_"), passageText(), "application/json");
  status("Passage file exported. Import, in the Library, opens it again here or on another device.");
}
// ---- everything kept here, in one file (backup.js)
const regionIds = () => [...$("region").options].map((o) => o.value), libOf = (r) => { let d = null; try { d = JSON.parse(localStorage.getItem(`sre.library.${r}`)); } catch { /* none, or not readable */ } return readLibrary(d); };
async function backUp() {
  const T = state.shelf ? await state.shelf.out() : { list: [], left: 0 }, K = state.shelf ? await state.shelf.tracksOut() : { tracks: [], notes: [], left: 0 }, text = pack({ tracks: K.tracks, trackNotes: K.notes, app: state.catalog?.version || "", trips: T.list, passages: await setups(), libraries: Object.fromEntries(regionIds().map((r) => [r, libOf(r)])) });
  if (T.left) await dialog("Not every trip fits", `<p>The backup holds your starred and steered trips and the newest others. ${T.left} older ${T.left === 1 ? "trip is" : "trips are"} left out.</p>`, "Close");
  if (K.left) await dialog("Not every track fits", `<p>The newest tracks are in the backup. ${K.left} older ${K.left === 1 ? "one is" : "ones are"} left out: export ${K.left === 1 ? "it" : "them"} as GPX from the Library.</p>`, "Close");
  if (APP) return window.webkit.messageHandlers.app.postMessage({ backup: text });            // (the app puts its tracks in)
  saveFile(`Sail Router backup ${new Date().toLocaleDateString("sv")}.json`, text, "application/json"); status("Backup saved. Open it with Import, in the Library, here or on another device.");
}
async function restore(text) {
  let F; try { F = unpack(text, regionIds()); } catch (e) { return void alert(`Couldn't open the backup: ${e.message}.`); }
  const was = await setups(), P = addPassages(was, F.passages), s = (k, w) => `${k} ${w}${k === 1 ? "" : "s"}`; let routes = 0, marks = 0, full = false;
  const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { full = true; return false; } };
  let T = { added: 0, bad: 0 }, K = { added: 0, bad: 0 }; try { for (const p of P.list) if (!was.some((q) => q.text === p.text)) await keepSetup(p.text, p.name, p.at); T = await state.shelf.take(F.trips); K = await state.shelf.tracksIn(F.tracks, F.trackNotes); F.bad += T.bad + K.bad; } catch (e) { console.error(e); full = true; }
  for (const [r, more] of Object.entries(F.libraries)) { const q = addLibrary(libOf(r), more, () => state.manual.id()); if ((q.routes || q.marks) && put(`sre.library.${r}`, q.lib)) { routes += q.routes; marks += q.marks; state.shelf?.putLib(r, q.lib); if (r === REGION.region) { state.manual.lib = q.lib; state.manual.draw(); } } }
  shelfSays(); const any = P.added || T.added || K.added || routes || marks;
  await dialog("Backup opened", `<p>${any ? `Added ${s(T.added, "trip")}, ${s(K.added, "track")}, ${s(P.added, "saved setup")}, ${s(routes, "route")} and ${s(marks, "waypoint")}.` : full ? "Nothing was added." : "Everything in it is here already."} Nothing here was changed or deleted.</p>${full ? '<p class="bad">There isn\'t room here for all of it.</p>' : ""}${F.bad ? `<p>${s(F.bad, "item")} couldn't be read and ${F.bad === 1 ? "was" : "were"} left out.</p>` : ""}`, "Close");
}
// ---- trips: every finished plan kept by itself with all its results (trips.js, shelf.js), and opened again as it was
const OPEN_TRIP = "sre.openTrip", KEEP_TRIPS = "sre.keepTrips", keeping = () => { try { return localStorage.getItem(KEEP_TRIPS) !== "0"; } catch { return true; } };
const first = (p) => plain(String(p?.name || "").split(" (")[0]) || "Map point", tripOf = (setup) => { try { return JSON.parse(setup).trip || ""; } catch { return ""; } };
// (the trip goes with its settings to the Underway screen, so that a new route worked out from under way is kept with it)
function withTrip(setup) { const id = state.run?.trip; try { return id && setup ? JSON.stringify({ ...JSON.parse(setup), trip: id }) : setup; } catch { return setup; } }
// What the page shows of a plan, whole. What's worked out from it at once (the tables) or is today's (notices) isn't in it
function everything() {
  const r = state.result, G = state.guideOf?.r === r ? state.guideOf : null;
  return { result: r, guide: G && { r, id: G.id, boat: G.boat, opts: G.opts, cfg: G.cfg, wps: G.wps }, goal: state.goalOverride, sens: state.sens, base: state.sensBase, mc: state.mc, cmp: state.cmp, check: state.check?.s ? state.check : null, sweep: state.sweep, ways: state.ways?.of === r ? state.ways : null, esc: state.esc?.of === r ? state.esc : null,
    cfg: state.cfg, info: state.info, notes: state.dlNotesPlan, stations: state.viewing?.stations || null, tides: state.tides ? [...state.tides].filter(([, h]) => h.v) : [] };
}
let keepT = 0; const keptAs = new WeakMap();      // (departures compared with no plan yet → where that's kept)
// Soon: once what's being worked out is done, and once for several things finished together
function keepSoon(ms = 900) { clearTimeout(keepT); keepT = setTimeout(() => (state.busy ? keepSoon() : keepNow()), ms); }
function keepNow() {
  clearTimeout(keepT); const r = state.result; if (!state.shelf || !keeping()) return; const S = state.sweep, best = S ? bestDeparture() : null, alone = !r?.ok && !!best; if (!r?.ok && !alone) return;
  try {
    const now = Date.now(), c = state.cfg || {}, D = { ...everything(), ...(alone ? { result: null } : {}) }, W = alone ? waypoints() : r.mine ? r.mine.points : r.wps0 || waypoints(), t0 = alone ? best.t0 : r.t0, line = alone ? null : lineOf(r);
    // (what it was made with is settled when it's first kept: Monte Carlo and the others load more forecasts for the same plan)
    const sig = !alone && state.run?.of === r && state.run.sig || mark(JSON.stringify([alone ? ["sweep", S.key] : state.planKey, (c.sources || []).map((q) => [q.model, q.cycle]), c.sscofsCycle, c.romsCycle, c.swellCycle, !!r?.noWind, r?.mine?.name || "", (line || []).map((p) => [+p.lat.toFixed(4), +p.lon.toFixed(4)])]));
    const was = state.run, under = state.under || was?.under || null, how = alone ? "sweep" : under ? "under" : r.mine ? "own" : r.edited?.base ? "edited" : state.mc?.using || was?.of && was.of !== r && was.kind !== "sweep" ? "other" : "plan", s = alone ? best.stats : r.stats;
    const note = alone ? `${S.rows.filter((q) => q?.ok).length} departures compared` : r.mine ? r.mine.name : how === "edited" ? "changed by hand" : state.mc?.using ? `plan ${state.mc.plans[state.mc.using].name} of Monte Carlo` : r.straight ? `${r.straight.plans[r.straight.pick].n} ${r.straight.plans[r.straight.pick].n === 1 ? "leg" : "legs"}` : "";
    const run = { at: alone ? now : (state.run?.of === r && state.run.at) || (!r.edited && r.made) || 0, kind: how, sig, dep: t0, arr: alone ? best.t1 : r.t1, hours: s.hours, nm: s.nm, motorH: s.motorH, gust: s.maxGust, wind: !alone && state.run?.of === r && state.run.wind || (r?.noWind || !c.sources?.length ? "no wind forecast" : [...new Set(c.sources.map((q) => q.short || q.model))].join(", ")), note, app: state.catalog?.version || "", plan: D.guide?.id || "" };
    const setup = state.setup && !alone ? state.setup : setupText(), head = { region: REGION.region, tz: TZ, from: first(W[0]), to: first(W.at(-1)) }, key = tripKey({ region: REGION.region, points: W, t0, tz: TZ });
    // (as it is at this moment: packed now, stored in turn)
    const whole = writeRun({ app: run.app, region: REGION.region, setup, data: D }), mine = (state.run = { trip: was?.trip || (under && under !== "-" ? under : ""), under, of: r, kind: how, sig, wind: run.wind, at: run.at });
    mine.wait = (was?.wait || Promise.resolve()).then(() => state.shelf.keep({ trip: was?.trip || mine.trip, key, head, run, make: async (old) => {
      if (!old) return { text: whole, has: partsOf(D) }; let N = D, T = whole;
      try { const o = readRunFile(old).data; N = together(D, o); if (partsOf(N).length > partsOf(D).length || N.esc !== D.esc || N.ways !== D.ways || N.check !== D.check) T = writeRun({ app: run.app, region: REGION.region, setup, data: N }); } catch { /* unreadable: the new one takes its place */ }
      return { text: T, has: partsOf(N) };
    } })).then(async (k) => {
      mine.trip = k.trip; if (alone) keptAs.set(S, k); else if (S && keptAs.has(S)) { const q = keptAs.get(S); keptAs.delete(S); if (q.run !== k.run) await state.shelf.dropRun(q.trip, q.run); } shelfSays();      // (the departures compared are in the plan now: once is enough)
    }).catch((e) => { console.error("trip not kept", e); if (!state.keepSaid) { state.keepSaid = true; status(`This plan couldn't be kept in the Library: ${e.message || e}.`); } });
  } catch (e) { console.error("trip not kept", e); }
}
// Steered by, as the iPhone's Underway screen says: that trip stays for good, and the run is marked
window.sreTook = async (ids) => {
  await state.shelfReady; for (const id of [ids].flat()) { const q = state.shelf?.byPlan(id); if (q && !q.r.used) await state.shelf.change(q.t.id, (t) => { t.steered ||= Date.now(); for (const r of t.runs) if (r.plan === id) r.used = true; }).catch((e) => console.error(e)); }
};

// A kept plan's forecast, if it's all still here: then it can be worked on like one just made
function stillHere(c) {
  const M = state.catalog?.models || [], has = (id, cyc) => !cyc || M.some((m) => m.id === id && (m.cached || []).some((q) => q.cycle === cyc)), role = (k) => M.find((m) => m.role === k)?.id;
  return !!c && !c.noWind && (c.sources || []).length > 0 && c.sources.every((s) => has(s.model, s.cycle)) && (!c.sscofsCycle || (state.catalog?.sscofs?.cached || []).some((q) => (q.cycle || q) === c.sscofsCycle)) && (!c.romsCycle || has(role("current"), c.romsCycle)) && (!c.swellCycle || has(role("swell"), c.swellCycle));
}
// → true, and says so, when what's on the page is a kept plan whose forecast is gone: nothing new can be worked out on it
function expired() {
  const V = state.viewing; if (!V || V.live) return false; if (V.loading) { status("Loading this trip's forecast: try again in a moment."); return true; }
  dialog("This trip's forecast is gone", "<p>Everything worked out then is still here to read, print and export. Something new needs a forecast, and the one it was made with isn't on this device any more.</p><p>Plan it again to go on with the newest forecast. This one stays in the Library.</p>", "Plan it again").then((a) => a && planAgain()); return true;
}
const planAgain = () => openPassage(passageText(), "Plan this trip again");
// ---- where she really went, over the plan: a track (tracks.js) on the chart and in its own tab
function hideSailed() { if (!state.sailed) return; const open = document.body.dataset.tab === "sailed"; state.sailed = null; state.layers.sailed?.remove(); $("tab-sailed").innerHTML = ""; updateTabs(); if (open) tab("summary"); }
async function showSailed(id, open = true) {
  const S = state.shelf, k = S?.tracks.find((q) => q.id === id); if (!k) return status("That track isn't here any more."); let F; try { F = await S.fixes(id); } catch (e) { return void alert(`The track couldn't be opened: ${e.message}.`); } if (F.length < 2) return void alert("There are no positions in this track.");
  const r = state.result, T = r?.ok && r.pts?.length > 1 ? turnsOf(r) : null, N = T && turnNames(r), run = state.viewing && state.viewing.trip.id === k.trip;
  state.sailed = { k, F, A: T && run ? setAgainst(T.map((p, i) => ({ name: N[i], lat: p.lat, lon: p.lon, t: p.t })), r.pts, F) : null, r: run ? r : null };
  state.layers.sailed?.remove(); const G = (state.layers.sailed = L.layerGroup()); for (const p of trackPieces(F)) L.polyline(p.pts.map((f) => [f.lat, f.lon]), { color: "#c2510c", weight: 3.5, opacity: p.eng ? 0.5 : 0.95, interactive: false }).addTo(G); G.addTo(map);
  renderSailed(); updateTabs(); if (open) { tab("sailed"); view("map", true); fitMap(L.latLngBounds(F.map((f) => [f.lat, f.lon])).pad(0.1)); }
}
const lateBy = (ms) => (Math.abs(ms) < 9e4 ? "on time" : `${durMin(Math.abs(ms) / 36e5)} ${ms > 0 ? "later" : "earlier"}`);
function renderSailed() {
  const { k, F, A, r } = state.sailed, g = trackFigures(F), W = A || { ...g, hours: (g.t1 - g.t0) / 36e5 }, h = (x) => fmtDur(x), nm = (x) => `${x.toFixed(1)} nm`, kn = (d, t) => (t > 0.05 ? `${(d / t).toFixed(1)} kn` : "–"), engine = (x) => (k.engH == null ? "not recorded" : h(x)), s = r?.stats, t = state.shelf.find(k.trip);
  const said = !A ? "" : A.arrived ? `Arrived ${lateBy(A.t1 - r.t1) === "on time" ? "on time" : `${lateBy(A.t1 - r.t1)} than planned`}${Math.abs(A.t0 - r.t0) < 9e4 ? "" : `, having left ${durMin(Math.abs(A.t0 - r.t0) / 36e5)} ${A.t0 > r.t0 ? "late" : "early"}`}.` : "The track ends before the finish.";
  const row = (n, a, b) => `<tr><td>${n}</td>${A ? `<td>${a}</td>` : ""}<td><b>${b}</b></td></tr>`;
  $("tab-sailed").innerHTML = `<h3>${esc(trackName(k))}</h3>${said ? `<p class="lead"><b>${said}</b></p>` : `<p class="hint">${t ? "Open its trip to set it against the plan." : "It isn't joined to a trip, so there's no plan to set it against. In the Library, under Tracks, More has Join to a trip."}</p>`}
    <p class="hint"><span class="sw-sailed"></span> Sailed, on the chart${k.engH ? ", fainter under engine" : ""}</p>
    <table class="fit"><tr><th></th>${A ? "<th>Planned</th>" : ""}<th>Sailed</th></tr>${row("Left", A && fmtT(r.t0), fmtT(W.t0))}${row(A && !A.arrived ? "Track ends" : "Arrived", A && fmtT(r.t1), fmtT(W.t1))}${row("Time", A && h(s.hours), h(W.hours))}${row("Distance", A && nm(s.nm), nm(W.nm))}${row("Average over ground", A && kn(s.nm, s.hours), kn(W.nm, W.hours - (W.holeH || 0)))}${row("Engine", A && h(s.motorH), engine(W.engH))}${A ? row("Off the route, average", "–", `${A.off.toFixed(2)} nm`) + row("Off the route, most", "–", `${A.most.toFixed(2)} nm`) : ""}</table>
    ${A ? `<h4>Waypoints</h4><table class="fit"><tr><th>Waypoint</th><th>Planned</th><th>Sailed</th><th></th></tr>${A.marks.map((m) => `<tr><td>${esc(m.name)}</td><td>${fmtT(m.t)}</td><td>${m.sailed ? fmtT(m.sailed) : "not passed"}</td><td class="hint">${m.sailed ? lateBy(m.sailed - m.t) : ""}</td></tr>`).join("")}</table>` : ""}
    ${A?.holeH > 0.08 ? `<p class="hint">No positions for ${h(A.holeH)} of it.</p>` : ""}${A ? '<p class="hint">Lying in harbor before, and tidying up after, aren\'t counted.</p>' : ""}
    <div class="rowbtns"><button data-s="gpx">Export the track (GPX)</button>${t && !r ? '<button data-s="trip">Open its trip</button>' : ""}<button data-s="hide">Take it off the chart</button></div>`;
  const on = (q, f) => { const b = $("tab-sailed").querySelector(`[data-s=${q}]`); if (b) b.onclick = f; }; on("gpx", () => trackOut(k.id)); on("trip", () => openTrip(k.trip, k.run || null, k.id)); on("hide", hideSailed);
}
const trackName = (k) => k.named || `Track, ${dayText(k.t0, TZ)}, ${timeText(k.t0, TZ)}`;
async function trackOut(id) { const k = state.shelf.tracks.find((q) => q.id === id); try { saveFile(`Track ${nameOfId(id).slice(0, 15)}.gpx`, writeGpx(await state.shelf.fixes(id), trackName(k), k.engH != null), "application/gpx+xml"); } catch (e) { alert(`The track couldn't be exported: ${e.message}.`); } }
async function openTrack(id) { const k = state.shelf?.tracks.find((q) => q.id === id); if (!k) return; $("libDlg").close(); if (k.trip && state.shelf.find(k.trip) && !state.shelf.find(k.trip).gone) return openTrip(k.trip, k.run || null, id); if (!(await putOff())) return; state.edit?.close(); setMode("plan"); return showSailed(id); }

function shown(V) {
  state.viewing = V; const b = $("viewing"); b.hidden = !V; document.body.classList.toggle("viewing", !!V); if (!V) return;
  b.innerHTML = `<span><b>From the Library:</b> ${esc(nameOf(V.trip))}. Planned ${dayText(V.run.at, TZ)}, ${timeText(V.run.at, TZ)}${V.live ? "" : V.loading ? ". Loading its forecast…" : ", and its forecast is gone: to read, not to work on"}.</span> <button data-v="again">Plan it again</button> <button data-v="close">Close</button>`;
  b.querySelector("[data-v=again]").onclick = planAgain; b.querySelector("[data-v=close]").onclick = () => location.reload();      // (your own settings were never touched: the page starts again with them)
}
async function openTrip(id, runId = null, track = null) {
  if (!(await putOff())) return; const t = state.shelf?.find(id), run = t && (t.runs.find((r) => r.id === runId) || mainRun(t)); if (!run) return status("That trip isn't here any more.");
  if (t.region !== REGION.region) {
    if (!regionIds().includes(t.region)) return void alert("This version hasn't got that trip's region.");
    try { sessionStorage.setItem(OPEN_TRIP, `${t.id} ${run.id}${track ? ` ${track}` : ""}`); localStorage.setItem(REGION_KEY, t.region); } catch { return void alert("This browser doesn't allow switching region here: choose the region first."); } return void location.reload();
  }
  let F = null, D = null; try { D = await state.shelf.read(run.id); if (!D.data) { $("libDlg").close(); return void openPassage(D.setup); } F = readPassage(D.setup); } catch (e) { return void alert(`Couldn't open it: ${e.message}.`); }
  const q = D.data, r = q.result; $("libDlg").close(); state.edit?.close(); shutCards(); clearTimeout(keepT);
  state.viewing = { trip: t, run, zones: F.zones.filter((z) => z.on), stations: q.stations || null, live: false, loading: false };
  // the places, the boat and every setting as they were; yours are kept as they are, and come back with Close
  const ids = [F.from, ...F.via, F.to].map((p) => samePlace(p, state.places)?.id || ownPlace(p));
  clearPlan(); setMode("plan"); placeOptions($("from"), ids[0]); placeOptions($("to"), ids.at(-1)); $("vias").innerHTML = ""; for (const v of ids.slice(1, -1)) addVia(v);
  let key = Object.keys(state.polars).find((k) => state.polars[k].name === F.boat.name && !state.polars[k].overlay); const P = q.guide?.boat?.polar || (F.boat.polar ? { ...F.boat.polar, name: F.boat.name } : null);
  if (P && (!key || F.boat.polar && !samePolar(F.boat.polar, state.polars[key]))) { key = `kept:${F.boat.name}`; if (!state.polars[key]) $("boat").append(new Option(`${F.boat.name} (as it was)`, key)); state.polars[key] = { ...P, name: F.boat.name }; }
  if (key) $("boat").value = key;
  for (const [f, v] of settingsFor(F.settings, control).set) { const e = $(f); if (e.type === "checkbox") e.checked = v; else e.value = v; }
  windOrder = null; drawWindPicks(); $("depart").value = localInput(r?.t0 || run.dep || F.depart.utc); state.knownEnd = null; boatWarn(); drawWaypoints(); for (const f of ["goal", "motor", "dayArrive"]) $(f).dispatchEvent(new Event("change", { bubbles: true }));
  Object.assign(state, { goalOverride: q.goal || null, cfg: q.cfg || {}, info: q.info || {}, dlNotesPlan: q.notes || null, before: null, ways: q.ways, esc: q.esc, sens: q.sens, sensBase: q.base, mc: q.mc, cmp: q.cmp, check: q.check, sweep: q.sweep, setup: D.setup, run: { trip: t.id, of: r, sig: run.sig, wind: run.wind, at: run.at, kind: run.kind, under: run.kind === "under" ? t.id : null }, tides: new Map(q.tides || []) });
  if (!r && state.sweep) keptAs.set(state.sweep, { trip: t.id, run: run.id });
  if (state.mc) state.mc.data = JSON.stringify(state.cfg.sources); if (state.sweep) state.sweep.key = settingsKey(false);
  // the wind and current over the chart were another plan's
  state.pool.terminate(); state.pool.last = null; state.flowLayer?.clear(); state.windLayer?.setData(null); state.curLayer?.setData(null); state.fieldD = null;
  const draw = (f) => { try { f(); } catch (e) { console.error("kept trip", e); state.viewing.missed = true; } };
  if (r) {
    state.result = r; state.planKey = settingsKey(); if (q.guide) state.guideOf = { ...q.guide, r }; r.proofOf = null;
    draw(() => showRoute(r)); $("tab-sensitivity").innerHTML = sensHint(); $("tab-montecarlo").innerHTML = '<p class="hint">Not run for this plan.</p>';
    if (state.sens) draw(renderSens); if (state.mc) draw(renderMC); if (state.cmp) draw(renderCompare); if (state.check) draw(renderCheck); draw(alts);
  }
  if (state.sweep) draw(renderSweep); draw(renderDetails); updateTabs(); stale(); shown(state.viewing); busy(false); tab(r ? "summary" : "departures"); view(r ? "map" : "results", true);
  status(state.viewing.missed ? `This trip was kept by version ${D.app || "?"}, and not all of it can be shown by this one. Plan it again to see everything.` : `Opened from the Library: ${nameOf(t)}.`);
  { const k = track || state.shelf.tracksOf(t.id)[0]?.id; if (k && r?.ok) draw(() => void showSailed(k, !!track)); }
  // its forecast, if it's still here
  if (stillHere(state.cfg)) { const V = state.viewing; V.loading = true; shown(V); state.pool.init(state.cfg, () => {}).then((i) => { if (state.viewing !== V) return; V.live = true; state.info = i; requestField(); }, (e) => console.warn("kept forecast", e)).finally(() => { if (state.viewing === V) { V.loading = false; shown(V); } }); }
}

// ---- a setup: the places, boat and settings with nothing worked out, to plan another day
const keepSetup = (text, name = "", when = Date.now()) => {
  const F = readPassage(text), R = { region: F.region, points: [F.from, ...F.via, F.to] }; return state.shelf.keep({ key: `setup|${mark(text)}`, head: { region: R.region, tz: TZ, from: first(F.from), to: first(F.to), named: name, star: true }, run: { at: when, kind: "setup", sig: mark(text), dep: F.depart.utc, arr: null, hours: null, nm: null, motorH: null, gust: null, wind: "", note: "", app: F.app, plan: "" }, make: async () => ({ text: writeRun({ app: F.app, region: F.region, setup: text }), has: [] }) });
};
async function setups() { const out = []; for (const t of state.shelf?.trips || []) for (const r of t.runs) if (r.kind === "setup") try { out.push({ name: nameOf(t), at: r.at, text: (await state.shelf.read(r.id)).setup }); } catch (e) { console.warn("setup", e); } return out; }
async function saveSetup() {
  const w = waypoints(); if (w.length < 2) return alert("Choose where from and where to first."); if (!state.shelf) return alert("The Library can't be opened here: use Passage file, under Save.");
  const a = await dialog("Save this setup", `<p>The places, boat and every setting, to plan another day. Finished plans are kept by themselves, with their results.</p><label>Name <input name="name" maxlength="100" value="${esc(shortName2(w))}"></label>`, "Save"); if (!a) return;
  try { await keepSetup(passageText(), String(a.get("name")).trim() || shortName2(w)); shelfSays(); status("Saved in the Library."); } catch (e) { alert(`It couldn't be saved: ${e.message}.`); }
}
// The Library opens with the page; what this browser kept as saved passages before 0.9.34 moves into it once, and only then is no longer looked at
// Several routes on one small chart (the Library's Compare): each its own color and dashes, with its letter on it
function routesChart(div, L0) {
  const m = L.map(div, { zoomControl: !matchMedia("(pointer: coarse)").matches, scrollWheelZoom: false, attributionControl: true }); L.tileLayer("", { maxNativeZoom: 13, maxZoom: 17, attribution: "Esri, GEBCO, NOAA, Garmin, HERE" }).addTo(m).getTileUrl = (c) => tileUrl("esri-ocean", c.z, c.x, c.y);
  for (const q of L0) L.polyline(q.line, { color: "#fff", weight: 7, opacity: 0.75, interactive: false }).addTo(m);
  for (const [i, q] of L0.entries()) { L.polyline(q.line, { color: q.color, weight: 3.5, dashArray: q.dash, interactive: false }).addTo(m); L.marker(q.line[Math.floor((q.line.length - 1) * (0.3 + 0.14 * i))], { interactive: false, icon: L.divIcon({ className: "cmp-letter", html: `<b style="background:${q.color}">${q.letter}</b>`, iconSize: [22, 22] }) }).addTo(m); }
  const fit = () => { m.invalidateSize(); m.fitBounds(L.latLngBounds(L0.flatMap((q) => q.line)).pad(0.08), { animate: false }); }; fit(); const o = new ResizeObserver(() => m._container && fit()); o.observe(div); m.on("unload", () => o.disconnect()); return m;
}
// A setting as the page calls it, and its value in the page's words: null for one that doesn't shape a plan
function settingSaid(k, v) {
  const [id, name] = SETTINGS[k] || [], e = id && PLAN_FIELDS.includes(id) && $(id); if (!e) return null; if (v === undefined) v = control(id)?.standard;
  return [name, e.type === "checkbox" ? (v === true || v === "true" ? "on" : "off") : e.tagName === "SELECT" ? [...e.options].find((o) => o.value === String(v))?.text || String(v) : String(v ?? "") || "none"];
}
function startShelf() {
  const S = new Shelf(undefined, () => { shelfSays(); }); state.libView = new LibraryView({ chart: routesChart, setting: settingSaid, dlg: $("libDlg"), shelf: () => state.shelf, manual: () => state.manual, region: REGION, tz: TZ, why: () => state.shelfWhy, ask: dialog, save: saveFile, openTrip, openTrack, trackOut, trackName, backUp, restore, openPassage, isBackup, most: BACKUP_MOST, app: APP, keeping, keep: (on) => { try { localStorage.setItem(KEEP_TRIPS, on ? "1" : "0"); } catch { /* */ } }, mode: setMode, use: (as, p) => { shown(null); setMode("plan"); useAs(as, ownPlace(p)); }, show: (p) => { view("map"); map.setView([p.lat, p.lon], Math.max(map.getZoom(), 12)); }, centre: () => map.getCenter(), label: (id) => [...$("region").options].find((o) => o.value === id)?.text || id, status });
  $("libOpen").onclick = $("libBtn").onclick = () => state.libView.open(); state.manual.shelf = () => state.libView.open("routes"); state.manual.changed = () => state.libView.draw();
  state.shelfReady = S.open().then(async () => {
    state.shelf = S; await libFile().catch((e) => console.warn("library file", e)); const old = savedAll();
    if (old.length) { for (const p of [...old].reverse()) await keepSetup(p.text, p.name, p.at); localStorage.setItem(`${SAVED}.moved`, localStorage.getItem(SAVED)); localStorage.removeItem(SAVED); }
    shelfSays();
  }).catch((e) => { console.error("library", e); state.shelfWhy = e.message || String(e); shelfSays(); });
}
// Routes and waypoints: in this browser, and as a file with the trips where there are files. The file counts, so every browser on this computer has the same ones;
// what a browser had before it first met the file is added to it
async function libFile() {
  const S = state.shelf, M = state.manual, met = `${M.libKey}.filed`; if (!S.s.files) return; const d = await S.getLib(REGION.region).catch(() => null), mine = JSON.stringify(M.lib);
  if (d) { const lib = readLibrary(d); if (!localStorage.getItem(met)) { const q = addLibrary(lib, M.lib, () => M.id()); M.lib = q.lib; } else M.lib = lib; M.draw(); }
  M.filed = (lib) => { const text = JSON.stringify(lib); M.lastFile = (M.lastFile || Promise.resolve()).then(() => S.putLib(REGION.region, JSON.parse(text))).catch((e) => { console.error(e); status(`Your routes couldn't be written to their file: ${e.message}. They're in this browser.`); }); };
  if (JSON.stringify(M.lib) !== mine || !d) M.storeLib(); localStorage.setItem(met, "1");
}
function shelfSays() { const n = state.shelf?.trips.length || 0; $("savedN").textContent = n ? `(${n} ${n === 1 ? "trip" : "trips"})` : ""; state.libView?.draw(); }
// What each control allows, and its standard value: from the page itself, so a changed range or list needs nothing here
function control(id) {
  const e = $(id); if (!e) return null;
  if (id === "windOrder") return { type: "models", options: WIND_ALL, standard: REGION.defaults.wind || WIND_ALL.join("+") };
  if (e.type === "checkbox") return { type: "check", standard: e.defaultChecked };
  if (e.tagName === "SELECT") return { type: "choice", options: [...e.options].map((o) => o.value), standard: ([...e.options].find((o) => o.defaultSelected) || e.options[0])?.value };
  return { type: "number", min: e.min === "" ? undefined : +e.min, max: e.max === "" ? undefined : +e.max, standard: id === "mcEddy" ? String(REGION.eddies?.km ?? 0) : e.defaultValue };
}
async function openPassage(text, title = "Open a saved setup") {
  if (state.busy) return status("Wait for the plan to finish, then open it.");
  let F; try { F = readPassage(text); } catch (e) { return void alert(`Couldn't open it: ${e.message}.`); }
  if (F.region !== REGION.region) {                                // (another region: the page starts again there, then opens it)
    if (![...$("region").options].some((o) => o.value === F.region)) return void alert(`Couldn't open it: this version has no region “${F.region}”.`);
    try { sessionStorage.setItem(TO_OPEN, text); localStorage.setItem(REGION_KEY, F.region); } catch { return void alert("This browser doesn't allow switching region from a file: choose the region first, then import it."); }
    return void location.reload();
  }
  const placesOnly = !Object.keys(F.settings).length && !F.boat.polar && !F.boat.name, { set, notes } = placesOnly ? { set: [], notes: [] } : settingsFor(F.settings, control), all = [...F.notes], pts = [F.from, ...F.via, F.to], ids = [], add = {};
  for (const p of pts) {
    const q = samePlace(p, state.places); if (q) { ids.push(q.id); continue; }
    const id = `map:${p.lat.toFixed(4)},${p.lon.toFixed(4)}`; add[id] = { id, name: p.name, lat: p.lat, lon: p.lon, kind: "custom" }; ids.push(id);
    if (state.places.some((x) => x.name === p.name)) all.push(`${p.name} has moved in the list since: the saved position is used.`);
  }
  // the boat: the polar of that name here, else the one in the file
  let key = Object.keys(state.polars).find((k) => state.polars[k].name === F.boat.name && !state.polars[k].overlay), P = null;
  if (F.boat.polar) try { P = parsePolar(JSON.stringify({ ...F.boat.polar, name: F.boat.name }), F.boat.name); } catch { /* unreadable: the one here, if there is one */ }
  if (key && P && !samePolar(P, state.polars[key])) all.push(`The polar “${F.boat.name}” has changed since: the one here now is used.`);
  if (!key && P) all.push(`The polar “${F.boat.name}” isn't here: the copy in the file is added.`);
  if (!key && !P && !placesOnly) all.push(`The polar “${F.boat.name || "?"}” isn't here or in the file: ${state.polars[$("boat").value]?.name || "the one chosen now"} is used.`);
  all.push(...notes); if (F.zones.length) all.push(`${F.zones.length} no-go zone${F.zones.length === 1 ? "" : "s"} in the file: added to yours.`);
  // when: the same time of day next time round, or the saved time if it's still to come
  const saved = F.depart.local ? clock.parse(F.depart.local) : F.depart.utc, now = Date.now(), H = saved ? clock.parts(saved) : null;
  let next = saved ? clock.from(...(({ y, m, d }) => [y, m, d])(clock.parts(now)), H.h, H.min) : departMs(); if (saved && next < now) { const q = clock.parts(now); next = clock.from(q.y, q.m, q.d + 1, H.h, H.min); }
  const ahead = saved > now && Math.abs(saved - next) > 60e3, at = (t) => `${fmtT(t)} ${fmtD(t)}`;
  const html = `<p><b>${esc(pts.map((p) => p.name.split(" (")[0]).join(" → "))}</b>${F.saved ? `<br><span class="hint">saved ${fmtD(F.saved)}${F.app ? ` with version ${esc(F.app)}` : ""}</span>` : ""}</p>
    <div class="choice">${ahead ? `<label><input type="radio" name="when" value="saved" checked> Leave as saved: ${at(saved)}</label>` : ""}<label><input type="radio" name="when" value="next"${ahead ? "" : " checked"}> Leave ${saved ? "at the same time of day, next: " : ""}${at(next)}</label></div>
    <label class="check"><input type="checkbox" name="run" value="1" checked> Plan it now, on the newest forecasts</label>
    ${all.length ? `<p><b>Different since it was saved</b></p><ul class="notes">${all.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : placesOnly ? "" : `<p class="hint">Every setting in it was understood.</p>`}<p class="hint">${placesOnly ? "This changes only the places. Your boat and settings stay." : "This replaces the settings on the panel now."}</p>`;
  const ans = await dialog(placesOnly ? "Open a practice passage" : title, html, "Open");
  if (!ans) return;
  if (!key && P) {
    const file = `${F.boat.name.replace(/[^\w.\- ]/g, "_").slice(0, 70) || "Saved boat"}.json`;
    await api("/api/polars", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: file, text: JSON.stringify({ name: P.name, twa: P.twa, tws: P.tws, bsp: P.bsp }) }) });
    state.polars[`file:${file}`] = P; await loadPolars(); key = `file:${file}`;
  }
  shown(null); setMode("plan"); clearPlan(); Object.assign(state.custom, add); if (F.zones.length) state.nogo.add(F.zones);
  placeOptions($("from"), ids[0]); placeOptions($("to"), ids.at(-1)); $("vias").innerHTML = ""; for (const v of ids.slice(1, -1)) addVia(v);
  if (key) $("boat").value = key;
  for (const [id, v] of set) { const e = $(id); if (e.type === "checkbox") e.checked = v; else e.value = v; }
  windOrder = null; drawWindPicks();
  $("depart").value = localInput(ans.get("when") === "saved" ? saved : next); state.knownEnd = null;
  state.before = F.result ? { ...F.result, at: F.saved, key: JSON.stringify(waypoints().map((q) => [q.lat, q.lon])) } : null;
  save(); boatWarn(); drawWaypoints(); for (const id of ["goal", "dsReturn", "depart", "motor", "dayArrive"]) $(id).dispatchEvent(new Event("change", { bubbles: true }));
  status("Passage opened. Press Plan route to run it.");
  if (ans.get("run")) { state.fresh = true; try { await plan(); } finally { state.fresh = false; } }
}
// In the Summary: the plan as it was when saved, beside this one
function thenNow(r) {
  const b = state.before; if (!b || b.key !== JSON.stringify(waypoints().map((q) => [q.lat, q.lon]))) return "";
  const d = Math.round((r.stats.hours - b.hours) * 60), old = [fmtDur(b.hours), b.motor_h == null ? "" : `${fmtDur(b.motor_h)} of it motoring`, b.max_gust_kt == null ? "" : `gusts to ${f0(b.max_gust_kt)} kt`].filter(Boolean).join(", ");
  return `<p class="hint">When you saved it${b.depart ? `, for ${fmtT(b.depart)} ${fmtD(b.depart)}` : ""}: ${old}. This plan is ${d === 0 ? "as long" : `${fmtDur(Math.abs(d) / 60)} ${d > 0 ? "longer" : "shorter"}`}.</p>`;
}

// Straight legs (legs.js): what the settings ask for. quick: the same on a coarser set of places, for the many routes of a comparison
const legSet = () => state.frozen?.legs || ({ maxLegs: 12, engine: ENGINE[state.goalOverride || $("goal").value] ?? 0, gainMin: +$("legGain").value, most: +$("legMax").value });
// steered: timed as the plan in straight legs that would be steered (Best departure, Where to go), not as the search's own track
const steered = (T) => ({ ...T, straight: { ...legSet(), nodes: [24], timed: true } });
const quick = (T) => ({ ...T, straight: { ...legSet(), nodes: [24] } });
// The form as it stood when the work began: changing it meanwhile must not mix two trips in one table
const freeze = () => { try { return { wps: waypoints(), boat: boatSettings(), opts: windyOpts(), legs: legSet(), key: settingsKey(), setup: setupText() }; } catch { return null; } };
function task(t0, variant = null, keepPts = true, wps = state.frozen?.wps || waypoints()) {
  const tol = 0.5 * NM;
  return { wps, t0, boat: state.frozen?.boat || boatSettings(), opts: routeOpts(), variant, keepPts, simplify: keepPts ? { tolKm: tol } : null, line: { tolKm: tol }, straight: keepPts ? { ...legSet(), full: true } : null };   // (line: the route as straight lines, for sailing it unchanged through other conditions)
}

// ---------------------------------------------------------------- actions
async function plan(o = {}) {
  progressGen = state.gen;
  if (state.busy) return;
  if (state.viewing && !o.same) { if (!state.auto) return planAgain(); shown(null); }
  // (a preview from Where to go plans with the search's goal; the Plan button with the panel's)
  state.goalOverride = o.goal && o.goal !== $("goal").value ? o.goal : null;
  state.action = "Plan a passage";
  const w = waypoints();
  if (w.length < 2) return void alert($("to").value ? "Choose where from and where to." : "Choose where to first: in the panel, or on the map.");
  if (refused()) return;
  const turn = busy(true);
  try {
    const t0 = departMs();
    state.extraH = 0; state.bare = false;
    let r, t;
    for (let attempt = 0; attempt < 3; attempt++) {
      // (with the automatic sensitivity on, the ±2 h departures' data comes in the same download)
      const { tA, tB } = planWindow(t0);
      if (!(await prepareOr(tA, tB))) return;
      status("Routing…", true);
      t = performance.now();
      r = await state.pool.run(task(t0));
      // the passage took longer than the data downloaded for it: fetch more and route again
      if (r.ok || !/past the end of the forecast/.test(r.reason) || (state.auto?.hours ? state.auto.hours + state.extraH : passageHours()) >= 96) break;
      state.extraH += state.auto?.hours ? 8 : 24;
      status("The passage needs more forecast hours: fetching them…", true);
    }
    if (!r.ok && r.until) { r.reason = `the forecast ends ${fmtT(r.until)} ${fmtD(r.until)}, before you'd arrive`; if (Object.keys(keepGet()).length) r.note = "The forecasts kept are older ones: plan again with “Use the newest”, which reaches further, or leave earlier."; }
    if (r.early) r.reason = `the wind forecast here starts ${fmtT(r.early)}, after this departure (${fmtT(t0)})`;
    r.made = Date.now(); r.goal = state.goalOverride; r.noWind = !!state.cfg.noWind; state.result = r; state.sens = null; state.dlNotesPlan = state.dlNotes;
    // results that belonged to the previous plan; Best departure stays while it's about the same passage and settings
    state.cmp = state.check = null; $("tab-compare").innerHTML = $("checkOut").innerHTML = "";
    if (state.sweep && state.sweep.key !== settingsKey(false)) { state.sweep = null; $("tab-departures").innerHTML = ""; updateTabs(); }
    state.planKey = state.frozen?.key || settingsKey(); state.setup = state.frozen?.setup || setupText(); stale();
    $("tab-montecarlo").innerHTML = `<p class="hint">Not run for this plan yet.</p>`;
    $("tab-sensitivity").innerHTML = sensHint();
    const w = waypoints();
    if (!r.ok) $("planChip").innerHTML = "";
    if (state.dest) renderDest();                                  // (mark the row now planned)
    if (state.sweep) { const i = state.sweep.deps.indexOf(r.t0); if (i >= 0 && r.ok) { state.sweep.rows[i] = { ...state.sweep.rows[i], ok: true, t0: r.t0, t1: r.t1, stats: r.stats, full: true }; bestDeparture(); } renderSweep(); }      // (the row says what the plan says)
    $("sens").disabled = $("sensShort").disabled = $("mc").disabled = $("chk").disabled = !r.ok || r.noWind; state.mc = null;
    state.run = null; if (state.sailed?.r) hideSailed(); showRoute(r); keepNow(); if (r.ok) { freshTab(); view("map", true); } else { tab("summary"); view("results"); }          // (a phone goes to the reason, not to a map)
    status(r.ok ? `Routed in ${((performance.now() - t) / 1000).toFixed(1)} s: ${fmtDur(r.stats.hours)}, ${f1(r.stats.nm)} nm.${curGap(r) >= 0.1 ? " No current data for some or all of it: see Results." : ""}${state.keptEdit ? " For the route you'd drawn: Edit route, then My last edit." : ""}` : "No route: Results says why.");
  } catch (e) { if (e instanceof Stopped || e.message === "stopped") return; console.error(e); status(wentWrong(e)); }
  finally { busy(false, turn); }
  await after();
}
// What follows every route: the turn-back points, then the what-ifs (when ticked). Editing the route puts them off; they start again if it's left as it was.
async function after() {
  const r = state.result, g = state.gen; if (state.busy || !r?.ok || state.viewing && !state.viewing.live) return;
  state.after = true; try { await otherWays(); if (g === state.gen && state.result === r) await escapes(); if (g === state.gen && state.result === r && !r.noWind && !state.sens && $("autoSens").checked && !state.auto) await sensitivity(true); } finally { if (g === state.gen) { state.after = false; editable(); } keepSoon(); }
}
// The same trip by a narrow pass the plan doesn't use (Port Townsend Canal for Admiralty Inlet), or without one it was told to use: which is
// quicker turns with the tide, and the shore clearance alone would keep the planner out of it. Planned in full, by the same settings, with what's loaded.
async function otherWays() {
  const r = state.result; if (state.busy || !r?.ok || changed() || r.noWind || r.mine || r.edited || r.asked || state.ways?.of === r) return;
  const N = state.places.filter((p) => p.kind === "via" && p.other != null), w = waypoints(), V = viaValues(); if (!N.length || w.length < 2) return;
  progressGen = state.gen; const said = $("status").textContent; const turn = busy(true);
  try {
    const km = (p, v) => Math.hypot((p.lat - v.lat) * 111, (p.lon - v.lon) * 111 * Math.cos(v.lat * Math.PI / 180)), uses = (q, v) => q.pts.some((p) => km(p, v) < (v.km || 1)), out = N.filter((v) => !V.includes(v.id) && !uses(r, v));
    const jobs = V.map((id, k) => ({ v: place(id), k })).filter(({ v }) => v?.other != null).map(({ v, k }) => ({ v, use: false, vias: V.filter((_, i) => i !== k) }));
    if (out.length) for (const f of (await state.pool.run({ ...task(r.t0), passes: out })).passes || []) jobs.push({ v: out[f.i], use: true, vias: [...V.slice(0, f.leg - 1), out[f.i].id, ...V.slice(f.leg - 1)] });
    if (jobs.length) progress("Trying the other ways through…");
    const R = await state.pool.runAll(jobs.map((j) => task(r.t0, null, true, [w[0], ...j.vias.map(place).map((p) => ({ lat: p.lat, lon: p.lon, name: p.name, ...(p.kind === "via" ? { pass: true } : {}) })), w.at(-1)])));
    if (state.result !== r || progressGen !== state.gen) return;
    state.ways = { of: r, list: jobs.map((j, i) => ({ ...j, r: R[i] })).filter((j) => j.r?.ok && (j.use || !uses(j.r, j.v))).sort((a, b) => a.r.stats.hours - b.r.stats.hours) };
    renderSummary(r); status(said);
  } catch (e) { if (e instanceof Stopped || e.message === "stopped") return; console.error(e); status(wentWrong(e)); }
  finally { busy(false, turn); }
}
const up1 = (s) => s.replace(/^([a-z])/, (c) => c.toUpperCase());
function otherWaysHTML(r) {
  const L = state.ways?.of === r ? state.ways.list : []; if (!L.length) return "";
  const cur = (s) => `${s.fairH > 0.05 ? `${durMin(s.fairH)} favorable` : ""}${s.fairH > 0.05 && s.foulH > 0.05 ? ", " : ""}${s.foulH > 0.05 ? `${durMin(s.foulH)} unfavorable` : ""}` || "little current", nm = (v) => esc(v.name.split(" (")[0]);
  return L.map((j, i) => {
    const d = j.r.stats.hours - r.stats.hours, m = Math.round(Math.abs(d) * 60), name = nm(j.v), by = j.use ? `By ${name}` : j.v.other ? `By ${esc(j.v.other)} instead of ${name}` : `Without ${name}`, eng = j.r.stats.motorH - r.stats.motorH, open = j.r.charted?.opened?.length > (r.charted?.opened?.length || 0);
    const over = bridgesOn(j.r) || [], no = misfits(j.r)[0], under_ = over.filter(({ u }) => u.clear != null).sort((p, q) => p.u.clear - q.u.clear)[0], mast = +$("airFt").value > 0;
    if (no) return `<div class="hardest easy otherway"><b>${by}: she doesn't fit.</b> <span class="bad">${up1(misfitText(no))}.</span> It would be ${m < 3 ? "about as quick" : `${mins(d)} ${d < 0 ? "quicker" : "longer"}`} at this departure.</div>`;
    const bridge = under_ ? ` ${up1(bridgeName(under_.c))} leaves ${floorFt(under_.u.clear)} ft ${under_.level == null ? "at the year's highest tides" : `about ${fmtT(under_.c.t)}`}${mast ? `, <span class="${under_.u.state === "tight" ? "bad" : ""}">${Math.floor(under_.u.room * FT)} ft over your mast</span>` : ": check your mast height"}.` : "";
    return `<div class="hardest easy otherway"><b>${by}: ${m < 3 ? "about the same time" : `${mins(d)} ${d < 0 ? "quicker" : "longer"}`}</b> at this departure${Math.abs(eng) > 0.1 ? `, with ${mins(eng)} ${eng > 0 ? "more" : "less"} engine` : ""}. ${fmtDur(j.r.stats.hours)}, ${f1(j.r.stats.nm)} nm; current ${cur(j.r.stats)}. This plan: ${fmtDur(r.stats.hours)}, ${f1(r.stats.nm)} nm; current ${cur(r.stats)}.${j.use && j.v.note ? ` <span class="hint">${esc(j.v.note)}.</span>` : ""}${bridge}${open ? ' <span class="warn">It crosses water shallower than your limit.</span>' : ""} <button type="button" class="noprint" data-way="${i}">Plan it that way</button></div>`;
  }).join("");
}
// Could it still be left? From places along the plan: the way back, and to the nearest harbors, routed within the same limits by whichever of sail and
// engine is quicker (sail alone when there's no engine). With what the plan loaded: nothing is downloaded.
const shortName = (w) => (w?.name || "").split(" (")[0];
async function escapes() {
  const r = state.result; if (state.busy || !r?.ok || changed() || !(r.pts?.length > 3) || state.esc?.of === r || expired()) return;
  progressGen = state.gen; const said = $("status").textContent; const turn = busy(true);
  try {
    const w = state.guideOf?.r === r ? state.guideOf.wps : waypoints(), home = w[0], dest = w.at(-1), P = r.pts, A = askAt(P, hardest(P, +$("maxGust").value)), all = state.places.filter((p) => p.kind === "place");
    const near = A.map((p) => shelters(all, p, [home, dest])), jobs = A.flatMap((p, i) => [[i, home], ...near[i].map((h) => [i, h])]), on = motorRules().on;
    const B = { ...boatSettings(), ...(on ? { motorTws: 0, motorVmg: 0, motorSog: 0, motorBelow: 0, motorFaster: 0 } : {}) }, O = { ...routeOpts(), bothModes: on, maxHours: 24 };
    const R = await state.pool.runAll(jobs.map(([i, h]) => ({ wps: [{ lat: A[i].lat, lon: A[i].lon, name: "here" }, { lat: h.lat, lon: h.lon, name: h.name }], t0: A[i].t, boat: B, opts: O, variant: null, keepPts: false })), (i, q, n) => progress(`Turn-back points: ${n}/${jobs.length}…`));
    if (state.result !== r || progressGen !== state.gen) return;
    const each = A.map((_, i) => ({ back: null, out: [] })); jobs.forEach(([i, h], k) => (h === home ? (each[i].back = R[k]) : each[i].out.push({ name: shortName(h), lat: h.lat, lon: h.lon, r: R[k] })));
    state.esc = { of: r, D: digest(A, each, P.at(-1).t), home, dest, on, every: Math.round((P.at(-1).t - P[0].t) / 60e3 / (A.length + 1)) };
    renderSummary(r); status(said); keepSoon();
  } catch (e) { if (e instanceof Stopped || e.message === "stopped") return; console.error(e); status(wentWrong(e)); }
  finally { busy(false, turn); }
}
const durMin = (h) => (Math.round(h * 60) < 60 ? `${Math.round(h * 60)} min` : fmtDur(h));
const escWords = (E) => ({ fmtT: (t) => fmtT(t, { weekday: undefined }), dur: durMin, home: shortName(E.home), dest: shortName(E.dest), placeOf: (q) => landmark(q.lat, q.lon), dark: (q) => lightAt(q.t1, q.lat ?? E.home.lat, q.lon ?? E.home.lon) === "night" });
function turnBackHTML(r) {
  const E = state.esc?.of === r ? state.esc : null; if (!E) return '<h4>If you have to turn back</h4><p class="noprint"><button id="escGo">Work out the turn-back points</button></p>';
  const W = escWords(E);
  return `<h4>If you have to turn back</h4><ul class="notes">${turnBackLines(E.D, W).map((l) => `<li>${l}</li>`).join("")}</ul><details><summary>From each place along the way</summary>${turnBackTable(E.D, W)}
    <p class="hint">Worked out about every ${E.every} min of the passage, within the same limits as the plan, ${E.on ? "by sail or engine, whichever is quicker" : "under sail alone, since the engine is off"}. The three nearest harbors in the list are tried. Room, depth at the dock and shelter from this wind aren't checked: look them up before you leave.</p></details>`;
}
// What a plan depends on, to tell when it's out of date. when: with the departure too
const PLAN_FIELDS = ["from", "to", "boat", "eff", "tackS", "minAws", "kite", "motor", "motorSail", "motorKn", "motorTws", "motorVmg", "motorSog", "motorBelow", "motorFaster", "mWindOn", "mVmgOn", "mSogOn", "mBelowOn", "mFasterOn", "windUse", "steadyKn", "windOrder", "quarter", "swellMode", "curMode", "smooth", "clearNm", "minDepth", "closedAreas", "maxGust", "maxCur", "airFt", "dtMin", "avoidDanger", "steady", "hold", "goal"];
function settingsKey(when = true) {
  return JSON.stringify([waypoints().map((w) => [w.lat, w.lon]), when ? $("depart").value : 0, state.catalog ? windModels().map((m) => m.id) : 0, PLAN_FIELDS.map((f) => { const e = $(f); return e.type === "checkbox" ? e.checked : e.value; }), zonesOn()]);
}
function stale() { $("stale").hidden = !(state.result && state.planKey && state.places && settingsKey() !== state.planKey); }

async function sweep() {
  state.goalOverride = null;
  progressGen = state.gen;
  if (state.busy) return; if (expired()) return;
  state.action = "Best departure"; if (refused()) return;
  const a = timeOf("swFrom"), b = timeOf("swTo"), step = +$("swStep").value * 60e3;
  if (!(b > a)) return alert("Set the earliest and latest departure.");
  const w0 = waypoints()[0], fin = waypoints().at(-1);
  let dark = 0, late = 0; const deps = []; for (let t = a; t <= b + 1; t += step) { if (t < daylight(t, w0.lat, w0.lon).leaveAfter) dark++; else if (arriveLimit(t, fin.lat, fin.lon, NaN) < t + 900e3) late++; else deps.push(t); }
  if (!deps.length) return alert("No departure in that window leaves after sunrise with time to arrive in daylight: widen the window, or change the Daylight settings.");
  if (deps.length > 60) return alert("That's more than 60 departures: widen the step.");
  const turn = busy(true);
  try {
    const { tA } = dataWindow(a), { tB } = dataWindow(b);
    if (!(await prepare(tA, tB, { refs: false }))) return;
    const rows = new Array(deps.length);
    // each departure may run only until its day's daylight limit (at the destination)
    const lim = (t) => arriveLimit(t, fin.lat, fin.lon, NaN);
    await state.pool.runAll(deps.map((t) => { const T = steered(task(t, null, false)); if (Number.isFinite(lim(t))) T.opts = { ...T.opts, maxHours: Math.max(0.5, Math.min(T.opts.maxHours, (lim(t) - t) / 3600e3)) }; return T; }), (i, r, n) => { if (r && !r.ok && Number.isFinite(lim(deps[i])) && /not there after/.test(r.reason || "")) r.reason = `can't arrive by ${fmtT(lim(deps[i]))} (${$("dayMargin").value} h before sunset)`; if (r?.ok && Number.isFinite(lim(deps[i])) && r.t1 > lim(deps[i])) r = { ...r, ok: false, reason: `can't arrive by ${fmtT(lim(deps[i]))} (${$("dayMargin").value} h before sunset): there at ${fmtT(r.t1)}` }; rows[i] = r; progress(`Departures: ${n}/${deps.length}…`, true); });
    state.sweep = { deps, rows, dark, late, key: settingsKey(false) };
    renderSweep(); updateTabs(); keepSoon(0);
    tab("departures"); view("results");
    const best = bestDeparture();
    status(best ? `Best departure ${fmtT(best.t0)}: ${fmtDur(best.stats.hours)}${best.stats.motorH > 0.1 ? `, ${fmtDur(best.stats.motorH)} motoring` : ""}.${state.sweep.ties.size ? ` ${state.sweep.ties.size === 1 ? "One other is" : `${state.sweep.ties.size} others are`} about as good.` : ""}` : rows.some((q) => /can.t arrive by/.test(q?.reason || "")) ? "No departure in that window arrives in daylight. The Daylight settings set how long before sunset to be in." : "No departure in that window gets there.");
  } catch (e) { if (e instanceof Stopped || e.message === "stopped") return; console.error(e); status(wentWrong(e)); }
  finally { busy(false, turn); }
}
const comfort = (s) => s.steepH * 1 + s.dangerH * 4 + s.motorH * 0.3 + Math.max(0, s.maxGust - 25) * 0.15 + s.foulH * 0.2;
function bestDeparture() {
  const ok = (state.sweep?.rows || []).filter((r) => r?.ok);
  if (!ok.length) return null;
  const by = $("swBy").value, key = { hours: (r) => r.stats.hours, arrive: (r) => r.t1, motor: (r) => r.stats.motorH + r.stats.hours * 0.01, comfort: (r) => comfort(r.stats) + r.stats.hours * 0.05 }[by];
  const best = ok.reduce((p, q) => (key(q) < key(p) ? q : p));
  // the others within ten minutes (or as much in comfort), closer than any forecast can tell apart, and no rougher to speak of
  const unit = by === "arrive" ? 3600e3 : 1, rough = (s) => s.steepH + s.dangerH;
  state.sweep.ties = new Set(ok.filter((r) => r !== best && key(r) - key(best) <= unit / 6 && r.stats.maxGust <= best.stats.maxGust + 3 && rough(r.stats) <= rough(best.stats) + 0.25));
  return best;
}

// What if: the same passage with one thing changed at a time.
// The Sensitivity tab before there's anything in it
const sensHint = () => `<p class="hint">Not run for this route yet. ${$("autoSens").checked && !state.auto ? "The short version runs by itself once the turn-back points are worked out; or press the button above." : "Press a button above."}</p>`;
// Settings changed since the plan: what-ifs and simulated days would sail the old line by the new settings, and contradict it. → true when it said so
const changed = () => !!state.planKey && settingsKey() !== state.planKey;
function outOfDate(what) {
  if (!changed()) return false;
  stale(); alert(`The settings have changed since this route was worked out. Press Plan again first, so that ${what} is about the same trip.`); return true;
}
// auto: the short version, with what the plan loaded; quiet: it followed a plan by itself, so the page stays where it is
async function sensitivity(auto = false, quiet = auto) {
  progressGen = state.gen;
  state.action = auto ? "Sensitivity (after the plan)" : "Sensitivity";
  if (state.busy || !state.result?.ok) return;
  if (quiet ? changed() : expired() || outOfDate("Sensitivity")) return;
  const turn = busy(true); const g0 = state.gen;
  try {
    const t0 = state.result.t0, { tA, tB } = dataWindow(t0 - 2 * 3600e3, t0 + 2 * 3600e3), before = JSON.stringify(state.cfg?.sources);
    // the button: every wind model for "X only" (asks to download); after a plan (auto): only what the plan loaded, so it never asks
    // (the short one by its button: the plan's own models, with the hours of leaving 2 h earlier or later if they aren't here)
    if (!quiet && !(await prepare(tA, tB, auto ? {} : { compare: true }))) return;
    if (!state.result.fixed && !samePlanData(before)) {                // newer runs were chosen: plan again with them first (a route of your own stays as drawn)
      status("Re-planning with the newer runs…", true);
      state.result = await state.pool.run(task(t0)); showRoute(state.result);
      if (!state.result.ok) { status(`No route: ${state.result.reason}`); return; }
    }
    const cfg = state.cfg, mode = cfg.currents, still = curGap(state.result) >= 0.99;
    const V = [
      ["Departure", "1 h earlier", { _dt: -1 }], ["Departure", "1 h later", { _dt: 1 }], ["Departure", "2 h earlier", { _dt: -2 }], ["Departure", "2 h later", { _dt: 2 }],
      ["Wind", "15% lighter", { windScale: 0.85 }], ["Wind", "15% stronger", { windScale: 1.15 }], ["Wind", "veered 15°", { windVeer: 15 }], ["Wind", "backed 15°", { windVeer: -15 }],
      ["Current", "25% weaker", { currentScale: 0.75 }], ["Current", "25% stronger", { currentScale: 1.25 }], ["Current", "turns 30 min early", { currentShiftMin: -30 }], ["Current", "turns 30 min late", { currentShiftMin: 30 }],
      ["Current", "none", { currents: "none" }],
      ...[["blend", "model + stations blended"], ["sscofs", "SSCOFS model"], ["roms", `${modelName("roms")} model`], ["noaa", inBC() ? "tidal stations only" : "NOAA stations only"]].filter(([m]) => m !== mode && currentsHere()[m] && (m === "noaa" || cfg.sscofsCycle || cfg.romsCycle)).map(([m, l]) => ["Current", l, { currents: m }]),
      ...(cfg.sscofsCycle && cfg.smoothKm > 0 ? [["Current", "eddies unsmoothed", { smoothKm: 0 }]] : []),
      ...(cfg.swellCycle ? [["Swell", "none", { noSwell: true }]] : []),
      ["Boat", "10% slower", { boatScale: 0.9 }], ["Boat", "10% faster", { boatScale: 1.1 }],
    ];
    // the polar: every other polar loaded for the same boat (file names sharing the first word, e.g. PSC37_…)
    const cur = $("boat").value, curP = state.polars[cur], stem = (n) => String(n).split(/[_\s-]/)[0].toLowerCase();
    for (const [k, P] of Object.entries(state.polars)) if (k !== cur && k.startsWith("file:") && !P.overlay && stem(P.name) === stem(curP?.name)) V.push(["Polar", P.name, { polar: P }]);
    const kiteO = overlayFor(cur);
    if (kiteO) V.push(["Polar", $("kite").checked ? `without the ${kiteO.name.replace(/^.*?_/, "")}` : `with the ${kiteO.name.replace(/^.*?_/, "")}`, { overlayToggle: true }]);
    // the engine: how much the plan depends on when you'd motor
    const B = boatSettings();
    if (motorRules().on) {
      V.push(["Motor rules", "sail only (engine just in narrow channels)", { motorOff: true }]);
      V.push(["Motor rules", "motor whenever it's faster, by 0.5 kn+ (no other rules)", { boat: { motorTws: 0, motorVmg: 0, motorSog: 0, motorBelow: 0, motorFaster: 0.5 } }]);
      if (B.motorFaster > 0) V.push(["Motor rules", `without the "faster by ${B.motorFaster} kn" rule`, { boat: { motorFaster: 0 } }]);
      else V.push(["Motor rules", "plus motor when faster by 2.5 kn+", { boat: { motorFaster: 2.5 } }]);
      if (B.motorBelow > 0) V.push(["Motor rules", `sailing-speed limit ${B.motorBelow} → ${B.motorBelow >= 4 ? B.motorBelow - 1.5 : B.motorBelow + 1.5} kn`, { boat: { motorBelow: B.motorBelow >= 4 ? B.motorBelow - 1.5 : B.motorBelow + 1.5 } }]);
      V.push(["Motor rules", "most sailing, least motoring (engine only when stuck)", { boat: { motorTws: 0, motorVmg: 2, motorSog: 0, motorBelow: 2.5, motorFaster: 0 } }]);
    } else V.push(["Motor rules", "motor allowed (with the motor settings shown)", { boat: { motorTws: $("mWindOn").checked ? +$("motorTws").value : 0, motorVmg: $("mVmgOn").checked ? +$("motorVmg").value : 0, motorSog: $("mSogOn").checked ? +$("motorSog").value : 0, motorBelow: $("mBelowOn").checked ? +$("motorBelow").value : 0, motorFaster: $("mFasterOn").checked ? +$("motorFaster").value : 0 }, motorOn: true }]);
    const models = [...new Set(cfg.sources.map((s) => s.model))];
    if (models.length > 1) for (const m of models) {
      const idx = cfg.sources.map((s, i) => (s.model === m ? i : -1)).filter((i) => i >= 0);
      V.push(["Model", `${cfg.sources[idx[0]].short} only`, { sources: idx }]);
    }
    if (still) for (let i = V.length - 1; i >= 0; i--) if (V[i][0] === "Current" || V[i][0] === "Swell" && !cfg.swellCycle) V.splice(i, 1);      // (nothing to vary: "no difference" would sound like certainty)
    const tasks = V.map(([, , v]) => { const { _dt, ...rest } = v; return { ...quick(task(t0 + (_dt || 0) * 3600e3, rest, false)), fixed: state.result.line }; });
    const base0 = (await state.pool.run({ ...task(t0, null, false), sim: { lines: [state.result.line] } })).runs[0];
    const rows = new Array(V.length);
    await state.pool.runAll(tasks, (i, r, n) => { rows[i] = r; progress(`Sensitivity: ${n}/${V.length}…`, true); });
    state.sens = V.map(([group, label, v], i) => ({ group, label, v, r: rows[i] })); state.sensBase = base0;
    live(g0); keepSoon();
    renderSens(); alts(); renderNav(); if (!quiet) { tab("sensitivity"); view("results"); }
    const D = sensRows().filter((q) => !CHOICE.includes(q.group)).map((q) => q.d).filter((d) => d != null);
    if (!D.length) { status("Sensitivity: the plan couldn't be sailed in any variant."); return; }
    const sg = (d) => `${d < 0 ? "−" : "+"}${Math.abs(Math.round(d))}`;
    status(`If the wind, current or boat speed is off, this plan takes ${sg(Math.min(...D))} to ${sg(Math.max(...D))} min (${D.length} what-ifs).${still ? " No current data in this plan: see Results." : ""}`);
  } catch (e) { if (e instanceof Stopped || e.message === "stopped") return; console.error(e); status(wentWrong(e)); }
  finally { busy(false, turn); }
}

// ---------------------------------------------------------------- daylight
// The region's calendar day of t, and its local noon for the sun's times.
const dayKey = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
const localNoon = (t) => clock.at(t, 12);
// The day's sun and the daylight limits the settings ask for: {rise, set, arriveBy, leaveAfter} (ms;
// ±Infinity when that rule is off). lat/lon: where it applies (the start, or the destination).
function daylight(t, lat, lon) {
  const s = sunTimes(localNoon(t), lat, lon) || { rise: -Infinity, set: Infinity };
  return { rise: s.rise, set: s.set, civil: s.civil, nautical: s.nautical, arriveBy: $("dayArrive").checked ? s.set - +$("dayMargin").value * 3600e3 : Infinity, leaveAfter: $("dayLeave").checked ? s.rise : -Infinity };
}
// How light it is at t: "day", "civil twilight" (sun under 6° down: shapes and shore still clear), "nautical twilight" (under 12°:
// a horizon, lights showing) or "night".
function lightAt(t, lat, lon) {
  const d = daylight(t, lat, lon), inn = (w) => w?.dawn != null && t >= w.dawn && t <= w.dusk;
  return t >= d.rise && t <= d.set ? "day" : inn(d.civil) ? "civil twilight" : inn(d.nautical) ? "nautical twilight" : "night";
}
const inLight = (...a) => { const l = lightAt(...a); return l === "night" ? "at night" : l === "day" ? "in daylight" : `in ${l}`; };
const twText = (d, f) => [["civil twilight", d.civil], ["nautical", d.nautical]].filter(([, w]) => w?.dawn != null).map(([k, w]) => `${k} ${f(w.dawn)} – ${f(w.dusk)}`).join(", ");
// The moon over a passage: phase, rising and setting, and how much of the dark it lights.
function moonText(t0, t1, lat, lon) {
  const a = Math.min(t0, localNoon(t0) - 12 * 3600e3), b = Math.max(t1, localNoon(t1) + 12 * 3600e3), m = moonTimes(a, b, lat, lon), p = moonPhase((t0 + t1) / 2), f = (t) => fmtT(t);
  let dark = 0, lit = 0; const step = 10 * 60e3, ev = [...m.rises.map((t) => [t, true]), ...m.sets.map((t) => [t, false])].sort((x, y) => x[0] - y[0]);
  for (let t = t0; t < t1; t += step) if (["night", "nautical twilight"].includes(lightAt(t, lat, lon))) { const d = Math.min(step, t1 - t) / 3600e3; dark += d; let up = m.upAtStart; for (const [e, u] of ev) if (e <= t) up = u; if (up) lit += d; }
  return `${p.name}, ${f0(p.lit * 100)}% lit; ${[...m.rises.map((t) => [t, `rises ${f(t)}`]), ...m.sets.map((t) => [t, `sets ${f(t)}`])].sort((x, y) => x[0] - y[0]).map((x) => x[1]).join(", ") || (m.upAtStart ? "up all day" : "down all day")}${dark ? `; up for ${fmtDur(lit)} of the passage's ${fmtDur(dark)} of dark` : ""}`;
}
// The days a window covers (at most 8), with their sun times, for the panel.
function dayHint() {
  const home = place($("from").value);
  if (!home) return;
  const where = document.body.classList.contains("mode-where");
  let a = where ? timeOf("dsFrom") : departMs(), b = where ? Math.max(timeOf("dsTo"), $("dsReturn").checked ? timeOf("drTo") : 0) : departMs();
  if (!Number.isFinite(a)) return;
  if (!Number.isFinite(b) || b < a) b = a;
  const lines = [];
  for (let k = 0, t = localNoon(a); t <= localNoon(b) && lines.length < 8; t = clock.at(a, 12, ++k)) {
    const d = daylight(t, home.lat, home.lon), f = (x) => fmtT(x, { weekday: undefined });
    lines.push(`<b>${fmtT(t, { hour: undefined, minute: undefined })} ${fmtD(t)}</b>: sunrise ${f(d.rise)} · sunset ${f(d.set)} (${twText(d, f)}); ${moonPhase(t).name} ${f0(moonPhase(t).lit * 100)}%${Number.isFinite(d.arriveBy) ? ` → arrive by <b>${f(d.arriveBy)}</b>` : ""}${Number.isFinite(d.leaveAfter) ? `, leave after ${f(d.leaveAfter)}` : ""}`);
  }
  $("dayHint").innerHTML = lines.join("<br>");
}
// The latest arrival allowed for a passage leaving at t (the daylight rule on its day, and a fixed limit if set).
const arriveLimit = (t, lat, lon, fixed) => Math.min(daylight(t, lat, lon).arriveBy, Number.isFinite(fixed) ? fixed : Infinity);

// ---------------------------------------------------------------- where to go
// Default daysails: out this morning (or tomorrow's, after 10:00) 08:00–13:00, arriving by 19:00; back the
// next day 09:00–14:00, home by 18:00. all: also the distances, limits and ranking.
function whereDefaults(all = true) {
  const now = Date.now(), skip = clock.parts(now).h >= 10 ? 1 : 0, at = (h, plus = 0) => clock.at(now, h, skip + plus);
  $("dsFrom").value = localInput(Math.max(clock.nextHour(now), at(8))); $("dsTo").value = localInput(at(13)); $("dsArrive").value = "";
  $("drFrom").value = localInput(at(9, 1)); $("drTo").value = localInput(at(14, 1)); $("drArrive").value = "";
  if (all) { $("dsStep").value = "120"; $("dsBy").value = "sailing"; $("dsMinNm").value = 8; $("dsMaxNm").value = 35; $("dsMaxH").value = 10; $("dsReturn").checked = true; $("dsReturnBox").hidden = false; save(); showDestEstimate(); dayHint(); }
}
if (LIVE) document.body.classList.add("live");      // (Sources, Health, Changes and Quit are the local helper's: app.css hides them)
function setMode(m) {
  state.edit?.close(); shutCards();
  document.body.classList.toggle("mode-plan", m === "plan"); document.body.classList.toggle("mode-where", m === "where"); document.body.classList.toggle("mode-manual", m === "manual");
  // (a route by hand has the chart to itself: the plan's lines come back with the plan)
  if (map) { for (const k of ["wps", "route", "alt", "boat", ...(linesOn.warn ? ["warn"] : [])]) state.layers[k] && (m === "manual" ? state.layers[k].remove() : state.layers[k].addTo(map)); state.manual?.enter(m === "manual"); state.labels?.build(m === "manual"); if ($("status").textContent.startsWith("Ready.")) status(ready()); map.invalidateSize({ animate: false }); }
  for (const b of document.querySelectorAll(".modes [data-mode]")) b.classList.toggle("on", b.dataset.mode === m), b.setAttribute("aria-pressed", b.dataset.mode === m);
  try { const st = load(); st.mode = m; localStorage.setItem(STORE, JSON.stringify(st)); } catch { /* */ }
  updateTabs(); phoneGo();
  if (m === "where") tab(state.dest || !state.result ? "destinations" : "summary");
  if ($("dayHint")) dayHint();
  if (map && state.places) drawWaypoints();
  if (m === "plan" && state.result) { showRoute(state.result); tab("summary"); }
}
// "64% · beat 20% / reach 30% / run 14%": time under sail, then by point of sail (all % of the passage; the rest motoring or waiting)
const sailCell = (s) => { const pc = (h) => Math.round((100 * h) / Math.max(0.01, s.hours)), b = pc(s.beatH), r = pc(s.reachH), u = pc(s.runH), t = pc(s.beatH + s.reachH + s.runH); return t === 0 ? '<span class="hint">all motoring</span>' : `<b>${t}%</b> <span class="hint">· beat ${b}% / reach ${r}% / run ${u}%</span>`; };
const sailScore = (s) => s.hours > 0 ? Math.max(0, 100 * (s.reachH + s.runH + 0.5 * s.beatH) / s.hours - 30 * s.dangerH / s.hours - 10 * s.steepH / s.hours) : 0;
// How well a passage gets there: directness (straight-line ÷ sailed distance, full credit from 0.75) ×
// speed made good toward it (full credit from 3 kn). A route that wanders or crawls can't rank high just
// because it spends its time under sail.
// (measured against the shortest way by water, so a route round an island isn't "indirect")
const wayNm = (s) => s.waterNm || s.straightNm;
const progressF = (s) => Math.min(1, wayNm(s) / Math.max(0.1, s.nm) / 0.75) * Math.min(1, wayNm(s) / Math.max(0.1, s.hours) / 3);
const roundabout = (s) => wayNm(s) / Math.max(0.1, s.nm) < 0.5 || wayNm(s) / Math.max(0.1, s.hours) < 2;
const DEST_KEY = {                                              // lower is better
  // good sailing in good time: 70% sailing quality (scaled by how directly it goes), 30% speed made good (full at 6 kn)
  sailing: (s) => -(0.7 * sailScore(s) * progressF(s) + 0.3 * Math.min(100, (100 * wayNm(s)) / Math.max(0.1, s.hours) / 6)),
  speed: (s) => -wayNm(s) / s.hours,
  motor: (s) => s.motorH / s.hours + s.hours * 0.001,
  comfort: (s) => comfort(s) / Math.max(1, s.hours) + s.hours * 0.01,
};
// How many routes a search would run, and roughly how long, for the panel.
function destEstimate() {
  const home = place($("from").value);
  const a = timeOf("dsFrom"), b = timeOf("dsTo"), step = +$("dsStep").value * 60e3;
  if (!home || !(b >= a)) return null;
  const nmTo = (p) => Math.hypot((p.lat - home.lat) * 60, (p.lon - home.lon) * 60 * Math.cos(p.lat * Math.PI / 180));
  const nc = state.places.filter((p) => p.kind === "place" && p.name !== home.name && nmTo(p) >= Math.max(2, +$("dsMinNm").value) && nmTo(p) <= +$("dsMaxNm").value).length;
  const fixed = timeOf("dsArrive");
  let nd = 0; for (let t = a; t <= b + 1; t += step) if (t >= daylight(t, home.lat, home.lon).leaveAfter && arriveLimit(t, home.lat, home.lon, fixed) > t + 1800e3) nd++;
  let nb = 0;
  if ($("dsReturn").checked) { const ra = timeOf("drFrom"), rb = timeOf("drTo"); for (let t = ra; t <= rb + 1; t += step) nb++; nb *= Math.min(16, nc); }
  const n = nc * nd + nb;
  return { n, nc, nd, min: (n * (state.secsPerRoute || 0.35)) / 60 };     // (measured on the last search; ~0.35 s a route with 6 workers)
}
function showDestEstimate() {
  const e = destEstimate();
  $("destEst").innerHTML = !e ? "" : `≈ ${e.n.toLocaleString()} routes (${e.nc} harbors × ${e.nd} departures${$("dsReturn").checked ? " + the way back" : ""}), ${e.min < 1 ? "under a minute" : `about ${Math.round(e.min)} min`}.${e.n > 300 ? ' <span class="warn">That\'s a lot: a 2–3 h step or a shorter window is quicker.</span>' : ""}`;
}

async function destinations() {
  progressGen = state.gen;
  if (state.busy) return;
  state.action = "Where to go"; if (refused()) return;
  const est = destEstimate();
  if (est && est.n > 300 && !confirm(`This search runs about ${est.n.toLocaleString()} routes (${est.nc} harbors × ${est.nd} departures${$("dsReturn").checked ? " + the way back" : ""}), roughly ${Math.max(1, Math.round(est.min))} min. Run it? (A 2–3 h step or a shorter window is quicker; you can Stop at any time.)`)) return;
  const home = place($("from").value);
  const a = timeOf("dsFrom"), b = timeOf("dsTo"), step = +$("dsStep").value * 60e3;
  const maxNm = +$("dsMaxNm").value, minNm = +$("dsMinNm").value, maxH = +$("dsMaxH").value, back = $("dsReturn").checked;
  const arriveBy = timeOf("dsArrive"), homeBy = timeOf("drArrive");
  if (!home || !(b >= a)) return alert("Set the start and the departure window.");
  const ra = timeOf("drFrom"), rb = timeOf("drTo");
  if (back && !(rb >= ra && ra > a)) return alert("Set a return window after the outbound one.");
  const nmTo = (p) => Math.hypot((p.lat - home.lat) * 60, (p.lon - home.lon) * 60 * Math.cos(p.lat * Math.PI / 180));
  const cands = state.places.filter((p) => p.kind === "place" && p.name !== home.name && nmTo(p) >= Math.max(2, minNm) && nmTo(p) <= maxNm);
  // departures in the window that the daylight rule allows (leave after sunrise; time to arrive before its limit)
  const outLimit = (t) => arriveLimit(t, home.lat, home.lon, arriveBy);
  const deps = []; for (let t = a; t <= b + 1; t += step) if (t >= daylight(t, home.lat, home.lon).leaveAfter && outLimit(t) > t + 1800e3) deps.push(t);
  if (!cands.length) return alert("No harbors within that distance.");
  if (!deps.length) return alert("No departure in that window can arrive in daylight: widen the window or relax the daylight rule.");
  if (cands.length * deps.length > 1500) return alert(`That's ${cands.length * deps.length} routes: narrow the window, widen the step or lower the distance.`);
  const turn = busy(true);
  const g = state.gen;
  try {
    // data to the latest the boats can be out (each departure's limit, else the longest passage)
    const lastOut = Math.max(...deps.map((t) => Math.min(outLimit(t), t + maxH * 3600e3)));
    const backLimit = (t, c) => arriveLimit(t, c.lat, c.lon, homeBy);
    const lastBack = back ? Math.min(rb + maxH * 3600e3, backLimit(rb, home)) : 0;
    const tA = a - 3600e3, tB = Math.max(lastOut, lastBack) + 2 * 3600e3;
    state.extraH = 0;
    if (!(await prepare(tA, tB, { refs: false }))) return;
    const by = $("dsBy").value, key = DEST_KEY[by], wp = (p) => ({ lat: p.lat, lon: p.lon, name: p.name });
    // best sailing is judged sailing as much as possible (an eager engine rule would decide it otherwise)
    state.goalOverride = by === "sailing" ? "sail" : null;
    // each route may run only until the arrive-by time (or the passage limit)
    const mk = (from, to, t, by) => { const T = task(t, null, false, [wp(from), wp(to)]); T.opts = { ...T.opts, maxHours: Math.max(0.5, Math.min(maxH, Number.isFinite(by) ? (by - t) / 3600e3 : maxH)) }; return T; };
    const inTime = (r, by) => r?.ok && (!Number.isFinite(by) || r.t1 <= by);
    const jobs = []; for (const c of cands) for (const t of deps) jobs.push({ c, t });
    const res = new Array(jobs.length), t0 = performance.now();
    await state.pool.runAll(jobs.map((j) => mk(home, j.c, j.t, outLimit(j.t))), (i, r, n) => { res[i] = r; if (n % 10 === 0 || n === jobs.length) progress(`Where to go: ${n}/${jobs.length} routes…`, true); });
    live(g);
    // each harbor's best two departures again, timed as the plan in straight legs that choosing them gives
    const again = async (from, to, picks, limit, msg) => {
      const L = picks.flatMap((p, k) => p.slice(0, 2).map((q) => ({ k, ...q }))), T = new Array(L.length);
      await state.pool.runAll(L.map((q) => steered(mk(from(q.k), to(q.k), q.t, limit(q.t)))), (i, r, n) => { T[i] = r; progress(`${msg}: ${n}/${L.length}…`, true); });
      live(g);
      return picks.map((_, k) => L.map((q, i) => [q, T[i]]).filter(([q, r]) => q.k === k && inTime(r, limit(q.t))).map(([, r]) => r).reduce((p, r) => (!p || key(r.stats) < key(p.stats) ? r : p), null));
    };
    const ranked = (L) => L.sort((p, q) => key(p.r.stats) - key(q.r.stats));
    const mine = cands.map((c) => ranked(jobs.map((j, i) => ({ c: j.c, t: j.t, r: res[i] })).filter((q) => q.c === c && inTime(q.r, outLimit(q.t)))));
    const outs = await again(() => home, (k) => cands[k], mine, outLimit, "Where to go: the best of them as plans to steer");
    const rows = cands.map((c, k) => ({ c, out: outs[k], tried: deps.length, ok: mine[k].length }));
    // the way back, for the best few
    if (back) {
      const top = rows.filter((r) => r.out).sort((p, q) => key(p.out.stats) - key(q.out.stats)).slice(0, 16);
      const rdeps = []; for (let t = ra; t <= rb + 1; t += step) rdeps.push(t);
      const bj = []; for (const r of top) for (const t of rdeps) if (t > r.out.t1 && t >= daylight(t, r.c.lat, r.c.lon).leaveAfter && backLimit(t, home) > t + 1800e3) bj.push({ r, t });
      const bres = new Array(bj.length);
      await state.pool.runAll(bj.map((j) => mk(j.r.c, home, j.t, backLimit(j.t, home))), (i, r, n) => { bres[i] = r; if (n % 10 === 0 || n === bj.length) progress(`…and back: ${n}/${bj.length} routes…`, true); });
      live(g);
      const homes = await again((k) => top[k].c, () => home, top.map((r) => ranked(bj.map((j, i) => ({ r0: j.r, t: j.t, r: bres[i] })).filter((q) => q.r0 === r && inTime(q.r, backLimit(q.t, home))))), (t) => backLimit(t, home), "…and the way back");
      top.forEach((r, k) => (r.back = homes[k]));
    }
    state.dest = { rows, by, back, home, deps, secs: (performance.now() - t0) / 1000, n: jobs.length, goal: state.goalOverride || $("goal").value };
    state.goalOverride = null; clearPlan();
    state.secsPerRoute = state.dest.secs / Math.max(1, jobs.length + (back ? 1 : 0)); showDestEstimate();
    state.selDest = null; state.destFitted = false;
    renderDest(); updateTabs(); tab("destinations"); view("results");
    const best = destSorted()[0];
    status(best ? `Where to go: ${best.c.name}, leaving ${fmtT(best.out.t0)} (${fmtDur(best.out.stats.hours)})${back && best.back ? `, back ${fmtT(best.back.t0)}` : ""}.` : "No harbor in range can be reached in that window.");
  } catch (e) { if (e instanceof Stopped || e.message === "stopped") return; console.error(e); status(wentWrong(e)); }
  finally { busy(false, turn); state.goalOverride = null; }
}
// The departure the page opens with: the next hour, unless that's in the dark or too late to arrive in daylight (then tomorrow at 08:00, or sunrise if later)
function usualDeparture() {
  const now = clock.nextHour(Date.now()), h = place($("from").value) || REGION.home, d = daylight(now, h.lat, h.lon); let dep = now;
  if (($("dayLeave").checked && dep < d.leaveAfter) || dep > d.arriveBy - 3 * 3600e3) { const tm = clock.at(now, 8, dep > d.arriveBy - 3 * 3600e3 ? 1 : 0); dep = Math.max(tm, Math.ceil(daylight(tm, h.lat, h.lon).rise / 900e3) * 900e3); }
  $("depart").value = localInput(dep); state.dep0 = departMs();
}
// Clear plan: the plan, the finish and the places to pass go; the start, the boat and every setting stay
async function startOver() {
  if (!(await putOff())) return; const had = state.result?.ok || state.sweep;
  const ok = await dialog("Clear this plan?", `<p>The route and its results, the finish and the waypoints are cleared, and the departure goes back to the next good hour. Your start, boat, settings and no-go zones stay.</p>${had ? `<p>${keeping() && state.shelf ? "What you planned stays in the Library: open it there to have it back." : "Finished plans aren't being kept in the Library, so this one can't be brought back."}</p>` : ""}${APP ? "<p>A plan waiting in Underway is cleared too, here and on the watch. Guidance already started carries on until you press End.</p>" : ""}`, "Clear plan");
  if (!ok || !(await putOff())) return; if (had) keepNow(); clearPlan();
  $("vias").innerHTML = ""; placeOptions($("to"), ""); state.knownEnd = state.myEdit = state.keptEdit = state.before = null; $("maphint").hidden = true; usualDeparture(); $("depart").dispatchEvent(new Event("change", { bubbles: true }));
  save(); drawWaypoints(); tab("summary"); $("readout").textContent = "Nothing planned yet."; if (APP) window.webkit.messageHandlers.app.postMessage({ cleared: true }); status("Cleared. Choose where to, then press Plan route.");
}
// No plan any more (a new search in Where to go): nothing of the old one left on the map, the timeline or the tabs
function clearPlan() {
  hideSailed();
  state.edit?.close(); $("editBtn").hidden = true;
  state.result = state.sens = state.mc = state.cmp = state.sweep = state.lines = state.check = state.run = null; $("checkOut").innerHTML = ""; state.planKey = null; stale(); remember(null);
  for (const l of ["route", "boat", "gates", "spot", "warn"]) state.layers[l]?.clearLayers();
  for (const t of ["summary", "legs", "hourly", "gates", "departures", "sensitivity", "compare", "montecarlo", "details"]) $(`tab-${t}`).innerHTML = '<p class="hint">Nothing planned yet.</p>';
  $("legchoice").innerHTML = ""; $("planChip").innerHTML = ""; $("chart").hidden = true; $("slider").disabled = true; $("dialsBar").hidden = true; $("readout").classList.remove("dials"); $("readout").style.minHeight = ""; $("readout").textContent = "Choose a harbor to see the conditions on the way.";
  for (const id of ["gpx", "kml", "csv", "voyage", "print", "handover"]) $(id).disabled = true;
}
function destSorted() {
  const D = state.dest, key = DEST_KEY[D.by];
  const score = (r) => (r.out ? key(r.out.stats) : Infinity) + (D.back ? (r.back ? key(r.back.stats) : Infinity) : 0);
  return D.rows.filter((r) => r.out && (!D.back || r.back)).sort((p, q) => score(p) - score(q));
}
function renderDest() {
  const D = state.dest, S = destSorted(), none = D.rows.filter((r) => !r.out || (D.back && !r.back));
  const goal = $("goal").selectedOptions[0].text.split(":")[0];
  const leg = (r) => r ? `<td>${fmtT(r.t0)}</td><td>${fmtT(r.t1)}</td><td>${fmtDur(r.stats.hours)}</td><td>${f1(wayNm(r.stats) / r.stats.hours)} kn${roundabout(r.stats) ? ' <span class="warn" title="Sails much further than the direct way, or makes under 2 kn toward it">⚠ roundabout</span>' : ""}</td><td title="Ranking score ${f0(sailScore(r.stats))}/100: off the wind counts fully, beating half, less chop">${sailCell(r.stats)}</td><td>${fmtDur(r.stats.motorH)}</td><td>${windTxt(r.stats, true)}</td><td>${fmtDur(r.stats.fairH)} / ${fmtDur(r.stats.foulH)}</td>` : `<td colspan="8" class="hint">no way in the window</td>`;
  $("tab-destinations").innerHTML = `<p class="note-row">${S.length ? `<b>Best: ${esc(S[0].c.name)}</b>, leaving ${fmtT(S[0].out.t0)}. ` : ""}Choose a harbor, here or on the map, to plan it. ${state.selDest ? "▶ marks the one chosen." : ""}</p>
  <table><tr><th>#</th><th>Harbor</th><th>nm</th><th>Depart ${fmtT.zone()}</th><th>Arrive ${fmtT.zone()}</th><th>Passage</th><th>Speed</th><th>Under sail</th><th>Motor</th><th>Wind: median (Q1–Q3), max gust, kt</th><th>Current +/−</th>${D.back ? `<th>Back: depart ${fmtT.zone()}</th><th>Home</th><th>Passage</th><th>Speed</th><th>Under sail</th><th>Motor</th><th>Wind</th><th>Current</th>` : ""}</tr>
  ${S.map((r, i) => `<tr class="click ${i === 0 ? "best" : ""} ${state.selDest === r.c.id ? "current" : ""}" data-dest="${esc(r.c.id)}" data-t="${r.out.t0}"><td>${i + 1}</td><td>${esc(r.c.name)}</td><td>${f1(r.out.stats.nm)}</td>${leg(r.out)}${D.back ? leg(r.back) : ""}</tr>`).join("")}</table>
  ${none.length ? `<p class="hint">Not reachable${D.back ? " both ways" : ""} in time (arrive-by / home-by and the ${$("dsMaxH").value} h limit): ${none.map((r) => esc(r.c.name)).join(", ")}.</p>` : ""}
  <details class="how"><summary>How these are found and ranked</summary>
  ${D.goal === "sail" && D.by === "sailing" && $("goal").value !== "sail" ? `<p class="hint">Ranked by good sailing in good time, so every route here was worked out <b>sailing as much as possible</b> (engine only with almost no wind or no progress), not with your motor rules; selecting one plans it the same way.</p>` : ""}
  <p>From <b>${esc(D.home.name)}</b>, every harbor within ${$("dsMaxNm").value} nm, leaving every ${$("dsStep").value / 60} h from ${fmtT(D.deps[0])} to ${fmtT(D.deps.at(-1))}${$("dayArrive").checked ? `, arriving at least ${$("dayMargin").value} h before that day's sunset` : ""}${$("dayLeave").checked ? " and leaving after sunrise" : ""}${$("dsArrive").value ? `, and by ${fmtT(timeOf("dsArrive"))}` : ""}${D.back ? `, and back home ${fmtT(timeOf("drFrom"))}–${fmtT(timeOf("drTo"))}${$("drArrive").value ? ` by ${fmtT(timeOf("drArrive"))}` : ""}; out and back scored together, each with its own best departure` : ""}; ranked by <b>${$("dsBy").selectedOptions[0].text.toLowerCase()}</b> (route goal: ${esc(goal.toLowerCase())}). Each harbor shows its best departure by that measure. ${D.n} routes in ${D.secs.toFixed(0)} s.</p>

  <p class="hint"><b>Under sail</b>: the share of the passage under sail, then how it splits by point of sail — beating (true wind under 65°), reaching (65–125°), running (over 125°) — all as % of the passage; the rest is motoring or waiting. <i>Good sailing, in good time</i> ranks by 70% sailing quality — off the wind + half the beating, less time in steep or dangerous chop, scaled by how well the passage gets there (full credit for sailing no more than a third further than the shortest way by water and making 3 kn along it), so a wandering or crawling route can't win on time under sail — and 30% speed made good along the shortest way by water (full marks at 6 kn). ⚠ roundabout: sails over twice the shortest way by water, or makes under 2 kn along it. <b>Speed</b>: the shortest way by water ÷ passage time (speed made good). <b>Wind</b>: the median true wind along the passage, its quartiles Q1–Q3 (25th–75th percentile) in brackets, then the strongest gust. <b>Current</b>: hours with over ½ kn favorable / unfavorable.</p>
  <p class="hint">Choosing a harbor fills in the other tabs for it. Monte Carlo has to be run.</p></details>
  ${dataUsedHTML(null, { title: "Data used for every route" })}`;
  rowsDo(document.querySelectorAll("#tab-destinations tr[data-dest]"), (tr) => {
    const row = destSorted().find((r) => r.c.id === tr.dataset.dest);
    state.knownEnd = row ? { t0: row.out.t0, t1: row.out.t1 } : null;
    $("to").value = tr.dataset.dest; $("vias").innerHTML = ""; $("depart").value = localInput(+tr.dataset.t); save();      // (the search went straight there: no waypoints left over from another plan)
    state.selDest = tr.dataset.dest;
    drawWaypoints();
    drawDest(); renderDest();                                       // (highlighted now; its tabs fill in behind)
    plan({ goal: state.dest.goal }).then(() => { if (document.body.dataset.tab === "destinations") drawDest(); renderDest(); });
  });
}
function drawDest(fit = false) {
  const g = state.layers.alt; g.clearLayers(); state.layers.route.clearLayers(); state.lines = null; state.layers.boat.clearLayers();
  const S = destSorted(), sel = state.selDest;
  S.slice(0, 10).forEach((r, i) => {
    const col = `hsl(${120 - (120 * i) / Math.max(1, Math.min(9, S.length - 1))}, 65%, 40%)`, on = r.c.id === sel;   // green = best
    const lines = i < 3 || on ? [r.out.track, state.dest.back && on ? r.back?.track : null].filter(Boolean) : [];
    for (const tr of lines) L.polyline(tr.map((p) => [p[0], p[1]]), { color: on ? "#c8553d" : col, weight: tr === r.back?.track ? 1.6 : on ? 3.5 : i === 0 && !sel ? 3 : 2, opacity: sel && !on ? 0.3 : tr === r.back?.track ? 0.7 : 0.9, dashArray: tr === r.back?.track ? "3 6" : null })
      .bindTooltip(`${i + 1}. ${esc(r.c.name)}: leave ${fmtT(r.out.t0)}, ${fmtDur(r.out.stats.hours)}${r.back ? ` · back ${fmtT(r.back.t0)}` : ""} (click to select)`).on("click", () => document.querySelector(`#tab-destinations tr[data-dest="${CSS.escape(r.c.id)}"]`)?.click()).addTo(g);
    L.marker([r.c.lat, r.c.lon], { icon: L.divIcon({ className: "", html: `<span class="wp-label" style="border-color:${on ? "#c8553d" : col}">#${i + 1}</span>`, iconSize: null }) }).bindTooltip(esc(r.c.name)).addTo(g);
  });
  if (fit || !state.destFitted) {
    const pts = S.slice(0, 10).flatMap((r) => (r.out.track || []).map((p) => [p[0], p[1]]));
    if (pts.length) fitMap(L.latLngBounds(pts).pad(0.1));
    state.destFitted = true;
  }
}

// Did the plan's own runs survive a new data check? (comparing adds runs; a newer run replaces one)
const samePlanData = (before) => JSON.parse(before || "[]").every((s) => state.cfg.sources.some((n) => n.model === s.model && n.cycle === s.cycle));

// The ticked wind models side by side: the passage planned with each one alone, then every one of those routes sailed in every
// model's wind: how much is lost if you plan with one and another turns out right.
async function compareModels() {
  progressGen = state.gen; state.action = "Compare models";
  if (state.busy) return;
  if (expired()) return; if (windModels().length < 2) { status("Tick at least two wind models to compare them."); return; }
  const turn = busy(true);
  try {
    const t0 = departMs(), { tA, tB } = dataWindow(t0);
    if (waypoints().length < 2 || !(await prepare(tA, tB, { compare: true, ticked: true }))) return;
    const S = state.cfg.sources, M = [...new Set(S.map((q) => q.model))].map((id) => ({ id, name: WIND_INFO[id][0], idx: S.map((q, i) => [q, i]).filter(([q]) => q.model === id).map(([, i]) => i) }));
    for (const m of M) m.runs = m.idx.map((i) => cycLabel(S[i].cycle)).join(", ");
    for (const m of windModels()) if (!M.some((q) => q.id === m.id)) M.push({ id: m.id, name: m.short, idx: [], runs: "–", r: { ok: false, reason: "doesn't reach this departure" } });
    const go = M.filter((m) => m.idx.length);
    const R = await state.pool.runAll(go.map((m) => task(t0, { sources: m.idx })), (i, q, n) => progress(`Compare models: planning with each, ${n}/${go.length}…`));
    go.forEach((m, i) => (m.r = R[i]));
    const ok = go.filter((m) => m.r?.ok && m.r.line);
    if (!ok.length) { status(`Compare models: no route with any of them (${go[0]?.r?.reason || "none reaches this departure"}).`); return; }
    const X = await state.pool.runAll(ok.map((m) => ({ ...task(t0, { sources: m.idx }, false), sim: { lines: ok.map((q) => q.r.line) } })));
    ok.forEach((right, j) => (right.sims = X[j]?.runs || []));                    // right.sims[i]: route i in this model's wind
    state.cmp = { M, ok, t0, notes: state.dlNotes }; updateTabs(); keepSoon(); renderCompare(); tab("compare"); view("results"); fitMap(L.latLngBounds(ok.flatMap((m) => m.r.pts.map((q) => [q.lat, q.lon]))).pad(0.15));
    const h = ok.map((m) => m.r.stats.hours), lo = Math.min(...h), hi = Math.max(...h);
    status(`Compare models: ${ok.map((m) => `${m.name} ${fmtDur(m.r.stats.hours)}`).join(", ")}${ok.length > 1 ? ` (${mins(hi - lo)} apart)` : ""}.`);
  } catch (e) { if (e instanceof Stopped || e.message === "stopped") return; console.error(e); status(wentWrong(e)); }
  finally { busy(false, turn); }
}
// The wind model against real stations: its runs of the last three days, made as far ahead as the plan's, at the same hours of the day
const CHECK_KM = 60;
async function checkStations() {
  progressGen = state.gen; state.dlNotes = []; state.action = "Check against stations"; const g = state.gen;
  if (state.busy || !state.result?.ok) return;
  const turn = busy(true);
  try {
    const r = state.result, P = new Projection(REGION), pts = r.pts.map((p) => P.toXY(p.lat, p.lon)), mid = Math.round((r.t0 + r.t1) / 7200e3) * 3600e3;
    const src = state.cfg.sources.find((s) => cycMs(s.cycle) <= mid && s.end >= mid) || state.cfg.sources[0]; await loadCatalog(false); live(g);
    const m = state.catalog.models.find((x) => x.id === src.model), D = checkDays(cycMs(src.cycle), mid, Date.now()).filter((d) => m.kind !== "geomet" || Date.now() - d.cycleMs < 34 * 3600e3), ahead = (mid - cycMs(src.cycle)) / 3600e3;
    if (!D.length) { status(m.kind === "geomet" ? "Check against stations: Canada's server keeps HRDPS's runs for about a day, and none of those is as far ahead as yours. Plan with HRRR to check that one." : "Check against stations: these hours, this far ahead, weren't forecast in the last week."); return; }
    const near = (REGION.windStations || []).map(([id, name, lat, lon]) => { const q = P.toXY(lat, lon); return { id, name, lat, lon, ...q, km: Math.min(...pts.map((p) => Math.hypot(p.x - q.x, p.y - q.y))) }; }).filter((s) => s.km <= CHECK_KM).sort((a, b) => a.km - b.km).slice(0, 8);
    if (!near.length) { status("Check against stations: none that reports wind is within 30 nm of this route."); return; }
    const leads = Array.from({ length: 241 }, (_, i) => i), all = (m.upstream || []).find((q) => q.leads?.length)?.leads || m.cached.find((q) => q.cycle === src.cycle)?.leads || leads;
    for (const d of D) { d.cycle = new Date(d.cycleMs).toISOString().slice(0, 13).replace(/\D/g, ""); d.get = toGet(m, { cycle: d.cycle, leads: m.kind === "global" ? all : leads.slice(0, 61) }, d.t0, d.t1, false); }
    const need = D.filter((d) => d.get.n), mb = need.reduce((a, d) => a + d.get.mb, 0);
    if (need.length && !(await dialog("Check against real stations", `<p>This compares ${esc(m.short)}'s forecasts of the last ${D.length === 1 ? "day" : `${D.length} days`}, for the middle hours of your passage and made about ${f0(ahead)} h ahead like yours, with what ${near.length} station${near.length > 1 ? "s" : ""} near your route measured.</p><p>To download: <b>${mbText(mb)}</b> of past forecasts. The measurements are small.</p>`, `Download ${mbText(mb)} and check`))) { status("Canceled."); return; }
    if (need.length) await download(need.map((d) => ({ model: m.id, cycle: d.cycle, t0: d.t0, t1: d.t1, label: `${m.short} ${cycLabel(d.cycle)}`, why: "past forecasts, to check against stations", weather: false })), g, true);
    live(g); const missing = [...new Set(state.dlNotes || [])]; status("Reading the stations…", true);
    const pairs = [], lost = new Set();
    for (const d of D) {
      const S = await loadWindSource(REGION.region, m.id, d.cycle, m.short, d.t0, d.t1).catch(() => null); if (!S?.times.length) continue;
      await Promise.all(near.map(async (s) => {
        const R = await observed(s.id, S.times[0], S.times.at(-1)).catch(() => { lost.add(s.name); return []; });
        for (const t of S.times) { const o = t < Date.now() && around(R, t, /^\d/.test(s.id) ? BUOY : 1), u = sampleSource(S, "u10", P, s.x, s.y, t), v = sampleSource(S, "v10", P, s.x, s.y, t); if (o && Number.isFinite(u) && Number.isFinite(v)) pairs.push({ id: s.id, name: s.name, km: s.km, day: d.t0, f: { u, v }, o }); }
      })); live(g);
    }
    state.check = { missing, s: score(pairs), model: m.short, ahead, days: D.length, lost: [...lost], near: near.length }; keepSoon(); renderCheck(); tab("compare"); view("results");
    status(state.check.s ? `${m.short} against ${state.check.s.list.length} stations: ${checkWord()}.` : "Check against stations: nothing to compare (no forecast or no readings for those hours).");
  } catch (e) { if (e instanceof Stopped || e.message === "stopped") return; console.error(e); status(wentWrong(e)); }
  finally { busy(false, turn); }
}
const checkWord = () => { const a = state.check.s.all; return `${Math.abs(a.bias) < 1 ? "about right on average" : `${f0(Math.abs(a.bias))} kt too ${a.bias > 0 ? "strong" : "light"} on average`}, typically ${f0(a.miss)} kt off`; };
function renderCheck() {
  const C = state.check, el = $("checkOut"); if (!C?.s) { el.innerHTML = C ? `<p class="hint">${C.missing.length ? `The past forecasts couldn't be downloaded: ${C.missing.map(esc).join("; ")}.` : "No past forecast and reading to compare for those hours."}</p>` : ""; return; }
  const { all, list, days } = C.s, day = (t) => fmtT(t, { hour: undefined, minute: undefined }), assumed = 1.943844 * Math.min(3.5, 0.6 + 0.035 * C.ahead);
  el.innerHTML = `<h4>${esc(C.model)} against real stations</h4><p class="verdict"><b>Lately ${esc(C.model)} has been ${checkWord()}.</b> ${all.miss > 1.35 * assumed ? `That's more than Monte Carlo assumes from a forecast's age alone (${f1(assumed)} kt this far ahead): its range of arrivals may be too narrow just now.` : all.miss < 0.7 * assumed ? `That's less than Monte Carlo assumes from a forecast's age alone (${f1(assumed)} kt this far ahead).` : `That's about what Monte Carlo assumes from a forecast's age alone (${f1(assumed)} kt this far ahead).`}</p>
    <table><tr><th>Station</th><th>From your route</th><th>Hours</th><th>Forecast, mean</th><th>Measured, mean</th><th>Forecast was</th><th>Typically off by</th></tr>${list.sort((a, b) => a.km - b.km).map((s) => `<tr><td><b>${esc(s.name)}</b></td><td>${f0(s.km / 1.852)} nm</td><td>${s.n}</td><td>${f0(s.f)} kt</td><td>${f0(s.o)} kt</td><td>${Math.abs(s.bias) < 1 ? "about right" : `${f0(Math.abs(s.bias))} kt too ${s.bias > 0 ? "strong" : "light"}`}</td><td>${f1(s.miss)} kt</td></tr>`).join("")}</table>
    <p class="hint">Day by day: ${days.sort((a, b) => a.day - b.day).map((d) => `${day(d.day)}, ${d.bias > 0 ? "+" : "−"}${f1(Math.abs(d.bias))} kt, off by ${f1(d.miss)}`).join("; ")}. “Off by” counts speed and direction together, each way (east and north).</p>
    <p class="hint">${days.length < C.days ? `Asked for ${C.days} days; only ${days.length} had both a forecast and readings. ` : ""}${days.length === 1 ? "One day is" : `${days.length} days are`} a glimpse, not a record: this shows how the model is doing in this week's weather. A station feels its own hill, trees or building, and airports sit on land, so part of the difference is the place, not the forecast. Buoy readings are raised 9% to 10 m height.${C.lost.length ? ` No answer from ${C.lost.map(esc).join(", ")}.` : ""} Nothing here changes your plan or Monte Carlo.</p>`;
}
function renderCompare() {
  const { M, ok } = state.cmp, el = $("tab-compare"), n = ok.length;
  // regret: how much longer route i takes than the best of these routes, if model j is right (h); null: it doesn't get there
  const T = (i, j) => (ok[j].sims[i]?.ok ? (ok[j].sims[i].t1 - state.cmp.t0) / 3600e3 : null), best = ok.map((_, j) => Math.min(...ok.map((_, i) => T(i, j) ?? Infinity)));
  const worst = ok.map((_, i) => Math.max(...ok.map((_, j) => (T(i, j) == null ? 99 : T(i, j) - best[j])))), k = worst.indexOf(Math.min(...worst));
  const arr = ok.map((m) => m.r.t1), wind = ok.map((m) => m.r.stats.windP50), spread = (Math.max(...arr) - Math.min(...arr)) / 3600e3, dw = Math.max(...wind) - Math.min(...wind);
  const coarse = ok.some((m) => ["ecmwf", "gfs"].includes(m.id)) && ok.some((m) => ["hrrr", "rrfs", "hrdps"].includes(m.id));
  const say = n < 2 ? `Only ${ok[0].name} covers this passage, so there is nothing to compare it with.` : `<b>The models ${spread < 0.5 && dw < 4 ? "agree" : spread < 1.5 && dw < 8 ? "differ a little" : "disagree"}</b>: arrivals ${mins(spread)} apart, median wind ${f0(Math.min(...wind))}–${f0(Math.max(...wind))} kt. ${Math.max(...worst) < 0.17 ? `<b>Any of these routes will do</b>: whichever model is right, none takes over ${mins(Math.max(...worst))} longer than the best.` : `<b>The safest bet is ${ok[k].name}'s route</b>: whichever model is right, it takes at most ${worst[k] < 90 ? mins(worst[k]) : "much"} longer than the best of these.`}`;
  el.innerHTML = `<p class="verdict">${say}</p>${state.cmp.notes?.length ? `<p class="warn">${state.cmp.notes.map(esc).join("; ")}.</p>` : ""}
    ${n > 1 ? `<h4>The wind on the way, by model</h4>${windLines(ok.map((m) => ({ name: m.name, color: modelCol(m.name), pts: m.r.pts.filter((p) => Number.isFinite(p.u)).map((p) => ({ t: p.t, v: Math.hypot(p.u, p.v) * KT })) })), { nextHour: (t) => clock.nextHour(t), fmt: (t) => fmtT(t, { weekday: undefined }) })}<p class="hint">Mean wind (kt) where the boat would be, each on its own model's route. Where the lines part, the forecast is in doubt.</p>` : ""}
    <h4>The passage planned with each model alone</h4>
    <table><tr><th>Model</th><th>Runs</th><th>Passage</th><th>Arrive ${fmtT.zone()}</th><th>Distance</th><th>Engine</th><th>Wind (median, max gust)</th><th></th></tr>${M.map((m) => { const i = ok.indexOf(m); return `<tr><td><i class="dot" style="background:${modelCol(m.name)}"></i><b>${m.name}</b></td><td>${esc(m.runs)}</td>${i < 0 ? `<td colspan="6" class="hint">${/past the end/.test(m.r?.reason || "") ? "its forecast ends before you'd arrive" : esc(m.r?.reason || "no route")}</td>` : `<td>${fmtDur(m.r.stats.hours)}</td><td>${fmtT(m.r.t1)}</td><td>${f1(m.r.stats.nm)} nm</td><td>${fmtDur(m.r.stats.motorH)}</td><td>${windTxt(m.r.stats, true)} kt</td><td><button class="small" data-cmp="${i}">Use this route</button></td>`}</tr>`; }).join("")}</table>
    ${n > 1 ? `<h4>If another model turns out to be right</h4><table class="matrix"><tr><th>Route planned with</th>${ok.map((m) => `<th>${m.name} is right</th>`).join("")}<th>Worst case</th></tr>${ok.map((m, i) => `<tr class="${i === k ? "best" : ""}"><td><b>${m.name}</b></td>${ok.map((_, j) => { const t = T(i, j); return `<td>${t == null ? `<span class="bad">${esc(ok[j].sims[i]?.reason || "–")}</span>` : `${fmtDur(t)} <span class="${t - best[j] > 0.5 ? "warn" : "hint"}">${t - best[j] < 1 / 60 ? "best" : `+${mins(t - best[j])}`}</span>`}</td>`; }).join("")}<td>${worst[i] < 90 ? (worst[i] < 1 / 60 ? "best in all" : `+${mins(worst[i])}`) : "doesn't get there"}</td></tr>`).join("")}</table>
    <p class="hint">Each route is kept as planned and sailed line by line in each model's wind, with the same current, boat and motor rules; these times can differ by a few minutes from the plans above. ${coarse ? "ECMWF and GFS are 25 km models: near land, trust the fine ones more. " : ""}Agreement between models isn't proof: they share observations and can be wrong together.</p>` : ""}`;
  for (const b of el.querySelectorAll("[data-cmp]")) b.onclick = () => { const m = ok[+b.dataset.cmp]; state.mc = null; state.sens = null; $("tab-montecarlo").innerHTML = '<p class="hint">Run it again for this route.</p>'; $("tab-sensitivity").innerHTML = sensHint(); state.result = m.r; showRoute(m.r, { keepTab: true }); drawCompare(); status(`The route planned with ${m.name} is now the plan.`); after(); };
}
function drawCompare() {
  const g = state.layers.alt; g.clearLayers();
  for (const [k, m] of state.cmp.ok.entries()) { const p = m.r.pts.map((q) => [q.lat, q.lon]); L.polyline(p, { color: modelCol(m.name), weight: 4, opacity: 0.85 }).bindTooltip(`Planned with ${m.name}: ${fmtDur(m.r.stats.hours)}`).addTo(g); const w = p[Math.floor((p.length * (k + 2)) / (state.cmp.ok.length + 3))]; L.marker(w, { icon: L.divIcon({ className: "", html: `<span class="wp-label" style="border-color:${modelCol(m.name)}">${m.name}</span>`, iconSize: null }), interactive: false }).addTo(g); }
}

// How sure is the plan, and does another hold up better? A few fixed plans, each sailed unchanged through the same N made-up
// worlds (compare.js, sail.js): different wind, current and boat speed in each.
const SCREEN = 20, TRIAL = 48;                                   // forecasts routed to find candidates; worlds to pick the best few
// The simulated days: world(seed) → a variant
function dayMaker(R0) {
  const mc = { method: $("mcMethod").value, centre: $("mcCentre").value, weights: $("mcWeights").value, Lkm: +$("mcL").value, tauH: +$("mcTau").value, tMid: (R0.t0 + R0.t1) / 2 }, eddyKm = REGION.eddies ? +$("mcEddy").value : 0;
  // one world: wind, current (strength sd 15%, timing sd 20 min, eddies moved) and boat speed (sd 5%), all from its seed
  const world = (seed) => { const cr = rng(seed * 48271 + 99991), gn = () => Math.sqrt(-2 * Math.log(cr() + 1e-12)) * Math.cos(2 * Math.PI * cr()), lim = (v, a, b) => Math.min(b, Math.max(a, v));
    return { mc: { ...mc, seed }, currentScale: lim(1 + 0.15 * gn(), 0.55, 1.45), currentShiftMin: Math.round(lim(20 * gn(), -45, 45)), boatScale: lim(1 + 0.05 * gn(), 0.85, 1.15), ...(eddyKm > 0 ? { eddies: { ...REGION.eddies, seed, km: eddyKm } } : {}) }; };
  return { mc, eddyKm, world };
}
async function monteCarlo() {
  progressGen = state.gen;
  state.action = "Monte Carlo";
  if (state.busy || !state.result?.ok || expired() || outOfDate("Monte Carlo")) return;
  const turn = busy(true);
  try {
    const R0 = state.result, t0 = R0.t0, h0 = (R0.t1 - t0) / 3600e3, method = $("mcMethod").value, N = +$("mcN").value;
    const { tA } = dataWindow(t0), tB = t0 + (1.5 * h0 + 3) * 3600e3, before = JSON.stringify(state.cfg?.sources);      // (room for slow worlds)
    if (!(await prepare(tA, tB, { refs: $("refs").checked, runs: method === "refs" ? 0 : +$("mcRuns").value, members: method !== "refs" && $("mcMembers").checked, tMid: (t0 + R0.t1) / 2 }))) return;
    if (!R0.fixed && (!samePlanData(before) || !R0.line)) {           // newer runs chosen: plan again with them first
      status("Re-planning with the data loaded now…", true);
      state.result = await state.pool.run(task(t0)); showRoute(state.result);
      if (!state.result.ok) { status(`No route: ${state.result.reason}`); return; }
    }
    const { mc, eddyKm, world } = dayMaker(R0), goal = state.goalOverride || $("goal").value, t = performance.now();
    // 1. candidates: the plan, the shortest way, and the best route in each of a set of worlds; alike ones counted together
    const found = [{ line: state.result.line, key: "plan" }], scr = [{ ...task(t0, null, false), shortest: true }, quick(task(t0, { currents: "none" }, false)), ...Array.from({ length: SCREEN }, (_, i) => quick(task(t0, world(9001 + i), false)))];
    const alts = await state.pool.runAll(scr, (i, r, n) => progress(`Monte Carlo: finding other ways, ${n}/${scr.length}…`));
    alts.forEach((r, i) => { if (r?.ok && r.line) found.push({ line: r.line, key: i === 0 ? "shortest" : i === 1 ? "nocurrent" : "world" }); });
    const all = ways(found, Math.max(0.8, 0.025 * R0.stats.nm * NM));
    // 2. the best few of them, on worlds of their own (so the choice isn't made on the worlds it's judged by)
    const sail = async (lines, seeds, what, gates, along) => (await state.pool.runAll(seeds.map((k) => ({ ...task(t0, world(k), false), sim: { lines, gates, along } })), (i, r, n) => { if (n % 10 === 0) progress(`Monte Carlo: ${what}, ${n}/${seeds.length}…`); })).map((r, i) => ({ ...r, seed: seeds[i] })).filter((r) => r.ok);
    let keep = all;
    if (all.length > 1) {
      const S = compare((await sail(all.map((c) => c.line), Array.from({ length: TRIAL }, (_, i) => 8001 + i), "trying them out")).map((r) => r.runs), goal);
      keep = [all[0], ...all.slice(1).map((c, i) => [c, S[i + 1].mean]).sort((p, q) => p[1] - q[1]).slice(0, 4).map(([c]) => c)];
    }
    // 3. all of them through the same N worlds
    const limitKn = Math.max(0.2, +$("gateKn").value || 1.5), G = await gateStations(REGION.region, [{ t: t0 }, { t: tB }]).then((st) => gatesOn(st, state.result.pts, { limitKn })).catch(() => []);
    const Q = state.result.pts, along = [...new Set(Array.from({ length: 25 }, (_, i) => Math.round((i * (Q.length - 1)) / 24)))].map((i) => ({ lat: Q[i].lat, lon: Q[i].lon, t: Q[i].t }));
    const W = await sail(keep.map((c) => c.line), Array.from({ length: N }, (_, i) => i + 1), `sailing ${keep.length} plan${keep.length > 1 ? "s" : ""} through each forecast`, G.map((g) => ({ lat: g.lat, lon: g.lon })), along);
    if (!W.length) { status("Monte Carlo: the plan couldn't be sailed on any simulated day."); return; }
    const base = await state.pool.run({ ...task(t0, null, false), sim: { lines: keep.map((c) => c.line), along } });
    const wind = along.map((p, i) => { const D = W.map((r) => r.along?.[i]).filter((v) => v != null), v = base.along?.[i]; return D.length && v != null ? { t: p.t, v, lo: quant(D, 0.1), mid: quant(D, 0.5), hi: quant(D, 0.9) } : null; }).filter(Boolean);
    const worlds = W.map((r) => r.runs), S = compare(worlds, goal);
    state.mc = { plans: keep.map((c, k) => ({ ...c, name: letter(k), s: S[k], asForecast: base.runs?.[k] })), worlds, wind, gates: { limitKn, list: gateOdds(G, W.map((r) => { const v = world(r.seed); return { at: r.runs[0].at, scale: v.currentScale, shiftMs: v.currentShiftMin * 60e3 }; }), limitKn) }, runs: W.map((r) => r.run), best: recommend(S), mc, eddyKm, goal, N: W.length, found: found.length, using: 0, own: state.result, data: JSON.stringify(state.cfg?.sources), secs: (performance.now() - t) / 1000, refs: state.info?.refs, extra: state.info?.extra || [] };
    keepSoon(); renderMC(); renderSummary(state.result);      // (the late arrival; and its "not run" flag goes)
    tab("montecarlo"); view("results");
    const p = state.mc.plans[0].s;
    status(`Monte Carlo: your plan takes ${fmtDur(p.p10)} – ${fmtDur(p.p90)} on 8 of 10 simulated days. ${mcVerdict().short}`);
  } catch (e) { if (e instanceof Stopped || e.message === "stopped") return; console.error(e); status(wentWrong(e)); }
  finally { busy(false, turn); }
}
const MC_COL = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac"];      // (on the chart; the panels use the same five as --c1…--c5)
// How often each plan meets what you've set as limits, or steep chop: [{label, of: share per plan}]
function mcRisks(M) {
  const gust = +$("maxGust").value, sh = (k, f) => M.worlds.filter((W) => W[k].ok && f(W[k].stats)).length / M.N, each = (f) => M.plans.map((_, k) => sh(k, f));
  return [{ label: `gusts over your ${gust} kt limit`, of: each((s) => s.maxGust > gust) }, { label: "dangerous wind-against-current chop", of: each((s) => s.dangerH > 0.05) }, { label: "steep chop", of: each((s) => s.steepH + s.dangerH > 0.25) }];
}
// A share of the simulated days. "None" and "all" of them, not 0% and 100%: N days can't show that something never happens
const pctOf = (v) => (v <= 0 ? "none" : v >= 1 ? "all" : v < 0.01 ? "under 1%" : v > 0.99 ? "over 99%" : `${Math.round(v * 100)}%`);
const mins = (h) => (Math.abs(h) >= 1.5 ? fmtDur(Math.abs(h)) : `${Math.round(Math.abs(h) * 60)} min`);
// The engine hours over the simulated days, where the plan's own figure isn't what they usually come to
function engineRange(A, planned) {
  const h = planned?.stats?.motorH; if (h == null || A.motor10 == null || (Math.abs(A.motor50 - h) < 0.5 && A.motor90 - h < 1)) return "";
  const gal = (x) => (galText(x) ? ` (${galText(x)})` : "");
  return `<p class="warn"><b>Count on more or less engine than planned:</b> usually about ${durMin(A.motor50)}${gal(A.motor50)}, and between ${durMin(A.motor10)} and ${durMin(A.motor90)}${gal(A.motor90)} on 8 days in 10. The plan says ${durMin(h)}: sailing and motoring are close to a tie on part of this trip, so a small change in the wind settles it. Carry fuel for the longer figure.</p>`;
}
function mcVerdict() {
  const M = state.mc, R = mcRisks(M), worse = M.best ? R.filter((q) => q.of[M.best] > q.of[0] + 0.1) : [];
  // faster but rougher isn't better: say what it costs and leave the choice to the sailor
  const b = M.plans[M.best], by = mins(b.s.diff.mean), count = M.goal === "sail" ? ", counting each engine hour as two extra hours" : M.goal === "rules" ? ", counting each engine hour as an extra quarter of an hour" : "";
  if (worse.length) return { trade: true, short: `Plan ${b.name} is quicker but rougher.`, html: `<b>Keep your plan, unless you'd accept a rougher trip.</b> Plan ${b.name} comes out ${by} better on average${count}. But it meets ${worse.map((q) => `${q.label} on ${pctOf(q.of[M.best])} of the days, against ${pctOf(q.of[0])} for yours`).join(", and ")}.` };
  if (M.best) return { short: `Plan ${b.name} does better.`, html: `<b>Consider plan ${b.name}.</b> It comes out ${by} better than yours on average${count}, and beats yours on ${pctOf(b.s.diff.faster)} of the days.` };
  if (M.plans.length === 1) return { short: "No reason to change it.", html: "<b>No reason to change it.</b> The planner looked for a better route in other versions of the forecast, and each time came back to nearly the same one." };
  const near = M.plans.slice(1).filter((p) => Math.abs(p.s.diff.mean) < 5 / 60), many = near.length > 1;
  return { short: "No reason to change it.", html: `<b>No reason to change it.</b> No other route was clearly better.${near.length ? ` Plan${many ? "s" : ""} ${near.map((p) => p.name).join(", ")} came within 5 minutes of yours on average, so pick on comfort, shelter or the view.` : ""}` };
}
function mcWay(p, k) {
  if (!k) return "your plan";
  const w = widest(p.line, state.mc.plans[0].line);
  return `up to ${f1(w.nm)} nm ${COMPASS[Math.round(w.toward / 22.5) % 16]} of your plan${p.key === "shortest" ? "; the shortest way" : ""}`;
}
function renderMC() {
  const M = state.mc, el = $("tab-montecarlo"), A = M.plans[0].s, end = M.plans[0].line.at(-1), sun = daylight(state.result.t0, end.lat, end.lon), byLimit = Number.isFinite(sun.arriveBy), lim = byLimit ? sun.arriveBy : sun.set;
  if (!A.ok) { el.innerHTML = `<p class="bad">Your plan didn't get there on any simulated day: ${esc(M.worlds[0][0].reason || "")}.</p>`; return; }
  const share = (k, f) => M.worlds.filter((W) => W[k].ok && f(W[k])).length / M.N, pct = pctOf;
  const gust = +$("maxGust").value, T = (t) => fmtT(t, { weekday: undefined }), planned = M.plans[0].asForecast;
  const late = share(0, (r) => r.t1 > lim), missed = 1 - A.ok / M.N, v = mcVerdict(), runs = {};
  for (const r of [...M.runs].sort()) if (r) { const k = r.replace(/^REFS m\d /, "REFS's five members "); runs[k] = (runs[k] || 0) + 1; }
  const own = mcRisks(M).filter((q) => q.of[0] >= 0.25);
  const early = 1 - late - missed, others = M.plans.length - 1;
  el.innerHTML = `<p>Your plan was sailed on <b>${M.N} simulated days</b>. On each, the wind, the current and the boat's speed differ a little from the forecast, as they might in real life.${others ? ` ${others === 1 ? "One other route was" : `${others} other routes were`} sailed on the same days, to see if ${others === 1 ? "it" : "any"} does better.` : ""}</p>
    <h4>When you'd arrive</h4><p class="arrive"><b>Between ${T(A.a10)} and ${T(A.a90)} on 8 days in 10</b>, typically around ${T(A.a50)}. <b>One day in ten you're later than ${T(A.a90)}</b>: plan the harbor, the light and dinner around that, not around the typical time. You're in ${byLimit ? `by ${T(lim)}, your daylight limit,` : `before sunset (${T(lim)})`} on ${pct(early)} of the days.</p>
    <h4>Should you change the plan?</h4><p class="verdict">${v.html}</p>${mcSide(lim, byLimit)}${own.length ? `<p class="${own.some((q) => !q.label.startsWith("steep")) ? "bad" : "warn"}"><b>Think again about when you leave: your plan meets ${own.map((q) => `${q.label} on ${pctOf(q.of[0])} of the days`).join(", and ")}.</b> The simulated boat never slows down or turns away; you would.</p>` : ""}
    ${engineRange(A, planned)}
    <div class="kpis">${kpi(`${fmtDur(A.p10)} – ${fmtDur(A.p90)}`, "passage, 8 days in 10")}${kpi(fmtDur(A.p50), "typical passage")}${kpi(`${T(A.a10)} – ${T(A.a90)}`, "arrival, 8 days in 10")}
    ${kpi(pct(early), byLimit ? `in by ${T(lim)} (your daylight limit)` : `in before sunset (${T(lim)})`)}${kpi(pct(share(0, (r) => r.stats.maxGust > gust)), `meets gusts over ${gust} kt`)}</div>
    ${missed > 0 ? `<p class="${missed > 0.1 ? "bad" : "warn"}">Your plan didn't get there on ${pct(missed)} of the days (${esc(Object.entries(M.worlds.filter((W) => !W[0].ok).reduce((a, W) => ((a[W[0].reason] = (a[W[0].reason] || 0) + 1), a), {})).map(([k, n]) => `${k}: ${n}`).join("; "))}); the times here are from the days it did.</p>` : ""}
    ${M.wind?.length > 2 ? `<h4>The wind on the way</h4>${windBand(M.wind, { nextHour: (t) => clock.nextHour(t), fmt: T })}<p class="hint">Mean wind (kt) where and when you plan to be. The line is the forecast; the band holds 8 days in 10. Where it's wide, the forecast is least sure.</p>` : ""}
    ${mcGates()}${mcChart(lim, byLimit)}
    <table class="mcplans"><tr><th></th><th>Route</th><th>Typical passage</th><th>8 days in 10</th><th>Against yours, on average</th><th>Came first on</th><th>Engine</th><th>${byLimit ? `In by ${T(lim)}` : "In before sunset"}</th><th>Gusts over ${gust} kt</th><th>Steep chop</th><th></th></tr>
    ${M.plans.map((p, k) => `<tr class="${k === (v.trade ? 0 : M.best) ? "best" : ""}"><td><i class="dot" style="background:${slot(k)}"></i><b>${p.name}</b></td><td>${mcWay(p, k)}</td><td>${fmtDur(p.s.p50)}</td><td>${fmtDur(p.s.p10)} – ${fmtDur(p.s.p90)}</td><td>${k ? (Math.abs(p.s.diff.mean) < Math.max(1 / 60, Z * p.s.diff.se) ? "no clear difference" : `${mins(p.s.diff.mean)} ${p.s.diff.mean < 0 ? "better" : "worse"}`) : "–"}</td><td>${pct(p.s.wins)}</td><td>${fmtDur(p.s.motor50)}</td><td>${pct(share(k, (r) => r.t1 <= lim))}</td><td>${pct(share(k, (r) => r.stats.maxGust > gust))}</td><td>${pct(share(k, (r) => r.stats.steepH + r.stats.dangerH > 0.25))}</td><td>${k === M.using ? '<span class="hint">on the chart now</span>' : `<button class="small" data-useplan="${k}">Use this plan</button>`}</td></tr>`).join("")}</table>
    <p class="hint">If the forecast were exactly right, your plan would take ${fmtDur(planned?.stats?.hours)}. The percentages are shares of the ${M.N} days. “None” means on none of these ${M.N}, not that it can't happen: up to about ${Math.max(1, Math.round(300 / M.N))} in 100 could still be missed.${M.goal === "sail" ? " “Better” counts each engine hour as two extra hours, as your goal is most sailing." : M.goal === "rules" ? " “Better” counts each engine hour as an extra quarter of an hour, as when the straight legs are chosen." : ""}</p>
    <h4>How this was done</h4><p class="hint">Every plan is sailed on the same ${M.N} days, holding to its own lines; your motor rules decide when the engine runs. The other routes to try came from planning afresh on ${SCREEN} more simulated days, going the shortest way, and ignoring the current. Routes that were nearly the same count as one. On each day, these differ from the forecast:</p><ul class="notes">
    ${M.mc.method !== "refs" ? `<li><b>Forecast runs</b>: ${Object.keys(runs).length > 1 ? Object.entries(runs).map(([k, n]) => `${esc(k)} (${n})`).join(", ") : "only the plan's own (no other run was available)"}.</li>` : ""}
    ${M.mc.method !== "mix" ? `<li><b>Wind error</b>: smooth, ${M.mc.Lkm} km across, lasting about ${M.mc.tauH} h, ${M.refs ? `sized by ${esc(M.refs.label)}'s spread to ${fmtT(M.refs.t1)}` : `sized by the forecast's age (no ${modelName("refs")} loaded)`}.</li>` : ""}
    <li><b>Current</b>: strength ±15%, timing ±20 min${M.eddyKm > 0 ? `, the model's eddies moved about ${M.eddyKm} km each way and made about ${Math.round(100 * (REGION.eddies.strength ?? 0.25))}% stronger or weaker (moved less near shore, and never over land into the next channel)` : ""}. <b>Boat speed</b>: ±5%. These sizes are assumptions, not measurements.</li></ul>
    ${dataUsedHTML(state.result, { title: "Data the simulated days were made from", note: M.extra.length ? `Also used here only: ${M.extra.map((x) => esc(x.label)).join(", ")}.` : "" })}`;
  for (const b of el.querySelectorAll("[data-useplan]")) b.onclick = () => usePlan(+b.dataset.useplan);
  for (const b of el.querySelectorAll("[data-mc]")) b.onclick = () => {
    if (b.dataset.mc === "map") return showBoth();
    M.kept = b.dataset.mc === "keep"; renderMC(); if (M.kept) status("Keeping your plan."); el.querySelector(".side button")?.focus({ preventScroll: true });
  };
}
// When you'd really be at each tide gate, and how it would be running (your own plan)
function mcGates() {
  const { list, limitKn } = state.mc.gates || {}, T = (t) => fmtT(t, { weekday: undefined }), L = (list || []).filter((g) => g.n); if (!L.length) return "";
  const hard = L.filter((g) => g.foul >= 0.25);
  return `<h4>Your tide gates</h4>${hard.length ? `<p class="warn"><b>${hard.map((g) => `${esc(g.name)} runs over ${limitKn} kn against you on ${pctOf(g.foul)} of the days`).join("; ")}.</b> Another departure time may suit it better: see Best departure.</p>` : ""}
    <table class="mcgates"><tr><th>Place</th><th>Planned</th><th>There, 8 days in 10</th><th>${limitKn} kn or less</th><th>More than that, against you</th></tr>${L.map((g) => `<tr><td><b>${esc(g.name)}</b></td><td>${T(g.t)}</td><td>${T(g.p10)} – ${T(g.p90)}</td><td>${pctOf(g.open)}</td><td>${g.foul >= 0.25 ? `<span class="bad">${pctOf(g.foul)}</span>` : pctOf(g.foul)}</td></tr>`).join("")}</table>
    <p class="hint">Shares of the days, from ${seers()} predictions with each day's own error in the tide's strength and time. The rest of the days it runs harder than ${limitKn} kn, with you or across you. Set the limit under Tide gates.</p>`;
}
// Your plan and the better one side by side, with what to do about it. Nothing to show when no other route is better.
function mcSide(lim, byLimit) {
  const M = state.mc, k = M.best; if (!k) return "";
  const n = M.plans[k].name, U = M.using, map = '<button data-mc="map">Show both on the map</button>', back = '<button data-useplan="0">Back to your plan</button>';
  if (M.kept && !U) return `<div class="side"><p>You're keeping your plan.</p><div class="side-do noprint"><button data-mc="again">Compare again</button></div></div>`;
  const inBy = (j) => M.worlds.filter((W) => W[j].ok && W[j].t1 <= lim).length / M.N, val = { time: (t) => fmtT(t, { weekday: undefined }), hours: fmtDur, share: pctOf };
  const rows = sideBySide(M.plans[0].s, M.plans[k].s, [{ label: byLimit ? `In by ${fmtT(lim, { weekday: undefined })}, your daylight limit` : "In before sunset", of: [inBy(0), inBy(k)], up: true }, ...mcRisks(M).map((q) => ({ label: `Days with ${q.label}`, of: [q.of[0], q.of[k]] }))]);
  const head = (j) => `<i class="dot" style="background:${slot(j)}"></i>Plan ${M.plans[j].name}${j ? "" : " (yours)"}`;
  return `<div class="side">${U ? `<p><b>You're using plan ${M.plans[U].name} now.</b> The map, Results and exports are for it.</p>` : ""}<table><tr><th></th><th>${head(0)}</th><th>${head(k)}</th></tr>
    ${rows.map((r) => `<tr><td>${r.label}</td><td>${val[r.kind](r.v[0])}</td><td>${val[r.kind](r.v[1])}${r.say ? `<span class="${r.good == null ? "hint" : r.good ? "good" : "warn"}">${r.say}</span>` : ""}</td></tr>`).join("")}</table>
    <p class="hint">Plan ${n} goes ${mcWay(M.plans[k], k)}.</p>
    <div class="side-do noprint">${map}${U === k ? back : `<button data-useplan="${k}"${mcVerdict().trade ? "" : ' class="primary"'}>Use plan ${n}</button>${U ? back : '<button data-mc="keep">Keep mine</button>'}`}</div></div>`;
}
// Those two alone on the map, both named, fitted to it
function showBoth() {
  const M = state.mc; if (!M || !map) return; M.only = true; view("map"); alts();
  const g = (state.layers.spot ||= L.layerGroup().addTo(map)); g.clearLayers();
  const at = (p) => [p.lat, p.lon], two = [0, M.best];
  two.forEach((k, n) => {
    const w = apart(M.plans[k].line, M.plans[two[1 - n]].line);
    L.marker(at(w), { icon: L.divIcon({ className: "", html: `<span class="wp-label" style="border-color:${k === M.using ? "#1b2430" : MC_COL[k]}">Plan ${M.plans[k].name}${k ? "" : " (yours)"}${M.using && k === M.using ? ", in use" : ""}</span>`, iconSize: null }), interactive: false, zIndexOffset: 600 }).addTo(g);
  });
  map.fitBounds(L.latLngBounds([...M.plans[0].line, ...M.plans[M.best].line].map(at)), { animate: false, paddingTopLeft: [40, 70], paddingBottomRight: [60, 40] });
}
// The pictures: when each plan arrives, the chance of being in by any time, and how often each meets each risk.
function mcChart(lim, byLimit) {
  const M = state.mc, P = M.plans.map((p, k) => ({ name: p.name, t: M.worlds.filter((W) => W[k].ok).map((W) => W[k].t1) })).filter((p, k) => p.t.length || !k);
  const o = { nextHour: (t) => clock.nextHour(t), fmt: (t) => fmtT(t, { weekday: undefined }), limit: lim, limitName: byLimit ? "daylight limit" : "sunset" }, R = mcRisks(M).filter((q) => q.of.some((v) => v > 0));
  return `<h4>Arrival times${P.length > 1 ? ", plan by plan" : ""}</h4>${arrivals(P, o)}<p class="hint">Each dot is one simulated day. The bar covers 8 days in 10; the tick is the middle one.</p>
    <h4>The chance of being in by…</h4>${odds(P, M.N, o)}${P.length > 1 ? `<div class="keys">${P.map((p, k) => `<span><i style="background:${slot(k)}"></i>${p.name}${k ? "" : " (your plan)"}</span>`).join("")}</div>` : ""}<p class="hint">Pick a time along the bottom and go up to the line: that's the share of days you're in by then. The steeper the line, the surer the arrival.</p>
    ${R.length ? `<h4>Rough going: on how many days</h4>${shares(R, M.plans.map((p) => p.name))}` : `<p class="hint">No plan met gusts over your limit, steep chop or dangerous chop on any day.</p>`}<h4>The figures</h4>`;
}
function drawMCTracks() {
  const g = state.layers.alt; g.clearLayers();
  state.mc.plans.forEach((p, k) => {
    if (k === state.mc.using || (state.mc.only && k && k !== state.mc.best)) return;
    L.polyline(p.line.map((q) => [q.lat, q.lon]), { color: MC_COL[k], weight: 3, opacity: 0.8, dashArray: "6 4" }).bindTooltip(`Plan ${p.name}: ${mcWay(p, k)}, typical passage ${fmtDur(p.s.p50)}`).addTo(g);
    if (state.mc.only) return;                                                  // (showBoth names the two)
    const w = p.line[Math.floor(p.line.length / 2)];
    L.marker([w.lat, w.lon], { icon: L.divIcon({ className: "", html: `<span class="wp-label" style="border-color:${MC_COL[k]}">Plan ${p.name}</span>`, iconSize: null }), interactive: false }).addTo(g);
  });
}
// Take one of the compared plans as the plan: its lines sailed in the forecast as it stands.
async function usePlan(k) {
  if (state.busy || expired()) return;
  progressGen = state.gen; const turn = busy(true);
  try {
    const M = state.mc, own = k === 0 && M.own?.ok && M.data === JSON.stringify(state.cfg?.sources);      // (your own plan comes back just as it was)
    const r = own ? M.own : (await state.pool.run({ ...task(state.result.t0), sim: { lines: [M.plans[k].line], full: true } })).runs[0];
    if (!r?.ok) { status(`Plan ${M.plans[k].name} can't be sailed in the forecast as it stands: ${r?.reason}`); return; }
    M.using = k; M.kept = M.only = false; state.result = r; state.sens = null;
    $("tab-sensitivity").innerHTML = sensHint();
    showRoute(r); renderMC(); alts();
    status(`${k ? `Plan ${M.plans[k].name} is now the plan` : "Back to your plan"}: ${fmtDur(r.stats.hours)}, ${f1(r.stats.nm)} nm.`);
  } catch (e) { if (e.message !== "stopped") { console.error(e); status(wentWrong(e)); } }
  finally { busy(false, turn); }
  await after();
}

// A Stop (or a new action) bumps state.gen; a running action checks it after each wait and gives up.
class Stopped extends Error {}
const live = (g) => { if (g !== state.gen) throw new Stopped("stopped"); };

// Each folded group's values, on its heading
function sums() {
  const put = (id, a) => { $(id).textContent = a.filter(Boolean).join(" · "); };
  if (state.catalog) put("sumModels", [$("windUse").value === "none" ? `steady ${steadyKn()} kn` : windModels().map((m) => m.short).join(", "), curName($("curMode").value)]);
  put("sumDay", [$("dayArrive").checked && `in ${$("dayMargin").value} h before sunset`, $("dayLeave").checked && "out after sunrise", !$("dayArrive").checked && !$("dayLeave").checked && "any hour"]);
  put("sumBoat", [`polar ${$("eff").value}%`, motorRules().on ? `engine ${$("motorKn").value} kn` : "no engine"]);
  { const n = zonesOn().length; put("sumLimits", [`${$("clearNm").value} nm off land`, +$("minDepth").value && `over ${Math.round(+$("minDepth").value / 10 * FT)} ft`, n && `${n} no-go`, +$("airFt").value > 0 && `mast ${$("airFt").value} ft`, `gusts to ${$("maxGust").value} kt`]); }
}
// The panel's one big button, always in sight: whatever the panel is set for, or Stop
const byHand = () => document.body.classList.contains("mode-manual"), ready = () => (byHand() ? "Ready. No forecast is needed to build a route." : "Ready. Choose a passage and press Plan route.");
function phoneGo() { const b = $("phoneGo"); if (byHand() && !state.busy) { b.textContent = APP ? "Follow this route" : "See how it does on the forecast"; b.disabled = !(state.manual?.r.pts.length > 1); b.onclick = () => (APP ? $("underBtn").click() : state.manual.go2(false)); return; } b.disabled = false; const where = document.body.classList.contains("mode-where"); b.textContent = state.busy ? "Stop" : where ? "Find where to go" : "Plan route"; b.onclick = () => $(state.busy ? "stop" : where ? "dest" : "plan").click(); }
// → a token: an action that was stopped, and ends later, mustn't end the one begun since
function busy(b, turn) {
  if (!b && turn && turn !== state.turn) return null; if (!b) state.turn = null; else state.turn ||= {};
  if (b && !state.busy) state.busyAt = performance.now(); if (!b || !state.busy) { state.frozen = null; if (b) state.frozen = freeze(); } state.busy = b;
  for (const id of ["plan", "sweep", "dest"]) $(id).disabled = b;
  $("sens").disabled = $("sensShort").disabled = $("mc").disabled = $("chk").disabled = b || !state.result?.ok || !!state.result.noWind;
  $("stop").hidden = !b; $("destStop").hidden = !b; phoneGo(); editable(); const turnNow = state.turn;
  if (!b && $("status").classList.contains("busy")) status($("status").textContent);
  return turnNow;
}

// ---------------------------------------------------------------- straight legs
// Steer another of the plans (its place in straight.plans)
async function useLegs(k) {
  const r0 = state.result; if (state.busy || !r0?.straight?.plans[k] || k === r0.straight.pick || expired()) return;
  progressGen = state.gen; const turn = busy(true);
  try {
    const q = (await state.pool.run({ ...task(r0.t0, null, false), sim: { lines: [r0.straight.plans[k].line], full: true } })).runs[0];
    if (!q?.ok) { status(`That plan can't be sailed: ${q?.reason}`); return; }
    delete q.fixed;
    state.result = { ...r0, ...q, eased: r0.eased, snapped: r0.snapped, stats: { ...q.stats, waterNm: r0.stats.waterNm }, straight: { ...r0.straight, pick: k } };
    state.sens = null; state.mc = null;
    $("tab-sensitivity").innerHTML = sensHint(); $("tab-montecarlo").innerHTML = '<p class="hint">Run Monte Carlo for this plan.</p>';
    showRoute(state.result); status(`Now steering ${r0.straight.plans[k].n} legs: ${fmtDur(q.stats.hours)}, ${f1(q.stats.nm)} nm.`);
  } catch (e) { if (e.message !== "stopped") { console.error(e); status(wentWrong(e)); } }
  finally { busy(false, turn); }
  await after();
}
// ---- the plan's own waypoints moved, added or taken out by hand (editroute.js)
const lineOf = (r) => (r?.ok ? r.line || r.simple?.turns?.map((q) => ({ lat: q.lat, lon: q.lon })) : null);
function editable() { $("editBtn").hidden = (state.busy && !state.after) || !!state.edit?.on || !(lineOf(state.result)?.length > 1); }
async function editRoute() {
  if (state.edit?.on || !lineOf(state.result) || expired()) return;
  if (state.busy) {
    if (!state.after) return void status("Wait for the sums to finish, or press Stop, then edit the route.", true);
    const g = ++state.gen; state.after = false; state.pool.cancel(); status("Opening the route to edit…");      // (the what-ifs are put off)
    for (let k = 0; state.busy && k < 50; k++) await new Promise((q) => setTimeout(q, 100));
    if (state.busy) { state.pool.terminate(); busy(false); }
    if (g !== state.gen) return; status("Drag the waypoints on the chart.");
  }
  state.layers.spot?.clearLayers();
  const r = state.result, line = lineOf(r); if (!line) return; const plan0 = r.edited?.base || r, base = lineOf(plan0), mine = state.myEdit;
  if (state.nogo.drawing) state.nogo.stop(); state.picking = null; $("maphint").hidden = true; $("mapKey").classList.add("shut"); $("keyBtn").setAttribute("aria-expanded", false);
  state.layers.spot?.clearLayers();
  for (const k of ["route", "boat", "warn"]) state.layers[k]?.remove(); const whole = !!state.fit || folded(), c = map.getCenter(), z = map.getZoom(); view("map"); state.fit = null; if (!whole) map.setView(c, z, { animate: false });      // (view goes to the boat)
  state.edit ??= new RouteEdit({ map, bar: $("editBar"), letter, charts: () => state.nogo.charts(), limits: () => ({ mast: +$("airFt").value / FT, minDm: +$("minDepth").value, zones: state.nogo.zones, closed: $("closedAreas").checked, clearNm: +$("clearNm").value }),
    sail: async (L_) => { const R = (await state.pool.run({ ...task(state.result.t0, null, false), sim: { lines: [L_, state.edit.base], full: true }, first: true })).runs || [], q = R[0]; if (q?.ok) q.was = R[1]?.ok ? R[1].stats : null; return q; },      // (the planned line again too: like with like, whatever forecast is loaded now)
    figures: (q) => { const p = q.was || (state.result.edited?.base || state.result).stats, d = Math.round(q.stats.hours * 60) - Math.round(p.hours * 60), e = Math.round((q.stats.motorH - p.motorH) * 60), rough = q.stats.dangerH > 0.05 ? ' <b class="bad">Dangerous chop on the way.</b>' : q.stats.maxGust > +$("maxGust").value ? ` <b class="bad">Gusts to ${f0(q.stats.maxGust)} kt, over your limit.</b>` : "";
      return `<b>${fmtDur(q.stats.hours)}</b>, ${f1(q.stats.nm)} nm, arrive ${fmtT(q.t1)}: ${d ? `<b class="${d > 0 ? "warn" : "good"}">${durMin(Math.abs(d) / 60)} ${d > 0 ? "longer" : "sooner"}</b>` : "as quick"}${Math.abs(e) >= 3 ? `, ${durMin(Math.abs(e) / 60)} ${e > 0 ? "more" : "less"} engine` : ""}.${rough}`; },
    use: useEdit, closed: (used) => { for (const k of ["route", "boat", ...(linesOn.warn ? ["warn"] : [])]) if (!document.body.classList.contains("mode-manual")) state.layers[k]?.addTo(map); editable(); roomForLabels(); const q = state.result; if (!used) setTimeout(() => state.result === q && !state.edit.on && after()); } });
  state.edit.start({ line, base, last: mine && !r.edited && sameEnds(mine, base) ? mine : null, whole }); editable();
}
async function useEdit(line, q, F) {
  const r = state.result, base = r.edited?.base || r; if (state.busy) return void status("Wait for the last sums to finish, or press Stop, then use it.");
  if (F.bad.length && !(await dialog("Use it as it is?", `<p>On the charts here:</p><ul class="notes">${F.bad.map((t) => `<li>${esc(t)}.</li>`).join("")}</ul><p>The guidance steers along the route you drew. It won't take you round these.</p>`, "Use it anyway"))) return;
  if (state.result !== r || !state.edit.on) return; state.edit.close(true);
  if (sameLine(line, lineOf(r))) return;
  state.stay = true; setTimeout(() => { state.stay = false; }, 0);      // (the chart stays where you were working)
  if (sameLine(line, lineOf(base))) return backToPlan();
  state.myEdit = line; await swapIn({ ...base, ...q, eased: [], snapped: base.snapped, stats: { ...q.stats, waterNm: base.stats.waterNm }, straight: null, edited: { base, ...F } }, `Your own route: ${fmtDur(q.stats.hours)}, ${f1(q.stats.nm)} nm.`);
}
const backToPlan = () => { const b = state.result?.edited?.base; if (b && !state.busy) return swapIn(b, `Back to the planned route: ${fmtDur(b.stats.hours)}, ${f1(b.stats.nm)} nm.`); };
// Another line for the same passage and forecast: everything that was worked out for the last one is cleared, then done again
async function swapIn(r, say) {
  progressGen = state.gen; state.result = r; state.sens = state.mc = state.cmp = state.check = null; $("tab-compare").innerHTML = $("checkOut").innerHTML = "";
  $("tab-sensitivity").innerHTML = sensHint(); $("tab-montecarlo").innerHTML = '<p class="hint">Run Monte Carlo for this route.</p>';
  $("sens").disabled = $("sensShort").disabled = $("mc").disabled = $("chk").disabled = !!r.noWind; showRoute(r); keepNow(); freshTab(); editable(); status(say);
  await after();
}
// ---- a route of your own (built by hand, from the library or a GPX file) sailed on the forecast just as it's drawn; and, if you ask, the router's own beside it
const ownPlace = (p) => { const id = `map:${p.lat.toFixed(4)},${p.lon.toFixed(4)}`; state.custom[id] = { id, name: p.name, lat: p.lat, lon: p.lon, kind: "custom" }; return id; };
function endsOnly(P) {
  const ids = [P[0], P.at(-1)].map(ownPlace);
  placeOptions($("from"), ids[0]); placeOptions($("to"), ids[1]); $("vias").innerHTML = ""; state.knownEnd = null; save(); drawWaypoints();
}
async function ownRoute(P, name, better = false) {
  if (!(await putOff())) return; shown(null);
  if (state.nogo.drawing) state.nogo.stop(); state.goalOverride = null; state.action = "your route"; endsOnly(P); setMode("plan"); if (refused()) return;
  progressGen = state.gen; const turn = busy(true); let r = null;
  try {
    const t0 = departMs(), line = P.map((p) => ({ lat: p.lat, lon: p.lon })); state.extraH = 0; state.bare = false;
    for (let k = 0; k < 4; k++) {
      const { tA, tB } = planWindow(t0); if (!(await prepareOr(tA, tB))) return; status("Sailing your route…", true);
      r = (await state.pool.run({ ...task(t0, null, false), sim: { lines: [line], full: true } })); r = r.runs?.[0] || r; if (r.ok || !/past the end of the forecast/.test(r.reason) || passageHours() >= 96) break;
      state.extraH += 24; status("It takes longer than the forecast loaded: fetching more…", true);
    }
    let F = [], checked = false; try { F = legFaults(await state.nogo.charts(), line, { mast: +$("airFt").value / FT, minDm: +$("minDepth").value, zones: state.nogo.zones, closed: $("closedAreas").checked, clearNm: +$("clearNm").value }); checked = true; } catch { /* said in the Summary */ }
    const words = (k) => F.map((f, i) => f[k].length && `Leg ${i + 1} ${f[k].join("; ")}`).filter(Boolean);
    r = { t0, ...r, made: Date.now(), mine: { name, points: P }, noWind: !!state.cfg.noWind, eased: [], snapped: [], edited: { base: null, bad: words("bad"), note: words("note"), checked } };
    if (!r.ok) { r.pts ||= []; r.reason = `your route can't be sailed as drawn: ${r.reason}`; }
    if (better || !r.ok) await rivalFor(r);
    state.dlNotesPlan = state.dlNotes; state.sweep = null; $("tab-departures").innerHTML = ""; state.planKey = state.frozen?.key || settingsKey(); state.setup = state.frozen?.setup || setupText(); stale(); updateTabs();
  } catch (e) { r = null; if (e instanceof Stopped || e.message === "stopped") return; console.error(e); status(wentWrong(e)); }
  finally { busy(false, turn); }
  if (!r) return; await showOwn(r);
}
// The router's own route between the same two ends, on the same forecast; each keeps the other beside it
async function rivalFor(r) {
  status("Looking for a better route…", true); const q = await state.pool.run(task(r.t0));
  r.noRival = q.ok ? "" : q.reason || "none was found"; if (q.ok) { q.noWind = r.noWind; r.rival = q; q.rival = r; }
}
async function showOwn(r) {
  state.run = null; if (r.ok) { view("map", true); return swapIn(r, r.rival ? "Your route, with the router's beside it: see Results." : `Your route on the forecast: ${fmtDur(r.stats.hours)}, ${f1(r.stats.nm)} nm.`); }
  state.result = r; state.sens = state.mc = state.cmp = state.check = null; showRoute(r); tab("summary"); view("results"); status("Your route can't be sailed as drawn: Results says why.");
}
// What runs by itself after a plan (turn-back points, what-ifs) gives way to a button pressed. → true when nothing is running
async function putOff() {
  if (state.busy) { if (!state.after) { status("Still working: try again in a moment."); return false; } state.gen++; state.after = false; state.pool.cancel(); for (let k = 0; state.busy && k < 50; k++) await new Promise((q) => setTimeout(q, 100)); if (state.busy) { state.pool.terminate(); busy(false); } }
  return true;
}
async function ownBetter() {
  const r = state.result; if (!r?.mine || r.rival || expired() || !(await putOff()) || state.result !== r) return; progressGen = state.gen; const turn = busy(true);
  try { await rivalFor(r); } catch (e) { if (e.message !== "stopped") { console.error(e); status(wentWrong(e)); } return; } finally { busy(false, turn); }
  if (state.result === r) await showOwn(r);
}
const useRival = async () => { const r = state.result, q = r?.rival; if (q?.ok && (await putOff()) && state.result === r) return swapIn(q, q.mine ? "Back to your own route." : "Using the router's route."); };
function ownHTML(r) {
  const me = r.mine ? r : r.rival?.mine ? r.rival : null; if (!me) return ""; const it = r.mine ? r.rival : r, val = { time: (t) => fmtT(t, { weekday: undefined }), hours: fmtDur, nm: (v) => `${f1(v)} nm`, kt: (v) => `${f0(v)} kt`, gal: (v) => `${f1(v)} gal` };
  const what = `<b>${r.mine ? `Your route, ${esc(me.mine.name)}` : "The router's route"}</b>${r.mine ? `, ${r.ok ? `sailed ${r.noWind ? `at a steady ${steadyKn()} kn` : "on this forecast"} just as you drew it` : "can't be sailed as drawn"}` : ", between the same two ends as yours"}.`;
  if (!it) return `<p class="edited">${what}${me.noRival ? ` The router found no route of its own: ${esc(me.noRival)}.` : ` <span class="noprint"><button data-own="better">Find a better route</button></span>`}</p>`;
  if (!me.ok) return `<p class="edited">${what}${r.mine ? ' The router found a way. <span class="noprint"><button data-own="use" class="primary">Use the router\'s route</button></span>' : ""}</p>`;
  const S = (q) => ({ ...q.stats, t1: q.t1 }), rows = pairRows(S(me), S(it), { gph: +$("fuelGph").value || 0, bare: r.noWind }), h = (it.stats.hours - me.stats.hours) * 60, better = h < -1;
  return `<div class="side"><p>${what} ${r.mine ? "Nothing changes unless you take the other." : ""}</p><table><tr><th></th><th>Yours</th><th>The router's</th></tr>${rows.map((q) => `<tr><td>${q.label}</td><td>${val[q.kind](q.v[0])}</td><td>${val[q.kind](q.v[1])}<span class="${q.good == null ? "hint" : q.good ? "good" : "warn"}">${q.say}</span></td></tr>`).join("")}</table>
    <p class="hint">${better ? "" : "The router's isn't quicker. "}The router keeps to your limits and goal${$("goal").value === "rules" ? ", and to straight legs you can steer" : ""}; yours is taken as drawn, limits or not.${me.edited?.bad.some((t) => /land/.test(t)) ? ' <b class="bad">Yours crosses land, so its figures can\'t be sailed.</b>' : me.edited?.bad.length ? " Yours has the warnings below." : ""}</p>
    <div class="side-do noprint"><button data-own="map">Show both on the map</button><button data-own="use"${r.mine && better ? ' class="primary"' : ""}>${r.mine ? "Use the router's route" : "Back to my route"}</button></div></div>`;
}
function drawRival(r) {
  const q = r?.rival, L_ = lineOf(q); if (!L_ || !state.layers.alt) return;
  L.polyline(L_.map((p) => [p.lat, p.lon]), { color: "#1f6fb2", weight: 3, opacity: 0.85, dashArray: "6 4" }).bindTooltip(q.mine ? "Your route" : "The router's route").addTo(state.layers.alt);
  const w = apart(L_, lineOf(r) || L_); L.marker([w.lat, w.lon], { icon: L.divIcon({ className: "", html: `<span class="wp-label" style="border-color:#1f6fb2">${q.mine ? "Yours" : "The router's"}</span>`, iconSize: null }), interactive: false }).addTo(state.layers.alt);
}
function wireOwn(el) {
  for (const b of el.querySelectorAll("[data-own]")) b.onclick = () => ({ better: ownBetter, use: useRival, map: () => { const r = state.result; view("map"); fitMap(L.latLngBounds([...lineOf(r), ...lineOf(r.rival)].map((p) => [p.lat, p.lon])).pad(0.1)); } })[b.dataset.own]();
}
function editedHTML(r) {
  const b = r.edited?.base; if (!b) return ""; const was = (r.was || b.stats).hours, d = Math.round(r.stats.hours * 60) - Math.round(was * 60);
  return `<p class="edited"><b>Your own route</b>, changed by hand: ${fmtDur(r.stats.hours)}, against ${fmtDur(was)} as planned${d ? ` (${durMin(Math.abs(d) / 60)} ${d > 0 ? "longer" : "sooner"})` : ""}. The figures here are for your route. <span class="noprint"><button data-edit="again">Edit again</button> <button data-edit="back">Back to the planned route</button></span></p>${state.mc ? "" : '<p class="edited warn"><b>Monte Carlo not run for your edited route.</b> Until it is, how sure the arrival is, and whether another route does better, aren\'t known for this line. <span class="noprint"><button data-edit="mc">Run Monte Carlo</button></span></p>'}`;
}
// The settings changed: pick again (no new routing)
function repick() { const S = state.result?.straight; if (!S || state.busy || state.viewing && !state.viewing.live) return; const L = legSet(), k = pickLegs(S.plans, L.gainMin, L.most || Infinity); S.best = k; if (k !== S.pick) useLegs(k); else renderLegs(state.result); }
// Do the extra legs still pay when the forecast is wrong? Every plan sailed through the same simulated days.
const LEG_DAYS = 100;
async function legsTest() {
  const R0 = state.result, S = R0?.straight; if (state.busy || !S || expired()) return;
  progressGen = state.gen; state.action = "the legs test"; const turn = busy(true);
  try {
    const before = JSON.stringify(state.cfg?.sources), h = (R0.t1 - R0.t0) / 3600e3, { tA } = dataWindow(R0.t0);
    if (!(await prepare(tA, R0.t0 + (1.5 * h + 3) * 3600e3, { refs: $("refs").checked, runs: $("mcMethod").value === "refs" ? 0 : +$("mcRuns").value, tMid: (R0.t0 + R0.t1) / 2 }))) return;
    if (!samePlanData(before)) { status("Newer forecasts are loaded: press Plan route again, then test the legs."); return; }
    const { world } = dayMaker(R0), W = (await state.pool.runAll(Array.from({ length: LEG_DAYS }, (_, i) => ({ ...task(R0.t0, world(20001 + i), false), sim: { lines: S.plans.map((p) => p.line) } })), (i, r, n) => { if (n % 10 === 0) progress(`Straight legs: simulated day ${n}/${LEG_DAYS}…`); })).filter((r) => r.ok).map((r) => r.runs);
    const both = W.filter((w) => w.every((q) => q.ok)), e = legSet().engine, mean = (a) => a.reduce((x, v) => x + v, 0) / a.length;      // (days on which every plan got there)
    if (both.length < 20) { status("Straight legs: too few of the simulated days could be sailed to compare."); return; }
    S.test = { n: both.length, of: W.length, plans: S.plans.map((p, k) => { const t = both.map((w) => w[k].stats.hours), d = both.map((w) => w[k].stats.hours - w[S.pick].stats.hours), m = mean(d); return { hours: mean(t), motorH: mean(both.map((w) => w[k].stats.motorH)), cost: mean(both.map((w) => w[k].stats.hours + e * w[k].stats.motorH)), diff: m, se: Math.sqrt(mean(d.map((v) => (v - m) ** 2)) / d.length) }; }) };
    S.testBest = pickLegs(S.plans.map((p, k) => ({ n: p.n, cost: S.test.plans[k].cost })), legSet().gainMin, legSet().most || Infinity);
    renderLegs(R0); tab("legs");
    status(`Over ${both.length} simulated days, ${S.plans[S.testBest].n} legs is enough.`);
  } catch (e) { if (e instanceof Stopped || e.message === "stopped") return; console.error(e); status(wentWrong(e)); }
  finally { busy(false, turn); }
}
function legsChoice(r) {
  const S = r.straight; if (!S) return "";
  const P = S.plans, T = S.test, sel = P[S.pick], base = P[0], gain = +$("legGain").value, many = P.at(-1);
  const most = legSet().most, more = many.n - sel.n, saves = (sel.hours - many.hours) * 60, eng = (many.motorH - sel.motorH) * 60;
  let why = "";
  if (S.pick !== S.best) why = `You picked this one; the settings would pick ${P[S.best].n}.`;
  else if (most && sel.n > most) why = `No plan was found with ${most} or fewer.`;
  else if (P.length === 1) why = "More waypoints don't help on this passage.";
  else if (!more) why = "Each waypoint up to here earns its place; more don't help.";
  else why = saves >= 1 ? `Going to ${many.n} legs would save ${Math.round(saves)} min${more > 1 ? `, about ${f1(saves / more)} per extra waypoint` : ""}${eng >= 5 ? `, with ${Math.round(eng)} min more engine` : ""}.` : `Going to ${many.n} legs would save no time${eng <= -5 ? `, only ${Math.round(-eng)} min of engine` : ""}.`;
  const quick = P.filter((p) => p !== sel && !(most && p.n > most)).sort((p, q) => p.hours - q.hours)[0], less = quick ? (sel.hours - quick.hours) * 60 : 0, burn = quick ? (quick.motorH - sel.motorH) * 60 : 0;
  if (S.pick === S.best && quick && quick.n < sel.n && less >= 5 && burn >= 5) why += ` ${quick.n} ${quick.n === 1 ? "leg" : "legs"} would be ${mins(less / 60)} quicker, but with ${mins(burn / 60)} more engine, which your goal counts against it (choose Fastest to ignore that).`;
  if (T && more) { const d = (T.plans[S.pick].hours - T.plans.at(-1).hours) * 60; why += ` <b>Over ${T.n} simulated days, those extra legs ${d >= 1 ? `save ${Math.round(d)} min on average` : "save nothing on average"}.</b>`; }
  const over = P.every((p) => p.over > 0.01) ? `<p class="warn">Every plan here meets gusts over your limit or dangerous chop for a while (${mins(sel.over)} on this one)${S.curve?.over > 0.01 ? `; so does the curving track (${mins(S.curve.over)})` : ""}. Consider another departure.</p>` : "";
  return `<h4>How many legs</h4><p><b>${sel.n} ${sel.n === 1 ? "leg" : "legs"}, ${fmtDur(sel.hours)}.</b> ${why}</p>${over}
  ${P.length > 1 ? legsCurve(P, { pick: S.pick, curve: S.curve?.hours, test: T?.plans, fmt: fmtDur }) : ""}
  <table class="legpick"><tr><th>Legs</th><th>Passage</th><th>Against ${base.n}</th><th>Engine</th>${T ? `<th>Average of ${T.n} simulated days</th>` : ""}<th></th></tr>
  ${P.map((p, k) => `<tr${k === S.pick ? ' class="hl"' : ""}><td><b>${p.n}</b></td><td>${fmtDur(p.hours)}</td><td>${k ? `${p.hours <= base.hours ? "−" : "+"}${mins(Math.abs(p.hours - base.hours))}` : "–"}</td><td>${fmtDur(p.motorH)}</td>${T ? `<td>${fmtDur(T.plans[k].hours)}${k === S.testBest ? ' <span class="good">enough</span>' : ""}</td>` : ""}<td>${k === S.pick ? "to steer" : `<button class="ghost" data-legs="${k}">Use</button>`}</td></tr>`).join("")}
  ${S.curve ? `<tr><td>Curving track</td><td>${fmtDur(S.curve.hours)}</td><td></td><td>${fmtDur(S.curve.motorH)}</td>${T ? "<td></td>" : ""}<td class="hint">from the step-by-step search</td></tr>` : ""}</table>
  <p class="hint">The best plan found for each number of legs, all timed the same way. A number is left out when it's no better than fewer legs${ENGINE[state.goalOverride || $("goal").value] ? ", counting engine time as well as the clock" : ""}. An extra waypoint must save ${gain ? `${gain} min` : "something"}<span class="noprint"> (set above)</span>. ${T ? "" : `<span class="noprint"><button class="ghost" id="legsTest">Test these on ${LEG_DAYS} simulated days</button> Do the extra legs still pay when the forecast is wrong?</span>`}</p>
`;
}

// ---------------------------------------------------------------- the route on the map
// (the chart is light in the dark theme too, so its lines keep the same colors)
const MODE_COLOR = () => ({ sail: "#1d4e89", motor: "#d9822b", hold: "#c0392b", ink: "#1b2430" });
// Every waypoint always shows: with its letter where that's clear of the last one (21 px), else as a dot. A leg's number needs its leg 62 px long: it gives way first
function roomForLabels() {
  const T = state.result?.simple?.turns || []; let last = null; const px = (p) => map.latLngToContainerPoint([p.lat, p.lon]), far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  for (const q of state.tags || []) {
    let ok; if (q.b) { q.m.setOpacity(far(px(q.a), px(q.b)) >= 62 ? 1 : 0); continue; } { const p = px(q.a); ok = [last, T[0] && px(T[0]), T.length && px(T.at(-1))].every((o) => !o || far(p, o) >= 21); if (ok) last = p; }
    q.m.getElement()?.classList.toggle("tight", !ok);
  }
}
// Straight legs, curving track, drift: the switches in the map's line key (remembered)
const DRIFT = "#1c8a34";
let linesOn = { legs: true, curve: true, drift: false, warn: true, bridges: true, notices: true, pilot: false }; try { linesOn = { ...linesOn, ...JSON.parse(localStorage.getItem("sre.lines") || "{}") }; } catch { /* private window */ }
function showLines() {
  for (const b of document.querySelectorAll("[data-line]")) {
    const k = b.dataset.line, l = state.lines?.[k]; b.setAttribute("aria-pressed", linesOn[k]);
    if (l) { if (linesOn[k]) state.layers.route.addLayer(l); else state.layers.route.removeLayer(l); }
    b.onclick = () => { linesOn[k] = !linesOn[k]; try { localStorage.setItem("sre.lines", JSON.stringify(linesOn)); } catch { /* */ } showLines(); noticesKey(); if (k === "bridges") return state.bridgeView?.show(linesOn.bridges); if (k === "notices") { if (linesOn.notices && !state.result?.ok && map.getZoom() < 11) status("Zoom in on the chart to see the Coast Guard's notices."); return state.noticeView?.show(linesOn.notices); } if (k === "pilot") { if (linesOn.pilot) { loadPilot(); if (!state.result?.ok && map.getZoom() < 9) status("Zoom in on the chart to see the Coast Pilot's places."); } return state.pilotView?.show(linesOn.pilot); } if (k === "warn") { linesOn.warn ? state.layers.warn?.addTo(map) : state.layers.warn?.remove(); roomForWarnings(); } roomForLabels(); };
  }
}
// What holding a leg's average heading does: how far off the waypoint she passes, and on which side
function driftText(l, short = false) {
  const d = l.drift; if (!d) return "–";
  if (d.end === "land") return `${short ? '<b class="bad">meets land</b>' : "meets land"} after ${f1(Math.max(0, d.along) / NM)} nm`; if (d.end === "short") return short ? '<b class="bad">falls short</b>' : "doesn't get there";
  const nm = (k) => (Math.abs(k) / NM < 0.05 ? "under 0.1 nm" : `${f1(Math.abs(k) / NM)} nm`), side = COMPASS[Math.round(((l.crs + (d.off > 0 ? 90 : 270)) % 360) / 22.5) % 16];
  const miss = Math.abs(d.off) / NM < 0.05 ? "under 0.1 nm" : `${nm(d.off)} ${side}`;
  return short ? `${miss}${d.most > Math.abs(d.off) + 0.1 * NM ? ` <span class="hint">(${nm(d.most)} on the way)</span>` : ""}` : `passes the waypoint ${miss} of it${d.most > Math.abs(d.off) + 0.05 * NM ? `, up to ${nm(d.most)} off the route on the way` : ""}`;
}
// A refresh keeps the plan: the tab remembers that a route was on show, for when, and the line you'd drawn; the page then plans it again (again()).
// (a route of your own, from Build a route, is kept there already)
const AGAIN = "sre.again";
function remember(r) { if (state.viewing) return; try { if (r?.ok && !r.mine && !r.asked) sessionStorage.setItem(AGAIN, JSON.stringify({ region: REGION.region, t0: r.t0, line: r.edited ? state.myEdit : state.keptEdit || null })); else sessionStorage.removeItem(AGAIN); } catch { /* private window */ } }
async function again() {
  let q = null; try { q = JSON.parse(sessionStorage.getItem(AGAIN)); sessionStorage.removeItem(AGAIN); } catch { /* */ }
  if (!q || q.region !== REGION.region || state.busy || state.viewing || (load().mode || "plan") !== "plan" || !(q.t0 > Date.now() - 12 * 3600e3)) return false;
  $("depart").value = localInput(q.t0); if (q.line) state.myEdit = state.keptEdit = q.line;
  try { await plan(); } finally { state.keptEdit = null; } return true;
}
function showRoute(r, _o = {}) {
  remember(r);
  state.layers.spot?.clearLayers();
  state.edit?.close();
  if (state.guideOf?.r !== r) state.guideOf = { r, id: `${Math.round(r.t0 || 0)}-${Date.now()}`, boat: boatSettings(), opts: routeOpts(), cfg: state.pool.cfg || state.pool.last, wps: r.wps0 || state.frozen?.wps || waypoints() }; r.wps0 ||= state.guideOf.wps; chip(r);
  const g = state.layers.route; g.clearLayers(); state.layers.alt.clearLayers(); state.layers.boat.clearLayers();
  const pts = r.pts || [];
  if (!r.ok) return showStopped(r, pts);
  if (!pts.length) { renderSummary(r); return; }
  const C = MODE_COLOR(), mode = (p) => (p.hold ? "hold" : p.motor ? "motor" : "sail");
  let seg = [pts[0]];
  const flush = (m) => { if (seg.length > 1) L.polyline(seg.map((p) => [p.lat, p.lon]), { color: C[m], weight: 4, opacity: 0.9 }).addTo(g); };
  for (let i = 1; i < pts.length; i++) {
    const m = mode(pts[i]);
    if (m !== mode(seg.at(-1)) && seg.length > 1) { flush(mode(seg.at(-1))); seg = [pts[i - 1]]; }
    seg.push(pts[i]);
  }
  flush(mode(seg.at(-1)));
  for (const p of pts.filter((p) => p.hold)) L.circleMarker([p.lat, p.lon], { radius: 5, color: C.hold, fillOpacity: 0.6 }).bindTooltip(`Waiting ${fmtT(p.t)}`).addTo(g);
  // the lines that can be switched off, each in its own group
  const X = state.lines = { legs: L.layerGroup(), curve: L.layerGroup(), drift: L.layerGroup() };
  if (r.curve?.track) L.polyline(r.curve.track, { color: C.ink, weight: 1.5, opacity: 0.55, dashArray: "1 5" }).bindTooltip(`The curving track from the search: ${fmtDur(r.straight?.curve?.hours ?? r.curve.hours)}`).addTo(X.curve);
  if (r.simple?.pts?.length) {
    for (const l of r.simple.legs) if (l.zone) L.polygon(l.zone.ring, { stroke: false, fillColor: C.ink, fillOpacity: 0.1, interactive: false }).addTo(X.legs);        // (the water a beat needs)
    for (const l of r.simple.legs) if (l.kind !== "hold") L.polyline([[l.a.lat, l.a.lon], [l.b.lat, l.b.lon]], { color: C.ink, weight: 2, dashArray: l.kind === "beat" ? "2 5" : "7 5", opacity: 0.85 }).bindTooltip(() => l.kind === "beat" ? `${l.down ? "Downwind" : "Beat"}, ${beatText(l)}` : `CTS ~${magOf(l.steer)}`).addTo(X.legs);
    const NAMES = turnNames(r); state.tags = []; const tag = (m, a, b) => { state.tags.push({ m, a, b }); m.addTo(X.legs); };
    r.simple.turns.forEach((q, i) => { if (i && i < r.simple.turns.length - 1) tag(L.marker([q.lat, q.lon], { zIndexOffset: 500, icon: L.divIcon({ className: "wp-at", html: `<span class="wp-mark">${letter(i - 1)}</span>`, iconSize: null }) }).bindTooltip(`Waypoint ${letter(i - 1)}: ${esc(NAMES[i])} · ${fmtT(q.t)}`), q); });
    r.simple.legs.forEach((l, i) => { if (l.kind !== "hold") tag(L.marker([(l.a.lat + l.b.lat) / 2, (l.a.lon + l.b.lon) / 2], { icon: L.divIcon({ className: "", html: `<span class="leg-label">${i + 1}</span>`, iconSize: null }) }).bindTooltip(`Leg ${i + 1}`), l.a, l.b); });
  }
  for (const l of legsOf(r)) if (l.drift) {
    const T = l.drift.track, e = T.at(-1), tip = () => `Leg ${l.i} on CTS ${magOf(l.steer)}, never corrected: ${driftText(l)}`;
    L.polyline(T, { color: "#fff", weight: 5, opacity: 0.8, interactive: false }).addTo(X.drift); L.polyline(T, { color: DRIFT, weight: 2.6 }).bindTooltip(tip).addTo(X.drift);
    if (l.drift.end !== "land") L.polyline([e, [l.b.lat, l.b.lon]], { color: DRIFT, weight: 1.4, dashArray: "2 4", interactive: false }).addTo(X.drift);
    L.circleMarker(e, { radius: 4, color: DRIFT, weight: 2, fillColor: "#fff", fillOpacity: 1 }).bindTooltip(tip).addTo(X.drift);
  }
  showLines(); map.off("zoomend", roomForLabels).on("zoomend", roomForLabels); map.off("zoomend moveend", roomForWarnings).on("zoomend moveend", roomForWarnings);
  fitMap(L.latLngBounds(pts.map((p) => [p.lat, p.lon])).pad(0.08));
  roomForLabels();
  renderGates(r);
  $("mapKey").classList.remove("bare");
  for (const id of ["gpx", "kml", "csv", "voyage", "print", "handover"]) $(id).disabled = !r.ok || (id === "handover" && !!r.noWind);
  setupSlider(r); drawRival(r);
  renderSummary(r); renderLegs(r); renderHourly(r);
}
// ---------------------------------------------------------------- wind and current overlay
// The field at the timeline's time (or the departure, before a route), for the map's view, sampled by a routing worker (it has the
// data loaded). One request at a time: while the slider moves the map follows it, and the last position is always drawn.
let fieldBusy = false, fieldAgain = false, fieldTimer = null;
function requestField() { fieldTimer ??= setTimeout(() => { fieldTimer = null; drawField(); }, 60); }
async function drawField() {
  if (fieldBusy) { fieldAgain = true; return; }
  const on = map.hasLayer(state.windLayer) || map.hasLayer(state.curLayer), flow = map.hasLayer(state.flowLayer);
  if (!(on || flow) || !state.pool.cfg || state.viewing && !state.viewing.live) return;                      // (they're on from the start: they wait for the first plan's data)
  fieldBusy = true;
  const b = map.getBounds(), sz = map.getSize(), t = state.fieldT ?? departMs();
  // (over: as much again of the view on each side, so the flow is already there when the map is dragged)
  const grid = (cell, least, over = 0) => { const q = b.pad(over), k = 1 + 2 * over; return { t, nx: Math.max(least, Math.round((sz.x * k) / cell)), ny: Math.max(least, Math.round((sz.y * k) / cell)), lat0: q.getSouth(), lat1: q.getNorth(), lon0: q.getWest(), lon1: q.getEast() }; };
  try {
    const [d, f] = await Promise.all([on ? state.pool.run({ field: grid(60, 4) }) : null, flow ? state.pool.run({ field: { curOnly: true, ...grid(9, 8, 0.25) } }) : null]);
    if (f) { state.flowLayer.setData(f); state.flowT = t; }          // (wind and current together, so the map is never two times at once)
    if (d) { state.windLayer.setData(d); state.curLayer.setData(d); state.fieldD = d; }
    fieldKey();
  } catch (e) { if (e.message !== "stopped") console.warn("field", e); }
  fieldBusy = false;
  if (fieldAgain) { fieldAgain = false; drawField(); }
}
// Which forecast the plan and the map use at this hour, in the model's own colour: always there once a route is planned, else with the wind or current shown
function srcTag(src = state.srcNow || state.fieldD?.src) {
  const on = !!state.result?.ok, w = on || map.hasLayer(state.windLayer), c = on || map.hasLayer(state.curLayer) || map.hasLayer(state.flowLayer), C = state.cfg, cyc = C && (C.sscofsCycle || C.romsCycle), e = $("srcTag"), t = state.fieldT;
  const wind = w && src ? `<span><i class="dot" style="background:${modelCol(src)}"></i>Wind: <b>${esc(src)}</b>${isExt(src) ? " extended" : ""}</span>` : "", cur = c && C && C.currents !== "none" ? `<span>Current: <b>${esc(curName(C.currents))}</b>${cyc && C.currents !== "noaa" ? ` ${cycLabel(cyc)}` : ""}</span>` : "";
  const ships = state.ships?.says, h = `${wind}${cur}${ships ? `<span class="shipsay">${esc(ships)}</span>` : ""}`; e.hidden = !h; if (e.innerHTML !== h) e.innerHTML = h; e.title = t ? `The forecast runs shown at ${fmtT(t)}` : "";
}
function fieldKey() {
  srcTag();
  const w = map.hasLayer(state.windLayer), c = map.hasLayer(state.curLayer), f = map.hasLayer(state.flowLayer) && state.flowT != null, d = state.fieldD, t = f ? state.flowT : d?.t;
  $("fieldKey").hidden = !(w || c || f) || t == null;
  if ($("fieldKey").hidden) return;
  const cur = [[0.3, "under ½"], [0.7, "½–1"], [1.5, "1–2"], [2.5, "2–3"], [4, "3+"]].map(([k, l]) => `<span class="ckey"><i style="background:${curColour(k)}"></i>${l}</span>`).join("");
  $("fieldKey").innerHTML = `<div class="keyrow when"><b>Map at ${fmtT(t)}</b><span class="hint">follows the time slider</span></div>${w ? `<div class="keyrow"><b>Wind</b>${[5, 10, 15, 20, 25, 35].map((k) => `<span class="ckey">${barbIcon(k)}${k}</span>`).join("")} kt<span class="hint">blows from the feathered end · ${esc(d?.src || "")}</span></div>` : ""}
    ${c || f ? `<div class="keyrow"><b>Current</b>${cur} kn<span class="hint">${f ? "streaks move with it" : "arrows point with it"} · ${esc(state.cfg ? curName(state.cfg.currents) : "")}</span></div>` : ""}`;
}

// The sea at a point: the local wind's chop, and (where there's a swell model) the main swell and the whole sea.
const swellText = (p) => (p.sh > 0.05 ? `${f1(p.sh * 3.281)} ft ${COMPASS[Math.round(p.sd / 22.5) % 16]} ${f0(p.sp)} s` : "–");
// ---------------------------------------------------------------- timeline and readout
function at(pts, t) {
  let k = pts.findIndex((p) => p.t >= t); if (k < 0) return pts.at(-1); if (k === 0) return pts[0];
  const a = pts[k - 1], b = pts[k], f = (t - a.t) / Math.max(1, b.t - a.t);
  return { ...b, lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f, t };
}
// No route: nothing on the page may pass for one. How far the search got is a gray line that says so, with no course, times or tables
function showStopped(r, pts) {
  state.lines = null; state.reGo = null; state.srcNow = null; state.tags = []; $("mapKey").classList.add("bare"); $("slider").oninput = null; $("slider").value = 0; $("slider").disabled = true; $("chart").hidden = true; $("legchoice").innerHTML = "";
  $("dialsBar").hidden = true; $("readout").classList.remove("dials"); $("readout").style.minHeight = ""; $("readout").innerHTML = '<b class="bad">No route.</b> There\'s nothing to steer by: Results says why.';
  for (const id of ["gpx", "kml", "csv", "voyage", "print", "handover"]) $(id).disabled = true;
  for (const id of ["tab-legs", "tab-hourly"]) $(id).innerHTML = '<p class="hint">No route, so there are no legs.</p>';
  renderGates(r); state.fieldT = r.t0; planned();
  if (pts.length) {
    const g = state.layers.route, P = pts.map((p) => [p.lat, p.lon]), e = P.at(-1);
    L.polyline(P, { color: "#6b7280", weight: 3, opacity: 0.85, dashArray: "3 7" }).bindTooltip("How far the search got: not a route").addTo(g);
    L.circleMarker(e, { radius: 6, color: "#fff", weight: 2, fillColor: "#b83227", fillOpacity: 1 }).bindTooltip("The search stopped here: not a route", { permanent: true, direction: "auto", className: "stopped" }).addTo(g);
    fitMap(L.latLngBounds([...P, ...placesOf(r).map((w) => [w.lat, w.lon])]).pad(0.08));
  }
  requestField(); renderSummary(r);
}
// A warning that has a place: tapping its words shows it on the chart, ringed and named, with the slider at its hour if it has one
// (to: where what's said ends, a time or a place, when it's about a stretch of the route)
const goTo = (p, html, say, t = null, to = null) => `<a href="#map" class="goto" data-at="${p.lat},${p.lon}" data-say="${esc(say)}"${t == null ? "" : ` data-t="${t}"`}${to == null ? "" : ` data-to="${typeof to === "number" ? to : `${to.lat},${to.lon}`}"`}>${html}</a>`;
// The part of the route a warning is about: { t0, t1, pts, at, off: km from the line }; a spot has t1 = t0 and no pts
function partOf(a) {
  const r = state.result, d = a.dataset, P = r?.ok && r.pts; if (!(P?.length > 1)) return null;
  const near = (lat, lon) => { const k = Math.cos(lat * Math.PI / 180); let b = null; for (let i = 1; i < P.length; i++) { const p = P[i - 1], q = P[i], ex = (q.lon - p.lon) * k, ey = q.lat - p.lat, u = Math.max(0, Math.min(1, ((lon - p.lon) * k * ex + (lat - p.lat) * ey) / (ex * ex + ey * ey || 1e-15))), km = 111.2 * Math.hypot((lon - p.lon) * k - u * ex, lat - p.lat - u * ey); if (!b || km < b.km - 1e-6) b = { km, t: p.t + (q.t - p.t) * u, lat: p.lat + ey * u, lon: p.lon + (q.lon - p.lon) * u }; } return b; };
  const when = (t) => { const i = Math.max(1, P.findIndex((p) => p.t >= t)), p = P[i - 1], q = P[i], u = Math.max(0, Math.min(1, (t - p.t) / Math.max(1, q.t - p.t))); return [p.lat + (q.lat - p.lat) * u, p.lon + (q.lon - p.lon) * u]; };
  if (d.leg) { const l = r.simple?.legs?.[+d.leg - 1]; return l ? { t0: l.a.t, t1: l.b.t, at: [(l.a.lat + l.b.lat) / 2, (l.a.lon + l.b.lon) / 2], off: 0, pts: [[l.a.lat, l.a.lon], [l.b.lat, l.b.lon]] } : null; }
  const at = d.at?.split(",").map(Number); if (!at?.every(Number.isFinite)) return null; const n = near(...at), t0 = d.t ? Math.max(P[0].t, Math.min(P.at(-1).t, +d.t)) : n.t;
  let t1 = !d.to ? t0 : d.to.includes(",") ? near(...d.to.split(",").map(Number)).t : Math.min(P.at(-1).t, +d.to); if (!(t1 - t0 > 60e3)) t1 = t0;
  return { t0, t1, at, off: n.km, foot: [n.lat, n.lon], pts: t1 > t0 ? [when(t0), ...P.filter((p) => p.t > t0 && p.t < t1).map((p) => [p.lat, p.lon]), when(t1)] : null };
}
// "leg 3" or "legs 2–3", numbered as on the chart; nothing at the very start and end, where the words say it
function legsIn(q) {
  const r = state.result, L_ = r?.simple?.legs; if (!q || !(L_?.length > 1) || (q.t1 === q.t0 && (q.t0 < r.pts[0].t + 2 * 60e3 || q.t0 > r.pts.at(-1).t - 2 * 60e3))) return "";
  const i = L_.findIndex((l) => l.b.t > q.t0 + 1000), j = L_.findIndex((l) => l.b.t >= q.t1 - 1000), a = (i < 0 ? L_.length - 1 : i) + 1, b = Math.max(a, (j < 0 ? L_.length - 1 : j) + 1); return a === b ? `leg ${a}` : `legs ${a}–${b}`;
}
const partSays = (q) => { const l = legsIn(q), tm = (t) => fmtT(t, { weekday: undefined }); return q ? `${l ? `${l[0].toUpperCase()}${l.slice(1)}, ` : ""}${tm(q.t0)}${q.t1 > q.t0 ? `–${tm(q.t1)}` : ""}` : ""; };
// Its stretch in red along the route, or a ring at its spot with a dashed line to the route when it lies off it
function lightUp(as, g = (state.layers.lit ||= L.layerGroup())) {
  g.clearLayers(); if (!map) return; g.addTo(map); const red = { color: "#b3261e", interactive: false };
  for (const a of as) { const q = partOf(a); if (!q) continue; if (q.pts) { L.polyline(q.pts, { ...red, weight: 12, opacity: 0.5 }).addTo(g); continue; } L.circleMarker(q.at, { ...red, radius: 20, weight: 4, fill: false }).addTo(g); if (q.off > 0.15) L.polyline([q.at, q.foot], { ...red, weight: 2.5, dashArray: "3 6" }).addTo(g); }
}
const goLeg = (t) => esc(t).replace(/^Leg (\d+)/, '<a href="#map" class="goto" data-leg="$1">$&</a>');
// The Summary's warnings that have a place, all marked on the chart: a numbered triangle each, the same number in the words. Tap a mark for its
// words, the words for the place. Labels that would lie over one another give way: the first keeps its words, the others their number.
const WARNED = ".alarm a.goto, .hardest:not(.easy) a.goto, .cav a.goto, li:has(.warn, .bad) a.goto";
// A warning with many places: each on a line of its own, all of them, and all on the map
const placeList = (Q) => (Q.length > 8 ? `<details class="places" open><summary>All ${Q.length} places</summary><ul>${Q.map((q) => `<li>${q}</li>`).join("")}</ul></details>` : `<ul class="places">${Q.map((q) => `<li>${q}</li>`).join("")}</ul>`);
// The separate stretches of the passage where something is so (breaks under 20 min don't part them)
function stretches(P, f) {
  const out = []; for (let i = 0; i < P.length; i++) if (f(P[i])) { const q = out.at(-1); if (q && P[i].t - q.t1 < 20 * 60e3) q.t1 = P[i].t; else out.push({ p: P[i], t0: P[i].t, t1: P[i].t }); }
  return out;
}
const warnWord = (say) => (/^Under /.test(say) ? "Shallow" : /^Gusts/.test(say) ? "Gusts" : /^Dangerous wind/.test(say) ? "Wind against current" : /^Worst/.test(say) ? "Worst about here" : say.length > 26 ? `${say.slice(0, 25).trim()}…` : say[0].toUpperCase() + say.slice(1));
function markWarnings(el) {
  if (!map) return; const g = (state.layers.warn ||= L.layerGroup()); g.clearLayers(); if (document.body.classList.contains("mode-manual") || !linesOn.warn) g.remove(); else g.addTo(map);
  const seen = [], line = lineOf(state.result); if (el) for (const a of el.querySelectorAll(WARNED)) {
    const n = +a.dataset.leg, at = n ? line?.[n] && [(line[n - 1].lat + line[n].lat) / 2, (line[n - 1].lon + line[n].lon) / 2] : a.dataset.at?.split(",").map(Number); if (!at?.every(Number.isFinite)) continue; if (n) a.dataset.say ||= `Leg ${n}`;
    const word = warnWord(a.dataset.say || "Warning"); let w = seen.find((q) => q.word === word && Math.hypot(q.at[0] - at[0], (q.at[1] - at[1]) * 0.67) < 0.0008);
    if (!w) { w = { at, word, n: seen.length + 1, a }; seen.push(w); const bad = a.closest(".alarm, .bad") || a.closest("li")?.querySelector(".bad");
      w.m = L.marker(at, { zIndexOffset: 800, alt: `Warning ${w.n}: ${word}`, icon: L.divIcon({ className: "wn-at", iconSize: [28, 26], iconAnchor: [14, 14], html: `<svg viewBox="0 0 28 26" class="${bad ? "wn-bad" : ""}" aria-hidden="true"><path d="M14 2 26 24H2Z"/><text x="14" y="21">${w.n}</text></svg><span class="wn-more" hidden></span><span class="wn-word">${esc(word)}</span>` }) })
        .on("click", () => (w.more?.length ? openWarnings(w) : tellWarning(w))).on("keypress", (e) => { if (e.originalEvent.key === "Enter") w.more?.length ? openWarnings(w) : tellWarning(w, true); }).addTo(g); w.card = { n: { id: `w${w.n}`, name: `Warning ${w.n}: ${word}`, where: "", w }, at, m: w.m }; state.warnView?.hover(w.m, () => w.card); w.m.getElement()?.setAttribute("aria-label", `Warning ${w.n}: ${a.dataset.say || word}`); }
    a.insertAdjacentHTML("beforebegin", `<span class="wn-n" aria-hidden="true">${w.n}</span>`); const leg = !n && !/\bleg \d/i.test(a.textContent) && legsIn(partOf(a)); if (leg) a.insertAdjacentHTML("afterend", ` <span class="hint wn-leg">(${leg})</span>`);
  }
  state.warned = seen.length; state.warnings = seen; roomForWarnings();
}
// Marks that would hide one another at this zoom are drawn as one, with how many more are under it; a tap on it zooms in until they part
function openWarnings(w) {
  const z = map.getZoom(), B = L.latLngBounds([w, ...w.more].map((q) => q.at)); map.fitBounds(B, { padding: [70, 70], maxZoom: 17, animate: false }); if (map.getZoom() <= z) tellWarning(w);
}
// On the full map its words come up there; otherwise the results are in sight, and it's shown among them
const tellWarning = (w, focus = false) => (document.body.classList.contains("fullmap") ? state.warnView.open(w.card, focus) : toWarning(w.a));
function warningWords(w) {
  const box = w.a.closest("li, p") || w.a, id = (box.querySelector("[data-notice]") || box.parentElement?.closest("li")?.querySelector("[data-notice]"))?.dataset.notice, s = id && state.noticeView.S.find((q) => q.n.id === id); if (s) return state.noticeView.body(s.n, s.q);
  const c = box.cloneNode(true); for (const e of c.querySelectorAll(".wn-n, .wn-leg, button, .nt-less, ul, details")) e.remove(); const t = c.textContent.replace(/\s+/g, " ").trim(); const say = w.a.dataset.say || w.word; return `${t && !t.toLowerCase().includes(say.toLowerCase()) ? `<p><b>${esc(say)}</b></p>` : ""}<p>${esc(t || say)}</p>`;
}
function roomForWarnings() {
  const heads = []; if (map) for (const w of state.warnings || []) {
    const e = w.m?.getElement(); if (!e) continue; const p = map.latLngToContainerPoint(w.at), h = heads.find((q) => Math.abs(q.p.x - p.x) < 18 && Math.abs(q.p.y - p.y) < 18); w.more = [];
    e.style.display = h ? "none" : ""; if (h) h.w.more.push(w); else heads.push({ w, p });
  }
  for (const { w } of heads) { const m = w.m.getElement().querySelector(".wn-more"); m.hidden = !w.more.length; m.textContent = `+${w.more.length}`; w.m.getElement().querySelector(".wn-word").textContent = [...new Set([w, ...w.more].map((q) => q.word))].join(" + "); }
  const edge = map?.getContainer().getBoundingClientRect().right, btns = [...document.querySelectorAll(".mapwrap .leaflet-right .leaflet-control, .mapwrap > button")].map((b) => b.getBoundingClientRect()).filter((b) => b.width), boxes = []; for (const e of document.querySelectorAll(".wn-at .wn-word")) { e.hidden = false; e.classList.remove("left"); { const q = e.getBoundingClientRect(); if (q.right > edge - 4 || btns.some((b) => q.left < b.right && b.left < q.right && q.top < b.bottom && b.top < q.bottom)) e.classList.add("left"); } const r = e.getBoundingClientRect(); if (r.width && boxes.some((b) => r.left < b.right + 4 && b.left < r.right + 4 && r.top < b.bottom && b.top < r.bottom)) e.hidden = true; else boxes.push(r); }
}
function toWarning(a) {
  tab(a.closest("[data-part]")?.dataset.part || "summary"); view("results"); const box = a.closest("li, p") || a; box.closest("details")?.setAttribute("open", ""); box.scrollIntoView({ block: "center" }); box.classList.remove("wn-look"); void box.offsetWidth; box.classList.add("wn-look");
}
function showSpot(a) {
  const r = state.result, d = a.dataset; if (!r?.ok || !map) return;
  view("map"); const g = (state.layers.spot ||= L.layerGroup().addTo(map)); g.clearLayers();
  const name = (m, say) => m.bindTooltip(esc(say), { permanent: true, direction: "top", className: "spot", offset: [0, -12] }).addTo(g), part = partOf(a);
  if (part?.pts && !d.leg) {                                          // (a stretch: all of it in view, named by leg and times)
    lightUp([]); lightUp([a], g); map.fitBounds(L.latLngBounds(part.pts), { padding: [50, 60], maxZoom: 14, animate: false }); if (d.t) { const s = $("slider"), t0 = r.pts[0].t; s.value = Math.round((1000 * (+d.t - t0)) / (r.pts.at(-1).t - t0)); s.oninput(); map.fitBounds(L.latLngBounds(part.pts), { padding: [50, 60], maxZoom: 14, animate: false }); }
    return void name(L.circleMarker(part.pts[part.pts.length >> 1], { radius: 1, opacity: 0, interactive: false }), `${d.say.replace(/ from here$/, "")} · ${partSays(part)}`);
  }
  if (d.leg) {
    const P = lineOf(r), n = +d.leg; if (!P?.[n]) return; const Q = [P[n - 1], P[n]].map((p) => [p.lat, p.lon]);
    L.polyline(Q, { color: "#b3261e", weight: 10, opacity: 0.45, interactive: false }).addTo(g); map.fitBounds(L.latLngBounds(Q), { padding: [50, 60], maxZoom: 15, animate: false });
    return void name(L.circleMarker([(Q[0][0] + Q[1][0]) / 2, (Q[0][1] + Q[1][1]) / 2], { radius: 1, opacity: 0, interactive: false }), `Leg ${n}`);
  }
  const at = d.at.split(",").map(Number); if (d.t) { const s = $("slider"), t0 = r.pts[0].t; s.value = Math.round((1000 * (+d.t - t0)) / (r.pts.at(-1).t - t0)); s.oninput(); }
  map.setView(at, Math.max(map.getZoom(), d.t ? 12 : 15), { animate: false });
  name(L.circleMarker(at, { radius: 20, color: "#b3261e", weight: 4, fill: false, interactive: false }), d.say); if (part?.off > 0.15) L.polyline([part.at, part.foot], { color: "#b3261e", weight: 2.5, dashArray: "3 6", interactive: false }).addTo(g);
}
// While the slider moves, the boat stays on the map: if she's off it, or close to its edge, she's put in the middle, at the zoom you chose
function keepInView(p) {
  const z = map.getSize(), q = map.latLngToContainerPoint([p.lat, p.lon]), m = Math.min(48, z.x / 6, z.y / 6); if (!(z.x > 0 && z.y > 0)) return;
  const F = clearMap(m); if (q.x < F.x0 || q.y < F.y0 || q.x > F.x1 || q.y > F.y1) map.panBy([q.x - (F.x0 + F.x1) / 2, q.y - (F.y0 + F.y1) / 2], { animate: false });
}
// The part of the map nothing lies over, less a margin (44: the buttons along the top). On the full map the slider and the instruments are kept clear of too.
function clearMap(m = 0) {
  const z = map.getSize(), F = { x0: m, y0: m + 44, x1: z.x - m, y1: z.y - m }; if (!document.body.classList.contains("fullmap")) return F;
  const M = $("map").getBoundingClientRect(), top = document.querySelector(".fields").getBoundingClientRect(), tag = $("srcTag").getBoundingClientRect(), S = document.querySelector(".fmbar").getBoundingClientRect(); F.y0 = Math.max(F.y0, top.bottom - M.top + m, tag.height ? tag.bottom - M.top + m : 0); if (S.height) F.y1 = S.top - M.top - m;
  const r = $("readout").getBoundingClientRect(); if (!r.width || !document.body.classList.contains("fm-dials")) return F;
  const c = document.body.dataset.corner, beside = c[1] === "r" ? { ...F, x1: r.left - M.left - m } : { ...F, x0: r.right - M.left + m }, over = c[0] === "b" ? { ...F, y1: r.top - M.top - m } : { ...F, y0: r.bottom - M.top + m };
  const area = (q) => Math.max(0, q.x1 - q.x0) * Math.max(0, q.y1 - q.y0); return area(beside) >= area(over) ? beside : over;
}
const routeBox = () => (state.result?.ok && state.result.pts?.length ? L.latLngBounds(state.result.pts.map((q) => [q.lat, q.lon])) : null);
// The instruments, the scale and the cards lie above the slider's bar: how high that is depends on its buttons, which wrap on a phone, and on the strip chart
function barTop() {
  const b = document.querySelector(".fmbar").getBoundingClientRect(), d = document.querySelector(".drawer").getBoundingClientRect(), on = document.body.classList.contains("fullmap") && b.height > 0;
  on ? document.body.style.setProperty("--fmb", `${Math.ceil(d.bottom - b.top)}px`) : document.body.style.removeProperty("--fmb");
}
// A change to what lies over the map: a route seen whole stays whole and clear of it; zoomed in, only the boat does
function keepClear(f) {
  const change = () => { f(); barTop(); };
  const b = routeBox(), whole = b && map.getBounds().contains(b), c = map.getCenter(), z = map.getZoom(); change(); map.invalidateSize({ animate: false }); map.setView(c, z, { animate: false }); state.reGo?.(); if (!b) return;
  if (whole) fitClear(b); else keepInView(at(state.result.pts, state.fieldT ?? state.result.pts[0].t));
}
function fitClear(b) { const F = clearMap(12), z = map.getSize(); map.fitBounds(b, { animate: false, paddingTopLeft: [F.x0, F.y0], paddingBottomRight: [z.x - F.x1, z.y - F.y1] }); }
function setupSlider(r) {
  const s = $("slider"), pts = r.pts;
  s.disabled = false; s.value = 0; $("chart").hidden = false; $("dialsBar").hidden = false;
  const t0 = pts[0].t, t1 = pts.at(-1).t;
  const go = () => {
    const t = t0 + ((t1 - t0) * s.value) / 1000, p = t === t0 ? { ...at(pts, t + 1000), t } : at(pts, t);
    readout(p);
    state.fieldT = t; requestField(); state.srcNow = p.src; srcTag(); $("fmTime").innerHTML = `<b>${fmtT(t)}</b> ${fmtD(t)}${shifts() ? "" : ` ${zn(t)}`}`;
    state.layers.boat.clearLayers();
    L.circleMarker([p.lat, p.lon], { radius: 15, color: "#c8553d", weight: 3, fill: false, interactive: false }).addTo(state.layers.boat);      // (a ring, so she still shows with a waypoint on top of her)
    L.circleMarker([p.lat, p.lon], { radius: 8, color: "#fff", weight: 3, fillColor: "#c8553d", fillOpacity: 1 }).addTo(state.layers.boat);
    drawChart(r, t); if (document.body.dataset.tab === "details") drawSearch();
  };
  s.oninput = () => { go(); keepInView(at(pts, t0 + ((t1 - t0) * s.value) / 1000)); const e = $("readout"); if (e.offsetHeight > (parseFloat(e.style.minHeight) || 0)) e.style.minHeight = `${e.offsetHeight}px`; };      // (it may grow once, never shrink back)
  go(); state.reGo = () => state.result === r && fitReadout(pts) && go(); fitReadout(pts) && go();
  if (!state.seen && window.ResizeObserver) { let w = 0; state.seen = new ResizeObserver(() => { const n = $("readout").clientWidth; if (n !== w) { w = n; if (n) state.reGo?.(); } });      // (hidden is a width of 0: a plan made meanwhile is measured when it's shown, though the width is the same as before)
    state.seen.observe($("readout")); }
}
// The words under the slider get, once, the room their tallest hour needs, so nothing below or above moves as it's slid
function fitReadout(pts) {
  const el = $("readout"); el.style.minHeight = ""; for (const v of ["--ph", "--pt"]) el.style.removeProperty(v); if (!el.clientWidth) return false; let h = 0, ph = 0, pt = 0; const n = Math.max(1, Math.floor(pts.length / 200));
  for (let i = 0; i < pts.length; i += n) { readout(pts[i]); h = Math.max(h, el.offsetHeight); ph = Math.max(ph, el.querySelector(".ph")?.offsetHeight || 0); for (const e of el.querySelectorAll(".pt")) pt = Math.max(pt, e.offsetHeight); }
  // (the panel's own rows too: a top line that wraps at one hour mustn't push the dials down)
  if (ph) { el.style.setProperty("--ph", `${ph}px`); el.style.setProperty("--pt", `${pt}px`); readout(pts[0]); h = Math.max(h, el.offsetHeight); }
  el.style.minHeight = `${h}px`; return true;
}
// For the compass: "312M", or "327T" for those who want true (north.js)
const magOf = (d) => north.text(d, MAGVAR, "°");
// How the boat moves at a point, for the tables: what to steer, and speeds. On a beat, both tacks (the longer first). VMG to the mark is
// along the leg over the ground; VMG to the wind is through the water, straight upwind (+) or down (−), under sail.
function motion(r, p, legs) {
  if (p.hold || p.h == null) return null;
  const T = p.tk || [{ h: p.h, cog: p.cog, sog: p.sog, stw: p.bsp, lee: p.lee, twa: p.twa }], l = legs.find((q) => p.t <= q.b.t + 1000) || legs.at(-1);
  const each = (f) => T.map(f).join(" / "), I = T.map((q) => { const b = { h: q.h, stw: q.stw, lee: Math.abs(q.lee || 0) * ((q.twa ?? p.twa ?? 0) < 0 ? -1 : 1) }; return { ...instruments(b, p.u, p.v, p.cu, p.cv), awg: gustAboard(b, p.u, p.v, p.cu, p.cv, p.g) }; }), both = (f) => [...new Set(I.map(f))].join(" / "), S = (a) => (Math.abs(a) > 179 || Math.abs(a) < 1 ? "" : a > 0 ? "S" : "P");
  return { T, I, tack: p.motor ? null : [...new Set(I.map((q) => (q.twa >= 0 ? "stbd" : "port")))].join(" / "), tws: both((q) => f0(q.tws)), twa: both((q) => `${f0(Math.abs(q.twa))}°${S(q.twa)}`), aws: both((q) => f0(q.aws)), awg: I.every((q) => q.awg != null) ? both((q) => f0(q.awg)) : null, awa: both((q) => `${f0(Math.abs(q.awa))}°${S(q.awa)}`), steer: each((q) => magOf(q.h)), cog: each((q) => magOf(q.cog)), sog: each((q) => f1(q.sog)), stw: each((q) => f1(q.stw)), lee: p.motor ? "–" : each((q) => `${f0(Math.abs(q.lee || 0))}°`),
    vmg: p.vmg ?? (p.cog == null || !l ? null : p.sog * Math.cos((p.cog - l.crs) * Math.PI / 180)), wind: p.motor || p.twa == null ? null : p.bsp * Math.cos(p.twa * Math.PI / 180) };
}
const windVmg = (v) => (v == null ? "–" : `${f1(Math.abs(v))} ${v >= 0 ? "up" : "down"}`);
// Under the slider: the instruments, or every figure in words (remembered)
let dialsOn = true; try { dialsOn = localStorage.getItem("sre.dials") !== "0"; } catch { /* private window */ }
function dialsAs(on, keep) {
  dialsOn = on; for (const b of document.querySelectorAll("[data-dials]")) b.setAttribute("aria-pressed", (b.dataset.dials === "1") === on);
  $("dialKey").hidden = !on;
  if (keep) { try { localStorage.setItem("sre.dials", on ? "1" : "0"); } catch { /* */ } state.reGo?.(); }
}
dialsAs(dialsOn); for (const b of document.querySelectorAll("[data-dials]")) b.onclick = () => dialsAs(b.dataset.dials === "1", true);
$("editBtn").onclick = editRoute; $("dialKey").onclick = () => state.dialAt && dialog("What the dial shows", dialKey(state.dialAt, MAGVAR), "Close"); $("readout").addEventListener("click", (e) => { if (e.target.closest(".pd")) $("dialKey").click(); });
function readout(p) {
  const tws = Math.hypot(p.u, p.v) * KT, cur = curKt(p), m = motion(state.result, p, legsOf(state.result));
  const none = !!state.result?.noWind, mode = p.hold ? '<b class="bad">waiting</b>' : none ? "<b>steady speed</b>" : p.motor ? `<b class="warn">${p.motorSail ? "motor-sailing" : "motoring"}${p.narrow ? " (narrows)" : ""}</b>` : `<b>sailing</b>${m?.tack ? ` ${m.tack} tack${m.tack.includes("/") ? "s" : ""}` : ""}${p.kite ? ` · <b>${esc(p.kite.replace(/^.*?_/, "").replace(/_/g, " "))}</b> up` : ""}`;
  const wx = [p.vis != null ? `vis ${p.vis < 10 ? f1(p.vis * 0.54) + " nm" : "10+ nm"}` : null, p.prate > 0.1 ? `rain ${f1(p.prate)} mm/h` : null, p.mslp ? `${f0(p.mslp)} hPa` : null, p.t2m != null ? `${f0(p.t2m * 9 / 5 + 32)}°F` : null, p.tcc != null ? `cloud ${f0(p.tcc)}%` : null, p.ltng > 0.05 ? '<b class="bad">lightning</b>' : null].filter(Boolean);
  const T0 = !none && !p.hold && p.twa != null && (!p.motor || p.motorSail) && sailTable(state.polars[$("boat").value]?.name || ""), S0 = T0 && sailsFor(T0, dressFor(tws, p.g * KT), p.twa), dressed = !T0 ? "" : p.kite ? "full main + asymmetric" : p.motorSail ? mainAlone(S0.sails) : S0.sails;
  $("readout").classList.toggle("dials", dialsOn);
  if (dialsOn) {
    const L_ = legsOf(state.result), k = L_.findIndex((q) => p.t < q.b.t - 1000), l = L_[k], q = m?.I[0], a = m?.T[0], names = l && state.namesOf?.r === state.result ? state.namesOf.N : l ? (state.namesOf = { r: state.result, N: turnNames(state.result) }).N : null;
    $("readout").innerHTML = panel(state.dialAt = { when: `<span class="when"><b>${fmtT(p.t)}</b> ${fmtD(p.t)}</span>`, how: `<span class="how">${mode}</span>`, sails: dressed, alert: p.ltng > 0.05 ? "lightning" : "",
      steer: a?.h, other: m?.T[1]?.h, cog: a?.cog, sog: a?.sog, stw: a?.stw, awa: q?.awa, aws: q?.aws, awg: q?.awg, twa: q?.twa, tws: q?.tws ?? tws, gust: p.g * KT, from: none ? null : from(p.u, p.v), cur, curTo: Math.atan2(p.cu || 0, p.cv || 0) * 180 / Math.PI, along: p.curAlong == null ? null : p.curAlong,
      chop: (p.hs || 0) * 3.281, rating: p.rating, swell: p.sea != null && p.sh ? `${f1(p.sh * 3.281)} ft` : "", heel: S0 && !p.kite && !p.motor ? S0.heel : null, next: l ? { name: names?.[k + 1] || "the finish", nm: Math.hypot(l.b.lat - p.lat, (l.b.lon - p.lon) * Math.cos(p.lat * Math.PI / 180)) * 60, min: (l.b.t - p.t) / 60e3 } : null }, MAGVAR);
    return;
  }
  $("readout").innerHTML = [
    `<span class="when"><b>${fmtT(p.t)}</b> ${fmtD(p.t)}</span>`, `<span class="how">${mode}</span>`,
    (() => { return !m ? `<span><span class="k">steer</span> – · <span class="k">SOG</span> –</span>` : `<span><span class="k">steer</span> ${m.steer} · <span class="k">SOG</span> ${m.sog} kn<span class="more"> · <span class="k">COG</span> ${m.cog} · <span class="k">STW</span> ${m.stw} kn · <span class="k">leeway</span> ${m.lee}</span> · <span class="k">VMG</span> ${f1(m.vmg)} kn${m.wind == null ? "" : `<span class="more"> (to the wind ${windVmg(m.wind)})</span>`}</span>`; })(),
    none ? '<span><span class="k">wind</span> no forecast</span>' : `<span><span class="k">wind from</span> ${dir(from(p.u, p.v))} ${f0(tws)} kt, gust ${f0(p.g * KT)}<span class="more"> · <span class="k">TWS</span> ${m?.tws ?? "–"} kt · <span class="k">TWA</span> ${m?.twa ?? "–"} · <span class="k">AWS</span> ${m?.aws ?? "–"} kt${m?.awg ? `, gust ${m.awg}` : ""} · <span class="k">AWA</span> ${m?.awa ?? "–"}</span></span>`,
    dressed ? `<span class="more"><span class="k">sails</span> ${esc(dressed)}</span>` : "",
    `<span><span class="k">current</span> ${curText(p)}${p.curStation && p.curPhase && p.curPhase !== "slack" ? ` <span class="k more">(${p.curPhase} at ${esc(p.curStation.split(",")[0])})</span>` : ""}</span>`,
    none ? "" : `<span><span class="k">chop</span> ${f1((p.hs || 0) * 3.281)} ft${p.rating >= 2 ? ' <b class="bad">dangerous wind vs current</b>' : p.rating >= 1 ? ' <b class="warn">steep</b>' : ""}${p.sea != null ? ` · <span class="k">swell</span> ${swellText(p)} · <span class="k">whole sea</span> ${f1(p.sea * 3.281)} ft` : ""}</span>`,
    wx.length ? `<span class="more">${wx.join(" · ")}</span>` : "",
    p.p20 != null ? `<span class="more"><span class="k">REFS</span> 20+ kt ${f0(p.p20)}% · 35+ kt ${f0(p.p35)}% · fog ${f0(p.pfog1)}%${p.pltng > 5 ? ` · lightning ${f0(p.pltng)}%` : ""}${p.sspd == null ? "" : ` · spread ±${f0(p.sspd * KT)} kt`}</span>` : "",
    `<span class="k more">${esc(p.src || "")}</span>`,
  ].join("");
}
function drawChart(r, tNow) {
  const cv = $("chart"), dpr = devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight || 134;
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext("2d"); g.scale(dpr, dpr); g.clearRect(0, 0, W, H);
  const pts = r.pts, t0 = pts[0].t, t1 = pts.at(-1).t, L0 = 34, R0 = W - 10, T0 = 8, B0 = H - 32;
  const X = (t) => L0 + ((t - t0) / (t1 - t0)) * (R0 - L0);
  const none = !!r.noWind, series = [
    ["wind kt", (p) => Math.hypot(p.u, p.v) * KT, "#5d6877"], ["gust", (p) => p.g * KT, "#b0b7c2"],
    ["SOG kn", (p) => p.sog, getComputedStyle(document.documentElement).getPropertyValue("--sail").trim()],
    ["current kn", curKt, "#0a8f8f"],
  ].slice(none ? 2 : 0);
  const ymax = Math.max(10, ...pts.map((p) => p.g * KT).filter(isFinite)) * 1.05, Y = (v) => B0 - (v / ymax) * (B0 - T0);
  const cs = getComputedStyle(document.documentElement);
  g.strokeStyle = cs.getPropertyValue("--line"); g.fillStyle = cs.getPropertyValue("--muted"); g.font = "10px sans-serif"; g.lineWidth = 1;
  for (let v = 0; v <= ymax; v += ymax > 30 ? 10 : 5) { g.beginPath(); g.moveTo(L0, Y(v)); g.lineTo(R0, Y(v)); g.stroke(); g.fillText(v, 6, Y(v) + 3); }
  for (let t = Math.ceil(t0 / 3600e3) * 3600e3; t <= t1; t += 3 * 3600e3) g.fillText(fmtT(t, { weekday: undefined }), X(t) - 12, H - 4);
  // motoring and waiting bands
  for (let i = 1; i < pts.length; i++) if (pts[i].motor || pts[i].hold) { g.fillStyle = pts[i].hold ? "rgba(192,57,43,.2)" : "rgba(217,130,43,.2)"; g.fillRect(X(pts[i - 1].t), T0, X(pts[i].t) - X(pts[i - 1].t), B0 - T0); }
  for (const [name, f, col] of series) {
    g.strokeStyle = col; g.lineWidth = name === "SOG kn" ? 2 : 1.4; g.beginPath();
    pts.forEach((p, i) => { const v = f(p); if (!isFinite(v)) return; i ? g.lineTo(X(p.t), Y(v)) : g.moveTo(X(p.t), Y(v)); });
    g.stroke();
  }
  let lx = L0 + 6; for (const [name, , col] of series) { g.fillStyle = col; g.fillRect(lx, T0, 10, 3); g.fillStyle = cs.getPropertyValue("--muted"); g.fillText(name, lx + 13, T0 + 5); lx += g.measureText(name).width + 28; }
  // (and what the shading means, when there is any: on a narrow chart as a second row)
  const shade = [[pts.some((p, i) => i && p.motor && !p.hold), "engine on", "217,130,43"], [pts.some((p, i) => i && p.hold), "waiting", "192,57,43"]].filter(([on]) => on), wide = shade.reduce((w, [, n]) => w + g.measureText(n).width + 28, 0); let ly = T0; if (lx + wide > R0) { lx = L0 + 6; ly = T0 + 13; }
  for (const [, name, c] of shade) { g.fillStyle = `rgba(${c},.35)`; g.fillRect(lx, ly - 2, 10, 8); g.strokeStyle = `rgb(${c})`; g.lineWidth = 1; g.strokeRect(lx + 0.5, ly - 1.5, 9, 7); g.fillStyle = cs.getPropertyValue("--muted"); g.fillText(name, lx + 13, ly + 5); lx += g.measureText(name).width + 28; }
  g.strokeStyle = "#c8553d"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(tNow), T0); g.lineTo(X(tNow), B0); g.stroke();
  // the wind model behind each stretch (the band under the chart)
  for (const u of runSpans(pts)) {                                // each run once (where one hands over to the next, the change is drawn half way)
    const x0 = X(u.a), x1 = Math.max(X(u.b), x0 + 2), q = u.src;
    g.globalAlpha = 0.85; g.fillStyle = modelCol(q); g.fillRect(x0, B0 + 3, x1 - x0, 10);
    if (isExt(q)) { g.save(); g.beginPath(); g.rect(x0, B0 + 3, x1 - x0, 10); g.clip(); g.globalAlpha = 0.4; g.strokeStyle = "#0b1118"; g.lineWidth = 2; for (let x = x0 - 10; x < x1; x += 7) { g.beginPath(); g.moveTo(x, B0 + 14); g.lineTo(x + 11, B0 + 2); g.stroke(); } g.restore(); }
    g.globalAlpha = 1; g.fillStyle = cs.getPropertyValue("--panel"); if (u.a > t0) g.fillRect(x0 - 1, B0 + 3, 2, 10);
    g.font = "10px sans-serif"; const lab = [`${q}${isExt(q) ? " extended" : ""}`, q, q.split(" ")[0]].find((l) => g.measureText(l).width < x1 - x0 - 8);
    if (lab) { g.fillStyle = "rgba(11,17,24,.72)"; g.fillRect(x0 + 2, B0 + 3, g.measureText(lab).width + 6, 10); g.fillStyle = "#fff"; g.fillText(lab, x0 + 5, B0 + 11); }
  }
  g.fillStyle = cs.getPropertyValue("--muted"); if (!none) g.fillText("wind", 4, B0 + 11);
  cv.onclick = (e) => { const b = cv.getBoundingClientRect(), f = (e.clientX - b.left - L0) / (R0 - L0); $("slider").value = Math.max(0, Math.min(1000, f * 1000)); $("slider").oninput(); };
}

// ---------------------------------------------------------------- tide gates
async function renderGates(r) {
  const el = $("tab-gates");
  state.layers.gates?.clearLayers();
  if (!r?.ok) { el.innerHTML = '<p class="hint">Plan a route to see its tide gates.</p>'; return; }
  let st;
  try { st = state.viewing?.stations || await gateStations(REGION.region, r.pts); } catch (e) { el.innerHTML = `<p class="warn">No tide gate times: ${esc(e.message)}.</p>`; return; }
  if (state.result !== r) return;                                                     // (planned again meanwhile)
  const lim = Math.max(0.2, +$("gateKn").value || 1.5), G = gatesOn(st, r.pts, { limitKn: lim }), T = (t) => fmtT(t, { weekday: undefined }), kn = (v) => `${f1(Math.abs(v))} kn`;
  // (those met hard: said in the Summary too, with their place on the map)
  const hard = G.filter((g) => !g.open && (g.along <= -2 || Math.abs(g.kn) >= 4)); if (hard.length ? r.hardGates !== lim : r.hardGates) { r.hardGates = hard.length ? lim : 0; r.gatesMet = hard; renderSummary(r); }
  const span = (w, g) => `${w.t0 <= g.t - 7 * 3600e3 + 1000 ? "before " + T(w.t0) : T(w.t0)} – ${w.t1 >= g.t + 7 * 3600e3 - 1000 ? "after " + T(w.t1) : T(w.t1)}`;
  const shut = G.filter((g) => !g.open && g.along < -0.3), bad = G.filter((g) => g.wac);
  const row = (g, i) => {
    const wa = g.wac && `<span class="${g.wac.rating > 1 ? "bad" : g.wac.rating ? "warn" : ""}">${f0(g.wac.windKt)} kt wind against it${g.wac.rating > 1 ? ": dangerous chop" : g.wac.rating ? ": steep chop" : ""}</span>`;
    const now = g.phase === "slack" ? "slack" : `${kn(g.kn)} ${g.phase}, ${Math.abs(g.along) < 0.3 ? "across you" : g.along > 0 ? '<span class="good">with you</span>' : '<span class="bad">against you</span>'}`;
    const near = g.open ? `<span class="good"><b>In the window</b></span> ${span(g.win, g)}` : `<span class="${g.along < -0.3 ? "bad" : ""}"><b>Outside it</b></span>${g.prev ? `; last ${span(g.prev, g)}` : ""}${g.next ? `; next ${span(g.next, g)}` : ""}`;
    const evs = g.ev.map((e) => ({ ...e, d: Math.abs(e.t - g.t) })).sort((p, q) => p.d - q.d).slice(0, 4).sort((p, q) => p.t - q.t).map((e) => `<span>${e.type === "slack" ? `slack ${T(e.t)}` : `max ${e.type} ${kn(e.v)} ${T(e.t)}`}</span>`).join("");
    return `<article class="gatecard ${g.open ? "open" : g.along < -0.3 ? "foul" : ""}" data-gate="${i}"><header><b>${esc(g.name)}</b><b>${fmtT(g.t)}</b></header><p class="now">${now}${wa ? `<br>${wa}` : ""}</p>${gateSVG(g.station, g.t, lim, T)}<dl><dt>Under ${lim} kn</dt><dd>${near}</dd><dt>Slack, max</dt><dd class="evs">${evs}</dd></dl><p class="hint">${esc(g.station.name)}, ${f1(g.km / NM)} nm off</p></article>`;
  };
  const sum = !G.length ? "This route passes no station whose current reaches 1 knot around then."
    : `${G.length} place${G.length > 1 ? "s" : ""} with a current over 1 knot on the way. ${shut.length ? `<span class="bad"><b>Against you and over ${lim} kn at ${shut.map((g) => `${esc(g.name)} (${T(g.t)}, ${kn(g.kn)})`).join(", ")}.</b></span>` : `None is both against you and over ${lim} kn when you're there.`} ${bad.length ? `<span class="${bad.some((g) => g.wac.rating) ? "bad" : "warn"}"><b>Wind against current at ${bad.map((g) => `${esc(g.name)} (${T(g.t)})`).join(", ")}.</b></span>` : "No wind over 8 kt blowing against the current at any of them."}`;
  r.gateSay = !G.length ? ["none"] : shut.length ? [`${shut.length} against you`, "warn"] : bad.some((g) => g.wac.rating) ? ["wind against current", "warn"] : [`${G.length}, none against you`]; renderNav();
  const look = [...st].sort((a, b) => a.name.localeCompare(b.name));
  el.innerHTML = `<p>${sum}</p>${G.length ? `<p class="hint">In the order you pass them, with the time you're there. On the graphs: flood above the line, ebb below; green is under ${lim} kn; the red line is you.</p><div class="gates">${G.map(row).join("")}</div>` : ""}
    <p class="hint">${unpredicted(r).map((q) => `<b class="warn">${esc(q.name)}: ${q.lost ? "its prediction couldn't be had" : "no prediction here"}.</b> `).join("")}${seers()[0].toUpperCase() + seers().slice(1)} tidal predictions at stations within 0.8 nm of the route: tide only, no wind or river. The plan itself may use a model's current, so its speed there can differ. Real slack is often 15–30 minutes off.</p>
    <div class="gatelook"><h4>Look up another place</h4><label>Current station <select id="gateLook"><option value="">Choose…</option>${look.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("")}</select></label><div id="gateLookOut"></div></div>`;
  $("gateLook").onchange = () => {
    const s = st.find((q) => q.id === $("gateLook").value), mid = (r.t0 + r.t1) / 2; if (!s) { $("gateLookOut").innerHTML = ""; return; }
    $("gateLookOut").innerHTML = `<p><b>${esc(gateName(s))}</b>: flood toward ${dir(s.flood)}, ebb toward ${dir(s.ebb)}. ${s.ev.filter((e) => e.t >= mid - 12 * 3600e3 && e.t <= mid + 12 * 3600e3).map((e) => (e.type === "slack" ? `slack ${fmtT(e.t)}` : `max ${e.type} ${kn(e.v)} ${fmtT(e.t)}`)).join(" · ")}</p>${gateSVG(s, mid, lim, T, { spanH: 12, w: 620, h: 100 })}<p class="hint">Red line: the middle of your passage.</p>`;
  };
  rowsDo(el.querySelectorAll("[data-gate]"), (tr) => { view("map"); map.setView([G[+tr.dataset.gate].lat, G[+tr.dataset.gate].lon], Math.max(map.getZoom(), 11)); });
  const lay = (state.layers.gates ||= L.layerGroup().addTo(map));
  G.forEach((g) => { const c = g.along < -0.3 && !g.open ? "#b83227" : g.wac ? "#b7791f" : "#2e7d4f"; L.circleMarker([g.lat, g.lon], { radius: 7, color: c, weight: 3, fillColor: "#fff", fillOpacity: 0.9 }).bindTooltip(`<b>${esc(g.name)}</b> ${T(g.t)}: ${g.phase === "slack" ? "slack" : `${kn(g.kn)} ${g.phase}`}<br>under ${lim} kn: ${g.win ? span(g.win, g) : g.next ? span(g.next, g) : "not soon"}${g.wac ? "<br>wind against current" : ""}`).addTo(lay); });
}
// ---------------------------------------------------------------- tables
// Tabs that only mean something once their search has run: Where to go (also shown in its mode), Departures.
// Before anything has been planned the map has the whole height
function planned() { document.body.classList.toggle("planned", !!(state.result || state.dest || state.sweep || state.sailed)); }
function updateTabs() {
  planned();
  renderNav();
}
// On a phone each row of a wide table is a card (app.css): every cell is told its column's name, and the first one or two head the card
function cards(root) {
  for (const T of root.querySelectorAll("table:not(.cards)")) {
    const H = [...(T.rows[0]?.cells || [])]; if (H.length < 5 || H.some((c) => c.tagName !== "TH") || T.matches(".matrix, .refused") || T.querySelector("svg")) continue;
    const names = H.map((c) => c.textContent.trim()), two = /^(Leg|#|What|Time|)$/.test(names[0]);
    T.classList.add("cards"); T.rows[0].classList.add("heads");
    for (const tr of [...T.rows].slice(1)) { let k = 0; for (const td of tr.cells) { td.dataset.h = names[k] || ""; if (td.colSpan > 1) td.classList.add("span"); else if (k < (two ? 2 : 1)) td.classList.add(two && k ? "lead2" : two ? "lead1" : "lead"); k += td.colSpan; } }
  }
}
// Phones: those tables as tables (as they come) or as cards, remembered
function rowsAs(v, keep) {
  document.body.dataset.rows = v; for (const b of document.querySelectorAll("[data-rowsas]")) b.setAttribute("aria-pressed", b.dataset.rowsas === v);
  if (keep) try { localStorage.setItem("sre.rows", v); } catch { /* private window */ }
}
{ let v = null; try { v = localStorage.getItem("sre.rows"); } catch { /* */ } rowsAs(v === "cards" ? "cards" : "table"); for (const b of document.querySelectorAll("[data-rowsas]")) b.onclick = () => rowsAs(b.dataset.rowsas, true); }
new MutationObserver(() => cards(document.querySelector(".results"))).observe(document.querySelector(".results"), { childList: true, subtree: true });
// Phones show one view at a time (app.css): plan, map or results
const PHONE = matchMedia("(max-width: 800px), (max-height: 480px) and (pointer: coarse)");
// The boxes opened from the chart: gone with the chart, or when it turns to something else
function shutCards() { for (const k of ["bridgeView", "noticeView", "pilotView", "warnView"]) state[k]?.close(); map?.closePopup(); }
function view(v, stay = false) {
  if (v !== "map" && PHONE.matches) shutCards();
  if (v === "map" && !stay) foldMap(false);                                          // (something to see on it: a place, a gate, another route)
  if (v !== "map" && document.body.classList.contains("fullmap")) fullMap(false);
  document.body.dataset.view = v;
  for (const b of document.querySelectorAll(".views [data-view]")) b.classList.toggle("on", b.dataset.view === v);
  if (v === "results") { if (state.mc?.only) { state.mc.only = false; state.layers.spot?.clearLayers(); alts(); } }
  if (!PHONE.matches || !map) return;
  if (v === "map" && state.result?.ok) $("slider").oninput?.();                    // (the chart first: it takes its height from the map)
  if (v === "map") { map.invalidateSize({ animate: false }); if (state.fit) { map.fitBounds(state.fit, { animate: false, paddingTopLeft: [0, 44] }); state.fit = null; } state.flowLayer._map && state.flowLayer._place(); if (state.result?.ok) $("slider").oninput?.(); }
  else state.flowLayer._map && state.flowLayer._hide();                               // (nothing moves while it's out of sight)
}
// Larger screens: the map, the slider and the instruments folded away for the results, remembered
const FOLDS = matchMedia("(min-width: 801px) and (min-height: 481px)"), folded = () => FOLDS.matches && ["nomap", "planned"].every((k) => document.body.classList.contains(k)) && !["mode-manual", "mode-edit", "fullmap"].some((k) => document.body.classList.contains(k));
function foldMap(on, keep = false) {
  const was = folded(), b = $("foldMap"); document.body.classList.toggle("nomap", on); b.setAttribute("aria-pressed", on); b.textContent = on ? "Show map" : "Hide map"; b.title = on ? "Bring back the map, the slider and the instruments" : "Fold away the map, the slider and the instruments, so the results have the whole window";
  if (keep) try { localStorage.setItem("sre.nomap", on ? "1" : "0"); } catch { /* private window */ }
  if (!map || was === folded()) return;
  if (folded()) shutCards();
  if (folded()) state.flowLayer?._map && state.flowLayer._hide();
  else { map.invalidateSize({ animate: false }); if (state.fit) { map.fitBounds(state.fit, { animate: false, paddingTopLeft: [0, 44] }); state.fit = null; } state.flowLayer?._map && state.flowLayer._place(); }
  if (state.result?.ok) $("slider").oninput?.();
}
// Wide screens: the results beside the map instead of under it, remembered
function setSide(on, keep = false) {
  const b = $("sideBtn"); document.body.classList.toggle("beside-map", on); b.setAttribute("aria-pressed", on); b.textContent = on ? "Stacked" : "Side by side"; b.title = on ? "The results under the map again" : "Map, slider and instruments on the left, results on the right";
  if (keep) try { localStorage.setItem("sre.side", on ? "1" : "0"); } catch { /* private window */ }
  if (map) { map.invalidateSize({ animate: false }); state.flowLayer?._map && state.flowLayer._place(); } if (state.result?.ok) $("slider").oninput?.();
}
// The map alone, with the slider over it; the instruments in a corner, on or off
let fmDials = null;
const fullMap = (on) => keepClear(() => setFull(on));
function setFull(on) {
  const B = document.body; if (on && B.dataset.view !== "map") view("map");
  if (B.classList.contains("fullmap") !== on) shutCards(); B.classList.toggle("fullmap", on); const b = $("fullBtn"), say = on ? "Leave the full map" : "Full map"; b.setAttribute("aria-pressed", on); b.title = say; b.setAttribute("aria-label", say);
  if (fmDials == null) { let k = null; try { k = localStorage.getItem("sre.fmDials"); } catch { /* private window */ } fmDials = k ? k === "1" : !PHONE.matches; }
  B.classList.toggle("fm-dials", on && fmDials); $("fmDials").setAttribute("aria-pressed", fmDials); if (state.result?.ok) $("slider").oninput?.();
}
// Show an area; on a phone, when the map is next looked at
function fitMap(b) { planned(); if (state.stay) return void map.invalidateSize({ animate: false }); if (document.body.classList.contains("fullmap")) return fitClear(b); if (folded() || (PHONE.matches && document.body.dataset.view !== "map")) state.fit = L.latLngBounds(b).pad(-0.09); else map.invalidateSize({ animate: false }), map.fitBounds(b, { paddingTopLeft: [0, 44] }); }
// The other routes on the map belong to the tab that's open, and go when it closes
function alts() {
  if (!map || !state.layers.alt) return;
  const on = document.body.dataset.tab; if (on === "destinations") return;
  state.layers.alt.clearLayers();
  if (on === "sensitivity" && state.sens) drawSensTracks(); else if (on === "compare" && state.cmp) drawCompare(); else if (on === "montecarlo" && state.mc) drawMCTracks(); else if (on === "departures" && state.sweep) drawSweepTracks(); else if (on === "details") drawSearch(); else drawRival(state.result);
}
// ---- Results: an overview that answers first (can she go, when does she arrive, what to look out for), and a page for everything else, each a tap away (#rnav).
// On a narrow screen the list of pages is under the overview, and a page has the way back over it; on a wide one the list stays on the left.
// PARTS: the pages drawn together by renderSummary, so that the warnings on the chart are numbered through all of them
const PARTS = ["summary", "cautions", "conditions", "bridges", "notices", "turnback", "otherway", "why"], GROUP = { hourly: "legs", sensitivity: "sure", compare: "sure", montecarlo: "sure" };
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
// → [[page, its name, its main figure, "warn" if that's to look at]]
function navRows() {
  const r = state.result, L = [["summary", "Overview", ""]], where = document.body.classList.contains("mode-where");
  if (state.dest || where) L.push(["destinations", "Where to go", ""]);
  if (r?.ok) {
    const T = (t) => fmtT(t, { weekday: undefined }), q = r.says || {}, N = state.notices ? (noticesOn(r) || []).filter((x) => !x.other).length : null, B = bridgesOn(r), E = state.esc?.of === r ? state.esc : null, ways = state.ways?.of === r ? state.ways.list : [], mc = state.mc?.plans[state.mc.using]?.s;
    if (q.things) L.push(["cautions", "Before you go", plural(q.things, "thing"), "warn"]); else L.push(["cautions", "Before you go", "nothing to warn of"]);
    L.push(["legs", "Route", r.simple?.legs?.length ? plural(r.simple.legs.length, "leg") : ""], ["gates", "Tide gates", r.gateSay?.[0] || "", r.gateSay?.[1]]);
    if (!r.noWind && q.wind) L.push(["conditions", "Conditions", q.wind]);
    if (B?.length) { const u = B.map((x) => x.u).filter((x) => x.room != null).sort((a, b) => a.room - b.room)[0], low = B.some((x) => ["bad", "wall"].includes(x.u.state)); L.push(["bridges", "Bridges and wires", low ? "she doesn't fit" : u ? `${Math.floor(u.room * FT)} ft over the mast` : plural(B.length, "crossing"), low || B.some((x) => x.u.state === "tight") ? "warn" : ""]); }
    L.push(["turnback", "If you have to turn back", !E ? (state.busy || state.after ? "being worked out" : "not worked out") : E.D.stuck ? "no way out for a while" : E.D.noBack && E.D.lastBack ? `last way back ${T(E.D.lastBack.t)}` : E.D.rows.find((x) => x.hard) ? `decide by ${T(E.D.rows.find((x) => x.hard).t)}` : E.D.quicker && E.D.turnAt ? `going back is quicker until ${T(E.D.turnAt)}` : "", E?.D.stuck ? "warn" : ""]);
    if (ways.length) { const d = Math.round((ways[0].r.stats.hours - r.stats.hours) * 60); L.push(["otherway", "Another way", misfits(ways[0].r)[0] ? "she doesn't fit" : Math.abs(d) < 3 ? "about the same time" : `${mins(d / 60)} ${d < 0 ? "quicker" : "longer"}`]); }
    L.push(["notices", "Notices and Coast Pilot", N == null ? "" : N ? plural(N, "notice") : "no notices"]);
    L.push(["sure", "How sure is it?", mc?.ok ? `arrive ${T(mc.a10)} to ${T(mc.a90)}, 8 days in 10` : state.sens || state.cmp ? "Monte Carlo not run" : "not run yet"]);
    L.push(["why", `Why this route${sailTable(state.polars[$("boat").value]?.name || "") && !r.noWind ? ", and its sails" : ""}`, ""], ["details", "How it was worked out", ""]);
  } else if (state.cmp || state.sens || state.mc) L.push(["sure", "How sure is it?", ""]);
  if (state.sweep) L.push(["departures", "Departures", "compared"]);
  if (state.sailed) L.push(["sailed", "Sailed", ""]);
  return L;
}
function renderNav() {
  const r = state.result, name = document.body.dataset.tab, on = GROUP[name] || name, L = navRows(), w = r?.ok && placesOf(r), had = document.activeElement?.closest?.("#rnav [data-tab]")?.dataset.tab;
  $("resTitle").textContent = w ? `To ${shortName(w.at(-1))}` : state.dest ? "Where to go" : "Results";
  $("rnav").innerHTML = L.map(([k, t, f, c]) => `<button type="button" data-tab="${k}" class="${k === on ? "on" : ""}" aria-pressed="${k === on}"><span>${t}</span><span class="fig ${c || ""}">${esc(f)}</span></button>`).join("");
  if (had) $("rnav").querySelector(`[data-tab="${had}"]`)?.focus({ preventScroll: true });
  $("pageName").textContent = L.find(([k]) => k === on)?.[1] || ""; if (name === "sure") renderSure();
}
new ResizeObserver(([e]) => e.target.style.setProperty("--resh", `${Math.floor(e.contentRect.height)}px`)).observe(document.querySelector(".results"));      // (the list, no taller than what shows of it)
$("rnav").onclick = (e) => { const b = e.target.closest("[data-tab]"); if (!b) return; tab(b.dataset.tab); if (!$("rnav").offsetParent) $("pageBack").focus({ preventScroll: true }); };
$("pageBack").onclick = () => { const on = GROUP[document.body.dataset.tab] || document.body.dataset.tab; tab("summary"); $("rnav").querySelector(`[data-tab="${on}"]`)?.focus({ preventScroll: true }); };
// How sure is it?: the three ways of asking, each with its answer once it has run
function renderSure() {
  const first = (id, q = "p") => $(id).querySelector(q)?.textContent || "", el = $("tab-sure");
  const card = (k, name, ask, say) => `<button type="button" class="askcard" data-sure="${k}"><b>${ask}</b><span>${esc(say)}</span><span class="nt-go">${name} ›</span></button>`;
  el.innerHTML = `<p>A forecast is never quite right. Three ways to see what that does to this plan.</p><div class="asks">${card("sensitivity", "Sensitivity", "What if one thing is off?", state.sens ? first("tab-sensitivity") : "Not run yet. Another departure, or the wind, current, boat or engine changed, one at a time.")}${card("compare", "Models", "Do the wind models agree?", state.cmp ? first("tab-compare", ".verdict") : "Not run yet. A plan from each model ticked under Forecasts, side by side.")}${card("montecarlo", "Monte Carlo", "What if everything is a bit off?", state.mc ? [".arrive", ".verdict"].map((q) => first("tab-montecarlo", q)).join(" ") : `Not run yet. This plan sailed on ${$("mcN").value} simulated days, each a little different from the forecast: when you'd arrive, and whether another route does better.`)}</div>`;
  for (const b of el.querySelectorAll("[data-sure]")) b.onclick = () => tab(b.dataset.sure);
}
const showParts = (name) => { for (const p of $("tab-summary").querySelectorAll("[data-part]")) p.hidden = p.dataset.part !== name; };
function tab(name) {
  if (state.mc?.only) { state.mc.only = false; state.layers.spot?.clearLayers(); }      // (all the plans again)
  const was = document.body.dataset.tab, box = document.querySelector(".results"), part = PARTS.includes(name);
  if (name === "destinations" && state.dest && map) drawDest();                       // (all the harbors again)
  else if (name !== "destinations" && state.result?.pts && was === "destinations") showRoute(state.result, { keepTab: true });
  if (was === "summary") state.sumTop = box.scrollTop;
  if (GROUP[name] === "legs" || name === "legs") state.by = name;          // (Route: by waypoint or by the hour)
  for (const b of document.querySelectorAll("[data-by]")) b.setAttribute("aria-pressed", b.dataset.by === name);
  for (const b of document.querySelectorAll(".toolbar [data-sure]")) b.setAttribute("aria-pressed", b.dataset.sure === name);
  for (const d of document.querySelectorAll(".tabbody")) d.hidden = part ? d.id !== "tab-summary" : d.id !== `tab-${name}` && !(d.dataset.for === name && state.result?.ok);
  for (const d of document.querySelectorAll(".toolbar")) d.hidden = !d.dataset.for.split(" ").includes(name) || !state.result?.ok;      // (each tool's button and settings, over its results)
  if (part) showParts(name);
  if (name === "compare" && !state.cmp) $("tab-compare").innerHTML = state.result?.ok ? '<p class="hint">Not run for this plan yet: the button above plans the passage with each ticked wind model alone and compares them.</p>' : "";
  document.body.dataset.tab = name; renderNav();
  if (name === "details") renderDetails();
  if (was !== name) box.scrollTop = name === "summary" ? state.sumTop || 0 : 0;
  alts();
}
// A new route: Results opens on its overview on a phone; on a wide screen the open page stays, unless the new route has emptied it
function freshTab() {
  const on = document.body.dataset.tab;
  state.sumTop = 0; if (on !== "summary" && (PHONE.matches || on === "otherway" || on === "bridges" || on === "montecarlo" || on === "compare" || (on === "sensitivity" && !$("autoSens").checked))) tab("summary");
}
// Model colors for the chart's data band and the data tables
const MODEL_COL = { HRDPS: "#cc0099", REPS: "#b83227", HRRR: "#257de0", RRFS: "#00a888", ECMWF: "#8a5cc2", GFS: "#d28e05", REFS: "#b83227" };
// HRRR and RRFS start every hour; only the 00, 06, 12 and 18Z runs go on past 18 h ("extended": 48 and 84 h).
const EXT_H = { HRRR: 48, RRFS: 84 };
const isExt = (src) => { const m = String(src).match(/^(HRRR|RRFS) (\d\d)Z/); return !!m && +m[2] % 6 === 0; };
const modelCol = (src) => { for (const [k, c] of Object.entries(MODEL_COL)) if (String(src).startsWith(k)) return c; return "#7a8696"; };
const MODEL_NAME = { HRDPS: "HRDPS 2.5 km (Canada)", REPS: "REPS 10 km ensemble (Canada)", HRRR: "HRRR 3 km (NOAA)", ECMWF: "ECMWF IFS 25 km (open data)", GFS: "GFS 25 km (NOAA)", get RRFS() { return `RRFS ${REGION.domain === "hi" ? "2.5" : "3"} km (NOAA)`; }, get REFS() { return `REFS ${REGION.domain === "hi" ? "2.5" : "3"} km ensemble (NOAA)`; } };
// "Data used": every wind run loaded (in priority order), the hours this route took from each, the
// currents and the ensemble — so any table or figure can be traced to its data.
function dataUsedHTML(r, { title = "Data used", note = "" } = {}) {
  const I = state.info || {}, cfg = state.cfg || {}, used = r?.pts ? runSpans(r.pts) : [];
  const cyc = (label) => { const m = label.match(/(\d\d)Z (\d\d)\/(\d\d)/); return m ? `${m[1]}Z ${m[2]}/${m[3]} (UTC)` : ""; };
  const rows = (I.sources || []).map((S) => {
    const u = used.filter((x) => x.src === S.label);
    const short = S.label.split(" ")[0];
    return `<tr><td><i class="dot" style="background:${modelCol(short)}"></i>${esc(MODEL_NAME[short] || short)}</td><td>${cyc(S.label)}${isExt(S.label) ? ` <span class="ext">extended, to ${EXT_H[short]} h</span>` : ""}</td><td>${fmtT(S.t0)} – ${fmtT(S.t1)}${S.quarter ? `<br><span class="hint">every 15 minutes ${fmtT(S.quarter[0])} – ${fmtT(S.quarter[1])}, hourly outside that</span>` : ""}</td><td>${!r?.pts ? '<span class="hint">where the routes reach it</span>' : u.length ? u.map((x) => `${fmtT(x.t0)}–${fmtT(x.t1)}`).join(", ") : '<span class="hint">not on this route (comparison only)</span>'}</td></tr>`;
  });
  const curMode = curLong(cfg.currents), smoothed = cfg.smoothKm > 0 && cfg.sscofsCycle;
  const cur = [`<tr><td>Currents</td><td colspan="3">${esc(curMode)}${smoothed && cfg.currents !== "noaa" && cfg.currents !== "none" ? `; model eddies smoothed over ${cfg.smoothKm} km` : ""}</td></tr>`];
  if (I.sscofs) cur.push(`<tr><td><i class="dot" style="background:#0a8f8f"></i>SSCOFS (NOAA)</td><td>${cyc(I.sscofs.label.replace("SSCOFS ", "").replace(/^(\d\d)Z (\d\d)-(\d\d)$/, "$1Z $2/$3")) || esc(I.sscofs.label)}</td><td>${fmtT(I.sscofs.t0)} – ${fmtT(I.sscofs.t1)}</td><td>${I.sscofs.weak?.length ? `NOAA used round ${I.sscofs.weak.length} stations where it's far off` : ""}</td></tr>`);
  if (I.roms) cur.push(`<tr><td><i class="dot" style="background:#0a8f8f"></i>${inBC() ? "CIOPS 0.5–2 km (Canada)" : "ROMS 4 km (PacIOOS)"}</td><td>${cyc(I.roms.label)}</td><td>${fmtT(I.roms.t0)} – ${fmtT(I.roms.t1)}</td><td>every ${inBC() ? "hour" : "3 h"}: eddies, wind-driven flow and tide</td></tr>`);
  if (I.swell) cur.push(`<tr><td><i class="dot" style="background:#4a6fa5"></i>Swell: ${inBC() ? "GDWPS 25 km (Canada)" : "WaveWatch III 5 km (PacIOOS)"}</td><td>${cyc(I.swell.label)}</td><td>${fmtT(I.swell.t0)} – ${fmtT(I.swell.t1)}</td><td>every 3 h; slows the boat a little</td></tr>`);
  if (cfg.currents !== "none") cur.push(`<tr><td>${inBC() ? "Canadian and NOAA" : "NOAA"} predictions</td><td>${inBC() ? "Canadian: asked for, kept here" : "stored"}</td><td>to ${esc(I.stationsUntil || "")}</td><td>${I.stations || ""} stations${cfg.currents === "sscofs" || cfg.currents === "sscofs-only" ? " (fallback past the model's hours)" : ""}</td></tr>`);
  const ens = I.refs ? `<tr><td><i class="dot" style="background:${MODEL_COL.REFS}"></i>${MODEL_NAME[modelName("refs")]}</td><td>${cyc(I.refs.label)}</td><td>${fmtT(I.refs.t0)} – ${fmtT(I.refs.t1)}</td><td>Monte Carlo error size</td></tr>` : "", odds = I.chances ? `<tr><td><i class="dot" style="background:${MODEL_COL.REFS}"></i>REFS chances</td><td>${cyc(I.chances.label)}</td><td>${fmtT(I.chances.t0)} – ${fmtT(I.chances.t1)}</td><td>chances of strong wind, fog, lightning</td></tr>` : "";
  const P = state.polars[$("boat").value], B = boatSettings();
  const goalTxt = { fastest: "goal: fastest (motor or sail, whichever is quicker); ", rules: "goal: balanced; ", sail: "goal: most sailing, least motoring; " }[state.goalOverride || $("goal").value];
  const motor = goalTxt + (motorRules().on ? `motor ${f1(B.motorKn)} kn${$("motorSail").checked ? ", motor-sailing" : ""}: ` : "") + esc(goalText());
  return `<h4>${title}</h4>${note ? `<p class="hint">${note}</p>` : ""}<table class="data"><tr><th>Wind (in priority order)</th><th>Run</th><th>Covers</th><th>Used on this route</th></tr>${rows.join("")}${ens}${odds}${cur.join("")}
    <tr><td>Boat</td><td colspan="3">${esc(P?.name || "")} at ${B.efficiency}%${P?.estimate ? " (estimated polar)" : ""}; ${motor}</td></tr></table>`;
}
const dlNotes = () => (state.dlNotesPlan?.length ? `<p class="warn">${state.dlNotesPlan.map(esc).join("; ")}.</p>` : "");
// The plan against the limits you set, first thing in the Summary (waiting in harbor before leaving isn't counted)
// The strong streams a route goes through with nothing to say how strong: Canadian stations not had, and places with no prediction at all
function unpredicted(r) {
  const P = r?.pts || [], k = Math.cos((REGION.home.lat * Math.PI) / 180) * 111.32;
  return (state.info?.unpredicted || []).filter((q) => P.some((p, i) => { if (!i) return false; const a = P[i - 1], ax = (a.lon - q.lon) * k, ay = (a.lat - q.lat) * 110.574, dx = (p.lon - a.lon) * k, dy = (p.lat - a.lat) * 110.574, f = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1e-9))); return Math.hypot(ax + f * dx, ay + f * dy) < Math.min(1.5, q.km || 1); }));
}
// Hours on the flood or the ebb (the plan's points are closer together where the stream is strong, so counting them would mislead)
const phaseH = (P, k) => P.reduce((a, p, i) => a + (i && !p.hold && p.curPhase === k && Math.hypot(p.cu || 0, p.cv || 0) * KT >= 0.2 ? p.t - P[i - 1].t : 0), 0) / 3600e3;
// The part of the passage (0-1) with no current known; and what the plan went without, said first in the Summary
const curGap = (r) => { let a = 0, n = 0; for (let i = 1; i < r.pts.length; i++) { const d = r.pts[i].t - r.pts[i - 1].t; n += d; if (r.pts[i].noCur) a += d; } return n ? a / n : 0; };
function dataGaps(r) {
  const c = state.cfg || {}, g = curGap(r), out = [], M = REGION.currentModel === "roms", down = (role) => (state.catalog?.models.find((m) => m.role === role)?.upstream || [])[0]?.error, lost = (role) => (down(role) ? `${inBC() ? "Canada's forecast server" : "PacIOOS's server"} isn't answering, and no earlier run is stored here` : "no run of it reaches these hours");
  if (r.noWind) out.push(`<b>No wind forecast in this plan:</b> it goes by water at a steady ${steadyKn()} kn${c.currents === "none" || g >= 0.99 ? "" : ", with the currents"}. Wind, seas, sails and engine aren't in it. Check the weather another way, and plan again when there's a forecast.`);
  if (c.currents === "none") out.push("<b>No currents in this plan:</b> they're turned off under Forecasts.");
  else if (g >= 0.1) out.push(`<b>${g >= 0.99 ? "No current data for this plan" : `No current data for ${Math.round(100 * g)}% of this passage`}:</b> ${M && !c.romsCycle ? `the ${modelName("roms")} model couldn't be used (${lost("current")}). ` : ""}It's planned there as if the water stood still, so times, courses and chop can be well off.${M && !c.romsCycle && down("current") ? " Plan again when it's back." : ""}`);
  if (c.currents === "blend" || c.currents === "noaa") for (const q of unpredicted(r)) out.push(`<b>${goTo(q, esc(q.name), `${q.name}: no prediction`)}:</b> ${q.lost ? "the Canadian prediction for it couldn't be had, so" : "no service gives a prediction for this stream, so"} the current here is the model's, which can be far too weak. Look up slack water before you go.`);
  if (r.t0 < (r.made || 0) - 10 * 60e3) out.push(`<b>This departure had already passed when it was planned:</b> it leaves at ${fmtT(r.t0)} ${fmtD(r.t0)}. Set a later one, or read it only as a look back.`);
  for (const q of misfits(r)) out.push(`<b>She doesn't fit:</b> ${goTo(q.c, misfitText(q), "She doesn't fit here")}. Go another way.`);
  if (r.edited?.bad.length) out.push(`<b>Your own route:</b> ${r.edited.bad.map(goLeg).join(". ")}. Check it on a proper chart.`);
  if (r.edited && !r.edited.checked) out.push("<b>Your own route wasn't checked</b> for land, shallows or closed areas: the charts couldn't be read.");
  if (!r.noWind && REGION.swellModel && $("swellMode").value === "on" && !c.swellCycle) out.push(`<b>No swell data:</b> the seas shown are from the local wind alone (${lost("swell")}). Check the swell forecast before you go.`);
  return out;
}
// Forecasts old enough to say so at the top: the wind has usually been worked out afresh two or three times by then
function oldRuns(r) {
  const c = state.cfg || {}, at = r.made || Date.now(), M = state.catalog?.models || [], dead = (m) => (m?.upstream || [])[0]?.error, src = new Set((r.pts || []).map((p) => String(p.src || "").split(" ")[0])), L = [];
  const add = (name, cycle, most, m) => { const h = cycle ? (at - cycMs(cycle)) / 3600e3 : 0; if (h > most) L.push({ t: `${esc(name)} is ${h > 48 ? `${Math.round(h / 24)} days` : `${Math.round(h)} h`} old`, dead: !!dead(m) }); };
  if (!r.noWind) for (const [id, s] of new Map((c.sources || []).filter((s) => src.has(s.short)).sort((a, b) => (a.cycle < b.cycle ? 1 : -1)).map((s) => [s.model, s]))) add(`The wind (${s.short})`, s.cycle, /ecmwf|gfs/.test(id) ? 24 : 14, M.find((m) => m.id === id));
  const by = (role) => M.find((m) => m.role === role); if (c.currents !== "none" && c.currents !== "noaa") { add(`The current model (${modelName("roms")})`, c.romsCycle, 48, by("current")); add("The current model (SSCOFS)", c.sscofsCycle, 36, M.find((m) => m.id === "sscofs")); } add("The swell", c.swellCycle, 48, by("swell"));
  return L.length ? `<p class="edited warn"><b>Older forecasts:</b> ${L.map((q) => q.t).join("; ")}. ${L.some((q) => q.dead) ? "The server couldn't be asked for newer ones. " : ""}Much can have changed: check a current marine forecast, and plan again with the newest before you leave.</p>` : "";
}
function goNoGo(r) {
  const lim = +$("maxGust").value, P = r.pts.slice(Math.max(0, r.pts.findIndex((p, i) => i && !p.hold))), spell = (f) => { const Q = P.filter(f); return Q.length ? { at: stretches(P, f), wait: Q.some((p) => p.hold), h: P.reduce((a, p, i) => a + (i && f(p) ? (p.t - P[i - 1].t) / 3600e3 : 0), 0) } : null; };
  const g = spell((p) => p.g * KT > lim + 0.5), d = $("avoidDanger").checked ? spell((p) => p.rating >= 2) : null;
  if (!g && !d) return "";
  const from = (q, what) => q.at.map((e, i) => goTo(e.p, `${i ? "" : "from "}${fmtT(e.t0)}`, what, e.t0, e.t1)).join(", ");
  const say = [g && `gusts to <b>${f0(Math.max(...P.map((p) => p.g * KT || 0)))} kt</b> ${from(g, `Gusts over ${lim} kt from here`)} for ${fmtDur(g.h)}${g.at.length > 1 ? " in all" : ""}, over your ${lim} kt limit${g.wait ? " (some of it while waiting out there)" : ""}`, d && `dangerous wind against current ${from(d, "Dangerous wind against current from here")} for ${fmtDur(d.h)}${d.at.length > 1 ? " in all" : ""}`].filter(Boolean);
  return `<p class="alarm"><b>Past your limits:</b> ${say.join("; and ")}. Leave at another time: Best departure, under Where and when, finds one.</p>`;
}
// The last check on the plan as it will be steered (verdict.js: proof): said when it finds something, and in a line when it doesn't
function proofHTML(r) {
  const S = r.simple; if (!S?.legs?.length) return "";
  if (r.proofOf !== S) { r.proofOf = S; r.proof = null; const L_ = legsOf(r), zones = zonesOn(); state.nogo.charts().then((R) => proof({ legs: L_, t0: r.t0, t1: r.t1, R, zones: r.mine ? [] : zones }), () => ["the charts couldn't be read, so the legs weren't checked against the land"]).then((q) => { r.proof = q; if (state.result === r) renderSummary(r); }); }
  return !r.proof ? "" : r.proof.length ? `<p class="alarm"><b>Check this plan before you use it:</b> ${r.proof.slice(0, 4).map(esc).join("; ")}${r.proof.length > 4 ? `; and ${r.proof.length - 4} more` : ""}.</p>` : `<p class="hint proof">Checked again once planned: ${S.legs.length === 1 ? "the leg keeps" : `the ${S.legs.length} legs keep`} to the water on the 200 m grid${!r.mine && zonesOn().length ? " and out of your no-go zones" : ""}, and the times add up.</p>`;
}
function renderSummary(r) {
  const el = $("tab-summary");
  if (!r.ok) {
    // one reason, and never a limit moved to get a yes: gusts and dangerous seas are why the limit is there
    const held = /gust|dangerous|seas/.test(r.why?.what || ""), at = r.why?.t ? ` around ${fmtT(r.why.t)}` : "", engine = !motorRules().on;
    el.innerHTML = `${ownHTML(r)}<p class="bad"><b>No route:</b> ${esc(r.reason)}.</p>${r.note ? `<p>${esc(r.note)}</p>` : ""}${r.why && (held || !r.until) ? `<p>${r.until ? "On the way it was held up by" : "Mostly stopped by"} <b>${esc(r.why.what)}</b>${at}.${!held ? "" : r.until ? " Another departure may do better." : " There's no way to go at this time within your limits: another departure may do."}</p>` : ""}${engine ? "<p>The engine is off: narrow channels to windward, light air and foul tides can stop a boat under sail alone. Try the Balanced goal, or allow the motor.</p>" : ""}<p><button class="primary" id="tryTimes">Search the next 2 days for a departure</button></p>${held || r.until ? "" : '<p class="hint">Check that the start and finish are on open water, and that the depth and clearance under Limits suit these waters and your boat.</p>'}${r.pts?.length ? '<p class="hint">The gray dashed line on the map is how far the search got. It isn\'t a route.</p>' : ""}${dlNotes()}`;
    wireOwn(el); $("tryTimes").onclick = () => { const a = Math.max(clock.nextHour(Date.now()), departMs() - 3 * 3600e3); $("sweepBox").open = true; $("swStep").value = "60"; $("swFrom").value = localInput(a); $("swTo").value = localInput(a + 48 * 3600e3); sweep(); };
    return;
  }
  const s = r.stats, P = state.polars[$("boat").value], notes = [], cav = [];
  const go = r.noWind ? "" : goNoGo(r); if (dlNotes()) cav.push(...state.dlNotesPlan.map((n) => `<span class="warn">${esc(n)}.</span>`));
  const used = runSpans(r.pts);
  if (r.noWind) notes.push(`${r.mine ? "Your route" : "The quickest safe way by water"} at a steady ${steadyKn()} kn.${+$("fuelGph").value ? ` Under engine all the way it would take ${galText(s.hours)} of fuel, at ${f1(+$("fuelGph").value)} gal an hour.` : ""}`);
  else notes.push(`Wind from ${used.map((u) => `<b>${esc(u.src)}</b>${isExt(u.src) ? " (extended run)" : ""} ${fmtT(u.t0)}–${fmtT(u.t1)}`).join(", then ")}${used.length > 1 ? "; where two overlap, one fades into the next" : ""}.`);
  if (s.fairH + s.foulH > 0.2 || s.maxCur > 0.5) {
    const ph = (k) => phaseH(r.pts, k);
    const fl = ph("flood"), eb = ph("ebb"), tot = fl + eb;
    const phase = tot ? `; mostly on the ${fl >= eb ? "flood" : "ebb"} (${Math.round((100 * Math.max(fl, eb)) / tot)}% of the time with current)` : "";
    notes.push(s.fairH + s.foulH < 0.2 ? `Current weak along the way (never over ½ kn with or against you; strongest ${f1(s.maxCur)} kn)${phase}.` : `Current favorable (over ½ kn with you) for ${fmtDur(s.fairH)}, unfavorable for ${fmtDur(s.foulH)}; strongest ${f1(s.maxCur)} kn${phase}.`);
  }
  if (state.mc) { const q = state.mc.plans[state.mc.using].s; if (q.ok) notes.push(`Monte Carlo: you arrive between <b>${fmtT(q.a10, { weekday: undefined })} and ${fmtT(q.a90, { weekday: undefined })}</b> on 8 days in 10; one day in ten you're later than that.`); }
  if (s.holdH > 0.1) notes.push(`Waits ${fmtDur(s.holdH)} for the tide or wind (red dots on the chart).`);
  if (s.motorH > 0.1) notes.push(`Motors ${fmtDur(s.motorH)}: ${esc(goalText().replace(/^Motors /, "").replace(/\.$/, ""))} (and in narrow channels).${galText(s.motorH) ? ` Fuel: ${galText(s.motorH)}, at ${f1(+$("fuelGph").value)} gal an hour. Allow more for harbors, charging and a foul day.` : ""}`);
  if (s.tacks) notes.push(`${s.tacks} tacks or gybes on the way.`);
  if (r.straight) { const S = r.straight, p = S.plans[S.pick], b = boardsText(r.simple.legs), d = (S.curve?.hours ?? r.curve.hours) - r.stats.hours; notes.push(`Plan to steer: <b>${p.n} straight ${p.n === 1 ? "leg" : "legs"}</b>${b ? `, ${b}` : ""}; ${Math.abs(d) < 1 / 30 ? "as quick as" : `${mins(Math.abs(d))} ${d > 0 ? "quicker" : "slower"} than`} the curving track (dotted). Route shows time against number of legs.`); }
  else if (r.simple) { const b = boardsText(r.simple.legs); notes.push(`Plan to steer (dashed): ${r.simple.legs.length} legs${b ? `, ${b}` : ""}; ${r.simple.minutes >= 0 ? "+" : ""}${Math.round(r.simple.minutes)} min against the optimal track.`); }
  const posAt = (t) => r.pts.find((p) => p.t >= t) || r.pts.at(-1);
  const withP = r.pts.filter((p) => p.p20 != null);
  if (withP.length) {
    const top = (f) => withP.reduce((a, p) => (p[f] > a[f] ? p : a), withP[0]);
    const w20 = top("p20"), fog = top("pfog1");
    notes.push(`REFS ensemble along the route: chance of 20+ kt nearby peaks at <b>${f0(w20.p20)}%</b>${w20.p20 >= 5 ? ` (${fmtT(w20.t)})` : ""}; chance of fog (under 1 mile) up to <b>${f0(fog.pfog1)}%</b>${fog.pfog1 >= 10 ? ` (${fmtT(fog.t)})` : ""}.${state.mc ? "" : " Run Monte Carlo for how much that moves the passage."}`);
  }
  const w0 = placesOf(r)[0], fin = placesOf(r).at(-1), dIn = daylight(r.t1, fin.lat, fin.lon), dOut = daylight(r.t0, w0.lat, w0.lon);
  if (Number.isFinite(dIn.arriveBy) && r.t1 > dIn.arriveBy) cav.push(`<span class="warn">Arrives ${goTo(fin, fmtT(r.t1), "Arrives after daylight")}, after the daylight limit (${fmtT(dIn.arriveBy)}: ${$("dayMargin").value} h before sunset at ${fmtT(dIn.set)}).</span>`);
  else if (r.t1 < dIn.rise || r.t1 > dIn.set) cav.push(`<span class="warn">Arrives ${goTo(fin, fmtT(r.t1), "Arrives in the dark")}, ${inLight(r.t1, fin.lat, fin.lon)} (sunrise ${fmtT(dIn.rise)}, sunset ${fmtT(dIn.set)}).</span> Entering a harbor in the dark needs more care: unlit buoys, crab pots and logs.`);
  if (r.t0 < dOut.rise || r.t0 > dOut.set) cav.push(`<span class="warn">${goTo(w0, "Leaves", "Leaves in the dark")} before sunrise or after sunset, ${inLight(r.t0, w0.lat, w0.lon)} (sunrise ${fmtT(dOut.rise)}, sunset ${fmtT(dOut.set)}).</span>`);
  const coarse = used.filter((u) => /ECMWF|GFS/.test(u.src));
  if (coarse.length) cav.push(`<span class="warn">From ${goTo(posAt(coarse[0].t0), fmtT(coarse[0].t0), "Coarse wind model from here", coarse[0].t0, coarse.at(-1).t1 ?? r.t1)} the wind is from ${/ECMWF/.test(coarse[0].src) ? "ECMWF" : "GFS"}, a 25 km model: it misses channels, headlands and wind shadows. Good for choosing a day; plan again within 3½ days of leaving.</span>`);
  chartedNotes(r, notes, cav); bridgeNotes(r, notes, cav); noticeNotes(r, cav);
  if (r.snapped?.length) cav.push(`${r.snapped.map((x) => `${esc(x.name)} is on land in the 200 m routing grid: routed to water ${f1(x.km)} km away`).join("; ")}.`);
  const chop = (f, what) => placeList(stretches(r.pts, f).map((q) => `${goTo(q.p, `${fmtT(q.t0)}${q.t1 > q.t0 ? `–${fmtT(q.t1, { weekday: undefined })}` : ""}`, what, q.t0, q.t1)}, ${esc(landmark(q.p.lat, q.p.lon)) || latlon(q.p.lat, q.p.lon)}`));
  for (const g of r.gatesMet || []) { const n = g.next && g.next.t0 - g.t < 7 * 3600e3 ? g.next : null, tm = (t) => fmtT(t, { weekday: undefined }); cav.push(`<span class="warn">Goes through ${goTo(posAt(g.t), esc(g.name), `${g.name}: ${f1(Math.abs(g.kn))} kn`, g.t)} at ${tm(g.t)} with ${f1(Math.abs(g.kn))} kn of ${g.kn > 0 ? "flood" : "ebb"} ${g.along <= -0.3 ? "against you" : g.along >= 0.3 ? "with you" : "across you"}</span>${n ? `: under ${r.hardGates} kn from ${tm(n.t0)} to ${tm(n.t1)}` : ""}. Plan narrow passes for slack water.`); }
  { const i = r.pts.findIndex((p, k) => k && p.hold && !r.pts.slice(0, k).every((q, j) => !j || q.hold)); if (i > 0) { let j = i; while (r.pts[j + 1]?.hold) j++; const p = r.pts[i], ms = r.pts[j].t - r.pts[i - 1].t; if (ms > 5 * 60e3) cav.push(`Waits about ${fmtDur(ms / 3600e3)} for the stream at ${goTo(p, landmark(p.lat, p.lon), "Waits for the tide", p.t)}: check there's room, and depth to anchor or stand off.`); } }
  // (big swell isn't chop, but it breaks where the bottom comes up)
  { const q = r.pts.reduce((b, p) => ((p.sh || 0) > (b?.sh || 0) ? p : b), null), ft = (q?.sh || 0) * 3.281; if (ft >= 6) cav.push(`<span class="warn">Ocean swell to ${goTo(q, `${f0(ft)} ft`, `Swell ${f0(ft)} ft`, q.t)} every ${f0(q.sp)} s.</span> It heaps up and breaks over bars, shoals and in entrances, worst with an ebb running out${inBC() ? ": Nahwitti Bar and the west coast's entrances above all" : ""}. Read the bar and marine forecasts before you go.`);
    // (the shallowest water on the way, if the swell reaches it: a wave feels the bottom hard in three times its height)
    const W = r.charted?.where, n = W && r.pts.reduce((b, p) => (Math.hypot(p.lat - W.lat, (p.lon - W.lon) * 0.66) < Math.hypot(b.lat - W.lat, (b.lon - W.lon) * 0.66) ? p : b), r.pts[0]), d = (r.charted?.least ?? 255) / 10, h = n?.sh || 0;
    if (h >= 1.2 && d < 3 * h) cav.unshift(`<span class="bad">Swell of ${f0(h * 3.281)} ft over ${goTo(W, `${f0(d * 3.281)} ft of water`, "Swell over shallow water", n.t)}: it can break there.</span> Go round by deeper water, or at another tide and time.`); }
  if (s.dangerH > 0) cav.push(`<span class="bad">${fmtDur(s.dangerH)} in dangerous wind-against-current chop</span>:${chop((p) => p.rating >= 2, "Dangerous wind against current from here")}`);
  if (s.steepH > 0.2) cav.push(`<span class="warn">${fmtDur(s.steepH)} in steep chop (wind against current):</span>${chop((p) => p.rating === 1, "Steep chop from here")}`);
  if (P?.estimate && !r.noWind) cav.push("The polar is an estimate, not the boat's measured polar.");
  if (state.cfg.currents === "blend") cav.push(`${inBC() ? "Currents: the CIOPS model, with the Canadian Hydrographic Service's and NOAA's predictions taking over near their stations. In the passes the model alone is far too weak." : `Currents: ${REGION.currentModel === "roms" ? "the ROMS model" : "SSCOFS"} blended with NOAA's station predictions within 5 km of each station (NOAA up to 80% at the station), the model alone elsewhere.`}`);
  if (state.info?.roms) {
    cav.push(inBC() ? "CIOPS has a value every 0.5 to 2 km: an eddy can be miles from where it's drawn, and tide rips and back-eddies by the passes aren't in it." : "ROMS has a value every ~4 km and 3 h: it shows the channel's flow and the larger eddies, but an eddy can really be 10 miles or a day from where it's drawn, and the flow close round ʻUpolu Point and other headlands is finer than it resolves.");
    if (r.t1 > state.info.roms.t1) cav.push(`<span class="warn">The current model ends ${goTo(posAt(state.info.roms.t1), fmtT(state.info.roms.t1), "Current model ends", state.info.roms.t1, r.t1)}: after that only ${seers()} tidal stations, and none far from them.</span>`);
  }
  if (REGION.swellModel && state.info?.swell && r.t1 > state.info.swell.t1) cav.push(`<span class="warn">The swell model ends ${goTo(posAt(state.info.swell.t1), fmtT(state.info.swell.t1), "Swell model ends", state.info.swell.t1, r.t1)}.</span>`);
  if (state.info?.sscofs?.lost && state.cfg.currents !== "noaa") cav.push(`<span class="warn">${state.info.sscofs.lost} of ${state.info.sscofs.needed} hours of the current model didn't come: NOAA's station predictions are used then, and none far from a station. Plan again to ${state.info.sscofs.shared ? "read them from NOAA's own copy" : "ask for them again"}.</span>`);
  if (state.info?.sscofs?.weak?.length && ["sscofs", "blend"].includes(state.cfg.currents)) cav.push(`NOAA's predictions used near ${state.info.sscofs.weak.length} stations where SSCOFS is far off them (${state.info.sscofs.weak.slice(0, 4).map((w) => esc(w.name.split(",")[0])).join(", ")}…).`);
  if (state.cfg.smoothKm > 0 && state.cfg.sscofsCycle && state.cfg.currents !== "noaa") cav.push(`Model currents smoothed over ${$("smooth").value} km (eddies damped; narrow passes kept).`);
  if (state.cfg.currents === "noaa") cav.push(`Currents from ${seers()} tidal predictions: tide only (no wind or river), and blank more than 5 km from a station.`);
  if (!r.noWind) cav.push(`Model winds are smoothed over ${inBC() ? "2.5 km (HRDPS): local gusts, the outflow from the inlets and the wind off the headlands" : REGION.domain === "hi" ? "2.5 km (RRFS): local gusts, the lee of the mountains and the jets off the headlands" : "about 3 km (HRRR, RRFS, HRDPS): local gusts, wind shadows and convergence zones"} can differ a lot. Not for navigation.`);
  const sailH = s.beatH + s.reachH + s.runH, pc = (h) => Math.round((100 * h) / Math.max(0.01, s.hours));
  const hard = r.noWind ? null : hardest(r.pts, +$("maxGust").value);
  const goalSays = (g) => [...$("goal").options].find((o) => o.value === g)?.text || g;
  const dark = (d, t) => t < d.rise || t > d.set, V = r.noWind || go ? null : verdict(r.pts, { dark: dark(dIn, r.t1), darkOut: dark(dOut, r.t0) });
  // (what to look at before leaving: the warnings, and whatever has its place on the chart; the rest says what the plan is made from)
  const thing = (q) => /class="(warn|bad|goto)"/.test(q), things = cav.filter(thing), rest = cav.filter((q) => !thing(q)), brief = (q) => { const d = document.createElement("div"); d.innerHTML = q; return (d.querySelector(".bad, .warn") || d).textContent.replace(/\s+/g, " ").split(/:(?!\d)|[;(]|\. |\.$/)[0].trim(); };
  const worst = [...things].sort((p, q) => /class="bad"/.test(q) - /class="bad"/.test(p)), pf = proofHTML(r), pfBad = pf.includes("alarm"), cond = r.noWind ? "" : conditionsHTML(r), br = bridgesHTML(r), ways = otherWaysHTML(r), part = (k, h) => `<section data-part="${k}"${k === "summary" ? "" : " hidden"}>${h}</section>`;
  r.says = { things: things.length, wind: cond && `${cond16(r)} ${f0(s.windP50)} kt, gusts ${f0(s.maxGust)}` };
  el.innerHTML = part("summary", `${go}${V ? `<p class="hardest verdict ${V.level}">${V.text}</p>` : ""}${pfBad ? pf : ""}${oldRuns(r)}${r.goal && r.goal !== $("goal").value ? `<p class="edited">Planned for <b>${esc(goalSays(r.goal).toLowerCase())}</b>, as Where to go ranks it. Your own goal is ${esc(goalSays($("goal").value).toLowerCase())}, and gives other times. <span class="noprint"><button data-goal>Plan it with my goal</button></span></p>` : ""}${editedHTML(r)}${dataGaps(r).map((t) => `<p class="alarm">${t}</p>`).join("")}${hard && !(hard.easy && V) ? `<p class="hardest${hard.easy ? " easy" : ""}">${hardestText(hard, { fmtT: (t) => fmtT(t, { weekday: undefined }), place: landmark(hard.p.lat, hard.p.lon), limKt: +$("maxGust").value })}${hard.easy ? "" : ` <span class="noprint">${goTo(hard.p, "Show on the chart", hard.even ? "Worst about here" : "Hardest stretch", hard.p.t)}</span>`}</p>` : ""}<div class="kpis">
    ${kpi(fmtT(r.t0), `depart ${fmtD(r.t0)}, ${zn(r.t0)}`)}${kpi(fmtT(r.t1), `arrive ${fmtD(r.t1)}, ${zn(r.t1)}`)}${kpi(fmtDur(s.hours), `passage, ${f1(s.nm)} nm`)}
    ${r.noWind ? kpi(`${f1(steadyKn())} kn`, "steady speed, no wind forecast") : `${kpi(fmtDur(sailH), `under sail, ${pc(sailH)}%`)}${kpi(fmtDur(s.motorH), `engine${galText(s.motorH) ? `, ${galText(s.motorH)}` : `, ${pc(s.motorH)}%`}`)}${kpi(`${f0(s.maxGust)} kt`, "strongest gust")}`}
    ${s.holdH > 0.05 ? kpi(fmtDur(s.holdH), "waiting for the tide or wind") : ""}</div>${borderNote(r) ? `<p class="hint"><b>All times are ${zn(r.t0)}.</b> ${borderNote(r)}</p>` : ""}${ownHTML(r)}${thenNow(r)}
    ${things.length ? `<button type="button" class="before noprint" data-open="cautions"><b>${plural(things.length, "thing")} before you go ›</b>${worst.slice(0, 3).map((q) => `<span>${esc(brief(q))}</span>`).join("")}${things.length > 3 ? `<span class="hint">and ${things.length - 3} more</span>` : ""}</button>` : ""}`)
    + part("cautions", `<h4>Before you go</h4>${things.length ? `<ul class="notes cav">${things.map((n) => `<li>${n}</li>`).join("")}</ul>` : "<p>Nothing on this route to warn of.</p>"}${rest.length ? `<h4>What the figures are made from</h4><ul class="notes cav">${rest.map((n) => `<li>${n}</li>`).join("")}</ul>` : ""}`)
    + part("conditions", cond) + part("bridges", br) + part("notices", `${noticesHTML(r)}${pilotHTML(r)}`) + part("turnback", turnBackHTML(r)) + part("otherway", ways && `<h4>Another way</h4>${ways}`)
    + part("why", `<h4>Why this route</h4><ul class="notes">${notes.map((n) => `<li>${n}</li>`).join("")}</ul>${pfBad ? "" : pf}${r.noWind ? "" : sailsHTML(r)}${dataUsedHTML(r)}`);
  showParts(PARTS.includes(document.body.dataset.tab) ? document.body.dataset.tab : "summary"); renderNav();
  for (const b of el.querySelectorAll("[data-open]")) b.onclick = () => { tab(b.dataset.open); if ($("pageBack").offsetParent) $("pageBack").focus({ preventScroll: true }); };
  { const b = $("escGo"); if (b) b.onclick = () => escapes(); }
  for (const b of el.querySelectorAll("[data-way]")) b.onclick = async () => { b.disabled = true; b.textContent = "Planning it when the checks are done…"; while (state.busy || state.after) { await new Promise((ok) => setTimeout(ok, 200)); if (state.result !== r) return; } const j = state.ways.list[+b.dataset.way]; $("vias").innerHTML = ""; for (const v of j.vias) addVia(v); save(); drawWaypoints(); plan(); };
  for (const b of el.querySelectorAll("[data-bridge]")) b.onclick = () => { const [lat, lon] = b.dataset.bridge.split(",").map(Number); view("map"); if (document.body.classList.contains("nomap")) foldMap(false); state.bridgeView.look({ lat, lon }); };
  state.bridgeView?.draw(); state.noticeView?.draw(); state.pilotView?.draw();
  for (const b of el.querySelectorAll("[data-notice]")) b.onclick = () => { view("map"); if (document.body.classList.contains("nomap")) foldMap(false); state.noticeView.look(b.dataset.notice); };
  for (const b of el.querySelectorAll("[data-pilot]")) b.onclick = () => { view("map"); if (document.body.classList.contains("nomap")) foldMap(false); state.pilotView.look(b.dataset.pilot); };
  for (const d of el.querySelectorAll("[data-cpg]")) d.ontoggle = () => { d.open ? cpOpen.add(d.dataset.cpg) : cpOpen.delete(d.dataset.cpg); };
  for (const b of el.querySelectorAll("[data-getnotices]")) b.onclick = () => loadNotices(true);
  for (const a of el.querySelectorAll(".goto")) a.onclick = (e) => { e.preventDefault(); lightUp([]); showSpot(a); };
  // resting on a warning's words lights up its part of the route, the chart staying where it is
  el.onmouseover = el.onfocusin = (e) => { const b = e.target.closest?.("li, p"), A = b ? [...b.querySelectorAll("a.goto")] : []; if (b === state.litBy) return; state.litBy = b; lightUp(A); }; el.onmouseleave = el.onfocusout = () => { state.litBy = null; lightUp([]); };
  markWarnings(el);
  wireOwn(el); { const b = el.querySelector("[data-goal]"); if (b) b.onclick = async () => { if (await putOff()) plan(); }; }
  for (const b of el.querySelectorAll("[data-edit]")) b.onclick = () => (b.dataset.edit === "back" ? backToPlan() : b.dataset.edit === "mc" ? (state.busy ? status("Still working out your route: press Run Monte Carlo again when that's done.", true) : $("mc").click()) : editRoute());
}
// The sails for each stretch of the route, for the boats Sail Physics Explorer knows.
function sailsHTML(r) {
  const T_ = sailTable(state.polars[$("boat").value]?.name || ""); if (!T_) return "";
  const S = sailSpells(T_, r.pts), T = (t) => fmtT(t, { weekday: undefined }), ang = (q) => (["engine", "waiting"].includes(q.sails) ? "–" : `${f0(q.a0)}–${f0(q.a1)}°`);
  return `<h4>Sails along the way</h4><table class="data"><tr><th>When ${fmtT.zone()}</th><th>Sails</th><th>Wind, to gusts</th><th>True wind angle</th></tr>${S.map((q) => `<tr><td>${T(q.t0)} – ${T(q.t1)}</td><td><b>${esc(q.sails)}</b>${q.motor ? ", with the engine" : ""}${q.hard ? ' <span class="bad">more wind than any of her sails handles comfortably</span>' : ""}</td><td>${f0(q.w0)}–${f0(q.w1)} kt</td><td>${ang(q)}</td></tr>`).join("")}</table>
    <p class="hint">Worked out in Sail Physics Explorer for flat water, dressed for half way between the mean wind and the gusts; past a beam reach, no more sail than she'd carry on the beam. Reef earlier in a seaway, at night or short-handed. The speeds in the plan come from the polar, not from these sails.</p>`;
}
// The whole table, for the Boat panel.
function sailTableHTML(T_) {
  const cols = [45, 60, 90, 135];
  return `<table><tr><th>Wind</th>${["Close-hauled", "Close reach", "Beam reach", "Broad reach, run"].map((h) => `<th>${h}</th>`).join("")}</tr>${T_.tws.map((w) => `<tr><td><b>${w} kt</b></td>${cols.map((a) => { const q = sailsFor(T_, w, a); return `<td>${esc(q.sails)}${q.heel != null ? ` <span class="hint">${q.heel}°</span>` : ""}${q.hard ? ' <span class="warn">too much wind</span>' : ""}</td>`; }).join("")}</tr>`).join("")}</table><p>Degrees: heel. From Sail Physics Explorer, flat water: the fewest reefs within 2% of her best speed. Results shows them for your route, under Why this route.</p>`;
}
// The wind's prevailing point, as in the table
function cond16(r) { let x = 0, y = 0; for (const p of r.pts) if (Number.isFinite(p.u)) { x -= p.u; y -= p.v; } return PT16[Math.round(((Math.atan2(x, y) * 180) / Math.PI + 360) / 22.5) % 16]; }
const PT16 = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
// Conditions along the way, one line each: wind, sea, current, weather, daylight.
function conditionsHTML(r) {
  const s = r.stats, P = r.pts.filter((p) => Number.isFinite(p.u));
  if (!P.length) return "";
  // prevailing wind direction: the mean of the from-directions weighted by speed, and how steady it is
  let sx = 0, sy = 0, sw = 0;
  for (const p of P) { const sp = Math.hypot(p.u, p.v), d = from(p.u, p.v) * Math.PI / 180; sx += Math.sin(d) * sp; sy += Math.cos(d) * sp; sw += sp; }
  const mean = (Math.atan2(sx, sy) * 180 / Math.PI + 360) % 360, steady = Math.hypot(sx, sy) / Math.max(1e-6, sw), pt16 = cond16(r);
  const ft = (m) => f1(m * 3.281);
  const hsMax = Math.max(0, ...P.map((p) => p.hs || 0));
  const vis = P.map((p) => p.vis).filter(Number.isFinite), rain = P.map((p) => p.prate).filter(Number.isFinite), temp = P.map((p) => p.t2m).filter(Number.isFinite), cloud = P.map((p) => p.tcc).filter(Number.isFinite);
  const fl = phaseH(P, "flood"), eb = phaseH(P, "ebb"), pcOf = (h) => Math.round((100 * h) / Math.max(0.01, s.hours)), ms = r.pts.reduce((a, p, i) => a + (i && p.motorSail ? (p.t - r.pts[i - 1].t) / 3600e3 : 0), 0);
  const p20 = P.map((p) => p.p20).filter(Number.isFinite), fog = P.map((p) => p.pfog1).filter(Number.isFinite);
  const w0 = placesOf(r)[0], fin = placesOf(r).at(-1), dOut = daylight(r.t0, w0.lat, w0.lon), dIn = daylight(r.t1, fin.lat, fin.lon), f = (t) => fmtT(t, { weekday: undefined });
  const rows = [
    ["Wind", `from the <b>${pt16}</b> (${f0(mean)}° true${steady < 0.6 ? ", shifting" : ""}), median <b>${f0(s.windP50)} kt</b> (Q1–Q3 ${f0(s.windP25)}–${f0(s.windP75)}), max ${f0(s.maxTws)}, gusts to <b>${f0(s.maxGust)} kt</b>`],
    ["Sailing", s.beatH + s.reachH + s.runH > 0.05 ? `beat ${pcOf(s.beatH)}%, reach ${pcOf(s.reachH)}%, run ${pcOf(s.runH)}% of the passage${s.kiteH > 0.05 ? `; asymmetric ${fmtDur(s.kiteH)}` : ""}${ms > 0.05 ? `; ${fmtDur(ms)} of the motoring is motor-sailing` : ""}` : `all ${s.holdH > 0.05 ? "motoring or waiting" : "motoring"}`],
    ["Sea", `chop up to ${ft(hsMax)} ft${s.steepH > 0.05 ? `; <span class="warn">steep for ${fmtDur(s.steepH)}</span>` : ""}${s.dangerH > 0 ? `; <span class="bad">dangerous for ${fmtDur(s.dangerH)}</span>` : ""}${s.steepH + s.dangerH < 0.05 ? " (no steep wind-against-current spells)" : ""}${swellRow(P)}`],
    ["Current", curGap(r) >= 0.99 ? '<span class="warn">no data: planned as if the water stood still</span>' : `strongest ${f1(s.maxCur)} kn; favorable ${fmtDur(s.fairH)}, unfavorable ${fmtDur(s.foulH)} (over ½ kn)${fl + eb ? `; mostly on the ${fl >= eb ? "flood" : "ebb"}` : ""}`],
    ["Weather", [vis.length ? `visibility ${Math.min(...vis) > 18 ? "10+ nm" : `down to ${f1(Math.min(...vis) * 0.54)} nm`}` : "", rain.length ? (Math.max(...rain) > 0.1 ? `rain up to ${f1(Math.max(...rain))} mm/h` : "dry") : "", temp.length ? `${f0(Math.min(...temp) * 9 / 5 + 32)}–${f0(Math.max(...temp) * 9 / 5 + 32)}°F` : "", cloud.length ? `cloud ${f0(Math.min(...cloud))}–${f0(Math.max(...cloud))}%` : ""].filter(Boolean).join(", ") || "<span class='hint'>no weather fields downloaded</span>"],
    ...(p20.length ? [["Chances (REFS)", `20+ kt nearby up to ${f0(Math.max(...p20))}%, fog (under 1 mile) up to ${f0(Math.max(...fog))}%`]] : []),
    ["Daylight", `sunrise ${f(dOut.rise)}, sunset ${f(dIn.set)}; ${twText({ civil: { dawn: dOut.civil?.dawn, dusk: dIn.civil?.dusk }, nautical: { dawn: dOut.nautical?.dawn, dusk: dIn.nautical?.dusk } }, f)}${r.t0 < dOut.rise || r.t0 > dOut.set ? `; <span class="warn">leaves ${inLight(r.t0, w0.lat, w0.lon)}</span>` : ""}${r.t1 < dIn.rise || r.t1 > dIn.set ? `; <span class="warn">arrives ${inLight(r.t1, fin.lat, fin.lon)} (${fmtT(r.t1)})</span>` : Number.isFinite(dIn.arriveBy) ? `; arrive by ${f(dIn.arriveBy)}: ${r.t1 <= dIn.arriveBy ? `<span class="good">arrives ${fmtDur((dIn.arriveBy - r.t1) / 3600e3)} before that</span>` : `<span class="warn">arrives ${fmtDur((r.t1 - dIn.arriveBy) / 3600e3)} after it</span>`}` : ""}`],
  ];
  rows.push(["Moon", moonText(r.t0, r.t1, fin.lat, fin.lon)]);
  return `<h4>Conditions along the way</h4><table class="data">${rows.map(([k, v]) => `<tr><td><b>${k}</b></td><td>${v}</td></tr>`).join("")}</table>`;
}
// "10 kt (Q1–Q3 8–12), gust 19": the median wind over the passage, its quartiles, the strongest gust
const windTxt = (s, short = false) => (Number.isFinite(s.windP50) ? `${f0(s.windP50)} kt <span class="hint">(Q1–Q3 ${f0(s.windP25)}–${f0(s.windP75)})</span>${short ? ", " : ", gust "}${f0(s.maxGust)}` : `gust ${f0(s.maxGust)} kt`);
const kpi = (v, l) => `<div class="kpi"><div class="v">${v}</div><div class="l">${l}</div></div>`;

function legsOf(r) {
  const S = r.simple, P = r.pts;
  const raw = S?.legs?.length ? S.legs : [{ kind: "leg", a: P[0], b: P.at(-1), motor: false, steer: null }];
  return raw.map((l, k) => {
    const a = l.a, b = l.b, { brg: crs, nm } = straight(a, b);
    const h = (b.t - a.t) / 3600e3;
    return { ...l, i: k + 1, crs, nm, h, sog: nm / Math.max(h, 1e-6) };
  });
}
// "~12 tacks, one every 8–31 min, up to 0.6 nm left and 0.9 nm right of the line"
const beatName = (l) => (l.down ? "downwind" : "beat"), turnsWord = (l, n = l.tacks) => `${l.down ? "gybe" : "tack"}${n === 1 ? "" : "s"}`;
// "2 of them beats (tack as the wind shifts, ~5 tacks), one downwind on both gybes (~2 gybes)"
function boardsText(legs) {
  const say = (B, one, many, tail) => B.length && `${B.length === 1 ? one : `${B.length} ${many}`} (${tail(B.reduce((a, l) => a + l.tacks, 0))})`, B = legs.filter((l) => l.kind === "beat");
  return [say(B.filter((l) => !l.down), "one a beat", "of them beats", (n) => `tack as the wind shifts, ~${n} ${n === 1 ? "tack" : "tacks"}`), say(B.filter((l) => l.down), "one downwind on either gybe", "downwind on either gybe", (n) => `gybe as the wind shifts, ~${n} ${n === 1 ? "gybe" : "gybes"}`)].filter(Boolean).join(", ");
}
function beatText(l) {
  const n = l.tacks ? `~${l.tacks} ${turnsWord(l)}` : "on one tack"; if (!l.zone || !l.boards) return n;
  const [a, b] = l.boards.map((m) => Math.max(1, Math.round(m))), [p, q] = l.zone.most.map((k) => f1(k / NM));
  return `${n}${l.tacks ? `, one every ${a === b ? a : `${a}–${b}`} min` : ""}, up to ${p} nm left and ${q} nm right of the route`;
}
// The wind over a leg: where it's from on average, its range and strongest gust; and the worst chop
function legWind(r, l) {
  if (r.noWind) return "–";
  const P = legPts(r.pts, l).filter((p) => p.u != null); if (!P.length) return "–";
  const w = P.map((p) => Math.hypot(p.u, p.v) * KT), d = from(P.reduce((a, p) => a + p.u, 0), P.reduce((a, p) => a + p.v, 0)), lo = f0(Math.min(...w)), hi = f0(Math.max(...w)), g = Math.max(...P.map((p) => p.g * KT));
  return `${COMPASS[Math.round(d / 22.5) % 16]} ${lo === hi ? lo : `${lo}–${hi}`} kt<br><span class="${g > +$("maxGust").value ? "bad" : ""}">gust ${f0(g)}</span>`;
}
function legChop(r, l) {
  if (r.noWind) return "–";
  const P = legPts(r.pts, l), h = Math.max(...P.map((p) => p.hs || 0)) * 3.281, k = Math.max(...P.map((p) => p.rating || 0));
  return `${f1(h)} ft${k >= 2 ? ' <b class="bad">dangerous</b>' : k >= 1 ? ' <span class="warn">steep</span>' : ""}`;
}
// The tack for a leg under sail, where it's the same one nearly all the way
function legTack(r, l) {
  const S = legPts(r.pts, l).filter((p) => !p.motor && p.twa != null).map((p) => (p.tk ? 0 : p.twa >= 0 ? 1 : -1)), s = S.reduce((a, q) => a + q, 0) / (S.length || 1);
  return !S.length ? "" : s > 0.8 ? ", stbd tack" : s < -0.8 ? ", port tack" : ", both tacks";
}
function renderLegs(r) {
  const L_ = legsOf(r), N = turnNames(r), T = turnsOf(r), end = L_.length;
  const what = (l) => l.kind === "hold" ? "wait for the tide or wind" : l.kind === "beat" ? `${beatName(l)}, ${beatText(l)}` : r.noWind ? "steady speed" : l.motor ? "motor" : `sail${legTack(r, l)}`;
  const tag = (k) => (k === 0 ? "Start" : k === end ? "Finish" : letter(k - 1)), nm = L_.reduce((a, l) => a + l.nm, 0);
  const cell = (k, p) => `<td class="wpt"><b>${tag(k)}</b> ${esc(N[k] ?? "")}<br><span class="hint">${latlon(p.lat, p.lon)}</span></td>`;
  // (a channel's many short bends in one row, to open: every one of them is still in the GPX file, on the chart and in print)
  const B = bends(L_), folds = {}, inBend = (k) => B.some((q) => k >= q.from && k <= q.to);
  for (const q of B) { const m = L_[Math.floor((q.from + q.to) / 2)].a; folds[q.from] = `<tr class="bends"><td>${q.from + 1}–${q.to + 1}</td><td class="wpt"><b>Follow the channel</b><br><span class="hint">${esc(landmark(m.lat, m.lon))}</span></td><td>${fmtT(L_[q.to].b.t)}</td><td></td><td class="two">${f1(q.nm)} nm<br><span class="hint">${fmtDur(q.h)}, ${f1(q.nm / Math.max(q.h, 1e-6))} kn</span></td><td colspan="6">${q.to - q.from + 1} short bends <button class="noprint" type="button" data-bends aria-expanded="false">Show each bend</button></td></tr>`; }
  $("tab-legs").innerHTML = `<table class="route${B.length ? " fold" : ""}"><tr><th>Leg</th><th>To waypoint</th><th>Arrive ${fmtT.zone()}</th><th title="The course made good; below it, the heading that holds it by compass, before deviation, with leeway and current allowed for">COG, CTS</th><th title="Along the leg; below, the time it takes and the speed made good over the ground">Distance</th><th>Wind</th><th>Current</th><th>Chop</th><th>How</th><th title="How far off the waypoint you pass if you hold that heading and never correct">If heading held</th><th title="The forecast that gave the wind on this leg">Forecast</th></tr>
  <tr><td></td>${cell(0, T[0])}<td>leave<br>${fmtT(r.t0)}</td><td colspan="8"></td></tr>
  ${L_.map((l, k) => `${folds[k] || ""}<tr${inBend(k) ? ' class="bend"' : ""}><td>${l.i}</td>${cell(k + 1, l.b)}<td>${fmtT(l.b.t)}</td><td class="two">${l.kind === "hold" ? "–" : `<span class="hint">COG</span> ${magOf(l.crs)}<br><span class="hint">CTS</span> ${l.kind === "beat" && l.steers ? l.steers.map(magOf).join(" / ") : l.kind === "beat" || l.steer == null ? "–" : magOf(l.steer)}`}</td><td class="two">${f1(l.nm)} nm<br><span class="hint">${fmtDur(l.h)}, ${f1(l.sog)} kn</span></td><td>${legWind(r, l)}</td><td class="two">${legCurrent(r, l).replace(/avorable /, "avorable<br>").replace("hindrance, ", "hindrance<br>")}</td><td>${legChop(r, l)}</td><td>${what(l)}${l.asSailed ? " (as sailed)" : ""}</td><td>${driftText(l, true)}</td><td>${legModel(r, l)}</td></tr>`).join("")}
  <tr class="sum"><td></td><td>In all</td><td></td><td></td><td class="two">${f1(nm)} nm<br><span class="hint">${fmtDur(r.stats.hours)}, ${f1(nm / r.stats.hours)} kn</span></td><td colspan="6"></td></tr></table>
  <p class="hint">Each row is the leg <b>to</b> that waypoint and what you meet on the way. The letters and numbers are on the chart, and the names go into the GPX file: "Cattle Pt 0.5 NW" is 0.5 nm north-west of Cattle Point.</p>
  <details class="hint"><summary>What the columns mean</summary>${r.straight ? `<b>COG</b> is the course made good over the ground and <b>CTS</b>, the course to steer, the average heading that holds it against leeway and current, both °${north.mark} (${north.word}; variation ${MAGVAR}°E). <b>Wind</b> is where it's from on average, its range and the strongest gust. <b>If heading held</b>: how far off the waypoint you pass, and on which side, if you hold that one heading and never correct (Drift on the chart). A beat is one leg: tack as the wind shifts, inside the shaded band on the chart; <b>CTS</b> then gives the average heading on each tack. Its boards last half an hour, or less where the clear water is narrower.` : `Legs run within 0.5 nm of the optimal track and are at least 1.5 nm long. <b>COG</b>, the course over the ground, and <b>CTS</b>, the course to steer, are °${north.mark} (${north.word}; variation ${MAGVAR}°E). A beat is one leg: tack as the wind shifts.`}</details>`;
  for (const b of $("tab-legs").querySelectorAll("[data-bends]")) b.onclick = () => { const on = !$("tab-legs").querySelector("table.route").classList.toggle("fold"); for (const x of $("tab-legs").querySelectorAll("[data-bends]")) { x.textContent = on ? "Hide the bends" : "Show each bend"; x.setAttribute("aria-expanded", on); } };
  $("legchoice").innerHTML = legsChoice(r) + (lineOf(r)?.length > 1 ? '<p class="noprint"><button data-edit="again">Move or add waypoints on the chart</button></p>' : "");
  { const b = $("legchoice").querySelector("[data-edit]"); if (b) b.onclick = editRoute; }
  for (const b of $("legchoice").querySelectorAll("[data-legs]")) b.onclick = () => useLegs(+b.dataset.legs);
  const go = $("legsTest"); if (go) go.onclick = legsTest;
}
// The wind model(s) behind a leg
// (a short leg may hold no track point: then the point nearest its middle)
const legPts = (P, l) => { const q = P.filter((p) => p.t > l.a.t && p.t <= l.b.t && !p.hold); return q.length ? q : [at(P, (l.a.t + l.b.t) / 2)]; };
function legModel(r, l) {
  const P = legPts(r.pts, l), n = {};
  for (const p of P) { const k = (p.src || "").replace(/ \(member \d+\)/, ""); n[k] = (n[k] || 0) + 1; }
  return Object.keys(n).map((k) => `<span class="hint"><i class="dot" style="background:${modelCol(k)}"></i>${esc(k)}</span>`).join(" ") || "–";
}
// The current over a leg: its mean along the leg's course (+ with you) and the tide's phase most of the way.
function legCurrent(r, l) {
  const P = legPts(r.simple?.pts || r.pts, l);
  const kx = 111.32 * Math.cos(((l.a.lat + l.b.lat) / 2) * Math.PI / 180), dx = (l.b.lon - l.a.lon) * kx, dy = (l.b.lat - l.a.lat) * 110.574, d = Math.hypot(dx, dy) || 1;
  if (P.every((p) => p.noCur)) return '<span class="warn">no data</span>';
  const along = P.reduce((a, p) => a + ((p.cu || 0) * dx + (p.cv || 0) * dy) / d, 0) / P.length * KT;
  const ph = {}; for (const p of P) if (p.curPhase && p.curPhase !== "slack") ph[p.curPhase] = (ph[p.curPhase] || 0) + 1;
  const main = Object.entries(ph).sort((a, b) => b[1] - a[1])[0]?.[0];
  const eff = Math.abs(along) < 0.25 ? "neutral" : along > 0 ? `<span class="good">favorable +${f1(along)} kn</span>` : `<span class="bad">unfavorable ${f1(along)} kn</span>`;
  return `${eff}${main ? `, ${main}` : ""}`;
}
// "; swell up to 6 ft from the NW, 14 s; whole sea up to 8 ft"
function swellRow(P) {
  const Q = P.filter((p) => p.sea != null); if (!Q.length) return "";
  const s = Q.reduce((a, p) => ((p.sh || 0) > (a.sh || 0) ? p : a), Q[0]);
  return `; swell up to <b>${f1((s.sh || 0) * 3.281)} ft</b>${s.sh > 0.05 ? ` from the ${COMPASS[Math.round(s.sd / 22.5) % 16]}, ${f0(s.sp)} s` : ""}; whole sea up to <b>${f1(Math.max(...Q.map((p) => p.sea)) * 3.281)} ft</b>`;
}
function hourly(r) {
  const out = [], pts = r.pts;
  for (let t = pts[0].t; t <= pts.at(-1).t; t += 3600e3) out.push(t === pts[0].t ? { ...at(pts, t + 1000), t } : at(pts, t));       // (the first row: what to steer on leaving)
  if (out.at(-1).t !== pts.at(-1).t) out.push(pts.at(-1));
  return out;
}
// The legs sailed from one hourly row to the next: [the one at that time, any that start before the next row]
function hourLegs(r, rows) {
  const L = r.simple?.legs?.length ? legsOf(r) : [];
  return rows.map((p, k) => { const now = L.find((l) => p.t < l.b.t - 1000) || L.at(-1); return now ? [now.i, ...L.filter((l) => l.i > now.i && l.a.t < (rows[k + 1]?.t ?? p.t)).map((l) => l.i)] : []; });
}
// "52°F, cloudy, light rain" from the forecast's temperature, cloud cover and rain rate
function weatherText(p) {
  const sky = p.tcc == null ? "" : p.tcc < 15 ? "clear" : p.tcc < 50 ? "some cloud" : p.tcc < 85 ? "mostly cloudy" : "overcast", rain = p.prate == null || p.prate < 0.1 ? "" : p.prate < 1 ? "light rain" : p.prate < 4 ? "rain" : "heavy rain";
  return [p.t2m == null ? "" : `${f0(p.t2m * 9 / 5 + 32)}°F`, sky, rain && `<b>${rain}</b>`, p.ltng > 0.05 ? '<b class="bad">lightning</b>' : ""].filter(Boolean).join(", ") || "–";
}
function renderHourly(r) {
  const H_ = hourly(r), LG = hourLegs(r, H_), RL = legsOf(r), rows = H_.map((p, k) => ({ p, lg: LG[k], m: motion(r, p, RL) })), nav = (g) => ({ m }) => (m ? g(m) : "–");
  // [heading, what a cell holds, its explanation, whether it's one of the extra columns]
  const C = [
    ["Time", ({ p }) => fmtT(p.t)],
    ["Leg", ({ lg }) => (lg.length ? `<b>${lg[0]}</b>${lg.length > 1 ? ` <span class="hint">then ${lg.slice(1).join(", ")}</span>` : ""}` : "–")],
    ["Position", ({ p }) => latlon(p.lat, p.lon), "", 1],
    ["Mode", ({ p, m }) => (p.hold ? "wait" : p.motor ? "motor" : `sail${m?.tack ? `, ${m.tack}` : ""}`), "Under sail, with the tack: stbd has the wind from starboard"],
    ["CTS", nav((m) => m.steer), "Course to steer by compass before deviation: where the bow points, leeway and current allowed for"],
    ["COG", nav((m) => m.cog), "Course over the ground"], ["SOG", nav((m) => m.sog), "Speed over the ground, kn"], ["STW", nav((m) => m.stw), "Speed through the water, kn"],
    ["Leeway", nav((m) => m.lee), "How far she slides to leeward of where she points"], ["VMG", nav((m) => f1(m.vmg)), "Speed made good over the ground along the leg, kn, tacks counted"],
    ["VMG to wind", nav((m) => windVmg(m.wind)), "Speed through the water straight up or down wind, kn, under sail", 1],
    ["Wind from", ({ p }) => `${dir(from(p.u, p.v))} ${f0(Math.hypot(p.u, p.v) * KT)}`, "Where it's from and its speed, kt"], ["Gust", ({ p }) => (p.g * KT > +$("maxGust").value ? `<b class="bad">${f0(p.g * KT)}</b>` : f0(p.g * KT)), "kt"],
    ["TWS, TWA", nav((m) => `${m.tws} kt, ${m.twa}`), "True wind over the water: its speed and its angle off the bow, P port or S starboard"], ["AWS, AWA", nav((m) => `${m.aws} kt, ${m.awa}`), "Apparent wind, as felt on board: its speed and its angle off the bow, P port or S starboard"], ["AW gust", nav((m) => m.awg ?? "–"), "Apparent wind in the gusts, kt: worked out from the forecast gust at the same heading and boat speed"],
    ["Current", ({ p }) => curText(p, true)], ["Chop", ({ p }) => `${f1((p.hs || 0) * 3.281)} ft${p.rating >= 2 ? " ⚠" : ""}`],
    ...(REGION.swellModel ? [["Swell", ({ p }) => swellText(p)], ["Sea", ({ p }) => (p.sea == null ? "–" : `${f1(p.sea * 3.281)} ft`), "Chop and swell together", 1]] : []),
    ["Weather", ({ p }) => weatherText(p), "Air temperature, cloud and rain"], ["Vis", ({ p }) => (p.vis == null ? "–" : p.vis > 18 ? "10+" : f1(p.vis * 0.54)), "Visibility, nm"],
    ["Rain", ({ p }) => (p.prate == null ? "–" : f1(p.prate)), "mm an hour", 1], ["hPa", ({ p }) => f0(p.mslp), "Pressure at sea level", 1],
    ["20+ kt", ({ p }) => (p.p20 == null ? "–" : f0(p.p20) + "%"), "The chance of 20+ kt somewhere nearby (REFS)"], ["Fog", ({ p }) => (p.pfog1 == null ? "–" : f0(p.pfog1) + "%"), "The chance of under a mile's visibility (REFS)"],
    ["Forecast", ({ p }) => `<span class="hint">${esc(p.src || "")}</span>`, "The run that gave the wind", 1],
  ].filter((c) => !r.noWind || ["Time", "Leg", "Position", "CTS", "COG", "SOG", "STW", "VMG", "Current"].includes(c[0])), x = (c) => (c[3] ? ' class="x"' : "");
  $("tab-hourly").innerHTML = `<label class="check noprint"><input type="checkbox" id="allCols"${state.allCols ? " checked" : ""}> All columns <span class="hint">position, VMG to wind, pressure, forecast run</span></label>
  <table class="hourly${state.allCols ? " all" : ""}"><tr>${C.map((c) => `<th${x(c)}${c[2] ? ` title="${esc(c[2])}"` : ""}>${c[0]}${c[0] === "Time" ? ` ${fmtT.zone()}` : ""}</th>`).join("")}</tr>
  ${rows.map((q) => `<tr>${C.map((c) => `<td${x(c)}>${c[1](q)}</td>`).join("")}</tr>`).join("")}</table>
  <p class="hint"><b>CTS</b> is the course to steer (°${north.mark}, ${north.word}, variation ${MAGVAR}°E; your compass's deviation isn't in it): where the bow points, with leeway and current already allowed for. <b>COG</b> is where she actually goes (°${north.mark}). On a beat both tacks are given, the longer first. <b>VMG</b> is progress along the leg. Wind directions are where it comes from, °${north.mark} too. <b>TWS, TWA</b> and <b>AWS, AWA</b> are the true and apparent wind as your instruments would show them, with the angle off the bow to port (P) or starboard (S). They are for 10 m up, the height of the forecast's wind.</p>
  <p class="hint"><b>20+ kt</b>: the chance of it somewhere nearby. <b>Fog</b>: the chance of under a mile's visibility. Both are from the REFS ensemble. ${noChances(H_)}</p>`;
  $("allCols").onchange = (e) => { state.allCols = e.target.checked; $("tab-hourly").querySelector("table").classList.toggle("all", state.allCols); };
}
function renderSweep() {
  const S = state.sweep, best = bestDeparture();
  $("tab-departures").innerHTML = `<p class="hint">Click a row to plan that departure in full. Best by: ${$("swBy").selectedOptions[0].text.toLowerCase()}.${S.ties?.size ? " Departures marked “about as good” are within 10 minutes of the best and no rougher, closer than a forecast can tell apart: choose among them by what suits you." : ""}${S.dark || S.late ? ` Left out by your daylight settings: ${[S.dark && `${S.dark} before sunrise`, S.late && `${S.late} too late to arrive in daylight`].filter(Boolean).join(", ")}.` : ""}</p>
  ${S.rows.some((q) => q?.full) ? `<p class="hint">A departure you've planned in full shows that plan's figures. The others come from a quicker search, and can shift a little when planned: most of all the engine hours, where sailing and motoring are about as quick.</p>` : ""}
  <table><tr><th>Depart ${fmtT.zone()}</th><th>Arrive ${fmtT.zone()}</th><th>Passage</th><th>Motor</th><th>Wait</th><th>Wind: median (Q1–Q3), max gust</th><th>Foul current</th><th>Steep chop</th><th>Comfort</th><th></th></tr>
  ${S.rows.map((r, i) => !r?.ok ? `<tr><td>${fmtT(S.deps[i])}</td><td colspan="9" class="hint">${esc(r?.reason || "failed")}</td></tr>` :
    `<tr class="click ${r === best ? "best" : ""} ${state.result?.ok && state.result.t0 === S.deps[i] ? "current" : ""}" data-dep="${S.deps[i]}"><td>${fmtT(r.t0)}</td><td>${fmtT(r.t1)}</td><td>${fmtDur(r.stats.hours)}</td><td>${fmtDur(r.stats.motorH)}</td><td>${fmtDur(r.stats.holdH)}</td><td>${windTxt(r.stats, true)} kt</td><td>${fmtDur(r.stats.foulH)}</td><td>${fmtDur(r.stats.steepH + r.stats.dangerH)}</td><td>${f1(comfort(r.stats))}</td><td>${r === best ? "★ best" : S.ties?.has(r) ? "≈ about as good" : ""}</td></tr>`).join("")}</table>`;
  rowsDo(document.querySelectorAll("#tab-departures tr[data-dep]"), (tr) => {
    const r = state.sweep.rows[state.sweep.deps.indexOf(+tr.dataset.dep)];
    state.knownEnd = r?.ok ? { t0: r.t0, t1: r.t1 } : null;
    $("depart").value = localInput(+tr.dataset.dep); save(); plan();
  });
}
function drawSweepTracks() {
  const g = state.layers.alt; g.clearLayers(); const r = bestDeparture();
  if (r?.track) L.polyline(r.track.map((p) => [p[0], p[1]]), { color: "#2e7d4f", weight: 3, opacity: 0.9 }).bindTooltip(`Best: depart ${fmtT(r.t0)}, ${fmtDur(r.stats.hours)}`).addTo(g);
}
// d: the plan kept as it is and sailed in the changed conditions, against the same in the forecast as it stands (min).
// gain: what planning again for them would save (min; under 3: nothing worth having). dev: how far that new route runs from the plan (nm).
function sensRows() {
  const B = state.sensBase, dur = (r) => (r.t1 - r.t0) / 60e3;
  return state.sens.map((s) => { const F = s.r?.fixedRun, O = s.r?.ownRun; return { ...s, F, d: F?.ok && B?.ok ? dur(F) - dur(B) : null, gain: F?.ok && O?.ok ? dur(F) - dur(O) : null, dev: s.r?.ok ? trackDev(s.r.track, state.result.pts) : null }; });
}
// What the skipper chooses, apart from what the forecast (or the boat) can get wrong
const CHOICE = ["Departure", "Motor rules", "Polar"];
function renderSens() {
  const all = sensRows(), rows = all.filter((r) => !CHOICE.includes(r.group)), own = all.filter((r) => CHOICE.includes(r.group)), B = state.sensBase, groups = {};
  const sg = (d) => `${Math.round(d) < 0 ? "−" : "+"}${Math.abs(Math.round(d))} min`, tone = (d) => (Math.abs(d) > 60 ? "bad" : Math.abs(d) > 20 ? "warn" : "");
  for (const r of rows) if (r.d != null) (groups[r.group] ||= []).push(Math.abs(r.d));
  const most = Object.entries(groups).sort((a, b) => Math.max(...b[1]) - Math.max(...a[1]))[0], worth = rows.filter((r) => r.gain >= 10 && r.dev > 0.5).sort((a, b) => b.gain - a.gain)[0], big = rows.filter((r) => r.d != null && Math.abs(r.d) >= 1);
  const failed = (r) => esc(r.F?.reason || r.r?.reason || "failed");
  $("tab-sensitivity").innerHTML = `<p>${most ? `If the forecast is wrong, this plan's time depends most on the <b>${most[0] === "Boat" ? "boat's speed" : most[0].toLowerCase()}</b> (up to ${Math.round(Math.max(...most[1]))} min). ` : ""}${worth ? `The one most worth re-planning for: <b>${esc(worth.group.toLowerCase())}, ${esc(worth.label)}</b> (${Math.round(worth.gain)} min saved by another route).` : "None of these makes another route much better: the way to go stays the same."}</p>
  <h4>If the forecast or the boat's speed is off</h4>
  ${big.length > 1 ? laterSooner(big.map((r) => ({ label: `${r.group}: ${r.label}`, d: r.d }))) : ""}
  <p class="hint">Minutes sooner or later, sailing <b>the same plan</b>. "Re-planning saves" is how much sooner the best route for the changed conditions would get there, and how far it runs from the plan on average. Lighter wind can arrive sooner where your motor rules then run the engine more: compare the motor hours.</p>
  <table><tr><th>What</th><th>Change</th><th>Arrive ${fmtT.zone()}</th><th>Same plan takes</th><th>Passage</th><th>Motor</th><th>Wind</th><th>Re-planning saves</th></tr>
  <tr class="best"><td>Plan</td><td>as forecast</td><td>${B?.ok ? fmtT(B.t1) : "–"}</td><td>–</td><td>${fmtDur(B?.stats?.hours)}</td><td>${fmtDur(B?.stats?.motorH)}</td><td>${B?.ok ? windTxt(B.stats, true) : ""}</td><td>–</td></tr>
  ${rows.map((r) => `<tr><td>${r.group}</td><td>${esc(r.label)}</td>${r.F?.ok ? `<td>${fmtT(r.F.t1)}</td><td class="${tone(r.d)}">${sg(r.d)}</td><td>${fmtDur(r.F.stats.hours)}</td><td>${fmtDur(r.F.stats.motorH)}</td><td>${windTxt(r.F.stats, true)}</td><td>${r.gain == null ? `<span class="hint">${esc(r.r?.reason || "–")}</span>` : r.gain < 3 ? '<span class="hint">nothing</span>' : `${Math.round(r.gain)} min <span class="hint">(${f1(r.dev)} nm away)</span>`}</td>` : `<td colspan="6" class="hint">${failed(r)}</td>`}</tr>`).join("")}</table>
  ${own.length ? `<h4>If you choose differently</h4><p class="hint">Another departure, engine rule or polar, each <b>planned again</b> for it: what you'd get, not a risk to this plan.</p>
  <table><tr><th>What</th><th>Choice</th><th>Arrive ${fmtT.zone()}</th><th>Passage</th><th>Against this plan</th><th>Motor</th><th>Wind</th></tr>
  ${own.map((r) => { const O = r.r?.ownRun; return `<tr><td>${r.group}</td><td>${esc(r.label)}</td>${O?.ok ? `<td>${fmtT(O.t1)}</td><td>${fmtDur(O.stats.hours)}</td><td>${B?.ok ? sg((O.t1 - O.t0 - (B.t1 - B.t0)) / 60e3) : "–"}</td><td>${fmtDur(O.stats.motorH)}</td><td>${windTxt(O.stats, true)}</td>` : `<td colspan="5" class="hint">${esc(O?.reason || r.r?.reason || "no route")}</td>`}</tr>`; }).join("")}</table>` : ""}${dataUsedHTML(state.result, { title: "Data the plan and every row used" })}`;
}
function trackDev(track, pts) {
  if (!track?.length) return null;
  let s = 0;
  for (const [la, lo] of track) { let m = Infinity; for (const p of pts) { const d = Math.hypot((p.lat - la) * 60, (p.lon - lo) * 60 * Math.cos(la * Math.PI / 180)); if (d < m) m = d; } s += m; }
  return s / track.length;
}
// What the charts say of the water the plan crosses
const ftm = (dm) => `${Math.round((dm / 10) * FT)} ft (${(dm / 10).toFixed(1)} m)`;
function chartedNotes(r, notes, cav) {
  // (own: a line drawn or moved by hand. The router's limits didn't shape it, so none of them may be claimed for it.)
  const c = r.charted, z = zonesOn().length, A = r.areas, own = !!r.edited; if (!c) return;
  if (own) cav.push(`<span class="warn"><b>You drew this line, so nothing kept it off</b> shallow water, rocks, closed areas${z ? ", your no-go zones" : ""} or the wrong side of a mark.</span> ${r.edited.checked ? "Each leg was checked against the charts, and what was found is listed. Look along it on the chart yourself too." : "The charts couldn't be loaded to check it: look along every leg yourself."}`);
  if (!A && !c.model) cav.push("The charted closed areas couldn't be loaded: look for them on the chart.");
  else if (A) {
    if (!own && !A.only && $("closedAreas").checked) notes.push("Keeps out of the closed areas on NOAA's charts it knows: naval and security zones, reserves with no entry, and fish and shellfish farms.");
    // (each time it goes through one: the ship lanes up the Sound are crossed more than once)
    const by = new Map(); for (const a of A.on) by.set(a.name, [...(by.get(a.name) || []), a]);
    for (const [name, V] of by) if (name === "Ship lanes") cav.push(`It goes through the ship lanes ${V.length === 1 ? "once" : V.length === 2 ? "twice" : `${V.length} times`}: ${esc(V[0].why)} (${esc(V[0].rule)}).${placeList(V.map((a) => `${goTo(a, `${a.t == null ? "" : `${fmtT(a.t)}, `}${esc(landmark(a.lat, a.lon)) || latlon(a.lat, a.lon)}`, "Into the ship lanes", a.t, a.t1)}, ${a.nm < 0.1 ? "a corner" : `${f1(a.nm)} nm${a.t == null || a.t1 - a.t < 60e3 ? "" : `, ${fmtDur((a.t1 - a.t) / 36e5)}`} in them`}`))}`);
    if (A.only && !by.size) notes.push("Crosses no ship lanes that NOAA's charts show. They end at about 49°05′N: look for the lanes off Vancouver on the Canadian chart.");
    for (const [name, [a, ...more]] of by) if (name !== "Ship lanes") cav.push((a.level === "closed" ? `<span class="warn">It crosses a closed area: ${goTo(a, esc(a.name), a.name, null, { lat: a.lat1, lon: a.lon1 })}, ${esc(a.why)} (${esc(a.rule)}).</span>` : `It crosses ${/^[A-Z][a-z]+ [a-z]/.test(a.name) && !a.name.startsWith("Navy") && !a.name.startsWith("Bangor") ? `a ${goTo(a, esc(a.name[0].toLowerCase() + a.name.slice(1)), a.name, null, { lat: a.lat1, lon: a.lon1 })}` : goTo(a, esc(a.name), a.name, null, { lat: a.lat1, lon: a.lon1 })}: ${esc(a.why)} (${esc(a.rule)}).`) + (more.length ? ` Again at ${more.map((b) => goTo(b, b.t == null ? esc(landmark(b.lat, b.lon)) || latlon(b.lat, b.lon) : fmtT(b.t), name, b.t, b.t1)).join(", ")}.` : ""));
    if (A.only && by.size) cav.push("Ship lanes here are from NOAA's charts, which end at about 49°05′N: look for the lanes off Vancouver on the Canadian chart.");
  }
  if (c.none) return void cav.push(`<span class="warn">The charted depths couldn't be loaded: this plan knows only land from water. Check every leg on the chart.</span>`);
  if (c.model) {
    // no chart to go by here: an elevation model, and rocks as mapped by volunteers
    cav.push(`<span class="warn"><b>The depths here are estimates, not a chart's.</b> They're from ${esc(c.on)} (90 m, 2013), with rocks and reefs as mapped in OpenStreetMap. Some rocks aren't in it. Check every leg on the Canadian chart.</span>`);
    if (!A || A.only) cav.push("Closed areas, whale sanctuaries and bridges aren't checked here: look for them on the chart and in Sailing Directions.");
  }
  const chd = c.model ? "estimated" : "charted";
  if (own) { /* said above */ } else if (c.dm) notes.push(`Keeps to water ${chd} ${ftm(c.dm)} or deeper, and at least 0.05 nm off ${c.model ? "mapped" : "charted"} rocks, wrecks and obstructions with less over them${c.opened.length ? ", except as below" : ""}${z ? `; and out of ${z === 1 ? "your no-go zone" : `your ${z} no-go zones`}` : ""}.`);
  else { cav.push(`<span class="warn">No depth limit is set: shallow water and charted dangers are not avoided.</span>`); if (z) notes.push(`Keeps out of ${z === 1 ? "your no-go zone" : `your ${z} no-go zones`}.`); }
  if (c.opened.length) cav.push(`<span class="warn">${own ? "It crosses" : "There's no way without crossing"} water ${chd} under ${ftm(c.dm)}, or by a danger. Check the channel and the tide at each:</span>${placeList(c.opened.map((o) => `${goTo(o, esc(landmark(o.lat, o.lon)) || latlon(o.lat, o.lon), `Under ${ftm(c.dm)}, or by a danger`)} (${f1(Math.max(0.1, o.nm))} nm)`))}`);
  { const deep = c.deep || c.ways?.filter((w) => w.least == null) || []; if (deep.length) cav.push(`<span class="warn">Goes through ${deep.map((w) => goTo(w, esc(w.name), w.name)).join(" and ")}, too narrow for the depths used here. It's taken as deep enough because boats and ships use it: read the depth, the rocks and slack water off the chart and Sailing Directions.</span>`); c.ways = c.ways?.filter((w) => w.least != null); if (deep.length) c.deep = deep; }
  if (c.ways?.length) notes.push(own ? `Goes through ${c.ways.map((w) => `${esc(w.name)} (depth areas from ${ftm(w.least)})`).join(" and ")}: your route, not the channel's own. Steer by the marks and the chart there.` : `Follows the charted channel at ${c.ways.map((w) => `${esc(w.name)} (depth areas from ${ftm(w.least)})`).join(" and ")}. The route runs down it, bend for bend: steer by the marks and the chart there.`);
  if (r.built?.length) cav.push(`<span class="warn">It touches the charted shoreline, a pier or a breakwater, and no way round was found. Look there on the chart before you steer it:</span>${placeList(r.built.map((m) => goTo(m, m.shore ? "Shoreline" : "Pier or breakwater", `${m.shore ? "Shoreline" : "Pier or breakwater"} on the route`)))}`);
  if (c.marks?.length) cav.push(`<span class="warn">It leaves ${c.marks.length === 1 ? "a numbered mark" : `${c.marks.length} numbered marks`} on the wrong side. Read the chart there and steer by the marks:</span>${placeList(c.marks.map((m) => goTo(m, esc(m.name), `${m.name}: on the wrong side`)))}`);
  else if (c.marked) notes.push("Every numbered channel mark it passes is on its proper side, as far as the numbers on NOAA's charts tell which that is.");
  if (!own) for (const o of c.round) cav.push(`${r.asked?.length > 2 ? `Part ${o.leg} goes` : "It goes"} ${f0(o.nm)} nm farther to stay in that depth: a lower limit would open a shorter way.`);
  if (c.near.length) cav.push(`<span class="warn">${c.model ? "Rocks and reefs mapped" : "Charted dangers"} within 0.1 nm of the route: ${c.count}${c.count > c.near.length ? `, the nearest ${c.near.length} of them here` : ""}, in the order you pass them.</span>${placeList(c.near.map((h) => `${goTo(h, KINDS[h.kind], `${KINDS[h.kind]}${h.dm == null ? "" : `, ${ftm(h.dm)} over it`}`)}${h.dm == null ? " (awash, dries or depth unknown)" : `, ${ftm(h.dm)} over it`}, ${(+h.nm).toFixed(2)} nm to ${h.side < 0 ? "port" : "starboard"}, ${esc(landmark(h.lat, h.lon)) || latlon(h.lat, h.lon)}`))}`);
  if (c.blindNm > 0.5) cav.push(`<span class="warn">${c.blind ? goTo(c.blind, `${f0(c.blindNm)} nm`, "No charted depths from here") : `${f0(c.blindNm)} nm`} of it is over water with no ${c.model ? "" : "NOAA "}depths here${c.model ? "" : " (Canadian waters, or beyond the charts used)"}: nothing is avoided there but land.</span>`);
  if (!c.model) cav.push(`Depths and dangers are from NOAA's electronic charts of ${esc(c.on)}, on a 200 m grid, at the chart's low-water datum: the tide isn't added, and the lowest tides are ${REGION.domain === "hi" ? "under 1 ft" : "up to 4 ft"} below it.`);
}
// The bridges and wires the plan passes under, with the tide as it is then. The tide is asked for once a station and passage; until it's here, or if it can't be had, room is counted at mean high water.
// → [{c (the crossing), st, H, level, u: {room, clear, state}}], or null until the list is here. Asks for the tide, and draws the Summary again when it comes
function bridgesOn(q) {
  const B = state.bridges, r = state.result; if (!B || !q?.ok) return null;
  const line = legsOf(q).flatMap((l, i) => (i ? [l.b] : [l.a, l.b])), mast = +$("airFt").value / FT, T = (state.tides ||= new Map());
  return crossings(B.list, line.length ? line : q.pts).map((c) => {
    const st = B.stations[c.tide], key = `${c.tide} ${new Date(q.t0).toISOString().slice(0, 10)} ${new Date(q.t1).toISOString().slice(0, 10)}`; let H = st ? T.get(key) : null;
    if (st && !H) { H = { wait: true }; T.set(key, H); fetchHilo(c.tide, q.t0, q.t1).then((v) => T.set(key, { v }), () => T.set(key, { none: true })).then(() => { if (state.result === r) renderSummary(r); if (T.get(key).none) setTimeout(() => { T.delete(key); if (state.result === r && (r.tideTries = (r.tideTries || 0) + 1) < 6) renderSummary(r); }, 60000); }); }      // (NOAA's server has bad minutes: asked again each minute, five times)
    const level = H?.v ? highNear(H.v, c.t) : null; return { c, st, H, level, u: under(c, mast, level ?? highest(st?.mhw), st?.mhw) };
  });
}
const byWhere = (c) => { const w = landmark(c.lat, c.lon) || latlon(c.lat, c.lon); return /^\d.* of /.test(w) ? w : `by ${w.replace(/^off /, "")}`; };      // ("by Deception Pass", "0.4 nm W of Goat Island")
const bridgeName = (c) => esc(c.name) || `${c.kind === "wire" ? "the overhead wires" : "the bridge"} ${esc(byWhere(c))}`;
// Where she can't pass: said at the top, and no other way through is offered with one on it
const misfits = (q) => (bridgesOn(q) || []).filter(({ u }) => u.state === "bad" || u.state === "wall");
const misfitText = ({ c, u, level }) => (u.state === "wall" ? `the route crosses the floating part of ${bridgeName(c)}, where nothing can pass` : `${bridgeName(c)} leaves ${floorFt(u.clear)} ft ${level == null ? "at the year's highest tides" : `about ${fmtT(c.t)}`}, ${Math.ceil(-u.room * FT)} ft too low for your ${$("airFt").value} ft mast`);
// Every bridge and wire on the way, with the clearance worked out for when she's there
function bridgesHTML(r) {
  const Q = bridgesOn(r); if (!Q?.length) return ""; const mast = +$("airFt").value, ft = (m) => `${floorFt(m)} ft`;
  return `<h4>Bridges and wires on the way</h4><table class="data"><tr><th>Where</th><th>You pass</th><th title="With the tide as predicted then: the least within half an hour of passing">Clearance then</th><th>Over your mast</th><th title="Above mean high water">Charted</th><th class="noprint"></th></tr>${Q.map(({ c, H, level, u }) => `<tr><td>${esc(c.name) || `${c.kind === "wire" ? "Wires" : "Bridge"} ${esc(byWhere(c))}`}</td><td>${fmtT(c.t)}</td><td><b>${c.float ? "none" : c.clr == null ? "not charted" : ft(u.clear)}</b>${c.clr != null && level == null ? `<br><span class="hint">${H?.wait ? "getting the tide…" : c.tide ? "at the year's highest tides" : "no tide there"}</span>` : ""}${c.opens ? '<br><span class="hint">shut; it opens</span>' : ""}</td><td>${!mast ? "–" : u.room == null ? "–" : u.room < 0 ? `<span class="bad">${Math.ceil(-u.room * FT)} ft too low</span>` : `<span class="${u.state === "tight" ? "warn" : ""}">${ft(u.room)}</span>`}</td><td>${c.clr == null ? "–" : ft(c.clr)}</td><td class="noprint"><button type="button" data-bridge="${c.lat},${c.lon}">Graph</button></td></tr>`).join("")}</table>${mast ? "" : '<p class="hint">Put your mast height in Limits to see the room over it.</p>'}`;
}
function bridgeNotes(r, notes, cav) {
  const B = state.bridges; if (B === undefined) return void state.nogo.charts().then((R) => { state.bridges = R.bridges || null; if (state.result === r) renderSummary(r); }, () => { state.bridges = null; });
  if (!B) return void (r.charted?.model || cav.push("The list of bridges couldn't be loaded: look for them on the chart."));
  const ft = floorFt;
  for (const { c, st, H, level, u } of bridgesOn(r) || []) {
    const what = c.kind === "wire" ? "Overhead wires" : "A bridge", where = goTo(c, esc(c.name) || `${what} ${esc(byWhere(c))}`, c.name || what), over = level == null ? null : level - st.mhw;
    const tide = !st ? "no tide there" : over == null ? `${ft(u.clear ?? 0)} ft at the year's highest tides, ${H?.wait ? "until the tide for that hour is here" : "as NOAA's tide for that hour couldn't be had"}` : `${ft(u.clear)} ft within half an hour of ${fmtT(c.t)}, the highest tide then being ${Math.abs(over * FT).toFixed(1)} ft ${over > 0 ? "above" : "below"} mean high water by NOAA's prediction for ${esc(st.name)}`;
    const said = c.clr == null ? "" : `charted ${ft(c.clr)} ft${c.opens ? " shut" : ""}${c.open != null ? `, ${ft(c.open)} ft open` : ""} (${tide})`, low = c.beside != null ? ` A span beside it is lower, ${ft(c.beside)} ft: be sure which you're under.` : "", spare = u.room == null ? "" : `${Math.abs(Math.floor(u.room * FT))} ft`;
    const steer = c.via ? ` Pass it at ${latlon(c.via.lat, c.via.lon)}: the route is drawn on a 200 m grid, and the bridge floats either side.` : "";
    if (u.state === "wall") { cav.push(`<span class="bad">${where}: the route crosses its floating part, where nothing can pass.</span>${c.ways.length ? ` The ways through: ${c.ways.map((w) => `${w.opens ? "the part that opens" : `a span charted ${ft(w.clr)} ft`} at ${latlon(w.lat, w.lon)}`).join("; ")}.` : ""}`); continue; }
    if (u.state === "unknown") cav.push(`<span class="warn">${where}: passes under it, and no clearance is in NOAA's data. Look it up before you go.</span>${low}${steer}`);
    else if (u.state === "unasked") cav.push(`${where}: passes under it, ${said}. Put your mast height in Limits to have it checked.${low}${steer}`);
    else if (u.state === "bad") cav.push(`<span class="bad">${where}: she doesn't fit.</span> <span class="warn">It's ${said}, ${spare} too low for a ${$("airFt").value} ft mast.</span>${low}${steer}`);
    else if (u.state === "opens") cav.push(`<span class="warn">${where} has to open for you: ${said || "no clearance is in NOAA's data"}.</span> Check its hours and how to call it in the Coast Pilot.${low}${steer}`);
    else if (u.state === "tight") cav.push(`<span class="warn">${where}: only ${spare} over the mast, ${said}.</span>${low}${steer}`);
    else if (low || steer) notes.push(`${where}: ${spare} over the mast, ${said}.${low}${steer}`);      // (the rest are in the table of bridges)
  }
}
// ---- the Coast Guard's notices (notices.js). The local app fetches them through its helper; the iPhone app when asked, and keeps them; the website has a copy from the day it was published, and
// when asked fetches newer ones through a small helper of its own (relay/notices), if there is one
const NOTICES_ASK = LIVE && (APP || !!LNM_HELPER), NOTICES_GET = APP ? "Get the latest (about 10 MB)" : "Get the latest (about 2 MB)";
const getNotices = () => `<button type="button" class="noprint" data-getnotices title="From the Coast Guard's server, for the whole country: cut to this region here">${NOTICES_GET}</button>`, seeLNM = (t = "the Coast Guard's own page") => `<a href="${LNM}" target="_blank" rel="noopener">${t}</a>`;
const getting = (t) => { for (const b of document.querySelectorAll("[data-getnotices]")) { b.disabled = true; b.textContent = t; } };
// Notices over a week old: that they are, that nothing is fetched by itself, and what to do. "" when they're newer. button: with the button itself, not where to find it
const noticesAge = (N) => { const d = Math.floor((Date.now() - N.at) / 864e5); return d < 1 ? "" : d === 1 ? "1 day ago" : `${d} days ago`; };
function noticesDo(button) {
  const N = state.notices; if (!N || !noticesOld(N.at)) return ""; const head = `<b class="warn">These Coast Guard notices are out of date:</b> published ${noticesAge(N)}, so newer ones are missing.`;
  if (N.got && Date.now() - N.got < 864e5) return `${head} The Coast Guard's server had nothing newer when last asked. Check ${seeLNM()} before you go.`;
  if (NOTICES_ASK) return `${head} They aren't updated by themselves. While you have a signal, press ${button ? "this button" : "<b>Get the latest</b> by the notices in Results"}, then read the list again.${button ? ` ${getNotices()}` : ""}`;
  return `${head} ${LIVE ? "This website can't get newer ones." : "Newer ones couldn't be fetched."} Before you go, open ${seeLNM()} and check the waters you'll cross.`;
}
// (in the map's key, for when no route is planned)
function noticesKey() { const p = $("noticesOld"); if (!p) return; const h = linesOn.notices ? noticesDo(true) : ""; p.hidden = !h; p.innerHTML = h; const b = p.querySelector("[data-getnotices]"); if (b) b.onclick = () => loadNotices(true); }
const NOTICES_AT = () => cacheUrl(REGION.region, "notices.json");
// A kind that couldn't be fetched keeps the notices it had
const keepMissed = (N, was) => { if (was && N.failed.length) { const ids = new Set(N.list.map((n) => n.id)); N.list.push(...was.list.filter((n) => N.failed.includes(n.kind) && !ids.has(n.id))); } };
async function loadNotices(fresh = false) {
  if (state.noticesBusy) return; state.noticesBusy = true; const id = REGION.region; let N = null;
  if (fresh) getting("Getting them…");
  try {
    if (!LIVE) { N = await gatherNotices(async (n) => { const q = await fetch(`/api/notices/${n}${fresh ? "?fresh=1" : ""}`), made = +q.headers.get("X-Made"); if (q.status === 204) return null; if (!q.ok) throw new Error(`HTTP ${q.status}`); return { json: await q.json(), made }; }, REGION.bbox); keepMissed(N, state.notices); N.got = Date.now(); }
    else if (NOTICES_ASK && fresh) {
      N = await gatherNotices(async (n) => { const q = await fetch(APP ? `${BASE}get/?u=${encodeURIComponent(`${LNM_FILES}${n}.geojson`)}` : `${LNM_HELPER}${n}`); if (q.status === 404) return null; if (!q.ok) throw new Error(`HTTP ${q.status}`); return { json: await q.json(), made: Date.parse(q.headers.get("Last-Modified")) || Date.now() }; }, REGION.bbox, { say: (f) => getting(`Getting them, ${Math.round(100 * f)}%…`) }); N.got = Date.now();
      if (!APP) noMail(N.list); keepMissed(N, state.notices); await openStore().then((s) => s.put(NOTICES_AT(), new Response(JSON.stringify(N)))).catch((e) => { console.warn("notices not kept", e); N.unkept = true; });
      status(N.failed.length ? "Some of the Coast Guard's notices couldn't be fetched: the last ones here are kept for those." : N.unkept ? "The Coast Guard's notices are here, but couldn't be stored on this device." : `Coast Guard notices fetched and kept: published ${fmtT(N.at)} ${fmtD(N.at)}.`, !!(N.failed.length || N.unkept));
    } else {
      const read = async (u) => { const q = await fetch(u).catch(() => null); return q?.ok ? q.json().catch(() => null) : null; }, kept = APP ? await read(NOTICES_AT()) : LNM_HELPER ? await openStore().then((s) => s.match(NOTICES_AT())).then((q) => q?.json()).catch(() => null) : null, packed = await read(staticUrl(id, "notices.json"));
      N = [kept, packed].filter((q) => q?.list).sort((a, b) => b.at - a.at)[0] || null; if (!N) throw new Error("no copy here");
    }
  } catch (e) { console.warn("notices", e); if (fresh) status("The Coast Guard's notices couldn't be fetched: those here are the last ones.", true); }
  state.noticesBusy = false; state.noticesTried = Date.now(); if (N || !state.notices) state.notices = N; state.noticeView?.set(state.notices?.list); noticesKey(); if (state.result?.ok) renderSummary(state.result);
}
const routeLine = (r) => { const line = legsOf(r).flatMap((l, i) => (i ? [l.b] : [l.a, l.b])); return line.length ? line : r.pts; };
function noticesOn(r) {
  const N = state.notices; if (!N || !r?.ok) return null; const P = routeLine(r);
  if (r.noticed?.of !== N) r.noticed = { of: N, list: noticesAlong(N.list, P) }; return r.noticed.list;
}
const noticeDates = (n) => { const d = (t) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric", ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) }).format(new Date(t)), far = n.to == null || n.to - Date.now() > 300 * 864e5; return n.aid ? (n.from ? `reported ${d(n.from)}` : "") : [n.from ? `from ${d(n.from)}` : "", far ? "" : `to ${d(n.to)}`].filter(Boolean).join(" "); };
const offLine = (q) => (q.nm < 0.05 ? "on your route" : `${f1(q.nm)} nm off your route`);
const linked = (t) => esc(t).replace(/https?:\/\/[^\s<]+[^\s<.,;)]/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u.length > 44 ? `${u.slice(0, 43)}…` : u}</a>`).replace(/\n/g, "<br>");
function noticeWords(n, most = 170) {
  if (n.text.length <= most + 40) return linked(n.text); const k = n.text.lastIndexOf(" ", most); return `<details class="nt-more"><summary><span class="nt-short">${esc(n.text.slice(0, k))}… <span class="nt-go">More</span></span><span class="nt-less">Less</span></summary>${linked(n.text)}</details>`;
}
const noticesFrom = () => { const N = state.notices, old = noticesOld(N.at); return `${old ? '<span class="warn">' : ""}As published ${fmtT(N.at)} ${fmtD(N.at)}${noticesAge(N) ? `, ${noticesAge(N)}` : ""}${old ? "</span>" : ""}`; };
// Both are of US waters. On a route in Canada's, finding nothing in them doesn't mean there's nothing
const canada = (r) => (REGION.region === "hawaii" ? { all: false, nm: 0 } : (r.inCanada ||= canadaPart(routeLine(r))));
const CA_NOTICES = '<a href="https://nis.ccg-gcc.gc.ca/" target="_blank" rel="noopener">Canada\'s navigational warnings (NAVWARN)</a>', CA_PILOT = '<a href="https://www.charts.gc.ca/publications/sailingdirections-instructionsnautiques-eng.html" target="_blank" rel="noopener">Canada\'s Sailing Directions</a>';
const caPart = (r, what, see) => { const C = canada(r); return !C.nm ? "" : `<p class="nt-old">${C.all ? "This route is in Canadian waters, which" : `About ${C.nm < 9.5 ? f1(C.nm) : f0(C.nm)} nm of this route is in Canadian waters, which`} ${what} don't cover. Look at ${see} for ${C.all ? "them" : "that part"}.</p>`; };
function noticesHTML(r) {
  if (canada(r).all && !(noticesOn(r) || []).length) { if (state.notices === undefined) loadNotices(); return `<h4>Coast Guard notices along the way</h4><p><b>Not available on this route.</b> It's in Canadian waters, and the US Coast Guard's notices cover US waters only. Before you go, look at ${CA_NOTICES}.</p>`; }
  const N = state.notices, old = noticesDo(true), get = NOTICES_ASK && !old.includes("data-getnotices") ? ` ${getNotices()}` : "", see = seeLNM();
  if (N === undefined || (!LIVE && N && Date.now() - N.got > 6 * 3600e3 && Date.now() - (state.noticesTried || 0) > 600e3)) loadNotices();
  if (!N) return `<h4>Coast Guard notices along the way</h4><p class="hint">${state.noticesBusy ? "Getting them…" : `They couldn't be had. Look at ${see}.`}${state.noticesBusy ? "" : get}</p>`;
  const all = noticesOn(r), Q = all.filter((q) => !q.other), aside = all.filter((q) => q.other), wide = REGION.region === "hawaii" ? "" : " US waters only.", C = canada(r);
  return `<h4>Coast Guard notices along the way</h4>${old ? `<p class="nt-old">${old}</p>` : ""}${Q.length ? `<ul class="notices">${Q.map((q) => `<li><div class="nt-top"><span><b>${esc(q.n.name)}</b> <span class="hint">${[q.n.kind !== q.n.name && esc(q.n.kind), esc(q.n.where), `${offLine(q)} at ${fmtT(q.t)}`].filter(Boolean).join(" · ")}</span></span><button class="noprint" data-notice="${esc(q.n.id)}" aria-label="Show ${esc(q.n.name)} on the chart">Show</button></div><div>${noticeWords(q.n)}</div><span class="hint">${q.n.aid ? "" : "In force "}${noticeDates(q.n)}</span></li>`).join("")}</ul>` : `<p>None within 1 nm of ${C.nm ? "the US part of the route" : "the route"} on ${fmtD(r.t0)}.</p>`}${caPart(r, "these notices", CA_NOTICES)}${aside.length ? `<details class="nt-more"><summary>${aside.length} more for events on other days, by their own words</summary><ul class="notes">${aside.map((q) => `<li><b>${esc(q.n.name)}</b>, ${esc(q.n.where)}: ${linked(q.n.text)}</li>`).join("")}</ul></details>` : ""}
    <p class="hint">${noticesFrom()}: ${N.list.length} in this region, those within 1 nm of your route and in force that day listed here. The dates in the words can be narrower.${N.failed.length ? ` <span class="warn">Couldn't be fetched, so older or missing: ${esc(N.failed.join(", ").toLowerCase())}.</span>` : ""}${wide} ${LIVE && !NOTICES_ASK ? "This website can't ask the Coast Guard itself: it has the copy made when it was last published. " : ""}Before you go, look at ${see}.${get}</p>`;
}
// ---- NOAA's Coast Pilot (pilot.js): the paragraphs on the places she passes, in NOAA's words; part of the page, so there with no signal
const cpOpen = new Set();
async function loadPilot() {
  if (state.pilotBusy || state.pilot) return; state.pilotBusy = true;
  try { const q = await fetch(staticUrl(REGION.region, "pilot.json")); if (!q.ok) throw new Error(`HTTP ${q.status}`); const d = await q.json(); state.pilot = { ...d, places: pilotPlaces(d.list) }; }
  catch (e) { console.warn("Coast Pilot", e); state.pilot = null; }
  state.pilotBusy = false; const P = state.pilot?.places || [];
  state.pilotView?.set(P.filter((p) => !p.area).map((p) => ({ id: p.id, name: p.name, where: "", parts: [["p", [[p.lat, p.lon]]]], p }))); if (state.result?.ok && state.pilot) renderSummary(state.result);
}
function pilotOn(r) { const C = state.pilot; if (!C || !r?.ok) return null; if (r.piloted?.of !== C) r.piloted = { of: C, list: pilotAlong(C.places, routeLine(r)) }; return r.piloted.list; }
const pilotWords = (p) => `<div class="cp-text">${p.parts.map((x) => `${x.sub ? `<p class="cp-sub">${esc(x.sub)}</p>` : ""}${x.paras.map(([n, t]) => `<p>${linked(t)} <span class="cp-no">(${x.ch}, ¶${n})</span></p>`).join("")}`).join("")}</div>`;
const pilotFrom = () => `${esc(state.pilot.book)}, edition ${state.pilot.edition}, ${state.pilot.year}, as of ${new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).format(new Date(state.pilot.at))}`;
function pilotGroups(r) {
  const Q = pilotOn(r) || [], w = placesOf(r), at = (k) => Q.filter((q) => q.end === k), short = (n) => n.split(" (")[0];
  return [["waters", "The waters you cross", Q.filter((q) => q.water)], ["start", `At the start: ${short(w[0].name)}`, at("start")], ["way", "Places along the way", Q.filter((q) => !q.water && !q.end)], ["finish", `At the finish: ${short(w.at(-1).name)}`, at("finish")]].filter(([, , L]) => L.length);
}
const pilotItem = (q, full) => `<li><div class="nt-top"><span><b>${esc(q.p.name)}</b> <span class="hint">${[q.water ? `from ${fmtT(q.t)}` : `${offLine(q)} at ${fmtT(q.t)}`, q.p.marks.length && q.p.marks.join(", ").toLowerCase()].filter(Boolean).join(" · ")}</span></span>${q.water || full ? "" : `<button class="noprint" data-pilot="${q.p.id}" aria-label="Show ${esc(q.p.name)} on the chart">Show</button>`}</div>${full ? pilotWords(q.p) : `<details class="nt-more" data-cpg="${q.p.id}"${cpOpen.has(q.p.id) ? " open" : ""}><summary><span class="nt-short">${q.water && q.p.parts[0].sub ? `${esc(q.p.parts[0].sub)}: ` : ""}${esc(q.p.parts[0].paras[0][1].slice(0, 110).replace(/\s+\S*$/, ""))}… <span class="nt-go">More</span></span><span class="nt-less">Less</span></summary>${pilotWords(q.p)}</details>`}</li>`;
function pilotHTML(r) {
  if (state.pilot === undefined) { loadPilot(); return ""; } if (!state.pilot) return "";
  if (canada(r).all && !(pilotOn(r) || []).length) return `<div class="noprint"><h4>From NOAA's Coast Pilot</h4><p><b>Not available on this route.</b> It's in Canadian waters, and NOAA's Coast Pilot covers US waters. Use ${CA_PILOT} there.</p></div>`;
  const G = pilotGroups(r), C = canada(r), risky = (pilotOn(r) || []).filter((q) => !q.water && q.p.marks.some((m) => m === "Danger" || m === "Current")), pdfs = [...new Set((pilotOn(r) || []).flatMap((q) => q.p.parts.map((x) => x.ch)))].sort((a, b) => a - b);
  return `<div class="noprint"><h4>From NOAA's Coast Pilot</h4>${G.length ? `${risky.length ? `<p>Dangers or currents are described at ${risky.map((q) => `<a href="#map" class="goto" data-at="${q.p.lat},${q.p.lon}" data-say="${esc(q.p.name)}">${esc(q.p.name)}</a>`).join(", ")}.</p>` : ""}${G.map(([k, h, L]) => `<details class="cp-group" data-cpg="${k}"${cpOpen.has(k) ? " open" : ""}><summary><b>${esc(h)}</b><span class="hint">${L.length === 1 ? "1 place" : `${L.length} ${k === "waters" ? "areas" : "places"}`}</span></summary><ul class="notices">${L.map((q) => pilotItem(q)).join("")}</ul></details>`).join("")}` : `<p>It has nothing on places within 1.5 nm of ${C.nm ? "the US part of this route" : "this route"}.</p>`}${canada(r).nm ? `<p class="nt-old">${canada(r).all ? "This route" : `About ${canada(r).nm < 9.5 ? f1(canada(r).nm) : f0(canada(r).nm)} nm of this route`} is in Canadian waters, which NOAA's book touches on only in passing. Use ${CA_PILOT} there.</p>` : ""}
    <p class="hint">${pilotFrom()}, in NOAA's own words. Matched by position: up to 1.5 nm from your route. Written for ships as well as small craft. ${pdfs.length ? `Chapter ${pdfs.map((c) => `<a href="${pilotPdf(c)}" target="_blank" rel="noopener">${c}</a>`).join(", ")} in full, or ` : ""}<a href="${PILOT_PAGE}" target="_blank" rel="noopener">the whole book</a>.</p></div>`;
}
// (for the report: every word)
const pilotReport = (r) => { const G = state.pilot ? pilotGroups(r) : []; return G.length ? `${G.map(([, h, L]) => `<h4>${esc(h)}</h4><ul class="notices">${L.map((q) => pilotItem(q, true)).join("")}</ul>`).join("")}<p class="hint">${pilotFrom()}. In NOAA's own words; matched by position. Numbers are chapter and paragraph.</p>` : ""; };
function noticeNotes(r, cav) {
  if (!state.notices) return; { const old = noticesDo(false); if (old && !canada(r).all) cav.push(old); }
  for (const q of noticesOn(r) || []) if (q.warn) cav.push(`<span class="warn">Coast Guard notice, ${goTo(q, esc(q.n.name), q.n.name, q.t, q.t1)}</span>, ${offLine(q)} at ${fmtT(q.t, { weekday: undefined })}${q.n.aid ? "" : ` <span class="hint">(in force ${noticeDates(q.n)}: read it for its own days and hours)</span>`}: ${noticeWords(q.n, 120)}`);
}
// ---------------------------------------------------------------- how it was worked out
// Everything between the forecast and the plan, a step at a time, each with its result and the way to its own page. While it's open the
// chart shows the search spreading out from the start, hour by hour, up to the time slider.
const REFUSED = { land: "would cross land", shallow: "too shallow, or by a charted danger", zone: "in a no-go zone", clearance: "too close to the shore", gust: "gusts over your limit", seas: "seas over your limit", "dangerous wind against current": "dangerous wind against current", "outside the forecast": "off the forecast's edge" };
const spreadCol = (f) => ["#f2b5d4", "#dd84b4", "#c25493", "#9b2f71", "#6d1650"][Math.min(4, Math.floor(f * 5))];
function drawSearch() {
  const r = state.result, F = r?.how?.fronts, g = state.layers.alt; if (!g) return; g.clearLayers(); if (!F?.length || state.hideSearch) return;
  const now = state.fieldT > r.t0 + 60e3 ? state.fieldT : Infinity, t1 = F.at(-1).t, cv = (state.searchCanvas ||= L.canvas({ padding: 0.3 }));      // (the slider at the start: all of it)
  for (const f of F) if (f.t <= now) for (const q of f.at) L.circleMarker(q, { renderer: cv, radius: 2.4, stroke: false, fillColor: spreadCol((f.t - r.t0) / Math.max(1, t1 - r.t0)), fillOpacity: 0.8, interactive: false }).addTo(g);
}
function renderDetails() {
  const r = state.result, el = $("tab-details"); if (!r?.ok) { el.innerHTML = '<p class="hint">Plan a route to see how it was worked out.</p>'; return; }
  const H = r.how, S = r.straight, n = (v) => Math.round(v).toLocaleString("en-US"), src = [...new Set(r.pts.flatMap((p) => (p.src || "").split(" → ")).filter(Boolean))];
  const bad = Object.entries(H?.refused || {}).sort((a, b) => b[1] - a[1]), all = bad.reduce((a, [, v]) => a + v, 0), top = bad[0]?.[1] || 1;
  const first = (id) => $(id).querySelector("p")?.textContent || "";
  const step = (i, title, body, go) => `<li><span class="n">${i}</span><div><h4>${title}</h4>${body}${go ? `<p><button class="ghost" data-go="${go[0]}">${go[1]}</button></p>` : ""}</div></li>`;
  el.innerHTML = `<p>From the forecast to the plan, and how far to trust it.</p><ol class="steps">
  ${step(1, "The forecast", `<p>Wind from ${src.map(esc).join(", then ") || "–"}; current from ${esc(curName(state.cfg.currents))}. Drag the time slider to see both change on the chart.</p>`, ["why", "Data used"])}
  ${H ? step(2, "The search", `<p>From the start, every ${$("dtMin").value} minutes, it tried every heading from every place it had reached, and kept the best in each 0.8 km square: <b>${n(H.places)} places over ${n(H.steps)} steps</b>. The first way to arrive is the curving track (${fmtDur(S?.curve?.hours ?? r.curve?.hours ?? r.stats.hours)}).</p>
  <p class="spread">${H.fronts.length > 1 ? `<span>${fmtT(r.t0)}</span>${[0.1, 0.3, 0.5, 0.7, 0.9].map((f) => `<i style="background:${spreadCol(f)}"></i>`).join("")}<span>${fmtT(H.fronts.at(-1).t)}</span> ` : ""}<button class="ghost" id="searchShow">${state.hideSearch ? "Show on the chart" : "Hide from the chart"}</button></p>
  <p class="hint">The dots on the chart are how far the boat could have got by each hour. Drag the slider to watch them spread.</p>
  ${all ? `<p><b>${n(all)} moves were refused:</b></p><table class="refused">${bad.map(([k, v]) => `<tr><td>${esc(REFUSED[k] || k)}</td><td class="rb"><i style="width:${Math.max(1, (100 * v) / top)}%"></i></td><td>${n(v)}</td></tr>`).join("")}</table>` : ""}`) : ""}
  ${S ? step(3, "Straight legs", `<p>It placed <b>${n(S.places)} possible waypoints</b> along and beside that track and worked out <b>${n(S.tried)} speeds</b> between them, for each place, hour and course. The best plan for each number of legs was then sailed in full: ${S.plans.map((p) => `${p.n} in ${fmtDur(p.hours)}`).join(", ")}. <b>${S.plans[S.pick].n} ${S.plans[S.pick].n === 1 ? "leg is" : "legs are"}</b> the plan to steer.</p>`, ["legs", "The route, and time against legs"]) : ""}
  ${step(4, "Sensitivity: what if one thing is off?", `<p>${state.sens ? esc(first("tab-sensitivity")) : "Not run yet. It sails this plan with the wind, current or boat changed one at a time."}</p>`, ["sensitivity", state.sens ? "The changes, one by one" : "Go to Sensitivity"])}
  ${step(5, "Monte Carlo: what if everything is a bit off?", `<p>${state.mc ? esc([".arrive", ".verdict"].map((q) => $("tab-montecarlo").querySelector(q)?.textContent || "").join(" ")) : `Not run yet. It sails this plan and a few others through ${$("mcN").value} simulated days, each a little different from the forecast, and says when you'd arrive and whether another route does better.`}</p>`, ["montecarlo", state.mc ? "Arrival times and odds" : "Go to Monte Carlo"])}
  </ol><p class="hint">The method in full is in the <a href="guide.html#router">Guide</a>.</p>`;
  for (const b of el.querySelectorAll("[data-go]")) b.onclick = () => tab(b.dataset.go);
  const h = $("searchShow"); if (h) h.onclick = () => { state.hideSearch = !state.hideSearch; renderDetails(); drawSearch(); };
}
// Only the changes most worth another route (it would save 5 min or more): three at most
function drawSensTracks() {
  const g = state.layers.alt; g.clearLayers();
  const put = [];
  sensRows().filter((q) => !CHOICE.includes(q.group) && q.gain >= 5 && q.r?.track).sort((a, b) => b.gain - a.gain).slice(0, 3).forEach((q, k) => {
    const T = q.r.track.map((p) => [p[0], p[1]]), col = ["#7a5cc2", "#b7791f", "#c2347f"][k], tip = `If ${q.group.toLowerCase()}: ${esc(q.label)}, this route would save ${mins(q.gain / 60)}`, px = (p) => map.latLngToContainerPoint(p),
      w = [2, 3, 4, 1, 5, 2.5, 3.5].map((f) => T[Math.floor((T.length * f) / 6)]).find((p) => { const a = px(p); return !put.some((b) => Math.abs(a.x - b.x) < 150 && Math.abs(a.y - b.y) < 24); }) || T[Math.floor((T.length * (k + 2)) / 6)]; put.push(px(w));
    L.polyline(T, { color: col, weight: 2.4, opacity: 0.85, dashArray: "6 4" }).bindTooltip(tip).addTo(g);
    L.marker(w, { icon: L.divIcon({ className: "", html: `<span class="wp-label" style="border-color:${col}">${esc(q.group)} −${Math.round(q.gain)} min</span>`, iconSize: null }) }).bindTooltip(tip).addTo(g);
  });
}

// ---------------------------------------------------------------- exports
function saveFile(name, text, type) {
  if (APP) return shareFile(name, text);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  api("/api/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, text }) }).catch(() => {});
}
const madeAt = () => `${fmtT(Date.now())} ${fmtD(Date.now())}, ${REGION.tzLabel}`;
const stamp = () => { const r = state.result, w = placesOf(r); return `${w[0].name.split(" (")[0]}-${w.at(-1).name.split(" (")[0]}-${localInput(r.t0).slice(0, 13).replace(/[-T:]/g, "")}`.normalize("NFD").replace(/[\u0300-\u036fʻ]/g, "").replace(/[^\w-]+/g, "_"); };
function gpx() {
  const r = state.result, T = turnsOf(r), N = turnNames(r), L_ = legsOf(r), end = T.length - 1;
  // (each name starts with its letter on the chart, so a plotter that cuts names short still tells them apart)
  const points = T.map((q, i) => ({ lat: q.lat, lon: q.lon, name: i && i < end ? `${letter(i - 1)} ${N[i]}` : N[i], desc: [`${i ? "Arrive" : "Leave"} ${fmtT(q.t)} ${fmtT.zone()}`.trim(), L_[i] && L_[i].kind !== "hold" ? `then ${north.text(L_[i].crs, MAGVAR)} ${f1(L_[i].nm)} nm${L_[i].kind === "beat" ? (L_[i].down ? ", gybing downwind" : ", beating") : ""}` : ""].filter(Boolean).join(", ") }));
  saveFile(`${stamp()}.gpx`, gpxText({ title: `${N[0]} - ${N[end]}`, desc: `Leave ${fmtT(r.t0)} ${fmtD(r.t0)}, ${zn(r.t0)}. ${borderNote(r) ? `${borderNote(r)} ` : ""}Planned from forecasts: not for navigation.`, points }), "application/gpx+xml");
}
// The plan on screen as a file to steer by (underway.js), for the app's Underway screen. → text, or null without a plan
async function packUnderway() {
  if (byHand()) return state.manual.pack();
  const r = state.result, G = state.guideOf; if (!r?.ok || G?.r !== r) return null;
  if (state.viewing && !state.viewing.live) { expired(); return undefined; }
  if (r.noWind) {                                                  // (no forecast to steer by: as a route made by hand)
    const R = await state.nogo.charts(), S = shutGrid(R.land, R.haz, +$("minDepth").value, [...state.nogo.zones, ...($("closedAreas").checked ? closedAreas(R) : [])], R.proj), P = lineOf(r), N = turnNames(r);
    return JSON.stringify(packRoute({ id: G.id, title: `${N[0]} - ${N.at(-1)}`, region: REGION.region, tz: REGION.tz, magvar: MAGVAR, pts: P, names: P.map((_, i) => (i ? N[Math.min(i, N.length - 1)] : N[0])), knots: r.stats.nm / Math.max(0.1, r.stats.hours), R, shutAt: (k) => S[k], app: state.catalog?.version || "" }));
  }
  for (let k = 0; k < 100 && state.after && state.esc?.of !== r && state.result === r; k++) await new Promise((q) => setTimeout(q, 100));      // (the turn-back points go too: seconds away, when just planned)
  const hard = r.noWind ? null : hardest(r.pts, +$("maxGust").value), E = state.esc?.of === r ? state.esc : null;
  const notes = planNotes([hard && hardestText(hard, { fmtT: (t) => fmtT(t, { weekday: undefined }), place: landmark(hard.p.lat, hard.p.lon), limKt: +$("maxGust").value }), ...(E ? turnBackLines(E.D, escWords(E)) : [])]);
  const legs = legsOf(r), N = turnNames(r), T = turnsOf(r), end = T.length - 1, lean = legs.map((l) => ({ kind: l.kind, motor: !!l.motor, a: { lat: l.a.lat, lon: l.a.lon, t: l.a.t }, b: { lat: l.b.lat, lon: l.b.lon, t: l.b.t } }));
  // (a newer plan begun and stopped has left its own forecast in the workers: this one's goes back in first)
  if (G.cfg && state.pool.cfgKey !== JSON.stringify(G.cfg)) { if (state.busy && state.pool.cfgKey) throw new Error("a new plan is being worked out: wait for it, or press Stop"); await state.pool.init(G.cfg); }
  const [q, st] = await Promise.all([state.pool.run({ first: true, guide: lean, wps: G.wps, t0: r.t0, boat: G.boat, opts: G.opts }), gateStations(REGION.region, r.pts).catch(() => [])]);
  if (!q.ok) throw new Error(q.reason);
  return JSON.stringify(packPlan({ id: G.id, title: `${plain(N[0])} - ${plain(N[end])}`, region: REGION.region, tz: TZ, magvar: MAGVAR, legs, marks: T.map((p, i) => ({ tag: i === 0 ? "Start" : i === end ? "Finish" : letter(i - 1), name: N[i], lat: p.lat, lon: p.lon, t: p.t })),
    table: q.table, land: q.land, shoal: q.shoal, glass: q.glass, setup: withTrip(state.setup), vias: placesOn((r.asked || placesOf(r)).slice(1, -1).map((p) => ({ ...p, name: p.name.split(" (")[0] })), r.pts, legs), notes, stations: st, about: { boat: $("boat").selectedOptions[0]?.textContent || "", polarPercent: +$("eff").value, goal: $("goal").value, models: (state.pool.cfg?.sources || []).map((u) => `${u.short || u.model} ${u.cycle}`), currents: $("curMode").value, app: state.catalog?.version || "" }, pts: r.pts, limitKn: Math.max(0.2, +$("gateKn").value || 1.5), clearNm: (G.opts.limits?.clearKm || 0) / NM, motorKn: G.boat.motorKn }));
}
// The whole passage, minute by minute, for a program that draws it (voyage.js)
function voyage() {
  const r = state.result, L_ = legsOf(r), T = turnsOf(r), N = turnNames(r), end = T.length - 1, P = state.polars[$("boat").value], S = sailTable(P?.name || "");
  const look = (p) => { const m = r.noWind ? null : motion(r, p, L_), q = m?.I[0]; if (!q) return {}; const w = S && p.twa != null && (!p.motor || p.motorSail) ? sailsFor(S, dressFor(Math.hypot(p.u, p.v) * KT, p.g * KT), p.twa) : null;
    return { aws: q.aws, awa: q.awa, tws: q.tws, twa: q.twa, sails: p.kite ? "full main + asymmetric" : !w ? null : p.motorSail ? mainAlone(w.sails) : w.sails, heel: w && !p.kite && !p.motor ? w.heel : null }; };
  const V = packVoyage({ title: `${plain(N[0])} - ${plain(N[end])}`, region: REGION.region, tz: TZ, magvar: MAGVAR, app: state.catalog?.version || "", boat: { name: P?.name || "", polar_percent: +$("eff").value, engine_kn: +$("motorKn").value }, noWind: !!r.noWind, pts: r.pts, legs: L_, look,
    sources: { wind: (state.pool.cfg?.sources || []).map((u) => `${u.short || u.model} ${u.cycle}`), currents: $("curMode").value }, marks: T.map((p, i) => ({ tag: i === 0 ? "Start" : i === end ? "Finish" : letter(i - 1), name: plain(N[i]), lat: p.lat, lon: p.lon, t: p.t })) });
  saveFile(`${stamp()}-voyage.json`, JSON.stringify(V), "application/json"); status(`Voyage file made: ${V.steps.length} moments, for Sail Route Visualizer.`);
}
function kml() {
  const r = state.result, line = (pts) => pts.map((p) => `${p.lon.toFixed(6)},${p.lat.toFixed(6)},0`).join(" ");
  const x = `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Sail Router Explorer</name>
<Placemark><name>Planned track</name><Style><LineStyle><color>ff894e1d</color><width>3</width></LineStyle></Style><LineString><coordinates>${line(r.pts)}</coordinates></LineString></Placemark>
${r.simple ? `<Placemark><name>Straight legs</name><Style><LineStyle><color>ff000000</color><width>2</width></LineStyle></Style><LineString><coordinates>${line(r.simple.turns)}</coordinates></LineString></Placemark>` : ""}
</Document></kml>`;
  saveFile(`${stamp()}.kml`, x, "application/vnd.google-earth.kml+xml");
}
function csv() {
  const rows = [["time_utc", "time_local", "leg", "legs_before_next_row", "lat", "lon", "mode", "steer_T", "steer_M", "cog_T", "sog_kn", "stw_kn", "leeway_deg", "vmg_to_mark_kn", "vmg_to_wind_kn", "other_tack_steer_T", "other_tack_cog_T", "other_tack_sog_kn", "wind_from_T", "wind_kt", "gust_kt", "tack", "tws_kt", "twa", "aws_kt", "awa", "wind_side", "aws_gust_kt", "current_kn", "current_to_T", "current_phase", "current_along_kn", "current_effect", "chop_ft", ...(REGION.swellModel ? ["swell_ft", "swell_s", "swell_from_T", "sea_ft"] : []), "rating", "temp_f", "cloud_pct", "vis_km", "rain_mmh", "mslp_hpa", "model"]];
  const H_ = hourly(state.result), LG = hourLegs(state.result, H_), RL = legsOf(state.result), D = (d) => (d == null || !isFinite(d) ? "" : Math.round((d + 360) % 360)), F = (v) => (v == null ? "" : f1(v));
  const nav = (p) => { const m = motion(state.result, p, RL); if (!m) return Array(11).fill(""); const [q, o] = m.T; return [D(q.h), D(q.h - MAGVAR), D(q.cog), F(q.sog), F(q.stw), p.motor ? "" : f0(Math.abs(q.lee || 0)), F(m.vmg), F(m.wind), D(o?.h), D(o?.cog), F(o?.sog)]; };
  const inst = (p) => { const m = motion(state.result, p, RL), q = m?.I[0]; return q && !state.result.noWind ? [p.motor ? "" : q.twa >= 0 ? "stbd" : "port", f1(q.tws), f0(Math.abs(q.twa)), f1(q.aws), f0(Math.abs(q.awa)), q.awa >= 0 ? "stbd" : "port", f1(q.awg)] : Array(7).fill(""); };
  for (const [k, p] of H_.entries()) rows.push([new Date(p.t).toISOString(), fmtT(p.t), LG[k][0], LG[k].slice(1).join(" "), p.lat.toFixed(5), p.lon.toFixed(5), p.hold ? "wait" : state.result.noWind ? "steady" : p.motor ? "motor" : "sail", ...nav(p), f0(from(p.u, p.v)), f1(Math.hypot(p.u, p.v) * KT), f1(p.g * KT), ...inst(p), f1(curKt(p)), p.noCur ? "" : f0(toward(p.cu || 0, p.cv || 0)), p.curPhase || "", p.noCur ? "" : f1(p.curAlong), p.curFav || "", f1((p.hs || 0) * 3.281), ...(REGION.swellModel ? [f1((p.sh ?? NaN) * 3.281), f0(p.sp), f0(p.sd), f1((p.sea ?? NaN) * 3.281)] : []), p.rating, p.t2m == null ? "" : f0(p.t2m * 9 / 5 + 32), p.tcc == null ? "" : f0(p.tcc), f1(p.vis), f1(p.prate), f0(p.mslp), `"${p.src || ""}"`]);
  saveFile(`${stamp()}.csv`, rows.map((r) => r.map((v) => (v === "–" || v == null ? "" : v)).join(",")).join("\n"), "text/csv");
}

// ---------------------------------------------------------------- the report
// A finished page: in its own window, in the output folder, or to share
async function showPage(kind, what, html, win) {
  if (win) { win.document.open(); win.document.write(html); win.document.close(); }
  await api("/api/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: `${stamp()}-${kind}.html`, text: html }) }).catch(() => {});
  if (APP) { shareFile(`${stamp()}-${kind}.html`, html); return void status(`${what} ready.`); }
  const url = LIVE ? URL.createObjectURL(new Blob([html], { type: "text/html" })) : `/output/${encodeURIComponent(`${stamp()}-${kind}.html`)}`;
  status(`${what} ready: save it as a PDF or a web page with the buttons at its top${LIVE ? "" : ` (also in output/${stamp()}-${kind}.html)`}.`);
  if (!win) await dialog(`${what} ready`, `<p><a href="${url}" target="_blank" rel="noopener"><b>Open it</b></a>, then <b>Save as PDF</b> at its top${PHONE.matches ? " (on an iPhone: Print, then Share, then Save to Files)" : ""}.</p><p><a href="${url}" download="${stamp()}-${kind}.html"><b>Download it as a web page</b></a>: one file, readable offline.</p>`, "Close");
}
async function report() {
  const r = state.result;
  if (!r?.ok) return;
  const win = PHONE.matches ? null : window.open("", "_blank");                         // (opened now, while the click counts as the user's)
  if (win) win.document.write(`<p style="font:14px sans-serif;padding:20px">Making the report…</p>`);
  try {
    const w = placesOf(r), L_ = legsOf(r), turns = r.simple?.turns?.length ? r.simple.turns : [r.pts[0], r.pts.at(-1)];
    const marks = turns.map((q, i) => ({ lat: q.lat, lon: q.lon, big: i === 0 || i === turns.length - 1,
      label: i === 0 ? w[0].name.split(" (")[0] : i === turns.length - 1 ? w.at(-1).name.split(" (")[0] : letter(i - 1), sub: fmtT(q.t, { weekday: undefined }) }));
    const title = `${w[0].name.split(" (")[0]} to ${w.at(-1).name.split(" (")[0]}`;
    const subtitle = `Depart ${fmtT(r.t0)} ${fmtD(r.t0)} · arrive ${fmtT(r.t1)} ${fmtT.zone()} · ${fmtDur(r.stats.hours)} · ${f1(r.stats.nm)} nm · ${state.polars[$("boat").value]?.name || ""}`;
    // an overview, and large-scale panels along the route when the overview is smaller than harbor scale
    const lats = r.pts.map((p) => p.lat), lons = r.pts.map((p) => p.lon);
    const ovB = { la0: Math.min(...lats), la1: Math.max(...lats), lo0: Math.min(...lons), lo1: Math.max(...lons) };
    let panels = fitZoom(ovB) >= 13 ? [] : routePanels(r.pts, 13) || routePanels(r.pts, 12) || [];
    panels = panels.map((b, k) => { const c = r.pts[Math.round((b.i0 + b.i1) / 2)]; return { ...b, label: `${k + 1}`, name: landmark(c.lat, c.lon).replace(/^off /, "").replace(/^[\d.]+ nm \w+ of /, "") || "" }; });
    const charts = [];
    const ov = await planningChart({ pts: r.pts, legs: L_, marks, title, subtitle: panels.length ? `${subtitle} · overview; panels 1–${panels.length} follow` : subtitle, magvar: MAGVAR, insets: panels, onProgress: (m) => status(`Overview — ${m}`, true) });
    charts.push({ ...ov, alt: "Overview chart" });
    for (const [k, b] of panels.entries()) {
      const p0 = r.pts[b.i0], p1 = r.pts[b.i1];
      const c = await planningChart({ pts: r.pts, legs: L_, marks, title: `Panel ${k + 1} of ${panels.length}${b.name ? ` · ${b.name}` : ""}`, subtitle: `${title} · ${fmtT(p0.t)}–${fmtT(p1.t)}`, magvar: MAGVAR, bounds: b, zoom: Math.min(14, fitZoom(b)), onProgress: (m) => status(`Panel ${k + 1}/${panels.length} — ${m}`, true) });
      charts.push({ ...c, alt: `Panel ${k + 1}` });
    }
    status("Writing the report…", true);
    const tabHTML = (id, drop = "") => { const el = $(id).cloneNode(true); if (drop) for (const d of el.querySelectorAll(drop)) d.remove(); for (const d of el.querySelectorAll("[data-part]")) d.hidden = false; for (const c of el.querySelectorAll("canvas")) { const im = document.createElement("img"); im.src = $(c.id)?.toDataURL() || ""; im.style.width = "100%"; c.replaceWith(im); } for (const n of el.querySelectorAll(".wn-n")) n.remove(); for (const a of el.querySelectorAll(".goto")) a.replaceWith(...a.childNodes); for (const b of el.querySelectorAll("button, .noprint")) b.remove(); for (const s of el.querySelectorAll(".nt-go")) s.remove(); for (const d of el.querySelectorAll(".cav .nt-more")) d.replaceWith(`${d.querySelector(".nt-short").textContent.trim()} (In full under Coast Guard notices.)`); for (const d of el.querySelectorAll(".notices .nt-more")) { d.querySelector("summary").remove(); d.replaceWith(...d.childNodes, document.createElement("br")); } return el.innerHTML; };
    const sections = [
      { h: "Passage plan", html: `<div class="kpis">${$("tab-summary").querySelector(".kpis")?.innerHTML || ""}</div>${tabHTML("tab-legs")}${tabHTML("legchoice")}` },
      { h: "Tide gates", html: tabHTML("tab-gates") },
      { h: "Harbors near the route", html: `${state.esc?.of === r ? turnBackHTML(r).replace("<details>", "<details open>") : ""}<p class="hint">For a change of plan: harbors within 3 nm of the route and when you pass them.</p>${bailouts(r.pts, state.places.filter((p) => p.kind === "place"), (t) => fmtT(t))}` },
      { h: "Why this route, caveats and data", html: tabHTML("tab-summary", ".kpis, [data-part=turnback]") },
      { h: "Hour by hour", html: tabHTML("tab-hourly") },
    ];
    { const cp = pilotReport(r); if (cp) sections.push({ h: "From NOAA's Coast Pilot", html: cp }); }
    if (state.sens) sections.push({ h: "Sensitivity: what if…", html: tabHTML("tab-sensitivity") });
    if (state.cmp && state.cmp.t0 === r.t0) sections.push({ h: "The models compared", html: tabHTML("tab-compare") });
    if (state.mc) sections.push({ h: "Monte Carlo: how sure", html: tabHTML("tab-montecarlo") });
    if (state.sweep) sections.push({ h: "Departure times compared", html: tabHTML("tab-departures") });
    const html = reportPage({ title, subtitle, charts, sections, generated: madeAt(), file: `${stamp()}-report` });
    await showPage("report", "Report", html, win);
  } catch (e) { console.error(e); status(`Report: ${e.message}`); if (win) win.document.body.textContent = `Couldn't make the report: ${e.message}`; }
}

// ---------------------------------------------------------------- the watch card
async function card() {
  const r = state.result; if (!r?.ok) return;
  const win = PHONE.matches ? null : window.open("", "_blank");                         // (opened now, while the click counts as the user's)
  if (win) win.document.write('<p style="font:14px sans-serif;padding:20px">Making the watch card…</p>');
  try {
    if (state.esc?.of !== r) await escapes();
    const w = state.guideOf?.r === r ? state.guideOf.wps : waypoints(), T = (t) => fmtT(t, { weekday: undefined }), L_ = legsOf(r), N = turnNames(r), E = state.esc?.of === r ? state.esc : null, lim = +$("maxGust").value, tag = (k) => (k === 0 ? "" : k === L_.length ? "" : `${letter(k - 1)} `);
    const T_ = sailTable(state.polars[$("boat").value]?.name || ""), S = T_ ? sailSpells(T_, r.pts) : [], hard = hardest(r.pts, lim);
    const how = (l) => { if (l.kind === "hold") return "wait for the tide or wind"; const q = S.filter((s) => Math.min(s.t1, l.b.t) - Math.max(s.t0, l.a.t) > 0.15 * (l.b.t - l.a.t)).map((s) => (s.motor && s.sails !== "engine" ? `${s.sails}, with the engine` : s.sails)); return `${l.kind === "beat" ? `${beatName(l)}, ${l.tacks ? `about ${l.tacks} ${turnsWord(l)}` : "one tack"}: ` : ""}${[...new Set(q)].join(", then ") || (l.motor ? "engine" : `sail${legTack(r, l)}`)}`; };
    const steer = (l) => (l.kind === "hold" ? "–" : l.kind === "beat" ? (l.steers ? l.steers.map(magOf).join(" / ") : "as she'll go") : magOf(l.steer ?? l.crs));
    const refuge = (l) => { if (!E) return "–"; const m = (l.a.t + l.b.t) / 2, q = E.D.rows.reduce((a, x) => (!a || Math.abs(x.t - m) < Math.abs(a.t - m) ? x : a), null); if (!q) return "–"; const O = [[shortName(E.dest), q.on], [shortName(E.home), q.back.h], [q.to?.name, q.to?.h]].filter((x) => x[1] != null).sort((a, b) => a[1] - b[1])[0]; return `${O[0]}, ${durMin(O[1])}`; };
    let gates = []; try { gates = gatesOn(await gateStations(REGION.region, r.pts), r.pts, { limitKn: Math.max(0.2, +$("gateKn").value || 1.5) }).filter((g) => Math.abs(g.kn) >= 1 || g.wac).slice(0, 5).map((g) => `${esc(g.name)} ${T(g.t)}: ${f1(Math.abs(g.kn))} kn ${g.phase}${Math.abs(g.along) < 0.3 ? "" : g.along > 0 ? ", with you" : ", against you"}${g.wac ? ", wind against it" : ""}`); } catch { /* no gate times: the rest stands */ }
    const fin = w.at(-1), d = daylight(r.t1, fin.lat, fin.lon), clear = +$("clearNm").value;
    const orders = [lim > 0 && `Gusts pass ${lim} kt, the plan's limit, or the wind shifts so she can't steer the course`, "The boat is more than 0.25 nm off the route, or land or a depth comes up that you didn't expect", clear > 0 && `She'll pass closer than ${clear} nm to land or a charted danger`, "A ship or ferry will pass within 1 nm, or you can't tell which way it's going", "You can see less than 1 nm", "The engine, the steering or the bilge sounds or looks wrong", "Anyone is hurt, ill or very cold, or you're simply not sure: don't wait"].filter(Boolean);
    const html = watchCard({ zone: fmtT.zone(), file: `${stamp()}-watch-card`, title: `${shortName(w[0])} to ${shortName(fin)}`, sub: `${fmtD(r.t0)} · leave ${T(r.t0)}, arrive ${T(r.t1)} ${fmtT.zone()} · ${fmtDur(r.stats.hours)}, ${f1(r.stats.nm)} nm · ${$("boat").selectedOptions[0]?.textContent || ""}`,
      legs: L_.map((l, k) => ({ n: l.i, to: `${tag(k + 1)}${N[k + 1] ?? ""}`, at: T(l.b.t), steer: steer(l), nm: `${f1(l.nm)} nm`, how: how(l), wind: legWind(r, l).replace(/<br>/g, ", ").replace(/<[^>]+>/g, ""), shelter: refuge(l) })),
      gaps: dataGaps(r).map((t) => t.replace(/<\/?a\b[^>]*>/g, "")), hard: hardestText(hard, { fmtT: T, place: hard ? landmark(hard.p.lat, hard.p.lon) : "", limKt: lim }), gates, back: E ? turnBackLines(E.D, escWords(E)) : [], sun: `Sunset ${T(d.set)}${d.civil?.dusk ? `, dark from about ${T(d.civil.dusk)}` : ""}`, orders, made: madeAt() });
    await showPage("watch-card", "Watch card", html, win);
  } catch (e) { console.error(e); status(`Watch card: ${e.message}`); if (win) win.document.body.textContent = `Couldn't make the watch card: ${e.message}`; }
}

// ---------------------------------------------------------------- start
// The region: the one chosen last (this browser), else the default. The list shows once there's a choice.
async function chooseRegion() {
  const all = await loadRegions(); let id = null;
  try { id = localStorage.getItem(REGION_KEY); } catch { /* private window */ }
  REGION = all.regions.find((r) => r.region === id) || all.regions.find((r) => r.region === all.default);
  TZ = REGION.tz; MAGVAR = REGION.magvar; clock = new Clock(TZ);
  if (REGION.region !== "salish-sea") { STORE += `.${REGION.region}`; KEEP_KEY += `.${REGION.region}`; }      // (the Salish Sea keeps its settings from before regions)
  const at = (r) => { const k = ["salish-sea", "vancouver-island", "hawaii"].indexOf(r.region); return k < 0 ? 9 : k; };      // (the order they're listed in; any other, last)
  $("region").innerHTML = [...all.regions].sort((a, b) => at(a) - at(b)).map((r) => `<option value="${esc(r.region)}">${esc(r.label)}</option>`).join("");
  $("region").value = REGION.region; $("regionBox").hidden = all.regions.length < 2;
  $("region").onchange = () => { try { localStorage.setItem(REGION_KEY, $("region").value); } catch { return; } location.reload(); };
  modelChoices();
}
async function main() {
  await chooseRegion();
  initMap();
  const qp = await fetch(staticUrl(REGION.region, "passages.json")).then((r) => r.json());
  state.places = [...qp.places.map((p) => ({ ...p, id: `p:${p.name}`, kind: "place" })), ...qp.vias.map((p) => ({ ...p, id: `v:${p.name}`, kind: "via" }))].sort((a, b) => a.name.localeCompare(b.name));
  // your corrections (dragged pins), kept in the app's folder: data/user/<region>/places.json
  try { const ov = await api(`/api/places?region=${REGION.region}`).then((r) => r.json()); for (const p of state.places) if (ov[p.name]) Object.assign(p, { orig: { lat: p.lat, lon: p.lon }, lat: ov[p.name].lat, lon: ov[p.name].lon, edited: true }); } catch { /* none */ }
  state.labels.places(state.places); state.paper.without(state.labels.list.filter((l) => l.kind === "harbour").map((l) => l.name));
  const s = load(); Object.assign(s, hers(s));
  state.custom = s.custom || {};
  if (!s.windMode && s.models) s.windMode = ["hrrr", "rrfs"].filter((m) => s.models.includes(m) && REGION.models.includes(m)).join("+");      // (0.7: the ticked models become one choice)
  placeOptions($("from"), s.from || `p:${REGION.defaults.from}`); placeOptions($("to"), s.to ?? `p:${REGION.defaults.to}`);
  if (!place($("from").value)) $("from").selectedIndex = 0;
  if (s.to !== "" && !place($("to").value)) $("to").selectedIndex = 1;
  for (const v of s.vias || []) addVia(v);
  if (s.motorBelow === "3" && !s.v022) s.motorBelow = "4.5";           // (0.2.2: the old default was too low)
  if (!s.v047) { s.dayArrive = true; s.dayLeave = true; }              // (0.4.7: daylight on both ways by default)
  // (0.9.5: where a region starts with fewer models, the old standard of all of them doesn't stay on by itself; a choice of your own does)
  if (!s.v095 && REGION.defaults.wind) { if (s.windOrder === WIND_ALL.filter((m) => m !== "hrdps").join("+")) s.windOrder = REGION.defaults.wind; if (REGION.defaults.refs === false) s.refs = false; }
  if (!s.v0921) s.autoSens = false;                                    // (0.9.21: Sensitivity runs when you ask, to spare the battery; ticking it again stays)
  for (const f of FIELDS) { if (f === "from" || f === "to" || f === "boat" || s[f] == null || (f === "mcEddy" && !s.v094 && String(s[f]) === "1.5")) continue;      // (1.5 km was the Salish Sea's standard before 0.9.4)
    const el = $(f); if (el.tagName === "SELECT" && ![...el.options].some((o) => o.value === String(s[f]) || o.text === String(s[f]))) continue; el.type === "checkbox" ? (el.checked = s[f]) : (el.value = s[f]); }
  const now = clock.nextHour(Date.now()); usualDeparture();
  if (s.leave > Date.now() && s.leave < Date.now() + 16 * 86400e3) $("depart").value = localInput(s.leave);      // (chosen before the page was closed or dropped by the phone, and still to come)
  // Best departure looks round the departure chosen (3 h before to 9 h after), until its own window is set
  let ownWindow = false; const sweepWindow = () => { const t = departMs(); if (!ownWindow && Number.isFinite(t)) { const a = Math.max(now, t - 3 * 3600e3); $("swFrom").value = localInput(a); $("swTo").value = localInput(a + 12 * 3600e3); } };
  for (const id of ["swFrom", "swTo"]) $(id).addEventListener("change", () => { ownWindow = true; });
  $("depart").addEventListener("change", sweepWindow); sweepWindow();
  for (const ev of ["change", "click"]) $("panel").addEventListener(ev, () => setTimeout(stale, 50));
  $("stale").querySelector("button").onclick = () => plan();
  $("fullBtn").onclick = () => fullMap(!document.body.classList.contains("fullmap"));
  $("fmDials").onclick = () => keepClear(() => { fmDials = !fmDials; try { localStorage.setItem("sre.fmDials", fmDials ? "1" : "0"); } catch { /* */ } document.body.classList.toggle("fm-dials", fmDials); $("fmDials").setAttribute("aria-pressed", fmDials); });
  // (off to begin with there, where the map matters most; its own choice)
  const fmStrip = (on, keep) => { document.body.classList.toggle("fm-strip", on); $("fmStrip").setAttribute("aria-pressed", on); if (keep) { try { localStorage.setItem("sre.fmStrip", on ? "1" : "0"); } catch { /* */ } if (state.result?.ok) $("slider").oninput?.(); } };
  { let on = false; try { on = localStorage.getItem("sre.fmStrip") === "1"; } catch { /* private window */ } fmStrip(on); $("fmStrip").onclick = () => keepClear(() => fmStrip(!document.body.classList.contains("fm-strip"), true)); }
  { const o = new ResizeObserver(barTop); for (const e of document.querySelectorAll(".drawer, .timeline, .fmbar, #chart")) o.observe(e); }
  // the instruments, dragged to whichever corner is nearest where they're let go
  { let c = null; try { c = localStorage.getItem("sre.fmCorner"); } catch { /* */ } document.body.dataset.corner = /^[bt][lr]$/.test(c) ? c : "br";
    const e = $("readout"); let d = null;
    e.addEventListener("pointerdown", (v) => { if (document.body.classList.contains("fullmap") && v.button === 0) { d = { x: v.clientX, y: v.clientY, on: false }; e.setPointerCapture(v.pointerId); } });
    e.addEventListener("pointermove", (v) => { if (!d) return; const x = v.clientX - d.x, y = v.clientY - d.y; if (d.on || Math.hypot(x, y) > 8) { d.on = true; e.style.transform = `translate(${x}px, ${y}px)`; } });
    const drop = (v) => { if (!d) return; const on = d.on; d = null; if (!on) return; const r = e.getBoundingClientRect(); e.style.transform = "";
      if (v.type === "pointerup") keepClear(() => { const k = (r.top + r.height / 2 < innerHeight / 2 ? "t" : "b") + (r.left + r.width / 2 < innerWidth / 2 ? "l" : "r"); document.body.dataset.corner = k; try { localStorage.setItem("sre.fmCorner", k); } catch { /* */ } }); };
    e.addEventListener("pointerup", drop); e.addEventListener("pointercancel", drop); }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && document.body.classList.contains("fullmap") && !state.edit?.on && !document.querySelector("dialog[open]")) fullMap(false); });
  // the strip chart of the passage, under the slider it shares its time with: shown or not, remembered
  const strip = (on, keep) => { document.body.classList.toggle("nostrip", !on); $("stripBtn").setAttribute("aria-pressed", on); if (keep) { try { localStorage.setItem("sre.strip", on ? "1" : "0"); } catch { /* */ } map?.invalidateSize({ animate: false }); } if (state.result?.ok) $("slider").oninput?.(); };
  { let on = true; try { on = localStorage.getItem("sre.strip") !== "0"; } catch { /* private window */ } strip(on); $("stripBtn").onclick = () => strip(document.body.classList.contains("nostrip"), true); }
  $("foldMap").onclick = () => foldMap(!document.body.classList.contains("nomap"), true); $("sideBtn").onclick = () => setSide(!document.body.classList.contains("beside-map"), true);
  try { foldMap(localStorage.getItem("sre.nomap") === "1"); setSide(localStorage.getItem("sre.side") !== "0"); } catch { /* private window */ }
  const tall = $("tall"); tall.onclick = () => { const on = document.body.classList.toggle("tall"); tall.setAttribute("aria-expanded", on); tall.textContent = on ? "Smaller" : "Larger"; map?.invalidateSize({ animate: false }); if (state.result?.ok) $("slider").oninput?.(); };
  whereDefaults(false);
  const goalUI = () => {
    const r = $("goal").value === "rules";
    $("motorRulesBox").classList.toggle("off", !r || !$("motor").checked);
    for (const el of $("motorRulesBox").querySelectorAll("input")) if (el.id !== "motor") el.disabled = !r || !$("motor").checked;
    $("motor").disabled = !r;
    // motor speed and motor-sailing only mean something when the engine may run
    const eng = motorRules().on;
    $("engineBox").classList.toggle("off", !eng);
    for (const el of $("engineBox").querySelectorAll("input")) el.disabled = !eng;
    $("goalHint").textContent = goalText();
    $("dsReturnBox").hidden = !$("dsReturn").checked;
  };
  const RULES = ["motorTws", "motorVmg", "motorSog", "motorBelow", "motorFaster", "mWindOn", "mVmgOn", "mSogOn", "mBelowOn", "mFasterOn"], usual = (e) => (e.type === "checkbox" ? e.checked === e.defaultChecked : +e.value === +e.defaultValue);
  const std = () => { $("motorStd").hidden = RULES.every((id) => usual($(id))); };
  $("motorStd").onclick = () => { for (const id of RULES) { const e = $(id); if (e.type === "checkbox") e.checked = e.defaultChecked; else e.value = e.defaultValue; } save(); goalUI(); std(); $("motorTws").dispatchEvent(new Event("change", { bubbles: true })); };
  for (const id of RULES) $(id).addEventListener("change", std); std();
  // magnetic or true: every course on the page again; in the iPhone app, its own screens and the watch too
  const turned = (t) => { north.choose(t); $("north").value = north.true ? "true" : "magnetic"; if (state.result?.ok) { renderSummary(state.result); renderLegs(state.result); renderHourly(state.result); $("slider").dispatchEvent(new Event("input")); } state.manual?.draw(); };
  $("north").value = north.true ? "true" : "magnetic"; $("north").onchange = () => { turned($("north").value === "true"); if (APP) window.webkit.messageHandlers.app.postMessage({ north: $("north").value }); };
  window.sreNorth = (t) => { if (t !== north.true) turned(t); };
  addEventListener("storage", (e) => { if (e.key === "sre.north" && !APP) window.sreNorth(e.newValue === "true"); });
  $("fuelGph").addEventListener("change", () => { if (state.result?.ok) renderSummary(state.result); });
  $("goal").addEventListener("change", goalUI); $("dsReturn").addEventListener("change", goalUI);
  for (const el of $("motorRulesBox").querySelectorAll("input")) el.addEventListener("change", goalUI);
  const tzHint = () => { const t = departMs() || now; $("tzHint").textContent = `All times are ${{ PST: "Pacific Standard Time (PST)", PDT: "Pacific Daylight Time (PDT)", HST: "Hawaiʻi time (HST)" }[zn(t)] || "British Columbia's (UTC−7)"}. ${zoneNote(TZ, t)}${clock.offset(now) !== new Clock(Intl.DateTimeFormat().resolvedOptions().timeZone).offset(now) ? " This device is set to another time zone." : ""}`; };
  tzHint(); $("depart").addEventListener("change", tzHint);
  await loadPolars();
  loadLandmarks().then(() => state.manual?.draw()); drawWaypoints();                                     // (the map opens on your passage)
  goalUI();
  dayHint();
  showDestEstimate();
  for (const id of ["dayArrive", "dayMargin", "dayLeave", "depart", "dsFrom", "dsTo", "drFrom", "drTo", "dsReturn", "from"]) $(id).addEventListener("change", dayHint);
  for (const el of document.querySelectorAll(".panel input, .panel select, .toolbar input, .toolbar select")) el.addEventListener("change", () => { save(); sums(); });
  $("from").onchange = $("to").onchange = () => { state.knownEnd = null; save(); drawWaypoints(); };
  $("boat").onchange = () => { save(); boatWarn(); };
  $("airFt").addEventListener("change", () => { state.bridgeView?.draw(); if (state.result?.ok) renderSummary(state.result); state.manual?.check?.(); });
  $("legGain").addEventListener("change", repick); $("legMax").addEventListener("change", repick);
  $("eff").addEventListener("change", boatWarn); $("kite").addEventListener("change", save);
  $("gps").onclick = fromHere; for (const b of document.querySelectorAll("[data-by]")) b.onclick = () => tab(b.dataset.by);
  $("addVia").onclick = () => { addVia(); save(); drawWaypoints(); };
  $("startOver").onclick = startOver;
  $("swap").onclick = () => { if (!$("to").value) return status("Choose where to first."); const a = $("from").value; $("from").value = $("to").value; $("to").value = a; save(); drawWaypoints(); };
  for (const b of document.querySelectorAll("[data-pick]")) b.onclick = () => { if (state.nogo.drawing) state.nogo.stop(); state.picking = b.dataset.pick; view("map"); $("maphint").textContent = `${PHONE.matches ? "Tap" : "Click"} the chart ${b.dataset.pick === "from" ? "where you'll start" : "where you'll finish"}`; $("maphint").hidden = false; map.getContainer().style.cursor = "crosshair"; };
  $("polarFile").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const text = await f.text(), P = parsePolar(text, f.name.replace(/\.[^.]+$/, ""));
      await api("/api/polars", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: f.name, text }) });
      state.polars[`file:${f.name}`] = P; await loadPolars(); $("boat").value = `file:${f.name}`; save(); boatWarn();
      status(`Loaded polar ${P.name}: ${P.tws.length} wind speeds × ${P.twa.length} angles (${P.tws[0]}–${P.tws.at(-1)} kt, ${P.twa[0]}–${P.twa.at(-1)}°).`);
    } catch (err) { alert(`Couldn't read that polar: ${err.message}`); }
  };
  $("dest").onclick = () => destinations();
  $("quit").onclick = async () => {
    if (!confirm("Quit Sail Router Explorer? The helper stops; your downloaded data, charts, polars and reports stay in the folder. Start it again with “Start Sail Router Explorer”.")) return;
    state.pool.terminate();
    try { await api("/api/quit", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }); } catch { /* already gone */ }
    document.body.innerHTML = `<div style="font:16px -apple-system,sans-serif;padding:40px;max-width:560px"><h2>Sail Router Explorer has stopped.</h2><p>Your downloaded model data, charts, polars and reports are kept in the app's folder and used again next time.</p><p>To start again, double-click <b>Start Sail Router Explorer.command</b> in the folder. You can close this tab.</p></div>`;
  };
  $("dsReset").onclick = (e) => { e.preventDefault(); whereDefaults(true); };
  for (const b of document.querySelectorAll(".modes [data-mode]")) b.onclick = () => setMode(b.dataset.mode);
  for (const b of document.querySelectorAll(".views [data-view]")) b.onclick = () => view(b.dataset.view);
  state.manual = new ManualRoute({ map, el: $("manual"), hint: $("maphint"), region: REGION, magvar: MAGVAR, app: APP, touch: () => PHONE.matches, show: (v) => view(v), see: (b) => fitMap(b), places: () => state.places, landmarks: () => state.landmarks || [], charts: () => state.nogo.charts(), save: (n, t) => saveFile(n, t, "application/gpx+xml"), go: () => phoneGo(), version: () => state.catalog?.version || "",
    limits: () => ({ mast: +$("airFt").value / FT, minDm: +$("minDepth").value, zones: state.nogo.zones, closed: $("closedAreas").checked }), shut: (R) => shutGrid(R.land, R.haz, +$("minDepth").value, [...state.nogo.zones, ...($("closedAreas").checked ? closedAreas(R) : [])], R.proj),
    ask: async (t, h, ok) => !!(await dialog(t, h, ok)), here: (ok) => { status("Finding where you are…", true); getPosition(({ coords: c }) => { status(`Your position${c.accuracy > 200 ? `, to within ${Math.round(c.accuracy / 50) * 50} m` : ""}, added.`); ok({ lat: c.latitude, lon: c.longitude }); }, () => status(`Your position couldn't be found: is location allowed in ${APP ? "the phone's Settings" : "the browser's settings"}?`)); },
    depart: () => $("depart").value, setDepart: (v) => { $("depart").value = v; $("depart").dispatchEvent(new Event("change", { bubbles: true })); }, sail: (pts, name, better) => ownRoute(pts, name, better),
    plan: (pts) => {
      const ids = pts.map((p) => { const id = `map:${p.lat.toFixed(4)},${p.lon.toFixed(4)}`; state.custom[id] = { id, name: p.name, lat: p.lat, lon: p.lon, kind: "custom" }; return id; });
      placeOptions($("from"), ids[0]); placeOptions($("to"), ids.at(-1)); $("vias").innerHTML = ""; for (const v of ids.slice(1, -1)) addVia(v); state.knownEnd = null; save(); setMode("plan"); view("plan"); drawWaypoints(); status("Your waypoints are in the planner: press Plan route."); } });
  state.nogo.charts().then((R) => { state.bridges ??= R.bridges || null; state.bridgeView.set(state.bridges); state.bridgeView.show(linesOn.bridges); }, () => {});
  state.noticeView = new NoticeView({ L, map, esc, near: () => noticesOn(state.result)?.filter((q) => !q.other), stop: () => { state.bridgeView.close(); state.pilotView?.close(); }, body: (n, q) => `<p class="hint">${esc([n.kind !== n.name && n.kind, n.where, noticeDates(n)].filter(Boolean).join(" · "))}</p>${q ? `<p><b>${offLine(q)[0].toUpperCase()}${offLine(q).slice(1)}</b> at ${fmtT(q.t)}.</p>` : ""}<p>${linked(n.text)}</p><p class="hint">US Coast Guard. ${noticesFrom()}.${noticesDo(false) ? " Newer ones may be missing: see the map's <b>Key</b>." : ""}</p>` });
  state.noticeView.show(linesOn.notices); loadNotices();
  state.pilotView = new NoticeView({ L, map, esc, cls: "cp", label: "Coast Pilot", far: 9, gap: 60, inView: true, icon: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 6c-2-1.500-5-2-8-2v14c3 0 6 .5 8 2 2-1.500 5-2 8-2V4c-3 0-6 .5-8 2Zm0 0v14" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
    near: () => pilotOn(state.result)?.filter((q) => !q.water).map((q) => ({ ...q, n: { id: q.p.id } })), stop: () => { state.bridgeView.close(); state.noticeView.close(); },
    body: (n, q) => `${n.p.marks.length ? `<p class="hint">${esc(n.p.marks.join(" · "))}</p>` : ""}${q ? `<p><b>${offLine(q)[0].toUpperCase()}${offLine(q).slice(1)}</b> at ${fmtT(q.t)}.</p>` : ""}${pilotWords(n.p)}<p class="hint">${pilotFrom()}. Numbers are chapter and paragraph.</p>` });
  state.pilotView.show(linesOn.pilot); if (linesOn.pilot) loadPilot();
  // the warnings' triangles, in the same kind of card
  state.warnView = new NoticeView({ L, map, esc, label: "Warning", near: () => [], stop: () => { state.bridgeView.close(); state.noticeView.close(); state.pilotView.close(); },
    body: ({ w }) => `${[w, ...(w.more || [])].map((q, i) => (i ? `<p><b>Warning ${q.n}: ${esc(q.word)}</b></p>` : "") + warningWords(q) + (partOf(q.a) ? `<p class="hint">${partSays(partOf(q.a))}</p>` : "")).join("")}${w.more?.length ? '<p class="hint">Click the mark to zoom in until they part.</p>' : ""}<p><button type="button" class="link" data-sum>Show in Results</button></p>`,
    shut: () => lightUp([]),
    filled: (c, s) => { lightUp([s.n.w, ...(s.n.w.more || [])].map((q) => q.a)); c.querySelector("[data-sum]").onclick = () => { state.warnView.close(); toWarning(s.n.w.a); }; } });
  for (const v of ["noticeView", "pilotView"]) { const was = state[v].stop; state[v].stop = () => { was(); state.warnView.close(); }; }
  showLines();                                                                          // (the key's switches work before any route)
  wireFind(); view("plan"); PHONE.addEventListener("change", () => view(document.body.dataset.view));
  setMode(s.mode || "plan"); $("plan").onclick = plan; $("sweep").onclick = sweep; $("sens").onclick = () => sensitivity(); $("sensShort").onclick = () => sensitivity(true, false); $("mc").onclick = () => monteCarlo();
  $("cmp").onclick = compareModels; $("chk").onclick = checkStations;
  $("stop").onclick = $("destStop").onclick = () => { if (performance.now() - state.busyAt < 600) return; state.gen++;      // (the second half of a double tap on Plan route isn't a Stop)
    state.after = false; state.pool.terminate(); busy(false); status("Stopped."); };
  for (const id of ["dsFrom", "dsTo", "dsStep", "dsMinNm", "dsMaxNm", "dsReturn", "drFrom", "drTo", "dsArrive", "dayArrive", "dayMargin", "dayLeave", "from"]) $(id).addEventListener("change", showDestEstimate);
  $("refresh").onclick = async () => { status("Checking for newer runs…", true); const no = `Couldn't reach the ${inBC() ? "Canadian forecast server" : "forecast servers"} to check: plans use the forecasts stored here.`; try { await loadCatalog(true); } catch (e) { console.error(e); return status(no); } status(windModels().some((m) => (m.upstream || []).some((r) => r.cycle)) ? "The list of forecasts is up to date (checked within the last 10 minutes)." : no); };
  $("depart").onchange = () => { save(); loadCatalog(true).catch(() => loadCatalog(false)); };      // (the newest runs too: the server keeps that check 10 minutes)
  for (const id of ["windUse", "steadyKn", "windOrder", "curMode", "swellMode", "refs", "weather", "quarter", "autoSens", "from", "to"]) $(id).addEventListener("change", () => state.catalog && renderModels());
  $("gpx").onclick = gpx; $("kml").onclick = kml; $("csv").onclick = csv; $("voyage").onclick = voyage; $("print").onclick = () => report(); $("handover").onclick = card; $("passageOut").onclick = exportPassage; $("saveHere").onclick = saveSetup; startShelf();
  $("backup").onclick = backUp;
  for (const b of document.querySelectorAll(".toolbar [data-sure]")) b.onclick = () => tab(b.dataset.sure);
  $("gateKn").addEventListener("change", () => state.result && renderGates(state.result));
  $("swBy").onchange = () => { if (state.sweep) { renderSweep(); alts(); } };
  // settings that fold away: closed until opened (remembered), each with its values on one line
  let open = []; try { open = JSON.parse(localStorage.getItem("sre.open")) || []; } catch { /* private window */ }
  for (const sec of document.querySelectorAll(".panel section.fold")) {
    const h = sec.querySelector("h2"), set = (yes) => { sec.classList.toggle("collapsed", !yes); h.setAttribute("aria-expanded", yes); };
    h.tabIndex = 0; h.setAttribute("role", "button"); set(open.includes(sec.dataset.fold));
    const flip = () => { set(sec.classList.contains("collapsed")); try { localStorage.setItem("sre.open", JSON.stringify([...document.querySelectorAll(".panel section.fold:not(.collapsed)")].map((x) => x.dataset.fold))); } catch { /* */ } };
    h.onclick = flip; h.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); } };
  }
  { const at = () => (PHONE.matches ? document.querySelector(".tabs").append($("saveMenu")) : $("foldMap").after($("saveMenu"))); at(); PHONE.addEventListener("change", at); }      // (a phone's top bar has no room for it)
  document.addEventListener("click", (e) => { const m = $("saveMenu"); if (m.open && (!m.contains(e.target) || e.target.closest("button"))) m.open = false; });
  // the map's key: open on a big screen until closed, closed on a phone until opened
  const key = (yes, keep) => { $("mapKey").classList.toggle("shut", !yes); $("keyBtn").setAttribute("aria-expanded", yes); if (keep) try { localStorage.setItem("sre.key", yes ? "1" : "0"); } catch { /* */ } };
  let k0 = null; try { k0 = localStorage.getItem("sre.key"); } catch { /* */ }
  key(!PHONE.matches && (k0 ? k0 === "1" : innerWidth >= 1500)); $("keyBtn").onclick = () => key($("mapKey").classList.contains("shut"), !PHONE.matches); $("keyClose").onclick = () => key(false, !PHONE.matches);
  startApp(map, packUnderway); if (APP) window.sreApp = forApp;
  { const u = L.control({ position: "topleft" }); u.onAdd = () => { const b = L.DomUtil.create("button", "here-now"); b.type = "button"; b.title = "Where I am now, and the forecast there"; b.setAttribute("aria-label", b.title); b.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M12 2v4M12 18v4M2 12h4M18 12h4"/><circle cx="12" cy="12" r="6" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2" fill="currentColor"/></svg>'; L.DomEvent.disableClickPropagation(b); b.onclick = whereNow; return b; }; u.addTo(map); }
  sums();
  status("Checking for newer model runs…", true);
  await loadCatalog(false);
  await firstWord();
  let waitingFile = null; try { waitingFile = sessionStorage.getItem(TO_OPEN); sessionStorage.removeItem(TO_OPEN); } catch { /* */ }
  if (waitingFile) return void openPassage(waitingFile);
  { let q = null; try { q = sessionStorage.getItem(OPEN_TRIP); sessionStorage.removeItem(OPEN_TRIP); } catch { /* */ } if (q) { await state.shelfReady; const [t, r, k] = q.split(" "); return void openTrip(t, r, k); } }
  if (await again()) return;
  loadCatalog(true).then(() => state.busy || status(ready())).catch((e) => status(`Couldn't check for newer forecasts (${e.message}): plans use the ones stored here.`));
}
main().catch((e) => { console.error(e); status(`Error starting: ${e.message}`); });
