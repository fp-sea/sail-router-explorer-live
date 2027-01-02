// From Wind Volume Explorer web/shell/geo.js (scene km: x east, y north, origin at the region center).
// Region projection and channel frames.
//
// Scene convention (same as radar-explorer, so its chart layer drops in): x east,
// y north, z up, all in km, origin at the region bbox center. The projection is flat
// (equirectangular) at the region's projectionRefLat. That is plenty over a ~300 km
// domain, and it's the same arithmetic the Python pipeline uses.
//
// ChannelFrame mirrors pipeline/regions.py ChannelFrame. web/tests/geo.test.mjs checks
// the two agree against a fixture the pipeline writes, so change both together.

export const KM_PER_DEG_LAT = 110.574;
export const kmPerDegLon = (lat) => 111.320 * Math.cos(lat * Math.PI / 180);

// The true lengths of a degree at a latitude (km, WGS84). The scene's own kilometers above are exact only near the reference latitude:
// up to 2½% off east–west at the Salish Sea region's edges, ½% north–south. Places and grids stay in scene km; speeds, times and distances use these.
export const kmLat = (lat) => { const p = lat * Math.PI / 180; return 111.13292 - 0.559822 * Math.cos(2 * p) + 0.001175 * Math.cos(4 * p); };
export const kmLon = (lat) => { const p = lat * Math.PI / 180; return 111.41284 * Math.cos(p) - 0.0935 * Math.cos(3 * p); };
// How far apart two scene points truly are (km); scale: env.scale, or none for a made-up sea where the scene is exact
export const ONE = [1, 1];
export const trueKm = (scale, x0, y0, x1, y1) => { const [sx, sy] = scale ? scale((y0 + y1) / 2) : ONE; return Math.hypot((x1 - x0) / sx, (y1 - y0) / sy); };

export class Projection {
  constructor(region) {
    const b = region.bbox;
    this.lat0 = (b.latMin + b.latMax) / 2;
    this.lon0 = (b.lonMin + b.lonMax) / 2;
    this.kx = kmPerDegLon(region.projectionRefLat);
    const sw = this.toXY(b.latMin, b.lonMin), ne = this.toXY(b.latMax, b.lonMax);
    this.box = { x0: sw.x, y0: sw.y, x1: ne.x, y1: ne.y };      // the scene, in km
  }
  toXY(lat, lon) { return { x: (lon - this.lon0) * this.kx, y: (lat - this.lat0) * KM_PER_DEG_LAT }; }
  toLatLon(x, y) { return { lat: this.lat0 + y / KM_PER_DEG_LAT, lon: this.lon0 + x / this.kx }; }
  // Scene km per true km at scene height y: [east, north]
  scale(y) { const lat = this.lat0 + y / KM_PER_DEG_LAT; return [this.kx / kmLon(lat), KM_PER_DEG_LAT / kmLat(lat)]; }
  contains(x, y) { const b = this.box; return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1; }
}

export const bearingDeg = (dx, dy) => ((Math.atan2(dx, dy) * 180 / Math.PI) + 360) % 360;
