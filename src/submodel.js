// DSV Otter: a fictional three-person research submersible with an acrylic pressure sphere,
// loosely in the family of modern deep-diving bubble subs. Built from primitives, no model files.
// Local frame: forward is -Z, up is +Y, starboard is +X. Origin at the vehicle centre.
import * as THREE from '../vendor/three.module.js';
import { lit, waterize, W } from './water.js';
import { merge, tubeAlong } from './geo.js';
import { NOISE3_GLSL } from './targets.js';

const DEG = Math.PI / 180;

// Lamp fit: where each lamp sits, where it points, how wide it throws, how bright (kilocandela).
export const LAMPS = [
  { name: 'port flood', pos: [-1.28, 1.22, -1.5], yaw: 5, pitch: -23, angle: 58, penumbra: 0.7, kcd: 14, shadow: true },
  { name: 'starboard flood', pos: [1.28, 1.22, -1.5], yaw: -5, pitch: -23, angle: 58, penumbra: 0.7, kcd: 14, shadow: true },
  // the spot rides out on the starboard pod: a lamp beside the eye lights up far less of the water
  // you are looking through than one above it, and it throws shadows you can read shapes by
  { name: 'spot', pos: [1.42, 0.0, -1.2], yaw: -6.5, pitch: -7.5, angle: 15, penumbra: 0.6, kcd: 34, shadow: true },
];
const LAMP_COLOR = new THREE.Color(1.0, 0.975, 0.94);
// The still camera's flash head, in the sub's own frame, and which lamp's light stands in for it when it fires.
export const FLASH_POS = [1.0, 0.98, -1.6];
const FLASH_LAMP = 2, FLASH_COLOR = new THREE.Color(0.97, 0.985, 1.0), FLASH_SOFT = 0.55;
const LEVELS = [0, 0.3, 1];

function tube(a, b, r, mat, seg = 10) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
  const len = va.distanceTo(vb);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg, 1), mat);
  m.position.copy(va).add(vb).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
  return m;
}

// The same tube as bare geometry already in place, for parts that are merged into one mesh.
function tubeGeo(a, b, r, seg = 10) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
  const g = new THREE.CylinderGeometry(r, r, va.distanceTo(vb), seg, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize()));
  return g.translate((va.x + vb.x) / 2, (va.y + vb.y) / 2, (va.z + vb.z) / 2);
}
// One flat colour over a whole part, so parts of many colours can share a material.
function tint(geo, hex) {
  const c = new THREE.Color(hex), n = geo.attributes.position.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

// Darken a tinted part by a factor worked out from where each point is: a cheap stand-in for the
// shadow that gathers in corners.
function shade(geo, fn) {
  const p = geo.attributes.position, c = geo.attributes.color;
  for (let i = 0; i < p.count; i++) { const k = fn(p.getX(i), p.getY(i), p.getZ(i)); c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k); }
  return geo;
}

// Round off the shading where faces meet at a shallow angle, keep it crisp where they meet sharply.
// (Extruded shapes come with one flat normal per triangle, which shows as stripes on every curve.)
function soften(geo, creaseDeg = 44) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, groups = new Map();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const area = new Float32Array(p.count);
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    area[i] = area[i + 1] = area[i + 2] = b.sub(a).cross(c.sub(a)).length();
  }
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 4000)},${Math.round(p.getY(i) * 4000)},${Math.round(p.getZ(i) * 4000)}`;
    let list = groups.get(k);
    if (!list) groups.set(k, list = []);
    list.push(i);
  }
  const cos = Math.cos(creaseDeg * DEG), out = new Float32Array(p.count * 3);
  for (const list of groups.values()) for (const i of list) {
    const ix = n.getX(i), iy = n.getY(i), iz = n.getZ(i);
    let x = 0, y = 0, z = 0;
    for (const j of list) {
      const jx = n.getX(j), jy = n.getY(j), jz = n.getZ(j);
      if (ix * jx + iy * jy + iz * jz >= cos) { x += jx * area[j]; y += jy * area[j]; z += jz * area[j]; }
    }
    const l = Math.hypot(x, y, z) || 1;
    out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  return g;
}

function canvasTexture(w, h, draw, { repeat = false, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
function rnd(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// The skin over the foam: white fairing panels a metre square, one to the tile, a millimetre to the
// pixel. Each panel is held down by a row of countersunk bolts just inside its edge, and the gap
// between two panels is a few millimetres of shadow with a little grime either side. (The first
// version had a soft dark band 6 cm wide along every seam and a deep groove under it, and nothing
// holding the panels on: from any distance the hull was a quilted cushion.)
function foamTextures() {
  const N = 1024, INSET = 30, PITCH = 128;
  const bolts = [];                              // eight along each edge of the panel, clear of the corners
  for (let k = 0; k < N / PITCH; k++) {
    const t = PITCH / 2 + k * PITCH;
    bolts.push([t, INSET], [t, N - INSET], [INSET, t], [N - INSET, t]);
  }
  const disc = (g, x, y, rad, fill) => { g.fillStyle = fill; g.beginPath(); g.arc(x, y, rad, 0, 6.2832); g.fill(); };
  const map = canvasTexture(N, N, (g) => {
    g.fillStyle = '#f2efe5'; g.fillRect(0, 0, N, N);
    const r = rnd(11);
    for (let i = 0; i < 1100; i++) {               // gelcoat is never one even white
      const s = 16 + r() * 110, v = r() < 0.5 ? 255 : 160;
      g.fillStyle = `rgba(${v},${v},${v - 10},${0.008 + r() * 0.016})`;
      g.beginPath(); g.ellipse(r() * N, r() * N, s, s * (0.4 + r() * 0.8), r() * 3.1, 0, 6.3); g.fill();
    }
    for (let i = 0; i < 46; i++) {                 // scuffs and rubs
      const x = r() * N, y = r() * N, len = 20 + r() * 120;
      g.strokeStyle = `rgba(84,88,84,${0.03 + r() * 0.06})`; g.lineWidth = 1 + r() * 2.4;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + len * (r() - 0.5), y + len * (r() - 0.5)); g.stroke();
    }
    for (const horizontal of [false, true]) {      // grime either side of a gap. Seams run along the tile edges, and so wrap
      for (const off of [0, N]) {
        const grad = horizontal ? g.createLinearGradient(0, off - 16, 0, off + 16) : g.createLinearGradient(off - 16, 0, off + 16, 0);
        grad.addColorStop(0, 'rgba(70,72,64,0)'); grad.addColorStop(0.5, 'rgba(70,72,64,0.2)'); grad.addColorStop(1, 'rgba(70,72,64,0)');
        g.fillStyle = grad;
        if (horizontal) g.fillRect(0, off - 16, N, 32); else g.fillRect(off - 16, 0, 32, N);
      }
    }
    g.fillStyle = 'rgba(26,28,26,0.9)';            // the gap itself: 4 mm, in shadow
    g.fillRect(0, 0, N, 2); g.fillRect(0, N - 2, N, 2); g.fillRect(0, 0, 2, N); g.fillRect(N - 2, 0, 2, N);
    for (const [x, y] of bolts) {
      disc(g, x, y, 11, 'rgba(70,72,64,0.1)');                       // a faint stain round each one
      disc(g, x, y, 7.5, 'rgba(46,48,44,0.6)');                      // the shadowed wall of the countersink
      disc(g, x + 0.6, y + 0.6, 5.6, `rgb(${148 + r() * 22 | 0},${150 + r() * 22 | 0},${146 + r() * 22 | 0})`);      // the bolt head: stainless, gone dull
      disc(g, x + 0.6, y + 0.6, 2.2, 'rgba(34,36,34,0.85)');         // its socket
    }
  }, { repeat: true });
  const bump = canvasTexture(N, N, (g) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, N, N);
    const r = rnd(5);
    for (let i = 0; i < 1500; i++) { const v = 121 + r() * 14 | 0; g.fillStyle = `rgba(${v},${v},${v},0.5)`; g.fillRect(r() * N, r() * N, 3 + r() * 9, 3 + r() * 9); }
    g.fillStyle = '#202020';
    g.fillRect(0, 0, N, 3); g.fillRect(0, N - 3, N, 3); g.fillRect(0, 0, 3, N); g.fillRect(N - 3, 0, 3, N);
    for (const [x, y] of bolts) { disc(g, x, y, 7.5, '#4c4c4c'); disc(g, x, y, 5.6, '#6e6e6e'); disc(g, x, y, 2.2, '#3a3a3a'); }
  }, { repeat: true, srgb: false });
  return { map, bump };
}

// Grit for the non-skid pads on the deck: coarse sand in dark paint. Nothing larger than a grain is
// drawn, because the tile repeats every 17 cm and any blotch in it shows up as a weave.
function gritTextures() {
  const N = 256;
  const map = canvasTexture(N, N, (g) => {
    g.fillStyle = '#34383a'; g.fillRect(0, 0, N, N);
    const r = rnd(23);
    for (let i = 0; i < 5200; i++) { const v = 30 + r() * 60 | 0; g.fillStyle = `rgba(${v},${v + 3},${v + 4},0.55)`; g.fillRect(r() * N, r() * N, 1 + r() * 2, 1 + r() * 2); }
  }, { repeat: true });
  const bump = canvasTexture(N, N, (g) => {
    g.fillStyle = '#606060'; g.fillRect(0, 0, N, N);
    const r = rnd(29);
    for (let i = 0; i < 6000; i++) { const v = 70 + r() * 185 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(r() * N, r() * N, 1 + r() * 2, 1 + r() * 2); }
  }, { repeat: true, srgb: false });
  return { map, bump };
}

// Paint for a side pod, wrapped once round the cylinder: canvas x runs round it (0 and 1 at the keel,
// 0.5 on top), canvas y runs from the stern at the top of the picture to the bow at the bottom.
function podTexture() {
  const N = 1024;
  return canvasTexture(N, N, (g) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, N, N);
    const r = rnd(23);
    for (let i = 0; i < 1800; i++) {
      const s = 5 + r() * 50, v = r() < 0.45 ? 255 : 120;
      g.fillStyle = `rgba(${v},${v},${v},${0.012 + r() * 0.03})`;
      g.beginPath(); g.ellipse(r() * N, r() * N, s * 0.5, s, 0, 0, 6.3); g.fill();
    }
    // the keel side drags through mud and sits on the cradle: scraped, stained paint
    for (const x0 of [0, N]) {
      const grad = g.createLinearGradient(x0 === 0 ? 0 : N, 0, x0 === 0 ? 210 : N - 210, 0);
      grad.addColorStop(0, 'rgba(46,40,30,0.62)'); grad.addColorStop(1, 'rgba(46,40,30,0)');
      g.fillStyle = grad; g.fillRect(x0 === 0 ? 0 : N - 210, 0, 210, N);
    }
    for (let i = 0; i < 420; i++) {
      const side = r() < 0.5, x = side ? r() * r() * 230 : N - r() * r() * 230, y = r() * N, len = 20 + r() * 160;
      g.strokeStyle = r() < 0.5 ? `rgba(30,28,24,${0.12 + r() * 0.25})` : `rgba(235,232,220,${0.1 + r() * 0.2})`;
      g.lineWidth = 0.6 + r() * 1.8;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 8, y + len); g.stroke();
    }
    // weld seams and a row of fastenings at each end and amidships
    for (const y of [8, N / 2, N - 8]) {
      g.fillStyle = 'rgba(30,28,22,0.55)'; g.fillRect(0, y - 2, N, 4);
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(0, y + 2, N, 2);
      for (let x = 16; x < N; x += 32) { g.fillStyle = 'rgba(40,36,28,0.5)'; g.beginPath(); g.arc(x, y + (y < N / 2 ? 14 : -14), 3.2, 0, 6.3); g.fill(); }
    }
    // the name, outboard on each pod, reading stern to bow on one side and bow to stern on the other
    const name = (x, turn) => {
      g.save();
      g.translate(x, N * 0.5); g.rotate(turn); g.scale(0.865, 1);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = 'rgba(18,20,22,0.93)';
      g.font = '800 104px "Helvetica Neue", Helvetica, Arial, sans-serif';
      g.fillText('DSV OTTER', 0, 0);
      g.restore();
    };
    name(N * 0.27, Math.PI / 2); name(N * 0.73, -Math.PI / 2);
  });
}

// A boat that works for a living. Fresh from the mould every panel was one flat colour, and from
// outside the sub read as a toy. This puts years of launches and landings on whatever it is given:
// no two square metres weather alike; stains run down the walls from fastenings and gaps; what faces
// the seabed carries a film of it; and on paint, rubs where the cradle and the tender's fenders
// bear, chalky and matt, and chips down to the primer on the edges that meet things first. It is
// worked out from where a point is on the boat (wearP and wearN, which bakeWear gives each part), so
// nothing tiles and nothing slides when the boat moves. `kind` is 'foam' or 'paint'; `inner` is a
// hook the material already had.
function worn(kind, inner) {
  const paint = kind === 'paint';
  const hook = (shader) => {
    if (inner) inner(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 wearP;\nattribute vec3 wearN;\nvarying vec3 vWearP;\nvarying vec3 vWearN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n      vWearP = wearP; vWearN = wearN;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
      varying vec3 vWearP;
      varying vec3 vWearN;
      ${NOISE3_GLSL}
      float wearLayer(vec3 p, float fw, float freq) { return mix(0.5, mNoise3(p), clamp(1.5 - fw * freq * 1.2, 0.0, 1.0)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float wearFw = length(fwidth(vWearP));
      vec3 wearUp = normalize(vWearN);
      float wearWall = 1.0 - abs(wearUp.y);
      float wearBig = mNoise3(vWearP * 1.3 + 3.7);
      float wearMid = wearLayer(vWearP * 5.5 + 1.9, wearFw, 5.5);
      float wearFine = wearLayer(vWearP * 60.0, wearFw, 60.0);
      diffuseColor.rgb *= 0.88 + 0.2 * (wearBig * 0.6 + wearMid * 0.4);
      // runs: a centimetre wide, a hand or two long, in clusters, and only where water can run down
      float wearRun = wearLayer(vec3(vWearP.x * 38.0, vWearP.y * 1.5, vWearP.z * 38.0), wearFw, 38.0);
      float wearRunWide = wearLayer(vec3(vWearP.x * 11.0, vWearP.y * 1.1, vWearP.z * 11.0) + 4.0, wearFw, 11.0);
      float wearWet = smoothstep(0.42, 0.7, wearLayer(vWearP * vec3(2.6, 1.0, 2.6) + 11.0, wearFw, 2.6));
      float wearStain = (smoothstep(0.62, 0.8, wearRun) * 0.75 + smoothstep(0.6, 0.82, wearRunWide) * 0.25) * wearWet * smoothstep(0.3, 0.75, wearWall);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.6, 0.53, 0.4), min(1.0, wearStain) * ${paint ? '0.42' : '0.5'});
      // what faces the seabed, and what rides lowest, keeps a film of it
      float wearMud = clamp(smoothstep(0.1, -0.8, wearUp.y) * 0.55 + (1.0 - smoothstep(-0.95, -0.25, vWearP.y)) * 0.5, 0.0, 1.0) * (0.35 + 0.65 * wearMid) * (0.7 + 0.3 * wearFine);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.23, 0.21, 0.17), wearMud * 0.5);
      // rubs run fore and aft; chips gather where the boat meets things
      float wearRubAt = wearLayer(vWearP * vec3(6.0, 15.0, 2.4) + 5.1, wearFw, 15.0);
      float wearRub = smoothstep(${paint ? '0.64' : '0.68'}, ${paint ? '0.78' : '0.8'}, wearRubAt) * (0.45 + 0.55 * wearFine) * (0.35 + 0.65 * wearWall);
      float wearChip = 0.0;
      ${paint ? `float wearChipAt = wearLayer(vWearP * 44.0 + 2.0, wearFw, 44.0);
      float wearHard = smoothstep(0.5, 0.74, wearLayer(vWearP * 2.2 + 20.0, wearFw, 2.2) + 0.1 * smoothstep(-0.6, -1.5, vWearP.z));
      wearChip = smoothstep(0.775, 0.81, wearChipAt) * wearHard;
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, vec3(0.82, 0.8, 0.7), 0.36), wearRub * 0.75);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.21, 0.2), wearChip * 0.85);` : `diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.8, 0.8, 0.78), wearRub * 0.7);`}
      float wearMatt = clamp(wearRub * 0.8 + wearMud * 0.7 + wearChip + wearStain * 0.3, 0.0, 1.0);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor + 0.4 * wearMatt + 0.16 * (wearMid - 0.5), 0.05, 1.0);`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
      #ifdef USE_CLEARCOAT
        material.clearcoat *= (1.0 - 0.85 * wearMatt) * (0.7 + 0.6 * wearBig);
      #endif`);
  };
  hook.cacheKey = 'worn-' + kind + (inner ? '-' + inner.cacheKey : '');
  return hook;
}

// A worn material, marked so bakeWear can find the parts that wear it.
function wornMat(material, kind, inner) {
  material.userData.worn = true;
  return waterize(material, worn(kind, inner));
}

// Give every part that wears a worn material its place on the boat: wearP and wearN are its points
// and normals in the boat's own frame (x to starboard, y up, z aft, metres).
export function bakeWear(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), m = new THREE.Matrix4(), nm = new THREE.Matrix3();
  let n = 0;
  root.traverse((o) => {
    if (!o.isMesh || !o.material || !o.material.userData || !o.material.userData.worn) return;
    if (o.geometry.getAttribute('wearP')) o.geometry = o.geometry.clone();
    m.multiplyMatrices(inv, o.matrixWorld);
    o.geometry.setAttribute('wearP', o.geometry.getAttribute('position').clone().applyMatrix4(m));
    o.geometry.setAttribute('wearN', o.geometry.getAttribute('normal').clone().applyNormalMatrix(nm.getNormalMatrix(m)));
    n++;
  });
  return n;
}

// A box with rounded edges, long axis along Z.
function roundedBlock(w, h, d, r, mat) {
  const s = new THREE.Shape();
  const x = w / 2, y = h / 2;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r);
  s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r * 0.9, bevelSegments: 4, curveSegments: 8 });
  g.translate(0, 0, -(d - 2 * r) / 2);
  return new THREE.Mesh(soften(g), mat);
}

// One skin over a stack of oval sections, each [height, half-width, half-depth], lowest first; `ahead(y)`
// is how far forward (z) the section at that height stands. The sections are joined by a smooth curve
// and the top is closed. A trunk is one of these.
export function skinOver(rings, ahead = () => 0, seg = 20) {
  const line = new THREE.CatmullRomCurve3(rings.map(([y, a, b]) => new THREE.Vector3(a, y, b))).getPoints(rings.length * 3);
  const pos = [], idx = [], n = line.length;
  for (const c of line) for (let k = 0; k < seg; k++) {
    const th = (k / seg) * Math.PI * 2;
    pos.push(Math.cos(th) * c.x, c.y, Math.sin(th) * c.z + ahead(c.y));
  }
  for (let j = 0; j < n - 1; j++) for (let k = 0; k < seg; k++) {
    const p0 = j * seg + k, p1 = p0 + seg, p2 = j * seg + (k + 1) % seg, p3 = p2 + seg;
    idx.push(p0, p1, p2, p2, p1, p3);
  }
  const top = pos.length / 3, last = line[n - 1];
  pos.push(0, last.y + 0.004, ahead(last.y));
  for (let k = 0; k < seg; k++) idx.push((n - 1) * seg + k, top, (n - 1) * seg + (k + 1) % seg);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g.toNonIndexed();
}

// Where someone is looking `t` seconds into the dive: [how far the head is turned, how far it nods],
// radians. `gaze` is the short list of things they look at, the first of them nearly half the time, and
// `every` is how many seconds they give each. The head takes most of a second to swing from one to the
// next, then holds, and is never quite still: it rides the breath. `who` puts each person out of step
// with the others. (Three heads that never moved in a whole dive were three shop dummies.)
export function gazeAt(gaze, every, t, who = 0) {
  if (gaze.length < 2) return [gaze[0][0], gaze[0][1]];
  const pick = (slot) => {
    const h = Math.abs(Math.sin((slot + 1) * 12.9898 + who * 78.233) * 43758.5453) % 1;
    return gaze[h < 0.45 ? 0 : 1 + Math.min(gaze.length - 2, Math.floor((h - 0.45) / 0.55 * (gaze.length - 1)))];
  };
  const u = t / every + who * 0.37, slot = Math.floor(u), into = (u - slot) * every;      // seconds into this look
  const a = pick(slot - 1), b = pick(slot), k = Math.min(1, into / 0.9), e = k * k * (3 - 2 * k);
  return [a[0] + (b[0] - a[0]) * e + 0.008 * Math.sin(t * 0.43 + who), a[1] + (b[1] - a[1]) * e + 0.012 * Math.sin(t * 1.5 + who * 2.1)];
}

// The head turns on the top of the neck, this far below and behind its middle.
const NECK_UP = 0.08, NECK_BACK = 0.012;

// A seated crew member, built around the hip point. Forward is -Z and the person's right is +X.
// Every part comes back tinted, so the whole crew is one mesh. `p` says who this is: how tall and
// broad, how far they lean, what they wear, their hair, where each elbow and wrist is, and where
// they are looking. Three people cut from one pattern, in one pose, read as shop dummies.
function seatedPerson(p) {
  const out = [];
  const add = (hex, ...geos) => { for (const g of geos) out.push(tint(g, hex)); };
  const up = new THREE.Vector3(0, 1, 0), ahead = new THREE.Vector3(0, 0, -1);
  const d = new THREE.Vector3(), q = new THREE.Quaternion(), mid = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  // a rounded limb from one joint to the next
  const limb = (a, b, r0, r1 = r0) => {
    d.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = d.length();
    const g = new THREE.CylinderGeometry(r1, r0, len, 16, 1);
    q.setFromUnitVectors(up, d.normalize());
    mid.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    g.applyMatrix4(new THREE.Matrix4().compose(mid, q, one));
    return g;
  };
  const ball = (at, r, sx = 1, sy = 1, sz = 1) => {
    const g = new THREE.SphereGeometry(r, 16, 11);
    g.scale(sx, sy, sz); g.translate(at[0], at[1], at[2]);
    return g;
  };
  // the same, lying along a direction: a palm, a row of fingers
  const egg = (at, r, sx, sy, sz, dir) => {
    const g = new THREE.SphereGeometry(r, 10, 8);
    g.scale(sx, sy, sz);
    g.applyQuaternion(q.setFromUnitVectors(ahead, d.set(dir[0], dir[1], dir[2]).normalize()));
    g.translate(at[0], at[1], at[2]);
    return g;
  };
  const { tall, broad, lean } = p;
  const sh = 0.44 * tall, shZ = lean;                   // shoulder height, and how far ahead of the hips they are
  // trunk: one skin from the waist up over the ribs and the shoulders and in to the collar; the hips are
  // in the trousers. (It was a drum with a flattened ball on top for shoulders, and the rim of the drum
  // showed through the ball as a crease right round the chest, like the edge of a bib.)
  add(p.top, skinOver([[0, 0.136 * broad, 0.086], [0.1 * tall, 0.139 * broad, 0.089], [0.22 * tall, 0.156 * broad, 0.098], [sh - 0.1, 0.177 * broad, 0.104],
    [sh - 0.045, 0.19 * broad, 0.1], [sh - 0.012, 0.166 * broad, 0.088], [sh + 0.012, 0.106 * broad, 0.07], [sh + 0.026, 0.06, 0.056]],
  (y) => lean * Math.min(1, Math.max(0, y / (sh - 0.02)))));
  add(p.legs, ball([0, 0.02, 0.01], 0.135, 1.1 * broad, 0.7, 0.8));
  for (const sx of [-1, 1]) {
    const [elbow, wrist] = p.arms[sx < 0 ? 0 : 1];
    const shoulder = [sx * 0.178 * broad, sh - 0.062, shZ];
    // each joint is a ball a shade smaller than the sleeve ends that meet on it: the same size, and the two
    // cut into each other along a sawtooth
    add(p.top, ball(shoulder, 0.0525), limb(shoulder, elbow, 0.054, 0.046), ball(elbow, 0.0448), limb(elbow, wrist, 0.046, 0.036));
    // the hand carries on from the forearm: a palm, the fingers curling down a little from it, a thumb inboard
    const f = [wrist[0] - elbow[0], wrist[1] - elbow[1], wrist[2] - elbow[2]];
    const fl = Math.hypot(f[0], f[1], f[2]);
    f[0] /= fl; f[1] /= fl; f[2] /= fl;
    const palm = [wrist[0] + f[0] * 0.036, wrist[1] + f[1] * 0.036, wrist[2] + f[2] * 0.036];
    const tips = [palm[0] + f[0] * 0.046, palm[1] + f[1] * 0.046 - 0.015, palm[2] + f[2] * 0.046];
    add(p.skin, ball(wrist, 0.033), egg(palm, 0.04, 0.9, 0.5, 1.0, f), egg(tips, 0.034, 0.95, 0.42, 1.0, [f[0], f[1] - 0.5, f[2]]),
      ball([palm[0] - sx * 0.03, palm[1] - 0.006, palm[2]], 0.017, 1, 0.9, 1.25));
    const hip = [sx * 0.085, 0.03, -0.02], knee = [sx * 0.115, 0.12, -0.4], ankle = [sx * 0.11, -0.16, -0.5];
    add(p.legs, limb(hip, knee, 0.082, 0.061), ball(knee, 0.0594), limb(knee, ankle, 0.061, 0.046));
    const boot = new THREE.BoxGeometry(0.085, 0.07, 0.2);
    boot.translate(ankle[0], ankle[1] - 0.025, ankle[2] - 0.045);
    add(0x1b1a19, boot);
  }
  // collar, neck and head. The head is its own piece, built about the top of the neck, the point it
  // turns on, and comes back apart from the body (out.head, out.neck) so that it can turn and nod.
  add(p.top, limb([0, sh - 0.01, shZ], [0, sh + 0.035, shZ - 0.004], 0.062, 0.05));
  add(p.skin, limb([0, sh + 0.01, shZ - 0.004], [0, sh + 0.1, shZ - 0.012], 0.044, 0.042));
  const headAt = new THREE.Vector3(0, sh + 0.185, shZ - 0.02);
  const head = [];
  const onHead = (hex, ...geos) => { for (const g of geos) head.push(tint(g.translate(0, NECK_UP, -NECK_BACK), hex)); };
  onHead(p.skin, ball([0, 0, 0], 0.092, 0.86, 1.1, 0.98), ball([0, -0.047, -0.021], 0.062, 0.88, 0.95, 1.0),   // skull, jaw
    ball([0, -0.02, -0.087], 0.013, 0.85, 1.45, 1), ball([-0.08, -0.012, 0.005], 0.02, 0.5, 1.3, 0.9), ball([0.08, -0.012, 0.005], 0.02, 0.5, 1.3, 0.9));
  // a face: without eyes, brows and a mouth it is an egg
  const lips = new THREE.Color(p.skin).multiplyScalar(0.5).getHex();
  onHead(lips, ball([0, -0.056, -0.0775], 0.016, 1.4, 0.24, 0.45));
  for (const sx of [-1, 1]) {
    onHead(0x16120f, ball([sx * 0.031, -0.002, -0.079], 0.011, 1.25, 0.72, 0.62));
    onHead(p.hair, ball([sx * 0.032, 0.02, -0.078], 0.013, 1.5, 0.34, 0.62));
  }
  // Hair stands clear of the skull all round: a cap the same size as the head lets the skin show through in patches.
  const cap = (r, tilt, hex, high = 1.1) => {
    const g = new THREE.SphereGeometry(r, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
    g.scale(0.9, high, 1.0); g.rotateX(tilt); g.translate(0, 0.004, 0.004);
    onHead(hex, g);
  };
  if (p.style === 'beanie') {
    // a knitted hat: it is cold in the sphere by the time the sub is on the bottom
    cap(0.105, 0.5, p.hat, 1.2);
    const cuff = new THREE.CylinderGeometry(0.1075, 0.1085, 0.034, 20, 1);
    cuff.translate(0, 0.012, 0); cuff.scale(0.9, 1, 1.0); cuff.rotateX(0.5); cuff.translate(0, 0.004, 0.004);
    onHead(new THREE.Color(p.hat).multiplyScalar(0.8).getHex(), cuff);
    onHead(p.hair, ball([0, -0.03, 0.062], 0.05, 1.25, 0.8, 0.7));        // what shows of the hair, at the nape
  } else {
    cap(0.102, 0.62, p.hair);
    if (p.style === 'tied') onHead(p.hair, ball([0, 0.035, 0.108], 0.04, 1, 1, 0.9), ball([0, -0.03, 0.07], 0.045, 1.3, 0.9, 0.7));   // tied up at the back
  }
  if (p.headset) {
    // a comms headset: band over the crown, a cup on each ear, a boom to the mouth
    const band = new THREE.TorusGeometry(0.109, 0.008, 6, 16, Math.PI);
    band.scale(0.87, 1, 1); band.translate(0, 0.008, 0.004);
    const parts = [band, limb([-0.094, -0.02, 0.0], [-0.04, -0.058, -0.094], 0.005), ball([-0.036, -0.06, -0.097], 0.011)];
    for (const sx of [-1, 1]) {
      const cup = new THREE.CylinderGeometry(0.03, 0.03, 0.026, 12);
      cup.rotateZ(Math.PI / 2); cup.translate(sx * 0.093, -0.008, 0.006);
      parts.push(cup);
    }
    onHead(0x17140f, ...parts);
  }
  // what they are holding
  if (p.holds === 'controller') {
    // the pilot's hand controller, in the lap
    const box = new THREE.BoxGeometry(0.17, 0.04, 0.085);
    box.translate(0, 0.192, -0.375);
    const lead = limb([0.06, 0.185, -0.34], [0.2, 0.06, -0.2], 0.006);
    add(0x1c1e21, box, lead);
    for (const sx of [-1, 1]) add(0x3a3d42, limb([sx * 0.045, 0.21, -0.385], [sx * 0.045, 0.235, -0.39], 0.011, 0.009));
  } else if (p.holds === 'board') {
    // a clipboard on the knees, and the dive log on it
    const place = (g) => { g.rotateX(0.4); g.translate(0.01, 0.228, -0.27); return g; };
    add(0x4a3b2b, place(new THREE.BoxGeometry(0.2, 0.008, 0.27)));
    const sheet = new THREE.BoxGeometry(0.18, 0.004, 0.24); sheet.translate(0, 0.006, 0.005);
    add(0xd9d5c6, place(sheet));
    const clip = new THREE.BoxGeometry(0.07, 0.012, 0.022); clip.translate(0, 0.01, -0.118);
    add(0x7d8086, place(clip));
  }
  out.head = head;
  out.neck = new THREE.Vector3(headAt.x, headAt.y - NECK_UP, headAt.z + NECK_BACK);
  return out;
}

// lean: for a phone. Only the spot throws shadows, into a smaller map: one more drawing of the scene each frame
// instead of three, and a third of the shadow look-ups on every lit pixel.
export function buildSub({ lean = false } = {}) {
  const root = new THREE.Group();
  const ext = new THREE.Group();      // everything outside the sphere
  const cabin = new THREE.Group();    // sphere and what is inside it (hidden from the pilot's seat)
  root.add(ext, cabin);

  const foamTex = foamTextures();
  const foam = wornMat(new THREE.MeshPhysicalMaterial({ color: 0xe9e4d2, map: foamTex.map, bumpMap: foamTex.bump, bumpScale: 0.7, roughness: 0.5, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.4 }), 'foam');
  const yellow = wornMat(new THREE.MeshPhysicalMaterial({ color: 0xe2a312, roughness: 0.45, metalness: 0, clearcoat: 0.4, clearcoatRoughness: 0.4 }), 'paint');
  const podPaint = wornMat(new THREE.MeshPhysicalMaterial({ color: 0xe2a312, map: podTexture(), roughness: 0.5, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.4 }), 'paint');
  const frame = lit({ color: 0x8f959b, roughness: 0.38, metalness: 0.85 });
  const dark = lit({ color: 0x16181b, roughness: 0.6, metalness: 0.3 });
  const shroudMat = lit({ color: 0x16181b, roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide });
  const titanium = lit({ color: 0xa9adb0, roughness: 0.3, metalness: 0.9 });
  const orange = lit({ color: 0xd9541a, roughness: 0.55, metalness: 0 });

  // --- upper hull: syntactic foam fairing behind the sphere. The bubble stands clear of it so
  // the crew can see up as well as out; lamps, camera and sonar ride on a bar across the front. ---
  // The foam is moulded round the back of the sphere. The block is drawn whole and the part of it
  // that would lie inside the ball is left out. (It used not to matter: nothing showed that the
  // slab ran through the glass until the glass looked like glass.)
  const BALL_C = [0, 0.1, -0.62], BALL_R = 1.08, TOP_AT = [0, 1.12, 1.0];
  const recess = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFromBall;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vFromBall = position - vec3(${BALL_C.map((v, i) => (v - TOP_AT[i]).toFixed(4)).join(', ')});`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFromBall;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (dot(vFromBall, vFromBall) < ${((BALL_R + 0.004) ** 2).toFixed(5)}) discard;`);
  };
  recess.cacheKey = 'foam-recess';
  const foamRound = wornMat(new THREE.MeshPhysicalMaterial({ color: 0xe9e4d2, map: foamTex.map, bumpMap: foamTex.bump, bumpScale: 0.7, roughness: 0.5, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.4 }), 'foam', recess);
  const top = roundedBlock(2.5, 0.72, 2.75, 0.3, foamRound);
  top.position.set(...TOP_AT);
  ext.add(top);
  // The face of that recess, which the crew see over their shoulders: the ball's own curve, as far as the block reaches.
  const socketCut = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vInBlock;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vInBlock = position - vec3(${TOP_AT.map((v, i) => (v - BALL_C[i]).toFixed(4)).join(', ')});`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vInBlock;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        vec3 blockQ = abs(vInBlock) - vec3(0.95, 0.06, 1.075);      // the block's half size, less its rounded edge
        if (length(max(blockQ, 0.0)) + min(max(blockQ.x, max(blockQ.y, blockQ.z)), 0.0) > 0.3) discard;`);
  };
  socketCut.cacheKey = 'foam-socket';
  const socket = new THREE.Mesh(new THREE.SphereGeometry(BALL_R + 0.004, 40, 28),
    waterize(new THREE.MeshPhysicalMaterial({ color: 0xe9e4d2, map: foamTex.map, bumpMap: foamTex.bump, bumpScale: 0.7, roughness: 0.5, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.4, side: THREE.BackSide }), socketCut));
  socket.position.set(...BALL_C);
  ext.add(socket);
  ext.add(tube([-1.42, 1.32, -1.42], [1.42, 1.32, -1.42], 0.045, frame, 14));
  for (const sx of [-1, 1]) {
    ext.add(tube([sx * 1.2, 1.32, -1.42], [sx * 1.08, 1.3, -0.3], 0.045, frame, 12));
    ext.add(tube([sx * 1.2, 1.32, -1.42], [sx * 1.2, 0.5, -0.25], 0.03, frame));
  }
  const tail = roundedBlock(1.5, 1.25, 1.5, 0.36, foam);
  tail.position.set(0, 0.25, 1.55);
  ext.add(tail);
  const sail = roundedBlock(0.5, 0.42, 1.1, 0.14, yellow);
  sail.position.set(0, 1.62, 0.6);
  ext.add(sail);
  // Non-skid pads on the deck either side of the sail, where the crew walk forward to the hatch.
  {
    const grit = gritTextures();
    grit.map.repeat.set(6, 6); grit.bump.repeat.set(6, 6);
    const W = 0.46, LEN = 2.0, R = 0.05, x = W / 2, y = LEN / 2, outline = new THREE.Shape();
    outline.moveTo(-x + R, -y); outline.lineTo(x - R, -y); outline.quadraticCurveTo(x, -y, x, -y + R);
    outline.lineTo(x, y - R); outline.quadraticCurveTo(x, y, x - R, y);
    outline.lineTo(-x + R, y); outline.quadraticCurveTo(-x, y, -x, y - R);
    outline.lineTo(-x, -y + R); outline.quadraticCurveTo(-x, -y, -x + R, -y);
    const padGeo = new THREE.ExtrudeGeometry(outline, { depth: 0.006, bevelEnabled: false, curveSegments: 5 });
    padGeo.rotateX(-Math.PI / 2);                       // lying flat, its length fore and aft
    const padMat = lit({ color: 0xffffff, map: grit.map, bumpMap: grit.bump, bumpScale: 0.6, roughness: 0.95, metalness: 0 });
    for (const sx of [-1, 1]) {
      const pad = new THREE.Mesh(padGeo, padMat);
      pad.position.set(sx * 0.66, TOP_AT[1] + 0.36 + 0.27 - 0.001, TOP_AT[2]);      // the deck: the block's half height plus the 0.27 its rounding swells it by
      ext.add(pad);
    }
  }
  // --- hatch on the crown of the sphere ---
  // A seat ring clamped through the acrylic, a short coaming, and a domed lid with a handwheel on
  // top. The foam fairing stands right behind it, so the lid hinges to starboard. The crew look
  // straight up into it, so the inside is built as well: the clamp nuts under the ring, the painted
  // bore, the underside of the lid, the inner handwheel on its spindle and the three dogs it throws
  // out under the coaming. Two meshes: the bare metal, and the inside.
  const hatch = new THREE.Group();
  hatch.position.set(0, 1.1, -0.7);                // a touch ahead of the crown, so the bore stands clear of the fairing
  {
    const TI = 0xb1b5b8, STEEL = 0x8f959b, BLACK = 0x1d2023, RED = 0xa94a30;
    const UNDER = 0x55595c, PAINT = 0x7d827f, DOG = 0x3f4346, NUT = 0x6c7074;      // the inside is lit from below, so it is kept darker
    const metal = [], inside = [];
    // a profile of [radius, height] points spun round the axis; faces look to the right of the way it is drawn
    const spun = (pts, hex, seg = 48) => tint(soften(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg), 40), hex);
    const post = (r, y0, y1, seg = 16) => new THREE.CylinderGeometry(r, r, y1 - y0, seg).translate(0, (y0 + y1) / 2, 0);
    const wheel = (list, R, t, y, hex, turn) => {
      list.push(tint(new THREE.TorusGeometry(R, t, 8, 28).rotateX(Math.PI / 2).translate(0, y, 0), hex));
      for (let i = 0; i < 3; i++) { const a = turn + (i / 3) * Math.PI * 2; list.push(tint(tubeGeo([0, y, 0], [Math.cos(a) * R, y, Math.sin(a) * R], t * 0.8, 8), hex)); }
    };
    // seat ring with its bolts, the coaming, and the seal the lid closes on
    metal.push(spun([[0.43, -0.04], [0.43, 0.04], [0.37, 0.04], [0.37, 0.19], [0.3, 0.19]], TI));
    for (let i = 0; i < 16; i++) { const a = ((i + 0.5) / 16) * Math.PI * 2; metal.push(tint(post(0.014, 0.04, 0.052, 6).translate(Math.cos(a) * 0.4, 0, Math.sin(a) * 0.4), STEEL)); }
    metal.push(tint(new THREE.CylinderGeometry(0.376, 0.376, 0.014, 48, 1, true).translate(0, 0.183, 0), BLACK));
    // lid: a rim band and a shallow dome, a boss in the middle, the outside handwheel on its spindle
    metal.push(spun([[0.37, 0.188], [0.385, 0.188], [0.385, 0.226], [0.36, 0.24], [0.3, 0.257], [0.22, 0.274], [0.12, 0.289], [0.001, 0.295]], TI));
    metal.push(tint(post(0.06, 0.285, 0.305, 20), STEEL), tint(post(0.02, 0.3, 0.365, 12), STEEL));
    wheel(metal, 0.12, 0.011, 0.35, STEEL, 0.5);
    // hinge (built at the back, then swung round to starboard): two lugs standing on the ring, two arms
    // off the lid, one pin through all four; and a lifting handle on the side across from it
    const swing = [];
    for (const sx of [-1, 1]) {
      swing.push(tint(new THREE.BoxGeometry(0.03, 0.2, 0.06).translate(sx * 0.105, 0.13, 0.4), TI));
      swing.push(tint(new THREE.BoxGeometry(0.03, 0.036, 0.17).translate(sx * 0.068, 0.222, 0.345), TI));
      swing.push(tint(tubeGeo([sx * 0.06, 0.262, -0.25], [sx * 0.06, 0.312, -0.25], 0.008, 8), STEEL));
    }
    swing.push(tint(new THREE.CylinderGeometry(0.013, 0.013, 0.27, 10).rotateZ(Math.PI / 2).translate(0, 0.222, 0.415), STEEL));
    swing.push(tint(tubeGeo([-0.068, 0.312, -0.25], [0.068, 0.312, -0.25], 0.008, 8), STEEL));
    for (const g of swing) metal.push(g.rotateY(Math.PI / 2));
    // inside: the underside of the ring with its clamp nuts, the bore, the underside of the lid.
    // Corners are darkened by hand, since nothing here casts a shadow on anything else.
    inside.push(shade(spun([[0.3, -0.04], [0.43, -0.04]], UNDER), (x, y, z) => 0.7 + 0.3 * Math.min(1, (Math.hypot(x, z) - 0.3) / 0.05)));
    for (let i = 0; i < 16; i++) { const a = ((i + 0.5) / 16) * Math.PI * 2; inside.push(tint(post(0.017, -0.054, -0.04, 6).translate(Math.cos(a) * 0.385, 0, Math.sin(a) * 0.385), NUT)); }
    inside.push(shade(spun([[0.3, 0.19], [0.3, -0.04]], PAINT), (x, y) => 0.45 + 0.55 * (0.19 - y) / 0.23));
    inside.push(shade(spun([[0.001, 0.222], [0.15, 0.214], [0.24, 0.204], [0.3, 0.194]], PAINT), (x, y, z) => 1 - 0.5 * ((x * x + z * z) / 0.09)));
    // the spindle comes through the lid to the inner handwheel; the hub under the lid throws three dogs
    inside.push(tint(post(0.018, 0.1, 0.222, 12), STEEL), tint(post(0.04, 0.17, 0.21, 16), DOG), tint(post(0.026, 0.095, 0.125, 12), RED));
    wheel(inside, 0.1, 0.01, 0.11, RED, 0.2);
    for (let i = 0; i < 3; i++) {
      const a = 1.25 + (i / 3) * Math.PI * 2;
      inside.push(tint(new THREE.BoxGeometry(0.26, 0.014, 0.034).translate(0.165, 0.184, 0).rotateY(-a), DOG));
      inside.push(tint(new THREE.BoxGeometry(0.05, 0.03, 0.06).translate(0.255, 0.186, 0).rotateY(-a), NUT));
    }
    hatch.add(new THREE.Mesh(merge(metal), lit({ color: 0xffffff, vertexColors: true, roughness: 0.42, metalness: 0.45 })));
    hatch.add(new THREE.Mesh(merge(inside), lit({ color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0.1 })));
  }
  ext.add(hatch);

  // --- thrusters. Each is a ducted propeller: a nozzle ring with a wing-shaped wall, rounded where the
  // water goes in and thin where it leaves; a motor in a pressure housing on the axis; three vanes
  // holding the two together; and a guard of rings and spokes over the outlet. Built along +y with the
  // outlet at the top, as one mesh. The propeller is separate (prop(), below) because it turns. ---
  const thrusterMat = lit({ color: 0xffffff, vertexColors: true, roughness: 0.42, metalness: 0.45 });
  const bronze = lit({ color: 0xb98f4a, roughness: 0.4, metalness: 0.5, side: THREE.DoubleSide });
  const DUCT_R = 0.255, DUCT_L = 0.34;
  const thrusterGeo = (() => {
    const R = DUCT_R, L = DUCT_L, NOZZLE = 0x2c3034, TI = 0xb1b5b8, STEEL = 0x9aa0a5, BLACK = 0x1d2023, parts = [];
    const ring = [[R + 0.014, -L / 2 + 0.004], [R + 0.03, -L * 0.4], [R + 0.04, -L * 0.2], [R + 0.04, 0], [R + 0.03, L * 0.25], [R + 0.013, L * 0.45], [R + 0.004, L / 2],
      [R, L / 2], [R, -L * 0.3], [R + 0.004, -L * 0.44], [R + 0.008, -L / 2], [R + 0.014, -L / 2 + 0.004]];
    parts.push(tint(new THREE.LatheGeometry(ring.map(([r, y]) => new THREE.Vector2(r, y)), 44), NOZZLE));
    // the motor: a housing with a domed end cap, stepped down to the shaft seal behind the propeller
    const motor = [[0.0005, -0.47], [0.04, -0.463], [0.062, -0.445], [0.068, -0.42], [0.068, -0.4], [0.072, -0.4], [0.072, -0.385], [0.068, -0.385], [0.068, -0.1], [0.06, -0.092], [0.06, -0.05], [0.0005, -0.05]];
    parts.push(tint(new THREE.LatheGeometry(motor.map(([r, y]) => new THREE.Vector2(r, y)), 22), TI));
    parts.push(tint(new THREE.CylinderGeometry(0.016, 0.016, 0.05, 10).translate(0.034, -0.485, 0), BLACK));          // where the cable goes in
    for (let i = 0; i < 3; i++) {
      const a = Math.PI / 2 + (i / 3) * Math.PI * 2, mid = (0.066 + R + 0.004) / 2;
      parts.push(tint(new THREE.BoxGeometry(R + 0.004 - 0.066, 0.085, 0.014).translate(mid, -0.105, 0).rotateY(a), TI));
    }
    // the guard over the outlet
    const gy = L / 2 + 0.014;
    parts.push(tint(new THREE.TorusGeometry(R + 0.008, 0.0065, 6, 44).rotateX(Math.PI / 2).translate(0, gy, 0), STEEL));
    parts.push(tint(new THREE.TorusGeometry(0.125, 0.005, 6, 30).rotateX(Math.PI / 2).translate(0, gy, 0), STEEL));
    parts.push(tint(new THREE.CylinderGeometry(0.026, 0.026, 0.012, 12).translate(0, gy, 0), STEEL));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      parts.push(tint(tubeGeo([0.024, gy, 0], [R + 0.008, gy, 0], 0.005, 6).rotateY(a), STEEL));
      parts.push(tint(tubeGeo([R + 0.008, gy, 0], [R + 0.008, L / 2 - 0.02, 0], 0.005, 6).rotateY(a), STEEL));      // each spoke turns down onto the nozzle
    }
    return merge(parts);
  })();
  // Stand one thruster at a point, its outlet facing along an axis: 'y' up, 'z' aft.
  function thruster(x, y, z, axis) {
    const m = new THREE.Mesh(thrusterGeo, thrusterMat);
    m.position.set(x, y, z);
    if (axis === 'z') m.rotation.x = Math.PI / 2;
    ext.add(m);
    return m;
  }

  // --- side pods: batteries and ballast ---
  const vents = [];      // where the air leaves the ballast tanks when they flood: { p, out }, in the sub's own frame
  for (const sx of [-1, 1]) {
    // a painted tube with a domed cap at each end (a capsule's own texture coordinates squeeze the
    // whole tube into one sliver, so the paint would not sit on it)
    const pod = new THREE.Group();
    pod.add(new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 2.9, 40, 1, true), podPaint));
    const bowCap = new THREE.Mesh(new THREE.SphereGeometry(0.4, 40, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), yellow);
    bowCap.position.y = -1.45;
    const sternCap = new THREE.Mesh(new THREE.SphereGeometry(0.4, 40, 12, 0, Math.PI * 2, 0, Math.PI / 2), yellow);
    sternCap.position.y = 1.45;
    pod.add(bowCap, sternCap);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(sx * 1.38, -0.5, 0.35);
    ext.add(pod);
    // two vent valves along the top of each tank, set a little outboard so the air clears the struts
    for (const z of [-0.6, 1.4]) {
      const out = new THREE.Vector3(sx * 0.342, 0.94, 0);
      const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.055, 0.04, 18), frame);
      valve.position.set(sx * 1.38, -0.5, z).addScaledVector(out, 0.412);
      valve.rotation.z = -sx * 20 * DEG;
      const mouth = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.044, 14), dark);
      mouth.position.copy(valve.position);
      mouth.rotation.z = valve.rotation.z;
      ext.add(valve, mouth);
      vents.push({ p: new THREE.Vector3(sx * 1.38, -0.5, z).addScaledVector(out, 0.44), out });
    }
    const batt = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 1.9, 6, 14), titanium);
    batt.rotation.x = Math.PI / 2;
    batt.position.set(sx * 0.98, -0.92, 0.5);
    ext.add(batt);
    // skids
    ext.add(tube([sx * 1.3, -1.32, -1.7], [sx * 1.3, -1.32, 1.9], 0.055, frame));
    ext.add(tube([sx * 1.3, -1.32, -1.7], [sx * 1.3, -1.02, -2.02], 0.055, frame));
    for (const z of [-1.1, 0.1, 1.3]) ext.add(tube([sx * 1.3, -1.32, z], [sx * 1.36, -0.86, z], 0.04, frame));
    // struts from pod to hull
    for (const z of [0.0, 1.2]) ext.add(tube([sx * 1.38, -0.12, z], [sx * 1.12, 0.8, z], 0.045, frame));
    // vertical thruster, outboard of the pod, on an arm from the pod's struts
    thruster(sx * 1.78, 0.3, 0.55, 'y');
    ext.add(tube([sx * 1.36, 0.3, 0.55], [sx * 1.5, 0.3, 0.55], 0.05, frame));
    ext.add(tube([sx * 1.28, 0.28, 0.0], [sx * 1.4, 0.3, 0.55], 0.035, frame));
    ext.add(tube([sx * 1.28, 0.28, 1.2], [sx * 1.4, 0.3, 0.55], 0.035, frame));
    ext.add(new THREE.Mesh(tubeAlong([new THREE.Vector3(sx * 1.78 + 0.034, -0.2, 0.55), new THREE.Vector3(sx * 1.78 + 0.034, -0.26, 0.56), new THREE.Vector3(sx * 1.7, -0.285, 0.6), new THREE.Vector3(sx * 1.62, -0.3, 0.63)], 0.013, 6), dark));      // its cable, into the pod
    // main thruster, beside the tail, held by two arms clamped round its motor
    thruster(sx * 1.02, 0.25, 2.28, 'z');
    for (const dy of [-0.09, 0.09]) ext.add(tube([sx * 0.7, 0.25 + dy * 1.6, 1.86], [sx * 0.97, 0.25 + dy * 0.5, 1.96], 0.028, frame));
    const clamp = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.076, 0.07, 20), frame);
    clamp.rotation.x = Math.PI / 2;
    clamp.position.set(sx * 1.02, 0.25, 1.96);
    ext.add(clamp);
    ext.add(new THREE.Mesh(tubeAlong([new THREE.Vector3(sx * 1.02 + 0.034, 0.25, 1.78), new THREE.Vector3(sx * 1.02 + 0.02, 0.27, 1.7), new THREE.Vector3(sx * 0.88, 0.33, 1.64), new THREE.Vector3(sx * 0.74, 0.36, 1.66)], 0.013, 6), dark));      // its cable, into the tail
    // light boom
  }
  // lateral thruster tunnel through the tail
  const tunnel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.52, 20, 1, true), shroudMat);
  tunnel.rotation.z = Math.PI / 2;
  tunnel.position.set(0, 0.55, 1.75);
  ext.add(tunnel);

  for (const sx of [-1, 1]) {
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.02, 8, 28), frame);       // a ring to finish each mouth of the tunnel
    lip.rotation.y = Math.PI / 2;
    lip.position.set(sx * 0.752, 0.55, 1.75);
    ext.add(lip);
  }

  // --- propellers (spin with thrust). Four bronze blades, each broad in the middle and round at the tip,
  // set steep at the hub and flatter toward the tip, as a blade must be to bite evenly along its length. ---
  const props = [];
  const propGeo = (R) => {
    const parts = [], NS = 8, NC = 5, hubR = 0.046;
    for (let b = 0; b < 4; b++) {
      const pos = [], idx = [];
      for (let i = 0; i <= NS; i++) {
        const t = i / NS, s = hubR * 0.85 + (R - hubR * 0.85) * t;
        const chord = R * (0.26 + 0.36 * Math.sin(Math.PI * Math.pow(t, 0.8))) * Math.sqrt(Math.max(0, 1 - Math.pow(t, 6)));
        const pitch = Math.atan2(R, Math.PI * s), sweep = 0.16 * t * t;        // one turn carries the water one propeller-width
        for (let j = 0; j <= NC; j++) {
          const u = j / NC - 0.5, ang = (u * chord * Math.cos(pitch)) / s + sweep;
          pos.push(Math.cos(ang) * s, u * chord * Math.sin(pitch), Math.sin(ang) * s);
        }
      }
      for (let i = 0; i < NS; i++) for (let j = 0; j < NC; j++) {
        const p0 = i * (NC + 1) + j, p1 = p0 + 1, p2 = p0 + NC + 1, p3 = p2 + 1;
        idx.push(p0, p2, p1, p1, p2, p3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      parts.push(g.rotateY((b / 4) * Math.PI * 2));
    }
    const hub = [[0.0005, -0.045], [hubR, -0.045], [hubR, 0.04], [hubR * 0.92, 0.07], [hubR * 0.7, 0.1], [hubR * 0.38, 0.122], [0.0005, 0.132]];
    const spinner = new THREE.LatheGeometry(hub.map(([r, y]) => new THREE.Vector2(r, y)), 18);
    spinner.deleteAttribute('uv');
    parts.push(spinner);
    return merge(parts);
  };
  const propBig = propGeo(DUCT_R - 0.012), propSmall = propGeo(0.185);
  function prop(x, y, z, axis, key, sign) {
    const mount = new THREE.Group();
    mount.position.set(x, y, z);
    if (axis === 'z') mount.rotation.x = Math.PI / 2;
    if (axis === 'x') mount.rotation.z = Math.PI / 2;
    const g = new THREE.Mesh(axis === 'x' ? propSmall : propBig, bronze);
    mount.add(g);
    ext.add(mount);
    props.push({ g, key, sign, spin: 0 });
  }
  prop(-1.02, 0.25, 2.28, 'z', 'port', 1); prop(1.02, 0.25, 2.28, 'z', 'stbd', -1);
  prop(-1.78, 0.3, 0.55, 'y', 'vert', 1); prop(1.78, 0.3, 0.55, 'y', 'vert', -1);
  prop(0, 0.55, 1.75, 'x', 'side', 1);

  // --- frame around the sphere ---
  ext.add(tube([-1.0, -0.95, -1.55], [1.0, -0.95, -1.55], 0.05, frame));
  ext.add(tube([-1.0, -0.95, -1.55], [-1.3, -0.9, -0.8], 0.05, frame));
  ext.add(tube([1.0, -0.95, -1.55], [1.3, -0.9, -0.8], 0.05, frame));
  // sphere seat ring
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.07, 10, 40), titanium);
  ring.rotation.x = Math.PI / 2;
  ring.position.set(0, -0.82, -0.55);
  ext.add(ring);

  // --- sample basket ---
  // What the science party loads before a dive: a tray of moulded grating in a tube frame, four push
  // cores standing in their quivers, and a lidded box for whatever the arm picks up. Five meshes in all.
  const basket = new THREE.Group();
  basket.position.set(0.15, -1.08, -1.95);
  const bw = 1.1, bd = 0.6, hx = bw / 2, hz = bd / 2, rimY = 0.16, deck = 0.011;
  const metal = [], plastic = [], glass = [];
  // frame: rails round the tray, a rim on the three sides away from the sphere, posts to carry it
  for (const [a, b] of [[[-hx, 0, -hz], [hx, 0, -hz]], [[-hx, 0, hz], [hx, 0, hz]], [[-hx, 0, -hz], [-hx, 0, hz]], [[hx, 0, -hz], [hx, 0, hz]],
    [[-hx, rimY, -hz], [hx, rimY, -hz]], [[-hx, rimY, -hz], [-hx, rimY, hz]], [[hx, rimY, -hz], [hx, rimY, hz]]]) metal.push(tubeGeo(a, b, 0.018, 12));
  for (const [x, z] of [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz], [0, -hz]]) metal.push(tubeGeo([x, 0, z], [x, rimY, z], 0.014, 10));
  for (const y of [0, rimY]) for (const x of [-hx, hx]) for (const z of [-hz, hz]) metal.push(new THREE.SphereGeometry(0.0185, 12, 8).translate(x, y, z));
  // floor: moulded fibreglass grating, the kind used for walkways, so mud and water fall straight through
  const bars = [], nGx = 28, nGz = 15;
  for (let i = 1; i < nGx; i++) bars.push(new THREE.BoxGeometry(0.008, deck * 2, bd).translate(-hx + (i / nGx) * bw, 0, 0));
  for (let i = 1; i < nGz; i++) bars.push(new THREE.BoxGeometry(bw, deck * 2, 0.008).translate(0, 0, -hz + (i / nGz) * bd));
  const grating = new THREE.Mesh(merge(bars), lit({ color: 0xa9a27c, roughness: 0.75 }));
  basket.add(grating);
  // push cores: a clear tube with a rubber head and a taped T-handle the claw can grip, each in a quiver
  const PVC = 0xc9cac4, RUBBER = 0x15171a, TAPE = [0xc5281c, 0xe0b21a, 0x2466b0, 0x2f9a4a], TURN = [0.35, -0.2, 0.15, -0.4];
  const cz = 0.14, qTop = deck + 0.19, tubeTop = qTop + 0.14;
  for (let i = 0; i < 4; i++) {
    const cx = -0.41 + i * 0.125;
    plastic.push(tint(new THREE.CylinderGeometry(0.048, 0.048, 0.19, 20, 1, true).translate(cx, deck + 0.095, cz), PVC));
    plastic.push(tint(new THREE.RingGeometry(0.040, 0.048, 20).rotateX(-Math.PI / 2).translate(cx, qTop, cz), PVC));
    for (const y of [0.06, 0.15]) metal.push(new THREE.CylinderGeometry(0.0495, 0.0495, 0.012, 20, 1, true).translate(cx, deck + y, cz));
    glass.push(new THREE.CylinderGeometry(0.036, 0.036, 0.15, 18, 1, true).translate(cx, tubeTop - 0.075, cz));
    plastic.push(tint(new THREE.CylinderGeometry(0.041, 0.041, 0.034, 18).translate(cx, tubeTop + 0.017, cz), RUBBER));
    metal.push(tubeGeo([cx, tubeTop + 0.034, cz], [cx, tubeTop + 0.11, cz], 0.006, 8));
    const c = Math.cos(TURN[i]) * 0.052, sn = Math.sin(TURN[i]) * 0.052;
    plastic.push(tint(tubeGeo([cx - c, tubeTop + 0.11, cz - sn], [cx + c, tubeTop + 0.11, cz + sn], 0.010, 10), TAPE[i]));
  }
  plastic.push(tint(new THREE.BoxGeometry(0.46, 0.035, 0.012).translate(-0.41 + 1.5 * 0.125, deck + 0.11, cz + 0.054), 0xd4d2c6));
  // sample box: welded white plastic sheet, a yellow lid on hinges with a T-handle, a shock cord to hold it shut
  const bx = 0.3, bz = 0.0, bh = 0.2, lidY = deck + bh + 0.008;
  const boxMap = canvasTexture(256, 256, (g, w, h) => {
    const r = rnd(77);
    g.fillStyle = '#d6d3c6'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {       // scuffs from years of being loaded and unloaded
      const x = r() * w, y = r() * h, l = 6 + r() * 40, a = (r() - 0.5) * 0.6;
      g.strokeStyle = r() < 0.5 ? 'rgba(90,86,76,0.16)' : 'rgba(255,255,250,0.22)';
      g.lineWidth = 0.6 + r() * 1.4;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    const grime = g.createLinearGradient(0, h * 0.7, 0, h);
    grime.addColorStop(0, 'rgba(70,66,52,0)'); grime.addColorStop(1, 'rgba(70,66,52,0.35)');
    g.fillStyle = grime; g.fillRect(0, h * 0.7, w, h * 0.3);
    g.fillStyle = '#1a1b1c';              // drain holes
    for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(w * (0.18 + i * 0.16), h * 0.86, 5, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(30,34,40,0.82)'; g.font = 'bold 64px Helvetica, Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('B2', w / 2, h * 0.42);
  });
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.34, bh, 0.3), lit({ color: 0xffffff, map: boxMap, roughness: 0.6 }));
  box.position.set(bx, deck + bh / 2, bz);
  basket.add(box);
  plastic.push(tint(new THREE.BoxGeometry(0.37, 0.016, 0.33).translate(bx, lidY, bz), 0xd9a514));
  metal.push(tubeGeo([bx, lidY, bz], [bx, lidY + 0.07, bz], 0.007, 8));
  plastic.push(tint(tubeGeo([bx - 0.06, lidY + 0.07, bz], [bx + 0.06, lidY + 0.07, bz], 0.012, 10), RUBBER));
  for (const x of [-0.11, 0.05]) metal.push(tubeGeo([bx + x, lidY - 0.004, bz + 0.168], [bx + x + 0.06, lidY - 0.004, bz + 0.168], 0.009, 8));
  const cordZ = bz - 0.08, cordX = 0.192;
  for (const [a, b] of [[[bx - 0.172, deck + 0.09, cordZ], [bx - cordX, lidY + 0.012, cordZ]], [[bx - cordX, lidY + 0.012, cordZ], [bx + cordX, lidY + 0.012, cordZ]],
    [[bx + cordX, lidY + 0.012, cordZ], [bx + 0.172, deck + 0.09, cordZ]]]) plastic.push(tint(tubeGeo(a, b, 0.005, 6), RUBBER));
  // still camera: a housing with a zoom lens on a pan and tilt head, up on a post off the starboard rail where
  // nothing on the sub stands between it and the seabed ahead. The photographs are taken from here. It sits a
  // little back from the basket's front, so the lens stays outside whatever the nose is pressed against.
  {
    const HOUSING = 0x1b1e21, HEAD = 0x2a2e32, BEZEL = 0x8d9297, LENS = 0x05090c;
    const px = hx, pz = -0.12, top = 0.4, cy = top + 0.085, cz2 = pz - 0.015;
    metal.push(tubeGeo([px, rimY, pz], [px, top, pz], 0.012, 10));
    plastic.push(tint(new THREE.CylinderGeometry(0.026, 0.03, 0.045, 14).translate(px, top + 0.02, pz), HEAD));
    plastic.push(tint(new THREE.BoxGeometry(0.03, 0.05, 0.05).translate(px + 0.052, cy - 0.005, pz + 0.01), HEAD));
    plastic.push(tint(new THREE.CylinderGeometry(0.04, 0.04, 0.16, 20).rotateX(Math.PI / 2).translate(px, cy, cz2), HOUSING));
    plastic.push(tint(new THREE.CylinderGeometry(0.044, 0.044, 0.022, 20).rotateX(Math.PI / 2).translate(px, cy, cz2 - 0.08), BEZEL));
    plastic.push(tint(new THREE.CircleGeometry(0.034, 20).rotateY(Math.PI).translate(px, cy, cz2 - 0.0915), LENS));
    plastic.push(tint(new THREE.CylinderGeometry(0.044, 0.044, 0.016, 20).rotateX(Math.PI / 2).translate(px, cy, cz2 + 0.08), BEZEL));
    plastic.push(tint(tubeGeo([px, cy, cz2 + 0.088], [px - 0.02, cy - 0.06, cz2 + 0.13], 0.007, 6), 0x15171a));
  }
  basket.add(new THREE.Mesh(merge(metal), frame));
  basket.add(new THREE.Mesh(merge(plastic), lit({ color: 0xffffff, vertexColors: true, roughness: 0.55, side: THREE.DoubleSide })));
  const coreGlass = new THREE.Mesh(merge(glass), waterize(new THREE.MeshPhysicalMaterial({
    color: 0xdcecee, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.4,
    clearcoat: 1, clearcoatRoughness: 0.04, depthWrite: false, side: THREE.DoubleSide,
  })));
  basket.add(coreGlass);
  ext.add(basket);
  ext.add(tube([0.15, -1.08, -1.65], [0.15, -0.95, -1.55], 0.03, frame));

  // --- manipulator arm, folded on the port side ---
  // A hydraulic arm of the usual kind: a slewing base, shoulder and elbow each worked by a ram, a forearm
  // that rolls, a wrist that nods and turns, and a three-fingered jaw. Every hinge lies across the one
  // plane the arm folds in. Two meshes: the machined parts, and the hoses.
  const arm = new THREE.Group();
  arm.position.set(-0.95, -0.72, -1.5);
  {
    const TI = 0xb1b5b8, BLACK = 0x26292d, STEEL = 0x8f959b, ROD = 0xd6dade, HOSE = 0x101112, UP = new THREE.Vector3(0, 1, 0);
    const hard = [], soft = [];
    const heading = new THREE.Vector3(0.456, 0, -0.89).normalize();                 // forward and a little inboard
    const side = new THREE.Vector3().crossVectors(heading, UP);                   // the way every hinge pin runs
    const P = new THREE.Vector3(0, 0.153, 0);                                     // shoulder
    const E = P.clone().addScaledVector(heading, 0.45).addScaledVector(UP, 0.17);  // elbow
    const Wr = P.clone().addScaledVector(heading, 0.92).addScaledVector(UP, -0.13); // wrist
    const jawDir = heading.clone().addScaledVector(UP, -0.12).normalize();
    // a link's own frame: x across (along the hinge pins), y along the link, z its upper face
    const frameOf = (from, dir) => new THREE.Matrix4().makeBasis(side, dir, new THREE.Vector3().crossVectors(side, dir)).setPosition(from);
    const MB = frameOf(new THREE.Vector3(), UP);
    const u = E.clone().sub(P), Lu = u.length(), MU = frameOf(P, u.normalize());
    const f = Wr.clone().sub(E), Lf = f.length(), MF = frameOf(E, f.normalize());
    const MJ = frameOf(Wr, jawDir).multiply(new THREE.Matrix4().makeRotationY(0.6));   // the jaw is turned part-way over
    const add = (list, geo, M, hex) => list.push(tint(geo.applyMatrix4(M), hex));
    const cyl = (r, len, y0, seg = 16) => new THREE.CylinderGeometry(r, r, len, seg).translate(0, y0 + len / 2, 0);              // along the link
    const pin = (r, len, y, z = 0, x = 0, seg = 16) => new THREE.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2).translate(x, y, z);   // across it
    const box = (w, len, h, y0, z = 0, x = 0) => new THREE.BoxGeometry(w, len, h).translate(x, y0 + len / 2, z);
    const at = (M, x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(M);
    // base: a plate bolted to the frame, the slewing motor, a turntable, and a yoke for the shoulder
    add(hard, box(0.24, 0.02, 0.24, -0.12), MB, STEEL);
    add(hard, cyl(0.088, 0.15, -0.1, 20), MB, BLACK);
    add(hard, cyl(0.1, 0.018, 0.05, 20), MB, TI);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; add(hard, cyl(0.0075, 0.008, 0.068, 6).translate(Math.cos(a) * 0.084, 0, Math.sin(a) * 0.084), MB, STEEL); }
    for (const sx of [-1, 1]) {
      add(hard, box(0.018, 0.085, 0.09, 0.068, 0, sx * 0.062), MB, TI);
      add(hard, pin(0.045, 0.018, 0.153, 0, sx * 0.062), MB, TI);
      add(hard, pin(0.027, 0.006, 0.153, 0, sx * 0.075, 10), MB, STEEL);
    }
    add(hard, pin(0.02, 0.15, 0.153, 0, 0, 10), MB, STEEL);
    // upper arm: a machined beam with pockets milled in its sides, and the elbow ram along its back
    add(hard, pin(0.045, 0.1, 0), MU, TI);
    add(hard, box(0.07, Lu - 0.06, 0.085, 0.02), MU, TI);
    for (const y of [0.09, 0.26]) add(hard, box(0.074, 0.12, 0.034, y), MU, BLACK);
    add(hard, pin(0.05, 0.072, Lu), MU, TI);
    add(hard, box(0.03, 0.04, 0.045, 0.06, 0.056), MU, TI);                        // lug the ram is pinned to
    add(hard, pin(0.012, 0.052, 0.08, 0.08, 0, 8), MU, STEEL);
    add(hard, cyl(0.024, 0.2, 0.08, 12).translate(0, 0, 0.08), MU, BLACK);
    add(hard, cyl(0.028, 0.02, 0.28, 12).translate(0, 0, 0.08), MU, STEEL);
    add(hard, cyl(0.011, Lu - 0.34, 0.3, 8).translate(0, 0, 0.08), MU, ROD);
    add(hard, pin(0.015, 0.05, Lu - 0.04, 0.08, 0, 8), MU, STEEL);
    add(hard, box(0.02, 0.07, 0.06, Lu - 0.075, 0.055), MU, TI);                   // the ear on the forearm it pushes
    // the shoulder ram, from the turntable to the underside of the beam
    const r0 = at(MB, 0, 0.085, 0).addScaledVector(heading, 0.1), r1 = at(MU, 0, 0.27, -0.06), rm = r0.clone().lerp(r1, 0.58);
    add(hard, tubeGeo(r0.toArray(), rm.toArray(), 0.024, 12), new THREE.Matrix4(), BLACK);
    add(hard, tubeGeo(rm.toArray(), r1.toArray(), 0.011, 8), new THREE.Matrix4(), ROD);
    for (const e of [r0, r1]) add(hard, pin(0.016, 0.05, 0, 0, 0, 8).applyMatrix4(frameOf(e, UP)), new THREE.Matrix4(), STEEL);
    add(hard, box(0.03, 0.045, 0.03, 0.248, -0.052), MU, TI);
    add(hard, box(0.03, 0.03, 0.06, 0.068, -0.1), MB, TI);
    // elbow: the forearm's fork over the beam's knuckle, on a pin
    for (const sx of [-1, 1]) {
      add(hard, pin(0.058, 0.016, 0, 0, sx * 0.046), MF, TI);
      add(hard, box(0.016, 0.1, 0.07, 0, 0, sx * 0.046), MF, TI);
      add(hard, pin(0.027, 0.006, 0, 0, sx * 0.058, 10), MF, STEEL);
    }
    add(hard, pin(0.02, 0.118, 0, 0, 0, 10), MF, STEEL);
    add(hard, box(0.108, 0.03, 0.07, 0.085), MF, TI);
    // forearm: a fixed sleeve, the joint where it rolls, the turning half, and the wrist motor
    add(hard, cyl(0.04, 0.19, 0.115, 18), MF, TI);
    add(hard, cyl(0.045, 0.022, 0.305, 18), MF, BLACK);
    add(hard, cyl(0.036, Lf - 0.41, 0.327, 18), MF, TI);
    add(hard, cyl(0.046, 0.075, Lf - 0.083, 18), MF, BLACK);
    add(soft, cyl(0.0372, 0.024, 0.385, 18), MF, 0xd9a514);                        // the yellow band that shows which way the roll is turned
    // wrist: a nodding hinge, then the motor that turns the jaw
    const MW = frameOf(Wr, f);
    for (const sx of [-1, 1]) add(hard, box(0.012, 0.075, 0.062, -0.045, 0, sx * 0.04), MW, TI);
    add(hard, pin(0.034, 0.066, 0), MW, BLACK);
    add(hard, pin(0.014, 0.1, 0, 0, 0, 8), MW, STEEL);
    add(hard, cyl(0.037, 0.085, 0.022, 16), MJ, TI);
    add(hard, cyl(0.042, 0.014, 0.107, 16), MJ, BLACK);
    add(hard, box(0.078, 0.062, 0.05, 0.121), MJ, BLACK);
    // jaw: one finger closes between two, each cranked so the tips meet first
    const finger = (sx, z, t) => {
      const sw = 0.34, back = 0.42, x1 = sx * (0.02 + 0.11 * Math.sin(sw)), y1 = 0.17 + 0.11 * Math.cos(sw);
      add(hard, new THREE.BoxGeometry(0.024, 0.11, t).translate(0, 0.055, 0).rotateZ(-sx * sw).translate(sx * 0.02, 0.17, z), MJ, STEEL);
      add(hard, new THREE.BoxGeometry(0.019, 0.088, t).translate(0, 0.044, 0).rotateZ(sx * back).translate(x1, y1, z), MJ, STEEL);
      add(hard, new THREE.CylinderGeometry(0.013, 0.013, t, 10).rotateX(Math.PI / 2).translate(x1, y1, z), MJ, STEEL);
    };
    finger(1, 0, 0.016); finger(-1, 0.019, 0.011); finger(-1, -0.019, 0.011);
    for (const sx of [-1, 1]) add(hard, new THREE.CylinderGeometry(0.009, 0.009, 0.06, 8).rotateX(Math.PI / 2).translate(sx * 0.02, 0.17, 0), MJ, STEEL);
    // hoses: forward along the brace, up the inboard face of the beam, slack round the elbow, along the forearm to the wrist motor
    for (const [dz, dx, r] of [[-0.022, 0, 0.0085], [0, 0.004, 0.0085], [0.022, 0, 0.007]]) {
      const pts = [new THREE.Vector3(-0.024 + dz, -0.155, 0.62), new THREE.Vector3(-0.008 + dz, -0.1, 0.25), at(MB, 0.062 + dx, 0.05, 0.09 + dz), at(MU, 0.05 + dx, 0.06, dz), at(MU, 0.05 + dx, 0.2, dz), at(MU, 0.05 + dx, 0.36, dz),
        at(MU, 0.075 + dx, Lu - 0.02, dz + 0.035), at(MF, 0.078 + dx, 0.07, dz + 0.03), at(MF, 0.054 + dx, 0.17, dz), at(MF, 0.054 + dx, 0.29, dz), at(MF, 0.05 + dx, Lf - 0.11, dz), at(MF, 0.044, Lf - 0.06, dz * 0.6)];
      soft.push(tint(tubeAlong(new THREE.CatmullRomCurve3(pts).getPoints(40), r, 6, true, true), HOSE));
    }
    for (const [M, y] of [[MU, 0.13], [MU, 0.3], [MF, 0.2], [MF, 0.27]]) add(hard, box(0.014, 0.018, 0.074, y, 0, 0.056), M, STEEL);     // clamps
    arm.add(new THREE.Mesh(merge(hard), lit({ color: 0xffffff, vertexColors: true, roughness: 0.46, metalness: 0.4 })));
    arm.add(new THREE.Mesh(merge(soft), lit({ color: 0xffffff, vertexColors: true, roughness: 0.78, metalness: 0 })));
  }
  ext.add(arm);
  // what the arm stands on: a pylon down to the port skid and a brace back to the battery pod
  ext.add(tube([-0.95, -0.84, -1.5], [-1.3, -1.3, -1.5], 0.035, frame));
  ext.add(tube([-0.95, -0.84, -1.44], [-0.98, -0.94, -0.74], 0.03, frame));

  // --- cameras and sonar head on the brow ---
  const cam = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.3, 16), dark);
  cam.rotation.x = Math.PI / 2; cam.position.set(0.55, 1.43, -1.38);
  ext.add(cam);
  const lens = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), lit({ color: 0x0a1418, roughness: 0.05, metalness: 0.6 }));
  lens.rotation.x = -Math.PI / 2; lens.position.set(0.55, 1.43, -1.53);
  ext.add(lens);
  const sonarHead = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.1, 20), orange);
  sonarHead.position.set(-0.55, 1.41, -1.42);
  ext.add(sonarHead);
  // strobe and antenna on the sail
  ext.add(tube([0, 1.8, 0.95], [0, 2.3, 0.95], 0.012, frame, 6));
  const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshBasicMaterial({ color: 0x000000 }));
  strobe.position.set(0, 1.9, 0.3);
  ext.add(strobe);

  // --- descent and ascent weights (plates that vanish when dropped) ---
  const weights = { descent: [], ascent: [] };
  const plateGeo = new THREE.BoxGeometry(0.34, 0.1, 0.5);
  const steel = lit({ color: 0x3d3f41, roughness: 0.55, metalness: 0.8 });
  for (const sx of [-1, 1]) {
    const d = new THREE.Mesh(plateGeo, steel); d.position.set(sx * 0.62, -1.02, 0.2); ext.add(d); weights.descent.push(d);
    const a = new THREE.Mesh(plateGeo, steel); a.position.set(sx * 0.62, -1.02, 1.0); ext.add(a); weights.ascent.push(a);
  }

  // --- lamps ---
  const lamps = [];
  const LENS_R = 0.075;
  const lensGeo = new THREE.CircleGeometry(LENS_R, 20);
  const portGeo = new THREE.CylinderGeometry(LENS_R + 0.004, LENS_R + 0.004, 0.011, 24, 1, true);      // the edge of the thick glass port, seen from the side
  const headGeo = new THREE.CylinderGeometry(0.095, 0.085, 0.16, 18);
  LAMPS.forEach((L, i) => {
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(L.pitch * DEG, -L.yaw * DEG, 0, 'YXZ'));
    const pos = new THREE.Vector3(...L.pos);
    const light = new THREE.SpotLight(LAMP_COLOR, 0, 0, L.angle * DEG, L.penumbra, 2);
    light.position.copy(pos);
    light.target.position.copy(pos).add(dir);
    if (L.shadow && (!lean || L.name === 'spot')) {
      light.castShadow = true;
      light.shadow.mapSize.set(lean ? 512 : 1024, lean ? 512 : 1024);
      light.shadow.camera.near = 0.6; light.shadow.camera.far = 45;
      light.shadow.bias = -0.002; light.shadow.normalBias = 0.07;
    }
    root.add(light, light.target);
    const head = new THREE.Mesh(headGeo, dark);
    head.position.copy(pos).addScaledVector(dir, -0.09);
    head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    ext.add(head);
    const glass = new THREE.Mesh(lensGeo, new THREE.MeshBasicMaterial({ color: 0x000000 }));
    glass.position.copy(pos).addScaledVector(dir, 0.002);
    glass.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    ext.add(glass);
    // The glass is thick and stands a little proud of the housing. Its edge leaks light sideways, so
    // from beside or behind a lamp there is a bright rim where the beam begins.
    const port = new THREE.Mesh(portGeo, new THREE.MeshBasicMaterial({ color: 0x000000 }));
    port.position.copy(pos).addScaledVector(dir, 0.0045);
    port.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    ext.add(port);
    lamps.push({ def: L, light, glass, port, pos, dir, level: 0 });
  });
  // The still camera's flash: a xenon tube behind a square window, in a housing on a bracket under the
  // starboard flood. It is a long way from the lens on purpose. A flash beside a lens lights every speck of
  // marine snow between the camera and its subject, and lights the subject flat; from up here it throws
  // shadows to read a shape by, and the snow it lights is mostly out of the picture. It is on the camera's
  // own side of the sub because the arm is folded on the other, and would throw its shadow across the picture.
  {
    const fp = new THREE.Vector3(...FLASH_POS), fd = new THREE.Vector3(-0.1, -0.42, -1).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), fd);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.075, 0.13), dark);
    body.position.copy(fp).addScaledVector(fd, -0.07); body.quaternion.copy(q);
    // the window is a frosted diffuser: pale, and the one thing about the housing that says what it is
    const win = new THREE.Mesh(new THREE.PlaneGeometry(0.085, 0.05).rotateY(Math.PI), lit({ color: 0xc4ccce, roughness: 0.32, metalness: 0 }));
    win.position.copy(fp).addScaledVector(fd, -0.004); win.quaternion.copy(q);
    ext.add(body, win, tube([fp.x, fp.y + 0.02, fp.z + 0.1], [LAMPS[1].pos[0] - 0.02, LAMPS[1].pos[1] - 0.06, LAMPS[1].pos[2] + 0.1], 0.012, frame));
  }

  // --- pressure sphere and crew ---
  const sphereC = new THREE.Vector3(...BALL_C);
  // From outside, a ball of air under water is a bubble. A ray that meets the acrylic at more than
  // about 49 degrees cannot get out into the air inside and is turned back whole, so the outer
  // quarter of the disc is a mirror of the water round it: bright above, where it shows the light
  // coming down, and dark below. Only the middle is a window, and what shows through it behind the
  // crew is the open water, spread wide, because an air ball bends light outward at both walls.
  // (It was a faint even tint with the hull showing through, and the crew seemed to sit in open sea.)
  const SEA_GLSL = /* glsl */ `
    uniform vec3 uAbs, uAmbE, uKd, uBounce, uBounceDir;
    uniform float uScat;
    // what the open water sends from one direction: the water pass's own sum without the sun's glare,
    // and, in the dark, the patch of seabed the lamps light ahead of the sub
    vec3 seaFrom(vec3 d) {
      vec3 k = max(uAbs + 0.18 * uScat - uKd * d.y, vec3(0.012));
      float up = max(d.y, 0.0), lit = max(dot(d, uBounceDir), 0.0);
      return uScat * uAmbE * 0.030 * (1.0 + 1.6 * up * up) / k + uBounce * (0.004 + 0.5 * lit * lit);
    }`;
  const seaUniforms = () => ({ uAbs: W.uAbs, uScat: W.uScat, uAmbE: W.uAmbE, uKd: W.uKd, uBounce: W.uBounce, uBounceDir: W.uBounceDir });
  const bubble = (shader) => {
    Object.assign(shader.uniforms, seaUniforms());
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + SEA_GLSL)
      .replace('#include <opaque_fragment>', `
        vec3 bubV = normalize(vViewPosition);
        float bubC = clamp(dot(normal, bubV), 0.0, 1.0);
        float bubS = sqrt(1.0 - bubC * bubC) * 1.333;      // sine of the angle the ray would take into the air inside
        float bubR = 1.0;
        if (bubS < 1.0) {
          float cA = sqrt(1.0 - bubS * bubS), sG = bubS / 1.49, cG = sqrt(1.0 - sG * sG);
          float rs = (1.49 * cG - cA) / (1.49 * cG + cA), rp = (1.49 * cA - cG) / (1.49 * cA + cG);
          bubR = 0.5 * (rs * rs + rp * rp);
        }
        outgoingLight += bubR * seaFrom(inverseTransformDirection(reflect(-bubV, normal), viewMatrix));
        diffuseColor.a = bubR;
        #include <opaque_fragment>`);
  };
  bubble.cacheKey = 'bubble';
  // the near wall: glints, and the mirror. It adds its light and hides what is behind by as much as it reflects.
  const acrylic = waterize(new THREE.MeshPhysicalMaterial({
    color: 0x000000, roughness: 0.04, metalness: 0, transparent: true,
    clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false, side: THREE.FrontSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  }), bubble);
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 48, 32), acrylic);
  sphere.position.copy(sphereC);
  sphere.renderOrder = 5;
  cabin.add(sphere);
  // the far wall, from inside: the water beyond, as the two walls spread it
  const beyond = new THREE.Mesh(new THREE.SphereGeometry(BALL_R - 0.006, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { ...seaUniforms(), uBallR: { value: BALL_R } },
    vertexShader: /* glsl */ `
      varying vec3 vW;
      varying vec3 vBallC;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vBallC = modelMatrix[3].xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vW;
      varying vec3 vBallC;
      uniform float uBallR;
      ${SEA_GLSL}
      void main() {
        vec3 d = normalize(vW - cameraPosition);
        vec3 oc = cameraPosition - vBallC;
        float b = dot(oc, d), disc = b * b - dot(oc, oc) + uBallR * uBallR;
        vec3 n = normalize(oc + d * (-b - sqrt(max(disc, 0.0))));      // the near wall's outward normal where this line of sight came in
        float cw = clamp(-dot(n, d), 0.0, 1.0), sw = sqrt(1.0 - cw * cw);
        float turn = 2.0 * (asin(min(sw * 1.333, 1.0)) - asin(sw));      // each wall turns the ray away from the middle
        vec3 past = sw > 1e-4 ? normalize(d * cos(turn) + (n + d * cw) / sw * sin(turn)) : d;
        gl_FragColor = vec4(seaFrom(past) * 0.9, 1.0);
      }`,
  }));
  beyond.position.copy(sphereC);
  cabin.add(beyond);
  const seatMat = lit({ color: 0x1b1d20, roughness: 0.8 });
  // The crew sit in the glow of their own screens: far too dim to see by day, plain in the dark.
  // The glow is worked out per vertex from where the instrument panel is, so faces and knees turned
  // to it are bright and backs are nearly black. A flat glow made them look like paper cut-outs.
  const panelGlow = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vPanelGlow;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 toPanel = vec3(0.0, -0.22, -1.17) - transformed;
        float panelD = length(toPanel);
        vPanelGlow = (0.1 + 0.9 * max(dot(normalize(objectNormal), toPanel / panelD), 0.0)) / (0.3 + panelD * panelD);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vPanelGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vPanelGlow * vColor.rgb;');
  };
  panelGlow.cacheKey = 'panel-glow';
  // one material for all three: each part carries its own colour, and glows by as much as it would reflect
  const crewMat = waterize(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.8, emissive: new THREE.Color(0.008, 0.013, 0.017) }), panelGlow);
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.7, 0.08, 28), seatMat);
  floor.position.set(sphereC.x, sphereC.y - 0.62, sphereC.z);
  cabin.add(floor);
  // Three people, seated low with their knees up, the way a sphere this size makes you sit: the pilot
  // flying it from a hand controller, one scientist leaning forward to watch the seabed, the other
  // keeping the dive log. Different people, dressed for the cold, each doing their own job.
  const people = [
    { x: 0, z: 0.22, turn: 0, tall: 1, broad: 1.02, lean: -0.07,
      gaze: [[0, -0.1], [0, -0.4], [0.5, -0.16], [-0.5, -0.14], [0.14, 0.1], [-0.2, -0.3]], every: 5.3,      // ahead; the controller; out to port, to starboard; up at the light bar; the console
      top: 0x1d3552, legs: 0x1d3552, skin: 0xb98c6f, hair: 0x17140f, style: 'crop', headset: true, holds: 'controller',
      arms: [[[-0.225, 0.185, -0.11], [-0.075, 0.2, -0.31]], [[0.225, 0.185, -0.11], [0.075, 0.2, -0.31]]] },
    { x: -0.46, z: -0.12, turn: 0.3, tall: 1.04, broad: 1.08, lean: -0.2,
      gaze: [[0.55, -0.3], [0.2, -0.36], [0.8, -0.2], [-0.25, -0.34], [-0.7, -0.08], [0.5, -0.05]], every: 6.7,      // the seabed out to port; ahead; further aft; the basket; across to the others; the water
      top: 0x8f3a27, legs: 0x2b2e34, skin: 0x8a5a3e, hair: 0x14110e, style: 'beanie', hat: 0x3d6f93,
      arms: [[[-0.165, 0.215, -0.25], [-0.04, 0.2, -0.47]], [[0.165, 0.215, -0.25], [0.04, 0.2, -0.47]]] },
    { x: 0.46, z: -0.12, turn: -0.25, tall: 0.94, broad: 0.9, lean: -0.04,
      gaze: [[-0.12, -0.42], [-0.55, -0.16], [0.1, -0.2], [0.6, -0.1], [-0.1, -0.5], [-0.3, 0.05]], every: 7.9,      // the dive log; out to starboard; ahead; across to the pilot; the log again; up
      top: 0x6b7784, legs: 0x33415c, skin: 0xd0a98f, hair: 0x6a3f22, style: 'tied', holds: 'board',
      arms: [[[-0.2, 0.17, -0.06], [-0.11, 0.21, -0.25]], [[0.2, 0.18, -0.08], [0.07, 0.25, -0.24]]] },
  ];
  const crew = [], heads = [];
  for (const st of people) {
    const seat = roundedBlock(0.4, 0.5, 0.14, 0.05, seatMat);
    seat.position.set(sphereC.x + st.x, sphereC.y - 0.2, sphereC.z + st.z + 0.2);
    cabin.add(seat);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(sphereC.x + st.x, sphereC.y - 0.37, sphereC.z + st.z + 0.06),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), st.turn), new THREE.Vector3(1, 1, 1));
    const parts = seatedPerson(st);
    for (const g of parts) crew.push(g.applyMatrix4(m));
    const head = new THREE.Mesh(merge(parts.head), crewMat);
    head.position.copy(parts.neck).applyMatrix4(m);
    cabin.add(head);
    heads.push({ mesh: head, turn: st.turn, gaze: st.gaze, every: st.every });
  }
  cabin.add(new THREE.Mesh(merge(crew), crewMat));
  const consoleMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.004, 0.011, 0.01) });
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.2, 0.06), seatMat);
  panel.position.set(sphereC.x, sphereC.y - 0.32, sphereC.z - 0.55); panel.rotation.x = -0.6;
  cabin.add(panel);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.14), consoleMat);
  screen.position.set(sphereC.x, sphereC.y - 0.3, sphereC.z - 0.515); screen.rotation.x = -0.6 + Math.PI; screen.rotation.z = Math.PI;
  cabin.add(screen);

  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  sphere.castShadow = false; sphere.receiveShadow = false;
  beyond.castShadow = false; beyond.receiveShadow = false;
  socket.castShadow = false;
  // the grating's bars are finer than the shadow map can hold, and clear tubes throw no shadow to speak of
  grating.castShadow = false; coreGlass.castShadow = false;

  bakeWear(root);

  const api = {
    root, ext, cabin, lamps, props, weights, strobe, screen,
    eye: new THREE.Vector3(0, 0.26, -0.72),        // pilot's eye point
    ball: sphereC.clone(), ballR: BALL_R,          // the pressure sphere: sea outside it, cabin air inside
    still: new THREE.Vector3(0.70, -0.595, -2.2),   // the still camera's lens, on its post beside the basket
    flash: new THREE.Vector3(...FLASH_POS),         // and its flash, up under the starboard flood
    vents,
    // the sample basket and what stands in it, as a box: its mesh floor lets light through but not a clear picture
    basket: new THREE.Box3(new THREE.Vector3(-0.42, -1.1, -2.27), new THREE.Vector3(0.72, -0.78, -1.63)),
    lampLevel: 0, _level: 0,
    casters: lamps.filter((l) => l.light.castShadow).map((l) => l.light),      // the lamps that throw shadows (render.js draws their maps in turn)
    warmFrames: 0,       // frames still to draw with the lamp lights in the scene, dark, so their shadow shaders exist

    // Switch the lamp lights in or out of the scene (used to build shaders for both states up front).
    showLamps(on) { lamps.forEach((l) => { l.light.visible = on; }); },

    // Push lamp state to the lights and the shared shader uniforms. level 0..2.
    updateLamps(level, dt, powered = true) {
      const want = powered ? LEVELS[level] : 0;
      api._level += (want - api._level) * Math.min(1, dt * 9);
      if (Math.abs(want - api._level) < 0.002) api._level = want;
      root.updateWorldMatrix(true, false);
      const q = new THREE.Quaternion();
      root.getWorldQuaternion(q);
      lamps.forEach((l, i) => {
        const I = l.def.kcd * api._level;
        l.light.intensity = I;
        l.light.visible = I > 0.001 || api.warmFrames > 0;
        W.uLampPos.value[i].copy(l.pos).applyMatrix4(root.matrixWorld);
        W.uLampDir.value[i].copy(l.dir).applyQuaternion(q).normalize();
        W.uLampCol.value[i].set(LAMP_COLOR.r, LAMP_COLOR.g, LAMP_COLOR.b).multiplyScalar(I);
        const a = l.def.angle * DEG;
        W.uLampCone.value[i].set(Math.cos(a), Math.cos(a * (1 - l.def.penumbra)));
        W.uLampBack.value[i] = LENS_R / Math.tan(a);
        const glow = Math.min(60, I * 2.2);
        l.glass.material.color.setRGB(LAMP_COLOR.r * glow, LAMP_COLOR.g * glow, LAMP_COLOR.b * glow);
        l.port.material.color.setRGB(LAMP_COLOR.r * glow * 0.0007, LAMP_COLOR.g * glow * 0.0007, LAMP_COLOR.b * glow * 0.0007);
      });
      if (api.warmFrames > 0) api.warmFrames--;
      screen.material.color.setRGB(0.012, 0.03, 0.035);
    },

    // Fire the still camera's flash for the picture about to be drawn: at `target` (a point in the world),
    // opened to `half` radians either side, with `power` in the lamps' own units (kilocandela). The game has
    // three lit lamps and a set of shaders built for three, so for that one picture the spot lamp's light
    // stands in for the flash, and the spot itself is missing from the photograph. flashOff() puts it back.
    // dark: the lamps are out, and their lights out of the scene: they are put back in it, unlit, for the flash to have one.
    flashOn(target, half, power, dark = false) {
      const i = FLASH_LAMP, L = lamps[i].light;
      root.updateWorldMatrix(true, false);
      if (!api._flash) {
        api._flash = {
          seen: lamps.map((l) => l.light.visible), pos: L.position.clone(), aim: L.target.position.clone(), intensity: L.intensity, angle: L.angle, penumbra: L.penumbra, color: L.color.clone(),
          uPos: W.uLampPos.value[i].clone(), uDir: W.uLampDir.value[i].clone(), uCol: W.uLampCol.value[i].clone(), uCone: W.uLampCone.value[i].clone(), uBack: W.uLampBack.value[i],
        };
      }
      // (and at something as near as the fall's own animals it comes from the side: what lights the face turned to the
      // window is the flash off the sub's white hull above it, an eighth as strong. The port flood's light stands in for that)
      if (dark) {
        const B = lamps[0].light; if (!api._flash.fill) api._flash.fill = [B.position.clone(), B.target.position.clone(), B.angle, B.intensity];
        api.showLamps(true); B.position.set(0.1, 0.6, -0.8); B.target.position.copy(target).applyMatrix4(new THREE.Matrix4().copy(root.matrixWorld).invert());
        B.angle = 0.8; B.intensity = power * 0.12; B.updateMatrixWorld(true); B.target.updateMatrixWorld(true);
      }
      L.position.copy(api.flash);
      L.target.position.copy(target).applyMatrix4(new THREE.Matrix4().copy(root.matrixWorld).invert());
      L.intensity = power; L.angle = half; L.penumbra = FLASH_SOFT; L.color.copy(FLASH_COLOR);
      L.updateMatrixWorld(true); L.target.updateMatrixWorld(true);
      W.uLampPos.value[i].copy(api.flash).applyMatrix4(root.matrixWorld);
      W.uLampDir.value[i].copy(target).sub(W.uLampPos.value[i]).normalize();
      W.uLampCol.value[i].set(FLASH_COLOR.r, FLASH_COLOR.g, FLASH_COLOR.b).multiplyScalar(power);
      W.uLampCone.value[i].set(Math.cos(half), Math.cos(half * (1 - FLASH_SOFT)));
      W.uLampBack.value[i] = 0.05 / Math.tan(half);
    },
    flashOff() {
      const f = api._flash, i = FLASH_LAMP, L = lamps[i].light;
      if (!f) return;
      api._flash = null;
      lamps.forEach((l, k) => { l.light.visible = f.seen[k]; });
      if (f.fill) { const B = lamps[0].light; B.position.copy(f.fill[0]); B.target.position.copy(f.fill[1]); B.angle = f.fill[2]; B.intensity = f.fill[3]; B.updateMatrixWorld(true); B.target.updateMatrixWorld(true); }
      L.position.copy(f.pos); L.target.position.copy(f.aim);
      L.intensity = f.intensity; L.angle = f.angle; L.penumbra = f.penumbra; L.color.copy(f.color);
      L.updateMatrixWorld(true); L.target.updateMatrixWorld(true);
      W.uLampPos.value[i].copy(f.uPos); W.uLampDir.value[i].copy(f.uDir); W.uLampCol.value[i].copy(f.uCol); W.uLampCone.value[i].copy(f.uCone);
      W.uLampBack.value[i] = f.uBack;
    },

    // The crew look about them: each head goes from one thing to the next in its own time (gazeAt).
    heads,
    crewLife(t) {
      heads.forEach((h, i) => {
        const [look, nod] = gazeAt(h.gaze, h.every, t, i);
        h.mesh.rotation.set(nod, h.turn + look, 0, 'YXZ');
      });
    },

    spinProps(thr, dt) {
      const v = { port: thr.fwd + thr.yaw * 0.6, stbd: thr.fwd - thr.yaw * 0.6, vert: thr.vert, side: thr.side };
      for (const p of props) {
        p.spin += v[p.key] * p.sign * dt * 38;
        p.g.rotation.y = p.spin;
      }
    },

    setWeights(descent, ascent) {
      weights.descent.forEach((m, i) => { m.visible = i < descent; });
      weights.ascent.forEach((m, i) => { m.visible = i < ascent; });
    },

    setInterior(firstPerson) { cabin.visible = !firstPerson; },
  };
  return api;
}
