// Passing the window in the falls: the blue shark and the viperfish.
import * as THREE from '../vendor/three.module.js';
import { merge, paint, tubeAlong } from './geo.js';
import { col, hull, snout, fin } from './hull.js';

// A curve through values that does not pause at each of them, as key does: a long bare flank shows every pause as a step.
export const flow = (k) => (t) => {
  const x = Math.min(k.length - 1.0001, Math.max(0, t * (k.length - 1))), i = Math.floor(x), f = x - i, a = k[Math.max(0, i - 1)], b = k[i], c = k[i + 1], d = k[Math.min(k.length - 1, i + 2)];
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
};
// A fin with some thickness to it, for one that comes close: both edges are curved through the pairs ([leading, trailing],
// root to tip), it is thickest a third of the way back, and it closes at the tip. (The root is open: it goes inside the
// body.) th: half that thickness at the root. tint(s, q, side, colour):
// s runs root to tip, q leading to trailing edge, side is 1 or -1.
export function vane(pairs, th, tint, along = 10, across = 5) {
  const V = (p) => new THREE.Vector3(...p), E = [0, 1].map((e) => new THREE.CatmullRomCurve3(pairs.map((p) => V(p[e])))), m = across * 2;
  const [r0, r1] = pairs[0].map(V), n = V(pairs[pairs.length - 1][0]).sub(r0).cross(r1.sub(r0)).normalize();
  const pos = [], cols = [], idx = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i <= along; i++) {
    const s = i / along; E[0].getPoint(s, a); E[1].getPoint(s, b);
    for (let j = 0; j < m; j++) {
      const side = j < across ? 1 : -1, q = (1 - Math.cos(((j < across ? j : m - j) / across) * Math.PI)) / 2, h = side * th * (1 - 0.8 * s) * Math.sqrt(1 - s ** 6) * 2.6 * Math.sqrt(q) * (1 - q);
      pos.push(a.x + (b.x - a.x) * q + n.x * h, a.y + (b.y - a.y) * q + n.y * h, a.z + (b.z - a.z) * q + n.z * h);
      tint(s, q, side, c); cols.push(c.r, c.g, c.b);
      if (i < along) { const k = i * m + j, l = i * m + ((j + 1) % m); idx.push(k, l, k + m, l, l + m, k + m); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
export const ball = (x, y, z, r, hex, flat = 1, seg = 10) => paint(new THREE.SphereGeometry(r, seg, seg - 2).scale(flat, 1, 1).translate(x, y, z), hex);
export const step = (v, a, b) => { const x = Math.min(1, Math.max(0, (v - a) / (b - a))); return x * x * (3 - 2 * x); };

// Blue shark: long and thin, a cone of a snout, a great dark eye, and pectoral fins held out like the wings of a glider.
// The fin on its back stands well behind them. Indigo above, bright blue along the side, white below.
export function blueShark(L) {
  const wid = flow([0.008, 0.026, 0.037, 0.043, 0.046, 0.046, 0.043, 0.037, 0.029, 0.02, 0.011, 0.004]), up = flow([0.007, 0.022, 0.034, 0.042, 0.047, 0.049, 0.047, 0.042, 0.035, 0.027, 0.017, 0.007]), dn = flow([0.006, 0.015, 0.029, 0.041, 0.049, 0.05, 0.047, 0.041, 0.033, 0.025, 0.015, 0.006]);
  const I = col(0x0c2458), B = col(0x1456ac), U = col(0x565f63), D = col(0x0a1128), long = 0.77;
  const half = snout((t) => [wid(t) * L, up(t) * L, dn(t) * L], 0.04), parts = [];
  parts.push(hull(-L / 2, (long - 0.5) * L, 44, 28, half, (t, v, c) => c.copy(U).lerp(B, step(v, -0.5, -0.12)).lerp(I, Math.max(step(v, 0.1, 0.75), step(t, 0.84, 0.97)))));
  // a point on the skin, a of the way along the shark, at angle a round from its back
  const skin = (x, a) => { const [w, u, d] = half(x / long), cs = Math.cos(a), o = 0.0012 * L; return [(w + o) * Math.sin(a), ((cs > 0 ? u : d) + o) * cs, (x - 0.5) * L]; };
  const mouth = [];
  for (let k = -6; k <= 6; k++) { const q = k / 6, x = 0.068 + 0.03 * q * q; mouth.push([skin(x, Math.PI + q), skin(x + 0.005 * (1.1 - q * q), Math.PI + q)]); }
  parts.push(fin(mouth, 0x2b1a20));
  const top = (s, q, side, c) => c.copy(I).lerp(B, 0.35 * (1 - s)).lerp(D, 0.5 * s);
  for (const s of [1, -1]) {
    for (let i = 0; i < 5; i++) { const slit = []; for (let k = 0; k <= 4; k++) { const a = s * (1.2 + k * 0.17), x = 0.172 + i * 0.0095 + 0.004 * Math.sin(k * 0.8); slit.push([skin(x, a), skin(x + 0.0028 * Math.sin((k + 0.4) * 0.65), a)]); } parts.push(fin(slit, 0x101c38)); }
    const [ex, ey, ez] = skin(0.078, s * 1.42);
    parts.push(ball(ex * 0.93, ey, ez, 0.0105 * L, 0x66727a, 0.4), ball(ex * 0.96, ey, ez, 0.0088 * L, 0x07090d, 0.55));
    parts.push(vane([[[s * 0.03, -0.02, -0.282], [s * 0.03, -0.024, -0.21]], [[s * 0.092, -0.027, -0.262], [s * 0.086, -0.03, -0.205]], [[s * 0.158, -0.036, -0.229], [s * 0.15, -0.038, -0.186]], [[s * 0.215, -0.046, -0.188], [s * 0.207, -0.047, -0.158]], [[s * 0.243, -0.053, -0.15], [s * 0.24, -0.053, -0.143]]].map((p) => p.map((v) => v.map((n) => n * L))), 0.0065 * L,
      (t, q, side, c) => (side * s < 0 ? top(t, q, side, c) : c.copy(U).lerp(D, 0.6 * step(t, 0.6, 1) + 0.25 * step(q, 0.8, 1))), 14, 5));
    parts.push(vane([[[s * 0.015, -0.03, -0.01], [s * 0.012, -0.03, 0.035]], [[s * 0.04, -0.042, 0.012], [s * 0.036, -0.043, 0.042]], [[s * 0.055, -0.049, 0.038], [s * 0.054, -0.049, 0.048]]].map((p) => p.map((v) => v.map((n) => n * L))), 0.003 * L, (t, q, side, c) => (side * s < 0 ? c.copy(B) : c.copy(U)), 6, 3));
  }
  const up1 = (pairs, th, a = 8, w = 4) => parts.push(vane(pairs.map((p) => p.map(([y, z]) => [0, y * L, z * L])), th * L, top, a, w));
  up1([[[0.036, -0.13], [0.036, -0.045]], [[0.068, -0.103], [0.058, -0.046]], [[0.096, -0.066], [0.088, -0.041]], [[0.108, -0.038], [0.106, -0.032]]], 0.005, 10);      // the fin on its back
  up1([[[0.022, 0.125], [0.02, 0.165]], [[0.037, 0.148], [0.031, 0.17]], [[0.044, 0.172], [0.041, 0.178]]], 0.002, 6, 3);
  up1([[[-0.018, 0.125], [-0.016, 0.165]], [[-0.035, 0.15], [-0.029, 0.172]], [[-0.043, 0.178], [-0.04, 0.184]]], 0.002, 6, 3);
  up1([[[0.013, 0.225], [-0.01, 0.275]], [[0.05, 0.292], [0.014, 0.318]], [[0.088, 0.368], [0.056, 0.388]], [[0.122, 0.44], [0.1, 0.455]], [[0.142, 0.492], [0.138, 0.498]]], 0.007, 14);      // the long upper lobe of the tail
  up1([[[-0.008, 0.235], [0.012, 0.29]], [[-0.045, 0.288], [-0.018, 0.312]], [[-0.082, 0.33], [-0.068, 0.337]], [[-0.1, 0.353], [-0.098, 0.355]]], 0.005, 9);
  return merge(parts);
}

// Pacific viperfish: silver, deepest at the head and thinner all the way back, the jaw hung open and two fangs from its
// tip that rise in front of the face to past the eyes. One ray of the fin on its back is a long thread. Two rows of
// small blue lights run along the belly.
export function viperfish(L) {
  const up = flow([0.012, 0.05, 0.056, 0.051, 0.045, 0.039, 0.033, 0.028, 0.023, 0.018, 0.012]), dn = flow([0.006, 0.032, 0.064, 0.058, 0.049, 0.041, 0.034, 0.027, 0.021, 0.015, 0.01]), wid = flow([0.013, 0.027, 0.033, 0.031, 0.028, 0.024, 0.02, 0.016, 0.012, 0.008, 0.004]);
  const K = col(0x1c272d), A = col(0x4a5c64), G = col(0x2a3c44), M = col(0x12080b), F = col(0x1c2428), long = 0.9, z0 = -0.48, parts = [];
  const half = snout((t) => [wid(t) * L, up(t) * L, dn(t) * L], 0.03);
  parts.push(hull(z0 * L, (z0 + long) * L, 60, 24, half, (t, v, c, a) => {
    c.copy(A).lerp(K, step(v, 0.45, 0.95)).lerp(G, 0.5 * step(v, -0.2, -0.9));
    if (t > 0.21) c.multiplyScalar(0.72 + 0.4 * Math.cos(t * 94) * Math.cos(a * 6));      // big six-sided scales, in rows
    if (Math.abs(t - 0.2 - 0.02 * v * v) < 0.009 && v < 0.6) c.lerp(K, 0.7);      // the edge of the gill cover
    if (t < 0.14 && v < -0.35) c.lerp(M, 0.85);      // the roof of the mouth
  }));
  // the lower jaw, longer than the upper, let down on its hinge
  parts.push(hull(-0.507 * L, -0.31 * L, 12, 12, snout((t) => [(0.011 + 0.017 * t) * L, (0.007 + 0.01 * t) * L, (0.009 + 0.012 * t) * L, (-0.09 + 0.045 * t) * L], 0.12), (t, v, c) => c.copy(A).lerp(G, 0.4).lerp(M, 0.9 * step(v, 0.2, 0.5))));
  const line = (pts, r, n, sides, hex, thin = 0.88) => parts.push(paint(tubeAlong(new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x * L, y * L, z * L))).getPoints(n), (t) => r * L * (1 - thin * t * t), sides), hex));
  const tooth = (pts, r, n = 5) => line(pts, r, n, 5, 0x4a5355);
  const skin = (t, a) => { const [w, u, d] = half(t), cs = Math.cos(a); return [w * Math.sin(a), (cs > 0 ? u : d) * cs, (z0 + long * t) * L]; };
  for (const s of [1, -1]) {
    tooth([[s * 0.009, -0.088, -0.496], [s * 0.016, -0.055, -0.51], [s * 0.021, -0.02, -0.505], [s * 0.024, 0.014, -0.488], [s * 0.025, 0.044, -0.462]], 0.0052, 10);
    for (const [z, h, r] of [[-0.472, 0.036, 0.0036], [-0.45, 0.048, 0.0036], [-0.43, 0.026, 0.0027], [-0.412, 0.02, 0.0024]]) { const y = 0.004 - half((z - z0) / long)[2] / L; tooth([[s * 0.012, y, z], [s * 0.019, y - h * 0.6, z - 0.003], [s * 0.017, y - h, z + 0.004]], r); }
    for (const [z, h] of [[-0.468, 0.024], [-0.445, 0.028], [-0.422, 0.02]]) tooth([[s * 0.015, -0.08, z], [s * 0.019, -0.08 + h * 0.6, z - 0.002], [s * 0.017, -0.08 + h, z + 0.004]], 0.0026);
    parts.push(ball(s * 0.019 * L, 0.021 * L, -0.42 * L, 0.022 * L, 0x41646b, 0.5), ball(s * 0.0262 * L, 0.021 * L, -0.4205 * L, 0.0158 * L, 0x050608, 0.45));
    for (let i = 0; i < 21; i++) { const [x, y, z] = skin(0.2 + i * 0.037, s * 2.6); parts.push(ball(x, y, z, 0.0064 * L * (1 - i * 0.02), 0x2a80f0, 1, 5)); }
    parts.push(ball(s * 0.026 * L, -0.008 * L, -0.405 * L, 0.0064 * L, 0x2a80f0, 1, 5));      // and one below each eye
    const web = (pairs, a = 7) => parts.push(vane(pairs.map((p) => p.map(([x, y, z]) => [s * x * L, y * L, z * L])), 0.003 * L, (t, q, side, c) => c.copy(F).lerp(K, 0.5 * t), a, 3));
    web([[[0.02, -0.04, -0.29], [0.02, -0.048, -0.272]], [[0.05, -0.058, -0.255], [0.043, -0.07, -0.238]], [[0.07, -0.073, -0.205], [0.062, -0.079, -0.202]]]);
    web([[[0.012, -0.036, -0.12], [0.01, -0.036, -0.1]], [[0.034, -0.066, -0.075], [0.024, -0.066, -0.055]], [[0.045, -0.088, -0.01], [0.038, -0.086, -0.006]]]);
  }
  const mid = (pairs, a = 7) => parts.push(vane(pairs.map((p) => p.map(([y, z]) => [0, y * L, z * L])), 0.0018 * L, (t, q, side, c) => c.copy(F).lerp(K, 0.5 * t), a, 3));
  line([[0, 0.045, -0.262], [0, 0.11, -0.25], [0, 0.16, -0.205], [0, 0.188, -0.13], [0, 0.192, -0.04], [0, 0.178, 0.04]], 0.0058, 16, 4, 0x2c363b, 0.35);      // the thread
  parts.push(ball(0, 0.177 * L, 0.044 * L, 0.0085 * L, 0x4a7fa8, 1, 6));
  mid([[[0.044, -0.255], [0.04, -0.2]], [[0.08, -0.23], [0.07, -0.192]], [[0.106, -0.192], [0.095, -0.178]]]);
  mid([[[0.016, 0.31], [0.013, 0.335]], [[0.036, 0.34], [0.03, 0.352]]], 4);
  mid([[[-0.013, 0.3], [-0.009, 0.375]], [[-0.04, 0.33], [-0.026, 0.38]], [[-0.05, 0.352], [-0.038, 0.385]]]);
  mid([[[0.012, 0.395], [-0.002, 0.428]], [[0.034, 0.445], [0.018, 0.452]], [[0.05, 0.49], [0.046, 0.492]]]);
  mid([[[-0.01, 0.395], [0.002, 0.428]], [[-0.036, 0.445], [-0.02, 0.452]], [[-0.056, 0.495], [-0.05, 0.497]]]);
  return merge(parts);
}
