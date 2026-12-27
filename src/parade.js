// What swims past while the sub is down. On the quick dive the wide look at the seabed, which every stop down there begins
// with, had nothing in it that moved: half of it was black water. Now a string of big rattails comes in out of the dark as
// the sub settles, sweeps across in front of the lens, near enough to fill it, and is gone; and while the player stays,
// another comes by. Each of them can be photographed, and the flash sends the rest off.
// The animals, their sizes and the depths are real. That they come in a string, this fast and this near, is the game's own
// (README, What is made up).
import * as THREE from '../vendor/three.module.js';
import { passerMaterial } from './rush.js';
import { W } from './water.js';
import * as P from './passers.js';

// Who comes by at each dive's bottom. len: the longest of them (m), least: the shortest, as a share of that. n: how many. gap: between one and the next (s).
// The whale fall is deeper than the range MBARI's guide prints for the giant grenadier (2,189 m; FishBase says 3,500): there it
// is the ordinary rattail, and more of them.
const GIANT = { id: 'grenadier', len: 2, least: 0.62, n: 9, gap: 0.37, r: 0.42, make: P.giantGrenadier, bend: 'x', amp: 0.07, rate: 7, waves: 1.15, rough: 0.8, metal: 0, call: 'big fish' };
const PLAIN = { ...GIANT, id: 'rattail', len: 0.98, least: 0.66, n: 17, gap: 0.23, r: 0.22, make: P.rattailFish, rate: 9, call: 'fish' };
export const PARADE = { wall: GIANT, clamfield: GIANT, container: GIANT, whalefall: PLAIN };
export const paradeAt = (site) => PARADE[site] || null;

// lead: how long before the sub is down the first comes in (s). v: how fast they go (m/s).
// again: from the last of one string to the first of the next (s). clear: how far over the mud and all that stands on it (m).
// lit: how much light one gives back two and a half metres off, for an eye of 1 (the eye here is 4 to 18 times that).
// near: how far ahead of the lens the nearest passes (m, for one of two metres). meet: when the first is in the middle of the
// window, after the sub is down (s). apart: how far one keeps from those beside it, as a share of its length. calm: how much
// further off they pass where less motion is asked for. far: beyond this none is to be seen well enough to be taken (m). dawn: over
// how much of its way one comes up out of the dark (m).
export const PASS = { lead: 2.2, v: 3.4, again: 2.2, clear: 0.4, near: 1.2, burst: 2.4, reach: 0.16, lit: 1.8, meet: 0.45, apart: 0.27, calm: 1.5, far: 8.5, dawn: 1.6 };
const N = 24;      // the places along the way at which the ground is asked for

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _t = new THREE.Color(), _hid = new THREE.Matrix4().makeScale(0, 0, 0);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, u) => a + (b - a) * u;

export class Parade {
  // solid(x, z): the top of whatever is there, mud or steel or bone (m).
  constructor(scene, d, { solid, rand = Math.random, calm = false, audio = null, shake = () => {} }) {
    Object.assign(this, { scene, d, solid, rand, calm, audio, shake });
    this.n = calm ? Math.ceil(d.n / 3) : d.n; this.v = PASS.v * (calm ? 0.45 : 1); this.lead = PASS.lead * (calm ? 1.9 : 1); this.sent = 0;
    this.mesh = new THREE.InstancedMesh(d.make(d.len), passerMaterial(d), this.n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    this.fish = Array.from({ length: this.n }, () => ({ on: false, at: new THREE.Vector3(), way: new THREE.Vector3(), off: new THREE.Vector3(), push: new THREE.Vector3(), s: 1 }));
    for (let i = 0; i < this.n; i++) { this.mesh.setMatrixAt(i, _hid); this.mesh.setColorAt(i, _t.setScalar(1)); }
    scene.add(this.mesh); this.fresh = 5; this.live = 0; this.wait = -1; this.lens = null; this.stand = []; this.side = rand() < 0.5 ? -1 : 1;
  }

  // The sub is about to be down. lens: where the camera outside will be. yaw: which way it will look. half: the tangent of half
  // the window's height, dip: how far down it looks (the tangent of that), aspect: how many times as wide as high. left: how long until
  // the sub is down (s).
  begin(lens, yaw, dip, half, aspect, left = this.lead) { this.lens = { p: lens.clone(), yaw, dip, half, aspect }; this.left = false; this.send(left + PASS.meet); }
  end() { this.lens = null; this.wait = -1; this.left = true; for (const f of this.fish) if (f.on) f.haste = Math.max(f.haste, 1); }
  clear() { this.end(); this.fish.forEach((f, i) => { f.on = false; this.mesh.setMatrixAt(i, _hid); }); this.live = 0; this.mesh.visible = false; this.mesh.instanceMatrix.needsUpdate = true; }

  // What there is to swim over at (x, z): the ground, and whatever stands on it near the lens. stand: [x, z, how wide, its top].
  ground(x, z) { let y = this.solid(x, z); for (const [sx, sz, r, top] of this.stand) if (Math.abs(x - sx) < r && Math.abs(z - sz) < r) y = Math.max(y, top); return y; }

  // One way across: from far off to one side, round in front of the lens, and out at the other; or, `back`, where there is
  // rock on that hand, in and round and out again on the side it came from. s: the side it comes from (1: the right). far: from how far ahead. Told as places in the world, and how much they had to be lifted to clear the ground.
  lane(s, far, high, back = false) {
    const { p, yaw, dip, half, aspect } = this.lens, sy = Math.sin(yaw), cy = Math.cos(yaw), near = PASS.near * (0.5 + 0.25 * this.d.len) * (this.calm ? PASS.calm : 1), w = half * aspect, L = this.d.len;
    const P0 = [s * (far * w + 0.6 * L), far], P2 = [(back ? s : -s) * (near * w + L * 1.5), near * 0.8], pts = []; let lift = 0, hid = 0, close = 9, mid = 0, off = 9;
    // (on the way that turns back, the turn is in the middle of the window: three fifths of the way along)
    const P1 = back ? [-(0.16 * P0[0] + 0.36 * P2[0]) / 0.48, (1.7 * near - 0.16 * far - 0.36 * P2[1]) / 0.48] : [s * 0.1 * near, near * (far > 4 ? 1.22 : 1)];
    for (let i = 0; i <= N; i++) {
      const u = i / N, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u, x = a * P0[0] + b * P1[0] + c * P2[0], z = a * P0[1] + b * P1[1] + c * P2[1];
      const X = p.x + z * sy + x * cy, Z = p.z - z * cy + x * sy, y = p.y + (high * half - dip) * z, g = this.ground(X, Z) + PASS.clear; if (g > y) lift = Math.max(lift, g - y);
      pts.push([X, Math.max(y, g), Z, z, x]);
    }
    // (over the highest of what is near by, and smoothly: a fish that size does not bob; and its tail, half its length behind,
    // is still over what its middle has passed)
    const back0 = 3 + Math.ceil((0.45 * L * N) / Math.max(1, pts.reduce((m, q, i) => m + (i ? Math.hypot(q[0] - pts[i - 1][0], q[2] - pts[i - 1][2]) : 0), 0)));
    const top = pts.map((_, i) => Math.max(...pts.slice(Math.max(0, i - back0), i + 4).map((q) => q[1]))), way = pts.map((q, i) => { let t = 0, n = 0; for (let k = -3; k <= 3; k++) if (top[i + k] !== undefined) { t += top[i + k]; n++; } return new THREE.Vector3(q[0], t / n, q[2]); });
    // and is it to be seen from the lens, or behind a rise?
    for (let i = 4; i <= N; i += 2) for (const u of [0.35, 0.65, 0.85]) { _a.copy(p).lerp(way[i], u); if (this.solid(_a.x, _a.z) > _a.y) { hid++; break; } }
    // how near does it come, in the window?
    way.forEach((q, i) => { const [, , , z, x] = pts[i]; if (z > 0.4 && Math.abs(x) < 0.8 * w * z && Math.abs(q.y - p.y + dip * z) < 0.8 * half * z) close = Math.min(close, Math.hypot(x, z)); if (z > 0.4 && Math.abs(x) / (w * z) < off) { off = Math.abs(x) / (w * z); mid = i; } });
    const run = [0]; for (let i = 1; i <= N; i++) run.push(run[i - 1] + way[i].distanceTo(way[i - 1]));
    return { way, run, long: run[N], mid: run[mid], lift, hid, close, cost: lift + hid * 0.4 + Math.max(0, close - (1.2 + 0.6 * L) * (this.calm ? PASS.calm : 1)) * 0.8 };
  }

  // `due`: how long until the first is to be in the middle of the window (s), if that matters.
  send(due = 0) {
    let best = null;
    const w = this.lens.half * this.lens.aspect, most = w > 0.7 || this.d.len < 1.5 ? 6 : 9;      // (from the edge of a wide window it is further to come; and a small one shows from less far)
    for (const far of [9, 6, 4, 2.4]) { if (far > most) continue; for (const back of [false, true]) for (const s of [this.side, -this.side]) for (const high of [0.1, 0.35, 0.6]) { const l = this.lane(s, far, high, back); l.cost += high + (most - far) * 0.12 + (back ? 0.5 : 0); if (!best || l.cost < best.cost) { best = l; best.s = s; best.back = back; } } }
    this.path = best; this.side = best.back ? best.s : -best.s; this.wait = -1;
    if (best.cost > 3.4) { this.lens = null; return; }      // (nowhere to swim: rock on every side)
    // (they are first drawn a little before the way begins, if there is water there)
    const [a, b] = best.way, l = Math.max(1e-6, best.run[1]); this.early = 0;
    for (const k of [0.8, 1.6, 2.4]) { const x = a.x + ((a.x - b.x) * k) / l, z = a.z + ((a.z - b.z) * k) / l; if (this.ground(x, z) + PASS.clear > a.y + ((a.y - b.y) * k) / l) break; this.early = k; }
    // (all at one speed: a faster one would swim through the one in front)
    const v = this.v * (0.95 + 0.1 * this.rand()), wide = 0.5 + 0.25 * this.d.len; let go = Math.min(-this.early, due ? best.mid - v * due : 0); this.sent++;
    this.fish.forEach((f, i) => {
      // the first is the biggest and the nearest; the rest are strung out behind it, above, and further off
      f.on = true; f.s = i ? mix(this.d.least, 0.95, this.rand()) : 1; f.go = go -= i ? this.d.gap * v * (0.8 + 0.4 * this.rand()) : 0; f.v = v; f.shown = false;
      f.up = f.out = 0; f.haste = 0; f.off.set(0, 0, 0); f.push.set(0, 0, 0); f.felt = i > 0 && !(i % 4 === 0); f.ph = this.rand() * 6.28;
      if (!i) return;
      // (clear of those it swims beside, and not so far out that it would be over higher ground than the way itself is. Round a
      // turn, further out is no longer beside: there they go in three layers, one above another.)
      if (best.back) { f.up = this.d.len * (0.32 * (i % 3) + 0.03 * this.rand()); f.out = 0.12 * this.d.len * this.rand(); return; }
      const need = PASS.apart * this.d.len, room = () => { let m = 9; for (let j = i - 1; j >= 0 && this.fish[j].go - f.go < 1.1 * this.d.len; j--) m = Math.min(m, Math.hypot(f.up - this.fish[j].up, f.out - this.fish[j].out)); return m; };
      let most = -1, up = 0, away = 0;
      for (let k = 0; k < 14 && most < need; k++) {
        f.up = 0.1 + 1.05 * wide * this.rand(); f.out = 1.5 * wide * this.rand(); if (room() <= most) continue;
        for (let n = 0; n < 6 && f.out > 0 && this.high(f) > 0.12; n++) f.out = n < 5 ? f.out * 0.55 : 0;
        const r = room(); if (r > most) { most = r; up = f.up; away = f.out; }
      }
      f.up = up; f.out = away;
    });
    this.live = this.n; this.mesh.visible = true;
  }

  // Is any part of this one in the window, as the camera looks now?
  inView(f, camera) { return [0.5, 0, -0.5].some((u) => { _b.copy(this.on(f, u, _a)).project(camera); return _b.z < 1 && Math.abs(_b.x) < 1.05 && Math.abs(_b.y) < 1.05; }); }

  // How far one would have to be lifted, at the most, along its own way (m).
  high(f) {
    const p = this.lens.p; let most = 0;
    for (const w of this.path.way) { _b.set(w.x - p.x, 0, w.z - p.z).normalize(); const x = w.x + _b.x * f.out, z = w.z + _b.z * f.out; most = Math.max(most, this.ground(x, z) + PASS.clear - w.y - f.up); }
    return most;
  }

  // Where along the way, `go` metres in; which way it runs there.
  along(go, out, dir) {
    const { way, run, long } = this.path; let i = 0; while (i < N - 1 && run[i + 1] < go) i++;
    const u = (go - run[i]) / Math.max(1e-6, run[i + 1] - run[i]); out.copy(way[i]).lerp(way[i + 1], u);
    if (dir) { const h = clamp(go, 0, long) / long * N, j = Math.min(N - 1, Math.floor(h)), w = h - j; dir.copy(way[j + 1]).sub(way[j]).normalize(); if (j < N - 1) dir.lerp(_c.copy(way[j + 2]).sub(way[j + 1]).normalize(), w).normalize(); }
    return out;
  }

  step(dt, camera) {
    if (this.fresh > 0) { this.fresh--; if (!this.live) { this.mesh.visible = this.fresh > 0; } }
    if (this.wait > 0 && this.lens && (this.wait -= dt) <= 0) this.send();
    if (!this.live) return;
    this.live = 0; const eye = this.eye = camera.position;
    this.fish.forEach((f, i) => {
      if (!f.on) return;
      f.haste *= Math.exp(-dt * 0.9); f.go += f.v * (1 + PASS.burst * f.haste) * dt; f.ph += dt;
      // (whoever has turned to look after it sees it go: it swims on until it is out of the window)
      if (f.go > this.path.long && (!f.shown || f.go > this.path.long + 8 || !this.inView(f, camera))) { f.on = false; this.mesh.setMatrixAt(i, _hid); return; }
      this.live++;
      if (f.go < -this.early) { f.shown = false; this.mesh.setMatrixAt(i, _hid); return; }
      f.shown = true; this.along(f.go, f.at, f.way);
      // further off than the leader, on the side away from the lens; a little up and down as it goes
      _b.set(f.at.x - eye.x, 0, f.at.z - eye.z).normalize(); f.push.multiplyScalar(Math.exp(-dt * 0.8)); f.off.addScaledVector(f.push, dt);
      f.at.addScaledVector(_b, f.out).add(f.off); f.at.y += f.up + 0.05 * Math.sin(f.ph * 1.3);
      f.at.y = Math.max(f.at.y, this.solid(f.at.x, f.at.z) + PASS.clear * (0.5 + 0.5 * f.s));
      const h = Math.atan2(f.way.x, -f.way.z), tilt = clamp(Math.asin(clamp(f.way.y, -1, 1)), -0.5, 0.5) + 0.05 * Math.cos(f.ph * 1.3);
      _q.setFromEuler(_e.set(tilt, -h, 0.16 * Math.sin(f.ph * 0.9) + 0.25 * f.haste * this.path.s, 'YXZ')); f.h = h; f.tilt = tilt;
      const dawn = clamp((f.go + this.early) / PASS.dawn, 0, 1);      // (they come up out of the dark: none is there all at once)
      this.mesh.setMatrixAt(i, _m.compose(f.at, _q, _s.setScalar(f.s * (0.3 + 0.7 * dawn))));
      // (within arm's reach of the lamps anything is white: it is stopped down for, as a camera would, by how wide the eye stands open)
      const d = f.at.distanceTo(eye); this.mesh.setColorAt(i, _t.setScalar(clamp(PASS.lit / W.uExpose.value * (d / 2.5) ** 1.7, 0.05, 1) * dawn));
      // the water a big one pushes: heard as it comes, felt as it goes by
      if (!f.felt && d < 3.2) { f.felt = true; if (!this.left) { this.shake(12); if (this.audio) this.audio.brush(0.35 * this.d.len * f.s, this.path.s, 0.3); } }
    });
    this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor.needsUpdate = true; this.mesh.visible = this.live > 0;
    if (!this.live && this.lens) this.wait = PASS.again;
  }

  // The nearest of them make the snow part, as whales do (rush.js wake).
  wake(rush) { for (const f of this.fish) if (f.on && f.shown && rush.wakes.length < 4) { const w = rush.spare[rush.wakes.length], L = this.d.len * f.s; rush.wakes.push(w); w.at.set(f.at.x, f.at.y, f.at.z, L * 0.09); w.way.set(f.way.x, f.way.y, f.way.z, L * 0.36); } }

  // A place on one of them: `u` of its length ahead of its middle.
  on(f, u, out) { const l = u * this.d.len * f.s, c = l * Math.cos(f.tilt); return out.set(f.at.x + Math.sin(f.h) * c, f.at.y + Math.sin(f.tilt) * l, f.at.z - Math.cos(f.h) * c); }

  // The one under a thumb at (nx, ny), if there is one: near ones first. The picture is of its head end.
  catchAt(nx, ny, camera) {
    let best = null, least = 1e9; const t = Math.tan((camera.fov * Math.PI) / 360);
    for (const f of this.fish) if (f.on && f.shown) for (const u of [0.4, 0.25, 0.1, -0.08, -0.25]) {
      const d = this.on(f, u, _a).distanceTo(camera.position); if (d > PASS.far) continue; _b.copy(_a).project(camera); if (_b.z > 1 || Math.abs(_b.x) > 1.1 || Math.abs(_b.y) > 1) continue;
      const off = Math.hypot((_b.x - nx) * camera.aspect, _b.y - ny) - (this.d.len * f.s * 0.09) / (d * t); if (off > PASS.reach) continue;
      const k = Math.max(0, off) * 3 + d * 0.05; if (k < least) { least = k; best = f; }
    }
    return best;
  }
  // The nearest that is still in the window, for a thumb whose own has gone out of it.
  nearest(camera) { let best = null, least = PASS.far; for (const f of this.fish) if (f.on && f.shown) { const d = f.at.distanceTo(camera.position); if (d < least && this.inView(f, camera)) { least = d; best = f; } } return best; }
  // What the camera is told of it: where it has got to by now, and the place on it that is best in the window, head first.
  hit(f, camera) {
    for (const u of [0.24, 0.08, -0.1, -0.25, -0.4]) { this.on(f, u, _a); _b.copy(_a).project(camera); if (u < -0.3 || (_b.z < 1 && Math.abs(_b.x) < 0.95 && Math.abs(_b.y) < 0.95)) return { id: this.d.id, d: _a.distanceTo(camera.position), r: this.d.r * f.s, x: _a.x, y: _a.y, z: _a.z, big: true }; }
    return null;
  }
  // For a picture of `f` (or, with null, of something that is not one of them) those in front of it stand aside. Returns what
  // puts them back.
  part(f) {
    const eye = this.eye, far = f ? f.at.distanceTo(eye) : 1e9, away = [], me = this.fish.indexOf(f), was = new THREE.Color(); this.fish.forEach((o, i) => { if (o !== f && o.on && o.shown && o.at.distanceTo(eye) < far + 0.3) { this.mesh.getMatrixAt(i, _m); away.push([i, _m.clone()]); this.mesh.setMatrixAt(i, _hid); } });
    if (f) { this.mesh.getColorAt(me, was); this.mesh.setColorAt(me, _t.setScalar(1.7)); }      // (the picture is metered by itself, against black water)
    this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor.needsUpdate = true;
    return () => { for (const [i, m] of away) this.mesh.setMatrixAt(i, m); if (f) this.mesh.setColorAt(me, was); this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor.needsUpdate = true; };
  }
  // The flash went off: every one of them is off, and away from it; those still out in the dark do not come.
  scare(eye) { for (const f of this.fish) if (f.on && !f.shown) f.on = false; else if (f.on) { f.haste = 1; f.push.copy(f.at).sub(eye).setY(0).normalize().multiplyScalar(0.9 + 0.9 * this.rand()); f.push.y = 0.2 + 0.5 * this.rand();
    // (with rock that way, it goes up)
    if ([0.5, 1, 1.6].some((k) => this.solid(f.at.x + f.push.x * k, f.at.z + f.push.z * k) > f.at.y + 0.1)) f.push.set(f.push.x * 0.1, 1.1, f.push.z * 0.1); } }
  // Is any of it plainly in the window, and near enough for the lamps?
  shows(camera) { for (const f of this.fish) if (f.on && f.shown && f.at.distanceTo(camera.position) < 4.5) { _b.copy(f.at).project(camera); if (_b.z < 1 && Math.abs(_b.x) < 0.85 && Math.abs(_b.y) < 0.85) return true; } return false; }

  // (for the film: how far off each is, and where in the window)
  tell(camera) { return this.path ? `ex ${W.uExpose.value.toFixed(3)} lift ${this.path.lift.toFixed(2)} hid ${this.path.hid} side ${this.path.s} | ` + this.fish.filter((f) => f.on && f.shown).map((f) => { _b.copy(f.at).project(camera); return `${f.at.distanceTo(camera.position).toFixed(1)}m@${_b.z < 1 ? _b.x.toFixed(1) + ',' + _b.y.toFixed(1) : 'behind'}`; }).join(' ') : ''; }
  best(camera) { const f = this.fish.filter((e) => e.on && e.shown).map((e) => { _b.copy(this.on(e, 0.1, _a)).project(camera); return [Math.abs(_b.x) + (_b.z > 1 ? 9 : 0), _b.x, _b.y]; }).sort((a, b) => a[0] - b[0])[0]; return f && f[0] < 0.9 ? [f[1], f[2]] : null; }

  dispose() { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.dispose(); }
}
