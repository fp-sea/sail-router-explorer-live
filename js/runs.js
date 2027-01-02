// Which run of each wind model a plan uses, and for which hours: the newest, or one already here that will do. No page code, so the tests can run it.
const BLEND = 3 * 3600e3;                                         // where one run hands over to the next, they overlap this long
export const cycMs = (c) => Date.UTC(+c.slice(0, 4), +c.slice(4, 6) - 1, +c.slice(6, 8), +c.slice(8, 10));
export const overlaps = (r, tA, tB) => Date.parse(r.t1) >= tA && Date.parse(r.t0) <= tB;
// Forecast hours of a run that a span needs (one either side too) and that aren't in `have`
export function missingLeads(all, c0, span, have = []) {
  const L = [...(all || [])].sort((a, b) => a - b), t = (l) => c0 + l * 3600e3;
  let i0 = L.findIndex((l) => t(l) >= span.t0), i1 = L.findLastIndex((l) => t(l) <= span.t1);
  if (i0 < 0) return [];
  i0 = Math.max(0, i0 - 1); i1 = Math.min(L.length - 1, (i1 < 0 ? i0 : i1) + 1);
  const H = new Set(have);
  return L.slice(i0, i1 + 1).filter((l) => !H.has(l));
}

// How far behind the newest a kept run may fall before it's asked about again (at most every 3 h): half a day for wind; a day for currents and swell, which age slower
export const stale = (id, cached, newer) => cycMs(newer) - cycMs(cached) > (/^(sscofs|roms|ww3)$/.test(id) ? 24 : 12) * 3600e3;

// The run to use for one "slot" (a model's run length): {use: run, choice?}
// from: the first moment it's asked for (later than tA when the run before it covers the start): a kept run is judged on those hours only
export function pickRun(id, label, upRun, cachedRuns, tA, tB, keep, from = tA) {
  const sameLen = (c) => !upRun || c.maxLead === upRun.maxLead;
  const mine = cachedRuns.filter((c) => sameLen(c) && overlaps(c, tA, tB)).sort((x, y) => (x.cycle < y.cycle ? 1 : -1));
  // offline: what's here, and of that the run that covers most of the passage (the newest, if several do)
  if (!upRun) { const has = (c) => Math.min(tB, Date.parse(c.t1)) - Math.max(from, Date.parse(c.t0)), best = mine.reduce((b, c) => (!b || has(c) > has(b) + 1800e3 ? c : b), null); return best ? { use: { ...best, offline: true } } : null; }
  if (!overlaps(upRun, tA, tB)) return null;
  // how many hours a run would still need for this passage
  const lacks = (run, have) => missingLeads(upRun.leads || run.leads, cycMs(run.cycle), { t0: Math.max(from, Date.parse(run.t0 === undefined ? upRun.t0 : run.t0)), t1: Math.min(tB, Date.parse(run.t1)) }, have || []).length;
  const sameCycle = mine.find((c) => c.cycle === upRun.cycle);
  const newestNeeds = lacks({ ...upRun }, sameCycle?.leads);
  if (!newestNeeds || sameCycle?.leads?.length) return { use: upRun };          // the newest is here already, or partly: only its missing hours are fetched
  // an older downloaded run of the same length that the passage needs nothing more from
  // (unless a run over 6 h newer is here too, though it lacks a few hours: a day-old forecast isn't kept to save them)
  const recent = mine.find((c) => c.cycle < upRun.cycle), whole = mine.find((c) => c.cycle < upRun.cycle && lacks({ ...c, t0: new Date(cycMs(c.cycle)).toISOString(), leads: upRun.leads }, c.leads) === 0);
  const cached = whole && cycMs(recent.cycle) - cycMs(whole.cycle) <= 6 * 3600e3 ? whole : recent;
  if (!cached) return { use: upRun };
  // a kept run that stops before the window does, where the newest goes on, and no other run takes over from it
  const short = /^(sscofs|roms|ww3|hrdps)$/.test(id) && cycMs(cached.cycle) + cached.maxLead * 3600e3 < Math.min(tB, Date.parse(upRun.t1)) - 1800e3;
  const key = `${id}:${upRun.maxLead}`, k = keep[key];
  if (!short && k && k.cached === cached.cycle && k.declined >= upRun.cycle && (!stale(id, cached.cycle, upRun.cycle) || Date.now() - k.at < 3 * 3600e3)) return { use: { ...cached, leads: upRun.leads, have: cached.leads, keep: true }, held: { key, label, newer: upRun, cached: { ...cached, leads: upRun.leads, have: cached.leads } } };      // (held: kept by an earlier answer, and offered again whenever another is asked about)
  return { use: upRun, choice: { ...(short ? { short } : {}), key, label, newer: upRun, cached: { ...cached, leads: upRun.leads, have: cached.leads } } };
}

// The run each wind model uses: per model, per run length (HRRR: 18 h and 48 h). → [{m, pk}]
export function windSlots(models, tA, tB, keep = {}, compare = false) {
  const slots = []; let covered = tA;
  for (const m of models) {
    const up = (m.upstream || []).filter((r) => r.cycle), lens = up.length ? up : [...new Set(m.cached.map((c) => c.maxLead))].sort((a, b) => a - b);
    for (const r of lens) {
      const pk = pickRun(m.id, m.short, up.length ? r : null, up.length ? m.cached : m.cached.filter((c) => c.maxLead === r), tA, tB, keep, compare ? tA : Math.max(tA, Math.min(covered, tB) - BLEND));
      if (!pk) continue;
      slots.push({ m, pk });
      const q = pk.choice?.cached || pk.use; if (Date.parse(q.t1) > covered) covered = Date.parse(q.t1);          // (if the stored runs are kept: how far this one reaches)
    }
  }
  return slots;
}
// The hours each of those runs is used for: from where the runs before it end (less the 3 h blend) to its own
// end; comparing, every model for the whole passage. → [{m, run, t0, t1}]
export function chainOf(slots, tA, tB, compare = false) {
  const out = [], byModel = new Map(); let covered = tA;
  for (const { m, pk } of slots) {
    const run = pk.use, r0 = Date.parse(run.t0), r1 = Date.parse(run.t1);
    if (!compare && covered >= tB) break;                       // the runs before already reach the end
    const mc = byModel.get(m.id) ?? tA;
    const from = compare ? Math.max(tA, mc - BLEND) : Math.max(tA, covered - BLEND), to = Math.min(tB, r1), n0 = Math.max(from, r0);
    if (to <= n0 + 1) continue;                                  // nothing this run adds
    covered = Math.max(covered, to); byModel.set(m.id, Math.max(mc, to));
    out.push({ m, run, t0: n0, t1: to });
  }
  return out;
}
// Under way. What's here already for tA..tB, whatever lengths its runs are of: the chain of them, or null if it stops short. One with hours missing in the middle
// is offered if they can still be had (then it isn't marked offline, and only they are fetched)
export function hereChain(models, tA, tB) {
  const C = chainOf(windSlots(models.map((m) => ({ ...m, upstream: [] })), tA, tB), tA, tB); if (!C.length || C.at(-1).t1 < tB - 1800e3) return null;
  let to = tA + 1800e3; const out = [];
  for (const { m: { id }, run, t0, t1 } of C) {
    const m = models.find((q) => q.id === id); if (t0 > to) return null; to = Math.max(to, t1);
    const c = cycMs(run.cycle), L = run.leads.filter((l) => c + l * 3600e3 > t0 - 6 * 3600e3 && c + l * 3600e3 < t1 + 3600e3), on = L.filter((l, i) => i && c + l * 3600e3 > t0 && l - L[i - 1] > (m.kind === "global" ? 6 : 1)); const up = on.length ? (m.upstream || []).find((u) => u.leads && u.maxLead === run.maxLead) : null; if (on.length && !up) return null;
    out.push({ m, run: up ? { ...run, offline: false, keep: true, leads: up.leads } : run, t0, t1 });
  }
  return out;
}
// Is there something newer in a chain than what's here for the same hours? By the run's hour, not its length: an 18-hour run is newer than the 48-hour one before it
export const isNewer = (chain, models, now) => chain.some(({ m, run, t0, t1 }) => {
  const t = (Math.max(t0, Math.min(now, t1)) + t1) / 2, here = (q) => q.cached.filter((c) => Date.parse(c.t0) <= t && Date.parse(c.t1) >= t), own = here(m);
  return own.length ? !own.some((c) => c.cycle >= run.cycle) : models.some((q) => q !== m && here(q).length);
});
