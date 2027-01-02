// The region being planned: its settings (data/static/<id>/region.json: area, time zone, models,
// currents, defaults) and where its files are served. The page keeps one region at a time; the routing
// workers are told which in their cfg.

//
// Two versions share this code (config.js). Local app: everything comes from server/app.py on this computer. Live page: the
// static files sit beside the page, and web/js/live/helper.js answers the /api requests and keeps decoded forecasts in the browser.
import { LIVE } from "./config.js?v=20270102055014";

export const BASE = LIVE ? new URL("../", import.meta.url).href.split("?")[0] : "/";
export const STORE = "sail-router-explorer-runs-1";               // (live page: the Cache storage the forecasts are kept in)
// In the iPhone app (ios/) the page is served from sre://app/, and what's kept is files on the phone at the same addresses.
// The published site tags every script with its build. A page left open over a release starts its workers from the new files: they must not mix with the old page.
export const BUILD = new URL(import.meta.url).searchParams.get("v");
export const APP = LIVE && import.meta.url.startsWith("sre:");
const phone = {
  match: async (q) => { const r = await fetch(q.url || q); return r.ok ? r : undefined; },
  put: async (u, r) => { const w = await fetch(u, { method: "PUT", body: await r.arrayBuffer() }); if (!w.ok) throw new Error("no room left on this phone"); },
  keys: async () => (await (await fetch(`${BASE}cache/`)).json()).map((p) => ({ url: `${BASE}cache/${p}` })),
  delete: async (q) => { await fetch(q.url || q, { method: "DELETE" }); },
};
export const openStore = async () => (APP ? phone : caches.open(STORE));
export const SHARED = "https://fp-sea.github.io/salish-currents/sscofs/", DIRECT_MESH = "mesh-direct";
export const staticUrl = (id, file) => `${BASE}static/${id}/${file}`;
export const cacheUrl = (id, file) => `${BASE}cache/${id}/${file}`;

// A run's file: from the local helper, or (live) from this browser's storage, else the shared Salish Sea currents.
export async function getFile(url) {
  if (!LIVE || !url.startsWith(`${BASE}cache/`)) return fetch(url);
  const kept = await openStore(), hit = await kept.match(url);
  if (hit) return hit;
  const s = url.split("/cache/salish-sea/sscofs/")[1];
  if (s?.startsWith(`${DIRECT_MESH}/`)) return fetch(staticUrl("salish-sea", `sscofs-${s}`));
  if (!s) return new Response(null, { status: 404 });
  let r;
  for (let k = 0; ; k++) { try { r = await fetch(SHARED + s); } catch (e) { if (k > 1 || globalThis.navigator?.onLine === false) throw e; } if (r && (r.ok || r.status === 404 || k > 1)) break; await new Promise((f) => setTimeout(f, 500 * (k + 1))); }      // (a hiccup isn't a lost hour: three tries)
  if (APP && r.ok) await kept.put(url, r.clone()).catch(() => {});          // (kept too: the app must work with no signal)
  return r;
}
// A request to the helper.
export const api = async (path, opts) => (LIVE ? (await import("./live/helper.js?v=20270102055014")).liveApi(path, opts) : fetch(path, opts));

// Chart tiles: through the local helper (which keeps them for offline use), or straight from their servers.
export function tileUrl(src, z, x, y) {
  if (!LIVE) return `/tiles/${src}/${z}/${x}/${y}.png`;
  return APP ? `${BASE}tiles/${src}/${z}/${x}/${y}.png?u=${encodeURIComponent(remoteTile(src, z, x, y))}` : remoteTile(src, z, x, y);      // (the app keeps the ones seen)
}
function remoteTile(src, z, x, y) {
  if (src === "osm") return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
  if (src === "esri-ocean") return `https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/${z}/${y}/${x}`;
  const R = Math.PI * 6378137, s = (2 * R) / 2 ** z, x0 = -R + x * s, y1 = R - y * s;
  if (src === "chs") return `https://egisp.dfo-mpo.gc.ca/arcgis/rest/services/chs/ENC_MaritimeChartService/MapServer/exts/MaritimeChartService/WMSServer?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&FORMAT=image/png&TRANSPARENT=TRUE&LAYERS=0,1,2,3,4,5,6,7&STYLES=&CRS=EPSG:3857&WIDTH=256&HEIGHT=256&BBOX=${[x0, y1 - s, x0 + s, y1].map((v) => v.toFixed(2)).join(",")}`;
  return `https://gis.charttools.noaa.gov/arcgis/rest/services/MCS/${src === "enc" ? "ENCOnline" : "NOAAChartDisplay"}/MapServer/exts/MaritimeChartService/WMSServer?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&FORMAT=image/png&TRANSPARENT=TRUE&LAYERS=0,1,2,3,4,5,6,7,10,11&STYLES=&CRS=EPSG:3857&WIDTH=256&HEIGHT=256&BBOX=${[x0, y1 - s, x0 + s, y1].map((v) => v.toFixed(2)).join(",")}`;
}

const getJson = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} for ${url}`); return r.json(); };

export const loadRegionSettings = (id) => getJson(staticUrl(id, "region.json"));

// All regions' settings, in the order offered, and the default's id.
export async function loadRegions() {
  const reg = await getJson(`${BASE}static/regions.json`);
  return { default: reg.default, regions: await Promise.all(reg.regions.map(loadRegionSettings)) };
}
