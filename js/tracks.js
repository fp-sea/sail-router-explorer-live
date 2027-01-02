// Tracks: where she really went. Kept in the iPhone recorder's own format (ios/Shared/TrackFile.swift), one file each, and set against the plan she sailed. Pure: no page, no storage.
// A fix: { t (ms), lat, lon, acc (m), sog (m/s, or null), cog (degrees true, or null), eng (true: under engine) }
import { leg } from "./coords.js?v=20270102055014";
export const HEADER = "time,lat,lon,accuracy_m,sog_ms,cog_true,engine", MOST_FIXES = 60000, MOST_TRACKS = 500;
const clean = (s, n = 60) => String(s ?? "").replace(/[\u0000-\u001f<>&"`]/g, " ").replace(/\s+/g, " ").trim().slice(0, n), fin = (x) => (Number.isFinite(x) ? x : null);

export function readCsv(text) {
  const out = []; for (const l of String(text).split(/\r?\n/)) {
    const c = l.split(","); if (c.length !== 7 || !/^[01]$/.test(c[6]) || c.slice(0, 4).some((x) => x.trim() === "")) continue; const [t, lat, lon, acc] = c.map(Number);
    if (t > 0 && t < 1e11 && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && acc >= 0 && acc < 1e6) out.push({ t: t * 1000, lat, lon, acc, sog: c[4] === "" ? null : fin(+c[4]), cog: c[5] === "" ? null : fin(+c[5]), eng: c[6] === "1" });
  }
  return out;
}
export const writeCsv = (F) => `${HEADER}\n${F.map((f) => [Math.round(f.t / 1000), f.lat.toFixed(6), f.lon.toFixed(6), Math.round(f.acc), f.sog == null ? "" : f.sog.toFixed(2), f.cog == null ? "" : Math.round(f.cog), f.eng ? 1 : 0].join(",")).join("\n")}\n`;
// "2026-12-30 084334.csv", the time it began where this device is, and back: the record's id says the same
export function fileName(t) { const d = new Date(t), p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.csv`; }
export const idOf = (name) => (/^\d{4}-\d\d-\d\d \d{6}\.csv$/.test(name) ? `k${name.replace(/\D/g, "")}` : null), nameOfId = (id) => id.replace(/^k(\d{4})(\d\d)(\d\d)(\d{6})$/, "$1-$2-$3 $4.csv"), isTrack = (id) => /^k\d{14}$/.test(id);

const metres = (a, b) => leg(a, b).nm * 1852, can = (a, b) => { const d = metres(a, b); return d < 60 || d / Math.max(1, (b.t - a.t) / 1000) < 20; };
// Without the GPS's jumps (over 40 kn), unless three running agree that she is there. As on the iPhone
export function steady(F) {
  const out = []; let away = [];
  for (const q of F) { const l = out.at(-1); if (!l || can(l, q)) { out.push(q); away = []; continue; } if (away.length && !can(away.at(-1), q)) away = []; away.push(q); if (away.length === 3) { out.push(...away); away = []; } }
  return out;
}
// Nothing known between the two: no line is drawn across
export const apart = (a, b) => { const d = metres(a, b), s = (b.t - a.t) / 1000; return (s > 600 && d > 400) || (d >= 60 && d / Math.max(1, s) > 20); };
export function pieces(F) { const out = []; for (const [i, f] of F.entries()) { const l = F[i - 1]; if (!l || apart(l, f)) out.push({ eng: f.eng, pts: [f] }); else { const p = out.at(-1); p.pts.push(f); if (p.eng !== f.eng) out.push({ eng: f.eng, pts: [f] }); } } return out.filter((p) => p.pts.length > 1); }
export function figures(F0) { const F = steady(F0); let nm = 0, eng = 0; for (let i = 1; i < F.length; i++) { nm += leg(F[i - 1], F[i]).nm; if (F[i - 1].eng) eng += F[i].t - F[i - 1].t; } return { t0: F[0]?.t, t1: F.at(-1)?.t, nm, engH: eng / 36e5, n: F.length }; }

// ---- GPX tracks of any make → [{ name, fixes, engine (the file says) }], and how many had no times (those can't be tracks here: a track is when as well as where)
export function readTracks(text) {
  const t = String(text).replace(/<!--[\s\S]*?-->/g, ""), val = (s, k) => s.match(new RegExp(`<(?:[\\w.-]+:)?${k}>\\s*([^<]*?)\\s*</`, "i"))?.[1], num = (s) => (s != null && /^[+-]?\d*[.,]?\d+(e[+-]?\d+)?$/i.test(s) ? +s.replace(",", ".") : null), tracks = []; let untimed = 0;
  for (const [, body] of t.matchAll(/<(?:\w+:)?trk(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?trk>/gi)) {
    const F = []; let all = 0, engine = false;
    for (const [, at, full] of body.matchAll(/<(?:\w+:)?trkpt\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?trkpt>)/gi)) {
      all++; const q = full || "", pos = (k) => num(at.match(new RegExp(`\\b${k}\\s*=\\s*["']\\s*([^"']*?)\\s*["']`, "i"))?.[1]), lat = pos("lat"), lon = pos("lon"), when = Date.parse(val(q, "time") || ""), e = val(q, "engine"), sog = num(val(q, "sog_ms") ?? val(q, "speed")), cog = num(val(q, "cog_true") ?? val(q, "course"));
      if (lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180 || !(when > 0 && when < 1e14)) continue; if (e) engine = true;
      F.push({ t: when, lat, lon, acc: Math.min(9999, Math.max(0, num(val(q, "accuracy_m")) ?? 10)), sog: sog >= 0 && sog < 50 ? sog : null, cog: cog >= 0 && cog <= 360 ? cog : null, eng: e === "on" });
    }
    F.sort((a, b) => a.t - b.t); const one = F.filter((f, i) => !i || f.t - F[i - 1].t >= 1000); if (one.length < 2) { if (all > 1) untimed++; continue; }
    const k = Math.ceil(one.length / MOST_FIXES); tracks.push({ name: clean(val(body.replace(/<(?:\w+:)?trkseg[\s\S]*$/i, ""), "name")), fixes: k > 1 ? one.filter((_, i) => i % k === 0 || i === one.length - 1) : one, engine });
  }
  return { tracks, untimed };
}
export function writeGpx(F, name, engine = true) {
  const e = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;"), x = (f) => `<sre:engine>${f.eng ? "on" : "off"}</sre:engine>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Sail Router Explorer" xmlns="http://www.topografix.com/GPX/1/1" xmlns:sre="https://fp-sea.github.io/sail-router-explorer-live/gpx">\n<trk><name>${e(name)}</name><trkseg>\n${F.map((f, i) => `${i && apart(F[i - 1], f) ? "</trkseg><trkseg>\n" : ""}<trkpt lat="${f.lat.toFixed(6)}" lon="${f.lon.toFixed(6)}"><time>${new Date(f.t).toISOString().replace(".000", "")}</time><extensions>${engine ? x(f) : ""}${f.sog == null ? "" : `<sre:sog_ms>${f.sog.toFixed(2)}</sre:sog_ms>`}${f.cog == null ? "" : `<sre:cog_true>${Math.round(f.cog)}</sre:cog_true>`}<sre:accuracy_m>${Math.round(f.acc)}</sre:accuracy_m></extensions></trkpt>`).join("\n")}\n</trkseg></trk></gpx>\n`;
}

// ---- a track's record: what lists it. trip, run: what she sailed it by; apart: you said it's from none
export function readTrack(d) {
  if (!d || !isTrack(String(d.id))) return null; const t = (x) => (+x > 0 && +x < 1e14 ? +x : null), id = (x) => (typeof x === "string" && /^[a-z0-9]{6,40}$/.test(x) ? x : ""), t0 = t(d.t0), t1 = t(d.t1); if (!t0 || !t1) return null;
  return { id: d.id, track: 1, t0, t1, nm: fin(d.nm) || 0, engH: d.engH == null ? null : fin(+d.engH), n: fin(d.n) || 0, size: fin(d.size) || 0, lat: fin(d.lat), lon: fin(d.lon), named: clean(d.named), notes: String(d.notes ?? "").replace(/[\u0000-\u0009\u000b-\u001f<>]/g, " ").slice(0, 2000), star: !!d.star, trip: id(d.trip), run: id(d.run), apart: !!d.apart, tried: fin(d.tried) || 0 };
}
export const recordOf = (id, F, o = {}) => { const g = figures(F), m = F[F.length >> 1]; return readTrack({ id, ...g, lat: m?.lat, lon: m?.lon, ...o, engH: o.engine === false ? null : g.engH }); };

// ---- against a plan. line: her planned way, [{ lat, lon }]
// the place on the line she's by: { off (nm), at (nm along it) }. from: how far along she was before, so that where the line passes the same water twice (there and back) she goes on along it
function near(P, p, from = null) {
  const kx = 60 * Math.cos((p.lat * Math.PI) / 180); let best = { off: Infinity, at: 0 }, least = Infinity, run = 0;
  for (let i = 1; i < P.length; i++) { const a = P[i - 1], x = (P[i].lon - a.lon) * kx, y = (P[i].lat - a.lat) * 60, l2 = x * x + y * y, px = (p.lon - a.lon) * kx, py = (p.lat - a.lat) * 60, k = l2 ? Math.max(0, Math.min(1, (px * x + py * y) / l2)) : 0, off = Math.hypot(px - k * x, py - k * y), l = Math.sqrt(l2); const at = run + k * l, cost = from == null ? off : off + (at >= from ? 0.1 * (at - from) : 0.5 * (from - at)); if (cost < least) { least = cost; best = { off, at }; } run += l; }
  return best;
}
const few = (L, n) => { const k = Math.max(1, Math.ceil(L.length / n)); return L.filter((_, i) => i % k === 0 || i === L.length - 1); };
const follow = (P, F) => { let from = null; return F.map((f) => { const q = near(P, f, from); if (q.off < 1) from = q.at; return q; }); };
// How much of the track lies by the line, going its way: 0 to 1 (Review.fits on the iPhone)
export function fits(line, F) { const P = few(line, 400), q = few(F, 200), n = follow(P, q).filter((x) => x.off < 1); return n.length > 1 && n.at(-1).at > n[0].at ? n.length / q.length : 0; }
// marks: her planned waypoints [{ name, lat, lon, t }]; line: the way between them. → times and figures of the passage alone, without lying in harbor before or tidying up after
export function against(marks, line, F0) {
  let F = steady(F0); if (F.length < 4 || marks.length < 2) return null; const P = few(line, 1500), end = marks.at(-1), nmTo = (f, m) => leg(f, m).nm;
  const gone = F.findIndex((f) => nmTo(F[0], f) > 0.108); if (gone > 0 && F[gone].t - F[0].t > 9e5) F = F.slice(gone - 1);
  // there: the nearest she came to the finish, once within 0.3 nm and past the middle of the way
  const half = near(P, end).at / 2, A = follow(P, F); let arr = -1; for (let i = 0; i < F.length; i++) { const d = nmTo(F[i], end); if (d < 0.3 && A[i].at > half) { arr = i; while (arr + 1 < F.length && nmTo(F[arr + 1], end) < nmTo(F[arr], end) - 0.002) arr++; break; } }
  const arrived = arr >= 0, D = arrived ? F.slice(0, arr + 1) : F, B = A.slice(0, D.length); if (D.length < 2) return null;
  let nm = 0, eng = 0, hole = 0, off = 0, offT = 0, most = 0; for (let i = 1; i < D.length; i++) { const dt = D[i].t - D[i - 1].t; nm += leg(D[i - 1], D[i]).nm; if (D[i - 1].eng) eng += dt; if (dt > 3e5) { hole += dt; continue; } off += B[i].off * dt; offT += dt; most = Math.max(most, B[i].off); }
  // a waypoint is passed when she's as far along the way as it is, within a mile of it, after the one before
  let from = 0; const M = marks.map((m, i) => { if (i === 0) return { ...m, sailed: D[0].t }; if (i === marks.length - 1) return { ...m, sailed: arrived ? D.at(-1).t : null }; const at = near(P, m).at; for (let k = from; k < D.length; k++) if (B[k].at >= at && nmTo(D[k], m) < 1) { from = k; return { ...m, sailed: D[k].t }; } return { ...m, sailed: null }; });
  return { t0: D[0].t, t1: D.at(-1).t, arrived, hours: (D.at(-1).t - D[0].t) / 36e5, nm, engH: eng / 36e5, holeH: hole / 36e5, off: offT ? off / offT : 0, most, marks: M };
}
