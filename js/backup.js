// One file with what is kept on a device: the trips with their results (trips.js), the saved setups (passages), the library of routes and waypoints of every region, and the tracks (tracks.js; the iPhone app puts its own in) (ios/SailRouter/Backup.swift). To keep in iCloud Drive, or to open
// on another device. Opening one only ever adds: nothing here is changed or deleted. Pure: texts in and out; a file is anyone's, so everything in it is read by the same rules as the page's own files.
import { readPassage } from "./passage.js?v=20270102055014";
import { readLibrary, merge } from "./library.js?v=20270102055014";

export const FORMAT = "sail-router-backup", VERSION = 1, MOST = 60e6;
const clean = (s) => String(s ?? "").replace(/[\u0000-\u001f<>&"`]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
export const isBackup = (text) => /^\s*\{\s*"format"\s*:\s*"sail-router-backup"/.test(text.slice(0, 200));
// libraries: { region: library }
export const pack = ({ app = "", trips = [], tracks = [], trackNotes = [], passages = [], libraries = {}, now = Date.now() }) => JSON.stringify({ format: FORMAT, version: VERSION, made: new Date(now).toISOString(), app, ...(trips.length ? { trips } : {}), ...(trackNotes.length ? { trackNotes } : {}), passages, libraries: Object.fromEntries(Object.entries(libraries).filter(([, l]) => l.routes.length || l.marks.length)), tracks });
// → { trips (each still to be read by shelf.js, which knows their files), passages, libraries, tracks: [{ name, csv }], bad (how many couldn't be read) }, or throws with what's wrong
export function unpack(text, regions) {
  let d; try { d = JSON.parse(text); } catch { throw new Error("it's damaged or incomplete"); }
  if (d?.format !== FORMAT) throw new Error("it isn't a Sail Router backup"); if (!(d.version <= VERSION)) throw new Error("it's from a newer version of this app: update first");
  const list = (x) => (Array.isArray(x) ? x : []); let bad = 0;
  const passages = list(d.passages).slice(0, 2000).flatMap((p) => { try { const t = String(p.text); readPassage(t); return [{ name: clean(p.name) || "Passage", at: +p.at > 0 && +p.at < 1e14 ? +p.at : Date.now(), text: t }]; } catch { bad++; return []; } });
  const libraries = Object.fromEntries(regions.filter((r) => d.libraries && Object.hasOwn(d.libraries, r)).map((r) => [r, readLibrary(d.libraries[r])]));
  const tracks = list(d.tracks).filter((t) => { const ok = /^\d{4}-\d\d-\d\d \d{6}\.csv$/.test(t?.name) && typeof t.csv === "string" && t.csv.startsWith("time,lat,lon"); if (!ok) bad++; return ok; }).map(({ name, csv }) => ({ name, csv }));
  return { trips: list(d.trips).slice(0, 1000), trackNotes: list(d.trackNotes).filter((n) => n && typeof n === "object").slice(0, 2000), passages, libraries, tracks, bad };
}
// The saved passages with those of the file that aren't there: the newest first; another of the same name gets a number. → { list, added }
export function addPassages(mine, more) {
  const list = [...mine]; let added = 0;
  for (const p of more) { if (list.some((q) => q.text === p.text)) continue; let name = p.name, k = 2; while (list.some((q) => q.name === name)) name = `${p.name} (${k++})`; list.push({ ...p, name }); added++; }
  return { list: list.sort((a, b) => b.at - a.at), added };
}
export const addLibrary = (mine, more, newId) => { const lib = structuredClone(mine), n = merge(lib, more, newId); return { lib, ...n }; };
