// Which north courses and bearings are given by: magnetic (the ship's compass) to begin with, or true. Every figure carries its letter, M or T. Only what is shown changes: routes, plans and data files keep
// their own. Kept in the browser; in the iPhone app the app keeps it, for its own screens and the watch (ios/SailRouter/App.swift)
const KEY = "sre.north", read = () => { try { return localStorage.getItem(KEY) === "true"; } catch { return false; } };
export const north = {
  true: read(),
  get mark() { return this.true ? "T" : "M"; },
  get word() { return this.true ? "true" : "magnetic"; },
  choose(t) { this.true = !!t; try { localStorage.setItem(KEY, t ? "true" : "magnetic"); } catch { /* private window: until it closes */ } },
  // d: degrees true; vari: the variation there, degrees east
  figures(d, vari) { return String(Math.round((((d - (this.true ? 0 : vari)) % 360) + 360) % 360) % 360).padStart(3, "0"); },
  text(d, vari, deg = "") { return d == null || !isFinite(d) ? "–" : `${this.figures(d, vari)}${deg}${this.mark}`; },
};
