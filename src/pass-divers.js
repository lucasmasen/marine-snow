// Passing the window in the falls: the two deep divers, a beaked whale and a seal.
import { col, blotch } from './hull.js';
import { line, step, oval, trunk, foil, thread, nth, bead, join } from './pass-whales.js';

// Cuvier's beaked whale, a grown male: stout, with a small sloping head that runs into a short beak with hardly a forehead
// between them, and a mouth that turns up at its end. His head and shoulders go white with age, his eye stays in a dark
// patch, and he is crossed all over with the long scratches of other males' two teeth. A small fin far back.
export function cuviersWhale(L) {
  const top = line([[0, 0.001], [0.008, 0.009], [0.03, 0.017], [0.06, 0.03], [0.09, 0.044], [0.13, 0.057], [0.2, 0.071], [0.3, 0.084], [0.42, 0.089], [0.55, 0.081], [0.67, 0.063], [0.78, 0.042], [0.88, 0.022], [0.965, 0.007]]);
  const low = line([[0, 0.002], [0.008, 0.012], [0.03, 0.021], [0.07, 0.033], [0.12, 0.049], [0.2, 0.071], [0.3, 0.091], [0.42, 0.098], [0.55, 0.086], [0.68, 0.061], [0.8, 0.035], [0.9, 0.017], [0.965, 0.006]]);
  const wide = line([[0, 0.001], [0.008, 0.01], [0.03, 0.019], [0.06, 0.03], [0.1, 0.045], [0.15, 0.057], [0.22, 0.071], [0.32, 0.086], [0.43, 0.09], [0.56, 0.077], [0.68, 0.053], [0.8, 0.028], [0.89, 0.013], [0.965, 0.007]]);
  const lip = line([[0, 0.001], [0.03, -0.003], [0.055, -0.003], [0.075, 0.005]]), M = 11 / 22;
  const at = (t, h) => {
    const p = oval(h, wide(t), top(t), low(t), 2.05), e = step(0.1, 0.07, t);
    if (e > 0 && Math.abs(h - M) < 0.001) { p[0] *= 1 - 0.1 * e; p[1] += (lip(t) - p[1]) * e; }
    return [p[0], p[1], t - 0.5];
  };
  const A = col(0x3b332d), B = col(0x5d5147), W = col(0xb9b3a6), D = col(0x15120f);
  const skin = (t, a, v, c) => {
    const m = 0.5 * blotch(t, a, 10, 7, 3) + 0.3 * blotch(t, a, 27, 15, 4);
    return c.copy(A).lerp(B, Math.min(1, Math.max(0, 0.4 + m - 0.2 * v))).lerp(W, Math.min(0.92, Math.max(0, step(0.4, 0.1, t + 0.12 * (1 - v) * step(0.12, 0.3, t) + 0.09 * m))));
  };
  const e = at(0.128, 0.5);
  const parts = [trunk(78, 44, 0.965, at, (t, h, side, c, a) => {
    skin(t, a, Math.cos(h * Math.PI), c).lerp(D, 0.62 * Math.exp(-((t - 0.13) ** 2) / 0.00028 - ((h - 0.5) ** 2) / 0.006));
    if (Math.abs(h - M) < 0.001) c.lerp(D, 0.85 * step(0.08, 0.068, t) * step(0.01, 0.04, t));      // (seen from the front, the line of the mouth is lost at the tip)
  })], F = (t, a) => (q, u, up, c) => skin(t + u * 0.04, a + q, 0.5, c).lerp(D, 0.25 * q);
  for (const s of [1, -1]) {
    parts.push(bead(s * (e[0] - 0.0012), e[1], e[2], 0.0056, 0x070605));
    parts.push(thread(at, s, [0.02, 0.68], [0.055, 0.76], 0.002, 0x857c70));      // one of the pair of creases under the throat
    parts.push(foil([[[0, 0.001, 0.365], [0, 0.001, 0.478]], [[s * 0.016, 0.001, 0.385], [s * 0.016, 0.001, 0.484]], [[s * 0.055, 0.001, 0.42], [s * 0.055, 0.001, 0.488]], [[s * 0.105, 0.001, 0.456], [s * 0.105, 0.001, 0.496]], [[s * 0.138, 0.001, 0.488], [s * 0.138, 0.001, 0.505]]], [0.14, 0.08], F(0.92, s > 0 ? 1 : 4), 12, 10));
    parts.push(foil([[[s * 0.05, -0.042, -0.272], [s * 0.05, -0.044, -0.232]], [[s * 0.078, -0.06, -0.262], [s * 0.076, -0.062, -0.219]], [[s * 0.096, -0.074, -0.24], [s * 0.092, -0.075, -0.199]], [[s * 0.106, -0.082, -0.212], [s * 0.102, -0.082, -0.182]]], [0.2, 0.13], F(0.42, s > 0 ? 2 : 5), 10, 10));
  }
  parts.push(foil([[[0, 0.056, 0.135], [0, 0.044, 0.215]], [[0, 0.081, 0.165], [0, 0.071, 0.207]], [[0, 0.1, 0.196], [0, 0.095, 0.214]]], [0.2, 0.12], F(0.62, 0), 9, 8));
  for (let i = 0; i < 34; i++) {
    const s = i % 2 ? 1 : -1, t = 0.1 + nth(i + 7) * 0.62, h = 0.06 + nth(i + 47) * 0.56, dt = 0.05 + nth(i + 87) * 0.13, dh = (nth(i + 127) - 0.5) * 0.42;
    for (const o of i % 3 ? [0] : [0, 0.018]) parts.push(thread(at, s, [t, h + o], [Math.min(0.9, t + dt), h + dh + o], 0.0022 + 0.0016 * nth(i + 167), t < 0.3 ? 0x8d8478 : 0xb3aa9b, 5));
  }
  return join(L, parts);
}

// Northern elephant seal, a cow: a fat spindle with no ears to be seen and great black eyes, her short front flippers laid
// flat along her sides. She swims with the hind pair, held together like the tail of a fish and swept from side to side.
export function elephantSeal(L) {
  const top = line([[0, 0.002], [0.008, 0.017], [0.03, 0.026], [0.05, 0.038], [0.075, 0.049], [0.11, 0.055], [0.16, 0.061], [0.24, 0.081], [0.34, 0.101], [0.45, 0.104], [0.57, 0.089], [0.69, 0.063], [0.79, 0.039], [0.87, 0.022]]);
  const low = line([[0, 0.002], [0.008, 0.017], [0.03, 0.027], [0.07, 0.037], [0.12, 0.053], [0.18, 0.076], [0.26, 0.099], [0.36, 0.116], [0.46, 0.113], [0.58, 0.092], [0.7, 0.062], [0.8, 0.037], [0.87, 0.022]]);
  const wide = line([[0, 0.002], [0.008, 0.018], [0.03, 0.029], [0.06, 0.044], [0.095, 0.053], [0.14, 0.058], [0.2, 0.077], [0.28, 0.104], [0.38, 0.12], [0.48, 0.116], [0.6, 0.092], [0.71, 0.062], [0.8, 0.037], [0.87, 0.02]]);
  const A = col(0x2a1e15), B = col(0x5a4838), N = col(0x0e0b0a), at = (t, h) => [...oval(h, wide(t), top(t), low(t), 2.1), t - 0.5];
  const skin = (t, a, v, c) => c.copy(A).lerp(B, Math.min(1, Math.max(0, 0.4 - v * 0.42 + 0.4 * blotch(t, a, 10, 7, 2) + 0.3 * blotch(t, a, 30, 18, 5) + 0.25 * step(0.14, 0.05, t))));
  const parts = [trunk(56, 36, 0.87, at, (t, h, side, c, a) => { skin(t, a, Math.cos(h * Math.PI), c).lerp(N, step(0.016, 0.006, t) * step(0.7, 0.5, h)); if (t > 0.018 && t < 0.07 && Math.abs(h - 0.61) < 0.02) c.lerp(N, 0.6); })];
  const web = (up) => (q, u, side, c) => c.copy(A).lerp(B, up * (1 - q)).lerp(N, 0.25 * q + 0.2 * (0.5 + 0.5 * Math.cos(u * 25)));      // the fingers show through
  const hand = (q, u, side, c) => c.copy(A).lerp(B, 0.55 - 0.25 * q).lerp(N, 0.35 * step(0.4, 0.9, q) * (0.5 + 0.5 * Math.cos(u * 31)) + 0.35 * step(0.93, 0.99, q));      // five fingers, and their claws
  for (const s of [1, -1]) {
    const e = at(0.068, 0.33), r = at(0.265, 0.62), b = at(0.36, 0.66); parts.push(bead(s * (e[0] - 0.004), e[1], e[2], 0.0115, 0x040303));
    for (let i = 0; i < 4; i++) parts.push(thread(at, s, [0.022 + i * 0.004, 0.52 + i * 0.03], [0.052 + i * 0.006, 0.53 + i * 0.05], 0.0013, 0x9c917e, 4));      // whiskers, laid back
    parts.push(foil([[[s * (r[0] - 0.022), r[1] + 0.014, r[2] - 0.016], [s * (r[0] - 0.022), r[1] - 0.034, r[2] + 0.004]], [[s * (r[0] + 0.006), r[1] + 0.002, r[2] + 0.03], [s * (r[0] + 0.002), r[1] - 0.045, r[2] + 0.04]], [[s * (b[0] + 0.006), b[1] - 0.002, b[2] - 0.012], [s * (b[0] + 0.001), b[1] - 0.036, b[2] - 0.012]], [[s * (b[0] + 0.007), b[1] - 0.019, b[2] + 0.03], [s * (b[0] + 0.005), b[1] - 0.031, b[2] + 0.024]]], [0.2, 0.08], hand, 14, 14));
    // a hind flipper: upright, the long toes at its two edges
    parts.push(foil([[[s * 0.01, 0.016, 0.345], [s * 0.01, -0.016, 0.345]], [[s * 0.016, 0.032, 0.39], [s * 0.016, -0.032, 0.39]], [[s * 0.022, 0.058, 0.44], [s * 0.022, -0.056, 0.44]], [[s * 0.03, 0.09, 0.5], [s * 0.03, -0.086, 0.497]]], [0.3, 0.05], web(0.45), 12, 12));
  }
  return join(L, parts);
}
