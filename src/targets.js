// What each dive goes to find: the container, the whale, the seep, the wall.
import * as THREE from '../vendor/three.module.js';
import { waterize } from './water.js';
import { paint, place, merge, tubeAlong, V } from './geo.js';
import * as C from './creatures.js';
import { hash2, rng, gnoise, smoothstep } from './noise.js';
import { facet } from './terrain.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();
const _eY = new THREE.Euler(0, 0, 0, 'YXZ');      // heading first, then tilt
const _n = new THREE.Vector3(), _qn = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
const _f = {}, _v = new THREE.Vector3();

// `deep`: the depth (world y) the mesh hangs at, for things set down in the world's own frame. A graphics card
// counts in numbers good to seven figures, and 2,900 m down that is a quarter of a millimetre: through a long
// lens, a pixel or two of shiver in an animal's outline whenever the picture turns. So the mesh is hung at the
// site's depth and each thing in it says only how far it is from there. (0, the default, for things already
// placed in a frame of their own, like the box's beams.)
// The middle of a model: of the box that just holds it.
const heartOf = (geo) => { geo.computeBoundingBox(); return geo.boundingBox.getCenter(new THREE.Vector3()); };

// The triangles of a shape that come within `r` metres of a point; and a point brought to the nearest place on any of them,
// if it stands more than `gap` off. Returns how far off it was.
const LONGEST = 0.5;      // m: no side of any triangle of the whale's bones is as long
export function near(geo, x, y, z, r) {
  const p = geo.attributes.position.array, ix = geo.index && geo.index.array, n = ix ? ix.length : p.length / 3, out = [];
  for (let i = 0; i < n; i += 3) {
    const a = 3 * (ix ? ix[i] : i), ax = p[a] - x, az = p[a + 2] - z;
    if (ax > r + LONGEST || ax < -r - LONGEST || az > r + LONGEST || az < -r - LONGEST) continue;
    const b = 3 * (ix ? ix[i + 1] : i + 1), c = 3 * (ix ? ix[i + 2] : i + 2), bx = p[b] - x, cx = p[c] - x, bz = p[b + 2] - z, cz = p[c + 2] - z, ay = p[a + 1] - y, by = p[b + 1] - y, cy = p[c + 1] - y;
    if (Math.min(ax, bx, cx) > r || Math.max(ax, bx, cx) < -r || Math.min(az, bz, cz) > r || Math.max(az, bz, cz) < -r || Math.min(ay, by, cy) > r || Math.max(ay, by, cy) < -r) continue;
    out.push(new THREE.Triangle(new THREE.Vector3().fromArray(p, a), new THREE.Vector3().fromArray(p, b), new THREE.Vector3().fromArray(p, c)));
  }
  return out;
}
const _on = new THREE.Vector3(), _best = new THREE.Vector3();
export function rootOn(tris, p, gap = 0) {
  let d = Infinity;
  for (const t of tris) { t.closestPointToPoint(p, _on); const e = _on.distanceTo(p); if (e < d) { d = e; _best.copy(_on); } }
  if (d > gap && d < Infinity) p.copy(_best);
  return d;
}

function instanced(geo, mat, matrices, tints, deep = 0) {
  const mesh = new THREE.InstancedMesh(geo, mat, matrices.length);
  mesh.position.y = deep;
  matrices.forEach((m, i) => { _m.copy(m); _m.elements[13] -= deep; mesh.setMatrixAt(i, _m); if (tints) mesh.setColorAt(i, tints[i]); });
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  return mesh;
}

// ---------------------------------------------------------------------- container ----------
// The broad colour of the paint on one face of the box, as the picture's own pixels (red, green, blue,
// opaque, row by row from the top): `width` by `height` of them for a face `wide` by `tall` metres.
// Oxide red, the commonest colour for a steel box (the real one's colour is not on record), gone chalky
// and pale in soft-edged patches and darker and stained in others, with silt lying thick along the
// bottom, where the wall meets the mud.
//
// It is worked out as numbers and set down once. It used to be painted: some 1,100 see-through round
// fills laid over one another on the canvas. A browser dithers every gradient it draws, with the same
// fixed checker of pixels each time, and stacked 1,100 deep that checker came to 13 levels in 255: from
// a metre off the steel was woven like sacking. Nothing here is drawn, so nothing is dithered.
// The patches are metres across against pixels 3 mm across, so they are worked out at every fourth pixel
// each way and the pixels between are read off those.
export const PAINT = { base: [125, 67, 48], silt: [118, 112, 92], siltRows: 150, siltCover: 0.9, perM2: 40, step: 4 };
// One patch after another, in the order they go on: where its middle is and how far it reaches (pixels),
// its colour, and how much of what is under it it covers at its middle (it thins evenly to nothing at its edge).
export function paintPatches(width, height, wide, tall) {
  const r = rng(77 + width), patches = [];
  for (let i = 0; i < Math.round(wide * tall * PAINT.perM2); i++) {
    const x = r() * width, y = r() * height, rad = 30 + r() * 220;
    const chalk = r() < 0.45;      // paint gone chalky and pale in places, darker and stained in others
    const tone = chalk ? [170 + r() * 40 | 0, 124 + r() * 30 | 0, 104 + r() * 30 | 0] : [46 + r() * 30 | 0, 22 + r() * 16 | 0, 12 + r() * 12 | 0];
    patches.push({ x, y, rad, tone, cover: 0.05 + r() * 0.1 });
  }
  return patches;
}
export function containerPaint(width, height, wide, tall) {
  const step = PAINT.step, w = Math.ceil(width / step) + 1, h = Math.ceil(height / step) + 1, coarse = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h * 3; i++) coarse[i] = PAINT.base[i % 3];
  for (const { x, y, rad, tone, cover } of paintPatches(width, height, wide, tall)) {
    const i0 = Math.max(0, Math.ceil((x - rad) / step)), i1 = Math.min(w - 1, Math.floor((x + rad) / step));
    const j0 = Math.max(0, Math.ceil((y - rad) / step)), j1 = Math.min(h - 1, Math.floor((y + rad) / step));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot(i * step - x, j * step - y);
      if (d >= rad) continue;
      const a = cover * (1 - d / rad), o = (j * w + i) * 3;
      for (let ch = 0; ch < 3; ch++) coarse[o + ch] += (tone[ch] - coarse[o + ch]) * a;
    }
  }
  const px = new Uint8ClampedArray(width * height * 4), siltTop = height - PAINT.siltRows;
  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / step, j = Math.min(h - 2, Math.floor(v)), fy = v - j;
    const silt = PAINT.siltCover * Math.max(0, (y + 0.5 - siltTop) / PAINT.siltRows);
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / step, i = Math.min(w - 2, Math.floor(u)), fx = u - i;
      const a = (j * w + i) * 3, b = a + w * 3, o = (y * width + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const top = coarse[a + ch] + (coarse[a + 3 + ch] - coarse[a + ch]) * fx, low = coarse[b + ch] + (coarse[b + 3 + ch] - coarse[b + ch]) * fx;
        const paint = top + (low - top) * fy;
        px[o + ch] = paint + (PAINT.silt[ch] - paint) * silt;
      }
      px[o + 3] = 255;
    }
  }
  return px;
}

// Paint for one face of the box, `wide` by `tall` metres, at about 340 pixels a metre so the
// markings stay sharp from a metre away. Only the broad colour and the lettering are painted here.
// The rust, grain and silt come from rustLook below, which has no pixels to run out of. (The first
// version drew its wear as thousands of little rectangles, and up close the wall was a bar code.)
function containerTexture(wide, tall, markings) {
  const c = document.createElement('canvas');
  c.width = Math.round(wide * 344); c.height = Math.round(tall * 335);
  const g = c.getContext('2d');
  g.putImageData(new ImageData(containerPaint(c.width, c.height, wide, tall), c.width, c.height), 0, 0);
  // markings (upside down on the wreck, because the box is)
  g.save();
  g.translate(c.width - 150, c.height - 250); g.rotate(Math.PI);
  g.fillStyle = 'rgba(226,220,204,0.8)';
  if (markings === 'side') {
    g.font = '700 74px Helvetica, Arial, sans-serif';
    g.fillText('MSNU 310482 6', 0, 0);
    g.font = '700 58px Helvetica, Arial, sans-serif';
    g.fillText('42G1', 0, 74);
    g.font = '500 30px Helvetica, Arial, sans-serif';
    g.fillText('MAX GROSS  30480 KG', 0, 132);
    g.fillText('TARE  3750 KG', 0, 172);
  } else {
    g.font = '700 46px Helvetica, Arial, sans-serif';
    g.fillText('MSNU 310482 6', 0, 0);
    g.font = '700 38px Helvetica, Arial, sans-serif';
    g.fillText('42G1', 0, 50);
  }
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// Smooth 3D noise for the surface looks below, shared so each look need not carry its own copy.
export const NOISE3_GLSL = `
  float mHash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float mNoise3(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(mHash3(i), mHash3(i + vec3(1.0, 0.0, 0.0)), f.x), mix(mHash3(i + vec3(0.0, 1.0, 0.0)), mHash3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
               mix(mix(mHash3(i + vec3(0.0, 0.0, 1.0)), mHash3(i + vec3(1.0, 0.0, 1.0)), f.x), mix(mHash3(i + vec3(0.0, 1.0, 1.0)), mHash3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
  }`;

// Steel that has spent years on the seabed: paint faded unevenly, rust where it has failed (pulled
// into runs down the walls), fine pitting, and silt on everything that faces up. All of it is worked
// out from where each point is on the wreck, so it is as sharp at arm's length as from across the
// site, and the frame, doors and walls wear the same weather. Each layer fades out once its detail
// is finer than a pixel, so the wall does not sparkle from a distance.
const RUST = { origin: { value: new THREE.Vector3() } };
function rustLook(shader) {
  shader.uniforms.uRustOrigin = RUST.origin;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nuniform vec3 uRustOrigin;\nvarying vec3 vRustP;\nvarying float vRustUp;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 rustAt = vec4(transformed, 1.0);
      vec3 rustNormal = objectNormal;
      #ifdef USE_INSTANCING
        rustAt = instanceMatrix * rustAt;
        rustNormal = mat3(instanceMatrix) * rustNormal;
      #endif
      mat4 rustFrame = modelMatrix;
      rustFrame[3].xyz -= uRustOrigin;
      vRustP = (rustFrame * rustAt).xyz;
      vRustUp = normalize(mat3(modelMatrix) * rustNormal).y;`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec3 vRustP;
      varying float vRustUp;
      ${NOISE3_GLSL}
      float rustLayer(vec3 p, float fw, float freq) { return mix(0.5, mNoise3(p), clamp(1.5 - fw * freq * 1.2, 0.0, 1.0)); }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      float rustFw = length(fwidth(vRustP));
      float rustBig = mNoise3(vRustP * 0.9 + 7.3);
      float rustMid = rustLayer(vRustP * 4.5, rustFw, 4.5);
      float rustSmall = rustLayer(vRustP * 17.0, rustFw, 17.0);
      float rustRun = rustLayer(vec3(vRustP.x * 26.0, vRustP.y * 1.3, vRustP.z * 26.0), rustFw, 26.0);
      float rustFine = rustLayer(vRustP * 70.0, rustFw, 70.0);
      float rustGrain = rustLayer(vRustP * 240.0, rustFw, 240.0);
      diffuseColor.rgb *= 0.72 + 0.44 * (rustBig * 0.55 + rustMid * 0.45);
      float rustFail = rustBig * 0.3 + rustMid * 0.3 + rustSmall * 0.15 + rustRun * 0.25 + (rustFine - 0.5) * 0.1
        + 0.05 * (1.0 - smoothstep(0.0, 1.3, vRustP.y));                     // worst low down, by the mud
      float rusted = smoothstep(0.56, 0.635, rustFail);
      // Kept well to the red side: water takes the red out of lamp light within a couple of metres,
      // and a true rust orange came out looking like moss.
      vec3 rustColor = mix(vec3(0.085, 0.03, 0.016), vec3(0.3, 0.095, 0.03), rustFine * 0.6 + rustSmall * 0.4);
      diffuseColor.rgb = mix(diffuseColor.rgb, rustColor, rusted * 0.92);
      diffuseColor.rgb *= (0.86 + 0.14 * rustGrain) * (1.0 - 0.4 * rusted * smoothstep(0.58, 0.85, rustFine));
      // what faces up is dusted, in patches: the current keeps a narrow beam or a rail part swept
      float silted = max(smoothstep(0.3, 0.85, vRustUp) * (0.22 + 0.78 * smoothstep(0.34, 0.7, rustSmall * 0.4 + rustMid * 0.6)), 0.16 * rustMid);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.29, 0.23), silted * 0.85);`);
}
rustLook.cacheKey = 'rust-look';

// A seep clam's shell, worked out from where each point is on the valve. The geometry gives a
// point's growth line for free: the further it stands off the plane where the valves meet, the
// nearer the crown it is. From that come the fine growth lines, the brown skin that survives only
// on the young shell near the edge, the chalky worn crown, the dark seam between the valves, and a
// little red flesh showing at the back tip (their blood carries haemoglobin). Mud stains the shell
// just above the line it sits in. An empty valve is bleached, and smooth and paler inside. No two clams wear the same marks.
const shellLook = (empty) => {
  const look = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aGround;\nvarying vec3 vShellP;\nvarying vec3 vShellSeed;\nvarying float vShellUp;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vShellP = position;
        vShellSeed = vec3(0.0);
        vShellUp = 1.0;
        #ifdef USE_INSTANCING
          vShellSeed = (instanceMatrix[3].xyz + vec3(0.0, modelMatrix[3].y, 0.0)) * 7.31;      // (where it is in the world: its mesh hangs at the site's depth)
          vShellUp = dot((instanceMatrix * vec4(position, 1.0)).xyz - instanceMatrix[3].xyz, aGround);      // height above the mud it was set in, square to the slope
        #endif`)
      // The lamps look a shadow up a hand's breadth off a surface, along the way the surface faces, so that
      // nothing shadows itself. The inside of a valve shares its points with the outside, which faces down:
      // the floor of every upturned valve was looked up under the mud, and came back as a black streak. An
      // empty valve is looked up straight off the mud it lies on instead.
      .replace('#include <shadowmap_vertex>', `${empty ? `#ifdef USE_INSTANCING
          transformedNormal = normalize(mat3(viewMatrix) * aGround);
        #endif` : ''}
        #include <shadowmap_vertex>`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vShellP;
        varying vec3 vShellSeed;
        varying float vShellUp;
        ${NOISE3_GLSL}
        float shellBand(float v, float freq) { return mix(0.5, 0.5 + 0.5 * sin(v * freq), clamp(1.5 - fwidth(v) * freq * 0.5, 0.0, 1.0)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float shR = pow(1.0 - pow(clamp(abs(vShellP.x) / ${(C.CLAM.halfWidth * 1.01).toFixed(5)}, 0.0, 1.0), ${(1 / C.CLAM.fullness).toFixed(4)}), ${(1 / C.CLAM.swell).toFixed(4)});   // 0 at the crown, 1 at the edge
        float shFw = length(fwidth(vShellP));
        float shBlotch = mNoise3(vShellP * 60.0 + vShellSeed);
        float shPatch = mNoise3(vShellP * 150.0 + vShellSeed * 1.7 + 4.1);
        float shFine = mix(0.5, mNoise3(vShellP * 520.0 + vShellSeed), clamp(1.5 - shFw * 620.0, 0.0, 1.0));
        vec3 shell = diffuseColor.rgb;
        float shLines = shellBand(shR + (shBlotch - 0.5) * 0.06, 210.0) * 0.7 + shellBand(shR + (shBlotch - 0.5) * 0.14, 46.0) * 0.3;
        ${empty ? `
        if (gl_FrontFacing) {
          shell = mix(shell, vec3(0.8, 0.79, 0.74), 0.75) * (0.84 + 0.16 * shLines) * (0.9 + 0.1 * shFine);
          shell = mix(shell, vec3(0.2, 0.19, 0.16), 0.45 * smoothstep(0.5, 0.8, shBlotch * 0.6 + shPatch * 0.4));       // mud and stain
        } else {
          shell = vec3(0.82, 0.81, 0.77) * (0.93 + 0.07 * shBlotch);
          // A little silt settled in the hollow: thickest on the floor under the crown, thinning up the walls, its
          // edge ragged. Worked out from where the point lies across the valve, so the patch is not cut to the
          // few flat faces the hollow is made of (it was a grey pentagon).
          float shFloor = length((vShellP.yz - vec2(${(C.CLAM_CROWN[0]).toFixed(5)}, ${(C.CLAM_CROWN[1]).toFixed(5)})) / vec2(0.016, 0.03));
          float shSilt = smoothstep(1.0, 0.15, shFloor + (shPatch - 0.5) * 0.7 + (shBlotch - 0.5) * 0.5);
          shell = mix(shell, vec3(0.2, 0.19, 0.16), 0.5 * shSilt * (0.75 + 0.5 * shFine));
        }` : `
        // the skin has flaked off most of the shell: what is left clings in patches, mostly near the edge
        float shSkin = smoothstep(0.56, 0.74, shPatch * 0.5 + shBlotch * 0.5 + (shR - 0.75) * 0.45 + (shFine - 0.5) * 0.08);
        // kept to the red side of brown: the water takes the red out, and a true tan comes back olive
        shell = mix(shell, mix(vec3(0.3, 0.19, 0.09), vec3(0.5, 0.36, 0.18), shPatch) * (0.7 + 0.5 * shLines), shSkin * 0.6);
        shell *= 0.86 + 0.14 * shLines;
        float shWorn = 1.0 - smoothstep(0.12, 0.5, shR + (shBlotch - 0.5) * 0.3);
        shell = mix(shell, vec3(0.86, 0.85, 0.8), shWorn * 0.55) * (1.0 - 0.3 * shWorn * smoothstep(0.62, 0.8, shFine));
        // dark mud clings for a centimetre or two above the line it sits in, however the clam lies
        float shDug = 1.0 - smoothstep(0.008, 0.034, vShellUp + (shBlotch - 0.5) * 0.022);
        shell = mix(shell, vec3(0.06, 0.056, 0.05), shDug * 0.74);
        float shSeam = smoothstep(0.9, 0.975, shR) * clamp(1.6 - fwidth(shR) * 12.0, 0.0, 1.0);
        shell *= 1.0 - 0.62 * shSeam;
        shell = mix(shell, vec3(0.3, 0.06, 0.045), shSeam * 0.7 * smoothstep(-0.038, -0.047, vShellP.z));`}
        diffuseColor.rgb = shell;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        ${empty ? 'if (!gl_FrontFacing) roughnessFactor = 0.32;' : ''}`);
  };
  look.cacheKey = empty ? 'shell-look-empty' : 'shell-look';
  return look;
};

// How an empty valve lies on the mud, as a matrix for its instance. The mud is the drawn facet under it, not
// the worked-out height (see facet() in terrain.js). Hollow side up, a valve rests on the round of its back:
// it is set down until the lowest point of the shell, however it is rocked, stands a hair clear of the mud,
// so the whole hollow shows. (It was set a fixed 11 mm up with a 17 mm deep hollow, so the mud cut through
// the middle of every one: from above a white ring with mud in it, or a white dish with a hole in the
// shape of a keyhole.) Hollow side down, it lies on its rim, pressed a little way in, at more of a slant.
// rock, turn and roll are random numbers from -0.5 to 0.5 (turn: 0 to 1).
export const VALVE_REST = { clear: 0.0005, rockUp: 0.24, rockDown: 0.3, rollDown: 0.5, sunk: 0.002 };
export function restValve(seabed, shape, px, pz, sc, hollowUp, rock, turn, roll, out = new THREE.Matrix4()) {
  const f = facet(seabed, px, pz, _f), R = VALVE_REST;
  _eY.set(rock * (hollowUp ? R.rockUp : R.rockDown), turn * 6.28, (hollowUp ? -1.57 : 1.57) + roll * (hollowUp ? R.rockUp : R.rollDown));
  _q.setFromEuler(_eY);
  let lift = -R.sunk * sc;
  if (hollowUp) {
    let low = Infinity;
    for (let i = 0; i < shape.count; i++) low = Math.min(low, _v.fromBufferAttribute(shape, i).applyQuaternion(_q).y);
    lift = R.clear - low * sc;
  }
  _n.set(f.nx, f.ny, f.nz);
  _q.premultiply(_qn.setFromUnitVectors(_up, _n));
  return out.compose(_p.set(px, f.h, pz).addScaledVector(_n, lift), _q, _s.set(sc, sc, sc));
}

// One corrugated wall, length along X, height along Y, ribs standing out in Z.
function corrugated(len, height, period = 0.277, depth = 0.036) {
  const pos = [], uv = [], idx = [];
  const n = Math.round(len / period);
  const prof = [[0, 0], [0.27, 0], [0.37, 1], [0.63, 1], [0.73, 0]];
  let col = 0;
  for (let i = 0; i < n; i++) for (const [fx, fz] of prof) {
    const x = -len / 2 + (i + fx) * (len / n);
    pos.push(x, 0, fz * depth, x, height, fz * depth);
    uv.push((x + len / 2) / len, 0, (x + len / 2) / len, 1);
    col++;
  }
  pos.push(len / 2, 0, 0, len / 2, height, 0); uv.push(1, 0, 1, 1); col++;
  for (let i = 0; i < col - 1; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Twenty-two years of snow have come down on the container. On the upturned floor it lies in the bays
// between the cross members, which keep the current off it: a finger deep, deeper where it has drifted
// against the steel, and swept thin in a few places. `x0` and `x1` are the faces of the steel either
// side of the bay, `half` how far the bay runs each way from the centre line. Depth in metres above the plate;
// a little below nothing where the plate is bare, so the edge of a bare patch is the plate cutting through.
export function siltDepth(x, z, x0, x1, half) {
  const a = x - x0, b = x1 - x, e = half - Math.abs(z);
  if (a < 0 || b < 0 || e < 0) return 0;
  let d = 0.014 + 0.016 * (0.5 + 0.5 * gnoise(x * 0.8 + 3.1, z * 0.8, 71));
  d += 0.034 * Math.exp(-b / 0.045) + 0.012 * Math.exp(-a / 0.035);       // drifted against the steel, most on the side the current leaves it
  d += 0.022 * Math.exp(-e / 0.07);                                       // and into the ends of the bay, under the rails
  d += 0.007 * gnoise(x * 13.0, z * 13.0, 72) + 0.003 * gnoise(x * 37.0, z * 37.0, 73);       // lumps
  const swept = smoothstep(0.1, 0.5, 0.5 + 0.5 * gnoise(x * 0.33 + 9.0, z * 1.1, 74));
  return Math.min(0.1, d * (0.2 + 0.8 * swept) - 0.006 * (1 - swept));
}

// The bays of the upturned floor, for anything that lies in one: each [x0, x1] between two faces of steel.
function floorBays(L) {
  const step = (L - 0.6) / 37, bays = [[-L / 2 + 0.1, -L / 2 + 0.275]];
  for (let i = 0; i < 37; i++) bays.push([-L / 2 + 0.3 + i * step + 0.025, -L / 2 + 0.3 + (i + 1) * step - 0.025]);
  bays.push([L / 2 - 0.275, L / 2 - 0.1]);
  return bays;
}

function siltDrape(L, Wd) {
  const half = Wd / 2 - 0.1, NX = 8, NZ = 48, pos = [], idx = [];
  for (const [x0, x1] of floorBays(L)) {
    const base = pos.length / 3;
    for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) {
      const x = x0 + (x1 - x0) * i / NX, z = -half + 2 * half * j / NZ;
      pos.push(x, siltDepth(x, z, x0, x1, half), z);      // height above the plate: the mesh is set down on it
    }
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
      const p = base + i * (NZ + 1) + j, q = p + NZ + 1;
      idx.push(p, p + 1, q, p + 1, q + 1, q);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Settled snow is not one colour: paler and darker drifts, clumps, and pale flecks of shell and fresh fall.
function drapeLook(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vDrapeP;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDrapeP = position;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec3 vDrapeP;
      ${NOISE3_GLSL}
      float drapeLayer(vec3 p, float fw, float freq) { return mix(0.5, mNoise3(p), clamp(1.5 - fw * freq * 1.2, 0.0, 1.0)); }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      float drapeFw = length(fwidth(vDrapeP));
      float drapeBig = mNoise3(vDrapeP * 1.6 + 3.1);
      float drapeMid = drapeLayer(vDrapeP * 8.0 + 1.7, drapeFw, 8.0);
      float drapeClump = drapeLayer(vDrapeP * 46.0, drapeFw, 46.0);
      float drapeGrain = drapeLayer(vDrapeP * 230.0, drapeFw, 230.0);
      diffuseColor.rgb *= 0.7 + 0.5 * (drapeBig * 0.45 + drapeMid * 0.55);
      diffuseColor.rgb *= (0.86 + 0.28 * drapeClump) * (0.92 + 0.16 * drapeGrain);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.7, 0.68, 0.56), 0.4 * smoothstep(0.7, 0.84, drapeGrain) * smoothstep(0.35, 0.65, drapeClump));
      // where it lies only millimetres thick the dark plate shows through it, in patches
      diffuseColor.rgb = mix(vec3(0.085, 0.07, 0.058), diffuseColor.rgb, smoothstep(-0.003, 0.013, vDrapeP.y + (drapeClump - 0.5) * 0.01 + (drapeMid - 0.5) * 0.008));`);
}
drapeLook.cacheKey = 'silt-drape';

function buildContainer() {
  const L = 12.19, Wd = 2.44, H = 2.59;
  const group = new THREE.Group();
  const weathered = (params) => waterize(new THREE.MeshStandardMaterial(params), rustLook);
  const skin = weathered({ map: containerTexture(L - 0.3, H - 0.3, 'side'), roughness: 0.86, metalness: 0.15, side: THREE.DoubleSide });
  // the end wall gets paint of its own: sharing the side wall's squeezed 12 m of it into 2 m
  const endSkin = weathered({ map: containerTexture(Wd - 0.3, H - 0.3, 'end'), roughness: 0.86, metalness: 0.15, side: THREE.DoubleSide });
  const steel = weathered({ color: 0x7d4330, roughness: 0.84, metalness: 0.25 });        // frame and doors: the same paint as the walls
  const rusty = weathered({ color: 0x5a3220, roughness: 0.9, metalness: 0.3 });
  for (const sz of [-1, 1]) {
    const wall = new THREE.Mesh(corrugated(L - 0.3, H - 0.3), skin);
    wall.position.set(0, 0.15, sz * (Wd / 2 - 0.03));
    if (sz < 0) wall.rotation.y = Math.PI;
    group.add(wall);
  }
  const end = new THREE.Mesh(corrugated(Wd - 0.3, H - 0.3), endSkin);
  end.rotation.y = -Math.PI / 2; end.position.set(-L / 2 + 0.03, 0.15, 0);
  group.add(end);
  // doors
  for (const sz of [-1, 1]) {
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.05, H - 0.34, Wd / 2 - 0.17), steel);       // the pair meet at a 1 cm seam
    door.position.set(L / 2 - 0.04, H / 2, sz * (Wd / 4 - 0.08));
    group.add(door);
    for (const off of [0.28, 0.72]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, H - 0.2, 8), steel);
      rod.position.set(L / 2 + 0.01, H / 2, sz * (Wd / 2 - 0.1) * off * 1.3);
      group.add(rod);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.42), steel);
      handle.position.set(L / 2 + 0.03, H * 0.42 + off * 0.2, sz * (Wd / 2 - 0.1) * off * 1.3 - sz * 0.15);
      group.add(handle);
    }
  }
  // frame: posts, rails, corner castings
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, H, 0.16), steel);
    post.position.set(sx * (L / 2 - 0.08), H / 2, sz * (Wd / 2 - 0.08));
    group.add(post);
    for (const y of [0.06, H - 0.06]) {
      const cast = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.13, 0.19), rusty);
      cast.position.set(sx * (L / 2 - 0.09), y, sz * (Wd / 2 - 0.09));
      group.add(cast);
    }
  }
  for (const sz of [-1, 1]) for (const y of [0.08, H - 0.08]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(L - 0.2, 0.16, 0.1), steel);
    rail.position.set(0, y, sz * (Wd / 2 - 0.05));
    group.add(rail);
  }
  for (const sx of [-1, 1]) for (const y of [0.08, H - 0.08]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, Wd - 0.2), steel);
    rail.position.set(sx * (L / 2 - 0.05), y, 0);
    group.add(rail);
  }
  // it lies on its roof, so the floor and its cross members face up
  const floor = new THREE.Mesh(new THREE.BoxGeometry(L - 0.1, 0.04, Wd - 0.1), weathered({ color: 0x4a4238, roughness: 0.9, metalness: 0.2 }));
  floor.position.set(0, H - 0.16, 0);
  group.add(floor);
  const beams = [];
  for (let i = 0; i < 38; i++) beams.push(_m.clone().compose(_p.set(-L / 2 + 0.3 + i * ((L - 0.6) / 37), H - 0.08, 0), _q.identity(), _s.set(1, 1, 1)));
  group.add(instanced(new THREE.BoxGeometry(0.05, 0.13, Wd - 0.12), rusty, beams));
  const roof = new THREE.Mesh(new THREE.BoxGeometry(L - 0.1, 0.04, Wd - 0.1), steel);
  roof.position.set(0, 0.03, 0);
  group.add(roof);
  group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const drape = new THREE.Mesh(siltDrape(L, Wd), waterize(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.47, 0.445, 0.355), roughness: 1, metalness: 0 }), drapeLook));
  drape.position.y = H - 0.14;
  drape.receiveShadow = true;                                  // the cross members' shadows lie across it; it is too low to throw one
  group.add(drape);
  // the side walls as built above, for anything that has to sit on them: `n` corrugations along `len`,
  // valleys `z` out from the centre line and rib crests `depth` further
  const wall = { len: L - 0.3, n: Math.round((L - 0.3) / 0.277), z: Wd / 2 - 0.03, depth: 0.036 };
  return { group, L, Wd, H, wall };
}

// The worm clusters on the container: [worms in the cluster, the seed it is grown from, how many of them].
// Eight shapes, from one worm alone to a tangle of thirteen, each set down at its own turn and size:
// about 1,300 worms in 520 clusters. (It was 420 copies of one cluster of five.)
export const WORM_CLUSTERS = [[13, 7, 12], [8, 6, 26], [5, 8, 46], [3, 4, 72], [2, 3, 70], [2, 11, 70], [1, 8, 112], [1, 9, 112]];
export const TANGLE = 5;      // tube worms: this many or more in a cluster is a tangle, and can be photographed as one
// How far each of the wrecks' own animals reaches from its middle at its own size (m): the room a shell is given on
// the steel, and what a camera frames each by.
export const SHELL = { scallop: 0.032, whelk: 0.05, osedax: 0.05 };

// Tube worms cement their tubes to whatever they settle on, and the container's side walls are
// corrugated: ribs 3.6 cm proud, one every 28 cm. Each point of a worm cluster carries the spot it is
// stuck down at (aHug, set in creatures.js), and this seats it on the steel under that spot, so a tube
// that crosses a rib climbs over it. (Set down as one stiff piece on a flat plane just clear of the
// ribs, more than half the clusters hung in the water 4 cm off the wall.) Clusters on the flat faces,
// the doors and the upturned floor, are left as they were placed.
const HUG = { turn: { value: new THREE.Matrix3() }, at: { value: new THREE.Vector3() } };
function wallHug(wall, postZ) {
  const f = (v) => v.toFixed(5);
  const hug = (shader) => {
    shader.uniforms.uHugTurn = HUG.turn;
    shader.uniforms.uHugAt = HUG.at;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aHug;\nuniform mat3 uHugTurn;\nuniform vec3 uHugAt;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 hugUp = uHugTurn * instanceMatrix[1].xyz;                        // the way the cluster's base faces, in the box's own frame
          float hugS = length(hugUp);
          if (abs(hugUp.z) > 0.9 * hugS) {                                      // sideways: it is on a side wall
            vec3 hugMid = uHugTurn * (instanceMatrix[3].xyz - uHugAt);          // the middle of the cluster
            float hugX = abs(hugMid.x + (uHugTurn * (mat3(instanceMatrix) * vec3(aHug.x, 0.0, aHug.y))).x);
            float hugF = fract((hugX + ${f(wall.len / 2)}) / ${f(wall.len / wall.n)});       // how far across its corrugation
            float hugRib = clamp((hugF - 0.27) / 0.1, 0.0, 1.0) * clamp((0.73 - hugF) / 0.1, 0.0, 1.0);
            float hugWant = hugX > ${f(wall.len / 2)} ? ${f(postZ)} : ${f(wall.z)} + ${f(wall.depth)} * hugRib;   // past the wall's end is the corner post
            transformed.y += (hugWant - abs(hugMid.z)) / hugS;
          }
        #endif`);
  };
  hug.cacheKey = 'wall-hug';
  return hug;
}

// ------------------------------------------------------------------------- whale ----------
// A bone blade standing on its root: `len` along X and `thick` across at the root, `h` tall, narrowing
// to `taper` of that toward the tip, which leans `sweep` along X. Whale vertebrae carry three of these
// each (one up, one out to each side). A real one is lens-shaped across, swells where it grows out of
// the vertebra, and ends blunt and rounded. (As plain boxes they looked like toy bricks, and as
// square-cut slabs like a row of fence slats.)
function blade(len, h, thick, taper = 0.5, sweep = 0) {
  const NV = 6, NA = 8, pos = [], idx = [];
  for (let j = 0; j <= NV; j++) {
    const v = j / NV;
    const tip = Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (v - 0.7) / 0.3), 2)));      // the last third rounds over
    const a = 0.5 * len * (1 - (1 - taper) * v) * (0.5 + 0.5 * tip);
    const b = 0.5 * thick * (1 + 0.9 * Math.pow(1 - Math.min(1, v / 0.25), 2)) * (1 - 0.45 * v) * (0.4 + 0.6 * tip);
    const lean = sweep * v * (0.55 + 0.45 * v);
    for (let i = 0; i < NA; i++) {
      const th = (i / NA) * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
      pos.push(Math.sign(c) * Math.pow(Math.abs(c), 0.8) * a + lean, h * (v - 0.035 * (1 - tip)), Math.sign(sn) * Math.pow(Math.abs(sn), 0.8) * b);
    }
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NA; i++) {
    const i2 = (i + 1) % NA, p0 = j * NA + i, p1 = j * NA + i2;
    idx.push(p0, p0 + NA, p1, p1, p0 + NA, p1 + NA);
  }
  const top = pos.length / 3;
  pos.push(sweep, h, 0);
  for (let i = 0; i < NA; i++) idx.push(NV * NA + i, top, NV * NA + (i + 1) % NA);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// The body of a vertebra, lying along X: a short drum with a waist, a raised rim at each end, and
// end faces dished in where the disc of gristle sat. A plain cylinder as long as the gap to the next
// one made the whole backbone one smooth pipe.
function centrum(R, L) {
  const h = L / 2;
  const g = new THREE.LatheGeometry([[0.002, -0.86], [0.5, -0.93], [0.84, -1], [0.97, -0.9], [1, -0.72], [0.91, -0.4], [0.87, 0], [0.91, 0.4], [1, 0.72], [0.97, 0.9], [0.84, 1], [0.5, 0.93], [0.002, 0.86]]
    .map(([r, y]) => new THREE.Vector2(r * R, y * h)), 12);
  g.deleteAttribute('uv');
  g.rotateZ(Math.PI / 2);
  return g;
}

// A bar of bone along a path: `size(t)` gives half its width across and half its depth at each point.
// Its section is a rounded rectangle, not a circle. Flat faces and tight corners are what tell a
// plate or a prong of bone from a sausage. `across` fixes which way its width lies, for a plate whose
// edges are not parallel.
function bar(pts, size, sides = 16, sq = 2.8, across = null) {
  const n = pts.length, pos = [], idx = [];
  const t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    t.copy(pts[Math.min(n - 1, i + 1)]).sub(pts[Math.max(0, i - 1)]).normalize();
    if (across) a.copy(across); else a.crossVectors(_up, t).normalize();        // level, across the bar
    b.crossVectors(t, a).normalize();          // the bar's own up
    const [w, h] = size(i / (n - 1));
    for (let k = 0; k < sides; k++) {
      const th = (k / sides) * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
      const cx = Math.sign(c) * Math.abs(c) ** (2 / sq) * w, sy = Math.sign(sn) * Math.abs(sn) ** (2 / sq) * h;
      pos.push(p.x + a.x * cx + b.x * sy, p.y + a.y * cx + b.y * sy, p.z + a.z * cx + b.z * sy);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) {
    const p0 = i * sides + k, p1 = i * sides + (k + 1) % sides, q0 = p0 + sides, q1 = p1 + sides;
    idx.push(p0, p1, q0, p1, q1, q0);
  }
  const c0 = pos.length / 3, c1 = c0 + 1, last = (n - 1) * sides;
  pos.push(pts[0].x, pts[0].y, pts[0].z, pts[n - 1].x, pts[n - 1].y, pts[n - 1].z);
  for (let k = 0; k < sides; k++) idx.push(c0, (k + 1) % sides, k, c1, last + k, last + (k + 1) % sides);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// A whale's flipper is an arm. A fan of shoulder blade, one short thick upper arm bone, two flat forearm
// bones side by side, a handful of wrist pebbles, and four fingers, each a row of small waisted bones that
// get smaller toward the tip. With the gristle gone they lie flat on the mud where the flipper came to
// rest: in order, no longer touching, a few knocked out of line. (They were a half disc, a cylinder and
// three straight sticks.) `at` is the shoulder joint, at the height of the mud there; the arm points `swing`
// radians back toward the tail from straight out to the side; `side` is +1 or -1 for which side of the
// whale; `r` is a random source. Every bone rests on the mud and has settled a little way into it, the
// heavy ones furthest: none is under it. (At first the small ones were laid at the height the skeleton
// is measured from, which is under the mud, and the whole hand was buried.)
// Gives back the bones, each with whether it is one of the darker ones, and points on them for worms.
export function flipper(at, swing, side, r) {
  const bones = [], spots = [], mud = at.y;
  const d = V(Math.sin(swing), 0, side * Math.cos(swing)), p = V(-side * d.z, 0, side * d.x);      // along the arm, and across it toward its leading edge
  const P = (along, across, y) => V(at.x + d.x * along + p.x * across, y, at.z + d.z * along + p.z * across);
  const blunt = (t, a = 0.12) => Math.sqrt(Math.min(1, t / a + 0.04) * Math.min(1, (1 - t) / a + 0.04));      // a bone's ends are rounded off

  // The shoulder blade: a thick socket at the joint, a short neck, then a thin fan lying back toward the
  // ribs, wider than it is long and lopsided, with one edge propped a little off the mud.
  const SL = 0.56, fan = [];
  for (let j = 0; j <= 16; j++) { const t = j / 16; fan.push(P(-0.05 - t * SL, -0.07 * t * t, mud + 0.03 + 0.05 * t)); }
  const fanW = (t) => (t < 0.7 ? 0.065 + 0.275 * smoothstep(0.08, 0.7, t) : 0.34 * Math.sqrt(Math.max(0, 1 - ((t - 0.7) / 0.3) ** 2))) * Math.sqrt(Math.min(1, t / 0.06 + 0.3));
  bones.push([bar(fan, (t) => [fanW(t), (0.011 + 0.032 * Math.exp(-((t / 0.16) ** 2))) * (1 - 0.5 * smoothstep(0.8, 1, t))], 18, 2.2, V(p.x, 0.13, p.z).normalize()), 0]);
  // the flat tongue of bone that stands forward from its neck
  const tongue = [];
  for (let j = 0; j <= 6; j++) { const t = j / 6; tongue.push(P(-0.13 + 0.07 * t, 0.05 + 0.2 * t, mud + 0.036 + 0.012 * t)); }
  bones.push([bar(tongue, (t) => [(0.04 - 0.012 * t) * blunt(t, 0.2), 0.012 * blunt(t, 0.2)], 12, 2.4), 0]);
  spots.push([fan[9].x, fan[9].y + 0.02, fan[9].z], [fan[5].x, fan[5].y + 0.03, fan[5].z]);

  // The upper arm: a ball at the shoulder, a waist, and a broad flat end at the elbow. Half sunk.
  const hum = [];
  for (let j = 0; j <= 10; j++) { const t = j / 10; hum.push(P(0.03 + 0.31 * t, 0.012 * Math.sin(t * 3.1), mud + 0.052 - 0.02 * t)); }
  bones.push([bar(hum, (t) => { const e = blunt(t, 0.16), ball = Math.exp(-((t / 0.3) ** 2)); return [(0.05 + 0.04 * ball + 0.04 * t ** 3) * e, (0.042 + 0.036 * ball - 0.012 * t) * e]; }, 16, 2.3, p), 0]);
  spots.push([hum[3].x, hum[3].y + 0.07, hum[3].z]);

  // The forearm: two flat bones. The one on the leading edge is the broader; the other carries the point
  // of the elbow, and has slid a little away at the wrist.
  const fore = (a0, c0, a1, c1, w0, w1, elbow, dark) => {
    const pts = [];
    for (let j = 0; j <= 12; j++) { const t = j / 12; pts.push(P(a0 + (a1 - a0) * t, c0 + (c1 - c0) * t, mud + 0.017)); }
    // broad at both ends and drawn in between them: with straight edges it was a plank
    bones.push([bar(pts, (t) => { const e = blunt(t, 0.17); return [(w0 + (w1 - w0) * t + elbow * Math.exp(-((t / 0.14) ** 2))) * (0.74 + 0.26 * Math.abs(2 * t - 1) ** 1.5) * e, 0.026 * (0.85 + 0.15 * Math.abs(2 * t - 1)) * e]; }, 14, 2.1), dark]);
  };
  fore(0.38, 0.052, 0.8, 0.088, 0.04, 0.062, 0, 0);
  fore(0.36, -0.058, 0.77, -0.13, 0.031, 0.05, 0.03, 1);

  // the wrist: flat pebbles of bone in two rough rows
  for (let k = 0; k < 6; k++) {
    const g = new THREE.SphereGeometry(0.024 + r() * 0.014, 8, 6);
    g.deleteAttribute('uv');
    g.scale(1, 0.55, 0.8 + r() * 0.3); g.rotateY(r() * 3);
    const at2 = P(0.848 + (k % 2) * 0.064 + (r() - 0.5) * 0.024, -0.115 + (k / 5) * 0.215 + (r() - 0.5) * 0.024, mud + 0.009);
    g.translate(at2.x, at2.y, at2.z);
    bones.push([g, k % 3 === 1 ? 1 : 0]);
  }

  // Four fingers. Each bone is waisted like an hourglass, shorter and narrower than the one before it,
  // and every finger bends back toward the trailing edge as it goes. One bone in seven has been knocked
  // out of its row.
  const root = [0.108, 0.04, -0.032, -0.104], lean = [0.2, 0.06, -0.1, -0.3], count = [3, 5, 5, 3];
  for (let f = 0; f < 4; f++) {
    const outer = f === 0 || f === 3;
    let a = outer ? 0.955 : 0.975, c = root[f], ang = lean[f], len = outer ? 0.1 : 0.125;
    for (let k = 0; k < count[f]; k++) {
      ang -= 0.07;
      let a0 = a, c0 = c, turn = ang + (r() - 0.5) * 0.22;
      if (r() < 0.14) { a0 += (r() - 0.5) * 0.12; c0 += (r() - 0.5) * 0.16; turn += (r() - 0.5) * 2; }
      const w = 0.03 - 0.0035 * k - (outer ? 0.003 : 0), L = len, pts = [];
      for (let j = 0; j <= 8; j++) { const t = j / 8; pts.push(P(a0 + Math.cos(turn) * L * t, c0 + Math.sin(turn) * L * t, mud + 0.008)); }
      bones.push([bar(pts, (t) => { const e = blunt(t, 0.1), waist = Math.abs(2 * t - 1); return [w * (0.54 + 0.46 * waist ** 1.4) * e, 0.015 * (0.72 + 0.28 * waist) * e]; }, 10, 2.2), r() < 0.3 ? 1 : 0]);
      a += Math.cos(ang) * (len + 0.016); c += Math.sin(ang) * (len + 0.016); len *= 0.8;
    }
  }
  return { bones, spots };
}

// A young gray whale, long dead. Returns the merged bones plus points on them where worms grow.
// The bones are measured up from a floor that lies SUNK under the mud: the whole skeleton has settled that far.
const SUNK = 0.045;
function buildWhale() {
  const parts = [], spots = [], r = rng(91);
  const bone = (g, dark = 0) => parts.push(paint(g, dark ? 0x6f6450 : 0x8f8468, dark ? 0xb8ac8c : 0xd9cfae, -0.05, 0.25));
  // spine: a lazy S along +X, head at the -X end
  const spine = [];
  const N = 54;
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1), x = -1.6 + t * 7.4;
    spine.push(V(x, 0, Math.sin(t * 2.6) * 0.55 - 0.2 * t));
  }
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1), p = spine[i];
    // A whale this long has vertebrae about a hand and a half across and two thirds as long. (They were
    // twice as thick as that, and longer than the space each one had.)
    const size = 0.062 + 0.05 * Math.sin(Math.min(1, t * 1.9) * Math.PI * 0.55) * (1 - Math.pow(t, 3) * 0.86) + 0.02 * Math.exp(-((t / 0.07) ** 2));      // the neck bones are broad
    const yaw = Math.atan2(spine[Math.min(N - 1, i + 1)].z - spine[Math.max(0, i - 1)].z, spine[Math.min(N - 1, i + 1)].x - spine[Math.max(0, i - 1)].x);
    const tumble = t > 0.55 ? (r() - 0.5) * 1.2 : (r() - 0.5) * 0.25;   // the tail end has fallen about
    const piece = [centrum(size, Math.min(0.114, Math.max(0.09, size * 1.15)))];
    let tall = 0;
    if (t < 0.7) {
      // the blade on top leans back toward the tail; the two at the sides are broad paddles that droop a little
      tall = size * (1.3 + 1.3 * Math.sin(t * Math.PI)) * (0.85 + r() * 0.3);
      const spineUp = blade(size * 0.8, tall, size * 0.26, 0.7, size * 0.75);
      spineUp.translate(0, size * 0.75, 0);
      piece.push(spineUp);
      const reach = size * (1.1 + 0.9 * Math.sin(Math.min(1, t * 1.6) * Math.PI)) * (0.85 + r() * 0.3);
      for (const sz of [-1, 1]) {
        const wing = blade(size * 0.72, reach, size * 0.18, 0.8, size * 0.2);
        wing.rotateX(sz * (Math.PI / 2 + 0.16));
        wing.translate(0, -size * 0.1, sz * size * 0.75);
        piece.push(wing);
      }
    }
    for (const g of piece) {
      place(g, p.x, size * 0.75, p.z, tumble * 0.5, -yaw, tumble);
      bone(g, i % 3 === 0);
    }
    if (r() < 0.75) spots.push([p.x, size * 1.75, p.z]);
    if (t < 0.7 && r() < 0.6) { const lean = size * 0.75 * 0.49; spots.push([p.x + lean * Math.cos(yaw), size * 1.5 + tall * 0.6, p.z + lean * Math.sin(yaw)]); }      // on the blade, not in the water above it
    // ribs on the chest vertebrae
    if (i >= 6 && i <= 19) {
      const k = (i - 6) / 13, len = 0.75 + 0.55 * Math.sin(k * Math.PI);
      for (const sz of [-1, 1]) {
        const fallen = r() < 0.4, pts = [];
        for (let j = 0; j <= 8; j++) {
          const u = j / 8, a = u * 2.1;
          const out = Math.sin(a) * len * 0.62, up = fallen ? 0.04 + 0.03 * Math.sin(u * 3) : (Math.cos(a) * 0.5 + 0.5) * len * 0.5 - (1 - Math.cos(a)) * 0.0;
          pts.push(V(p.x + u * 0.25 + (fallen ? u * (r() - 0.3) * 0.4 : 0), fallen ? up : size * 1.2 + up * (1 - u * 0.75), p.z + sz * (size + out * (fallen ? 1.25 : 1))));
        }
        bone(tubeAlong(pts, (u) => 0.03 - 0.012 * u, 6), r() < 0.3);
        const mid = pts[4];
        spots.push([mid.x, mid.y + 0.03, mid.z]);
        if (r() < 0.5) spots.push([pts[6].x, pts[6].y + 0.03, pts[6].z]);
      }
    }
  }
  // ---- skull ----
  // A gray whale's skull is a long arched beak on a low braincase, two metres of it here. From above
  // it is an arrow: narrow at the snout, widening back to two flat plates of bone that roofed the
  // eyes, and behind those two thick prongs that held the jaw. Between plate and prong on each side
  // is a hole clean through, where the jaw muscle ran. The beak is two flat plates with a raised strip
  // along each side of an open groove down the middle, which ends in the nostrils, well back from the
  // tip. Behind them the roof climbs to a crest, and from there a flat shield slopes down to the back,
  // walled by a sharp ridge on each side. The beak is arched, so the skull rests on its tip and on its
  // back, and the roof of the mouth stands clear of the mud between the two.
  // (It was one smooth tube, oval all the way along, with round rods for prongs: it looked blown up,
  // like a pool toy. Bone is plates, edges, ridges and holes.)
  const head = spine[0], SKL = 2.2, tipX = head.x - 0.15 - SKL;
  const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const curve = (k) => (t) => {      // a smooth curve through values spaced evenly from the snout (0) to the back of the skull (1)
    const n = k.length - 1, x = Math.min(0.9999, Math.max(0, t)) * n, i = Math.floor(x), f = x - i;
    const a = k[Math.max(0, i - 1)], b = k[i], c = k[i + 1], d = k[Math.min(n, i + 2)];
    return 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f);
  };
  const sTop = curve([0.07, 0.15, 0.22, 0.27, 0.31, 0.34, 0.36, 0.42, 0.47, 0.35, 0.22]);      // the highest line along it
  const sBot = curve([0.02, 0.07, 0.12, 0.16, 0.19, 0.20, 0.17, 0.10, 0.04, 0.03, 0.08]);      // the keel underneath
  const sWid = curve([0.04, 0.085, 0.125, 0.155, 0.18, 0.205, 0.23, 0.24, 0.17, 0.40, 0.26]);   // half its width, without plates and prongs
  const skX = (u) => tipX + u * SKL, skZ = (u) => head.z + (1 - u) * 0.12;
  const SEAM = 10 / 24;              // how far out from the middle the two bones of each side of the beak meet
  const section = (u) => {
    const top = sTop(u), bot = sBot(u), k = sstep(0.67, 0.8, u);           // k: 0 on the beak, 1 on the braincase
    const edge = bot + (top - bot) * (0.38 - 0.08 * k);                    // the height of the rim down each side
    // The shield starts as a point at the top of the skull and widens to the back. Beside the point the
    // roof slopes away gently to the eye plates; further back it drops as a wall.
    return { top, bot, k, edge, eT: Math.min(0.008 + 0.037 * k, 0.8 * (edge - bot)), crest: 0.16 + 0.54 * sstep(0.74, 0.97, u), slope: 0.5 - 0.24 * sstep(0.76, 0.88, u), back: sstep(0.8, 0.88, u) };
  };
  // the height of the top of the skull, `u` along it and `q` across it (-1 to 1)
  const yTop = (S, u, q) => {
    const a = Math.abs(q), rim = S.eT * Math.sqrt(Math.max(0, 1 - a ** 6)), R = S.top - S.edge - S.eT;
    // beak: a plate rising gently from the rim, a step up to the strip beside the groove, the groove
    const groove = 0.55 * sstep(0.03, 0.12, u) * (1 - sstep(0.07, 0.24, a));
    // (strips and groove stop at the nostrils: carried on up the forehead, their ends stood up like a pair of ears)
    const f = a >= SEAM ? 0.68 * (1 - ((a - SEAM) / (1 - SEAM)) ** 1.8) : 0.68 + (0.32 * sstep(SEAM, 0.3, a) - groove) * (1 - sstep(0.6, 0.69, u));
    const beak = S.edge + rim + R * f;
    // braincase: the flat shield, the ridge along its edge, then a wall straight down to a ledge
    const fall = sstep(S.crest, Math.min(0.98, S.crest + S.slope), a), ledge = S.edge + rim + 0.015 * (1 - a);
    const brain = ledge + (S.top - 0.018 * S.back * (1 - Math.min(1, a / S.crest) ** 2) - ledge) * (1 - fall ** 0.8) + 0.012 * S.back * Math.exp(-(((a - S.crest) / 0.06) ** 2));
    const nostril = 0.07 * Math.exp(-(((u - 0.625) / 0.035) ** 2)) * Math.exp(-((a / 0.3) ** 2));
    return beak + (brain - beak) * S.k - nostril;
  };
  const yBot = (S, a) => S.edge - S.eT * Math.sqrt(Math.max(0, 1 - a ** 6)) - Math.max(0, S.edge - S.bot - S.eT) * (1 - a ** 1.4);
  {
    const NU = 60, NT = 49, NB = 23, NS = NT + NB, pos = [], shade = [], idx = [];
    for (let i = 0; i <= NU; i++) {
      const u = i / NU, S = section(u);
      const nose = Math.max(0.03, Math.sqrt(Math.max(0, 1 - Math.max(0, (0.04 - u) / 0.04) ** 2)));      // the snout closes in a curve
      const W = sWid(u) * nose * (1 - 0.12 * sstep(0.97, 1, u)), squeeze = 0.25 + 0.75 * nose;
      for (let j = 0; j < NS; j++) {
        // round the section: across the top from one rim to the other, then back underneath
        const q = j < NT ? 1 - (2 * j) / (NT - 1) : -1 + (2 * (j - NT + 1)) / (NB + 1), a = Math.abs(q);
        let y, dark;
        if (j < NT) {
          const seam = Math.abs(j - (NT - 1) / 2) === 10 ? (1 - sstep(0.6, 0.69, u)) * sstep(0.05, 0.15, u) : 0;
          y = yTop(S, u, q) - 0.006 * seam;
          // Lamps beside the camera light every hollow flat. What should be in shadow is stained darker.
          const groove = (1 - sstep(0.07, 0.24, a)) * sstep(0.03, 0.12, u) * (1 - sstep(0.6, 0.69, u));
          const hole = Math.exp(-(((u - 0.625) / 0.035) ** 2)) * Math.exp(-((a / 0.26) ** 2));
          const wall = S.back * sstep(S.crest, S.crest + 0.2, a) * (1 - 0.5 * sstep(0.85, 1, a));
          dark = Math.min(0.95, 0.4 * seam + 0.35 * groove + 0.95 * hole + 0.32 * wall);
        } else { y = yBot(S, a); dark = 0.25 * (1 - a ** 4); }
        pos.push(skX(u), S.edge + (y - S.edge) * squeeze, skZ(u) + W * q); shade.push(dark);
      }
    }
    for (let i = 0; i < NU; i++) for (let j = 0; j < NS; j++) {
      const a = i * NS + j, b = i * NS + (j + 1) % NS, c = a + NS, d = b + NS;
      idx.push(a, c, b, b, c, d);
    }
    // The back of a skull is a wall, not a point. It gets a face of its own, so the edge round it stays sharp.
    const back = pos.length / 3, SB = section(1);
    for (let j = 0; j < NS; j++) { const o = (NU * NS + j) * 3; pos.push(pos[o], pos[o + 1], pos[o + 2]); shade.push(0.22); }
    pos.push(skX(1) + 0.012, (SB.top + SB.bot) / 2, skZ(1)); shade.push(0.22);
    for (let j = 0; j < NS; j++) idx.push(back + NS, back + (j + 1) % NS, back + j);
    const tip = pos.length / 3;
    pos.push(skX(0) - 0.004, section(0).edge, skZ(0)); shade.push(0);
    for (let j = 0; j < NS; j++) idx.push(tip, j, (j + 1) % NS);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    bone(g);
    const col = g.attributes.color;
    for (let i = 0; i < col.count; i++) { const k = 1 - shade[i]; col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k); }
  }
  {
    // the hole in the back of the skull that the spinal cord left by
    const hole = new THREE.SphereGeometry(0.036, 10, 8);
    hole.deleteAttribute('uv');
    hole.scale(0.25, 1, 0.85); hole.translate(skX(1) + 0.012, 0.15, skZ(1));
    bone(hole);
    const col = hole.attributes.color;
    for (let i = 0; i < col.count; i++) col.setXYZ(i, col.getX(i) * 0.06, col.getY(i) * 0.06, col.getZ(i) * 0.06);
  }
  // where a point on top of the skull is, for whatever grows there
  const onSkull = (x, z) => { const u = Math.min(0.98, Math.max(0.02, (x - tipX) / SKL)); return yTop(section(u), u, Math.min(0.95, Math.max(-0.95, (z - skZ(u)) / sWid(u)))); };
  for (const sz of [-1, 1]) {
    // The plate that roofed the eye. It grows out of the roof of the skull where beak meets braincase
    // and reaches out and a little down, to end thick and square over the eye socket. Its back edge
    // runs straight out; its front edge sweeps back from the side of the beak, so skull and plate are
    // one outline. (As a strip of even width it was a paddle stuck on at a right angle.)
    const wing = [], wingBack = skX(0.785), wingW = (s) => (0.23 - 0.12 * s ** 0.7) * Math.sqrt(Math.min(1, (1 - s) / 0.08 + 0.35));
    for (let j = 0; j <= 14; j++) { const s = j / 14; wing.push(V(wingBack + 0.03 * s - wingW(s), 0.335 - 0.14 * s ** 1.4, skZ(0.72) + sz * (0.07 + 0.53 * s))); }
    bone(bar(wing, (s) => [wingW(s), 0.018 + 0.017 * s * s], 18, 3.6, V(1, 0, 0)));
    // The prong that held the jaw: forward and out from the back corner of the skull, to end just
    // short of the eye plate. Short, deeper than it is wide, and blunt.
    const prong = new THREE.CatmullRomCurve3([V(skX(0.9), 0.17, skZ(0.9) + sz * 0.3), V(skX(0.875), 0.17, skZ(0.875) + sz * 0.46),
      V(skX(0.84), 0.16, skZ(0.84) + sz * 0.54), V(skX(0.81), 0.15, skZ(0.81) + sz * 0.575)]).getPoints(12);
    bone(bar(prong, (t) => { const end = Math.sqrt(Math.min(1, (1 - t) / 0.14 + 0.1)); return [(0.08 - 0.03 * t) * end, (0.1 - 0.04 * t) * end]; }, 16, 3.6), 1);
    // one of the two knobs the skull turned on, either side of the hole
    const knob = new THREE.SphereGeometry(0.05, 10, 8);
    knob.deleteAttribute('uv');
    knob.scale(0.7, 1, 0.8); knob.translate(skX(1) + 0.006, 0.14, skZ(1) + sz * 0.075);
    bone(knob, 1);
    // The lower jaws, fallen away to each side and lying flat. Each is one long bowed bone, deepest
    // near the hinge, with a low hump a little way along where the muscle pulled.
    const jaw = [];
    for (let j = 0; j <= 20; j++) { const u = j / 20; jaw.push(V(head.x - 0.15 - u * 2.15, Math.sin(u * Math.PI) * 0.03, head.z + sz * (0.62 + Math.sin(u * Math.PI) * 0.42 + (sz > 0 ? 0.25 : 0)))); }
    const jawBone = tubeAlong(jaw, (u) => (0.088 - 0.04 * u + 0.03 * Math.exp(-(((u - 0.15) / 0.05) ** 2))) * Math.sqrt(Math.min(1, u / 0.04 + 0.06)) * Math.sqrt(Math.min(1, (1 - u) / 0.08 + 0.04)), 8, true, true);
    jawBone.scale(1, 0.62, 1); jawBone.translate(0, 0.075, 0);
    jawBone.computeVertexNormals();
    bone(jawBone);
    spots.push([jaw[10].x, 0.15, jaw[10].z], [jaw[6].x, 0.145, jaw[6].z], [jaw[16].x, 0.13, jaw[16].z]);
    // shoulder blade and flipper bones, each flipper lying a little differently
    const arm = flipper(V(spine[8].x + (sz > 0 ? 0.05 : -0.1), SUNK, spine[8].z + sz * 1.42), sz > 0 ? 0.68 : 1.02, sz, rng(sz > 0 ? 193 : 211));
    for (const [g, dark] of arm.bones) bone(g, dark);
    spots.push(...arm.spots);
  }
  // the ones on the skull find their own height: its top is anything but level
  spots.push([skX(0.9), 0, skZ(0.9) + 0.05, onSkull], [skX(0.5), 0, skZ(0.5) + 0.07, onSkull], [skX(0.28), 0, skZ(0.28) - 0.05, onSkull], [skX(0.725), 0.305, skZ(0.725) + 0.36]);
  return { geo: merge(parts), spots, spine };
}

// Old bone is blotched, grainy and pitted, never one even colour. Without this the skeleton read as
// white plastic pipe. The pattern is worked out from where each point is on the bone, so it needs
// no texture file and stays put.
function boneLook(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vBoneP;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vBoneP = position;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec3 vBoneP;
      ${NOISE3_GLSL}`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      float blotch = mNoise3(vBoneP * 7.0) * 0.6 + mNoise3(vBoneP * 23.0) * 0.4;
      // Pores and grain. Read straight off the noise grid they came out as little squares in rows, like
      // a picture blown up too far. The grid is now turned off the bone's own axes and pulled about by a
      // coarser noise, so a pit is a ragged hole, and both fade out once they are finer than a pixel.
      float boneFw = length(fwidth(vBoneP));
      vec3 bq = vBoneP + 0.011 * (vec3(mNoise3(vBoneP * 41.0), mNoise3(vBoneP * 41.0 + 9.1), mNoise3(vBoneP * 41.0 + 4.7)) - 0.5);
      bq = vec3(dot(bq, vec3(0.36, 0.48, -0.8)), dot(bq, vec3(-0.8, 0.6, 0.0)), dot(bq, vec3(0.48, 0.64, 0.6)));
      float grain = mix(0.5, mNoise3(bq * vec3(160.0, 60.0, 60.0)), clamp(1.5 - boneFw * 190.0, 0.0, 1.0));
      float pits = smoothstep(0.57, 0.76, 0.62 * mNoise3(bq * 120.0) + 0.38 * mNoise3(bq * 270.0 + 3.3)) * clamp(1.5 - boneFw * 144.0, 0.0, 1.0);
      diffuseColor.rgb *= mix(0.42, 1.0, smoothstep(0.3, 0.72, blotch)) * (0.86 + 0.14 * grain) * (1.0 - 0.45 * pits);
      diffuseColor.rgb *= vec3(1.0, 0.95, 0.84);`);
}
boneLook.cacheKey = 'bone-look-2';

// ------------------------------------------------------------------------- class ----------
export class Targets {
  constructor(scene, seabed, site) {
    this.scene = scene; this.seabed = seabed; this.site = site;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.subjects = [];      // { id, x, y, z, r, size, mid }: size (m) where r is more room than the thing takes up, and mid, where its middle is
    this.deep = Math.round(seabed.height(0, 0));      // the depth the site's small things are hung at: see instanced
    this.boxes = [];         // solid things: { x, z, yaw, hx, hz, top }
    this.clear = [];         // keep scattered life out: { x, z, r }
    this.stains = [];        // patches painted onto the seabed: { x, z, r, rgb, a }
    this.main = { id: site.id === 'clamfield' ? 'seep' : site.id === 'whalefall' ? 'whale' : site.id, x: 0, y: seabed.height(0, 0) + 1, z: 0, r: 3 };
    if (site.id === 'container') this.container();
    else if (site.id === 'whalefall') this.whale();
    else if (site.id === 'clamfield') this.seep();
    else this.wall();
    this.subjects.push(this.main);
  }

  container() {
    const sb = this.seabed, { group, L, Wd, H, wall } = buildContainer();
    const yaw = 0.62, y = sb.height(0, 0) - 0.32;
    group.position.set(0, y, 0);
    group.rotation.set(0.035, yaw, -0.045, 'YXZ');
    this.group.add(group);
    group.updateMatrixWorld(true);
    // Tipped as it is, one end stood 5 cm clear of the mud. Lower it until the whole base is bedded in.
    let proud = -Infinity;
    for (let i = 0; i <= 8; i++) for (const sz of [-1, 1]) {
      _p.set((i / 8 - 0.5) * L, 0, sz * Wd / 2).applyMatrix4(group.matrixWorld);
      proud = Math.max(proud, _p.y - sb.height(_p.x, _p.z));
    }
    const y1 = y - Math.max(0, proud + 0.08);
    group.position.y = y1;
    group.updateMatrixWorld(true);
    RUST.origin.value.copy(group.position);
    this.boxes.push({ x: 0, z: 0, yaw, hx: L / 2, hz: Wd / 2, top: y1 + H });
    this.clear.push({ x: 0, z: 0, r: 7.2 });
    this.main = { id: 'container', x: 0, y: y1 + 1.4, z: 0, r: 6.5 };
    const r = rng(5);
    const period = wall.len / wall.n, step = (L - 0.6) / 37, clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v)), bays = floorBays(L);
    // `reach` is how far the animal spreads from its middle at full size. `soft` is a cluster of worm
    // tubes, which wallHug lays over whatever is under it. A shell is stiff: it has to be given a
    // flat place it fits on, or it hangs in the water over a hollow or sits half inside a rib.
    // `beside` is the share of a kind that settles next to one of its own that is already there, on the
    // same face and within a hand or two of it, and `spots` is where they are. Worm larvae do: a wall
    // of them is patches and bare steel, not an even sprinkle.
    const onBox = (list, n, sideBias, reach, soft = false, beside = 0, spots = []) => {
      for (let i = 0; i < n; i++) {
        const face = r();
        let lx, ly, lz, rot, sz = 0;
        const by = beside && spots.length > 5 && r() < beside ? spots[Math.floor(r() * spots.length)] : null;
        const hop = () => (r() + r() + r() - 1.5) * 0.24;
        if (by && by.sz) { sz = by.sz; lx = clamp(by.lx + hop(), -(L - 0.6) / 2, (L - 0.6) / 2); ly = clamp(by.ly + hop(), 0.5, H - 0.3); rot = [sz * Math.PI / 2, 0, 0]; }
        else if (by && by.door) { lx = L / 2 - 0.015; ly = clamp(by.ly + hop(), 0.5, H - 0.3); lz = clamp(by.lz + hop(), -(Wd - 0.5) / 2, (Wd - 0.5) / 2); rot = [0, 0, -Math.PI / 2]; }
        else if (by) { lx = clamp(by.lx + hop(), -(L - 0.5) / 2, (L - 0.5) / 2); lz = clamp(by.lz + hop(), -(Wd - 0.4) / 2, (Wd - 0.4) / 2); rot = [0, 0, 0]; }
        else if (face < sideBias) { sz = r() < 0.5 ? -1 : 1; lx = (r() - 0.5) * (L - 0.6); ly = 0.5 + r() * (H - 0.8); rot = [sz * Math.PI / 2, 0, 0]; }
        else if (face < sideBias + 0.1) { lx = L / 2 - 0.015; ly = 0.5 + r() * (H - 0.8); lz = (r() - 0.5) * (Wd - 0.5); rot = [0, 0, -Math.PI / 2]; }
        else { lx = (r() - 0.5) * (L - 0.5); lz = (r() - 0.5) * (Wd - 0.4); rot = [0, 0, 0]; }
        const spin = r() * 6.28;
        let sc = 0.7 + r() * 0.9, R = reach * sc;
        if (sz) {
          // a side wall: rib crests 7 cm wide, 15 cm valleys between them, a sloping flank either side
          const across = (lx + wall.len / 2) / period, c = Math.floor(across), f = across - c;
          let rib = clamp((f - 0.27) / 0.1, 0, 1) * clamp((0.73 - f) / 0.1, 0, 1);
          if (!soft) {
            rib = Math.abs(f - 0.5) < 0.18 && R <= 0.13 * period + 0.008 ? 1 : 0;       // on a crest only if it is small enough to fit there
            const mid = rib ? c + 0.5 : Math.round(across), room = Math.max(0, (rib ? 0.13 : 0.27) * period - R);
            lx = -wall.len / 2 + (mid + clamp(across - mid, -room / period, room / period)) * period;
          }
          lz = sz * (wall.z + wall.depth * rib + (soft ? 0 : 0.001));
        } else if (rot[2]) {
          // the door end: clear of the four lock rods, and of the handles, which stand 3 cm off the doors
          for (const sd of [-1, 1]) for (const off of [0.28, 0.72]) {
            const rodZ = sd * (Wd / 2 - 0.1) * off * 1.3;
            if (Math.abs(lz - rodZ) < R + 0.025) lz = rodZ + (lz < rodZ ? -1 : 1) * (R + 0.025);
          }
          const handles = H * 0.42 + 0.1;
          if (Math.abs(ly - handles) < 0.07 + R) ly = handles + (ly < handles ? -1 : 1) * (0.07 + R);
        } else {
          // the upward face is the floor plate with cross members 5 cm wide standing 12.5 cm proud of it,
          // one every 31 cm: an animal sits on the plate between two of them, or, if it is a shell small
          // enough to balance there, on top of one. Never in the water between, and never half in a beam.
          const g = (lx + L / 2 - 0.3) / step, k = clamp(Math.round(g), 0, 37), off = (g - k) * step;
          if (!soft && Math.abs(off) < 0.03 && R <= 0.04) { const room = Math.max(0, 0.037 - R); lx = -L / 2 + 0.3 + k * step + clamp(off, -room, room); ly = H - 0.015; }
          else {
            if (R > step / 2 - 0.03) { sc *= (step / 2 - 0.03) / R; R = step / 2 - 0.03; }      // no bigger than the bay it has settled in
            const mid = -L / 2 + 0.3 + (clamp(Math.floor(g), 0, 36) + 0.5) * step, room = Math.max(0, step / 2 - 0.03 - R);
            lx = mid + clamp(lx - mid, -room, room);
            // on the silt that has settled in the bay, not under it
            const bay = bays.find((b) => lx >= b[0] && lx <= b[1]);
            ly = H - 0.14 + (bay ? Math.max(0, siltDepth(lx, lz, bay[0], bay[1], Wd / 2 - 0.1)) : 0);
          }
        }
        _q.setFromEuler(_e.set(rot[0], spin, rot[2], 'XZY'));
        const m = new THREE.Matrix4().compose(_p.set(lx, ly, lz), _q, _s.set(sc, sc, sc)).premultiply(group.matrixWorld);
        list.push(m);
        spots.push({ sz, door: !!rot[2], lx, ly, lz });
      }
    };
    const worms = [], tangles = [], scallops = [], whelks = [];
    const hug = wallHug(wall, Wd / 2);
    HUG.turn.value.setFromMatrix4(_m.copy(group.matrixWorld).invert());
    HUG.at.value.setFromMatrixPosition(group.matrixWorld);
    HUG.at.value.y -= this.deep;      // (the tubes say where they are from the site's depth: see instanced)
    const chalk = waterize(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), hug);
    const chalkDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });      // the lamps' shadows fall from where the tubes really lie
    chalkDepth.onBeforeCompile = hug;
    chalkDepth.customProgramCacheKey = () => hug.cacheKey;
    // The big tangles go down first, anywhere; most of what follows settles beside what is already there.
    const settled = [];
    for (const [count, seed, n] of WORM_CLUSTERS) {
      const geo = C.tubeWorm(seed, count), list = [];
      let reach = 0;
      for (let i = 0, p = geo.attributes.position; i < p.count; i++) reach = Math.max(reach, Math.hypot(p.getX(i), p.getZ(i)));
      onBox(list, n, 0.62, reach, true, 0.62, settled);
      const tubes = instanced(geo, chalk, list, null, this.deep);
      tubes.customDepthMaterial = chalkDepth;
      this.group.add(tubes);
      worms.push(...list);
      if (count >= TANGLE) { const heart = heartOf(geo); for (const m of list) tangles.push([m, reach, heart]); }
    }
    onBox(scallops, 70, 0.3, SHELL.scallop); onBox(whelks, 34, 0.75, SHELL.whelk);
    const flesh = waterize(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
    const scallopGeo = C.scallop(), whelkGeo = C.whelk();
    const flat = instanced(scallopGeo, flesh, scallops, null, this.deep);
    flat.castShadow = false;                                   // a scallop lies too flat to throw a shadow worth drawing
    this.group.add(flat, instanced(whelkGeo, flesh, whelks, null, this.deep));
    // What can be photographed here. r is the room given to aim at it; size is how far the animal itself reaches
    // from its middle (m), which is what a camera frames: a scallop is 6 cm of shell in 30 cm of aiming room.
    // The tube worms listed are the tangles: a lone worm is 7 cm of chalk tube, and not what anyone points at.
    // (and mid is where its middle is: the middle of its own model, set down where it was set down)
    const note = (id, m, rad, half, heart) => { _p.setFromMatrixPosition(m); this.subjects.push({ id, x: _p.x, y: _p.y, z: _p.z, r: rad, size: half * m.getMaxScaleOnAxis(), mid: _v.copy(heart).applyMatrix4(m).toArray() }); };
    for (const [m, reach, heart] of tangles) note('tubeworm', m, 0.25, reach, heart);
    const pick = (list, id, n, rad, half, heart) => { for (let i = 0; i < n; i++) note(id, list[Math.floor(r() * list.length)], rad, half, heart); };
    pick(scallops, 'scallop', 30, 0.15, SHELL.scallop, heartOf(scallopGeo)); pick(whelks, 'whelk', 20, 0.15, SHELL.whelk, heartOf(whelkGeo));
    // dark, scoured mud around the base
    this.stain(0, 0, 9.5, [0.035, 0.034, 0.03], 0.5, 12);
  }

  whale() {
    const sb = this.seabed, { geo, spots } = buildWhale();
    const yaw = -0.5, y = sb.height(0, 0) - SUNK;
    const mesh = new THREE.Mesh(geo, waterize(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }), boneLook));
    mesh.position.set(-1.2, y, 0.2);
    mesh.rotation.y = yaw;
    mesh.castShadow = true; mesh.receiveShadow = true;
    this.group.add(mesh);
    mesh.updateMatrixWorld(true);
    // The seabed here rises 0.7 m from the tail to the tip of the snout. Laid out flat, the skull
    // and jaws were under the mud. Every bone now rests on the ground beneath it.
    const y0 = sb.height(0, 0);
    const lift = (lx, lz) => { _p.set(lx, 0, lz).applyMatrix4(mesh.matrixWorld); return sb.height(_p.x, _p.z) - y0; };
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + lift(pos.getX(i), pos.getZ(i)));
    pos.needsUpdate = true;
    geo.computeBoundingSphere(); geo.computeBoundingBox();
    const skullX = -1.2 - 2.5 * Math.cos(yaw), skullZ = 0.2 + 2.5 * Math.sin(yaw);
    this.main = { id: 'whale', x: 0, y: y + 0.5, z: 0, r: 5 };
    this.clear.push({ x: 0, z: 0, r: 5.2 });
    this.boxes.push({ x: skullX, z: skullZ, yaw, hx: 1.2, hz: 0.45, top: sb.height(skullX, skullZ) - SUNK + 0.7 });
    const r = rng(17), worms = [];
    for (const s of spots) { const bone = near(geo, s[0], (s[3] ? s[3](s[0], s[2]) : s[1]) + lift(s[0], s[2]), s[2], 0.16); for (let k = 0; k < 9; k++) {
      const sc = 0.6 + r() * 1.3;
      _q.setFromEuler(_e.set((r() - 0.5) * 0.9, r() * 6.28, (r() - 0.5) * 0.9));
      const wx = s[0] + (r() - 0.5) * 0.16, wz = s[2] + (r() - 0.5) * 0.16, up = lift(s[0], s[2]);
      _p.set(wx, (s[3] ? s[3](wx, wz) : s[1]) - 0.012 + up, wz);
      // (scattered a hand's width round the spot some had their roots in the water beside the bone: those are brought to it)
      rootOn(bone, _p, 0.01);
      worms.push(new THREE.Matrix4().compose(_p, _q, _s.set(sc, sc, sc)).premultiply(mesh.matrixWorld));
    } }
    const wormGeo = C.osedax(4);
    const wormMesh = instanced(wormGeo, waterize(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide })), worms, null, this.deep);
    // Plumes a few millimetres wide are finer than a lamp's shadow map can resolve. Drawing them into
    // the three shadow maps cost more than drawing the worms, for a difference too small to see.
    wormMesh.castShadow = false;
    this.group.add(wormMesh);
    this.worms = worms.map((m, ix) => { _p.setFromMatrixPosition(m); return { m, mesh: wormMesh, ix, x: _p.x, y: _p.y, z: _p.z }; });
    // (a worm stands up off the bone: its middle is its model's, not the spot it is rooted at)
    const heart = heartOf(wormGeo);
    for (let i = 0; i < worms.length; i += 6) {
      const m = worms[i], at = _p.setFromMatrixPosition(m).toArray();
      this.subjects.push({ m, mesh: wormMesh, ix: i, id: 'osedax', x: at[0], y: at[1], z: at[2], r: 0.12, size: SHELL.osedax * m.getMaxScaleOnAxis(), mid: _p.copy(heart).applyMatrix4(m).toArray() });
    }
    // oil and rot have blackened the mud; white bacteria grow on it
    this.stain(0, 0, 8.5, [0.02, 0.02, 0.018], 0.72, 3);
    for (let i = 0; i < 16; i++) {
      const a = r() * 6.28, d = 1.2 + r() * 4.6, x = Math.cos(a) * d, z = Math.sin(a) * d * 0.7;
      this.stain(x, z, 0.35 + r() * 0.9, [0.62, 0.6, 0.5], 0.8, 40 + i, 0.02);
      this.subjects.push({ id: 'mat', x, y: sb.height(x, z) + 0.05, z, r: 0.5 });
    }
  }

  seep() {
    const sb = this.seabed, r = rng(29);
    this.main = { id: 'seep', x: 0, y: sb.height(0, 0) + 0.3, z: 0, r: 3 };
    const col = new THREE.Color();
    const shut = C.clam(), valve = C.clamShell();
    const shutMat = waterize(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 }), shellLook(false));
    const valveMat = waterize(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.66, side: THREE.DoubleSide }), shellLook(true));
    for (let i = 0; i < 22; i++) {
      const a = r() * 6.28, d = i === 0 ? 0 : 4 + Math.pow(r(), 0.7) * 52;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (sb.sample(x, z).rock > 0.5) continue;
      const size = i === 0 ? 1.5 : 0.15 + r() * r() * 1.35;       // patches 0.1 to 3 m across
      // The mud the clams plough through is dark with sulphide. Dark grey, not black: the first
      // version painted it so black that it took no light, and the clams hung over a hole.
      this.stain(x, z, size * 2.1 + 0.6, [0.034, 0.035, 0.034], 0.9, 60 + i);
      if (r() < 0.75) {
        // the bacteria grow beside the clams, where the sulphide reaches the surface of the mud
        const ma = r() * 6.28, mr = size * (0.9 + r() * 0.8), mx = x + Math.cos(ma) * (size + mr * 0.5), mz = z + Math.sin(ma) * (size + mr * 0.5);
        this.stain(mx, mz, mr, [0.8, 0.78, 0.68], 0.95);
        this.subjects.push({ id: 'mat', x: mx, y: sb.height(mx, mz) + 0.05, z: mz, r: Math.max(0.4, mr * 0.7) });
      }
      const rc = rng(300 + i), n = Math.round(50 + size * size * 330);
      const live = [], liveTint = [], liveUp = [], dead = [], deadTint = [], deadUp = [];
      // The seeps are on the canyon wall, where the mud lies at 13 to 37 degrees. A clam digs into
      // the mud, so its "down" is into the slope. (They were set by the plumb line: the ones facing
      // downhill lay on top with their noses in the water, the ones across the slope fell on their
      // sides, and the whole bed looked like a spill of pebbles.)
      const ground = (px, pz) => {
        const e = 0.1;
        _n.set(sb.height(px - e, pz) - sb.height(px + e, pz), 2 * e, sb.height(px, pz - e) - sb.height(px, pz + e)).normalize();
        return _qn.setFromUnitVectors(_up, _n);
      };
      const spot = (reach = 1) => {
        const b = rc() * 6.28, rr = Math.pow(rc(), 0.62) * size * reach * (0.78 + 0.3 * Math.sin(b * 3 + i));
        return [x + Math.cos(b) * rr, z + Math.sin(b) * rr];
      };
      const put = (px, pz, sink, sc) => {
        _q.setFromEuler(_eY).premultiply(ground(px, pz));
        // dug into the mud that is drawn there: the facet's height, which can stand a centimetre off the worked-out one
        live.push(new THREE.Matrix4().compose(_p.set(px, facet(sb, px, pz, _f).h, pz).addScaledVector(_n, -sink * sc), _q, _s.set(sc, sc, sc)));
        liveUp.push(_n.x, _n.y, _n.z);
        liveTint.push(col.setHSL(0.1, 0.2, 0.68 + rc() * 0.26).clone());
      };
      // This species lives about half buried: dug in front-first at a slant, the long back end clear of the mud
      const stand = (px, pz, yaw, sc) => { _eY.set(0.42 + rc() * 0.8, yaw, (rc() - 0.5) * 1.1); put(px, pz, 0.004 + rc() * 0.013, sc); };
      // or ploughing along just under the surface, belly edge down like a keel, only the back showing
      const plough = (px, pz, yaw, sc) => { _eY.set(0.04 + rc() * 0.36, yaw, (rc() - 0.5) * 1.0); put(px, pz, 0.006 + rc() * 0.011, sc); };
      // Seep clams crowd where the sulphide comes up, shell against shell, most of a clump lying
      // much the same way but never in step. A few live apart.
      let left = Math.round(n * 0.8);
      while (left > 0) {
        const [cx, cz] = spot(), head = rc() * 6.28, ch = Math.cos(head), sh = Math.sin(head);
        const m = Math.min(left, 4 + Math.floor(rc() * rc() * 44)), age = 0.62 + rc() * 0.5, upright = rc() < 0.65;
        const rows = Math.max(1, Math.round(Math.sqrt(m / (1.6 + rc() * 2.4))));
        const per = Math.ceil(m / rows), gap = (upright ? 0.07 : 0.1) * age;       // a slanted shell takes less room than one lying flat
        for (let k = 0; k < m; k++) {
          const row = Math.floor(k / per), sc = age * (0.8 + rc() * 0.45);
          const yaw = head + (rc() - 0.5) * 0.9 + (rc() < 0.3 ? 3.14 : 0) + (rc() < 0.1 ? 1.57 : 0);
          // a shell's width runs along (cos yaw, -sin yaw) and its length along (sin yaw, cos yaw)
          const across = ((k % per) - (per - 1) / 2 + (row % 2) * 0.5) * 0.038 * age + (rc() - 0.5) * 0.03;
          const along = (row - (rows - 1) / 2) * gap + (rc() - 0.5) * 0.05 + 0.06 * age * Math.sin(across * 9 + i);
          const px = cx + ch * across + sh * along, pz = cz - sh * across + ch * along;
          if (upright ? rc() < 0.8 : rc() < 0.2) stand(px, pz, yaw, sc); else plough(px, pz, yaw, sc);
        }
        left -= m;
      }
      for (let k = Math.round(n * 0.08); k > 0; k--) {
        const [px, pz] = spot(1.1), sc = 0.55 + rc() * rc() * 1.1;
        if (rc() < 0.5) stand(px, pz, rc() * 6.28, sc); else plough(px, pz, rc() * 6.28, sc);
      }
      // the dead come apart: single valves lie where they fell, hollow side up or down
      for (let k = Math.round(n * 0.12); k > 0; k--) {
        const [px, pz] = spot(1.2), sc = 0.6 + rc() * rc() * 0.7, hollowUp = rc() < 0.5;
        dead.push(restValve(sb, valve.attributes.position, px, pz, sc, hollowUp, rc() - 0.5, rc(), rc() - 0.5));
        deadUp.push(_n.x, _n.y, _n.z);
        deadTint.push(col.setHSL(0.1, 0.12, 0.8 + rc() * 0.18).clone());
      }
      // one mesh per patch, so only the patches in view are drawn
      for (const [geo, mat, mats, tints, ups] of [[shut, shutMat, live, liveTint, liveUp], [valve, valveMat, dead, deadTint, deadUp]]) {
        // each patch has its own copy of the shell, so each clam can carry the slope it sits on
        const own = geo.clone();
        own.setAttribute('aGround', new THREE.InstancedBufferAttribute(new Float32Array(ups), 3));
        const mesh = instanced(own, mat, mats, tints, this.deep);
        mesh.computeBoundingSphere();
        mesh.frustumCulled = true;
        this.group.add(mesh);
      }
      this.subjects.push({ id: 'clam', x, y: sb.height(x, z) + 0.05, z, r: Math.max(0.3, size) });
      this.clear.push({ x, z, r: size + 0.3 });
    }
  }

  wall() {
    const sb = this.seabed;
    // aim at the steepest rock near the middle of the site
    let best = null;
    for (let z = -60; z <= 60; z += 6) for (let x = -60; x <= 60; x += 6) {
      const s = sb.sample(x, z);
      const score = s.rock * 2 + s.slope - Math.hypot(x, z) * 0.012;
      if (!best || score > best.score) best = { x, z, score, h: s.h };
    }
    this.main = { id: 'wall', x: best.x, y: best.h + 1.5, z: best.z, r: 8 };
  }

  stain(x, z, r, rgb, a) { const t = { x, z, r, rgb, a }; if (rgb[0] > 0.3) this.stains.push(t); else this.stains.unshift(t); }

  // Extra height of anything solid sitting on the seabed here (for collisions and sonar).
  top(x, z, ground) {
    let h = ground;
    for (const b of this.boxes) {
      const dx = x - b.x, dz = z - b.z, c = Math.cos(b.yaw), s = Math.sin(b.yaw);
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) < b.hx && Math.abs(lz) < b.hz && b.top > h) h = b.top;
    }
    return h;
  }

  blocked(x, z) {
    for (const c of this.clear) if ((x - c.x) * (x - c.x) + (z - c.z) * (z - c.z) < c.r * c.r) return true;
    return false;
  }

  // One of the worms has moved (startle.js): draw it where its record says it is now.
  put(s) { _m.copy(s.m); _m.elements[13] -= this.deep; s.mesh.setMatrixAt(s.ix, _m); s.mesh.instanceMatrix.needsUpdate = true; }
  // The worms within `r` metres of one of them, itself with them.
  kin(s, r) { return [s, ...(this.worms || []).filter((w) => w.ix !== s.ix && Math.hypot(w.x - s.x, w.y - s.y, w.z - s.z) < r)]; }

  each(fn) { for (const s of this.subjects) fn(s.id, s.x, s.y, s.z, s.r, s); }

  dispose() {
    this.scene.remove(this.group);
    // everything a site builds goes with it: shapes, their materials, and painted textures
    const seen = new Set();
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      for (const m of [].concat(o.material || [])) {
        if (seen.has(m)) continue;
        seen.add(m);
        for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) if (m[k]) m[k].dispose();
        m.dispose();
      }
    });
  }
}
