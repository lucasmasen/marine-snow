// Frame pipeline: lit scene -> water (absorption, haze, beams) -> particles and jellies ->
// glow -> exposure and film response. Everything is linear light until the last step.
import * as THREE from '../vendor/three.module.js';
import { PIXELS, drawRatio } from './camera.js';
import { W, lampUniforms, veilUniforms } from './water.js';
import * as SH from './shaders.js';

const TRI = new THREE.BufferGeometry();
TRI.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const FLAT_CAM = new THREE.Camera();

class Pass {
  constructor(frag, uniforms, opts = {}) {
    this.uniforms = uniforms;
    this.material = new THREE.ShaderMaterial({
      vertexShader: SH.FULLSCREEN_VERT, fragmentShader: frag, uniforms,
      depthTest: false, depthWrite: false, ...opts,
    });
    const mesh = new THREE.Mesh(TRI, this.material);
    mesh.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(mesh);
  }
  render(gl, target) { gl.setRenderTarget(target); gl.render(this.scene, FLAT_CAM); }
}

const METER_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tSrc;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tSrc, vUv).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float e = clamp((log2(max(l, 1e-9)) + 24.0) / 40.0, 0.0, 1.0) * 255.0;
  // the third byte carries how much of the light is red
  float sum = c.r + c.g + c.b;
  gl_FragColor = vec4(floor(e) / 255.0, fract(e), sum > 0.0 ? c.r / sum : 1.0 / 3.0, 1.0);
}`;

// The distance to the nearest solid thing at the middle of the frame, for the still camera to know whether
// it can see what it was turned to. The farthest of five readings set close together, so that something thin
// across the middle (a stalk, a claw) does not count as being in the way. Packed into two bytes, 0 to 64 m.
const PROBE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tDepth;
uniform vec2 uNearFar;
float dist(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  return (uNearFar.x * uNearFar.y) / (uNearFar.y - (uNearFar.y - uNearFar.x) * d);
}
void main() {
  float m = dist(vec2(0.5));
  m = max(m, max(max(dist(vec2(0.47, 0.5)), dist(vec2(0.53, 0.5))), max(dist(vec2(0.5, 0.45)), dist(vec2(0.5, 0.55)))));
  float e = clamp(m / 64.0, 0.0, 1.0) * 65535.0;
  float hi = floor(e / 256.0);
  gl_FragColor = vec4(hi / 255.0, floor(e - hi * 256.0) / 255.0, 0.0, 1.0);
}`;

const METER_W = 32, METER_H = 18, BLOOM_LEVELS = 6;
// How far a lamp may have moved (metres), and its beam turned (the step of its unit direction, about a seventh of
// a degree), since its shadow map was last drawn, before the map is drawn again out of turn: see Renderer.shadows.
export const SHADOW = { move: 0.012, turn: 0.0025 };
const _lampAt = new THREE.Vector3(), _lampTo = new THREE.Vector3();
const MID_KEY = 0.23;      // where the median of the picture may sit at most, linear (0.23 = the lamp-lit key)

// How bright the eye should find a scene of a given luminance: daylight water looks bright,
// twilight looks dim even after the eye has adapted.
function keyFor(lum) {
  const x = Math.log10(Math.max(lum, 1e-9));
  const pts = [[-6.5, 0.03], [-5, 0.06], [-4, 0.13], [-3, 0.22], [-2, 0.30], [0.5, 0.42]];
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (x <= pts[i][0]) {
      const t = (x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]);
      return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t;
    }
  }
  return pts[pts.length - 1][1];
}

export class Renderer {
  constructor(canvas) {
    const gl = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, depth: false, powerPreference: 'high-performance' });
    this.gl = gl;
    gl.outputColorSpace = THREE.LinearSRGBColorSpace;
    gl.toneMapping = THREE.NoToneMapping;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
    gl.setClearColor(0x000000, 1);
    gl.debug.checkShaderErrors = true;

    this.maxPixelRatio = 1.5;
    this.maxPixels = PIXELS;      // (camera.js drawRatio: the whole picture's budget, whatever the window's size)
    this.scale = 1;
    this.width = 0; this.height = 0;
    this.exposure = 0.05;
    this.exposureBias = 1;
    this.maxExposure = 9000;
    this.adaptRate = 1;           // how many times faster than an eye the exposure follows the light (the quick dive hurries it)
    this.keyMax = 1;              // lamp-lit scenes are held darker than daylight ones      // eyes used to lamp light do not open all the way up
    this.meterLum = 1;
    this.centreLum = 0;           // how bright the subject of the last metered picture was (meterCentre)
    this.frame = 0;
    this.steps = 8;
    this.lamps = [];              // the lights whose shadow maps are drawn in turn (main.js hands the sub's over)
    this.shadowTurn = 0;
    this.shadowsDrawn = 0;        // how many shadow maps have been asked for in all (the automated checks read this)
    this.sceneRT = null; this.fogRT = null; this.bloomRT = [];
    this.meterRT = new THREE.WebGLRenderTarget(METER_W, METER_H, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.meterBuf = new Uint8Array(METER_W * METER_H * 4);
    this.meterVals = new Float32Array(METER_W * METER_H);
    this.meterRed = new Uint8Array(METER_W * METER_H);
    this.litRed = 1 / 3;              // the share of red in the lit part of the picture (see measure)

    this.water = new Pass(SH.WATER_FRAG, {
      ...lampUniforms(), ...veilUniforms(),
      tColor: { value: null }, tDepth: W.tDepth,
      uProjInv: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() },
      uCamPos: { value: new THREE.Vector3() },
      uTime: W.uTime, uFrame: { value: 0 },
    });
    this.down = new Pass(SH.BLOOM_DOWN_FRAG, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 0 } });
    this.up = new Pass(SH.BLOOM_UP_FRAG, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } },
      { blending: THREE.AdditiveBlending, transparent: true });
    this.meter = new Pass(METER_FRAG, { tSrc: { value: null } }, { blending: THREE.NoBlending });
    this.probe = new Pass(PROBE_FRAG, { tDepth: W.tDepth, uNearFar: W.uNearFar });
    this.probeRT = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.probeBuf = new Uint8Array(4);
    this.composite = new Pass(SH.COMPOSITE_FRAG, {
      tColor: { value: null }, tBloom: { value: null },
      uExposure: { value: 1 }, uBloom: { value: 0.05 }, uTime: W.uTime, uAspect: { value: 1 },
      uPort: { value: 1 }, uFlash: { value: 0 }, uFade: { value: 0 }, uGrain: { value: 1 },
      uWB: { value: new THREE.Vector3(1, 1, 1) },
      uAdapt: { value: new THREE.Matrix3() },
      uGuard: { value: 0 },
    });
  }

  resize(cssW, cssH) {
    const pr = drawRatio(cssW, cssH, window.devicePixelRatio || 1, this.maxPixelRatio, this.scale, this.maxPixels);
    const w = Math.max(64, Math.round(cssW * pr)), h = Math.max(64, Math.round(cssH * pr));
    if (w === this.width && h === this.height) return;
    this.width = w; this.height = h;
    this.gl.setPixelRatio(1);
    this.gl.setSize(w, h, false);
    for (const rt of [this.sceneRT, this.fogRT, ...this.bloomRT]) if (rt) rt.dispose();
    const depth = new THREE.DepthTexture(w, h);
    depth.type = THREE.UnsignedIntType;
    depth.minFilter = depth.magFilter = THREE.NearestFilter;
    const hdr = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false };
    this.sceneRT = new THREE.WebGLRenderTarget(w, h, { ...hdr, depthBuffer: true, depthTexture: depth });
    this.fogRT = new THREE.WebGLRenderTarget(w, h, { ...hdr, depthBuffer: false });
    this.bloomRT = [];
    let bw = w, bh = h;
    for (let i = 0; i < BLOOM_LEVELS; i++) {
      bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1);
      this.bloomRT.push(new THREE.WebGLRenderTarget(bw, bh, { ...hdr, depthBuffer: false }));
    }
    W.uRes.value.set(w, h);
    W.tDepth.value = depth;
  }

  // Build the lit shaders for the lighting as it stands now, without drawing. Called behind the loading
  // veil for lamps on and for lamps off: three.js makes a different program for each count of lights, and
  // would otherwise compile every material at once on the first press of the lamp switch.
  // postScene: what is drawn after the water, into its own target (the same one render() uses for it, since the
  // target is part of what a program is compiled for).
  warm(scene, camera, postScene = null) {
    if (!this.sceneRT) return;
    this.gl.setRenderTarget(this.sceneRT);
    this.gl.compile(scene, camera);
    if (postScene && this.fogRT) { this.gl.setRenderTarget(this.fogRT); this.gl.compile(postScene, camera); }
    this.gl.setRenderTarget(null);
  }

  // Which of the lamps' shadow maps are drawn again in this frame. A shadow map is the whole lit scene drawn once
  // more from the lamp: on the seabed the three of them were two thirds of all the triangles in a frame, about a
  // quarter of its cost, and no smaller a share in a small window (measured 12/28/2026). But a map is as good as
  // new for as long as its lamp, and what stands in its light, keep still. So the lamps take turns, one a frame
  // (a lone lamp every other frame), and one that has moved or turned by more than SHADOW since its map was
  // drawn, or changed its cone, goes again at once: a sub under way has all of them every frame, as before, and
  // the shadow of its own gear is never more than SHADOW.move from where it belongs. `all`: every map now (a
  // photograph, the flash, things swimming past). A map kept from an earlier frame is used with the lamp's place
  // as it was then, so what it shadows stays put on the seabed.
  shadows(all) {
    const L = this.lamps, turns = Math.max(2, L.length);
    this.shadowTurn = (this.shadowTurn + 1) % turns;
    for (let i = 0; i < L.length; i++) {
      const l = L[i], sh = l.shadow, was = sh.drawnFrom || (sh.drawnFrom = { at: new THREE.Vector3(), to: new THREE.Vector3(), angle: -1 });
      l.updateWorldMatrix(true, false); l.target.updateWorldMatrix(true, false);
      _lampAt.setFromMatrixPosition(l.matrixWorld);
      _lampTo.setFromMatrixPosition(l.target.matrixWorld).sub(_lampAt).normalize();
      sh.autoUpdate = false;
      if (all || !sh.map || i === this.shadowTurn || l.angle !== was.angle
        || _lampAt.distanceToSquared(was.at) > SHADOW.move * SHADOW.move || _lampTo.distanceToSquared(was.to) > SHADOW.turn * SHADOW.turn) {
        sh.needsUpdate = true;
        was.at.copy(_lampAt); was.to.copy(_lampTo); was.angle = l.angle;
        if (l.visible) this.shadowsDrawn++;
      }
    }
  }

  // view: { Ed:[3], Kd:[3], rays, port, flash, fade, march, busy }
  render(scene, postScene, camera, view, dt) {
    const gl = this.gl;
    if (!this.sceneRT) return;
    this.frame++;
    W.uNearFar.value.set(camera.near, camera.far);
    this.shadows(dt === 0 || !!view.busy);      // (a picture drawn outside the run of frames, dt 0, is a photograph or the flash)

    gl.setRenderTarget(this.sceneRT);
    gl.clear();
    gl.render(scene, camera);

    const wu = this.water.uniforms;
    wu.tColor.value = this.sceneRT.texture;
    wu.uProjInv.value.copy(camera.projectionMatrixInverse);
    wu.uCamWorld.value.copy(camera.matrixWorld);
    wu.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
    wu.uEd.value.fromArray(view.Ed);
    wu.uKd.value.fromArray(view.Kd);
    wu.uRays.value = view.rays || 0;
    wu.uMarch.value = view.march || 30;
    wu.uSteps.value = this.steps;
    wu.uFrame.value = this.frame % 64;
    this.water.render(gl, this.fogRT);

    if (postScene) {
      gl.autoClear = false;
      gl.setRenderTarget(this.fogRT);
      gl.render(postScene, camera);
      gl.autoClear = true;
    }

    // glow: light spreading in the eye, the lens and the dome
    let src = this.fogRT;
    for (let i = 0; i < BLOOM_LEVELS; i++) {
      const dst = this.bloomRT[i];
      this.down.uniforms.tSrc.value = src.texture;
      this.down.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
      this.down.render(gl, dst);
      src = dst;
    }
    if (view.meter) this.centreLum = this.meterCentre(view.meter);
    else if (this.frame % 4 === 0) this.measure(dt * 4);
    gl.autoClear = false;
    for (let i = BLOOM_LEVELS - 1; i > 0; i--) {
      const s = this.bloomRT[i], d = this.bloomRT[i - 1];
      this.up.uniforms.tSrc.value = s.texture;
      this.up.uniforms.uTexel.value.set(1 / s.width, 1 / s.height);
      this.up.render(gl, d);
    }
    gl.autoClear = true;
    this.present(view);
  }

  // Put the frame just drawn on the glass, at the exposure as it stands now. A camera that has metered its
  // own picture calls this a second time with the exposure it settled on: the picture need not be drawn twice.
  present(view) {
    const gl = this.gl, cu = this.composite.uniforms;
    cu.tColor.value = this.fogRT.texture;
    cu.tBloom.value = this.bloomRT[0].texture;
    cu.uExposure.value = this.exposure * this.exposureBias;
    cu.uBloom.value = 0.011;
    cu.uAspect.value = this.width / this.height;
    cu.uPort.value = view.port ?? 1;
    cu.uFlash.value = view.flash || 0;
    cu.uFade.value = view.fade || 0;
    if (view.wb) cu.uWB.value.fromArray(view.wb);
    if (view.adapt) { const m = view.adapt; cu.uAdapt.value.set(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8]); } else cu.uAdapt.value.identity();
    cu.uGuard.value = view.guard ?? 0;
    this.composite.render(gl, null);
  }

  // How far off, in metres along the view, the nearest solid thing is at the middle of the frame just drawn.
  centreDistance() {
    const gl = this.gl;
    if (!this.sceneRT) return 64;
    this.probe.render(gl, this.probeRT);
    gl.readRenderTargetPixels(this.probeRT, 0, 0, 1, 1, this.probeBuf);
    gl.setRenderTarget(null);
    return ((this.probeBuf[0] * 256 + this.probeBuf[1]) / 65535) * 64;
  }

  // How bright the subject of the frame being drawn is, the way a camera meters for a flash: the middle of the
  // picture (`part` of its width and of its height), and the bright end of that, since the subject is what
  // the light fell on and the water behind it is black. In the scene's own linear units, before any exposure.
  meterCentre(part) {
    const gl = this.gl;
    this.meter.uniforms.tSrc.value = this.bloomRT[2].texture;
    this.meter.render(gl, this.meterRT);
    gl.readRenderTargetPixels(this.meterRT, 0, 0, METER_W, METER_H, this.meterBuf);
    const b = this.meterBuf, v = this.meterVals;
    const x0 = Math.floor(METER_W * (0.5 - part / 2)), x1 = Math.ceil(METER_W * (0.5 + part / 2));
    const y0 = Math.floor(METER_H * (0.5 - part / 2)), y1 = Math.ceil(METER_H * (0.5 + part / 2));
    let n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * METER_W + x) * 4; v[n++] = (b[i] + b[i + 1] / 255) / 255 * 40 - 24; }
    return Math.pow(2, v.subarray(0, n).sort()[Math.floor(n * 0.9)]);
  }

  // Read a tiny copy of the frame and move the exposure toward what the eye would settle on.
  measure(dt) {
    const gl = this.gl;
    this.meter.uniforms.tSrc.value = this.bloomRT[2].texture;
    this.meter.render(gl, this.meterRT);
    gl.readRenderTargetPixels(this.meterRT, 0, 0, METER_W, METER_H, this.meterBuf);
    const v = this.meterVals, b = this.meterBuf;
    for (let i = 0; i < v.length; i++) v[i] = (b[i * 4] + b[i * 4 + 1] / 255) / 255 * 40 - 24;
    v.sort();
    const p50 = Math.pow(2, v[Math.floor(v.length * 0.5)]);
    const p95 = Math.pow(2, v[Math.floor(v.length * 0.95)]);
    const ref = p50 * 0.25 + p95 * 0.75;
    this.meterLum = ref;
    this.meterMid = p50;
    // The key is set for the highlights. A frame that is all open water has none: every pixel is
    // about as bright as the brightest, so the whole picture would sit up at the highlight key and
    // wash out to pastel. Hold the middle of the picture at a mid-tone, the same one a lamp-lit
    // scene gets, and let only real highlights (the surface, a sunlit hull) rise above it.
    const target = Math.min(this.maxExposure, Math.max(0.004, Math.min(
      Math.min(keyFor(ref), this.keyMax) / Math.max(ref, 1e-8), MID_KEY / Math.max(p50, 1e-8))));
    const rate = (target < this.exposure ? 3.2 : 1.7) * this.adaptRate;
    const k = 1 - Math.exp(-dt * rate);
    this.exposure = Math.exp(Math.log(this.exposure) + (Math.log(target) - Math.log(this.exposure)) * k);

    // How much red is in the lit part of the picture? Take the brighter half of the frame, less
    // anything more than six stops under the highlights (black water holds no colour to read), and
    // find the middle value, not the mean: a yellow sample box or a white arm in one corner then
    // has no say. The eye's colour adaptation (main.js) reads this, and it takes a second or two
    // to follow a change.
    const floorE = Math.max(v[Math.floor(v.length * 0.5)], v[Math.floor(v.length * 0.95)] - 6);
    const red = this.meterRed;
    let n = 0;
    for (let i = 0; i < v.length; i++) {
      if (Math.fround((b[i * 4] + b[i * 4 + 1] / 255) / 255 * 40 - 24) >= floorE) red[n++] = b[i * 4 + 2];
    }
    if (n > 0) this.litRed += (red.subarray(0, n).sort()[n >> 1] / 255 - this.litRed) * (1 - Math.exp(-dt / 1.5));
  }
}
