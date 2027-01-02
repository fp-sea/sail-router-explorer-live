// The live page's own helper: what server/app.py does for the local app, done in the browser. It answers the same requests
// (/api/catalog, /api/download, /api/job …), so the page doesn't know the difference. Forecasts come straight from the public
// buckets of NOAA and ECMWF and from PacIOOS, only when a plan needs them. Decoded hours are kept in this browser (Cache storage).
//
// Salish Sea currents (SSCOFS): the copy the Salish Sea Flow Explorer shares (fp-sea/salish-currents, the morning run, ~0.2 MB
// an hour) while it is under 30 h old and reaches the passage; otherwise, or when that copy is out of reach, the newest run from
// NOAA's bucket itself (~3.4 MB an hour; the app then tries NOAA's own server).
import { VERSION } from "../config.js?v=20270102055014";
import { APP, BASE, openStore, SHARED, DIRECT_MESH, cacheUrl, staticUrl, loadRegionSettings } from "../region.js?v=20270102055014";
import { model, idxUrl, copies, mirrors, passed, orderFields, WEATHER } from "./models.js?v=20270102055014";
import { get, inOrder, resting, CUT_DOWN } from "./decode.js?v=20270102055014";
import { parseNetcdf } from "./netcdf.js?v=20270102055014";
import { fill } from "./fill.js?v=20270102055014";
import * as tiles from "./tiles.js?v=20270102055014";
import * as geomet from "./geomet.js?v=20270102055014";
export { fill };

// What an hour costs, wind and extra weather. Where NOAA cuts the file to the region (the app only) it's a fiftieth; for 15 minutes after that
// service fails, and for runs from before yesterday, which it no longer has, whole files again, at their real size, so nothing big is fetched that wasn't announced.
let cutBad = 0; const cuts = (m, c) => APP && !!m.cut && Date.now() - cutBad > 900e3 && !(c < Math.floor(Date.now() / 864e5 - 1) * 864e5), mbOf = (m) => (cuts(m) ? m.cutMb : m.mb);
// The web page: HRRR from its tiled copy (tiles.js), every hour of a run in one go; whole files for 15 minutes after that fails, at their own size
let tilesBad = 0; const tiled = (m) => !APP && !!m.tiled && Date.now() - tilesBad > 900e3, leadsIn = (m, h) => (tiled(m) ? m.leads(h).filter((l) => l) : m.leads(h));
// Wind every 15 minutes: what a model has of it just now, and the hours of a span whose quarters are wanted (an hour's lie between it and the one before)
const quarterOf = (m, c) => (m.quarter && (!m.quarter.cut || cuts(m, c)) ? m.quarter : null), quarterLeads = (Q, L) => L.slice(1).filter((l, i) => l <= Q.last && l - L[i] === 1);
const H = 3600e3, iso = (t) => new Date(t).toISOString();
const cycId = (t) => iso(t).slice(0, 13).replace(/\D/g, ""), parseCyc = (s) => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10));
const regions = {}, region = async (id) => (regions[id] ||= await loadRegionSettings(id));
const DOMAIN = { hawaii: "hi", "vancouver-island": "bc" };          // (which of a model's areas a region is in: its region.json "domain")
const store = openStore;
const put = async (url, body) => (await store()).put(url, new Response(body));
const mem = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(`sre.${k}`) || "{}"); localStorage.setItem(`sre.${k}`, JSON.stringify(v)); } catch { return {}; } return v; };

// The polars published with the page (static/polars/index.json); ones loaded by hand are kept in this browser.
let SITE = null;
const sitePolars = async () => (SITE ||= await fetch(`${BASE}static/polars/index.json`).then((r) => (r.ok ? r.json() : [])).catch(() => []));

// ---- which runs are posted -------------------------------------------------------------------------------
// Every file under a prefix of one bucket: Map(key → size)
async function listing(host, prefix) {
  const out = new Map(), go = (u) => (APP && host.includes("googleapis") && !host.endsWith("ecmwf-open-data") ? passed(u) : u); let token = null;
  for (let k = 0; k < 6; k++) {
    const r = await get(go(`${host}/?list-type=2&prefix=${encodeURIComponent(prefix)}${token ? `&continuation-token=${encodeURIComponent(token)}` : ""}`), { tries: 3, ms: 20000 });
    if (!r) throw new Error("can't list");
    const x = new DOMParser().parseFromString(await r.text(), "text/xml");
    for (const c of x.getElementsByTagName("Contents")) out.set(c.getElementsByTagName("Key")[0].textContent, +c.getElementsByTagName("Size")[0].textContent);
    token = x.getElementsByTagName("NextContinuationToken")[0]?.textContent;
    if (!token) break;
  }
  return out;
}
const common = (a) => { let p = a[0]; for (const s of a) while (!s.startsWith(p)) p = p.slice(0, -1); return p; };
// [hours fully posted, hours the run will have], or null when none of the model's servers answers
async function posted(m, c, rg) {
  if (tiled(m) && rg) { const n = leadsIn(m, new Date(c).getUTCHours()).length, ok = await tiles.posted(c, rg); if (ok != null) return [ok ? n : 0, n]; tilesBad = Date.now(); }
  const d = new Date(c), L = m.leads(d.getUTCHours()), bad = new Set();
  try {
    if (APP && resting(new URL(m.url(d, L.at(-1), m.kinds[0])).hostname)) throw 0;      // (just found down: straight to its copies)
    await Promise.all(m.kinds.map(async (k) => {
      const F = L.map((f) => [m.url(d, f, k), idxUrl(m, d, f, k)]), host = new URL(F[0][0]).origin, key = (u) => u.slice(host.length + 1), pre = common(F.flat().map(key));
      const have = await listing(host, pre).catch(async (e) => {            // (Google's copy can be listed too; NOAA's own can't)
        const g = mirrors(`${host}/${pre}`).map((u) => (u.includes("/get/?u=") ? decodeURIComponent(u.split("?u=")[1]) : u)).find((u) => u.startsWith("https://storage.googleapis.com/")); if (!g) throw e;
        return listing(g.slice(0, -pre.length - 1), pre);
      });
      F.forEach((q, i) => { if (q.some((u) => !have.get(key(u)))) bad.add(L[i]); });
    }));
    return [L.length - bad.size, L.length];
  } catch {
    let said = false;
    for (const q of inOrder(copies(m, d, L.at(-1), m.kinds[0]))) { const r = await get(q.idx, { range: [0, 0], tries: 2, ms: 20000 }).catch(() => undefined); if (r) return [L.length, L.length]; if (r === null) said = true; }
    return said ? [0, L.length] : null;      // (null: none of its servers answered)
  }
}
const probes = {}, POSTING = {};
async function latestRuns(m, key, rg) {
  if (probes[key] && Date.now() - probes[key].at < 600e3) return probes[key].runs;
  let keep = [];
  if (m.kind === "erddap") {
    const c = await oceanRun(m), t1 = c + 168 * H;
    keep = [{ model: m.id, cycle: cycId(c), maxLead: 168, t0: iso(c), t1: iso(t1) }];
  } else if (m.kind === "geomet") {
    const c = await geomet.latest(m), L = m.leads(0);
    keep = [{ model: m.id, cycle: cycId(c), maxLead: L.at(-1), t0: iso(c + L[0] * H), t1: iso(c + L.at(-1) * H) }];
  } else {
    const now = Math.floor(Date.now() / H) * H, end = (h) => m.leads(h).at(-1), lengths = [...new Set(m.cycles.map(end))], found = {}; let posting = null, silent = 0;
    for (let back = 0; back <= 36; back++) {
      const c = now - back * H, h = new Date(c).getUTCHours();
      if (!m.cycles.includes(h) || found[end(h)] || (Date.now() - c) / H + 1 < m.latencyH * 0.6) continue;
      const L = end(h), P = await posted(m, c, rg); if (!P) { if (++silent < 2) continue; if (!Object.keys(found).length) throw new Error("none of its servers answers"); break; }
      const [have, of] = P; silent = 0;
      if (have > 0 && have < of && !posting && !Object.keys(found).length) posting = { cycle: cycId(c), have, of, maxLead: L };
      if (have === of) { found[L] = { model: m.id, cycle: cycId(c), maxLead: L, t0: iso(c + leadsIn(m, h)[0] * H), t1: iso(c + L * H) }; if (lengths.every((l) => found[l])) break; }
    }
    for (const r of Object.values(found).sort((a, b) => (a.cycle < b.cycle ? 1 : -1))) if (!keep.some((k) => k.cycle >= r.cycle && k.maxLead >= r.maxLead)) keep.push(r);
    POSTING[key] = posting;
  }
  probes[key] = { at: Date.now(), runs: keep };
  return keep;
}
let chain = Promise.resolve();
const one = (f) => { const p = chain.then(f, f); chain = p.catch(() => {}); return p; };      // (PacIOOS: one request at a time)

// ---- what this browser holds --------------------------------------------------------------------------------
const metas = new Map();                                             // "region/model/cycle" → meta.json's content
const metaUrl = (k) => `${BASE}cache/${k}/meta.json`, metaKey = (u) => u.match(/\/cache\/([\w-]+\/\w+\/\d{10})\/meta\.json$/)?.[1];
async function loadMetas() {
  const s = await store();
  for (const q of await s.keys()) { const k = metaKey(q.url); if (k && !metas.has(k)) metas.set(k, await (await s.match(q)).json()); }
}
const saveMeta = (k) => put(metaUrl(k), JSON.stringify(metas.get(k)));
async function drop(k) { const s = await store(); for (const q of await s.keys()) if (q.url.startsWith(`${BASE}cache/${k}/`)) await s.delete(q); metas.delete(k); }
async function prune() {
  await loadMetas(); let freed = 0; const seen = {};
  for (const k of [...metas.keys()].sort().reverse()) {
    const [r, id, cyc] = k.split("/"), M = metas.get(k), n = (seen[`${r}/${id}`] = (seen[`${r}/${id}`] || 0) + 1);
    const end = parseCyc(cyc) + (id === "sscofs" ? 72 : model(id, DOMAIN[r]).leads(+cyc.slice(8)).at(-1)) * H;
    if (Date.parse(M.updated || 0) < Date.now() - 12 * H && (end < Date.now() - 6 * H || n > 8)) { freed += M.kept || 0; await drop(k); }
  }
  // files of a run that was never written down (a page closed at its first hours)
  if (!running()) { const s = await store(); for (const q of await s.keys()) { const k = q.url.match(/\/cache\/([\w-]+\/\w+\/\d{10})\//)?.[1]; if (k && !metas.has(k) && !running()) await s.delete(q); } }
  return { freedMb: Math.round(freed / 1e5) / 10 };
}
const cachedRuns = (rg, m) => [...metas].filter(([k]) => k.startsWith(`${rg.region}/${m.id}/`)).sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([k, M]) => {
  const cycle = k.split("/")[2], c = parseCyc(cycle), leads = Object.keys(M.leads).map(Number).sort((a, b) => a - b);
  return { model: m.id, cycle, leads, fields: M.fields, t0: iso(c + leads[0] * H), t1: iso(c + leads.at(-1) * H), maxLead: m.leads(new Date(c).getUTCHours()).at(-1), bytes: M.bytes, updated: M.updated, quarters: Object.keys(M.quarters || {}).map(Number), wxLeads: leads.filter((l) => M.leads[l].some((f) => m.wxFields.includes(f))), weather: Object.values(M.leads).some((v) => v.some((f) => m.wxFields.includes(f))) };
}).filter((r) => r.leads.length);

// ---- Salish Sea currents --------------------------------------------------------------------------------------
let shared = null, direct = null;
async function sharedRun() {
  if (shared && Date.now() - shared.at < (shared.m ? 600e3 : 30e3)) return shared.m;
  let m = null;      // (its list, and one of its hours too: a list alone is no use)
  try { const r = await fetch(`${SHARED}latest.json`, { cache: "no-cache" }); if (r.ok) m = await r.json(); if (m && !(await fetch(SHARED + m.t1.file.replace("{lead:03d}", String(m.leads.at(-1)).padStart(3, "0")), { method: "HEAD", cache: "no-cache" })).ok) m = null; } catch { m = null; /* offline, or it's down: whatever is here, or NOAA */ }
  if (m) { const k = `salish-sea/sscofs/${cycId(Date.parse(m.cycle))}`; metas.set(k, { ...m, shared: true, updated: iso(Date.now()) }); await saveMeta(k); }
  shared = { at: Date.now(), m };
  return m;
}
const NOS = "https://noaa-nos-ofs-pds.s3.amazonaws.com", FILE_BYTES = 210525170;      // (uncompressed: every file has the same layout, checked by its size)
const nosKey = (c, l) => { const d = iso(c); return `sscofs/netcdf/${d.slice(0, 10).replaceAll("-", "/")}/sscofs.t${d.slice(11, 13)}z.${d.slice(0, 10).replaceAll("-", "")}.fields.f${String(l).padStart(3, "0")}.nc`; };
// NOAA's own copy of the same file, for the app when Amazon's is out of reach
const nosAlt = (c, l) => { const d = iso(c), day = d.slice(0, 10).replaceAll("-", ""); return passed(`https://nomads.ncep.noaa.gov/pub/data/nccf/com/nosofs/prod/sscofs.${day}/sscofs.t${d.slice(11, 13)}z.${day}.fields.f${String(l).padStart(3, "0")}.nc`); };
async function nosPart(c, l, range) {
  let why; try { const r = await get(`${NOS}/${nosKey(c, l)}`, { range, tries: APP ? 2 : 6 }); if (r || !APP) return r; } catch (e) { if (!APP) throw e; why = e; }
  try { return await get(nosAlt(c, l), { range }); } catch (e) { throw why || e; }
}
async function directRun() {
  if (direct && Date.now() - direct.at < 600e3) return direct.c;
  let c = null;
  const last = Math.floor((Date.now() - 3 * H) / (6 * H)) * 6 * H + 3 * H;             // 03, 09, 15, 21Z
  for (let k = 0; k < 6 && c == null; k++) { const t = last - k * 6 * H, F = await listing(NOS, nosKey(t, 0).slice(0, -7)).catch(async (e) => { if (!APP) throw e; if (await get(nosAlt(t, 72), { range: [0, 7], tries: 2, ms: 20000 }).catch(() => null)) c = t; return null; }); if (F && [...Array(73).keys()].every((l) => F.get(nosKey(t, l)) === FILE_BYTES)) c = t; }
  direct = { at: Date.now(), c };
  return c;
}
// The shared runs that can't be fetched any more (the copy is out of reach, or has moved on to a newer run) have only the hours kept here. With NOAA to ask, one of those counts
// only if it has every hour the passage needs: its mesh isn't NOAA's, so the rest can't be added to it
export function reachable(cached, now, kept, t0, t1, noaa) {
  return cached.flatMap((r) => {
    if (!r.shared || r.cycle === now) return [r];
    const c = parseCyc(r.cycle), L = [...(kept.get(r.cycle) || [])].sort((a, b) => a - b), H_ = new Set(L), need = leadsFor([...Array(73).keys()], c, t0, t1);
    return !L.length || (noaa && !(need.length && need.every((l) => H_.has(l)))) ? [] : [{ ...r, leads: L, t0: iso(c + L[0] * H), t1: iso(c + L.at(-1) * H), complete: L.length === 73 }];
  });
}
async function keptHours() {
  const M = new Map();
  try { for (const q of await (await openStore()).keys()) { const k = q.url.match(/\/sscofs\/(\d{10})\/t1-f(\d{3})\./); if (k) M.set(k[1], [...(M.get(k[1]) || []), +k[2]]); } } catch { /* counted as not here */ }
  return M;
}
async function sscofsCatalog(t0, t1, probe) {
  const now = probe ? await sharedRun().catch(() => null) : null, nowId = now && cycId(Date.parse(now.cycle));
  let cached = [...metas].filter(([k]) => k.startsWith("salish-sea/sscofs/")).sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([k, M]) => {
    const cycle = k.split("/")[2], c = parseCyc(cycle); return { cycle, t0: iso(c + M.leads[0] * H), t1: iso(c + M.leads.at(-1) * H), leads: M.leads, complete: M.leads.length === 73, skill: !!M.skill, shared: !!M.shared };
  });
  const good = cached.find((r) => r.complete && (!probe || !r.shared || r.cycle === nowId) && Date.now() - parseCyc(r.cycle) < 30 * H && Date.parse(r.t0) <= t0 && Date.parse(r.t1) >= t1);
  let upstream = null;
  if (probe && !good) try {
    const c = await directRun();
    if (c != null) { const n = Math.max(0, Math.min(72, Math.ceil((t1 - c) / H) + 1) - Math.max(0, Math.floor((t0 - c) / H) - 1) + 1); upstream = { cycle: cycId(c), t0: iso(c), t1: iso(c + 72 * H), mbPerHour: 3.4, leadsNeeded: n, mb: n * 3.4 }; }
  } catch (e) { upstream = { error: e.message }; }
  if (probe && cached.some((r) => r.shared && r.cycle !== nowId)) cached = reachable(cached, nowId, await keptHours(), t0, t1, !!(good || upstream?.cycle));
  return { upstream, cached };
}
// The surface current of one hour, read from NOAA's file: the top layer of u and v, in three pieces each.
const PIECE = 144470, UAT = [97566290, 99877810, 102189330], VAT = [118373106, 120684626, 122996146];
let gelem = null;
async function directHour(c, l) {
  if (!gelem) { const r = await fetch(staticUrl("salish-sea", "sscofs-elements.u32.gz")); gelem = new Uint32Array(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()); }
  const E = gelem.length, val = new Float32Array(2 * E); let bytes = 0;
  await Promise.all([UAT, VAT].flatMap((AT, w) => AT.map(async (at, p) => {
    let a = 0; while (a < E && gelem[a] < p * PIECE) a++;
    let b = a; while (b < E && gelem[b] < (p + 1) * PIECE) b++;
    if (a === b) return;
    const lo = gelem[a] - p * PIECE, hi = gelem[b - 1] - p * PIECE, r = await nosPart(c, l, [at + 4 * lo, at + 4 * hi + 3]);
    if (!r) throw new Error(`hour ${l} isn't posted`);
    const buf = await r.arrayBuffer(), d = new DataView(buf); bytes += buf.byteLength;
    if (buf.byteLength !== 4 * (hi - lo + 1)) throw new Error("unexpected file");
    for (let k = a; k < b; k++) val[w * E + k] = d.getFloat32(4 * (gelem[k] - p * PIECE - lo), true);
  })));
  // packed as the shared copy is: 0.1 kt in a byte, what doesn't fit in a list at the end
  const over = [], q = new Int8Array(4 * E);
  for (let k = 0; k < 2 * E; k++) { const v = Math.round(val[k] * 19.438445); if (!(Math.abs(v) < 400)) throw new Error("unexpected values"); q[k] = Math.max(-127, Math.min(127, v)); if (Math.abs(v) > 127) over.push([k, v]); }
  const out = new ArrayBuffer(4 * E + 4 + 6 * over.length), dv = new DataView(out); new Int8Array(out).set(q); dv.setUint32(4 * E, over.length, true);
  over.forEach(([k, v], i) => { dv.setUint32(4 * E + 4 + 4 * i, k, true); dv.setInt16(4 * E + 4 + 4 * over.length + 2 * i, v, true); });
  return { out, bytes, E };
}

// ---- downloads -------------------------------------------------------------------------------------------------
const JOBS = {}, workers = []; let turn = 0, msgId = 0; const waiting = new Map();
function onWorker(job) {
  if (!workers.length) for (let k = 0; k < Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 2)); k++) {
    const w = new Worker(new URL("./leadworker.js?v=20270102055014", import.meta.url), { type: "module" });
    w.onmessage = ({ data: { id, r, error } }) => { const p = waiting.get(id); waiting.delete(id); if (error) p.no(new Error(error)); else p.yes(r); };
    w.onerror = (e) => { for (const p of waiting.values()) p.no(new Error(e.message || "the decoder stopped")); waiting.clear(); };
    workers.push(w);
  }
  return new Promise((yes, no) => { const id = ++msgId; waiting.set(id, { yes, no }); workers[turn++ % workers.length].postMessage({ id, job }); });
}
async function pool(list, n, f) { const L = [...list]; await Promise.all(Array.from({ length: Math.min(n, L.length) }, async () => { while (L.length) await f(L.shift()); })); }
// The run's hours over t0..t1, with one either side
export function leadsFor(leads, c, t0, t1) {
  const t = (l) => c + l * H; let a = leads.findIndex((l) => t(l) >= t0), b = leads.findLastIndex((l) => t(l) <= t1);
  if (a < 0) a = leads.length - 1; if (b < 0) b = 0; if (b < a) [a, b] = [b, a];
  return leads.slice(Math.max(0, a - 1), Math.min(leads.length, b + 2));
}
function startDownload(rg, b) {
  const id = Math.random().toString(36).slice(2, 12), c = parseCyc(b.cycle), t0 = Date.parse(b.t0), t1 = Date.parse(b.t1), key = `${rg.region}/${b.model}/${b.cycle}`;
  const job = (JOBS[id] = { id, model: b.model, cycle: b.cycle, state: "running", done: 0, total: 0, bytes: 0, error: null, errors: [], started: Date.now() });
  const keep = async (l, got, data, bytes, grid, fields) => {
    await put(cacheUrl(rg.region, `${b.model}/${b.cycle}/f${String(l).padStart(3, "0")}.f32`), data);
    const M = metas.get(key) || { model: b.model, cycle: b.cycle, fields, leads: {}, bytes: 0, kept: 0 };
    M.grid = grid; M.leads[l] = got; M.bytes += bytes; M.kept += data.byteLength; M.updated = iso(Date.now()); metas.set(key, M);
    if (Date.now() - (job.noted || 0) > 1500) { job.noted = Date.now(); await saveMeta(key); }      // (what's here is written down as it comes: a page closed half way leaves nothing it can't find, or clear, later)
  };
  // After the hours themselves, and never in their way: without its quarters an hour is read as before
  const quarter = async (m) => {
    const Q = b.quarter && quarterOf(m, c), M = metas.get(key); if (!Q || !M) return;
    const L = quarterLeads(Q, leadsFor(m.leads(new Date(c).getUTCHours()), c, t0, Math.min(t1, Date.parse(b.quarter)))).filter((l) => M.leads[l] && M.leads[l - 1] && !M.quarters?.[l]); job.total += L.length; let lost = 0;
    await pool(L, m.workers, async (l) => {
      if (lost < 3) try { const r = await onWorker({ quarter: true, model: m.id, cycle: c, lead: l, region: rg }); await put(cacheUrl(rg.region, `${b.model}/${b.cycle}/q${String(l).padStart(3, "0")}.f32`), r.data); (M.quarters ||= {})[l] = 1; M.bytes += r.bytes; M.kept += r.data.byteLength; job.bytes += r.bytes; } catch (e) { lost++; console.warn(`${m.short}: 15-minute wind, hour ${l}: ${e.message}`); }
      job.done++;
    });
    if (L.length) await saveMeta(key);
  };
  const run = async () => {
    if (b.model === "sscofs") {
      const was = metas.get(key), gone = was?.shared && !(shared?.m && cycId(Date.parse(shared.m.cycle)) === b.cycle), M0 = gone ? null : was, have = new Set(M0?.leads || []), todo = leadsFor([...Array(73).keys()], c, t0, t1).filter((l) => !have.has(l)); job.total = todo.length;
      if (M0?.shared || !todo.length) return;
      const sk = (await sharedRun().catch(() => null))?.skill;       // (where the model runs far off NOAA's predictions: the latest check there is)
      let E = 0;
      await pool(todo, 4, async (l) => {
        try { const r = await directHour(c, l); E = r.E; await put(cacheUrl("salish-sea", `sscofs/${b.cycle}/top-f${String(l).padStart(3, "0")}.bin`), r.out); have.add(l); job.bytes += r.bytes; } catch (e) { job.errors.push(e.message); }
        job.done++;
      });
      if (!have.size || !E) return;
      metas.set(key, { model: "SSCOFS", source: "NOAA CO-OPS SSCOFS, read from NOAA's public bucket", cycle: iso(c), leads: [...have].sort((p, q) => p - q), mesh: DIRECT_MESH, nodes: 0, elements: E, t1: { file: `${b.cycle}/top-f{lead:03d}.bin` }, skill: sk || null, updated: iso(Date.now()), kept: have.size * 4 * E });
      return saveMeta(key);
    }
    const m = model(b.model, rg.domain || "conus"), order = orderFields(m), fields = order.filter((f) => m.fields[f] && (b.weather || m.windFields.includes(f))), had = metas.get(key)?.leads || {};
    const todo = leadsFor(leadsIn(m, new Date(c).getUTCHours()), c, t0, t1).filter((l) => !(had[l] && fields.every((f) => (f === "gust" && (m.kind !== "geomet" || l === 0)) || had[l].includes(f)))); job.total = todo.length;
    if (!todo.length) return quarter(m);
    if (m.kind === "erddap") {
      const { got, grid, bytes } = await one(() => pacioos(m, rg, c, todo)); job.bytes = bytes;
      for (const l of todo) { if (got[l]) await keep(l, order.slice().sort(), got[l], Math.round(bytes / todo.length), grid, order); else job.errors.push(`hour ${l}: not in the forecast`); job.done++; }
    } else if (m.kind === "geomet") {
      await pool(todo, m.workers, async (l) => {
        try {
          const { got, grid, bytes, lost } = await geomet.hour(m, rg, c, l, fields), n = grid.ny * grid.nx, data = new Float32Array(n * order.length).fill(NaN);
          order.forEach((f, k) => got[f] && data.set(got[f], k * n)); await keep(l, Object.keys(got).sort(), data, bytes, grid, order); job.bytes += bytes; if (lost?.length) job.errors.push(`hour ${l}: no ${lost.join(", ")}`);
        } catch (e) { job.errors.push(`hour ${l}: ${e.message}`); }
        job.done++;
      });
    } else if (tiled(m)) {
      // (counted by field, not by hour: each field's tiles have them all, and all are kept)
      job.total = fields.length;
      try {
        const hours = await tiles.hoursOf(c), F = {};
        await pool(fields, 4, async (f) => { const r = await onWorker({ tiled: { cycle: c, field: f, region: rg, hours: hours.length } }); if (r.data) F[f] = r.data; job.bytes += r.bytes; job.done++; });
        if (!F.u10 || !F.v10) throw new Error("no wind in it");
        let k = 0; for (const [got, data, grid] of tiles.byHour(F, hours.length, order, rg)) await keep(hours[k++], got, data, Math.round(job.bytes / hours.length), grid, order);
      } catch (e) { tilesBad = Date.now(); delete probes[`${rg.domain || "conus"}/${b.model}`]; throw new Error(`HRRR's tiled copy didn't come (${e.message}). Plan again for the whole files, a far bigger download`); }
    } else { const whole = !cuts(m, c); await pool(todo, m.workers, async (l) => {
      try { const r = await onWorker({ model: m.id, cycle: c, lead: l, fields, region: rg, whole }); await keep(l, r.got, r.data, r.bytes, r.grid, order); job.bytes += r.bytes; } catch (e) { if (e.message.startsWith(CUT_DOWN)) cutBad = Date.now(); job.errors.push(e.message); }
      job.done++;
    }); }
    if (metas.has(key)) await saveMeta(key);
    await quarter(m);
  };
  run().catch((e) => { job.errors.push(e.message); job.done = job.total; }).then(() => {
    const failed = job.errors.length && (job.errors.length >= job.total); job.state = failed ? "failed" : "done"; job.error = failed ? job.errors[0] : null; job.seconds = (Date.now() - job.started) / 1000;
    const L = mem("downloads"); if (job.total) mem("downloads", { list: [{ run: iso(job.started).replace(/[-:]/g, "").replace("T", "_").slice(0, 13), job: `${b.model}-${b.cycle}`, leads: [], mb: Math.round(job.bytes / 1e5) / 10, trigger: b.trigger || "", why: b.why || "", errors: job.errors.length }, ...(L.list || [])].slice(0, 60) });
  });
  return id;
}

// Currents and swell round Hawaiʻi, as server/pacioos.py
export function oceanHours(m, buf, c) {
  const V = parseNetcdf(buf), la = (V.latitude || V.lat).data, lo = (V.longitude || V.lon).data.map((x) => ((x + 180) % 360) - 180), ny = la.length, nx = lo.length, n = ny * nx, got = {};
  const grid = { lat0: la[0], dlat: (la[ny - 1] - la[0]) / (ny - 1), ny, lon0: lo[0], dlon: (lo[nx - 1] - lo[0]) / (nx - 1), nx };
  const since = /^(hour|second)s? since (\d{4}-\d\d-\d\d)[T ]?(\d\d:\d\d:\d\d)?/.exec(V.time.units || ""), t0 = since ? Date.parse(`${since[2]}T${since[3] || "00:00:00"}Z`) : 0, per = since?.[1] === "hour" ? H : 1000;
  V.time.data.forEach((q, k) => {
    const t = t0 / 1000 + (q * per) / 1000;
    const raw = {}; for (const f of new Set(Object.values(m.fields))) raw[f] = V[f].data.slice(k * n, (k + 1) * n).map((v) => (Math.abs(v) > 1e4 ? NaN : v));
    const F = m.id === "ww3" ? { hs: raw.Thgt, sh: raw.shgt, sp: raw.sper, sx: raw.shgt.map((h, i) => h * Math.sin((raw.sdir[i] * Math.PI) / 180)), sy: raw.shgt.map((h, i) => h * Math.cos((raw.sdir[i] * Math.PI) / 180)) } : { u: raw.u, v: raw.v };
    if (!Object.values(F).some((a) => a.some(Number.isFinite))) return;
    const data = new Float32Array(n * m.windFields.length); m.windFields.forEach((f, i) => data.set(fill(F[f], ny, nx), i * n));
    got[Math.round((t - c / 1000) / 3600)] = data;
  });
  return { got, grid };
}
// When the newest run started: the newest whole one of those listed run by run, or where ERDDAP's joined-up copy ends, less a run's length
const erddapEnd = async (m) => Date.parse((await (await get(`${m.url()}.csv?time%5B(last)%5D`, { tries: 2, ms: 30000 })).text()).split("\n")[2]);
const oceanRun = (m) => one(async () => {
  if (m.runs) try {
    const L = [...new Set([...(await (await get(m.runs.list, { tries: 2, ms: 20000 })).text()).matchAll(/_RUN_(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ)/g)].map((q) => q[1]))].filter((t) => Date.parse(t) <= Date.now()).sort().reverse();
    for (const t of L.slice(0, 3)) { const n = +/time = (\d+)/.exec(await (await get(`${m.runs.at("dodsC", t)}.dds?time`, { tries: 2, ms: 20000 }))?.text() || "")?.[1]; if (n >= 57) return Date.parse(t); }      // (57: every 3 hours for 7 days; fewer, it's still being posted)
  } catch (e) { console.warn(`${m.short}: the list of runs`, e); }
  return (await erddapEnd(m)) - 168 * H;
});
async function pacioos(m, rg, c, leads) {
  const B = rg.bbox, off = m.lon360 ? 360 : 0, z = (l) => iso(c + l * H).slice(0, 19) + "Z", x = (v) => v.toFixed(2);
  if (m.runs) {
    try {
      const r = await get(`${m.runs.at("ncss", z(0))}?${[...new Set(Object.values(m.fields))].map((f) => `var=${f}`).join("&")}&north=${x(B.latMax + 0.1)}&south=${x(B.latMin - 0.1)}&west=${x(B.lonMin - 0.1)}&east=${x(B.lonMax + 0.1)}&time_start=${z(Math.min(...leads))}&time_end=${z(Math.max(...leads))}&vertCoord=${m.depth}&accept=netcdf`, { tries: 2, ms: 90000 });
      if (r) { const buf = await r.arrayBuffer(), o = oceanHours(m, buf, c); if (Object.keys(o.got).length) return { ...o, bytes: buf.byteLength }; }
    } catch (e) { console.warn(`${m.short}: the run itself`, e); }
    if ((await erddapEnd(m)) !== c + 168 * H) throw new Error("PacIOOS didn't send this run");      // (ERDDAP's copy is of another run)
  }
  const dims = `[(${z(Math.min(...leads))}):${m.step}:(${z(Math.max(...leads))})][(${m.depth})][(${x(B.latMin - 0.1)}):(${x(B.latMax + 0.1)})][(${x(B.lonMin - 0.1 + off)}):(${x(B.lonMax + 0.1 + off)})]`;
  const r = await get(`${m.url()}.nc?${encodeURI([...new Set(Object.values(m.fields))].map((f) => f + dims).join(",")).replaceAll("[", "%5B").replaceAll("]", "%5D")}`, { tries: 3 });
  if (!r) throw new Error("PacIOOS has no forecast for these hours");
  const buf = await r.arrayBuffer();
  return { ...oceanHours(m, buf, c), bytes: buf.byteLength };
}

// ---- the requests --------------------------------------------------------------------------------------------------
// A look for new runs that has PATIENCE: a server that doesn't answer mustn't hold up the others. The look goes on, and what it finds is kept for the next time
const PATIENCE = 8000, looks = {};
export function looked(key, fn, ms = PATIENCE) {
  const L = looks[key] ||= { at: Date.now(), p: fn().finally(() => { delete looks[key]; }) }, p = L.p; p.catch(() => {}); let t;      // (one out longer than that isn't waited for again)
  return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error("no answer yet")), Math.max(50, L.at + ms - Date.now())); })]).finally(() => clearTimeout(t));
}
async function catalog(q) {
  await loadMetas();
  const rg = await region(q.get("region")), probe = q.get("probe") !== "0", only = q.get("only")?.split(","), t0 = Date.parse(q.get("t0")), t1 = Date.parse(q.get("t1"));      // (only: the models to ask about; of the rest, what was last heard)
  const models = await Promise.all(rg.models.map(async (id) => {
    const m = model(id, rg.domain || "conus"), key = `${rg.domain || "conus"}/${id}`; let up = [];
    if (probe && m.role !== "member") try { up = (only && !only.includes(id) ? probes[key]?.runs || [] : await looked(key, () => latestRuns(m, key, rg))).map((r) => { const c = parseCyc(r.cycle), leads = leadsIn(m, new Date(c).getUTCHours()), n = leadsFor(leads, c, t0, t1).length; return { ...r, leads, leadsNeeded: n, mbWind: n * mbOf(m)[0], mbWeather: n * (mbOf(m)[0] + mbOf(m)[1]) }; }); } catch (e) { up = [{ error: e.message }]; }
    return { id, label: m.label, short: m.short, kind: m.kind, role: m.role, res: m.res, note: m.note, mbPerLead: [mbOf(m)[0], mbOf(m)[0] + mbOf(m)[1]], mbWhole: [m.mb[0], m.mb[0] + m.mb[1]], quarter: quarterOf(m) && { last: m.quarter.last, mb: m.quarter.mb, cut: !!m.quarter.cut }, ...(tiled(m) ? { mbRun: Object.fromEntries(Object.entries(m.runMb).map(([h, [a, b]]) => [h, [a, a + b]])) } : {}), weatherFields: WEATHER.filter((f) => m.fields[f]), posting: probe ? POSTING[key] || null : null, latencyH: m.latencyH, upstream: up, cached: cachedRuns(rg, m) };
  }));
  const st = await fetch(staticUrl(rg.region, "currents.json")).then((r) => r.json());
  return { now: iso(Date.now()), region: rg.region, models, sscofs: rg.currentModel === "sscofs" ? await sscofsCatalog(t0, t1, probe) : { upstream: null, cached: [] }, stations: { from: st.from, until: st.until, n: st.stations.filter((x) => x.flood != null).length }, version: VERSION };
}
const running = () => Object.values(JOBS).some((j) => j.state === "running");
async function answer(path, body) {
  const u = new URL(path, "https://x/"), q = u.searchParams, P = u.pathname;
  if (P === "/api/catalog") return catalog(q);
  if (P === "/api/download") return { job: startDownload(await region(body.region), body) };
  if (P === "/api/job") return JOBS[q.get("id")] || { error: "no such job" };
  if (P === "/api/currents/lost") { shared = { at: Date.now(), m: null }; return {}; }      // (hours of the shared currents didn't come while planning: the next plan asks NOAA)
  if (P === "/api/cache") { let b = 0; for (const M of metas.values()) b += M.kept || 0; return { tiles: 0, total: b / 1e6 }; }
  if (P === "/api/cache/prune") return prune();
  if (P === "/api/cache/runs") { await loadMetas(); return [...metas].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([k, M]) => { const [r, id, cycle] = k.split("/"), m = id === "sscofs" ? null : model(id, DOMAIN[r]); return { region: r, model: id, cycle, mb: Math.round((M.kept || 0) / 1e5) / 10, maxLead: m ? m.leads(+cycle.slice(8)).at(-1) : 72, short: m ? m.short : "SSCOFS", busy: running() }; }); }
  if (P === "/api/cache/clear") {
    if (running()) return { freedMb: 0, cleared: 0, busy: (body.runs || []).length };
    await loadMetas(); let freed = 0, n = 0;
    for (const w of body.runs || []) { const k = `${w.region}/${w.model}/${w.cycle}`; if (!metas.has(k)) continue; freed += metas.get(k).kept || 0; await drop(k); n++; }
    shared = null;                                                  // (the shared currents' list is read again when next needed)
    return { freedMb: Math.round(freed / 1e5) / 10, cleared: n, busy: 0 };
  }
  if (P === "/api/downloads") return mem("downloads").list || [];
  if (P === "/api/places") {
    const all = mem("places"), r = body?.region || q.get("region"), d = (all[r] ||= {});
    if (body) { if (body.reset) delete d[body.name]; else d[body.name] = { lat: body.lat, lon: body.lon }; mem("places", all); }
    return d;
  }
  if (P === "/api/polars") { const d = mem("polars"); if (body) { d[body.name] = body.text; mem("polars", d); return { saved: body.name }; } return [...await sitePolars(), ...Object.keys(d)]; }
  if (P.startsWith("/polars/")) { const f = decodeURIComponent(P.slice(8)); return (await sitePolars()).includes(f) ? (await fetch(`${BASE}static/polars/${f.split("/").map(encodeURIComponent).join("/")}`)).text() : mem("polars")[f] ?? ""; }
  return {};                                                          // (/api/save: the browser's own download is enough)
}
export async function liveApi(path, opts) {
  const r = await answer(path, opts?.body ? JSON.parse(opts.body) : null);
  return { ok: true, status: 200, json: async () => r, text: async () => (typeof r === "string" ? r : JSON.stringify(r)) };
}
setTimeout(() => prune().catch(() => {}), 20000);
