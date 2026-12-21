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

function normalMap(H, size, strength) {
  const out = new Uint8Array(size * size * 4), m = size - 1;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const hx = H[j * size + ((i + 1) & m)] - H[j * size + ((i - 1) & m)];
    const hy = H[((j + 1) & m) * size + i] - H[((j - 1) & m) * size + i];
    let nx = -hx * strength, ny = -hy * strength, nz = 1;
    const l = 1 / Math.hypot(nx, ny, nz);
    nx *= l; ny *= l; nz *= l;
    const o = (j * size + i) * 4;
    out[o] = 127.5 + nx * 127.5; out[o + 1] = 127.5 + ny * 127.5; out[o + 2] = 127.5 + nz * 127.5; out[o + 3] = 255;
  }
  return finish(out, size);
}

const byte = (x) => (x <= 0 ? 0 : x >= 1 ? 255 : Math.round(x * 255));

// Soft deep-sea mud: lumpy, pocked with burrows, crossed by the trails of things that crawl.
function sediment(size) {
  const H = new Float32Array(size * size), A = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size, v = j / size, k = j * size + i;
    const lumps = tfbm(u, v, 5, 4, 23);
    const grain = tfbm(u, v, 64, 3, 11);
    const pitD = worley(u, v, 13, 31);
    const pit = smoothstep(0.13, 0.04, pitD);
    const rim = smoothstep(0.30, 0.14, pitD) * (1 - pit);
    const mound = Math.pow(smoothstep(0.62, 0.0, worley(u, v, 4, 57)), 2);
    const trail = smoothstep(0.016, 0.0, Math.abs(tfbm(u, v, 3, 3, 71) - 0.5));
    const trail2 = smoothstep(0.010, 0.0, Math.abs(tfbm(u, v, 4, 2, 87) - 0.47));
    H[k] = lumps * 1.0 + grain * 0.16 + mound * 0.42 + rim * 0.10 - pit * 0.55 - trail * 0.10 - trail2 * 0.06;
    const tone = 0.74 + 0.52 * tfbm(u, v, 4, 4, 91);
    const fleck = hash2(i, j, 5) > 0.988 ? 1.55 : hash2(i, j, 6) > 0.975 ? 0.72 : 1;
    const shade = tone * fleck * (1 - 0.62 * pit) * (1 + 0.10 * trail) * (0.94 + 0.12 * grain);
    const o = k * 4;
    A[o] = byte(0.335 * shade); A[o + 1] = byte(0.312 * shade); A[o + 2] = byte(0.245 * shade); A[o + 3] = 255;
  }
  return { albedo: finish(A, size), normal: normalMap(H, size, 9.5) };
}

// Bedded mudstone: stacked layers, fractures, pitting.
function rock(size) {
  const H = new Float32Array(size * size), A = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size, v = j / size, k = j * size + i;
    const warp = tfbm(u, v, 3, 4, 5);
    const f = (v * 7 + warp * 2.2) % 1;
    const bed = smoothstep(0.0, 0.18, f) * (1 - smoothstep(0.72, 1.0, f));
    const broad = tfbm(u, v, 4, 5, 7);
    const fine = tfbm(u, v, 48, 3, 19);
    const crack = smoothstep(0.035, 0.0, Math.abs(tfbm(u, v, 5, 4, 41) - 0.5));
    const crack2 = smoothstep(0.022, 0.0, Math.abs(tfbm(u, v, 9, 3, 43) - 0.52));
    const pock = smoothstep(0.16, 0.05, worley(u, v, 22, 61));
    H[k] = bed * 0.55 + broad * 1.1 + fine * 0.22 - crack * 0.7 - crack2 * 0.4 - pock * 0.3;
    const tone = 0.62 + 0.78 * tfbm(u, v, 6, 4, 77);
    const pale = smoothstep(0.52, 0.72, tfbm(u, v, 7, 3, 55));
    const dark = smoothstep(0.58, 0.8, tfbm(u, v, 5, 3, 66));
    let r = 0.205, g = 0.190, b = 0.168;
    r += pale * 0.11; g += pale * 0.105; b += pale * 0.085;
    const s = tone * (1 - 0.6 * crack) * (1 - 0.4 * crack2) * (1 - 0.45 * pock) * (1 - 0.5 * dark) * (0.86 + 0.28 * bed) * (0.9 + 0.2 * fine);
    const o = k * 4;
    A[o] = byte(r * s); A[o + 1] = byte(g * s); A[o + 2] = byte(b * s);
    A[o + 3] = byte(tfbm(u, v, 3, 4, 99));
  }
  return { albedo: finish(A, size), normal: normalMap(H, size, 11) };
}

export function buildSeabedTextures(size = 512) {
  const s = sediment(size), r = rock(size);
  return { sedA: s.albedo, sedN: s.normal, rockA: r.albedo, rockN: r.normal };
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
