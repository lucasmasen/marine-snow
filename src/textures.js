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

// Bedded mudstone and sandstone, as in the canyon's walls: layers of uneven thickness, the harder
// beds standing out as ledges over the softer ones. A hard bed breaks along joints into flat-faced
// blocks, each face a little forward or back of its neighbour, and now and then one has dropped out.
// A soft bed crumbles instead and shows no joints. Every bed is laminated along its length.
// (Each block used to be rounded off on all four sides and to stand at its own height, with an open
// gap at every joint and every bedding plane. Lit from the sub that was a wall of pillow-faced
// masonry, not an outcrop.)
function rock(size) {
  const H = new Float32Array(size * size), A = new Uint8Array(size * size * 4);
  const BEDS = 9;
  const edges = [0], widths = [];
  let total = 0;
  for (let b = 0; b < BEDS; b++) { widths.push(0.4 + hash2(b, 1, 201) * 1.2); total += widths[b]; }
  for (let b = 0, c = 0; b < BEDS; b++) { c += widths[b] / total; edges.push(c); }
  const mod = (n, m) => ((n % m) + m) % m, mix = (a, b, t) => a + (b - a) * t;
  const hardOf = (b) => hash2(mod(b, BEDS), 7, 211);
  const level = (hard) => 0.2 + 1.9 * hard;                           // how far a bed's face stands out
  // value noise with a period of its own each way: a lamina runs long along its bed and thin across it
  const streak = (x, y, px, py, seed) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = hash2(mod(ix, px), mod(iy, py), seed), b = hash2(mod(ix + 1, px), mod(iy, py), seed);
    const c = hash2(mod(ix, px), mod(iy + 1, py), seed), d = hash2(mod(ix + 1, px), mod(iy + 1, py), seed);
    return mix(mix(a, b, sx), mix(c, d, sx), sy);
  };
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size, v = j / size, k = j * size + i;
    const warp = tfbm(u, v, 3, 4, 5) - 0.5, warp2 = tfbm(u, v, 5, 3, 15) - 0.5;
    const broad = tfbm(u, v, 4, 5, 7);
    const fine = tfbm(u, v, 48, 3, 19);
    // which bed, and which one it meets at the nearer bedding plane
    let y = v + warp * 0.075;
    y -= Math.floor(y);
    let b = 0;
    while (b < BEDS - 1 && y >= edges[b + 1]) b++;
    const thick = edges[b + 1] - edges[b];
    const below = y - edges[b], above = edges[b + 1] - y, dBed = Math.min(below, above);
    const hard = hardOf(b), hardN = hardOf(below < above ? b - 1 : b + 1);
    const plane = mod(below < above ? b : b + 1, BEDS);
    // joints: near-vertical breaks, spaced differently in every bed
    const cols = 3 + Math.floor(hash2(b, 9, 223) * 4.99);
    const x = u * cols + hash2(b, 3, 227) * 5 + warp2 * 0.3 + below / thick * (hash2(b, 5, 229) - 0.5) * 0.5;    // a joint is a plane: nearly straight
    const ix = Math.floor(x), cell = mod(ix, cols);
    const j0 = ix + (hash2(cell, b, 231) - 0.5) * 0.55;
    const j1 = ix + 1 + (hash2(mod(cell + 1, cols), b, 231) - 0.5) * 0.55;
    const block = mod(x < j0 ? cell - 1 : x >= j1 ? cell + 1 : cell, cols);
    const d0 = Math.abs(x - j0), d1 = Math.abs(x - j1), dJoint = Math.min(d0, d1) / cols;
    const joint = mod(x < j0 ? cell : x >= j1 ? cell + 1 : d0 < d1 ? cell : cell + 1, cols);   // the same on both sides of it
    const jointed = smoothstep(0.3, 0.6, hard);                       // sandstone breaks clean, mudstone crumbles
    const tight = hash2(joint, b, 237);                               // most joints are hairlines
    const crackJ = smoothstep(0.0034, 0.0008, dJoint + (fine - 0.5) * 0.002) * (0.2 + 0.8 * tight * tight) * jointed;
    // a parting line where two beds lie flush; where one stands out past the other the step shows the plane
    const flush = 1 - Math.min(1, Math.abs(level(hardN) - level(hard)) / 0.6);
    const crackB = smoothstep(0.0040, 0.0010, dBed + (fine - 0.5) * 0.003) * (hash2(plane, 13, 291) > 0.4 ? 1 : 0.25) * (0.15 + 0.85 * flush);
    const face = hash2(block, b, 251);
    const gone = jointed > 0.5 && hash2(block, b, 281) > 0.88 ? 1 : 0;          // a block has dropped out of the bed
    const own = level(hard) + jointed * ((face - 0.5) * 0.26 - gone * 0.55);
    // one bed steps to the next across the bedding plane: a crisp edge on a hard bed, a worn one on a soft
    const step = 0.5 * smoothstep(0.007 + 0.010 * (1 - hard), 0, dBed + (fine - 0.5) * 0.003);
    const lam = streak(u * 3 + warp2, y * 64, 3, 64, 301) * 0.6 + streak(u * 5, y * 144, 5, 144, 303) * 0.4;
    // a long fracture or two cutting across the bedding
    const fr = Math.abs(((u * 2 + v + warp * 0.3) % 1 + 1) % 1 - 0.5);
    const fracture = smoothstep(0.012, 0.002, fr + (fine - 0.5) * 0.006);
    const pockD = worley(u, v, 26, 61);
    const pock = smoothstep(0.10, 0.03, pockD) * (hash2(Math.floor(u * 26), Math.floor(v * 26), 67) > 0.55 ? 1 : 0);
    H[k] = mix(own, level(hardN), step) + broad * 0.55 + fine * (0.16 + 0.22 * (1 - hard)) + (lam - 0.5) * (0.05 + 0.07 * (1 - hard))
      - crackB * 0.3 - crackJ * 0.32 - fracture * 0.6 - pock * 0.22;

    // A picture cannot overhang, so the ledges are helped along: the rock just under a bed that stands
    // out past it is in that bed's shade, and silt lies in the corner on top of one.
    const out = level(hardN) - level(hard), under = above < below;
    const shade = under && out > 0 ? Math.min(1, out / 1.2) * smoothstep(0.030, 0.002, above) : 0;
    const silt = !under && out > 0 ? Math.min(1, out / 1.2) * smoothstep(0.016, 0.001, below + (fine - 0.5) * 0.008) : 0;
    const bedTone = 0.72 + 0.62 * hash2(b, 11, 261);
    const sandy = smoothstep(0.55, 0.8, hard);                         // hard beds are paler sandstone
    const crust = smoothstep(0.56, 0.78, tfbm(u, v, 5, 3, 66));        // dark mineral crust in patches
    let r = 0.200, g = 0.186, bl = 0.163;
    r += sandy * 0.075; g += sandy * 0.070; bl += sandy * 0.056;
    const s = bedTone * (0.96 + 0.08 * face) * (0.72 + 0.56 * tfbm(u, v, 6, 4, 77))
      * (1 - 0.6 * crackB) * (1 - 0.6 * crackJ) * (1 - 0.7 * fracture) * (1 - 0.3 * pock)
      * (0.9 + 0.2 * lam) * (1 - 0.25 * gone) * (1 - 0.38 * crust) * (0.9 + 0.2 * fine) * (1 - 0.55 * shade);
    const o = k * 4, m = silt * 0.7 * (0.8 + 0.4 * fine);
    A[o] = byte(mix(r * s, 0.300, m)); A[o + 1] = byte(mix(g * s, 0.280, m)); A[o + 2] = byte(mix(bl * s, 0.222, m));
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
