// What an animal of the seabed does when the camera's flash goes off in its face. On the quick dive each close look
// used to be at a thing that never moved. Bone worms do draw back into their tubes when they are disturbed, and brittle
// stars do row themselves along with their arms. That a flash sets any of them off is the game's own, and so is all of
// what the thornyhead and the crab do: a real thornyhead mostly stays where it is (see README, What is made up).
import * as THREE from '../vendor/three.module.js';
import { facet } from './terrain.js';

// way: how it goes. far: how far (m). T: in how long (s). side: it goes sideways on. up: how far it leaves the bottom (m).
// beats: strokes it takes. lag: how slowly the camera's head goes after it (1: as after anything; more, and
// it turns that much faster). dust: how much mud it throws up. to: how short it draws itself.
export const FRIGHT = {
  thorny: { way: 'dart', far: 1.6, T: 1.15, up: 0.16, beats: 6, dust: 0.3, lag: 3 },
  crab: { way: 'scuttle', far: 1.1, T: 1.7, side: true, up: 0.012, beats: 9, dust: 0.07, lag: 0.7 },
  brittle: { way: 'row', far: 0.34, T: 2.4, up: 0, beats: 5, dust: 0.025, lag: 0.7 },
  osedax: { way: 'hide', far: 0, T: 3.2, to: 0.24, up: 0, beats: 0, dust: 0 },
};
export const WAIT = 0.16;      // s: it is there, whole, in the light of the flash; and then it is not
const CALM = 1.2;              // for a player who asked for less motion nothing goes further than this many of its own radius
const NEAR = 0.45, WAVE = 2.4; // m: how far round a worm the others feel it too; s for each metre between them

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (u) => u * u * (3 - 2 * u);

// How far through it is `t` seconds in: along (0..1 of the way), up (0..1), yaw and tip (rad), tall and wide (shares of its size).
export function fright(id, t) {
  const f = FRIGHT[id], u = clamp(t / f.T, 0, 1), all = 2 * Math.PI * f.beats, w = all * u, o = { along: 0, up: 0, yaw: 0, tip: 0, tall: 1, wide: 1 };
  if (f.way === 'dart') { o.along = 1 - (1 - u) ** 2; o.up = Math.sin(Math.PI * u ** 0.6); o.yaw = 0.42 * Math.sin(w) * (1 - u); }
  else if (f.way === 'scuttle') { o.along = 1 - (1 - u) ** 1.6; o.up = Math.abs(Math.sin(w)) * (1 - u); o.yaw = 0.05 * Math.sin(w) * (1 - u); o.tip = 0.04 * Math.sin(w * 2) * (1 - u); }
  else if (f.way === 'row') { o.along = u - Math.sin(w) / all; o.yaw = 0.16 * Math.sin(w); }
  else if (f.way === 'hide') { const k = t <= 0 ? 0 : Math.min(1, t / 0.1) * (1 - ease(clamp((t - 1.7) / 1.5, 0, 1))); o.tall = 1 - (1 - f.to) * k; o.wide = 1 - 0.68 * k; }
  return o;
}

const _v = new THREE.Vector3(), _up = new THREE.Vector3(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _s = new THREE.Vector3(), _f = {};

export class Startle {
  // life, targets: whose the animals are. groundAt(x, z): { h, mud }. silt: the cloud (silt.js), or none.
  constructor({ life, targets, seabed, silt = null, groundAt = null, rand = Math.random, calm = false }) { Object.assign(this, { life, targets, seabed, silt, groundAt, rand, calm }); this.list = []; }

  // The mud as it is drawn at a spot (terrain.js facet): how high, and the way it faces.
  mudAt(x, z) { return facet(this.seabed, x, z, _f); }

  // One animal takes fright. own: its record (life.js, targets.js). eye: where the light came from. Returns what it does,
  // or null for one that does nothing.
  begin(own, id, eye) {
    const f = FRIGHT[id]; if (!f || !own || !own.m || own.scared) return null;
    if (f.way === 'hide') {
      const all = this.targets.kin ? this.targets.kin(own, NEAR) : [own];
      let first = null; for (const o of all) { if (o.scared) continue; const e = this.add(o, id, WAIT + Math.hypot(o.x - own.x, o.y - own.y, o.z - own.z) * WAVE); if (o === own) first = e; }
      return first;
    }
    const e = this.add(own, id, WAIT), p = e.p0, away = Math.atan2(p.x - eye.x, -(p.z - eye.z)), hand = this.rand() < 0.5 ? 1 : -1;
    const reach = this.calm ? Math.min(f.far, own.r * CALM) : f.far;
    // across the picture and away from the light, over ground that is much of a height, and into nothing
    let go = null; e.stones = this.life.stones ? this.life.stones(p.x, p.z, f.far + own.r) : [];
    for (const far of [1, 0.6, 0.35]) { for (const a of [0.75, -0.75, 1.05, -1.05, 0.4, -0.4, 1.4, -1.4, 1.9, -1.9, 2.6]) { const dir = away + a * hand; if (this.clear(e, dir, reach * far)) { go = [dir, reach * far]; break; } } if (go) break; }
    e.dir = go ? go[0] : away; e.far = go ? go[1] : 0;
    // up or down a slope it goes as far over the ground as it would on the flat
    const drop = e.far ? this.mudAt(p.x + Math.sin(e.dir) * e.far, p.z - Math.cos(e.dir) * e.far).h - this.mudAt(p.x, p.z).h : 0;
    e.far /= Math.hypot(1, e.far ? drop / e.far : 0);
    // the turn that brings its nose (or, for a crab, its near side) round to the way it goes, about its own upright
    if (f.way !== 'row' && e.far) {
      const dir = _s.set(Math.sin(e.dir) * e.far, e.far ? this.mudAt(p.x + Math.sin(e.dir) * e.far, p.z - Math.cos(e.dir) * e.far).h - this.mudAt(p.x, p.z).h : 0, -Math.cos(e.dir) * e.far);
      if (f.side) { _v.setFromMatrixColumn(e.m0, 0); if (_v.dot(dir) < 0) _v.negate(); } else _v.setFromMatrixColumn(e.m0, 2).negate();
      e.turn = Math.atan2(_up.crossVectors(_v, dir).dot(e.up), _v.dot(dir) - _v.dot(e.up) * dir.dot(e.up));
    }
    // and how much higher than its middle says it must lie at the end of it, to have no part of it in the mud
    if (f.way === 'dart') { const c = Math.sin(e.dir), k = -Math.cos(e.dir), X = p.x + c * e.far, Z = p.z + k * e.far, m = this.mudAt(X, Z), h = m.h, sx = -m.nx / m.ny, sz = -m.nz / m.ny, b = own.r * 0.8; for (const [u, v] of [[b, 0], [-b, 0], [0, b * 0.6], [0, -b * 0.6]]) { const ax = c * u - k * v, az = k * u + c * v; e.rise = Math.max(e.rise, Math.min(0.16, this.mudAt(X + ax, Z + az).h - h - sx * ax - sz * az)); } }
    return e;
  }
  add(own, id, wait) {
    const m0 = own.m.clone(), e = { own, id, f: FRIGHT[id], t: -wait, m0, p0: new THREE.Vector3().setFromMatrixPosition(m0), q0: new THREE.Quaternion(), s0: new THREE.Vector3(), off: new THREE.Vector3(), up: new THREE.Vector3().setFromMatrixColumn(m0, 1).normalize(), dir: 0, far: 0, turn: 0, puffs: 0, lie: null, stand: 0, lift: 0, rise: 0, x0: own.x, y0: own.y, z0: own.z, mid0: own.mid && own.mid.slice() };
    m0.decompose(_v, e.q0, e.s0); if (e.f.far) { const m = this.mudAt(e.p0.x, e.p0.z); e.lie = new THREE.Vector3(m.nx, m.ny, m.nz); e.now = e.lie.clone(); e.stand = e.p0.y - m.h; e.lift = e.p0.y - this.seabed.height(e.p0.x, e.p0.z); }
    own.scared = true; this.list.push(e); return e;
  }
  clear(e, dir, far) {
    const { p0, lie } = e, h0 = this.mudAt(p0.x, p0.z).h, steep = clamp(0.9 * Math.hypot(lie.x, lie.z) / lie.y, 0.45, 1.5);      // (on a cliff it goes as the cliff does)
    for (let k = 1; k <= 8; k++) {
      const d = far * k / 8, x = p0.x + Math.sin(dir) * d, z = p0.z - Math.cos(dir) * d;
      if (Math.abs(this.mudAt(x, z).h - h0) > 0.05 + d * steep || (this.targets.blocked && this.targets.blocked(x, z))) return false;
      for (const [a, b, k] of e.stones) if (Math.hypot(a - x, b - z) < k + e.own.r) return false;
    }
    return true;
  }

  step(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i], { f, own } = e; e.t += dt; if (e.t <= 0) continue;
      if (!e.off0) { e.off0 = true; this.throwMud(e, 6, 1); }
      const k = fright(e.id, e.t), done = e.t >= f.T;
      if (f.far) {
        const d = k.along * e.far, x = e.p0.x + Math.sin(e.dir) * d, z = e.p0.z - Math.cos(e.dir) * d, m = this.mudAt(x, z);
        // it stands off the mud as its kind does, and lies as the mud there lies
        e.off.set(x - e.p0.x, m.h + e.stand + (e.lift + e.rise - e.stand) * (e.far ? k.along : 0) - e.p0.y, z - e.p0.z).addScaledVector(e.up, k.up * f.up);
        e.now.lerp(_up.set(m.nx, m.ny, m.nz), 1 - Math.exp(-dt * 12)).normalize();
        _q.setFromAxisAngle(e.up, e.turn * ease(clamp(e.t / 0.16, 0, 1)) + k.yaw).multiply(e.q0).premultiply(_r.setFromUnitVectors(e.lie, e.now));
        if (k.tip) _q.multiply(_r.setFromAxisAngle(_up.set(1, 0, 0), k.tip));
      } else _q.copy(e.q0);
      own.m.compose(_v.copy(e.p0).add(e.off), _q, _s.set(e.s0.x * k.wide, e.s0.y * k.tall, e.s0.z * k.wide));
      own.x = e.x0 + e.off.x; own.y = e.y0 + e.off.y; own.z = e.z0 + e.off.z; if (e.mid0) own.mid = [e.mid0[0] + e.off.x, e.mid0[1] + e.off.y, e.mid0[2] + e.off.z];
      if (own.di !== undefined) this.life.put(own); else this.targets.put(own);
      // the mud it goes over, a little at a time
      if (f.dust && !done && e.t > (e.puffs + 1) * f.T / 7) { e.puffs++; this.throwMud(e, 1, 0.6 * (1 - e.t / f.T)); }
      if (done) { this.list.splice(i, 1); if (f.way === 'hide') own.scared = false; }
    }
  }
  throwMud(e, n, share) {
    const s = this.silt, f = e.f; if (!s || !f.dust || !(share > 0)) return;
    const x = e.own.x, z = e.own.z, g = this.groundAt ? this.groundAt(x, z) : { h: this.seabed.height(x, z), mud: 1 };
    for (let k = 0; k < n; k++) { const a = this.rand() * 6.28, v = 0.12 + 0.3 * this.rand(); s.sim.puff(x + Math.cos(a) * 0.05, g.h + 0.04, z + Math.sin(a) * 0.05, Math.cos(a) * v - Math.sin(e.dir) * 0.15, 0.05 + 0.12 * this.rand(), Math.sin(a) * v + Math.cos(e.dir) * 0.15, 0.06 + 0.06 * this.rand(), f.dust * g.mud * share, g.h); }
  }
}

// Which of the things within reach the sub noses up to, best first. Always one of what the dive is for (the worms on the
// bones, the shells on the steel); then what is not in the logbook yet, and what will do something when it is looked at;
// and otherwise as the dice fall, so that two dives to one place are not the same dive.
export function chooseLooks(list, special, seen, rand) {
  const score = new Map(list.map((f) => [f, (seen[f.id] ? 0 : 1.2) + (FRIGHT[f.id] ? 0.6 : 0) + rand()]));
  const by = list.slice().sort((a, b) => score.get(b) - score.get(a)), first = by.find((f) => special.includes(f.id));
  return first ? [first, ...by.filter((f) => f !== first)] : by;
}
