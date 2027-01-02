// Waypoint names from the nearest place, short enough for a chartplotter: "Cattle Pt 0.5 NW" is half a nautical mile north-west of
// Cattle Point. And the GPX file, which carries them.
//
// The places: harbors and passages from the lists, and the landmarks in the names of NOAA's current stations. "Smith Island, 5.5 mi.
// WNW of" is a station 5.5 (statute) miles from Smith Island, so the island is worked back from it.

const rad = Math.PI / 180, W8 = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"], W16 = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
const WORDS = { north: "N", northeast: "NE", east: "E", southeast: "SE", south: "S", southwest: "SW", west: "W", northwest: "NW" };
const WATER = /\b(Strait|Channel|Pass|Passage|Inlet|Sound|Canal|Narrows|Reach|Bay)\b/i;      // (a stretch of water: it has no one position to be a distance from)
const bare = (s) => s.replace(/ \(.*$/, "").replace(/\s+/g, " ").trim();

// A station's landmark: {name, lat, lon, sure} (sure: its distance was given; else the station lies close by it) or null
export function stationMark(s) {
  const m = s.name.match(/^(.*?),.*?([\d.]+)\s*(nm|mi\.?|miles?)\s+([A-Za-z]+)\s+of\b\s*(.*)$/i);
  if (m) {
    const d = m[4], k = W16.indexOf(WORDS[d.toLowerCase()] || d.toUpperCase()), nm = +m[2] / (/^nm$/i.test(m[3]) ? 1 : 1.15078);
    const name = bare(m[5].replace(/^\(.*$/, "") || m[1].split(",")[0]); if (k < 0 || !name || /^(the|entrance|channel|bridge|north jetty)$/i.test(name)) return null;
    const b = k * 22.5 * rad; return { name, lat: s.lat - (nm * Math.cos(b)) / 60, lon: s.lon - (nm * Math.sin(b)) / 60 / Math.cos(s.lat * rad), sure: nm };
  }
  const name = bare(s.name.split(",")[0]).replace(/^Off /i, ""); return !name || /\d/.test(s.name) || /^(the|entrance|channel)$/i.test(name) ? null : { name, lat: s.lat, lon: s.lon, sure: 9 };
}
// The list to name from: the places first, then each landmark once, from the station nearest to it
export function landmarkList(places, stations = []) {
  const L = places.map((p) => ({ name: bare(p.name).replace(/^(.*\s)?off /i, ""), lat: p.lat, lon: p.lon, harbour: p.kind === "place" })), have = new Map(L.map((p) => [p.name, p]));
  for (const q of stations.map(stationMark).filter(Boolean).sort((a, b) => a.sure - b.sure)) if (!have.has(q.name)) { have.set(q.name, q); L.push(q); }
  return L;
}
// The nearest within `most` nm: {name, d (nm), brg (° from it to here)} or null. A stretch of water counts only within 1 nm.
export function nearestMark(L, lat, lon, most = 12) {
  let best = null; const kx = Math.cos(lat * rad);
  for (const q of L) { const n = (lat - q.lat) * 60, e = (lon - q.lon) * 60 * kx, d = Math.hypot(n, e), water = !q.harbour && WATER.test(q.name); if (d <= (water ? 1 : most) && (!best || d < best.d)) best = { name: q.name, d, brg: (Math.atan2(e, n) / rad + 360) % 360, water }; }
  return best;
}
const SHORT = [[/\bSmall Boat Harbor\b/g, "Hbr"], [/(?<!No )\bPoint\b(?! No)/g, "Pt"], [/\bIslands?\b/g, "I"], [/\bHarbor\b/g, "Hbr"], [/\bPassage\b/g, "Psg"], [/\bChannel\b/g, "Ch"], [/\bEntrance\b/g, "Ent"], [/\bLight\b/g, "Lt"], [/\bMarina\b/g, ""], [/\bPt\./g, "Pt"]];
export const shortPlace = (name) => SHORT.reduce((s, [a, b]) => s.replace(a, b), bare(name)).replace(/\s+/g, " ").trim();
const dm = (v, a, b) => { const m = Math.round(Math.abs(v) * 60); return `${Math.floor(m / 60)}°${String(m % 60).padStart(2, "0")}${v >= 0 ? a : b}`; };
// "Cattle Pt 0.5 NW"; "Cattle Pt" within 0.3 nm; its position where nothing with a name is near
export function shortName(L, lat, lon) {
  const m = nearestMark(L, lat, lon); if (!m) return `${dm(lat, "N", "S")} ${dm(lon, "E", "W")}`;
  return m.d < 0.3 || m.water ? shortPlace(m.name) : `${shortPlace(m.name)} ${m.d < 9.95 ? m.d.toFixed(1) : Math.round(m.d)} ${W8[Math.round(m.brg / 45) % 8]}`;
}
// Names for a route's turns, start and finish included, no two alike. asked: the waypoints chosen [{name, lat, lon}], whose names are kept
export function routeNames(L, turns, asked) {
  const seen = new Map(), used = new Set(), mine = new Set(asked.map((w) => shortPlace(w.name)));
  return turns.map((q, i) => {
    const own = i === 0 ? asked[0] : i === turns.length - 1 ? asked.at(-1) : asked.slice(1, -1).find((w) => Math.hypot(w.lat - q.lat, (w.lon - q.lon) * Math.cos(q.lat * rad)) * 60 < 0.3);
    const kept = own && !/^(Map point|My position)/.test(own.name), n = kept ? shortPlace(own.name) : shortName(L, q.lat, q.lon); if (kept && !used.has(n)) { used.add(n); seen.set(n, Math.max(1, seen.get(n) || 0)); return n; }
    if (!seen.has(n) && mine.has(n)) seen.set(n, 1);                 // (a name of your own is kept for its own place)
    const k = (seen.get(n) || 0) + 1; seen.set(n, k);
    return k > 1 ? `${n} (${k})` : n;
  });
}

// Plain letters for plotters that have no others: "Honokōhau" → "Honokohau", "ʻAlenuihāhā" → "Alenuihaha", "20°14N" → "20 14N"
export const plain = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[ʻʼ‘’]/g, "").replace(/°/g, " ").replace(/[^\x20-\x7e]/g, "-");
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// GPX 1.1: the straight legs as one route, what a plotter steers by. (No track beside it: some apps, Orca for one, make a second route of that.)
// points: [{lat, lon, name, desc}]
export function gpxText({ title, desc, points, made = Date.now() }) {
  const at = (p) => `lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Sail Router Explorer" xmlns="http://www.topografix.com/GPX/1/1">
 <metadata><name>${esc(plain(title))}</name><desc>${esc(plain(desc))}</desc><time>${new Date(made).toISOString()}</time></metadata>
 <rte><name>${esc(plain(title))}</name>
${points.map((p) => `  <rtept ${at(p)}><name>${esc(plain(p.name))}</name><desc>${esc(plain(p.desc || ""))}</desc></rtept>`).join("\n")}
 </rte>
</gpx>`;
}
