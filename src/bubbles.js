// Air leaving the ballast tanks. To dive, the pilot opens the vents on top of the two side tanks and
// the sea comes in underneath: for the twelve seconds that takes, the air goes out of the top as a
// stream of bubbles, and that stream is how anyone watching knows the sub has started down. (The
// tanks used to flood with a hiss and nothing to see.)
import * as THREE from '../vendor/three.module.js';
import { lampUniforms, depthUniforms, W } from './water.js';
import { LAMP_GLSL, DEPTH_GLSL } from './shaders.js';
import { rng } from './noise.js';

export const BUBBLES = 12000;
const PER_TANKFUL = 7000;      // bubbles drawn for one flooding of the tanks: a sample of the air, not all of it

// How fast a bubble of radius r (metres) climbs through still water, in metres a second. From a
// millimetre to a centimetre across they all climb at about the same pace, rocking as they go;
// bigger ones flatten into caps and climb with the square root of their size.
export function riseSpeed(r) { return Math.max(0.23, 0.71 * Math.sqrt(9.81 * 2 * r)); }

// The bubbles themselves: where each one is, and how big. No drawing in here.
export class BubbleSim {
  constructor(count = BUBBLES, seed = 5) {
    this.n = count;
    this.pos = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);       // sideways and upward push, on top of its own climb
    this.drift = new Float32Array(count * 2);     // the slow sideways wander it keeps: a plume spreads as it climbs
    this.info = new Float32Array(count * 2);      // radius in metres (0: not in use), and a number of its own
    this.next = 0; this.alive = 0;
    this._r = rng(seed);
  }
  clear() { this.info.fill(0); this.alive = 0; }
  // One bubble let go at (x, y, z), pushed along (ox, oy, oz) by the air behind it.
  spray(x, y, z, ox, oy, oz) {
    const r = this._r, i = this.next;
    this.next = (i + 1) % this.n;
    if (this.info[i * 2] <= 0) this.alive++;
    const push = 0.3 + 0.6 * r();
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = ox * push + (r() - 0.5) * 0.5;
    this.vel[i * 3 + 1] = oy * push + (r() - 0.5) * 0.3;
    this.vel[i * 3 + 2] = oz * push + (r() - 0.5) * 0.5;
    this.drift[i * 2] = (r() - 0.5) * 0.14; this.drift[i * 2 + 1] = (r() - 0.5) * 0.14;
    // Air let out of a tank in a rush breaks into a swarm from half a centimetre to two across, with
    // a fat one now and then, up to six.
    const u = r();
    this.info[i * 2] = r() < 0.12 ? 0.012 + 0.018 * u : 0.0025 + 0.0085 * u * u;
    this.info[i * 2 + 1] = r();
    return i;
  }
  // dt seconds on. top: the height of the sea surface, where a bubble is gone.
  step(dt, top = 0) {
    if (!this.alive || dt <= 0) return;
    const keep = Math.exp(-dt * 3.5);      // the push it left the vent with is spent in a few tenths of a second
    const { pos, vel, drift, info } = this;
    for (let i = 0; i < this.n; i++) {
      let rad = info[i * 2];
      if (rad <= 0) continue;
      const y0 = pos[i * 3 + 1];
      vel[i * 3] = drift[i * 2] + (vel[i * 3] - drift[i * 2]) * keep;
      vel[i * 3 + 1] *= keep;
      vel[i * 3 + 2] = drift[i * 2 + 1] + (vel[i * 3 + 2] - drift[i * 2 + 1]) * keep;
      pos[i * 3] += vel[i * 3] * dt;
      const y = y0 + (vel[i * 3 + 1] + riseSpeed(rad)) * dt;
      pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      // less sea on top of it with every metre: it swells as it climbs
      if (y < top) rad *= Math.cbrt((10 + top - y0) / (10 + top - y));
      if (y >= top - rad) { info[i * 2] = 0; this.alive--; continue; }
      pos[i * 3 + 1] = y;
      info[i * 2] = rad;
    }
  }
}

const VERT = /* glsl */ `
attribute vec2 aInfo;      // radius in metres (0: not in use), and a number of its own
uniform float uTime;
uniform float uPx;
uniform vec4 uHull;        // the pressure sphere: its centre, and its radius
varying vec3 vSky;
varying vec3 vLamp;
varying vec3 vUp;
varying float vViewZ;
varying float vSharp;
${LAMP_GLSL}
void main() {
  float r = aInfo.x, w = aInfo.y;
  // a bubble does not climb straight: it rocks from side to side as it goes, the bigger the wider
  float f = 5.0 + 4.0 * fract(w * 7.3);
  vec3 p = position + vec3(sin(uTime * f + w * 40.0), 0.0, cos(uTime * f * 0.83 + w * 23.0)) * min(r * 2.5, 0.02);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float d = length(mv.xyz);
  float truePx = uPx * r * 2.0 / max(-mv.z, 0.04);
  float drawPx = clamp(truePx, 1.7, 64.0);
  // one too small to fill a pixel still shows, dimly: it stands for the many more that are not drawn at all
  float energy = min(1.0, max((truePx * truePx) / (drawPx * drawPx), 0.3 * smoothstep(0.15, 0.6, truePx)));
  vec3 fade = exp(-uExt * d) * energy;
  vSky = uAmbE * 0.3183 * fade;
  vLamp = lampE(p) * 0.05 * fade;
  vUp = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
  vViewZ = mv.z;
  vSharp = smoothstep(2.0, 6.0, drawPx);
  gl_PointSize = drawPx;
  gl_Position = projectionMatrix * mv;
  // the air is in the sea, not in the cabin
  if (r <= 0.0 || -mv.z < 0.05 || distance(p, uHull.xyz) < uHull.w + 0.02) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;
const FRAG = /* glsl */ `
precision highp float;
varying vec3 vSky;
varying vec3 vLamp;
varying vec3 vUp;
varying float vViewZ;
varying float vSharp;
${DEPTH_GLSL}
void main() {
  if (vViewZ < sceneViewZ()) discard;
  vec2 c = (gl_PointCoord - 0.5) * 2.0;
  c.y = -c.y;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  float r = sqrt(r2);
  // Air under water is a mirror wherever the eye's line meets its skin at a slant (past 49 degrees:
  // the outer third of the disc) and all but clear through the middle. What the mirror shows depends
  // on which way it throws the line: up, into the bright window of sky overhead, or sideways and
  // down into water no brighter than the water round it. So a bubble is a bright crescent across
  // its top, a faint ring, and nothing in between.
  vec3 n = vec3(c, sqrt(1.0 - r2));
  vec3 thrown = vec3(2.0 * n.z * n.xy, 2.0 * n.z * n.z - 1.0);
  float up = dot(thrown, vUp);
  float mirror = mix(0.04, 1.0, smoothstep(0.5, 0.76, r));
  float sky = 0.08 + 1.75 * smoothstep(0.5, 0.86, up);
  float lit = mix(0.5, mirror * sky, vSharp);      // too small to show a crescent: a speck with the same light in it
  float rim = mix(1.0 - r2, smoothstep(1.0, 0.88, r), vSharp);
  gl_FragColor = vec4((vSky * lit + vLamp * mix(0.6, mirror, vSharp)) * rim, 1.0);
}
`;

const _p = new THREE.Vector3(), _o = new THREE.Vector3();

// hull: the snow's uHull uniform, so both keep out of the same cabin.
export function createBubbles(hull) {
  const sim = new BubbleSim();
  const geo = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(sim.pos, 3), info = new THREE.BufferAttribute(sim.info, 2);
  pos.setUsage(THREE.DynamicDrawUsage); info.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', pos);
  geo.setAttribute('aInfo', info);
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: { ...lampUniforms(), ...depthUniforms(), uTime: W.uTime, uPx: W.uPx, uHull: hull },
    blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 11;
  points.visible = false;
  let owed = 0, turn = 0;
  return {
    points, sim,
    clear() { sim.clear(); owed = 0; points.visible = false; pos.needsUpdate = true; info.needsUpdate = true; },
    // dt: seconds gone by. air: how much of a tankful left in that time (0..1). full: how full of air the
    // tanks still are, since they gush when the vents first open. root: the sub's place in the world.
    // vents: where on the sub the air comes out ({ p, out }, in the sub's own frame).
    update(dt, air, full, root, vents) {
      if (air > 0 && vents && vents.length) {
        owed += air * PER_TANKFUL * (1 + 1.5 * Math.min(1, Math.max(0, (full - 0.85) / 0.15)));
        const n = Math.min(600, Math.floor(owed));
        owed -= n;
        for (let k = 0; k < n; k++) {
          const v = vents[turn++ % vents.length];
          _p.copy(v.p).applyMatrix4(root);
          _o.copy(v.out).transformDirection(root);
          if (_p.y > -0.05) continue;      // a vent out of the water lets its air go without a bubble
          const i = sim.spray(_p.x, _p.y, _p.z, _o.x, _o.y, _o.z);
          // let go at any moment since the last frame, not all at once
          const head = sim._r() * dt;
          for (let a = 0; a < 3; a++) sim.pos[i * 3 + a] += sim.vel[i * 3 + a] * head;
        }
      }
      const was = sim.alive;
      sim.step(dt);
      if (was || sim.alive) { pos.needsUpdate = true; info.needsUpdate = true; }
      points.visible = sim.alive > 0;
    },
  };
}
