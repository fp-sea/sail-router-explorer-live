// Trips: every finished plan kept with all its results, to open again as it was. Pure: no page, no storage (shelf.js has that).
//
// A trip is one passage on one day: the same places, leaving the same day. Each way it was planned is a run of it: other settings, a newer forecast, a line
// changed by hand. The same settings, forecast and line again are the same run. What lists and names them is a small record (readTrip); a run's results are a file of their own.
export const FORMAT = "sail-router-trip", VERSION = 1, MOST = 100, RUNS = 20, TRASH_DAYS = 30;

const clean = (s, n = 120) => String(s ?? "").replace(/[\u0000-\u001f<>&"`]/g, " ").replace(/\s+/g, " ").trim().slice(0, n), num = (x) => (Number.isFinite(x) ? x : null), when = (x) => (+x > 0 && +x < 1e14 ? +x : null);
export const newId = (k = "t") => `${k}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8).padEnd(6, "0")}`;
export const okId = (s) => /^[a-z0-9]{6,40}$/.test(s);
// A short mark of a text (53 bits: for telling a few thousand apart, not for keeping secrets)
export function mark(s) {
  let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
const dayIn = (t, tz) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
export const tripKey = ({ region, points, t0, tz }) => `${region}|${points.map((p) => `${(+p.lat).toFixed(3)},${(+p.lon).toFixed(3)}`).join(";")}|${dayIn(t0, tz)}`;
const at = (t, tz, o) => new Intl.DateTimeFormat("en-US", { timeZone: tz, hour12: false, ...o }).format(new Date(t));
export const dayText = (t, tz) => at(t, tz, { weekday: "short", month: "short", day: "numeric" }).replace(",", ""), timeText = (t, tz) => at(t, tz, { hour: "2-digit", minute: "2-digit" }).replace(/^24/, "00");
const yearText = (t, tz, now) => (at(t, tz, { year: "numeric" }) === at(now, tz, { year: "numeric" }) ? "" : ` ${at(t, tz, { year: "numeric" })}`);
// The run a trip is named for, and opens with: the newest, before any worked out under way
export const mainRun = (t) => { const ashore = t.runs.filter((r) => r.kind !== "under"); return newest(ashore.length ? { runs: ashore } : t); };
// The name it gives itself: the places, and when it leaves. Yours, if you gave it one
export const newest = (t) => t.runs.reduce((a, r) => (!a || r.at > a.at ? r : a), null);
export function autoName(t, now = Date.now()) { const d = mainRun(t)?.dep; return `${t.from} to ${t.to}${d ? `, ${dayText(d, t.tz)}${yearText(d, t.tz, now)}, ${timeText(d, t.tz)}` : ""}`; }
export const nameOf = (t, now) => t.named || autoName(t, now);

// A record as read from storage or from someone's file: only what's known, and nothing that could be markup
const KINDS = ["plan", "own", "edited", "other", "under", "sweep", "setup"];
function readRun(r) {
  if (!okId(String(r?.id))) return null; const list = (x) => (Array.isArray(x) ? x : []).slice(0, 12).map((s) => clean(s, 30));
  return { id: r.id, at: when(r.at) || Date.now(), kind: KINDS.includes(r.kind) ? r.kind : "plan", sig: clean(r.sig, 40), dep: when(r.dep), arr: when(r.arr), hours: num(r.hours), nm: num(r.nm), motorH: num(r.motorH), gust: num(r.gust), wind: clean(r.wind, 60), has: list(r.has), note: clean(r.note, 80), app: clean(r.app, 12), plan: clean(r.plan, 60), used: !!r.used, bytes: num(r.bytes) || 0 };
}
export function readTrip(d) {
  if (!d || !okId(String(d.id))) return null; let tz = clean(d.tz, 40); try { new Intl.DateTimeFormat("en-US", { timeZone: tz || "x" }); } catch { tz = "America/Los_Angeles"; }
  const runs = (Array.isArray(d.runs) ? d.runs : []).map(readRun).filter(Boolean); if (!runs.length) return null;
  return { v: VERSION, id: d.id, key: clean(d.key, 2000), region: clean(d.region, 40), tz, from: clean(d.from, 60) || "Start", to: clean(d.to, 60) || "Finish", named: clean(d.named), notes: String(d.notes ?? "").replace(/[\u0000-\u0009\u000b-\u001f<>]/g, " ").slice(0, 2000), star: !!d.star, steered: when(d.steered), sailed: when(d.sailed), gone: when(d.gone), at: when(d.at) || runs[0].at, runs };
}
export const safe = (t) => !!(t.star || t.named || t.notes || t.steered || t.sailed), lastAt = (t) => newest(t)?.at || t.at;
// What to clear out: { trips: for good, runs: [{ trip, id }] }. Trips of yours (starred, named, with notes, steered by, with a track) never go by themselves, nor a run you steered by
export function toClear(list, now = Date.now(), most = MOST) {
  const live = list.filter((t) => !t.gone).sort((a, b) => lastAt(b) - lastAt(a));
  return { trips: [...live.slice(most).filter((t) => !safe(t)), ...list.filter((t) => t.gone && now - t.gone > TRASH_DAYS * 864e5)].map((t) => t.id),
    runs: live.flatMap((t) => [...t.runs].sort((a, b) => b.at - a.at).slice(RUNS).filter((r) => !r.used).map((r) => ({ trip: t.id, id: r.id }))) };
}

// ---- a run's results as text. They're objects that point at one another (the turn-back points at the plan they belong to, two tables at the same route): each is written
// once, and comes back as one. Numbers keep nine figures (a position to 10 cm) and times their millisecond; what JSON can't say (no number, a set, a typed list) is spelled out.
const SKIP = new Set(["noticed", "piloted"]), TYPED = { Float32Array, Float64Array, Uint8Array, Int16Array, Uint16Array, Int32Array, Uint32Array };
const simple = (o) => { const p = Object.getPrototypeOf(o); return Array.isArray(o) || p === null || p === Object.prototype || o instanceof Map || o instanceof Set || o instanceof Date || (ArrayBuffer.isView(o) && o.constructor.name in TYPED); };
const entries = (o) => Object.entries(o).filter(([k, v]) => v !== undefined && typeof v !== "function" && !SKIP.has(k) && k !== "__proto__");
export function write(root) {
  const seen = new Map(), ids = new Map();
  const count = (o) => {
    if (o === null || typeof o !== "object" || !simple(o)) return; const n = seen.get(o) || 0; seen.set(o, n + 1); if (n || ArrayBuffer.isView(o) || o instanceof Date) return;
    if (Array.isArray(o) || o instanceof Set) for (const v of o) count(v); else if (o instanceof Map) for (const [k, v] of o) { count(k); count(v); } else for (const [, v] of entries(o)) count(v);
  };
  const body = (o) => (Array.isArray(o) ? Array.from(o, put) : o instanceof Map ? { $m: [...o].map((e) => e.map(put)) } : o instanceof Set ? { $s: [...o].map(put) } : o instanceof Date ? { $d: +o } : ArrayBuffer.isView(o) ? { $t: o.constructor.name, $a: Array.from(o, put) } : Object.fromEntries(entries(o).map(([k, v]) => [k, put(v)])));
  const put = (v) => {
    if (typeof v === "number") return Number.isInteger(v) ? v : Number.isFinite(v) ? (Math.abs(v) < 1e6 ? +v.toPrecision(9) : Math.round(v * 1000) / 1000) : { $n: String(v) };
    if (v === undefined || typeof v === "function" || typeof v === "symbol") return { $n: "undefined" }; if (v === null || typeof v !== "object") return typeof v === "bigint" ? Number(v) : v; if (!simple(v)) return null;
    if (seen.get(v) < 2) return body(v); if (ids.has(v)) return { $r: ids.get(v) }; const i = ids.size; ids.set(v, i); return { $i: i, $v: body(v) };
  };
  count(root); return put(root);
}
export function read(d) {
  const refs = [], own = Object.hasOwn;
  const say = (s) => s.replace(/</g, "‹").replace(/>/g, "›").replace(/"/g, "”");      // (a file can be anyone's, and these end up on the page)
  const make = (v, i) => {
    const keep = (o) => { if (i != null) refs[i] = o; return o; };
    if (Array.isArray(v)) { const a = keep([]); for (const x of v) a.push(get(x)); return a; }
    if (own(v, "$m")) { const m = keep(new Map()); for (const [k, x] of v.$m) m.set(get(k), get(x)); return m; } if (own(v, "$s")) { const s = keep(new Set()); for (const x of v.$s) s.add(get(x)); return s; }
    if (own(v, "$d")) return keep(new Date(+v.$d)); if (own(v, "$t")) { if (!own(TYPED, v.$t)) throw new Error("it has something this version can't read"); return keep(TYPED[v.$t].from(v.$a, (x) => get(x))); }
    const o = keep({}); for (const [k, x] of Object.entries(v)) if (k !== "__proto__") o[k] = get(x); return o;
  };
  const get = (v) => {
    if (typeof v === "string") return say(v); if (v === null || typeof v !== "object") return v;
    if (!Array.isArray(v)) { if (own(v, "$n")) return { NaN, Infinity, "-Infinity": -Infinity }[v.$n]; if (own(v, "$r")) return refs[v.$r]; if (own(v, "$i")) return v.$v === null || typeof v.$v !== "object" ? null : make(v.$v, +v.$i); }
    return make(v, null);
  };
  return get(d);
}
// A run's file: how the planner was set (a passage file: passage.js) and, if it was planned, everything that came of it
export const writeRun = ({ app = "", region, setup, data = null }) => JSON.stringify({ format: FORMAT, version: VERSION, app, region, setup, ...(data ? { data: write(data) } : {}) });
export function readRunFile(text) {
  let d; try { d = JSON.parse(text); } catch { throw new Error("its file is damaged"); } if (d?.format !== FORMAT) throw new Error("its file isn't a trip"); if (!(d.version <= VERSION)) throw new Error("it was kept by a newer version of this app: update first");
  return { app: clean(d.app, 12), region: clean(d.region, 40), setup: typeof d.setup === "string" ? d.setup : "", data: d.data ? read(d.data) : null };
}
// The same run worked out further, or again: what the older file has and the newer hasn't stays. The parts that say which plan they belong to are told the new one
export function together(now, was) {
  if (!was?.result || !now?.result) return now; const o = { ...now };
  for (const k of ["sens", "mc", "cmp", "check", "sweep", "ways", "esc"]) if (o[k] == null && was[k] != null) { o[k] = was[k]; if (k === "sens") o.base = was.base; if ((k === "ways" || k === "esc") && o[k].of) o[k].of = now.result; if (k === "mc" && o[k].own === was.result) o[k].own = now.result; }
  return o;
}
export const partsOf = (d) => [["sens", "Sensitivity"], ["cmp", "Models"], ["mc", "Monte Carlo"], ["sweep", "Departures"]].filter(([k]) => d?.[k]).map(([, n]) => n);
