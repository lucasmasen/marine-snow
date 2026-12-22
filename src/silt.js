// Silt. The floor of the canyon is mud as fine as flour, and nothing down there ever disturbs it.
// A sub that sets its skids down, drags them, or blows its lifting thrusters at the bottom from a
// metre up throws that mud into the water, where it hangs in the lamps as a pale cloud for minutes
// and hides whatever the pilot came to look at. It is why a pilot lands gently and why a heavy one
// is told off. (The sub used to be able to drop onto the mud at full speed and leave it as clean as
// a swept floor.) Here the cloud clears in about a minute, where the real one can take many.
import * as THREE from '../vendor/three.module.js';
import { lampUniforms, depthUniforms } from './water.js';
import { LAMP_GLSL, DEPTH_GLSL } from './shaders.js';
import { rng } from './noise.js';
import { SUB } from './subphysics.js';

export const PUFFS = 180;

// The cloud, as up to PUFFS soft puffs: where each is, how big, and how much mud is left in it.
export class SiltSim {
  constructor(count = PUFFS, seed = 13) {
    this.n = count;
    this.pos = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.info = new Float32Array(count * 4);      // radius in metres, how thick it looks (0: not in use), a number of its own, age in seconds
    this.dust = new Float32Array(count);          // how much mud is in it: how thick it looks at 30 cm across
    this.floor = new Float32Array(count);         // the height of the seabed under it, looked up again every few steps
    this.tick = 0;
    this.next = 0; this.alive = 0;
    this._r = rng(seed);
  }
  clear() { this.info.fill(0); this.dust.fill(0); this.alive = 0; }
  // One puff of mud thrown up at (x, y, z), moving at (vx, vy, vz).
  puff(x, y, z, vx, vy, vz, radius, dust, floor = y - 0.1) {
    if (!(dust > 0.02)) return -1;
    const i = this.next;
    this.next = (i + 1) % this.n;
    if (this.dust[i] <= 0) this.alive++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.dust[i] = dust; this.floor[i] = floor;
    this.info[i * 4] = radius; this.info[i * 4 + 1] = Math.min(1, dust * 0.09 / (radius * radius));
    this.info[i * 4 + 2] = this._r(); this.info[i * 4 + 3] = 0;
    return i;
  }
  // dt seconds on. (cx, cz): the current carrying it, m/s. floorAt(x, z): the height of the seabed.
  step(dt, cx = 0, cz = 0, floorAt = null) {
    if (!this.alive || dt <= 0) return;
    const { pos, vel, info, dust, floor } = this;
    const turn = this.tick++ & 3;
    const slow = Math.exp(-dt * 0.9), rain = Math.exp(-dt / 45);
    for (let i = 0; i < this.n; i++) {
      if (dust[i] <= 0) continue;
      const age = (info[i * 4 + 3] += dt);
      vel[i * 3] *= slow; vel[i * 3 + 1] *= slow; vel[i * 3 + 2] *= slow;
      pos[i * 3] += (vel[i * 3] + cx) * dt;
      pos[i * 3 + 1] += (vel[i * 3 + 1] - 0.005) * dt;      // and it sinks back, a few millimetres a second
      pos[i * 3 + 2] += (vel[i * 3 + 2] + cz) * dt;
      // it billows out fast while it is still rolling, and after that only creeps
      const r = (info[i * 4] += (0.3 * Math.exp(-age / 2.6) + 0.012) * dt);
      if (floorAt && (i & 3) === turn) floor[i] = floorAt(pos[i * 3], pos[i * 3 + 2]);
      const f = floor[i] + r * 0.3;      // it lies on the mud, not in it
      if (pos[i * 3 + 1] < f) { pos[i * 3 + 1] = f; if (vel[i * 3 + 1] < 0) vel[i * 3 + 1] = 0; }
      // the mud in it rains out over a minute or so, and what is left is spread through more and more water
      dust[i] *= rain;
      const thick = Math.min(1, dust[i] * 0.09 / (r * r));
      if (thick < 0.012) { dust[i] = 0; info[i * 4 + 1] = 0; this.alive--; } else info[i * 4 + 1] = thick;
    }
  }
}

const VERT = /* glsl */ `
attribute vec3 iPos;
attribute vec4 iInfo;      // radius, how thick it looks (0: not in use), a number of its own, age
uniform float uGain;       // how much of the light falling on a thick cloud comes back out of it
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vCol;
varying float vThick;
varying float vSeed;
varying float vViewZ;
${LAMP_GLSL}
void main() {
  float r = iInfo.x;
  vec4 mv = viewMatrix * vec4(iPos, 1.0);
  float d = length(mv.xyz);
  // right against the eye a puff is not a thing to look at any more, only a flat disc: let it go
  float clear = smoothstep(r * 0.45, r * 1.4, d);
  vUv = position.xy;
  // each corner is lit for where it is, so a puff half in a beam is half lit
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 wp = iPos + (right * position.x + up * position.y) * r * 0.7;
  vWorld = iPos + (right * position.x + up * position.y) * r;
  // beside the beams there is still light: what leaks from the lamp housings and comes back off the hull
  vec3 spill = vec3(0.0);
  for (int i = 0; i < NL; i++) { vec3 L = wp - uLampPos[i]; spill += uLampCol[i] * exp(-uExt * length(L)) / (dot(L, L) + 0.6); }
  vec3 e = lampE(wp) + spill * 0.04 + uAmbE * 0.3;
  // mud in the water sends the lamps back at any angle, where the flat seabed under a low beam only
  // catches a glancing share: so a thick cloud in the beams is as bright as the bottom it hides
  vCol = e * vec3(0.30, 0.42, 0.40) * uGain * exp(-uExt * d);      // the grey-green of the bottom it came off, as the lamps show it
  vThick = iInfo.y * clear;
  vSeed = iInfo.z;
  mv.xy += position.xy * r;
  vViewZ = mv.z;
  gl_Position = projectionMatrix * mv;
  if (iInfo.y <= 0.0 || clear <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;
const FRAG = /* glsl */ `
precision highp float;
uniform vec4 uHull;        // the pressure sphere: its centre, and its radius
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vCol;
varying float vThick;
varying float vSeed;
varying float vViewZ;
${DEPTH_GLSL}
float sHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float sNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(sHash(i), sHash(i + vec2(1.0, 0.0)), f.x), mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float r2 = dot(vUv, vUv);
  if (r2 >= 1.0) discard;
  // a ball of murk, thickest through the middle, lumpy its own way, with no edge to it
  float body = (1.0 - r2) * (1.0 - r2);
  vec2 q = vUv + vSeed * 31.0;
  float lump = 0.6 * sNoise(q * 2.1) + 0.4 * sNoise(q * 4.7 + 9.0);
  float a = vThick * body * (0.25 + 1.5 * smoothstep(0.2, 0.8, lump));      // it rolls out in billows, not as an even fog
  // it thins to nothing where it meets the mud, the hull or anything else, instead of being cut by it
  a *= smoothstep(0.0, 0.3, vViewZ - sceneViewZ());
  // and none of it is inside the crew sphere, where the air is
  a *= smoothstep(uHull.w, uHull.w + 0.25, distance(vWorld, uHull.xyz));
  a = clamp(a, 0.0, 0.85);
  // what is behind it is hidden by as much as the cloud is thick, and the cloud's own light put in its place
  gl_FragColor = vec4(vCol * (0.75 + 0.5 * lump) * a, a);
}
`;

const _w = [0, 0];
// where a point on the sub (lx to starboard, lz aft of its middle) is in the world
function toWorld(s, lx, lz, out) {
  const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
  out[0] = s.x + lx * c - lz * n; out[1] = s.z + lx * n + lz * c;
  return out;
}

// hull: the snow's uHull uniform, so the murk keeps out of the same cabin.
export function createSilt(hull) {
  const sim = new SiltSim();
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const pos = new THREE.InstancedBufferAttribute(sim.pos, 3), info = new THREE.InstancedBufferAttribute(sim.info, 4);
  pos.setUsage(THREE.DynamicDrawUsage); info.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iPos', pos);
  geo.setAttribute('iInfo', info);
  geo.instanceCount = sim.n;
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: { ...lampUniforms(), ...depthUniforms(), uGain: { value: 0.26 }, uHull: hull },
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    transparent: true, depthTest: false, depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 9;      // under the snow and the bubbles, which shine through it
  mesh.visible = false;
  const r = sim._r;
  let owedWash = 0, owedDrag = 0, side = 1;
  const touched = () => { pos.needsUpdate = true; info.needsUpdate = true; mesh.visible = sim.alive > 0; };
  return {
    mesh, sim,
    clear() { sim.clear(); owedWash = owedDrag = 0; touched(); },
    // The skids meet the bottom at speed (m/s): mud is thrown out from under both of them, more of it
    // and further the harder the landing. ground(x, z) gives { h: the height of the seabed there,
    // mud: 1 on soft mud down to 0 on bare rock or on anything lying on the bottom }.
    land(s, speed, ground) {
      const hard = Math.min(1, Math.max(0, speed) / 0.6);
      const count = Math.round(30 + 60 * hard);
      const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
      for (let k = 0; k < count; k++) {
        // it squirts out from under each skid, away from the middle of the sub: sideways along their
        // length, and forward and aft off their ends
        const lx = (r() < 0.5 ? -1 : 1) * 1.3, lz = -2.1 + 4 * r();
        toWorld(s, lx, lz, _w);
        const g = ground(_w[0], _w[1]);
        if (s.y - SUB.skid - g.h > 0.5) continue;      // the skids came down on something else: a roof, a rib
        const a = Math.atan2(lz + 0.1, lx) + (r() - 0.5) * 1.1, sp = (0.4 + 1.5 * r()) * (0.45 + hard);
        const ox = Math.cos(a), oz = Math.sin(a);
        sim.puff(_w[0], g.h + 0.1, _w[1], (ox * c - oz * n) * sp, 0.06 + 0.32 * r() * (0.3 + hard), (ox * n + oz * c) * sp,
          0.16 + 0.2 * r(), g.mud * (1.8 + 3.4 * hard) * (0.5 + 0.5 * r()), g.h);
      }
      touched();
    },
    // dt: seconds gone by. s: the sub. cur: the current where it is, [east, south] in m/s.
    update(dt, s, ground, cur) {
      if (dt > 0 && s.altitude < 2.6) {
        // the lifting thrusters, pushing the sub up, send their wash straight down at the mud
        const up = Math.max(0, s.thrV);
        owedWash = Math.min(40, owedWash + up * 14 * dt);
        while (owedWash >= 1) {
          owedWash--; side = -side;
          toWorld(s, side * 1.78, 0.55, _w);
          const a = r() * 6.2832;
          const x = _w[0] + Math.cos(a) * 0.2, z = _w[1] + Math.sin(a) * 0.2;
          const g = ground(x, z);
          const low = 1 - Math.min(1, Math.max(0, s.y - SUB.skid - g.h) / 2.4);      // the wash has spread and slowed by the time it gets there
          const sp = (1.2 + 2.6 * r()) * (0.4 + 0.6 * up);      // a jet that hits the bottom runs out along it for metres
          sim.puff(x, g.h + 0.1, z, Math.cos(a) * sp, 0.08 + 0.2 * r(), Math.sin(a) * sp,
            0.18 + 0.18 * r(), g.mud * up * low * low * (2 + 1.6 * r()), g.h);
        }
        // and skids dragged along the bottom plough it
        const sp = s.grounded ? Math.hypot(s.vx, s.vz) : 0;
        owedDrag = Math.min(20, owedDrag + Math.min(1, sp / 0.25) * 10 * dt);
        while (owedDrag >= 1) {
          owedDrag--;
          toWorld(s, (r() < 0.5 ? -1 : 1) * 1.3, -1.7 + 3.6 * r(), _w);
          const g = ground(_w[0], _w[1]);
          if (s.y - SUB.skid - g.h > 0.5) continue;
          sim.puff(_w[0], g.h + 0.08, _w[1], s.vx * 0.4 + (r() - 0.5) * 0.3, 0.05 + 0.12 * r(), s.vz * 0.4 + (r() - 0.5) * 0.3,
            0.16 + 0.14 * r(), g.mud * (0.9 + 0.8 * r()), g.h);
        }
      }
      const was = sim.alive;
      sim.step(dt, cur ? cur[0] : 0, cur ? cur[1] : 0, (x, z) => ground(x, z).h);
      if (was || sim.alive) touched();
    },
  };
}
