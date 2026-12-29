// The bodies of what passes in a fall (rush.js). Each is one length along z, nose at -z, middle at 0, in metres, and
// light: hundreds are drawn at once.
import * as THREE from '../vendor/three.module.js';
import { merge, paint } from './geo.js';
import { col, hull, fin, key } from './hull.js';
export { hull, fin } from './hull.js';
export { anchovy, lanternfish, hake, gossamerWorm, rattailFish, giantGrenadier } from './pass-fish.js';
export { phantomJelly } from './pass-jelly.js';
export { blueWhale, spermWhale, bairdsWhale, seaLion, humpback } from './pass-whales.js';
export { cuviersWhale, elephantSeal } from './pass-divers.js';
export { whiteSided, risso } from './pass-dolphins.js';
export { blueShark, viperfish } from './pass-hunters.js';
export { sixgill, sleeper } from './pass-visitors.js';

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
export { crownJelly, helmetJelly, sirenRope, blackSeadevil, glowTips, commonSiphonophore } from './pass-glow.js';
