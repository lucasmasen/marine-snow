// The bodies of what passes in a fall (rush.js). Each is one length along z, nose at -z, middle at 0, in metres, and
// light: hundreds are drawn at once.
import * as THREE from '../vendor/three.module.js';
import { merge, paint } from './geo.js';

const col = (h) => new THREE.Color(h);
const key = (k) => (t) => { const x = Math.min(k.length - 1.0001, Math.max(0, t * (k.length - 1))), i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f); return k[i] + (k[i + 1] - k[i]) * s; };

// Rings along z. half(t) -> [half width, up, down]; tint(t, v, colour, a): v is 1 on the back, -1 on the belly.
export function hull(z0, z1, rings, seg, half, tint) {
  const pos = [], cols = [], idx = [], c = new THREE.Color();
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, [w, u, d, lift = 0] = half(t);
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a);
      pos.push(w * sn, lift + (cs > 0 ? u : d) * cs, z0 + t * (z1 - z0));
      tint(t, cs, c, a); cols.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < rings; i++) for (let k = 0; k < seg; k++) { const a = i * seg + k, b = i * seg + ((k + 1) % seg); idx.push(a, a + seg, b, b, a + seg, b + seg); }
  // both ends closed, a little rounded: no body is an open pipe
  for (const [i, out] of [[0, -1], [rings, 1]]) {
    const [w, u, d, lift = 0] = half(i / rings), n = pos.length / 3, r0 = i * seg;
    if (Math.min(w, u + d) < 1e-4) continue;
    pos.push(0, lift + (u - d) / 2, (i ? z1 : z0) + out * Math.min(w, (u + d) / 2) * 0.45);
    tint(i / rings, 0, c, Math.PI / 2); cols.push(c.r, c.g, c.b);
    for (let k = 0; k < seg; k++) { const a = r0 + k, b = r0 + ((k + 1) % seg); if (out < 0) idx.push(n, a, b); else idx.push(n, b, a); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// A body closed at the nose: blunt over the first `n` of its length.
const snout = (half, n) => (t) => half(t).map((v, i) => (i < 3 ? v * Math.sqrt(Math.min(1, t / n)) : v));
// Soft blotches over a body, -1..1: random values on a grid of nt by na, smoothed between, and joined up all the way round.
const blotch = (t, a, nt, na, k) => {
  const x = t * nt, y = (((a / (Math.PI * 2)) % 1) + 1) % 1 * na, i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  const h = (p, q) => { const n = Math.sin(p * 127.1 + (q % na) * 311.7 + k * 74.7) * 43758.5453; return (n - Math.floor(n)) * 2 - 1; };
  return (h(i, j) * (1 - su) + h(i + 1, j) * su) * (1 - sv) + (h(i, j + 1) * (1 - su) + h(i + 1, j + 1) * su) * sv;
};
// A flat fin from its outline, as a strip between its two edges: [[leading point, trailing point], ...] from root to tip.
export function fin(pairs, hex) {
  const pos = [], idx = [];
  for (const [a, b] of pairs) pos.push(...a, ...b);
  for (let i = 0; i < pairs.length - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return paint(g, hex);
}
const forked = (L, z, h, hex) => [1, -1].map((s) => fin([[[0, 0, z], [0, 0, z + 0.05 * L]], [[0, s * h * 0.5 * L, z + 0.07 * L], [0, s * h * 0.45 * L, z + 0.1 * L]], [[0, s * h * L, z + 0.15 * L], [0, s * h * L, z + 0.16 * L]]], hex));

function littleFish(L, w, h, back, side, belly, tailHex, rings = 6, seg = 6) {
  const W = key(w), H = key(h), B = col(back), S = col(side), U = col(belly);
  return merge([hull(-L / 2, L * 0.35, rings, seg, (t) => [W(t) * L, H(t) * L, H(t) * L * 1.05], (t, v, c) => { c.copy(v > 0.35 ? B : v < -0.5 ? U : S); if (t < 0.13 && Math.abs(v) < 0.5) c.multiplyScalar(0.25); }),
    ...forked(L, L * 0.33, 0.12, tailHex)]);
}
export const anchovy = (L) => littleFish(L, [0.012, 0.045, 0.052, 0.048, 0.036, 0.02, 0.008], [0.02, 0.07, 0.085, 0.082, 0.065, 0.04, 0.02], 0x1d3a44, 0xc9d6dc, 0xe8eef0, 0x5a6c72);
export const lanternfish = (L) => littleFish(L, [0.03, 0.058, 0.06, 0.05, 0.036, 0.02, 0.009], [0.05, 0.1, 0.108, 0.095, 0.07, 0.042, 0.024], 0x15181d, 0x8f9ba7, 0x4a525c, 0x2c3138);
export const hake = (L) => merge([littleFish(L, [0.02, 0.055, 0.062, 0.058, 0.042, 0.024, 0.01], [0.03, 0.075, 0.09, 0.085, 0.065, 0.04, 0.022], 0x3c4348, 0xa9b1b3, 0xd8dcd9, 0x3a4145, 9, 8),
  fin([[[0, 0.08 * L, -0.2 * L], [0, 0.08 * L, -0.08 * L]], [[0, 0.15 * L, -0.13 * L], [0, 0.1 * L, -0.07 * L]]], 0x43494d), fin([[[0, 0.075 * L, -0.02 * L], [0, 0.05 * L, 0.28 * L]], [[0, 0.13 * L, 0.04 * L], [0, 0.1 * L, 0.27 * L]]], 0x43494d)]);

// Armhook squid: a torpedo of a mantle, a broad diamond of fin at the tail end, a short head and a bunch of arms.
// It is drawn arms first (-z) and driven fins first (rush.js, back).
export function armhookSquid(L, rings = 7, seg = 8) {
  const R = col(0x7a3a34), D = col(0x431a1a), P = col(0xc9a294), eye = col(0x050505);
  const m = key([0.055, 0.075, 0.08, 0.078, 0.07, 0.055, 0.03, 0.004]);
  const skin = (t, v, c, a) => c.copy(R).lerp(D, 0.5 + 0.5 * Math.sin(t * 47 + Math.sin(a * 3) * 2)).lerp(P, v < -0.3 ? 0.55 : 0);
  const parts = [hull(-0.08 * L, 0.5 * L, rings, seg, (t) => [m(t) * L, m(t) * L * 0.95, m(t) * L * 0.95], skin)];
  parts.push(hull(-0.19 * L, -0.07 * L, 5, 10, (t) => { const w = 0.045 + 0.012 * Math.sin(t * Math.PI); return [w * L, w * L * 0.9, w * L * 0.9]; }, (t, v, c) => (t > 0.25 && t < 0.75 && Math.abs(v) < 0.42 ? c.copy(eye) : c.copy(R))));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.3, x = Math.cos(a), y = Math.sin(a), len = 0.27 + 0.03 * Math.sin(i * 2.1);
    parts.push(fin([[[x * 0.036 * L - y * 0.017 * L, y * 0.036 * L + x * 0.017 * L, -0.18 * L], [x * 0.036 * L + y * 0.017 * L, y * 0.036 * L - x * 0.017 * L, -0.18 * L]], [[x * 0.034 * L - y * 0.012 * L, y * 0.034 * L + x * 0.012 * L, (-0.18 - len * 0.55) * L], [x * 0.034 * L + y * 0.012 * L, y * 0.034 * L - x * 0.012 * L, (-0.18 - len * 0.55) * L]], [[x * 0.012 * L, y * 0.012 * L, (-0.18 - len) * L], [x * 0.014 * L, y * 0.014 * L, (-0.18 - len) * L]]], i % 2 ? 0x7d241d : 0x96352b));
  }
  for (const s of [1, -1]) parts.push(fin([[[s * 0.02 * L, 0.05 * L, 0.2 * L], [s * 0.004 * L, 0.012 * L, 0.5 * L]], [[s * 0.12 * L, 0.045 * L, 0.27 * L], [s * 0.1 * L, 0.03 * L, 0.42 * L]], [[s * 0.2 * L, 0.04 * L, 0.335 * L], [s * 0.2 * L, 0.04 * L, 0.35 * L]]], 0x8a2c24));
  return merge(parts);
}

export function blueWhale(L) {
  const wid = key([0.05, 0.062, 0.068, 0.071, 0.074, 0.07, 0.058, 0.043, 0.028, 0.016, 0.009]), up = key([0.02, 0.027, 0.036, 0.046, 0.052, 0.053, 0.048, 0.04, 0.03, 0.021, 0.014]), dn = key([0.03, 0.05, 0.064, 0.07, 0.07, 0.062, 0.05, 0.037, 0.026, 0.018, 0.012]);
  const A = col(0x54707f), B = col(0xb4cbd6), G = col(0x2c3f4c);
  const body = hull(-L / 2, L * 0.45, 76, 40, snout((t) => [wid(t) * L, up(t) * L, dn(t) * L], 0.06), (t, v, c, a) => {
    const m = blotch(t, a, 17, 9, 1) * 0.55 + blotch(t, a, 34, 18, 2) * 0.45;      // the mottling it is told apart by
    c.copy(A).lerp(B, Math.min(1, Math.max(0, 0.42 + m * 0.75 - v * 0.12)));
    if (t < 0.56 && v < -0.1) c.lerp(G, 0.6 * Math.min(1, (0.56 - t) * 8) * Math.min(1, (-0.1 - v) * 5) * Math.pow(0.5 + 0.5 * Math.cos(a * 40), 3));      // the pleats of the throat
    if (Math.abs(t - 0.2) < 0.012 && Math.abs(v + 0.05) < 0.12) c.multiplyScalar(0.15);          // the eye
  });
  const z = L * 0.43, F = 0x6f8a97, parts = [body];
  for (const s of [1, -1]) {
    parts.push(fin([[[0, 0, z - L * 0.075], [0, 0, z + L * 0.03]], [[s * L * 0.022, 0, z - L * 0.04], [s * L * 0.02, 0, z + L * 0.038]], [[s * L * 0.06, 0, z - L * 0.005], [s * L * 0.06, 0, z + L * 0.052]], [[s * L * 0.1, 0, z + L * 0.034], [s * L * 0.1, 0, z + L * 0.064]], [[s * L * 0.125, 0, z + L * 0.066], [s * L * 0.125, 0, z + L * 0.07]]], F));
    parts.push(fin([[[s * L * 0.06, -L * 0.03, -L * 0.245], [s * L * 0.062, -L * 0.032, -L * 0.195]], [[s * L * 0.1, -L * 0.05, -L * 0.215], [s * L * 0.098, -L * 0.05, -L * 0.165]], [[s * L * 0.14, -L * 0.068, -L * 0.165], [s * L * 0.136, -L * 0.066, -L * 0.135]], [[s * L * 0.158, -L * 0.076, -L * 0.13], [s * L * 0.157, -L * 0.076, -L * 0.126]]], F));
  }
  parts.push(fin([[[0, L * 0.034, L * 0.235], [0, L * 0.026, L * 0.285]], [[0, L * 0.05, L * 0.265], [0, L * 0.044, L * 0.282]]], F));
  return merge(parts);
}

export function spermWhale(L) {
  // a third of it is head: square in front, and the narrow jaw slung underneath
  const wid = key([0.05, 0.075, 0.08, 0.082, 0.088, 0.085, 0.07, 0.05, 0.03, 0.016, 0.009]), up = key([0.075, 0.098, 0.1, 0.095, 0.09, 0.088, 0.078, 0.064, 0.042, 0.026, 0.016]), dn = key([0.045, 0.06, 0.066, 0.082, 0.098, 0.096, 0.08, 0.058, 0.036, 0.022, 0.014]);
  const A = col(0x2a2321), B = col(0x40352f), S = col(0x9a8c80);
  const body = hull(-L / 2, L * 0.44, 50, 32, snout((t) => [wid(t) * L, up(t) * L, dn(t) * L], 0.035), (t, v, c, a) => {
    const wr = t > 0.36 ? Math.pow(0.5 + 0.5 * Math.sin(a * 22 + Math.sin(t * 40) * 1.4 + t * 9), 2) * 0.5 : 0;      // skin wrinkled like a prune behind the head
    c.copy(B).lerp(A, wr + 0.3 * Math.max(0, v));
    if (t < 0.3) c.lerp(S, 0.7 * Math.pow(Math.max(0, Math.sin(t * 173 + a * 7) * Math.sin(a * 17 - t * 90)), 6));   // old scars of squid on the brow
    if (Math.abs(t - 0.3) < 0.01 && Math.abs(v + 0.35) < 0.09) c.multiplyScalar(0.12);
  });
  const jaw = hull(-L * 0.44, -L * 0.2, 10, 10, (t) => [0.012 * L * (0.6 + t * 1.6), 0.012 * L, 0.014 * L, (-0.068 - 0.002 * t) * L], (t, v, c) => c.set(0x51473f));
  const z = L * 0.42, F = 0x3f3d3c, parts = [body, jaw];
  for (const s of [1, -1]) {
    parts.push(fin([[[0, 0, z - L * 0.08], [0, 0, z + L * 0.035]], [[s * L * 0.025, 0, z - L * 0.035], [s * L * 0.025, 0, z + L * 0.045]], [[s * L * 0.07, 0, z + L * 0.01], [s * L * 0.07, 0, z + L * 0.062]], [[s * L * 0.135, 0, z + L * 0.06], [s * L * 0.13, 0, z + L * 0.072]]], F));
    parts.push(fin([[[s * L * 0.078, -L * 0.055, -L * 0.14], [s * L * 0.078, -L * 0.055, -L * 0.085]], [[s * L * 0.125, -L * 0.085, -L * 0.115], [s * L * 0.122, -L * 0.083, -L * 0.06]], [[s * L * 0.145, -L * 0.098, -L * 0.085], [s * L * 0.142, -L * 0.096, -L * 0.065]]], F));
  }
  parts.push(fin([[[0, L * 0.07, L * 0.13], [0, L * 0.055, L * 0.24]], [[0, L * 0.095, L * 0.19], [0, L * 0.075, L * 0.225]]], F));
  return merge(parts);
}

// Baird's beaked whale: a long slim body, a round forehead over a beak like a dolphin's, a small fin far back, and the
// long pale scratches the males give each other.
export function bairdsWhale(L) {
  const wid = key([0.01, 0.016, 0.044, 0.058, 0.066, 0.068, 0.063, 0.05, 0.033, 0.017, 0.008]), up = key([0.008, 0.012, 0.052, 0.058, 0.06, 0.062, 0.06, 0.05, 0.036, 0.022, 0.013]), dn = key([0.01, 0.018, 0.034, 0.052, 0.064, 0.068, 0.062, 0.048, 0.032, 0.02, 0.012]);
  const A = col(0x46433f), B = col(0x67615a), S = col(0xb4aca2);
  const body = hull(-L / 2, L * 0.44, 44, 26, snout((t) => [wid(t) * L, up(t) * L, dn(t) * L], 0.03), (t, v, c, a) => {
    c.copy(B).lerp(A, 0.5 + 0.5 * v);
    if (v > -0.3) c.lerp(S, 0.75 * Math.pow(Math.max(0, Math.sin(t * 58 + a * 11) * Math.sin(a * 5 - t * 23)), 14));
    if (Math.abs(t - 0.19) < 0.014 && Math.abs(v + 0.05) < 0.14) c.multiplyScalar(0.12);
  });
  const z = L * 0.42, F = 0x484440, parts = [body];
  for (const s of [1, -1]) {
    parts.push(fin([[[0, 0, z - L * 0.08], [0, 0, z + L * 0.035]], [[s * L * 0.025, 0, z - L * 0.035], [s * L * 0.025, 0, z + L * 0.045]], [[s * L * 0.07, 0, z + L * 0.012], [s * L * 0.07, 0, z + L * 0.055]], [[s * L * 0.13, 0, z + L * 0.055], [s * L * 0.127, 0, z + L * 0.066]]], F));
    parts.push(fin([[[s * L * 0.055, -L * 0.04, -L * 0.235], [s * L * 0.055, -L * 0.04, -L * 0.19]], [[s * L * 0.09, -L * 0.066, -L * 0.2], [s * L * 0.088, -L * 0.064, -L * 0.155]], [[s * L * 0.105, -L * 0.076, -L * 0.165], [s * L * 0.103, -L * 0.075, -L * 0.15]]], F));
  }
  parts.push(fin([[[0, L * 0.05, L * 0.17], [0, L * 0.036, L * 0.25]], [[0, L * 0.085, L * 0.215], [0, L * 0.066, L * 0.243]]], F));
  return merge(parts);
}

// Giant phantom jelly: a bell a metre and more across, like a wide soft hat, and four ribbon arms many times as long.
export function phantomJelly(L) {
  const R = key([0.03, 0.27, 0.42, 0.5, 0.56, 0.6, 0.58]), D = col(0x4d0a12), P = col(0x96141f), parts = [];
  parts.push(hull(-L / 2, -L / 2 + 0.62, 14, 30, (t) => [R(t), R(t), R(t)], (t, v, c, a) => c.copy(P).lerp(D, 0.35 + 0.4 * t + 0.2 * Math.sin(a * 16))));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.5, N = 34, len = L - 0.55 - (i % 2) * 0.9, pairs = [];
    for (let k = 0; k <= N; k++) {
      const t = k / N, w = (0.05 + 0.17 * Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.12))) * (1 - t * 0.55), tw = a + t * 5.5 + i, r = 0.12 + 0.16 * t;
      const x = Math.cos(a) * r + 0.17 * t * Math.sin(t * 9 + i * 1.7), y = Math.sin(a) * r + 0.17 * t * Math.cos(t * 7 + i * 2.3), z = -L / 2 + 0.5 + t * len;
      pairs.push([[x - Math.cos(tw) * w, y - Math.sin(tw) * w, z], [x + Math.cos(tw) * w, y + Math.sin(tw) * w, z]]);
    }
    parts.push(fin(pairs, i % 2 ? 0x7a0f1a : 0x8c1622));
  }
  return merge(parts);
}

// Balloon worm: a worm that has given up looking like one. A clear bag of jelly, its green gut showing through, a tuft in front.
export const balloonWorm = (L) => {
  const J = col(0x1a211b), G = col(0x173306), r = key([0.05, 0.2, 0.25, 0.25, 0.22, 0.15, 0.03]);
  return hull(-L / 2, L / 2, 7, 7, (t) => [r(t) * L, r(t) * L, r(t) * L], (t, v, c) => c.copy(J).lerp(G, t > 0.2 && t < 0.75 && v < 0.2 ? 0.7 : t < 0.1 ? 0.5 : 0)).toNonIndexed();
};

// Gossamer worm: a clear ribbon of a worm rowing with two rows of paddles, two long whiskers swept back from the head.
export function gossamerWorm(L) {
  const J = col(0xd9c3b4), O = col(0xc8743c), w = key([0.02, 0.035, 0.036, 0.032, 0.024, 0.014, 0.005]), parts = [];
  parts.push(hull(-L / 2, L / 2, 18, 6, (t) => [w(t) * L, w(t) * L * 0.6, w(t) * L * 0.6], (t, v, c) => c.copy(J).lerp(O, Math.abs(v) < 0.3 ? 0.45 : 0)));
  for (let i = 0; i < 17; i++) for (const s of [1, -1]) {
    const t = 0.07 + i * 0.05, z = (t - 0.5) * L, h = (0.1 - 0.07 * t) * L, a = w(t) * L * 0.8;
    parts.push(fin([[[s * a, 0, z - 0.008 * L], [s * a, 0, z + 0.008 * L]], [[s * (a + h * 0.6), -0.012 * L, z + 0.004 * L], [s * (a + h * 0.6), -0.012 * L, z + 0.024 * L]], [[s * (a + h), -0.02 * L, z + 0.022 * L], [s * (a + h), -0.02 * L, z + 0.026 * L]]], i % 2 ? 0xd2a283 : 0xdcb79c));
  }
  for (const s of [1, -1]) parts.push(fin([[[s * 0.02 * L, 0, -0.47 * L], [s * 0.02 * L, 0, -0.46 * L]], [[s * 0.17 * L, 0.01 * L, -0.38 * L], [s * 0.17 * L, 0.01 * L, -0.374 * L]], [[s * 0.2 * L, 0.02 * L, -0.05 * L], [s * 0.2 * L, 0.02 * L, -0.047 * L]]], 0xe6d3c4));
  return merge(parts);
}

// California sea lion: a sleek spindle, a dog's head on a long neck, two great front flippers it flies with, and the hind
// pair trailing together.
export function seaLion(L) {
  const wid = key([0.02, 0.05, 0.062, 0.058, 0.085, 0.108, 0.112, 0.1, 0.08, 0.055, 0.026]), up = key([0.022, 0.05, 0.062, 0.06, 0.085, 0.1, 0.1, 0.088, 0.07, 0.048, 0.022]), dn = key([0.022, 0.042, 0.052, 0.062, 0.095, 0.115, 0.115, 0.098, 0.074, 0.05, 0.022]);
  const A = col(0x3d2d22), B = col(0x6b523f), N = col(0x0c0a09);
  const body = hull(-L / 2, L * 0.4, 26, 16, (t) => [wid(t) * L, up(t) * L, dn(t) * L], (t, v, c) => { c.copy(A).lerp(B, 0.35 - v * 0.35); if (t < 0.03) c.copy(N); if (Math.abs(t - 0.11) < 0.018 && Math.abs(v - 0.15) < 0.25) c.copy(N); });
  const F = 0x2c211a, parts = [body];
  for (const s of [1, -1]) {
    parts.push(fin([[[s * L * 0.08, -L * 0.05, -L * 0.13], [s * L * 0.085, -L * 0.055, L * 0.0]], [[s * L * 0.19, -L * 0.1, -L * 0.08], [s * L * 0.17, -L * 0.095, L * 0.05]], [[s * L * 0.28, -L * 0.13, L * 0.01], [s * L * 0.25, -L * 0.125, L * 0.09]], [[s * L * 0.32, -L * 0.14, L * 0.09], [s * L * 0.31, -L * 0.14, L * 0.12]]], F));
    parts.push(fin([[[s * L * 0.012, 0, L * 0.37], [s * L * 0.04, 0, L * 0.38]], [[s * L * 0.03, 0, L * 0.45], [s * L * 0.075, 0, L * 0.44]], [[s * L * 0.05, 0, L * 0.5], [s * L * 0.085, 0, L * 0.49]]], F));
  }
  return merge(parts);
}
