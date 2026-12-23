// The seabed mesh: square chunks built around the sub from the height function, a few
// milliseconds of work per frame so the picture never stalls.
import * as THREE from '../vendor/three.module.js';
import { waterize } from './water.js';
import * as SH from './shaders.js';

export const CHUNK = 32;
const LODS = [{ res: 96, skirt: 1.0 }, { res: 32, skirt: 2.5 }];
const RADIUS = 3;

// The seabed near the sub is drawn as flat facets a third of a metre across, hung from the worked-out height
// at their corners. Between the corners the two part company, by a centimetre or more where the mud is
// rumpled, and a thing a centimetre high cannot ignore that: set by the worked-out height, an empty clam
// shell lay with its hollow under the drawn mud and showed as a white ring. This is the facet itself: how
// high it stands at a point, and which way it faces. Same corners, same split along the diagonal, as build().
export const FACET = CHUNK / LODS[0].res;
export function facet(seabed, x, z, out = {}) {
  const i = Math.floor(x / FACET), j = Math.floor(z / FACET), fx = x / FACET - i, fz = z / FACET - j;
  const x0 = i * FACET, z0 = j * FACET, hb = seabed.height(x0 + FACET, z0), hc = seabed.height(x0, z0 + FACET);
  let sx, sz;
  if (fx + fz <= 1) { const ha = seabed.height(x0, z0); sx = hb - ha; sz = hc - ha; out.h = ha + fx * sx + fz * sz; }
  else { const hd = seabed.height(x0 + FACET, z0 + FACET); sx = hd - hc; sz = hd - hb; out.h = hd - (1 - fx) * sx - (1 - fz) * sz; }
  const l = 1 / Math.hypot(sx, FACET, sz);
  out.nx = -sx * l; out.ny = FACET * l; out.nz = -sz * l;
  return out;
}

const indexCache = new Map();
function gridIndex(res) {
  if (indexCache.has(res)) return indexCache.get(res);
  const n = res + 1, idx = [];
  for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  // skirts: four curtains hanging from the edges, drawn both ways round
  const base = n * n;
  const edge = (k, e) => (e === 0 ? k : e === 1 ? (n - 1) * n + k : e === 2 ? k * n : k * n + n - 1);
  for (let e = 0; e < 4; e++) for (let k = 0; k < res; k++) {
    const a = edge(k, e), b = edge(k + 1, e), c = base + e * n + k, d = c + 1;
    idx.push(a, b, c, b, d, c, a, c, b, b, c, d);
  }
  const arr = n * n + 4 * n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
  const attr = new THREE.BufferAttribute(arr, 1);
  indexCache.set(res, attr);
  return attr;
}

// Patches painted onto the seabed (see TERRAIN_FRAG_MAP). list: [{ x, z, r, rgb: [r, g, b], a }]
const STAIN = {
  uStain: { value: Array.from({ length: 48 }, () => new THREE.Vector4()) },
  uStainCol: { value: Array.from({ length: 48 }, () => new THREE.Vector4()) },
  uStainN: { value: 0 },
};
export function setStains(list) {
  const n = Math.min(48, list.length);
  for (let i = 0; i < n; i++) {
    const t = list[i];
    STAIN.uStain.value[i].set(t.x, t.z, t.r, 0);
    STAIN.uStainCol.value[i].set(t.rgb[0], t.rgb[1], t.rgb[2], t.a);
  }
  STAIN.uStainN.value = n;
}

export function terrainMaterial(tex) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  const hook = (shader) => {
    shader.uniforms.tSedA = { value: tex.sedA };
    shader.uniforms.tSedN = { value: tex.sedN };
    shader.uniforms.tSedW = { value: tex.sedW };
    shader.uniforms.tRockA = { value: tex.rockA };
    shader.uniforms.tRockN = { value: tex.rockN };
    shader.uniforms.uStain = STAIN.uStain; shader.uniforms.uStainCol = STAIN.uStainCol; shader.uniforms.uStainN = STAIN.uStainN;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + SH.TERRAIN_VERT_PARS)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + SH.TERRAIN_VERT_MAIN);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + SH.TERRAIN_FRAG_PARS)
      .replace('#include <map_fragment>', SH.TERRAIN_FRAG_MAP)
      .replace('#include <roughnessmap_fragment>', SH.TERRAIN_FRAG_ROUGH)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + SH.TERRAIN_FRAG_NORMAL);
  };
  hook.cacheKey = 'terrain-v5';
  return waterize(mat, hook);
}

export class Terrain {
  constructor(scene, seabed, material) {
    this.scene = scene; this.seabed = seabed; this.material = material;
    this.chunks = new Map();       // key -> { cx, cz, lod, mesh }
    this.queue = [];
    this.job = null;
    this.onAdd = null; this.onRemove = null;
    this.group = new THREE.Group();
    scene.add(this.group);
  }

  key(cx, cz) { return cx + ',' + cz; }

  *build(cx, cz, lod) {
    const { res, skirt } = LODS[lod];
    const n = res + 1, m = n + 2, cell = CHUNK / res;
    const H = new Float32Array(m * m), R = new Float32Array(m * m);
    const x0 = cx * CHUNK - cell, z0 = cz * CHUNK - cell;
    const sb = this.seabed;
    let minY = Infinity, maxY = -Infinity;
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < m; i++) {
        const s = sb.sample(x0 + i * cell, z0 + j * cell);
        H[j * m + i] = s.h; R[j * m + i] = s.rock;
        if (s.h < minY) minY = s.h; if (s.h > maxY) maxY = s.h;
      }
      if ((j & 7) === 7) yield;
    }
    const baseY = Math.floor(minY);
    const count = n * n + 4 * n;
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), mat = new Float32Array(count * 2);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = (j + 1) * m + (i + 1), h = H[k];
      const hx = H[k + 1] - H[k - 1], hz = H[k + m] - H[k - m];
      let nx = -hx, ny = 2 * cell, nz = -hz;
      const l = 1 / Math.hypot(nx, ny, nz);
      const v = j * n + i;
      pos[v * 3] = i * cell; pos[v * 3 + 1] = h - baseY; pos[v * 3 + 2] = j * cell;
      nor[v * 3] = nx * l; nor[v * 3 + 1] = ny * l; nor[v * 3 + 2] = nz * l;
      const lap = (H[k + 1] + H[k - 1] + H[k + m] + H[k - m] - 4 * h) / cell;
      mat[v * 2] = R[k];
      mat[v * 2 + 1] = Math.min(1, Math.max(0, 0.5 - lap * 0.9));
    }
    yield;
    const edge = (k, e) => (e === 0 ? k : e === 1 ? (n - 1) * n + k : e === 2 ? k * n : k * n + n - 1);
    for (let e = 0; e < 4; e++) for (let k = 0; k < n; k++) {
      const s = edge(k, e), v = n * n + e * n + k;
      pos[v * 3] = pos[s * 3]; pos[v * 3 + 1] = pos[s * 3 + 1] - skirt; pos[v * 3 + 2] = pos[s * 3 + 2];
      nor[v * 3] = nor[s * 3]; nor[v * 3 + 1] = nor[s * 3 + 1]; nor[v * 3 + 2] = nor[s * 3 + 2];
      mat[v * 2] = mat[s * 2]; mat[v * 2 + 1] = mat[s * 2 + 1];
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('aMat', new THREE.BufferAttribute(mat, 2));
    geo.setIndex(gridIndex(res));
    const half = CHUNK / 2, hy = (maxY - minY) / 2 + skirt;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(half, (maxY + minY) / 2 - baseY, half), Math.hypot(half, half, hy) + 0.5);
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.position.set(cx * CHUNK, baseY, cz * CHUNK);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    return mesh;
  }

  wanted(x, z) {
    const want = new Map();
    const ccx = Math.floor(x / CHUNK), ccz = Math.floor(z / CHUNK);
    for (let dz = -RADIUS - 1; dz <= RADIUS + 1; dz++) for (let dx = -RADIUS - 1; dx <= RADIUS + 1; dx++) {
      const cx = ccx + dx, cz = ccz + dz;
      const d = Math.max(Math.abs(x / CHUNK - (cx + 0.5)), Math.abs(z / CHUNK - (cz + 0.5)));
      if (d > RADIUS + 0.5) continue;
      const have = this.chunks.get(this.key(cx, cz));
      const lod = d < 1.5 || (have && have.lod === 0 && d < 1.95) ? 0 : 1;
      want.set(this.key(cx, cz), { cx, cz, lod, d });
    }
    return want;
  }

  update(x, z, budgetMs = 4) {
    const want = this.wanted(x, z);
    for (const [k, c] of this.chunks) {
      const d = Math.max(Math.abs(x / CHUNK - (c.cx + 0.5)), Math.abs(z / CHUNK - (c.cz + 0.5)));
      if (d > RADIUS + 1.3) this.drop(k);
    }
    this.queue.length = 0;
    for (const [k, w] of want) {
      const have = this.chunks.get(k);
      if (have && have.lod === w.lod) continue;
      if (this.job && this.job.key === k && this.job.lod === w.lod) continue;
      // a missing chunk matters more than a sharper one
      this.queue.push({ key: k, ...w, pri: (have ? 10 : 0) + w.d });
    }
    this.queue.sort((a, b) => a.pri - b.pri);
    const t0 = performance.now();
    do {
      if (!this.job) {
        const q = this.queue.shift();
        if (!q) break;
        this.job = { ...q, gen: this.build(q.cx, q.cz, q.lod) };
      }
      const r = this.job.gen.next();
      if (r.done) { this.place(this.job, r.value); this.job = null; }
    } while (performance.now() - t0 < budgetMs);
    return this.queue.length + (this.job ? 1 : 0);
  }

  // Build everything needed around a point right now (used once, behind the loading screen).
  prime(x, z) { let left = 1, guard = 0; while (left > 0 && guard++ < 400) left = this.update(x, z, 50); }

  place(job, mesh) {
    const old = this.chunks.get(job.key);
    if (old) { this.group.remove(old.mesh); old.mesh.geometry.dispose(); }
    this.group.add(mesh);
    const chunk = { cx: job.cx, cz: job.cz, lod: job.lod, mesh, key: job.key };
    this.chunks.set(job.key, chunk);
    if (!old && this.onAdd) this.onAdd(chunk);
  }

  drop(key) {
    const c = this.chunks.get(key);
    if (!c) return;
    this.group.remove(c.mesh); c.mesh.geometry.dispose();
    this.chunks.delete(key);
    if (this.onRemove) this.onRemove(c);
  }

  dispose() {
    for (const k of [...this.chunks.keys()]) this.drop(k);
    this.scene.remove(this.group);
    this.job = null; this.queue.length = 0;
  }
}
