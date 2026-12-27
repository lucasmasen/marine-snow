// Marine snow: the slow fall of dead plankton and mucus that feeds the deep sea. Every flake
// is lit by the lamps and by what is left of the sun, so the beams are full of it.
import * as THREE from '../vendor/three.module.js';
import { lampUniforms, depthUniforms, W } from './water.js';
import { SNOW_VERT, SNOW_FRAG } from './shaders.js';
import { rng } from './noise.js';

export function createSnow(count = 30000, box = 11, seed = 7) {
  const r = rng(seed);
  const seeds = new Float32Array(count * 4), pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    seeds[i * 4] = pos[i * 3] = r(); seeds[i * 4 + 1] = pos[i * 3 + 1] = r(); seeds[i * 4 + 2] = pos[i * 3 + 2] = r();
    seeds[i * 4 + 3] = r();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  const mat = new THREE.ShaderMaterial({
    vertexShader: SNOW_VERT, fragmentShader: SNOW_FRAG,
    uniforms: {
      ...lampUniforms(), ...depthUniforms(),
      uCamPos: { value: new THREE.Vector3() }, uBox: { value: box }, uTime: W.uTime,
      uPx: W.uPx, uDensity: { value: 1 }, uFlow: { value: new THREE.Vector3() },
      uSpark: { value: 0 }, uExpose: W.uExpose, uStreak: { value: 0 },
      uWake: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, uWakeAt: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 1, 1)) },      // (rush.js)
      uHull: { value: new THREE.Vector4(0, 1e6, 0, 0) },      // set each frame from where the sub is
    },
    blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 10;
  return points;
}
