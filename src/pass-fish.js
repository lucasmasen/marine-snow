// Passing the window in the falls: the small ones, and a worm.
import * as THREE from '../vendor/three.module.js';
import { col, hull, blotch } from './hull.js';
import { rattail } from './creatures.js';

// A curve through evenly spaced values that does not flatten at each of them, as key does: a flank with no steps in it.
const run = (k) => (t) => { const n = k.length - 1, x = Math.min(n - 1e-4, Math.max(0, t * n)), i = Math.floor(x), f = x - i, a = k[Math.max(0, i - 1)], b = k[i], c = k[i + 1], d = k[Math.min(n, i + 2)]; return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); };
const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// A sheet through rows of points, coloured point by point: tint(t, e, colour), t from the first row to the last, e from
// one side of a row to the other.
function web(rows, tint) {
  const m = rows[0].length, pos = [], cols = [], idx = [], c = new THREE.Color();
  rows.forEach((r, i) => r.forEach((p, j) => { pos.push(...p); tint(i / (rows.length - 1), j / (m - 1), c); cols.push(c.r, c.g, c.b); if (i && j) { const q = i * m + j; idx.push(q - m - 1, q - 1, q - m, q - 1, q, q - m); } }));
  return shape(pos, cols, idx);
}
function shape(pos, cols, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const n = g.attributes.normal;      // where a sheet is drawn in to a point its first corner has no face of its own: it takes its neighbour's
  for (let i = n.count - 2; i >= 0; i--) if (Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) < 0.5) n.copyAt(i, n, i + 1);
  return g;
}
// Several shapes as one, each corner still kept once (merge gives every triangle its own three): the same number of
// corners to work out buys a fish three or four times as round.
function join(list) {
  const pos = [], cols = [], nor = [], idx = [];
  for (const g of list) { const n = pos.length / 3; for (const [a, k] of [[pos, 'position'], [cols, 'color'], [nor, 'normal']]) for (const v of g.attributes[k].array) a.push(v); for (const i of g.index.array) idx.push(i + n); g.dispose(); }
  const g = shape(pos, cols, idx);
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

// A fish, drawn one unit long and then made L. All of it is given in lengths of the fish: w, up, dn, how thick it is from
// the nose to the root of the tail; end, where the tail begins; keels, the fins on the middle line, as
// [1 above or -1 below, [[z, how far its edge leans back, height], ...]]; arms, the paired ones, as rows of points; tail,
// as rows from the top corner to the bottom one. Every fin starts in the colour of the skin it grows from.
function fish(L, { w, up, dn, lift = () => 0, nose, end, rings, seg, skin, edge, eye, mouth, keels, arms = [], tail }) {
  const half = (s) => { const k = Math.sqrt(Math.min(1, (s + nose * 0.2) / (nose * 1.2))); return [w(s) * k, up(s) * k, dn(s) * k, lift(s)]; }, E = col(edge), parts = [], at = (z) => (z + 0.5) / end, c = new THREE.Color();
  const side = (z, y) => { const [a, u, d, l] = half(at(z)), q = (y - l) / (y > l ? u : d); return a * Math.sqrt(Math.max(0, 1 - q * q)); };
  // Silver scales stand on edge like small mirrors and send the light from above out sideways. So the skin is lit as if it
  // leaned back a little: in daylight a flank is not left black, and the lamps, which come from in front, do not burn it.
  const body = hull(-0.5, end - 0.5, rings, seg, half, skin, (t) => t * (0.55 + 0.45 * t)), N = body.attributes.normal;
  for (let i = 0; i < N.count; i++) { const x = N.getX(i), y = N.getY(i) + 0.7, z = N.getZ(i), n = Math.hypot(x, y, z) || 1; N.setXYZ(i, x / n, y / n, z / n); }
  parts.push(body);
  for (const s of [1, -1]) {
    const [z, y, r, n, iris] = eye, I = col(iris), ring = (q, out) => Array.from({ length: n + 1 }, (_, k) => { const a = (k / n) * Math.PI * 2, ez = z + Math.cos(a) * r * q, ey = y + Math.sin(a) * r * q; return [s * (side(ez, ey) + r * out), ey, ez]; });
    parts.push(web(n > 6 ? [ring(0, 0.3), ring(0.66, 0.22), ring(0.72, 0.2), ring(1, 0.04)] : [ring(0, 0.3), ring(1, 0.05)], (t, e, c) => c.copy(I).multiplyScalar(n > 6 ? (t > 0.5 ? 1 : 0.02) : t)));
    if (mouth) parts.push(web(mouth.map(([mz, my, h]) => [[s * (side(mz, my + h) + 0.0012), my + h, mz], [s * (side(mz, my - h) + 0.0012), my - h, mz]]), (t, e, c) => c.setRGB(0.012, 0.013, 0.015)));
    for (const a of arms) parts.push(web(a.map((r) => r.map(([x, yy, zz]) => [s * x, yy, zz])), (t, e, c) => { skin(at(a[0][0][2]), -0.1, c, 1); c.lerp(E, step(0, 0.6, t)); }));
  }
  for (const [d, l] of keels) parts.push(web(l.map(([z, lean, h]) => { const [, u, dd, li] = half(at(z)), y = li + (d > 0 ? u : -dd); return [[0, y - d * 0.012, z], [0, y + d * h, z + lean]]; }), (t, e, c) => { skin(at(l[0][0] + (l[l.length - 1][0] - l[0][0]) * t), d, c, 0); c.lerp(E, e); }));
  parts.push(web(tail, (t, e, c) => { skin(1, 1 - 2 * t, c, 0); c.lerp(E, e); }));
  return join(parts).scale(L, L, L);
}

// Northern anchovy: slim and round, a snout that overhangs the mouth, blue-green above a bright silver stripe, one small
// fin in the middle of the back, a deep fork of a tail.
export function anchovy(L) {
  const B = col(0x1f4a52), S = col(0xa9b7bb), U = col(0x8fa2a6);
  return fish(L, { w: run([0.016, 0.036, 0.045, 0.047, 0.045, 0.036, 0.024, 0.011]), up: run([0.022, 0.05, 0.066, 0.072, 0.068, 0.056, 0.04, 0.026]), dn: run([0.018, 0.05, 0.074, 0.082, 0.076, 0.058, 0.038, 0.025]), lift: (s) => 0.012 * (1 - step(0, 0.2, s)), nose: 0.07, end: 0.86, rings: 7, seg: 6,
    skin: (s, v, c) => { c.copy(v > 0.75 ? B : v < -0.75 ? U : S); if (v > 0.3 && v <= 0.75) c.lerp(B, 0.45); if (s < 0.24 && s > 0.16 && v < 0.75) c.multiplyScalar(0.6); }, edge: 0x18343a,
    eye: [-0.435, 0.014, 0.022, 4, 0x55666a], keels: [[1, [[-0.06, 0.02, 0], [-0.02, 0.035, 0.06], [0.05, 0.03, 0.012]]], [-1, [[0.06, 0.02, 0], [0.09, 0.03, 0.036], [0.22, 0.02, 0.008]]]],
    tail: [[[0, 0.024, 0.35], [0, 0.115, 0.5]], [[0, 0.014, 0.35], [0, 0.06, 0.462]], [[0, 0, 0.35], [0, 0, 0.41]], [[0, -0.014, 0.35], [0, -0.06, 0.462]], [[0, -0.024, 0.35], [0, -0.115, 0.5]]] });
}

// Northern lampfish: a blunt head that is mostly eye and mouth, a body that runs away to a thin tail, dark silver scales
// that rub off, and a row of small lights along the belly.
export function lanternfish(L) {
  const B = col(0x0c1013), S = col(0x38434a), U = col(0x11161a), P = col(0x6f94a1);
  return fish(L, { w: run([0.034, 0.05, 0.053, 0.05, 0.042, 0.031, 0.02, 0.01]), up: run([0.05, 0.08, 0.09, 0.086, 0.072, 0.054, 0.038, 0.028]), dn: run([0.052, 0.086, 0.096, 0.09, 0.072, 0.05, 0.034, 0.027]), nose: 0.06, end: 0.85, rings: 9, seg: 8,
    skin: (s, v, c, a) => { c.copy(v > 0.6 ? B : v < -0.9 ? U : S); if (s > 0.2 && s < 0.29 && Math.abs(v) < 0.9) c.multiplyScalar(0.45); if (v < -0.6 && v > -0.8 && Math.floor(s * 23) % 2) c.copy(P); }, edge: 0x14191c,
    eye: [-0.42, 0.022, 0.036, 6, 0x12171a], keels: [[1, [[-0.1, 0.02, 0], [-0.06, 0.04, 0.075], [0.06, 0.03, 0.014]]], [-1, [[-0.02, 0.02, 0], [0.02, 0.04, 0.06], [0.2, 0.025, 0.012]]]],
    tail: [[[0, 0.026, 0.34], [0, 0.1, 0.5]], [[0, 0.015, 0.34], [0, 0.05, 0.455]], [[0, 0, 0.34], [0, 0, 0.42]], [[0, -0.015, 0.34], [0, -0.05, 0.455]], [[0, -0.026, 0.34], [0, -0.1, 0.5]]] });
}

// Pacific hake: long and slim, a third of it head, with a mouth that runs back under the eye. A short first fin on the
// back, a long low second one with a notch in it, the same again below, and a tail cut off nearly square. Grey silver,
// peppered with black above.
export function hake(L) {
  const B = col(0x161c1f), S = col(0x565f65), U = col(0x5d6560), keel = [[0, 0.015, 0], [0.03, 0.03, 0.05], [0.09, 0.03, 0.043], [0.17, 0.025, 0.032], [0.25, 0.02, 0.026], [0.3, 0.015, 0.025], [0.36, 0.015, 0.042], [0.41, 0.022, 0.04], [0.45, 0.025, 0.018], [0.47, 0.015, 0.003]];
  return fish(L, { w: run([0.02, 0.034, 0.043, 0.047, 0.046, 0.043, 0.037, 0.028, 0.019, 0.012, 0.008]), up: run([0.022, 0.036, 0.052, 0.064, 0.069, 0.066, 0.058, 0.046, 0.034, 0.025, 0.021]), dn: run([0.026, 0.044, 0.06, 0.07, 0.073, 0.068, 0.056, 0.043, 0.032, 0.024, 0.021]), nose: 0.05, end: 0.89, rings: 22, seg: 12,
    skin: (s, v, c, a) => {
      c.copy(S).lerp(B, step(0.1, 0.8, v)).lerp(U, step(-0.35, -0.9, v));
      if (v > 0.1) c.multiplyScalar(1 - 0.55 * Math.max(0, blotch(s, a, 30, 14, 3)));
      if (Math.abs(s - 0.285) < 0.022 && v < 0.75) c.multiplyScalar(0.5);      // the edge of the gill cover
    }, edge: 0x1c2225,
    eye: [-0.405, 0.016, 0.019, 8, 0x5b6058], mouth: [[-0.492, -0.006, 0.0015], [-0.46, -0.014, 0.0042], [-0.42, -0.022, 0.0045], [-0.385, -0.032, 0.0048]],
    keels: [[1, [[-0.225, 0.012, 0], [-0.21, 0.022, 0.05], [-0.19, 0.03, 0.066], [-0.165, 0.03, 0.042], [-0.135, 0.02, 0.004]]], [1, keel.map(([z, l, h]) => [z - 0.11, l, h])], [-1, keel.map(([z, l, h]) => [z * 0.83 - 0.03, l, h * 0.9])]],
    arms: [[[[0.043, 0.012, -0.235], [0.045, -0.014, -0.232]], [[0.062, 0.014, -0.18], [0.064, -0.022, -0.185]], [[0.075, 0.008, -0.12], [0.076, -0.02, -0.14]], [[0.08, -0.002, -0.06], [0.08, -0.008, -0.075]]], [[[0.018, -0.062, -0.255], [0.022, -0.06, -0.225]], [[0.032, -0.088, -0.21], [0.036, -0.08, -0.185]], [[0.04, -0.1, -0.165], [0.041, -0.097, -0.16]]]],
    tail: [1, 0.72, 0.4, 0, -0.4, -0.72, -1].map((k) => [[0, 0.02 * k, 0.375], [0, 0.044 * k, 0.43], [0, 0.07 * k, 0.488 + 0.012 * k * k]]) });
}

// Gossamer worm: glass clear, rowing with a row of forked paddles down each side, two feelers nearly as long as itself
// swept back from the head. It goes by on its side, so that both rows are seen and the wave that runs down it.
export function gossamerWorm(L) {
  const J = col(0x3a4e55), I = col(0x060b0d), R = col(0x4e170b), w = run([0.012, 0.026, 0.028, 0.027, 0.024, 0.02, 0.014, 0.008, 0.003]), parts = [], N = 24;
  parts.push(hull(-0.5, 0.5, 26, 8, (t) => [w(t) * 0.8, w(t), w(t)], (t, v, c) => { c.copy(I).lerp(J, step(0.55, 1, Math.abs(v))); if (t > 0.06 && t < 0.7) c.lerp(R, 0.8 * step(0.4, 0, Math.abs(v))); }));
  const rim = (y, z, x, a, l, b) => {      // one lobe of a paddle: dark in the middle, lit round its edge
    const pos = [x, y, z], cols = [I.r, I.g, I.b], idx = [], n = 8;
    for (let k = 0; k < n; k++) { const p = (k / n) * Math.PI * 2, u = Math.cos(p) * l, v = Math.sin(p) * b; pos.push(x, y + Math.cos(a) * u - Math.sin(a) * v, z + Math.sin(a) * u + Math.cos(a) * v); cols.push(J.r, J.g, J.b); idx.push(0, 1 + k, 1 + ((k + 1) % n)); }
    return shape(pos, cols, idx);
  };
  for (let i = 0; i < N; i++) for (const s of [1, -1]) {
    const t = 0.06 + 0.86 * (i / (N - 1)), z = t - 0.5, h = 0.1 * (step(-0.05, 0.14, t) * (1 - 0.86 * step(0.4, 0.95, t))), y0 = w(t) * 0.8, a = 0.35 + 0.4 * Math.sin(i * 0.8 + (s > 0 ? 0 : 0.7));
    const at = (r, o) => [0, s * (y0 + Math.cos(a) * r * h) , z + Math.sin(a) * r * h + o];
    parts.push(web([[at(0, -0.011), at(0, 0.011)], [at(0.3, -0.007), at(0.3, 0.007)], [at(0.62, -0.005), at(0.62, 0.005)]], (q, e, c) => c.copy(I).lerp(J, 0.45)));
    for (const f of [1, -1]) { const p = at(0.78, f * 0.05 * h); parts.push(rim(p[1], p[2], f * 0.05 * h, s * (a + f * 0.35), 0.32 * h, 0.13 * h)); }
  }
  for (const s of [1, -1]) {
    const Y = run([0.01, 0.1, 0.155, 0.18, 0.185, 0.18, 0.18, 0.19, 0.21]), Z = run([-0.47, -0.465, -0.4, -0.29, -0.16, -0.02, 0.12, 0.26, 0.39]), F = 24;
    parts.push(web(Array.from({ length: F + 1 }, (_, i) => { const t = i / F, y = Y(t), z = Z(t), dy = Y(t + 0.02) - Y(t - 0.02), dz = Z(t + 0.02) - Z(t - 0.02), h = (0.0065 * (1 - 0.25 * t)) / Math.hypot(dy, dz); return [[0, s * (y + dz * h), z - dy * h], [0, s * (y - dz * h), z + dy * h]]; }), (t, e, c) => c.copy(J).multiplyScalar(1.5)));
    parts.push(web([[[0, s * 0.008, -0.495], [0, s * 0.012, -0.485]], [[0, s * 0.04, -0.515], [0, s * 0.041, -0.513]]], (t, e, c) => c.copy(J)));
  }
  return join(parts).rotateZ(0.35).scale(L, L, L);
}

// The rattail of the seabed (creatures.js), set out as the bodies here are: `L` long, its middle at 0.
export function rattailFish(L, eye = 1) {
  const g = rattail({ eye }); g.computeBoundingBox(); const b = g.boundingBox;
  g.translate(0, 0, -(b.min.z + b.max.z) / 2); const k = L / (b.max.z - b.min.z); return g.scale(k, k, k);
}
// The giant grenadier: the same build at two metres, a plain grey brown, with a small eye in a heavy head.
export function giantGrenadier(L) {
  const g = rattailFish(L, 0.62), p = g.attributes.position, c = g.attributes.color, plain = col(0x5a4d43), t = col(0);
  for (let i = 0; i < p.count; i++) {
    t.setRGB(c.getX(i), c.getY(i), c.getZ(i)); const dark = t.r + t.g + t.b < 0.06, s = p.getZ(i) / L + 0.5;      // (the eye, the mouth and the edge of the gill stay as dark as they are)
    if (!dark) t.lerp(plain, 0.35).multiplyScalar(0.8 - 0.2 * s); c.setXYZ(i, t.r, t.g, t.b);
    p.setX(i, p.getX(i) * (1 + 0.35 * Math.exp(-(((s - 0.16) / 0.14) ** 2))));      // and stouter there
  }
  g.computeVertexNormals(); return g;
}
