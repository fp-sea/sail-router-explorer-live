// Kept plans side by side (the Library's Compare): what each comes to, how far each is from the first, and what was set differently. Pure: no page, no storage.
export const MOST_COMPARED = 4, LETTERS = "ABCD", LINES = [["#2456c7", null], ["#d1480f", "10 6"], ["#008a4f", "2 7"], ["#a3157f", "16 5 3 5"]];
const hm = (h) => { const m = Math.round(Math.abs(h) * 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`; }, ok = Number.isFinite;

// What's compared of a run, from its file: its figures, and a line short enough to draw
export function extract(result) {
  const s = result.stats || {}, P = result.pts, step = Math.max(1, Math.floor(P.length / 400)), swell = P.reduce((m, p) => Math.max(m, p.sh || 0), 0);
  return { t0: result.t0, t1: result.t1, ...Object.fromEntries(["hours", "nm", "motorH", "beatH", "tacks", "maxTws", "maxGust", "maxCur", "fairH", "foulH", "steepH", "dangerH"].map((k) => [k, ok(s[k]) ? s[k] : null])), swellFt: swell * 3.281, noWind: !!result.noWind, line: P.filter((_, i) => i % step === 0 || i === P.length - 1).map((p) => [p.lat, p.lon]) };
}
// → [{ name, cells: [{ text, diff }] }]: diff is against the first, and empty when it's nothing to speak of. when: (time, which) → text
export function figureRows(E, when) {
  const row = (name, k, say, far, tell, round = (v) => v) => { if (E.every((e) => e[k] == null)) return null; const a = E[0][k]; return { name, cells: E.map((e, i) => { const v = e[k], d = round(v) - round(a); return { text: v == null ? "–" : say(v, i), diff: i && v != null && a != null && Math.abs(d) >= far ? tell(d) : "" }; }) }; };
  const min = (h) => Math.round(h * 60) / 60, clock = (t) => Math.floor(t / 6e4) * 6e4, tenth = (v) => Math.round(v * 10) / 10;      // (each difference is between the figures as they're shown)
  const more = (d) => `${hm(d)} ${d > 0 ? "more" : "less"}`, signed = (u, n = 0) => (d) => `${Math.abs(d).toFixed(n)} ${u} ${d > 0 ? "more" : "less"}`, late = (d) => `${hm(d / 36e5)} ${d > 0 ? "later" : "earlier"}`, few = (k, x) => E.some((e) => e[k] > x), wind = !E.every((e) => e.noWind);
  const near = E.every((e) => Math.abs(e.t0 - E[0].t0) < 3 * 864e5);      // (weeks apart, "later" says nothing)
  return [row("Leaves", "t0", when, near ? 60e3 : Infinity, late, clock), row("Arrives", "t1", when, near ? 60e3 : Infinity, late, clock), row("Time", "hours", hm, 1 / 61, more, min), row("Distance", "nm", (v) => `${v.toFixed(1)} nm`, 0.09, signed("nm", 1), tenth), row("Engine", "motorH", hm, 1 / 61, more, min),
    wind && row("Upwind", "beatH", hm, 1 / 61, more, min), wind && row("Tacks", "tacks", (v) => String(v), 1, signed("")), wind && row("Strongest wind", "maxTws", (v) => `${Math.round(v)} kt`, 1, signed("kt"), Math.round), wind && row("Strongest gust", "maxGust", (v) => `${Math.round(v)} kt`, 1, signed("kt"), Math.round),
    few("fairH", 0.05) && row("Favorable current", "fairH", hm, 1 / 61, more, min), few("foulH", 0.05) && row("Unfavorable current", "foulH", hm, 1 / 61, more, min), row("Strongest current", "maxCur", (v) => `${v.toFixed(1)} kn`, 0.09, signed("kn", 1), tenth),
    few("steepH", 0.05) && row("Steep seas", "steepH", hm, 1 / 61, more, min), few("dangerH", 0.05) && row("Dangerous wind against current", "dangerH", hm, 1 / 61, more, min), few("swellFt", 1) && row("Highest swell", "swellFt", (v) => `${Math.round(v)} ft`, 1, signed("ft"), Math.round)].filter(Boolean).map((r) => ({ ...r, cells: r.cells.map((c) => ({ ...c, diff: c.diff.replace(/ {2}/g, " ") })) }));
}
// The same in a sentence or two: who's quickest, who motors least, who has the lightest gusts. Nothing is made of a few minutes or a knot
export function headline(E) {
  const best = (k, far) => { const L = E.map((e, i) => [e[k], i]); if (L.some(([v]) => v == null)) return null; L.sort((a, b) => a[0] - b[0]); return L[1][0] - L[0][0] >= far ? { i: L[0][1], v: L[0][0], by: L[1][0] - L[0][0] } : null; }, two = E.length === 2, n = (q) => LETTERS[q.i], out = [];
  const S = E.map((_, i) => i).sort((a, b) => E[a].hours - E[b].hours), t = best("hours", 1 / 12), m = best("motorH", 1 / 12), g = E.some((e) => e.noWind) ? null : best("maxGust", 2);
  out.push(t ? (two ? `${n(t)} is quicker by ${hm(t.by)}.` : `${n(t)} is the quickest: ${hm(t.v)}, ${hm(t.by)} less than the next.`) : two ? "Both take about the same time." : `${[S[0], S[1]].sort((a, b) => a - b).map((k) => LETTERS[k]).join(" and ")} are the quickest, with little between them: ${hm(E[S[0]].hours)}.`);
  if (m) out.push(two ? `${n(m)} uses the engine ${hm(m.by)} less.` : `${n(m)} uses the engine least: ${hm(m.v)}.`);
  if (g) out.push(two ? `The strongest gusts are ${Math.round(g.by)} kt less in ${n(g)}.` : `The strongest gusts are lightest in ${n(g)}: ${Math.round(g.v)} kt.`);
  return out.join(" ");
}
// Settings that aren't the same in all of them. F: passage files as read (passage.js), say: (name in the file, value) → [what it's called, what it says], or null for one that doesn't shape a plan
export function differences(F, say) {
  const via = (f) => f.via.map((p) => p.name.split(" (")[0]).join(", ") || "none", zones = (f) => JSON.stringify(f.zones.filter((z) => z.on)), rows = [], put = (name, L) => { if (new Set(L).size > 1) rows.push({ name, cells: L }); };
  put("Boat", F.map((f) => f.boat.name || "–")); put("By way of", F.map(via));
  for (const k of [...new Set(F.flatMap((f) => Object.keys(f.settings)))]) { const S = F.map((f) => say(k, f.settings[k])); if (S.every(Boolean)) put(S[0][0], S.map((s) => s[1])); }
  if (new Set(F.map(zones)).size > 1) rows.push({ name: "No-go zones", cells: F.map((f) => String(f.zones.filter((z) => z.on).length || "none")) });
  return rows;
}
