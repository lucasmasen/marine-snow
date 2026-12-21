// State of the water and the lamps, shared by every shader that needs it.
import * as THREE from '../vendor/three.module.js';
import { NUM_LAMPS } from './shaders.js';

const vecs = (n, make) => Array.from({ length: n }, make);

export const W = {
  uLampPos: { value: vecs(NUM_LAMPS, () => new THREE.Vector3()) },
  uLampDir: { value: vecs(NUM_LAMPS, () => new THREE.Vector3(0, 0, -1)) },
  uLampCol: { value: vecs(NUM_LAMPS, () => new THREE.Vector3()) },
  uLampCone: { value: vecs(NUM_LAMPS, () => new THREE.Vector2(0.7, 0.9)) },
  uExt: { value: new THREE.Vector3(0.4, 0.1, 0.07) },
  uAbs: { value: new THREE.Vector3(0.36, 0.06, 0.03) },
  uScat: { value: 0.04 },
  uAmbE: { value: new THREE.Vector3() },
  tDepth: { value: null },
  uRes: { value: new THREE.Vector2(1, 1) },
  uNearFar: { value: new THREE.Vector2(0.1, 3000) },
  uTime: { value: 0 },
};

export const lampUniforms = () => ({
  uLampPos: W.uLampPos, uLampDir: W.uLampDir, uLampCol: W.uLampCol, uLampCone: W.uLampCone,
  uExt: W.uExt, uAbs: W.uAbs, uScat: W.uScat, uAmbE: W.uAmbE,
});
export const depthUniforms = () => ({ tDepth: W.tDepth, uRes: W.uRes, uNearFar: W.uNearFar });

// three.js lights assume air. Make every spot light lose energy to the water on its way out.
let installed = false;
export function installWaterLighting() {
  if (installed) return;
  installed = true;
  const key = 'light.color *= getDistanceAttenuation( lightDistance, spotLight.distance, spotLight.decay );';
  const src = THREE.ShaderChunk.lights_pars_begin;
  if (!src.includes(key)) { console.warn('water lighting patch did not apply'); return; }
  THREE.ShaderChunk.lights_pars_begin = 'uniform vec3 uWaterExt;\n'
    + src.replace(key, key + '\n\t\t\tlight.color *= exp( - uWaterExt * lightDistance );');
}

// Hook a lit material up to the shared water state. Chain-safe with other onBeforeCompile hooks.
export function waterize(material, extra) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterExt = W.uExt;
    if (extra) extra(shader);
  };
  if (extra) material.customProgramCacheKey = () => extra.cacheKey || extra.toString();
  return material;
}

export function lit(params) { return waterize(new THREE.MeshStandardMaterial(params)); }
