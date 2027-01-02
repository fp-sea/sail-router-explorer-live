// A passage file: where, when, with which boat and settings, so the same passage can be run again later on fresh forecasts.
//
// It has to open in every later version, so it doesn't depend on how the page is built:
//   * Each setting has a permanent name here, with its unit. The page's own ids are only the right-hand side: they may change, the names may not.
//   * A setting that is renamed goes in RENAMED, one that is dropped in RETIRED. Neither is ever just deleted.
//   * A setting the file lacks (added since) takes the app's standard value; one this version doesn't know is left out. Both are said.
//   * Places go by name and by position: a harbor that has gone or moved is still found.
//   * If the layout of the file itself ever changes, FORMAT_VERSION goes up and STEPS gets a function from the old one to the next.
// tests/passage.test.mjs checks all this against a file from each version (tests/fixtures/passage-v*.json: never edit those).

import { readZones } from "./avoid.js?v=20270102055014";
export const FORMAT = "sail-router-passage", FORMAT_VERSION = 1;
// name in the file: [id on the page, what it's called when something has to be said about it]
export const SETTINGS = {
  route_goal: ["goal", "Route goal"], polar_percent: ["eff", "Polar %"], tack_s: ["tackS", "Tack time"], min_apparent_wind_kt: ["minAws", "Sails need apparent wind"], fly_asymmetric: ["kite", "Fly the asymmetric"],
  motor_rules: ["motor", "Motor rules"], motor_sail: ["motorSail", "Motor-sail"], motor_speed_kn: ["motorKn", "Motor speed"], fuel_gal_per_hour: ["fuelGph", "Fuel per engine hour"], motor_if_sog_under: ["mSogOn", "Motor at low progress over the ground"], motor_sog_under_kn: ["motorSog", "Motor: progress over the ground under"],
  motor_if_wind_under: ["mWindOn", "Motor in light wind"], motor_wind_under_kt: ["motorTws", "Motor: wind under"], motor_if_vmg_under: ["mVmgOn", "Motor at low VMG"], motor_vmg_under_kn: ["motorVmg", "Motor: VMG under"],
  motor_if_speed_under: ["mBelowOn", "Motor at low speed"], motor_speed_under_kn: ["motorBelow", "Motor: sailing speed under"], motor_if_faster: ["mFasterOn", "Motor when faster"], motor_faster_by_kn: ["motorFaster", "Motor: faster by"],
  plan_with: ["windUse", "Plan with"], steady_speed_kn: ["steadyKn", "Steady speed"], wind_models: ["windOrder", "Wind models"], wind_every_15_min: ["quarter", "15-minute wind"], currents: ["curMode", "Currents"], current_smoothing_km: ["smooth", "Smooth model eddies"], swell: ["swellMode", "Swell"], ensemble: ["refs", "Ensemble"], weather: ["weather", "Also weather"],
  clear_of_land_nm: ["clearNm", "Clear of land"], charted_depth_at_least_dm: ["minDepth", "Charted depth at least"], keep_out_of_closed_areas: ["closedAreas", "Keep out of closed areas"], max_gust_kt: ["maxGust", "Max gust"], max_current_kn: ["maxCur", "Strongest current in narrows"], mast_height_ft: ["airFt", "Mast height above the water"], tide_gate_kn: ["gateKn", "Tide gate open under"], avoid_dangerous_wind_against_current: ["avoidDanger", "Avoid dangerous wind against current"], allow_waiting: ["hold", "Allow waiting"],
  time_step_min: ["dtMin", "Time step"], steadier_helm: ["steady", "Steadier helm"], leg_must_save_min: ["legGain", "An extra waypoint must save"], most_legs: ["legMax", "Most legs"],
  arrive_before_sunset: ["dayArrive", "Arrive before sunset"], before_sunset_h: ["dayMargin", "Hours before sunset"], leave_after_sunrise: ["dayLeave", "Leave after sunrise"],
  departures_every_min: ["swStep", "Departures every"], departures_best_by: ["swBy", "Best departure by"], sensitivity_with_plan: ["autoSens", "Sensitivity after every plan"],
  where_every_min: ["dsStep", "Where to go: every"], where_rank_by: ["dsBy", "Where to go: rank by"], where_most_nm: ["dsMaxNm", "Where to go: at most"], where_least_nm: ["dsMinNm", "Where to go: at least"], where_most_h: ["dsMaxH", "Where to go: passage at most"], where_return: ["dsReturn", "Where to go: and back"],
  monte_carlo_method: ["mcMethod", "Monte Carlo method"], monte_carlo_days: ["mcN", "Monte Carlo days"], monte_carlo_older_runs: ["mcRuns", "Monte Carlo older runs"], monte_carlo_refs_members: ["mcMembers", "Monte Carlo REFS members"], monte_carlo_eddy_km: ["mcEddy", "Monte Carlo eddies"],
  monte_carlo_centre: ["mcCentre", "Monte Carlo center"], monte_carlo_weights: ["mcWeights", "Monte Carlo weights"], monte_carlo_extent_km: ["mcL", "Monte Carlo extent"], monte_carlo_hours: ["mcTau", "Monte Carlo duration"],
};
export const RENAMED = {};      // old name → the name it has now
export const RETIRED = {};      // name → what to say when a file has it
const STEPS = {};               // file version → (file) → the file as the next version would have written it

const clean = (s, n = 80) => String(s ?? "").replace(/[\u0000-\u001f<>&"`]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const point = (p) => { const lat = +p?.lat, lon = +p?.lon; if (p?.lat == null || p?.lon == null || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) throw new Error("a place in it has no position"); return { name: clean(p.name) || "Saved point", lat, lon }; };

// get: id → the control's value (true/false, or text)
export function writePassage({ app, region, points, departLocal, departUtc, boat, get, zones = [], result, now = Date.now() }) {
  const settings = {}; for (const [k, [id]] of Object.entries(SETTINGS)) { const v = get(id); if (v !== undefined) settings[k] = v; }
  const P = points.map((p) => ({ name: p.name, lat: +p.lat.toFixed(5), lon: +p.lon.toFixed(5) }));
  return { format: FORMAT, version: FORMAT_VERSION, app, saved: new Date(now).toISOString(), region, from: P[0], via: P.slice(1, -1), to: P.at(-1), depart: { local: departLocal, utc: departUtc }, boat, settings, ...(zones.length ? { no_go_zones: zones } : {}), ...(result ? { result } : {}) };
}

// → the file in this version's layout, names made current, with anything worth saying in notes. Throws, in plain words, if it isn't one.
export function readPassage(text) {
  if (text.length > 2e6) throw new Error("it is too big to be a passage file");
  let d; try { d = JSON.parse(text); } catch { throw new Error("it isn't a passage file (not readable as JSON)"); }
  if (d?.format !== FORMAT) throw new Error("it isn't a passage file from Sail Router Explorer");
  const notes = []; let v = Math.max(1, Math.floor(+d.version) || 1);
  if (v > FORMAT_VERSION) notes.push(`It was saved by a newer version (${clean(d.app, 12) || "unknown"}): what this one understands is used.`);
  for (; v < FORMAT_VERSION; v++) d = STEPS[v](d);
  const settings = {};
  for (const [k0, val] of Object.entries(d.settings || {})) {
    const k = Object.hasOwn(RENAMED, k0) ? RENAMED[k0] : k0;
    if (Object.hasOwn(SETTINGS, k)) settings[k] = val; else notes.push(Object.hasOwn(RETIRED, k) ? RETIRED[k] : `“${clean(k0, 40)}” isn't a setting in this version: left out.`);
  }
  const local = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(d.depart?.local) ? d.depart.local : null, r = d.result, num = (x) => (Number.isFinite(x) ? x : null);
  return { app: clean(d.app, 12), saved: Date.parse(d.saved) || null, region: clean(d.region, 40), from: point(d.from), via: (Array.isArray(d.via) ? d.via : []).slice(0, 20).map(point), to: point(d.to), depart: { local, utc: Date.parse(d.depart?.utc) || null },
    boat: { name: clean(d.boat?.name), polar: d.boat?.polar || null }, settings, notes, zones: readZones(d.no_go_zones), result: r && num(r.hours) ? { depart: Date.parse(r.depart) || null, hours: r.hours, nm: num(r.nm), motor_h: num(r.motor_h), max_gust_kt: num(r.max_gust_kt) } : null };
}

// What to set on the page. control: id → {type: "check" | "number" | "choice" | "models", standard, min, max, options}, or null if the page has no such control
export function settingsFor(settings, control) {
  const set = [], notes = [], added = [];
  for (const [k, [id, label]] of Object.entries(SETTINGS)) {
    const c = control(id); if (!c) continue;
    if (!Object.hasOwn(settings, k)) { set.push([id, c.standard]); added.push(label); continue; }
    let v = settings[k];
    if (c.type === "check") v = v === true || v === "true";
    else if (c.type === "number") {
      const x = v === "" || v == null ? NaN : +v;
      if (!Number.isFinite(x)) { notes.push(`${label}: “${clean(v, 20)}” isn't a number, so ${c.standard} is used.`); v = c.standard; }
      else { const y = Math.min(c.max ?? Infinity, Math.max(c.min ?? -Infinity, x)); if (y !== x) notes.push(`${label}: ${x} is outside what this version allows, so ${y} is used.`); v = String(y); }
    } else if (c.type === "models") {
      const all = String(v).split("+"), here = all.filter((m) => c.options.includes(m)); v = here.length ? here.join("+") : c.standard;
      if (here.length < all.length) notes.push(`${label}: ${clean(all.filter((m) => !c.options.includes(m)).join(", "), 40)} isn't offered here now${here.length ? "" : "; the standard ones are used"}.`);
    } else if (!c.options.includes(String(v))) { notes.push(`${label}: “${clean(v, 30)}” isn't a choice now, so the standard one is used.`); v = c.standard; } else v = String(v);
    set.push([id, v]);
  }
  if (added.length) notes.push(`Added since this was saved, at the standard value: ${added.join(", ")}.`);
  return { set, notes };
}

// The place a saved point is now: the same name within a mile, or anything at the very spot; else null (the saved position is used)
export function samePlace(p, places) {
  const nm = (q) => Math.hypot(q.lat - p.lat, (q.lon - p.lon) * Math.cos((p.lat * Math.PI) / 180)) * 60;
  return places.find((q) => q.name === p.name && nm(q) <= 1) || places.filter((q) => nm(q) <= 0.05).sort((a, b) => nm(a) - nm(b))[0] || null;
}
