// What goes past in the falls of the quick dive (src/rush.js, src/passers.js): node --test tests/rush.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.js';
import { HUNT, VISIT, visitorAt, along, PASSERS, RUSH, Rush, planRush, passerMaterial, whaleFall, stay } from '../src/rush.js';
import { planLooms } from '../src/loom.js';
import { album, Drop, DROP, FRAME, planDrop, fallsOf, fallTime, ease } from '../src/drop.js';
import { SPECIES, whereToLook } from '../src/species.js';
import { LAMPFISH_LAYER } from '../src/life.js';
import { SITES } from '../src/sites.js';
import { createSub, SUB } from '../src/subphysics.js';

const dice = (seed) => { let s = seed * 48271 % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const giant = (id) => PASSERS[id].form === 'giant';
const IDS = Object.keys(PASSERS);
const SLOPE = Math.tan((75 * Math.PI) / 360);

// the falls of a real dive: the stops the game itself would plan at that site
function dive(site, seed) {
  const rand = dice(seed), stops = planDrop({ floor: site.targetDepth, rand });
  stops.push({ kind: 'floor', id: 'floor', depth: Math.round(site.targetDepth - SUB.skid - DROP.hover) });
  return { stops, falls: fallsOf(stops), rand };
}
const DIVES = SITES.flatMap((site) => Array.from({ length: 150 }, (_, k) => ({ site, ...dive(site, k * 31 + 7) })));

test('everything that goes past is in the logbook, at the depths printed for it, and the logbook says it is met only there', () => {
  for (const id of IDS) {
    const sp = SPECIES[id], [lo, hi] = PASSERS[id].band;
    assert.ok(sp, `${id} has a card`);
    if (id === 'lampfish') { assert.ok(!sp.passes); assert.deepEqual([lo, hi], LAMPFISH_LAYER); continue; }
    if (PASSERS[id].form === 'light') { assert.ok(!sp.passes, `${id} is met on both dives`); assert.deepEqual(sp.band, [lo, hi]); continue; }
    assert.ok(sp.passes); assert.deepEqual(sp.band, [lo, hi], `${id}: one band, in two places`);
    assert.match(whereToLook(id), PASSERS[id].last ? /It comes by as the sub leaves the seabed, on / : SPECIES[id].stops ? /It goes past in a fall, or at a stop after a photo, on / : /It goes past the window as the sub falls, on /);
    assert.ok(!/bottom|on the way down/i.test(whereToLook(id)), `${id}: nobody is sent to look for it on the full dive`);
  }
  assert.deepEqual(Object.keys(SPECIES).filter((id) => SPECIES[id].passes && !SPECIES[id].landing).sort(), IDS.filter((id) => id !== 'lampfish' && PASSERS[id].form !== 'light').sort());
});

test('nothing is ever sent past outside its own water: from the moment it comes over the sill until it is well up the window', () => {
  let n = 0;
  for (const { falls, rand } of DIVES) for (const calm of [false, true]) {
    planRush({ falls, rand, calm }).forEach((list, k) => {
      const { from, to, T } = falls[k], depth = (u) => from + (to - from) * ease(u);
      for (const { id, u } of list) {
        const [lo, hi] = PASSERS[id].band;
        assert.ok(u > 0 && u <= (falls[k].dark ? RUSH.latest : 0.6), `${id} comes in time to be seen (${u})`);
        // (those that make their own light are in the water all the way down, each where it lives: see the dark fall below)
        const own = PASSERS[id].spin || (list.find((e) => e.id === id).as && PASSERS[id].night.spin), [low, foot] = own && PASSERS[id].night ? PASSERS[id].night.band : [lo, hi];
        if (own) { assert.ok(low >= lo && foot <= hi && depth(u) >= low - 1e-6 && depth(u) < foot, `${id} lights at ${depth(u).toFixed(0)} m, kept to ${lo}-${hi}`); assert.ok(u >= falls[k].darkAt - 1e-6 && falls[k].dark, 'and only with the lamps out'); continue; }
        for (let t = 0; t <= stay(PASSERS[id]); t += 0.1) { const d = depth(Math.min(1, u + t / T)); assert.ok(d <= hi + 1e-6 && (d >= lo - 1e-6 || lo <= RUSH.top), `${id} at ${d.toFixed(0)} m, kept to ${lo}-${hi}`); n++; }
      }
    });
  }
  assert.ok(n > 50000);
});

test('no fall is empty, every dive opens on a whale and a school, and giants are often there and never two at once', () => {
  const met = {};
  let owned = 0, company = 0;
  for (const site of SITES) {
    let giants = 0, falls = 0, nights = 0;
    for (const d of DIVES.filter((x) => x.site === site)) {
      const plan = planRush(d), brought = planLooms({ stops: d.stops, falls: d.falls, passing: plan, visitor: visitorAt(site.id), rand: dice(owned + 3) });
      const climbs = whaleFall(1, d.falls[1].from, d.falls[1].to); owned += climbs;
      if (climbs) { assert.equal(plan[0].length, 2, 'the first fall'); assert.equal(plan[0][0].id, 'anchovy'); assert.ok(['sealion', 'whitesided', 'blueshark'].includes(plan[0][1].id), 'one that keeps pace with the sub'); }
      else assert.deepEqual(plan[0].map((e) => e.id).sort(), ['anchovy', 'blue'], 'the first fall');
      const guests = plan.flat().filter((e) => PASSERS[e.id].form === 'escort' && !PASSERS[e.id].lure).map((e) => e.id);
      assert.equal(new Set(guests).size, guests.length, 'none of those twice in a dive'); assert.ok(guests.length >= 1); company += guests.length;
      if (climbs) assert.deepEqual(plan[1].map((e) => [e.id, e.climb]), [['blue', true]], 'and the second is the whale\'s alone');
      if (climbs) assert.equal(plan.flat().filter((e) => e.id === 'blue').length, 1, 'and it is not met again');
      // one stretch of the dive is in the dark, and what the sub is on its way to meet there is not given away
      d.falls.forEach((f, k) => { const own = plan[k].filter((e) => e.as || PASSERS[e.id].spin); if (own.length) nights++; assert.ok(!own.some((e) => e.id === f.meets)); assert.ok(!own.length || f.from + (f.to - f.from) * ease(f.darkAt) >= DROP.darkBy - 3, 'never before the daylight has gone'); });
      let last = -9;
      plan.forEach((list, k) => {
        assert.ok(list.length >= 1, `${site.id}: something in fall ${k}`);
        assert.equal(new Set(list.map((e) => e.id)).size, list.length, 'no kind twice in a fall');
        assert.deepEqual(list.map((e) => e.u), list.map((e) => e.u).sort((a, b) => a - b), 'in the order they come');
        const big = list.filter((e) => giant(e.id));
        assert.ok(big.length <= 1);
        if (big.length) { assert.ok(k - last >= 2, 'a fall between two giants'); last = k; giants++; }
        for (const e of list) { const m = met[e.id] ||= {}; m[site.id] = (m[site.id] || 0) + 1; }
        const come = brought[k]; if (come && !plan.flat().some((e) => e.id === come)) { const m = met[come] ||= {}; m[site.id] = (m[site.id] || 0) + 1; }
        falls++;
      });
      assert.ok(plan.flat().filter((e) => e.id === 'phantom').length <= 1, 'the rarest of them once in a dive');
    }
    assert.ok(nights / 150 >= 0.85, `${site.id}: ${(nights / 150).toFixed(2)} falls in the dark to a dive`);
    assert.ok(giants / 150 >= (site.id === 'wall' ? 0.95 : 1.5), `${site.id}: ${(giants / 150).toFixed(1)} giants to a dive`);
  }
  assert.ok(company / DIVES.length >= 2.5, `${(company / DIVES.length).toFixed(1)} big companions to a dive`);
  assert.ok(owned / DIVES.length === 1, `the whale has a fall of its own on ${(100 * owned / DIVES.length).toFixed(0)}% of dives`);
  // and the dives the logbook names for each are the dives it really goes past on
  const names = { wall: 'the canyon wall', clamfield: 'Clam Field', container: 'the lost container', whalefall: 'the whale fall' };
  // (the humpback comes only to the ball of fish a dive can open in, which these dives are planned without: tests/frenzy.test.mjs)
  for (const id of IDS.filter((i) => i !== 'lampfish' && PASSERS[i].form !== 'light' && !PASSERS[i].last && !PASSERS[i].feeds)) {
    const text = whereToLook(id);
    // (named: worth going there for. Not named: hardly ever there)
    for (const s of SITES) { const share = (met[id][s.id] || 0) / 150; assert.ok(/any quick dive/.test(text) || text.includes(names[s.id]) ? share >= 0.08 : share < 0.08, `${id} at ${s.id}, on ${(100 * share).toFixed(0)}% of dives: ${text}`); }
  }
  const { falls } = DIVES[0];
  for (const list of planRush({ falls, calm: true, rand: dice(5) })) assert.ok(list.filter((e) => !e.as && !['giant', 'escort', 'light'].includes(PASSERS[e.id].form)).length <= 1, 'one crowd to a fall for a player who asked for less motion');
});

function sea({ calm = false, ids = IDS, seed = 3 } = {}) {
  const scene = new THREE.Scene(), rush = new Rush(scene, { calm, rand: dice(seed) }), eye = new THREE.Vector3(5, -99, 8);
  rush.ready(ids);
  const s = { y: -100, vy: 0 };
  const run = (T, vy, dt = 1 / 60) => { for (let n = Math.round(T / dt); n > 0; n--) { s.y += vy * dt; rush.update(dt, s.y, -vy, SLOPE); } };
  return { scene, rush, eye, s, run };
}
const live = (rush, id) => Object.values(rush.kinds).filter((k) => k.id === id).flatMap((k) => k.items.filter((f) => f.on));

test('each kind comes up from under the sill, goes past no faster than the eye can follow, and is gone; the sub at a hundred metres a second or not', () => {
  for (const id of IDS.filter((i) => !['escort', 'light'].includes(PASSERS[i].form))) for (const vy of [-9, -120]) {
    const g = sea({ ids: [id] }), d = PASSERS[id];
    g.rush.begin([{ id, u: 0 }], 3, 0.6, g.eye, g.s.y);
    g.run(1 / 60, vy);
    const all = live(g.rush, id);
    assert.equal(all.length, d.n);
    for (const f of all) assert.ok(f.y < f.z * SLOPE + 0.3 && f.z <= -d.near + 0.2, `${id} starts out of sight and clear of the hull (${f.y.toFixed(2)}, ${f.z.toFixed(2)})`);
    const y0 = all.map((f) => f.y);
    g.run(0.5, vy);
    all.forEach((f, i) => { if (f.on) { const v = (f.y - y0[i]) / 0.5; assert.ok(v <= RUSH.seen + d.v * 1.6 && v > RUSH.seen - d.v * 1.6 - 0.2, `${id} rises at ${v.toFixed(1)} m/s`); } });
    assert.ok(g.rush.sight, `${id} is in the window by then`);
    g.run(6, vy);
    assert.equal(live(g.rush, id).length, 0, `${id} has gone by`);
    assert.ok(Object.values(g.rush.kinds).every((k) => !k.mesh.visible), 'and costs nothing to draw');
    assert.equal(g.rush.sight, null);
  }
});

test('the blue whale climbs nose up past the whole window, slowly, and its tail rolls the sub, which comes level again', () => {
  for (const calm of [false, true]) for (const seed of [1, 2, 3, 4]) {
    const g = sea({ ids: ['blue'], calm, seed });
    g.rush.begin([{ id: 'blue', u: 0.02, climb: true }], DROP.whale, 0.6, g.eye, g.s.y);
    g.run(0.1, -40);
    const [f] = live(g.rush, 'blue'), half = PASSERS.blue.len / 2, nose = () => f.y + Math.sin(f.tilt) * half, tail = () => f.y - Math.sin(f.tilt) * half, edge = () => -f.z * SLOPE;
    assert.ok(nose() < -edge() + 1.2, 'it starts under the sill');
    assert.ok(f.tilt > 1 && f.tilt < 1.4 && Math.abs(f.v - 2.2) < 0.1, 'nose up, at the five miles an hour a blue whale travels at');
    let filled = 0, most = 0, rolls = [], gone = 0;
    for (let t = 0.1; t < 12; t += 1 / 60) {
      g.run(1 / 60, t < DROP.whale ? -40 : 0);
      if (f.on) { if (nose() > edge() * 0.6 && tail() < -edge() * 0.6) filled += 1 / 60; assert.ok(-f.z > 9, 'clear of the hull'); } else gone ||= t;
      rolls.push(g.rush.rock); most = Math.max(most, Math.abs(g.rush.rock));
    }
    assert.ok(filled > 0.3, `from one end of the window to the other for ${filled.toFixed(2)} s`);
    assert.ok(gone > 2.5 && gone < DROP.whale + 1.5, `out of sight at ${gone.toFixed(1)} s`);
    if (calm) assert.equal(most, 0, 'nobody who asked for less motion is rolled');
    else assert.ok(most > 0.05 && most <= RUSH.rock, `rolled ${most.toFixed(3)} rad`);
    assert.ok(rolls.every((r, i) => !i || Math.abs(r - rolls[i - 1]) < 0.006), 'without a jolt');
    assert.equal(g.rush.rock, 0, 'and level again');
  }
});

test('a sea lion keeps pace: in from one side and off the other, close by the glass, slowly, while the water streams past; and it holds its line when the flash goes', () => {
  for (const aspect of [390 / 844, 1280 / 720]) for (const seed of [1, 2, 3]) {
    const g = sea({ ids: ['sealion'], seed }), run = (T, vy) => { for (let n = Math.round(T * 60); n > 0; n--) { g.s.y += vy / 60; g.rush.update(1 / 60, g.s.y, -vy, SLOPE, aspect); } };
    g.rush.begin([{ id: 'sealion', u: 0 }], 3, 0.6, g.eye, g.s.y);
    run(1 / 60, -20);
    const all = live(g.rush, 'sealion'), seen = all.map(() => []);
    assert.equal(all.length, PASSERS.sealion.n);
    for (let t = 0; t < 3.4; t += 1 / 60) {
      all.forEach((f, i) => { if (f.on && f.path.t > 0) { const e = -f.z * SLOPE; seen[i].push({ t, x: f.x / (e * aspect), y: f.y / e, z: -f.z }); } });
      if (Math.abs(t - 1) < 0.01) { const a = all.map((f) => [f.x, f.y, f.z]); g.rush.scare({ f: all[0] }); assert.deepEqual(all.map((f) => [f.x, f.y, f.z]), a); }
      run(1 / 60, -20);
    }
    assert.equal(live(g.rush, 'sealion').length, 0, 'gone');
    seen.forEach((p) => {
      assert.ok(Math.abs(p[0].x) > 1.1 && Math.abs(p.at(-1).x) > 1.1 && p[0].x * p.at(-1).x < 0, 'in from one side, off the other');
      const inside = p.filter((q) => Math.abs(q.x) < 1 && Math.abs(q.y) < 1);
      assert.ok(inside.length / 60 > 0.9, `there to be tapped for ${(inside.length / 60).toFixed(2)} s`);
      assert.ok(Math.min(...p.map((q) => q.z)) > 2.6, 'never through the glass');
      for (let i = 1; i < p.length; i++) assert.ok(Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y) < 0.09, 'and never jumps');
    });
  }
});

test('what is passing stays in the water, not on the glass: when the sub stops, and when it moves off along the seabed', () => {
  const g = sea({ ids: ['gossamer'] }), p = new THREE.Vector3(), q = new THREE.Vector3();
  g.rush.begin([{ id: 'gossamer', u: 0 }], 3, 0.6, g.eye, g.s.y);
  g.run(0.8, -50);
  const f = live(g.rush, 'gossamer').find((x) => x.y > -0.5);
  g.rush.at(f, p); g.run(1, 0); g.rush.at(f, q);
  assert.ok(p.distanceTo(q) < 0.55, 'the sub holds, and it only swims');
  g.rush.at(f, p); g.run(0.5, 0.6); g.rush.at(f, q);
  assert.ok(Math.abs(q.y - p.y) < 0.1, 'the sub rises a little, and it is left where it was');
  // a new fall, the sub turned and moved: what is still in sight is where it was
  g.rush.at(f, p); g.rush.begin([], 3, 1.9, new THREE.Vector3(9, g.eye.y, 2), g.s.y); g.rush.at(f, q);
  assert.ok(p.distanceTo(q) < 1e-6);
});

test('a second lot of a kind does not whisk the first away', () => {
  const g = sea({ ids: ['hake'] });
  g.rush.begin([{ id: 'hake', u: 0 }], 3, 0, g.eye, g.s.y); g.run(0.9, -50);
  const before = live(g.rush, 'hake').length;
  g.rush.begin([{ id: 'hake', u: 0 }], 3, 0, new THREE.Vector3(5, g.s.y + 1, 8), g.s.y); g.run(1 / 60, -50);
  assert.ok(live(g.rush, 'hake').length > before + PASSERS.hake.n * 0.9);
  const [a, b] = Object.values(g.rush.kinds);
  assert.ok(a.mesh.geometry === b.mesh.geometry && a.mesh.material === b.mesh.material, 'one shape, one program');
});

function look(g) {
  const camera = new THREE.PerspectiveCamera(75, 0.46, 0.05, 200);
  camera.position.copy(g.rush.o); camera.rotation.set(0, -g.rush.yaw, 0); camera.updateMatrixWorld(true);
  return camera;
}
test('a tap catches what is under it: a thumb beside a small fish, anywhere along a whale, and nothing where there is nothing', () => {
  for (const id of ['anchovy', 'armhook', 'blue', 'phantom', 'sperm']) {
    const g = sea({ ids: [id] });
    g.rush.begin([{ id, u: 0 }], 3, 0.6, g.eye, g.s.y); g.run(id === 'phantom' ? 1.3 : 1.5, -60);
    const cam = look(g), p = new THREE.Vector3(), d = PASSERS[id];
    let tried = 0;
    for (const f of live(g.rush, id)) for (const a of giant(id) ? [-0.3, -0.1, 0.1, 0.3] : [0]) {
      g.rush.at(f, p, a * d.len).project(cam);
      if (Math.abs(p.x) > 0.95 || Math.abs(p.y) > 0.95 || p.z > 1) continue;
      tried++;
      const hit = g.rush.catchAt(p.x + 0.05, p.y - 0.05, cam);
      assert.ok(hit && hit.id === id, `${id} under the thumb`);
      assert.ok(hit.d > 0.8 && hit.d < 40 && hit.r > 0 && [hit.x, hit.y, hit.z].every(Number.isFinite));
    }
    assert.ok(tried >= 1, `${id} was in the window`);
  }
  const g = sea({ ids: ['armhook'] });
  assert.equal(g.rush.catchAt(0, 0, look(g)), null, 'an empty sea');
  g.rush.begin([{ id: 'armhook', u: 0 }], 3, 0, g.eye, g.s.y); g.run(0.02, -60);
  assert.equal(g.rush.catchAt(0, 0, look(g)), null, 'nothing up there yet');
  // one not caught yet is taken before one that has been, wherever both are under the thumb
  const two = sea({ ids: ['hake', 'armhook'] });
  two.rush.begin([{ id: 'hake', u: 0 }, { id: 'armhook', u: 0 }], 3, 0, two.eye, two.s.y); two.run(1.1, -60);
  const cam = look(two); let both = 0;
  for (let x = -0.8; x <= 0.8; x += 0.2) for (let y = -0.8; y <= 0.8; y += 0.2) {
    const h = two.rush.catchAt(x, y, cam, (id) => id === 'hake'), j = two.rush.catchAt(x, y, cam, (id) => id === 'armhook');
    if (h && j && h.id !== j.id) { both++; assert.deepEqual([h.id, j.id], ['hake', 'armhook']); }
  }
  assert.ok(both > 3);
});

test('the flash scatters a shoal away from it on every side, and a whale takes no notice', () => {
  const g = sea({ ids: ['hake', 'blue'] });
  g.rush.begin([{ id: 'hake', u: 0 }, { id: 'blue', u: 0 }], 3, 0.6, g.eye, g.s.y); g.run(1.1, -60);
  const cam = look(g), hit = g.rush.catchAt(0, 0, cam, (id) => id === 'hake'), w = live(g.rush, 'blue')[0], was = { ...w };
  assert.equal(hit.id, 'hake');
  const near = live(g.rush, 'hake').filter((f) => f !== hit.f && Math.hypot(f.x - hit.f.x, f.y - hit.f.y, f.z - hit.f.z) < RUSH.burst * 0.8);
  assert.ok(near.length > 5);
  g.rush.scare(hit);
  for (const f of near) assert.ok(f.bx * (f.x - hit.f.x) + f.by * (f.y - hit.f.y) > 0, 'away from it');
  for (const f of near) assert.ok(f.bz <= 0, 'and never at the window');
  assert.deepEqual([w.bx, w.by, w.bz, w.h], [was.bx, was.by, was.bz, was.h]);
});

test('light enough for a phone: few triangles to a fish, three programs for all of them, all built before the dive, and let go after it', () => {
  const g = sea();
  let most = 0, dark = 0;
  g.rush.ready(['gossamer*']);
  for (const k of Object.values(g.rush.kinds)) {
    const n = k.mesh.geometry.attributes.position.count;
    if (k.d.form === 'light') dark += n * (k.d.rope ? 1 : Math.round(k.items.length * RUSH.narrow));
    else assert.ok(k.items.length < 50 || n <= 560, `${k.id}: ${n} corners to a body, ${k.items.length} of them`);
    if (k.d.form !== 'light') most = Math.max(most, n * k.items.length);
    const b = new THREE.Box3().setFromBufferAttribute(k.mesh.geometry.attributes.position), L = PASSERS[k.id].len;
    assert.ok(Math.abs(b.max.z - b.min.z - L) < L * 0.08, `${k.id} is as long as it is said to be (${(b.max.z - b.min.z).toFixed(2)} of ${L} m)`);
    assert.ok([...k.mesh.geometry.attributes.position.array].every(Number.isFinite));
  }
  // (every light-maker there is, all in one dark fall, in a phone's window)
  assert.ok(dark > 0 && dark <= 175000, `${dark} corners in a dark fall`);
  assert.ok(most <= 160000, `${most} corners in the heaviest crowd`);
  assert.equal(new Set(IDS.map((id) => passerMaterial(PASSERS[id]).customProgramCacheKey())).size, 3);
  const made = g.rush.kind; let late = 0;
  g.rush.wide = 0.46; const before = g.scene.children.length;
  g.rush.kind = function (...a) { return made.apply(this, a); };
  for (const id of IDS) { g.rush.begin([{ id, u: 0 }], 3, 0, g.eye, g.s.y); g.run(0.1, -30); }
  late = g.scene.children.length - before;
  assert.equal(late, 0, 'nothing is made in a fall');
  const calm = sea({ calm: true, ids: ['anchovy', 'armhook'] });
  assert.equal(calm.rush.kinds.anchovy.items.length, Math.round(PASSERS.anchovy.n * RUSH.calmShare));
  g.rush.dispose(); assert.equal(g.scene.children.length, 0);
});

// a dive with nothing drawn, and the passing water in it
function rig({ book = { species: {} }, seed = 4, floor = 430, aspect = 0.46 } = {}) {
  const sub = createSub(0, 0, 0), camera = new THREE.PerspectiveCamera(75, aspect, 0.05, 200), rand = dice(seed), said = [], cards = [], ended = [], heard = [], hushed = [];
  const life = { swimmers: [], school: null, jelly: () => ({ d: { scale: [1, 1], speed: 0.03, r: 0.3 }, geo: { boundingBox: new THREE.Box3(new THREE.Vector3(-0.2, -1, -0.2), new THREE.Vector3(0.2, 0.2, 0.2)) } }),
    place(id, x, y, z, sc) { const mesh = { position: new THREE.Vector3(x, y, z), rotation: new THREE.Euler(), material: { uniforms: { uPhase: { value: 0 } } } }; life.swimmers.push({ id, mesh, dir: new THREE.Vector3(0, 1, 0), speed: 0, r: 0.3 * sc, flash: 0 }); return mesh; },
    each() {}, outline: () => null };
  const mission = { def: { special: [] }, cool: 0, shots: 0, shoot() { mission.shots++; return null; } };
  const ui = { begin() {}, caption(c) { said.push(c); }, mark() {}, frame() {}, hush() { hushed.push(1); }, leave() {}, banner() {}, miss(t) { said.push({ miss: t }); }, card(c) { cards.push(c); }, heard(x, y, near) { heard.push({ x, y, near }); } };
  const rush = new Rush(new THREE.Scene(), { rand });
  const run = new Drop({ rush, site: SITES[0], sub, seabed: { height: () => -floor }, life, targets: { main: { id: 'wall', x: 9, y: -floor + 2, z: 0, r: 5 }, each() {} }, mission, camera, audio: null, env: { heightAt: () => -floor }, ui, book, rand, shake() {}, onEnd: (s) => ended.push(s) });
  rush.ready([...new Set(run.passing.flat().map((e) => e.as || e.id))]);
  const tick = (dt = 1 / 60) => { camera.position.set(sub.x, sub.y + 0.5, sub.z); camera.rotation.set(0, -sub.yaw, 0); camera.updateMatrixWorld(true); const y = sub.y; run.step(dt); rush.update(dt * run.slow, sub.y, (y - sub.y) / dt / run.slow, Math.tan(((75 + FRAME.rush) * Math.PI) / 360), aspect); };
  const until = (ok, max = 900) => { let n = 0; while (!ok() && ++n < max) tick(); assert.ok(n < max); };
  tick();      // (the eyes are in the seat before the first fall, as they are on the page)
  return { run, rush, sub, camera, mission, said, cards, ended, heard, hushed, book, tick, until };
}
const spot = (g, id) => { const p = new THREE.Vector3(); for (const f of live(g.rush, id)) { g.rush.at(f, p).project(g.camera); if (Math.abs(p.x) < 0.9 && Math.abs(p.y) < 0.9 && p.z < 1) return p; } return null; };

test('a tap in mid-fall takes the picture of what is passing: once for each kind on a dive, and the fall goes on', () => {
  const g = rig(), { run } = g;
  assert.equal(run.passing.length, run.stops.length);
  run.next(); g.until(() => spot(g, 'anchovy'));
  assert.equal(run.mode, 'fall');
  assert.equal(run.lure, '', 'nothing lesser is named while a sea lion is on its way');
  const v = run.move.t, p = spot(g, 'anchovy');
  // (asked for the school: the whale behind it is a kind of its own)
  run.taken.add('blue');
  assert.equal(run.tap(p.x, p.y), true); assert.equal(run.move.t, v, 'nothing about the fall is touched');
  const hit = run.shoot({ camera: g.camera });
  assert.equal(hit.id, 'anchovy'); assert.equal(g.mission.shots, 0, 'the camera on the rail is not asked');
  assert.ok(Math.abs(new THREE.Vector3(hit.x, hit.y, hit.z).distanceTo(g.camera.position) - hit.d) < 1e-6);
  g.book.species.anchovy = {}; run.shot(hit, 'thumb', true);
  assert.equal(g.cards[0].title, 'Northern anchovy'); assert.equal(g.cards[0].fact, SPECIES.anchovy.fact);
  assert.ok(live(g.rush, 'anchovy').some((f) => Math.hypot(f.bx, f.by, f.bz) > 1), 'the flash scatters them');
  assert.equal(run.lure, '', 'and it is not said again');
  g.tick(); const again = spot(g, 'anchovy');
  assert.equal(run.tap(again.x, again.y), false, 'a second picture of the same kind is not taken');
  assert.ok(run.stops.every((st) => !st.shot), 'it is not taken for the animal at the stop');
  g.until(() => run.mode === 'hold');
  { const h = rig({ seed: 9 }); let said = 0; while (!h.ended.length) { h.run.next(); h.until(() => { if (h.run.lure && h.run.lure !== 'tap the lights' && !(h.run.move && h.run.move.home)) { said = Math.max(said, h.run.i); } return h.run.mode === 'hold' || h.ended.length; }); } assert.equal(said, 2, 'a pilot who never taps is told in the first falls, and then left in peace'); }
  while (!g.ended.length) { run.next(); g.until(() => run.mode === 'hold' || g.ended.length); }
  assert.equal(g.ended[0].passed, 1, 'what was photographed in a fall, and nothing else'); assert.equal(g.ended[0].caught, 0);
});

test('a tap on empty water in a fall costs nothing, and nothing is caught that cannot be seen', () => {
  const g = rig(), { run } = g;
  run.next(); g.tick();
  assert.equal(run.tap(0, 0.9), false);
  assert.ok(!g.said.some((c) => c.miss) && g.mission.cool === 0 && run.shots === 0);
  g.until(() => run.mode === 'hold');
  while (run.i < run.stops.length - 1) {
    const f = run.falls[run.i + 1]; run.next();
    if (f.dark) {
      if (f.darkAt > 0.2) { g.until(() => run.move && run.move.t > run.move.T * (f.darkAt - 0.08)); assert.equal(g.sub.lights, 2, 'the lamps are up for what passes on the way'); }
      g.until(() => run.move && run.move.t > run.move.T * (f.darkAt + 0.05)); assert.equal(g.sub.lights, 0);
      g.until(() => {
        if (run.mode !== 'fall') return true;
        for (let x = -0.8; x < 0.9; x += 0.4) for (let y = -0.8; y < 0.9; y += 0.4) { const hit = run.under(x, y); assert.ok(!hit || (hit.f.lit > 0.2), 'in the dark, only what is alight'); }
        return false;
      });
      return;
    }
    g.until(() => run.mode === 'hold');
  }
  assert.fail('a dive has a stop in the dark');
});

test('the page wires it up: the tap carries where the thumb was, the shapes are made behind the veil, and a new dive lets the old ones go', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /G\.quick\.tap\(\(e\.clientX \/ window\.innerWidth\) \* 2 - 1, 1 - \(e\.clientY \/ window\.innerHeight\) \* 2\)/);
  assert.match(main, /if \(rush\) rush\.dispose\(\);\s+rush = quick \? new Rush\(/);
  assert.ok(main.indexOf('rush.ready(') > 0 && main.indexOf('rush.ready(') < main.indexOf('renderer.warm(scene'), 'before the programs are made');
  assert.match(main, /rush\.update\(dt \* G\.quick\.slow, s\.y, -s\.vy \/ G\.quick\.slow,/);
});

test('every sound the falls ask for is one the game can make: no sound shares its name with one of the audio\'s own parts', () => {
  const read = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'), src = read('audio.js');
  const makes = new Set([...src.matchAll(/^  ([a-zA-Z]+)\(.*\) \{/gm)].map((m) => m[1])), parts = new Set([...src.matchAll(/this\.([a-zA-Z]+) = /g)].map((m) => m[1]));
  assert.deepEqual([...makes].filter((n) => parts.has(n)), []);
  const asks = new Set([...(read('rush.js') + read('drop.js')).matchAll(/this\.audio\.([a-zA-Z]+)\(/g)].map((m) => m[1]));
  assert.ok(asks.has('swash') && asks.has('giant'));
  assert.deepEqual([...asks].filter((n) => !makes.has(n)), []);
});

test('through whole dives: a kind is first seen in its own water, is never photographed well below it, and is soon out of sight; the way is clear when the sub stops', () => {
  let seen = 0, over = 0, worst = 0, stops = 0, blocked = 0, who = '';
  for (const floor of [430, 900, 1285, 2895]) for (const seed of [2, 5, 11]) {
    const g = rig({ floor, seed }), { run, rush } = g, up = {}; let n = 0;
    while (run.i < run.stops.findIndex((s) => s.kind === 'floor')) {
      if (run.mode === 'hold') run.next();
      g.until(() => {
        const d = run.depth;
        for (const [slot, k] of Object.entries(rush.kinds)) {
          const [lo, hi] = PASSERS[k.id].band, vis = k.live && k.items.some((f) => f.on && rush.shows(f, k.d));
          if (vis && !up[slot]) assert.ok(d <= hi + 8 && (d >= lo - 1 || lo <= RUSH.top), `${k.id} comes into the window at ${d.toFixed(0)} m, kept to ${lo}-${hi}`);
          up[slot] = vis;
          if (vis) { seen++; if (d > hi + 25) { over++; if (d - hi > worst) { worst = d - hi; who = k.id; } } }
          if (d > hi + 25 && k.live && ++n % 4 === 0) for (const x of [-0.5, 0, 0.5]) { const h = rush.catchAt(x, 0, g.camera); assert.ok(!h || h.id !== k.id, `${k.id} is not photographed at ${d.toFixed(0)} m`); }
        }
        return run.mode !== 'fall';
      });
      stops++;
      const near = Object.values(rush.kinds).flatMap((k) => (k.d.form === 'river' || k.d.form === 'pack') && k.live ? k.items.filter((f) => f.on && rush.shows(f, k.d) && f.z > -2.2 && Math.abs(f.x) < 0.5) : []);
      if (near.length > 1) blocked++;
    }
  }
  assert.ok(over / seen < 0.03, `${(100 * over / seen).toFixed(1)}% of the time anything is in sight it is out of its water by the gauge (worst ${who}, ${worst.toFixed(0)} m)`);
  assert.ok(blocked / stops < 0.12, `${blocked} of ${stops} stops come to through a crowd`);
});

test('a picture taken in a fall belongs to the fall: not to the stop left behind, not to the one just come to; and the next picture is of the next animal', () => {
  // a lampfish going past, just after a lampfish stop that was let go by
  const g = rig({ floor: 1285, seed: 3 }), { run } = g, hit = { id: 'lampfish', d: 2, r: 0.5, x: 0, y: 0, z: 0 };
  run.next(); g.until(() => run.mode === 'hold');
  const st = run.stop, was = st.id; st.id = 'lampfish';
  run.next(); g.tick();
  run.fright = { id: 'lampfish', f: { x: 0, y: 0, z: -2, h: 0, tilt: 0, on: true, bx: 0, by: 0, bz: 0 } }; run.going.add('lampfish');
  run.shot(hit, 'thumb', true);
  assert.ok(!st.shot, 'the stop left behind was not photographed'); assert.equal(run.fright, null);
  assert.equal(g.cards.at(-1).passing, true, 'and its print is the small one');
  st.id = was;
  // one tapped on the last frame, taken on the first of the stop
  g.until(() => run.move && run.move.t > run.move.T * 0.55 && spot(g, 'hake') || run.mode === 'hold');
  g.until(() => run.mode === 'hold');
  const next = run.shoot({ camera: g.camera, lampLevel: 1 });
  assert.ok(!next || !PASSERS[next.id] || next.id === run.stop.id, 'a fall leaves nothing behind it in the camera');
  while (run.mode !== 'end') { run.next(); g.until(() => run.mode === 'hold' || run.mode === 'end'); }
  assert.equal(g.ended[0].passed, 1, 'and it is counted among what went past, though it has a stop of its own');
});

test('after the flash every fish goes away from it, the one that was photographed too', () => {
  for (const id of ['anchovy', 'hake', 'lampfish', 'armhook']) for (const seed of [1, 2, 3, 4]) {
    const g = sea({ ids: [id], seed }); g.rush.begin([{ id, u: 0 }], 3, 0, g.eye, g.s.y); g.run(0.9, -12);
    const all = live(g.rush, id).filter((f) => -f.z < 7), hit = all[Math.floor(all.length / 2)], z = hit.z;
    g.rush.scare({ f: hit });
    assert.ok(Math.cos(hit.h) > 0, `${id} does not turn on the window`);
    g.run(0.3, 0); assert.ok(hit.z < z + 0.05, `${id} comes no nearer`);
  }
});

test('a shoal in sight is never whisked away to be sent again', () => {
  const g = sea({ ids: ['hake'] });
  for (let n = 0; n < 4; n++) {
    const at = (f) => g.rush.at(f, new THREE.Vector3()), before = live(g.rush, 'hake').filter((f) => g.rush.shows(f, PASSERS.hake)).map((f) => [f, at(f)]);
    g.rush.begin([{ id: 'hake', u: 0 }], 3, 0, new THREE.Vector3(5, g.s.y + 1, 8), g.s.y); g.run(1 / 60, -12);
    if (n) assert.ok(before.length > 5);
    for (const [f, p] of before) assert.ok(f.on && at(f).distanceTo(p) < 1, 'still where it was');
    g.run(0.55, -12);
  }
});

test('the prompt names nothing that cannot be seen, and nothing at all when a tap would do nothing', () => {
  let named = 0;
  for (const floor of [430, 1285]) for (const seed of [1, 4, 6, 8]) {
    const g = rig({ floor, seed }), { run, rush } = g;
    for (let n = 0; n < 4 && run.i < run.stops.length - 2; n++) {
      run.next();
      g.until(() => {
        const say = run.lure;
        if (say) {
          named++;
          if (say === 'tap the lights') { assert.ok(run.sub.lights === 0 && Object.values(rush.kinds).some((k) => k.d.spin && k.items.some((f) => f.on && rush.shows(f, k.d)))); return run.mode !== 'fall'; }
          if (say === 'hold to stay with it') { assert.ok(rush.great && Object.values(rush.kinds).some((k) => k.d.form === 'giant' && k.items.some((f) => f.on && rush.shows(f, k.d)))); return run.mode !== 'fall'; }
          if (say === 'tap the dark') { assert.ok(run.stalked && rush.heard && run.under(0, 0), 'something is there'); return run.mode !== 'fall'; }
          assert.ok(run.sub.lights > 0 || run.depth <= 90 || run.move.whale, `"${say}" on a black window at ${run.depth.toFixed(0)} m`);
          const word = say.replace(/^tap (the )?/, '');
          if (word !== 'them as they pass') assert.ok(Object.values(rush.kinds).some((k) => k.live && k.d.call === word && k.items.some((f) => f.on && rush.shows(f, k.d))), say);
        }
        return run.mode !== 'fall';
      });
    }
  }
  assert.ok(named > 200);
});

test('the blue whale can be photographed all the way through its fall, by daylight, whatever depth the fall ends at', () => {
  let deep = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const g = rig({ floor: 1285, seed }), { run } = g;
    run.next(); g.until(() => run.mode === 'hold'); run.next();
    assert.ok(run.move.whale); assert.equal(run.move.T, DROP.whale);
    let could = 0, seen = 0;
    g.until(() => {
      const f = live(g.rush, 'blue')[0], u = run.move ? run.move.t / run.move.T : 1;
      if (f && u < DROP.whaleLamps && g.rush.shows(f, PASSERS.blue)) {
        assert.equal(run.sub.lights, 0, 'the lamps are out while it passes');
        const p = [-0.36, -0.2, 0, 0.2, 0.36].map((a) => g.rush.at(f, new THREE.Vector3(), a * PASSERS.blue.len).project(g.camera)).find((q) => Math.abs(q.x) < 0.9 && Math.abs(q.y) < 0.9 && q.z < 1);
        if (p) { seen++; if (run.snatch(p.x, p.y)) could++; run.snapped = null; if (run.depth > 100) deep++; }
      }
      return run.mode !== 'fall';
    });
    assert.ok(seen > 90 && could === seen, `seed ${seed}: ${could} of ${seen} taps`);
  }
  assert.ok(deep > 100, 'below the flash\'s daylight as well as above it');
});

test('the window never flashes more than three times in a second, however fast it is tapped, and the stop has its flash', async () => {
  const { flashDue } = await import('../src/camera.js');
  const times = [], lit = [];
  for (let ms = 0; ms < 6000; ms += 50) if (flashDue(times, ms, ms % 900 !== 0)) lit.push(ms);
  for (const t of lit) assert.ok(lit.filter((x) => x >= t && x < t + 1000).length <= 3);
  const two = []; flashDue(two, 0, true); flashDue(two, 100, true);
  assert.equal(flashDue(two, 200, true), false); assert.equal(flashDue(two, 300), true); assert.equal(flashDue(two, 400), false);
});

test('a thumb takes the animal it came down on, though it lifts later, somewhere else', () => {
  const g = rig(), { run } = g;
  run.next(); g.until(() => spot(g, 'anchovy'));
  const p = spot(g, 'anchovy'); run.taken.add('blue'); run.taken.add('sealion');
  const on = run.under(p.x, p.y);
  assert.ok(on); assert.equal(run.snapped, null, 'nothing is taken until it lifts');
  for (let i = 0; i < 6; i++) g.tick();
  assert.equal(run.catch(on), true); assert.equal(run.shoot({ camera: g.camera }).id, on.id);
  g.until(() => run.mode === 'hold');
  assert.equal(run.catch(on), false, 'not once the sub has stopped'); assert.equal(run.under(0, 0), null);
});

test('one not in the logbook yet is sent before one that is, and in time a dive has brought them all', () => {
  const kinds = IDS.filter((id) => PASSERS[id].form === 'escort' && !PASSERS[id].last), first = DIVES.filter((d) => whaleFall(1, d.falls[1].from, d.falls[1].to)).slice(0, 60);
  for (const { falls } of first) {
    const plan = planRush({ falls, rand: dice(9), seen: { sealion: {}, blueshark: {} } });
    assert.equal(plan[0][1].id, 'whitesided');
  }
  const seen = {}; let n = 0;
  for (const d of DIVES.filter((x) => x.site.id === 'container')) { if (kinds.every((id) => seen[id])) break; n++; for (const e of planRush({ ...d, seen }).flat()) seen[e.id] = {}; }
  assert.ok(kinds.every((id) => seen[id]) && n <= 8, `${n} dives`);
});

test('a pod goes by together, on one side, never through one another; the viperfish lies across the falling snow', () => {
  for (const id of ['whitesided', 'risso', 'sealion', 'cuvier', 'seal']) for (const seed of [1, 2, 3, 4, 5, 6]) {
    const g = sea({ ids: [id], seed }), d = PASSERS[id]; g.rush.begin([{ id, u: 0 }], 3, 0, g.eye, g.s.y);
    let least = 9, all = 0;
    for (let n = 0; n < 240; n++) {
      g.run(1 / 60, -60); const up = live(g.rush, id).filter((f) => g.rush.shows(f, d)); all = Math.max(all, up.length);
      for (const a of up) for (const b of up) if (a !== b) for (const s of [-0.35, 0, 0.35]) for (const t of [-0.35, 0, 0.35]) least = Math.min(least, g.rush.at(a, new THREE.Vector3(), s * d.len).distanceTo(g.rush.at(b, new THREE.Vector3(), t * d.len)));
    }
    assert.ok(all === d.n, `${id}: ${all} of ${d.n} in the window together`);
    assert.ok(least > d.len * 0.13, `${id} seed ${seed}: ${least.toFixed(2)} m between two of them`);
    if (!d.cross) assert.equal(new Set(Object.values(g.rush.kinds).flatMap((k) => k.items).filter((f) => f.path).map((f) => f.path.side)).size, 1);
  }
  const g = sea({ ids: ['viperfish'] }); g.rush.begin([{ id: 'viperfish', u: 0 }], 3, 0, g.eye, g.s.y); let seen = 0;
  for (let n = 0; n < 130; n++) { g.run(1 / 60, -60); for (const f of live(g.rush, 'viperfish')) if (f.y > -90) { assert.ok(Math.abs(f.tilt) < 0.4); assert.equal(f.s, 1, 'no longer than its source says'); if (g.rush.shows(f, PASSERS.viperfish)) seen++; } }
  assert.ok(seen > 50);
});

test('the dive itself is told the logbook: a first fall brings the one guest not in it yet', () => {
  for (let seed = 1; seed < 25; seed++) assert.ok(rig({ seed, book: { species: { sealion: {}, whitesided: {} } } }).run.passing[0].some((e) => e.id === 'blueshark'), String(seed));
});

test('an old logbook drops a kind the game no longer has', async () => {
  globalThis.localStorage = { getItem: () => JSON.stringify({ species: { balloon: {}, anchovy: {} }, dives: [] }), setItem() {} };
  const { loadLogbook } = await import('../src/mission.js'); assert.deepEqual(Object.keys(loadLogbook().species), ['anchovy']); delete globalThis.localStorage;
});
const alone = (id, after = 0) => { const r = new Rush(new THREE.Scene(), { rand: () => 0.4 }), cam = new THREE.PerspectiveCamera(74, 0.46, 0.05, 200); cam.updateMatrixWorld(true); r.begin([{ id, u: 0 }], after || 60, 0, new THREE.Vector3(), 0); return { r, cam, step: () => r.update(1 / 60, 0, 7, Math.tan(41 * Math.PI / 180), 0.46), on: () => r.kinds[id].items.filter((f) => f.on) }; };
test('the viperfish passes close, and a tap on an escort a third along its body takes it', () => {
  const v = alone('viperfish'); let near = 9; for (let i = 0; i < 150; i++) { v.step(); for (const f of v.on()) if (f.y > -50) near = Math.min(near, -f.z); } assert.ok(near > 1.2 && near < 1.8, String(near));
  const s = alone('blueshark'); let n = 0; for (let i = 0; i < 150; i++) { s.step(); for (const f of s.on()) { if (f.y < -50) continue; const p = s.r.at(f, new THREE.Vector3(), 0.35 * PASSERS.blueshark.len).project(s.cam), m = s.r.at(f, new THREE.Vector3()).project(s.cam); if (Math.abs(p.x) < 0.9 && Math.abs(p.y) < 0.9 && Math.abs(m.x) < 0.95) { n++; assert.equal(s.r.catchAt(p.x, p.y, s.cam)?.id, 'blueshark'); } } } assert.ok(n > 10);
});
test('an escort is gone sooner once the sub has stopped', () => { const go = (T) => { const e = alone('blueshark', T); let i = 0; do { e.step(); i++; } while (e.on().length && i < 400); return i / 60; }; assert.ok(go(0.5) < 1.9 && go(60) > 2.2, go(0.5) + ' ' + go(60)); });

test('a dark fall: the lights come up softly and one after another, stream past, and go out where the animal is no longer at home', () => {
  const g = sea({ ids: ['atolla', 'helmet', 'praya'] }), { rush } = g; rush.wide = 0.46;
  rush.begin([{ id: 'atolla', u: 0.02 }, { id: 'helmet', u: 0.02 }], DROP.dark, 0, g.eye, g.s.y, true); g.s.y = -700;
  rush.settle(0, new THREE.Vector3(5, -699, 8), g.s.y);
  const woke = [], was = new Map(); let most = 0, steepest = 0;
  for (let n = 0; n < DROP.dark * 60; n++) {
    g.s.y -= 0.4; rush.update(1 / 60, g.s.y, 24, SLOPE, 0.46);
    let lit = 0;
    for (const id of ['atolla', 'helmet']) for (const f of live(rush, id)) { const p = was.get(f) || 0; if (!p && f.lit > 0 && rush.shows(f, PASSERS[id]) === false && Math.abs(f.y) < -f.z * SLOPE) woke.push(n / 60); steepest = Math.max(steepest, f.lit - p); was.set(f, f.lit); if (rush.shows(f, PASSERS[id])) lit++; }
    if (n > 60) most = Math.max(most, lit);
  }
  assert.ok(most >= 6, `${most} alight in a phone's window at once`);
  assert.ok(steepest < 0.07, 'a swell of half a second, never a flash');
  assert.ok(new Set(woke.map((t) => t.toFixed(1))).size > 5, 'not all together');
  // out of its own water a light goes out where it is, and nothing is hurried off
  const h = sea({ ids: ['praya'] }); h.rush.wide = 0.46; h.s.y = -500;
  h.rush.begin([{ id: 'praya', u: 0.02 }], 4, 0, new THREE.Vector3(0, -499, 0), h.s.y, true); h.run(1, -20);
  assert.ok(live(h.rush, 'praya')[0].lit > 0.9); h.run(6, -20);
  assert.equal(live(h.rush, 'praya').length, 0);
});

test('touched in the dark, an animal flares, is photographed by its own light and not the flash, and can be touched again', () => {
  for (const seed of [2, 3, 5]) {
    const g = rig({ floor: 1285, seed }), { run, rush } = g, k = run.passing.findIndex((l) => l.some((e) => PASSERS[e.id].form === 'light'));
    while (run.i < k - 1) { run.next(); g.until(() => run.mode === 'hold'); }
    run.next(); let hit = null;
    g.until(() => { if (run.mode !== 'fall') return true; for (let x = -0.8; x < 0.9 && !hit; x += 0.2) for (let y = -0.8; y < 0.9 && !hit; y += 0.2) hit = run.under(x, y); return !!hit; });
    assert.ok(hit && hit.own); assert.equal(run.catch(hit), true); assert.equal(hit.f.flare, 1);
    const shot = run.shoot({ camera: g.camera }); assert.ok(shot.own); run.shot(shot, 'thumb', true);
    assert.equal(g.cards.at(-1).note, 'Taken by its own light'); assert.ok(hit.f.on, 'it takes no fright: there was no flash');
    hit.f.flare = 0; assert.equal(run.catch(hit), false, 'one picture of a kind to a dive'); assert.equal(hit.f.flare, 1, 'but it lights up for every touch');
  }
});


test('whatever makes its own light has a brightness from the first frame it is drawn to the last: never nothing, never too much', () => {
  // (one with none at all is drawn as a fault, and the glare of a fault fills the window)
  for (const [id, row] of Object.entries(PASSERS)) {
    const as = row.night ? `${id}*` : id, d = row.night ? { ...row, ...row.night } : row;
    if (!d.spin) continue;
    const g = sea({ ids: [as] }), { rush } = g; g.s.y = -(d.band[0] + 20); let most = 0, drawn = 0;
    rush.begin([{ id, as, u: 0.02 }], 9, 0, new THREE.Vector3(0, g.s.y + 1, 0), g.s.y, true);
    for (let n = 0; n < 9 * 60; n++) {
      g.s.y -= 0.02; rush.update(1 / 60, g.s.y, 20, SLOPE, 1.78);
      const k = rush.kinds[as], a = k.mesh.geometry.attributes.lit;
      k.items.forEach((f, i) => { if (!f.on) return; const v = a.getX(i); assert.ok(v >= 0 && v <= 2.5, `${as} is drawn ${v} bright`); most = Math.max(most, v); drawn++; });
      // and a long fall does not run out of them
      if (d.form === 'light' && !d.rope && n === 7 * 60) assert.ok(k.live >= k.items.length * 0.8, `${as}: ${k.live} of ${k.items.length} still to come`);
    }
    assert.ok(drawn > 60 && most > 0.9, `${as} lights up`);
  }
});

test('what makes its own light is not drawn till it lights, and does not follow the sub into the next fall', () => {
  const g = sea({ ids: ['atolla', 'helmet', 'praya', 'seadevil'] }), { rush } = g; rush.wide = 0.46; g.s.y = -700;
  const eye = () => new THREE.Vector3(0, g.s.y + 1, 0), M = new THREE.Matrix4();
  rush.begin([{ id: 'atolla', u: 0.01 }, { id: 'helmet', u: 0.01 }, { id: 'seadevil', u: 0.01 }], 4.2, 0, eye(), g.s.y, true);
  let hidden = 0;
  for (let n = 0; n < 120; n++) {
    g.s.y -= 0.3; rush.update(1 / 60, g.s.y, 18, SLOPE, 0.46);
    for (const id of ['atolla', 'helmet']) rush.kinds[id].items.forEach((f, i) => { if (!f.on || f.woke !== null) return; rush.kinds[id].mesh.getMatrixAt(i, M); assert.equal(M.elements[0] ** 2 + M.elements[1] ** 2 + M.elements[2] ** 2, 0, `${id}: a dark shape in the window`); hidden++; });
  }
  assert.ok(hidden > 100); assert.ok(live(rush, 'atolla').length > 10);
  // swiped on before its time, with the lamps coming up
  rush.begin([], 3, 0, eye(), g.s.y, false);
  for (let n = 0; n < 60; n++) { g.s.y -= 0.3; rush.update(1 / 60, g.s.y, 18, SLOPE, 0.46); }
  for (const id of ['atolla', 'helmet', 'seadevil']) assert.equal(live(rush, id).length, 0, `${id} is left behind`);
});

test('no sound is given the name of another: a second method of the same name silently takes the place of the first', () => {
  const src = readFileSync(new URL('../src/audio.js', import.meta.url), 'utf8');
  const names = [...src.matchAll(/^ {2}(?:async |get |set )?([a-zA-Z_]+)\(.*\{/gm)].map((m) => m[1]);
  assert.ok(names.length > 20);
  assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), []);
});

const hunts = (g) => g.run.falls.findIndex((f) => f.hunt);
const toHunt = (g) => { while (g.run.i < hunts(g) - 1) { g.run.next(); g.until(() => g.run.mode === 'hold'); } g.run.next(); g.tick(); };

test('something clicks in the dark on every deep dive that has room for it, till it is in the logbook: a sperm whale, in its own water, alone', () => {
  let deep = 0, met = 0;
  for (const floor of [430, 900, 1285, 2895]) for (let seed = 1; seed <= 30; seed++) {
    const { run } = rig({ floor, seed }), k = run.falls.findIndex((f) => f.hunt), n = run.passing.flat().filter((e) => e.id === 'sperm').length;
    if (floor === 430) { assert.equal(k, -1, 'the wall is not deep enough'); continue; }
    deep++; if (k < 0) continue; met++;
    const f = run.falls[k], [lo, hi] = PASSERS.sperm.band;
    assert.ok(f.from >= lo && f.to <= hi && !f.dark && !f.whale && k < run.falls.length - 1);
    assert.deepEqual(run.passing[k].map((e) => e.id), ['sperm']); assert.equal(n, 1, 'one to a dive'); assert.equal(f.T, DROP.hunt);
  }
  assert.ok(met / deep > 0.8, `${met} of ${deep}`);
  let again = 0; for (let seed = 1; seed <= 60; seed++) if (hunts(rig({ floor: 1285, seed, book: { species: { sperm: 1 } } })) >= 0) again++;
  assert.ok(again > 20 && again < 50, `and then on some: ${again} of 60`);
});

test('it is heard before it is seen, louder and louder, comes no nearer than the glass allows, and the lamps come up on it', () => {
  for (const aspect of [0.46, 1.78]) for (const seed of [4, 6, 9]) {
    const g = rig({ floor: 1285, seed, aspect }), { run, rush } = g; assert.ok(hunts(g) > 0); toHunt(g);
    const p = new THREE.Vector3(); let near = 1e9, lit = 0, last = 0;
    g.until(() => {
      const f = live(rush, 'sperm')[0], u = run.move ? run.move.t / run.move.T : 1;
      if (f) for (const a of [-0.48, -0.25, 0, 0.25, 0.48]) near = Math.min(near, rush.at(f, p, a * PASSERS.sperm.len).distanceTo(g.camera.position));
      if (u > 0.05 && u < RUSH.up - 0.02) { assert.equal(run.sub.lights, 0); assert.ok(run.under(0, 0), `a tap finds it at ${u.toFixed(2)}`); }
      if (f && run.sub.lights && rush.shows(f, PASSERS.sperm)) lit++;
      return run.mode !== 'fall';
    });
    assert.ok(near > 3, `${near.toFixed(1)} m from the eye`);
    assert.ok(g.heard.length >= 4 && g.heard.length < 8, `${g.heard.length} clicks in the dark`);
    for (const h of g.heard) { assert.ok(h.near >= last && h.near <= 1); last = h.near; assert.ok(Math.abs(h.x) < 1 && Math.abs(h.y) < 1); }
    assert.ok(last > 4 * g.heard[0].near, 'far off at first, and close at the last');
    assert.ok(lit > 75, `in the lamps for ${(lit / 60).toFixed(1)} s, whoever taps or does not`);
    assert.equal(live(rush, 'sperm').length, 0, 'and it has gone by when the sub stops');
  }
});

test('in the dark every touch lights it up; it is a picture once it is near; and a better one takes the place of the first', () => {
  const g = rig({ floor: 1285, seed: 4 }), { run } = g; toHunt(g);
  g.until(() => run.move.t > run.move.T * 0.1); assert.equal(run.tap(0.6, -0.8), false); assert.ok(run.wink, 'the flash goes off at it'); run.wink = null; assert.equal(run.photos.length, 0);
  g.until(() => run.under(0, 0).d < DROP.shot); assert.ok(run.stalked); assert.equal(run.tap(0, 0), true);
  const shot = run.shoot({ camera: g.camera }); assert.equal(shot.id, 'sperm'); run.shot(shot, 'first', true);
  assert.equal(run.tap(0, 0), false, 'not a second one from the same place'); assert.ok(run.wink); run.wink = null;
  g.until(() => { const h = run.under(0, 0); return h.along > 4 && h.d < run.shotAt * DROP.again; }); assert.equal(run.tap(0, 0), true); run.shot(run.shoot({ camera: g.camera }), 'second', false);
  assert.deepEqual(run.photos.filter((p) => p.id === 'sperm').map((p) => p.thumb), ['second']);
  // and one with its head in it is never changed for one of its flank
  g.until(() => !run.stalked); assert.equal(g.hushed.length, 1, 'the word is off the glass as the lamps come up');
  let flank = 0; g.until(() => { if (run.mode !== 'fall') return true; const h = run.under(0, 0); if (h && h.along <= 4) { flank++; assert.equal(run.tap(0, 0), false); run.wink = null; } return false; });
  assert.ok(flank > 30);
});

test('it goes down past the window tail last, with the flukes seen flat and not as an edge; and a dive that has been ended is quiet', () => {
  for (const u of [0.8, 0.85, 0.9]) assert.ok(Math.abs(along(HUNT, u)[4]) < 0.5, `rolled ${along(HUNT, u)[4].toFixed(2)} at ${u}`);
  assert.ok(along(HUNT, 0.56)[4] > 1.2, 'though it shows its side, its jaw and its eye when the lamps come up');
  const g = rig({ floor: 1285, seed: 4 }), { run, rush } = g; toHunt(g); let clicks = 0; rush.audio = { click() { clicks++; }, brush() { clicks++; } };
  g.until(() => clicks > 1); run.finish(); const n = clicks; for (let k = 0; k < 120; k++) rush.update(1 / 60, g.sub.y, 0, 0.8, 0.46);
  assert.equal(clicks, n);
});

test('the word is taken off the glass with it, and is there for whoever has motion turned down', () => {
  const ui = readFileSync(new URL('../src/dropui.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');
  assert.match(ui, /show\(on\) \{[^}]*this\.hush\(\)/); assert.match(ui, /end\(sum\) \{\s*this\.leave\(\); this\.hush\(\)/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.q-heard \{ animation: q-heard-still [\d.]+s linear !important; \} \}/);
});

test('a thumb held down beside a giant keeps the sub beside it, for a moment and once; lifting takes the picture', () => {
  const g = rig({ floor: 1285, seed: 4 }), { run, rush } = g, T = () => run.move.T;
  run.next(); g.until(() => run.mode === 'hold'); run.next(); g.tick();
  assert.ok(run.move.whale); run.press();
  g.until(() => run.beside); const f = run.beside.f, u = run.move.t / T(), at = rush.at(f, new THREE.Vector3(), 0).y - g.camera.position.y;
  assert.equal(rush.rowOf(f), PASSERS.blue); assert.ok(run.thumb.t > DROP.stayAfter); assert.equal(run.lure, 'let go to take its picture');
  for (let n = 0; n < 90; n++) g.tick();
  assert.ok(run.beside && run.slow < 0.12, 'still beside it a second and a half on');
  assert.ok(run.move.t / T() - u < 0.1, 'and the fall has hardly gone on'); assert.ok(Math.abs(rush.at(f, new THREE.Vector3(), 0).y - g.camera.position.y - at) < 6);
  assert.equal(run.lift(), true); assert.ok(run.fire && run.snapped && run.snapped.id === 'blue' && run.snapped.along > 0, 'a picture, with its head'); run.fire = false;
  run.shot(run.shoot({ camera: g.camera }), 'near', true); assert.equal(run.photos.at(-1).thumb, 'near');
  run.press(); for (let n = 0; n < 60 && run.mode === 'fall'; n++) g.tick();
  assert.equal(run.beside, null, 'once to each'); assert.ok(run.slow > 0.9);
  // held for good, it lets go by itself, takes its picture and goes on
  const h = rig({ floor: 1285, seed: 4 }); h.run.next(); h.until(() => h.run.mode === 'hold'); h.run.next(); h.run.press(); h.until(() => h.run.beside);
  let n = 0; h.until(() => { n++; return !h.run.beside; }); assert.ok(n / 60 <= DROP.stayFor + 0.1); assert.ok(h.run.fire); h.until(() => h.run.mode === 'hold');
});

test('a short tap is a tap, a swipe goes on, and nothing smaller than a giant can be held to', () => {
  const g = rig({ floor: 1285, seed: 4 }), { run } = g;
  run.next(); run.press(); g.until(() => { assert.equal(run.beside, null, 'nothing huge in the first fall'); return run.mode === 'hold'; }); assert.ok(run.slow >= 1 && run.slow <= DROP.pace, 'and the fall was never held back');
  assert.equal(run.lift(), false);
  run.next(); run.press(); for (let n = 0; n < 9; n++) g.tick(); assert.equal(run.lift(), false, 'a tap');
  run.press(); g.until(() => run.beside); run.next(); assert.equal(run.beside, null); assert.ok(run.queued && !run.fire); g.until(() => run.mode === 'hold' || !run.queued);
  // in the dark there is nothing to stay beside yet: the thumb that is held gets its wish when the lamps come up
  const h = rig({ floor: 1285, seed: 4 }); toHunt(h); h.run.press();
  h.until(() => { assert.ok(!h.run.stalked || !h.run.beside); return !h.run.stalked; }); h.until(() => h.run.beside, 40);
});

test('the prompt to hold comes while there is still time to, an early thumb is answered at once and waits, and a late one finds no giant to stay by', () => {
  for (const seed of [3, 4, 6]) {
    const g = rig({ floor: 1285, seed }), { run, rush } = g, words = [];
    run.next(); g.until(() => run.mode === 'hold'); run.next(); g.until(() => run.lure === 'hold to stay with it');
    assert.equal(rush.alongside(g.camera), null, 'asked before it is beside the window'); run.press();
    g.until(() => { words.push([run.lure, run.waiting]); return run.beside; });
    assert.ok(words.some(([w, q]) => w === 'keep holding' && q), 'and told to go on'); assert.ok(!run.waiting);
    const e = rush.at(run.beside.f, new THREE.Vector3(), rush.eyeOf(run.beside.f)).project(g.camera).y; assert.ok(e > -0.35 && e < 0.55, `its eye is in the clear (${e.toFixed(2)})`);
    // let go of before that: its picture as it is, wherever its face is clear of the basket
    const h = rush.face(run.beside.f, g.camera); assert.ok(h && h.along > 0);
    const l = rig({ floor: 1285, seed }); l.run.next(); l.until(() => l.run.mode === 'hold'); l.run.next(); l.until(() => l.run.move.t > l.run.move.T * 0.72); assert.equal(l.run.lure, ''); l.run.press();
    let fired = 0; l.until(() => { assert.equal(l.run.beside, null); if (l.run.fire) { fired++; l.run.fire = false; l.run.shot(l.run.shoot({ camera: l.camera }), 'late', true); } return l.run.mode === 'hold'; }); assert.ok(l.run.slow >= 1 && l.run.slow <= DROP.pace, 'and the fall was not held back for it');
    assert.equal(fired, 1, 'but its picture is taken, at once and once'); assert.equal(l.run.photos.at(-1).id, 'blue');
  }
});

test('a thumb that swiped into the fall and stayed down is holding; one on a small animal is tapping till it is too long for a tap', () => {
  const g = rig({ floor: 1285, seed: 4 }), { run } = g;
  run.next(); g.until(() => run.mode === 'hold'); run.press(); run.next(); assert.ok(run.thumb); g.until(() => run.beside);
  const h = rig({ floor: 1285, seed: 4 }); h.run.next(); h.until(() => h.run.mode === 'hold'); h.run.next(); h.until(() => h.rush.alongside(h.camera)); h.run.press(true);
  for (let n = 0; n < DROP.tap * 60 - 2; n++) { h.tick(); assert.equal(h.run.beside, null); assert.equal(h.run.slow, DROP.pace, 'the fall goes on at its own pace'); }
  assert.equal(h.run.lift(), false, 'a tap still');
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  for (const name of new Set(main.match(/\b(DROP|FRAME)\b(?=\.)/g))) assert.match(main, new RegExp(`import \\{[^}]*\\b${name}\\b[^}]*\\} from './drop\\.js'`), `${name} is imported`);
});

test('beside a giant the sub keeps level with it, however late the thumb came down', () => {
  for (const late of [0, 1]) {
    const g = rig({ floor: 1285, seed: 4 }), { run, rush } = g; run.next(); g.until(() => run.mode === 'hold'); run.next();
    const eye = () => rush.at(live(rush, 'blue')[0], new THREE.Vector3(), rush.eyeOf(live(rush, 'blue')[0])).project(g.camera).y;
    if (late) g.until(() => rush.alongside(g.camera) && eye() > 0.05);
    run.press(); g.until(() => run.beside); for (let n = 0; n < 110; n++) g.tick();
    assert.ok(run.beside && eye() > -0.1 && eye() < 0.4, `its eye is at ${eye().toFixed(2)} of the window`);
  }
});

test('below 900 m something big still keeps pace with the sub: two whales nose down, or a seal that swims with its tail from side to side', () => {
  let deep = 0, big = 0; const met = { seal: 0, cuvier: 0 };
  for (const d of DIVES.filter((x) => x.site.id === 'whalefall')) planRush(d).forEach((list, k) => {
    for (const e of list) if (e.id in met) met[e.id]++;
    if (d.falls[k].from < 900 || d.falls[k].dark || list.some((e) => PASSERS[e.id].spin)) return;      // (the dark falls have their own lights)
    deep++; big += list.some((e) => giant(e.id) || (PASSERS[e.id].form === 'escort' && !PASSERS[e.id].lure));
  });
  assert.ok(deep > 100 && big / deep > 0.75, `${big} of ${deep} lit falls down there`);      // (it was under half without them)
  assert.ok(met.seal > 60 && met.cuvier > 60, JSON.stringify(met));
  // each is as long as its source says a grown one is, and light enough for a phone
  for (const [id, lo, hi] of [['cuvier', 4.6, 7], ['seal', 3, 3.7]]) {
    const d = PASSERS[id], g = d.make(d.len); g.computeBoundingBox(); const b = g.boundingBox, l = b.max.z - b.min.z;
    assert.ok(l > lo * 0.99 && l <= hi, `${id}: ${l.toFixed(2)} m`); assert.ok(g.attributes.position.count < 6000); assert.ok(g.attributes.position.array.every(Number.isFinite));
    assert.equal(d.bend, id === 'seal' ? 'x' : 'y', 'a seal\'s tail goes side to side, a whale\'s up and down');
  }
  const w = alone('cuvier'); let down = 0, both = 0; for (let i = 0; i < 200; i++) { w.step(); both += w.on().filter((f) => f.y > -50 && w.r.shows(f, PASSERS.cuvier)).length === 2; for (const f of w.on()) if (f.y > -50 && w.r.shows(f, PASSERS.cuvier)) { down++; assert.ok(f.tilt < -0.4, `nose down (${f.tilt.toFixed(2)})`); } } assert.ok(down > 60); assert.ok(both > 30, `the two of them together for ${both} frames`);
  // the sub slows for what it came to see: the whale goes on down, it does not level off
  const slow = alone('cuvier'); for (let i = 0; i < 60; i++) slow.step(); for (let i = 0; i < 30; i++) { slow.r.update(1 / 60, 0, 0, Math.tan(41 * Math.PI / 180), 0.46); for (const f of slow.on()) if (f.y > -50) assert.ok(f.tilt < -0.4, `still nose down (${f.tilt.toFixed(2)})`); }
});
test('when the picture goes to the camera outside, whatever was passing the window is gone from it', () => {
  let cuts = 0, was = 0;
  for (let seed = 1; seed <= 16; seed++) {
    const { run, rush, tick } = rig({ seed }), on = () => Object.values(rush.kinds).filter((k) => k.d.form === 'escort').flatMap((k) => k.items).filter((f) => f.on).length;
    for (let i = 0; i < 60 * 90; i++) {
      if (run.mode === 'hold') run.next();
      const cam = run.cam, before = on(); tick();
      if (cam === 'pilot' && run.cam !== 'pilot') { cuts++; was += before > 0; tick(); assert.equal(on(), 0, `seed ${seed}`); break; }
    }
  }
  assert.ok(cuts === 16 && was > 2, `${cuts} cuts, ${was} with something passing`);
});

test('what swims by close is heard once, from the side it comes from, and rolls the sub a little: the bigger the more; never for a player who has asked for less motion', () => {
  const by = (id, calm = false) => {
    const g = sea({ ids: [id], calm }), heard = []; g.rush.audio = { brush: (k, side, lead) => heard.push({ k, side, lead, at: g.rush.t }), giant() {}, flurry() {}, kindle() {}, swash() {} };
    g.rush.begin([{ id, u: 0 }], 3, 0, g.eye, g.s.y); g.run(1 / 60, -60);
    const n = g.rush.kinds[id].items.length, from = g.rush.kinds[id].items.map((f) => (f.path ? f.path.side : Math.sign(f.x))); let most = 0, near = 9, when = 0;
    for (let i = 0; i < 60 * 8; i++) { g.run(1 / 60, -60); most = Math.max(most, Math.abs(g.rush.rock)); const f = g.rush.kinds[id].items[0]; if (f.on && f.path && Math.hypot(f.x, f.y, f.z) < near) { near = Math.hypot(f.x, f.y, f.z); when = g.rush.t; } }
    return { heard, n, from, most, when, end: Math.abs(g.rush.rock), left: g.rush.gusts.length };
  };
  const roll = {};
  for (const id of ['sealion', 'whitesided', 'blueshark', 'risso', 'seal', 'cuvier', 'baird']) {
    const r = by(id); roll[id] = r.most;
    assert.ok(r.heard.length >= 1 && r.heard.length <= r.n, `${id}: ${r.heard.length} times for ${r.n}`);
    for (const h of r.heard) { assert.ok(r.from.includes(h.side), `${id} from its own side`); assert.ok(h.k > 0.2 && h.k <= 1 && h.lead > 0 && h.lead < 0.7); }
    if (r.when) assert.ok(Math.abs(r.heard[0].at + r.heard[0].lead - r.when) < 0.35, `${id} is loudest as it is nearest (${(r.heard[0].at + r.heard[0].lead - r.when).toFixed(2)} s off)`);
    assert.ok(r.most > 0.012 && r.most <= RUSH.lean, `${id} rolls it ${r.most.toFixed(3)}`); assert.ok(r.end < 0.002 && !r.left, 'and it is level again');
    const c = by(id, true); assert.equal(c.most, 0); assert.ok(c.heard.length >= 1, 'but it is heard');
  }
  assert.ok(roll.cuvier > roll.seal && roll.seal > roll.blueshark, JSON.stringify(roll));
});
test('the hunter is felt as it goes by the window, not while it is still far off', () => {
  const g = rig({ floor: 1285, seed: 4 }), { rush, run } = g; toHunt(g); const at = []; rush.audio = { click() {}, brush: () => { const f = rush.kinds.sperm.items[0]; at.push(Math.hypot(f.x, f.y, f.z)); } };
  g.until(() => run.mode === 'hold', 1500); assert.equal(at.length, 1); assert.ok(at[0] < 14, `${at[0].toFixed(1)} m off`);
});
test('a pod is felt in the hand as one or two taps, not a rattle', () => {
  const buzz = []; const g = rig({ seed: 4 }); g.run.shake = (p) => buzz.push([g.run.t, p]); g.run.rush = g.rush;
  for (let i = 0; i < 9; i++) { g.rush.brushed = { k: 0.6, t: 0 }; g.run.mode === 'hold' && g.run.next(); g.tick(); }
  const n = buzz.filter(([, p]) => p === 14).length; assert.ok(n >= 1 && n <= 2, JSON.stringify(buzz));
});

test('what makes no rush of its own is left alone; a shoal patters once; and nothing is heard or felt after the cut to the camera outside, or once the dive is ended', () => {
  const count = (id, { climb = false, mid = () => {} } = {}) => {
    const g = sea({ ids: [id] }), n = { brush: 0, flurry: 0 }; g.rush.audio = { brush() { n.brush++; }, flurry() { n.flurry++; }, giant() {}, kindle() {}, swash() {} };
    g.rush.begin([{ id, u: 0, climb }], 3, 0, g.eye, g.s.y); for (let i = 0; i < 360; i++) { if (i === 20) mid(g.rush); g.run(1 / 60, -60); } return n;
  };
  assert.equal(count('phantom').brush, 0); assert.equal(count('viperfish').brush, 0); assert.equal(count('blue', { climb: true }).brush, 0);
  for (const id of ['hake', 'armhook', 'anchovy']) assert.equal(count(id).flurry, 1, id);
  for (const mid of [(r) => r.leave(), (r) => { r.quiet = true; }]) { assert.equal(count('cuvier', { mid }).brush, 0); assert.equal(count('baird', { mid }).brush, 0); }
  const g = sea({ ids: ['cuvier'] }); g.rush.begin([{ id: 'cuvier', u: 0 }], 3, 0, g.eye, g.s.y); for (let i = 0; i < 90 && !g.rush.gusts.length; i++) g.run(1 / 60, -60);
  assert.ok(g.rush.gusts.length); g.rush.leave(); for (let i = 0; i < 120; i++) { g.run(1 / 60, -60); assert.equal(g.rush.rock, 0); } assert.equal(g.rush.brushed, null);
});

test('the snow is told of the big ones going by, which way each is going, and of no more than four; and of nothing once they are gone', () => {
  for (const id of ['sealion', 'whitesided', 'blueshark', 'seal', 'cuvier', 'baird']) {
    const g = sea({ ids: [id] }); g.rush.begin([{ id, u: 0 }], 3, 0, g.eye, g.s.y); let most = 0, thick = 0;
    for (let i = 0; i < 60 * 8; i++) {
      const was = g.rush.kinds[id].items.map((f) => (f.on ? [f.x, f.y, f.z] : null)); g.run(1 / 60, -60); most = Math.max(most, g.rush.wakes.length);
      for (const w of g.rush.wakes) {
        thick = Math.max(thick, w.at.w); assert.ok([...w.at, ...w.way].every(Number.isFinite)); assert.ok(Math.abs(Math.hypot(w.way.x, w.way.y, w.way.z) - 1) < 1e-6);
        assert.ok(w.at.w >= 0 && w.at.w < PASSERS[id].len * 0.12 && w.way.w > 0);
      }
      const f = g.rush.kinds[id].items[0];      // it is drawn the way it goes
      if (f.on && was[0] && was[0][1] > -50 && f.y > -50 && PASSERS[id].form === 'escort' && g.rush.wakes.length) { const w = g.rush.wakes[0].way; assert.ok(w.y < -0.3, `${id} nose down`); if (Math.abs(f.x - was[0][0]) > 0.02) assert.equal(Math.sign(w.x), Math.sign(f.x - was[0][0]), id); }
    }
    assert.ok(most >= 1 && most <= 4, `${id}: ${most}`); assert.ok(thick > PASSERS[id].len * 0.05); assert.equal(g.rush.wakes.length, 0);
  }
  for (const id of ['hake', 'phantom', 'viperfish']) { const g = sea({ ids: [id] }); g.rush.begin([{ id, u: 0 }], 3, 0, g.eye, g.s.y); for (let i = 0; i < 240; i++) { g.run(1 / 60, -60); assert.equal(g.rush.wakes.length, 0, id); } }
  const read = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  for (const n of ['uWake', 'uWakeAt']) { assert.match(read('shaders.js'), new RegExp(`uniform vec4 ${n}\\[4\\]`)); assert.match(read('snow.js'), new RegExp(`${n}: \\{ value: \\[0, 1, 2, 3\\]`)); assert.match(read('main.js'), new RegExp(`su\\.${n}\\.value\\[i\\]`)); }
});
test('the hunter stirs no snow', () => { const g = rig({ floor: 1285, seed: 4 }); toHunt(g); g.until(() => { assert.equal(g.rush.wakes.length, 0); return g.run.mode === 'hold'; }, 1500); });

test('something big comes by as the sub leaves each seabed: in water its source puts it in, and the sharks nowhere else', () => {
  const floors = { wall: 441, clamfield: 902, container: 1281, whalefall: 2896 };
  assert.deepEqual(SITES.map((s) => visitorAt(s.id)), ['sixgill', 'sleeper', 'sleeper', 'cuvier']);
  for (const s of SITES) { const id = visitorAt(s.id), [lo, hi] = PASSERS[id].band; assert.ok(floors[s.id] <= hi && floors[s.id] - DROP.rise - 20 >= lo, s.id); assert.ok(SPECIES[id].passes.includes(s.id)); }
  for (const d of DIVES) assert.ok(!planRush(d).flat().some((e) => PASSERS[e.id].last), 'they are kept for the end');
});

// to the last stop on the seabed, and off it
const leaving = (opts) => { const g = rig(opts); while (!(g.run.move && g.run.move.home)) { g.run.next(); if (g.run.move && g.run.move.home) break; g.until(() => g.run.mode === 'hold'); } return g; };

test('a dive ends on the way up: out of the dark, straight at the window, and all of it by; then the card', () => {
  const g = leaving({ seed: 6 }), { run, rush } = g, p = new THREE.Vector3(), stops = run.stops.length, deep = run.depth, cards = g.said.length;
  assert.equal(g.ended.length, 0); assert.equal(run.mode, 'glide'); assert.equal(run.tap(0, 0), false, 'nothing to tap while the picture goes');
  g.until(() => rush.visiting);
  assert.equal(run.mode, 'fall'); assert.equal(run.cam, 'pilot'); assert.ok(run.iris > 0.99);
  assert.ok(Object.values(rush.kinds).every((k) => k.id === 'sixgill' || !k.items.some((f) => f.on)), 'nothing left over from the falls is out there with it');
  const f = rush.visiting, at = () => rush.at(f, p).distanceTo(g.camera.position), first = at(); let near = 99, dim = 1, time = 0, n = 0, faced = 0, last = -1e9;
  while (!g.ended.length && ++n < 600) {
    const y = g.sub.y; g.tick(); time += 1 / 60; assert.ok(g.sub.y >= y - 1e-9, 'up all the way');
    if (!f.on) continue;
    const d = at(), nose = rush.at(f, p, PASSERS.sixgill.len / 2).distanceTo(g.camera.position); near = Math.min(near, d); dim = Math.min(dim, run.iris);
    if (d > 6.5) { faced++; assert.ok(nose < d - 1.9, 'its face to the window'); }
    assert.ok(nose > 1.3, `it does not come through the glass (${nose.toFixed(2)})`);
    assert.ok(Math.abs(Math.atan2(Math.sin(f.h - last), Math.cos(f.h - last))) < 0.09 || last < -9, 'it turns, and does not snap round'); last = f.h;
  }
  assert.ok(first > 13 && near < 3.8 && faced > 60, `${first.toFixed(1)} ${near.toFixed(2)} ${faced}`); assert.ok(dim < 0.6, 'the lens stops down for it');
  assert.ok(time > 3.2 && time < DROP.home + 0.3, `${time.toFixed(2)} s`);
  assert.equal(g.ended.length, 1); assert.equal(g.ended[0].met, stops); assert.equal(g.ended[0].reached, true); assert.equal(run.iris, 1); assert.ok(g.ended[0].depth >= deep - 0.5); assert.equal(g.said.length, cards);
});

test('it can be photographed, and is counted with what went past; a late swipe goes to the card, and one too soon does not', () => {
  const g = leaving({ seed: 6 }), { run, rush } = g; g.until(() => run.move.t > 1.6);
  assert.equal(run.lure, '', 'not while it is far off'); g.until(() => run.lure); assert.equal(run.lure, 'tap the shark'); assert.ok(run.move.far < PASSERS.sixgill.len * DROP.close && run.move.t > 1.8 && run.move.t < 2.9, `${run.move.t}`); g.until(() => run.move.t > 2.9);
  const q = rush.at(rush.visiting, new THREE.Vector3(), 1).project(g.camera); assert.equal(run.tap(q.x, q.y), true);
  const hit = run.shoot({ camera: g.camera }); assert.equal(hit.id, 'sixgill'); run.shot(hit, 'thumb', true); assert.equal(run.lure, ''); assert.equal(g.cards.at(-1).title, SPECIES.sixgill.name);
  g.until(() => g.ended.length); assert.equal(g.ended[0].passed, 1); assert.equal(g.ended[0].caught, 0); assert.ok(g.ended[0].kinds.includes('sixgill'));
  const h = leaving({ seed: 6 }); h.until(() => h.run.mode === 'fall'); h.run.next(); assert.equal(h.ended.length, 0); h.until(() => h.run.move.t > DROP.homeAfter + 0.05); h.run.next(); assert.equal(h.ended.length, 1); h.run.next(); assert.equal(h.ended.length, 1);
  const k = leaving({ seed: 6, book: { species: { sixgill: {} } } }); k.until(() => k.run.move.t > 2); assert.equal(k.run.lure, '', 'known already: no prompt');
  k.until(() => k.run.move.t > 3); assert.equal(k.run.lure, '');
});

test('the sub turns its face to open water before it leaves, and not to the cliff it was looking at', () => {
  const g = rig({ seed: 6 }), { run, sub } = g; sub.yaw = 0; sub.y = -428;
  run.seabed = { height: (x, z) => (z < -1 ? -400 : -430) };      // a wall dead ahead
  const a = run.openWater(); assert.ok(Math.cos(a) < 0.3, `turned ${(a * 57.3).toFixed(0)} degrees`);
  run.seabed = { height: () => -430 }; assert.equal(run.openWater(), 0, 'and where it is all open, not at all');
});

test('the end card opens on the visitor, then the giants, then the rest as they were met', () => {
  const p = (id, n) => ({ id, thumb: id + n });
  const out = album([p('anchovy', 1), p('blue', 1), p('nettle', 1), p('risso', 1), p('anchovy', 2), p('sleeper', 1)], 'sleeper');
  assert.deepEqual(out.map((e) => e.thumb), ['sleeper1', 'blue1', 'risso1', 'anchovy2', 'nettle1']);
  assert.deepEqual(album([], 'sleeper'), []); assert.deepEqual(album([p('nettle', 1)], null).map((e) => e.id), ['nettle']);
});

test('one snatched from far off gives way to one from near, on the way up as with the hunter; and it can be taken though its kind was taken in a fall', () => {
  for (const before of [false, true]) {
    const g = leaving({ seed: 6 }), { run, rush } = g; g.until(() => run.move.t > 1); if (before) run.taken.add('sixgill');
    const tap = () => { const q = rush.at(rush.visiting, new THREE.Vector3(), 1).project(g.camera); return run.tap(Math.max(-0.9, Math.min(0.9, q.x)), q.y); }, take = (thumb) => run.shot(run.shoot({ camera: g.camera }), thumb, false);
    assert.equal(tap(), true, 'far off'); take('far'); assert.ok(run.move.shotAt > PASSERS.sixgill.len * DROP.close);
    g.tick(); assert.equal(tap(), false, 'no nearer: no second one'); assert.equal(run.lure, '');
    g.until(() => run.lure); assert.equal(run.lure, 'closer now: tap again'); g.until(() => run.move.t > 3);
    assert.equal(tap(), true, 'near'); take('near'); assert.equal(run.lure, ''); g.tick(); assert.equal(tap(), false);
    g.until(() => g.ended.length); assert.deepEqual(g.ended[0].photos.map((e) => [e.id, e.thumb]), [['sixgill', 'near']], 'one picture of it, the near one');
  }
});

test('the prompt goes when the animal does', () => {
  const g = leaving({ seed: 6 }), { run, rush } = g, p = new THREE.Vector3(); let told = 0, bare = 0;
  while (!g.ended.length) { g.tick(); if (!run.lure) continue; told++; const f = rush.visiting; if (!f || ![-0.5, -0.25, 0, 0.25, 0.5].some((a) => { rush.at(f, p, a * PASSERS.sixgill.len).project(g.camera); return p.z < 1 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1; })) bare++; }
  assert.ok(told > 60, `${told}`); assert.ok(bare <= 1, `${bare} frames of it over empty water`);
});
