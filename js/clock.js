// Dates and times in the region's time zone, whatever zone this computer is set to (planning Hawaiʻi
// from Seattle, or either from a boat between them). Times are ms since 1970 (UTC) everywhere else.

export class Clock {
  constructor(tz) {
    this.tz = tz;
    this.f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }
  // The zone's wall clock at t: {y, m (1–12), d, h, min, s}
  parts(t) {
    const p = Object.fromEntries(this.f.formatToParts(new Date(t)).map((x) => [x.type, +x.value]));
    return { y: p.year, m: p.month, d: p.day, h: p.hour, min: p.minute, s: p.second };
  }
  // How far the zone is ahead of UTC at t (ms; negative in the Americas)
  offset(t) {
    const p = this.parts(t), s = Math.floor(t / 1000) * 1000;
    return Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s) - s;
  }
  // Wall clock → ms. (The offset is looked up twice: the first guess can fall across a clock change.)
  from(y, m, d, h = 0, min = 0) {
    const w = Date.UTC(y, m - 1, d, h, min), t = w - this.offset(w - this.offset(w)), gap = w - (t + this.offset(t));
    return gap > 0 ? t + gap : t;                             // (an hour the clocks skip in spring: 02:30 is taken as 03:30)
  }
  // An <input type="datetime-local"> value ("2026-10-06T08:00") ↔ ms; NaN when it's empty.
  parse(s) {
    const q = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(s || "");
    return q ? this.from(+q[1], +q[2], +q[3], +q[4], +q[5]) : NaN;
  }
  input(t) { return new Date(t + this.offset(t)).toISOString().slice(0, 16); }
  // hour:00 on t's calendar day, or `plus` days later
  at(t, hour, plus = 0) { const p = this.parts(t); return this.from(p.y, p.m, p.d + plus, hour); }
  nextHour(t) { return (Math.floor(t / 3600e3) + 1) * 3600e3; }      // (both zones are whole hours from UTC)
}

// Which clock a time is on, in a word: "PST", "PDT", "HST". British Columbia stopped changing its clocks in 2026 and keeps UTC−7, so "Pacific time" alone
// means two different hours in winter; its own is "BC time".
export function zoneTag(tz, t) {
  if (tz === "America/Vancouver") return "BC time";
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "short" }).formatToParts(new Date(t)).find((p) => p.type === "timeZoneName")?.value || "";
}
// What the clocks across the border read, when that's different: a sentence, or ""
export function zoneNote(tz, t) {
  const here = tz === "America/Los_Angeles", other = here ? "America/Vancouver" : tz === "America/Vancouver" ? "America/Los_Angeles" : ""; if (!other) return "";
  const h = (new Clock(other).offset(t) - new Clock(tz).offset(t)) / 36e5; if (!h) return "";
  return `${here ? "British Columbia's clocks read" : `Washington's (${zoneTag(other, t)}) read`} ${Math.abs(h)} hour${Math.abs(h) === 1 ? "" : "s"} ${h > 0 ? "later" : "earlier"}.`;
}
// Roughly, whether a place is on Canada's side of the border from Cape Flattery to Blaine: near enough to say whose clocks matter
const HARO = [[48.24, -123.4], [48.28, -123.25], [48.42, -123.16], [48.55, -123.21], [48.69, -123.27], [48.77, -123.01], [48.83, -123.01], [49.002, -123.32]];
export function inCanada(lat, lon) {
  if (lat >= 49.002) return true; if (lat < 48.24 || lon > -123) return false;
  if (lon < -123.7 && lat < 48.24 + (-123.7 - lon) * 0.243) return false;
  const i = HARO.findIndex((q) => q[0] > lat), [a, b] = [HARO[i - 1], HARO[i]]; return lon < a[1] + ((b[1] - a[1]) * (lat - a[0])) / (b[0] - a[0]);
}
// How much of a line is in Canada's waters → { all, nm }: looked at every quarter mile
export function canadaPart(line) {
  let nm = 0, total = 0;
  for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i], d = 60 * Math.hypot(b.lat - a.lat, (b.lon - a.lon) * Math.cos((a.lat * Math.PI) / 180)), n = Math.max(1, Math.ceil(d / 0.25)); total += d; for (let k = 0; k < n; k++) { const f = (k + 0.5) / n; if (inCanada(a.lat + (b.lat - a.lat) * f, a.lon + (b.lon - a.lon) * f)) nm += d / n; } }
  return { all: total > 0 && nm > total - 0.3, nm: nm < 0.3 ? 0 : nm };      // (a few hundred yards either way is the border as drawn here, not the route)
}
