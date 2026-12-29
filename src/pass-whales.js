// Passing the window in the falls: the whales, and the sea lion.
import * as THREE from '../vendor/three.module.js';
import { col, fin, blotch } from './hull.js';

// For what is seen close: smooth lines, corners shared between faces (loose ones cost six times as many), and fins with
// a thickness. All in lengths of the animal, nose at z -0.5; join() makes it its size.
// A smooth line through [t, value] points. (key() comes to rest at every value, which shows as a ripple along a big body.)
const line = (p) => {
  const m = p.map(([, v], i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)]; return (b[1] - v) * (v - a[1]) <= 0 && i && i < p.length - 1 ? 0 : (b[1] - a[1]) / (b[0] - a[0]); });
  let last, was;      // (a whole row of corners asks for the same t)
  return (t) => {
    if (t === last) return was;
    let i = 0; while (i < p.length - 2 && t > p[i + 1][0]) i++;
    const [t0, a] = p[i], [t1, b] = p[i + 1], x = Math.min(1, Math.max(0, (t - t0) / (t1 - t0))), y = 1 - x;
    last = t; return (was = a * y * y * (1 + 2 * x) + b * x * x * (1 + 2 * y) + (t1 - t0) * x * y * (m[i] * y - m[i + 1] * x));
  };
};
const step = (a, b, t) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
// Rows of corners, each row joined up in a ring. put(s, r, colour) -> [x, y, z]: s along the rows, r round one, 0..1.
function net(rows, seg, put) {
  const pos = [], cols = [], idx = [], c = new THREE.Color();
  for (let i = 0; i <= rows; i++) for (let k = 0; k < seg; k++) {
    pos.push(...put(i / rows, k / seg, c)); cols.push(c.r, c.g, c.b);
    if (i < rows) { const a = i * seg + k, b = i * seg + ((k + 1) % seg); idx.push(a, a + seg, b, b, a + seg, b + seg); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setIndex(idx); g.computeVertexNormals();
  // a row drawn in to a point has one normal, not one for each of its corners: they would show as a star
  const P = g.attributes.position, N = g.attributes.normal, v = new THREE.Vector3(), w = new THREE.Vector3();
  for (const a of [0, rows * seg]) if (v.fromBufferAttribute(P, a).distanceTo(w.fromBufferAttribute(P, a + (seg >> 1))) < 1e-5) {
    v.set(0, 0, 0); for (let k = 0; k < seg; k++) v.add(w.fromBufferAttribute(N, a + k)); v.normalize();
    for (let k = 0; k < seg; k++) N.setXYZ(a + k, v.x, v.y, v.z);
  }
  return g;
}
// A body the same on both sides. at(t, h) -> [x, y, z]: t from nose to `end`, h from the back (0) round to the belly (1).
// Rows lie closest at the very nose, where the shape changes fastest, and the last few round off the other end.
const trunk = (rows, seg, end, at, tint) => net(rows, seg, (s, r, c) => {
  const t = end * (s < 0.12 ? 0.045 * Math.pow(s / 0.12, 3) : 0.045 + ((s - 0.12) * 0.955) / 0.88), h = r <= 0.5 ? r * 2 : 2 - r * 2, side = r <= 0.5 ? 1 : -1, p = at(t, h), k = Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, s - 0.97) / 0.03, 2)));
  tint(t, h, side, c, r * Math.PI * 2);
  return [p[0] * side * k, p[1] * k, p[2]];
});
// Half a cross-section: an oval of half width w, u above and d below its middle; n over 2 squares it off.
const oval = (h, w, u, d, n = 2) => { const s = Math.sin(Math.PI * h), c = Math.cos(Math.PI * h), e = 2 / n; return [w * Math.pow(Math.abs(s), e), (c > 0 ? u : -d) * Math.pow(Math.abs(c), e)]; };
// A fin with a body to it: an outline as for fin(), drawn smooth, thickest near the front edge, closed and round at the tip.
// thick: its thickness as a share of its breadth, at root and tip. tint(s, u, up, colour): s root to tip, u front to back.
function foil(pairs, thick, tint, rows = 14, seg = 12) {
  const ln = [0, 1].map((e) => [0, 1, 2].map((x) => line(pairs.map((p, i) => [i / (pairs.length - 1), p[e][x]]))));
  const V = (s, e) => new THREE.Vector3(...ln[e].map((f) => f(s))), up = (s) => { const d = Math.min(0.98, s), a = V(d, 0).add(V(d, 1)), b = V(d + 0.02, 0).add(V(d + 0.02, 1)); return b.sub(a).cross(V(s, 1).sub(V(s, 0))).normalize(); };
  const turn = up(0.5).y < 0 ? -1 : 1;
  return net(rows, seg, (q, r, c) => {
    const s = 1 - Math.pow(1 - q, 1.6), a = r * Math.PI * 2, u0 = 0.5 - 0.5 * Math.cos(a), tip = Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, s - 0.88) / 0.12, 2)));
    const A = V(s, 0), ch = V(s, 1).sub(A), y = Math.sin(a) * Math.pow(1 - u0, 0.6) * (thick[0] + (thick[1] - thick[0]) * s) * ch.length() * tip;
    tint(s, u0, Math.sin(a) > 0 ? 1 : -1, c);
    return A.addScaledVector(ch, 0.5 + (u0 - 0.5) * tip).addScaledVector(up(s), y * turn).toArray();
  });
}
// A thread laid on a body's skin from [t, h] to [t, h], fine at both ends: a scratch. (Painted into the corners of the body
// it would be as wide as they are apart.)
function thread(at, side, [t0, h0], [t1, h1], w, hex, n = 6) {
  const V = (t, h) => { const p = at(t, h); return new THREE.Vector3(p[0] * side, p[1], p[2]); }, pairs = [];
  for (let k = 0; k <= n; k++) {
    const f = k / n, t = t0 + (t1 - t0) * f, h = h0 + (h1 - h0) * f + (t1 - t0) * 0.12 * Math.sin(f * 3.1), p = V(t, h);
    const N = V(t + 0.004, h).sub(p).cross(V(t, h + 0.02).sub(p)).normalize(); if (N.x * p.x + N.y * p.y < 0) N.negate();
    const across = V(t + (t1 - t0) * 0.02, h + (h1 - h0) * 0.02).sub(p).cross(N).setLength(w * (0.12 + Math.sin(Math.PI * f)) * 0.5);
    p.addScaledVector(N, 0.0014); pairs.push([p.clone().add(across).toArray(), p.sub(across).toArray()]);
  }
  return fin(pairs, hex);
}
// The nth of a run of random numbers, 0..1, the same on every dive.
const nth = (n) => { const x = Math.sin(n * 91.7 + 3.1) * 43758.5453; return x - Math.floor(x); };
const bead = (x, y, z, r, hex) => net(4, 8, (s, k, c) => { c.set(hex); const a = s * Math.PI, b = k * Math.PI * 2; return [x + r * 0.7 * Math.cos(a), y + r * Math.sin(a) * Math.cos(b), z + r * 1.25 * Math.sin(a) * Math.sin(b)]; });
// Many pieces as one, keeping shared corners shared.
function join(L, parts) {
  const g = new THREE.BufferGeometry(), idx = []; let n = 0;
  for (const p of parts) { for (const i of p.index.array) idx.push(i + n); n += p.attributes.position.count; }
  for (const k of ['position', 'normal', 'color']) { const a = new Float32Array(n * 3); let o = 0; for (const p of parts) { a.set(p.attributes[k].array, o); o += p.attributes[k].array.length; } g.setAttribute(k, new THREE.BufferAttribute(a, 3)); }
  for (const p of parts) p.dispose();
  g.setIndex(idx); return g.scale(L, L, L);
}

export { line, step, oval, trunk, foil, thread, nth, bead, join };      // (pass-divers.js is built of the same pieces)

// Blue whale. Seen from above its head is a broad flat U with one ridge down the middle to the blowholes; the lower jaw
// bows out past the upper, so that the mouth is one long line that turns down before the eye; pleats from chin to navel.
export function blueWhale(L) {
  const top = line([[0, 0], [0.012, 0.008], [0.06, 0.02], [0.12, 0.033], [0.18, 0.045], [0.26, 0.051], [0.4, 0.056], [0.55, 0.052], [0.7, 0.041], [0.82, 0.029], [0.9, 0.019], [0.97, 0.007]]);
  const low = line([[0, 0], [0.01, -0.012], [0.05, -0.031], [0.12, -0.05], [0.2, -0.063], [0.3, -0.069], [0.42, -0.067], [0.56, -0.054], [0.7, -0.036], [0.82, -0.022], [0.9, -0.014], [0.97, -0.005]]);
  const wide = line([[0, 0], [0.18, 0.061], [0.28, 0.065], [0.4, 0.066], [0.52, 0.059], [0.66, 0.042], [0.78, 0.024], [0.87, 0.012], [0.97, 0.007]]);
  const lip = line([[0, 0], [0.05, 0.0015], [0.1, 0.004], [0.14, 0.0], [0.17, -0.013], [0.19, -0.03], [0.21, -0.036]]);
  const U = (t) => Math.pow(1 - Math.pow(1 - Math.min(1, t / 0.17), 2.7), 0.46), M = 26 / 60;      // the U of the jaws; the row of corners the mouth runs along
  const at = (t, h) => {
    const b = oval(h, wide(t), top(t), -low(t), 2.15), e = 1 - step(0.17, 0.27, t);
    b[1] += h < 0.04 && t < 0.16 ? (h < 0.01 ? 0.0032 : 0.0016) * step(0, 0.03, t) : 0;
    b[1] += 0.0055 * Math.exp(-Math.pow((t - 0.158) / 0.011, 2)) * step(0.13, 0.05, h);           // the rim in front of the blowholes
    if (e > 0) {
      const y = lip(t), up = h <= M, f = up && h < M - 0.001 ? 1 - step(0.09, 0.24, t) : e, q = ((up ? h / M : (h - M) / (1 - M)) * Math.PI) / 2, w = U(t) * (up ? 0.0515 : 0.0565) * (Math.abs(h - M) < 0.001 ? 0.94 : 1), ridge = b[1] - oval(h, 1, top(t), -low(t), 2.15)[1];
      const j = up ? [w * Math.pow(Math.sin(q), 0.8), y + (top(t) - y) * Math.pow(Math.cos(q), 0.8) + ridge] : [w * Math.pow(Math.cos(q), 0.62), y + (low(t) - y) * Math.pow(Math.sin(q), 1.15)];
      b[0] += (j[0] - b[0]) * f; b[1] += (j[1] - b[1]) * e;
    }
    const p = pleat(t, h); if (p) { b[0] *= 1 - p * 0.022; b[1] *= 1 - p * 0.022; }
    return [b[0], b[1], t - 0.5];
  };
  // every other row of corners under the throat lies a little deeper
  const pleat = (t, h) => (Math.round(h * 60) % 2 ? step(0.55, 0.62, h) * step(0.015, 0.04, t) * step(0.55 + 0.03 * Math.sin(h * 90), 0.47, t) : 0);
  const A = col(0x435d6c), B = col(0x8ba7b5), D = col(0x1a262e), U2 = col(0x9fb4bd);
  const skin = (t, a, v, c) => {      // pale flecks over slate, close together here and thin there: how one blue whale is told from another
    const w = 0.012 * blotch(t, a, 25, 11, 6), m = blotch(t + w, a + t * 6, 26, 14, 1) * 0.45 + blotch(t - w, a - t * 4, 62, 37, 2) * 0.95 + blotch(t, a + t * 5, 8, 5, 3) * 0.5;
    return c.copy(A).lerp(B, 0.1 + 0.9 * step(-0.45, 0.95, m - v * 0.12) * (0.35 + 0.65 * step(0.12, 0.26, t)));
  };
  const body = trunk(136, 120, 0.97, at, (t, h, side, c, a) => {
    skin(t, a, Math.cos(h * Math.PI), c).lerp(U2, 0.25 * step(0.6, 0.9, h));
    c.lerp(D, 0.55 * pleat(t, h));
    if (Math.abs(h - M) < 0.001) c.lerp(D, 0.9 * step(0.205, 0.185, t));
  });
  const parts = [body];
  for (const s of [1, -1]) {
    const e = at(0.203, 0.47); parts.push(bead(s * (e[0] - 0.0006), e[1], e[2], 0.0034, 0x0b0f12), thread(at, s, [0.164, 0.012], [0.175, 0.022], 0.0026, 0x1e2c35));
    parts.push(foil([[[0, 0.001, 0.375], [0, 0.001, 0.478]], [[s * 0.012, 0.001, 0.392], [s * 0.012, 0.001, 0.49]], [[s * 0.04, 0.001, 0.422], [s * 0.04, 0.001, 0.496]], [[s * 0.08, 0.001, 0.453], [s * 0.08, 0.001, 0.5]], [[s * 0.122, 0.001, 0.487], [s * 0.122, 0.001, 0.505]]], [0.16, 0.07], (q, u, up, c) => skin(0.93 + u * 0.06, q * 0.6 + (s > 0 ? 0 : 3), 0, c).lerp(D, 0.25 * u)));
    parts.push(foil([[[s * 0.03, -0.03, -0.225], [s * 0.03, -0.032, -0.18]], [[s * 0.078, -0.046, -0.215], [s * 0.076, -0.047, -0.172]], [[s * 0.112, -0.058, -0.19], [s * 0.107, -0.058, -0.149]], [[s * 0.14, -0.066, -0.153], [s * 0.134, -0.066, -0.125]], [[s * 0.153, -0.07, -0.114], [s * 0.15, -0.07, -0.103]]], [0.2, 0.12], (q, u, up, c) => { skin(0.28 + u * 0.03, q * 1.5 + (s > 0 ? 1.8 : 4.4), 0, c); if (up < 0) c.lerp(U2, 0.6); }));
  }
  parts.push(foil([[[0, 0.03, 0.235], [0, 0.028, 0.285]], [[0, 0.044, 0.254], [0, 0.041, 0.283]], [[0, 0.055, 0.277], [0, 0.053, 0.287]]], [0.2, 0.1], (q, u, up, c) => skin(0.75 + u * 0.03, q, 1, c), 8, 8));
  return join(L, parts);
}

// Humpback whale, as it lunges: stocky, the flat knobbed upper jaw lifted and the lower one dropped wide, the pleated throat
// blown out into a pouch from chin to navel, and flippers a third as long as the animal. gape: how wide the jaws are, in
// lengths of the animal at the chin (0: shut).
export const HUMPBACK = { hinge: 0.26, drop: 0.2, raise: 0.045, flipper: 0.31 };
export function humpback(L, gape = 1) {
  const H = HUMPBACK, top = line([[0, 0.004], [0.03, 0.026], [0.1, 0.05], [0.2, 0.072], [0.3, 0.086], [0.45, 0.09], [0.6, 0.074], [0.72, 0.05], [0.85, 0.027], [0.93, 0.015], [0.97, 0.006]]);
  const low = line([[0, -0.004], [0.02, -0.02], [0.08, -0.048], [0.18, -0.082], [0.3, -0.103], [0.42, -0.098], [0.55, -0.08], [0.7, -0.05], [0.85, -0.024], [0.93, -0.014], [0.97, -0.005]]);
  const wide = line([[0, 0.012], [0.015, 0.036], [0.05, 0.055], [0.12, 0.074], [0.22, 0.09], [0.34, 0.098], [0.48, 0.09], [0.62, 0.064], [0.76, 0.034], [0.88, 0.014], [0.97, 0.007]]);
  const open = (t) => gape * Math.max(0, 1 - t / H.hinge), lip = (t) => -0.01 - 0.035 * Math.min(1, t / H.hinge);
  const pouch = (t) => gape * 0.07 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 0.01) / 0.57))), 0.8);
  // (in the mouth: between the two lips the side is drawn in, and dark)
  const inside = (t, y) => { const o = open(t); if (o <= 0.02) return 0; const u = lip(t) + H.raise * o, l = lip(t) - H.drop * o; return y < u && y > l ? Math.min(1, Math.min(u - y, y - l) / 0.012) : 0; };
  const at = (t, h) => {
    const o = open(t), b = oval(h, wide(t), top(t) + H.raise * o, -(low(t) - H.drop * 0.85 * o - pouch(t)), 2.1);
    if (b[1] < lip(t) - H.drop * o) b[0] *= 1 + 0.14 * o + 0.5 * pouch(t);      // the lower jaws bow out wider than the upper, and the pouch wider yet
    b[0] *= 1 - 0.72 * inside(t, b[1]);
    // (a jaw that drops swings back as well: its tip is under the eye's side of the snout, not under its end)
    return [b[0], b[1], t - 0.5 + 0.085 * o * o * step(lip(t) + H.raise * o, lip(t) - H.drop * o, b[1])];
  };
  const A = col(0x20272c), B = col(0x39454d), Wt = col(0xd6dad6), D = col(0x0d0f11), In = col(0x221416), Ba = col(0x12100d);
  const body = trunk(120, 96, 0.97, at, (t, h, side, c, a) => {
    const p = at(t, h), m = inside(t, p[1]), under = step(0.56, 0.7, h) * step(0.6, 0.5, t);
    c.copy(A).lerp(B, 0.5 * blotch(t, a, 30, 9, 4)).lerp(Wt, under * (0.75 + 0.25 * blotch(t, a, 12, 7, 2)));
    if (Math.round(h * 48) % 2 && under > 0.3) c.lerp(D, 0.5);                                   // the pleats
    if (m > 0) c.lerp(p[1] > lip(t) + H.raise * open(t) - 0.03 ? Ba : In, m);                    // baleen hangs from the upper jaw
  });
  const parts = [body];
  // the knobs on its head, each with a hair in it: a row down the middle of the upper jaw, one along each side, and along the lower lip
  for (let i = 0; i < 7; i++) { const t = 0.02 + i * 0.022, o = open(t); parts.push(bead(0, top(t) + H.raise * o + 0.002, t - 0.5, 0.0055, 0x2c353b)); for (const s of [1, -1]) { const q = at(t + 0.01, 0.16); parts.push(bead(s * q[0], q[1] + 0.002, q[2], 0.005, 0x2c353b)); const j = at(t + 0.012, 0.66); parts.push(bead(s * j[0] * 1.01, j[1], j[2], 0.005, 0x2c353b)); } }
  for (const s of [1, -1]) {
    const e = at(H.hinge + 0.012, 0.4); parts.push(bead(s * (e[0] - 0.0008), e[1], e[2], 0.0042, 0x07090a));
    // flukes, with a notch between them and white underneath
    parts.push(foil([[[0, 0.002, 0.36], [0, 0.002, 0.47]], [[s * 0.03, 0.002, 0.385], [s * 0.03, 0.002, 0.482]], [[s * 0.08, 0.002, 0.425], [s * 0.08, 0.002, 0.494]], [[s * 0.125, 0.002, 0.462], [s * 0.125, 0.002, 0.5]], [[s * 0.16, 0.002, 0.492], [s * 0.16, 0.002, 0.503]]], [0.15, 0.07], (q, u, up, c) => { c.copy(A).lerp(B, 0.4 * blotch(q, u, 9, 5, 7)); if (up < 0) c.lerp(Wt, 0.8 * step(0.15, 0.5, q)); }));
    // the flipper: a third of the animal, swept out and back, pale below and at the front edge
    const r = at(0.3, 0.68), F = H.flipper, tip = [s * (r[0] + F * 0.62), r[1] - F * 0.42, r[2] + F * 0.66];
    const along = (k, c0, c1) => [[s * r[0] * 0.9 + (tip[0] - s * r[0] * 0.9) * k, r[1] + (tip[1] - r[1]) * k, r[2] - 0.012 + (tip[2] - r[2]) * k - c0], [s * r[0] * 0.9 + (tip[0] - s * r[0] * 0.9) * k, r[1] + (tip[1] - r[1]) * k - 0.004, r[2] + (tip[2] - r[2]) * k + c1]];
    parts.push(foil([along(0, 0.012, 0.05), along(0.25, 0.018, 0.052), along(0.55, 0.016, 0.046), along(0.82, 0.012, 0.032), along(1, 0.004, 0.008)], [0.2, 0.12], (q, u, up, c) => { c.copy(Wt).lerp(B, 0.34 + 0.2 * blotch(q, u, 6, 4, 9)).lerp(A, up < 0 ? 0.8 * step(0.12, 0.5, u) * (1 - 0.35 * blotch(q, u, 8, 6, 5)) : 0.3 * step(0.6, 0.05, u)); }));
  }
  // a low hump with a small hooked fin on it
  parts.push(foil([[[0, 0.062, 0.1], [0, 0.058, 0.19]], [[0, 0.078, 0.135], [0, 0.074, 0.186]], [[0, 0.088, 0.168], [0, 0.086, 0.184]]], [0.22, 0.1], (q, u, up, c) => c.copy(A), 8, 8));
  return join(L, parts);
}

// Sperm whale: a third of it is head, square in front and narrower below, with a thin jaw slung under it that stops well short
// of the snout. No fin on its back but a low thick hump and a row of knuckles; skin like a prune behind the head.
export function spermWhale(L) {
  const top = line([[0, 0.07], [0.1, 0.077], [0.25, 0.076], [0.4, 0.079], [0.55, 0.073], [0.68, 0.055], [0.8, 0.036], [0.9, 0.02], [0.96, 0.008]]);
  const low = line([[0, 0.045], [0.06, 0.053], [0.18, 0.058], [0.28, 0.074], [0.36, 0.088], [0.46, 0.091], [0.58, 0.078], [0.7, 0.054], [0.82, 0.032], [0.91, 0.017], [0.96, 0.006]]);
  const wide = line([[0, 0.046], [0.1, 0.053], [0.2, 0.058], [0.3, 0.071], [0.42, 0.08], [0.55, 0.074], [0.68, 0.054], [0.8, 0.031], [0.89, 0.015], [0.96, 0.008]]);
  const crest = line([[0.54, 0], [0.59, 0.006], [0.635, 0.026], [0.665, 0.02], [0.69, 0.006], [0.71, 0.011], [0.735, 0.003], [0.755, 0.009], [0.78, 0.002], [0.8, 0.007], [0.825, 0.0015], [0.845, 0.005], [0.87, 0]]);
  const fold = (t, h) => { const k = blotch(t, h * 3.1, 15, 34, 5) * 0.7 + blotch(t, h * 3.1, 31, 34, 6) * 0.5; return (1 - Math.min(1, Math.abs(k) * 3.2)) * step(0.27, 0.36, t) * step(0.96, 0.8, t); };      // the creases
  const at = (t, h) => {
    const e = step(0.36, 0.2, t), p = oval(h, wide(t), top(t), low(t), 2.1 + 0.9 * e);
    if (h > 0.4) p[0] *= 1 - 0.42 * e * step(0.4, 0.95, h);                                      // keystone in section: broad brow, narrow palate
    p[1] += crest(t) * Math.pow(Math.max(0, 1 - h / 0.17), 1.4);
    const f = Math.pow(1 - Math.pow(1 - Math.min(1, t / 0.045), 3), 1 / 3), y0 = 0.018, k = 1 - 0.02 * fold(t, h);      // the flat front, its corners rounded
    p[0] *= f * k; p[1] = y0 + (p[1] - y0) * f * k;
    return [p[0], p[1], t - 0.5 + 0.02 * step(0.02, -0.055, p[1]) * step(0.12, 0, t)];
  };
  const A = col(0x5f5b57), B = col(0x393532), S = col(0xa39c92), W = col(0xb9b2a6), D = col(0x191614);
  const skin = (t, a, c) => c.copy(A).lerp(B, 0.5 + step(0, 0.07, t) * (0.35 * blotch(t, a, 9, 7, 8) + 0.25 * blotch(t, a, 40, 22, 9)));
  const body = trunk(128, 112, 0.96, at, (t, h, side, c, a) => {
    skin(t, a, c).lerp(D, 0.6 * fold(t, h));
    c.lerp(W, 0.75 * step(0.8, 0.86, h) * step(0.05, 0.08, t) * step(0.27, 0.22, t));             // the white lip of the upper jaw
    c.lerp(S, 0.5 * step(0.75, 0.95, h) * step(0.15, 0.5, blotch(t, a, 14, 9, 4)) * step(0.4, 0.5, t));      // pale patches under the belly
    if (side < 0 && h > 0.05 && h < 0.16 && Math.abs(t - 0.03 - h * 0.1) < 0.006) c.lerp(B, 0.9);  // one blowhole, in front and to the left
  });
  const jy = line([[0, -0.0735], [0.45, -0.07], [0.75, -0.062], [1, -0.045]]), jw = line([[0, 0.0105], [0.12, 0.012], [0.45, 0.013], [0.7, 0.024], [1, 0.045]]);
  const jaw = trunk(26, 16, 1, (t, h) => { const p = oval(h, jw(t), 0.0085 + 0.006 * t, 0.0095 + 0.016 * t, 2.4), f = Math.sqrt(Math.min(1, t / 0.05)); return [p[0] * f, jy(t) + p[1] * f, -0.435 + t * 0.255]; }, (t, h, side, c, a) => skin(0.1 + t * 0.2, a, c).lerp(W, 0.2 * step(0.5, 0.36, h) * step(0.85, 0.65, t)).lerp(D, 0.45 * step(0.62, 1, t)));
  const parts = [body, jaw], F = (t, a) => (q, u, up, c) => skin(t + u * 0.05, a + q, c);
  for (const s of [1, -1]) {
    const e = at(0.285, 0.66); parts.push(bead(s * (e[0] - 0.001), e[1], e[2], 0.004, 0x0a0908));
    parts.push(foil([[[0, 0.001, 0.36], [0, 0.001, 0.452]], [[s * 0.014, 0.001, 0.38], [s * 0.014, 0.001, 0.482]], [[s * 0.05, 0.001, 0.412], [s * 0.05, 0.001, 0.495]], [[s * 0.1, 0.001, 0.446], [s * 0.1, 0.001, 0.5]], [[s * 0.142, 0.001, 0.476], [s * 0.142, 0.001, 0.503]]], [0.17, 0.09], F(0.9, s > 0 ? 1 : 4)));
    parts.push(foil([[[s * 0.04, -0.045, -0.158], [s * 0.04, -0.047, -0.107]], [[s * 0.085, -0.069, -0.158], [s * 0.082, -0.071, -0.096]], [[s * 0.112, -0.085, -0.143], [s * 0.106, -0.087, -0.082]], [[s * 0.13, -0.094, -0.12], [s * 0.124, -0.095, -0.074]]], [0.2, 0.13], F(0.36, s > 0 ? 2 : 5)));
  }
  // old wounds from squid and from other whales, most of them about the head
  for (let i = 0; i < 18; i++) { const t = 0.06 + nth(i) * nth(i + 30) * 0.5, h = 0.28 + nth(i + 60) * 0.36; parts.push(thread(at, i % 2 ? 1 : -1, [t, h], [t + 0.03 + nth(i + 90) * 0.05, h + (nth(i + 120) - 0.5) * 0.16], 0.0024, 0x6f6961, 5)); }
  return join(L, parts);
}

// Baird's beaked whale: long and slim, a bulging forehead over a beak like a tube, the lower jaw the longer with its teeth
// showing at the tip; a small fin far back, and the long pale scratches the males give each other, two teeth at a time.
export function bairdsWhale(L) {
  const top = line([[0, -0.001], [0.008, 0.001], [0.018, 0.0085], [0.06, 0.0125], [0.076, 0.019], [0.092, 0.04], [0.111, 0.053], [0.14, 0.057], [0.19, 0.056], [0.3, 0.063], [0.42, 0.068], [0.56, 0.063], [0.68, 0.051], [0.8, 0.034], [0.9, 0.018], [0.965, 0.007]]);
  const low = line([[0, 0.001], [0.01, 0.011], [0.055, 0.0165], [0.09, 0.029], [0.14, 0.046], [0.22, 0.06], [0.34, 0.071], [0.46, 0.073], [0.6, 0.061], [0.72, 0.044], [0.84, 0.025], [0.92, 0.013], [0.965, 0.006]]);
  const wide = line([[0, 0.001], [0.01, 0.009], [0.06, 0.0135], [0.08, 0.021], [0.106, 0.04], [0.145, 0.05], [0.22, 0.06], [0.34, 0.07], [0.46, 0.071], [0.6, 0.058], [0.72, 0.038], [0.83, 0.02], [0.9, 0.011], [0.965, 0.007]]);
  const lip = line([[0, 0], [0.06, -0.001], [0.1, 0.002], [0.125, 0.009]]), M = 9 / 20;
  const at = (t, h) => {
    const p = oval(h, wide(t), top(t), low(t), 2.05), e = step(0.15, 0.1, t);
    if (e > 0 && Math.abs(h - M) < 0.001) { p[0] *= 1 - 0.1 * e; p[1] += (lip(t) - p[1]) * e; }
    return [p[0], p[1], t - 0.5];
  };
  const A = col(0x3a3631), B = col(0x5c554d), D = col(0x12100f), S = 0x756e65;
  const skin = (t, a, v, c) => c.copy(B).lerp(A, 0.5 + 0.3 * v + step(0, 0.08, t) * (0.4 * blotch(t, a, 11, 7, 3) + 0.2 * blotch(t, a, 26, 14, 4)));
  const parts = [trunk(66, 40, 0.965, at, (t, h, side, c, a) => { skin(t, a, Math.cos(h * Math.PI), c); if (Math.abs(h - M) < 0.001) c.lerp(D, 0.9 * step(0.128, 0.115, t)); })], F = (t, a) => (q, u, up, c) => skin(t + u * 0.05, a + q, 0.5, c);
  for (const s of [1, -1]) {
    const e = at(0.15, 0.5); parts.push(bead(s * (e[0] - 0.0012), e[1], e[2], 0.0042, 0x090807));
    parts.push(net(1, 5, (q, r, c) => { c.set(0x857c6c); const b = r * 6.283, w = 0.0017 * (1 - q); return [s * 0.0045 + w * Math.cos(b) * 0.8, q * 0.0042, -0.4945 + w * 1.4 * Math.sin(b)]; }));
    parts.push(foil([[[0, 0.001, 0.36], [0, 0.001, 0.47]], [[s * 0.014, 0.001, 0.382], [s * 0.014, 0.001, 0.482]], [[s * 0.05, 0.001, 0.418], [s * 0.05, 0.001, 0.488]], [[s * 0.1, 0.001, 0.455], [s * 0.1, 0.001, 0.497]], [[s * 0.138, 0.001, 0.488], [s * 0.138, 0.001, 0.506]]], [0.14, 0.08], F(0.92, s > 0 ? 1 : 4), 10, 10));
    parts.push(foil([[[s * 0.03, -0.028, -0.29], [s * 0.03, -0.03, -0.252]], [[s * 0.068, -0.049, -0.285], [s * 0.066, -0.051, -0.24]], [[s * 0.09, -0.062, -0.268], [s * 0.085, -0.063, -0.221]], [[s * 0.106, -0.07, -0.244], [s * 0.1, -0.071, -0.203]]], [0.2, 0.13], F(0.22, s > 0 ? 2 : 5), 10, 10));
  }
  parts.push(foil([[[0, 0.044, 0.17], [0, 0.036, 0.235]], [[0, 0.063, 0.193], [0, 0.057, 0.232]], [[0, 0.076, 0.217], [0, 0.073, 0.236]]], [0.2, 0.12], F(0.68, 0), 8, 8));
  for (let i = 0; i < 17; i++) {
    const s = i % 2 ? 1 : -1, t = 0.12 + nth(i) * 0.54, h = 0.1 + nth(i + 40) * 0.4, dt = 0.06 + nth(i + 80) * 0.1, dh = (nth(i + 120) - 0.5) * 0.3;
    for (const o of i % 3 ? [0, 0.022] : [0]) parts.push(thread(at, s, [t, h + o], [t + dt, h + dh + o], 0.0022 + 0.0014 * nth(i + 160 + o * 50), S, 5));
  }
  return join(L, parts);
}

// California sea lion: a sleek spindle, a dog's head on a long neck, two great front flippers it flies with, and the hind
// pair trailing together.
export function seaLion(L) {
  const top = line([[0, 0], [0.01, 0.013], [0.045, 0.019], [0.07, 0.034], [0.1, 0.044], [0.14, 0.043], [0.2, 0.044], [0.28, 0.059], [0.37, 0.078], [0.46, 0.083], [0.58, 0.07], [0.7, 0.048], [0.8, 0.028], [0.88, 0.014]]);
  const low = line([[0, 0], [0.01, 0.013], [0.05, 0.021], [0.1, 0.029], [0.16, 0.041], [0.24, 0.062], [0.34, 0.09], [0.43, 0.099], [0.56, 0.083], [0.7, 0.053], [0.8, 0.03], [0.88, 0.014]]);
  const wide = line([[0, 0], [0.01, 0.014], [0.05, 0.021], [0.08, 0.036], [0.11, 0.043], [0.15, 0.04], [0.21, 0.045], [0.29, 0.067], [0.38, 0.09], [0.47, 0.095], [0.6, 0.077], [0.72, 0.052], [0.82, 0.032], [0.88, 0.02]]);
  const A = col(0x3a2b21), B = col(0x7a5f49), N = col(0x0d0b0a), at = (t, h) => [...oval(h, wide(t), top(t), low(t), 2.1), t - 0.5];
  const skin = (t, a, v, c) => c.copy(A).lerp(B, 0.32 - v * 0.34 + 0.2 * blotch(t, a, 9, 6, 2) + 0.25 * step(0.12, 0.04, t));
  const parts = [trunk(52, 32, 0.88, at, (t, h, side, c, a) => { skin(t, a, Math.cos(h * Math.PI), c).lerp(N, step(0.02, 0.01, t) * step(0.7, 0.5, h)); if (t > 0.02 && t < 0.075 && Math.abs(h - 0.625) < 0.02) c.lerp(N, 0.7); })];
  const web = (up) => (q, u, side, c) => c.copy(A).lerp(B, up * (1 - q) * 0.5).lerp(N, 0.35 * q);      // bare dark skin past the wrist
  for (const s of [1, -1]) {
    const e = at(0.085, 0.36), r = at(0.142, 0.42); parts.push(bead(s * (e[0] - 0.002), e[1], e[2], 0.008, 0x050404));
    parts.push(foil([[[s * (r[0] - 0.004), r[1], r[2] - 0.004], [s * (r[0] - 0.004), r[1] - 0.004, r[2] + 0.004]], [[s * (r[0] + 0.004), r[1] - 0.002, r[2] + 0.008], [s * (r[0] + 0.003), r[1] - 0.006, r[2] + 0.014]], [[s * (r[0] + 0.004), r[1] - 0.006, r[2] + 0.02], [s * (r[0] + 0.004), r[1] - 0.007, r[2] + 0.022]]], [0.5, 0.4], web(0.3), 5, 6));      // the ears that a seal has not
    parts.push(foil([[[s * 0.05, -0.035, -0.155], [s * 0.05, -0.045, -0.02]], [[s * 0.115, -0.07, -0.14], [s * 0.108, -0.078, -0.012]], [[s * 0.195, -0.108, -0.09], [s * 0.178, -0.112, 0.03]], [[s * 0.265, -0.134, -0.015], [s * 0.24, -0.136, 0.078]], [[s * 0.312, -0.148, 0.07], [s * 0.296, -0.148, 0.112]]], [0.24, 0.07], web(0.6), 16, 12));
    parts.push(foil([[[s * 0.002, 0.004, 0.33], [s * 0.022, -0.004, 0.33]], [[s * 0.006, 0.006, 0.385], [s * 0.038, -0.014, 0.38]], [[s * 0.012, 0.01, 0.44], [s * 0.062, -0.026, 0.43]], [[s * 0.026, 0.01, 0.503], [s * 0.084, -0.034, 0.487]]], [0.5, 0.06], web(0.4), 12, 10));
  }
  return join(L, parts);
}
