// Where the animals are: seafloor life is scattered chunk by chunk from a fixed random seed,
// midwater life drifts in around the sub according to depth.
import * as THREE from '../vendor/three.module.js';
import { waterize, W, lampUniforms, depthUniforms, veilUniforms } from './water.js';
import { LAMP_GLSL, DEPTH_GLSL, VEIL_GLSL } from './shaders.js';
import * as C from './creatures.js';
import { NOISE3_GLSL } from './targets.js';
import { hash2, rng, gnoise } from './noise.js';
import { CHUNK } from './terrain.js';

// How the mud lies on a block of rock (the numbers the rock look below is drawn with).
// `up` is how squarely a face looks at the surface: 1 level, 0 a wall.
export const ROCK_MUD = {
  lies: [0.25, 0.8],       // up: below the first nothing stays on the face; from the second the film is whole
  film: [0.1, 0.36],       // how much of the rock a film hides, where it is thinnest and where it is thickest
  level: [0.8, 0.97],      // up: a drift needs a face this near level to build on
  driftPerMetre: 1.9,      // drifts come about this many to the metre: patches a few hand widths across
  drift: [0.54, 0.61],     // the share of level rock under a drift: the top of this band and above, of a noise that averages 0.5
  thick: 0.94,             // how much of the rock a drift hides
  proud: 0.004,            // m a drift stands above the rock round it
};
// How much of the rock is hidden at a spot: `up` as above, `fine` and `broad` 0 to 1 (the patchiness of
// the film, and where the drifts are). The same sum the shader does.
export function rockMud(up, fine = 0.5, broad = 0.5) {
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const M = ROCK_MUD;
  const film = ss(M.lies[0], M.lies[1], up) * (M.film[0] + (M.film[1] - M.film[0]) * ss(0.3, 0.7, fine));
  const drift = ss(M.drift[0], M.drift[1], broad) * ss(M.level[0], M.level[1], up);
  return Math.max(film, drift * M.thick);
}

// ---- materials -----------------------------------------------------------------------------
// Lit material for seafloor animals; tall soft ones lean and sway in the current.
// pores: cells per metre of a sponge's sieve of dark pores; 0 for everything that is not a sponge.
// lights: how bright an animal's light organs are, for a mesh that marks them with aSpot (see lampfish).
// Each organ is drawn as a small pale disc facing the camera. The glow is far too weak to see beside lamp
// light, so it only comes up as the eye opens to the dark. In the dark a disc is never drawn smaller than 1.6
// pixels across, and what it gains in size it loses in strength, so a far one is a faint point, not a blob.
// Under the lamps it stays its true size, or it would paint the belly's shadow over the bright flank.
// rock: the mesh is a block of the canyon wall, not an animal (see the rock look below).
function fleshMaterial({ sway = 0, fish = 0, rough = 0.6, side = THREE.FrontSide, pores = 0, lights = 0, rock = false } = {}) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: 0, side });
  const hook = (shader) => {
    shader.uniforms.uTime = W.uTime;
    if (lights) { shader.uniforms.uExpose = W.uExpose; shader.uniforms.uPx = W.uPx; }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;${pores ? '\nvarying vec3 vPore;' : ''}${rock ? '\nvarying vec3 vRockP;\nvarying vec3 vRockN;\nvarying float vRockSeed;' : ''}${lights ? '\nuniform float uPx, uExpose;\nattribute vec3 aSpot;\nvarying vec3 vSpot;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float lifePh = instanceMatrix[3].x * 1.31 + instanceMatrix[3].z * 1.73;
        #else
          float lifePh = modelMatrix[3].x * 1.31 + modelMatrix[3].z * 1.73;
        #endif
        ${pores ? `vPore = position * ${pores.toFixed(1)};` : ''}
        ${rock ? `// where the point is on the block's own axes, in metres, so the rock's grain is the same size on a cobble and on a slab
        #ifdef USE_INSTANCING
          vRockP = position * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          vRockSeed = fract(dot(instanceMatrix[3].xyz + vec3(0.0, modelMatrix[3].y, 0.0), vec3(0.7310, 0.3770, 0.5130))) * 40.0;      // (where it is in the world: its mesh hangs at the site's depth)
        #else
          vRockP = position; vRockSeed = 0.0;
        #endif
        vRockN = normal;` : ''}
        ${sway ? `float lifeBend = transformed.y * transformed.y * ${sway.toFixed(4)};
        transformed.x += sin(uTime * 0.7 + lifePh) * lifeBend;
        transformed.z += cos(uTime * 0.55 + lifePh * 1.3) * lifeBend;` : ''}
        ${fish ? `float lifeTail = max(0.0, transformed.z + ${(fish * 0.2).toFixed(4)}) / ${fish.toFixed(4)};
        transformed.x += sin(uTime * 3.2 + lifePh - transformed.z * ${(5 / fish).toFixed(3)}) * lifeTail * lifeTail * ${(fish * 0.16).toFixed(4)};` : ''}
        ${lights ? `vSpot = vec3(0.0, 1.0, 0.0);      // x: 1 on a light organ. y: the share of its strength left once it is spread over more of the screen. z: 0 at its middle, 1 at its rim
        if (aSpot.z > 0.0) {
          #ifdef USE_INSTANCING
            mat4 spotMV = modelViewMatrix * instanceMatrix;
          #else
            mat4 spotMV = modelViewMatrix;
          #endif
          float spotFar = max(-(spotMV * vec4(transformed, 1.0)).z, 0.05);
          float spotGrow = mix(1.0, max(1.0, 0.8 * spotFar / (uPx * aSpot.z)), smoothstep(150.0, 4000.0, uExpose));
          float spotR = aSpot.z * spotGrow;
          transformed += transpose(mat3(spotMV)) * vec3(aSpot.xy * spotR, min(spotR, 0.003));
          vSpot = vec3(1.0, 1.0 / (spotGrow * spotGrow), length(aSpot.xy));
        }` : ''}`);
    if (lights) shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uExpose;\nvarying vec3 vSpot;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.855, 0.939, 1.0), vec3(0.332, 0.539, 0.73), vSpot.z), vSpot.x * vSpot.y);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec3 own = vec3(0.05, 0.35, 1.0) * (${lights.toFixed(5)} * vSpot.x * vSpot.y * smoothstep(150.0, 4000.0, uExpose));
          own /= 1.0 + 0.6 * own.b * uExpose;       // its own light stays blue, never white
          totalEmissiveRadiance += own;
        }`);
    // A sponge's wall is a sieve. Its pores are dark, uneven in size and in spacing, and too fine to
    // see from far off. They are dots scattered through space and cut by the surface, on a grid turned
    // away from the body's own axes so that no rows show.
    if (pores) shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vPore;
        float spongePores(vec3 q) {
          vec3 pc = floor(q);
          vec3 ph = fract(sin(vec3(dot(pc, vec3(127.1, 311.7, 74.7)), dot(pc, vec3(269.5, 183.3, 246.1)), dot(pc, vec3(113.5, 271.9, 124.6)))) * 43758.5453);
          float pr = 0.14 + 0.2 * ph.x * ph.x;      // most pores are small, a few are wide
          return (1.0 - smoothstep(pr * 0.55, pr, length(fract(q) - 0.5 - (ph - 0.5) * (0.9 - 2.0 * pr)))) * step(0.22, ph.y);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 pq = mat3(0.80, 0.36, -0.48, -0.60, 0.48, -0.64, 0.0, 0.8, 0.6) * vPore;
          float pw = length(fwidth(vPore));
          float pore = spongePores(pq) * clamp(1.7 - 2.4 * pw, 0.0, 1.0);
          pore = max(pore, 0.6 * spongePores(pq.zxy * 2.3 + 7.3) * clamp(1.7 - 5.5 * pw, 0.0, 1.0));
          diffuseColor.rgb *= 1.0 - 0.62 * pore;
        }`);
    // Rock from the canyon wall: bedded mudstone. Seen from the side, each bed is its own shade, a few
    // of them sandy, with a dark line where one lies on the next. It breaks along two sets of flat
    // joints that stand across the bedding, so a crack is a nearly straight line: most joints are not
    // open at all, and an open one stops where the beds change. Patches of it are riddled with the
    // round holes that boring clams leave in soft rock. The mud that rains down lies on whatever faces
    // up, whichever way the block came to rest. All of it is worked out from where the point is on the
    // block, and each mark fades out once it is finer than a pixel. (The first cracks were the contour
    // lines of a noise: closed loops of even width, like the outlines on a map.)
    if (rock) shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vRockP;
        varying vec3 vRockN;
        varying float vRockSeed;
        ${NOISE3_GLSL}
        // open joints of one spacing: xy = how strongly each of the two sets shows here. A crack runs a
        // little way and dies out, and it is never the same width for long.
        vec2 rockJoints(vec2 u, float per, float open, float halfWidth, float px, float key, vec3 p) {
          vec2 a = u * per, at = floor(a + 0.5);
          vec2 off = abs(a - at) / per;
          vec2 on = step(1.0 - open, fract(sin(at * vec2(91.7, 57.3) + key) * 43758.5453));
          vec2 run = smoothstep(0.47, 0.6, vec2(mNoise3(p * 2.3 + at.x * 3.7), mNoise3(p * 2.3 + 9.0 + at.y * 5.3)));
          vec2 w = halfWidth * (0.35 + 1.3 * vec2(mNoise3(p * 14.0), mNoise3(p * 14.0 + 3.0)));
          return (1.0 - smoothstep(w, w + px, off)) * on * run * clamp(3.0 * halfWidth / max(px, 1e-5), 0.0, 1.0);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rkFw = length(fwidth(vRockP));
        vec3 rkP = vRockP + vRockSeed;
        float rkBig = mNoise3(rkP * 3.1);
        float rkMid = mNoise3(rkP * 9.0 + 4.1);
        float rkSide = 1.0 - smoothstep(0.5, 0.85, abs(normalize(vRockN).y));      // 0 on a bedding face, where one bed is all there is to see
        float rkBedY = (vRockP.y + (mNoise3(rkP * 2.3 + 5.1) - 0.5) * 0.03) * 9.0 + vRockSeed * 3.7;
        float rkBed = floor(rkBedY), rkBedF = rkBedY - rkBed;
        float rkBedSeen = clamp(1.5 - rkFw * 11.0, 0.0, 1.0) * rkSide;
        float rkKind = fract(sin(rkBed * 127.1 + 3.3) * 43758.5453);
        float rkPart = (1.0 - smoothstep(0.0, 0.03 + rkFw * 9.0, min(rkBedF, 1.0 - rkBedF))) * rkBedSeen * step(0.35, fract(rkKind * 7.3));
        float rkLam = mix(0.5, mNoise3(vec3(rkP.x * 2.0, vRockP.y * 150.0 + vRockSeed, rkP.z * 2.0)), clamp(1.5 - rkFw * 180.0, 0.0, 1.0) * (0.3 + 0.7 * rkSide));
        float rkGrain = mix(0.5, mNoise3(rkP * 210.0), clamp(1.5 - rkFw * 250.0, 0.0, 1.0));
        vec3 rkW = rkP + 0.05 * (vec3(mNoise3(rkP * 4.0), 0.0, mNoise3(rkP * 4.0 + 7.7)) - vec3(0.5, 0.0, 0.5))
          + 0.008 * (vec3(mNoise3(rkP * 31.0), 0.0, mNoise3(rkP * 31.0 + 5.5)) - vec3(0.5, 0.0, 0.5));
        vec2 rkU = vec2(dot(rkW.xz, vec2(0.94, 0.34)), dot(rkW.xz, vec2(-0.26, 0.966)));
        vec2 rkWide = rockJoints(rkU, 3.1, 0.4, 0.0019, rkFw, floor(rkBedY / 3.3) * 13.1, rkP);
        vec2 rkHair = rockJoints(rkU + 0.07, 8.3, 0.22, 0.0008, rkFw, rkBed * 7.7 + 3.0, rkP + 4.0);
        float rkCrack = max(max(rkWide.x, rkWide.y), 0.6 * max(rkHair.x, rkHair.y));
        // borings: round holes a centimetre or two across, crowded in some places and absent in most
        vec3 rkQ = mat3(0.80, 0.36, -0.48, -0.60, 0.48, -0.64, 0.0, 0.8, 0.6) * (rkP * 26.0);
        vec3 rkC = floor(rkQ);
        vec3 rkH = fract(sin(vec3(dot(rkC, vec3(127.1, 311.7, 74.7)), dot(rkC, vec3(269.5, 183.3, 246.1)), dot(rkC, vec3(113.5, 271.9, 124.6)))) * 43758.5453);
        float rkR = 0.12 + 0.17 * rkH.x;
        float rkBore = (1.0 - smoothstep(rkR * 0.6, rkR, length(fract(rkQ) - 0.5 - (rkH - 0.5) * (0.9 - 2.0 * rkR))))
          * step(mix(0.985, 0.5, smoothstep(0.5, 0.72, mNoise3(rkP * 1.7 + 2.0))), rkH.y) * (0.55 + 0.4 * rkH.z) * clamp(1.6 - rkFw * 55.0, 0.0, 1.0);
        vec3 rkCol = diffuseColor.rgb * (0.78 + 0.44 * (rkBig * 0.6 + rkMid * 0.4));
        rkCol *= mix(1.0, mix(0.7, 1.26, rkKind), rkBedSeen);
        rkCol = mix(rkCol, rkCol * vec3(1.14, 1.04, 0.84), smoothstep(0.62, 0.9, rkKind) * rkBedSeen);
        rkCol *= (0.88 + 0.24 * rkLam) * (0.9 + 0.2 * rkGrain);
        rkCol *= (1.0 - 0.4 * rkPart) * (1.0 - 0.7 * rkCrack) * (1.0 - 0.9 * rkBore);
        // The mud. It does not lie as an even coat. A film of it dusts whatever faces up, thin enough for
        // the rock to show through, beds, cracks and borings and all. It only builds up to hide the rock
        // in drifts, patches a few hand widths across on the level parts, and the current keeps every
        // edge and hump swept. The mud is the seabed's own: mottled, never one flat shade. (It used to
        // cover the whole top of a block, edge to edge, in one smooth pale colour, and a slab lying
        // bedding face up was a bar of soap.)
        float rkUp = inverseTransformDirection(normalize(vNormal), viewMatrix).y;
        float rkLie = smoothstep(${ROCK_MUD.lies[0].toFixed(2)}, ${ROCK_MUD.lies[1].toFixed(2)}, rkUp + (rkMid - 0.5) * 0.2);
        float rkFilm = rkLie * mix(${ROCK_MUD.film[0].toFixed(2)}, ${ROCK_MUD.film[1].toFixed(2)}, smoothstep(0.3, 0.7, mNoise3(rkP * 6.0 + 2.0)));
        float rkDriftAt = mNoise3(rkP * ${ROCK_MUD.driftPerMetre.toFixed(1)} + 11.0) * 0.7 + rkBig * 0.2 + rkMid * 0.1 + (mNoise3(rkP * 15.0 + 3.0) - 0.5) * 0.07;
        float rkDrift = smoothstep(${ROCK_MUD.drift[0].toFixed(2)}, ${ROCK_MUD.drift[1].toFixed(2)}, rkDriftAt) * smoothstep(${ROCK_MUD.level[0].toFixed(2)}, ${ROCK_MUD.level[1].toFixed(2)}, rkUp);
        float rkDust = max(rkFilm, rkDrift * ${ROCK_MUD.thick.toFixed(2)});
        float rkMottle = mix(0.5, mNoise3(rkP * 27.0 + 6.0) * 0.6 + mNoise3(rkP * 71.0 + 1.0) * 0.4, clamp(1.5 - rkFw * 60.0, 0.0, 1.0));
        rkCol = mix(rkCol, vec3(0.36, 0.34, 0.26) * (0.68 + 0.64 * (rkMottle * 0.65 + rkMid * 0.35)) * (0.9 + 0.2 * rkGrain), rkDust);
        diffuseColor.rgb = rkCol;
        // how far each mark is cut into the face, metres: the lamps pick out its edges. A drift stands a
        // few millimetres proud of the rock it lies on, and its own surface is not smooth either.
        float rkDeep = (0.004 * rkCrack + 0.0015 * rkPart + 0.006 * rkBore - 0.0012 * (rkLam - 0.5)) * (1.0 - 0.9 * rkDust)
          - ${ROCK_MUD.proud.toFixed(4)} * rkDrift - 0.0012 * (rkMottle - 0.5) * rkDust;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 rkDx = dFdx(-vViewPosition), rkDy = dFdy(-vViewPosition);
          vec3 rkR1 = cross(rkDy, normal), rkR2 = cross(normal, rkDx);
          float rkDet = dot(rkDx, rkR1);
          vec3 rkGrad = sign(rkDet) * (dFdx(-rkDeep) * rkR1 + dFdy(-rkDeep) * rkR2);
          normal = normalize(abs(rkDet) * normal - rkGrad);
        }`);
  };
  hook.cacheKey = `flesh-${sway}-${fish}-${pores}-${lights}-${rock ? 'rock4' : ''}`;
  return waterize(mat, hook);
}

const JELLY_VERT = /* glsl */ `
attribute vec3 aAnim;
attribute float aHang;      // metres up to the point a hanging part grows from; 0 for everything else
attribute float aFlap;      // a fin: metres out along it from where it joins the body, signed by its side (x); 0 for everything else
uniform float uTime, uPhase, uPulse, uSway;
attribute vec4 aThread;     // a thread: the way out from its middle line, and how far out, metres; 0 for everything else
attribute float aSheer;     // tissue so thin the water shows through it: how much of it, 0 to 1; 0 for everything else
uniform vec2 uFlap;         // how far a fin swings, radians, and how fast it beats, radians a second
uniform vec2 uRes;
varying vec3 vWorld, vNrm, vCol, vLocal, vEyeL, vRest, vVeil;
varying float vViewZ, vKind, vBeat, vRow, vThin;
${LAMP_GLSL}
${VEIL_GLSL}
void main() {
  vec3 p = position;
  vRest = position;      // where this is on the animal at rest: what is stuck to it stays put as it moves
  float beat = sin(uTime * uPulse + uPhase);
  float sq = 1.0 - aAnim.x * (0.15 * beat + 0.05);
  p.xz *= sq;
  p.y += aAnim.x * 0.06 * beat * length(position.xz);
  float s = aAnim.y * aAnim.y;
  float hy = position.y + aHang;      // a hanging part sways with its root, not with its own height
  p.x += s * sin(uTime * 0.9 + uPhase + hy * 5.0) * uSway;
  p.z += s * cos(uTime * 0.7 + uPhase * 1.7 + hy * 4.0) * uSway;
  p.y += s * beat * uSway * 0.4;
  // A fin beats about the line it grows from, fore and aft (z), and draws in a little as it swings. The
  // beat runs out along it, so the tip is always a little behind the root: it is a flap of skin, not a board.
  float fa = uFlap.x * sin(uTime * uFlap.y + uPhase * 1.3 - abs(aFlap) * 20.0);
  p.z += abs(aFlap) * sin(fa);
  p.x -= aFlap * (1.0 - cos(fa));
  // A thread finer than a pixel is drawn as a row of dots. From where it would be, draw it a pixel and a
  // half wide and as much fainter as it is wider: it thins away with distance and never breaks up.
  vThin = 1.0 - aSheer;
  if (aThread.w > 0.0) {
    float size = length(modelMatrix[0].xyz);
    float px = -(viewMatrix * modelMatrix * vec4(p, 1.0)).z * 2.0 / (projectionMatrix[1][1] * uRes.y);      // metres to a pixel, out where it is
    float r = max(aThread.w * size, 0.8 * px);
    p += aThread.xyz * (r / size - aThread.w);
    vThin = aThread.w * size / r;
  }
  vec4 w = modelMatrix * vec4(p, 1.0);
  vWorld = w.xyz;
  vLocal = p;
  vEyeL = (cameraPosition - modelMatrix[3].xyz) * mat3(modelMatrix) / dot(modelMatrix[0].xyz, modelMatrix[0].xyz);      // the eye, in the animal's own frame
  vNrm = normalize(mat3(modelMatrix) * normal);
  vCol = color;
  vKind = aAnim.z;
  vRow = aAnim.y;
  vBeat = beat;
  vec4 mv = viewMatrix * w;
  vViewZ = mv.z;
  // The water between the eye and here glows, in daylight and in the lamps. These animals are drawn after
  // the water, over it, so they have to carry that glow themselves (see the end of the other shader). It
  // changes slowly across an animal, so it is worked out here, at each corner, and not for every pixel.
  vec3 toHere = w.xyz - cameraPosition;
  float away = max(length(toHere), 1e-4);
  vVeil = seaVeil(toHere / away, away) + lampVeil(cameraPosition, toHere / away, away, 0.5);
  gl_Position = projectionMatrix * mv;
}`;
const JELLY_FRAG = /* glsl */ `
precision highp float;
uniform float uTime, uOpacity, uGlow, uGlowBody, uPhase, uExpose;
uniform vec3 uGlowCol, uHollow;
varying vec3 vWorld, vNrm, vCol, vLocal, vEyeL, vRest, vVeil;
varying float vViewZ, vKind, vBeat, vRow, vThin;
${LAMP_GLSL}
${DEPTH_GLSL}
${NOISE3_GLSL}
vec3 rainbow(float t) { return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67))); }
void main() {
  if (vViewZ < sceneViewZ()) discard;
  vec3 v = cameraPosition - vWorld;
  float dist = length(v);
  v /= dist;
  vec3 n = normalize(vNrm);
  float ndv = abs(dot(n, v));
  float fres = pow(max(1.0 - ndv, 0.0), 2.2);      // never a negative base: that is a NaN pixel, and bloom spreads it
  // beside the beams there is still light: what leaks from the lamp housings and comes back off the hull
  vec3 spill = vec3(0.0);
  for (int i = 0; i < NL; i++) { vec3 L = vWorld - uLampPos[i]; spill += uLampCol[i] * exp(-uExt * length(L)) / (dot(L, L) + 0.6); }
  vec3 e = lampE(vWorld) + spill * 0.1 + uAmbE * 0.3;
  // a camera exposed for black water burns out anything pale that drifts into the lamps. The eye stops
  // down for it instead: hold the light back as a whole, so the animal keeps its shading and its colour
  e /= 1.0 + 0.5 * max(e.r, max(e.g, e.b)) * uExpose;
  // a thin veil of mucus scatters far less light than a solid bell
  vec3 col = vCol * e * (mix(0.06, 0.4, uOpacity) + 0.5 * fres) * min(1.0, uOpacity * 2.2);
  float a = uOpacity * (0.22 + 0.78 * fres);
  if (vKind > 0.5 && vKind < 1.5) {
    // a comb at rest is a faint pale bar. As the beat runs down its row it tips into the lamps and throws
    // the light back split into colour, and which colour depends on the angle it is seen from
    float w = vRow * 26.0 - uTime * 4.5 + uPhase;
    float flash = pow(0.5 + 0.5 * sin(w), 3.0);
    vec3 hue = rainbow(w * 0.11 + ndv * 0.8 + uPhase + (vWorld.x + vWorld.y + vWorld.z) * 22.0);
    float near = dot(n, v) > 0.0 ? 1.0 : 0.3;      // combs on the far side show through the body, dimmed
    col = (vec3(0.5, 0.56, 0.6) * 0.04 + mix(vec3(0.75), hue, 0.8) * flash * 0.44) * e * near;
    a = (0.18 + 0.7 * flash) * near;
  }
  if (vKind > 2.5 && vKind < 3.5) {
    // solid, pigmented flesh inside a clear animal (a stomach): lit like a surface, and it hides what is behind it
    col = vCol * e * (0.2 + 0.5 * ndv);
    a = 0.94;
  }
  if (vKind > 3.5 && vKind < 5.5) {
    // clear jelly: nothing to see face-on, a bright line where the eye looks along its surface
    col = vCol * e * (0.025 + 0.55 * fres);
    a = uOpacity * (0.05 + 0.85 * fres);
  }
  if (vKind > 4.5 && vKind < 5.5) {
    // jelly dyed right through: the near wall only, deep colour face-on, paler where the eye skims it, and wet
    if (dot(n, v) < 0.0) discard;
    // Two more of the same. 5.2 is a thick bell, which lets little through. 4.8 is the roof of the hollow
    // under one, mostly seen through the bell's own near wall, where shading would draw a second bell
    // inside the first. Neither shines: on a broad smooth dome the two lamps come back as two pale spots
    // side by side, and a bell with a pair of eyes is not a jellyfish.
    float skin = step(4.9, vKind), thick = step(5.1, vKind);
    float wet = 0.0;
    for (int i = 0; i < NL; i++) wet += pow(max(dot(n, normalize(normalize(uLampPos[i] - vWorld) + v)), 0.0), 120.0);
    col = vCol * e * (mix(0.17, 0.1 + 0.16 * ndv, skin) + 0.5 * fres * skin) + e * wet * 0.075 * skin * (1.0 - thick);
    a = mix(0.6, 0.82, thick) + mix(0.32, 0.14, thick) * fres * skin;
  }
  if (vKind > 5.3 && vKind < 5.5) {
    // A solid body of jelly dyed right through (the comb jelly). Light goes into it and comes back out
    // from as deep as the dye lets it, so what shows is how much jelly the eye is looking through: rose
    // and half clear where it is thin, round the rim and in the lobes; blood red where it is thick; and
    // darkest where the stomach stands in the way, which is what the animal is named for. (Shaded as a
    // skin it was a red plastic capsule, brightest round its outline.)
    float through = ndv * mix(0.16, 1.0, smoothstep(0.02, 0.092, vRest.y));
    float full = 1.0 - exp(-3.0 * through);
    vec3 bellyR = vec3(0.021, 0.04, 0.012);
    vec3 ro = (vEyeL - vec3(0.0, 0.086, 0.0)) / bellyR, rd = normalize((vLocal - vEyeL) / bellyR);
    float belly = 1.0 - smoothstep(0.55, 1.5, length(ro - dot(ro, rd) * rd));
    vec3 dye = mix(vec3(0.8, 0.1, 0.1), vec3(0.42, 0.008, 0.017), full);
    dye = mix(dye, vec3(0.16, 0.003, 0.008), belly * 0.85);
    dye *= mix(1.0, clamp(vCol.r / 0.479, 0.0, 1.6), 0.8);      // the canals under the comb rows, and the paler lip
    float wet = 0.0;
    for (int i = 0; i < NL; i++) wet += pow(max(dot(n, normalize(normalize(uLampPos[i] - vWorld) + v)), 0.0), 420.0);
    col = dye * e * (0.05 + 0.3 * full) + e * wet * 0.1;
    a = max(0.08 + 0.78 * full + 0.12 * fres, 0.9 * belly);
  }
  if (vKind > 5.5 && vKind < 6.5) {
    // skin: solid, so only the side that faces the eye is drawn. Soft at the edges, where light comes through, and wet
    if (dot(n, v) < 0.0) discard;
    // An animal with a hollow under it (a cloak): looking up through the open hem, the lining is in the way
    // of everything above. uHollow = the hem's height, its radius, and how much it pulses.
    if (uHollow.y > 0.0 && vEyeL.y < uHollow.x && vLocal.y > uHollow.x) {
      vec2 through = mix(vEyeL.xz, vLocal.xz, (uHollow.x - vEyeL.y) / (vLocal.y - vEyeL.y));
      float hem = uHollow.y * (1.0 - uHollow.z * (0.15 * vBeat + 0.05));
      if (dot(through, through) < hem * hem) discard;
    }
    float wet = 0.0;
    for (int i = 0; i < NL; i++) wet += pow(max(dot(n, normalize(normalize(uLampPos[i] - vWorld) + v)), 0.0), 70.0);
    col = vCol * e * (0.14 + 0.42 * ndv + 0.26 * fres) + e * wet * 0.012;
    a = 0.97;
  }
  if (vKind > 6.5 && vKind < 7.5) {
    // the lining of a hollow: seen only from inside it, and dull
    if (dot(n, v) > 0.0) discard;
    col = vCol * e * (0.12 + 0.3 * ndv);
    a = 0.97;
  }
  if (vKind > 7.5) {
    // A veil of mucus. It has no skin to shine and no clean edge: it shows as cloud where the stuff lies
    // thick, as threads where it has been pulled into strings, and by the snow that has stuck to it,
    // which is what a house is for. All of it is worked out from where the point is on the veil, so it
    // is as fine at arm's length as from across the beam.
    vec3 q = vRest;
    float fw = length(fwidth(q));      // metres of veil to a pixel
    float lie = 0.6 * mNoise3(q * 4.0 + 11.0) + 0.4 * mNoise3(q * 11.0 + 3.0);      // where it lies thick
    float cloud = smoothstep(0.4, 0.82, lie);
    float pull = mNoise3(vec3(q.x * 13.0, q.y * 4.5, q.z * 13.0) + 5.0) + 0.3 * mNoise3(q * 34.0);
    float thread = (1.0 - smoothstep(0.0, 0.03 + fw * 22.0, abs(pull - 0.66))) * clamp(1.6 - fw * 110.0, 0.25, 1.0);
    float veil = (0.03 + 0.4 * cloud + 0.55 * thread * (0.3 + 0.7 * cloud)) * (0.3 + 2.2 * vCol.b);
    // flecks of snow of every size up to a few millimetres, each where it happened to land, most of
    // them where the mucus is thickest; and here and there a clot of them
    vec3 g1 = q * 60.0, c1 = floor(g1), g2 = q * 19.0 + 9.0, c2 = floor(g2);
    float h1 = mHash3(c1 + 17.0), h2 = mHash3(c1 + 41.0), h3 = mHash3(c1 + 73.0);
    float rad = 0.07 + 0.2 * h2 * h2;
    float fleck = step(0.9 - 0.22 * cloud, h1) * (0.35 + 0.65 * h3) * clamp(rad / (fw * 60.0), 0.0, 1.0)
      * (1.0 - smoothstep(rad * 0.4, rad + fw * 60.0, length(fract(g1) - 0.5 - 0.5 * (vec3(h2, h3, fract(h1 * 7.3)) - 0.5))));
    float k2 = mHash3(c2 + 5.0);
    float clot = step(0.9, k2) * (1.0 - smoothstep(0.04, 0.3, length(fract(g2) - 0.5 - 0.3 * (vec3(fract(k2 * 5.1), fract(k2 * 9.7), fract(k2 * 13.3)) - 0.5))));
    float stuck = fleck + 0.6 * clot * (0.4 + 0.6 * mNoise3(q * 150.0));
    // It is a loose web, not a film: where the eye skims it there is a little more of it in the way, and
    // then it frays out into the water with no outline at all
    float along = (1.0 + 0.6 * fres) * (1.0 - 0.9 * smoothstep(0.4, 0.95, fres));
    col = vec3(0.62, 0.74, 0.8) * e * (0.13 * veil + 0.13 * stuck) * along;
    a = clamp((0.3 * veil + 0.5 * stuck) * along, 0.0, 0.9);
  }
  float own = uGlow * (0.25 + fres);
  bool organ = vKind > 1.5 && vKind < 2.5;
  if (organ) own += 0.5 * (0.6 + 0.4 * vBeat);      // light organs that are always lit
  vec3 glow = uGlowCol * own;
  float lit = max(glow.r, max(glow.g, glow.b)) * uExpose;
  glow /= 1.0 + 0.6 * lit;      // its own light stays blue, never white
  // Held down that hard, an animal alight would be one flat patch of blue. Light made in a skin is seen
  // brightest where the eye looks along the skin, at the rim. And an animal whose light is in a few
  // organs (uGlowBody under 1) shows the rest of itself only by what they throw on it.
  if (!organ) glow *= mix(1.0, 0.16 + 0.84 * fres, lit / (lit + 3.0)) * uGlowBody;
  col += glow;
  col *= exp(-uExt * dist);
  // Whatever of the water behind it this hides, it hides the far part of: the glow of the water in front
  // of it is still there. Without this an animal out of reach of the lamps was a black cut-out in their
  // haze, and one in daylight was as dark at twenty-five metres as at three: it never faded into the sea.
  col += clamp(a, 0.0, 1.0) * vVeil;
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0)) * vThin;      // a thread drawn wider than it is covers that much less of each pixel
}`;

function jellyMaterial(opts) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: JELLY_VERT, fragmentShader: JELLY_FRAG, vertexColors: true,
    uniforms: {
      ...lampUniforms(), ...depthUniforms(), ...veilUniforms(), uTime: W.uTime, uExpose: W.uExpose,
      uPhase: { value: opts.phase || 0 }, uPulse: { value: opts.pulse ?? 2 }, uSway: { value: opts.sway ?? 0.05 },
      uOpacity: { value: opts.opacity ?? 0.5 }, uGlow: { value: 0 }, uGlowBody: { value: opts.body ?? 1 }, uGlowCol: { value: new THREE.Vector3(0.05, 0.35, 1.0).multiplyScalar(opts.glow ?? 0.02) },
      uHollow: { value: new THREE.Vector3(...(opts.hollow || [0, 0, 0])) },
      uFlap: { value: new THREE.Vector2(...(opts.flap || [0, 0])) },
    },
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  mat.defaultAttributeValues.aHang = [0, 0];      // most animals have no hanging parts and carry no such attribute
  mat.defaultAttributeValues.aFlap = [0, 0];      // nor fins
  mat.defaultAttributeValues.aThread = [0, 0, 0, 0];      // nor threads
  mat.defaultAttributeValues.aSheer = [0, 0];      // nor tissue the water shows through
  return mat;
}

// ---- who lives at what depth ----------------------------------------------------------------
// The drifters of the open water: [shallowest, deepest (m), how common]. In this order: mix() hands them
// out in it. The logbook's 'look for it' lines are checked against these (species.js, the tests).
export const MIDWATER = {
  nettle: [2, 90, 3], larvacean: [100, 300, 1.2], nanomia: [30, 700, 2.2], praya: [300, 600, 0.45],
  comb: [250, 1500, 2.0], vampire: [600, 900, 0.5], atolla: [500, 3300, 1.2], helmet: [350, 3300, 1.0],
};
export const LAMPFISH_LAYER = [700, 1000];      // the layer the shoal keeps to, m (the Aquarium's figure)
export const SHOAL_HALF = 1.2;      // half the shoal's height, m: its middle stays this far inside the layer
// Higher above the seabed than this, nothing that lives on it can be seen (the farthest any of it shows is 60 m,
// and the lamps throw 45), so it is not drawn. Drawn all the way down, it was most of every frame of the descent:
// several hundred animals of a thousand corners each, four times over once the lamps and their shadows are on.
export const BED_IN_SIGHT = 80;
export const RATTAIL = { deeperThan: 200, within: 30 };      // rattails: below this depth (m), this close to the bottom (m)

// ---- what holds on to bare rock --------------------------------------------------------------
// Sponges and feather stars need bare rock, and a cliff has several metres of it standing over every
// metre of the chart. They used to be dealt out by the chart, so many to the square metre seen from
// above: that left a 75 degree face with a quarter of the animals of the ledge at its foot, and the wall
// the canyon wall dive is named for nearly bare. Now each try on rock is kept in proportion to
//   the rock that is really there (a cliff carries as many to the metre of rock as a level slab does),
//   a patchiness of the animals' own (they settle beside their own kind: crowded here, bare there),
//   and, on the canyon wall dive, how near it is to the dive's target (each kind's `crowd`: how many
//   times thicker it stands at the target itself than on rock far from it).
export const ROCK_LIFE = {
  tries: 9,          // tries made for every animal the count asks for
  share: 20,         // level rock keeps one try in this many: tries / share of what the count asks for
  steepest: 8,       // the most rock one metre of chart is counted as carrying, a face of about 83 degrees
  crowdReach: 8,     // m from the wall dive's target at which its crowd has thinned to 60%
  crowdFloor: 0.9,   // the least the patchiness can be at that target: the place the dive is for is not a bare patch
};
// How thickly they have settled at this spot, about 1 on average: a few metres crowded, a few bare.
export const rockPatch = (x, z) => Math.min(2.4, Math.max(0.12, 1 + 2.3 * gnoise(x / 4.3, z / 4.3, 411)));
// How much of the target's crowd is left this far (dx, dz in m) from it: 1 at the target, falling away.
export const rockCrowd = (dx, dz) => Math.exp(-(dx * dx + dz * dz) / (2 * ROCK_LIFE.crowdReach * ROCK_LIFE.crowdReach));
// The chance that one try is kept, given the metres of rock standing over a metre of chart there.
// `crowd` is the crowd at this spot as a part of the most the tries were made for (1 away from a target).
export function rockShare(rockPerMetre, patch = 1, crowd = 1) {
  return Math.min(1, (Math.min(ROCK_LIFE.steepest, rockPerMetre) * patch * crowd) / ROCK_LIFE.share);
}

// ---- seafloor scatter ----------------------------------------------------------------------
// count: expected number in one 32 m chunk given ctx { site, depth, near (m to the dive target) }.
// deep: the depths the logbook prints for the kind (m). Each one is put only on ground inside them, whatever the
// depth at the middle of its chunk (sea pigs stood at 991 m on the edge of the Clam Field dive, under 'from 1,000 m').
// What holds on to rock is put only on the two dives the logbook sends a pilot to for it. It was on every rock:
// feather stars stood at 2,880 m beside the whale, and the deepest any listed source puts one is 1,252 m.
const ROCK_DIVES = new Set(['wall', 'clamfield']);
const onRock = (c, n) => (ROCK_DIVES.has(c.site) ? n : 0);
export const BENTHIC = [
  { id: 'brittle', see: 13, shadow: false, make: () => C.brittleStar(3), cap: 2500, scale: [0.8, 1.7], ground: 'mud', radius: 0.12, tint: [0xffffff, 0xf6e2d0, 0xdcc2b2], count: (c) => (c.depth > 300 ? 70 : 20) },
  { id: 'seapig', see: 24, make: C.seaPig, cap: 2500, scale: [0.8, 1.35], ground: 'mud', radius: 0.1, deep: [1000, 6000], count: (c) => (c.depth > 1000 ? 26 + (c.site === 'whalefall' ? 380 * Math.exp(-c.near / 26) : 0) : 0) },
  { id: 'pompom', see: 28, make: () => C.pomPom(2), cap: 300, scale: [0.6, 1.6], ground: 'mud', radius: 0.18, tint: [0xffffff, 0xffe8e0, 0xffd8cc], deep: [100, 4100], count: (c) => 5 + (c.site === 'container' ? 16 * Math.exp(-c.near / 14) : 0) + (c.site === 'whalefall' ? 14 * Math.exp(-c.near / 22) : 0) },
  { id: 'seapen', see: 30, make: C.seaPen, cap: 300, scale: [0.7, 1.5], ground: 'mud', radius: 0.5, sway: 0.11, sink: 0.02, upright: true, side: THREE.DoubleSide, deep: [200, 6300], count: (c) => (c.depth > 200 ? 11 * (c.site === 'container' ? 1 - 0.8 * Math.exp(-c.near / 12) : 1) : 0) },
  { id: 'crab', see: 28, make: C.crab, cap: 200, scale: [0.8, 1.3], ground: 'any', radius: 0.3, count: (c) => (c.depth < 1950 && c.depth > 300 ? 2.2 + (c.site === 'clamfield' ? 4 * Math.exp(-c.near / 30) : 0) : 0) },
  { id: 'thorny', see: 28, make: C.thornyhead, cap: 200, scale: [0.7, 1.6], ground: 'any', radius: 0.25, side: THREE.DoubleSide, lift: 0.045, deep: [0, 1500], count: (c) => (c.depth < 1500 && c.depth > 200 ? 2.5 + (c.site === 'container' ? 9 * Math.exp(-c.near / 12) : 0) : 0) },
  { id: 'sponge', see: 32, make: () => C.sponge(5, 0), crowd: 12, cap: 400, scale: [0.6, 1.9], ground: 'rock', radius: 0.25, rough: 0.95, pores: 120, tint: [0xffffff, 0xfff6dc, 0xffeccf], count: (c) => onRock(c, c.depth < 1400 ? 24 : 5) },
  { id: 'featherstar', see: 22, make: () => C.featherStar(6), crowd: 3, cap: 400, scale: [0.7, 1.4], ground: 'rock', radius: 0.2, sway: 0.5, sink: 0.003, side: THREE.DoubleSide, tint: [0xffffff, 0xfff0d6, 0xf4c2a2], deep: [10, 1252], count: (c) => onRock(c, c.depth < 1400 ? 26 : 4) },
  { id: 'boulder', see: 60, make: () => C.boulder(7), cap: 2500, scale: [0.1, 0.75], ground: 'rock', radius: 0, sink: 0.3, rough: 0.9, count: () => 90, extra: (c) => 5 },
  // The other two sponge shapes. They sit at the end of the list because each entry's place in it seeds
  // where its animals land: adding them here moves nothing that was already on the seabed.
  { id: 'sponge', see: 32, make: () => C.sponge(21, 1), crowd: 1.5, cap: 320, scale: [0.7, 1.7], ground: 'rock', radius: 0.25, rough: 0.95, pores: 120, tint: [0xffffff, 0xeee4cc, 0xd9d2c4], count: (c) => onRock(c, c.depth < 1400 ? 20 : 4) },
  { id: 'sponge', see: 32, make: () => C.sponge(34, 2), crowd: 12, cap: 280, scale: [0.6, 1.6], ground: 'rock', radius: 0.28, rough: 0.95, pores: 120, tint: [0xffffff, 0xfff6dc, 0xfff0c8], count: (c) => onRock(c, c.depth < 1400 ? 16 : 3) },
];

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _n = new THREE.Vector3(), _q2 = new THREE.Quaternion(), _col = new THREE.Color();
const _nrm = [0, 1, 0];
const _mid = new THREE.Vector3();

export class Life {
  constructor(scene, postScene, seabed, site, targets) {
    this.scene = scene; this.postScene = postScene; this.seabed = seabed; this.site = site; this.targets = targets;
    this.group = new THREE.Group();
    scene.add(this.group);
    // What lies on the seabed is hung at the site's depth, and each thing says only how far it is from there: a
    // graphics card's numbers are good to a quarter of a millimetre 2,900 m down, and through the still camera's
    // long lens that was a pixel or two of shiver in an animal's outline whenever the picture turned.
    this.deep = Math.round(seabed.height(0, 0));
    this.benthic = BENTHIC.map((def) => {
      const mat = fleshMaterial({ sway: def.sway || 0, rough: def.rough || 0.62, side: def.side || THREE.FrontSide, pores: def.pores || 0, rock: def.id === 'boulder' });
      const geo = def.make(), mesh = new THREE.InstancedMesh(geo, mat, def.cap);
      mesh.count = 0; mesh.frustumCulled = false;
      mesh.castShadow = def.shadow !== false; mesh.receiveShadow = true;
      mesh.position.y = this.deep;
      this.group.add(mesh);
      // the model's own outline, for a camera that comes to take its picture: how wide, how tall, and where its middle is
      geo.computeBoundingBox();
      const bb = geo.boundingBox, fit = { w: Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z), h: bb.max.y - bb.min.y, mid: bb.getCenter(new THREE.Vector3()) };
      return { def, mesh, dirty: false, fit };
    });
    this.chunks = new Map();       // chunk key -> [{ id, x, y, z, r, m: Matrix4, tint }]
    this.swimmers = [];
    this.jellyGeo = {};
    this.keeper = null;      // see ready()
    this.fresh = 3;          // frames the seabed's animals are drawn whatever the height, so the card has them before the dive is seen
    this.top = -Infinity;
    this.roamers = [];
    this.roamMat = fleshMaterial({ fish: 0.62, side: THREE.DoubleSide });
    this.roamGeo = C.rattail();
    this._roamSeeded = false;
    // one shoal at a time, so its fish and their skin are made once and used for every shoal
    this.schoolGeo = C.lampfish();
    this.schoolMat = fleshMaterial({ fish: 0.085, rough: 0.35, side: THREE.DoubleSide, lights: 0.0025 });
    this.school = null;
    this.spawnT = 0;
    this._r = rng(site.lon * 1000 | 0);
  }

  addChunk(chunk) {
    const list = [], sb = this.seabed, site = this.site.id;
    const cx0 = chunk.cx * CHUNK, cz0 = chunk.cz * CHUNK;
    const mid = sb.sample(cx0 + CHUNK / 2, cz0 + CHUNK / 2);
    const midRock = mid.rock;          // sample() hands back one shared object: copy what is needed before the next call
    const ctx = { site, depth: -mid.h, near: Math.hypot(cx0 + CHUNK / 2, cz0 + CHUNK / 2) };
    // the canyon wall dive's target is the rock itself: there, what holds on to rock gathers round it
    const heart = site === 'wall' && this.targets && this.targets.main ? this.targets.main : null;
    BENTHIC.forEach((def, di) => {
      let want = def.count(ctx);
      if (def.id === 'boulder') want = want * midRock + (def.extra ? def.extra(ctx) : 0);
      const holds = def.ground === 'rock' && def.id !== 'boulder';      // it needs bare rock to hold on to: see ROCK_LIFE
      let most = 1;      // the thickest its crowd gets anywhere in this chunk: tries are made for that, and thinned from it
      if (holds) {
        if (heart && def.crowd) most = 1 + def.crowd * rockCrowd(Math.max(cx0 - heart.x, 0, heart.x - cx0 - CHUNK), Math.max(cz0 - heart.z, 0, heart.z - cz0 - CHUNK));
        want *= ROCK_LIFE.tries * most;
      }
      const seed = di * 7919 + 13;
      const n = Math.floor(want) + (hash2(chunk.cx, chunk.cz, seed) < want % 1 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const x = cx0 + hash2(chunk.cx * 131 + i, chunk.cz, seed + 1) * CHUNK;
        const z = cz0 + hash2(chunk.cx, chunk.cz * 131 + i, seed + 2) * CHUNK;
        let keep = 0, patch = 1, crowd = 1;
        if (holds) {
          keep = hash2(i, chunk.cx * 73 + chunk.cz * 179, seed + 10);
          patch = rockPatch(x, z);
          if (most > 1) {
            const near = rockCrowd(x - heart.x, z - heart.z);
            crowd = (1 + def.crowd * near) / most;
            patch = Math.max(patch, ROCK_LIFE.crowdFloor * near);      // and the target itself is never one of the bare places
          }
          if (keep >= rockShare(ROCK_LIFE.steepest, patch, crowd)) continue;      // not kept even on a cliff: no need to look at the ground
        }
        const s = sb.sample(x, z);
        if (def.ground === 'mud' && s.rock > 0.42) continue;
        if (def.ground === 'rock' && s.rock < 0.5 && !(def.id === 'boulder' && i < 5)) continue;
        if (this.targets && this.targets.blocked(x, z)) continue;
        const h = s.h;
        if (def.deep && (-h < def.deep[0] || -h > def.deep[1])) continue;
        const k = hash2(i, chunk.cx + chunk.cz * 57, seed + 3);
        const sc = def.scale[0] + (def.scale[1] - def.scale[0]) * k * k;
        sb.normal(x, z, _nrm);
        if (holds && keep >= rockShare(1 / Math.max(0.05, _nrm[1]), patch, crowd)) continue;
        _n.set(_nrm[0], _nrm[1], _nrm[2]);
        if (def.upright) _n.lerp(_up, 0.75).normalize();
        _q.setFromUnitVectors(_up, _n);
        _q2.setFromAxisAngle(_up, hash2(i, chunk.cz, seed + 4) * Math.PI * 2);
        _q.multiply(_q2);
        if (def.id === 'boulder') { _q2.setFromAxisAngle(_s.set(1, 0, 0), hash2(i, chunk.cx, seed + 5) * 6.28); _q.multiply(_q2); }
        const y = h + (def.lift || 0) * sc - (def.sink || 0) * sc;
        _s.set(sc, sc, sc);
        // one block, many slabs: each is stretched its own way, so no two look cut from the same mould
        if (def.id === 'boulder') _s.set(sc * (0.75 + 0.5 * hash2(i, chunk.cz, seed + 7)), sc * (0.8 + 0.45 * hash2(i, chunk.cx, seed + 8)), sc * (0.75 + 0.5 * hash2(i, chunk.cx + chunk.cz, seed + 9)));
        _m.compose(_p.set(x, y, z), _q, _s);
        list.push({ id: def.id, di, x, y: y + 0.05, z, r: (def.radius || 0) * sc, m: _m.clone(), tint: def.tint ? def.tint[Math.floor(hash2(i, chunk.cx, seed + 6) * def.tint.length)] : 0xffffff });
      }
    });
    this.chunks.set(chunk.key, list);
    this.dirty = true;
  }

  removeChunk(chunk) { if (this.chunks.delete(chunk.key)) this.dirty = true; }

  // Only animals close enough to be seen through the water are drawn.
  rebuild(px, pz) {
    this._bx = px; this._bz = pz; this.dirty = false;
    const counts = this.benthic.map(() => 0);
    this.top = -Infinity;      // the highest of the animals in range: see update()
    for (const list of this.chunks.values()) for (const it of list) {
      const b = this.benthic[it.di];
      const dx = it.x - px, dz = it.z - pz, see = b.def.see + 3;
      it.ix = -1;      // its place among those drawn: see put()
      if (dx * dx + dz * dz > see * see) continue;
      const i = counts[it.di];
      if (i >= b.def.cap) continue;
      it.ix = i;
      if (it.y > this.top) this.top = it.y;
      _m.copy(it.m); _m.elements[13] -= this.deep;      // (from the depth its mesh hangs at; the record keeps its place in the world)
      b.mesh.setMatrixAt(i, _m);
      b.mesh.setColorAt(i, _col.set(it.tint));
      counts[it.di] = i + 1;
    }
    this.benthic.forEach((b, i) => {
      b.mesh.count = counts[i];
      b.mesh.instanceMatrix.needsUpdate = true;
      if (b.mesh.instanceColor) b.mesh.instanceColor.needsUpdate = true;
    });
  }

  // One animal of the seabed has moved (startle.js): its record says where to, and it is drawn there.
  put(it) {
    if (!(it.ix >= 0)) return;
    const mesh = this.benthic[it.di].mesh; _m.copy(it.m); _m.elements[13] -= this.deep;
    mesh.setMatrixAt(it.ix, _m); mesh.instanceMatrix.needsUpdate = true;
  }

  // The boulders within `r` metres of a spot: [x, z, how far each reaches].
  stones(x, z, r) { const out = []; for (const list of this.chunks.values()) for (const it of list) if (it.id === 'boulder') { const k = it.m.getMaxScaleOnAxis(); if (Math.hypot(it.x - x, it.z - z) < r + k) out.push([it.x, it.z, k]); } return out; }

  // ---- midwater ----
  jelly(id) {
    const defs = {
      nettle: { make: C.seaNettle, pulse: 2.2, sway: 0.09, opacity: 0.55, scale: [0.8, 1.5], glow: 0, speed: 0.05, r: 0.5 },
      larvacean: { make: C.larvaceanHouse, pulse: 0.5, sway: 0.03, opacity: 0.25, scale: [0.7, 1.3], glow: 0, speed: 0.01, r: 0.6 },
      nanomia: { make: C.nanomia, pulse: 5, sway: 0.03, opacity: 0.5, scale: [0.8, 1.2], glow: 0.03, speed: 0.08, r: 0.3 },
      praya: { make: C.praya, pulse: 1.2, sway: 0.12, opacity: 0.45, scale: [0.8, 1.4], glow: 0.06, speed: 0.03, r: 3, drop: 9.5 },
      comb: { make: C.combJelly, pulse: 0.8, sway: 0, opacity: 0.6, scale: [0.6, 1.05], glow: 0, speed: 0.02, r: 0.2 },
      helmet: { make: C.helmetJelly, pulse: 1.5, sway: 0.03, opacity: 0.75, scale: [0.7, 1.4], glow: 0.08, speed: 0.04, r: 0.3 },
      atolla: { make: C.atolla, pulse: 2.4, sway: 0.06, opacity: 0.8, scale: [0.8, 1.1], glow: 0.1, speed: 0.04, r: 0.25 },
      vampire: { make: C.vampireSquid, pulse: 0.9, sway: 0.03, opacity: 0.94, scale: [0.75, 1.05], glow: 0.05, body: 0.2, speed: 0.03, r: 0.3, drop: 0.52, hollow: [C.VAMPIRE.armY, C.VAMPIRE.armR, 0.9], flap: [0.55, 2.4] },
    };
    const d = defs[id];
    if (!this.jellyGeo[id]) this.jellyGeo[id] = d.make();
    return { d, geo: this.jellyGeo[id] };
  }

  // Get ready, before the dive is seen, for animals it is going to meet: their shapes are built now, not in the
  // middle of a fall. One is also kept in the scene, never shown, so that the program which draws every one of
  // them can be compiled with the rest (render.js warm) and is never thrown away: three.js deletes a program
  // when the last material using it goes, which every long fall would do, and the next animal would wait on
  // its being built again.
  ready(ids) {
    for (const id of ids) this.jelly(id);
    if (this.keeper || !ids.length) return;
    const { d, geo } = this.jelly(ids[0]);
    this.keeper = new THREE.Mesh(geo, jellyMaterial({ pulse: d.pulse, sway: d.sway, opacity: d.opacity, glow: d.glow, body: d.body, hollow: d.hollow, flap: d.flap }));
    this.keeper.visible = false; this.keeper.frustumCulled = false;
    this.postScene.add(this.keeper);
  }

  // What should be around at this depth: [id, relative weight].
  mix(depth) {
    const w = [];
    for (const [id, [lo, hi, weight]] of Object.entries(MIDWATER)) if (depth >= lo && depth <= hi) w.push([id, weight]);
    return w;
  }

  // Put one midwater animal at a point, holding still. Used to check the models up close.
  place(id, x, y, z, scale) {
    const { d, geo } = this.jelly(id);
    const mesh = new THREE.Mesh(geo, jellyMaterial({ phase: 0, pulse: d.pulse, sway: d.sway, opacity: d.opacity, glow: d.glow, body: d.body, hollow: d.hollow, flap: d.flap }));
    const sc = scale || (d.scale[0] + d.scale[1]) / 2;
    mesh.scale.setScalar(sc);
    mesh.position.set(x, y, z);
    mesh.frustumCulled = false;
    this.postScene.add(mesh);
    this.swimmers.push({ id, mesh, dir: new THREE.Vector3(0, 1, 0), speed: 0, r: d.r * sc, flash: 0, def: d });
    return mesh;
  }

  spawn(cam, vel) {
    const depth = -cam.y;
    const w = this.mix(depth);
    if (!w.length) return;
    const r = this._r;
    let total = 0; for (const x of w) total += x[1];
    let pick = r() * total, id = w[0][0];
    for (const x of w) { pick -= x[1]; if (pick <= 0) { id = x[0]; break; } }
    // A kind whose shape is not made yet is not made while the sub is moving fast: building one takes long enough
    // to stall a frame, which in a fall is seen and at rest is not. (It will be picked again.)
    if (!this.jellyGeo[id] && vel.x * vel.x + vel.y * vel.y + vel.z * vel.z > 9) return;
    const { d, geo } = this.jelly(id);
    const mesh = new THREE.Mesh(geo, jellyMaterial({ phase: r() * 6.28, pulse: d.pulse * (0.8 + r() * 0.4), sway: d.sway, opacity: d.opacity, glow: d.glow, body: d.body, hollow: d.hollow, flap: d.flap }));
    const sc = d.scale[0] + (d.scale[1] - d.scale[0]) * r();
    mesh.scale.setScalar(sc);
    // Appear ahead of where the sub is going, far enough out to be unseen. The ring is thrown forward by
    // the sub's speed, so at cruising speed it passes back through the sub: keep only a point that ends up
    // a fair way off, and try again otherwise.
    const lead = 22;
    let ok = false;
    for (let k = 0; k < 6 && !ok; k++) {
      const a = r() * Math.PI * 2, dist = 14 + r() * 12;
      mesh.position.set(cam.x + Math.cos(a) * dist + vel.x * lead, cam.y + (r() - 0.5) * 14 + vel.y * lead, cam.z + Math.sin(a) * dist + vel.z * lead);
      const away = mesh.position.distanceTo(cam);
      ok = away >= 14 && away <= 46;
    }
    if (!ok) { mesh.material.dispose(); return; }
    // clear of the bottom by the animal's whole hanging length, not only its head
    const floor = this.seabed.height(mesh.position.x, mesh.position.z) + 1.5 + (d.drop ? d.drop * sc : d.r);
    if (mesh.position.y < floor) mesh.position.y = floor + r() * 4;
    if (mesh.position.y > -1) mesh.position.y = -1 - r() * 3;
    // And never outside the depths its source gives. The ring is thrown ahead of a falling sub, which carried a kind
    // past the foot of its band (a giant larvacean at 309 m, where the logbook says 300).
    const [lo, hi] = MIDWATER[id];
    if (-lo < floor) { mesh.material.dispose(); return; }      // rising ground has left its band no water here
    mesh.position.y = Math.min(-lo, Math.max(-hi, mesh.position.y));
    if (mesh.position.distanceTo(cam) < 14) { mesh.material.dispose(); return; }      // (brought back level with the sub, it would appear in sight)
    mesh.rotation.set((r() - 0.5) * 0.9, r() * 6.28, (r() - 0.5) * 0.9);
    mesh.frustumCulled = false;
    this.postScene.add(mesh);
    const dir = new THREE.Vector3(0, 1, 0).applyEuler(mesh.rotation);
    this.swimmers.push({ id, mesh, dir, speed: d.speed, r: d.r * sc, flash: 0, def: d, band: [lo, hi] });
  }

  update(dt, cam, subVel, lampLevel) {
    const mx = cam.x - this._bx, mz = cam.z - this._bz;
    if (this.dirty || !(mx * mx + mz * mz < 6)) this.rebuild(cam.x, cam.z);
    // (measured from the highest animal within range, not from the ground under the sub: beside a cliff the ground
    // below can be a long way down while the face, and what grows on it, is level with the window)
    this.group.visible = this.fresh > 0 || cam.y - this.top < BED_IN_SIGHT;
    // the kept animal is drawn for those first frames too, somewhere nothing can see it: a program is only
    // finished by the card when something is first drawn with it
    if (this.keeper) { this.keeper.visible = this.fresh > 0; if (this.fresh > 0) this.keeper.position.set(cam.x, cam.y + 4000, cam.z); }
    if (this.fresh > 0) this.fresh--;
    // midwater population
    this.spawnT -= dt;
    const depth = -cam.y;
    const want = depth < 2 ? 0 : 9;
    if (this.spawnT <= 0 && this.swimmers.length < want) { this.spawn(cam, subVel); this.spawnT = 0.35; }
    for (let i = this.swimmers.length - 1; i >= 0; i--) {
      const s = this.swimmers[i], m = s.mesh;
      const pulse = 0.5 + 0.5 * Math.sin(W.uTime.value * m.material.uniforms.uPulse.value + m.material.uniforms.uPhase.value);
      m.position.addScaledVector(s.dir, s.speed * pulse * dt);
      if (s.band) m.position.y = Math.min(-s.band[0], Math.max(-s.band[1], m.position.y));      // it swims on, but not out of its band
      const d = m.position.distanceTo(cam);
      // startled animals flash when the sub comes close in the dark
      if (d < 4.5 && lampLevel < 0.05 && s.def.glow > 0 && s.flash <= 0 && !s.calm && this._r() < dt * 0.9) s.flash = 1;
      s.flash = Math.max(0, s.flash - dt * 0.7);
      m.material.uniforms.uGlow.value = s.flash > 0 ? Math.pow(Math.sin(s.flash * 9) * 0.5 + 0.5, 2) * s.flash * 14 : 0;
      if (d > 48) { this.postScene.remove(m); m.material.dispose(); this.swimmers.splice(i, 1); }
    }
    this.updateRoamers(dt, cam);
    this.updateSchool(dt, cam);
  }

  // Is there something solid (the container, the skull) standing on the seabed at this spot?
  solid(x, z, ground) { return !!(this.targets && this.targets.top && this.targets.top(x, z, ground) > ground + 0.05); }

  // Rattails cruise just over the bottom, nose down, hunting by smell.
  updateRoamers(dt, cam) {
    const alt = cam.y - this.seabed.height(cam.x, cam.z);
    const depth = -cam.y;
    const want = alt < RATTAIL.within && depth > RATTAIL.deeperThan ? 4 : 0;
    const r = this._r;
    if (want === 0) this._roamSeeded = false;
    while (this.roamers.length < want) {
      const mesh = new THREE.Mesh(this.roamGeo, this.roamMat);
      mesh.castShadow = true;
      // The first fish are simply there when the sub arrives; later ones come in from beyond the lamps.
      // Each starts on the bottom (not at the surface, to fall the whole water column in view), and never
      // inside the wreck or the skeleton.
      let x = 0, z = 0, g = 0;
      for (let k = 0; k < 8; k++) {
        const a = r() * 6.28, d = this._roamSeeded ? 24 + r() * 8 : 9 + r() * 14;
        x = cam.x + Math.cos(a) * d; z = cam.z + Math.sin(a) * d; g = this.seabed.height(x, z);
        if (!this.solid(x, z, g)) break;
      }
      mesh.position.set(x, g + 0.5, z);
      mesh.scale.setScalar(0.7 + r() * 0.9);
      this.scene.add(mesh);
      this.roamers.push({ mesh, heading: r() * 6.28, turn: 0, speed: 0.09 + r() * 0.12, hover: 0.25 + r() * 0.5, t: r() * 10 });
    }
    if (want > 0) this._roamSeeded = true;
    for (let i = this.roamers.length - 1; i >= 0; i--) {
      const f = this.roamers[i], m = f.mesh;
      f.t += dt;
      f.turn += (Math.sin(f.t * 0.23) * 0.25 - f.turn) * dt;
      f.heading += f.turn * dt;
      // steel and bone are solid: a fish that would swim into them turns round instead
      // (it looks half a metre ahead, a body length, and turns on the spot until the way is clear)
      const ax = m.position.x + Math.sin(f.heading) * 0.5, az = m.position.z - Math.cos(f.heading) * 0.5;
      if (this.solid(ax, az, this.seabed.height(ax, az))) f.heading += 1.4 * dt;
      else { m.position.x += Math.sin(f.heading) * f.speed * dt; m.position.z -= Math.cos(f.heading) * f.speed * dt; }
      const h = this.seabed.height(m.position.x, m.position.z);
      m.position.y += (h + f.hover - m.position.y) * Math.min(1, dt * 2);
      m.rotation.set(-0.12, -f.heading, 0, 'YXZ');
      const d = Math.hypot(m.position.x - cam.x, m.position.z - cam.z);
      if (d > 34 || want === 0) { this.scene.remove(m); this.roamers.splice(i, 1); }
    }
  }

  // A shoal of lampfish in the layer they keep to.
  updateSchool(dt, cam) {
    const depth = -cam.y;
    const inLayer = depth > LAMPFISH_LAYER[0] && depth < LAMPFISH_LAYER[1];
    if (!this.school && inLayer) {
      const r = this._r, a = r() * 6.28, cx = cam.x + Math.cos(a) * 20, cz = cam.z + Math.sin(a) * 20;
      // (none is made where the ground stands above the layer: it would only be lifted out of it)
      if (this.seabed.height(cx, cz) + 3 <= -LAMPFISH_LAYER[0] - SHOAL_HALF) {
        const n = 46, mesh = new THREE.InstancedMesh(this.schoolGeo, this.schoolMat, n);
        mesh.frustumCulled = false;
        this.scene.add(mesh);
        // its middle is kept inside the layer, top and bottom: the sub's own depth can be a metre from the edge
        const cy = Math.min(-LAMPFISH_LAYER[0] - SHOAL_HALF, Math.max(-LAMPFISH_LAYER[1] + SHOAL_HALF, cam.y - 2 + r() * 4));
        this.school = { mesh, n, c: new THREE.Vector3(cx, cy, cz), heading: a + Math.PI + (r() - 0.5), off: Array.from({ length: n }, () => [(r() - 0.5) * 5, (r() - 0.5) * 2, (r() - 0.5) * 5, r() * 6.28]), t: 0 };
      }
    }
    const s = this.school;
    if (!s) return;
    s.t += dt;
    s.heading += Math.sin(s.t * 0.21) * 0.12 * dt;
    s.c.x += Math.sin(s.heading) * 0.35 * dt; s.c.z -= Math.cos(s.heading) * 0.35 * dt;
    // the shoal rides over rising ground: it never swims on into the mud
    const clear = this.seabed.height(s.c.x, s.c.z) + 3;
    if (s.c.y < clear) s.c.y += (clear - s.c.y) * Math.min(1, s.t < dt * 1.5 ? 1 : dt * 0.8);
    for (let i = 0; i < s.n; i++) {
      const o = s.off[i];
      _p.set(s.c.x + o[0] + Math.sin(s.t * 0.7 + o[3]) * 0.3, s.c.y + o[1] + Math.sin(s.t * 0.5 + o[3] * 2) * 0.15, s.c.z + o[2] + Math.cos(s.t * 0.6 + o[3]) * 0.3);
      _q.setFromAxisAngle(_up, -s.heading + Math.sin(s.t * 0.9 + o[3]) * 0.25);
      _m.compose(_p, _q, _s.set(1, 1, 1));
      s.mesh.setMatrixAt(i, _m);
    }
    s.mesh.instanceMatrix.needsUpdate = true;
    // (and a shoal that rising ground has lifted out of its layer is gone)
    if (s.c.distanceTo(cam) > 60 || !inLayer || -s.c.y < LAMPFISH_LAYER[0] + SHOAL_HALF - 0.01) { this.scene.remove(s.mesh); s.mesh.dispose(); this.school = null; }
  }

  // Everything that could be the subject of a photograph: fn(id, x, y, z, radius, record). The record is given
  // for what lies on the seabed: outline() below says more of it.
  each(fn) {
    for (const list of this.chunks.values()) for (const it of list) if (it.r > 0) fn(it.id, it.x, it.y, it.z, it.r, it);
    for (const s of this.swimmers) fn(s.id, s.mesh.position.x, s.mesh.position.y, s.mesh.position.z, s.r);
    for (const f of this.roamers) fn('rattail', f.mesh.position.x, f.mesh.position.y, f.mesh.position.z, 0.3 * f.mesh.scale.x);
    if (this.school) fn('lampfish', this.school.c.x, this.school.c.y, this.school.c.z, 2.5);
  }

  // One thing each() listed, as its own model stands: box, how wide and how tall it is (m); mid, where its middle
  // is; and up, the way its own top points (on a cliff, out from the rock). null for a record that is not one of
  // the seabed's own (the wreck's animals say their size themselves).
  outline(it) {
    const b = it && it.m && it.di !== undefined ? this.benthic[it.di] : null;
    if (!b || !(b.def.radius > 0)) return null;
    const sc = it.r / b.def.radius;
    _mid.setFromMatrixColumn(it.m, 1).normalize();
    const up = [_mid.x, _mid.y, _mid.z];
    _mid.copy(b.fit.mid).applyMatrix4(it.m);
    return { box: [b.fit.w * sc, b.fit.h * sc], mid: [_mid.x, _mid.y, _mid.z], up };
  }

  dispose() {
    this.scene.remove(this.group);
    for (const b of this.benthic) { b.mesh.geometry.dispose(); b.mesh.material.dispose(); b.mesh.dispose(); }
    for (const s of this.swimmers) { this.postScene.remove(s.mesh); s.mesh.material.dispose(); }
    if (this.keeper) { this.postScene.remove(this.keeper); this.keeper.material.dispose(); this.keeper = null; }
    for (const f of this.roamers) this.scene.remove(f.mesh);
    if (this.school) { this.scene.remove(this.school.mesh); this.school.mesh.dispose(); }
    for (const k in this.jellyGeo) this.jellyGeo[k].dispose();
    this.roamGeo.dispose(); this.roamMat.dispose(); this.schoolGeo.dispose(); this.schoolMat.dispose();
    this.swimmers.length = 0; this.roamers.length = 0; this.school = null;
  }
}
