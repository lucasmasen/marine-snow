// The support ship, as the sub sees her: the part of her hull that is under water.
// She lies a little way off when the hatch is sealed, stern toward the sub she has just put in the
// water, and keeps station over it once it has gone too deep to see her.
import * as THREE from '../vendor/three.module.js';
import { waterize } from './water.js';
import { merge, place, tubeAlong, lathe, V } from './geo.js';
import { NOISE3_GLSL } from './targets.js';

// Her frame: x toward the bow, y up from the waterline, z to starboard. Metres.
export const SHIP = {
  length: 42, beam: 9.6, draft: 3.6,
  transom: 0.7,         // how much of her flat stern is under water
  run: 0.26,            // how far along her the rise of her bottom toward the stern begins
  standOff: 13,         // open water between her stern and the sub when the dive starts
  bearing: -0.6,        // where her stern lies from the sub, off the sub's own heading (radians; minus is to port)
  slew: 0.45,           // she lies this far across the line from the sub, so the pilot sees along her side
  lost: 70,             // m down: she cannot be seen from here, and from here on she keeps station over the sub
  clear: 0.5,           // the sub is held this far off her plating
  prop: { u: 0.065, z: 2.3, r: 0.85, turn: 1.1 },      // where her screws are, how big, and how fast they idle (rad/s)
  thruster: { u: 0.86, y: -1.75, r: 0.55 },            // the tunnel through her bow
};

const GEAR = { u0: 0.0, u1: 0.27, half: 3.3, deep: 3.2 };      // the box her stern gear hangs in
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Half her breadth on the waterline, u along her from the stern (0) to the stem (1).
export function halfBeam(u) {
  const B = SHIP.beam / 2;
  if (u < 0.3) return B * (0.82 + 0.18 * ss(0, 0.3, u));
  if (u < 0.55) return B;
  return B * (1 - Math.pow(Math.min(1, (u - 0.55) / 0.45), 1.8));
}

// How far under the waterline her bottom is on the centreline: it runs up to the stern so water can
// reach the screws, and round up into the stem at the bow.
export function keelDepth(u) {
  const T = SHIP.draft;
  if (u < SHIP.run) return SHIP.transom + (T - SHIP.transom) * Math.pow(ss(0, SHIP.run, u), 0.8);
  if (u < 0.88) return T;
  return T * (1 - Math.pow(Math.min(1, (u - 0.88) / 0.12), 2.5));
}

// How square her section is: a box with a turned bilge amidships, a V toward the bow,
// and rounded again under her stern.
function fullness(u) { return 0.42 + 0.4 * (1 - ss(0, 0.3, u)) + 0.75 * ss(0.58, 1, u); }

// A point on her starboard skin: u along her, t from the keel (0) round the bilge to the waterline (1).
export function skin(u, t) {
  const a = t * Math.PI / 2, e = fullness(u);
  return [(u - 0.5) * SHIP.length, -keelDepth(u) * Math.pow(Math.cos(a), e), halfBeam(u) * Math.pow(Math.sin(a), e)];
}

// How far under the waterline her plating is, straight below a point u along her and z off her
// centreline. Nothing (0) beyond her side.
export function depthUnder(u, z) {
  if (u < 0 || u > 1) return 0;
  const b = halfBeam(u), q = Math.abs(z) / Math.max(b, 1e-6);
  if (q >= 1) return 0;
  const e = fullness(u), sn = Math.pow(q, 1 / e);
  return keelDepth(u) * Math.pow(Math.sqrt(1 - sn * sn), e);
}

// Where she lies for a sub at (x, z) heading `heading` (compass radians): her middle, and the way she heads.
export function berth(x, z, heading) {
  const at = heading + SHIP.bearing, head = at + SHIP.slew;
  const sx = x + Math.sin(at) * SHIP.standOff, sz = z - Math.cos(at) * SHIP.standOff;      // her stern
  return { x: sx + Math.sin(head) * SHIP.length / 2, z: sz - Math.cos(head) * SHIP.length / 2, heading: head };
}

// Is a body in her way? (x, z) is where it is and `top` its highest point (world, y up), `reach` how
// far it sticks out sideways. Gives the way to push it clear (a unit vector, world frame) and how far
// (`by`, metres), or null if it is clear of her. A body under her is pushed down; one beside her, out.
export function fend(pose, x, top, z, reach, out = {}) {
  const c = Math.cos(pose.heading), s = Math.sin(pose.heading), dx = x - pose.x, dz = z - pose.z;
  const lx = dx * s - dz * c, lz = dx * c + dz * s;             // along her and to starboard
  const L = SHIP.length, u = lx / L + 0.5, uc = Math.min(1, Math.max(0, u)), pad = reach + SHIP.clear;
  const side = Math.abs(lz) - (halfBeam(uc) + pad), aft = -(lx + L / 2 + pad), fore = lx - (L / 2 + pad);
  if (side >= 0 || aft >= 0 || fore >= 0) return null;
  // the deepest she reaches over the body's whole width, not only over its middle
  let deep = 0;
  for (let k = -1; k <= 1; k++) deep = Math.max(deep, depthUnder(uc, lz + k * reach * 0.8));
  if (deep <= 0) deep = depthUnder(uc, Math.sign(lz) * Math.max(0, Math.abs(lz) - pad));
  // her screws, rudders and skeg hang below the run of her stern
  if (u > GEAR.u0 && u < GEAR.u1 && Math.abs(lz) < GEAR.half + reach) deep = Math.max(deep, GEAR.deep);
  const under = top + deep + SHIP.clear;                         // how far its top is above where she lets it be
  if (under <= 0) return null;
  const way = Math.max(side, aft, fore);                         // the shortest way out sideways (negative: inside)
  // Down only for a body that is really under her, and nearer to being clear that way. One that has
  // only come within reach of her side or her ends has nothing over its middle to be pushed down by.
  const beneath = u >= 0 && u <= 1 && Math.abs(lz) < halfBeam(uc);
  if (beneath && under < -way) { out.nx = 0; out.ny = -1; out.nz = 0; out.by = under; return out; }
  let ax = 0, az = 0;
  if (way === side) az = lz < 0 ? -1 : 1; else ax = way === aft ? -1 : 1;
  out.nx = ax * s + az * c; out.ny = 0; out.nz = -ax * c + az * s; out.by = -way;
  return out;
}

// ------------------------------------------------------------------------- her shape ----------
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3();

// Collects triangles, turning each to face the way it is told to.
function shell() {
  const pos = [];
  return {
    pos,
    tri(a, b, c, wx, wy, wz) {
      _a.fromArray(a); _b.fromArray(b); _c.fromArray(c);
      _n.subVectors(_b, _a).cross(_c.sub(_a));
      if (_n.x * wx + _n.y * wy + _n.z * wz < 0) pos.push(...a, ...c, ...b); else pos.push(...a, ...b, ...c);
    },
    quad(a, b, c, d, wx, wy, wz) { this.tri(a, b, c, wx, wy, wz); this.tri(a, c, d, wx, wy, wz); },
    geometry(smoothed = false, crease = 0.6) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      return smoothed ? weld(g, crease) : g;
    },
  };
}

// Average the normals of corners that share a place, unless the faces meet at a real edge there.
function weld(g, crease = 0.6) {
  const p = g.attributes.position, n = g.attributes.normal, at = new Map();
  const key = (i) => `${Math.round(p.getX(i) * 2e3)},${Math.round(p.getY(i) * 2e3)},${Math.round(p.getZ(i) * 2e3)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i); if (!at.has(k)) at.set(k, []); at.get(k).push(i); }
  const out = new Float32Array(p.count * 3);
  for (const list of at.values()) for (const i of list) {
    let x = 0, y = 0, z = 0;
    const nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i);
    for (const j of list) if (nx * n.getX(j) + ny * n.getY(j) + nz * n.getZ(j) > crease) { x += n.getX(j); y += n.getY(j); z += n.getZ(j); }
    const l = Math.hypot(x, y, z) || 1;
    out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  return g;
}

// Her plating below the waterline, both sides, and the flat of her stern. A hand's width of topside
// stands above the water so the waterline is not an open edge.
export function hullGeometry(nu = 76, nt = 14) {
  const sh = shell(), us = [], top = 0.5;
  for (let i = 0; i <= nu; i++) us.push(0.5 - 0.5 * Math.cos(Math.PI * i / nu));      // closer together toward her ends, where she curves
  const row = (u, side) => {
    const pts = [];
    for (let j = 0; j <= nt; j++) { const p = skin(u, j / nt); pts.push([p[0], p[1], p[2] * side]); }
    const w = skin(u, 1);
    pts.push([w[0], top, (w[2] + 0.04 * Math.min(1, w[2])) * side]);
    return pts;
  };
  for (const side of [1, -1]) {
    let prev = row(us[0], side);
    for (let i = 1; i <= nu; i++) {
      const cur = row(us[i], side);
      for (let j = 0; j < prev.length - 1; j++) {
        // out from the middle of her waterline: every part of her skin faces away from it
        const wy = (prev[j][1] + cur[j + 1][1]) / 2, wz = (prev[j][2] + cur[j + 1][2]) / 2 + side * 1e-3;
        sh.quad(prev[j], cur[j], cur[j + 1], prev[j + 1], 0, wy, wz);
      }
      prev = cur;
    }
  }
  const skinGeo = sh.geometry(true);
  // the transom: flat, and square to her sides
  const tr = shell(), x0 = -SHIP.length / 2, mid = [x0, top, 0];
  for (const side of [1, -1]) {
    const r = row(0, side);
    for (let j = 0; j < r.length - 1; j++) tr.tri(mid, r[j], r[j + 1], -1, 0, 0);
  }
  return merge([skinGeo, tr.geometry()]);
}

// The deadwood: a fin on her centreline under the run of her stern, down to the line of her keel.
function skegGeometry() {
  const sh = shell(), T = SHIP.draft, w = 0.13, u0 = 0.085, u1 = 0.125, u2 = SHIP.run - 0.002, n = 18;
  const x = (u) => (u - 0.5) * SHIP.length, topOf = (u) => -keelDepth(u) + 0.06;
  const botOf = (u) => (u < u1 ? topOf(u0) + (-T - topOf(u0)) * (u - u0) / (u1 - u0) : -T);
  let pu = u0;
  for (let i = 1; i <= n; i++) {
    const u = u0 + (u2 - u0) * i / n;
    for (const s of [1, -1]) sh.quad([x(pu), topOf(pu), s * w], [x(u), topOf(u), s * w], [x(u), botOf(u), s * w * 0.7], [x(pu), botOf(pu), s * w * 0.7], 0, 0, s);
    sh.quad([x(pu), botOf(pu), w * 0.7], [x(u), botOf(u), w * 0.7], [x(u), botOf(u), -w * 0.7], [x(pu), botOf(pu), -w * 0.7], pu < u1 ? -0.5 : 0, -1, 0);
    pu = u;
  }
  return sh.geometry();
}

// A spade rudder: a foil hung under her stern, its top cut to the run of her plating.
function rudderGeometry(z) {
  const sh = shell(), lead = (SHIP.prop.u - 0.5) * SHIP.length - SHIP.prop.r * 0.72, chord = 1.3, bot = -depthUnder(SHIP.prop.u, z) - 0.28 - 2 * SHIP.prop.r - 0.06, ns = 9;
  const half = (q) => 0.1 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(q, 0.62))), 0.85);
  const along = (i) => Math.pow(i / ns, 1.7);      // stations close together round the nose
  const at = (q, k, s) => {      // q along the chord from the leading edge, k down the blade, s which face
    const c = chord * (1 - 0.2 * k), x = lead - 0.1 * k - q * c, u = x / SHIP.length + 0.5;
    const y0 = -depthUnder(Math.max(0.001, u), z) + 0.05;
    return [x, y0 + (bot - y0) * k, z + s * half(q) * (1 - 0.25 * k)];
  };
  for (let i = 0; i < ns; i++) for (let k = 0; k < 4; k++) for (const s of [1, -1]) {
    const q0 = along(i), q1 = along(i + 1), k0 = k / 4, k1 = (k + 1) / 4;
    sh.quad(at(q0, k0, s), at(q1, k0, s), at(q1, k1, s), at(q0, k1, s), q0 < 0.05 ? 0.4 : 0, 0, s);
  }
  for (let i = 0; i < ns; i++) sh.quad(at(along(i), 1, 1), at(along(i + 1), 1, 1), at(along(i + 1), 1, -1), at(along(i), 1, -1), 0, -1, 0);
  return sh.geometry(true, 0.05);
}

// A bilge keel: a long thin fin standing off the turn of her bilge, to slow her roll.
function bilgeKeelGeometry(side) {
  const sh = shell(), u0 = 0.33, u1 = 0.67, n = 26, t = 0.5, deep = 0.36, root = 0.035;
  const at = (u) => {
    const p = skin(u, t), q = skin(u, t + 0.02), r = skin(u, t - 0.02);
    const ty = q[1] - r[1], tz = q[2] - r[2], l = Math.hypot(ty, tz);
    const ny = -tz / l, nz = ty / l;      // square to her skin, pointing out and down
    const h = deep * Math.min(1, ss(u0, u0 + 0.03, u), 1 - ss(u1 - 0.03, u1, u));
    return { a: [p[0], p[1] + (ty / l) * root, (p[2] + (tz / l) * root) * side], b: [p[0], p[1] - (ty / l) * root, (p[2] - (tz / l) * root) * side],
             tip: [p[0], p[1] + ny * h, (p[2] + nz * h) * side], up: [0, ty / l, (tz / l) * side] };
  };
  let p = at(u0);
  for (let i = 1; i <= n; i++) {
    const q = at(u0 + (u1 - u0) * i / n);
    sh.quad(p.a, q.a, q.tip, p.tip, ...p.up);
    sh.quad(p.b, q.b, q.tip, p.tip, -p.up[0], -p.up[1], -p.up[2]);
    p = q;
  }
  return sh.geometry();
}

// One blade of a screw: a twisted leaf, widest two thirds of the way out, set at the angle that
// gives every part of it the same advance in a turn. Two-sided: it is too thin to need two skins.
function bladeGeometry(R, hand = 1) {
  const sh = shell(), nr = 7, nc = 4, pitch = 1.05 * 2 * R;
  const at = (i, j) => {
    const f = 0.2 + 0.8 * i / nr, r = f * R, phi = Math.atan(pitch / (2 * Math.PI * r));
    const chord = 0.78 * R * Math.pow(Math.sin(Math.PI * Math.pow((f - 0.12) / 0.9, 0.8)), 0.7), q = (j / nc - 0.5) * chord - 0.12 * R * f * f;
    const ang = (q * Math.cos(phi)) / r;      // round the shaft
    return [q * Math.sin(phi) - 0.06 * R * f, r * Math.cos(ang), r * Math.sin(ang) * hand];
  };
  for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) sh.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), 1, 0, 0);
  return sh.geometry(true);
}

function screwGeometry(R, hand) {
  const parts = [];
  for (let k = 0; k < 4; k++) parts.push(place(bladeGeometry(R, hand), 0, 0, 0, k * Math.PI / 2, 0, 0));
  // the boss and its cone, along the shaft
  const boss = lathe([[0.001, -0.62], [0.09, -0.5], [0.17, -0.22], [0.19, 0], [0.19, 0.2], [0.14, 0.24]], 14);
  parts.push(place(boss, 0, 0, 0, 0, 0, -Math.PI / 2));
  return merge(parts);
}

// A block of zinc bolted to her plating, to be eaten instead of her steel.
function anode(u, t, side, parts) {
  const p = skin(u, t), q = skin(u, t + 0.02), r = skin(u, t - 0.02);
  const ty = q[1] - r[1], tz = q[2] - r[2], l = Math.hypot(ty, tz), ny = -tz / l, nz = ty / l;
  const g = new THREE.BoxGeometry(0.34, 0.06, 0.11);
  g.deleteAttribute('uv');
  const m = new THREE.Matrix4().makeBasis(V(1, 0, 0), V(0, ny, nz * side), V(0, -nz, ny * side).multiplyScalar(side));
  m.setPosition(p[0], p[1] + ny * 0.03, (p[2] + nz * 0.03) * side);
  parts.push(g.applyMatrix4(m).toNonIndexed());
}

// ------------------------------------------------------------------------- her paint ----------
// Antifouling red under a black boot top, as the sea leaves it: faded in patches, plate seams showing
// through, a green film where the light is strong, barnacles in drifts, rubbed pale along the waterline.
// The mouth of the bow tunnel and the sea chest gratings are painted on, since nothing can go in them.
function paintLook(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vShipP;\nvarying vec3 vShipN;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShipP = position;\nvShipN = normal;');
  const th = SHIP.thruster, tx = ((th.u - 0.5) * SHIP.length).toFixed(2);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec3 vShipP;
      varying vec3 vShipN;
      ${NOISE3_GLSL}`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec3 sp = vShipP;
        float sfw = length(fwidth(sp)) + 1e-5;                          // metres a pixel covers
        float sBig = mNoise3(sp * 0.31 + 3.0), sMid = mNoise3(sp * 1.9 + 7.0), sFine = mNoise3(sp * 11.0 + 1.0);
        float sFlat = smoothstep(0.75, 0.92, -vShipN.y);                // 1 on her flat bottom
        // paint: red oxide below, black above, each faded unevenly and touched up in squares
        vec3 anti = mix(vec3(0.2, 0.038, 0.03), vec3(0.3, 0.085, 0.06), sBig) * (0.84 + 0.32 * sMid);
        vec2 patchAt = floor(vec2(sp.x * 0.37 + sp.z * 0.11, sp.y * 0.6 + sp.z * 0.23));
        float patched = step(0.86, mHash3(vec3(patchAt, 2.0)));
        anti = mix(anti, vec3(0.27, 0.05, 0.045), patched * 0.6);
        float boot = smoothstep(-0.36, -0.36 + max(sfw, 0.004), sp.y);
        vec3 coat = mix(anti, vec3(0.012, 0.014, 0.017) * (0.8 + 0.5 * sMid), boot);
        // plating: butts every frame bay, seams between strakes
        float butt = abs(fract(sp.x / 2.4) - 0.5) * 2.4;
        float strake = mix(abs(fract(sp.y / 0.92 + 0.3) - 0.5) * 0.92, abs(fract(sp.z / 1.52) - 0.5) * 1.52, sFlat);
        float seam = 1.0 - smoothstep(0.005, 0.012 + sfw, min(butt, strake));
        coat *= 1.0 - 0.3 * seam * clamp(0.05 / sfw, 0.0, 1.0);
        // the film of weed: thick where the light is strong, in drifts, thin on her bottom
        float lit = mix(smoothstep(-3.2, -0.3, sp.y), 0.18, sFlat);
        float weed = lit * smoothstep(0.34, 0.72, sMid * 0.6 + sBig * 0.4 + (sFine - 0.5) * 0.2);
        coat = mix(coat, vec3(0.055, 0.075, 0.028) * (0.7 + 0.6 * sFine), weed * 0.72);
        // a fringe of grass right at the waterline
        float grass = smoothstep(-0.2, -0.02, sp.y + (sFine - 0.5) * 0.1) * (1.0 - smoothstep(0.0, 0.05, sp.y));
        coat = mix(coat, vec3(0.07, 0.1, 0.035), grass * 0.8);
        // barnacles: pale grains in drifts, gone once they are finer than a pixel
        float drift = smoothstep(0.55, 0.75, mNoise3(sp * 0.8 + 21.0));
        float grain = smoothstep(0.7, 0.8, mNoise3(sp * 46.0)) * drift * clamp(1.3 - sfw * 45.0, 0.0, 1.0);
        coat = mix(coat, vec3(0.34, 0.33, 0.28), grain * 0.75);
        coat = mix(coat, coat * 1.25 + vec3(0.012, 0.012, 0.009), drift * 0.3 * clamp(sfw * 45.0 - 0.3, 0.0, 1.0));
        // rubbed along the waterline by boats and fenders
        float rub = smoothstep(0.62, 0.8, mNoise3(vec3(sp.x * 0.7, sp.y * 9.0, sp.z * 0.7) + 5.0)) * smoothstep(-1.5, -0.5, sp.y) * (1.0 - sFlat);
        coat = mix(coat, vec3(0.2, 0.19, 0.18), rub * 0.3);
        // the mouth of the bow tunnel: a black hole with bars across it
        vec2 tq = vec2(sp.x - (${tx}), sp.y - (${th.y.toFixed(2)}));
        float tr = length(tq), tside = 1.0 - smoothstep(0.5, 0.8, abs(vShipN.y));
        float hole = (1.0 - smoothstep(${th.r.toFixed(2)} - sfw, ${th.r.toFixed(2)} + sfw, tr)) * tside;
        float bar = 1.0 - smoothstep(0.02, 0.03 + sfw, abs(fract(tq.y / 0.27 + 0.5) - 0.5) * 0.27);
        float lip = smoothstep(${th.r.toFixed(2)} - 0.07, ${th.r.toFixed(2)} - 0.04, tr);
        coat = mix(coat, mix(vec3(0.004, 0.006, 0.006), anti * 0.55, max(bar, lip)), hole);
        // sea chests: slotted gratings let into her bottom
        vec2 cq = vec2(abs(fract(sp.x / 11.0 + 0.2) - 0.5) * 11.0, abs(abs(sp.z) - 2.6));
        float chest = (1.0 - smoothstep(0.42, 0.42 + sfw, cq.x)) * (1.0 - smoothstep(0.3, 0.3 + sfw, cq.y)) * sFlat * step(abs(sp.x), 12.0);
        float slot = smoothstep(0.25, 0.25 + sfw * 14.0, abs(fract(sp.x * 14.0) - 0.5));
        coat = mix(coat, mix(vec3(0.004, 0.006, 0.006), anti * 0.6, slot), chest);
        diffuseColor.rgb = coat;
      }`);
}
paintLook.cacheKey = 'ship-paint';

// --------------------------------------------------------------------------- the ship ---------
export function buildShip() {
  const root = new THREE.Group();
  const steel = waterize(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0 }), paintLook);
  const bare = waterize(new THREE.MeshStandardMaterial({ color: 0x5b6266, roughness: 0.5, metalness: 0.2 }));
  const bronze = waterize(new THREE.MeshStandardMaterial({ color: 0x9a7436, roughness: 0.42, metalness: 0.25, side: THREE.DoubleSide }));
  const zinc = waterize(new THREE.MeshStandardMaterial({ color: 0x8d8f88, roughness: 0.9, metalness: 0 }));
  const P = SHIP.prop, L = SHIP.length, px = (P.u - 0.5) * L;
  const hubY = (z) => -depthUnder(P.u, z) - 0.28 - P.r;

  const painted = [hullGeometry(), skegGeometry(), bilgeKeelGeometry(1), bilgeKeelGeometry(-1)];
  const plain = [], zincs = [], screws = [];
  for (const side of [1, -1]) {
    const z = P.z * side, y = hubY(z);
    painted.push(rudderGeometry(z));
    // the shaft runs forward from the screw until her bottom comes down to meet it
    let ue = P.u;
    while (ue < 0.4 && depthUnder(ue, z) < -y + 0.1) ue += 0.004;
    const xe = (ue - 0.5) * L + 0.4;
    plain.push(tubeAlong([V(px - 0.1, y, z), V(xe, y, z)], 0.075, 10).toNonIndexed());
    // a bracket with two legs holds the shaft just ahead of the screw
    const bx = px + 0.62, bu = bx / L + 0.5;
    plain.push(tubeAlong([V(bx - 0.25, y, z), V(bx + 0.25, y, z)], 0.14, 12).toNonIndexed());
    for (const leg of [-0.55, 0.55]) painted.push(tubeAlong([V(bx, y, z), V(bx - 0.1, -depthUnder(bu, z + leg) + 0.1, z + leg)], (q) => 0.07, 6).toNonIndexed());
    const screw = new THREE.Mesh(screwGeometry(P.r, side), bronze);
    screw.position.set(px, y, z);
    screws.push(screw);
    root.add(screw);
    // zincs along her bilge, on her quarters and by her stem
    for (const u of [0.16, 0.24, 0.36, 0.46, 0.56, 0.66, 0.74]) anode(u, 0.66, side, zincs);
    for (const u of [0.18, 0.3]) anode(u, 0.3, side, zincs);
  }
  // the tracking head: a pole let down through her bottom, with the transducer that listens for the sub
  const pu = 0.52, pz = -2.5, py = -depthUnder(pu, pz), ppx = (pu - 0.5) * L;
  plain.push(tubeAlong([V(ppx, py + 0.2, pz), V(ppx, py - 1.7, pz)], 0.07, 10).toNonIndexed());
  plain.push(place(lathe([[0.001, -0.3], [0.13, -0.24], [0.17, -0.08], [0.17, 0.1], [0.09, 0.16], [0.07, 0.3]], 14), ppx, py - 1.85, pz).toNonIndexed());

  const mesh = (list, mat) => {
    for (const g of list) { g.deleteAttribute('uv'); if (!g.attributes.normal) g.computeVertexNormals(); }
    const m = new THREE.Mesh(merge(list), mat);
    m.frustumCulled = false;
    root.add(m);
    return m;
  };
  mesh(painted, steel); mesh(plain, bare); mesh(zincs, zinc);

  const pose = { x: 0, z: 0, heading: 0 }, off = { x: 0, z: 0 };
  const settle = () => { root.position.x = pose.x; root.position.z = pose.z; };
  return {
    root, pose, screws,
    // Put her where she lies when the hatch is sealed on a sub at (x, z) heading `heading`.
    launch(x, z, heading) {
      Object.assign(pose, berth(x, z, heading));
      off.x = pose.x - x; off.z = pose.z - z;
      root.rotation.set(0, Math.PI / 2 - pose.heading, 0, 'YXZ');
      settle();
    },
    // Once the sub is too deep to see her she keeps station over it, the same way off, so she is there when it comes up.
    follow(x, depth, z) { if (depth > SHIP.lost) { pose.x = x + off.x; pose.z = z + off.z; settle(); } },
    // She rides the swell a little, and her screws idle.
    ride(t, dt) {
      root.position.y = 0.07 * Math.sin(t * 0.61 + 1.0);
      root.rotation.x = 0.016 * Math.sin(t * 0.53 + 0.6);      // roll, about her length
      root.rotation.z = 0.004 * Math.sin(t * 0.47);            // pitch: she is long, so very little
      for (let i = 0; i < screws.length; i++) screws[i].rotation.x += dt * P.turn * (i ? -1 : 1);
    },
    fend(x, top, z, reach, out) { return fend(pose, x, top, z, reach, out); },
  };
}
