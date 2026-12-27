// Passing the window in the falls: the giant phantom jelly.
import * as THREE from '../vendor/three.module.js';
import { key, blotch } from './hull.js';

// Giant phantom jelly: a bell like a bowler hat, a tall soft dome on a thick rolled brim with the gut showing dull red
// through it, and four mouth arms many times as long. An arm leaves the middle as a narrow gutter, opens into a broad
// folded sheet, plum outside and crimson in, and ends in a paddle. It is hung upright and always seen from its x side
// (rush.js, hang), so what the light should find in it is painted for that side.
// Its row gives it metal and no polish: a plain skin this dark throws back a white haze that drowns the red, and so the
// haze is the skin's own colour, brightest where the eye skims it, as velvet's is.
export function phantomJelly(L) {
  const pos = [], cols = [], idx = [], c = new THREE.Color(), top = -L / 2, ink = (r, g, b) => new THREE.Color(r, g, b), sat = (x) => Math.min(1, Math.max(0, x));
  // Rows of points round a closed body. The corners are shared, so it is all one soft surface; the far half is split
  // along the other diagonal, or the two faces of a thin twisted sheet would cut through each other.
  const skin = (rows, seg, ring) => {
    const o = pos.length / 3;
    for (let i = 0; i <= rows; i++) ring(i / rows, (x, y, z) => { pos.push(x, y, z); cols.push(c.r, c.g, c.b); });
    for (let i = 0; i < rows; i++) for (let k = 0; k < seg; k++) { const a = o + i * seg + k, b = o + i * seg + ((k + 1) % seg), A = a + seg, B = b + seg; if (k < seg / 2) idx.push(a, b, A, b, B, A); else idx.push(a, b, B, a, B, A); }
  };
  // (linear light, and hardly any green or blue: the water passes three times as much of those as of red)
  const plum = ink(0.115, 0.01, 0.012), red = ink(0.22, 0.004, 0.005), glow = ink(0.36, 0.006, 0.007), pale = ink(0.19, 0.024, 0.027);
  // the bell, from the crown down over the brim and back in underneath: [radius, how far down]
  const side = new THREE.SplineCurve([[0, 0], [0.17, 0.014], [0.3, 0.06], [0.39, 0.145], [0.435, 0.25], [0.452, 0.35], [0.49, 0.43], [0.575, 0.475], [0.63, 0.54], [0.625, 0.62], [0.56, 0.675], [0.47, 0.665], [0.38, 0.62], [0.27, 0.585], [0.13, 0.575], [0, 0.572]].map((p) => new THREE.Vector2(...p)));
  skin(34, 120, (t, put) => {
    const p = side.getPoint(t), brim = sat((p.x - 0.42) / 0.16), under = t > 0.62;
    for (let k = 0; k < 120; k++) {
      const a = (k / 120) * Math.PI * 2, rib = Math.cos(a * 30), r = p.x * (1 + brim * (0.035 * Math.sin(a * 3 + 1) + 0.02 * Math.sin(a * 5) + (under ? 0.012 * rib : 0)));
      if (under) c.copy(plum).lerp(pale, sat(brim * (0.75 + 0.5 * rib))).multiplyScalar(0.55 + 0.45 * brim);
      else c.copy(plum).lerp(pale, 0.2 * brim + 0.45 * (1 - brim) * Math.pow(Math.sin(a), 4)).multiplyScalar(1 + 0.16 * blotch(t, a, 7, 11, 3) + 0.05 * brim * rib).lerp(glow, 0.65 * Math.cos(a) ** 2 * Math.sin(Math.PI * sat((t - 0.07) / 0.37)) ** 2);
      put(r * Math.cos(a), r * Math.sin(a), top + p.y + 0.1 * r * Math.sin(a) + brim * (0.04 * Math.sin(a * 2 + 0.6) + 0.022 * Math.sin(a * 5 + 2)));
    }
  });
  const wide = key([0.09, 0.22, 0.36, 0.42, 0.42, 0.39, 0.35, 0.31, 0.27, 0.23, 0.21, 0.24, 0.17]), M = 14, u = [], v = [], bend = [], lie = [];
  for (let i = 0; i < 4; i++) {
    // each hangs at its own distance, so that they cross without touching, and turns over once on the way down: plum, then crimson, or the other way about
    const a0 = -i * Math.PI / 2 - 0.6, len = L - 0.5 - [0, 1.5, 0.7, 2.2][i], deep = [0.7, -0.22, -0.66, 0.2][i], turn = [0.42, 0.62, 0.3, 0.52][i], flat = [0.5, -0.5, -0.5, -1.5][i] * Math.PI;
    skin(110, M * 2 + 2, (t, put) => {
      const z = t * len, end = Math.sqrt(sat((1 - t) * 30)) * sat(t * 110), w = wide(t) * end, away = sat(z / 1.5) ** 2 * (3 - 2 * sat(z / 1.5)), th = (0.01 + 0.03 * Math.exp(-z * 0.7)) * end;
      // across the sheet: which way the cloth runs at each step from edge to edge, added up. It curls in, falls in folds, and is frilled at the edges
      const curl = 0.3 + 1.2 * Math.exp(-z * 1.7) + 0.4 * Math.sin(z * 1.1 + i * 2);
      const run = (s) => curl * s + (0.35 + 0.6 * away) * Math.sin(s * 6.2 + i * 1.3 + z * 0.35) + 0.95 * s * Math.abs(s) * Math.sin(z * 7.5 + Math.sign(s) * 1.1 + i * 2);
      u[0] = v[0] = 0;
      for (let k = 0; k <= M; k++) {
        const s = (k / M) * 2 - 1, h = run(s - 1 / M); lie[k] = run(s); bend[k] = (run(s + 0.05) - run(s - 0.05)) * 10;
        if (k) { u[k] = u[k - 1] + Math.cos(h) * w * 2 / M; v[k] = v[k - 1] + Math.sin(h) * w * 2 / M; }
      }
      const o = sat((t - turn) / 0.34 + 0.5), tw = (a0 + Math.PI / 2) * (1 - away) + away * (flat + 0.3 * Math.sin(t * 8 + i * 2)) + (i % 2 ? 1 : -1) * Math.PI * o * o * (3 - 2 * o), e = Math.cos(tw), f = Math.sin(tw);
      const cx = Math.cos(a0) * 0.16 * (1 - away) + deep * away, cy = Math.sin(a0) * (0.17 + 0.24 * away - 0.75 * t) - 0.42 * Math.sin(t * 5.2 + i * 1.9) * t;
      for (let j = 0; j < M * 2 + 2; j++) {      // (each face has its own points along the lips, or the light would die there)
        const inn = j > M, k = inn ? M * 2 + 1 - j : j, s = (k / M) * 2 - 1, h = (inn ? 1 : -1) * th * (1 - s * s), n = v[k] - v[M / 2] + h * Math.cos(lie[k]), q = u[k] - u[M / 2] - h * Math.sin(lie[k]);
        // dark down in the folds, paler along the lip, and faintly stranded all its length
        c.copy(inn ? red : plum).multiplyScalar((0.62 + 0.38 * Math.max(-1, Math.min(1, (inn ? -1 : 1) * bend[k] * 0.22))) * (1 + 0.14 * Math.sin(k * 2.4 + i))).lerp(pale, 0.3 * Math.pow(Math.abs(s), 8)).multiplyScalar(1 - 0.15 * t);
        put(cx + e * q - f * n, cy + f * q + e * n, top + 0.5 + z);
      }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
