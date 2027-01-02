// Positions as written on a chart: degrees and decimal minutes, 48°06.250′ N. Reads what people type or paste, and says plainly what's wrong.
import { kmLat, kmLon } from "./geo.js?v=20270102055014";
const rad = Math.PI / 180;

// "06.250" for a latitude or longitude; {deg, min, neg}. 59.9996 rounds up to the next degree, never to 60.
export function parts(v) { const t = Math.round(Math.abs(v) * 60000), deg = Math.floor(t / 60000); return { deg, min: ((t - deg * 60000) / 1000).toFixed(3).padStart(6, "0"), neg: v < 0 }; }
export const fmtLat = (v) => { const p = parts(v); return `${String(p.deg).padStart(2, "0")}°${p.min}′ ${p.neg ? "S" : "N"}`; };
export const fmtLon = (v) => { const p = parts(v); return `${String(p.deg).padStart(3, "0")}°${p.min}′ ${p.neg ? "W" : "E"}`; };

// The minutes box: "6.25", "06,25", or with no point, as keyed fast from a chart: "06250" is 06.250 (two figures, then the decimals). → number or null
export function readMinutes(s) {
  const t = String(s ?? "").trim().replace(",", ".").replace(/['′’]/g, ""); if (!/^\d+(\.\d*)?$|^\.\d+$/.test(t)) return null;
  const v = /^\d{3,}$/.test(t) ? +`${t.slice(0, 2)}.${t.slice(2)}` : +t; return v < 60 ? v : null;
}
export function fromParts(deg, min, neg, most) { const d = /^\d+$/.test(String(deg).trim()) ? +deg : NaN, m = readMinutes(min); if (!Number.isFinite(d) || m == null) return null; const v = d + m / 60; return v <= most ? (neg ? -v : v) : null; }

// A whole position in one go: "48 06.25 N 122 45.1 W", "48°06.250'N, 122°45.100'W", "48 06 15 N 122 45 06 W", "48.104, -122.752", "N48 06.25 W122 45.1".
// home: {lat, lon} gives the hemisphere where none is written. → {lat, lon} or null
export function readPosition(text, home = { lat: 1, lon: -1 }) {
  let s = String(text ?? "").toUpperCase().replace(/[−–]/g, "-").replace(/NORTH/g, "N").replace(/SOUTH/g, "S").replace(/EAST/g, "E").replace(/WEST/g, "W").replace(/\bLAT(ITUDE)?\b|\bLON(G|GITUDE)?\b/g, " ");
  // A decimal comma: any comma between two figures where the letters part the two halves, or where there's one in each half ("47,6867 -122,4150"). One alone with no letters parts the halves itself.
  if (/\d,\d+\s*['′’]/.test(s) || (!/\./.test(s) && (/[NSEW]/.test(s) || (s.match(/\d,\d+/g) || []).length === 2))) s = s.replace(/(\d),(\d+)/g, "$1.$2");
  const tok = s.match(/-?\d+(?:\.\d+)?|[NSEW]/g); if (!tok || /[A-DF-MO-RT-VX-Z]/.test(s)) return null;
  const num = (t) => /\d/.test(t), H = tok.filter((t) => !num(t)); if (H.length > 2) return null;
  // (two letters: each number belongs to its own, before or after)
  let A, B; const N = tok.filter(num);
  if (H.length === 2) { const first = num(tok[0]), g = [[], []]; let k = first ? 0 : -1; for (const t of tok) { if (num(t)) g[k]?.push(t); else k++; } [A, B] = g; }
  else { if (N.length % 2 || !N.length || (N.length === 2 && !/\./.test(N[0]) && !N.some((x) => x.startsWith("-")))) return null; A = N.slice(0, N.length / 2); B = N.slice(N.length / 2); }
  const one = (g, h, sign) => { if (!g || !g.length || g.length > 3) return null; const neg = g[0].startsWith("-"), [d, m = 0, c = 0] = g.map((x) => Math.abs(+x)); if (m >= 60 || c >= 60 || (g.length > 1 && d % 1) || (g.length > 2 && m % 1)) return null; const v = d + m / 60 + c / 3600; return h ? (/[SW]/.test(h) ? -v : v) : neg ? -v : g.length === 1 && N.some((x) => x.startsWith("-")) ? v : v * (sign < 0 ? -1 : 1); };
  let ha = H.length === 2 ? H[0] : "", hb = H.length === 2 ? H[1] : ""; if (/[EW]/.test(ha) && /[NS]/.test(hb)) { [A, B] = [B, A]; [ha, hb] = [hb, ha]; } if (H.length === 2 && !(/[NS]/.test(ha) && /[EW]/.test(hb))) return null;
  if (H.length === 1) return null;
  const lat = one(A, ha, home.lat), lon = one(B, hb, home.lon); return lat == null || lon == null || Math.abs(lat) > 85 || Math.abs(lon) > 180 ? null : { lat, lon };
}

// The straight leg from a to b, miles and degrees true
export function leg(a, b) { const m = (a.lat + b.lat) / 2, x = ((b.lon - a.lon) * kmLon(m)) / 1.852, y = ((b.lat - a.lat) * kmLat(m)) / 1.852; return { nm: Math.hypot(x, y), brg: (Math.atan2(x, y) / rad + 360) % 360 }; }
// The leg a click on the line belongs to: how far from each, in miles. → {i: insert before this waypoint, nm}
export function nearestLeg(pts, p) {
  let best = { i: pts.length, nm: Infinity }; const kx = kmLon(p.lat) / 1.852, ky = kmLat(p.lat) / 1.852;
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], ax = (a.lon - p.lon) * kx, ay = (a.lat - p.lat) * ky, ex = (b.lon - a.lon) * kx, ey = (b.lat - a.lat) * ky, u = Math.max(0, Math.min(1, -(ax * ex + ay * ey) / (ex * ex + ey * ey || 1e-12))), d = Math.hypot(ax + u * ex, ay + u * ey); if (d < best.nm) best = { i, nm: d }; }
  return best;
}
