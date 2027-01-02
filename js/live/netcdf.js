// A classic NetCDF file (what PacIOOS's servers send) → {name: {dims: [sizes], data: Float64Array, units}}. No record dimension.
export function parseNetcdf(buf) {
  const d = new DataView(buf), td = new TextDecoder(); let p = 4;
  if (d.getUint32(0) >>> 8 !== 0x434446) throw new Error("not a NetCDF file");
  const big = d.getUint8(3) === 2, u32 = () => { const v = d.getUint32(p); p += 4; return v; };
  const name = () => { const n = u32(), s = td.decode(new Uint8Array(buf, p, n)); p += (n + 3) & ~3; return s; };
  const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 4, 6: 8 }, GET = { 1: "getInt8", 2: "getUint8", 3: "getInt16", 4: "getInt32", 5: "getFloat32", 6: "getFloat64" };
  const attrs = () => { let units = ""; u32(); for (let n = u32(); n > 0; n--) { const a = name(), t = u32(), k = u32(); if (a === "units" && t === 2) units = td.decode(new Uint8Array(buf, p, k)); p += (SIZE[t] * k + 3) & ~3; } return units; };
  u32();                                                             // (records: none in these files)
  const dims = []; u32(); for (let n = u32(); n > 0; n--) { name(); dims.push(u32()); }
  attrs();
  const out = {}; u32();
  for (let n = u32(); n > 0; n--) {
    const nm = name(), ds = []; for (let k = u32(); k > 0; k--) ds.push(dims[u32()]);
    const units = attrs();
    const t = u32(); u32(); const at = big ? Number(d.getBigUint64((p += 8) - 8)) : u32();
    const len = ds.reduce((a, b) => a * b, 1), data = new Float64Array(len);
    for (let k = 0; k < len; k++) data[k] = d[GET[t]](at + k * SIZE[t]);
    out[nm] = { dims: ds, data, units };
  }
  return out;
}
