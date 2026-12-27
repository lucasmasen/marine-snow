// What the flash brings at a stop of the quick dive (src/loom.js): node --test tests/loom.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { PASSERS, Rush, planRush, visitorAt } from '../src/rush.js';
import { LOOM, looms, planLooms, turnAt } from '../src/loom.js';
import { Drop, DROP, FRAME, planDrop, fallsOf } from '../src/drop.js';
import { SPECIES } from '../src/species.js';
import { SITES } from '../src/sites.js';
import { createSub, SUB } from '../src/subphysics.js';

const dice = (seed) => { let s = seed * 48271 % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const SLOPE = Math.tan((75 * Math.PI) / 360), IDS = Object.keys(PASSERS).filter((id) => looms(id, (PASSERS[id].band[0] + PASSERS[id].band[1]) / 2));
const V = () => new THREE.Vector3();

function plan(site, seed, more = {}) {
  const rand = dice(seed), stops = planDrop({ floor: site.targetDepth, rand }); stops.push({ kind: 'floor', id: 'floor', depth: Math.round(site.targetDepth - SUB.skid - DROP.hover) });
  const falls = fallsOf(stops, rand() < 0.6), passing = planRush({ falls, rand });
  return { stops, falls, passing, out: planLooms({ stops, falls, passing, visitor: visitorAt(site.id), rand, ...more }) };
}

test('at some of the stops in open water, on every dive: in its own water, never what has just been seen or is coming next, each once', () => {
  const met = new Set(); let dives = 0, whales = 0;
  for (const site of SITES) { let n = 0; for (let k = 0; k < 150; k++) {
    const { stops, falls, passing, out } = plan(site, k * 31 + 7), list = Object.entries(out); dives++; n += list.length;
    assert.ok(list.length >= 1, `${site.id} ${k}`); assert.ok(list.length < stops.length - 1, 'not at every one');
    assert.equal(new Set(Object.values(out)).size, list.length, 'each kind once');
    for (const [i, id] of list) {
      const st = stops[i], d = PASSERS[id]; met.add(id);
      assert.ok(st.kind === 'swim' || st.kind === 'school'); assert.ok(st.depth > d.band[0] && st.depth < d.band[1], `${id} at ${st.depth} m`);
      assert.ok(![...passing[+i], ...(passing[+i + 1] || [])].some((e) => e.id === id), 'not next to itself');
      assert.ok(id !== 'sperm' || !falls.some((f) => f.hunt), 'the one that is heard in the dark is kept for the dark');
      assert.ok(!d.last && !d.lure && !d.hang && !d.level);
    }
    if (Object.values(out).some((id) => PASSERS[id].len > LOOM.big)) whales++;
  } assert.ok(n / 150 >= 1.8, `${site.id}: ${(n / 150).toFixed(1)} to a dive`); }
  assert.deepEqual([...met].sort(), ['baird', 'blueshark', 'cuvier', 'risso', 'seal', 'sealion', 'sperm', 'whitesided']);
  assert.deepEqual(Object.keys(SPECIES).filter((id) => SPECIES[id].stops).sort(), [...met].sort(), 'and the logbook says so of each');
  assert.ok(whales / dives > 0.4, (whales / dives).toFixed(2));
  for (let k = 0; k < 40; k++) assert.ok(Object.keys(plan(SITES[k % 4], k + 1, { calm: true }).out).length <= 1, 'one for a player who has asked for less motion');
});

test('its way is a turn about the window: nearest in the middle, its nose the way it goes', () => {
  for (const side of [1, -1]) { const a = turnAt(-0.4, side, 6, 13, {}), b = turnAt(-0.399, side, 6, 13, {}), m = turnAt(0, side, 6, 13, {}), v = Math.hypot(b.x - a.x, b.z - a.z);
    assert.ok(Math.abs(m.z + 6) < 1e-9 && Math.abs(m.x) < 1e-9 && a.z < -6);
    assert.ok(Math.abs((b.x - a.x) / v - Math.sin(a.h)) < 0.01 && Math.abs((b.z - a.z) / v + Math.cos(a.h)) < 0.01); assert.equal(Math.sign(b.x - a.x), side); }
});

// head: how far the pilot's head is turned from the way the sub faces, and pan: how fast it is still turning (rad, rad/s)
const water = (id, { aspect = 0.46, calm = false, seed = 5, depth, head = 0, pan = 0 } = {}) => {
  const at = depth ?? (PASSERS[id].band[0] + Math.min(PASSERS[id].band[1], PASSERS[id].band[0] + 600)) / 2, rush = new Rush(new THREE.Scene(), { rand: dice(seed), calm }), eye = new THREE.Vector3(3, -at, 8), cam = new THREE.PerspectiveCamera(75, aspect, 0.05, 300);
  cam.position.copy(eye); const look = () => { cam.rotation.set(0, -(0.7 + head), 0); cam.updateMatrixWorld(true); }; look();
  rush.begin([], 3, 0.7, eye, -at); rush.t = 4; const step = (fall = 0) => { head = Math.max(-0.4, Math.min(0.4, head + pan / 60)); look(); rush.update(1 / 60, rush.y0, fall, SLOPE, aspect); }; rush.y0 = -at; step();
  const come = (from, blocked) => rush.come(id, from, SLOPE, cam, blocked), all = () => Object.values(rush.kinds).flatMap((k) => k.items.filter((q) => q.on));
  // where on the glass a body is, from its nose to the end of its flukes: [across, up, how far off]
  const lies = (f) => Array.from({ length: 21 }, (_, i) => { const p = rush.at(f, V(), (i / 20 - 0.5) * PASSERS[id].len * f.s), d = p.distanceTo(cam.position); p.project(cam); return [p.z < 1 ? p.x : 9, p.y, d]; });
  return { rush, step, come, all, cam, lies, deep: at > 200, seen: (f) => lies(f).filter((q) => Math.abs(q[0]) < 1 && Math.abs(q[1]) < 1 && q[2] < (at > 200 ? 10 : 30)).length };
};

test('it comes from outside the window or out of the dark, goes by behind the animal, no faster than it can swim, and is gone', () => {
  for (const id of IDS) for (const aspect of [0.46, 1.78]) for (const [calm, head, pan] of [[false, 0, 0], [true, 0, 0], [false, 0.27, -0.13], [false, -0.27, 0.13], [false, 0.08, 0]]) for (const seed of [5, 6]) {
    const g = water(id, { aspect, calm, head, pan, seed }), d = PASSERS[id], from = 2.8, what = `${id} ${aspect} ${calm} ${head} ${seed}`; assert.ok(g.come(from), what);
    // nothing of it is on the glass as it sets out, unless too far off in the dark to be made out
    for (const f of g.all()) assert.equal(g.lies(f).filter((q) => Math.abs(q[0]) < 1 && (!g.deep || q[2] < 9.5)).length, 0, `${what}: in sight as it sets out`);
    assert.equal(g.all().length, Math.min(d.n, 3), 'a pod comes as a pod');
    let t = 0, first = null, near = 99, fast = 0, slow = 0; const was = new Map();
    while (g.all().length && t < 40) {
      const before = new Map(g.all().map((f) => [f, g.seen(f)])); g.step(); t += 1 / 60; const now = g.all();
      for (const [f, n] of before) if (!f.on) assert.ok(n <= 1, `${what}: it blinks out with ${n} parts of 21 on the glass`);
      for (let i = 0; i < now.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(now[i].x - now[j].x, now[i].y - now[j].y, now[i].z - now[j].z) > d.len * 0.2, `${what}: one in another`);
      for (const f of now) { const n = g.seen(f), p = g.rush.at(f, V()), o = was.get(f); if (n) first ??= t; near = Math.min(near, p.distanceTo(g.cam.position));
        if (o) { const m = p.clone().sub(o), v = m.length() * 60, nose = g.rush.at(f, V(), 1).sub(p); fast = Math.max(fast, v); if (Math.abs(p.distanceTo(g.cam.position) - near) < 0.01) slow = v; assert.ok(m.normalize().dot(nose) > 0.99, `${what}: nose first`); } was.set(f, p); }
    }
    assert.ok(t < (calm ? 20 : 14), `${what}: ${t.toFixed(1)} s`); assert.ok(first < (calm ? 2.5 : 1.7), `${what}: seen after ${first?.toFixed(2)} s`);
    assert.ok(near - d.len * 0.1 > from + 0.5 && near < 9, `${what}: ${near.toFixed(1)} m off`); assert.ok(fast < 7.5, `${what}: ${fast.toFixed(1)} m/s`);
    assert.ok(slow <= 4.65 * (calm ? 0.6 : 1), `${what}: ${slow.toFixed(1)} m/s at its nearest`); if (aspect < 1 && d.len < 5) assert.ok(slow < 3, 'time to touch it on a phone');
    assert.equal(g.rush.rounding, null);
  }
});

test('where there is rock in the way on both sides it does not come', () => {
  const g = water('seal'); assert.equal(g.come(2, () => true), null); assert.equal(g.rush.rounding, null);
  assert.ok(g.come(2, () => false));
});

test('when the sub falls on it is left behind, up past the window, and does not jump', () => {
  const g = water('sperm', { depth: 500 }), f = g.come(2); for (let i = 0; i < 70; i++) g.step();
  const p = g.rush.at(f, V()), eye = g.rush.o.clone(); g.rush.begin([], 3, 0.7, eye, g.rush.y0); g.step(); assert.ok(g.rush.at(f, V()).distanceTo(p) < 0.2, 'the next fall begins and it is where it was');
  const y = f.y; for (let i = 0; i < 40; i++) g.step(30); assert.ok(f.y > y + 3 || !f.on);
});

function rig({ seed = 4, floor = 1285, aspect = 0.46, book = { species: {} }, looms: want = null } = {}) {
  const sub = createSub(0, 0, 0), camera = new THREE.PerspectiveCamera(75, aspect, 0.05, 200), rand = dice(seed), cards = [];
  const life = { swimmers: [], school: null, jelly: () => ({ d: { scale: [1, 1], speed: 0.03, r: 0.3 }, geo: { boundingBox: new THREE.Box3(new THREE.Vector3(-0.2, -1, -0.2), new THREE.Vector3(0.2, 0.2, 0.2)) } }),
    place(id, x, y, z, sc) { const mesh = { position: new THREE.Vector3(x, y, z), rotation: new THREE.Euler(), material: { uniforms: { uPhase: { value: 0 } } } }; life.swimmers.push({ id, mesh, dir: new THREE.Vector3(0, 1, 0), speed: 0, r: 0.3 * sc, flash: 0 }); return mesh; }, each() {}, outline: () => null };
  const mission = { def: { special: [] }, cool: 0, shoot: () => null }, ui = { begin() {}, caption() {}, mark() {}, frame() {}, hush() {}, leave() {}, banner() {}, miss() {}, card(c) { cards.push(c); }, heard() {} };
  const rush = new Rush(new THREE.Scene(), { rand });
  const run = new Drop({ rush, site: SITES[2], sub, seabed: { height: () => -floor }, life, targets: { main: { id: 'wall', x: 9, y: -floor + 2, z: 0, r: 5 }, each() {} }, mission, camera, audio: null, env: { heightAt: () => -floor }, ui, book, rand, shake() {}, onEnd() {} });
  if (want) run.looms = want(run);
  const tick = () => { camera.position.set(sub.x, sub.y + 0.5, sub.z); camera.rotation.set(0, -sub.yaw, 0); camera.fov = run.view(75); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true); const y = sub.y; run.step(1 / 60); rush.update(run.slow / 60, sub.y, (y - sub.y) * 60 / run.slow, Math.tan(((75 + FRAME.rush) * Math.PI) / 360), aspect); };
  const until = (ok, max = 1500) => { let n = 0; while (!ok() && ++n < max) tick(); assert.ok(n < max); };
  const stop = (i) => { tick(); until(() => { if (run.i >= i && run.mode === 'hold') return true; if (run.mode === 'hold') run.next(); return false; }, 9000); };
  const shoot = () => { const id = run.stop.id; run.shot({ id }, 'x', true); };
  const lies = (f, len) => Array.from({ length: 21 }, (_, i) => { const p = rush.at(f, V(), (i / 20 - 0.5) * 1.1 * len), d = p.distanceTo(camera.position), at = p.clone(); p.project(camera); return [p.z < 1 ? p.x : 9, p.y, d, at]; });
  return { run, rush, camera, cards, tick, until, stop, shoot, lies };
}
// how far off a whale can be made out: 11 m from the side, 6.5 m from behind
const reach = (g, f, part) => { const nose = g.rush.at(f, V(), 5).sub(g.rush.at(f, V(), -5)).normalize(), to = V().copy(part).sub(g.camera.position).normalize(); return 6.5 + 4.5 * Math.sin(Math.acos(Math.min(1, Math.abs(nose.dot(to))))); };
const first = (id) => (run) => { const i = run.stops.findIndex((s) => ['swim', 'school'].includes(s.kind) && looms(id, s.depth)); return i < 0 ? {} : { [i]: id }; };

test('the flash brings it, not the stop: it is asked for by a picture of the animal there, comes once, and the lens draws back for it', () => {
  const g = rig({ looms: first('seal') }), i = +Object.keys(g.run.looms)[0]; g.stop(i);
  for (let n = 0; n < 240; n++) g.tick(); assert.equal(g.rush.rounding, null, 'nothing without a picture'); const close = g.camera.fov;
  g.run.shot({ id: g.run.stop.id === 'comb' ? 'atolla' : 'comb' }, 'x', true); for (let n = 0; n < 60; n++) g.tick(); assert.equal(g.rush.rounding, null, 'nor with a picture of something else');
  g.shoot(); g.until(() => g.run.looming, 60); assert.equal(g.run.view(75), 75); assert.ok(close < 60);
  g.until(() => g.run.lure === 'tap the seal', 120); assert.ok(g.run.calling);
  g.until(() => !g.run.looming, 900); assert.equal(g.run.lure, ''); assert.ok(g.run.view(75) < 60, 'and closes again');
  g.shoot(); for (let n = 0; n < 120; n++) g.tick(); assert.equal(g.run.looming, null, 'once');
});

test('a tap on it takes its picture, once, and it is counted with what went past; a tap beside it is the animal\'s at the stop', () => {
  const g = rig({ looms: first('seal') }), i = +Object.keys(g.run.looms)[0]; g.stop(i); g.shoot();
  let p; g.until(() => { const f = g.rush.showing; if (!f) return false; p = g.rush.at(f, V(), 0.6).project(g.camera); return Math.abs(p.x) < 0.5; }, 600);
  assert.equal(g.run.tap(p.x, p.y), true); const hit = g.run.shoot({ camera: g.camera }); assert.equal(hit.id, 'seal'); g.run.shot(hit, 'y', true);
  assert.ok(g.run.going.has('seal') && g.run.taken.has('seal')); assert.ok(g.cards.at(-1).passing); assert.equal(g.run.lure, '');
  assert.equal(g.run.tap(p.x, p.y), false, 'not twice'); assert.equal(g.run.loomAt(p.x, -0.95), null); assert.equal(g.run.tap(p.x, -0.95), true);
});

test('swiped on before it came, it does not come; and nothing of it is left once the picture goes to the camera outside', () => {
  const g = rig({ looms: first('seal') }), i = +Object.keys(g.run.looms)[0]; g.stop(i); g.shoot(); g.run.next(); for (let n = 0; n < 60; n++) g.tick(); assert.equal(g.rush.rounding, null);
  const h = rig({ looms: first('sperm') }), j = +Object.keys(h.run.looms)[0]; h.stop(j); h.shoot(); h.until(() => h.rush.showing, 200); h.rush.leave(); h.tick(); assert.equal(h.rush.rounding, null);
});

test('in the next fall it is not taken for a giant to stay beside', () => {
  const g = rig({ looms: first('sperm') }), i = +Object.keys(g.run.looms)[0]; g.stop(i); g.shoot(); g.until(() => g.rush.showing && Math.abs(g.rush.showing.x) < 2, 400); g.run.next(); g.tick(); g.tick();
  assert.ok(g.rush.rounding); assert.equal(g.rush.coming(g.camera), null); assert.equal(g.rush.alongside(g.camera), null);
});

test('at the stop itself it goes by behind the animal there, however far off that is met', () => {
  for (const id of ['seal', 'risso', 'blueshark']) {
    const g = rig({ looms: first(id) }), i = +Object.keys(g.run.looms)[0]; g.stop(i); const at = g.run.hero.at; g.run.hero.at = (o) => at(o).sub(g.camera.position).setLength(4.6).add(g.camera.position);
    g.shoot(); g.until(() => g.run.looming, 60); let near = 99; g.until(() => { for (const f of g.rush.kinds[id].items) if (f.on) near = Math.min(near, g.rush.at(f, V()).distanceTo(g.camera.position)); return !g.run.looming; }, 1200);
    assert.ok(near > 5.2 && near < 9, `${id}: ${near.toFixed(1)}`);
  }
});

test('nothing out of the light is asked for, or makes a picture; and a tap on the tail of one whose head has gone into the dark takes the tail', () => {
  const g = rig({ looms: first('sperm'), aspect: 1.78 }), i = +Object.keys(g.run.looms)[0]; g.stop(i); g.shoot(); g.until(() => g.run.looming, 60); const tails = [];
  g.until(() => { const f = g.run.looming; if (!f) return true; if (g.run.lure) assert.ok(g.lies(f, 14).some((q) => Math.abs(q[0]) < 1 && Math.abs(q[1]) < 1 && q[2] < reach(g, f, q[3]) + 0.4));
    for (const a of [-0.4, -0.2, 0, 0.2, 0.4]) { const p = g.rush.at(f, V(), a * 14).project(g.camera), h = Math.abs(p.x) < 0.9 && g.run.loomAt(p.x, p.y); if (h) { assert.ok(h.d <= reach(g, f, h) + 0.6, `${h.d.toFixed(1)} m`); if (h.along < -2 && f.path.a > 0) tails.push(h.d); } }
    return false; }, 1500);
  assert.ok(tails.length > 5);
});

test('a thumb left on the glass after a swipe does not take its picture', () => {
  const g = rig({ looms: first('sperm') }), i = +Object.keys(g.run.looms)[0]; g.stop(i); g.shoot(); g.until(() => g.rush.showing && Math.abs(g.rush.showing.x) < 3, 400);
  g.run.press(); g.run.next(); let fired = false; for (let n = 0; n < 40; n++) { g.tick(); fired ||= !!g.run.fire || !!g.run.snapped; assert.equal(g.rush.great && g.rush.great.path && g.rush.great.path.by, g.rush.great ? undefined : null); } assert.ok(!fired);
});

test('a whale is heard as it sets out, and each pass is felt once', () => {
  for (const [id, calls] of [['sperm', 1], ['seal', 0]]) { const g = water(id), n = { giant: 0, brush: 0 }; g.rush.audio = { giant: () => n.giant++, brush: () => n.brush++, flurry() {}, swash() {} }; g.come(2); const felt = new Set(); while (g.all().length) { g.step(); if (g.rush.brushed) felt.add(g.rush.brushed); } assert.deepEqual([id, n.giant, n.brush, felt.size], [id, calls, 1, 1]); }
});

test('swiped on as it leaves, a tap takes the part of it that is still in the light, and never where it can no longer be seen', () => {
  let lit = 0, dark = 0;
  for (const past of [4, 6, 7, 8, 9, 10]) {
    const g = rig({ looms: first('sperm'), aspect: 1.78 }), i = +Object.keys(g.run.looms)[0]; g.stop(i); g.shoot(); g.until(() => { const f = g.rush.rounding; return f && f.path.a * f.path.R > past; }, 1200); g.run.next();
    for (let n = 0; n < 40 && g.rush.rounding; n++) { g.tick(); const f = g.rush.rounding; if (!f) break;
      for (const a of [0.42, 0.2, 0, -0.2, -0.4]) { const p = g.rush.at(f, V(), a * 14), d = p.distanceTo(g.camera.position); p.project(g.camera); if (!(p.z < 1) || Math.abs(p.x) > 0.95 || Math.abs(p.y) > 0.95) continue;
        const hit = g.rush.catchAt(p.x, p.y, g.camera, (id) => !g.run.taken.has(id)); if (hit && hit.f === f) { lit++; assert.ok(hit.d <= 5.5 + 0.6, `${past}: ${hit.d.toFixed(1)} m`); const q = new THREE.Vector3(hit.x, hit.y, hit.z).project(g.camera); assert.ok(Math.abs(q.x) <= 0.95 && Math.abs(q.y) <= 0.95, 'and in the window'); } else if (d > 6.5) dark++; } }
  }
  assert.ok(lit > 40 && dark > 40, `${lit} ${dark}`);
});

test('while the whales are asked for, a tap on any of them that can be seen takes one of them', () => {
  const g = [4, 5, 6, 7, 8, 9].map((seed) => rig({ seed, looms: first('baird') })).find((q) => Object.keys(q.run.looms).length), i = +Object.keys(g.run.looms)[0]; g.stop(i); g.shoot(); g.until(() => g.run.looming, 60); let far = 0;
  g.until(() => { if (!g.run.looming) return true; if (g.run.lure !== 'tap the whales') return false;
    for (const f of Object.values(g.rush.kinds).flatMap((k) => k.items.filter((q) => q.on && q.path && q.path.by))) { const p = g.rush.at(f, V(), 1), d = p.distanceTo(g.camera.position); p.project(g.camera); if (!(p.z < 1) || Math.abs(p.x) > 0.8 || Math.abs(p.y) > 0.8) continue;
      const hit = g.run.loomAt(p.x, p.y); assert.ok(hit && hit.id === 'baird' && hit.d <= 11, `${d.toFixed(1)} m off`); if (d > 9) far++; } return false; }, 1500);
  assert.ok(far > 20, `${far}`);
});

test('a seal is asked for, and taken, only while it is near enough to be made out: not as far off as a whale', () => {
  const g = rig({ looms: first('seal'), aspect: 1.78 }), i = +Object.keys(g.run.looms)[0]; g.stop(i); g.shoot(); g.until(() => g.run.looming, 60); let asked = 0;
  g.until(() => { const f = g.run.looming; if (!f) return true; const near = Math.min(...g.lies(f, PASSERS.seal.len).filter((q) => Math.abs(q[0]) < 1 && Math.abs(q[1]) < 1).map((q) => q[2]));
    if (g.run.lure) { asked++; assert.ok(near < 7.9, `asked for at ${near.toFixed(1)} m`); } const p = g.rush.at(f, V()).project(g.camera), h = Math.abs(p.x) < 0.9 && g.run.loomAt(p.x, p.y); if (h) assert.ok(h.d < 7.9, `taken at ${h.d.toFixed(1)} m`); return false; }, 1500);
  assert.ok(asked > 60, `${asked}`);
});
