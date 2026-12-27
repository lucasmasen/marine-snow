// What goes past in a fall of the quick dive: shoals, hunters, giants.
//
// The sub falls at up to a hundred metres a second there, and nothing met at that speed would be seen for more than a
// frame. The snow already passes at a speed the eye can follow, however fast the fall (DROP.snow), and so do these:
// they are carried in the water the snow is drawn in, a few metres outside the window, and swim in it by themselves.
// Each is only sent past while the depth on the glass is inside the depths its source gives.
import * as THREE from '../vendor/three.module.js';
import { waterize, W } from './water.js';
import { ease } from './ease.js';
import * as P from './passers.js';

export const RUSH = {
  seen: 7,                // m/s: the fastest the water is seen to rise past the window
  giantGap: 1,            // falls between two giants, at the least
  giantOdds: 0.85,        // the chance of one in a fall that could have one
  calmShare: 0.3,         // the share of a shoal shown to a player who has asked for less motion
  top: 5,                 // m: a kind whose band begins this near the surface is met from the surface down
  calmReach: 0.29,        // and for a player who has asked for less motion, who is shown fewer of them
  reach: 0.17,            // how near a tap has to come, in half-heights of the window
  rock: 0.11,             // rad: how far the wake of a whale's tail rolls the sub, at the first swing
  part: 5,                // m: how far out the way is cleared before the sub stops at an animal
  burst: 3.2,             // m: how far round a tap the fish take fright
};

// id -> how it passes. band: the depths it is sent past in (m). len: its length (m). n: how many. near, far: how far out
// (m). v: how fast it swims (m/s). form: a 'river' of fish, a loose 'pack', one 'giant', or an
// 'escort': a few that keep pace with the sub and cross close by the window (gap: s between two of them).
export const PASSERS = {
  anchovy: { form: 'river', band: [2, 200], len: 0.13, n: 640, near: 1.2, far: 6.5, v: 1.6, long: 10, wide: 2.2, make: P.anchovy, bend: 'x', amp: 0.1, rate: 24, waves: 0.9, rough: 0.6, metal: 0, r: 1.5 },
  sealion: { form: 'escort', band: [2, 74], len: 2.1, n: 2, near: 3.26, far: 6, v: 7, gap: 0.55, cross: true, make: P.seaLion, bend: 'y', amp: 0.05, rate: 9, waves: 0.7, rough: 0.35, metal: 0, r: 0.8, call: 'sea lion' },
  whitesided: { form: 'escort', band: [2, 100], len: 2.3, n: 4, near: 3.26, far: 6, v: 7, gap: 0.24, make: P.whiteSided, bend: 'y', amp: 0.075, rate: 13, waves: 0.7, rough: 0.35, metal: 0, r: 1.2, call: 'dolphins' },
  blueshark: { form: 'escort', band: [2, 350], len: 2.5, n: 1, near: 3.26, far: 6, v: 7, make: P.blueShark, bend: 'x', amp: 0.06, rate: 5, waves: 0.75, rough: 0.6, metal: 0.18, r: 1.3, call: 'shark' },
  risso: { form: 'escort', band: [200, 500], len: 3.3, n: 3, near: 3.26, far: 6, v: 7, gap: 0.26, make: P.risso, bend: 'y', amp: 0.075, rate: 8.5, waves: 0.7, rough: 0.6, metal: 0, r: 1.45, call: 'dolphins' },
  viperfish: { form: 'escort', band: [200, 1500], len: 0.3, n: 1, near: 1.5, far: 2.8, v: 3, level: true, make: P.viperfish, bend: 'x', amp: 0.05, rate: 7, waves: 0.9, rough: 0.7, metal: 0, r: 0.15, call: 'viperfish' },
  hake: { form: 'river', band: [50, 500], len: 0.5, n: 110, near: 2.4, far: 8.5, v: 1.1, long: 11, wide: 4, make: P.hake, bend: 'x', amp: 0.09, rate: 9, waves: 0.9, rough: 1, metal: 0, r: 0.6 },
  armhook: { form: 'pack', band: [100, 2000], len: 0.55, n: 12, near: 1.5, far: 5, v: 1.5, long: 10, wide: 2.2, make: P.armhookSquid, bend: 'y', amp: 0.04, rate: 8, waves: 0.8, rough: 0.35, metal: 0, r: 0.45, back: true },
  lampfish: { form: 'river', band: [700, 1000], len: 0.095, n: 420, near: 1.4, far: 4, v: 0.9, long: 9, wide: 1.7, make: P.lanternfish, bend: 'x', amp: 0.1, rate: 18, waves: 0.9, rough: 0.8, metal: 0.9, r: 0.5 },
  gossamer: { form: 'pack', band: [500, 3700], len: 0.45, n: 8, near: 1.2, far: 3.2, v: 0.4, long: 11, wide: 1.5, make: P.gossamerWorm, bend: 'y', amp: 0.1, rate: 5, waves: 1.4, rough: 0.8, metal: 0.9, r: 0.2 },
  blue: { form: 'giant', band: [2, 200], len: 24, n: 1, near: 9.5, far: 10.5, v: 4.6, make: P.blueWhale, call: 'whale', bend: 'y', amp: 0.06, rate: 1.4, waves: 0.55, rough: 0.55, metal: 0, r: 4.5 },
  baird: { form: 'giant', band: [760, 1220], len: 11, n: 5, near: 7.5, far: 8, v: 3, make: P.bairdsWhale, call: 'whales', bend: 'y', amp: 0.06, rate: 2.1, waves: 0.55, rough: 0.55, metal: 0, r: 2 },
  phantom: { form: 'giant', hang: true, once: true, band: [1000, 3300], len: 9, n: 1, near: 4.1, far: 4.4, v: 0.25, make: P.phantomJelly, call: 'jelly', bend: 'y', amp: 0.045, rate: 1, waves: 1.4, rough: 1, metal: 0.9, r: 1.2 },
  sperm: { form: 'giant', band: [300, 800], len: 14, n: 1, near: 8, far: 9.5, v: 3.6, make: P.spermWhale, call: 'whale', bend: 'y', amp: 0.07, rate: 1.7, waves: 0.55, rough: 0.6, metal: 0, r: 3 },
};

// What passes in each fall of a dive. falls: [{ from, to, T }], depths in metres. Returns one list per fall of
// { id, u }: who, and how far through the fall's time it comes up over the sill.
// The fall that belongs to the whale: the second of a dive, where all of it is in the whale's water. Alone in it, lamps
// out, it climbs nose up past the window: a tall screen has the whole animal in it at once, where one swimming level
// is a grey slab. (The angle is the game's staging.)
export const whaleFall = (k, from, to) => k === 1 && from >= 8 && to <= PASSERS.blue.band[1];

// How long it is in the window from when it is sent (s).
export const stay = (d) => (d.form === 'escort' ? 2 + (d.n - 1) * (d.gap || 0) : d.form === 'giant' && !d.hang ? 2.1 : 1.2);

export function planRush({ falls, rand = Math.random, calm = false, seen = {}, table = PASSERS }) {
  const climbs = falls.some((f, k) => whaleFall(k, f.from, f.to));
  const used = {}, ids = Object.keys(table);
  let since = 9;
  const pick = (list) => {
    // the one seen least so far on this dive; between equals, a throw
    const least = Math.min(...list.map((id) => used[id] || 0)), from = list.filter((id) => (used[id] || 0) === least);
    const id = from[Math.min(from.length - 1, Math.floor(rand() * from.length))];
    used[id] = (used[id] || 0) + 1;
    return id;
  };
  let before = [];
  return falls.map(({ from, to, T, until = to, lit = 9 }, k) => {
    const out = plan(from, to, T, until, k, lit); before = out.map((e) => e.id); return out;
  });
  function plan(from, to, T, until, k, lit) {
    if (whaleFall(k, from, to)) { used.blue = 1; since = 0; return [{ id: 'blue', u: 0.02, climb: true }]; }
    const depth = (u) => from + (to - from) * ease(u);
    let out = [];
    // it is in its own water from when it comes over the sill till it is well past the middle of the window
    const lives = (id, u) => { const [lo, hi] = table[id].band, a = depth(u), b = depth(Math.min(1, u + stay(table[id]) / T)); return (a >= lo || lo <= RUSH.top) && b <= hi; };
    // a long fall goes through an animal's whole water in a second: one that is not at home at the moment asked for is
    // given the nearest moment when it is
    const when = (id, u) => [0, 0.06, -0.06, 0.12, 0.18, 0.24, 0.3, 0.36].map((d) => u + d).find((w) => w > 0.01 && w <= 0.6 && lives(id, w));
    const crowd = (u) => { let l = ids.filter((id) => !['giant', 'escort'].includes(table[id].form) && when(id, u) !== undefined && !out.some((e) => e.id === id)); if (l.some((id) => !before.includes(id))) l = l.filter((id) => !before.includes(id)); if (l.length) { const id = pick(l); out.push({ id, u: when(id, u) }); } };
    crowd(0.12);
    if (T > 2.9 && !calm) crowd(0.5);
    since++;
    // the ones that keep pace with the sub. In the first fall always, and later in a fall with no giant in it: one that is
    // not in the logbook yet before one that is; and none that the lamps would go out on
    const guest = (u) => {
      const l = ids.filter((id) => table[id].form === 'escort' && !used[id] && (lit - when(id, u)) * T > 1.5), fresh = l.filter((id) => !seen[id]);
      if (l.length) { const id = pick(fresh.length ? fresh : l); out.push({ id, u: when(id, u) }); }
    };
    if (k === 0 && climbs) { guest(0.2); return out.sort((a, b) => a.u - b.u); }
    // (the first of the dive is on its way up as the sub goes under; and so is one that would else be cut short by the landing)
    const fits = (at) => ids.filter((id) => table[id].form === 'giant' && !((table[id].once || (climbs && id === 'blue')) && used[id]) && when(id, at) !== undefined && depth(Math.min(1, when(id, at) + 1.7 / T)) <= until);
    let at = k === 0 ? 0.05 : 0.2, l = fits(at);
    if (!l.length) l = fits(at = 0.03);
    if (l.length && (k === 0 || (since > RUSH.giantGap && rand() < RUSH.giantOdds))) { const id = pick(l); out.push({ id, u: when(id, at) }); since = 0; }
    else guest(0.03);
    return out.sort((a, b) => a.u - b.u);
  }
}

export function passerMaterial(d) {
  const hook = (sh) => {
    sh.uniforms.uTime = W.uTime;
    // (numbers in uniforms, not in the text: every body that bends the same way is one program)
    sh.uniforms.uBody = { value: new THREE.Vector4(d.len, d.amp * d.len, d.rate, d.waves * Math.PI * 2) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform vec4 uBody;').replace('#include <begin_vertex>', `#include <begin_vertex>
      float passPh = instanceMatrix[0].x * 41.0 + instanceMatrix[2].z * 29.0 + float(gl_InstanceID) * 2.399;
      float passS = clamp(position.z / uBody.x + 0.5, 0.0, 1.0);
      transformed.${d.bend} += sin(uTime * uBody.z + passPh - passS * uBody.w) * passS * passS * uBody.y;`);
  };
  return waterize(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: d.rough, metalness: d.metal, side: THREE.DoubleSide }), Object.assign(hook, { cacheKey: `passer-${d.bend}` }));
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _hid = new THREE.Matrix4().makeScale(0, 0, 0);

export class Rush {
  constructor(scene, { calm = false, rand = Math.random, audio = null } = {}) {
    Object.assign(this, { scene, calm, rand, audio });
    this.kinds = {};             // id (and id+ for a second lot of the same, while the first is still going by) -> { id, d, mesh, items, live }
    this.due = []; this.t = 0; this.fresh = 0; this.yaw = 0;
    this.wash = null; this.rock = 0;      // the wake of a whale's tail, and how far over it has the sub (rad)
    this.sight = null; this.full = 0;      // what is in the window, and how settled it is there (0..1)
    this.o = new THREE.Vector3(); this.eye = 0;      // the middle of the water they pass in: the pilot's eyes, as the fall began
  }

  // Built before the dive starts, and drawn for its first frames where nothing can see them: a shape made or a program
  // finished in mid-fall is a frame that stalls.
  ready(ids) {
    for (const id of ids) { this.kind(id); this.kind(id, true); }
    this.fresh = 4;
  }

  kind(id, again = false) {
    const slot = again ? id + '+' : id;
    if (this.kinds[slot]) return this.kinds[slot];
    const d = PASSERS[id], first = this.kinds[id], n = this.calm && d.n > 20 ? Math.round(d.n * RUSH.calmShare) : d.n;
    const mesh = new THREE.InstancedMesh(first ? first.mesh.geometry : d.make(d.len), first ? first.mesh.material : passerMaterial(d), n);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false; mesh.visible = false;
    for (let i = 0; i < n; i++) mesh.setMatrixAt(i, _hid);
    this.scene.add(mesh);
    const items = Array.from({ length: n }, () => ({ x: 0, y: 0, z: 0, h: 0, tilt: 0, roll: 0, s: 1, v: 0, bx: 0, by: 0, bz: 0, on: false }));
    return (this.kinds[slot] = { id, d, mesh, items, live: 0 });
  }

  // A fall begins: what will pass in it.
  begin(list, T, yaw, eye, subY) { this.T = T; this.due = list.map((e) => ({ id: e.id, at: e.u * T, climb: e.climb })); this.t = 0; this.settle(yaw, eye, subY); }

  // Anything still in sight from the fall before is told again from where the eyes are now, and stays where it is.
  settle(yaw, eye, subY) {
    for (const k of Object.values(this.kinds)) for (const f of k.items) if (f.on) {
      this.at(f, _p); const dx = _p.x - eye.x, dz = _p.z - eye.z, s = Math.sin(yaw), c = Math.cos(yaw);
      f.x = dx * c + dz * s; f.z = -dx * s + dz * c; f.y = _p.y - eye.y; f.h += this.yaw - yaw;
    }
    this.yaw = yaw; this.o.copy(eye); this.eye = eye.y - subY;
  }

  // Sent up from just under the sill. slope: half the window's height at one metre out.
  send(id, slope, climb = false) {
    // (with two lots of a kind still in the water a third is not sent: it would be one of those, whisked out of sight)
    const k = [this.kind(id), this.kind(id, true)].find((q) => !q.live || !q.items.some((f) => f.on && this.shows(f, q.d)));
    if (!k) return;
    const d = k.d, r = this.rand, side = r() < 0.5 ? -1 : 1, bow = r() * 6.28;
    const lean = d.form === 'giant' ? 0.12 : 0.35, h0 = side * (Math.PI / 2 + (r() - 0.5) * lean);
    k.items.forEach((f, i) => {
      const u = k.items.length > 1 ? r() : 0, out = d.near + (d.far - d.near) * Math.pow(r(), d.form === 'river' ? 0.7 : 1);
      f.z = -out;
      f.s = d.form === 'giant' || d.n === 1 ? 1 : d.form === 'escort' ? 0.88 + r() * 0.14 : 0.8 + r() * 0.45;
      f.v = d.v * (0.85 + r() * 0.3);
      const sill = -out * slope;
      if (d.hang) { f.x = side * 0.7; f.y = sill - d.len * 0.5 - 0.3; }      // upright, its arms trailing down after it
      else if (d.form === 'giant') { f.z -= (i % 3) * d.len * 0.22; f.x = -side * d.len * (0.62 + i * 0.36); f.y = -f.z * -slope - d.len * 0.09 - (i % 2) * d.len * 0.13; }      // a pod comes one behind another
      else {
        // a river of fish: it winds as it comes, wider the further out it runs, and streams across as it rises
        const w = d.wide * (0.45 + out / d.far);
        f.x = (r() + r() - 1) * w + Math.sin(u * 4.4 + bow) * w * 0.5 - side * f.v * (0.7 + u * d.long / RUSH.seen);
        f.y = sill - 0.3 - u * d.long + (d.form === 'pack' ? (r() - 0.5) * 2 : 0);
      }
      f.h = h0 + (r() - 0.5) * (d.form === 'giant' ? 0 : 0.3); f.tilt = d.hang ? Math.PI / 2 : d.form === 'giant' ? 0.1 : (r() - 0.35) * 0.4; f.roll = d.form === 'giant' ? side * -0.14 : 0;
      f.bx = f.by = f.bz = 0; f.on = true; f.path = null;
      if (climb) { const up = 1.17; f.tilt = up; f.v = 2.2; f.z = -11; f.x = -side * 2.2; f.y = -11 * slope - Math.sin(up) * d.len * 0.5; f.roll = -side * 0.5; }
      if (d.form === 'escort') { f.path = { t: -i * (d.gap || 0), side: d.cross && i % 2 ? -side : side, low: d.cross ? i * 0.2 : [0, 0.22, -0.12, 0.12][i % 4], out: i * (d.cross ? 1.5 : 0.9) }; f.y = -99; }      // (each further out than the last: they pass, and not through one another)
    });
    k.climb = climb; k.live = k.items.length; k.mesh.visible = true;
    if (this.audio && d.form === 'giant') this.audio.giant(id);
  }

  // fall: how fast the sub is falling (m/s; it is seen to fall at RUSH.seen and no faster). slope as in send().
  update(dt, subY, fall, slope, aspect = 1) {
    this.wide = aspect; this.slope = slope; this.depth = -subY;
    const landing = this.t > this.T * 0.84;      // the sub is slowing for what it has come to see
    const cam = this.o; cam.y = subY + this.eye;
    if (this.fresh > 0) { this.fresh--; for (const k of Object.values(this.kinds)) if (!k.live) { k.mesh.visible = this.fresh > 0; if (this.fresh > 0) { _m.makeTranslation(cam.x, cam.y + 3000, cam.z); k.mesh.setMatrixAt(0, _m); k.mesh.instanceMatrix.needsUpdate = true; } } }
    this.t += dt; this.sight = null;      // what is in the window, for the prompt: a giant by its name before a shoal
    while (this.due.length && this.t >= this.due[0].at) { const e = this.due.shift(); this.send(e.id, slope, e.climb); }
    const up = Math.max(-RUSH.seen, Math.min(RUSH.seen, fall)) * dt, sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), slow = Math.exp(-dt * 1.7);
    for (const k of Object.values(this.kinds)) {
      if (!k.live) continue;
      const d = k.d, over = this.depth > d.band[1], past = d.hang || k.climb ? d.len * 0.55 : d.form === 'giant' ? d.len * 0.16 : 1;
      k.live = 0;
      for (let i = 0; i < k.items.length; i++) {
        const f = k.items[i];
        if (!f.on) continue;
        if (f.path) { if (!this.pace(f, dt, up / dt, slope, d)) { f.on = false; k.mesh.setMatrixAt(i, _hid); continue; } }
        else {
        if (d.form !== 'giant') {
          // out of its own water by now: what has not come up into the window yet does not, and what is in it hurries off
          if (over && f.y < f.z * slope - 0.2) { f.on = false; k.mesh.setMatrixAt(i, _hid); continue; }
          // and what is between the window and the next meeting parts before it
          if (over || (landing && f.z > -RUSH.part)) {
            const go = Math.min(1, dt * 4.5), sx = Math.sign(f.x) || 1;
            f.bx += (sx * 7 - f.bx) * go; f.by += (3 - f.by) * go;
            if (d.v > 0.5) f.h += Math.atan2(Math.sin(sx * 1.45 - f.h), Math.cos(sx * 1.45 - f.h)) * go;
          }
        }
        // (a squid swims fins first: it is drawn facing the other way from the way it goes)
        const go = f.v * (1 + Math.hypot(f.bx, f.bz) * 0.1);
        const lv = go * Math.cos(f.tilt);
        f.x += (Math.sin(f.h) * lv + f.bx) * dt; f.z += (-Math.cos(f.h) * lv + f.bz) * dt; f.y += up + (Math.sin(f.tilt) * go + f.by) * dt;
        f.bx *= slow; f.by *= slow; f.bz *= slow;
        }
        const across = Math.max(8, -f.z * 2.4) + d.len;
        if (!f.path && (f.y > -f.z * slope + past || f.x * Math.sin(f.h) > across || f.z > -0.6 || f.z < -40)) { f.on = false; k.mesh.setMatrixAt(i, _hid); continue; }
        k.live++;
        if (k.climb && !this.wash && f.y > Math.sin(f.tilt) * d.len * 0.5) { this.wash = { t: 0, side: Math.sign(f.x) || 1 }; if (this.audio) this.audio.swash(); }      // its tail goes by the window
        if (!(this.sight && this.sight !== 'them') && this.shows(f, d)) this.sight = d.call || 'them';
        _p.set(cam.x + f.x * cy - f.z * sy, cam.y + f.y, cam.z + f.x * sy + f.z * cy);
        _q.setFromEuler(_e.set(d.back ? -f.tilt : f.tilt, -(this.yaw + f.h) + (d.back ? Math.PI : 0), f.roll, 'YXZ'));
        k.mesh.setMatrixAt(i, _m.compose(_p, _q, _s.setScalar(f.s)));
      }
      k.mesh.instanceMatrix.needsUpdate = true;
      k.mesh.visible = k.live > 0;
    }
    // rolled over by the water the tail threw, and back, and still again in a few seconds
    if (this.wash) { const w = this.wash; w.t += dt; this.rock = this.calm ? 0 : RUSH.rock * w.side * Math.sin(w.t * 2.6) * Math.exp(-w.t * 0.75); if (w.t > 7) { this.wash = null; this.rock = 0; } }
    this.full += ((this.sight ? 1 : 0) - this.full) * Math.min(1, dt * 5);
  }

  // Is any of it inside the window? A long body is asked about all along it.
  shows(f, d) {
    for (const a of d.form === 'giant' || d.form === 'escort' ? [-0.42, -0.2, 0, 0.2, 0.42] : [0]) {
      const l = a * d.len, lv = l * Math.cos(f.tilt), z = -(f.z - Math.cos(f.h) * lv), e = z * this.slope;
      if (z > 0.3 && Math.abs(f.y + Math.sin(f.tilt) * l) < e && Math.abs(f.x + Math.sin(f.h) * lv) < e * this.wide) return true;
    }
    return false;
  }

  // What to tell a thumb to tap: the one worth naming, and while one is on its way up nothing less is named first.
  get call() {
    if (this.sight !== 'them') return this.sight;
    return this.due.some((e) => PASSERS[e.id].call) || Object.values(this.kinds).some((k) => k.live && k.d.call && k.items.some((f) => f.on && (f.path ? f.path.t < 0.4 : f.y < 0))) ? null : 'them';
  }

  // One that keeps pace with the sub: swimming down as fast as the sub is seen to fall, it crosses the window slowly
  // while the water streams up, in from one side, close by the glass, and off the other.
  pace(f, dt, up, slope, d) {
    const T = 2.3, p = f.path, k = d.near / 3.26; p.t += dt * (this.t > this.T ? 1.7 : 1);      // (it leaves when the sub has stopped for something else)
    if (p.t > T) return false;
    const u = Math.max(0, p.t) / T, s = p.side, at = (u, o) => {
      const z = -(6 - 9.6 * u + 8.4 * u * u + p.out), hw = -z * slope * this.wide;
      return o.set(s * (1.75 - 3.5 * u) * (hw * 0.75 + 0.6), -z * slope * (0.55 - 1.5 * u + 0.85 * u * u - p.low), z).multiplyScalar(k);
    };
    at(Math.min(1, u + 0.02), _v); at(u, _p);
    f.x = _p.x; f.y = _p.y; f.z = _p.z;
    const vx = (_v.x - _p.x) / (0.02 * T), vy = (_v.y - _p.y) / (0.02 * T) - up, vz = (_v.z - _p.z) / (0.02 * T), v = Math.hypot(vx, vy, vz) + 1e-6;
    f.h = Math.atan2(vx, -vz); f.tilt = Math.asin(vy / v); f.roll = s * (0.9 - 2.2 * u);
    // (small, and upright it would be one more white streak among the falling snow: it lies across them)
    if (d.level) { f.tilt = -0.3; f.roll = 0; f.h = (Math.sin(f.h) < 0 ? -1 : 1) * 1.35; }
    return true;
  }

  // Where in the world a thing in the passing water is.
  at(f, out, along = 0) {
    const cam = this.o;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), lv = along * Math.cos(f.tilt), x = f.x + Math.sin(f.h) * lv, z = f.z - Math.cos(f.h) * lv;
    return out.set(cam.x + x * cy - z * sy, cam.y + f.y + Math.sin(f.tilt) * along, cam.z + x * sy + z * cy);
  }

  // A tap at (nx, ny), in the window's own -1..1: what passes there, as the camera wants it told, or null. want: ids
  // not caught yet on this dive, which are taken before one that has been.
  catchAt(nx, ny, camera, want = () => true) {
    let best = null, score = 1e9;
    for (const k of Object.values(this.kinds)) {
      if (!k.live || this.depth > k.d.band[1] + 25) continue;      // (not one that is well out of its own water by the gauge)
      const d = k.d, t = Math.tan((camera.fov * Math.PI) / 360);
      for (const f of k.items) {
        if (!f.on) continue;
        // a long body is asked about all along it, not only at its middle
        for (const a of d.form === 'giant' ? [-0.4, -0.25, -0.1, 0.05, 0.2, 0.35] : d.form === 'escort' ? [-0.36, -0.18, 0, 0.18, 0.36] : [0]) {
          this.at(f, _p, a * d.len);
          const dist = _p.distanceTo(camera.position);
          _v.copy(_p).project(camera);
          if (_v.z > 1 || Math.abs(_v.x) > 1 || Math.abs(_v.y) > 1) continue;
          const wide = (d.form === 'giant' ? d.len * 0.08 : d.form === 'escort' ? d.len * 0.15 : d.len * 0.5) / (dist * t);
          const off = Math.hypot((_v.x - nx) * camera.aspect, _v.y - ny) - wide;
          if (off > (this.calm ? RUSH.calmReach : RUSH.reach)) continue;
          const s = Math.max(0, off) + dist * 0.004 + (want(k.id) ? 0 : 1) + (d.form === 'giant' ? -0.1 : d.form === 'escort' ? -0.05 : 0);
          if (s < score) { score = s; best = { id: k.id, d: dist, r: d.r, x: _p.x, y: _p.y, z: _p.z, f, along: a * d.len }; }
        }
      }
    }
    // a giant is known by its head, or failing that by its tail: wherever it was tapped, that is what the picture is of
    if (best && PASSERS[best.id].form === 'giant') for (const a of [0.42, -0.36]) {
      const l = a * PASSERS[best.id].len; this.at(best.f, _p, l); const dist = _p.distanceTo(camera.position); _v.copy(_p).project(camera);
      if (_v.z < 1 && Math.abs(_v.x) < 0.95 && _v.y < 0.95 && _v.y > -0.4) { best = { ...best, d: dist, x: _p.x, y: _p.y, z: _p.z, along: l }; break; }
    }
    // (one that keeps pace with the sub swims steeply down: aimed at its middle, the picture would lose its head)
    if (best && PASSERS[best.id].form === 'escort') { const l = 0.2 * PASSERS[best.id].len; this.at(best.f, _p, l); best = { ...best, d: _p.distanceTo(camera.position), x: _p.x, y: _p.y, z: _p.z, along: l }; }
    // one fish of a shoal is as good as the next to a thumb: the picture is of the one near it that shows best, close by
    // and against the light
    if (best && PASSERS[best.id].form === 'river') {
      let top = 1e9; const at = best.f, near = best;
      for (const k of Object.values(this.kinds)) if (k.live && k.id === near.id) for (const f of k.items) {
        if (!f.on) continue;
        this.at(f, _p); const dist = _p.distanceTo(camera.position); _v.copy(_p).project(camera);
        if (_v.z > 1 || Math.abs(_v.x) > 0.85 || Math.abs(_v.y) > 0.85 || dist < 1 || Math.hypot((_v.x - nx) * camera.aspect, _v.y - ny) > RUSH.reach * 4) continue;
        const s = dist - _v.y * 1.2 + (f === at ? -0.3 : 0);
        if (s < top) { top = s; best = { ...near, d: dist, x: _p.x, y: _p.y, z: _p.z, f }; }
      }
    }
    return best;
  }

  // The flash goes off among them: a shoal breaks away from it on every side. (An anchovy's own answer to a fright. A
  // whale takes no notice, nor a sea lion, which came to look.)
  scare(hit) {
    for (const k of Object.values(this.kinds)) {
      if (!k.live || k.d.form === 'giant' || k.d.form === 'escort') continue;
      for (const f of k.items) {
        // (the one that was photographed is nowhere from itself: it goes the way it was going, and away)
        const own = f === hit.f, dx = own ? Math.sin(f.h) * 0.3 : f.x - hit.f.x, dy = own ? 0 : f.y - hit.f.y, dz = own ? -0.2 : f.z - hit.f.z, d = Math.hypot(dx, dy, dz) + 0.05;
        if (!f.on || d > RUSH.burst) continue;
        const v = (1 - d / RUSH.burst) * 7;
        f.bx += (dx / d) * v; f.by += (dy / d) * v; f.bz += Math.min(0, dz / d) * v;
        f.h = Math.atan2(f.bx, -f.bz); f.tilt = Math.asin(Math.max(-0.9, Math.min(0.9, f.by / (Math.hypot(f.bx, f.by, f.bz) + 1e-6))));
      }
    }
  }

  dispose() { for (const k of Object.values(this.kinds)) { this.scene.remove(k.mesh); k.mesh.geometry.dispose(); k.mesh.material.dispose(); k.mesh.dispose(); } this.kinds = {}; this.due = []; }
}
