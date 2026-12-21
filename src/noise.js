// Deterministic integer-hash noise. Same input, same output, on every machine.

export function hash2(ix, iy, seed = 0) {
  let h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iy | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function hash3(ix, iy, iz, seed = 0) {
  return hash2(ix + Math.imul(iz | 0, 0x632be5ab), iy ^ Math.imul(iz | 0, 0x2c1b3c6d), seed);
}

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

function gradDot(ix, iy, dx, dy, seed) {
  const a = hash2(ix, iy, seed) * 6.283185307179586;
  return Math.cos(a) * dx + Math.sin(a) * dy;
}

// Gradient noise, roughly -1..1.
export function gnoise(x, y, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fade(fx), v = fade(fy);
  const n00 = gradDot(ix, iy, fx, fy, seed);
  const n10 = gradDot(ix + 1, iy, fx - 1, fy, seed);
  const n01 = gradDot(ix, iy + 1, fx, fy - 1, seed);
  const n11 = gradDot(ix + 1, iy + 1, fx - 1, fy - 1, seed);
  return (n00 + (n10 - n00) * u + (n01 + (n11 - n01) * u - (n00 + (n10 - n00) * u)) * v) * 1.4142;
}

// Value noise 0..1 that repeats every `period` cells (for tiling textures).
export function vnoiseTile(x, y, period, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fade(fx), v = fade(fy);
  const w = (i) => ((i % period) + period) % period;
  const a = hash2(w(ix), w(iy), seed), b = hash2(w(ix + 1), w(iy), seed);
  const c = hash2(w(ix), w(iy + 1), seed), d = hash2(w(ix + 1), w(iy + 1), seed);
  return a + (b - a) * u + (c + (d - c) * u - (a + (b - a) * u)) * v;
}

export function fbm(x, y, octaves, seed = 0, lacunarity = 2.03, gain = 0.5) {
  let amp = 1, sum = 0, norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * gnoise(x, y, seed + o * 17);
    norm += amp;
    // rotate between octaves so the lattice does not line up
    const nx = x * 0.8 - y * 0.6, ny = x * 0.6 + y * 0.8;
    x = nx * lacunarity; y = ny * lacunarity;
    amp *= gain;
  }
  return sum / norm;
}

// Ridged noise 0..1, sharp crests.
export function ridged(x, y, octaves, seed = 0) {
  let amp = 1, sum = 0, norm = 0;
  for (let o = 0; o < octaves; o++) {
    const n = 1 - Math.abs(gnoise(x, y, seed + o * 31));
    sum += amp * n * n;
    norm += amp;
    const nx = x * 0.8 - y * 0.6, ny = x * 0.6 + y * 0.8;
    x = nx * 2.1; y = ny * 2.1;
    amp *= 0.5;
  }
  return sum / norm;
}

// Small seeded random generator for placement and variety.
export function rng(seed) {
  let s = (seed | 0) || 1;
  return () => {
    s |= 0; s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
