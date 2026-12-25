// Downloads real seafloor elevation for Monterey Canyon from NOAA NCEI and packs it for the game.
//
// Source: NOAA National Centers for Environmental Information, "DEM_all" mosaic
//   https://gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_all/ImageServer
// U.S. Government work, public domain.
//
// Usage:  node tools/fetch_bathy.mjs            (fetches every grid listed in GRIDS)
//         node tools/fetch_bathy.mjs canyon     (fetches one)
//
// Output per grid:  data/<name>.packed.bin   one 16-bit number per sounding, row 0 = north edge,
//                                            value = round((elevation_m + 5000) * 10), packed for the
//                                            web server's compression by packGrid (src/bathy.js)
//                   data/<name>.json         { lonW, latN, dLon, dLat, nx, ny, ... }

import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { packGrid } from '../src/bathy.js';

const SERVICE = 'https://gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_all/ImageServer/exportImage';
const OUT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');

export const ELEV_OFFSET = 5000;
export const ELEV_SCALE = 10;

// arcsec = grid spacing in arc-seconds. 3" is about 92 m north-south; 1/3" is about 10 m.
export const GRIDS = {
  canyon: { lonW: -122.60, lonE: -121.75, latS: 36.45, latN: 37.00, arcsec: 3 },
  wall: { lon: -121.9275, lat: 36.7925, halfKm: 1.8, arcsec: 1 / 3 },
  clamfield: { lon: -122.0333, lat: 36.7333, halfKm: 1.8, arcsec: 1 / 3 },
  container: { lon: -122.2746, lat: 36.6838, halfKm: 1.8, arcsec: 1 / 3 },
  whalefall: { lon: -122.4333, lat: 36.6133, halfKm: 1.8, arcsec: 1 / 3 },
};

function resolveBox(g) {
  if (g.lonW !== undefined) return g;
  const dLat = g.halfKm / 110.574;
  const dLon = g.halfKm / (111.320 * Math.cos((g.lat * Math.PI) / 180));
  return { ...g, lonW: g.lon - dLon, lonE: g.lon + dLon, latS: g.lat - dLat, latN: g.lat + dLat };
}

// Minimal reader for the uncompressed, tiled, 32-bit float GeoTIFF that the service returns.
export function readFloatTiff(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const le = buf[0] === 0x49;
  if (!le && buf[0] !== 0x4d) throw new Error('not a TIFF');
  const u16 = (o) => dv.getUint16(o, le);
  const u32 = (o) => dv.getUint32(o, le);
  const ifd = u32(4);
  const n = u16(ifd);
  const tags = new Map();
  const size = { 1: 1, 2: 1, 3: 2, 4: 4, 11: 4, 12: 8 };
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12;
    const tag = u16(e), type = u16(e + 2), count = u32(e + 4);
    const bytes = (size[type] || 1) * count;
    const at = bytes <= 4 ? e + 8 : u32(e + 8);
    const vals = [];
    for (let k = 0; k < count && k < 4096; k++) {
      if (type === 3) vals.push(u16(at + k * 2));
      else if (type === 4) vals.push(u32(at + k * 4));
      else if (type === 12) vals.push(dv.getFloat64(at + k * 8, le));
      else vals.push(buf[at + k]);
    }
    tags.set(tag, vals);
  }
  const get = (t, d) => (tags.has(t) ? tags.get(t) : d);
  const W = get(256)[0], H = get(257)[0];
  if (get(258)[0] !== 32 || get(339, [1])[0] !== 3) throw new Error('expected 32-bit float samples');
  if (get(259, [1])[0] !== 1) throw new Error('expected an uncompressed TIFF');
  const out = new Float32Array(W * H);
  if (tags.has(324)) {
    const tw = get(322)[0], th = get(323)[0], offs = get(324);
    const across = Math.ceil(W / tw);
    for (let t = 0; t < offs.length; t++) {
      const tx = (t % across) * tw, ty = Math.floor(t / across) * th;
      for (let y = 0; y < th && ty + y < H; y++) {
        for (let x = 0; x < tw && tx + x < W; x++) {
          out[(ty + y) * W + tx + x] = dv.getFloat32(offs[t] + (y * tw + x) * 4, le);
        }
      }
    }
  } else {
    const offs = get(273), rps = get(278, [H])[0];
    for (let s = 0; s < offs.length; s++) {
      for (let y = 0; y < rps && s * rps + y < H; y++) {
        for (let x = 0; x < W; x++) out[(s * rps + y) * W + x] = dv.getFloat32(offs[s] + (y * W + x) * 4, le);
      }
    }
  }
  return { W, H, data: out, scale: get(33550), tie: get(33922) };
}

async function fetchGrid(name) {
  const g = resolveBox(GRIDS[name]);
  const step = g.arcsec / 3600;
  const nx = Math.round((g.lonE - g.lonW) / step);
  const ny = Math.round((g.latN - g.latS) / step);
  const lonE = g.lonW + nx * step, latS = g.latN - ny * step;
  const q = new URLSearchParams({
    bbox: `${g.lonW},${latS},${lonE},${g.latN}`, bboxSR: '4326', imageSR: '4326',
    size: `${nx},${ny}`, format: 'tiff', pixelType: 'F32', noData: '-99999',
    interpolation: 'RSP_BilinearInterpolation', f: 'image',
  });
  process.stdout.write(`${name}: ${nx} x ${ny} at ${g.arcsec.toFixed(3)}" ... `);
  const res = await fetch(`${SERVICE}?${q}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const tiff = readFloatTiff(new Uint8Array(await res.arrayBuffer()));
  if (tiff.W !== nx || tiff.H !== ny) throw new Error(`size mismatch ${tiff.W}x${tiff.H}`);
  const packed = new Uint16Array(nx * ny);
  let min = Infinity, max = -Infinity, holes = 0;
  for (let i = 0; i < packed.length; i++) {
    let v = tiff.data[i];
    if (!(v > -20000)) { holes++; v = 0; }
    if (v < min) min = v;
    if (v > max) max = v;
    packed[i] = Math.max(0, Math.min(65535, Math.round((v + ELEV_OFFSET) * ELEV_SCALE)));
  }
  const meta = {
    name, lonW: g.lonW, latN: g.latN, dLon: step, dLat: step, nx, ny,
    elevOffset: ELEV_OFFSET, elevScale: ELEV_SCALE,
    minElev: +min.toFixed(1), maxElev: +max.toFixed(1), holes,
    source: 'NOAA NCEI DEM_all mosaic (public domain)', fetched: new Date().toISOString().slice(0, 10),
  };
  await writeFile(path.join(OUT_DIR, `${name}.packed.bin`), packGrid(packed, nx, ny));
  await writeFile(path.join(OUT_DIR, `${name}.json`), JSON.stringify(meta, null, 2) + '\n');
  console.log(`ok  elev ${meta.minElev} .. ${meta.maxElev} m, holes ${holes}`);
  return meta;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const want = process.argv.slice(2);
  for (const name of want.length ? want : Object.keys(GRIDS)) {
    await fetchGrid(name);
  }
}
