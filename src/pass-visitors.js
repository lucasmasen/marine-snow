// What comes by as the sub leaves the seabed: the bluntnose sixgill shark and the Pacific sleeper shark.
import * as THREE from '../vendor/three.module.js';
import { merge } from './geo.js';
import { col, hull, fin, blotch } from './hull.js';
import { flow, vane, ball, step } from './pass-hunters.js';

// A heavy shark of the deep. p: wid, up, dn (shares of its length, nose to the root of the tail), the colours, and:
// long: how much of the length the trunk is. gills: how many slits, and where. eye: [where along, how far round, size,
// colour of it]. backs: the fins on its back. pec, pelv: their size. tail: how long and how high its lobes are.
function heavy(L, p) {
  const { long } = p, round = (t) => Math.sqrt(1 - (1 - Math.min(1, t / p.blunt)) ** 2.4), edge = (t) => 1 - step(t, 0.86, 1),      // (the root of the tail goes flat, and thin as the fin it runs into)
    half = (t) => [p.wid(t) * L * round(t) * (0.16 + 0.84 * edge(t)), p.up(t) * L * round(t) * (0.7 + 0.3 * edge(t)), p.dn(t) * L * round(t) * (0.7 + 0.3 * edge(t))], parts = [];
  const A = col(p.back), S = col(p.side), U = col(p.belly), K = col(p.dark), M = col(p.mark);
  const trunk = hull(-L / 2, (long - 0.5) * L, 52, 30, half, (t, v, c, a) => {
    c.copy(U).lerp(S, step(v, -0.62, -0.1)).lerp(A, step(v, 0.15, 0.85));
    const n = (blotch(t, a, 26, 14, 3) * 0.6 + blotch(t, a, 70, 36, 8) * 0.4) * step(t, 0.03, 0.13);      // mottled, big patches and small (and none at the nose, where they would all run together)
    if (n > 0) c.lerp(K, n * p.mottle); else c.lerp(M, -n * p.mottle * 0.7);
    if (p.line && Math.abs(v - 0.16) < 0.05 && t > 0.2) c.lerp(M, 0.45);      // the pale line along its side
  }, (t) => t ** 1.55);
  for (let i = 0; i < 30; i++) trunk.attributes.normal.setXYZ(i, 0, 0, -1);      // the tip of the nose is one point, and faces one way
  parts.push(trunk);
  const skin = (x, a, off = 0.0012) => { const [w, u, d] = half(x / long), cs = Math.cos(a), o = off * L; return [(w + o) * Math.sin(a), ((cs > 0 ? u : d) + o) * cs, (x - 0.5) * L]; };
  const mouth = [];
  for (let k = -8; k <= 8; k++) { const q = k / 8 * p.gape, x = p.mouth + 0.032 * q * q; mouth.push([skin(x, Math.PI + q), skin(x + 0.007 * (1.15 - (k / 8) ** 2), Math.PI + q)]); }
  parts.push(fin(mouth, 0x140d0e));
  const top = (s, q, side, c) => c.copy(S).lerp(A, 0.6).lerp(K, 0.55 * step(s, 0.55, 1) + 0.25 * step(q, 0.75, 1));
  for (const s of [1, -1]) {
    for (let i = 0; i < p.gills.n; i++) {
      const slit = [], [a0, a1] = p.gills.round;
      for (let k = 0; k <= 6; k++) { const f = k / 6, a = s * (a0 + (a1 - a0) * f), x = p.gills.from + i * p.gills.gap + 0.007 * Math.sin(f * 2.6), w = p.gills.wide * Math.sin((f * 0.86 + 0.07) * Math.PI); slit.push([skin(x, a, 0.002), skin(x + w, a, 0.0014)]); }
      parts.push(fin(slit, 0x0e0c0c));
    }
    // the eye lies in the skin and faces the way the skin does there; a nostril low on each side of the snout
    const V = (x, a) => new THREE.Vector3(...skin(x, a, 0)), E = V(p.eye.at, s * p.eye.round), r = p.eye.r * L;
    const n = V(p.eye.at + 0.006, s * p.eye.round).sub(V(p.eye.at - 0.006, s * p.eye.round)).cross(V(p.eye.at, s * p.eye.round + 0.06).sub(V(p.eye.at, s * p.eye.round - 0.06))).normalize(); if (n.x * s < 0) n.negate();
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), n);
    for (const [k, hex, out] of [[1.2, p.dark, -0.2], [1, p.eye.hex, -0.12], [0.86, 0x020303, -0.05]]) parts.push(ball(0, 0, 0, r * k, hex, 0.32, 14).applyQuaternion(turn).translate(E.x + n.x * r * out, E.y + n.y * r * out, E.z + n.z * r * out));
    parts.push(fin([[skin(0.012, s * 2.02, 0.001), skin(0.0135, s * 2.02, 0.001)], [skin(0.0125, s * 2.2, 0.001), skin(0.017, s * 2.2, 0.001)], [skin(0.0145, s * 2.4, 0.001), skin(0.019, s * 2.4, 0.001)], [skin(0.018, s * 2.55, 0.001), skin(0.019, s * 2.55, 0.001)]], 0x0a0909));
    const k = p.pec, at = p.pecAt;
    parts.push(vane([[[0.045, -0.034, 0], [0.043, -0.04, 0.082]], [[0.085 * k + 0.01, -0.05, 0.022], [0.075 * k + 0.01, -0.054, 0.09]], [[0.125 * k + 0.01, -0.066, 0.055], [0.108 * k + 0.01, -0.068, 0.1]], [[0.15 * k + 0.01, -0.076, 0.09], [0.142 * k + 0.01, -0.077, 0.106]]].map((e) => e.map(([x, y, z]) => [s * x * L, y * L, (z + at) * L])), 0.0085 * L,
      (t, q, side, c) => (side * s < 0 ? top(t, q, side, c) : c.copy(U).lerp(K, 0.45 * step(t, 0.5, 1))), 12, 5));
    parts.push(vane([[[0.02, -0.034, 0], [0.016, -0.03, 0.062]], [[0.042, -0.05, 0.026], [0.034, -0.047, 0.07]], [[0.054, -0.058, 0.058], [0.05, -0.057, 0.076]]].map((e) => e.map(([x, y, z]) => [s * x * L, y * L, (z + p.pelv) * L])), 0.005 * L, (t, q, side, c) => top(t, q, side, c), 7, 3));
  }
  const mid = (pairs, th, a = 8, w = 4) => parts.push(vane(pairs.map((e) => e.map(([y, z]) => [0, y * L, z * L])), th * L, top, a, w));
  for (const { z, y, h, l } of p.backs) mid([[[y, z], [y - 0.004, z + l]], [[y + h * 0.5, z + l * 0.32], [y + h * 0.42, z + l * 1.02]], [[y + h * 0.88, z + l * 0.7], [y + h * 0.8, z + l * 1.1]], [[y + h, z + l * 1.02], [y + h * 0.97, z + l * 1.14]]], 0.006, 9);
  if (p.anal) mid([[[-p.anal.y, p.anal.z], [-p.anal.y + 0.004, p.anal.z + 0.055]], [[-p.anal.y - 0.02, p.anal.z + 0.03], [-p.anal.y - 0.012, p.anal.z + 0.066]], [[-p.anal.y - 0.028, p.anal.z + 0.06], [-p.anal.y - 0.026, p.anal.z + 0.07]]], 0.0035, 6, 3);
  mid(p.web, 0.007, 9);      // what joins the lobes of the tail to each other and to the body
  for (const lobe of p.tail) mid(lobe, 0.008, 13);
  return merge(parts);
}

// Bluntnose sixgill: a broad flat head with a green eye, six gill slits where most sharks have five, and one small fin
// a long way back by a long low tail. Grey to olive, with a pale line along its side.
export const sixgill = (L) => heavy(L, {
  long: 0.79, blunt: 0.09, back: 0x26251b, side: 0x35332a, belly: 0x55513f, dark: 0x100f0b, mark: 0x625d48, mottle: 0.42, line: true,
  wid: flow([0.052, 0.066, 0.073, 0.077, 0.077, 0.074, 0.068, 0.059, 0.047, 0.034, 0.022, 0.012]), up: flow([0.03, 0.044, 0.056, 0.067, 0.073, 0.074, 0.07, 0.062, 0.051, 0.039, 0.028, 0.019]), dn: flow([0.027, 0.041, 0.056, 0.068, 0.075, 0.076, 0.07, 0.06, 0.048, 0.036, 0.026, 0.017]),
  mouth: 0.05, gape: 1.4, gills: { n: 6, from: 0.158, gap: 0.0145, round: [1.02, 2.5], wide: 0.0042 }, eye: { at: 0.066, round: 1.2, r: 0.0108, hex: 0x0f3a2e },
  pec: 1, pecAt: -0.262, pelv: 0.055, backs: [{ z: 0.145, y: 0.037, h: 0.05, l: 0.072 }], anal: { y: 0.03, z: 0.19 },
  web: [[[0.022, 0.24], [-0.02, 0.24]], [[0.026, 0.285], [-0.026, 0.29]], [[0.03, 0.325], [-0.018, 0.33]], [[0.024, 0.35], [0.004, 0.352]]],
  tail: [[[[0.016, 0.262], [-0.014, 0.3]], [[0.044, 0.33], [0.006, 0.343]], [[0.07, 0.4], [0.034, 0.402]], [[0.09, 0.456], [0.06, 0.446]], [[0.1, 0.488], [0.082, 0.478]], [[0.104, 0.5], [0.101, 0.498]]], [[[-0.012, 0.27], [0.014, 0.32]], [[-0.036, 0.31], [-0.006, 0.338]], [[-0.054, 0.342], [-0.042, 0.35]]]],
});

// Pacific sleeper shark: a great soft barrel of a body, a short round snout and a small eye, two low fins on its back of
// one size, small fins at its sides, and a broad tail. Slate grey all over, blotched and scarred.
export const sleeper = (L) => heavy(L, {
  long: 0.83, blunt: 0.13, back: 0x1e2124, side: 0x272a2c, belly: 0x33363a, dark: 0x0b0d0f, mark: 0x585e62, mottle: 0.62, line: false,
  wid: flow([0.057, 0.071, 0.081, 0.088, 0.09, 0.088, 0.081, 0.069, 0.054, 0.039, 0.025, 0.013]), up: flow([0.046, 0.06, 0.07, 0.08, 0.086, 0.086, 0.08, 0.068, 0.054, 0.04, 0.028, 0.02]), dn: flow([0.042, 0.054, 0.067, 0.08, 0.088, 0.089, 0.082, 0.069, 0.053, 0.039, 0.027, 0.018]),
  mouth: 0.056, gape: 1.35, gills: { n: 5, from: 0.188, gap: 0.0125, round: [1.5, 2.1], wide: 0.0036 }, eye: { at: 0.07, round: 1.3, r: 0.0068, hex: 0x222b28 },
  pec: 0.8, pecAt: -0.258, pelv: 0.16, backs: [{ z: -0.045, y: 0.082, h: 0.028, l: 0.066 }, { z: 0.185, y: 0.042, h: 0.026, l: 0.055 }],
  web: [[[0.022, 0.265], [-0.022, 0.265]], [[0.034, 0.32], [-0.036, 0.32]], [[0.036, 0.37], [-0.03, 0.37]], [[0.022, 0.405], [-0.01, 0.405]]],
  tail: [[[[0.018, 0.29], [-0.012, 0.36]], [[0.056, 0.335], [0.014, 0.404]], [[0.094, 0.396], [0.052, 0.452]], [[0.12, 0.452], [0.092, 0.484]], [[0.13, 0.486], [0.122, 0.496]]], [[[-0.014, 0.29], [0.012, 0.37]], [[-0.05, 0.33], [-0.018, 0.4]], [[-0.084, 0.376], [-0.058, 0.416]], [[-0.1, 0.408], [-0.092, 0.42]]]],
});
