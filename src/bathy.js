// Real seafloor elevation grids (NOAA NCEI) and the height function the whole game uses.
// World frame for a dive: x = metres east, z = metres south, y = metres up, sea surface at y = 0.

import { gnoise, ridged, smoothstep, clamp } from './noise.js';
import { fetchBytes, QUIET } from './net.js';

export class Grid {
  constructor(meta, data) {
    Object.assign(this, meta);
    this.data = data;                         // Uint16Array, row 0 = north
    this.lonE = this.lonW + this.nx * this.dLon;
    this.latS = this.latN - this.ny * this.dLat;
    this._slope = null;
  }

  elev(ix, iy) {
    ix = ix < 0 ? 0 : ix >= this.nx ? this.nx - 1 : ix;
    iy = iy < 0 ? 0 : iy >= this.ny ? this.ny - 1 : iy;
    return this.data[iy * this.nx + ix] / this.elevScale - this.elevOffset;
  }

  contains(lon, lat, marginCells = 2) {
    const u = (lon - this.lonW) / this.dLon, v = (this.latN - lat) / this.dLat;
    return u >= marginCells && v >= marginCells && u <= this.nx - 1 - marginCells && v <= this.ny - 1 - marginCells;
  }

  // Distance in cells from the nearest edge (for blending between grids).
  edgeCells(lon, lat) {
    const u = (lon - this.lonW) / this.dLon, v = (this.latN - lat) / this.dLat;
    return Math.min(u, v, this.nx - 1 - u, this.ny - 1 - v);
  }

  // Catmull-Rom bicubic interpolation of elevation (metres, negative below sea level).
  sample(lon, lat) {
    const u = (lon - this.lonW) / this.dLon - 0.5, v = (this.latN - lat) / this.dLat - 0.5;
    const ix = Math.floor(u), iy = Math.floor(v);
    const fx = u - ix, fy = v - iy;
    const wx = cubicWeights(fx, _wx), wy = cubicWeights(fy, _wy);
    let sum = 0;
    for (let j = 0; j < 4; j++) {
      let row = 0;
      for (let i = 0; i < 4; i++) row += wx[i] * this.elev(ix - 1 + i, iy - 1 + j);
      sum += wy[j] * row;
    }
    return sum;
  }

  sampleLinear(lon, lat) {
    const u = (lon - this.lonW) / this.dLon - 0.5, v = (this.latN - lat) / this.dLat - 0.5;
    const ix = Math.floor(u), iy = Math.floor(v);
    const fx = u - ix, fy = v - iy;
    const a = this.elev(ix, iy), b = this.elev(ix + 1, iy), c = this.elev(ix, iy + 1), d = this.elev(ix + 1, iy + 1);
    return a + (b - a) * fx + (c + (d - c) * fx - (a + (b - a) * fx)) * fy;
  }

  // Slope (rise over run) per cell, built once.
  buildSlope() {
    const { nx, ny } = this;
    const mLat = metresPerDegLat(this.latN), mLon = metresPerDegLon((this.latN + this.latS) / 2);
    const sx = this.dLon * mLon * 2, sy = this.dLat * mLat * 2;
    const out = new Float32Array(nx * ny);
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const gx = (this.elev(x + 1, y) - this.elev(x - 1, y)) / sx;
        const gy = (this.elev(x, y + 1) - this.elev(x, y - 1)) / sy;
        out[y * nx + x] = Math.hypot(gx, gy);
      }
    }
    this._slope = out;
    return out;
  }

  slope(lon, lat) {
    if (!this._slope) this.buildSlope();
    const u = clamp((lon - this.lonW) / this.dLon - 0.5, 0, this.nx - 1.001);
    const v = clamp((this.latN - lat) / this.dLat - 0.5, 0, this.ny - 1.001);
    const ix = Math.floor(u), iy = Math.floor(v), fx = u - ix, fy = v - iy;
    const s = this._slope, nx = this.nx;
    const a = s[iy * nx + ix], b = s[iy * nx + ix + 1], c = s[(iy + 1) * nx + ix], d = s[(iy + 1) * nx + ix + 1];
    return a + (b - a) * fx + (c + (d - c) * fx - (a + (b - a) * fx)) * fy;
  }
}

const _wx = [0, 0, 0, 0], _wy = [0, 0, 0, 0];
function cubicWeights(t, w) {
  const t2 = t * t, t3 = t2 * t;
  w[0] = -0.5 * t3 + t2 - 0.5 * t;
  w[1] = 1.5 * t3 - 2.5 * t2 + 1;
  w[2] = -1.5 * t3 + 2 * t2 + 0.5 * t;
  w[3] = 0.5 * t3 - 0.5 * t2;
  return w;
}

export function metresPerDegLat(lat) {
  const p = (lat * Math.PI) / 180;
  return 111132.92 - 559.82 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p);
}
export function metresPerDegLon(lat) {
  const p = (lat * Math.PI) / 180;
  return 111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p);
}

// The seabed for one dive: real data plus fine procedural relief the survey cannot resolve.
export class Seabed {
  // regional: coarse grid of the whole canyon. local: fine grid around the dive site (optional).
  // A dive that is under way before the canyon's grid has arrived is given the local one alone, and the regional
  // one is set on it (seabed.regional) when it comes: one of the two must be there.
  constructor(regional, local, originLon, originLat, seed = 1) {
    this.regional = regional;
    this.local = local || null;
    this.lon0 = originLon;
    this.lat0 = originLat;
    this.mLat = metresPerDegLat(originLat);
    this.mLon = metresPerDegLon(originLat);
    this.seed = seed;
    this._out = { h: 0, rock: 0, slope: 0 };
  }

  toLon(x) { return this.lon0 + x / this.mLon; }
  toLat(z) { return this.lat0 - z / this.mLat; }
  toX(lon) { return (lon - this.lon0) * this.mLon; }
  toZ(lat) { return -(lat - this.lat0) * this.mLat; }

  // Surveyed elevation only (no added detail).
  surveyed(x, z) {
    const lon = this.toLon(x), lat = this.toLat(z);
    const L = this.local, R = this.regional;
    if (L) {
      // (the canyon's survey not here yet: the site's own stands for all of it. Its nearest edge is 1.7 km from the
      // site, and the canyon's is first read 1.6 km out.)
      if (!R) return L.sample(lon, lat);
      const e = L.edgeCells(lon, lat);
      if (e >= 12) return L.sample(lon, lat);
      if (e > 2) {
        const t = smoothstep(2, 12, e);
        return L.sample(lon, lat) * t + R.sample(lon, lat) * (1 - t);
      }
    }
    return R.sample(lon, lat);
  }

  surveyedSlope(x, z) {
    const lon = this.toLon(x), lat = this.toLat(z);
    const L = this.local;
    if (L && (!this.regional || L.edgeCells(lon, lat) > 2)) return L.slope(lon, lat);
    return this.regional.slope(lon, lat);
  }

  // Full height. Fills this._out with { h, rock, slope } and returns it.
  // rock: 0 = soft sediment, 1 = bare rock outcrop.
  sample(x, z) {
    const base = this.surveyed(x, z);
    const slope = this.surveyedSlope(x, z);
    const sd = this.seed;
    const patch = gnoise(x / 61, z / 61, sd + 5) * 0.5 + gnoise(x / 17, z / 17, sd + 6) * 0.25;
    const rock = smoothstep(0.30, 0.78, slope + patch * 0.42);
    let h = base;
    h += gnoise(x / 47, z / 47, sd + 1) * (0.35 + 0.9 * rock);
    h += gnoise(x / 13.1, z / 13.1, sd + 2) * (0.16 + 0.75 * rock);
    if (rock > 0.01) {
      // ledges and gullies on steep rock
      h += (ridged(x / 9.3, z / 9.3, 3, sd + 3) - 0.45) * 2.6 * rock;
      h += gnoise(x / 2.3, z / 2.3, sd + 7) * 0.30 * rock;
      if (rock > 0.5) {
        // bedded rock weathers into steps: short cliffs with ledges between them
        const step = 3.4, w = smoothstep(0.5, 0.9, rock);
        const bent = h + gnoise(x / 23, z / 23, sd + 9) * 1.8;
        const f = bent / step, fl = Math.floor(f);
        h += ((fl + smoothstep(0.62, 0.95, f - fl)) * step - bent) * w * 0.85;
      }
    }
    h += gnoise(x / 4.1, z / 4.1, sd + 4) * (0.07 + 0.22 * rock);
    h += gnoise(x / 1.27, z / 1.27, sd + 8) * (0.022 + 0.08 * rock);
    const o = this._out;
    o.h = h; o.rock = rock; o.slope = slope;
    return o;
  }

  height(x, z) { return this.sample(x, z).h; }

  // Unit normal of the seabed surface at (x, z).
  normal(x, z, out = [0, 1, 0], eps = 0.35) {
    const hx = this.height(x + eps, z) - this.height(x - eps, z);
    const hz = this.height(x, z + eps) - this.height(x, z - eps);
    const nx = -hx, ny = 2 * eps, nz = -hz;
    const l = Math.hypot(nx, ny, nz);
    out[0] = nx / l; out[1] = ny / l; out[2] = nz / l;
    return out;
  }
}

// A survey as it is sent to the browser (data/<name>.packed.bin). Soundings next to each other are nearly alike,
// so what is kept for each is how far it is from what its neighbours to the west and north say it should be
// (west + north - north-west), folded so that a small step either way is a small number, with every low byte first
// and every high byte after. The file is as long as the plain numbers were and nothing is lost, but a web server's
// compression, which could do little with the plain numbers, takes this to under half: the canyon's 1,117 KB down
// the wire becomes about 500, a dive site's 150 to 240 about 60 to 90.
export function packGrid(data, nx, ny) {
  const n = nx * ny, out = new Uint8Array(n * 2);
  if (data.length !== n) throw new Error(`a grid of ${nx} x ${ny} has ${n} soundings, not ${data.length}`);
  for (let y = 0, i = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++, i++) {
      const w = x ? data[i - 1] : 0, nn = y ? data[i - nx] : 0, nw = x && y ? data[i - nx - 1] : 0;
      const d = (data[i] - (w + nn - nw)) << 16 >> 16;          // kept as 16 bits with a sign: it wraps, and unwraps the same way
      const z = ((d << 1) ^ (d >> 15)) & 0xffff;
      out[i] = z & 255; out[n + i] = z >> 8;
    }
  }
  return out;
}

export function unpackGrid(bytes, nx, ny) {
  const n = nx * ny, data = new Uint16Array(n);
  if (bytes.length !== n * 2) throw new Error(`a grid of ${nx} x ${ny} is ${n * 2} bytes, not ${bytes.length}`);
  for (let y = 0, i = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++, i++) {
      const z = bytes[i] | (bytes[n + i] << 8);
      const w = x ? data[i - 1] : 0, nn = y ? data[i - nx] : 0, nw = x && y ? data[i - nx - 1] : 0;
      data[i] = w + nn - nw + ((z >>> 1) ^ -(z & 1));          // (the array keeps the low 16 bits)
    }
  }
  return data;
}

// (The file has a name of its own, not the plain numbers' old <name>.bin: a page that was opened before the packed
// files were published asks for the old name, and must never be handed one to read as the other.)
export async function loadGrid(baseUrl, name, quiet = QUIET, fetchFn = fetch) {
  const [meta, bytes] = await Promise.all([
    fetchBytes(`${baseUrl}/${name}.json`, quiet, fetchFn).then((b) => JSON.parse(new TextDecoder().decode(b))),
    fetchBytes(`${baseUrl}/${name}.packed.bin`, quiet, fetchFn),
  ]);
  return new Grid(meta, unpackGrid(bytes, meta.nx, meta.ny));
}
