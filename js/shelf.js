// Where trips are kept (trips.js says what they are): files in data/user/trips through the local server, files on the phone in the iPhone app, and this browser's own
// database on the website. Each trip has a small record, each run of it a packed file. Nothing here leaves the device.
import { LIVE } from "./config.js?v=20270102055014";
import { APP, BASE } from "./region.js?v=20270102055014";
import { readTrip, readRunFile, toClear, newId } from "./trips.js?v=20270102055014";
import { readCsv, writeCsv, fileName, idOf, nameOfId, isTrack, readTrack, recordOf, fits, MOST_TRACKS } from "./tracks.js?v=20270102055014";

const ask = async (u, o) => { const r = await fetch(u, o); if (r.status === 404) return null; if (!r.ok) throw new Error(r.status === 507 ? "there's no room left on this device" : `the files couldn't be reached (${r.status})`); return r; };
// The iPhone's tracks are the recorder's own files, in the app's Tracks folder, where the Files app shows them too. Elsewhere a track is a packed file beside the trips
const phone = { trackList: async () => (await (await ask(`${BASE}tracks/`))?.json()) || [], getTrack: async (id) => { const r = await ask(`${BASE}tracks/${encodeURIComponent(nameOfId(id))}`); return r && r.text(); }, putTrack: (id, text) => ask(`${BASE}tracks/${encodeURIComponent(nameOfId(id))}`, { method: "PUT", body: text }), dropTrack: (id) => ask(`${BASE}tracks/${encodeURIComponent(nameOfId(id))}`, { method: "DELETE" }) };
const files = (base) => {
  const go = (n, o) => ask(`${base}${n}`, o);
  return { files: true, where: APP ? "on this device" : "in the app's folder, data/user/trips", list: async () => (await (await go(""))?.json()) || [], get: async (id) => (await (await go(`${id}.json`))?.json()) || null, put: (t) => go(`${t.id}.json`, { method: "PUT", body: JSON.stringify(t) }), drop: (id) => go(`${id}.json`, { method: "DELETE" }),
    getRun: async (id) => { const r = await go(`${id}.gz`); return r && new Uint8Array(await r.arrayBuffer()); }, putRun: (id, b) => go(`${id}.gz`, { method: "PUT", body: b }), dropRun: (id) => go(`${id}.gz`, { method: "DELETE" }), ...(APP ? phone : {}) };
};
const database = () => {
  let db; const open = () => (db ||= new Promise((ok, no) => { const q = indexedDB.open("sre-trips", 1); q.onupgradeneeded = () => { q.result.createObjectStore("trips", { keyPath: "id" }); q.result.createObjectStore("runs"); }; q.onsuccess = () => ok(q.result); q.onerror = () => { db = null; no(q.error); }; }));
  const act = async (store, mode, f) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction(store, mode), q = f(t.objectStore(store)); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error?.name === "QuotaExceededError" ? new Error("there's no room left in this browser") : t.error || new Error("this browser refused")); }); };
  return { where: "in this browser", list: () => act("trips", "readonly", (s) => s.getAll()), get: (id) => act("trips", "readonly", (s) => s.get(id)), put: (t) => act("trips", "readwrite", (s) => s.put(t)), drop: (id) => act("trips", "readwrite", (s) => s.delete(id)),
    getRun: (id) => act("runs", "readonly", (s) => s.get(id)), putRun: (id, b) => act("runs", "readwrite", (s) => s.put(b, id)), dropRun: (id) => act("runs", "readwrite", (s) => s.delete(id)) };
};
const through = async (b, S) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(S)).arrayBuffer());
export const squeeze = async (text) => { const b = new TextEncoder().encode(text); return typeof CompressionStream === "undefined" ? b : through(b, new CompressionStream("gzip")); };
export const unsqueeze = async (b) => new TextDecoder().decode(b[0] === 0x1f && b[1] === 0x8b ? await through(b, new DecompressionStream("gzip")) : b);

export class Shelf {
  constructor(store = LIVE && !APP ? database() : files(APP ? `${BASE}trips/` : "/api/trips/"), changed = () => {}) { this.s = store; this.changed = changed; this.all = []; this.tracks = []; this.q = Promise.resolve(); }
  get where() { return this.s.where; }
  get trips() { return this.all.filter((t) => !t.gone); }
  get gone() { return this.all.filter((t) => t.gone); }
  find(id) { return this.all.find((t) => t.id === id) || null; }
  byPlan(id) { for (const t of this.all) { const r = id && t.runs.find((q) => q.plan === id); if (r) return { t, r }; } return null; }
  async open() { const L = await this.s.list(); this.all = L.map(readTrip).filter(Boolean); this.tracks = L.map(readTrack).filter(Boolean); this.changed(); await this.scan().catch((e) => console.warn("tracks", e)); await this.clear().catch((e) => console.warn("trips", e)); return this; }
  // One change at a time, each on the record as it's stored now: another window can have changed it
  turn(f) { const p = this.q.then(f); this.q = p.catch(() => {}); return p; }
  async _fresh(id) { const t = readTrip(await this.s.get(id)); if (!t) this.all = this.all.filter((x) => x.id !== id); return t; }
  async _put(t) { await this.s.put(t); const i = this.all.findIndex((x) => x.id === t.id); if (i < 0) this.all.push(t); else this.all[i] = t; this.changed(); return t; }
  // The routes and waypoints of a region, in a file beside the trips
  async getLib(region) { return this.s.files ? this.s.get(`library${region.replace(/[^a-z0-9]/g, "")}`) : null; }
  async putLib(region, lib) { if (this.s.files) await this.s.put({ id: `library${region.replace(/[^a-z0-9]/g, "")}`, ...lib }); }
  // A run, new or worked out further. trip: the trip it's of, or "" for the one of this key, or a new one. make(bytes of the run as it's kept, or null) → its file's text. → { trip, run }
  keep({ trip = "", key, head, run, make }) {
    return this.turn(async () => {
      let t = trip && this.find(trip) && !this.find(trip).gone ? await this._fresh(trip) : null; if (!t) { const k = this.trips.find((q) => q.key === key); t = k ? await this._fresh(k.id) : null; }
      t ||= { v: 1, id: newId("t"), key, named: "", notes: "", star: false, steered: null, gone: null, at: run.at || Date.now(), ...head, runs: [] };
      const old = t.runs.find((r) => r.sig === run.sig), id = old?.id || newId("r"), made = await make(old ? await this.s.getRun(id).then((b) => b && unsqueeze(b)).catch(() => null) : null), b = await squeeze(made.text);
      const one = { ...old, ...run, has: made.has, id, at: run.at || old?.at || Date.now(), used: !!(old?.used || run.used), kind: old && old.kind !== "sweep" ? old.kind : run.kind, bytes: b.length };
      await this.s.putRun(id, b); t.runs = [...t.runs.filter((r) => r.id !== id), one]; await this._put(readTrip(t)); await this._clear(); return { trip: t.id, run: id };
    });
  }
  // ---- tracks
  async trackText(id) { const t = this.s.getTrack ? await this.s.getTrack(id) : await this.s.getRun(id).then((b) => b && unsqueeze(b)); if (!t) throw new Error("its file is missing"); return t; }
  async fixes(id) { return readCsv(await this.trackText(id)); }
  async _putTrack(k) { const one = readTrack(k); await this.s.put(one); const i = this.tracks.findIndex((x) => x.id === one.id); if (i < 0) this.tracks.push(one); else this.tracks[i] = one; this.changed(); return one; }
  // The iPhone records by itself: its folder is looked through for tracks that are new, grown (the watch filled a hole) or gone
  scan() {
    return this.turn(async () => {
      if (this.s.trackList) {
        const L = await this.s.trackList(), there = new Map(L.map((f) => [idOf(f.name), f.bytes]).filter(([id]) => id));
        for (const k of this.tracks.filter((q) => !there.has(q.id))) { await this.s.drop(k.id); await this._left(k); this.tracks = this.tracks.filter((q) => q.id !== k.id); }
        for (const [id, size] of there) { const k = this.tracks.find((q) => q.id === id); if (k && k.size === size) continue; const F = readCsv(await this.s.getTrack(id)); if (F.length < 2) continue; await this._putTrack({ ...recordOf(id, F), ...(k ? { named: k.named, notes: k.notes, star: k.star, trip: k.trip, run: k.run, apart: k.apart } : {}), size }); }
      }
      for (const k of [...this.tracks]) await this._join(k); this.changed();
    });
  }
  tracksOf(trip) { return this.tracks.filter((k) => k.trip === trip).sort((a, b) => b.nm - a.nm); }
  // Which trip she was sailing: one planned for about that time whose line the track keeps by. Looked for again only when there are other plans of about that time
  async _join(k, F = null) {
    if (k.apart || (k.trip && this.find(k.trip))) return k; const L = this.trips.flatMap((t) => t.runs.filter((r) => r.arr && r.dep && r.kind !== "sweep" && k.t1 > r.dep - 12 * 36e5 && k.t0 < r.arr + 24 * 36e5).map((r) => ({ t, r }))), tried = L.reduce((a, q) => Math.max(a, q.r.at), 0);
    if (!L.length || (tried === k.tried && !k.trip)) return k; F ||= await this.fixes(k.id).catch(() => []); const found = [], far = (q) => Math.abs(q.r.dep - k.t0);
    for (const q of L) { const r = (await this.read(q.r.id).catch(() => null))?.data?.result; if (!r?.pts?.length) continue; const s = fits(r.pts, F); if (s >= 0.5) found.push({ ...q, s }); }
    found.sort((a, b) => (Math.abs(a.s - b.s) > 0.05 ? b.s - a.s : Math.abs(far(a) - far(b)) > 36e5 ? far(a) - far(b) : b.r.used - a.r.used || b.r.at - a.r.at)); const best = found[0]; k = await this._putTrack({ ...k, tried, trip: best?.t.id || "", run: best?.r.id || "" }); if (best) await this._sailed(best.t.id); return k;
  }
  async _sailed(id) { const t = await this._fresh(id); if (!t) return; const T = this.tracksOf(id), at = T.length ? Math.min(...T.map((k) => k.t0)) : null; if (t.sailed !== at) { t.sailed = at; await this._put(readTrip(t)); } }
  async _left(k) { if (!k.trip) return; const id = k.trip; this.tracks = this.tracks.map((q) => (q.id === k.id ? { ...q, trip: "" } : q)); await this._sailed(id); }
  // By hand: a trip's id, or "" for none
  joinTo(id, trip, run = "") { return this.turn(async () => { const k = this.tracks.find((q) => q.id === id); if (!k) return; await this._left(k); await this._putTrack({ ...k, trip, run, apart: !trip }); if (trip) await this._sailed(trip); }); }
  changeTrack(id, f) { return this.turn(async () => { const k = this.tracks.find((q) => q.id === id); if (!k) return null; const o = { ...k }; f(o); return this._putTrack(o); }); }
  // A track from a file. → its record, or null if it's here already
  addTrack(F, o = {}) {
    return this.turn(async () => {
      if (F.length < 2) throw new Error("it has no positions with times"); if (this.tracks.some((k) => Math.abs(k.t0 - F[0].t) < 3000 && Math.abs(k.t1 - F.at(-1).t) < 3000)) return null; if (this.tracks.length >= MOST_TRACKS) throw new Error(`the Library holds ${MOST_TRACKS} tracks: delete one first`);
      let t = F[0].t, id = idOf(fileName(t)); while (this.tracks.some((k) => k.id === id)) id = idOf(fileName((t += 1000))); const text = writeCsv(F), b = this.s.putTrack ? null : await squeeze(text);
      if (b) await this.s.putRun(id, b); else await this.s.putTrack(id, text); return this._join(await this._putTrack(recordOf(id, F, { ...o, size: b ? b.length : new TextEncoder().encode(text).length })), F);
    });
  }
  // → what puts it back
  dropTrack(id) {
    return this.turn(async () => {
      const k = this.tracks.find((q) => q.id === id); if (!k) return null; const text = await this.trackText(id); if (this.s.dropTrack) await this.s.dropTrack(id); else await this.s.dropRun(id); await this.s.drop(id); await this._left(k); this.tracks = this.tracks.filter((q) => q.id !== id); this.changed();
      return () => this.turn(async () => { if (this.s.putTrack) await this.s.putTrack(id, text); else await this.s.putRun(id, await squeeze(text)); await this._putTrack(k); if (k.trip) await this._sailed(k.trip); });
    });
  }
  // For a backup: the newest first, as many as there's room for. The iPhone app puts the files in itself. → { tracks: [{ name, csv }], notes, left }
  async tracksOut(most = 20e6) {
    const notes = this.tracks.map(({ id, named, notes: n, star, apart: a, engH }) => ({ name: nameOfId(id), named, notes: n, star, apart: a, ...(engH == null ? { engine: false } : {}) })), tracks = []; let left = 0; if (this.s.trackList) return { tracks, notes, left };
    for (const k of [...this.tracks].sort((a, b) => b.t0 - a.t0)) { const csv = await this.trackText(k.id).catch(() => null); if (!csv) continue; if (csv.length > most) { left++; continue; } most -= csv.length; tracks.push({ name: nameOfId(k.id), csv }); } return { tracks, notes, left };
  }
  async tracksIn(tracks, notes = []) { let added = 0, bad = 0; for (const t of tracks) { const n = notes.find((q) => q?.name === t.name) || {}; try { if (await this.addTrack(readCsv(t.csv), { named: n.named, notes: n.notes, star: n.star, apart: n.apart, engine: n.engine })) added++; } catch (e) { console.warn("track", e); bad++; } } return { added, bad }; }
  async file(id) { const b = await this.s.getRun(id); if (!b) throw new Error("its file is missing"); return unsqueeze(b); }
  async read(id) { return readRunFile(await this.file(id)); }
  change(id, f) { return this.turn(async () => { const t = await this._fresh(id); if (!t) return null; f(t); return this._put(readTrip(t)); }); }
  remove(id) { return this.change(id, (t) => { t.gone = Date.now(); }); }
  putBack(id) { return this.change(id, (t) => { t.gone = null; }); }
  async _drop(id) { const t = await this._fresh(id); for (const r of t?.runs || []) await this.s.dropRun(r.id); await this.s.drop(id); this.all = this.all.filter((x) => x.id !== id); }
  dropRun(id, run) { return this.turn(() => this._dropRun(id, run)); }
  async _dropRun(id, run) { const t = await this._fresh(id); if (!t?.runs.some((r) => r.id === run)) return; if (t.runs.length < 2) await this._drop(id); else { t.runs = t.runs.filter((r) => r.id !== run); await this._put(t); await this.s.dropRun(run); } this.changed(); }
  async _clear() { const C = toClear(this.all); for (const id of C.trips) await this._drop(id); for (const r of C.runs) await this._dropRun(r.trip, r.id); if (C.trips.length) this.changed(); }
  clear() { return this.turn(() => this._clear()); }
  empty() { return this.turn(async () => { for (const t of this.gone) await this._drop(t.id); this.changed(); }); }
  bytes() { return this.all.reduce((a, t) => a + t.runs.reduce((b, r) => b + (r.bytes || 0), 0), 0) + this.tracks.reduce((a, k) => a + k.size, 0); }

  // ---- in and out of a backup: each trip with its runs' files, as text that JSON can carry. most: bytes there's room for; starred and steered ones go first, then the newest. → { list, left }
  async out(most = 30e6) {
    const L = this.trips.filter((t) => t.runs.some((r) => r.kind !== "setup")).sort((a, b) => !!(b.star || b.steered) - !!(a.star || a.steered) || Math.max(...b.runs.map((r) => r.at)) - Math.max(...a.runs.map((r) => r.at))), list = []; let left = 0, room = most;
    for (const t of L) { const n = t.runs.reduce((a, r) => a + r.bytes * 1.34, 800); if (n > room) { left++; continue; } const F = {}; for (const r of t.runs) { const b = await this.s.getRun(r.id).catch(() => null); if (b) F[r.id] = base64(b); } room -= n; list.push({ ...t, files: F }); }
    return { list, left };
  }
  // Only ever adds: a trip that's here stays as it is, and takes the runs it hasn't got. → how many trips were new or had more in them
  take(list) {
    return this.turn(async () => {
      let n = 0, bad = 0;
      for (const d of list) {
        const t = readTrip(d); if (!t) { bad++; continue; } t.gone = null; t.sailed = null; const mine = this.trips.find((q) => q.id === t.id) || this.trips.find((q) => q.key === t.key && t.key), base = mine ? await this._fresh(mine.id) : this.find(t.id) ? { ...t, id: newId("t"), runs: [] } : { ...t, runs: [] }; let more = 0;
        for (const r of t.runs) {
          if (base.runs.some((q) => q.id === r.id || (q.sig && q.sig === r.sig))) continue; let b = null;
          try { b = unbase64(d.files?.[r.id]); readRunFile(await unsqueeze(b)); } catch { bad++; continue; }
          const id = this.all.some((q) => q.runs.some((x) => x.id === r.id)) ? newId("r") : r.id; await this.s.putRun(id, b); base.runs.push({ ...r, id, bytes: b.length }); more++;
        }
        if (more) { await this._put(base); n++; }
      }
      return { added: n, bad };
    });
  }
}
function base64(b) { let s = ""; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); }
function unbase64(s) { const t = atob(String(s)), b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); return b; }
