// The quick dive: the plan of a dive, the fall, the lens, and one whole dive run with nothing drawn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import * as THREE from '../vendor/three.module.js';
import {
  DROP, FRAME, GLOWS, OPEN_WATER, Drop, planDrop, lensFor, chanceOf, gapAt, fallTime, ease, zoneAt, dropPoint, nextSite,
} from '../src/drop.js';
import { wheels, shareLine } from '../src/dropui.js';
import { SUB, createSub, carry, depthOf } from '../src/subphysics.js';
import { SITES } from '../src/sites.js';
import { SPECIES } from '../src/species.js';
import { Life, BED_IN_SIGHT } from '../src/life.js';
import { hiss, tail, Audio } from '../src/audio.js';

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} expected ${b} +/- ${tol}, got ${a}`);
// the same numbers every time (Park and Miller)
const dice = (seed = 7) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

test('a dive is planned from where the animals live: in order, in their own water, with room between, and the dark kept', () => {
  const all = Object.fromEntries(Object.keys(OPEN_WATER).map((id) => [id, 1]));
  for (const site of SITES) {
    const floor = site.targetDepth + 4, rand = dice(11 + site.targetDepth);
    let most = 0;
    for (let n = 0; n < 300; n++) {
      const stops = planDrop({ floor, seen: n % 2 ? all : {}, rand });
      most = Math.max(most, stops.length);
      assert.ok(stops.length >= 2, `${site.id}: a dive meets something`);
      let dark = 0;
      stops.forEach((st, i) => {
        const b = OPEN_WATER[st.id];
        assert.ok(b, `${st.id} is an animal of the open water`);
        assert.ok(st.depth >= b.lo && st.depth <= b.hi, `${site.id}: ${st.id} at ${st.depth} m is inside ${b.lo} to ${b.hi} m`);
        assert.ok(st.depth <= floor - DROP.clear + 1, `${st.id} at ${st.depth} m is clear of the seabed at ${floor}`);
        assert.equal(st.kind, st.kind === 'glow' ? 'glow' : st.id === 'lampfish' ? 'school' : 'swim');
        if (st.kind === 'glow') { dark++; assert.ok(GLOWS.includes(st.id) && st.depth >= 260, `${st.id} makes light, and is met where it is dark`); }
        if (i) assert.ok(st.depth - stops[i - 1].depth >= gapAt(stops[i - 1].depth) - 1, `${site.id}: ${stops[i - 1].depth} then ${st.depth} m is too close`);
      });
      assert.equal(dark, 1, `${site.id}: one meeting with the lamps off, every dive`);
      assert.ok(stops[0].depth >= DROP.first[0] - 1 && stops[0].depth <= DROP.first[1], `${site.id}: the first swipe finds something in daylight (${stops[0].depth} m)`);
    }
    assert.ok(most >= 4, `${site.id}: a full dive has several meetings (${most})`);
  }
  // dice that always come up at one end still make a dive
  for (const v of [0, 0.999999]) {
    const stops = planDrop({ floor: 900, rand: () => v });
    assert.ok(stops.length >= 1 && stops.every((s, i) => !i || s.depth > stops[i - 1].depth));
  }
  // the common turn up more than the rare, and what is in the logbook already less than what is not
  assert.ok(chanceOf(3, false) > chanceOf(0.45, false) && chanceOf(0.45, false) > chanceOf(0.45, true));
  assert.ok(chanceOf(0.45, true) >= 0.4 && chanceOf(9, false) === 1);
});

test('a fall is long enough to feel and never long enough to wait for; it starts and ends at rest', () => {
  let was = 0;
  for (let m = 0; m <= 3000; m += 7) {
    const t = fallTime(m);
    assert.ok(t >= DROP.fallMin && t <= DROP.fallMax);
    assert.ok(t >= was - 1e-12, 'a longer fall never takes less time');
    was = t;
  }
  assert.equal(fallTime(-400), fallTime(400));
  assert.ok(fallTime(20) < fallTime(400) && fallTime(2500) === DROP.fallMax);
  assert.equal(ease(0), 0); assert.equal(ease(1), 1); assert.equal(ease(-3), 0); assert.equal(ease(7), 1);
  for (let u = 0; u < 1; u += 0.01) {
    assert.ok(ease(u + 0.01) >= ease(u));
    near(ease(u) + ease(1 - u), 1, 1e-12, 'the same going in as coming out:');
  }
  assert.ok(ease(0.01) < 2e-5 && 1 - ease(0.99) < 2e-5, 'no speed at either end');
  assert.ok(ease(0.5) === 0.5 && (ease(0.51) - ease(0.49)) / 0.02 > 1.8, 'and fastest in the middle');
});

test('the lens closes on a small animal until it fills its share of the window, tall window or wide', () => {
  const share = (w, h, d, aspect, fov) => {
    const tall = 2 * d * Math.tan((fov * Math.PI) / 360);
    return [h / tall, w / (tall * aspect)];
  };
  for (const aspect of [0.46, 0.75, 1.78]) {
    for (const [w, h, d] of [[0.3, 0.5, 1.8], [0.08, 0.12, 1.3], [1.2, 0.9, 2.6], [0.4, 2.9, 2.7], [6, 2, 6.5]]) {
      const base = aspect < 1 ? 73.7 : 62, fov = lensFor(w, h, d, aspect, base);
      assert.ok(fov <= base && fov >= FRAME.tight, `never wider than the window nor closer than ${FRAME.tight} degrees: ${fov}`);
      const [sh, sw] = share(w, h, d, aspect, fov);
      if (fov < base && fov > FRAME.tight) near(Math.max(sh / FRAME.tall, sw / FRAME.wide), 1, 1e-9, 'it fills its share exactly:');
      if (fov > FRAME.tight) assert.ok(sh <= FRAME.tall + 1e-9 || fov === base, 'and is never cut off by the lens');
    }
  }
  assert.equal(lensFor(0.01, 0.01, 3, 1, 62), FRAME.tight);
  assert.equal(lensFor(50, 50, 2, 1, 62), 62);
  assert.ok(Number.isFinite(lensFor(0.3, 0.3, 0, 0.5, 70)), 'an animal on the glass is not a division by nothing');
});

test('the zones are called at the depths the sea changes at', () => {
  assert.equal(zoneAt(0), 'sunlight zone'); assert.equal(zoneAt(199.9), 'sunlight zone');
  assert.equal(zoneAt(200), 'twilight zone'); assert.equal(zoneAt(999), 'twilight zone');
  assert.equal(zoneAt(1000), 'midnight zone'); assert.equal(zoneAt(2891), 'midnight zone');
});

test('the sub comes down short of the thing the dive is for, on the side the long dive comes from, facing it', () => {
  for (const site of SITES) {
    const main = { x: 12, z: -7, r: 4.5 }, p = dropPoint(site, main);
    near(Math.hypot(p.x - main.x, p.z - main.z), main.r + DROP.back, 1e-9, `${site.id}: how far short:`);
    const sx = site.start.dx - main.x, sz = site.start.dz - main.z;
    assert.ok((p.x - main.x) * sx + (p.z - main.z) * sz > 0, 'on the side the dive starts from');
    // forward is (sin yaw, -cos yaw): it points at the target
    const d = Math.hypot(main.x - p.x, main.z - p.z);
    near(Math.sin(p.yaw), (main.x - p.x) / d, 1e-9); near(-Math.cos(p.yaw), (main.z - p.z) / d, 1e-9);
  }
  // the dives follow one another by depth, and round again
  const order = [...SITES].sort((a, b) => a.targetDepth - b.targetDepth);
  order.forEach((s, i) => assert.equal(nextSite(s).id, order[(i + 1) % order.length].id));
  assert.equal(nextSite(order[order.length - 1]).id, order[0].id);
});

test('carried, the sub goes where it is put: never through the seabed or out of the sea, and its speed is the move it made', () => {
  const env = { heightAt: (x) => -300 + x * 0.5 };
  const s = createSub(0, 0, 0);
  s.thrF = 1; s.thrY = 0.5; s.pitch = 0.2; s.roll = 0.1;
  carry(s, 0, -100, 0, 0.05, env);
  const t0 = s.t;
  carry(s, 4, -110, 3, 0.05, env);
  assert.deepEqual([s.x, s.y, s.z], [4, -110, 3]);
  near(s.vx, 80, 1e-9); near(s.vy, -200, 1e-9); near(s.vz, 60, 1e-9);
  assert.deepEqual([s.thrF, s.thrS, s.thrV, s.thrY, s.pitch, s.roll, s.yawRate], [0, 0, 0, 0, 0, 0, 0]);
  assert.ok(s.hover && !s.grounded && s.hoverY === -110);
  near(s.altitude, -110 - SUB.skid - (-298), 1e-9, 'height of the skids over the mud:');
  near(s.t - t0, 0.05, 1e-12); near(s.distance, 5, 1e-9);
  assert.equal(s.maxDepth, depthOf(s));
  carry(s, 4, -900, 3, 0.05, env);
  near(s.y, -298 + SUB.skid + 0.3, 1e-9, 'stopped clear of the mud:');
  carry(s, 4, 50, 3, 0.05, env);
  assert.equal(s.y, 0.4, 'and at the surface');
  assert.ok(s.maxDepth > 290, 'the deepest it has been is kept');
  carry(s, 5, -50, 3, 0, env);
  assert.ok([s.vx, s.vy, s.vz].every((v) => v === 0), 'no time, no speed, and nothing divided by it');
});

test('the depth gauge turns like a counter: a wheel stands still until the one below it goes from 9 to 0', () => {
  assert.deepEqual(wheels(0), [0, 0, 0, 0]);
  assert.deepEqual(wheels(200), [0, 0, 2, 0]);
  assert.deepEqual(wheels(2891), [1, 9, 8, 2]);
  assert.deepEqual(wheels(199.5).map((v) => +v.toFixed(6)), [9.5, 9.5, 1.5, 0]);
  assert.deepEqual(wheels(9.25).map((v) => +v.toFixed(6)), [9.25, 0.25, 0, 0]);
  assert.deepEqual(wheels(437.6).map((v) => +v.toFixed(6)), [7.6, 3, 4, 0], 'only the units wheel is between numbers');
  assert.deepEqual(wheels(-5), [0, 0, 0, 0]);
  for (let d = 0; d <= 3200; d += 13) {
    const w = wheels(d);
    assert.equal(w[0] + 10 * w[1] + 100 * w[2] + 1000 * w[3], d, `at rest on a whole metre it reads the depth: ${d}`);
  }
  for (let d = 0; d < 3200; d += 0.37) for (const v of wheels(d)) assert.ok(v >= 0 && v < 10.0000001);
});

// ---- one whole dive, with nothing drawn: a sub, a flat seabed, a sea that hands out animals ----
function rig({ floor = 430, rand = dice(3), book = { species: {} }, calm = false, auto = false, things = [['sponge', 3, 0.4], ['crab', -4, 0.15], ['sponge', 6, 0.4], ['featherstar', 9, 0.2], ['thorny', -8, 0.3], ['seapen', 12, 0.3]] } = {}) {
  const sub = createSub(0, 0, 0);
  const camera = new THREE.PerspectiveCamera(60, 0.46, 0.05, 200);
  const env = { heightAt: () => -floor }, seabed = { height: () => -floor };
  const swimmers = [];
  const life = {
    swimmers, school: null,
    jelly: () => ({ d: { scale: [1, 1], speed: 0.03, r: 0.3 }, geo: { boundingBox: new THREE.Box3(new THREE.Vector3(-0.2, -1, -0.2), new THREE.Vector3(0.2, 0.2, 0.2)) } }),
    place(id, x, y, z, sc) {
      const mesh = { position: new THREE.Vector3(x, y, z), rotation: new THREE.Euler(), material: { uniforms: { uPhase: { value: 0 } } } };
      swimmers.push({ id, mesh, dir: new THREE.Vector3(0, 1, 0), speed: 0, r: 0.3 * sc, flash: 0 });
      return mesh;
    },
    each(see) { things.forEach(([id, off, r], i) => see(id, 9 + off, -floor, i % 2 ? off : -off, r)); },
  };
  const targets = { main: { id: 'wall', x: 9, y: -floor + 2, z: 0, r: 5 }, each() {} };
  const mission = { def: { special: ['featherstar'] }, cool: 0, shoot() { if (this.cool > 0) return undefined; this.cool = 1.1; return null; } };
  const ended = [], buzz = [], said = [], counts = { left: 0 };
  const ui = { begin() {}, caption(c) { said.push(c); }, mark() {}, frame() {}, leave() { counts.left++; }, banner(t) { said.push({ banner: t }); }, miss(t) { said.push({ miss: t }); }, card(c) { said.push({ card: c }); } };
  const site = SITES[0];
  const run = new Drop({ site, sub, seabed, life, targets, mission, camera, audio: null, env, ui, book, rand, shake: (p) => buzz.push(p), onEnd: (sum) => ended.push(sum), calm, auto });
  const tick = (dt = 1 / 30) => {
    // the pilot's eyes: at the sub, looking the way it points (forward is (sin yaw, -cos yaw))
    camera.position.set(sub.x, sub.y, sub.z); camera.rotation.set(0, -sub.yaw, 0); camera.updateMatrixWorld(true);
    mission.cool = Math.max(0, mission.cool - dt);
    run.step(dt);
    for (const s of swimmers) s.flash = Math.max(0, s.flash - dt * 0.7);
  };
  const settle = (max = 400) => { let n = 0; do tick(); while (run.mode !== 'hold' && run.mode !== 'end' && ++n < max); assert.ok(n < max, 'the move ends'); };
  return { run, sub, camera, life, mission, ended, buzz, said, counts, tick, settle, book };
}

test('a quick dive, start to seabed: each swipe is one fall to the next meeting, and the sub stops where the plan says', () => {
  const g = rig(), { run, sub } = g;
  assert.equal(run.mode, 'hold'); assert.equal(run.stop, null); assert.equal(sub.lights, 0);
  assert.equal(g.said[0].hint, 'swipe up to dive');
  const open = run.stops.length - 1;
  assert.equal(run.stops[open].kind, 'floor');
  near(run.stops[open].depth, 430 - SUB.skid - DROP.hover, 0.5, 'the last stop is a hover over the mud:');
  let lampsOnAt = null, t = 0;
  for (let i = 0; i <= open; i++) {
    assert.equal(run.next(), true);
    assert.equal(run.mode, 'fall');
    assert.equal(run.tap(), false, 'no photograph in a fall');
    let n = 0, peak = 0;
    do { g.tick(); t += 1 / 30; n++; peak = Math.max(peak, Math.abs(sub.vy)); if (lampsOnAt === null && sub.lights > 0) lampsOnAt = depthOf(sub); } while (run.mode === 'fall' && n < 400);
    assert.equal(run.mode, 'hold'); assert.equal(run.i, i);
    near(depthOf(sub), run.stops[i].depth, 0.01, `stop ${i}:`);
    near(sub.vy, 0, 0.2, 'at rest:');
    assert.ok(n / 30 >= DROP.fallMin - 0.05 && n / 30 <= DROP.fallMax + 0.1, `a fall of ${n / 30} s`);
    assert.ok(peak > 1, 'and it did fall');
    const st = run.stops[i];
    if (st.kind === 'swim' || st.kind === 'glow') {
      assert.equal(run.hero.id, st.id);
      const p = run.hero.at(new THREE.Vector3());
      // dead ahead of the window, about level with it
      near(Math.hypot(p.x - sub.x, p.z - sub.z), 2.2, 2.6, 'in front of the glass:');
      near(p.y, sub.y, 0.3, 'level with the eye:');
      assert.ok((p.x - sub.x) * Math.sin(sub.yaw) - (p.z - sub.z) * Math.cos(sub.yaw) > 1, 'ahead, not astern');
    }
    for (let k = 0; k < 8; k++) g.tick();      // the lamps follow the depth while the sub sits there
    assert.equal(sub.lights > 0, depthOf(sub) > DROP.lampsBelow && st.kind !== 'glow', `lamps at ${st.depth} m (${st.kind})`);
  }
  assert.ok(lampsOnAt > DROP.lampsBelow - 1 && lampsOnAt < 200, `the lamps came on by themselves in the dusk (${lampsOnAt} m)`);
  assert.ok(sub.mbt < 0.05, 'the tanks have flooded on the way');
  assert.equal(sub.descentWeights, 0, 'and the weights were dropped near the bottom');
  assert.equal(run.cam, 'still', 'on the seabed the picture is the outside camera\'s');
  // down: the things within reach are lined up, the special one first, one of each kind
  const close = run.stops.slice(open + 1);
  assert.ok(close.length >= 1 && close.length <= DROP.closeStops);
  assert.equal(close[0].id, 'featherstar');
  assert.equal(new Set(close.map((c) => c.id)).size, close.length);
  for (const c of close) {
    assert.equal(c.kind, 'close');
    assert.ok(c.pose.y >= -430 + SUB.skid + 0.4 && c.pose.y < -430 + SUB.skid + 2.5, 'low over the mud, not in it');
    assert.ok(Math.hypot(c.subject.x - c.pose.x, c.subject.z - c.pose.z) < 8);
  }
  for (const c of close) { assert.equal(run.next(), true); assert.equal(run.mode, 'glide'); g.settle(); assert.equal(run.hero.id, c.id); near(sub.x, c.pose.x, 0.01); near(sub.z, c.pose.z, 0.01); }
  assert.equal(g.ended.length, 0);
  assert.equal(run.next(), true, 'one more swipe ends the dive');
  assert.equal(g.ended.length, 1); assert.equal(run.mode, 'end');
  assert.equal(run.next(), false); assert.equal(run.tap(), false);
  run.finish();
  assert.equal(g.ended.length, 1, 'ended once');
  const sum = g.ended[0];
  assert.equal(sum.met, run.stops.length); assert.equal(sum.caught, 0); assert.equal(sum.next.id, nextSite(SITES[0]).id);
  assert.equal(sum.reached, true, 'it got to the seabed');
  assert.ok(sum.depth >= 426 && sum.of === Object.keys(SPECIES).length);
});

test('a swipe made in mid-fall is kept, and a touch in the dark lights the animal and opens the shutter on it', () => {
  const g = rig({ rand: dice(5) }), { run } = g;
  run.next();
  g.tick(); g.tick();
  assert.equal(run.next(), false, 'not yet');
  assert.ok(run.queued);
  let n = 0;
  while (run.i < 0 && n++ < 400) g.tick();
  assert.equal(run.i, 0);
  assert.equal(run.mode, 'fall', 'it went straight on');
  g.settle();
  assert.equal(run.i, 1); assert.ok(!run.queued);

  // on to the meeting in the dark
  assert.ok(run.stops.some((st) => st.kind === 'glow'), 'this dive has its meeting in the dark');
  for (let k = 0; run.stop.kind !== 'glow' && k < run.stops.length; k++) { run.next(); g.settle(); }
  assert.equal(run.stop.kind, 'glow');
  for (let k = 0; k < 6; k++) g.tick();
  const sw = run.hero.sw;
  assert.ok(run.ownLight); assert.equal(g.sub.lights, 0, 'lamps off for it');
  assert.equal(sw.calm, true, 'and it keeps dark until it is touched');
  assert.equal(run.heroHit({ camera: g.camera, lampLevel: 0 }), null, 'nothing to photograph in the dark');
  assert.equal(g.said[g.said.length - 1].hint, 'tap the dark');
  assert.equal(run.tap(), false, 'the touch is not itself the photograph');
  assert.equal(sw.flash, 1); assert.equal(sw.calm, false); assert.equal(run.pokes, 1);
  assert.equal(g.said[g.said.length - 1].title, SPECIES[run.stop.id].name, 'now it is named');
  assert.ok(!run.fire);
  n = 0;
  while (!run.fire && n++ < 30) g.tick();
  near(n / 30, DROP.expose, 0.07, 'the shutter opens when the light is at its height:');
  const hit = run.heroHit({ camera: g.camera, lampLevel: 0 });
  assert.equal(hit && hit.id, run.stop.id, 'by its own light it can be taken');
  // the camera fires: main.js asks shoot(), then tells shot()
  run.fire = false;
  const took = run.shoot({ camera: g.camera, lampLevel: 0 });
  assert.equal(took.id, run.stop.id);
  assert.equal(run.shoot({ camera: g.camera, lampLevel: 0 }), undefined, 'the camera is still winding on: no second frame yet');
  run.shot(took, 'data:', true);
  assert.ok(run.stop.shot); assert.equal(run.shots, 1); assert.deepEqual([...run.taken], [run.stop.id]);
  assert.equal(g.said[g.said.length - 1].card.note, 'Taken by its own light');
  // touched again it flashes again, but the picture is taken already
  run.tap();
  for (let k = 0; k < 20; k++) g.tick();
  assert.ok(!run.fire, 'one picture of it is enough');
  // left alone it goes on flashing, with a breath of dark between
  let lit = 0, darkRuns = 0, was = true;
  for (let k = 0; k < 300; k++) { g.tick(); const on = sw.flash > 0; if (on) lit++; if (!on && was) darkRuns++; was = on; }
  assert.ok(lit > 150 && darkRuns >= 2, `it keeps flashing (${lit} lit ticks, ${darkRuns} rests)`);
  // and when the sub leaves, it is let alone
  run.next();
  assert.equal(run.hero, null); assert.equal(run.pokes, 0); assert.equal(run.expose, 0);
  assert.equal(sw.calm, false);
});

test('a photograph in the light is the animal the sub came to see; a miss says why; the dive can be ended from anywhere', () => {
  const g = rig({ rand: dice(9) }), { run } = g;
  run.next(); g.settle();
  for (let k = 0; k < 12; k++) g.tick();
  const st = run.stop;
  assert.equal(st.kind, 'swim'); assert.ok(st.depth < 90, 'in daylight');
  assert.equal(run.tap(), true, 'a tap is the camera');
  const hit = run.shoot({ camera: g.camera, lampLevel: 0 });
  assert.equal(hit.id, st.id);
  near(hit.d, g.camera.position.distanceTo(run.hero.pos(new THREE.Vector3())), 1e-9);
  run.shot(hit, 'data:', true);
  assert.deepEqual(g.buzz[g.buzz.length - 1], [14, 40, 22], 'a new kind is felt in the hand');
  assert.equal(g.said[g.said.length - 1].card.title, SPECIES[st.id].name);
  run.shot(null);
  assert.equal(g.said[g.said.length - 1].miss, 'Nothing in the frame');
  assert.equal(run.shots, 1, 'a miss is not counted');
  assert.equal(g.mission.cool, 0, 'and winds no film on: the next touch can take its picture at once');
  // ended in the middle of a fall, from the pause sheet
  run.next(); g.tick(); g.tick();
  run.next();      // (and a second swipe waiting its turn)
  const lens = run.view(60);
  assert.ok(lens > 60, 'the view opens out in a fall');
  run.finish();
  assert.equal(g.ended.length, 1);
  assert.equal(g.ended[0].caught, 1); assert.deepEqual(g.ended[0].kinds, [st.id]); assert.deepEqual(g.ended[0].fresh, [st.id]);
  assert.equal(g.ended[0].reached, false, 'it did not get to the seabed, and is not said to have');
  assert.equal(g.ended[0].met, 1, 'only what it had come to is counted');
  assert.equal(run.next(), false);
  // the sub stops where it was: nothing arrives behind the end card
  const at = depthOf(g.sub), said = g.said.length, buzzed = g.buzz.length;
  for (let k = 0; k < 200; k++) g.tick();
  assert.equal(run.mode, 'end'); assert.equal(run.i, 0); assert.equal(run.move, null); assert.equal(run.hero, null);
  near(depthOf(g.sub), at, 0.01, 'held where the dive was ended:');
  near(g.sub.vy, 0, 1e-9);
  assert.equal(g.said.length, said, 'nothing more is said'); assert.equal(g.buzz.length, buzzed);
  assert.ok(run.streak < 0.01, 'and the snow has stopped streaking');

  // a player who has asked for less motion: the fall is the same fall, without the rush
  const c = rig({ rand: dice(9), calm: true });
  c.run.next();
  let most = 0;
  for (let k = 0; k < 400 && c.run.mode === 'fall'; k++) { assert.equal(c.run.view(60), 60, 'the view does not open out'); c.tick(); most = Math.max(most, c.run.streak); }
  assert.equal(c.run.mode, 'hold'); assert.equal(most, 0, 'no streaked snow');
  near(depthOf(c.sub), c.run.stops[0].depth, 0.01);
});

test('a dive that opens by itself shows the surface for a moment and goes under unasked; one that does not waits to be swiped', () => {
  // asked to wait (as a player who wants less motion is): nothing moves until the swipe
  const w = rig();
  assert.equal(w.said[0].hint, 'swipe up to dive');
  for (let k = 0; k < 300; k++) w.tick();
  assert.equal(w.run.i, -1); assert.equal(w.run.mode, 'hold'); assert.ok(depthOf(w.sub) < 2, 'still at the surface ten seconds on');

  // opening by itself
  const g = rig({ auto: true }), { run } = g;
  assert.equal(g.said[0].title, SITES[0].name); assert.equal(g.said[0].hint, '', 'there is nothing to be told: it is about to go');
  assert.ok(DROP.lead >= 0.3 && DROP.lead <= 1.5, 'long enough to see the surface, not long enough to wonder what to do');
  let n = 0;
  while (run.mode === 'hold' && n < 200) { g.tick(); n++; }
  near(n / 30, DROP.lead, 0.07, 'it goes under when the moment is up:');
  assert.ok(DROP.first[1] <= 20, 'and the first animal is not far down: the opening fall is a short one');
  assert.equal(run.mode, 'fall'); assert.equal(run.i, -1);
  assert.equal(g.counts.left, 0, 'the name of the place stays on the glass through this one fall');
  g.settle();
  assert.equal(run.mode, 'hold'); assert.equal(run.i, 0); near(depthOf(g.sub), run.stops[0].depth, 0.01);
  assert.equal(g.said[g.said.length - 1].hint, run.stops[0].kind === 'glow' ? 'tap the dark' : 'tap to photograph', 'the first thing asked for is a touch');
  for (let k = 0; k < 300; k++) g.tick();
  assert.equal(run.i, 0, 'and only the first fall is its own: after that it waits');
  run.next();
  assert.equal(g.counts.left, 1, 'a swiped fall clears the glass as before');

  // a thumb that is quicker than the moment hurries it, and that is all: one fall, the name still up
  for (const how of ['next', 'tap']) {
    const q = rig({ auto: true });
    for (let k = 0; k < 3; k++) q.tick();
    assert.equal(q.run.mode, 'hold');
    assert.equal(q.run[how](), how === 'next', `${how}: a swipe says it went, a touch says there is no picture to take`);
    assert.equal(q.run.mode, 'fall', `${how} at the surface is taken to mean go`); assert.equal(q.counts.left, 0);
    q.settle();
    assert.equal(q.run.i, 0);
    for (let k = 0; k < 100; k++) q.tick();
    assert.equal(q.run.i, 0, 'and the moment, cut short, does not then send it down again'); assert.equal(q.run.mode, 'hold');
  }

  // a swipe made while it is going under is not kept: it would carry the sub straight by the first animal
  for (const start of ['itself', 'swipe']) {
    const f = rig({ auto: true });
    if (start === 'swipe') { f.tick(); f.run.next(); } else while (f.run.mode === 'hold') f.tick();
    for (let k = 0; k < 6; k++) f.tick();
    assert.equal(f.run.mode, 'fall');
    assert.equal(f.run.next(), false); assert.equal(f.run.queued, false, `opened by ${start}: the early swipe is let go`);
    f.settle();
    assert.equal(f.run.i, 0, 'it stops at the first animal'); assert.equal(f.run.mode, 'hold');
    // from there on a fast thumb is kept, as it always was
    f.run.next(); f.tick(); f.tick();
    assert.equal(f.run.next(), false); assert.equal(f.run.queued, true);
    f.settle(); f.settle();
    assert.equal(f.run.i, 2);
  }

  // a dive that waits: a touch at the surface starts it too (it used to photograph empty water), the name
  // clears as for any swiped fall, and a swipe in that fall is a fast thumb's, kept
  const t = rig();
  assert.equal(t.run.tap(), false, 'no picture'); assert.equal(t.run.mode, 'fall'); assert.equal(t.counts.left, 1);
  assert.equal(t.mission.cool, 0, 'the camera was not fired');
  t.tick(); t.tick();
  t.run.next(); assert.equal(t.run.queued, true);
  t.settle(); t.settle();
  assert.equal(t.run.i, 1);

  // ended before the moment was up: it does not go under behind the end card
  const e = rig({ auto: true });
  e.tick(); e.run.finish();
  for (let k = 0; k < 100; k++) e.tick();
  assert.equal(e.run.mode, 'end'); assert.equal(e.run.move, null); assert.ok(depthOf(e.sub) < 2);

  // the page opens a quick dive this way unless less motion is asked for (or a check asks it to wait)
  assert.match(readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'), /auto: !calm && params\.get\('auto'\) !== '0'/);
});

test('on a steep face the sub comes at a thing from open water, bows to the rock; on level ground it goes straight in', () => {
  const { run } = rig();
  const fwd = (yaw) => [Math.sin(yaw), -Math.cos(yaw)];
  // a face rising to the east at about 58 degrees, and a crab on it
  const slope = 1.6, h = (x) => -430 + slope * x, l = Math.hypot(1, slope);
  run.seabed = { height: (x) => h(x), normal: (x, z, out) => { out[0] = -slope / l; out[1] = 1 / l; out[2] = 0; return out; } };
  run.env = { heightAt: (x) => h(x) };
  const j = { id: 'crab', x: 5, y: h(5), z: 0, r: 0.3 };
  for (const [px, pz] of [[14, 0], [5, -9], [5, 9], [-6, 3]]) {      // from above it on the face, from either side along it, from open water
    const p = run.poseFor(j, px, pz);
    assert.ok(p, `a place to sit, coming from ${px}, ${pz}`);
    const [fx, fz] = fwd(p.yaw);
    assert.ok(fx > 0.7 && Math.abs(fz) < 0.72, `bows to the rock (${fx.toFixed(2)}, ${fz.toFixed(2)})`);
    assert.ok(p.x < j.x - 1, `out over open water, not up on the face (${p.x.toFixed(1)})`);
    assert.ok(p.y > j.y && p.y - j.y < 3, `about level with it, not metres above (${(p.y - j.y).toFixed(1)} m)`);
    assert.ok(p.y - h(p.x) > SUB.skid + 0.4, 'clear of the rock under it');
    // the lens is within a few metres, above the thing, with open water between
    const cx = p.x + fx * -run.still.z - fz * run.still.x, cz = p.z + fz * -run.still.z + fx * run.still.x, cy = p.y + run.still.y;
    assert.ok(Math.hypot(cx - j.x, cz - j.z) < 3.6 && cy > j.y + j.r * 0.5 + 0.2, 'close, and looking down a little');
    assert.ok(run.sees(cx, cy, cz, j.x, j.y + j.r * 0.5, j.z));
  }
  // the same crab on level ground, with or without a seabed that can say which way it faces
  for (const normal of [undefined, (x, z, out) => { out[0] = 0; out[1] = 1; out[2] = 0; return out; }]) {
    run.seabed = { height: () => -430, normal }; run.env = { heightAt: () => -430 };
    const k = { id: 'crab', x: 5, y: -430, z: 0, r: 0.3 };
    for (const [px, pz] of [[14, 0], [5, -9], [-6, 3]]) {
      const p = run.poseFor(k, px, pz), [fx, fz] = fwd(p.yaw), d = Math.hypot(k.x - px, k.z - pz);
      near(fx, (k.x - px) / d, 1e-9, 'straight in:'); near(fz, (k.z - pz) / d, 1e-9);
      assert.ok(p.y - -430 < SUB.skid + 0.5, 'as low as it may hover');
    }
  }
  // a gentle slope is not a face
  const g = 0.3, lg = Math.hypot(1, g);
  run.seabed = { height: (x) => -430 + g * x, normal: (x, z, out) => { out[0] = -g / lg; out[1] = 1 / lg; out[2] = 0; return out; } };
  run.env = { heightAt: (x) => -430 + g * x };
  const p = run.poseFor({ id: 'crab', x: 5, y: -430 + g * 5, z: 0, r: 0.3 }, 5, -9);
  near(fwd(p.yaw)[1], 1, 1e-9, 'it comes along it as it was going:');
});

test('what is passed on about a dive is one plain line and the page\'s own address: nothing about who dived', () => {
  const line = shareLine({ depth: 2896, caught: 11, met: 12 });
  assert.equal(line, 'Marine Snow: 2,896 m down in Monterey Canyon, 11 of 12 photographed.');
  const ui = readFileSync(path.join(SRC, 'dropui.js'), 'utf8');
  const pass = ui.slice(ui.indexOf('async function pass(sum)'), ui.indexOf('export class DropUi'));
  assert.match(pass, /const url = location\.origin \+ location\.pathname, text = shareLine\(sum\);/, 'the address without its query');
  assert.ok(!/location\.(href|search|hash)|document\.cookie|localStorage|fetch\(|XMLHttpRequest|sendBeacon/.test(ui), 'and nothing else leaves the page');
  // (both modules were loaded above with no page at all: neither touches one until it is used)
});

test('the seabed is not drawn from far above it, the animals of a dive are made before it starts, and none is made in mid-fall', () => {
  const bed = (steep) => ({ _o: {}, sample(x) { const o = this._o; o.h = -430 + (x > 0 ? x * steep : 0); o.rock = 1; o.slope = x > 0 ? steep : 0; return o; }, height(x, z) { return this.sample(x, z).h; },
    normal(x, z, out) { const g = x > 0 ? steep : 0, l = Math.hypot(1, g); out[0] = -g / l; out[1] = 1 / l; out[2] = 0; return out; } });
  const make = (steep) => {
    const scene = new THREE.Scene(), post = new THREE.Scene();
    const life = new Life(scene, post, bed(steep), { id: 'wall', lon: -121.9 }, { main: { x: 0, z: 0 }, blocked: () => false });
    for (let cx = -3; cx < 3; cx++) for (let cz = -3; cz < 3; cz++) life.addChunk({ cx, cz, key: `${cx},${cz}` });
    life.dirty = true;
    return { life, scene, post };
  };
  const still = new THREE.Vector3(), at = (x, y) => new THREE.Vector3(x, y, 0);

  // level ground 430 m down
  const { life, post } = make(0);
  for (let k = 0; k < 3; k++) { life.update(1 / 30, at(-20, -5), still, 0); assert.equal(life.group.visible, true, 'the first frames draw it wherever the sub is: the card has it before the dive is seen'); }
  const drawn = life.benthic.reduce((n, b) => n + b.mesh.count, 0);
  assert.ok(drawn > 20, `there are animals under the sub (${drawn})`);
  assert.ok(life.top > -430.5 && life.top < -425, `the highest of them is on the seabed (${life.top})`);
  for (const [y, seen] of [[-5, false], [-200, false], [-430 + BED_IN_SIGHT + 12, false], [-430 + BED_IN_SIGHT - 12, true], [-425, true]]) {
    life.update(1 / 30, at(-20, y), still, 0);
    assert.equal(life.group.visible, seen, `${-430 - y} m above the seabed`);
  }
  assert.equal(life.benthic.reduce((n, b) => n + b.mesh.count, 0), drawn, 'hidden, not thrown away: it is there the moment the sub is near');

  // beside a cliff: the ground under the sub is far below, the face and what grows on it are level with the window
  const cliff = make(3).life;
  for (let k = 0; k < 4; k++) cliff.update(1 / 30, at(-6, -300), still, 0);
  assert.ok(-300 - cliff.seabed.height(-6, 0) > BED_IN_SIGHT, 'the ground under the sub is out of sight');
  assert.ok(cliff.top > -300 - BED_IN_SIGHT, `but the face has animals near its own height (${cliff.top})`);
  assert.equal(cliff.group.visible, true, 'and they are drawn');

  // the animals a dive is going to meet
  life.ready([]);
  assert.equal(life.keeper, null);
  assert.ok(!life.jellyGeo.praya && !life.jellyGeo.comb, 'the rare ones are not made until they are wanted');
  life.ready(['nettle', 'praya']);
  assert.ok(life.jellyGeo.nettle && life.jellyGeo.praya, 'asked for, they are made at once');
  assert.ok(life.keeper && post.children.includes(life.keeper), 'one is kept in the scene, for the program that draws them all');
  assert.equal(life.keeper.material.type, 'ShaderMaterial');
  const kept = life.keeper;
  life.ready(['comb']);
  assert.equal(life.keeper, kept, 'one is enough'); assert.ok(life.jellyGeo.comb);
  life.update(1 / 30, at(-20, -5), still, 0);
  assert.equal(life.keeper.visible, false, 'never shown once the dive is seen');
  assert.equal(life.swimmers.includes(life.keeper), false);
  // a fall through water where other kinds live: nothing is built on the way
  const built = Object.keys(life.jellyGeo).length;
  const down = new THREE.Vector3(0, -30, 0);
  for (let k = 0; k < 400; k++) life.update(1 / 30, at(-20, -300 - k * 0.2), down, 0);
  assert.equal(Object.keys(life.jellyGeo).length, built, 'no shape is made while the sub is falling');
  // at rest in the same water they turn up
  for (let k = 0; k < 400; k++) life.update(1 / 30, at(-20, -380), still, 0);
  assert.ok(Object.keys(life.jellyGeo).length > built, 'and at rest they are');
  assert.ok(life.swimmers.length > 0);
  life.dispose();
  assert.equal(life.keeper, null); assert.equal(post.children.length, 0, 'nothing is left in the water');
});

test('the noise the sounds are made of is worked out ahead: the right length, never loud enough to clip, and a tail that dies away', () => {
  for (const rate of [44100, 48000]) {
    const h = hiss(rate);
    assert.equal(h.length, rate * 2);
    let peak = 0, sum = 0;
    for (const v of h) { peak = Math.max(peak, Math.abs(v)); sum += v; }
    // (the hiss is made of chance: its loudest sample is about 1.2, and passed 1.5 once in two thousand runs of this
    // test, failing it for no fault. 2 is what it would pass once in thousands of millions.)
    assert.ok(peak > 0.3 && peak < 2, `the hiss is a hiss (${peak})`);
    assert.ok(Math.abs(sum / h.length) < 0.05, 'with no lean to one side');
    const t = tail(rate), n = t.length;
    assert.equal(n, Math.floor(rate * 3.2));
    const loud = (a, b) => { let s = 0; for (let i = Math.floor(a * n); i < Math.floor(b * n); i++) s += t[i] * t[i]; return Math.sqrt(s / Math.floor((b - a) * n)); };
    assert.ok(loud(0, 0.02) > 0.5, 'it starts at full strength');
    assert.ok(loud(0.24, 0.26) < loud(0, 0.02) * 0.5 && loud(0.49, 0.51) < loud(0.24, 0.26) * 0.4 && loud(0.74, 0.76) < loud(0.49, 0.51) * 0.2, 'and falls away faster than a straight line');
    assert.ok(Math.abs(t[n - 1]) < 1e-4, 'to nothing');
    // the fade is the curve it always was: at any point, as loud as (1 - i/n) to the power 3.2 says
    for (const u of [0.1, 0.3, 0.6]) near(loud(u - 0.01, u + 0.01) / (Math.pow(1 - u, 3.2) / Math.sqrt(3)), 1, 0.12, `the tail at ${u}:`);
    assert.ok(t.every(Number.isFinite) && h.every(Number.isFinite));
  }
  assert.notDeepEqual(Array.from(tail(8000).slice(0, 8)), Array.from(tail(8000).slice(0, 8)), 'left and right are not the same noise');
  // nothing is set going on a clock that is not running: a phone keeps the sound stopped until it is touched, and
  // the sub now goes under before that
  const audio = readFileSync(new URL('../src/audio.js', import.meta.url), 'utf8');
  for (const name of ['tone', 'burst', 'vent']) assert.match(audio, new RegExp(`\\n  ${name}\\([^)]*\\) \\{\\s*if \\(!this\\.live\\) return;`), `${name} waits for the sound to be running`);
  // and letting go of an engine nobody has been allowed to start does not pass for starting it: a dive that goes
  // under by itself lets go of it a third of a second before its first sounds are asked for
  const engine = (clock, state = 'suspended') => {
    const a = new Audio(), asked = { resume: 0, suspend: 0 };
    a.ctx = { state, currentTime: clock, resume() { asked.resume++; return new Promise(() => {}); }, suspend() { asked.suspend++; } };
    a.ready = true;
    return { a, asked };
  };
  const fresh = engine(0);
  fresh.a.suspend(true); assert.equal(fresh.asked.suspend, 1);
  fresh.a.suspend(false);
  assert.equal(fresh.asked.resume, 1, 'it is asked to run, in case the browser will let it');
  assert.equal(fresh.a.live, false, 'but a clock at nought is not about to run: nothing is set going on it');
  fresh.a.start();
  assert.equal(fresh.a.live, true, 'a touch is what makes it about to run');
  clearTimeout(fresh.a.wakeT);
  const used = engine(12.5);
  used.a.suspend(true); used.a.suspend(false);
  assert.equal(used.a.live, true, 'one that has run before is as good as running the moment it is let go');
  clearTimeout(used.a.wakeT);
  const none = new Audio();
  none.suspend(false); none.suspend(true);        // no engine at all (the browser has none): nothing to do, nothing thrown
});
