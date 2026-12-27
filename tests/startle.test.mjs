import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { FRIGHT, WAIT, fright, Startle, chooseLooks } from '../src/startle.js';
import { SPECIES } from '../src/species.js';

const near = (a, b, e, m = '') => assert.ok(Math.abs(a - b) <= e, `${m} ${a} is not ${b}`);
const floor = (x, z) => -400 + 0.1 * x;      // mud that leans a little
function sea({ stones = () => [], blocked = () => false, height = floor } = {}) {
  const put = [], puffs = [];
  const seabed = { height };
  const make = (di, x, z, lift = 0) => ({ di, x, y: height(x, z) + lift + 0.05, z, r: 0.25, m: new THREE.Matrix4().makeTranslation(x, height(x, z) + lift, z) });
  const worms = [0, 0.1, 0.3, 2].map((x, ix) => ({ ix, x, y: 0, z: 0, m: new THREE.Matrix4().makeTranslation(x, 0, 0) }));
  const targets = { blocked, put: (s) => put.push(s), kin: (s, r) => [s, ...worms.filter((w) => w !== s && Math.abs(w.x - s.x) < r)] };
  const s = new Startle({ life: { put: (s) => put.push(s), stones }, targets, seabed, silt: { sim: { puff: (...a) => puffs.push(a) } }, groundAt: (x, z) => ({ h: height(x, z), mud: 1 }), rand: () => 0.4 });
  return { s, make, put, puffs, worms };
}
const run = (s, t, each = () => {}) => { for (let k = 0; k < Math.round(t * 60); k++) { s.step(1 / 60); each(); } };
const eye = new THREE.Vector3(0, -399, 4);

test('a fright begins where the animal is and ends still: nothing jumps at the start, and it is all there again at the end', () => {
  for (const id in FRIGHT) {
    assert.ok(SPECIES[id], id + ' is in the logbook');
    const a = fright(id, 1e-6), z = fright(id, FRIGHT[id].T);
    near(a.along, 0, 1e-3, id); near(a.up, 0, 0.01, id); near(a.yaw, 0, 1e-3, id); near(a.tall, 1, 1e-3, id); near(a.wide, 1, 1e-3, id);
    near(z.yaw, 0, 1e-6, id); near(z.up, 0, 1e-6, id); near(z.tall, 1, 1e-6, id); near(z.wide, 1, 1e-6, id);
    if (FRIGHT[id].far) near(z.along, 1, 1e-6, id);
    for (let t = 0, was = 0; t <= FRIGHT[id].T; t += 1 / 60) { const now = fright(id, t).along; assert.ok(now >= was - 1e-9 && now - was < 0.06, `${id} goes on, and never leaps: ${now - was}`); was = now; }
  }
});

test('an animal goes off over the mud: whole in the flash, then away from the light, standing on the bottom as it stood', () => {
  for (const [id, lift] of [['thorny', 0.045], ['crab', 0], ['brittle', 0]]) {
    const { s, make, puffs } = sea(), a = make(1, 0.4, 0.2, lift), x0 = a.x, z0 = a.z, y0 = a.y, b = s.begin(a, id, eye);
    assert.equal(b.f, FRIGHT[id]);
    run(s, WAIT - 0.02); assert.equal(a.x, x0, 'whole, in the light'); assert.equal(puffs.length, 0);
    run(s, FRIGHT[id].T + 0.1);
    const gone = Math.hypot(a.x - x0, a.z - z0), p = new THREE.Vector3().setFromMatrixPosition(a.m);
    const slope = Math.hypot(1, (floor(a.x, a.z) - floor(x0, z0)) / gone); near(gone * slope, FRIGHT[id].far, 0.01, id + ' over the ground:'); near(b.off.x, a.x - x0, 1e-12); near(b.off.y, a.y - y0, 1e-12);
    near(p.y, floor(p.x, p.z) + lift, 1e-6, id + ' stands as it stood');
    assert.ok(Math.hypot(a.x - eye.x, a.z - eye.z) > Math.hypot(x0 - eye.x, z0 - eye.z), id + ' is further from the light');
    assert.ok(puffs.length >= 6); assert.equal(s.list.length, 0);
    assert.equal(s.begin(a, id, eye), null, 'once is enough');
    // and it leans as the mud leans (it was set down upright)
    if (id !== 'brittle') { const nose = new THREE.Vector3().setFromMatrixColumn(a.m, id === 'crab' ? 0 : 2); nose.y = 0; const way = nose.normalize().dot(new THREE.Vector3(a.x - x0, 0, a.z - z0).normalize()); near(id === 'crab' ? Math.abs(way) : -way, 1, 0.02, id + ' goes the way its kind goes, a fish nose first:'); }
  }
});

test('down a cliff the fish goes nose first too, and lies clear of rumpled mud when it stops', () => {
  const steep = sea({ height: (x, z) => -400 - 1.2 * x }), a = steep.make(1, 0.4, 0, 0.045); a.m.multiply(new THREE.Matrix4().makeRotationZ(-Math.atan(1.2)));      // (set down as the cliff lies, as life.js sets it)
  const was = new THREE.Vector3().setFromMatrixPosition(a.m), nose = new THREE.Vector3(), go = new THREE.Vector3();
  assert.ok(steep.s.begin(a, 'thorny', new THREE.Vector3(-3, -398, 0)).far > 0.5);
  let n = 0, sum = 0; run(steep.s, 1.4, () => { const e = steep.s.list[0], now = new THREE.Vector3().setFromMatrixPosition(a.m); if (e && e.t > 0.35 && e.t < 0.9) { go.subVectors(now, was).normalize(); nose.setFromMatrixColumn(a.m, 2).normalize().negate(); sum += nose.dot(go); assert.ok(nose.dot(go) > 0.4); n++; } was.copy(now); });
  assert.ok(n > 10 && sum / n > 0.8, `nose first, but for the beat of its tail: ${sum / n}`); assert.ok(Math.abs(was.y - (-400 - 1.2 * was.x)) < 0.1);
  const lumpy = (x, z) => -400 + 0.05 * Math.sin(x * 9) * Math.cos(z * 9), l = sea({ height: lumpy }), b = l.make(1, 0.2, 0, 0.045); l.s.begin(b, 'thorny', eye); const e = l.s.list[0]; run(l.s, 1.5);
  assert.ok(e.rise >= 0 && e.rise <= 0.16); near(b.m.elements[13], l.s.mudAt(b.x, b.z).h + e.lift + e.rise, 1e-9);
});

test('asked for less motion, an animal goes no further than a little over its own size', () => {
  const { s, make } = sea(), a = make(1, 0.4, 0.2), x = a.x, z = a.z; s.calm = true; s.begin(a, 'thorny', eye); run(s, 2);
  const gone = Math.hypot(a.x - x, a.z - z); assert.ok(gone > 0.1 && gone <= a.r * 1.2 + 1e-9, String(gone));
});

test('it goes round what is in the way, and stays where it is if there is nowhere to go', () => {
  const wall = sea({ blocked: (x) => x > 0.6 }), a = wall.make(1, 0.4, 0); wall.s.begin(a, 'crab', eye); run(wall.s, 2, () => assert.ok(a.x <= 0.6));
  assert.ok(Math.hypot(a.x - 0.4, a.z) > 0.3);
  for (const shut of [{ stones: () => [[0, 0, 3]] }, { height: (x, z) => -400 + 5 * Math.hypot(x, z) }]) { const g = sea(shut), b = g.make(1, 0, 0); g.s.begin(b, 'thorny', eye); run(g.s, 2); near(Math.hypot(b.x, b.z), 0, 1e-9); }
});

test('a worm is gone into its tube, those beside it after it one by one, and then they come out again as they were', () => {
  const { s, worms } = sea(), tall = (w) => new THREE.Vector3().setFromMatrixColumn(w.m, 1).length();
  assert.ok(s.begin(worms[0], 'osedax', eye));
  run(s, WAIT + 0.15); assert.ok(tall(worms[0]) < 0.3); assert.ok(tall(worms[2]) > 0.99);
  run(s, 0.8); assert.ok(tall(worms[1]) < 0.3 && tall(worms[2]) < 0.3); assert.equal(tall(worms[3]), 1, 'one that is not near feels nothing');
  run(s, 5); for (const w of worms) near(tall(w), 1, 1e-9); assert.equal(s.list.length, 0);
  assert.equal(s.begin(worms[0], 'sponge', eye), null, 'a sponge does nothing');
});

test('the close looks: one the dive is for, then what is new and what will move; and no two dives the same', () => {
  const ids = ['sponge', 'featherstar', 'crab', 'thorny', 'brittle', 'seapen', 'boulder'], list = ids.map((id, d) => ({ id, d })), dice = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const picks = new Set(), special = ['sponge', 'featherstar'];
  for (let k = 1; k <= 60; k++) { const by = chooseLooks(list, special, {}, dice(k * 7919)).map((f) => f.id); assert.ok(special.includes(by[0])); assert.equal(new Set(by).size, ids.length); picks.add(by.slice(0, 3).join()); }
  assert.ok(picks.size > 6, 'they differ: ' + picks.size);
  // one kind already in the book gives way, among those that keep still, to one that is not
  const still = [{ id: 'seapen' }, { id: 'pompom' }]; for (let k = 1; k < 40; k++) assert.equal(chooseLooks(still, [], { seapen: {} }, dice(k * 104729))[0].id, 'pompom');
  assert.deepEqual(chooseLooks([], special, {}, Math.random), []);
});
