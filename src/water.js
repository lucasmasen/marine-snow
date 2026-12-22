// State of the water and the lamps, shared by every shader that needs it.
import * as THREE from '../vendor/three.module.js';
import { NUM_LAMPS } from './shaders.js';

const vecs = (n, make) => Array.from({ length: n }, make);

export const W = {
  uLampPos: { value: vecs(NUM_LAMPS, () => new THREE.Vector3()) },
  uLampDir: { value: vecs(NUM_LAMPS, () => new THREE.Vector3(0, 0, -1)) },
  uLampCol: { value: vecs(NUM_LAMPS, () => new THREE.Vector3()) },
  uLampCone: { value: vecs(NUM_LAMPS, () => new THREE.Vector2(0.7, 0.9)) },
  uLampBack: { value: vecs(NUM_LAMPS, () => 0) },      // how far behind its glass the edges of each beam would meet: the glass is a disc, not a point
  uExt: { value: new THREE.Vector3(0.4, 0.1, 0.07) },
  uAbs: { value: new THREE.Vector3(0.36, 0.06, 0.03) },
  uScat: { value: 0.04 },
  uAmbE: { value: new THREE.Vector3() },
  uKd: { value: new THREE.Vector3() },      // how fast daylight fades with depth here
  // the water's own glow along a line of sight, as the water pass draws it (the renderer sets these each frame)
  uEd: { value: new THREE.Vector3() },      // sunlight reaching the camera's depth
  uSunDir: { value: new THREE.Vector3(0.3, 0.9, 0.2).normalize() },
  uRays: { value: 0 }, uMarch: { value: 30 }, uSteps: { value: 10 },
  uBounce: { value: new THREE.Vector3() }, // lamp light coming back off the seabed and out of the lit water
  uBounceDir: { value: new THREE.Vector3(0, -1, 0) }, // which way the lit patch of seabed lies from the sub
  uExpose: { value: 1 },                   // the camera's exposure, for things that must not burn out
  uPx: { value: 800 },                     // how many pixels one metre covers at one metre from the camera
  tDepth: { value: null },
  uRes: { value: new THREE.Vector2(1, 1) },
  uNearFar: { value: new THREE.Vector2(0.1, 3000) },
  uTime: { value: 0 },
  uCaus: { value: new THREE.Vector4() },   // xy = sideways shift of sunlight per metre down, z = time, w = strength
};

export const lampUniforms = () => ({
  uLampPos: W.uLampPos, uLampDir: W.uLampDir, uLampCol: W.uLampCol, uLampCone: W.uLampCone, uLampBack: W.uLampBack,
  uExt: W.uExt, uAbs: W.uAbs, uScat: W.uScat, uAmbE: W.uAmbE,
});
// For the water pass, and for whatever is drawn after it and has to put back the glow in front of itself (VEIL_GLSL).
export const veilUniforms = () => ({ uEd: W.uEd, uKd: W.uKd, uSunDir: W.uSunDir, uRays: W.uRays, uMarch: W.uMarch, uSteps: W.uSteps });
export const depthUniforms = () => ({ tDepth: W.tDepth, uRes: W.uRes, uNearFar: W.uNearFar });

const DAPPLE_GLSL = /* glsl */ `
#ifdef STANDARD
float sunDapple() {
  if (uCaus.w <= 0.0) return 1.0;
  vec3 wp = cameraPosition - vViewPosition * mat3(viewMatrix);
  float d = max(-wp.y, 0.0);
  vec2 q = (wp.xz + uCaus.xy * d) * 2.6;
  float t = uCaus.z * 1.5;
  float v = sin(q.x * 1.7 + t * 0.8 + sin(q.y * 1.3 + t * 0.5) * 1.5);
  v += sin(q.y * 2.1 - t * 0.6 + sin(q.x * 1.1 - t * 0.4) * 1.7);
  v += sin((q.x + q.y) * 1.3 + t * 0.7 + sin((q.x - q.y) * 0.9) * 1.2);
  v = v / 3.0 * 0.5 + 0.5;
  return mix(1.0, 0.3 + v * v * v * 4.2, uCaus.w * exp(-d * 0.07));
}
#endif
`;

// three.js lights assume air. Make every spot light lose energy to the water on its way out.
let installed = false;
export function installWaterLighting() {
  if (installed) return;
  installed = true;
  const key = 'light.color *= getDistanceAttenuation( lightDistance, spotLight.distance, spotLight.decay );';
  const src = THREE.ShaderChunk.lights_pars_begin;
  if (!src.includes(key)) { console.warn('water lighting patch did not apply'); return; }
  // Sunlight comes through a moving surface: near the top it falls on things as a shifting dapple.
  const dkey = 'light.color = directionalLight.color;';
  if (!src.includes(dkey)) console.warn('sun dapple patch did not apply');
  THREE.ShaderChunk.lights_pars_begin = 'uniform vec3 uWaterExt;\nuniform vec4 uCaus;\n' + DAPPLE_GLSL
    + src.replace(key, key + '\n\t\t\tlight.color *= exp( - uWaterExt * lightDistance );')
      .replace(dkey, dkey + '\n\t\t#ifdef STANDARD\n\t\tlight.color *= sunDapple();\n\t\t#endif');
}

// Hook a lit material up to the shared water state. Chain-safe with other onBeforeCompile hooks.
export function waterize(material, extra) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterExt = W.uExt;
    shader.uniforms.uCaus = W.uCaus;
    if (extra) extra(shader);
  };
  if (extra) material.customProgramCacheKey = () => extra.cacheKey || extra.toString();
  return material;
}

export function lit(params) { return waterize(new THREE.MeshStandardMaterial(params)); }
