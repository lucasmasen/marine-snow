// What every body that goes past in the falls (passers.js) is made with.
import * as THREE from '../vendor/three.module.js';
import { paint } from './geo.js';

export const col = (h) => new THREE.Color(h);
export const key = (k) => (t) => { const x = Math.min(k.length - 1.0001, Math.max(0, t * (k.length - 1))), i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f); return k[i] + (k[i + 1] - k[i]) * s; };

// Rings along z. half(t) -> [half width, up, down]; tint(t, v, colour, a): v is 1 on the back, -1 on the belly.
// warp: where along the body the rings go, when a head wants more of them than a tail.
export function hull(z0, z1, rings, seg, half, tint, warp = (t) => t) {
  const pos = [], cols = [], idx = [], c = new THREE.Color();
  for (let i = 0; i <= rings; i++) {
    const t = warp(i / rings), [w, u, d, lift = 0] = half(t);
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
export const snout = (half, n) => (t) => half(t).map((v, i) => (i < 3 ? v * Math.sqrt(Math.min(1, t / n)) : v));
// Soft blotches over a body, -1..1: random values on a grid of nt by na, smoothed between, and joined up all the way round.
export const blotch = (t, a, nt, na, k) => {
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
