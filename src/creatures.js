// Every animal in the game, modelled from code. Sizes are in metres and follow published figures
// where the species entry gives one. Each builder returns one merged geometry with vertex colours.
import * as THREE from '../vendor/three.module.js';
import { paint, place, merge, tubeAlong, lathe, ribbon, roughen, smooth, tag, V } from './geo.js';
import { rng, gnoise } from './noise.js';

const noise3 = (x, y, z) => gnoise(x + z * 0.7, y - z * 0.4, 3);

// Jelly-shader values per vertex: [pulse with the bell, trail and wave, kind]. Kind: 0 soft jelly,
// 1 comb (flashes as its row beats; the second value is then how far along the row it sits), 2 light
// organ, 3 solid flesh, 4 clear jelly, 5 jelly dyed right through, 6 skin (solid, the near side only),
// 7 the lining of a hollow (solid, seen only from inside it). One piece, one kind. (5.4 is a solid
// body of dyed jelly, shaded by how much of it the eye looks through: the comb jelly.)
function anim(geo, fn) {
  const p = geo.attributes.position, arr = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const a = fn(p.getX(i), p.getY(i), p.getZ(i)); arr[i * 3] = a[0]; arr[i * 3 + 1] = a[1]; arr[i * 3 + 2] = a[2] || 0; }
  geo.setAttribute('aAnim', new THREE.BufferAttribute(arr, 3));
  return geo;
}

// ---------------------------------------------------------------- seafloor animals ----------
// Scotoplanes: a plump sea cucumber with skin you can half see through, walking the mud on a few fat
// tube feet. Long papillae stand up from its back like feelers, and a ring of short tentacles under
// the front end pats mud into its mouth. Front is -z.
export function seaPig() {
  const r = rng(23), parts = [], p = new THREE.Vector3();
  const L = 0.066, W = 0.037, HT = 0.033, HB = 0.022, NU = 16, NV = 12;
  const mid = (u) => 0.047 - 0.012 * Math.pow(1 - u, 2.2) + 0.004 * u * u;      // the front end dips toward the mud
  const fat = (u) => Math.pow(Math.sin(Math.PI * u), 0.72);                     // blunt at both ends
  // a point on the skin: u from the front end to the back, th round the body (0 = right side, up = pi / 2)
  const skin = (u, th, out) => {
    const sn = Math.sin(th);
    const s = fat(u) * (1 + 0.04 * Math.sin(u * 31 + 1.4 * sn) + 0.05 * noise3(u * 7, Math.cos(th) * 1.6, sn * 1.6));   // rings of slack skin, and no two lumps alike
    return out.set(W * s * Math.cos(th), mid(u) + (sn >= 0 ? HT : HB) * s * sn, -L * Math.cos(Math.PI * u));
  };
  // body. The gut, packed with mud, shows through the flank as a darker winding band.
  const pos = [], col = [], idx = [], c = new THREE.Color();
  const cTop = new THREE.Color(0xf0c4b8), cSide = new THREE.Color(0xe49082), cBelly = new THREE.Color(0xc87f74), cGut = new THREE.Color(0x6e4846);
  const uAt = (i) => 0.015 + 0.97 * (i / NU);
  for (let i = 0; i <= NU; i++) for (let k = 0; k < NV; k++) {
    const u = uAt(i), th = (k / NV) * Math.PI * 2, sn = Math.sin(th), t = (sn + 1) / 2;
    skin(u, th, p); pos.push(p.x, p.y, p.z);
    if (t < 0.5) c.copy(cBelly).lerp(cSide, t * 2); else c.copy(cSide).lerp(cTop, t * 2 - 1);
    const line = -0.2 + 0.38 * Math.sin(u * Math.PI * 2.6 + (Math.cos(th) < 0 ? 1.3 : 0));
    c.lerp(cGut, 0.72 * Math.exp(-Math.pow((sn - line) / 0.26, 2)) * Math.pow(Math.sin(Math.PI * u), 1.5));
    col.push(c.r, c.g, c.b);
  }
  for (let i = 0; i < NU; i++) for (let k = 0; k < NV; k++) {
    const k2 = (k + 1) % NV, a = i * NV + k, b = i * NV + k2, d = a + NV, e = b + NV;
    idx.push(a, b, d, b, e, d);
  }
  for (const [i, z, flip] of [[0, -L, false], [NU, L, true]]) {      // close the two ends
    const centre = pos.length / 3;
    pos.push(0, mid(uAt(i)), z); col.push(cSide.r, cSide.g, cSide.b);
    for (let k = 0; k < NV; k++) { const a = i * NV + k, b = i * NV + (k + 1) % NV; if (flip) idx.push(centre, a, b); else idx.push(centre, b, a); }
  }
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  body.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  body.setIndex(idx);
  body.computeVertexNormals();
  parts.push(body);
  // tube feet: six pairs low on the flanks, fattest amidships, each caught at a different point of its stride
  [0.2, 0.33, 0.46, 0.59, 0.72, 0.84].forEach((u, i) => {
    for (const sx of [-1, 1]) {
      skin(u, sx > 0 ? -0.62 : Math.PI + 0.62, p);
      const big = 0.75 + 0.5 * Math.sin(Math.PI * (u * 0.9 + 0.1));
      const step = 0.009 * Math.sin(i * 2.2 + (sx > 0 ? 0 : 1.7)) + (r() - 0.5) * 0.004, out = sx * (0.006 + r() * 0.005);
      const pts = [V(p.x * 0.78, p.y + 0.006, p.z), V(p.x + out * 0.5, p.y - 0.006, p.z + step * 0.3), V(p.x + out, p.y * 0.42, p.z + step * 0.75), V(p.x + out * 1.15, 0, p.z + step)];
      const rad = (t) => (0.0098 - 0.0062 * t + 0.0022 * Math.exp(-Math.pow((t - 0.93) / 0.07, 2))) * big;      // a small pad where it meets the mud
      parts.push(paint(tubeAlong(pts, rad, 5), 0xf6e0d8, 0xe2a094, 0, 0.032));
    }
  });
  // papillae: two long pairs toward the front and a short pair behind, each curling its own way
  for (const [u, len, lean, curl] of [[0.2, 0.1, -0.5, 0.9], [0.45, 0.07, 0.05, 0.8], [0.78, 0.03, 0.35, 0.5]]) for (const sx of [-1, 1]) {
    skin(u, sx > 0 ? 1.08 : Math.PI - 1.08, p);
    const d = V(sx * 0.3, 0.95, lean), bend = V(sx * (0.35 + r() * 0.45), -0.55 - r() * 0.3, curl * (0.6 + r() * 0.8)).multiplyScalar(Math.min(1, len / 0.07));   // the short ones stand nearly straight
    const pts = [V(p.x * 0.9, p.y - 0.004, p.z)], q = pts[0].clone(), dir = new THREE.Vector3();
    for (let k = 0; k < 6; k++) { dir.copy(d).addScaledVector(bend, Math.pow(k / 5, 1.5)).normalize(); q.addScaledVector(dir, len / 6); pts.push(q.clone()); }
    const base = 0.0046 * Math.pow(len / 0.1, 0.35);
    parts.push(paint(tubeAlong(pts, (t) => base * (1 - 0.62 * t), 5, true, true), 0xeebdb0, 0xf6ddd5, 0.07, 0.15));
  }
  // feeding tentacles: ten of them round the mouth, each ending in a flat pad laid on the mud
  const mouthY = 0.026, mouthZ = -0.05;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3, ca = Math.cos(a), sa = Math.sin(a), reach = 0.017 + r() * 0.006;
    const tip = V(ca * reach, 0.003 + r() * 0.003, mouthZ - 0.006 + sa * reach * 0.9);
    parts.push(paint(tubeAlong([V(ca * 0.007, mouthY, mouthZ + sa * 0.007), V(ca * reach * 0.75, mouthY * 0.55, mouthZ - 0.004 + sa * reach * 0.7), tip], 0.0034, 3), 0xc78b7f));
    const pad = new THREE.SphereGeometry(1, 5, 3);
    place(pad, tip.x, tip.y + 0.001, tip.z, 0, a, 0, [0.0068, 0.0036, 0.0068]);
    parts.push(paint(pad, 0x9a7868));
  }
  return merge(parts);
}

export function brittleStar(seed = 1) {
  const r = rng(seed), parts = [];
  const R = 0.015, H = 0.005, turn = r() * 6.28;                // the disc: half its width, its height, and which way arm 0 points
  const BODY = new THREE.Color(0xc98a58), DARK = new THREE.Color(0x7d4a2c), PALE = new THREE.Color(0xf2dcc0), c = new THREE.Color();
  // The disc is a low cushion, five-sided with its corners between the arms. On its back, either side of
  // each arm, sits a pale oval plate; the middle is a shade darker.
  {
    const SEG = 40, RING = 7, pos = [], col = [], idx = [];
    for (let j = 0; j <= RING; j++) for (let k = 0; k < SEG; k++) {
      const rho = j / RING, th = (k / SEG) * Math.PI * 2;
      const five = Math.cos(5 * (th - turn));                     // 1 over an arm, -1 half way between two
      const rad = R * rho * (1 - 0.07 * five * rho);
      pos.push(Math.cos(th) * rad, 0.0012 + H * Math.sqrt(Math.max(0, 1 - Math.pow(rho, 4))), Math.sin(th) * rad);
      const off = Math.acos(Math.max(-1, Math.min(1, five))) / 5;  // angle to the nearest arm, 0 to 0.63
      const plate = Math.exp(-Math.pow((off - 0.22) / 0.1, 2) - Math.pow((rho - 0.7) / 0.17, 2));
      c.copy(BODY).lerp(DARK, 0.4 * Math.exp(-Math.pow(rho / 0.4, 2)) + 0.35 * Math.pow(rho, 6)).lerp(PALE, 0.85 * plate);
      col.push(c.r, c.g, c.b);
    }
    for (let j = 0; j < RING; j++) for (let k = 0; k < SEG; k++) {
      const a = j * SEG + k, b = j * SEG + (k + 1) % SEG;
      idx.push(a, b, a + SEG, b, b + SEG, a + SEG);                 // wound to face upward
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    parts.push(g);
  }
  // Each arm is a string of short joints, thick at the disc and whip-thin at the tip, banded every few
  // joints, with a short spine out to each side of every joint. It lies on the mud in a loose curve.
  const N = 22, spinePos = [], spineCol = [];
  const put = (p, k) => { spinePos.push(p.x, p.y, p.z); spineCol.push(k.r, k.g, k.b); };
  for (let i = 0; i < 5; i++) {
    const a0 = turn + (i / 5) * Math.PI * 2 + (r() - 0.5) * 0.2;
    const L = 0.1 + r() * 0.035, ds = L / (2 * N);
    const sweep = (r() - 0.5) * 1.5, wave = 0.4 + r() * 0.7, ph = r() * 6.28, f = 0.8 + r();
    const thick = (t) => 0.0032 * Math.pow(1 - t, 0.8) + 0.00045;
    let x = Math.cos(a0) * R * 0.5, z = Math.sin(a0) * R * 0.5;
    const pts = [], rads = [], stops = [];
    for (let k = 0; k <= 2 * N; k++) {
      const t = k / (2 * N), a = a0 + sweep * t + wave * Math.pow(t, 0.7) * (Math.sin(ph + 6.2832 * f * t) - Math.sin(ph) * (1 - t));
      const rr = thick(t) * (k % 2 ? 1 : 0.76);                  // pinched at every joint
      pts.push(V(x, thick(t), z)); rads.push(rr);
      c.copy(BODY).lerp(Math.floor(k / 6) % 2 ? DARK : PALE, Math.floor(k / 6) % 2 ? 0.22 : 0.38).lerp(DARK, k % 2 ? 0 : 0.35);
      stops.push([t, c.getHex()]);
      if (k % 2 && k > 2 && k < 2 * N - 4) {
        const T = V(Math.cos(a), 0, Math.sin(a)), S = V(-Math.sin(a), 0, Math.cos(a)), y = thick(t) * 0.5;
        const tipC = c.clone().lerp(PALE, 0.5), len = rr * 0.95 + 0.0005;
        for (const sg of [-1, 1]) {
          const b0 = V(x, y, z).addScaledVector(S, sg * rr * 0.7).addScaledVector(T, -ds * 0.5);
          const b1 = V(x, y, z).addScaledVector(S, sg * rr * 0.7).addScaledVector(T, ds * 0.5);
          const tp = V(x, y * 0.6, z).addScaledVector(S, sg * (rr + len)).addScaledVector(T, ds * 1.5);
          put(b0, c); put(b1, c); put(tp, tipC); put(b0, c); put(tp, tipC); put(b1, c);   // seen from above and from below
        }
      }
      x += Math.cos(a) * ds; z += Math.sin(a) * ds;
    }
    const arm = tubeAlong(pts, (t) => rads[Math.round(t * 2 * N)], 6, true, true);
    const p = arm.attributes.position;
    for (let k = 0; k < p.count; k++) p.setY(k, p.getY(k) * 0.72);                        // an arm is wider than it is tall
    arm.computeVertexNormals();
    parts.push(paintAlong(arm, 6, stops));
  }
  const spines = new THREE.BufferGeometry();
  spines.setAttribute('position', new THREE.Float32BufferAttribute(spinePos, 3));
  spines.setAttribute('color', new THREE.Float32BufferAttribute(spineCol, 3));
  spines.computeVertexNormals();
  parts.push(spines);
  return merge(parts);
}

// Liponema, the pom-pom anemone. There is hardly any column to it: the mouth disc is spread wide and
// folded down over the body on every side, like a mop head, so nearly all that shows is tentacles.
// A few hundred of them, short, thick as a finger and blunt at the tip, packed shoulder to shoulder
// from the lips to the rim: they flop every which way round the mouth and hang limp toward the mud
// at the edge. Flesh pink at the root, paler toward the tip.
export function pomPom(seed = 2) {
  const r = rng(seed), parts = [];
  const R = 0.1, H = 0.066;                                  // the mound under the tentacles: half its width, and its height
  const dome = new THREE.SphereGeometry(1, 20, 9, 0, Math.PI * 2, 0, Math.PI * 0.56);
  place(dome, 0, 0, 0, 0, 0, 0, [R * 0.93, H * 0.93, R * 0.93]);
  parts.push(paint(roughen(dome, 0.05, 3, noise3), 0xa85c4c, 0xc88072, 0, H));     // what shows between tentacles is in their shade
  // the mouth: a ring of puckered lips with the slit dark between them, all but lost among the tentacles
  const lips = new THREE.SphereGeometry(1, 12, 6);
  place(lips, 0, H * 0.93, 0, 0, 0, 0, [0.015, 0.0065, 0.0125]);
  parts.push(paint(lips, 0xcb7d6e));
  const slit = new THREE.SphereGeometry(1, 8, 4);
  place(slit, 0, H * 0.93 + 0.0052, 0, 0, 0, 0, [0.0095, 0.0026, 0.003]);
  parts.push(paint(slit, 0x5a2e2c));
  const N = 270, SEG = 5, GOLD = Math.PI * (3 - Math.sqrt(5)), EL = Math.PI * 0.53, SPAN = 1 - Math.cos(EL), down = V(0, -1, 0);
  const roots = [0xc7705f, 0xbd6656, 0xcf7c6a], tips = [0xf4cbc2, 0xf0c0b6, 0xf7d9d2];
  const girth = [1, 1, 0.97, 0.94, 0.92, 0.9, 0.66, 0.05];   // a finger with a round end, not a pipe
  for (let i = 0; i < N; i++) {
    // an even cover over the whole mound, a little crowded toward the mouth; rho is 0 at the lips, 1 at the rim
    const el = Math.acos(1 - (0.018 + 0.982 * Math.pow((i + 0.5) / N, 1.1)) * SPAN) + (r() - 0.5) * 0.04;
    const rho = Math.min(1, el / EL), az = i * GOLD + (r() - 0.5) * 0.6;
    const sn = Math.sin(el), cs = Math.cos(el), ca = Math.cos(az), sa = Math.sin(az);
    const p0 = V(R * 0.86 * sn * ca, H * 0.86 * cs, R * 0.86 * sn * sa);
    const out = V(sn * ca / R, cs / H, sn * sa / R).normalize(), side = V(-sa, 0, ca), away = V(ca, 0, sa);
    const L = (0.03 + 0.03 * r()) * (0.55 + 0.45 * rho);       // short round the mouth, longest at the rim
    const w = 0.0058 + 0.002 * r(), floor = w * 0.85;
    // where its tip ends up pointing: the inner ones flop over whichever way, the rim ones hang
    const flop = r() * Math.PI * 2;
    const end = out.clone().addScaledVector(V(Math.cos(flop), 0, Math.sin(flop)), 0.8 * (1 - rho))
      .addScaledVector(side, (r() - 0.5) * 0.7).addScaledVector(down, 0.35 + 2.3 * rho * rho).normalize();
    const pts = [p0], dir = out.clone();
    let p = p0.clone().addScaledVector(out, 0.012), lying = false;       // the root is inside the mound
    pts.push(p.clone());
    for (let k = 1; k <= SEG - 1; k++) {
      if (lying) dir.set(dir.x + away.x * 0.6, 0, dir.z + away.z * 0.6).normalize();     // the mud turns it outward
      else dir.copy(out).lerp(end, k / (SEG - 1)).normalize();              // one even curve, no knuckle near the tip
      p = p.clone().addScaledVector(dir, L / (SEG - 1));
      if (p.y < floor) { p.y = floor; lying = true; }
      pts.push(p);
    }
    if (lying) dir.y = Math.max(dir.y, 0);
    pts.push(p.clone().addScaledVector(dir, w * 0.7), p.clone().addScaledVector(dir, w));
    for (const q of pts) if (q !== p0) q.y = Math.max(q.y, floor * 0.9);
    const g = tubeAlong(pts, (t) => w * girth[Math.round(t * (pts.length - 1))], 5, false, true);
    const root = roots[Math.floor(r() * 3)], tip = tips[Math.floor(r() * 3)];
    parts.push(paintAlong(g, 5, [[0, root], [0.3, root], [0.72, tip], [1, tip]]));
  }
  return merge(parts);
}

// Colour a tubeAlong tube along its length: stops = [[t, hex], ...], t = 0 at its first point, 1 at its last.
function paintAlong(geo, sides, stops) {
  const n = geo.attributes.position.count, rings = Math.floor(n / sides), arr = new Float32Array(n * 3);
  const c = new THREE.Color(), d = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const ring = Math.floor(i / sides);
    const t = ring < rings ? ring / (rings - 1) : i - rings * sides;      // a closed tube ends with its two cap centres
    let k = 0;
    while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
    c.setHex(stops[k][1]).lerp(d.setHex(stops[k + 1][1]), Math.min(1, Math.max(0, (t - stops[k][0]) / (stops[k + 1][0] - stops[k][0]))));
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

// Umbellula, the droopy sea pen: one bare stalk rooted in the mud that nods over at the top, where a
// cluster of big polyps hangs. Each polyp is a soft tube that opens eight feathered tentacles.
export function seaPen() {
  const r = rng(41), parts = [];
  const TOP = 0.66, CROOK = 0.085, NOD = 1.85;                   // where the stalk starts to nod, how tightly, how far over
  const stalk = [];
  for (let k = 0; k <= 10; k++) { const t = k / 10; stalk.push(V(0.014 * Math.sin(t * 3.4), -0.1 + (TOP + 0.1) * t, 0.008 * Math.sin(t * 2.2 + 1))); }
  const S = stalk[10];
  for (let k = 1; k <= 8; k++) { const f = NOD * (k / 8) ** 1.25; stalk.push(V(S.x + CROOK * (1 - Math.cos(f)), S.y + CROOK * Math.sin(f), S.z + 0.006 * Math.sin(f * 1.4))); }
  // thin through the middle, swelling where the polyps grow from it
  parts.push(paintAlong(tubeAlong(stalk, (t) => 0.0062 - 0.0022 * Math.min(1, t * 3) + 0.004 * (Math.max(0, t - 0.7) / 0.3) ** 2, 7, true, true), 7,
    [[0, 0xb9a88e], [0.72, 0xd6c0a8], [0.9, 0xcf8a6c], [1, 0xb25a3f]]));

  const tip = stalk[stalk.length - 1], out = V(Math.sin(NOD), Math.cos(NOD), 0), e1 = V(0, 0, 1), e2 = V().crossVectors(out, e1), down = V(0, -1, 0);
  const at = (pts, f) => { const x = f * (pts.length - 1), k = Math.min(pts.length - 2, Math.floor(x)); return pts[k].clone().lerp(pts[k + 1], x - k); };
  const vane = [];                                              // the feathering of every tentacle, as loose triangles
  for (let i = 0; i < 11; i++) {
    const inner = i < 4;                                        // four hang from the tip, seven spread round them
    const az = (i / (inner ? 4 : 7)) * Math.PI * 2 + (inner ? 0.4 : 0) + (r() - 0.5) * 0.5, th = inner ? 0.35 + r() * 0.25 : 1.0 + r() * 0.45;
    const side = V().addScaledVector(e1, Math.cos(az)).addScaledVector(e2, Math.sin(az));
    const u = V().addScaledVector(out, Math.cos(th)).addScaledVector(side, Math.sin(th));
    const len = (inner ? 0.085 : 0.07) * (0.85 + r() * 0.35);
    const p = tip.clone().addScaledVector(out, -r() * 0.014).addScaledVector(side, 0.004), body = [p.clone()];
    for (let k = 1; k <= 6; k++) {
      u.addScaledVector(down, 0.1).normalize();                 // each polyp hangs under its own weight
      body.push(p.addScaledVector(u, len / 6).clone());
    }
    // slim where it joins the stalk, flaring to the mouth
    parts.push(paintAlong(tubeAlong(body, (t) => 0.0038 + 0.0026 * t + 0.0022 * t ** 4, 7, true, true), 7,
      [[0, 0xa9492f], [0.55, 0xc46546], [0.9, 0xdd8f6c], [1, 0xe8a888]]));

    const s1 = V().crossVectors(u, Math.abs(u.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)).normalize(), s2 = V().crossVectors(u, s1);
    const reachOut = 0.064 * (0.85 + r() * 0.35), spin = r() * 6.28;
    for (let j = 0; j < 8; j++) {
      const b = spin + (j / 8) * Math.PI * 2;
      const ray = V().addScaledVector(s1, Math.cos(b)).addScaledVector(s2, Math.sin(b));
      const across = V().crossVectors(u, ray);                  // the feathering lies flat to the mouth
      const open0 = 0.55 + r() * 0.2, open1 = 1.35 + r() * 0.35, L = reachOut * (0.85 + r() * 0.3);
      const q = p.clone().addScaledVector(ray, 0.006), arm = [q.clone()];
      for (let k = 1; k <= 4; k++) {
        const o = open0 + (open1 - open0) * (k / 4);            // opening wider toward the tip
        const dir = V().addScaledVector(u, Math.cos(o)).addScaledVector(ray, Math.sin(o)).addScaledVector(down, 0.03 * k).normalize();
        arm.push(q.addScaledVector(dir, L / 4).clone());
      }
      parts.push(paintAlong(tubeAlong(arm, (t) => 0.0019 - 0.0012 * t, 3, false, true), 3, [[0, 0xdd8f6c], [1, 0xefc0a6]]));
      for (let k = 0; k < 9; k++) {
        const f = 0.08 + 0.9 * (k / 9), a0 = at(arm, f), a1 = at(arm, f + 0.07), fwd = a1.clone().sub(a0).normalize();
        const reach = 0.0145 * Math.min(1, 0.35 + f * 5) * (1 - 0.7 * f);
        for (const sg of [-1, 1]) {
          const end = a0.clone().lerp(a1, 0.5).addScaledVector(across, sg * reach).addScaledVector(fwd, reach * 0.5);
          vane.push(a0.x, a0.y, a0.z, a1.x, a1.y, a1.z, end.x, end.y, end.z);
        }
      }
    }
  }
  const feather = new THREE.BufferGeometry();
  feather.setAttribute('position', new THREE.Float32BufferAttribute(vane, 3));
  feather.computeVertexNormals();
  parts.push(paint(feather, 0xe9b093));
  return merge(parts);
}

// Chionoecetes tanneri, the grooved Tanner crab of the canyon slope. A shell like a rounded triangle,
// narrow at the front, with swollen lobes over the gills and grooves between them; four pairs of long
// walking legs, each flat upper joint rising to a knee before the leg drops to a pointed toe; and a pair
// of slim claws carried folded in front of the mouth. About 13 cm across the shell. Front is -z.
export function crab() {
  const parts = [], c = new THREE.Color();
  const TOP = new THREE.Color(0xc4502a), PALE = new THREE.Color(0xe8b48c), DARK = new THREE.Color(0x8a3219), LIGHT = new THREE.Color(0xdc8552);
  const ss = (e0, e1, v) => { const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

  // the shell
  const outline = (z) => (0.56 + 0.44 * ss(-1, 0.25, z)) * (1 - 0.1 * ss(0.55, 1, z));
  const shell = new THREE.SphereGeometry(1, 28, 16);
  shell.deleteAttribute('uv');
  {
    const p = shell.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), z = p.getZ(i), x = p.getX(i) * outline(z), ax = Math.abs(x);
      const lobe = (cx, cz, wx, wz) => Math.exp(-(((ax - cx) / wx) ** 2 + ((z - cz) / wz) ** 2));
      const groove = 0.3 * lobe(0.25, 0.08, 0.075, 0.5) + 0.22 * Math.exp(-(((z + 0.1) / 0.08) ** 2)) * Math.exp(-((ax / 0.55) ** 2));
      const relief = 0.36 * lobe(0.52, 0.2, 0.26, 0.42) + 0.3 * lobe(0, -0.4, 0.2, 0.26) + 0.24 * lobe(0, 0.42, 0.17, 0.26) - groove;
      const wart = Math.max(0, noise3(x * 11, 3.1, z * 11)) * 0.16;
      p.setXYZ(i, x * 0.066, 0.048 + (y > 0 ? y * 0.024 * (1 + relief + wart) : y * 0.017), z * 0.064);
      if (y <= 0) c.copy(PALE).lerp(TOP, ss(-0.35, 0, y) * 0.8);
      else {
        c.copy(TOP).lerp(DARK, Math.min(1, groove * 2.2)).lerp(LIGHT, 0.5 * wart / 0.16 * ss(0.2, 0.7, y) + 0.35 * (1 - ss(0, 0.3, y)));
        c.multiplyScalar(0.9 + 0.16 * noise3(x * 4, 1.7, z * 4));
      }
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    shell.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  parts.push(smooth(shell));
  for (const sx of [-1, 1]) {
    // a row of short spines round the edge of the shell
    for (let k = 0; k < 8; k++) {
      const z = -0.72 + k * 0.2, x = Math.sqrt(1 - z * z) * outline(z), spine = new THREE.ConeGeometry(0.0026, 0.0075, 4);
      place(spine, sx * (x * 0.066 + 0.002), 0.0485, z * 0.064, 0, 0, -sx * 1.2);
      parts.push(paint(spine, 0xd9824f));
    }
    // the two horns of the rostrum, and an eye on a short stalk beside them
    const horn = new THREE.ConeGeometry(0.0042, 0.013, 5);
    place(horn, sx * 0.0062, 0.0505, -0.066, -Math.PI / 2 + 0.25, -sx * 0.18, 0);
    parts.push(paint(horn, 0xcf6a3a));
    parts.push(paint(tubeAlong([V(sx * 0.014, 0.047, -0.056), V(sx * 0.019, 0.0512, -0.0635)], 0.002, 5), 0xd0683a));
    const eye = new THREE.SphereGeometry(0.0031, 8, 6);
    place(eye, sx * 0.0198, 0.052, -0.0648);
    parts.push(paint(eye, 0x2a1a10));
  }

  // One joint of a limb: a tapered tube from a to b, flattened top to bottom, red above and pale below,
  // and paler where it meets the next joint.
  const limb = (a, b, r0, r1, flat = 0.62, toward = null) => {
    const dir = b.clone().sub(a), len = dir.length();
    dir.normalize();
    const side = V(dir.z, 0, -dir.x);
    if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
    side.normalize();
    const up = new THREE.Vector3().crossVectors(dir, side), T = [0, 0.14, 0.5, 0.86, 1], N = 6, pos = [], col = [], idx = [];
    T.forEach((t, i) => {
      const end = i === 0 || i === T.length - 1, r = (r0 + (r1 - r0) * t) * (end ? 0.76 : 1 + 0.07 * Math.sin(t * Math.PI));
      for (let k = 0; k < N; k++) {
        const ang = (k / N) * Math.PI * 2, cs = Math.cos(ang) * r, sn = Math.sin(ang) * r * flat;
        pos.push(a.x + dir.x * len * t + side.x * cs + up.x * sn, a.y + dir.y * len * t + side.y * cs + up.y * sn, a.z + dir.z * len * t + side.z * cs + up.z * sn);
        c.copy(PALE).lerp(TOP, 0.2 + 0.8 * (0.5 + 0.5 * Math.sin(ang)));
        if (end) c.lerp(PALE, 0.28);
        if (toward) c.lerp(toward, t);
        col.push(c.r, c.g, c.b);
      }
    });
    for (let i = 0; i < T.length - 1; i++) for (let k = 0; k < N; k++) {
      const k2 = (k + 1) % N, p0 = i * N + k, p1 = i * N + k2, p2 = p0 + N, p3 = p1 + N;
      idx.push(p0, p1, p2, p1, p3, p2);
    }
    const c0 = pos.length / 3, last = (T.length - 1) * N;
    pos.push(a.x - dir.x * r0 * 0.4, a.y - dir.y * r0 * 0.4, a.z - dir.z * r0 * 0.4, b.x + dir.x * r1 * 0.4, b.y + dir.y * r1 * 0.4, b.z + dir.z * r1 * 0.4);
    c.copy(PALE).lerp(TOP, 0.5); col.push(c.r, c.g, c.b);
    if (toward) c.copy(toward); col.push(c.r, c.g, c.b);
    for (let k = 0; k < N; k++) { const k2 = (k + 1) % N; idx.push(c0, k2, k, c0 + 1, last + k, last + k2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };

  // walking legs: [where along the body it joins, which way it points, how long it is]. No two legs stand
  // quite alike, as on a crab that has just stopped walking.
  const LEGS = [[-0.014, -0.58, 0.94], [0.004, -0.13, 1.08], [0.021, 0.31, 1.0], [0.036, 0.78, 0.8]];
  const TIP = new THREE.Color(0x6e2a16);
  LEGS.forEach(([cz, phi, k], i) => {
    for (const sx of [-1, 1]) {
      const wob = Math.sin(i * 2.3 + sx * 1.1), turn = phi + 0.07 * wob, ox = Math.cos(turn) * sx, oz = Math.sin(turn);
      const at = (d, y) => V(ox * d, y, cz + oz * d);
      const kneeD = 0.042 + 0.08 * k, kneeY = 0.04 + (0.05 + 0.006 * wob) * k, wristD = kneeD + 0.028 * k, wristY = kneeY - 0.004 * k;
      const ankleD = wristD + (0.064 + 0.006 * wob) * k, ankleY = wristY - 0.054 * k;
      const root = at(0.04, 0.04), knee = at(kneeD, kneeY), wrist = at(wristD, wristY), ankle = at(ankleD, ankleY), toe = at(ankleD + 0.03 * k, 0.002);
      parts.push(limb(root, knee, 0.0088, 0.0078, 0.56), limb(knee, wrist, 0.0072, 0.0066, 0.7), limb(wrist, ankle, 0.0062, 0.0044, 0.66), limb(ankle, toe, 0.004, 0.0009, 0.8, TIP));
    }
  });
  // claws: an arm that reaches out and forward, then folds back in so the hand hangs in front of the mouth
  const FINGER = new THREE.Color(0xf0d2b4);
  for (const sx of [-1, 1]) {
    const root = V(sx * 0.034, 0.038, -0.04), elbow = V(sx * 0.083, 0.052, -0.097), wrist = V(sx * 0.078, 0.046, -0.119), palm = V(sx * 0.052, 0.03, -0.156);
    parts.push(limb(root, elbow, 0.0085, 0.0078, 0.62), limb(elbow, wrist, 0.0076, 0.0072, 0.8), limb(wrist, palm, 0.0098, 0.0078, 0.86));
    parts.push(limb(palm, V(sx * 0.037, 0.0165, -0.188), 0.0054, 0.0009, 0.9, FINGER));                                    // the fixed finger
    parts.push(limb(V(palm.x, palm.y + 0.0045, palm.z), V(sx * 0.0345, 0.0295, -0.19), 0.0046, 0.0009, 0.9, FINGER));      // the finger that closes on it
  }
  return merge(parts);
}

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// a smooth curve through values spaced evenly from snout to tail
const curve = (k) => (t) => {
  const n = k.length - 1, x = Math.min(0.9999, Math.max(0, t)) * n, i = Math.floor(x), f = x - i;
  const a = k[Math.max(0, i - 1)], b = k[i], c = k[i + 1], d = k[Math.min(n, i + 2)];
  return 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f);
};
// A fin: skin stretched over stiff rays. B and T are the roots and the tips of the rays. Between every two
// rays goes a strip of skin that sits lower than the rays and stops short of their tips. Nothing goes below
// floor, for a fin that rests on the mud.
function rayFin(B, T, { M = 3, notch = 0.2, ridge = 0.0011, cup = 0, ray = 0xe38a64, web = 0xc5401f, mark = null, floor = -Infinity } = {}) {
  const N = B.length, cols = 2 * N - 1, pos = [], col = [], idx = [];
  const a = V(), b = V(), nrm = V(), p = V(), tone = new THREE.Color();
  for (let j = 0; j < cols; j++) {
    const k = j >> 1, odd = j & 1, kf = j / (cols - 1);
    const b0 = odd ? B[k].clone().lerp(B[k + 1], 0.5) : B[k];
    const t1 = odd ? T[k].clone().lerp(T[k + 1], 0.5) : T[k].clone();
    if (odd) t1.lerp(b0, typeof notch === 'function' ? notch(kf) : notch);
    a.copy(t1).sub(b0); b.copy(T[Math.min(N - 1, k + 1)]).sub(T[Math.max(0, k - (odd ? 0 : 1))]);
    nrm.crossVectors(a, b).normalize();
    for (let i = 0; i <= M; i++) {
      const u = i / M;
      p.copy(b0).lerp(t1, u).addScaledVector(nrm, (odd ? -ridge : ridge) * Math.sin(Math.PI * Math.min(1, u * 1.6 + 0.2)) + cup * u * u);
      if (p.y < floor) p.y = floor;
      pos.push(p.x, p.y, p.z);
      tone.set(odd ? web : ray);
      if (mark) mark(tone, u, kf, odd);
      col.push(tone.r, tone.g, tone.b);
    }
  }
  for (let j = 0; j < cols - 1; j++) for (let i = 0; i < M; i++) { const q = j * (M + 1) + i; idx.push(q, q + M + 1, q + 1, q + 1, q + M + 1, q + M + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// Coryphaenoides acrolepis, the Pacific grenadier, as the lamps find it: nose down over the mud. A rattail
// is mostly head and belly. The snout is a blunt cone that juts out over a mouth set on the underside, a
// bony ridge runs from its tip back under the eye, the eyes are very large, and a short barbel hangs from
// the chin. Behind the belly the body narrows without a break into a long flat whip of a tail that ends in
// a point: there is no tail fin. One tall fin stands on the back behind the head. A low second fin and a
// deeper fin underneath run the rest of the way and meet at the tip. Front is -z; the swimming wave in
// life.js bends everything behind the belly.
// eye: how big its eye is, against that. (The giant of the family has a small one.)
export function rattail({ eye = 1 } = {}) {
  const parts = [], Z0 = -0.31, SL = 0.62, deg = Math.PI / 180, tone = new THREE.Color();
  // half heights above and below the midline and the half width, at twenty-one stations from snout to tail tip
  const top = curve([0.011, 0.029, 0.041, 0.047, 0.050, 0.052, 0.049, 0.043, 0.037, 0.032, 0.027, 0.023, 0.0195, 0.0165, 0.0135, 0.011, 0.0088, 0.0068, 0.005, 0.0034, 0.002]);
  const bot = curve([0.008, 0.019, 0.031, 0.043, 0.052, 0.057, 0.055, 0.046, 0.037, 0.031, 0.026, 0.022, 0.0188, 0.016, 0.0132, 0.0108, 0.0087, 0.0067, 0.005, 0.0034, 0.002]);
  const wid = curve([0.010, 0.024, 0.032, 0.036, 0.037, 0.035, 0.031, 0.025, 0.020, 0.016, 0.013, 0.0108, 0.009, 0.0075, 0.0062, 0.005, 0.004, 0.0031, 0.0023, 0.0016, 0.001]);
  const lift = (t) => 0.007 * (1 - sstep(0, 0.22, t));          // the snout rides a little above the line of the tail
  // A point on the skin: t runs from the tip of the snout to the tip of the tail, th round the body from the
  // back (0) down the right side (+x) to the belly (pi). The head is boxy; the tail is a flat blade.
  const skinAt = (t, th, out = V()) => {
    const nose = t < 0.045 ? Math.sqrt(1 - (1 - t / 0.045) ** 2) : 1, sn = Math.sin(th), c = Math.cos(th);
    const box = 1 - sstep(0.18, 0.4, t), a = Math.acos(Math.max(-1, Math.min(1, c))) / deg;
    const ridge = 0.0035 * Math.exp(-(((a - 102) / 13) ** 2)) * sstep(0, 0.04, t) * (1 - sstep(0.13, 0.21, t));
    return out.set(
      (wid(t) * Math.abs(sn) ** (0.95 - 0.2 * box) + ridge) * Math.sign(sn) * nose,
      (c >= 0 ? top(t) * c ** (1 - 0.3 * box) : -bot(t) * (-c) ** (1 - 0.2 * box)) * nose + lift(t),
      Z0 + t * SL);
  };
  const outAt = (t, th) => {
    const a = skinAt(t, th + 0.02).sub(skinAt(t, th - 0.02)), b = skinAt(Math.min(1, t + 0.006), th).sub(skinAt(Math.max(0, t - 0.006), th));
    return b.cross(a).normalize();
  };

  // ---- body: brown above and grey below, with the dark lining of the belly showing blue through its wall ----
  const back = new THREE.Color(0x3b332c), flank = new THREE.Color(0x675d54), belly = new THREE.Color(0x8a847d);
  const blue = new THREE.Color(0x4d5868), pale = new THREE.Color(0x968b80), dusk = new THREE.Color(0x241f1b);
  const skin = (p, t, out) => {
    const v = (p.y - lift(t) + bot(t)) / (top(t) + bot(t));
    out.copy(belly).lerp(flank, sstep(0.1, 0.45, v)).lerp(back, sstep(0.5, 0.95, v));
    out.lerp(blue, 0.55 * sstep(0.1, 0.18, t) * (1 - sstep(0.3, 0.4, t)) * (1 - sstep(0.3, 0.55, v)));
    const n = noise3(p.x * 60 + 3, p.y * 60, p.z * 60), n2 = noise3(p.x * 23 - 7, p.y * 23 + 4, p.z * 23);
    out.lerp(pale, 0.24 * sstep(0, 0.7, n));
    out.lerp(dusk, 0.32 * sstep(0.1, 0.7, -n2));
    out.lerp(pale, 0.22 * sstep(0.3, 0.5, v) * (1 - sstep(0.5, 0.72, v)) * sstep(0.2, 0.3, t));      // a dull shine along the flank
    out.lerp(pale, 0.3 * (1 - sstep(0, 0.07, t)));              // the snout is pale and a little clear
    out.lerp(dusk, 0.45 * sstep(0.55, 1, t));                   // and the tail darkens to its tip
    return out;
  };
  {
    const NT = 80, NS = 26, T0 = 0.006, pos = [], col = [], idx = [], p = V();
    for (let i = 0; i <= NT; i++) {
      const t = T0 + (1 - T0) * (i / NT) ** 1.45;               // more rings where the shape changes fastest, at the head
      for (let j = 0; j < NS; j++) {
        skinAt(t, (j / NS) * Math.PI * 2, p);
        pos.push(p.x, p.y, p.z); skin(p, t, tone); col.push(tone.r, tone.g, tone.b);
      }
    }
    for (let i = 0; i < NT; i++) for (let j = 0; j < NS; j++) {
      const a = i * NS + j, b = i * NS + (j + 1) % NS, c = a + NS, d = b + NS;
      idx.push(a, c, b, b, c, d);
    }
    const nose = pos.length / 3; pos.push(0, lift(0), Z0 - 0.0005); skin(p.set(0, lift(0), Z0), 0, tone); col.push(tone.r, tone.g, tone.b);
    const end = nose + 1; pos.push(0, 0, Z0 + SL + 0.002); col.push(dusk.r, dusk.g, dusk.b);
    for (let j = 0; j < NS; j++) { idx.push(nose, j, (j + 1) % NS); idx.push(end, NT * NS + (j + 1) % NS, NT * NS + j); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    parts.push(g);
  }

  // ---- eyes: a quarter of the head across, dark blue in the lamps, with a thin pale ring ----
  for (const sx of [-1, 1]) {
    const R = 0.0165 * eye, e = new THREE.SphereGeometry(R, 16, 10);
    e.deleteAttribute('uv');
    const ep = e.attributes.position, ec = new Float32Array(ep.count * 3);
    const pupil = new THREE.Color(0x0b1c30), ring = new THREE.Color(0x58626a), lid = new THREE.Color(0x2e2722);
    for (let i = 0; i < ep.count; i++) {
      const rr = Math.hypot(ep.getX(i), ep.getZ(i)) / R;
      tone.copy(ep.getY(i) < 0 || rr > 0.9 ? lid : rr > 0.76 ? ring : pupil);
      ec[i * 3] = tone.r; ec[i * 3 + 1] = tone.g; ec[i * 3 + 2] = tone.b;
    }
    e.setAttribute('color', new THREE.BufferAttribute(ec, 3));
    e.scale(1, 0.5, 1);                                          // a lens set in the side of the head, not a ball
    const th = sx * 66 * deg, face = outAt(0.088, th).add(V(sx * 0.8, 0, 0)).normalize(), at = skinAt(0.088, th);
    e.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), face));
    e.translate(at.x - face.x * 0.0042, at.y - face.y * 0.0042, at.z - face.z * 0.0042);
    e.computeVertexNormals();
    parts.push(e);
    // the nostril, a dark pit ahead of the eye
    const np = skinAt(0.05, sx * 60 * deg), nostril = new THREE.SphereGeometry(0.0026, 7, 5);
    nostril.deleteAttribute('uv');
    nostril.translate(np.x - sx * 0.0012, np.y, np.z);
    parts.push(paint(nostril, 0x14100d));
  }

  // ---- lines on the skin: the mouth under the snout, the edge of the gill cover, the lateral line ----
  const line = (path, radius, color) => {
    const pts = path.map(([t, a]) => skinAt(t, a * deg).addScaledVector(outAt(Math.max(0.02, t), a * deg), 0.0004));
    parts.push(paint(tubeAlong(pts, radius, 4, false, true), color));
  };
  {
    const lips = [];
    for (let i = -8; i <= 8; i++) { const u = Math.abs(i) / 8; lips.push([0.045 + 0.074 * u ** 1.3, Math.sign(i || 1) * (180 - 47 * u ** 0.75)]); }
    line(lips, (u) => 0.0009 + 0.0013 * Math.sin(Math.PI * u), 0x120e0c);
  }
  for (const sx of [-1, 1]) {
    const tt = curve([0.2, 0.222, 0.228, 0.222, 0.2, 0.17]), aa = curve([38, 60, 85, 110, 135, 158]), gill = [], lat = [];
    for (let i = 0; i <= 12; i++) gill.push([tt(i / 12), sx * aa(i / 12)]);
    line(gill, (u) => 0.0005 + 0.0009 * Math.sin(Math.PI * u), 0x241f1b);
    for (let i = 0; i <= 30; i++) { const t = 0.232 + 0.73 * (i / 30); lat.push([t, sx * (62 + 28 * sstep(0.232, 0.42, t))]); }
    line(lat, 0.00045, 0x8f857b);
  }
  // the barbel under the chin
  {
    const c = skinAt(0.078, Math.PI);
    const b = tubeAlong([c, c.clone().add(V(0, -0.008, 0.003)), c.clone().add(V(0, -0.016, 0.008)), c.clone().add(V(0, -0.021, 0.014))], (u) => 0.0012 * (1 - 0.8 * u), 5, true, true);
    parts.push(paint(b, 0x9a8f84));
  }

  // ---- fins: dark skin over paler rays ----
  const RAY = 0x6b6057, WEB = 0x2b2521;
  const ridgeTop = (t) => V(0, top(t) + lift(t) - 0.002, Z0 + t * SL), keel = (t) => V(0, -bot(t) + lift(t) + 0.002, Z0 + t * SL);
  // the first dorsal fin: a short spine, a long one, and soft rays that shorten quickly behind it
  {
    const H = [0.35, 1, 0.97, 0.9, 0.8, 0.68, 0.56, 0.44, 0.33, 0.24, 0.16], B = [], T = [];
    H.forEach((h, k) => { const b = ridgeTop(0.24 + 0.075 * (k / 10)); B.push(b); T.push(b.clone().add(V(0, h * 0.078, h * 0.078 * 0.42))); });
    parts.push(rayFin(B, T, { M: 3, notch: 0.1, ridge: 0.0008, ray: RAY, web: WEB, mark: (c, u) => c.lerp(dusk, 0.5 * u * u) }));
  }
  // the second dorsal fin, a low fringe along the whole of the tail
  {
    const N = 46, B = [], T = [];
    for (let k = 0; k < N; k++) {
      const f = k / (N - 1), b = ridgeTop(0.37 + 0.615 * f), h = 0.0095 * (0.35 + 0.65 * sstep(0, 0.08, f)) * (1 - 0.7 * f);
      B.push(b); T.push(b.clone().add(V(0, h, h * 1.1)));
    }
    parts.push(rayFin(B, T, { M: 2, notch: 0.08, ridge: 0.0004, ray: 0x50453c, web: WEB }));
  }
  // the anal fin under it, three times as deep
  {
    const N = 50, B = [], T = [];
    for (let k = 0; k < N; k++) {
      const f = k / (N - 1), b = keel(0.35 + 0.635 * f), h = 0.027 * (0.4 + 0.6 * sstep(0, 0.07, f)) * (1 - 0.86 * f ** 0.85);
      B.push(b); T.push(b.clone().add(V(0, -h, h * 0.8)));
    }
    parts.push(rayFin(B, T, { M: 2, notch: 0.08, ridge: 0.0005, ray: 0x50453c, web: WEB, mark: (c, u) => c.lerp(dusk, 0.4 * u * u) }));
  }
  // the pectoral fins, swept back along the flank
  const reach = curve([0.62, 0.95, 1, 0.88, 0.7, 0.52, 0.38]);
  for (const sx of [-1, 1]) {
    const B = [], T = [], up = V(sx * 0.42, 0.3, 0.86).normalize(), low = V(sx * 0.6, -0.3, 0.74).normalize();
    for (let k = 0; k < 14; k++) {
      const f = k / 13, b = skinAt(0.232 - 0.012 * f, sx * (72 + 30 * f) * deg).addScaledVector(V(-sx, 0, 0), 0.0015);
      B.push(b); T.push(b.clone().addScaledVector(up.clone().lerp(low, f).normalize(), 0.078 * reach(f)));
    }
    parts.push(rayFin(B, T, { M: 4, cup: sx * 0.004, notch: 0.1, ridge: 0.0009, ray: RAY, web: 0x3a322c, mark: (c, u) => c.lerp(dusk, 0.35 * u * u) }));
  }
  // the pelvic fins under the throat: the outer ray of each is drawn out into a long feeler
  for (const sx of [-1, 1]) {
    const B = [], T = [], H = [2.3, 1, 0.95, 0.88, 0.8, 0.7, 0.6, 0.5], out = V(sx * 0.55, -0.5, 0.67).normalize(), inn = V(sx * 0.12, -0.45, 0.88).normalize();
    H.forEach((h, k) => { const f = k / 7, b = skinAt(0.21 + 0.018 * f, sx * (150 + 18 * f) * deg); B.push(b); T.push(b.clone().addScaledVector(out.clone().lerp(inn, f).normalize(), 0.03 * h)); });
    parts.push(rayFin(B, T, { M: 3, notch: (kf) => (kf < 0.1 ? 0.75 : 0.12), ridge: 0.0006, ray: RAY, web: 0x3a322c,
      mark: (c, u, kf, odd) => { if (!odd && kf < 0.05) c.lerp(pale, 0.6); } }));
  }
  return merge(parts);
}
// Sebastolobus alascanus, at rest. A thornyhead does not hover: it lies on the mud propped on its
// pectoral fins and waits. Everything that makes it a thornyhead is at the front. The head is a third
// of the fish, broad and heavy, with large eyes set high, a wide mouth, and rows of small spines along
// the cheek, over the eyes and down the edge of the gill cover. Behind it the body tapers fast to a
// narrow tail. The fins are skin stretched over stiff rays, so each one is built ray by ray: a ridge
// along every ray, a dip in the skin between two, and an edge that scallops from tip to tip.
// Front is -z. The mud is 4.5 cm below the centreline (life.js lifts the fish by that much).
export function thornyhead() {
  const parts = [];
  const Z0 = -0.18, SL = 0.305, FLOOR = -0.0435;
  const top = curve([0.010, 0.030, 0.042, 0.048, 0.049, 0.046, 0.040, 0.032, 0.024, 0.017, 0.013]);
  const bot = curve([0.012, 0.028, 0.038, 0.042, 0.042, 0.040, 0.035, 0.028, 0.021, 0.016, 0.013]);
  const wid = curve([0.014, 0.030, 0.037, 0.037, 0.033, 0.028, 0.022, 0.016, 0.011, 0.008, 0.006]);
  // A point on the skin: t runs from snout to the root of the tail, th round the body from the back
  // (0) down the right side (+x) to the belly (pi). The head is flat on top and the belly flat below.
  const skinAt = (t, th, out = V()) => {
    const r = t < 0.07 ? Math.sqrt(1 - (1 - t / 0.07) ** 2) : 1, sn = Math.sin(th), c = Math.cos(th);
    const e = 0.7 + 0.3 * sstep(0.25, 0.5, t);
    return out.set(wid(t) * r * Math.sign(sn) * Math.abs(sn) ** 0.9, (c >= 0 ? top(t) * c ** e : -bot(t) * (-c) ** 0.7) * r, Z0 + t * SL);
  };
  const outAt = (t, th) => {
    const a = skinAt(t, th + 0.02).sub(skinAt(t, th - 0.02)), b = skinAt(t + 0.006, th).sub(skinAt(t - 0.006, th));
    return b.cross(a).normalize();
  };

  // ---- body ----
  const back = new THREE.Color(0xbf2f18), flank = new THREE.Color(0xd4502a), belly = new THREE.Color(0xe9bba2);
  const pale = new THREE.Color(0xf2cdb6), dusk = new THREE.Color(0x8c2414), tone = new THREE.Color();
  const skin = (p, out) => {
    const v = (p.y + 0.042) / 0.09;
    out.copy(belly).lerp(flank, sstep(0.08, 0.42, v)).lerp(back, sstep(0.5, 0.95, v));
    const n = noise3(p.x * 34 + 3, p.y * 34, p.z * 34), n2 = noise3(p.x * 19 - 7, p.y * 19 + 4, p.z * 19);
    out.lerp(pale, 0.3 * sstep(0.0, 0.7, n) * sstep(0.2, 0.6, v));         // pale blotches, on the flanks and back
    out.lerp(dusk, 0.4 * sstep(0.1, 0.7, -n2) * sstep(0.45, 0.9, v));      // darker saddles over the back
    return out;
  };
  {
    const NT = 36, NS = 24, T0 = 0.012, pos = [], col = [], idx = [], p = V();
    for (let i = 0; i <= NT; i++) for (let j = 0; j < NS; j++) {
      skinAt(T0 + (1 - T0) * (i / NT), (j / NS) * Math.PI * 2, p);
      pos.push(p.x, p.y, p.z); skin(p, tone); col.push(tone.r, tone.g, tone.b);
    }
    for (let i = 0; i < NT; i++) for (let j = 0; j < NS; j++) {
      const a = i * NS + j, b = i * NS + (j + 1) % NS, c = a + NS, d = b + NS;
      idx.push(a, c, b, b, c, d);
    }
    const nose = pos.length / 3; pos.push(0, -0.001, Z0); skin(p.set(0, 0, Z0), tone); col.push(tone.r, tone.g, tone.b);
    const end = nose + 1; pos.push(0, 0, Z0 + SL + 0.001); col.push(flank.r, flank.g, flank.b);
    for (let j = 0; j < NS; j++) { idx.push(nose, j, (j + 1) % NS); idx.push(end, NT * NS + (j + 1) % NS, NT * NS + j); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    parts.push(g);
  }

  // ---- eyes: large and dark with a thin pale ring, set high on the head ----
  for (const sx of [-1, 1]) {
    const R = 0.0125, e = new THREE.SphereGeometry(R, 12, 10);
    e.deleteAttribute('uv');
    const ep = e.attributes.position, ec = new Float32Array(ep.count * 3);
    const pupil = new THREE.Color(0x06090d), ring = new THREE.Color(0xc79a7c), lid = new THREE.Color(0xb7321b);
    for (let i = 0; i < ep.count; i++) {
      const lat = ep.getY(i) / R;
      tone.copy(lat > 0.75 ? pupil : lat > 0.5 ? ring : lid);
      ec[i * 3] = tone.r; ec[i * 3 + 1] = tone.g; ec[i * 3 + 2] = tone.b;
    }
    e.setAttribute('color', new THREE.BufferAttribute(ec, 3));
    e.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), V(sx * 0.86, 0.44, -0.26).normalize()));
    e.translate(sx * wid(0.19) * 0.66, top(0.19) * 0.5, Z0 + 0.19 * SL);
    parts.push(e);
  }

  // ---- the thorns ----
  const deg = Math.PI / 180;
  const THORNS = [      // [t, degrees round from the back, length]
    [0.09, 24, 0.005], [0.14, 30, 0.006], [0.235, 30, 0.008], [0.275, 27, 0.008], [0.315, 25, 0.009], [0.355, 23, 0.008],   // over the eye and back along the crown
    [0.15, 84, 0.005], [0.2, 83, 0.006], [0.25, 83, 0.007], [0.3, 84, 0.008],                                               // the ridge across the cheek
    [0.335, 96, 0.009], [0.34, 109, 0.008], [0.335, 122, 0.007], [0.32, 135, 0.006],                                        // down the edge of the cheek plate
    [0.385, 58, 0.009], [0.39, 74, 0.009],                                                                                 // the gill cover
  ];
  for (const sx of [-1, 1]) for (const [t, a, h] of THORNS) {
    const th = sx * a * deg, p = skinAt(t, th), dir = outAt(t, th).add(V(0, 0.15, 0.55)).normalize();      // each stands off the skin and rakes back
    const c = new THREE.ConeGeometry(h * 0.42, h, 4, 1, true);
    c.deleteAttribute('uv');
    paint(c, 0xc23a1e, 0xdc8166, -h / 2, h / 2);
    c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir));
    c.translate(p.x + dir.x * h * 0.34, p.y + dir.y * h * 0.34, p.z + dir.z * h * 0.34);
    parts.push(c);
  }

  // ---- the mouth, and the edge of the gill cover: two lines a shade darker than the skin ----
  const line = (path, radius, color) => {
    const pts = path.map(([t, a]) => skinAt(t, a * deg).addScaledVector(outAt(Math.max(0.02, t), a * deg), 0.0004));
    parts.push(paint(tubeAlong(pts, radius, 4, false, true), color));
  };
  {
    const lips = [];
    for (let i = -7; i <= 7; i++) { const u = Math.abs(i) / 7; lips.push([0.013 + 0.127 * u, Math.sign(i || 1) * (97 + 17 * u)]); }
    line(lips, (u) => 0.0006 + 0.0007 * Math.sin(Math.PI * u), 0x6a2014);
  }
  for (const sx of [-1, 1]) {
    const tt = curve([0.37, 0.396, 0.41, 0.406, 0.385, 0.35, 0.315]), aa = curve([34, 54, 75, 96, 116, 135, 152]), gill = [];
    for (let i = 0; i <= 12; i++) gill.push([tt(i / 12), sx * aa(i / 12)]);
    line(gill, (u) => 0.0004 + 0.0007 * Math.sin(Math.PI * u), 0xac4328);
  }

  // ---- fins ----
  const fin = (B, T, o) => parts.push(rayFin(B, T, { floor: FLOOR, ...o }));
  const ridgeTop = (t) => V(0, top(t) - 0.0025, Z0 + t * SL), keel = (t) => V(0, -bot(t) + 0.0025, Z0 + t * SL);
  const dark = new THREE.Color(0x3a1210), edge = new THREE.Color(0xf3c3a8);

  // the spiny dorsal fin: twelve stiff spines, the fourth the tallest, the skin cut deep between them
  {
    const H = [0.5, 0.8, 0.95, 1, 0.97, 0.9, 0.82, 0.73, 0.63, 0.52, 0.42, 0.36], B = [], T = [];
    H.forEach((h, k) => { const b = ridgeTop(0.335 + 0.295 * (k / 11)); B.push(b); T.push(b.clone().add(V(0.002 * Math.sin(k * 1.7), h * 0.041, h * 0.041 * 0.5))); });
    fin(B, T, { M: 2, notch: 0.4, ridge: 0.0007, ray: 0xf0b396, web: 0xc23a1e,
      mark: (c, u, kf, odd) => { if (odd) c.lerp(dark, 0.7 * sstep(0.5, 0.72, kf) * (1 - sstep(0.9, 1, kf)) * sstep(0.15, 0.5, u)); } });
  }
  // the soft dorsal fin behind it, and the anal fin under the tail
  {
    const H = [0.8, 0.95, 1, 0.98, 0.92, 0.82, 0.7, 0.55, 0.4], B = [], T = [];
    H.forEach((h, k) => { const b = ridgeTop(0.645 + 0.185 * (k / 8)); B.push(b); T.push(b.clone().add(V(0, h * 0.034, h * 0.034 * 0.75))); });
    fin(B, T, { M: 3, notch: 0.1, mark: (c, u) => c.lerp(edge, 0.35 * u * u) });
  }
  {
    const H = [0.8, 1, 0.95, 0.85, 0.7, 0.5], B = [], T = [];
    H.forEach((h, k) => { const b = keel(0.66 + 0.14 * (k / 5)); B.push(b); T.push(b.clone().add(V(0, -h * 0.014, h * 0.03))); });
    fin(B, T, { M: 2, notch: 0.12, mark: (c, u) => c.lerp(edge, 0.3 * u * u) });
  }
  // the tail fin: a square-cut fan of thirteen rays
  {
    const B = [], T = [], ZE = Z0 + SL - 0.004;
    for (let k = 0; k < 13; k++) {
      const f = (k / 12) * 2 - 1, a = f * 0.6, L = 0.058 * (1 + 0.1 * f * f);
      B.push(V(0, f * 0.011, ZE)); T.push(V(0, f * 0.011 + Math.sin(a) * L, ZE + Math.cos(a) * L));
    }
    fin(B, T, { M: 4, notch: 0.06, mark: (c, u, kf, odd) => { c.lerp(edge, 0.4 * u * u * u); if (odd) c.lerp(dark, 0.25 * sstep(0.35, 0.6, u) * (1 - sstep(0.6, 0.85, u))); } });
  }
  // The pectoral fins: the big fans it sits on. The upper rays sweep back along the flank. The lower
  // ones are thick and free at the tips, and reach down and out until they lie on the mud.
  const reach = curve([0.78, 0.95, 1.0, 0.97, 0.88, 0.8, 0.84, 0.82, 0.7, 0.55]);
  for (const sx of [-1, 1]) {
    const B = [], T = [], up = V(sx * 0.68, 0.1, 0.73).normalize(), low = V(sx * 0.78, -0.5, -0.38).normalize();
    for (let k = 0; k < 15; k++) {
      const f = k / 14, b = skinAt(0.415 - 0.03 * f, sx * (92 + 56 * f) * deg).addScaledVector(V(-sx, 0, 0), 0.002);
      B.push(b); T.push(b.clone().addScaledVector(up.clone().lerp(low, f).normalize(), 0.086 * reach(f)));
    }
    fin(B, T, { M: 4, cup: sx * 0.006, notch: (kf) => 0.1 + 0.3 * sstep(0.55, 1, kf), ridge: 0.0013,
      mark: (c, u, kf, odd) => { c.lerp(edge, 0.45 * u * u * u); if (odd) c.lerp(dark, 0.2 * sstep(0.25, 0.5, u) * (1 - sstep(0.5, 0.8, u))); } });
  }
  // the pelvic fins, under the chest
  for (const sx of [-1, 1]) {
    const B = [], T = [], H = [0.8, 1, 1, 0.9, 0.75], inn = V(sx * 0.3, -0.25, 0.92).normalize(), out = V(sx * 0.78, -0.3, 0.55).normalize();
    H.forEach((h, k) => { const f = k / 4, b = skinAt(0.44 + 0.025 * f, sx * (166 - 10 * f) * deg); B.push(b); T.push(b.clone().addScaledVector(inn.clone().lerp(out, f).normalize(), 0.042 * h)); });
    fin(B, T, { M: 2, notch: 0.15, mark: (c, u) => c.lerp(edge, 0.4 * u * u) });
  }

  // It lies with its tail curled a little to one side, as a resting fish does.
  const g = merge(parts), gp = g.attributes.position, gn = g.attributes.normal, n = V();
  for (let i = 0; i < gp.count; i++) {
    const z = Math.max(0, gp.getZ(i) + 0.01), k = 0.55;
    gp.setX(i, gp.getX(i) + k * z * z);
    n.set(gn.getX(i), gn.getY(i), gn.getZ(i)); n.z -= 2 * k * z * n.x; n.normalize();
    gn.setXYZ(i, n.x, n.y, n.z);
  }
  return g;
}
// Stenobrachius leucopsarus, the northern lampfish. A lanternfish is a blunt head with a very large eye
// and a wide mouth that slants back past it, on a slim body that narrows to a thin tail stalk and a
// forked tail. One short fin stands on the middle of the back with a small fleshy flap behind it. The
// back is near black, the flank steel and silver, and the light organs are a row of pale dots low along
// each side with a few more higher up. It faces -Z and is a little over 8 cm long.
export function lampfish() {
  const SL = 0.071, Z0 = -0.0425, deg = Math.PI / 180, parts = [];   // snout to tail base; the tail fin adds the rest
  const cap = (t) => Math.sqrt(1 - Math.pow(1 - Math.min(1, t / 0.075), 2));            // the round snout
  const topK = curve([0.0050, 0.0061, 0.0074, 0.0080, 0.0078, 0.0072, 0.0063, 0.0053, 0.0043, 0.0034, 0.0028]);
  const botK = curve([0.0046, 0.0056, 0.0068, 0.0074, 0.0072, 0.0066, 0.0057, 0.0047, 0.0038, 0.0031, 0.0027]);
  const widK = curve([0.0030, 0.0036, 0.0043, 0.0045, 0.0043, 0.0039, 0.0033, 0.0027, 0.0021, 0.0015, 0.0010]);
  const top = (t) => topK(t) * cap(t), bot = (t) => botK(t) * cap(t), wid = (t) => widK(t) * cap(t), zAt = (t) => Z0 + t * SL;
  // A point on the skin: t runs from the snout (0) to the tail base (1), a goes round the body from the
  // middle of the back (0) down the right side to the belly (180 degrees). lift stands it off the skin.
  const skin = (t, a, lift = 0) => {
    const sn = Math.sin(a), cs = Math.cos(a), w = wid(t), h = cs >= 0 ? top(t) : bot(t);
    const x = w * Math.sign(sn) * Math.pow(Math.abs(sn), 0.8), y = h * cs, p = V(x, y, zAt(t));
    if (lift) p.addScaledVector(V(x / (w * w + 1e-12), y / (h * h + 1e-12), 0).normalize(), lift);
    return p;
  };
  const BACK = new THREE.Color(0x14161b), STEEL = new THREE.Color(0x5a636e), SILVER = new THREE.Color(0xb4c0cc), BELLY = new THREE.Color(0x474e57);
  // The colour of the skin at a point: a near-black back, steel then silver flanks, a grey belly.
  const tone = (t, a, c = new THREE.Color()) => {
    const v = Math.cos(a);
    c.copy(BACK).lerp(STEEL, sstep(0.7, 0.25, v)).lerp(SILVER, sstep(0.25, -0.25, v)).lerp(BELLY, sstep(-0.55, -0.95, v));
    return c.lerp(BACK, Math.max(0.45 * sstep(0.82, 1, t), 0.6 * (1 - sstep(0, 0.06, t))));     // the tail stalk and the tip of the snout are dark
  };

  // ---- body ----
  {
    const TS = [0, 0.006, 0.016, 0.03, 0.05, 0.075, 0.1, 0.13, 0.165, 0.2, 0.24, 0.28, 0.33, 0.38, 0.44, 0.5, 0.56, 0.62, 0.68, 0.74, 0.8, 0.86, 0.92, 0.97, 1];
    const SEG = 18, pos = [], col = [], idx = [], c = new THREE.Color();
    for (const t of TS) for (let k = 0; k < SEG; k++) {
      const a = (k / SEG) * Math.PI * 2, p = skin(t, a);
      pos.push(p.x, p.y, p.z);
      tone(t, a, c);
      col.push(c.r, c.g, c.b);
    }
    for (let i = 0; i < TS.length - 1; i++) for (let k = 0; k < SEG; k++) {
      const a = i * SEG + k, b = i * SEG + (k + 1) % SEG;
      idx.push(a, a + SEG, b, b, a + SEG, b + SEG);
    }
    const end = TS.length * SEG, last = end - SEG;
    pos.push(0, (top(1) - bot(1)) / 2, zAt(1)); col.push(BACK.r, BACK.g, BACK.b);
    for (let k = 0; k < SEG; k++) idx.push(end, last + (k + 1) % SEG, last + k);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    parts.push(g);
  }

  // ---- eyes: half the depth of the head, a wide black pupil in a thin silver ring ----
  for (const sx of [-1, 1]) {
    const e = new THREE.SphereGeometry(1, 14, 12), ep = e.attributes.position, ec = new Float32Array(ep.count * 3), c = new THREE.Color();
    e.rotateZ(-sx * Math.PI / 2);                                   // the pole looks straight out of the side of the head
    for (let i = 0; i < ep.count; i++) {
      const u = sx * ep.getX(i);
      c.set(u > 0.66 ? 0x030405 : u > 0.42 ? 0xa3aeb9 : 0x14161b);
      ec[i * 3] = c.r; ec[i * 3 + 1] = c.g; ec[i * 3 + 2] = c.b;
    }
    e.setAttribute('color', new THREE.BufferAttribute(ec, 3));
    const at = skin(0.105, sx * 72 * deg, -0.0007);
    parts.push(place(e, at.x, at.y, at.z, 0, 0, 0, [0.0015, 0.003, 0.003]));
  }

  // ---- lines drawn on the skin: the mouth, and the hind edge of the gill cover ----
  const strip = (path, half, hex) => {
    const pos = [], idx = [], n = path.length, lift = 0.00012;
    for (let i = 0; i < n; i++) {
      const [t, a] = path[i], [t0, a0] = path[Math.max(0, i - 1)], [t1, a1] = path[Math.min(n - 1, i + 1)];
      const p = skin(t, a * deg, lift), along = skin(t1, a1 * deg, lift).sub(skin(t0, a0 * deg, lift)).normalize();
      const side = new THREE.Vector3().crossVectors(along, skin(t, a * deg, lift + 0.001).sub(p)).normalize(), h = half(i / (n - 1));
      pos.push(p.x - side.x * h, p.y - side.y * h, p.z - side.z * h, p.x + side.x * h, p.y + side.y * h, p.z + side.z * h);
    }
    for (let i = 0; i < n - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    parts.push(paint(g, hex));
  };
  for (const sx of [-1, 1]) {
    strip([[0.004, 95], [0.03, 104], [0.07, 112], [0.11, 119], [0.15, 124], [0.185, 127]].map(([t, a]) => [t, sx * a]), (u) => 0.00034 - 0.0002 * u, 0x08090b);
    strip([[0.225, 38], [0.252, 58], [0.268, 82], [0.268, 106], [0.25, 130], [0.225, 148]].map(([t, a]) => [t, sx * a]), (u) => 0.0001 + 0.00022 * Math.sin(Math.PI * u), 0x1b1e24);
  }

  // ---- light organs: a row along the lower edge of each side, and a few higher on the flank ----
  // Every corner of a dot sits at the dot's middle, has the colour of the skin under it, and carries
  // aSpot = [which way out from the middle, x and y, and the dot's radius]. The material opens each one into a
  // small pale disc that faces the camera, and makes it give off light (life.js, fleshMaterial).
  {
    const pos = [], col = [], nrm = [], spot = [];
    const dot = (t, a, rad) => {
      const c0 = skin(t, a, 0.00014), out = skin(t, a, 0.0012).sub(c0).normalize(), c = tone(t, a);
      const put = (sx, sy) => { pos.push(c0.x, c0.y, c0.z); nrm.push(out.x, out.y, out.z); col.push(c.r, c.g, c.b); spot.push(sx, sy, rad); };
      for (let k = 0; k < 6; k++) { put(0, 0); put(Math.cos(k / 6 * 6.2832), Math.sin(k / 6 * 6.2832)); put(Math.cos((k + 1) / 6 * 6.2832), Math.sin((k + 1) / 6 * 6.2832)); }
    };
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 16; k++) { const t = 0.15 + 0.79 * k / 15; dot(t, sx * (150 + 5 * Math.sin(k * 1.7)) * deg, 0.00052 - 0.00014 * sstep(0.7, 1, t)); }
      for (const [t, a] of [[0.13, 128], [0.2, 136], [0.3, 119], [0.43, 113], [0.55, 106], [0.62, 122], [0.74, 112], [0.9, 98]]) dot(t, sx * a * deg, 0.0005);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('aSpot', new THREE.Float32BufferAttribute(spot, 3));
    parts.push(g);
  }

  // ---- fins: thin skin on fine rays ----
  const fin = (B, T, o = {}) => parts.push(rayFin(B, T, { M: 2, notch: 0.12, ridge: 0.00012, ray: 0x8e98a3, web: 0x4f5760, ...o }));
  const rays = (H, root, tip, o) => { const B = [], T = []; H.forEach((h, k) => { const b = root(k / (H.length - 1)); B.push(b); T.push(b.clone().add(tip(h, k / (H.length - 1)))); }); fin(B, T, o); };
  // the one dorsal fin, on the middle of the back, and the fleshy flap behind it
  rays([0.55, 0.85, 1, 0.98, 0.92, 0.84, 0.75, 0.66, 0.57, 0.48, 0.4, 0.33], (f) => V(0, top(0.42 + 0.17 * f) - 0.0003, zAt(0.42 + 0.17 * f)), (h) => V(0, h * 0.0088, h * 0.0053));
  rays([0.55, 1, 0.75], (f) => V(0, top(0.76 + 0.04 * f) - 0.0002, zAt(0.76 + 0.04 * f)), (h) => V(0, h * 0.0021, h * 0.0026), { M: 1, notch: 0, ray: 0x3a4048, web: 0x3a4048 });
  // the anal fin, under the tail stalk
  rays([0.6, 0.9, 1, 0.95, 0.88, 0.8, 0.72, 0.64, 0.56, 0.48, 0.42, 0.36, 0.3], (f) => V(0, -bot(0.6 + 0.19 * f) + 0.0003, zAt(0.6 + 0.19 * f)), (h) => V(0, -h * 0.0072, h * 0.005));
  for (const sx of [-1, 1]) {
    // the pectoral fin, low behind the gill cover, and the pelvic fin under the belly
    const up = V(sx * 0.35, 0.05, 0.93).normalize(), low = V(sx * 0.4, -0.55, 0.73).normalize();
    rays([0.7, 0.9, 1, 1, 0.95, 0.85, 0.75, 0.62, 0.5], (f) => skin(0.272 + 0.004 * f, sx * (112 + 14 * f) * deg), (h, f) => up.clone().lerp(low, f).normalize().multiplyScalar(h * 0.0095));
    const inn = V(sx * 0.12, -0.4, 0.9).normalize(), out = V(sx * 0.4, -0.5, 0.77).normalize();
    rays([0.8, 1, 1, 0.9, 0.75], (f) => skin(0.455 + 0.014 * f, sx * (170 - 6 * f) * deg), (h, f) => inn.clone().lerp(out, f).normalize().multiplyScalar(h * 0.0062));
  }
  // the tail fin, forked: the outer rays are twice the length of the middle ones
  {
    const B = [], T = [];
    for (let k = 0; k < 15; k++) {
      const f = (k / 14) * 2 - 1, a = f * 0.6, L = 0.0072 + 0.0088 * Math.pow(Math.abs(f), 1.4);
      B.push(V(0, f * 0.0025, zAt(1) - 0.0008)); T.push(V(0, f * 0.0025 + Math.sin(a) * L, zAt(1) - 0.0008 + Math.cos(a) * L));
    }
    fin(B, T, { M: 3, notch: 0.05 });
  }
  for (const g of parts) if (!g.attributes.aSpot) tag(g, 'aSpot', [0, 0, 0]);      // nothing but the light organs is a light
  return merge(parts);
}

// One valve of a seep clam, its outer face toward +x when side is 1, and the edge where the two
// valves meet lying flat on x = 0. The front (+z) is the short round end that digs in. The beak
// sits over the hinge a quarter of the way back from it. The long back end (-z) is the part that
// stands out of the mud. A whole clam is 10 cm long, 6 cm high and 3.2 cm across both valves.
// Each ring of the mesh is the outline shrunk toward the crown, as a real shell's growth lines are,
// so the surface look in targets.js can read a point's growth line from how far it stands off x = 0.
export const CLAM = { halfWidth: 0.016, swell: 2.4, fullness: 0.75 };      // the surface look in targets.js reads these
export const CLAM_CROWN = [0.17 * 0.05, 0.24 * 0.05];      // where the crown of a valve stands over the plane the valves meet in: up (y), along (z), metres
function clamValve(side) {
  const L = 0.05, W = CLAM.halfWidth, N = 16, rings = [1, 0.9, 0.74, 0.52, 0.28];
  const edge = (phi) => {
    const u = Math.cos(phi), up = Math.sin(phi) >= 0;
    // the back is long and a little lower, the belly edge nearly straight, the beak humped up in front
    const y = up
      ? 0.54 * Math.pow(1 - Math.pow(Math.abs(u), 2.6), 0.46) * (1 + 0.13 * u) + 0.075 * Math.exp(-((u - 0.42) ** 2) * 10) * Math.sin(phi)
      : -0.5 * Math.pow(1 - Math.pow(Math.abs(u), 3.2), 0.42) * (1 + 0.08 * u);
    return [u, y];
  };
  const cz = CLAM_CROWN[1] / L, cy = CLAM_CROWN[0] / L;      // the crown: fattest toward the beak, not in the middle
  const pos = [], idx = [];
  for (const r of rings) for (let j = 0; j < N; j++) {
    const [ez, ey] = edge((j / N) * Math.PI * 2);
    const z = cz + r * (ez - cz), y = cy + r * (ey - cy);
    const beak = 0.22 * Math.exp(-((z - 0.42) ** 2 + (y - 0.46) ** 2) * 16) * (1 - r ** 6);
    // full sides that still meet at an edge, as a clam's do: a plain dome made an egg, a plain lens a tooth
    pos.push(side * W * (Math.pow(1 - Math.pow(r, CLAM.swell), CLAM.fullness) + beak), y * L, z * L);
  }
  pos.push(side * W, cy * L, cz * L);
  const apex = rings.length * N;
  const tri = (a, b, c) => (side > 0 ? idx.push(a, c, b) : idx.push(a, b, c));      // outer face out
  for (let k = 0; k < rings.length - 1; k++) for (let j = 0; j < N; j++) {
    const a = k * N + j, b = k * N + (j + 1) % N, c = a + N, d = b + N;
    tri(a, b, c); tri(b, d, c);
  }
  for (let j = 0; j < N; j++) tri((rings.length - 1) * N + j, (rings.length - 1) * N + (j + 1) % N, apex);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return paint(g, 0xe6dfcc);
}
// A living clam, shut: both valves, with a crease where they meet.
export const clam = () => merge([clamValve(1), clamValve(-1)]);
// What a dead one leaves: a single empty valve.
export const clamShell = () => merge([clamValve(1)]);

// A cluster of bone-eating worms. Each one is a pale stalk standing out of the bone with a crown of
// four red plumes at its top. A plume is a soft strap with a row of short branches down each edge,
// tilted outward, and those branches are what make a patch of these worms read as red fur. (The
// first version was seven square red sticks, wider at the top, and looked like spilled matches.)
export function osedax(seed = 4) {
  const r = rng(seed), parts = [], pos = [], col = [];
  const CORE = new THREE.Color(0xa9130d), TIP = new THREE.Color(0xd9412c), FRINGE = new THREE.Color(0xea7a63), c0 = new THREE.Color(), c1 = new THREE.Color();
  const X = V(1, 0, 0), Z = V(0, 0, 1);
  const tri = (a, ca, b, cb, d, cd) => { pos.push(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z); col.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cd.r, cd.g, cd.b); };
  for (let i = 0; i < 5; i++) {
    const a = r() * Math.PI * 2, size = 0.7 + r() * 0.5, lean = 0.1 + r() * 0.45;
    const out = V(Math.cos(a), 0, Math.sin(a)), base = out.clone().multiplyScalar(0.003 + r() * 0.011);
    const axis = V(out.x * lean, 1, out.z * lean).normalize(), top = base.clone().addScaledVector(axis, (0.012 + r() * 0.016) * size);
    const bow = base.clone().lerp(top, 0.5).addScaledVector(out, top.y * 0.06);
    parts.push(paint(tubeAlong([base, bow, top], (t) => 0.0013 * size * (1 - 0.25 * t), 3, false), 0xdcbcae, 0xc04a40, top.y * 0.6, top.y));
    const s0 = new THREE.Vector3().crossVectors(axis, Math.abs(axis.x) > 0.8 ? Z : X).normalize(), s1 = new THREE.Vector3().crossVectors(axis, s0);
    const turn = r() * 6.283, spread = 0.3 + r() * 0.5, Lp = (0.015 + r() * 0.012) * size;
    for (let k = 0; k < 4; k++) {
      const th = turn + k * 1.5708 + (r() - 0.5) * 0.5;
      const rad = s0.clone().multiplyScalar(Math.cos(th)).addScaledVector(s1, Math.sin(th));      // away from the stalk
      const tan = new THREE.Vector3().crossVectors(axis, rad);                                    // across the plume
      const len = Lp * (0.8 + r() * 0.4), sp = spread * (0.8 + r() * 0.4), curl = 0.1 + r() * 0.3;
      // the plume rises with the stalk, leans away from it, and its tip rolls over outward
      const mid = (t) => top.clone().addScaledVector(axis, len * (t - 0.3 * sp * t * t - curl * t ** 4)).addScaledVector(rad, 0.0005 * size + len * (0.9 * sp * t ** 1.5 + 0.5 * curl * t ** 3));
      const hw = (t) => 0.0012 * size * (1 - 0.55 * t);
      const edge = (t, s) => mid(t).addScaledVector(tan, s * hw(t));
      const N = 3, M = 5, h = (0.82 / M) * 0.46;
      for (let j = 0; j < N; j++) {
        const t0 = j / N, t1 = (j + 1) / N, a0 = edge(t0, -1), b0 = edge(t0, 1), a1 = edge(t1, -1), b1 = edge(t1, 1);
        c0.copy(CORE).lerp(TIP, t0); c1.copy(CORE).lerp(TIP, t1);
        tri(a0, c0, b0, c0, a1, c1); tri(b0, c0, b1, c1, a1, c1);
      }
      for (let s = -1; s <= 1; s += 2) for (let m = 0; m < M; m++) {
        const t = 0.12 + (0.82 * (m + 0.5)) / M, reach = 0.004 * size * (1 - 0.45 * t) * (0.75 + 0.5 * r());
        const fwd = mid(t + 0.03).sub(mid(t - 0.03)).normalize();
        const tip = edge(t, s).addScaledVector(tan, s * 0.75 * reach).addScaledVector(rad, 0.5 * reach).addScaledVector(fwd, 0.45 * reach);
        c0.copy(CORE).lerp(TIP, t);
        tri(edge(t - h, s), c0, edge(t + h, s), c0, tip, FRINGE);
      }
    }
  }
  const plumes = new THREE.BufferGeometry();
  plumes.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  plumes.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  plumes.computeVertexNormals();
  parts.push(plumes);
  return merge(parts);
}

// One hollow sponge body: a foot on the rock, a wall that follows a leaning line, and an opening at
// the top. The wall has a thickness, so the rim reads as a lip and the inside falls away into the
// dark. radius(u, th) is the outside of the wall at height u (0 at the foot, 1 at the rim). silt(u, th),
// if given, says how much settled mud (0 to 1) dulls the outside at each point.
function spongeBody({ NT, NU, NI, H, foot = [0, 0], lean = [0, 0], radius, rim = () => 0, wall = 0.014, floor = 0.3, low, high, lip, deep, r, silt = null, mud = 0x7f765e }) {
  const pos = [], col = [], idx = [];
  const cLow = new THREE.Color(low), cHigh = new THREE.Color(high), cLip = new THREE.Color(lip), cDeep = new THREE.Color(deep), cMud = new THREE.Color(mud), c = new THREE.Color();
  const put = (u, th, inset, k, lift = 0) => {
    const bend = Math.pow(u, 1.7) * H, R = Math.max(0.003, radius(u, th) - inset);
    pos.push(foot[0] + lean[0] * bend + Math.cos(th) * R, H * u * (1 + rim(th) * u * u * u) - 0.03 + lift, foot[1] + lean[1] * bend + Math.sin(th) * R);
    col.push(c.r * k, c.g * k, c.b * k);
  };
  for (let j = 0; j <= NU; j++) {
    const u = j / NU;
    for (let k = 0; k < NT; k++) {
      const th = (k / NT) * Math.PI * 2;
      c.copy(cLow).lerp(cHigh, Math.min(1, u * 1.5)).lerp(cLip, Math.max(0, (u - 0.8) / 0.2));
      if (silt) c.lerp(cMud, silt(u, th));
      put(u, th, 0, 0.84 + 0.16 * r());
    }
  }
  c.copy(cLip);
  for (let k = 0; k < NT; k++) put(1, (k / NT) * Math.PI * 2, wall * 0.3, 1, wall * 0.22);      // the crown of the lip, so the rim is a rounded bead and not a knife edge
  for (let j = 0; j <= NI; j++) {
    const t = j / NI, u = 1 - (1 - floor) * t;
    c.copy(cLip).lerp(cDeep, Math.pow(t, 0.6));
    for (let k = 0; k < NT; k++) put(u, (k / NT) * Math.PI * 2, wall * (0.6 + 0.4 * t), 1 - 0.6 * t);
  }
  const rows = NU + NI + 3;
  for (let j = 0; j < rows - 1; j++) for (let k = 0; k < NT; k++) {
    const a = j * NT + k, b = j * NT + (k + 1) % NT;
    idx.push(a, a + NT, b, b, a + NT, b + NT);
  }
  // the bottom of the cup
  const bend = Math.pow(floor, 1.7) * H, last = (rows - 1) * NT, mid = pos.length / 3;
  pos.push(foot[0] + lean[0] * bend, H * floor - 0.04, foot[1] + lean[1] * bend);
  col.push(cDeep.r * 0.25, cDeep.g * 0.25, cDeep.b * 0.25);
  for (let k = 0; k < NT; k++) idx.push(last + k, mid, last + (k + 1) % NT);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Glass sponges of the canyon walls, in three shapes: a ruffled goblet on a stalk (form 0), a stand
// of shaggy boot sponges (1), and a squat barrel with a bud at its foot (2). All are pale: white to
// cream, greyer where silt has settled low on them. The pores are drawn by the material.
export function sponge(seed = 5, form = 0) {
  const r = rng(seed), parts = [], TAU = Math.PI * 2;
  const lumps = (u, th, f, s) => noise3(Math.cos(th) * f + s, u * f * 1.6, Math.sin(th) * f - s);
  if (form === 0) {
    const p1 = r() * TAU, p2 = r() * TAU;
    parts.push(spongeBody({
      NT: 28, NU: 12, NI: 4, H: 0.3, lean: [0.2, 0.07], wall: 0.021, floor: 0.34, r,
      radius: (u, th) => (0.02 + 0.074 * Math.pow(u, 1.25) + 0.02 * Math.pow(u, 8))
        * (1 + 0.1 * u * Math.cos(2 * th + p1) + 0.07 * Math.pow(u, 2.5) * Math.sin(4 * th + p2) + 0.09 * lumps(u, th, 2.2, 3)),
      rim: (th) => 0.06 * Math.sin(2 * th + p1) + 0.035 * Math.sin(4 * th + p2 + 1.0),
      low: 0xb5ad96, high: 0xece6d2, lip: 0xfaf6ea, deep: 0x6f6850,
    }));
  } else if (form === 1) {
    // Boot sponges: fat sacks, widest below the middle and drawn in a little at the mouth, with a thick
    // rounded lip. The outside wears a coat of fine glass needles a centimetre or two long, which holds silt.
    const prof = curve([0.4, 0.74, 0.95, 1.0, 0.97, 0.9, 0.82, 0.78]);
    const HAIR = new THREE.Color(0xd4cdb8), TIP = new THREE.Color(0xf6f2e6), UP = V(0, 1, 0);
    const hp = [], hc = [], d = V(), e1 = V(), e2 = V(), B = V();
    [[0, 0, 0.36, 0.068, 0.1, -0.12, 22, 12, 1100], [0.125, 0.03, 0.24, 0.054, 0.34, 0.1, 18, 9, 700], [-0.05, 0.115, 0.135, 0.04, -0.3, 0.42, 14, 7, 380]].forEach(([x, z, H, rr, lx, lz, NT, NU, NH], i) => {
      const p1 = r() * TAU;
      const radius = (u, th) => rr * prof(u) * (1 + 0.04 * Math.cos(2 * th + p1) + (1 - 0.6 * u * u) * (0.15 * lumps(u, th, 2.4, i * 7 + 1) + 0.06 * lumps(u, th, 6.5, i * 3 + 4)));
      const rim = (th) => 0.03 * Math.sin(2 * th + p1) + 0.015 * Math.sin(3 * th);
      const silt = (u, th) => 0.75 * sstep(-0.15, 0.45, lumps(u, th, 3.1, i * 11 + 9)) * (1 - 0.7 * sstep(0.8, 1, u));     // mud lies on it in patches, and thins toward the lip
      parts.push(spongeBody({ NT, NU, NI: 4, H, foot: [x, z], lean: [lx, lz], wall: rr * 0.3, floor: 0.42, r, radius, rim, silt, low: 0x9c9682, high: 0xd9d3bf, lip: 0xf1ecdd, deep: 0x5c5644 }));
      // The needles: each one a sliver standing out of the wall and a little upward, longest round the mouth.
      // A sliver shows from one side only, so from anywhere about half of them are seen.
      const u0 = Math.max(0.12, 0.045 / H);
      for (let n = 0; n < NH; n++) {
        const u = u0 + (0.99 - u0) * Math.pow(r(), 0.9), th = r() * TAU, cs = Math.cos(th), sn = Math.sin(th);
        const bend = Math.pow(u, 1.7) * H, R = radius(u, th) - 0.001, top = sstep(0.88, 1, u);
        B.set(x + lx * bend + cs * R, H * u * (1 + rim(th) * u * u * u) - 0.03, z + lz * bend + sn * R);
        const side = (r() - 0.5) * 0.9;
        d.set(cs - sn * side, 0.05 + 0.55 * r() + 0.8 * top, sn + cs * side).normalize();
        const L = (0.005 + 0.008 * r()) * (1 + 0.6 * top), w = 0.0006 + 0.0004 * r(), k0 = 0.8 + 0.2 * r(), turn = r() * TAU;
        e1.crossVectors(d, UP).normalize(); e2.crossVectors(d, e1);
        e1.multiplyScalar(Math.cos(turn) * w).addScaledVector(e2, Math.sin(turn) * w);       // half the width of the sliver's foot
        hp.push(B.x - e1.x, B.y - e1.y, B.z - e1.z, B.x + e1.x, B.y + e1.y, B.z + e1.z, B.x + d.x * L, B.y + d.y * L, B.z + d.z * L);
        hc.push(HAIR.r * k0, HAIR.g * k0, HAIR.b * k0, HAIR.r * k0, HAIR.g * k0, HAIR.b * k0, TIP.r, TIP.g, TIP.b);
      }
    });
    const hair = new THREE.BufferGeometry();
    hair.setAttribute('position', new THREE.Float32BufferAttribute(hp, 3));
    hair.setAttribute('color', new THREE.Float32BufferAttribute(hc, 3));
    hair.computeVertexNormals();
    parts.push(hair);
  } else {
    [[0, 0, 0.24, 0.095, 0.05, 0.03, 24, 9], [0.13, 0.04, 0.11, 0.045, 0.22, 0.08, 12, 5]].forEach(([x, z, H, rr, lx, lz, NT, NU], i) => {
      const p1 = r() * TAU;
      parts.push(spongeBody({
        NT, NU, NI: 3, H, foot: [x, z], lean: [lx, lz], wall: rr * 0.34, floor: 0.38, r,
        radius: (u, th) => rr * (0.62 + 0.5 * Math.sin(Math.PI * (0.06 + 0.72 * u))) * (1 + 0.07 * Math.cos(2 * th + p1) + 0.05 * u * Math.sin(3 * th + p1) + 0.14 * lumps(u, th, 2.0, i * 5 + 2)),
        rim: (th) => 0.06 * Math.sin(2 * th + p1) + 0.03 * Math.sin(3 * th + p1 * 2),
        low: 0xb9b199, high: 0xf0ead8, lip: 0xfdfaf0, deep: 0x77705a,
      }));
    });
  }
  return merge(parts);
}

// Florometra, the common feather star of this coast: ten arms as long as a hand, each a jointed rod with a
// row of fine side branches down either flank, like the barbs of a feather. It holds them up in a bowl to
// sieve the current, tips curled in, and grips the rock with a tuft of hooked legs under its small body.
export function featherStar(seed = 6) {
  const r = rng(seed), parts = [];
  const PIN = new THREE.Color(0xdcae72), TIP = new THREE.Color(0xf2dcae);
  // the small body, and under it the tuft of hooked legs that grips the rock
  const body = new THREE.SphereGeometry(1, 10, 6);
  place(body, 0, 0.03, 0, 0, 0, 0, [0.011, 0.008, 0.011]);
  parts.push(paint(body, 0x8a5226, 0xc08a50, 0.022, 0.038));
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + r() * 0.3, L = 0.03 + r() * 0.014, drop = 0.024 * (0.85 + 0.3 * r()), cx = Math.cos(a), cz = Math.sin(a), pts = [];
    for (let k = 0; k <= 4; k++) { const t = k / 4, out = 0.006 + L * (0.95 * t - 0.2 * t * t); pts.push(V(cx * out, 0.027 - drop * Math.pow(t, 1.6), cz * out)); }
    parts.push(paint(tubeAlong(pts, (t) => 0.0011 - 0.0006 * t, 3, false), 0xd9c08e));
  }
  // The arms. Each leaves the body nearly flat, turns up, and curls its tip in over the bowl.
  const N = 14, M = 62, pos = [], col = [];
  const P = new THREE.Vector3(), T = new THREE.Vector3(), O = new THREE.Vector3(), S = new THREE.Vector3(), D = new THREE.Vector3();
  for (let i = 0; i < 10; i++) {
    const a = ((i + 0.5) / 10) * Math.PI * 2 + (r() - 0.5) * 0.24;
    const L = (i === 3 ? 0.11 : 0.15 + r() * 0.05), lean = 0.12 + r() * 0.22, curl = 1.35 + r() * 0.6, wav = (r() - 0.5) * 0.5;      // one arm is regrowing
    const pts = [], th = [], az = [];
    let rad = 0.009, y = 0.033;
    for (let k = 0; k <= N; k++) {
      const t = k / N;
      th.push(lean + curl * Math.pow(t, 1.25)); az.push(a + wav * Math.sin(t * 2.4) * t);
      pts.push(V(Math.cos(az[k]) * rad, y, Math.sin(az[k]) * rad));
      rad += Math.cos(th[k]) * L / N; y += Math.sin(th[k]) * L / N;
    }
    parts.push(paint(tubeAlong(pts, (t) => 0.0024 - 0.0017 * t, 5, false, true), 0xa9692f, 0xd09a58, 0.03, 0.13));
    // the side branches, alternating down the two flanks: short at the base, longest a third of the way out
    for (let j = 0; j < M * 2; j++) {
      const sgn = j % 2 ? 1 : -1, u = 0.05 + 0.94 * (j + 0.5) / (M * 2), f = u * N, k = Math.min(N - 1, Math.floor(f)), g = f - k;
      const t0 = th[k] + (th[k + 1] - th[k]) * g, a0 = az[k] + (az[k + 1] - az[k]) * g;
      along(pts, u, P);
      T.set(Math.cos(a0) * Math.cos(t0), Math.sin(t0), Math.sin(a0) * Math.cos(t0));
      O.set(-Math.cos(a0) * Math.sin(t0), Math.cos(t0), -Math.sin(a0) * Math.sin(t0));      // the side the food groove is on
      S.set(-Math.sin(a0), 0, Math.cos(a0));
      const v = 0.5 + (r() - 0.5) * 0.3, len = 0.036 * Math.pow(Math.sin(Math.PI * (0.08 + 0.9 * u)), 0.55) * (1 - 0.45 * u) * (0.88 + 0.24 * r()) * (L / 0.17), w = 0.0013 * (1 - 0.35 * u);
      D.copy(S).multiplyScalar(sgn * Math.cos(v)).addScaledVector(O, Math.sin(v)).addScaledVector(T, 0.4 + 0.2 * r()).normalize();
      pos.push(P.x - T.x * w, P.y - T.y * w, P.z - T.z * w, P.x + T.x * w, P.y + T.y * w, P.z + T.z * w, P.x + D.x * len, P.y + D.y * len, P.z + D.z * len);
      col.push(PIN.r, PIN.g, PIN.b, PIN.r, PIN.g, PIN.b, TIP.r, TIP.g, TIP.b);
    }
  }
  const barbs = new THREE.BufferGeometry();
  barbs.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  barbs.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  barbs.computeVertexNormals();
  parts.push(barbs);
  return merge(parts);
}

// A block fallen from the canyon wall. The wall is bedded mudstone, and it lets go along its beds and
// its joints, so what lands is a slab: two flat bedding faces, joint faces round the sides, a corner
// or two knocked off. Rock that has broken has flat faces that meet in an edge, so the block is cut
// out exactly: it is whatever lies inside all of its faces, each face a flat many-sided piece with a
// sharp edge to the next, and only then roughened a little, the joint faces more than the beds.
// (First it was a ball pushed about with noise, a lump of putty. Then a ball pulled out toward the
// same faces, which rounded every edge over a hand's width: a cushion.) The beds lie across the
// slab's short axis, y, and weather back unevenly, so the sides step in and out. Only the rock's
// broad blotches are painted here. Its beds, cracks, borings and the mud lying on it are drawn by
// the rock look in life.js, which knows which way up each block has come to rest.
export const BOULDER = {
  cuts: 2,           // each edge of a face is cut into this many: the grain of the roughening
  hackle: 0.03,      // how far a joint face is roughened in and out, as a part of the block's size
  beds: 0.05,        // how far one bed stands proud of the next on a joint face, likewise
  spalls: 7,         // edges that have lost a flake along some of their length
  nicks: 4,          // corners that have been knocked off small
  bite: [0.03, 0.1], // how deep a spall or a nick goes, as a part of the block's size
  most: 0.15,        // the most a nick may bare, where the bedding faces are about 2: more than that is not a nick
};
// The faces a block is cut by: [the way each faces (x, y, z), how far from the middle it lies].
export function boulderFaces(seed = 7) {
  const r = rng(seed * 131 + 5), faces = [];
  const face = (x, y, z, h) => { const l = Math.hypot(x, y, z); faces.push([x / l, y / l, z / l, h]); };
  face((r() - 0.5) * 0.16, 1, (r() - 0.5) * 0.16, 0.52);             // the two bedding faces, all but parallel
  face((r() - 0.5) * 0.16, -1, (r() - 0.5) * 0.16, 0.5);
  for (let j = 0; j < 6; j++) {                                      // joints: steep faces round the sides
    const a = ((j + (r() - 0.5) * 0.8) / 6) * Math.PI * 2;
    face(Math.cos(a), (r() - 0.5) * 0.5, Math.sin(a), 0.7 + 0.3 * r());
  }
  for (let j = 0; j < 3; j++) {                                      // corners knocked off in the fall
    const a = r() * Math.PI * 2;
    face(Math.cos(a), (r() < 0.5 ? -1 : 1) * (0.6 + 0.5 * r()), Math.sin(a), 0.76 + 0.1 * r());
  }
  // Nothing that has fallen keeps a clean edge. A flake comes off along an edge, deeper at one end than
  // the other, and a corner loses its point: each is one more flat face, a small one.
  const bite = () => BOULDER.bite[0] + (BOULDER.bite[1] - BOULDER.bite[0]) * r() * r();
  for (let k = 0; k < BOULDER.spalls; k++) {
    const edges = new Map();
    faces.forEach((_, i) => { const poly = boulderFacet(faces, i); poly.forEach((a, m) => { const b = poly[(m + 1) % poly.length], key = [a, b].map((q) => [q.x, q.y, q.z].map((v) => Math.round(v * 1e3)).join(',')).sort().join('|'), e = edges.get(key) || { a, b, of: [] }; e.of.push(i); edges.set(key, e); }); });
    const all = [...edges.values()].filter((e) => e.of.length === 2 && e.a.distanceTo(e.b) > 0.25);
    if (!all.length) break;
    let pick = r() * all.reduce((t, e) => t + e.a.distanceTo(e.b), 0), e = all[0];
    for (const c of all) { pick -= c.a.distanceTo(c.b); if (pick <= 0) { e = c; break; } }
    const f = faces[e.of[0]], g = faces[e.of[1]], lean = 0.25 + 0.5 * r(), along = e.b.clone().sub(e.a).normalize(), tip = (r() - 0.5) * 0.5;
    const d = V(f[0] * lean + g[0] * (1 - lean) + along.x * tip, f[1] * lean + g[1] * (1 - lean) + along.y * tip, f[2] * lean + g[2] * (1 - lean) + along.z * tip).normalize();
    faces.push([d.x, d.y, d.z, Math.max(e.a.dot(d), e.b.dot(d)) - bite()]);
  }
  for (let k = 0, tries = 0; k < BOULDER.nicks && tries < 40; tries++) {
    const z = r() * 2 - 1, a = r() * Math.PI * 2, q = Math.sqrt(1 - z * z), d = V(q * Math.cos(a), z, q * Math.sin(a));
    let far = 0;
    faces.forEach((_, i) => { for (const c of boulderFacet(faces, i)) far = Math.max(far, c.dot(d)); });
    faces.push([d.x, d.y, d.z, far - bite()]);
    // aimed square at a face it would plane the whole face back, which is not a nick: try another way
    if (facetArea(boulderFacet(faces, faces.length - 1)) > BOULDER.most) faces.pop(); else k++;
  }
  return { faces, r };
}
// The area of one face, from its corners.
export function facetArea(poly) {
  const s = V(0, 0, 0);
  for (let k = 1; k < poly.length - 1; k++) s.add(poly[k].clone().sub(poly[0]).cross(poly[k + 1].clone().sub(poly[0])));
  return s.length() / 2;
}
// What one face keeps once every other face has cut it: its corners in order, anticlockwise seen from outside.
export function boulderFacet(faces, i) {
  const [nx, ny, nz, h] = faces[i];
  const n = V(nx, ny, nz), u = (Math.abs(ny) < 0.9 ? V(0, 1, 0) : V(1, 0, 0)).cross(n).normalize(), w = n.clone().cross(u);
  let poly = [[-5, -5], [5, -5], [5, 5], [-5, 5]].map(([a, b]) => n.clone().multiplyScalar(h).addScaledVector(u, a).addScaledVector(w, b));
  for (let j = 0; j < faces.length && poly.length; j++) {
    if (j === i) continue;
    const g = faces[j], side = (q) => q.x * g[0] + q.y * g[1] + q.z * g[2] - g[3], out = [];
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k], b = poly[(k + 1) % poly.length], da = side(a), db = side(b);
      if (da <= 0) out.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) out.push(a.clone().lerp(b, da / (da - db)));
    }
    poly = out;
  }
  // corners that fall on top of one another are one corner
  return poly.filter((q, k) => q.distanceTo(poly[(k + poly.length - 1) % poly.length]) > 1e-5);
}
export function boulder(seed = 7) {
  const { faces, r } = boulderFaces(seed);
  // beds of uneven thickness, each standing a little proud of the slab's side or worn back into it
  const tops = [-0.5], back = [r() * 2 - 1];
  while (tops[tops.length - 1] < 0.4) { tops.push(tops[tops.length - 1] + 0.13 + 0.16 * r()); back.push(r() * 2 - 1); }
  const bedAt = (y) => { let v = back[0]; for (let i = 1; i < back.length; i++) v += (back[i] - back[i - 1]) * sstep(tops[i] - 0.03, tops[i] + 0.03, y); return v; };
  const s = seed * 3.7, N = BOULDER.cuts;
  // Roughening moves a point by where it is and by nothing else, so two faces agree about the edge they share.
  const rough = (q) => {
    const side = 1 - sstep(0.38, 0.49, Math.abs(q.y));              // the bedding faces themselves stay flat
    const chip = gnoise(q.x * 5 + q.z * 3.1 + s, q.y * 5 - q.z * 2.3, 6) + 0.5 * gnoise(q.x * 11 - q.z * 6.7, q.y * 11 + q.z * 5.1 + s, 8);
    const k = 1 + side * (BOULDER.beds * bedAt(q.y) + BOULDER.hackle * chip);
    return [q.x * k, q.y * (1 + (1 - side) * BOULDER.hackle * chip), q.z * k];
  };
  const pos = [], own = [];                                          // own: which face each corner belongs to
  for (let f = 0; f < faces.length; f++) {
    const poly = boulderFacet(faces, f);
    if (poly.length < 3) continue;
    const mid = V(0, 0, 0); for (const q of poly) mid.add(q); mid.multiplyScalar(1 / poly.length);
    for (let e = 0; e < poly.length; e++) {
      const a = poly[e], b = poly[(e + 1) % poly.length];
      const at = (i, j) => rough(mid.clone().addScaledVector(a.clone().sub(mid), i / N).addScaledVector(b.clone().sub(mid), j / N));
      for (let i = 0; i < N; i++) for (let j = 0; j < N - i; j++) {
        pos.push(...at(i, j), ...at(i + 1, j), ...at(i, j + 1)); own.push(f, f, f);
        if (i + j < N - 1) { pos.push(...at(i + 1, j), ...at(i + 1, j + 1), ...at(i, j + 1)); own.push(f, f, f); }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // one face shades as one surface, and it does not share its shading with the face across an edge
  g.computeVertexNormals();
  const p = g.attributes.position, nr = g.attributes.normal, acc = new Map(), keys = [];
  for (let i = 0; i < p.count; i++) {
    const k = `${own[i]}:${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
    keys.push(k);
    const a = acc.get(k) || [0, 0, 0];
    a[0] += nr.getX(i); a[1] += nr.getY(i); a[2] += nr.getZ(i);
    acc.set(k, a);
  }
  for (let i = 0; i < p.count; i++) { const a = acc.get(keys[i]), l = Math.hypot(a[0], a[1], a[2]) || 1; nr.setXYZ(i, a[0] / l, a[1] / l, a[2] / l); }
  const col = new Float32Array(p.count * 3);
  const rock = new THREE.Color(0x6c6454), dark = new THREE.Color(0x403a30), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const blotch = Math.min(1, Math.max(0, 0.5 + 0.9 * gnoise(x * 2.6 + s, z * 2.6 + y * 1.9, 9)));
    c.copy(rock).lerp(dark, blotch * 0.7);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// Serpulid tube worms: chalk-white tubes, round and a few millimetres across, that wander over the steel
// like dropped string. A worm begins as a tight curl where the larva settled and runs straighter as it
// grows. Each lifts its mouth clear of the surface and holds a small crown of feathered feeding arms into
// the current, or has pulled back into its tube and shows only the dark mouth of it. `count` is how many
// have settled together: one alone, a pair, a tangle of a dozen. No two are the same age or length.
// (Every cluster on the container used to be the same five worms fanning out from one spot, and a wall of
// them was a wall of identical white stick men.)
export function tubeWorm(seed = 8, count = 5) {
  const r = rng(seed), parts = [], worms = [];
  // crowns run from blood red through orange to nearly white: [at the throat, along the arm, at the tip]
  const CROWNS = [[0x6e1a12, 0xc8402a, 0xf3a078], [0x7a2414, 0xdc6a2e, 0xf8cf9a], [0x5a1418, 0xb02c34, 0xf0b0a0], [0x6e1a12, 0xc8402a, 0xf3a078], [0x8a5a3c, 0xe6c8a4, 0xfaf0e0]];
  const NP = 13, up = V(0, 1, 0);
  const spread = count > 1 ? 0.01 + 0.015 * Math.sqrt(count) : 0;      // the patch of steel they settled on
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < count; i++) {
    const a0 = r() * 6.28, d0 = spread * Math.sqrt(r());
    let x = Math.cos(a0) * d0, z = Math.sin(a0) * d0, th = r() * 6.28;
    const age = 0.5 + 0.65 * r();                                      // how far this one has grown
    const steps = 4 + Math.round(6 * age * r()), step = (0.0065 + r() * 0.005) * (0.75 + 0.35 * age);
    const curl = (r() < 0.5 ? -1 : 1) * (0.45 + r() * 0.95), wander = 0.2 + r() * 0.5;
    const ctl = [];
    for (let k = 0; k < steps; k++) {
      ctl.push(V(x, 0, z));
      th += curl * Math.pow(1 - k / steps, 1.5) + (r() - 0.5) * wander;      // curled tight at first, then nearly straight
      x += Math.cos(th) * step; z += Math.sin(th) * step;
    }
    // the open end of the tube turns up off the surface
    const lift = (0.009 + r() * 0.013) * (0.6 + 0.5 * age);
    ctl.push(V(x, lift * 0.3, z));
    x += Math.cos(th) * step * 0.4; z += Math.sin(th) * step * 0.4;
    ctl.push(V(x, lift, z));
    for (const c of ctl) { x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); z0 = Math.min(z0, c.z); z1 = Math.max(z1, c.z); }
    worms.push({ ctl, age, crown: CROWNS[Math.floor(r() * CROWNS.length)], out: r() < 0.78 ? 0.0095 + r() * 0.005 : 0, turn: r() * 6.28 });
  }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;      // set down by its middle, so it turns and grows about itself
  for (const w of worms) {
    for (const c of w.ctl) { c.x -= cx; c.z -= cz; }
    // a hair's width where the worm settled, widening as it grew, with a flared lip at the mouth
    const rad = (t) => (0.0011 + 0.0019 * Math.pow(t, 0.6)) * (0.55 + 0.5 * w.age) * 1.25 + (t > 0.97 ? 0.0004 : 0);
    const pts = new THREE.CatmullRomCurve3(w.ctl).getPoints(NP - 1);
    pts.forEach((q, k) => { q.y += rad(k / (NP - 1)); });     // it lies on the steel, not half in it
    // chalk, greyer with silt underneath; an old tube is duller all over than a young one
    const tube = paint(tubeAlong(pts, rad, 5, false, true), 0x8f8b7c, w.age > 0.9 ? 0xd2ccba : 0xe6e1d2, 0, 0.01);
    parts.push(stuck(tube, (v) => pts[Math.floor(v / 5)]));
    const mouth = pts[NP - 1], ax = mouth.clone().sub(pts[NP - 2]).normalize().lerp(up, 0.3).normalize();
    parts.push(stuck(crownOfTentacles(mouth, ax, rad(1), w.out * (0.7 + 0.4 * w.age), w.turn, w.crown, r), () => mouth));
  }
  return merge(parts);
}

// Marks where each point of a tube is cemented down: `at(v)` is the spot on the surface that vertex v
// rides on (the middle of its ring of the tube; for a crown, the tube mouth it grows from). Whatever
// the cluster is set on can then seat every ring on the surface under it. See wallHug in targets.js.
function stuck(g, at) {
  const n = g.attributes.position.count, a = new Float32Array(n * 2);
  for (let v = 0; v < n; v++) { const p = at(v); a[v * 2] = p.x; a[v * 2 + 1] = p.z; }
  g.setAttribute('aHug', new THREE.BufferAttribute(a, 2));
  return g;
}

// The mouth of a tube and the feeding crown held out of it: a funnel of fine feathered arms, each drawn
// as one narrow blade, close together at the throat and spreading apart as they curl outward. The
// crown is two half-rings, so it is open down one side. `c` is the middle of the tube mouth, `ax` the
// way the tube points, `reach` the length of an arm (0 for a worm that has withdrawn).
function crownOfTentacles(c, ax, mouth, reach, turn, shades, r) {
  const pos = [], col = [];
  const put = (p, k) => { pos.push(p.x, p.y, p.z); col.push(k.r, k.g, k.b); };
  // both faces of every triangle: a blade is seen from either side
  const both = (a, b, d, ka, kb, kd) => { put(a, ka); put(b, kb); put(d, kd); put(a, ka); put(d, kd); put(b, kb); };
  const u = new THREE.Vector3().crossVectors(ax, Math.abs(ax.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)).normalize();
  const v = new THREE.Vector3().crossVectors(ax, u);
  const round = (a, rr, along) => c.clone().addScaledVector(u, Math.cos(a) * rr).addScaledVector(v, Math.sin(a) * rr).addScaledVector(ax, along);
  const [deep, mid, tip] = shades.map((h) => new THREE.Color(h)), pale = mid.clone().lerp(tip, 0.4);
  // looking into the mouth: the dark of an empty tube, or the red of the worm filling it
  const dark = reach > 0 ? deep.clone().multiplyScalar(0.75) : new THREE.Color(0x3a2c26), hub = c.clone().addScaledVector(ax, -0.0002);
  for (let k = 0; k < 6; k++) both(hub, round(k / 6 * 6.2832, mouth * 0.96, -0.0002), round((k + 1) / 6 * 6.2832, mouth * 0.96, -0.0002), dark, dark, dark);
  if (reach > 0) {
    const N = 16 + Math.floor(r() * 5);
    for (let k = 0; k < N; k++) {
      const a = turn + 0.35 + (k + 0.5 + (r() - 0.5) * 0.5) / N * 5.58;
      const out = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));   // away from the axis
      const side = new THREE.Vector3().crossVectors(ax, out);                               // across the arm
      const len = reach * (0.85 + 0.3 * r()), open = 0.5 + 0.2 * r();
      const p0 = c.clone().addScaledVector(out, mouth * 0.55);
      const p1 = p0.clone().addScaledVector(ax, Math.cos(open) * len * 0.55).addScaledVector(out, Math.sin(open) * len * 0.55);
      const p2 = p1.clone().addScaledVector(ax, Math.cos(open + 0.5) * len * 0.45).addScaledVector(out, Math.sin(open + 0.5) * len * 0.45);
      const w0 = reach * 0.05, w1 = reach * 0.085;
      const a0 = p0.clone().addScaledVector(side, -w0), b0 = p0.clone().addScaledVector(side, w0);
      const a1 = p1.clone().addScaledVector(side, -w1), b1 = p1.clone().addScaledVector(side, w1);
      const km = k % 2 ? mid : pale;                                                        // banded, arm by arm
      both(a0, b0, b1, deep, deep, km); both(a0, b1, a1, deep, km, km); both(a1, b1, p2, km, km, tip);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// A small scallop: two fan-shaped valves hinged at the pointed end, ribbed from hinge to rim, with a flat
// "ear" either side of the hinge. It lies on its flatter valve and gapes a little, the orange fringe of
// its body showing in the gap. The hinge is at -x and the shell opens toward +x.
export function scallop() {
  const NR = 13, NA = NR * 4, NK = 5, C = 0.026, A = 0.94, GAPE = 0.07, LIFT = 0.0026;
  // the steps round the valve: an ear, the ribbed fan, the other ear. Each is [angle, reach, rib (1 on a crest, -1 in a groove, 0 on an ear)]
  const rim = [[-1.5708, 0.019, 0], [-1.3, 0.0195, 0], [-A - 0.07, 0.0205, 0]];
  for (let i = 0; i <= NA; i++) { const an = (i / NA * 2 - 1) * A, rib = Math.cos(i * Math.PI / 2) || 1e-6; rim.push([an, 2 * C * Math.pow(Math.cos(an), 0.8) * (1 + 0.014 * rib), rib]); }
  rim.push([A + 0.07, 0.0205, 0], [1.3, 0.0195, 0], [1.5708, 0.019, 0]);
  const NS = rim.length, c = new THREE.Color(), pale = new THREE.Color(), deep = new THREE.Color();
  const point = (i, t, top, out) => {
    const [an, reach, rib] = rim[i], rho = t * reach, fan = rib !== 0;
    let h = fan ? (top ? 0.0105 : 0.0034) * Math.sqrt(t) * (1 - Math.pow(t, 2.5)) + (top ? 0.0011 : 0.0006) * t * rib : 0.0004 * t;
    let x = rho * Math.cos(an), y = top ? h : -h;
    if (top) { const cs = Math.cos(GAPE), sn = Math.sin(GAPE), x0 = x; x = x0 * cs - y * sn; y = y * cs + x0 * sn; }
    return out.set(x, y + LIFT, rho * Math.sin(an));
  };
  const valve = (top) => {
    const pos = [], col = [], idx = [], q = new THREE.Vector3();
    pale.set(top ? 0xdcbfa8 : 0xd9cdbd); deep.set(top ? 0xb5694a : 0xbfa890);
    for (let k = 0; k <= NK; k++) for (let i = 0; i < NS; i++) {
      const t = k / NK, rib = rim[i][2];
      point(i, t, top, q); pos.push(q.x, q.y, q.z);
      c.copy(pale).lerp(deep, Math.pow(t, 0.8) * (rib === 0 ? 0.45 : 1));
      c.multiplyScalar((1 + 0.07 * Math.sin(t * 27 + 0.6 * Math.sin(i * 0.9))) * (1 + 0.07 * rib * t));      // growth rings, and the grooves a shade darker
      col.push(c.r, c.g, c.b);
    }
    for (let k = 0; k < NK; k++) for (let i = 0; i < NS - 1; i++) {
      const a0 = k * NS + i, b0 = a0 + 1, c0 = a0 + NS, d0 = c0 + 1;
      if (top) idx.push(a0, b0, c0, b0, d0, c0); else idx.push(a0, c0, b0, b0, c0, d0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    return smooth(g.toNonIndexed());
  };
  // the fringe of the body, seen in the gap between the valves
  const pos = [], col = [], idx = [], lo = new THREE.Vector3(), hi = new THREE.Vector3();
  for (let i = 3; i < NS - 3; i++) {
    point(i, 0.93, false, lo); point(i, 0.93, true, hi);
    pos.push(lo.x, lo.y, lo.z, hi.x, hi.y, hi.z);
    c.set(0xb4532a).multiplyScalar(1 + 0.18 * rim[i][2]); col.push(c.r, c.g, c.b);
    c.set(0xd27a44).multiplyScalar(1 + 0.18 * rim[i][2]); col.push(c.r, c.g, c.b);
  }
  for (let i = 0; i < NS - 7; i++) { const a0 = i * 2; idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2); }
  const fringe = new THREE.BufferGeometry();
  fringe.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  fringe.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  fringe.setIndex(idx);
  fringe.computeVertexNormals();
  return merge([valve(true), valve(false), fringe]).translate(-C, 0, 0);
}
// Neptunea, the whelk found on the container: a spindle-shaped snail shell as long as a finger, five whorls
// winding down from a worn tip to a big last whorl that narrows into a spout. The snail carries it
// mouth-down on a broad pale foot, two feelers in front and a breathing tube raised from the spout. Front is +x.
export function whelk() {
  const TURNS = 5, PER = 18, NJ = 12, NI = TURNS * PER, GROW = 1.5;
  const R1 = 0.0102, r1 = 0.0108, TALL = 1.35, DEEP = 0.052;      // the last whorl: centre off the axis, radius, how tall for its width, how far below the tip
  const TILT = 0.1, ROLL = 0.6, cr = Math.cos(ROLL), sr = Math.sin(ROLL), ct = Math.cos(TILT), st = Math.sin(TILT);
  // from the shell's own frame (tip at the origin, axis up, mouth facing +z) to the way the snail carries it
  const carry = (x, y, z, out) => { const xr = x * cr - z * sr, zr = x * sr + z * cr; return out.set(-y * ct - zr * st, y * st - zr * ct, xr); };
  const pos = [], col = [], idx = [], q = new THREE.Vector3(), c = new THREE.Color();
  const worn = new THREE.Color(0xcfc3ab), tan = new THREE.Color(0x8c7150), spout = new THREE.Color(0xb7a585);
  for (let i = 0; i <= NI; i++) {
    const th = (i / PER) * Math.PI * 2, k = Math.pow(GROW, i / PER - TURNS), R = R1 * k, r = i ? r1 * k : 0, d = DEEP * k;
    for (let j = 0; j < NJ; j++) {
      const ph = (j / NJ) * Math.PI * 2, s = Math.max(0, -Math.sin(ph));
      // the whorl in section: an egg, its narrow end drawn down and in toward the axis to make the spout
      const u = r * Math.cos(ph) - r * 0.75 * s * s, v = r * TALL * (Math.sin(ph) - 0.9 * s * s * s);
      carry((R + u) * Math.cos(th), v - d, (R + u) * Math.sin(th), q); pos.push(q.x, q.y, q.z);
      c.copy(worn).lerp(tan, Math.pow(i / NI, 0.7)).lerp(spout, 0.7 * s * s);
      c.multiplyScalar(1 + 0.16 * Math.sin(th * 7.3 + 1.3 * Math.sin(th * 2.1)));      // growth lines
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < NI; i++) for (let j = 0; j < NJ; j++) { const a0 = i * NJ + j, b0 = i * NJ + (j + 1) % NJ; idx.push(a0, b0, a0 + NJ, b0, b0 + NJ, a0 + NJ); }
  let low = Infinity; for (let i = 1; i < pos.length; i += 3) low = Math.min(low, pos[i]);
  const UP = 0.0045 - low;                                                        // the shell rides on the back of the foot
  for (let i = 1; i < pos.length; i += 3) pos[i] += UP;
  const shell = new THREE.BufferGeometry();
  shell.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  shell.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  shell.setIndex(idx);
  shell.computeVertexNormals();
  const parts = [shell], FLESH = 0xb8a88e, at = (i, j) => q.set(pos[(i * NJ + j) * 3], pos[(i * NJ + j) * 3 + 1], pos[(i * NJ + j) * 3 + 2]);
  // the mouth of the shell, filled by the animal
  const mouth = [], mid = new THREE.Vector3();
  for (let j = 0; j < NJ; j++) mid.add(at(NI, j)); mid.multiplyScalar(1 / NJ);
  for (let j = 0; j < NJ; j++) { mouth.push(mid.x, mid.y, mid.z); at(NI, j); mouth.push(q.x, q.y, q.z); at(NI, (j + 1) % NJ); mouth.push(q.x, q.y, q.z); }
  const plug = new THREE.BufferGeometry();
  plug.setAttribute('position', new THREE.Float32BufferAttribute(mouth, 3));
  plug.computeVertexNormals();
  parts.push(paint(plug, 0xa8987e));
  // the foot under it, the head with its two feelers, and the breathing tube held up out of the spout
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = (NI - PER) * NJ * 3; i < pos.length; i += 3) { x0 = Math.min(x0, pos[i]); x1 = Math.max(x1, pos[i]); z0 = Math.min(z0, pos[i + 2]); z1 = Math.max(z1, pos[i + 2]); }
  const zc = (z0 + z1) / 2 + 0.0015, fx = (x0 + x1) / 2 + 0.003, FL = (x1 - x0) / 2 + 0.003;      // the foot shows as a rim round the last whorl
  const foot = new THREE.SphereGeometry(1, 16, 8);
  place(foot, fx, 0.0012, zc, 0, 0, 0, [FL, 0.0072, (z1 - z0) * 0.43]);
  parts.push(paint(foot, 0x857560, 0xb8a88e, 0, 0.0085));
  const neck = new THREE.SphereGeometry(1, 10, 6);                                 // the body, rising from the foot into the mouth of the shell
  place(neck, mid.x + 0.006, mid.y * 0.5, (mid.z + zc) / 2, 0, 0, 0, [0.017, mid.y * 0.5 + 0.003, 0.0095]);
  parts.push(paint(neck, FLESH));
  const head = new THREE.SphereGeometry(1, 10, 6);
  place(head, fx + FL - 0.003, 0.0048, zc, 0, 0, 0, [0.0075, 0.0042, 0.0085]);
  parts.push(paint(head, 0xb8a88e));
  for (const sd of [-1, 1]) parts.push(paint(tubeAlong([V(fx + FL - 0.001, 0.0065, zc + sd * 0.004), V(fx + FL + 0.008, 0.009, zc + sd * 0.0085), V(fx + FL + 0.015, 0.0098, zc + sd * 0.0135)], (t) => 0.0015 - 0.001 * t, 5, false), 0xc2b298));
  const tip = at(NI, Math.round(NJ * 0.75)).clone(), back = at(NI - 4, Math.round(NJ * 0.75)).clone(), dir = tip.clone().sub(back).setZ(0).normalize();
  parts.push(paint(tubeAlong([tip.clone().addScaledVector(dir, -0.006), tip.clone().addScaledVector(dir, 0.004), tip.clone().addScaledVector(dir, 0.011).add(V(0, 0.004, 0)), tip.clone().addScaledVector(dir, 0.016).add(V(0, 0.009, 0))], (t) => 0.0027 - 0.0009 * t, 6, false), FLESH, 0x8d7c68, tip.y, tip.y + 0.012));
  return merge(parts).translate(-0.052, 0, -0.002);      // centred on where it stands
}

// ---------------------------------------------------------------- midwater animals ----------
function trail(parts, x, y, z, len, width, color, tip, wob, r, flat = true) {
  const pts = [];
  for (let k = 0; k <= 10; k++) { const t = k / 10; pts.push(V(x * (1 + 0.15 * t) + Math.sin(t * 5 + wob) * len * 0.03, y - t * len, z * (1 + 0.15 * t) + Math.cos(t * 4 + wob) * len * 0.03)); }
  const l = Math.hypot(x, z) || 1;
  const g = flat ? ribbon(pts, (t) => width * (1 - 0.7 * t), V(-z / l, 0, x / l)) : tubeAlong(pts, (t) => width * (1 - 0.8 * t), 4, false);
  paint(g, tip, color, y - len, y);
  parts.push(anim(g, (px, py) => [py > y - len * 0.12 ? 1 : 0, Math.min(1, (y - py) / len)]));
}

// The sea nettle's mouth arms. Each is a long strip of thin tissue folded down its middle into a gutter,
// and its two free edges have grown much longer than the middle they hang from, so they lie in a frill:
// the whole side sways slowly from one face to the other, and its outer third is crinkled besides, a
// fold every two or three centimetres, the way the edge of a lettuce leaf is. The folds are shallow, a
// sixth as deep as they are long: cut deep, each one stands square to the arm, and seen edge on it is a
// thorn and the arm a fish's backbone. The tissue thins toward the edge until the water shows through it. (They used to be two flat
// sheets set crosswise with a fold every 10 cm and five points across: crumpled paper.)
export const NETTLE_ARM = {
  open: 1.08,                      // how far each side of the gutter stands off its middle line, radians
  across: [0, 0.45, 0.78, 1],      // where the points sit from the middle of the arm (0) out to the edge (1)
  perFold: 8,                      // points down the arm to every fold of the frill
  fold: 0.62,                      // a fold is this many widths of the arm's side long…
  foldMin: 0.02, foldMax: 0.032,   // …and never shorter or longer than this, m
  depth: 0.1,                      // how far a fold swings the edge to each side, in widths of the arm's side
  sway: 0.3,                       // how far the whole side sways besides…
  swayFolds: 3.3,                  // …once in this many folds
  sweep: 1.2,                      // how far round a fold has gone by the edge: its crest runs out on a slant, radians
  curl: 0.04,                      // how far the edge rolls up and down the arm as it folds
  cup: 0.14,                       // how far each side of the gutter curls in toward the other, at its edge
  scallop: 0.07,                   // and how much the edge runs in and out as it goes, once a fold
  sheer: 0.5,                      // how much of the tissue the water shows through at the very edge…
  sheerFrom: 0.5,                  // …and how far out from the middle of the arm it starts to
  top: 0.074,                      // where an arm starts: this far above the bell's rim, m
};
// How wide one side of the arm is, m, t of the way down it: narrow where it leaves the mouth, then tapering.
export const nettleArmWidth = (t) => (0.05 * Math.pow(1 - t, 0.8) + 0.007) * Math.min(1, 0.2 + t / 0.07);
// How long one fold of the frill is there, m. No two folds quite the same length.
export const nettleFoldLength = (t, L = 1, ph = 0) => Math.min(NETTLE_ARM.foldMax, Math.max(NETTLE_ARM.foldMin, NETTLE_ARM.fold * nettleArmWidth(t))) * (1 + 0.22 * Math.sin(t * L * 13 + ph));
// Where the points go down an arm L metres long: [t, how far through its folds the frill is there, radians].
// They are dealt out by the folds, so many to each, however long or short a fold is.
export function nettleArmStations(L, ph = 0) {
  const out = [[0, 0]], step = (2 * Math.PI) / NETTLE_ARM.perFold, n = 4000;
  let phase = 0, next = step;
  for (let i = 1; i <= n; i++) {
    const t0 = (i - 1) / n, d = ((2 * Math.PI * L) / n) / nettleFoldLength((i - 0.5) / n, L, ph);
    while (phase + d >= next) { out.push([t0 + ((next - phase) / d) / n, next]); next += step; }
    phase += d;
  }
  if (out[out.length - 1][0] < 1 - 1e-4) out.push([1, phase]);
  return out;
}
// Where the frill puts a point, e of the way out to the edge: [off the face of its side, along the arm,
// farther out], in widths of that side. Nothing at the middle of the arm; the folds all in the outer third.
export function nettleFrill(e, phase) {
  // the sway bends the side as it goes out, it does not swing it like a door: a flat side turned edge on
  // to the eye is one straight bright line from the middle of the arm to the edge, and that is a thorn too
  const broad = e * e, fine = Math.pow(e, 1.8), p = phase + NETTLE_ARM.sweep * e * e, s = Math.sin(p);
  const lobe = s / Math.sqrt(0.4 + 0.6 * s * s);      // broad across the top of a fold: a lobe, where a plain wave comes to a point
  return [
    NETTLE_ARM.sway * broad * Math.sin(phase / NETTLE_ARM.swayFolds + 0.7)
      + NETTLE_ARM.depth * fine * (lobe + 0.35 * Math.sin(p * 1.62 + 1.3)),      // no two folds alike
    NETTLE_ARM.curl * fine * Math.cos(p + 0.9),
    NETTLE_ARM.scallop * fine * Math.cos(p),      // farthest out between two swings, never at the tip of one: that is a thorn
  ];
}
// How much of the tissue the water shows through there: none of it down the middle of the arm.
export function nettleSheer(e) {
  const k = Math.min(1, Math.max(0, (e - NETTLE_ARM.sheerFrom) / (1 - NETTLE_ARM.sheerFrom)));
  return NETTLE_ARM.sheer * k * k * (3 - 2 * k);
}
// One arm: its two sides, each { rows, cols, pos: [x, y, z, ...] row by row from the mouth down, each row
// from the middle of the arm out to the edge }, and how long it is. a0 is where round the mouth it hangs.
// It starts at y0, up under the roof of the bell's hollow, and comes down through the hollow as a narrow
// stalk. (It used to start in mid water 5 cm under that roof: two prongs, seen through the bell.)
export function nettleArm(a0, L, turns, ph, y0 = NETTLE_ARM.top) {
  const st = nettleArmStations(L, ph), cols = NETTLE_ARM.across.length;
  const mid = (t) => {
    const th = a0 + 1.4 * t + 0.5 * Math.sin(t * 4 + ph);                // the arm wanders slowly round the axis
    const rho = 0.018 + 0.05 * Math.pow(t, 0.6) * (1 - 0.5 * t);         // and stands a little off it lower down
    // the four trail together in one lazy bend, as anything soft does in moving water
    return [Math.cos(th) * rho + 0.07 * t * Math.sin(t * L * 1.9 + 1), y0 - t * L, Math.sin(th) * rho + 0.06 * t * Math.sin(t * L * 1.5 + 2.5)];
  };
  const sides = [];
  for (let k = 0; k < 2; k++) {
    const pos = [], sgn = k ? -1 : 1;
    for (const [t, phase] of st) {
      const c = mid(t), c0 = mid(Math.max(0, t - 0.002)), c1 = mid(Math.min(1, t + 0.002));
      let tx = c1[0] - c0[0], ty = c1[1] - c0[1], tz = c1[2] - c0[2];
      const tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
      const u = t * L;
      // the gutter turns as it falls, and opens and closes a little
      const phi = a0 + turns * Math.PI * 2 * t + 0.3 * Math.sin(u * 7 + ph) + sgn * NETTLE_ARM.open * (1 + 0.2 * Math.sin(u * 5 + ph * 2 + k));
      // out along this side: level, then squared up to the way the arm runs
      let dx = Math.cos(phi), dy = 0, dz = Math.sin(phi);
      const along = dx * tx + dy * ty + dz * tz;
      dx -= tx * along; dy -= ty * along; dz -= tz * along;
      const dl = Math.hypot(dx, dy, dz); dx /= dl; dy /= dl; dz /= dl;
      const nx = ty * dz - tz * dy, ny = tz * dx - tx * dz, nz = tx * dy - ty * dx;      // off its face
      const W = nettleArmWidth(t), deep = 1 + 0.22 * Math.sin(u * 17 + ph * 1.7 + k * 2) + 0.1 * Math.sin(u * 41 + ph + k);
      for (const e of NETTLE_ARM.across) {
        const [off, roll, reach] = nettleFrill(e, phase + k * 2.3);
        const o = (off * deep - sgn * NETTLE_ARM.cup * e * e) * W, r = roll * deep * W, w = (e + reach) * W;
        pos.push(c[0] + dx * w + nx * o + tx * r, c[1] + dy * w + ny * o + ty * r, c[2] + dz * w + nz * o + tz * r);
      }
    }
    sides.push({ rows: st.length, cols, pos });
  }
  return { sides, stations: st, length: L, y0 };
}

export function seaNettle() {
  // Chrysaora fuscescens. Three things make it: a golden-brown bell whose rim is cut into flaps;
  // two dozen maroon tentacles as thin as string trailing from that rim; and, from the mouth, four
  // oral arms that are most of the animal: long pale gutters of tissue, frilled down both edges and
  // wound into a loose spiral (nettleArm, above). (The tentacles used to kink at every joint, because
  // each ring of a tentacle chose its own way to face.)
  const r = rng(21), parts = [];
  const R = 0.14, H = 0.128;
  const beat = (y) => Math.min(1, Math.max(0, 1 - y / H));      // how much of the pulse reaches this height
  // The bell is jelly dyed right through, thick over the crown: a dome with some shoulder to it, and
  // solid to look at. (It used to be a thin shell that showed only where the eye skimmed it, so it
  // read as a hoop with the arms standing up through it.) It goes on last of all, at the end, so that
  // from outside it covers what hangs inside it.
  const domeProf = [];
  for (let i = 0; i <= 18; i++) { const a = (1 - i / 18) * Math.PI / 2; domeProf.push([R * Math.pow(Math.sin(a), 0.8), H * Math.pow(Math.cos(a), 0.9)]); }
  const dome = lathe(domeProf, 48);
  paint(dome, 0x6a3a14, 0xb26a26, 0, H);
  {
    // sixteen faint spokes, where the stomach pouches show through, strongest toward the rim
    const p = dome.attributes.position, c = dome.attributes.color;
    for (let i = 0; i < p.count; i++) {
      const edge = Math.min(1, Math.hypot(p.getX(i), p.getZ(i)) / R);
      const k = 1 - 0.22 * edge * edge * (0.5 + 0.5 * Math.cos(Math.atan2(p.getZ(i), p.getX(i)) * 16));
      c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
    }
  }
  anim(dome, (x, y) => [beat(y), 0, 5.2]);
  // the hollow under it, which is what shows from below: the underside of the rim, then the roof. The
  // same dyed jelly, facing into the hollow (the profile runs downward, which turns it inside out), so
  // through the near wall it is a denser middle to the bell and not a dark hole in it.
  const hollowProf = [[R * 0.985, 0], [0.124, 0.006]];
  for (let i = 0; i <= 10; i++) { const a = (1 - i / 10) * Math.PI / 2; hollowProf.push([0.108 * Math.pow(Math.sin(a), 0.85), 0.012 + 0.066 * Math.cos(a)]); }
  const hollow = lathe(hollowProf.reverse(), 32);
  paint(hollow, 0x6a3a14, 0xa05a22, 0, 0.078);
  parts.push(anim(hollow, (x, y) => [beat(y), 0, 4.8]));
  {
    // the rim: thirty-two rounded flaps with a notch between each pair
    const NA = 128, pos = [], col = [], idx = [], c0 = new THREE.Color(0x6a3a14), c1 = new THREE.Color(0x4e220e);
    for (let i = 0; i <= NA; i++) {
      const a = (i / NA) * Math.PI * 2, flap = Math.pow(Math.abs(Math.sin(a * 16)), 0.55);
      const cx = Math.cos(a), cz = Math.sin(a);
      pos.push(cx * R, 0.001, cz * R, cx * R * 0.985, -0.005 - 0.017 * flap, cz * R * 0.985);
      col.push(c0.r, c0.g, c0.b, c1.r, c1.g, c1.b);
    }
    for (let i = 0; i < NA; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    parts.push(anim(g, () => [1, 0]));
  }
  for (let i = 0; i < 24; i++) {
    const a = ((i + 0.5) / 24) * Math.PI * 2, L = 1.0 + r() * 0.9, w1 = r() * 6.28, w2 = r() * 6.28;
    const x0 = Math.cos(a) * R * 0.97, z0 = Math.sin(a) * R * 0.97, y0 = -0.008, pts = [];
    for (let k = 0; k <= 22; k++) {
      const t = k / 22, inward = 1 - 0.3 * t;      // they hang a little inside the line of the rim
      pts.push(V(
        x0 * inward + (Math.sin(t * 3.3 + w1) - Math.sin(w1)) * L * 0.04 + Math.sin(t * 8 + w2) * L * 0.008 * t,
        y0 - t * L,
        z0 * inward + (Math.cos(t * 2.7 + w2) - Math.cos(w2)) * L * 0.04 + Math.cos(t * 7 + w1) * L * 0.008 * t));
    }
    const g = tubeAlong(pts, (t) => 0.0034 * (1 - 0.72 * t), 4, false, true);
    paint(g, 0x5a1c0e, 0x8e3a1c, y0 - L, y0);
    // the top of each follows the rim as the bell beats, easing off down its length, not stopping dead
    parts.push(anim(g, (px, py) => [Math.max(0, 1 - (y0 - py) / (L * 0.14)), Math.min(1, Math.max(0, (y0 - py) / L))]));
  }
  const pale = new THREE.Color(0xe4d0b6), blush = new THREE.Color(0xd8ae92), tone = new THREE.Color();
  for (let j = 0; j < 4; j++) {
    const a0 = (j / 4) * Math.PI * 2 + 0.4, L = 0.85 + r() * 0.7, turns = 1.3 + r() * 0.7, ph = r() * 6.28;
    const arm = nettleArm(a0, L, turns, ph), y0 = arm.y0;
    for (const side of arm.sides) {
      const col = [], idx = [], sheer = [], M = side.cols;
      for (let i = 0; i < side.rows; i++) {
        const t = arm.stations[i][0];
        // paler and denser down the middle, flushed where the frill thins out
        for (const e of NETTLE_ARM.across) { tone.copy(pale).lerp(blush, Math.pow(e, 1.4)).multiplyScalar(1 - 0.3 * t); col.push(tone.r, tone.g, tone.b); sheer.push(nettleSheer(e)); }
      }
      for (let i = 0; i < side.rows - 1; i++) for (let m = 0; m < M - 1; m++) { const a = i * M + m, b = a + M; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(side.pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('aSheer', new THREE.Float32BufferAttribute(sheer, 1));
      g.setIndex(idx);
      g.computeVertexNormals();
      parts.push(anim(g, (px, py) => [Math.max(0, 1 - (y0 - py) / 0.12), Math.min(1, Math.max(0, (y0 - py) / L))]));
    }
  }
  parts.push(dome);
  // only the arms are sheer anywhere; merge() keeps what every piece carries
  for (const g of parts) if (!g.attributes.aSheer) g.setAttribute('aSheer', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1));
  return merge(parts);
}

// Periphylla periphylla. A tall cone of clear jelly with the blood-red stomach showing through it, a
// deep groove two thirds of the way down, a ring of sixteen thick pads under that, a skirt cut into
// sixteen flaps, and twelve stiff tentacles in four threes. (The first version was a solid red cone
// with its tentacles held up like tusks, and it looked like a paper crown.) Drawn inside first.
export function helmetJelly() {
  const r = rng(22), parts = [];
  const beat = (y) => Math.min(1, Math.max(0, 1 - y / 0.11));      // how much of the bell's pulse reaches this height
  // the stomach: the one part that is not see-through
  const gut = lathe([[0.028, 0.02], [0.046, 0.04], [0.051, 0.066], [0.046, 0.096], [0.034, 0.124], [0.019, 0.146], [0.007, 0.158], [0.001, 0.162]], 22);
  paint(gut, 0x5e0c0a, 0x2a0505, 0.02, 0.16);
  parts.push(anim(gut, (x, y) => [beat(y) * 0.8, 0, 3]));
  // twelve tentacles, stiff, held out and then trailing; every fourth place has a sense organ instead
  for (let i = 0; i < 16; i++) {
    if (i % 4 === 3) continue;
    const a = ((i + 0.5) / 16) * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a), pts = [];
    const L = 0.22 + r() * 0.1, out = 0.5 + r() * 0.3, bend = (r() - 0.5) * 0.04;
    for (let k = 0; k <= 9; k++) {
      const t = k / 9, rad = 0.071 + L * out * (t - 0.45 * t * t), side = bend * t * t;
      pts.push(V(cx * rad - cz * side, 0.02 - L * (0.3 * t + 0.6 * t * t), cz * rad + cx * side));
    }
    const g = tubeAlong(pts, (t) => 0.0048 * (1 - 0.8 * t) + 0.0006, 5, false);
    paint(g, 0x3a0807, 0x6a130f, 0.02 - L * 0.9, 0.02);
    parts.push(anim(g, (px, py) => [0.8, Math.min(0.55, Math.max(0, (0.02 - py) / L) * 0.6), 0]));
  }
  // the ring of pads the tentacles and flaps hang from
  for (let i = 0; i < 16; i++) {
    const a = ((i + 0.5) / 16) * Math.PI * 2, pad = new THREE.SphereGeometry(0.0108, 7, 5);
    place(pad, Math.cos(a) * 0.0685, 0.038, Math.sin(a) * 0.0685, 0, -a, 0, [0.42, 1.35, 1.12]);
    paint(pad, 0x4a0b09, 0x74160f, 0.022, 0.054);
    parts.push(anim(pad, () => [0.75, 0, 0]));
  }
  // the skirt below the groove, its rim cut into sixteen rounded flaps
  const skirt = lathe([[0.06, 0.058], [0.067, 0.046], [0.075, 0.03], [0.079, 0.014], [0.0785, -0.002], [0.075, -0.016], [0.07, -0.027]], 64);
  const sp = skirt.attributes.position;
  for (let k = 0; k < sp.count; k++) {
    const x = sp.getX(k), y = sp.getY(k), z = sp.getZ(k);
    const low = Math.min(1, Math.max(0, (0.034 - y) / 0.055)), lobe = Math.abs(Math.cos(Math.atan2(z, x) * 8));
    sp.setY(k, y + low * low * 0.036 * (1 - Math.sqrt(lobe)));        // pulled up sharply at each notch, left to hang between
  }
  skirt.computeVertexNormals();
  paint(skirt, 0x3a0908, 0x6a120e, -0.027, 0.058);
  parts.push(anim(skirt, (x, y) => [beat(y), 0, 0]));
  const groove = new THREE.TorusGeometry(0.0602, 0.003, 5, 30);
  groove.rotateX(Math.PI / 2); groove.translate(0, 0.058, 0);
  paint(groove, 0x2a0505);
  parts.push(anim(groove, () => [0.45, 0, 0]));
  // the dome: clear jelly, thickest over the top, so only its outline catches the light
  const dome = lathe([[0.0598, 0.058], [0.0662, 0.067], [0.0668, 0.082], [0.0625, 0.102], [0.0545, 0.124], [0.0435, 0.147], [0.0315, 0.167], [0.0195, 0.184], [0.0095, 0.196], [0.0035, 0.2015], [0.0005, 0.203]], 30);
  paint(dome, 0xc97a74, 0xe6c0b8, 0.058, 0.2);
  parts.push(anim(dome, (x, y) => [beat(y), 0, 4]));
  return merge(parts);
}

// Atolla, the deep-sea crown jelly. From the side it is a crown: a low domed centre, a deep groove
// right round it, and outside the groove a ring of thick pads, with the edge of the bell cut into
// small flaps below them. Twenty-two tentacles lie in the furrows between the pads and are held
// out stiffly, not hung; one of them is several times longer than the rest and trails away. (The
// first version was a smooth red lozenge with tentacles hanging straight down like a bead curtain.)
// Parts are listed inside first, since the jelly shader draws in order.
export function atolla() {
  const r = rng(23), parts = [], NT = 22, TAU = Math.PI * 2;
  const c = new THREE.Color(), k1 = new THREE.Color(), hex = (h) => new THREE.Color(h);
  const tint = (g, fn) => {
    const p = g.attributes.position, arr = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { fn(c, Math.hypot(p.getX(i), p.getZ(i)), Math.atan2(p.getZ(i), p.getX(i))); arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
  };
  // The shader draws a skin only where its normal faces the eye, so each skin must know which way is out.
  const face = (g, up) => {
    g.computeVertexNormals();
    const n = g.attributes.normal;
    let sum = 0;
    for (let i = 0; i < n.count; i++) sum += n.getY(i);
    if ((sum > 0) !== up) for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
    return g;
  };
  const squeeze = (rad) => 0.12 + 0.88 * sstep(0.044, 0.08, rad);      // the centre is stiff; the ring and the flaps do the swimming
  const pad = (th) => 1 - Math.pow(1 - Math.abs(Math.sin((th * NT) / 2)), 3);      // 1 across a pad, 0 in the furrow between two
  // the stomach: a dark lens under the dome
  const gut = lathe([[0.001, 0.01], [0.018, 0.0102], [0.032, 0.0125], [0.0385, 0.017], [0.036, 0.022], [0.027, 0.0265], [0.014, 0.029], [0.001, 0.0297]], 28);
  paint(gut, 0x2c0605, 0x520c09, 0.01, 0.03);
  parts.push(anim(gut, () => [0.12, 0, 3]));
  // the underside: the mouth in the middle, eight pale gonads round it, then the band of muscle that closes the bell
  const MOUTH = hex(0x1c0403), FLOOR = hex(0x6a140e), GONAD = hex(0xc07a5c), MUSCLE = hex(0xa8452a), FOLD = hex(0x6e2416);
  const under = face(lathe([[0.001, 0.0105], [0.012, 0.0105], [0.024, 0.0102], [0.03, 0.01], [0.036, 0.0096], [0.046, 0.0086], [0.056, 0.0072], [0.064, 0.0058], [0.0695, 0.0046]], 176), false);
  tint(under, (c, rad, th) => {
    c.copy(MOUTH).lerp(FLOOR, sstep(0.008, 0.017, rad));
    c.lerp(GONAD, 0.55 * sstep(0.15, 0.75, Math.cos(th * 8)) * sstep(0.02, 0.025, rad) * (1 - sstep(0.034, 0.039, rad)));
    k1.copy(FOLD).lerp(MUSCLE, 0.5 + 0.5 * Math.cos(th * 44));
    c.lerp(k1, sstep(0.041, 0.046, rad) * (1 - 0.6 * sstep(0.062, 0.0695, rad)));
  });
  parts.push(anim(under, (x, y, z) => [squeeze(Math.hypot(x, z)), 0, 6]));
  // the tentacles: out along a furrow, a little upward, then drooping toward the tip
  const R0 = 0.053, Y0 = 0.019, ROOT = hex(0x761911), TIP = hex(0x4c0c08);
  for (let i = 0; i < NT; i++) {
    const a = (i / NT) * TAU, cx = Math.cos(a), cz = Math.sin(a), long = i === 4, pts = [];
    const L = long ? 0.95 : 0.17 + r() * 0.09, rise = long ? 0.08 : -0.05 + r() * 0.6, droop = long ? 0.85 : 0.12 + r() * 0.62;
    const reach = long ? 0.45 : 0.6 + r() * 0.35, bend = (r() - 0.5) * 0.12, N = long ? 24 : 10;
    for (let k = 0; k <= N; k++) {
      const t = k / N, rad = R0 + L * reach * (t - 0.32 * t * t), side = L * (bend * t * t + (long ? 0.035 * Math.sin(t * 5) : 0));
      pts.push(V(cx * rad - cz * side, Y0 + L * (rise * t - droop * t * t), cz * rad + cx * side));
    }
    const g = tubeAlong(pts, (t) => (long ? 0.0036 : 0.0024) * (1 - 0.8 * t) + 0.0004, 5, false, true);
    const n = g.attributes.position.count, col = new Float32Array(n * 3), an = new Float32Array(n * 3);
    for (let v = 0; v < n; v++) {
      const t = Math.floor(v / 5) / N;
      c.copy(ROOT).lerp(TIP, t);
      col.set([c.r, c.g, c.b], v * 3);
      an.set(long ? [0.22 * (1 - t), Math.min(1, t * 1.3), 0] : [0.22 + 0.25 * t, Math.min(0.55, t * 0.6), 0], v * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aAnim', new THREE.BufferAttribute(an, 3));
    parts.push(g);
  }
  // the edge of the bell, cut into forty-four thin flaps
  const flaps = lathe([[0.0815, -0.0062], [0.0782, 0.0012], [0.0735, 0.0068], [0.0685, 0.0102]], 176);
  const fp = flaps.attributes.position;
  for (let i = 0; i < fp.count; i++) {
    const x = fp.getX(i), z = fp.getZ(i), rad = Math.hypot(x, z);
    const notch = sstep(0.07, 0.0815, rad) * (1 - Math.sqrt(Math.abs(Math.cos(Math.atan2(z, x) * NT)))), k = (rad - 0.0075 * notch) / rad;
    fp.setXYZ(i, x * k, fp.getY(i) + 0.004 * notch, z * k);
  }
  flaps.computeVertexNormals();
  const FLAP = hex(0x5e150e), EDGE = hex(0x8e2e1e);
  tint(flaps, (c, rad) => c.copy(FLAP).lerp(EDGE, sstep(0.07, 0.082, rad)));
  parts.push(anim(flaps, (x, y, z) => [squeeze(Math.hypot(x, z)), 0, 0]));
  // the top: dome, groove, and the ring of pads
  const top = lathe([[0.0695, 0.0098], [0.066, 0.0145], [0.061, 0.018], [0.056, 0.0185], [0.052, 0.015], [0.0492, 0.0098], [0.0468, 0.0135], [0.044, 0.0205], [0.039, 0.0262], [0.031, 0.0305], [0.021, 0.0332], [0.011, 0.0346], [0.001, 0.035]], 176);
  const tp = top.attributes.position;
  for (let i = 0; i < tp.count; i++) {
    const x = tp.getX(i), z = tp.getZ(i), rad = Math.hypot(x, z);
    tp.setY(i, tp.getY(i) + 0.0048 * sstep(0.0495, 0.0555, rad) * (1 - 0.75 * sstep(0.064, 0.0705, rad)) * pad(Math.atan2(z, x)));
  }
  face(top, true);
  const DOME = hex(0x8e1a12), SHOULDER = hex(0x6a110c), GROOVE = hex(0x2a0605), PAD = hex(0xa62a1a), FURROW = hex(0x480b08);
  tint(top, (c, rad, th) => {
    c.copy(DOME).lerp(SHOULDER, sstep(0.02, 0.046, rad));
    c.lerp(GROOVE, sstep(0.0445, 0.049, rad));
    k1.copy(FURROW).lerp(PAD, pad(th));
    c.lerp(k1, sstep(0.0492, 0.0545, rad));
  });
  parts.push(anim(top, (x, y, z) => [squeeze(Math.hypot(x, z)), 0, 5]));
  return merge(parts);
}

// Lampocteis cruentiventer, the bloody-belly comb jelly, first described from these waters. A lobed comb
// jelly dyed deep red right through: two thick lobes hang either side of the mouth, a notch splits the
// top, and the blood-red stomach shows as a darker core. It swims with eight rows of tiny paddles (the
// combs), four long rows running down onto the lobes and four short ones between them. Each comb is one
// small bar here, so the lamp light can run along a row comb by comb. (The first version was a ball
// with eight painted stripes.) Parts are listed inside first, since the jelly shader draws in order.
export function combJelly() {
  const H = 0.15, YC = 0.072, RMAX = 0.046, PHI = 0.84 * Math.PI, CB = -Math.cos(PHI), parts = [];
  const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const ROWS = [];
  for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + (i * Math.PI) / 4, long = Math.abs(Math.cos(a)) > Math.abs(Math.sin(a)); ROWS.push({ a, u0: 0.1, u1: long ? 0.93 : 0.6, off: i * 0.37 }); }
  // how much a comb row's ridge (and the canal under it) shows at this place on the skin
  const ridge = (u, th) => {
    let m = 0;
    for (const R of ROWS) { let d = Math.abs(th - R.a) % (Math.PI * 2); if (d > Math.PI) d = Math.PI * 2 - d; m = Math.max(m, Math.exp(-(d * d) / 0.012) * sstep(R.u0 - 0.06, R.u0 + 0.05, u) * (1 - sstep(R.u1 - 0.02, R.u1 + 0.08, u))); }
    return m;
  };
  // the outer skin: u runs from the top (0) to the lip of the lobes (1), then on round the lip (to 1.2)
  const skin = (u, th, out) => {
    const lip = Math.max(0, u - 1) / 0.2, uu = Math.min(1, u), ph = PHI * uu, lb = 1 - Math.sin(th) ** 4;      // lb: 1 on the two lobes, 0 midway
    let R = RMAX * Math.pow(Math.sin(ph), 0.62) * (1 + 0.035 * ridge(uu, th)) * (1 - 0.2 * lip);
    const c = Math.cos(ph);
    let y = YC + (c >= 0 ? (H - YC) * c : (YC * c) / CB);
    y += (1 - lb) * 0.034 * sstep(0.35, 1, uu) - 0.0035 * Math.sin(Math.PI * lip);      // the arch over the mouth, between the lobes
    const x = Math.cos(th) * R * 1.2 * (1 + 0.1 * lb * sstep(0.4, 0.9, uu)), z = Math.sin(th) * R * 0.8;
    y -= 0.016 * Math.exp(-(x * x) / 0.00026) * (1 - sstep(0, 0.4, uu));               // the notch across the top
    return out.set(x, y, z);
  };
  // the inside of the lobes: from the lip (w 0) up to the roof of the hollow over the mouth (w 1)
  const lining = (w, th, out) => {
    skin(1.2 - 0.0001, th, out);
    const yLip = out.y, k = Math.cos(w * Math.PI * 0.5);
    skin(1 - 0.5 * w, th, out);
    return out.set(out.x * 0.8 * k, yLip + (YC + 0.012 - yLip) * Math.sin(w * Math.PI * 0.5), out.z * 0.8 * k);
  };
  const flap = (y) => 0.04 + 0.3 * (1 - sstep(0.0, 0.085, y));                         // the lobes open and close; the top hardly moves
  const sheet = (fn, u0, u1, NU, NV, colour, flip, kind = 5) => {
    const pos = [], col = [], idx = [], v = V(), c = new THREE.Color();
    for (let i = 0; i <= NU; i++) for (let j = 0; j < NV; j++) {
      const u = u0 + ((u1 - u0) * i) / NU, th = (j / NV) * Math.PI * 2;
      fn(u, th, v); pos.push(v.x, v.y, v.z);
      colour(u, th, c); col.push(c.r, c.g, c.b);
    }
    for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
      const a = i * NV + j, b = i * NV + ((j + 1) % NV), d = a + NV, e = b + NV;
      if (flip) idx.push(a, d, b, b, d, e); else idx.push(a, b, d, b, e, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return anim(g, (x, y) => [flap(y), 0, kind]);
  };
  const cDeep = new THREE.Color(0x6e0a12), cSkin = new THREE.Color(0xb8141e), cCanal = new THREE.Color(0x5a0610), cLip = new THREE.Color(0xd2403c);
  parts.push(sheet(lining, 0, 1, 9, 36, (w, th, c) => c.copy(cDeep).lerp(cCanal, w), false));      // faces inward: seen across the hollow
  // the stomach: a flat blood-red bag standing on the mouth, and the canal from it up to the top
  const gut = new THREE.SphereGeometry(1, 14, 12);
  { const gp = gut.attributes.position; for (let i = 0; i < gp.count; i++) { const k = 1 - 0.38 * gp.getY(i); gp.setX(i, gp.getX(i) * k); gp.setZ(i, gp.getZ(i) * k); } gut.computeVertexNormals(); }      // wide at the mouth
  place(gut, 0, 0.083, 0, 0, 0, 0, [0.019, 0.033, 0.01]);
  paint(gut, 0x3c0206, 0x6a060c, 0.05, 0.116);
  parts.push(anim(gut, () => [0.04, 0, 3]));
  const canal = tubeAlong([V(0, 0.108, 0), V(0, 0.122, 0), V(0, 0.131, 0)], (t) => 0.0034 - 0.002 * t, 6, false);
  paint(canal, 0x4a0408);
  parts.push(anim(canal, () => [0.04, 0, 3]));
  parts.push(sheet(skin, 0, 1.2, 30, 40, (u, th, c) => c.copy(cSkin).lerp(cCanal, 0.75 * ridge(Math.min(1, u), th)).lerp(cLip, 0.5 * sstep(0.85, 1.1, u)), false, 5.4));
  // the combs: bars a few millimetres wide across each row, leaning back like roof tiles
  const pos = [], nrm = [], an = [], p0 = V(), p1 = V(), p2 = V(), t = V(), n = V(), c = V(), l = V();
  for (const R of ROWS) {
    const N = Math.round((R.u1 - R.u0) * 62);
    for (let k = 0; k < N; k++) {
      const s = (k + 0.5) / N, u = R.u0 + (R.u1 - R.u0) * s;
      skin(u, R.a, p0); skin(u + 0.004, R.a, p1); skin(u, R.a + 0.01, p2);
      t.subVectors(p1, p0).normalize(); c.subVectors(p2, p0).normalize();
      n.crossVectors(c, t).normalize(); if (n.x * p0.x + n.z * p0.z < 0) n.negate();
      c.crossVectors(t, n).normalize();
      const hw = 0.0027 * Math.sin(Math.PI * Math.min(1, 0.12 + s)) ** 0.5 + 0.0005, len = 0.0016;
      l.copy(t).multiplyScalar(0.8).addScaledVector(n, 0.6).multiplyScalar(len);
      p0.addScaledVector(n, 0.0004);
      const q = [[-hw, 0], [hw, 0], [hw, 1], [-hw, 0], [hw, 1], [-hw, 1]];
      for (const [w, e] of q) { pos.push(p0.x + c.x * w + l.x * e, p0.y + c.y * w + l.y * e, p0.z + c.z * w + l.z * e); nrm.push(n.x, n.y, n.z); an.push(flap(p0.y), s * (R.u1 - R.u0) * 1.25 + R.off, 1); }
    }
  }
  const combs = new THREE.BufferGeometry();
  combs.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  combs.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  combs.setAttribute('aAnim', new THREE.Float32BufferAttribute(an, 3));
  paint(combs, 0xf2e6e0);
  parts.push(combs);
  return merge(parts);
}

// A part that hangs from a stem carries, per vertex, how far up its root is, so the water sways it with
// the point it grows from and it trails a little behind. Every part of such an animal carries the value.
function hang(geo, rootY = null, lag = 0.12) {
  const p = geo.attributes.position, arr = new Float32Array(p.count);
  if (rootY !== null) for (let i = 0; i < p.count; i++) arr[i] = (rootY - p.getY(i)) * (1 - lag);
  geo.setAttribute('aHang', new THREE.BufferAttribute(arr, 1));
  return geo;
}
// The point a fraction u of the way along a list of points.
function along(pts, u, out) {
  const f = Math.min(pts.length - 1.001, Math.max(0, u * (pts.length - 1))), i = Math.floor(f);
  return out.copy(pts[i]).lerp(pts[i + 1], f - i);
}

// Nanomia bijuga, the common siphonophore: a colony as long as a forearm and as clear as glass. At the top
// a gas float the size of a grain of rice, capped with red-brown pigment. Under it the swimming bells, in
// two rows that lock together like a zip, the newest and smallest just under the float. Then the stem,
// with one feeding unit every centimetre: clear leaf-shaped shields, an orange-red stomach, two feelers,
// and a tentacle whose side branches each end in a red coil of stinging cells.
export function nanomia(len = 0.27) {
  const r = rng(411), parts = [];
  const GOLD = 2.39996, p = new THREE.Vector3(), q = new THREE.Vector3();
  // where each swimming bell sits: [side, height, how grown it is], newest first
  const bells = [];
  let y = -0.003;
  for (let i = 0; i < 14; i++) { const grow = Math.min(1, 0.42 + i * 0.2); y -= 0.0048 * grow; bells.push([i % 2 ? 1 : -1, y, grow]); }
  const head = -y + 0.0045;
  // the stem: straight between the bells, then slack
  const stem = [], tail = [], NS = 46;
  for (let k = 0; k <= 6; k++) stem.push(V(0, 0.003 - (head + 0.003) * k / 6, 0));
  for (let k = 0; k <= NS; k++) {
    const t = k / NS;
    tail.push(V(0.026 * Math.sin(t * 3.4 + 0.4) * Math.pow(t, 0.9), -head - t * (len - head), 0.018 * Math.sin(t * 2.3 + 1.9) * t));
    if (k) stem.push(tail[k]);
  }
  const sg = tubeAlong(stem, 0.0005, 4, false, true);
  paint(sg, new THREE.Color(0xf0dcd2).multiplyScalar(0.3));
  parts.push(hang(anim(sg, (x, yy) => [0, Math.min(1, Math.max(0, (-yy - head) / (len - head))), 0])));
  // the float, and the pigment on its tip
  const float = new THREE.SphereGeometry(1, 8, 6);
  place(float, 0, 0.0048, 0, 0, 0, 0, [0.0021, 0.0033, 0.0021]);
  paint(float, new THREE.Color(0xdfeaf0).multiplyScalar(0.6));
  parts.push(hang(anim(float, () => [0, 0, 0])));
  const cap = new THREE.SphereGeometry(1, 7, 4, 0, Math.PI * 2, 0, Math.PI * 0.42);
  place(cap, 0, 0.0052, 0, 0, 0, 0, [0.002, 0.0032, 0.002]);
  paint(cap, 0x9c3d22);
  parts.push(hang(anim(cap, () => [0, 0, 3])));
  // the swimming bells: the sac of muscle that pumps, then the clear bell round it
  for (const [side, by, grow] of bells) {
    const turn = (side > 0 ? 0 : Math.PI) + (r() - 0.5) * 0.24, tilt = -0.5 + (r() - 0.5) * 0.16, cx = side * 0.0056 * grow;
    const sac = new THREE.SphereGeometry(1, 10, 7);
    place(sac, cx + side * 0.0012 * grow, by - 0.0008 * grow, 0, 0, turn, tilt, [0.0042 * grow, 0.0033 * grow, 0.0052 * grow]);
    paint(sac, new THREE.Color(0x9fd0ea).multiplyScalar(0.7));
    parts.push(hang(anim(sac, () => [1, 0, 4])));
    const shell = new THREE.SphereGeometry(1, 14, 9), sp = shell.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      let x = sp.getX(i), yy = sp.getY(i), z = sp.getZ(i);
      if (x > 0.5) x = 0.5 + (x - 0.5) * 0.3;                             // cut off nearly flat where the water leaves
      else if (x < 0) { z *= 1 + 0.3 * -x; yy *= 1 - 0.2 * -x; }         // two wings that clasp the stem
      sp.setXYZ(i, x, yy, z);
    }
    smooth(shell);
    place(shell, cx, by, 0, 0, turn, tilt, [0.0078 * grow, 0.0054 * grow, 0.0088 * grow]);
    paint(shell, new THREE.Color(0xcfe6f2).multiplyScalar(0.8));
    parts.push(hang(anim(shell, () => [0.8, 0, 4])));
  }
  // the feeding units down the stem
  const UNITS = 24;
  for (let g = 0; g < UNITS; g++) {
    const t = (g + 0.35 + 0.3 * r()) / UNITS;
    along(tail, t, p);
    const grow = Math.min(1, 0.45 + t * 4);          // the youngest units, just behind the bells, are still small
    const a = g * GOLD + (r() - 0.5) * 0.8, ox = Math.cos(a), oz = Math.sin(a);
    const NB = 2 + (g % 2);
    for (let b = 0; b < NB; b++) {
      const ab = a + 1.1 + b * (6.283 / NB) + (r() - 0.5) * 0.6;
      const bract = new THREE.SphereGeometry(1, 6, 4);
      place(bract, p.x + Math.cos(ab) * 0.0042 * grow, p.y - 0.0016 * grow - b * 0.0012, p.z + Math.sin(ab) * 0.0042 * grow, 0, -ab, -0.75 + (r() - 0.5) * 0.4, [0.0064 * grow, 0.0024 * grow, 0.0042 * grow]);
      paint(bract, new THREE.Color(0xcfe8f6).multiplyScalar(0.72));
      parts.push(hang(anim(bract, () => [0, t, 4]), p.y));
    }
    const body = new THREE.SphereGeometry(1, 6, 4);
    place(body, p.x + ox * 0.0026 * grow, p.y - 0.0042 * grow, p.z + oz * 0.0026 * grow, 0, -a, 0.55, [0.0015 * grow, 0.0044 * grow, 0.0015 * grow]);
    paint(body, 0xeab894, 0xcf5630, p.y - 0.008 * grow, p.y - 0.001);
    parts.push(hang(anim(body, () => [0, t, 3]), p.y));
    for (let k = 0; k < 2; k++) {
      const ap = a + 2.0 + k * 2.3 + (r() - 0.5), px = Math.cos(ap), pz = Math.sin(ap), L = (0.005 + 0.003 * r()) * grow;
      const palp = tubeAlong([V(p.x, p.y, p.z), V(p.x + px * L * 0.55, p.y - L * 0.35, p.z + pz * L * 0.55), V(p.x + px * L * 0.8, p.y - L * 0.95, p.z + pz * L * 0.8)], (u) => 0.0007 * grow * (1 - 0.5 * u), 3, false);
      paint(palp, new THREE.Color(0xf0c4b4).multiplyScalar(0.45));
      parts.push(hang(anim(palp, () => [0, t, 0]), p.y));
    }
    // The tentacle reaches out, then gives up and hangs. About one in three is drawn in short.
    const fishing = r() > 0.3, reach = 0.35 + 0.5 * r(), bend = 1.4 + r();
    const L = (fishing ? 0.035 + 0.045 * r() : 0.008 + 0.006 * r()) * grow, droop = 0.7 + 0.5 * r(), pts = [];
    for (let k = 0; k <= 6; k++) {
      const u = k / 6, out = 0.003 * grow + L * reach * (1 - Math.pow(1 - u, 2.2)), fall = L * droop * Math.pow(u, bend), curl = Math.sin(u * 6 + g * 1.7) * 0.08 * u * L;
      pts.push(V(p.x + ox * out - oz * curl, p.y - 0.007 * grow - fall, p.z + oz * out + ox * curl));
    }
    const tent = tubeAlong(pts, (u) => 0.00036 - 0.00014 * u, 3, false, true);
    paint(tent, new THREE.Color(0xe4eef4).multiplyScalar(0.42));
    parts.push(hang(anim(tent, () => [0, t, 0]), p.y));
    for (let b = 0, NT = fishing ? 5 : 2; b < NT; b++) {
      along(pts, fishing ? 0.2 + 0.16 * b + 0.06 * r() : 0.5 + 0.4 * b, q);
      const dl = (fishing ? 0.004 + 0.004 * r() : 0.0015) * grow, da = r() * 6.283;
      const tip = V(q.x + Math.cos(da) * dl * 0.4, q.y - dl, q.z + Math.sin(da) * dl * 0.4);
      const thread = tubeAlong([q.clone(), tip], 0.0002, 3, false);
      paint(thread, new THREE.Color(0xe4eef4).multiplyScalar(0.4));
      parts.push(hang(anim(thread, () => [0, t, 0]), p.y));
      const bead = new THREE.SphereGeometry(0.00095 * (0.8 + 0.4 * r()), 5, 3);
      place(bead, tip.x, tip.y - 0.001, tip.z, (r() - 0.5) * 0.9, r() * 3, (r() - 0.5) * 0.9, [1, 1.8, 1]);
      paint(bead, 0xe2582e);
      parts.push(hang(anim(bead, () => [0, t, 3]), p.y));
    }
  }
  return merge(parts);
}

// Praya dubia, the giant siphonophore: two soft swimming bells pressed side by side (and no float:
// that is its smaller cousin), then a slack stem many metres long. Every few centimetres along the
// stem hangs one unit of the colony: a clear helmet, a pale feeding body, and one fine tentacle that
// reaches out and droops, beaded with stinging batteries. The youngest units are just behind the bells.
export function praya(len = 9) {
  const r = rng(907), parts = [];
  // The water sways the stem by height. A part that hangs from the stem carries, per vertex, how far up
  // its root is, so it sways with the point it grows from and trails a little behind it.
  for (const [sx, R, H, y, tilt] of [[-1, 0.046, 0.15, -0.075, 0.2], [1, 0.04, 0.125, -0.094, -0.24]]) {
    // a swimming bell: fuller toward the back, where it is cut off nearly square and the water leaves
    const outer = new THREE.SphereGeometry(1, 14, 10), p = outer.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const yy = p.getY(i);
      if (yy < 0) { const w = 1 + 0.26 * Math.sin(-yy * Math.PI); p.setXYZ(i, p.getX(i) * w, yy * 0.8, p.getZ(i) * w); }
    }
    outer.computeVertexNormals();
    place(outer, sx * R * 0.84, y, 0, 0, 0, tilt, [R, H / 2, R * 0.88]);
    paint(outer, 0xc8e4f4);
    parts.push(hang(anim(outer, () => [0.7, 0, 4])));
    // the muscular sac inside it that does the swimming
    const sac = new THREE.SphereGeometry(1, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.78);
    place(sac, sx * R * 0.84 + Math.sin(tilt) * H * 0.1, y - H * 0.1, 0, 0, 0, tilt, [R * 0.6, H * 0.3, R * 0.55]);
    paint(sac, 0x9fcbe6);
    parts.push(hang(anim(sac, () => [1, 0, 0])));
  }
  // the stem hangs in long lazy curves that open out toward the tail
  const head = 0.1, N = 150, stem = [];
  for (let k = 0; k <= N; k++) {
    const t = k / N;
    const near = Math.min(1, t * 9);      // towed straight just behind the bells
    stem.push(V(0.62 * Math.sin(t * 2.7 + 0.3) * Math.pow(t, 0.8) + 0.07 * Math.sin(t * 11) * t + 0.035 * Math.sin(t * 27 + 1) * near, -head - t * (len - head),
      0.5 * Math.sin(t * 2.0 + 1.4) * Math.pow(t, 0.9) * near + 0.06 * Math.cos(t * 8.5) * t + 0.03 * Math.cos(t * 21) * near));
  }
  const sg = tubeAlong(stem, (t) => 0.0044 - 0.0016 * t, 5, false, true);
  paint(sg, 0xdfeef6);
  parts.push(hang(anim(sg, (x, y) => [0, Math.min(1, Math.max(0, (-y - head) / (len - head))), 0])));
  const UNITS = 190, GOLD = 2.39996, p = new THREE.Vector3(), q = new THREE.Vector3();
  for (let g = 0; g < UNITS; g++) {
    const t = 0.012 + 0.98 * (g + 0.6 * r()) / UNITS;
    along(stem, t, p);
    const grow = Math.min(1, 0.32 + t * 6);
    const a = g * GOLD + (r() - 0.5) * 0.9, ox = Math.cos(a), oz = Math.sin(a);
    const bract = new THREE.SphereGeometry(1, 6, 4);
    place(bract, p.x - ox * 0.014 * grow, p.y + 0.004, p.z - oz * 0.014 * grow, (r() - 0.5) * 0.8, -a, (r() - 0.5) * 0.8, [0.03 * grow, 0.021 * grow, 0.024 * grow]);
    paint(bract, 0xcfe8f6);
    parts.push(hang(anim(bract, () => [0, t, 4]), p.y));
    const body = new THREE.SphereGeometry(1, 5, 4);
    place(body, p.x + ox * 0.013 * grow, p.y - 0.018 * grow, p.z + oz * 0.013 * grow, 0, -a, 0.5, [0.009 * grow, 0.024 * grow, 0.009 * grow]);
    paint(body, 0xf0d27a);
    parts.push(hang(anim(body, () => [0, t, 3]), p.y));
    // The tentacle reaches out, then gives up and hangs. About one in three is drawn in short.
    const fishing = r() > 0.36, reach = 0.2 + 0.65 * r(), bend = 1.3 + 1.2 * r();
    const L = (fishing ? 0.28 + 0.45 * r() : 0.05 + 0.05 * r()) * grow, droop = 0.75 + 0.5 * r(), pts = [];
    for (let k = 0; k <= 7; k++) {
      const u = k / 7, out = L * reach * (1 - Math.pow(1 - u, 2.2)), fall = L * droop * Math.pow(u, bend), curl = Math.sin(u * 6 + g * 1.7) * 0.09 * u * L;
      pts.push(V(p.x + ox * out - oz * curl, p.y - 0.02 * grow - fall, p.z + oz * out + ox * curl));
    }
    const tent = tubeAlong(pts, (u) => 0.0024 - 0.0012 * u, 3, false, true);
    paint(tent, 0xd7ebf5);
    parts.push(hang(anim(tent, () => [0, t, 0]), p.y));
    for (let b = 0; b < (fishing ? 4 : 1); b++) {
      along(pts, fishing ? 0.32 + 0.2 * b + 0.08 * r() : 0.9, q);
      const bead = new THREE.OctahedronGeometry(0.0046 * (0.8 + 0.5 * r()));
      place(bead, q.x, q.y - 0.005, q.z, r() * 3, r() * 3, 0, [1, 1.7, 1]);
      paint(bead, 0xf0e2b4);
      parts.push(hang(anim(bead, () => [0, t, 0]), p.y));
    }
  }
  return merge(parts);
}

// Vampyroteuthis: a soft, dark red-brown animal the size of a football. A blunt mantle that runs into the
// head with no neck, two paddle fins near its tip that stand out like ears and beat like wings, the biggest
// eyes for its size of any animal, and eight arms joined two thirds of the way to their tips by a web of
// skin, black inside, that it wears like a cloak. Down the inside of each arm runs a double row of soft
// spines, the cirri. Each arm ends in a light organ. From a pocket beside the head it lets out one long
// feeler, thin as string and longer than the rest of it, and trails it. It swims fins first, so the mantle
// is up (+y) and the arms trail below; the eyes and the fins are on the two sides (x).
// The jelly shader has no depth test, so the pieces go in the order they must be drawn: what hangs below
// the cloak, the arm-tip lights, the lining of the cloak and the spines on it, its outside, the body, then
// what sits on the skin.
export const VAMPIRE = {
  mantleTop: 0.155, mantleR: 0.053,      // the tip of the mantle, and how wide the mantle is at its widest
  armR: 0.1133, armY: -0.145,            // where an arm tip hangs: how far out, how far down (the hem the shader sees up through)
  web: 0.66,                             // how far down the arms the web between them reaches
  fin: { long: 0.064, wide: 0.038, y: 0.117, out: 0.067, tilt: 0.45 },      // a fin, its middle, and how far it is cocked up
  eye: 0.0175,                           // radius of an eye
  feeler: 0.5,                           // how far below the head the feeler ends
};
export function vampireSquid() {
  const SKIN = 6, LINING = 7, parts = [], Vm = VAMPIRE;
  const drift = (y) => Math.min(0.6, Math.max(0, -y) * 3);                               // the cloak trails behind; the body does not
  const squeeze = (y) => 0.05 + 0.85 * Math.min(1, Math.max(0, (-y - 0.006) / 0.139));   // and it is the cloak that opens and closes
  const moves = (kind) => (x, y) => [squeeze(y), drift(y), kind];
  // A part on the skin is hidden when its side of the animal faces away. The shader draws only faces whose
  // normal looks at the eye, so lean every normal of the part toward the side it sits on.
  const lean = (geo, dx, dz, k) => {
    const n = geo.attributes.normal;
    for (let i = 0; i < n.count; i++) { const x = n.getX(i) + dx * k, y = n.getY(i), z = n.getZ(i) + dz * k, l = Math.hypot(x, y, z) || 1; n.setXYZ(i, x / l, y / l, z / l); }
    return geo;
  };
  // the cloak: one sheet round all eight arms. Each arm is a ridge in it, and the web between two arms
  // stops well short of their tips, so the hem is cut into eight points.
  const bell = (s) => 0.043 + 0.066 * (1 - Math.pow(1 - s, 1.7));      // flares at the head, hangs straight at the hem
  const RIDGE = (Vm.armR - bell(1)) / 0.45;      // how far an arm stands out of the web at the head; less than half of that at its tip
  const sheet = (armHex, webHex) => {
    const NT = 96, NU = 14, pos = [], col = [], idx = [];
    const cArm = new THREE.Color(armHex), cWeb = new THREE.Color(webHex), c = new THREE.Color();
    for (let j = 0; j <= NU; j++) for (let i = 0; i < NT; i++) {
      const th = (i / NT) * Math.PI * 2, u = j / NU;
      const wave = 0.5 + 0.5 * Math.cos(8 * th), arm = Math.pow(wave, 3);
      const s = u * (Vm.web + (1 - Vm.web) * Math.pow(wave, 4));      // how far down the arm this row sits
      let R = bell(s);
      R *= 1 - 0.07 * (1 - wave) * s;                                 // the web is pulled flat between two arms
      R += arm * RIDGE * (1 - 0.55 * s);                              // the arm stands out of it
      pos.push(Math.cos(th) * R, -0.006 - 0.139 * s, Math.sin(th) * R);
      c.copy(cWeb).lerp(cArm, arm).multiplyScalar(0.78 + 0.22 * (1 - s));
      col.push(c.r, c.g, c.b);
    }
    for (let j = 0; j < NU; j++) for (let i = 0; i < NT; i++) {
      const a = j * NT + i, b = j * NT + (i + 1) % NT, d = a + NT, e = b + NT;
      idx.push(a, b, d, b, e, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  // the feeler: out of its pocket between two arms, over the shoulder of the cloak, then hanging and trailing
  const FA = 1.18, fx = Math.cos(FA), fz = Math.sin(FA);
  const hangs = (y) => (y > Vm.armY ? y : Vm.armY + (y - Vm.armY) * (Vm.feeler + Vm.armY) / (0.5 + Vm.armY));      // drawn for a feeler half a metre long; below the hem it is stretched to the length asked for
  const feelerPts = new THREE.CatmullRomCurve3([[0.046, -0.002], [0.068, -0.013], [0.098, -0.038], [0.128, -0.078], [0.149, -0.13], [0.158, -0.19], [0.156, -0.26], [0.146, -0.34], [0.134, -0.42], [0.127, -0.5]]
    .map(([R, y], i) => { const off = 0.035 * Math.pow(i / 9, 2); return V(fx * R - fz * off, hangs(y), fz * R + fx * off); })).getPoints(32);      // one slack curve, drifting off to one side
  const below = feelerPts.findIndex((q) => q.y < Vm.armY - 0.02);      // the first of it that hangs clear of the hem
  const FEELER = 0x7d675c;      // pale against the skin, and still a dull thing: lit white it was the brightest part of the animal
  const feelerMoves = (x, y) => [0, Math.min(1.7, Math.max(0, -y) * 3.6), SKIN];      // it is slack: the water takes the end of it
  // A thread this fine is less than a pixel wide from a few metres off. Each point of it carries the way out
  // from the thread's middle line and how far out it is (aThread), and the shader uses them to keep it a
  // pixel wide and as much fainter, so it thins away with distance and never breaks up into dots.
  const thread = (pts, radius) => {
    const g = paint(tubeAlong(pts, radius, 4, false, true), FEELER), q = g.attributes.position, out = new Float32Array(q.count * 4);
    for (let i = 0; i < q.count; i++) {
      const ring = Math.floor(i / 4), c = pts[ring], r = radius(ring / (pts.length - 1));
      out[i * 4] = (q.getX(i) - c.x) / r; out[i * 4 + 1] = (q.getY(i) - c.y) / r; out[i * 4 + 2] = (q.getZ(i) - c.z) / r; out[i * 4 + 3] = r;
    }
    g.setAttribute('aThread', new THREE.BufferAttribute(out, 4));
    return g;
  };
  parts.push(anim(thread(feelerPts.slice(below - 1), (u) => 0.00085 - 0.0003 * u), feelerMoves));      // below the hem there is nothing for it to be behind or in front of
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const tip = new THREE.SphereGeometry(0.0032, 6, 5);
    place(tip, Math.cos(a) * Vm.armR, Vm.armY - 0.001, Math.sin(a) * Vm.armR);
    paint(tip, 0x4a90ff);
    parts.push(anim(tip, moves(2)));
  }
  parts.push(anim(sheet(0x2c0909, 0x0d0303), moves(LINING)));
  const roof = new THREE.CircleGeometry(0.044, 24).rotateX(-Math.PI / 2).translate(0, -0.0062, 0);      // faces up: the lining is seen from behind
  paint(roof, 0x160505);
  parts.push(anim(roof, moves(LINING)));
  // cirri: a pair of soft pale spines every centimetre or two down the inside of each arm. They are part of
  // the lining, so they carry its normal and show only when the eye looks up into the cloak.
  {
    const q = new THREE.Quaternion(), up = V(0, 1, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      for (let k = 0; k < 7; k++) {
        const s = 0.2 + 0.115 * k, R = bell(s) + RIDGE * (1 - 0.55 * s) - 0.0025, y = -0.006 - 0.139 * s, len = 0.0085 * (1 - 0.35 * s);
        for (const side of [-1, 1]) {
          const spine = new THREE.ConeGeometry(0.0012, len, 4);
          const d = V(-ca * 0.8 - sa * side * 0.25, -0.55, -sa * 0.8 + ca * side * 0.25).normalize();      // in toward the mouth, down, and splayed
          spine.applyQuaternion(q.setFromUnitVectors(up, d));
          spine.translate(ca * R - sa * side * 0.0042 + d.x * len / 2, y + d.y * len / 2, sa * R + ca * side * 0.0042 + d.z * len / 2);
          const n = spine.attributes.normal;
          for (let v = 0; v < n.count; v++) n.setXYZ(v, ca, 0, sa);
          paint(spine, 0x9c6a5c);
          parts.push(anim(spine, moves(LINING)));
        }
      }
    }
  }
  parts.push(anim(sheet(0x5e2a20, 0x33130f), moves(SKIN)));
  // mantle and head in one skin, and no neck between them: the arm crown, the head at its widest where
  // the eyes are, the plump mantle, and a blunt tip
  const outline = new THREE.SplineCurve([[0.043, -0.006], [0.0478, 0.006], [0.0498, 0.02], [0.0508, 0.04], [0.0525, 0.062], [Vm.mantleR, 0.082], [0.0505, 0.104], [0.044, 0.123], [0.033, 0.139], [0.018, 0.15], [0.0005, Vm.mantleTop]]
    .map(([r, y]) => new THREE.Vector2(r, y))).getPoints(40);
  const body = lathe(outline.map((p) => [p.x, p.y]), 32);
  {
    // brick red-brown, a little paler toward the tail end, and blotchy all over
    const p = body.attributes.position, cols = new Float32Array(p.count * 3);
    const low = new THREE.Color(0x4a1f18), high = new THREE.Color(0x5f2d23), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      c.copy(low).lerp(high, Math.min(1, Math.max(0, y / Vm.mantleTop))).multiplyScalar(0.86 + 0.28 * noise3(x * 55, y * 55, z * 55));
      cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    }
    body.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  }
  parts.push(anim(body, moves(SKIN)));
  for (const sx of [-1, 1]) {
    // fin: an oval paddle standing out of the side of the mantle near its tip and cocked up, narrow where it
    // joins and thin as a leaf. It beats fore and aft about the line it grows from: aFlap is how far out
    // along the fin a point is from there, with the sign of its side, and the shader swings it by that.
    const F = Vm.fin, fin = new THREE.SphereGeometry(1, 18, 10);
    { const p = fin.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * (0.55 + 0.45 * (p.getX(i) * 0.5 + 0.5))); }
    fin.scale(sx * F.long / 2, F.wide / 2, 0.003);
    if (sx < 0) fin.index.array.reverse();                              // mirrored: put the faces the right way out again
    fin.computeVertexNormals();
    place(fin, sx * F.out, F.y, 0, 0, 0, sx * F.tilt);
    {
      // darker along the middle, where it is thickest, and paler and thinner toward the edge
      const p = fin.attributes.position, cols = new Float32Array(p.count * 3), flap = new Float32Array(p.count);
      const mid = new THREE.Color(0x4e2219), edge = new THREE.Color(0x6a3327), c = new THREE.Color();
      const cx = Math.cos(F.tilt), cy = Math.sin(F.tilt);
      for (let i = 0; i < p.count; i++) {
        const dx = (p.getX(i) - sx * F.out) * sx, dy = p.getY(i) - F.y;
        const out = dx * cx + dy * cy + F.long / 2, across = Math.abs(-dx * cy + dy * cx) / (F.wide / 2);      // along the fin from its root, and off its middle line
        c.copy(mid).lerp(edge, Math.min(1, across * across + 0.5 * Math.max(0, out / F.long - 0.6)));
        cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
        flap[i] = sx * Math.max(0, out - 0.011);      // the first centimetre is inside the mantle, and stays put
      }
      fin.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      fin.setAttribute('aFlap', new THREE.BufferAttribute(flap, 1));
    }
    parts.push(anim(lean(fin, sx, 0, 0.8), () => [0.05, 0, SKIN]));
    // eye: a dome on the side of the head, as wide as a third of the head. A milky blue globe that darkens
    // toward the middle, where the lens is, with no hard edge anywhere in it, and a rim of skin round it.
    // (With a black pupil in a pale ring it was a doll's eye.)
    const eye = new THREE.SphereGeometry(Vm.eye, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2);
    const p = eye.attributes.position, cols = new Float32Array(p.count * 3);
    const lid = new THREE.Color(0x2f120e), rim = new THREE.Color(0x587f9c), deep = new THREE.Color(0x2b4a63), lens = new THREE.Color(0x0b161f), c = new THREE.Color();
    const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (let i = 0; i < p.count; i++) {
      const up = p.getY(i) / Vm.eye;                                  // 1 at the middle of the eye, 0 at its edge
      c.copy(rim).lerp(deep, step(0.3, 0.75, up)).lerp(lens, step(0.7, 0.97, up)).lerp(lid, 1 - step(0.14, 0.3, up));
      cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    }
    eye.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    eye.scale(1, 0.62, 1);                                            // a shallow dome: it bulges, it does not stand out on a stalk
    place(eye, sx * 0.0455, 0.013, 0, 0, 0, -sx * Math.PI / 2);
    parts.push(anim(lean(eye, sx, 0, 0.5), moves(SKIN)));
  }
  {
    // the feeler again, from its pocket to the hem: it lies on the outside of the cloak, so it is seen
    // from its own side of the animal and not through it
    parts.push(anim(lean(thread(feelerPts.slice(0, below), (u) => 0.0013 - 0.00045 * u), fx, fz, 1.6), feelerMoves));
  }
  for (const g of parts) {      // merge() keeps only what every part has
    if (!g.attributes.aFlap) g.setAttribute('aFlap', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1));
    if (!g.attributes.aThread) g.setAttribute('aThread', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 4), 4));
  }
  return merge(parts);
}

export function larvaceanHouse() {
  const parts = [];
  // the outer house: a sagging veil of mucus, thin as breath in places and clotted in others
  const outer = new THREE.IcosahedronGeometry(0.5, 8);
  roughen(outer, 0.3, 1.1, noise3);
  roughen(outer, 0.07, 3.7, noise3);      // slack folds in it: a house is a bag, not a bubble
  outer.scale(1.12, 0.86, 0.98);          // and it sags under its own load
  const op = outer.attributes.position, on = outer.attributes.normal, oc = new Float32Array(op.count * 3);
  const n01 = (x, y, z) => Math.min(1, Math.max(0, 0.5 + 0.72 * noise3(x, y, z)));
  for (let i = 0; i < op.count; i++) {
    const x = op.getX(i), y = op.getY(i), z = op.getZ(i), l = Math.hypot(x, y, z) || 1;
    on.setXYZ(i, x / l, y / l, z / l);          // an icosphere's own normals are one per face, which shows as facets
    const wide = n01(x * 3.1 + 4, y * 3.1, z * 3.1), clot = n01(x * 11, y * 11 + 2, z * 11);
    const k = 0.05 + 0.5 * wide * wide + 0.45 * clot * clot * clot;      // how much mucus there is here: the material draws the rest
    oc[i * 3] = 0.21 * k; oc[i * 3 + 1] = 0.32 * k; oc[i * 3 + 2] = 0.39 * k;
  }
  outer.setAttribute('color', new THREE.BufferAttribute(oc, 3));
  parts.push(hang(anim(outer, () => [0.03, 0.05, 8])));

  // the inner house is the filter, about two hands wide: a plump lobe each side of the tail, like a pair of
  // lungs, pleated into fine ribs that sweep out from the middle. The pleats are what catch the light
  const NR = 17, NV = NR * 4, NU = 9, REACH = 0.09, MID = -0.022;
  for (const sx of [-1, 1]) for (const face of [-1, 1]) {
    const pos = [], col = [], idx = [];
    for (let j = 0; j <= NV; j++) {
      const v = j / NV, ends = Math.pow(Math.sin(Math.PI * v), 0.5);
      const reach = REACH * (0.6 + 0.4 * Math.sin(Math.PI * Math.pow(v, 0.9)));      // longest through the middle of the lobe
      const crest = Math.pow(0.5 + 0.5 * Math.cos(v * NR * 2 * Math.PI), 1.5);
      for (let i = 0; i <= NU; i++) {
        const u = i / NU, r = 0.01 + u * reach;
        const pleat = sstep(0.02, 0.4, u) * (1 - sstep(0.82, 1, u)) * ends;      // the ribs die away at the seam, where the two walls meet
        const phi = -1.4 + 2.65 * v + 0.32 * u * u;      // and they curve upward as they run out
        const swell = 0.021 * ends * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.75)), 0.65);
        pos.push(sx * (0.007 + Math.cos(phi) * r), MID + Math.sin(phi) * r,
          -0.3 * r * r / REACH + face * (swell + (crest - 0.42) * 0.0055 * pleat));      // cupped backward a little
        const k = 0.13 + (0.22 + 0.62 * crest) * (0.3 + 0.7 * pleat);
        col.push(0.78 * k, 0.9 * k, k);
      }
    }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
      const c = j * (NU + 1) + i, d = c + NU + 1;
      idx.push(c, d, c + 1, c + 1, d, d + 1);
    }
    const wall = new THREE.BufferGeometry();
    wall.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    wall.setIndex(idx);
    wall.computeVertexNormals();
    wall.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    parts.push(hang(anim(wall, () => [0.1, 0])));
  }

  // the animal: a clear trunk the size of a grape with its gut showing through, and under it a flat tail four
  // times as long that never stops beating. A wave runs down the tail, and that is the pump for the whole house
  const gut = new THREE.SphereGeometry(1, 8, 6);
  place(gut, 0, 0.013, 0.001, 0.25, 0, 0, [0.0042, 0.0075, 0.0048]);
  paint(gut, 0xb98f5c);
  parts.push(hang(anim(gut, () => [0, 0, 3])));
  const trunk = new THREE.SphereGeometry(1, 14, 10);
  place(trunk, 0, 0.019, 0.004, 0.25, 0, 0, [0.0088, 0.0175, 0.0098]);
  tag(trunk, 'color', [1.7, 1.75, 1.8]);
  parts.push(hang(anim(trunk, () => [0, 0, 5])));
  const TL = 0.075, TY = 0.006, spine = [];
  for (let i = 0; i <= 16; i++) { const t = i / 16; spine.push(V(0, TY - TL * t, -0.004 - 0.012 * Math.sin(Math.PI * t) * (1 - 0.4 * t))); }
  const downTail = (y) => Math.min(1, Math.max(0, (TY - y) / TL));
  const beats = (g, kind) => {
    anim(g, (x, y) => [0, downTail(y), kind]);
    const p = g.attributes.position, h = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) h[i] = 1.15 * downTail(p.getY(i)) - p.getY(i);      // puts one whole wave along the tail
    g.setAttribute('aHang', new THREE.BufferAttribute(h, 1));
    return g;
  };
  const blade = ribbon(spine, (t) => 0.004 + 0.03 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, 0.75))), 0.7));
  tag(blade, 'color', [1.5, 1.7, 1.9]);      // a film this thin shows only because it is milky
  parts.push(beats(blade, 0));
  const chord = tubeAlong(spine, (t) => 0.0016 - 0.0009 * t, 5);
  paint(chord, 0xffffff);
  parts.push(beats(chord, 3));
  return merge(parts);
}
