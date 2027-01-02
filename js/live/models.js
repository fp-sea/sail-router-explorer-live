// The forecast models as the live page reads them: the same runs, files and fields as server/models.py
// (tests/test_live.py checks that every address and pattern agrees with it).
import { APP, BASE } from "../region.js?v=20270102055014";
const pad = (n, w = 2) => String(n).padStart(w, "0");
const ymd = (c) => `${c.getUTCFullYear()}${pad(c.getUTCMonth() + 1)}${pad(c.getUTCDate())}`, hh = (c) => pad(c.getUTCHours());
const range = (a, b, s = 1) => { const L = []; for (let i = a; i < b; i += s) L.push(i); return L; };

export const WIND = ["u10", "v10", "gust"], WEATHER = ["mslp", "vis", "prate", "tcc", "t2m", "ltng"];
const REFS_WIND = ["u10", "v10", "wspd", "su", "sv", "sspd"], REFS_WX = ["p20", "p30", "p35", "pfog1", "pfog05", "pltng"];
const base = { kinds: ["main"], windFields: WIND, wxFields: WEATHER, role: "wind", res: "3 km", workers: 6 };

// NOAA's own cutter (NOMADS): the same file's fields for the region alone, about a fiftieth of the bytes. It doesn't answer web pages, only
// the local helper and the iPhone app. What each field is called there, and its numbers in GRIB: discipline, category, parameter, surface.
export const CUT = { u10: ["UGRD", "10_m_above_ground", "0,2,2,103"], v10: ["VGRD", "10_m_above_ground", "0,2,3,103"], gust: ["GUST", "surface", "0,2,22,1"], mslp: ["MSLMA", "mean_sea_level", "0,3,198,101"],
  vis: ["VIS", "surface", "0,19,0,1"], prate: ["PRATE", "surface", "0,1,7,1"], tcc: ["TCDC", "entire_atmosphere", "0,6,1,10"], t2m: ["TMP", "2_m_above_ground", "0,0,0,103"], ltng: ["LTNG", "entire_atmosphere", "0,17,192,10"] };
function hrrrCut(c, f, fields, B, sub = false) {
  const on = (k, i) => [...new Set(fields.map((q) => CUT[q][i]))].map((x) => `&${k}_${x}=on`).join("");
  return `https://nomads.ncep.noaa.gov/cgi-bin/filter_hrrr_${sub ? "sub" : "2d"}.pl?dir=%2Fhrrr.${ymd(c)}%2Fconus&file=hrrr.t${hh(c)}z.wrf${sub ? "subh" : "sfc"}f${pad(f)}.grib2${on("var", 0)}${on("lev", 1)}&subregion=&toplat=${(B.latMax + 0.3).toFixed(1)}&bottomlat=${(B.latMin - 0.3).toFixed(1)}&leftlon=${(B.lonMin - 0.4).toFixed(1)}&rightlon=${(B.lonMax + 0.4).toFixed(1)}`;
}

// The wind every 15 minutes, in files of their own, for the first 18 hours of every run: the hour's three quarters before it. Where it costs little: NOAA's
// cut of HRRR, and RRFS round Hawaiʻi. (RRFS for the whole country is 14 MB more an hour: not taken.)
export const QUARTER = ["u10", "v10", "gust"];

const HR = "https://noaa-hrrr-bdp-pds.s3.amazonaws.com";
const HRRR = { ...base, id: "hrrr", label: "HRRR 3 km (NOAA)", short: "HRRR", kind: "hires", idx: "ncep", cycles: range(0, 24), leads: (h) => range(0, h % 6 === 0 ? 49 : 19),
  url: (c, f) => `${HR}/hrrr.${ymd(c)}/conus/hrrr.t${hh(c)}z.wrfsfcf${pad(f)}.grib2`, latencyH: 1, mb: [3.4, 6.5], cut: hrrrCut, cutMb: [0.07, 0.15], quarter: { last: 18, mb: 0.5, cut: true }, tiled: true, runMb: { 18: [6.1, 5.7], 48: [16.7, 14] }, note: "Hourly cycles to 18 h; 00/06/12/18Z to 48 h. Best for 0–2 days.",
  fields: { u10: ":UGRD:10 m above ground:", v10: ":VGRD:10 m above ground:", gust: ":GUST:surface:", mslp: ":MSLMA:mean sea level:", vis: ":VIS:surface:",
    prate: ":PRATE:surface:\\d+ hour fcst:|:PRATE:surface:anl:", tcc: ":TCDC:entire atmosphere:", t2m: ":TMP:2 m above ground:", ltng: ":LTNG:entire atmosphere:" } };

const RR = "https://noaa-rrfs-ops-pds.s3.amazonaws.com", AT = "(?:\\d+ hour fcst|anl):";
const rrfsUrl = (grid, dom, sub = false) => (c, f) => `${RR}/rrfs.${ymd(c)}/${hh(c)}/rrfs.t${hh(c)}z.2dfld.${grid}${c.getUTCHours() % 3 === 0 && !sub ? "" : ".subh"}.f${pad(f, 3)}.${dom}.grib2`;
const TC = ":TCDC:entire atmosphere \\(considered as a single layer\\):";
const RRFS = { ...base, id: "rrfs", label: "RRFS 3 km (NOAA)", short: "RRFS", kind: "hires", idx: "ncep", cycles: range(0, 24),
  leads: (h) => (h % 6 === 0 ? range(0, 85) : range(h % 3 === 0 ? 0 : 1, 19)), url: rrfsUrl("3km", "conus"), latencyH: 2, mb: [4.5, 8], note: "A new run every hour, to 18 h; 00/06/12/18Z to 84 h. Extends the 3 km view to 3½ days.",
  fields: { u10: `:UGRD:10 m above ground:${AT}`, v10: `:VGRD:10 m above ground:${AT}`, gust: `:GUST:surface:${AT}`, mslp: `:MSLET:mean sea level:${AT}`, vis: `:VIS:surface:${AT}`,
    prate: ":PRATE:surface:\\d+ hour fcst:|:PRATE:surface:anl:", tcc: `${TC}\\d+ hour fcst:|${TC}anl:`, t2m: `:TMP:2 m above ground:${AT}`, ltng: ":LTNG:entire atmosphere:" } };

const GF = "https://noaa-gfs-bdp-pds.s3.amazonaws.com";
const GFS = { ...base, id: "gfs", label: "GFS 0.25° (NOAA)", short: "GFS", kind: "global", res: "25 km", idx: "ncep", cycles: [0, 6, 12, 18], leads: () => range(0, 241, 3),
  url: (c, f) => `${GF}/gfs.${ymd(c)}/${hh(c)}/atmos/gfs.t${hh(c)}z.pgrb2.0p25.f${pad(f, 3)}`, latencyH: 4.5, mb: [1.5, 3], note: "3-hourly to 240 h (10 days). ~25 km: misses local effects.",
  fields: { u10: ":UGRD:10 m above ground:", v10: ":VGRD:10 m above ground:", gust: ":GUST:surface:", mslp: ":PRMSL:mean sea level:", vis: ":VIS:surface:",
    prate: ":PRATE:surface:\\d+ hour fcst:|:PRATE:surface:anl:", tcc: ":TCDC:entire atmosphere:\\d+ hour fcst:", t2m: ":TMP:2 m above ground:" } };

const EC = "https://ecmwf-forecasts.s3.eu-central-1.amazonaws.com";
const ec = (c, f, ext) => `${EC}/${ymd(c)}/${hh(c)}z/ifs/0p25/oper/${ymd(c)}${hh(c)}0000-${f}h-oper-fc.${ext}`;
const ECMWF = { ...base, id: "ecmwf", label: "ECMWF IFS 0.25° (open data)", short: "ECMWF", kind: "global", res: "25 km", idx: "ecmwf", cycles: [0, 12],
  leads: () => [...range(0, 145, 3), ...range(150, 241, 6)], url: (c, f) => ec(c, f, "grib2"), idxUrl: (c, f) => ec(c, f, "index"), latencyH: 7.5, mb: [1.6, 2.2], workers: 2,
  note: "00/12Z, 3-hourly to 144 h then 6-hourly to 240 h. Usually the best global model at 3–10 days. Its gust is the strongest in the last 3–6 h, not at the hour.",
  fields: { u10: "10u", v10: "10v", gust: "10fg", mslp: "msl", t2m: "2t", tcc: "tcc" } };

const refsUrl = (dom) => (c, f, kind = "mean") => `${RR}/refs.${ymd(c)}/${hh(c)}/ensprod/refs.t${hh(c)}z.${kind}.f${pad(f)}.${dom}.grib2`;
const REFS = { ...base, id: "refs", label: "REFS 3 km ensemble (NOAA)", short: "REFS", kind: "hires", role: "ensemble", idx: "ncep", cycles: [0, 6, 12, 18], leads: () => range(1, 61),
  kinds: ["mean", "sprd", "prob"], windFields: REFS_WIND, wxFields: REFS_WX, url: refsUrl("conus"), latencyH: 4, mb: [10.2, 0.7],
  note: "Ensemble of RRFS runs, 00/06/12/18Z, hourly 1–60 h: mean and spread of the 10 m wind. Drives the Monte Carlo; not used as a deterministic wind.",
  fields: { u10: ["mean", ":UGRD:10 m above ground:[^:]*fcst:wt ens mean"], v10: ["mean", ":VGRD:10 m above ground:[^:]*fcst:wt ens mean"], wspd: ["mean", ":WIND:10 m above ground:[^:]*fcst:wt ens mean"],
    su: ["sprd", ":UGRD:10 m above ground:[^:]*fcst:ens spread"], sv: ["sprd", ":VGRD:10 m above ground:[^:]*fcst:ens spread"], sspd: ["sprd", ":WIND:10 m above ground:[^:]*fcst:ens spread"],
    p20: ["prob", ":WIND:10 m above ground:[^:]*:prob >10\\.3:"], p30: ["prob", ":WIND:10 m above ground:[^:]*:prob >15\\.4:"], p35: ["prob", ":WIND:10 m above ground:[^:]*:prob >18\\.01:"],
    pfog1: ["prob", ":VIS:surface:[^:]*:prob <1600:"], pfog05: ["prob", ":VIS:surface:[^:]*:prob <800:"], pltng: ["prob", ":LTNG:entire atmosphere:[^:]*:prob >0\\.08:"] } };

// REFS's chances alone: with every plan's weather (server/models.py CHANCES)
const CH = ["p20", "p35", "pfog1", "pltng"], chancesUrl = (dom) => (c, f) => refsUrl(dom)(c, f, "prob");
const CHANCES = { ...REFS, id: "chances", label: "REFS chances (NOAA)", short: "REFS chances", role: "chances", kinds: ["prob"], windFields: CH, wxFields: [], url: chancesUrl("conus"), mb: [1, 0],
  fields: Object.fromEntries(CH.map((f) => [f, REFS.fields[f]])), note: "Chances of 20 and 35 kt, fog and lightning nearby, from the ensemble." };

// REFS's five members, each a forecast of its own: extra simulated days for the Monte Carlo, only when asked for. They come with the REFS run.
const MEMBER = (k, dom = "conus") => ({ ...base, id: `refsm${k}`, label: `REFS member ${k} (NOAA)`, short: `REFS m${k}`, kind: "hires", role: "member", idx: "ncep", res: dom === "hi" ? "2.5 km" : "3 km", cycles: [0, 6, 12, 18], leads: () => range(0, 61),
  url: (c, f) => `${RR}/rrfsens.${ymd(c)}/${hh(c)}/m00${k}/rrfs.t${hh(c)}z.m00${k}.2dfldnomads.${dom === "hi" ? "2p5km" : "3km"}.f${pad(f, 3)}.${dom}.grib2`, latencyH: 4, mb: [dom === "hi" ? 0.2 : 4.9, 0], wxFields: [],
  fields: Object.fromEntries(WIND.map((f) => [f, RRFS.fields[f]])), note: "One of the ensemble's five forecasts, for the Monte Carlo only." });
const KS = [1, 2, 3, 4, 5];

const PAC = "https://pae-paha.pacioos.hawaii.edu/erddap/griddap", THREDDS = "https://pae-paha.pacioos.hawaii.edu/thredds";
// runs: the same model on PacIOOS's other server, run by run. ERDDAP's joined-up copy can be days behind it (on December 31, 2026 it ended with the run of the 27th)
const ROMS = { ...base, id: "roms", label: "ROMS 4 km currents (PacIOOS)", short: "ROMS", kind: "erddap", role: "current", res: "4 km", cycles: range(0, 24), leads: () => range(0, 169, 3), url: () => `${PAC}/roms_hiig`,
  runs: { list: `${THREDDS}/catalog/roms_hiig/runs/catalog.xml`, at: (how, t) => `${THREDDS}/${how}/roms_hiig/runs/ROMS_Hawaii_Regional_Ocean_Model_RUN_${t}` },
  fields: { u: "u", v: "v" }, windFields: ["u", "v"], wxFields: [], latencyH: 12, mb: [0.06, 0], depth: "0.25", lon360: false, step: 1, note: "Surface currents every 3 h: ocean eddies, wind-driven flow and tide together." };
const WW3 = { ...base, id: "ww3", label: "WaveWatch III 5 km swell (PacIOOS)", short: "WW3", kind: "erddap", role: "swell", res: "5 km", cycles: range(0, 24), leads: () => range(0, 169, 3), url: () => `${PAC}/ww3_hawaii`,
  fields: { hs: "Thgt", sh: "shgt", sp: "sper", sx: "sdir", sy: "sdir" }, windFields: ["hs", "sh", "sp", "sx", "sy"], wxFields: [], latencyH: 12, mb: [0.065, 0], depth: "0.0", lon360: true, step: 3, note: "Sea and swell every 3 h, with the islands' shadows." };

// Environment and Climate Change Canada, from its map server GeoMet (geomet.js), as server/models.py. In British Columbia the ensemble, the
// currents and the swell keep the ids "refs", "roms" and "ww3", which say what a model is for; the label and short name say what it is.
const CANADA = { ...base, kind: "geomet", workers: 3, cycles: [0, 6, 12, 18], url: () => "https://geo.weather.gc.ca/geomet" }, own = (L) => Object.fromEntries(L.map((f) => [f, f]));
const HRDPS = { ...CANADA, id: "hrdps", label: "HRDPS 2.5 km (Canada)", short: "HRDPS", res: "2.5 km", leads: () => range(0, 49), fields: own(["u10", "v10", "gust", "mslp", "vis", "prate", "tcc", "t2m"]), latencyH: 4.5, mb: [0.35, 0.58], note: "A new run every 6 h, to 48 h.",
  probe: "HRDPS.CONTINENTAL_WSPD", step: [0.0225, 0.035], margin: 0.1, layers: { WSPD: ["HRDPS.CONTINENTAL_WSPD", "*"], WD: ["HRDPS.CONTINENTAL_WD", "*"], gust: ["HRDPS-WEonG_2.5km_WindGust", "gust"], PN: ["HRDPS.CONTINENTAL_PN-SLP", "mslp"],
    vis: ["HRDPS-WEonG_2.5km_LiquidFogVisibility", "vis"], RT: ["HRDPS.CONTINENTAL_RT", "prate"], NT: ["HRDPS.CONTINENTAL_NT", "tcc"], TT: ["HRDPS.CONTINENTAL_TT", "t2m"] } };
const BC = {
  refs: { ...CANADA, id: "refs", label: "REPS 10 km ensemble (Canada)", short: "REPS", role: "ensemble", res: "10 km", leads: () => range(3, 73, 3), fields: own(["wspd", "su", "sv", "sspd"]), windFields: REFS_WIND, wxFields: [], latencyH: 6, mb: [0.03, 0],
    note: "Twenty forecasts' mean and spread of the wind speed, every 3 h to 72 h.", probe: "REPS.DIAG.3_WSPD.ERSSTD", step: [0.09, 0.135], margin: 0.2, layers: { mean: ["REPS.DIAG.3_WSPD.ERMEAN", "*"], std: ["REPS.DIAG.3_WSPD.ERSSTD", "*"] } },
  roms: { ...CANADA, id: "roms", label: "CIOPS currents, 500 m and 2 km (Canada)", short: "CIOPS", role: "current", res: "0.5–2 km", leads: () => range(1, 49), windFields: ["u", "v"], wxFields: [], latencyH: 6, mb: [0.85, 0],
    fields: { u: ["CIOPS-SalishSea_500m_SeaWaterVelocityX_0.5m", "CIOPS-West_2km_SeaWaterVelocityX_0.5m"], v: ["CIOPS-SalishSea_500m_SeaWaterVelocityY_0.5m", "CIOPS-West_2km_SeaWaterVelocityY_0.5m"] },
    note: "Hourly to 48 h: tide, wind-driven flow and eddies together. Kept every 1.1 km.", probe: "CIOPS-SalishSea_500m_SeaWaterVelocityX_0.5m", step: [0.01, 0.015], coarse: [0.02, 0.03], margin: 0.05, fineBox: { latMin: 47.02, latMax: 50.96, lonMin: -126.18, lonMax: -121.2 } },
  ww3: { ...CANADA, id: "ww3", label: "GDWPS 25 km swell (Canada)", short: "GDWPS", role: "swell", res: "25 km", cycles: [0, 12], leads: () => range(0, 241, 3), fields: own(["hs", "sh", "sp", "sx", "sy"]), windFields: ["hs", "sh", "sp", "sx", "sy"], wxFields: [], latencyH: 6, mb: [0.015, 0],
    note: "Sea and swell every 3 h to 10 days. Too coarse for the straits: cut down by how open each place is to the swell.", probe: "GDWPS_25km_HTSGW_PT3H", step: [0.25, 0.25], margin: 0.25,
    layers: { hs: ["GDWPS_25km_HTSGW_PT3H", "*"], sh: ["GDWPS_25km_SWHFSWEL_PT3H", "*"], sp: ["GDWPS_25km_PWPFSWEL_PT3H", "*"], dir: ["GDWPS_25km_MWDFSWEL_PT3H", "*"] } },
};

const ALL = Object.fromEntries([HRRR, RRFS, GFS, ECMWF, REFS, ROMS, WW3, CHANCES, HRDPS, ...KS.map((k) => MEMBER(k))].map((m) => [m.id, m]));
const HI = {
  rrfs: { ...RRFS, label: "RRFS 2.5 km (NOAA)", res: "2.5 km", url: rrfsUrl("2p5km", "hi"), mb: [0.25, 0.3], quarter: { last: 18, mb: 0.55, url: rrfsUrl("2p5km", "hi", true) }, note: "A new run every hour, to 18 h; 00/06/12/18Z to 84 h." },
  refs: { ...REFS, label: "REFS 2.5 km ensemble (NOAA)", res: "2.5 km", url: refsUrl("hi"), mb: [0.4, 0.05] },
  chances: { ...CHANCES, res: "2.5 km", url: chancesUrl("hi"), mb: [0.05, 0] },
  ...Object.fromEntries(KS.map((k) => [`refsm${k}`, MEMBER(k, "hi")])),
};
export const model = (id, domain = "conus") => ({ hi: HI, bc: BC }[domain] || {})[id] || ALL[id];
export const idxUrl = (m, c, f, kind) => (m.idxUrl ? m.idxUrl(c, f) : `${m.url(c, f, kind)}.idx`);

// The same files on other servers, tried in turn when the first is overloaded or down. Google's and NOAA's own copies of NOAA's models can't be read
// by a web page (they don't allow it), so there only ECMWF has one; the app fetches them itself (Files.swift), and the Mac's server does (grib.py MIRRORS).
const GOOGLE = "https://storage.googleapis.com", NOMADS = "https://nomads.ncep.noaa.gov/pub/data/nccf/com";
const MIRRORS = [[HR, [`${GOOGLE}/high-resolution-rapid-refresh`, `${NOMADS}/hrrr/prod`]], [GF, [`${GOOGLE}/global-forecast-system`, `${NOMADS}/gfs/prod`]],
  [`${RR}/rrfs.`, [`${NOMADS}/rrfs/prod/rrfs.`]], [`${RR}/refs.`, [`${NOMADS}/refs/prod/refs.`]], [EC, [`${GOOGLE}/ecmwf-open-data`], true]];
export function mirrors(url, app = APP) {
  const M = MIRRORS.find(([a]) => url.startsWith(a)); if (!M || !(M[2] || app)) return [url];
  return [url, ...M[1].map((b) => b + url.slice(M[0].length)).map((u) => (M[2] ? u : passed(u)))];
}
export const passed = (u) => `${BASE}get/?u=${encodeURIComponent(u)}`;
export function copies(m, c, f, kind, app = APP) { const U = mirrors(m.url(c, f, kind), app), I = mirrors(idxUrl(m, c, f, kind), app); return U.map((url, k) => ({ url, idx: I[k] })); }
export const fieldKind = (m, f) => (Array.isArray(m.fields[f]) ? m.fields[f] : ["main", m.fields[f]]);
export const orderFields = (m) => [...m.windFields, ...m.wxFields];
