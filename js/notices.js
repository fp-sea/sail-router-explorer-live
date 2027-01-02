// The US Coast Guard's notices to mariners along a route: lights out, marks missing, hazards, work, events, closed and naval areas.
// They're published as map data (GeoJSON), each with its place, dates and words, so they're matched by position and date: nothing is guessed from the text.
// The files are for the whole country and refreshed daily. Here they're cut to a region (gather), put in plain words, and matched to a route (along).
export const SOURCE = "https://navcen.uscg.gov/sites/default/files/msi/", PAGE = "https://www.navcen.uscg.gov/msi";
// People's addresses stay with the Coast Guard: the website shows none
export const noMail = (list) => { for (const n of list) n.text = n.text.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "(email address in the Coast Guard's notice)"); return list; };
export const NM = 1.0;                                    // how near the line a notice counts (nm)
const SPREAD = 36 * 3600e3, OLD = 7 * 864e5, KM = 111.12, NMKM = 1.852, DAY = 864e5;
// file → what it's called here, and how near the line it's a warning rather than a row in the table (nm)
const KINDS = { hazNav: ["Hazard", 0.5], safeZone: ["Safety zone", 0.5], navalAct: ["Naval activity", 0.5], msib: ["Safety bulletin", 0.5], discFedAid: ["Light or mark", 0.3], tmpChange: ["Mark changed for now", 0.3],
  discPriAid: ["Private light or mark"], change: ["Mark changed"], changeAdvNot: ["Change coming"], bridge: ["Bridge"], marCon: ["Work on the water"], marEvent: ["Event"], misc: ["Notice"], autoVessel: ["Unmanned vessel"], spaceOps: ["Space operations"], tessAdv: ["Advisory"] };
// (autoVessel's points are in a file named differently from the rest)
export const FILES = Object.keys(KINDS).flatMap((k) => (/Aid$|^tmpChange|^change/.test(k) ? [k] : k === "spaceOps" ? [`${k}Poly`] : [k === "autoVessel" ? `${k}Point` : k, `${k}Line`, `${k}Poly`]));

// The Coast Guard's short codes for what's wrong with a light or mark
const CODES = { "LT EXT": "light out", "LT IMCH": "light shows the wrong pattern", "REDUCED INT": "light dim", "REDUCED INTENSITY": "light dim", "NIGHT LT BURNING DAY": "light on by day", MISSING: "missing", "OFF STA": "out of position", "OFF STATION": "out of position", ADRIFT: "adrift", SINKING: "sinking",
  "STRUCT DEST": "structure destroyed", "STRUCT DMGD": "structure damaged", "STRUCT MISSING": "structure missing", "BUOY DMGD": "buoy damaged", "DAYMK MISSING": "daymark missing", "DAYMK DMGD": "daymark damaged", "DAYMK IMCH": "daymark not as charted", "DBD DEST": "dayboard destroyed", "DBD DMGD": "dayboard damaged",
  "SS INOP": "sound signal not working", "SS IMCH": "sound signal not as charted", "RAC INOP": "radar beacon not working", "AIS INOP": "AIS signal not working", "HAZ NAV": "a hazard to navigation", TRLB: "a lighted buoy there for now", TRUB: "an unlighted buoy there for now", TRLT: "a temporary light there",
  DISCONTINUED: "discontinued", "DISCONTINUED FOR DREDGING": "discontinued for dredging", RELOCATED: "moved", "RELOCATED FOR DREDGING": "moved for dredging", ESTABLISHED: "established", "MSLD SIG": "misleading signal", "STATUS UNREPORTED": "not as charted", OTHER: "not as charted" };
export const words = (code) => { const t = String(code || "").split("/").map((c) => c.trim()).filter(Boolean).map((c) => CODES[c.toUpperCase()] || `“${c}” (the Coast Guard's code)`).join(", "); return t ? t[0].toUpperCase() + t.slice(1) : "Not as charted"; };
const MENDED = /WATCHING PROPERLY|RELIGHTED|RESET ON STATION|REBUILT/i;

const flat = (c) => (!Array.isArray(c) || !c.length ? [] : Array.isArray(c[0]) ? c.flatMap(flat) : [c]);
const rings = (g) => { const c = g?.coordinates; switch (g?.type) { case "Point": return [["p", [c]]]; case "MultiPoint": return c.map((p) => ["p", [p]]); case "LineString": return [["l", c]]; case "MultiLineString": return c.map((l) => ["l", l]); case "Polygon": return [["a", c[0]]]; case "MultiPolygon": return c.map((p) => ["a", p[0]]); default: return []; } };
const tidy = (s) => String(s || "").replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{2,}/g, "\n").trim();
const title = (s) => (s === s?.toUpperCase() ? s.toLowerCase().replace(/(^|[\s(-])[a-z]/g, (m) => m.toUpperCase()) : s);

// One file, cut to the region: [{id, kind, name, what, where, text, from, to, near, parts: [["p"|"l"|"a", [[lat, lon]…]]…]}]
export function read(file, json, box) {
  const kind = kindOf(file), out = []; if (!kind || !Array.isArray(json?.features)) return out;
  for (const f of json.features) {
    const p = f.properties || {}, P = flat(f.geometry?.coordinates); if (!P.length || !P.every((q) => Number.isFinite(q[0]) && Number.isFinite(q[1])) || !P.some(([lo, la]) => lo >= box.lonMin && lo <= box.lonMax && la >= box.latMin && la <= box.latMax)) continue;
    if (MENDED.test(p.DISCREP_CORR_STATUS || p.TC_CORR_STATUS || "") || /cancel|reject|expired/i.test(p.STATUS || p.MSI_STATUS || "")) continue;
    const aid = p.NAME != null && p.DESCRIPTION == null, num = (v) => (Number.isFinite(v) ? v : null);
    out.push({ id: `${kind}-${p.MSI_UID ?? p.LNM_UID ?? f.id}`, kind: KINDS[kind][0], name: aid || p.AID_NAME ? tidy(p.NAME || p.AID_NAME) : title(tidy(p.TYPE || (/^misc/i.test(p.SUB_CATEGORY || "") ? "" : p.SUB_CATEGORY) || KINDS[kind][0])), where: tidy(p.WATERWAY_NAME), text: aid ? `${words(p.DISCREP_STATUS || p.TC_STATUS)}.` : tidy(p.DESCRIPTION).replace(/^ATON\/[\s\S]*?\n(?=Action:)/, ""),
      from: num(p.BEGIN_DATE) ?? (aid ? num(p.CREATE_DATE) : null), to: num(p.END_DATE), near: KINDS[kind][1] ?? 0, aid, llnr: p.LLNR ?? null, parts: rings(f.geometry).map(([t, c]) => [t, c.map(([lo, la]) => [+la.toFixed(5), +lo.toFixed(5)])]) });
  }
  return out;
}
// Every file of a kind: file_1, then _2 and on, as far as they go. The server never clears away files it no longer writes (one of October's was there in December), and it writes all of
// a day's together: any much older than the newest is left out. get(name) → {json, made (ms: the file's date)}, null if there's no such file, or throws
// → {at (when the Coast Guard made them), list, failed: [kinds that couldn't be had]}. Throws when none could
const kindOf = (f) => Object.keys(KINDS).filter((k) => f.startsWith(k)).sort((a, b) => b.length - a.length)[0];
export async function gather(get, box, { say = () => {} } = {}) {
  const todo = [...FILES], F = [], failed = new Set(); let done = 0;
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let f; (f = todo.shift());) {
      try { for (let n = 1; n < 20; n++) { const q = await get(`${f}_${n}`); if (!q) break; const was = F.find((x) => x.f === f); if (was && q.made < was.made - SPREAD) break; F.push({ f, made: q.made, list: read(f, q.json, box) }); } }
      catch { failed.add(KINDS[kindOf(f)][0]); }
      say(++done / FILES.length);
    }
  }));
  if (!F.length) throw new Error("the Coast Guard's server didn't answer"); const at = Math.max(...F.map((x) => x.made)), list = new Map();
  for (const x of F) if (x.made >= at - SPREAD) for (const q of x.list) if (!list.has(q.id)) list.set(q.id, q); return { at, list: [...list.values()], failed: [...failed] };
}

// ---- along a route
// An event's own days, where its words begin with them ("23-24 JAN 2027, 1000-1600 each day", "31 DEC 2026-01 JAN 2027"): the notice itself often runs for months round them. → [from, to] (ms, a day's grace for the time zone) or null: nothing else is read from the words
const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
export function ownDays(text) {
  const q = /^(\d{1,2})(?: ([A-Z]{3}))?(?: (\d{4}))?(?: ?[-–] ?(\d{1,2})(?: ([A-Z]{3}))?(?: (\d{4}))?)?(?=[ ,.;:]|$)/.exec(text || ""); if (!q) return null; const m2 = q[5] || q[2], y2 = q[6] || q[3], d2 = q[4] || q[1], m1 = q[2] || m2, i1 = MON.indexOf(m1), i2 = MON.indexOf(m2); if (i1 < 0 || i2 < 0 || !y2) return null;
  const y1 = +(q[3] || (i1 > i2 ? y2 - 1 : y2)), a = Date.UTC(y1, i1, +q[1]), b = Date.UTC(+y2, i2, +d2); return b >= a && +q[1] > 0 && +q[1] < 32 && +d2 < 32 ? [a - DAY / 2, b + 1.5 * DAY] : null;
}
const inside = (R, x, y) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const [a, b] = R[i], [d, e] = R[j]; if (b > y !== e > y && x < ((d - a) * (y - b)) / (e - b) + a) c = !c; } return c; };
const gap = (P, closed, x, y) => { if (P.length === 1) return Math.hypot(P[0][0] - x, P[0][1] - y); let m = Infinity; for (let i = closed ? 0 : 1; i < P.length; i++) { const a = P[(i || P.length) - 1], b = P[i], dx = b[0] - a[0], dy = b[1] - a[1], s = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); m = Math.min(m, Math.hypot(a[0] + s * dx - x, a[1] + s * dy - y)); } return m; };
// line: [{lat, lon, t}]. The notices within `nm` of it and in force when she's there (half a day either way: their dates are often whole days)
// → [{n, nm (0: she goes through it), t, lat, lon (where on the line), warn, other (an event on other days, by its own words)}], in the order she meets them
export function along(list, line, nm = NM) {
  const S = []; for (let i = 0; i < line.length; i++) { const a = line[Math.max(0, i - 1)], b = line[i], k = Math.cos((b.lat * Math.PI) / 180), n = i ? Math.max(1, Math.ceil((Math.hypot(b.lat - a.lat, (b.lon - a.lon) * k) * KM) / 0.2)) : 1; for (let j = 1; j <= n; j++) { const s = j / n; S.push({ lat: a.lat + (b.lat - a.lat) * s, lon: a.lon + (b.lon - a.lon) * s, t: a.t + (b.t - a.t) * s }); } }
  if (!S.length) return []; const k = Math.cos((S[0].lat * Math.PI) / 180) * KM, X = S.map((p) => [p.lon * k, p.lat * KM]), lim = nm * NMKM, out = [], x0 = Math.min(...X.map((p) => p[0])) - lim, x1 = Math.max(...X.map((p) => p[0])) + lim, y0 = Math.min(...X.map((p) => p[1])) - lim, y1 = Math.max(...X.map((p) => p[1])) + lim;
  for (const n of list) {
    const parts = n.parts.map(([t, c]) => [t, c.map(([la, lo]) => [lo * k, la * KM])]).filter(([, c]) => Math.max(...c.map((p) => p[0])) >= x0 && Math.min(...c.map((p) => p[0])) <= x1 && Math.max(...c.map((p) => p[1])) >= y0 && Math.min(...c.map((p) => p[1])) <= y1); if (!parts.length) continue;
    let best = null; for (let i = 0; i < S.length; i++) { const t = S[i].t; if ((n.from != null && t < n.from - DAY / 2) || (n.to != null && t > n.to + DAY / 2)) continue;
      const d = Math.min(...parts.map(([w, c]) => (w === "a" && inside(c, ...X[i]) ? 0 : gap(c, w === "a", ...X[i])))); if (d <= lim && (!best || d < best.d - 1e-9)) best = { d, i }; if (best?.d === 0) break; }
    if (best) { let e = best.i; if (best.d === 0) while (e + 1 < S.length && parts.some(([w, c]) => w === "a" && inside(c, ...X[e + 1]))) e++;      // (t1: when the line leaves an area it goes through)
      const p = S[best.i], d = best.d / NMKM, W = n.kind === "Event" ? ownDays(n.text) : null; out.push({ other: !!W && (S.at(-1).t < W[0] || S[0].t > W[1]), n, nm: d, t: p.t, t1: S[e].t, lat: p.lat, lon: p.lon, warn: n.near > 0 && d <= n.near }); }
  }
  return out.sort((a, b) => a.t - b.t || a.nm - b.nm);
}
export const stale = (at, now = Date.now()) => now - at > OLD;
// Where a notice is drawn: its point, or the middle of its line or area
export const middle = (n) => { const c = n.parts[0][1], la = c.map((p) => p[0]), lo = c.map((p) => p[1]); return n.parts[0][0] === "l" ? c[c.length >> 1] : [(Math.min(...la) + Math.max(...la)) / 2, (Math.min(...lo) + Math.max(...lo)) / 2]; };
