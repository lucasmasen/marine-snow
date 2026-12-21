// Seabed surface textures, generated at load. No image files: mud and rock are built from noise.
import * as THREE from '../vendor/three.module.js';
import { hash2, vnoiseTile, smoothstep } from './noise.js';

function tfbm(u, v, period, octaves, seed, gain = 0.5) {
  let amp = 1, sum = 0, norm = 0, p = period;
  for (let o = 0; o < octaves; o++) {
    sum += amp * vnoiseTile(u * p, v * p, p, seed + o * 13);
    norm += amp; amp *= gain; p *= 2;
  }
  return sum / norm;
}

// Distance to the nearest of a tiling scatter of points, in cell units.
function worley(u, v, period, seed) {
  const x = u * period, y = v * period;
  const ix = Math.floor(x), iy = Math.floor(y);
  let best = 9;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ix + i, cy = iy + j;
    const wx = ((cx % period) + period) % period, wy = ((cy % period) + period) % period;
    const dx = cx + hash2(wx, wy, seed) - x, dy = cy + hash2(wx, wy, seed + 101) - y;
    const d = dx * dx + dy * dy;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

function finish(data, size) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

function normalMap(H, size, strength, alpha = null) {
  const out = new Uint8Array(size * size * 4), m = size - 1;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const hx = H[j * size + ((i + 1) & m)] - H[j * size + ((i - 1) & m)];
    const hy = H[((j + 1) & m) * size + i] - H[((j - 1) & m) * size + i];
    let nx = -hx * strength, ny = -hy * strength, nz = 1;
    const l = 1 / Math.hypot(nx, ny, nz);
    nx *= l; ny *= l; nz *= l;
    const o = (j * size + i) * 4;
    out[o] = 127.5 + nx * 127.5; out[o + 1] = 127.5 + ny * 127.5; out[o + 2] = 127.5 + nz * 127.5; out[o + 3] = alpha ? alpha[j * size + i] : 255;
  }
  return finish(out, size);
}

const byte = (x) => (x <= 0 ? 0 : x >= 1 ? 255 : Math.round(x * 255));

// What lives in the mud marks it here and there, and no two marks alike: an open burrow with a low lip, a
// cone of thrown-up mud with its vent at the top, a ring of pinholes round one buried animal. Most of the
// mud carries nothing. At most one mark to a cell of a tiling grid. Returns [height, how dark the hole is,
// how much freshly dug mud lies there: it is paler than the surface].
const _mark = [0, 0, 0];
function burrows(u, v, period, seed) {
  const x = u * period, y = v * period, ix = Math.floor(x), iy = Math.floor(y);
  let h = 0, hole = 0, fresh = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ix + i, cy = iy + j;
    const wx = ((cx % period) + period) % period, wy = ((cy % period) + period) % period;
    const kind = hash2(wx, wy, seed + 7);
    if (kind > 0.34) continue;
    const dx = x - (cx + 0.2 + 0.6 * hash2(wx, wy, seed)), dy = y - (cy + 0.2 + 0.6 * hash2(wx, wy, seed + 101));
    const big = 0.6 + 0.9 * hash2(wx, wy, seed + 13), d = Math.hypot(dx, dy);
    if (kind < 0.20) {
      const r = 0.105 * big, pit = smoothstep(r, r * 0.35, d);
      h += smoothstep(r * 2.6, r * 1.1, d) * (1 - pit) * 0.10 - pit * 0.55;
      if (pit > hole) hole = pit;
    } else if (kind < 0.27) {
      const r = 0.40 * big, vent = smoothstep(r * 0.15, r * 0.05, d), cone = Math.pow(smoothstep(r, 0, d), 1.6);
      h += cone * 0.9 - vent * 0.5;
      if (vent * 0.85 > hole) hole = vent * 0.85;
      if (cone > fresh) fresh = cone;
    } else {
      const n = 3 + Math.floor(hash2(wx, wy, seed + 29) * 4), a0 = hash2(wx, wy, seed + 31) * 6.283;
      for (let q = 0; q < n; q++) {
        const a = a0 + (q + 0.5 * hash2(wx + q, wy, seed + 37)) * 6.283 / n, rr = 0.15 * big * (0.7 + 0.5 * hash2(wx, wy + q, seed + 41));
        const pin = smoothstep(0.045, 0.016, Math.hypot(dx - Math.cos(a) * rr, dy - Math.sin(a) * rr));
        h -= pin * 0.35;
        if (pin * 0.9 > hole) hole = pin * 0.9;
      }
    }
  }
  _mark[0] = h; _mark[1] = hole; _mark[2] = fresh;
  return _mark;
}

// Soft deep-sea mud: lumpy, marked by what burrows in it, crossed by the trails of things that crawl.
function sediment(size) {
  const H = new Float32Array(size * size), A = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size, v = j / size, k = j * size + i;
    const lumps = tfbm(u, v, 5, 4, 23);
    const grain = tfbm(u, v, 64, 3, 11);
    const mark = burrows(u, v, 13, 31), dig = mark[0], hole = mark[1], fresh = mark[2];
    const mound = Math.pow(smoothstep(0.62, 0.0, worley(u, v, 4, 57)), 2);
    const trail = smoothstep(0.016, 0.0, Math.abs(tfbm(u, v, 3, 3, 71) - 0.5));
    const trail2 = smoothstep(0.010, 0.0, Math.abs(tfbm(u, v, 4, 2, 87) - 0.47));
    H[k] = lumps * 1.0 + grain * 0.16 + mound * 0.42 + dig - trail * 0.10 - trail2 * 0.06;
    const tone = 0.74 + 0.52 * tfbm(u, v, 4, 4, 91);
    const fleck = hash2(i, j, 5) > 0.988 ? 1.55 : hash2(i, j, 6) > 0.975 ? 0.72 : 1;
    const shade = tone * fleck * (1 - 0.62 * hole) * (1 + 0.16 * fresh) * (1 + 0.10 * trail) * (0.94 + 0.12 * grain);
    const o = k * 4;
    A[o] = byte(0.335 * shade); A[o + 1] = byte(0.312 * shade); A[o + 2] = byte(0.245 * shade); A[o + 3] = 255;
  }
  return { albedo: finish(A, size), normal: normalMap(H, size, 9.5) };
}

// The same mud with nothing living in it: only its lumps and mounds, and its light and dark. The shader
// lays the mud on a second time at several metres to a tile, to vary it over a distance, and from the
// full texture every burrow came out there as a crater a hand's width across, ringed and evenly spaced.
// rgb: the slopes, a: the tone, over 1.5.
function sedimentWide(size) {
  const H = new Float32Array(size * size), T = new Uint8Array(size * size);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size, v = j / size, k = j * size + i;
    H[k] = tfbm(u, v, 5, 4, 23) + 0.42 * Math.pow(smoothstep(0.62, 0.0, worley(u, v, 4, 57)), 2);
    T[k] = byte((0.74 + 0.52 * tfbm(u, v, 4, 4, 91)) / 1.5);
  }
  return normalMap(H, size, 9.5 * size / 512, T);
}

// Bedded mudstone and sandstone, as in the canyon's walls: layers of uneven thickness, each one
// broken into blocks by joints, the harder beds standing proud of the softer ones.
function rock(size) {
  const H = new Float32Array(size * size), A = new Uint8Array(size * size * 4);
  const BEDS = 9;
  const edges = [0], widths = [];
  let total = 0;
  for (let b = 0; b < BEDS; b++) { widths.push(0.4 + hash2(b, 1, 201) * 1.2); total += widths[b]; }
  for (let b = 0, c = 0; b < BEDS; b++) { c += widths[b] / total; edges.push(c); }
  const mod = (n, m) => ((n % m) + m) % m;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size, v = j / size, k = j * size + i;
    const warp = tfbm(u, v, 3, 4, 5) - 0.5, warp2 = tfbm(u, v, 5, 3, 15) - 0.5;
    const broad = tfbm(u, v, 4, 5, 7);
    const fine = tfbm(u, v, 48, 3, 19);
    // which bed
    let y = v + warp * 0.075;
    y -= Math.floor(y);
    let b = 0;
    while (b < BEDS - 1 && y >= edges[b + 1]) b++;
    const thick = edges[b + 1] - edges[b];
    const dBed = Math.min(y - edges[b], edges[b + 1] - y);          // to the nearest bedding plane
    const hard = hash2(b, 7, 211);
    // joints: near-vertical breaks, spaced differently in every bed
    const cols = 3 + Math.floor(hash2(b, 9, 223) * 4.99);
    const x = u * cols + hash2(b, 3, 227) * 5 + warp2 * 0.7 + (y - edges[b]) / thick * (hash2(b, 5, 229) - 0.5) * 0.5;
    const ix = Math.floor(x), cell = mod(ix, cols);
    const j0 = ix + (hash2(cell, b, 231) - 0.5) * 0.55;
    const j1 = ix + 1 + (hash2(mod(cell + 1, cols), b, 231) - 0.5) * 0.55;
    const block = mod(x < j0 ? cell - 1 : x >= j1 ? cell + 1 : cell, cols);
    const dJoint = Math.min(Math.abs(x - j0), Math.abs(x - j1)) / cols;
    const tight = hash2(block, b, 237);                               // some joints are hairlines
    const crackB = smoothstep(0.0075, 0.0015, dBed + (fine - 0.5) * 0.004);
    const crackJ = smoothstep(0.0060, 0.0012, dJoint + (fine - 0.5) * 0.004) * (0.35 + 0.65 * tight);
    const edge = Math.min(dBed, dJoint * 1.3);
    const bevel = smoothstep(0.0, 0.028, edge);                        // worn, rounded block edges
    const proud = (0.35 + 0.65 * hard) * (0.55 + 0.45 * hash2(block, b, 251));
    // a long fracture or two cutting across the bedding
    const fr = Math.abs(((u * 2 + v + warp * 0.5) % 1 + 1) % 1 - 0.5);
    const fracture = smoothstep(0.012, 0.002, fr + (fine - 0.5) * 0.006);
    const pockD = worley(u, v, 26, 61);
    const pock = smoothstep(0.10, 0.03, pockD) * (hash2(Math.floor(u * 26), Math.floor(v * 26), 67) > 0.55 ? 1 : 0);
    H[k] = bevel * (0.35 + 0.95 * proud) + broad * 0.55 + fine * 0.2 - crackB * 0.5 - crackJ * 0.4 - fracture * 0.6 - pock * 0.22;

    const bedTone = 0.72 + 0.62 * hash2(b, 11, 261);
    const sandy = smoothstep(0.55, 0.8, hard);                         // hard beds are paler sandstone
    const crust = smoothstep(0.56, 0.78, tfbm(u, v, 5, 3, 66));        // dark mineral crust in patches
    let r = 0.200, g = 0.186, bl = 0.163;
    r += sandy * 0.075; g += sandy * 0.070; bl += sandy * 0.056;
    const s = bedTone * (0.9 + 0.2 * hash2(block, b, 271)) * (0.72 + 0.56 * tfbm(u, v, 6, 4, 77))
      * (1 - 0.72 * crackB) * (1 - 0.66 * crackJ) * (1 - 0.7 * fracture) * (1 - 0.3 * pock)
      * (0.78 + 0.22 * bevel) * (1 - 0.38 * crust) * (0.9 + 0.2 * fine);
    const o = k * 4;
    A[o] = byte(r * s); A[o + 1] = byte(g * s); A[o + 2] = byte(bl * s);
    A[o + 3] = byte(tfbm(u, v, 3, 4, 99));
  }
  return { albedo: finish(A, size), normal: normalMap(H, size, 11 * size / 512) };      // same slopes at any size
}

// The rock is drawn at twice the mud's detail. Its cracks are only a fraction of a percent of the
// tile wide: at the mud's size they were one to three pixels across, and up close on a canyon wall
// every slanting crack showed as a staircase.
export function buildSeabedTextures(size = 512) {
  const s = sediment(size), r = rock(size * 2);
  return { sedA: s.albedo, sedN: s.normal, sedW: sedimentWide(size / 2), rockA: r.albedo, rockN: r.normal };
}

// Soft round sprite for glows and bubbles.
export function glowTexture(size = 64) {
  const d = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = (i + 0.5) / size * 2 - 1, y = (j + 0.5) / size * 2 - 1;
    const r = Math.min(1, Math.hypot(x, y));
    const a = Math.pow(1 - r, 2.2);
    const o = (j * size + i) * 4;
    d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = byte(a);
  }
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
