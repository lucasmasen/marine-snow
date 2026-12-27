// Passing the window in the falls: the dolphins.
import * as THREE from '../vendor/three.module.js';
import { merge } from './geo.js';
import { col, hull, blotch, fin } from './hull.js';

// --- Dolphins. Their markings are what they are told apart by, so the body is built along them: its lines run where the
// colour changes, and a stripe has a clean edge at a tenth of the corners an even mesh would need.
// A smooth curve through [x, value] points that never overshoots them: no lumps between the stations of a profile.
const curve = (k) => {
  const n = k.length, g = k.slice(1).map((p, i) => (p[1] - k[i][1]) / (p[0] - k[i][0]));
  const m = k.map((_, i) => (!i ? g[0] : i === n - 1 ? g[n - 2] : g[i - 1] * g[i] <= 0 ? 0 : (2 * g[i - 1] * g[i]) / (g[i - 1] + g[i])));
  return (x) => {
    let i = 0; while (i < n - 2 && x > k[i + 1][0]) i++;
    const h = k[i + 1][0] - k[i][0], u = Math.min(1, Math.max(0, (x - k[i][0]) / h)), v = 1 - u;
    return v * v * ((1 + 2 * u) * k[i][1] + u * h * m[i]) + u * u * ((3 - 2 * u) * k[i + 1][1] - v * h * m[i + 1]);
  };
};
// The skin of a body from its profile [[s, top, bottom, half width], ...] in lengths: (s, a) -> a point in metres, s from
// the nose, a from the back (0) round to the belly (PI). dent(s, a): how far the skin is pressed in there.
const skinOf = (L, prof, dent = () => 0) => {
  const [T, B, W] = [1, 2, 3].map((j) => curve(prof.map((p) => [p[0], p[j]])));
  return (s, a, out = 0) => {
    const t = T(s), b = B(s), y0 = t * 0.45 + b * 0.55, c = Math.cos(a), d = 1 - dent(s, a);
    return [(W(s) * d * L + out) * Math.sin(a), y0 * L + ((c > 0 ? t - y0 : y0 - b) * d * L + out) * c, (s - 0.5) * L];
  };
};
// Rings at the stations given, each through the angles lines(s) down one side and up the other. tint(s, j, c, a): j is the line.
function sleek(skin, stations, lines, tint) {
  const pos = [], cols = [], idx = [], c = new THREE.Color(), n = lines(0).length, m = 2 * n - 2, last = stations.length - 1;
  for (const s of stations) { const A = lines(s); for (let k = 0; k < m; k++) { const j = k < n ? k : m - k, a = k < n ? A[j] : -A[j]; pos.push(...skin(s, a)); tint(s, j, c, a); cols.push(c.r, c.g, c.b); } }
  for (let i = 0; i < last; i++) for (let k = 0; k < m; k++) { const a = i * m + k, b = i * m + ((k + 1) % m); idx.push(a, a + m, b, b, a + m, b + m); }
  for (const i of [0, last]) {      // both ends closed
    const r = i * m, e = pos.length / 3, h = r + n - 1;
    for (const l of [pos, cols]) for (let x = 0; x < 3; x++) l.push((l[r * 3 + x] + l[h * 3 + x]) / 2);
    for (let k = 0; k < m; k++) { const a = r + k, b = r + ((k + 1) % m); if (i) idx.push(e, b, a); else idx.push(e, a, b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// A fin with a thickness, its front edge round and its back edge sharp. rows: [front point, back point] from root to tip;
// face: the way its flat side looks; tint(u, q, c): u from root to tip, q from the front edge to the back one.
const CHORD = [0, 0.07, 0.24, 0.36, 0.68, 1];
function blade(rows, face, thick, tint) {
  const pos = [], cols = [], idx = [], c = new THREE.Color(), m = CHORD.length * 2 - 2;
  rows.forEach(([a, b], i) => {
    const w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * thick;
    for (let k = 0; k < m; k++) {
      const q = CHORD[k < CHORD.length ? k : m - k], h = (k < CHORD.length ? 1 : -1) * w * 2.6 * Math.sqrt(q) * (1 - q);
      for (let x = 0; x < 3; x++) pos.push(a[x] + (b[x] - a[x]) * q + face[x] * h);
      tint(i / (rows.length - 1), q, c); cols.push(c.r, c.g, c.b);
    }
  });
  for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < m; k++) { const a = i * m + k, b = i * m + ((k + 1) % m); idx.push(a, a + m, b, b, a + m, b + m); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// A line on a skin, a scratch or a mouth: a narrow ribbon a hair above it, through points (s, a), thinning to nothing at both ends.
const mark = (skin, L, pts, w, hex) => fin(pts.map(([s, a], i) => {
  const p = skin(s, a, 0.0007 * L), [f, g] = [pts[Math.max(0, i - 1)], pts[Math.min(pts.length - 1, i + 1)]].map((q) => skin(...q, 0.0007 * L));
  const d = new THREE.Vector3(...g).sub(new THREE.Vector3(...f)), o = new THREE.Vector3(p[0], p[1] - skin(s, Math.PI / 2)[1], 0), e = d.cross(o).normalize().multiplyScalar(w * L * Math.sin(Math.PI * (0.06 + 0.88 * i / (pts.length - 1))));
  return [[p[0] + e.x, p[1] + e.y, p[2] + e.z], [p[0] - e.x, p[1] - e.y, p[2] - e.z]];
}), hex);
// Flippers from the skin at (s, a), rows [out, front, back] in lengths; and the flukes, level, with the notch between them.
const paddles = (L, skin, a, rows, dir, tint) => [1, -1].map((x) => {
  const o = skin((rows[0][1] + rows[0][2]) / 2, a), at = (u, s) => [x * (o[0] + u * dir[0] * L), o[1] + u * dir[1] * L, (s - 0.5) * L];
  return blade(rows.map(([u, f, b]) => [at(u, f), at(u, b)]), [x * -dir[1], dir[0], 0], 0.07, tint);
});
const flukes = (L, y, rows, tint) => [1, -1].map((x) => blade(rows.map(([u, f, b]) => [[x * u * L, y * L, (f - 0.5) * L], [x * u * L, y * L, (b - 0.5) * L]]), [0, 1, 0], 0.06, tint));

// Pacific white-sided dolphin: hardly any beak, a fin like a hook, black in front and grey behind, and the pale 'suspenders'
// that run from its brow past the fin and widen into the grey of its flank.
export function whiteSided(L) {
  const skin = skinOf(L, [[0, -0.016, -0.026, 0.007], [0.008, -0.009, -0.036, 0.017], [0.026, -0.002, -0.044, 0.025], [0.036, 0.01, -0.047, 0.031], [0.05, 0.034, -0.052, 0.041], [0.075, 0.056, -0.059, 0.054], [0.12, 0.071, -0.069, 0.067], [0.2, 0.083, -0.081, 0.08], [0.3, 0.094, -0.093, 0.092], [0.4, 0.098, -0.097, 0.096], [0.5, 0.093, -0.091, 0.088], [0.6, 0.079, -0.074, 0.071], [0.7, 0.061, -0.053, 0.049], [0.8, 0.043, -0.033, 0.028], [0.88, 0.029, -0.02, 0.015], [0.94, 0.016, -0.01, 0.009], [0.975, 0.006, -0.003, 0.005]]);
  const K = col(0x2b3036), G = col(0x7d878d), S = col(0xb4bcc0), U = col(0xd6dbda), D = Math.PI / 180;
  const up = curve([[0, 60], [0.06, 48], [0.1, 42], [0.2, 36], [0.35, 31], [0.5, 27], [0.58, 29], [0.66, 37], [0.74, 44], [0.8, 36], [0.86, 32], [0.93, 45], [0.98, 80]]);      // the stripe's upper edge
  const wide = curve([[0, 4], [0.06, 9], [0.12, 9], [0.3, 6], [0.5, 7], [0.6, 11], [0.68, 17], [0.75, 22], [0.82, 30], [1, 30]]);
  const grey = curve([[0, 70], [0.06, 66], [0.12, 62], [0.22, 57], [0.33, 56], [0.41, 64], [0.47, 82], [0.53, 108], [0.575, 116], [0.62, 104], [0.67, 80], [0.72, 64], [0.77, 60], [1, 70]]);      // the top of the grey: chest patch, then flank patch
  const belly = curve([[0, 92], [0.05, 98], [0.1, 106], [0.2, 118], [0.3, 124], [0.5, 121], [0.62, 118], [0.72, 128], [0.82, 150], [0.9, 170], [1, 174]]);      // the dark line over the white
  const lines = (s) => { const a = up(s), b = a + wide(s), g = Math.max(b + 1, grey(s)), w = Math.max(g + 2, belly(s)), k = Math.min(9, (180 - w) * 0.3); return [0, a * 0.5, a - 1.2, a + 1.2, b - 1.2, b + 0.6, g - 1.5, g + 3, (g + w) / 2, w - 1, w, w + k * 0.8, w + k + 1.5, (180 + w + k) / 2, 180].map((x, i) => (i === 14 ? 180 : Math.min(179, x)) * D); };
  const near = (x, a, b) => Math.min(1, Math.max(0, (x - a) / (b - a)));
  const body = sleek(skin, Array.from({ length: 45 }, (_, i) => 0.975 * Math.pow(i / 44, 1.4)), lines, (s, j, c, a) => {
    const lip = 1 - near(s, 0.02, 0.05), end = near(s, 0.86, 0.94);
    if (j < 3) c.copy(K);
    else if (j < 5) c.copy(S).lerp(K, Math.max(1 - near(s, 0.05, 0.1), end));
    else if (j < 7) c.copy(K).lerp(G, near(s, 0.7, 0.76) * (1 - end));
    else if (j < 10) c.copy(G).lerp(K, Math.max(lip, end, near(s, 0.5, 0.53) * (1 - near(s, 0.57, 0.62)))).lerp(U, j === 8 ? 0.15 : 0);
    else if (j < 12) c.copy(K).lerp(G, 0.45 * near(s, 0.35, 0.6));
    else c.copy(U).lerp(K, near(s, 0.8, 0.92));
    if (j > 6 && j < 10) c.lerp(K, 0.22 + 0.22 * blotch(s, a, 14, 9, 5));      // (no skin is one flat grey)
  });
  const fr = [[-0.012, 0.4, 0.592], [0.012, 0.428, 0.573], [0.034, 0.452, 0.556], [0.056, 0.476, 0.55], [0.076, 0.502, 0.554]].map(([h, f, b]) => [[0, (0.092 + h) * L, (f - 0.5) * L], [0, (0.09 + h * 0.97) * L, (b - 0.5) * L]]);
  for (const [f, y, b, z] of [[0.53, 0.186, 0.566, 0.177], [0.558, 0.196, 0.582, 0.184], [0.585, 0.199, 0.597, 0.189], [0.614, 0.192, 0.614, 0.191]]) fr.push([[0, y * L, (f - 0.5) * L], [0, z * L, (b - 0.5) * L]]);
  const dark = (u, q, c) => c.copy(K).lerp(G, 0.25 * near(q, 0.3, 0.7));
  const parts = [body, blade(fr, [1, 0, 0], 0.05, (u, q, c) => c.copy(K).lerp(G, 0.85 * near(q, 0.24, 0.36) * near(u, 0, 0.2))),
    ...paddles(L, skin, 118 * D, [[-0.02, 0.222, 0.295], [0.012, 0.23, 0.302], [0.04, 0.246, 0.306], [0.07, 0.27, 0.314], [0.095, 0.294, 0.327], [0.115, 0.317, 0.34], [0.128, 0.337, 0.35], [0.134, 0.355, 0.356]], [0.8, -0.6], dark),
    ...flukes(L, 0.0015, [[0, 0.9, 0.965], [0.012, 0.908, 0.972], [0.035, 0.924, 0.977], [0.06, 0.942, 0.981], [0.085, 0.962, 0.987], [0.105, 0.98, 0.993], [0.118, 0.993, 0.998], [0.125, 1.002, 1.003]], dark)];
  for (const x of [1, -1]) {
    parts.push(mark(skin, L, [-1, -0.6, 0, 0.6, 1].map((q) => [0.112 + 0.013 * q, x * (86 + 5 * q) * D]), 0.0075, 0x2b3036));
    parts.push(mark(skin, L, [[0.004, 80], [0.02, 88], [0.045, 94], [0.07, 97], [0.092, 94]].map(([s, a]) => [s, x * a * D]), 0.0032, 0x1d2125));
    parts.push(hull(-0.0075 * L, 0.0075 * L, 4, 8, (t) => { const r = 0.0062 * L * Math.sqrt(Math.max(0.02, 1 - (2 * t - 1) ** 2)); return [r, r, r]; }, (t, v, c) => c.set(0x0d0f11)).translate(...skin(0.112, x * 86 * D, -0.0025 * L)));
  }
  return merge(parts);
}

// Risso's dolphin: no beak at all, a square brow with a crease down the middle of it, a tall fin like a sickle, and a skin
// that pales with age under the scratches of other dolphins' teeth.
export function risso(L) {
  const D = Math.PI / 180, near = (x, a, b) => Math.min(1, Math.max(0, (x - a) / (b - a)));
  const skin = skinOf(L, [[0, 0.008, -0.03, 0.014], [0.004, 0.028, -0.038, 0.031], [0.014, 0.051, -0.047, 0.047], [0.03, 0.066, -0.055, 0.06], [0.06, 0.08, -0.064, 0.073], [0.1, 0.089, -0.075, 0.083], [0.2, 0.101, -0.094, 0.098], [0.3, 0.107, -0.104, 0.104], [0.4, 0.107, -0.102, 0.1], [0.5, 0.099, -0.09, 0.086], [0.6, 0.082, -0.069, 0.066], [0.7, 0.061, -0.047, 0.045], [0.8, 0.041, -0.028, 0.026], [0.88, 0.027, -0.017, 0.0145], [0.94, 0.015, -0.009, 0.009], [0.975, 0.006, -0.003, 0.005]],
    (s, a) => 0.2 * Math.exp(-((a / 0.17) ** 2)) * (1 - near(s, 0.03, 0.1)));      // the crease
  const A = [0, 5, 10, 17, 27, 39, 52, 66, 80, 94, 108, 123, 140, 160, 180].map((x) => x * D);
  const P = col(0x363c40), K = col(0x15191c), W = col(0x4c5254), F = col(0x3a4246);
  const body = sleek(skin, Array.from({ length: 41 }, (_, i) => 0.975 * Math.pow(i / 40, 1.55)), () => A, (s, j, c, a) => {
    const m = blotch(s, a, 9, 7, 3) * 0.6 + blotch(s, a, 24, 15, 4) * 0.4, r = Math.abs(a) / Math.PI;
    c.copy(P).lerp(K, Math.min(1, Math.max(0, 0.3 + m * 0.8 + 0.35 * near(s, 0.3, 0.5) * (1 - r) + 0.4 * near(s, 0.7, 0.95)))).lerp(W, Math.min(1, 0.75 * (1 - near(s, 0.05, 0.22)) + 0.6 * near(r, 0.6, 0.85) * (1 - near(s, 0.45, 0.7))));
    if (j < 2 && s < 0.09) c.lerp(K, 0.7 * (1 - s / 0.09));
  });
  const fr = [[-0.015, 0.385, 0.572], [0.015, 0.416, 0.551], [0.045, 0.444, 0.545], [0.075, 0.471, 0.547], [0.1, 0.495, 0.553], [0.12, 0.518, 0.561]].map(([h, f, b]) => [[0, (0.1 + h) * L, (f - 0.5) * L], [0, (0.097 + h * 0.97) * L, (b - 0.5) * L]]);
  for (const [f, y, b, z] of [[0.54, 0.234, 0.57, 0.226], [0.562, 0.242, 0.58, 0.234], [0.592, 0.242, 0.592, 0.241]]) fr.push([[0, y * L, (f - 0.5) * L], [0, z * L, (b - 0.5) * L]]);
  const fins = (u, q, c) => c.copy(P).lerp(F, near(u, 0, 0.25)).lerp(P, 0.35 * near(q, 0.6, 1));
  const parts = [body, blade(fr, [1, 0, 0], 0.05, fins),
    ...paddles(L, skin, 122 * D, [[-0.02, 0.2, 0.272], [0.012, 0.209, 0.28], [0.045, 0.228, 0.287], [0.08, 0.255, 0.298], [0.11, 0.284, 0.315], [0.132, 0.31, 0.332], [0.146, 0.332, 0.344], [0.153, 0.353, 0.354]], [0.76, -0.65], fins),
    ...flukes(L, 0.0015, [[0, 0.895, 0.962], [0.012, 0.903, 0.971], [0.035, 0.919, 0.978], [0.063, 0.938, 0.982], [0.09, 0.96, 0.988], [0.11, 0.979, 0.994], [0.124, 0.993, 0.999], [0.131, 1.002, 1.003]], fins)];
  // the scratches: the teeth of another dolphin leave two to four side by side; and round scars of squid
  let n = 7; const r = () => (n = (n * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 62; i++) {
    const s0 = 0.03 + 0.8 * r(), a0 = (8 + 140 * r()) * D * (i % 2 ? 1 : -1), way = (r() - 0.5) * 2.2, len = 0.05 + 0.2 * r() * r(), bow = (r() - 0.5) * 1.4, gap = 0.006 + 0.006 * r(), k = i % 3 ? 1 + Math.floor(r() * 3) : 1, hex = [0x7c8182, 0x666c6d, 0x565d5e][i % 3];
    const round = (s) => skin(s, Math.PI / 2)[0] / L + 0.01;
    for (let q = 0; q < k; q++) {      // (no two of a set the same length)
      const run = len * (0.6 + 0.4 * r());
      let s = s0 - q * gap * Math.sin(way), a = a0 + (q * gap * Math.cos(way)) / round(s0); const pts = [];
      for (let p = 0; p < 6; p++) { pts.push([Math.min(0.93, Math.max(0.012, s)), a]); const w = way + bow * p / 5; s += (run / 5) * Math.cos(w); a += ((run / 5) * Math.sin(w)) / round(s); }
      parts.push(mark(skin, L, pts, 0.0011 + 0.0008 * r(), hex));
    }
    if (i % 2) { const s = 0.05 + 0.7 * r(), a = (20 + 130 * r()) * D * (i % 4 > 1 ? 1 : -1), e = 0.004 + 0.003 * r(); parts.push(mark(skin, L, [-1, -0.6, 0, 0.6, 1].map((q) => [s + e * q, a]), e * 0.8, 0x5a6162)); }
  }
  for (const x of [1, -1]) {
    parts.push(mark(skin, L, [[0.006, 104], [0.02, 107], [0.045, 106], [0.07, 101], [0.092, 93]].map(([s, a]) => [s, x * a * D]), 0.0024, 0x1c2023));
    parts.push(hull(-0.0065 * L, 0.0065 * L, 4, 8, (t) => { const r = 0.0055 * L * Math.sqrt(Math.max(0.02, 1 - (2 * t - 1) ** 2)); return [r, r, r]; }, (t, v, c) => c.set(0x101214)).translate(...skin(0.112, x * 82 * D, -0.002 * L)));
  }
  return merge(parts);
}
