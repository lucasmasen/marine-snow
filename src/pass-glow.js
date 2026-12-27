// Passing the window in the dark falls, seen by their own light.
import * as THREE from '../vendor/three.module.js';
import { paint, tubeAlong, strip } from './geo.js';
import { col, blotch } from './hull.js';

// What a jelly is put together from. put: one point, its skin, how bright it is there (1: as bright as they get) and how
// far round or along its light runs. sheet: rows of points, closed round the bell unless `open`.
const jelly = (L) => {
  const pos = [], cols = [], own = [], idx = [], put = (x, y, z, c, g, w) => { pos.push(x, y, z); cols.push(...c); own.push(0.012 * g + 0.05 * g ** 3, 0.27 * g + 0.3 * g * g, 1.05 * g, w); return pos.length / 3 - 1; };
  const sheet = (rows, seg, at, open = 0) => {
    const o = pos.length / 3, n = seg + open;
    for (let i = 0; i <= rows; i++) for (let k = 0; k < n; k++) put(...at(i, k, (k / seg) * TAU));
    for (let i = 0; i < rows; i++) for (let k = 0; k < seg; k++) { const a = o + i * n + k, b = o + i * n + ((k + 1) % n); idx.push(a, b, a + n, b, b + n, a + n); }
  };
  // a tentacle, three-sided: path(t) -> [how far out, z, how far aside], from the bell at angle a
  const arm = (a, rows, path, thick, skin, glow, w) => sheet(rows, 3, (i, k, b) => {
    const t = i / rows, [r, z, s] = path(t), e = thick(t), q = r + e * Math.cos(b), p = s + e * Math.sin(b);
    return [q * Math.cos(a) - p * Math.sin(a), q * Math.sin(a) + p * Math.cos(a), z + e * Math.cos(b) * 0.6, skin, glow(t), w(t)];
  });
  const done = () => { const g = new THREE.BufferGeometry(); for (const [n, v, k] of [['position', pos, 3], ['color', cols, 3], ['own', own, 4]]) g.setAttribute(n, new THREE.Float32BufferAttribute(v, k)); g.setIndex(idx); g.computeVertexNormals(); return g; };
  return { put, sheet, arm, idx, done };
};
const TAU = Math.PI * 2, rnd = (k) => { const n = Math.sin(k * 127.1 + 3.7) * 43758.5453; return n - Math.floor(n); };

// Deep-sea crown jelly: a lens of a disc that overhangs a deep groove, and outside the groove a crown of forty-four
// thick ribs, each ending in a lappet. Twenty-two tentacles leave from between them, one of them grown far longer than
// the rest. The disc makes no light of its own (so a 2004 study of seven of its kin found): it is the crown that burns, in a wheel.
export function crownJelly(L) {
  const J = jelly(L), R = L * 0.2, top = -L / 2, red = [0.055, 0.003, 0.004], dark = [0.026, 0.0015, 0.002], pale = [0.08, 0.01, 0.012];
  const ring = (r, z, a, c, g) => [r * R * Math.cos(a), r * R * Math.sin(a), top + z * R, c, g, a / TAU + r * 0.6];
  const lens = [[0, 0], [0.24, 0.015], [0.44, 0.075], [0.58, 0.17], [0.655, 0.27], [0.6, 0.34]], lg = [0, 0, 0.004, 0.012, 0.1, 0];
  J.sheet(5, 44, (i, k, a) => ring(lens[i][0] * (i > 2 ? 1 + 0.025 * Math.cos(a * 22) : 1), lens[i][1], a, i < 3 ? dark : red, lg[i]));
  // [out, down, how much of a rib, skin, light on the rib, light between]
  const crown = [[0.58, 0.36, 0, dark, 0, 0], [0.7, 0.33, 0.03, red, 0.08, 0.01], [0.84, 0.36, 0.05, red, 0.3, 0.02], [0.96, 0.46, 0.03, pale, 0.2, 0.04]];
  J.sheet(3, 88, (i, k, a) => { const rib = k % 2, [r, z, h, c, on, off] = crown[i]; return ring(r, z - h * (rib ? 1 : -1), a, c, rib ? on : off); });
  // [out, down, half its breadth, light]
  const lap = [[0.955, 0.45, 0.055, 0.12], [1.05, 0.56, 0.066, 0.28], [1.12, 0.67, 0.034, 0.62]];
  for (let j = 0; j < 44; j++) J.sheet(2, 1, (i, k) => { const [r, z, e, g] = lap[i]; return ring(r, z, (j + 0.5) / 44 * TAU + (k ? e : -e), pale, g); }, 1);
  // (the stomach shows from below as a dark cross, and the mouth hangs from the middle of it)
  const under = [[0.97, 0.5], [0.7, 0.46], [0.34, 0.45], [0.2, 0.66], [0, 0.6]];
  J.sheet(4, 32, (i, k, a) => ring(under[i][0] * (i > 1 ? 1 + 0.35 * Math.cos(a * 4) : 1), under[i][1], a, i ? dark : red, [0.12, 0.03, 0, 0.04, 0][i]));
  for (let j = 0; j < 22; j++) {
    const a = (j + 0.25) / 22 * TAU, long = j === 5, l = long ? 4.42 : 1.5 + 1.1 * rnd(j), out = 0.5 + 0.35 * rnd(j + 40), c = rnd(j + 80) * TAU;
    J.arm(a, long ? 24 : 6, (t) => long ? [R * (0.93 + 1.1 * Math.sin(t * 2.6) + 0.3 * t * Math.sin(t * 12)), top + R * (0.5 + l * t), R * 0.55 * t * Math.sin(t * 10 + 1)]
      : [R * (0.93 + out * Math.sin(t * 1.9)), top + R * (0.44 + l * t * (0.55 + 0.45 * t)), R * 0.22 * t * Math.sin(t * 4 + c)], (t) => R * (long ? 0.046 - 0.022 * t : 0.029 - 0.017 * t), red, (t) => (long ? 0.2 - 0.13 * t : 0.13 * (1 - t) ** 1.5 + 0.015), (t) => a / TAU + 0.6 + t * 0.4);
  }
  return J.done();
}

// Helmet jelly: a tall pointed dome of clear jelly over a dark red-brown cone of a gut, the groove, and below it sixteen
// ribs and sixteen broad lappets. Twelve stiff tentacles, most often carried up over the bell. Unlike the crown jelly's,
// its dome is sown all over with points of light, and the lappets' edges burn (the same study).
export function helmetJelly(L) {
  const J = jelly(L), R = L * 0.2, top = -L * 0.06, H = 1.6, gutRed = [0.06, 0.004, 0.003], brown = [0.036, 0.0035, 0.003], clear = [0.03, 0.015, 0.016];
  const dome = (h) => 0.92 * Math.sin(1.5708 * h ** 0.8) ** 0.8, gut = (h) => (h < 0.28 ? 0 : 0.79 * Math.sin(1.5708 * ((h - 0.28) / 0.72) ** 0.8));
  const at = (r, z, a, c, g, w) => [r * R * Math.cos(a), r * R * Math.sin(a), top + z * R, c, g, w];
  J.sheet(9, 20, (i, k, a) => { const h = 0.28 + 0.72 * (i / 9) ** 1.4; return at(gut(h), h * H, a, k % 5 ? gutRed : brown, 0.002 + 0.01 * h ** 4, h); });
  // The clear jelly is not a surface but twenty-six blades set on edge round the gut: face on where the eye looks along
  // the skin, and next to nothing where it looks through. That is how clear jelly shows: by its rim.
  for (let b = 0; b < 26; b++) { const a = (b / 26) * TAU; J.sheet(9, 1, (i, k) => { const h = (i / 9) ** 1.5; return at(k ? dome(h) : Math.max(gut(h), dome(h) - 0.3), h * H, a, clear, k ? 0.13 + 0.1 * (1 - h) ** 3 : 0, h); }, 1); }
  // [out, down, bulge of a rib]
  const skirt = [[0.8, 0, 0], [0.86, 0.05, 0.03], [0.98, 0.16, 0.07], [1.02, 0.32, 0.07], [1.0, 0.44, 0.04], [1.02, 0.6, 0.03], [1.03, 0.76, 0.02], [0.99, 0.9, 0]];
  J.sheet(7, 64, (i, k, a) => {
    const u = ((k % 4) - 2) / 2, e = [0.42, 0.93, 1, 0.93][k % 4], m = Math.abs(u), [r, z, b] = skirt[i], lap = Math.max(0, i - 4) / 3;
    return at(r + b * (1 - 2 * m), H + (i > 4 ? 0.44 + (z - 0.44) * e : z), a, m === 1 ? brown : i > 5 ? clear : gutRed, i === 0 ? 0.22 : i === 1 ? 0.03 : i < 5 ? 0.012 + 0.03 * (1 - m) : 0.02 + lap * lap * 0.6 + (m === 1 ? 0.25 : 0), 1 + z * 0.35);
  });
  const under = [[0.99, 0.5], [0.7, 0.34], [0.26, 0.36], [0.2, 0.62], [0, 0.55]];
  J.sheet(4, 32, (i, k, a) => at(under[i][0] * (i > 1 ? 1 + 0.2 * Math.cos(a * 4) : 1), H + under[i][1], a, i > 2 ? gutRed : brown, i === 3 ? 0.03 : 0, 1));
  for (let j = 0; j < 12; j++) {
    const a = (Math.floor(j / 3) * 4 + (j % 3) + 1) / 16 * TAU + 0.0, low = j === 4 || j === 9, wide = 0.55 + 0.5 * rnd(j + 9), lean = 0.5 * (rnd(j + 30) - 0.5), up = low ? -1.1 : 2.9 + 0.8 * rnd(j + 60);
    J.arm(a, 10, (t) => [R * (0.95 + wide * (1 - (1 - t) ** 3) + (low ? 0.9 * t : -0.35 * t * t)), Math.max(-L / 2, top + R * (H + 0.3 + 0.12 * Math.sin(t * 5) - up * t ** 1.35)), R * lean * t * 2], (t) => R * (0.05 - 0.034 * t), brown, (t) => 0.13 * (1 - t) ** 1.2 + 0.03, (t) => 1.1 + t * 0.6);
  }
  for (let s = 0; s < 165; s++) {
    const h = 0.03 + 0.95 * (s + 0.5) / 165, a = s * 2.39996 + rnd(s) * 0.5, e = 0.011 + 0.025 * rnd(s + 200) ** 3, r = dome(h) + 0.012, g = 0.4 + 0.8 * rnd(s + 400), w = h + 0.25 * rnd(s + 600);
    const p = [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([u, v]) => J.put(...at(dome(Math.min(1, Math.max(0, h + v * e / H))) + 0.012, (h + v * e / H) * H, a + u * e / r, clear, g, w))); J.idx.push(p[0], p[1], p[2], p[0], p[2], p[3]);
  }
  return J.done();
}

// Where the stem of the giant siphonophore lies, z metres behind the front of its bells: long lazy curves, towed straight
// at the head. (The glow in the water round it is set along the same line: rush.js)
export const ropeLie = (z) => { const k = 1 - Math.exp(-z * 0.5); return [k * (0.13 + 0.25 * Math.sin(z * 0.78 + 0.4) + 0.1 * Math.sin(z * 2.05 + 1)), k * (0.2 * Math.sin(z * 0.6 + 2) + 0.08 * Math.cos(z * 1.9))]; };
export const ropeRun = (z) => z * 0.1;      // its light: one lap for ten metres of stem

// Giant siphonophore: two clear swimming bells side by side, then one stem along which the same small unit is set
// again and again: a clear bract like a petal, a feeding polyp under it, and one long fine tentacle hung with side
// threads. It is always seen from its y side with the tentacles streaming toward +x (rush.js, light), so a clear part is
// painted for that side: nothing in its middle, light along the edge the eye skims, as glass has.
export function sirenRope(L) {
  const pos = [], cols = [], own = [], idx = [], UNITS = 236, HEAD = 0.5, h = (i, k) => { const n = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return n - Math.floor(n); };
  const put = (x, y, z, c, g, w) => { pos.push(x, y, z - L / 2); cols.push(...c); own.push(0.03 * g, 0.4 * g, g, w); return pos.length / 3 - 1; };
  const quad = (a, b, c, d) => idx.push(a, b, c, b, d, c), mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.min(1, t)), near = (d, w) => Math.exp(-((d / w) ** 2));
  const CLEAR = [0.012, 0.02, 0.026], EDGE = [0.2, 0.3, 0.36], STEM = [0.3, 0.3, 0.27], GUT = [0.5, 0.2, 0.05], THREAD = [0.22, 0.25, 0.27];
  // the bells: round at the top, cut off nearly square where the water leaves, and in the lower half of each the sac that
  // does the swimming, open below, with its canals
  for (const [s, R, H, z0] of [[-1, 0.074, 0.27, 0], [1, 0.064, 0.23, 0.07]]) {
    const N = 32, M = 18, o = pos.length / 3;
    for (let i = 0; i <= M; i++) for (let k = 0; k <= N; k++) {
      const t = i / M, a = k / N * 6.28318, c = Math.cos(a), r = R * Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, t * 2)) ** 2)) * (1 - 0.12 * Math.max(0, t - 0.7) / 0.3 - 0.24 * t ** 14);
      const u = c / 0.66, v = Math.min(0, (t - 0.62) / 0.3), sac = Math.hypot(u, v), wall = near(sac - 1, 0.2) * (t > 0.3 ? 1 : 0), inn = sac < 1 && t > 0.3 ? 1 : 0;
      const g = 0.04 + 0.4 * Math.abs(c) ** 6 + 0.75 * wall + inn * (0.04 + 0.34 * near(Math.abs(u) - 0.42, 0.11)) + 0.55 * near(t - 1, 0.05) + 0.25 * near(t, 0.12);
      put(s * R * 0.86 + r * c + s * t * H * 0.12, r * Math.sin(a) * 0.9, z0 + t * H + t ** 6 * (0.3 * r * Math.sin(a) - 0.12 * r * c * c), mix(CLEAR, EDGE, g), g * 0.24, t * 0.05);
    }
    for (let i = 0; i < M; i++) for (let k = 0; k < N; k++) { const a = o + i * (N + 1) + k; quad(a, a + 1, a + N + 1, a + N + 2); }
  }
  const SEG = UNITS * 2, K = 4, q0 = pos.length / 3;
  for (let i = 0; i <= SEG; i++) { const t = i / SEG, z = 0.16 + t * (L - 0.16), [x, y] = ropeLie(z), r = 0.005 * (1 - 0.35 * t); for (let k = 0; k < K; k++) { const a = k / K * 6.28318; put(x + r * Math.cos(a), y + r * Math.sin(a), z, STEM, i % 2 ? 0.25 : 0.5, ropeRun(z)); } }
  for (let i = 0; i < SEG; i++) for (let k = 0; k < K; k++) { const a = q0 + i * K + k, b = q0 + i * K + (k + 1) % K; quad(a, b, a + K, b + K); }
  for (let n = 0; n < UNITS; n++) {
    const z = HEAD + (L - HEAD) * (n + 0.5 * (h(n, 1) - 0.5)) / UNITS * 0.985, [x, y] = ropeLie(z), grow = Math.min(1, 0.35 + z * 0.35), ca = h(n, 12) * 2 - 1, w = ropeRun(z);
    // the bract: a clear helmet with the stem running down through it, wide and open below. (Flat, so that the stem and
    // the polyp show on whichever side it is seen from, as they do through the real one)
    const l = 0.105 * grow * (0.75 + 0.45 * h(n, 3)), wd = l * 0.36, tip = (h(n, 2) - 0.5) * 0.7, shy = (h(n, 8) - 0.5) * wd * 0.9, o = pos.length / 3;
    put(x + shy * 0.3, y, z - 0.012, EDGE, 0.4, w);
    for (let i = 1; i <= 3; i++) for (let k = 0; k <= 6; k++) {
      const t = i / 3, s = k / 3 - 1, X = shy * t + wd * s * [0, 0.7, 1, 0.9][i], Z = l * (t - 0.16 * (1 - t) * s * s - (i > 2 ? 0.14 * s * s * (1 + 1.6 * shy * s / wd) : 0)), edge = Math.max(s ** 4 * (1 - 0.35 * t), i > 2 ? 0.4 : 0);
      put(x + X * Math.cos(tip) - Z * Math.sin(tip), y + 0.012 * s, z - 0.012 + Z * Math.cos(tip) + X * Math.sin(tip), mix(CLEAR, EDGE, edge), 0.04 + 0.44 * edge, w + t * 0.006);
    }
    for (let k = 0; k < 6; k++) { idx.push(o, o + 1 + k, o + 2 + k); for (let i = 0; i < 2; i++) { const q = o + 1 + i * 7 + k; quad(q, q + 1, q + 7, q + 8); } }
    // the polyp under it, a small trumpet; it is lit where it joins the stem
    const p = pos.length / 3, pl = 0.045 * grow;
    for (let i = 0; i <= 3; i++) for (let k = 0; k < 3; k++) { const t = i / 3, b = k / 3 * 6.28318, r = grow * [0.004, 0.009, 0.006, 0.009][i]; put(x + ca * pl * 0.5 * t + r * Math.cos(b), y - 0.01 + r * Math.sin(b), z + 0.006 + pl * t, GUT, [1.3, 1.1, 0.35, 0.15][i], w); }
    for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) { const q = p + i * 3 + k, b = p + i * 3 + (k + 1) % 3; quad(q, b, q + 3, b + 3); }
    // the tentacle: a little way out and then a long way down, beside its neighbours, and all of them moved by the same
    // water, so that together they are a curtain. Some are drawn in short, some hang on the other side
    const T = 11, kind = h(n, 9), short = kind < 0.2 ? 0.3 : 1, side = kind > 0.78 ? -0.55 : 1, far = grow * short * (0.16 + 0.24 * (1 + Math.sin(z * 1.15 + 0.7)) * (0.5 + 0.5 * h(n, 4)) + 0.12 * h(n, 5)), drop = grow * short * (0.6 + 0.8 * h(n, 6)), dep = 0.6 * Math.sin(z * 1.3) + 0.8 * (h(n, 7) - 0.5), q = pos.length / 3, pts = [];
    for (let i = 0; i <= T; i++) { const t = i / T, zz = z + 0.012 + drop * t ** 1.1, out = side * far * (1 - Math.exp(-2.6 * t)), sway = 0.06 * Math.sin(zz * 4.2 + dep * 1.5) * t; pts.push([x + ca * pl * 0.15 + out + sway, y + dep * Math.abs(out), zz]); }
    for (let i = 0; i <= T; i++) { const t = i / T, [px, py, pz] = pts[i], A = pts[Math.max(0, i - 1)], B = pts[Math.min(T, i + 1)], dx = B[0] - A[0], dz = B[2] - A[2], m = Math.hypot(dx, dz), wt = (0.0026 - 0.0003 * t) / m, g = 0.24 * (1 - 0.7 * t); for (const s of [-1, 1]) put(px + s * dz * wt, py, pz - s * dx * wt, THREAD, g, w + t * 0.08); }
    for (let i = 0; i < T; i++) { const b = q + i * 2; quad(b, b + 1, b + 2, b + 3); }
    // its side threads, each with its stinging cells, and its light, at the end
    for (let j = 0; j < 7; j++) { const t = (j + 0.8 + 0.7 * h(n, 10 + j)) / 8, i = Math.min(T - 1, Math.floor(t * T)), f = t * T - i, [px, py, pz] = pts[i].map((v, k) => v + (pts[i + 1][k] - v) * f), d = short * (0.05 + 0.05 * h(n, 20 + j)), e = side * d * 0.3, W = w + t * 0.08, c = [0.4, 0.3, 0.16], v = 1 - 0.6 * t; const b = put(px - 0.0015, py, pz, THREAD, 0.16 * v, W); put(px + 0.0015, py, pz, THREAD, 0.1 * v, W); put(px + e - 0.0025, py, pz + d, c, 0.2 * v, W); put(px + e + 0.0025, py, pz + d, c, 0.2 * v, W); quad(b, b + 1, b + 2, b + 3); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); g.setAttribute('own', new THREE.Float32BufferAttribute(own, 4)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

// Black seadevil, female: a round loose bag of a fish behind a mouth that opens almost straight up. One skin, laid in rings
// from the root of the tail to the lips, over them and down the throat. Its light is on the end of a rod grown from its
// snout, and lies on the line the fish swims along (y = 0), where the ball of glow in the water is put (halo.js).
export function blackSeadevil(L) {
  const S = 60, V = (x, y, z) => new THREE.Vector3(x, y, z), parts = [], c = new THREE.Color(), step = (v, a, b) => { const x = Math.min(1, Math.max(0, (v - a) / (b - a))); return x * x * (3 - 2 * x); };
  const lamp = V(0, 0.44, -0.58), K = col(0x1e1917), D = col(0x050404), P = col(0x5a4a46), G = col(0x8e6a62), T = col(0x26100f);
  // rings: [top y, z,  bottom y, z,  side y, z,  half width]
  const R = [[0.07, 0.42, -0.05, 0.42, 0.01, 0.42, 0.02], [0.13, 0.32, -0.12, 0.33, 0, 0.32, 0.062], [0.255, 0.2, -0.27, 0.24, -0.01, 0.2, 0.17], [0.355, 0.07, -0.4, 0.1, -0.03, 0.06, 0.265], [0.385, -0.04, -0.455, -0.11, -0.05, -0.03, 0.305], [0.378, -0.12, -0.375, -0.335, -0.08, -0.09, 0.312],
    [0.36, -0.17, -0.19, -0.475, -0.09, -0.12, 0.297], [0.345, -0.2, 0.02, -0.515, -0.095, -0.14, 0.278], [0.33, -0.215, 0.145, -0.505, -0.09, -0.145, 0.262], [0.302, -0.2, 0.13, -0.468, -0.085, -0.13, 0.238], [0.245, -0.14, -0.02, -0.4, -0.075, -0.085, 0.212], [0.13, -0.02, -0.2, -0.24, -0.04, -0.01, 0.15], [0.03, 0.07, -0.08, 0.03, -0.02, 0.07, 0.04]];
  const LIP = 8, spl = (k, x) => { const i = Math.min(R.length - 2, Math.floor(x)), f = x - i, a = R[Math.max(0, i - 1)][k], b = R[i][k], e = R[i + 1][k], d = R[Math.min(R.length - 1, i + 2)][k]; return b + 0.5 * f * (e - a + f * (2 * a - 5 * b + 4 * e - d + f * (3 * (b - e) + d - a))); };
  // a point of the skin: x rings along, a round from the back (the jaws are the two halves of a ring, hinged at its sides)
  const skin = (x, a) => { const [ty, tz, by, bz, my, mz, w] = [0, 1, 2, 3, 4, 5, 6].map((k) => spl(k, x)), q = Math.cos(a), u = Math.abs(q); return V(w * Math.sin(a) * (1 + 0.06 * u * u), my + ((q > 0 ? ty : by) - my) * u, mz + ((q > 0 ? tz : bz) - mz) * u); };
  const make = (pos, cols, idx) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); g.setIndex(idx); g.computeVertexNormals(); parts.push(g); return g; };
  const at = [...Array(27)].map((_, i) => i * LIP / 26).concat([8.35, 8.7, 9, 9.35, 9.8, 10.4, 11.1, 12]), pos = [], cols = [], idx = [], mid = V(0, -0.02, 0);
  at.forEach((x, i) => { for (let k = 0; k < S; k++) {
    const a = k / S * 6.28318, p = skin(x, a), t = x / LIP, side = Math.abs(Math.sin(a)), out = step(x, 0.5, 2) * (1 - step(x, 7.2, 8));
    // loose skin: wrinkles that run round it and gather where the jaws hinge and under the belly, over a rough hide
    const fold = Math.sin(x * 7.5 + 2.2 * blotch(t, a, 5, 7, 1)) * (0.35 + 0.65 * Math.max(side ** 6 * step(x, 4, 7), step(-Math.cos(a), 0.2, 0.9))), rough = blotch(t, a, 22, 26, 3), bump = 0.0085 * fold + 0.011 * rough + 0.013 * blotch(t, a, 7, 9, 2);
    p.add(p.clone().sub(mid).normalize().multiplyScalar(bump * out + 0.006 * blotch(t, a, 3, 14, 5) * step(x, 7, 8) * (1 - step(x, 9, 10)))); pos.push(p.x, p.y, p.z);
    c.copy(D).lerp(K, step(rough * 0.8 + fold * 0.6, -0.5, 1.3));
    c.lerp(P, 0.55 * step(x, 7.5, 8) * (1 - step(x, 8.2, 8.5))).lerp(G, step(x, 8, 8.4) * (1 - step(x, 9, 9.6)) * (0.8 + 0.2 * rough)).lerp(T, step(x, 9, 9.8)).multiplyScalar(1 - 0.75 * step(x, 9.8, 11.4));
    cols.push(c.r, c.g, c.b);
    if (i) { const o = (i - 1) * S, k2 = (k + 1) % S; idx.push(o + k, o + k2, o + S + k, o + k2, o + S + k2, o + S + k); }
  } });
  make(pos, cols, idx);
  // teeth: glassy, uneven, the longest near the front of the lower jaw; each leans back over the mouth
  const rnd = (i) => { const n = Math.sin(i * 91.7 + 3.1) * 43758.5453; return n - Math.floor(n); };
  const tooth = (x, a, l, r, lean, i) => {
    const b = skin(x, a), low = Math.cos(a) < 0, across = low ? V(0, 0.8, 0.1) : V(0, -0.62, -0.7), inn = V(-Math.sin(a), 0, 0).multiplyScalar(0.35).add(V(0, low ? 0.1 : -0.12, low ? 0.5 : 0.25)), dir = across.normalize().addScaledVector(inn, lean).normalize();
    const n = 5, m = 5, pp = [], cc = [], ii = [], u = V(1, 0, 0).cross(dir).normalize(), w = dir.clone().cross(u), bow = inn.clone().normalize();
    for (let j = 0; j <= n; j++) { const s = j / n, q = b.clone().addScaledVector(dir, (s - 0.06) * l).addScaledVector(bow, l * 0.26 * s * s), rr = r * Math.pow(1 - s, 0.72) + 0.0004; for (let k = 0; k < m; k++) { const g = k / m * 6.28318; pp.push(q.x + rr * (u.x * Math.cos(g) + w.x * Math.sin(g)), q.y + rr * (u.y * Math.cos(g) + w.y * Math.sin(g)), q.z + rr * (u.z * Math.cos(g) + w.z * Math.sin(g))); c.setRGB(0.8, 0.84, 0.77).lerp(G, 0.6 * (1 - step(s, 0, 0.25))).multiplyScalar(0.62 + 0.6 * s); cc.push(c.r, c.g, c.b); if (j < n) { const o = j * m; ii.push(o + k, o + (k + 1) % m, o + m + k, o + (k + 1) % m, o + m + (k + 1) % m, o + m + k); } } }
    // (glass: light that falls on one side of it comes out all over, so the whole tooth faces the way the mouth does)
    const N = make(pp, cc, ii).attributes.normal; for (let i = 0; i < N.count; i++) { u.fromBufferAttribute(N, i).multiplyScalar(0.55).add(V(0, 0.45, -0.7)).normalize(); N.setXYZ(i, u.x, u.y, u.z); }
  };
  for (const s of [1, -1]) for (let i = 0; i < 11; i++) {
    const q = (i + 0.35 + 0.4 * (rnd(i + s * 40) - 0.5)) / 11.4, r = rnd(i * 3 + s * 7), big = i % 3 === 1 ? 1 : i % 3 === 2 ? 0.36 : 0.6;
    tooth(8.45, Math.PI + s * q * 1.42, (0.225 - 0.13 * q) * big * (0.72 + 0.5 * r), 0.0118 - 0.004 * q, 0.2 + 0.9 * r, i);
    tooth(8.45, s * (q + 0.02) * 1.42, (0.15 - 0.07 * q) * (i % 3 === 0 ? 1 : i % 3 === 1 ? 0.42 : 0.66) * (0.7 + 0.55 * rnd(i * 5 + s)), 0.0095 - 0.003 * q, 0.2 + 0.8 * r, i);
  }
  const ball = (p, r, hex, sx = 1, seg = 8) => { const g = strip(new THREE.SphereGeometry(r, seg, seg - 2)); g.scale(sx, 1, 1).translate(p.x, p.y, p.z); parts.push(paint(g, hex)); return g; };
  // fins: bony rays with a torn web between, the rays standing out past it. at(q): [root, tip] of the ray q of the way along
  const line = (a, b, c2, r, hex, n = 4) => parts.push(paint(tubeAlong(new THREE.QuadraticBezierCurve3(a, b, c2).getPoints(n), (t) => r * (1 - 0.75 * t), 3, false), hex));
  const fan = (n, at, web) => { const p = [], cc = [], ii = []; for (let i = 0; i <= (n - 1) * 2; i++) { const q = i / (n - 1) / 2, [a, b] = at(q), on = i % 2 === 0, far = web * (on ? 1.04 : 0.9 - 0.14 * rnd(i + n)); if (on) line(a, a.clone().lerp(b, 0.5).add(V(0.008 * Math.sin(i), -0.006, 0)), a.clone().lerp(b, 0.88 + 0.16 * rnd(i * 7 + n)), 0.0085, 0x231c1a, 3); for (let j = 0; j < 3; j++) { const v = a.clone().lerp(b, far * j / 2); p.push(v.x + (on ? 0 : 0.006 * j), v.y, v.z); c.copy(D).lerp(P, 0.05 + 0.05 * j); cc.push(c.r, c.g, c.b); if (i && j) { const o = (i - 1) * 3 + j - 1; ii.push(o, o + 1, o + 3, o + 1, o + 4, o + 3); } } } make(p, cc, ii); };
  fan(9, (q) => { const e = (q - 0.5) * 2; return [V(0, 0.01 + 0.055 * -e, 0.415), V(0.02 * Math.sin(q * 9), 0.01 - 0.15 * e, 0.68 - 0.09 * e * e)]; }, 0.86);
  fan(14, (q) => { const [a, b] = [skin(2.9 - 2.35 * q, 0), V(0.012 * Math.sin(q * 11), 0.36 + 0.09 * Math.sin(q * 2.6) - 0.17 * q, 0.2 + 0.31 * q)]; return [a.multiplyScalar(0.98), b]; }, 0.84);
  fan(4, (q) => [skin(1.15 - 0.6 * q, Math.PI).multiplyScalar(0.98), V(0, -0.27 + 0.06 * q, 0.42 + 0.1 * q)], 0.75);
  for (const s of [1, -1]) {
    const b = skin(3.1, s * 1.72); fan(15, (q) => { const e = (q - 0.5) * 2.1; return [V(b.x - s * 0.006, b.y - 0.045 * e, b.z + 0.012), V(b.x + s * (0.075 + 0.02 * Math.cos(e)), b.y - 0.03 - 0.115 * Math.sin(e), b.z + 0.06 + 0.1 * Math.cos(e))]; }, 0.88);
    const e = skin(5.9, s * 0.75); ball(e, 0.02, 0x171313, 0.6); ball(e.clone().add(V(s * 0.0085, 0.002, -0.004)), 0.0135, 0x55707c, 0.6); ball(e.clone().add(V(s * 0.0125, 0.0025, -0.006)), 0.0088, 0x040506, 0.6);
  }
  // the rod, and the lamp at its end: a bulb with a crest behind it and a paler window in front
  const rod = new THREE.CatmullRomCurve3([V(0, 0.34, -0.13), V(0, 0.45, -0.17), V(0, 0.525, -0.28), V(0, 0.55, -0.42), V(0, 0.51, -0.535), V(0, 0.465, -0.575)]);
  parts.push(paint(tubeAlong(rod.getPoints(18), (t) => 0.0145 - 0.0055 * Math.min(1, t * 1.6), 6), 0x2b2422));
  const bulb = ball(lamp, 0.03, 0x9fb5b0, 0.9, 10); ball(lamp.clone().add(V(0, 0.022, 0.026)), 0.016, 0x3a2c2a, 0.6); ball(lamp.clone().add(V(0, -0.03, -0.004)), 0.011, 0x8fa8a4, 0.7, 6);
  let tris = 0, verts = 0; for (const g of parts) { tris += g.index.count / 3; verts += g.attributes.position.count; }
  const out = { position: new Float32Array(verts * 3), normal: new Float32Array(verts * 3), color: new Float32Array(verts * 3), own: new Float32Array(verts * 4) }, ix = []; let o = 0; const p = V(0, 0, 0), n = V(0, 0, 0);
  for (const g of parts) {
    const A = g.attributes, N = A.position.count;
    for (let i = 0; i < N; i++) {
      p.fromBufferAttribute(A.position, i); n.fromBufferAttribute(A.normal, i); const to = lamp.clone().sub(p), d = to.length(), j = (o + i) * 4;
      // what the lamp throws on the skin and teeth near it: very little, and only on what faces it
      const near = g === bulb ? 0 : 0.006 * Math.abs(n.dot(to) / d) / (d * d + 0.002) * (A.color.getY(i) + 0.01) * (d < 0.4 ? 1 - d / 0.4 : 0);
      out.own.set(g === bulb ? [0.16, 0.95, 0.85, 0] : [0.12 * near, near, 0.9 * near, 0], j);
    }
    for (const k of ['position', 'normal', 'color']) out[k].set(A[k].array, o * 3);
    for (let i = 0; i < g.index.count; i++) ix.push(g.index.getX(i) + o); o += N; g.dispose();
  }
  const g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(out)) g.setAttribute(k, new THREE.BufferAttribute(a, a.length / verts)); g.setIndex(ix);
  // it swims nose down by the game's reckoning (rush.js, level): built nose up by as much, it hangs level
  g.translate(0, -lamp.y, -lamp.z).rotateX(0.3); g.computeBoundingBox(); const { min, max } = g.boundingBox, k = L / (max.z - min.z);
  return g.translate(0, 0, -(min.z + max.z) / 2).scale(k, k, k);
}

// The gossamer worm's light starts at the tips of its paddles.
export function glowTips(g, L) {
  const p = g.attributes.position, own = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getY(i)) / L, z = p.getZ(i) / L, on = r > 0.045 && r < 0.13 ? Math.min(1, (r - 0.045) / 0.03) : r < 0.03 ? 0.05 : 0; own.set([1.75 * on, 0.72 * on, 0.01 * on, z * 0.8], i * 4); }
  g.setAttribute('own', new THREE.BufferAttribute(own, 4));
}

// The common siphonophore, the light-maker a sub met most often in this canyon with its lamps off. In front a stack of
// clear swimming bells, two by two, that glows steadily; behind it the tail, where single bracts twinkle.
export function commonSiphonophore(L) {
  const pos = [], cols = [], own = [], idx = [], CLEAR = [0.1, 0.15, 0.17], RED = [0.32, 0.07, 0.03];
  const put = (x, y, z, c, g, w) => { pos.push(x * L, y * L, z * L); cols.push(...c); own.push(0.02 * g, 0.3 * g, g, w); return pos.length / 3 - 1; };
  const pod = (x, y, z, a, l, w, c, g, run) => {      // a small clear bag, its mouth outwards: a its angle round the stem
    const o = pos.length / 3, N = 6, ca = Math.cos(a), sa = Math.sin(a);
    put(x, y, z, c, g * 0.4, run);
    for (let i = 1; i <= 3; i++) for (let k = 0; k < N; k++) { const t = i / 3, b = k / N * 6.28318, r = w * Math.sin(0.4 + t * 1.9), u = r * Math.cos(b), out = l * t; put(x + ca * out - sa * u, y + sa * out + ca * u, z + r * Math.sin(b) + out * 0.45, c, g * (0.35 + 0.65 * t), run); }
    for (let k = 0; k < N; k++) { const n = (k + 1) % N; idx.push(o, o + 1 + k, o + 1 + n); for (let i = 0; i < 2; i++) { const p = o + 1 + i * N + k, q = o + 1 + i * N + n; idx.push(p, p + N, q, q, p + N, q + N); } }
  };
  const lie = (t) => [0.05 * Math.sin(t * 5) * t, 0.03 * Math.sin(t * 8 + 1) * t];
  { const S = 24, o = pos.length / 3; for (let i = 0; i <= S; i++) { const t = i / S, [x, y] = lie(t), r = 0.006 * (1 - 0.6 * t); for (let k = 0; k < 4; k++) put(x + r * Math.cos(k * 1.5708), y + r * Math.sin(k * 1.5708), t - 0.5, t > 0.36 ? RED : CLEAR, 0.25, 0); } for (let i = 0; i < S; i++) for (let k = 0; k < 4; k++) { const a = o + i * 4 + k, b = o + i * 4 + (k + 1) % 4; idx.push(a, a + 4, b, b, a + 4, b + 4); } }
  put(0, 0, -0.52, RED, 0.1, 0);
  for (let i = 0; i < 7; i++) for (const s of [0, 1]) { const t = 0.03 + i * 0.045, g = Math.min(1, 0.45 + i * 0.12); pod(0, 0, t - 0.5, s * Math.PI + (i % 2) * 0.25, 0.062 * g, 0.03 * g, CLEAR, 0.75, -1); }
  for (let i = 0; i < 20; i++) { const t = 0.38 + 0.6 * i / 19, [x, y] = lie(t), h = Math.abs(Math.sin(i * 91.7) * 437.5) % 1; pod(x, y, t - 0.5, i * 2.4, 0.045 * (1.1 - 0.5 * t), 0.014, i % 3 ? CLEAR : RED, 0.35 + 0.65 * h, h); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); g.setAttribute('own', new THREE.Float32BufferAttribute(own, 4)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
