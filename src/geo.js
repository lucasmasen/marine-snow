// Small geometry toolkit: everything in the game is built from code, so these helpers do the
// merging, colouring and bending that a modelling program would.
import * as THREE from '../vendor/three.module.js';

const _c = new THREE.Color();

// Paint a whole geometry one colour (linear RGB), optionally with a second colour blended by height.
export function paint(geo, color, top = null, y0 = 0, y1 = 1) {
  const n = geo.attributes.position.count, p = geo.attributes.position;
  const arr = new Float32Array(n * 3);
  const a = new THREE.Color(color), b = top !== null ? new THREE.Color(top) : null;
  for (let i = 0; i < n; i++) {
    if (b) { const t = Math.min(1, Math.max(0, (p.getY(i) - y0) / (y1 - y0))); _c.copy(a).lerp(b, t); } else _c.copy(a);
    arr[i * 3] = _c.r; arr[i * 3 + 1] = _c.g; arr[i * 3 + 2] = _c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

// Give every vertex the same value of a custom attribute.
export function tag(geo, name, values) {
  const n = geo.attributes.position.count, k = values.length;
  const arr = new Float32Array(n * k);
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) arr[i * k + j] = values[j];
  geo.setAttribute(name, new THREE.BufferAttribute(arr, k));
  return geo;
}

export function place(geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')),
    typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s));
  geo.applyMatrix4(m);
  return geo;
}

// Join geometries into one. Every piece must carry the same attributes; indices are dropped.
export function merge(list) {
  const parts = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const names = Object.keys(parts[0].attributes).filter((n) => parts.every((g) => g.attributes[n]));
  const out = new THREE.BufferGeometry();
  for (const name of names) {
    const size = parts[0].attributes[name].itemSize;
    let total = 0;
    for (const g of parts) total += g.attributes[name].count * size;
    const arr = new Float32Array(total);
    let o = 0;
    for (const g of parts) { arr.set(g.attributes[name].array, o); o += g.attributes[name].count * size; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  for (const g of list) g.dispose();
  return out;
}

// A tube that follows points, with a radius that can change along the way.
// carry: keep each ring lined up with the one before it. Without it a tube that bends through the
// vertical twists shut where its rings flip over; a limb that curls over and hangs needs it.
export function tubeAlong(points, radius, sides = 6, closed = true, carry = false) {
  const n = points.length;
  const pos = [], idx = [];
  const up = new THREE.Vector3(0, 1, 0), t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const p = points[i];
    t.copy(points[Math.min(n - 1, i + 1)]).sub(points[Math.max(0, i - 1)]).normalize();
    if (carry && i > 0 && a.addScaledVector(t, -a.dot(t)).lengthSq() > 1e-8) a.normalize();
    else a.crossVectors(t, Math.abs(t.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : up).normalize();
    b.crossVectors(t, a).normalize();
    const r = typeof radius === 'function' ? radius(i / (n - 1)) : radius;
    for (let k = 0; k < sides; k++) {
      const ang = (k / sides) * Math.PI * 2;
      pos.push(p.x + (a.x * Math.cos(ang) + b.x * Math.sin(ang)) * r, p.y + (a.y * Math.cos(ang) + b.y * Math.sin(ang)) * r, p.z + (a.z * Math.cos(ang) + b.z * Math.sin(ang)) * r);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) {
    const k2 = (k + 1) % sides, p0 = i * sides + k, p1 = i * sides + k2, p2 = p0 + sides, p3 = p1 + sides;
    idx.push(p0, p1, p2, p1, p3, p2);
  }
  if (closed) {
    const c0 = pos.length / 3; pos.push(points[0].x, points[0].y, points[0].z);
    const c1 = c0 + 1; pos.push(points[n - 1].x, points[n - 1].y, points[n - 1].z);
    for (let k = 0; k < sides; k++) { const k2 = (k + 1) % sides; idx.push(c0, k2, k, c1, (n - 1) * sides + k, (n - 1) * sides + k2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Surface of revolution from [radius, height] pairs.
export function lathe(profile, segments = 16) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-4), y)), segments);
  g.deleteAttribute('uv');
  return g;
}

// A flat strip along points (a ribbon), lying across `side`.
export function ribbon(points, width, side = new THREE.Vector3(1, 0, 0)) {
  const pos = [], idx = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const w = (typeof width === 'function' ? width(i / (n - 1)) : width) / 2, p = points[i];
    pos.push(p.x - side.x * w, p.y - side.y * w, p.z - side.z * w, p.x + side.x * w, p.y + side.y * w, p.z + side.z * w);
  }
  for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Push vertices in and out along their normals with noise: turns a ball into a boulder.
export function roughen(geo, amount, freq, noise3) {
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const l = v.length() || 1;
    const k = 1 + amount * noise3(v.x * freq / l, v.y * freq / l, v.z * freq / l);
    p.setXYZ(i, v.x * k, v.y * k, v.z * k);
  }
  geo.computeVertexNormals();
  return geo;
}

// Average the normals of vertices that share a position, so a ball built of separate faces shades as
// one smooth surface instead of showing every facet.
export function smooth(geo) {
  geo.computeVertexNormals();
  const p = geo.attributes.position, n = geo.attributes.normal, acc = new Map(), keys = [];
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
    keys.push(k);
    const a = acc.get(k) || [0, 0, 0];
    a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i);
    acc.set(k, a);
  }
  for (let i = 0; i < p.count; i++) {
    const a = acc.get(keys[i]), l = Math.hypot(a[0], a[1], a[2]) || 1;
    n.setXYZ(i, a[0] / l, a[1] / l, a[2] / l);
  }
  return geo;
}

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export function strip(g) { g.deleteAttribute('uv'); return g; }
