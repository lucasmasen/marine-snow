// The quick dive: the plan of a dive, the fall, the lens, and one whole dive run with nothing drawn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import * as THREE from '../vendor/three.module.js';
import {
  DROP, FRAME, GLOWS, OPEN_WATER, Drop, planDrop, lensFor, middleOf, outlineOf, easeLens, headRate, headTurn, CUT, chanceOf, gapAt, fallTime, ease, zoneAt, dropPoint, nextSite,
} from '../src/drop.js';
import { wheels, shareLine } from '../src/dropui.js';
import { SUB, createSub, carry, depthOf } from '../src/subphysics.js';
import { SITES } from '../src/sites.js';
import { printAim, peekTurn, PEEK } from '../src/camera.js';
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
function rig({ floor = 430, rand = dice(3), book = { species: {} }, calm = false, auto = false, things = [['sponge', 3, 0.4], ['crab', -4, 0.15], ['sponge', 6, 0.4], ['featherstar', 9, 0.2], ['thorny', -8, 0.3], ['seapen', 12, 0.3]], wreck = [], special = ['featherstar'] } = {}) {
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
    each(see) { things.forEach(([id, off, r, more], i) => see(id, 9 + off, -floor, i % 2 ? off : -off, r, more)); },
    moved: [], put(it) { this.moved.push(it); },
    outline: (it) => (it && it.box ? { box: it.box, mid: it.mid, up: it.up } : null),
  };
  const targets = { main: { id: 'wall', x: 9, y: -floor + 2, z: 0, r: 5 }, each(see) { for (const s of wreck) see(s.id, s.x, s.y, s.z, s.r, s); } };
  const mission = { def: { special }, cool: 0, shoot() { if (this.cool > 0) return undefined; this.cool = 1.1; return null; } };
  const ended = [], buzz = [], said = [], counts = { left: 0 };
  const ui = { begin() {}, caption(c) { said.push(c); }, mark() {}, frame() {}, hush() {}, leave() { counts.left++; }, banner(t) { said.push({ banner: t }); }, miss(t) { said.push({ miss: t }); }, card(c) { said.push({ card: c }); } };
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
    // (played DROP.pace times as fast as it is planned: the plan's seconds are not the player's)
    const pace = run.stops[i].kind === 'floor' ? 1 : DROP.pace;      // (the landing keeps the pace it was planned at)
    assert.ok(n / 30 >= DROP.fallMin / pace - 0.05 && n / 30 <= DROP.fallMax / pace + 0.15, `a fall of ${n / 30} s`);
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

test('on the seabed the picture is of the animal: framed by its own size and not by the room given to aim at it, through a lens that closes down further than the eye', () => {
  const main = readFileSync(path.join(SRC, 'main.js'), 'utf8');
  // the lens: the outside camera's closes down past what the pilot's eyes do, and never past its own prints
  assert.ok(FRAME.zoom < FRAME.tight);
  assert.equal(lensFor(0.01, 0.01, 3, 1, 62), FRAME.tight, 'the eye at the window is as it was');
  assert.equal(lensFor(0.01, 0.01, 3, 1, 62, FRAME.zoom), FRAME.zoom);
  assert.equal(lensFor(50, 50, 2, 1, 62, FRAME.zoom), 62);
  assert.match(main, /const t = Math\.min\(0\.5, Math\.max\(0\.035, r \/ d \/ FILL\)\);/);
  assert.ok(Math.tan((FRAME.zoom * Math.PI) / 360) >= 0.035, 'what is shown is never closer than the print taken of it');

  // where a thing's middle is, and the room it takes in the window
  const v = new THREE.Vector3(), lens = new THREE.Vector3();
  const plain = { x: 3, y: -400, z: 2, r: 0.3 };
  assert.deepEqual(middleOf(plain, v).toArray(), [3, -400 + 0.15, 2], 'standing on the mud, as it always was');
  assert.deepEqual(outlineOf(plain, lens), [0.3 * 2.3, 0.3 * 2.3]);
  const shell = { x: 3, y: -400, z: 2, r: 0.15, size: 0.03 };
  assert.deepEqual(middleOf(shell, v).toArray(), [3, -400, 2], 'a shell on the steel is where it is listed');
  near(outlineOf(shell, lens)[0], 0.069, 1e-12); near(outlineOf(shell, lens)[1], 0.069, 1e-12);
  const pen = { x: 0, y: -2.05, z: -3, r: 0.5, box: [0.26, 0.9], mid: [0.1, -1.6, -3] };
  assert.deepEqual(middleOf(pen, v).toArray(), [0.1, -1.6, -3], 'a model of its own says where its middle is');
  // level with it, it is as tall as it stands; from straight above its width is all there is; between, some of each
  near(outlineOf(pen, new THREE.Vector3(0.1, -1.6, 2))[1], 0.9 * 1.15, 1e-9);
  near(outlineOf(pen, new THREE.Vector3(0.1, 5, -3))[1], 0.26 * 1.15, 1e-9);
  const o = outlineOf(pen, new THREE.Vector3(0.1, -1.6 + 3, -3 + 4));      // 3 m up and 4 m back
  near(o[0], 0.26 * 1.15, 1e-9); near(o[1], (0.9 * 0.8 + 0.26 * 0.6) * 1.15, 1e-9);
  const kept = [0, 0];
  assert.equal(outlineOf(pen, lens, kept), kept, 'written where it is asked to be: nothing is made each frame');
  // on a cliff an animal's top points out from the rock, and the sub comes at the cliff bows on: it is seen from
  // above its own back, all of its width, though the lens is level with it
  const clinging = { x: 0, y: -400, z: 0, r: 0.3, box: [0.5, 0.1], mid: [0, -400, 0], up: [1, 0, 0] };
  near(outlineOf(clinging, new THREE.Vector3(2, -400, 0))[1], 0.5 * 1.15, 1e-9, 'face on:');
  near(outlineOf(clinging, new THREE.Vector3(0, -400, 2))[1], 0.1 * 1.15, 1e-9, 'from its side:');
  near(outlineOf({ ...clinging, up: undefined }, new THREE.Vector3(2, -400, 0))[1], 0.1 * 1.15, 1e-9, 'with no word of its lean, it is taken to stand on level ground:');
  // (a lean with up and along both in it, and seen from behind it: as wide from the far side as from the near)
  const leaning = { x: 0, y: 0, z: 0, r: 0.3, box: [0.5, 0.1], mid: [0, 0, 0], up: [0, 0.8, 0.6] };
  near(outlineOf(leaning, new THREE.Vector3(0, 4, 3))[1], 0.5 * 1.15, 1e-9, 'along its own up:');
  near(outlineOf(leaning, new THREE.Vector3(0, -3, 4))[1], 0.1 * 1.15, 1e-9, 'square to its up:');
  near(outlineOf(leaning, new THREE.Vector3(5, 0, 0))[1], 0.1 * 1.15, 1e-9, 'from its side:');
  near(outlineOf(leaning, new THREE.Vector3(0, -4, -3))[1], 0.5 * 1.15, 1e-9, 'from the far side it is as wide:');

  // a dive: a scallop on the wreck, 3 cm of shell in 15 cm of aiming room, and a crab whose model says its own outline
  const floor = 430, base = 73.7;
  const scallop = { id: 'scallop', x: 14, y: -floor + 1.2, z: 3, r: 0.15, size: 0.03 };
  const worm = { id: 'osedax', x: 4, y: -floor + 0.6, z: -6, r: 0.12, size: 0.05, mid: [4.01, -floor + 0.63, -6.01] };
  const crab = { box: [0.5, 0.1], mid: [5.02, -floor + 0.11, 4.01], up: [0.6, 0.8, 0] };
  const g = rig({ things: [['crab', -4, 0.3, crab], ['seapen', 12, 0.3]], wreck: [scallop, worm] }), { run } = g;
  let n = 0;
  let eyes = 0;
  while (run.stop === null || run.stop.kind !== 'floor') {
    assert.ok(n++ < 40); run.next(); g.settle();
    if (run.cam !== 'pilot' || !run.hero || !run.hero.span) continue;
    // in open water the eye is as it was: however small the animal, no closer than it ever looked
    const was = run.hero.span;
    run.hero.span = [0.01, 0.01];
    assert.equal(run.view(base), FRAME.tight); eyes++;
    run.hero.span = was;
  }
  assert.ok(eyes >= 2, 'and that was asked at the animals of the open water');
  const close = run.stops.filter((st) => st.kind === 'close');
  assert.deepEqual(close.map((c) => c.id).sort(), ['crab', 'osedax', 'scallop']);
  const by = Object.fromEntries(close.map((c) => [c.id, c.subject]));
  assert.equal(by.scallop.size, 0.03); assert.equal(by.scallop.box, undefined);
  assert.deepEqual(by.crab.box, [0.5, 0.1]); assert.deepEqual(by.crab.mid, crab.mid); assert.equal(by.crab.size, undefined);
  const bare = run.shape({ id: 'seapen', x: 1, y: -floor, z: 1, r: 0.3, d: 3, more: undefined });
  assert.equal(bare.box, undefined, 'and one the sea says nothing more of is framed as it was');
  assert.equal(bare.size, undefined); assert.equal(bare.mid, undefined);
  assert.deepEqual(by.osedax.mid, worm.mid, 'the wreck may say where a thing\'s middle is'); assert.equal(by.osedax.size, 0.05);
  assert.equal(by.scallop.up, undefined); assert.deepEqual(by.crab.up, [0.6, 0.8, 0], 'and the sea, which way a thing leans');
  const share = {};
  for (const c of close) {
    run.next(); g.settle();
    for (let k = 0; k < 6; k++) g.tick();
    assert.equal(run.cam, 'still'); assert.equal(run.hero.id, c.id);
    const at = run.hero.at(new THREE.Vector3()), d = at.distanceTo(g.camera.position), fov = run.view(base);
    assert.deepEqual(at.toArray(), middleOf(c.subject, v).toArray(), `${c.id}: the camera is trained on its middle`);
    const room = outlineOf(c.subject, g.camera.position);
    assert.equal(fov, lensFor(room[0], room[1], d, g.camera.aspect, base, FRAME.zoom), `${c.id}: and the lens is set by its outline`);
    const across = c.subject.box ? c.subject.box[0] : 2 * (c.subject.size || c.subject.r);
    share[c.id] = across / (2 * d * Math.tan((fov * Math.PI) / 360) * g.camera.aspect);
    // what the still camera is told when it fires: the size where there is one, and the aiming room as ever
    g.camera.lookAt(at); g.camera.updateMatrixWorld(true);
    const hit = run.heroHit({ camera: g.camera, lampLevel: 1 });
    assert.equal(hit.id, c.id); assert.equal(hit.r, c.subject.r); assert.equal(hit.size, c.subject.size);
    assert.deepEqual([hit.x, hit.y, hit.z], [c.subject.x, c.subject.y, c.subject.z], `${c.id}: it is told where the thing is listed`);
    assert.deepEqual(hit.mid, c.subject.size ? c.subject.mid : undefined, `${c.id}: and its middle only where the thing says its own size`);
  }
  // the scallop: through the old lens (22 degrees at the least, round 15 cm of room) it was a tenth of the window across
  const dS = middleOf(scallop, v).distanceTo(new THREE.Vector3(close.find((c) => c.id === 'scallop').pose.x, close.find((c) => c.id === 'scallop').pose.y, close.find((c) => c.id === 'scallop').pose.z));
  const old = 0.06 / (2 * dS * Math.tan((lensFor(0.345, 0.345, dS, 0.46, base) * Math.PI) / 360) * 0.46);
  assert.ok(old < 0.15, `as it was: ${old}`);
  assert.ok(share.scallop > 0.3 && share.scallop <= FRAME.wide / 1.15 + 1e-9, `the scallop across the window: ${share.scallop}`);
  assert.ok(share.scallop > 2.5 * old);
  assert.ok(share.crab > 0.4 && share.crab <= FRAME.wide / 1.15 + 1e-9, `the crab: ${share.crab}`);

  // where the sub is put: the lens is a little way short of the thing's middle, on the line the sub faces along, and
  // above that middle. Told a middle well away from where the thing is listed, it goes by the middle.
  {
    const tall = { id: 'seapen', x: 20, y: -floor, z: 6, r: 0.5, box: [0.3, 1.9], mid: [20.3, -floor + 1.5, 6.4] };
    const p = run.poseFor(tall, 10, 0), k = run.still, fx = Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    const cx = p.x - fx * k.z - fz * k.x, cz = p.z - fz * k.z + fx * k.x, cy = p.y + k.y;      // the lens
    near((tall.mid[0] - cx) * fz - (tall.mid[2] - cz) * fx, 0, 1e-9, 'the middle is dead ahead of the lens:');
    assert.ok((tall.mid[0] - cx) * fx + (tall.mid[2] - cz) * fz > 1, 'ahead, and not on top of it');
    assert.ok(cy >= tall.mid[1] + 0.2, `and the lens looks down at it: ${cy} over ${tall.mid[1]}`);
    const same = run.poseFor({ ...tall, box: undefined, mid: undefined }, 10, 0);
    assert.ok(Math.hypot(same.x - p.x, same.z - p.z) > 0.2 && same.y < p.y - 0.3, 'not where it would have gone for the spot it is listed at');
  }
  // a player who has asked their device for less motion gets the framing without the long lens: no closer than it ever was
  {
    const c = rig({ things: [['crab', -4, 0.3, crab]], wreck: [scallop], calm: true }), q = c.run;
    let k = 0;
    while (q.stop === null || q.stop.id !== 'scallop') { assert.ok(k++ < 40); q.next(); c.settle(); }
    for (let i = 0; i < 6; i++) c.tick();
    assert.equal(q.cam, 'still'); assert.equal(q.view(base), FRAME.tight);
    assert.deepEqual(q.hero.at(new THREE.Vector3()).toArray(), [scallop.x, scallop.y, scallop.z], 'trained on the shell all the same');
  }
  // the print: framed by the size where there is one, aimed at the middle where one is told; the aiming room still
  // says what is small and what may stand in the way
  assert.deepEqual(printAim({ x: 1, y: 2, z: 3, r: 0.4 }, 0.5, 0.9), [1, 2 + 0.4 * 0.5, 3, 0.4 * 0.9], 'a thing of the mud, as ever');
  assert.deepEqual(printAim({ x: 1, y: 2, z: 3, r: 0.15, size: 0.03 }, 0.5, 0.9), [1, 2 + 0.03 * 0.5, 3, 0.03 * 0.9], 'by its size, not its room');
  assert.deepEqual(printAim({ x: 1, y: 2, z: 3, r: 0.12, size: 0.05, mid: [1.01, 2.03, 3.02] }, 0.5, 1), [1.01, 2.03, 3.02, 0.05], 'at its middle, and not lifted from there');
  assert.deepEqual(printAim({ x: 1, y: 2, z: 3, r: 0.4 }), [1, 2, 3, 0.4]);
  const kept4 = [0, 0, 0, 0];
  assert.equal(printAim({ x: 0, y: 0, z: 0, r: 1 }, 0, 1, kept4), kept4, 'written where it is asked to be');
  assert.match(main, /= printAim\(hit, lift, size, _aim\)/);
  assert.match(main, /const rPx = \(r \/ hit\.d\) \*/, 'and through the window it is the same radius that is framed');
  assert.match(main, /const small = hit\.r < 1\.5, margin = Math\.max\(0\.3, hit\.r \* 1\.5\);/);
  // and a long lens turns less under the thumb: the picture goes with it by as much as ever
  assert.equal(peekTurn(74, 74), PEEK); assert.equal(peekTurn(90, 74), PEEK, 'never more than it was'); assert.equal(PEEK, 0.003);
  near(peekTurn(9.25, 74), PEEK / 8, 1e-12);
  assert.match(main, /const turn = peekTurn\(camera\.fov, baseFov\);\r?\n\s+G\.peekYaw = Math\.max\(-0\.55, Math\.min\(0\.55, G\.peekYaw \+ dx \* turn\)\);\r?\n\s+G\.peekPitch = Math\.max\(-0\.4, Math\.min\(0\.4, G\.peekPitch - dy \* turn\)\);/);
});

// (for the tests below) dive to the seabed; and where the still camera's lens is for a sub sitting at pose p: the sum poseFor undoes
const toFloor = (g) => { let n = 0; while (g.run.stop === null || g.run.stop.kind !== 'floor') { assert.ok(n++ < 40); g.run.next(); g.settle(); } };
const lensAt = (run, p) => { const k = run.still, fx = Math.sin(p.yaw), fz = -Math.cos(p.yaw); return new THREE.Vector3(p.x - fx * k.z - fz * k.x, p.y + k.y, p.z - fz * k.z + fx * k.x); };

test('the lens is set from where the lens is: a tall thing, the camera out on its post, the height worked out by hand', () => {
  const floor = 430, base = 73.7;
  const pen = { box: [0.2, 0.5], mid: [5, -floor + 0.25, 4], up: [0, 1, 0] };
  const g = rig({ things: [['seapen', -4, 0.5, pen]] }), { run } = g;
  toFloor(g);
  const c = run.stops.find((st) => st.kind === 'close');
  assert.equal(c.id, 'seapen');
  run.next(); g.settle();
  for (let k = 0; k < 6; k++) g.tick();
  assert.equal(run.cam, 'still');
  const lens = lensAt(run, c.pose);
  g.camera.position.copy(lens);                       // as main.js places it once the picture is the outside camera's
  const d = lens.distanceTo(new THREE.Vector3(...pen.mid)), s = Math.abs(lens.y - pen.mid[1]) / d;
  const tallNow = (0.5 * Math.sqrt(1 - s * s) + 0.2 * s) * 1.15, wideNow = 0.2 * 1.15;
  assert.ok(tallNow / FRAME.tall > wideNow / (FRAME.wide * g.camera.aspect), 'its height is what sets the lens here');
  const want = (2 * Math.atan(tallNow / FRAME.tall / (2 * d)) * 180) / Math.PI;
  assert.ok(want > FRAME.zoom + 1 && want < base - 1, 'and neither limit is in the way: ' + want);
  near(run.view(base), want, 1e-9, 'the lens:');
  assert.equal(run.hero.span(lens), run.hero.span(lens), 'the same two numbers written over: nothing is made each frame');
  // the middle is the hero's own: nothing else that works out a middle afterwards moves it
  const was = run.hero.at(new THREE.Vector3()).toArray();
  run.poseFor({ id: 'crab', x: 40, y: -floor, z: 40, r: 0.3 }, 10, 0); middleOf({ x: 7, y: 7, z: 7, r: 1 }, new THREE.Vector3());
  assert.deepEqual(run.hero.at(new THREE.Vector3()).toArray(), was); assert.deepEqual(was, pen.mid);
  // what the still camera is told: where the thing is listed (it frames from there by its kind's own table), not its middle
  g.camera.lookAt(...pen.mid); g.camera.updateMatrixWorld(true);
  const hit = run.heroHit({ camera: g.camera, lampLevel: 1 });
  assert.deepEqual([hit.x, hit.y, hit.z], [c.subject.x, c.subject.y, c.subject.z]);
  assert.notDeepEqual([hit.x, hit.y, hit.z], pen.mid);
  assert.equal(hit.mid, undefined, 'a thing of the mud is aimed at as its kind always was');
});

test('two of a kind: the nearer is the one gone to, and it is its own record that comes with it', () => {
  const floor = 430;
  const far = { box: [0.9, 0.2], mid: [0.03, -floor + 0.1, 9.02], up: [0, 1, 0] }, nearer = { box: [0.5, 0.1], mid: [5.02, -floor + 0.11, -4.01], up: [0.6, 0.8, 0] };
  for (const things of [[['crab', -9, 0.3, far], ['crab', -4, 0.3, nearer]], [['crab', -4, 0.3, nearer], ['featherstar', 2, 0.2], ['crab', -9, 0.3, far]]]) {
    const g = rig({ things });
    toFloor(g);
    const c = g.run.stops.filter((st) => st.kind === 'close' && st.id === 'crab');
    assert.equal(c.length, 1);
    assert.deepEqual(c[0].subject.box, nearer.box); assert.deepEqual(c[0].subject.mid, nearer.mid); assert.deepEqual(c[0].subject.up, nearer.up);
    assert.deepEqual([c[0].subject.x, Math.abs(c[0].subject.z)], [5, 4], 'and it is the nearer one that is listed');
  }
});

test('where the sub is put for a close look: the lens looks down at the middle at about 35 degrees, stands off from the middle, and has a clear line to the middle', () => {
  const floor = 430, g = rig({ things: [] }), { run } = g;
  const clampTo = (x, a, b) => Math.min(b, Math.max(a, x));
  const geom = (j, p) => { const l = lensAt(run, p), m = middleOf(j, new THREE.Vector3()), fx = Math.sin(p.yaw), fz = -Math.cos(p.yaw); return { l, m, ahead: (m.x - l.x) * fx + (m.z - l.z) * fz, rise: l.y - m.y }; };
  const low = { id: 'crab', x: 20, y: -floor, z: 6, r: 0.3 };
  const a = geom(low, run.poseFor(low, 10, 0));
  near(a.rise / a.ahead, 0.7, 1e-9, 'a rise of 0.7 in 1, about 35 degrees:');
  const tall = { id: 'seapen', x: 20, y: -floor, z: 6, r: 0.5, box: [0.3, 1.9], mid: [20.3, -floor + 1.5, 6.4] };
  const b = geom(tall, run.poseFor(tall, 10, 0));
  near(b.ahead, clampTo(b.rise / 0.7, 1.2, 3.4), 1e-9, 'the stand-off is reckoned from the middle:');
  // a post in the water on the straight line from the lens to the middle, but clear of the line to where the thing is listed
  const wide = { id: 'sponge', x: 20, y: -floor, z: 6, r: 0.3, box: [1, 0.6], mid: [20.5, -floor + 0.3, 6] };
  const p0 = run.poseFor(wide, 10, 0), w = geom(wide, p0);
  const post = { x: w.l.x + (w.m.x - w.l.x) * 0.75, z: w.l.z + (w.m.z - w.l.z) * 0.75 };
  run.env.heightAt = (x, z) => (Math.hypot(x - post.x, z - post.z) < 0.1 ? -floor + 1 : -floor);
  assert.ok(!run.sees(w.l.x, w.l.y, w.l.z, w.m.x, w.m.y, w.m.z) && run.sees(w.l.x, w.l.y, w.l.z, wide.x, w.m.y, wide.z), 'the post is where it was meant to be');
  const p1 = run.poseFor(wide, 10, 0), v = geom(wide, p1);
  assert.ok(run.sees(v.l.x, v.l.y, v.l.z, v.m.x, v.m.y, v.m.z), 'nothing between the lens and the middle');
});

test('a thing the sea says nothing more of is framed as it was: no size of its own, aimed half its room above the mud', () => {
  const floor = 430, g = rig({ things: [['seapen', 12, 0.3]] }), { run } = g;
  toFloor(g);
  const c = run.stops.find((st) => st.kind === 'close');
  assert.equal(c.subject.size, undefined); assert.equal(c.subject.box, undefined); assert.equal(c.subject.mid, undefined);
  run.next(); g.settle();
  for (let k = 0; k < 6; k++) g.tick();
  assert.deepEqual(run.hero.at(new THREE.Vector3()).toArray(), [21, -floor + 0.15, -12]);
  assert.deepEqual(run.hero.span(g.camera.position).slice(), [0.3 * 2.3, 0.3 * 2.3]);
  g.camera.lookAt(21, -floor + 0.15, -12); g.camera.updateMatrixWorld(true);
  const hit = run.heroHit({ camera: g.camera, lampLevel: 1 });
  assert.equal(hit.size, undefined); assert.equal(hit.mid, undefined);
});

test('the lens opens and closes by ratio: no jump when a long lens lets go, and the same at any frame rate', () => {
  const main = readFileSync(path.join(SRC, 'main.js'), 'utf8');
  assert.equal(FRAME.ease, 3.4);
  // opening and closing are the same move run backwards: the same share of the picture each moment
  const out = easeLens(6, 62, 1 / 60), back = easeLens(62, 6, 1 / 60);
  near(out / 6, 62 / back, 1e-9, 'out against back:');
  // moved by degrees, a 6 degree lens let go opened past 9 in one frame, half as wide again; by ratio, under a sixth
  assert.ok(6 + (62 - 6) * (3.4 / 60) > 6 * 1.5, '(as it was)');
  assert.ok(out / 6 > 1.08 && out / 6 < 1.16, `the first frame from 6 towards 62: ${out / 6}`);
  // the same at any frame rate: two half steps are one whole one, and a second gets as far at 20 frames a second as at 120
  near(easeLens(easeLens(6, 62, 1 / 120), 62, 1 / 120), out, 1e-9, 'two halves:');
  const after = (fps, secs, a, b) => { let f = a; for (let i = 0; i < fps * secs; i++) f = easeLens(f, b, 1 / fps); return f; };
  near(after(20, 1, 62, 6), after(120, 1, 62, 6), 1e-9, 'a second at 20 against 120:');
  near(after(60, 1, 62, 6), 6 * Math.pow(62 / 6, Math.exp(-3.4)), 1e-9, 'and it is where the sum says:');
  // it arrives: a second on, the animal is within a tenth of the size it will be shown at, and the lens never goes past
  const s = after(60, 1, 62, 6);
  assert.ok(s > 6 && s < 6.6, `a second on: ${s}`);
  assert.equal(easeLens(22, 22, 0.05), 22);
  for (let f = 62, i = 0; i < 400; i++) { const nx = easeLens(f, 6, 0.05); assert.ok(nx <= f && nx >= 6, `closing, never past: ${nx}`); f = nx; }
  for (let f = 6, i = 0; i < 400; i++) { const nx = easeLens(f, 73.7, 0.05); assert.ok(nx >= f && nx <= 73.7 + 1e-9, `opening, never past: ${nx}`); f = nx; }
  // and the window's lens is moved by it
  assert.match(main, /if \(Math\.abs\(lens - camera\.fov\) > 0\.02\) \{ camera\.fov = easeLens\(camera\.fov, lens, dt\); camera\.updateProjectionMatrix\(\); \}/);
});

test('a tap is not credited with a thing that has no part of it in the window', () => {
  const g = rig({ things: [] }), { run } = g;
  run.hero = null;
  const fov = 9, aspect = 0.46, d = 1.4, t = Math.tan((fov * Math.PI) / 360) * d;      // t: half the window's height at the thing, in metres
  const cam = new THREE.PerspectiveCamera(fov, aspect, 0.05, 200);
  cam.position.set(0, 0, 0); cam.lookAt(0, 0, -1); cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
  // a thing `nx` half-windows across and `ny` up from the middle of the picture
  const at = (nx, ny, more = {}) => ({ id: 'scallop', d, r: 0.15, size: 0.03, x: nx * t * aspect, y: ny * t, z: -d, ...more });
  const shot = (hit) => { g.mission.shoot = () => hit; return run.shoot({ camera: cam, lampLevel: 1 }); };
  assert.equal(shot(undefined), undefined, 'the flash still charging');
  assert.equal(shot(null), null, 'nothing under the cross-hairs');
  const mid = at(0, 0);
  assert.equal(shot(mid), mid, 'in the middle of the picture');
  // a 3 cm shell: 0.59 of a half-window wide here, 0.27 of one tall
  const edgeX = 1 + 0.03 / (t * aspect), edgeY = 1 + 0.03 / t;
  const justIn = at(edgeX - 0.05, 0), justOut = at(edgeX + 0.05, 0);
  assert.equal(shot(justIn), justIn, 'its edge still in the window'); assert.equal(shot(justOut), null, 'all of it past the side');
  assert.equal(shot(at(-(edgeX + 0.05), 0)), null); assert.equal(shot(at(0, edgeY + 0.05)), null, 'or over the top'); assert.equal(shot(at(0, -(edgeY + 0.05))), null);
  const high = at(0, edgeY - 0.05);
  assert.equal(shot(high), high);
  // off a corner of the window both count: 2.4 cm out across and 2.4 cm out up is 3.4 cm from the picture, and the shell is 3
  const off = (k) => at(1 + k * 0.03 / (t * aspect), 1 + k * 0.03 / t);
  assert.equal(shot(off(0.8)), null, 'past the corner, though not past either edge by its size');
  assert.equal(shot(at(-(1 + 0.8 * 0.03 / (t * aspect)), -(1 + 0.8 * 0.03 / t))), null, 'the opposite corner');
  const tip = off(0.6);
  assert.equal(shot(tip), tip, 'and one whose edge does reach the corner');
  // it is asked of the thing's middle, where it states one: a shell listed off the picture with its middle in it, and the other way round
  const leans = at(edgeX + 0.2, 0, { mid: [(edgeX - 0.3) * t * aspect, 0, -d] });
  assert.equal(shot(leans), leans, 'its middle is in reach of the window');
  assert.equal(shot(at(edgeX - 0.05, 0, { mid: [(edgeX + 0.3) * t * aspect, 0, -d] })), null, 'listed in reach, its middle not');
  assert.equal(shot(at(0, 0, { mid: [0, 0, d] })), null, 'its middle behind the lens');
  // a thing with no size of its own is judged by the room it takes: something big, listed outside, with part of it in view
  const big = at(3, 0, { id: 'whale', r: 0.25, size: undefined });
  assert.ok(3 < 1 + 0.25 / (t * aspect));
  assert.equal(shot(big), big, 'the bones in the window are the whale');
  assert.equal(shot(at(1 + 0.25 / (t * aspect) + 0.1, 0, { id: 'whale', r: 0.25, size: undefined })), null);
  // behind the lens is not in the picture
  assert.equal(shot({ id: 'scallop', d, r: 0.15, size: 0.03, x: 0, y: 0, z: d }), null);
  // and the animal the sub came to see, in the window, is the answer whatever is under the cross-hairs
  run.hero = { id: 'crab', r: 0.3, size: undefined, mid: undefined, span: () => [0.6, 0.6], at: (out) => out.set(0, 0, -2), pos: (out) => out.set(0, 0, -2) };
  const got = shot(justOut);
  assert.equal(got.id, 'crab');
});

test('between two close looks the head turns with the lens: a long lens let go is not a whip of seabed across the window', () => {
  assert.equal(FRAME.swing, 40);
  // full rate at a stop whatever the lens, and on the move once the lens has opened; in proportion while it is still long
  assert.equal(headRate(6, true), 3); assert.equal(headRate(74, false), 3); assert.equal(headRate(FRAME.swing, false), 3);
  near(headRate(6, false), 0.45, 1e-12, 'a 6 degree lens, moving on:'); near(headRate(20, false), 1.5, 1e-12, 'half open:');
  // in a dive: how much of the way to the next animal the head turns in one tick
  const dt = 1 / 30;
  // (two shells a hand apart: a small turn of the head, so a swing and not a cut)
  const shell = (id, x, z) => ({ id, x, y: -430 + 0.05, z, r: 0.15, size: 0.03, mid: [x, -430 + 0.06, z] });
  const share = (fov, when) => {
    const g = rig({ things: [], wreck: [shell('scallop', 5, 5), shell('whelk', 5.25, 4.8)] }), { run } = g;
    toFloor(g); run.next(); g.settle(); for (let k = 0; k < 60; k++) g.tick();
    assert.equal(run.cam, 'still'); assert.equal(run.stop.kind, 'close');
    const first = run.hero.at(new THREE.Vector3()).clone();
    assert.ok(run.aim.distanceTo(first) < 1e-3, 'at rest the head is on the animal');
    g.camera.fov = fov;                                // main.js keeps the lens; here it is long, or open, all the way
    run.next();
    assert.equal(run.cut, null, 'a swing');
    if (when === 'arrived') g.settle();
    const was = run.aim.clone(); g.tick(dt);
    const to = run.hero.at(new THREE.Vector3());
    assert.ok(to.distanceTo(first) > 0.2, 'the next one is somewhere else');
    assert.equal(run.mode, when === 'arrived' ? 'hold' : 'glide');
    return run.aim.distanceTo(was) / to.distanceTo(was);
  };
  near(share(6, 'leaving'), dt * 0.45, 1e-9, 'moving on, the lens still long:');
  near(share(74, 'leaving'), dt * 3, 1e-9, 'moving on, the lens open:');
  near(share(6, 'arrived'), dt * 3, 1e-9, 'at the next stop, whatever the lens:');
});

test('a close look that is photographed takes fright: the animal goes, the eye and the next picture go with it, and it does so once', () => {
  for (const calm of [false, true]) {
    const floor = 430, crab = { di: 1, x: 5, y: -floor + 0.05, z: 4, r: 0.3, m: new THREE.Matrix4().makeTranslation(5, -floor, 4), box: [0.5, 0.1], mid: [5, -floor + 0.1, 4] };
    const g = rig({ things: [['crab', -4, 0.3, crab]], special: ['crab'], calm }), { run } = g, a = new THREE.Vector3(), b = new THREE.Vector3();
    toFloor(g); run.next(); g.settle(); for (let k = 0; k < 60; k++) g.tick();
    assert.equal(run.hero.id, 'crab'); const at0 = run.hero.at(a).clone(), pos0 = run.hero.pos(b).clone();
    const hit = { id: 'crab', d: 3, r: 0.3, x: pos0.x, y: pos0.y, z: pos0.z };
    run.shot(hit, null, true); const e = run.stop.subject.bolt; assert.ok(e && e.far > 0, 'off it goes');
    for (let k = 0; k < 75; k++) g.tick();
    const by = Math.hypot(crab.x - 5, crab.z - 4); near(by, e.far, 1e-6, 'the record is where it went:'); if (calm) assert.ok(by < 0.4);
    near(run.hero.at(a).distanceTo(at0), e.off.length(), 1e-9, 'the eye is on it:'); near(run.hero.pos(b).distanceTo(pos0), e.off.length(), 1e-9, 'and so is the camera:');
    assert.ok(g.life.moved.length > 20 && g.life.moved.every((m) => m === crab), 'and it is drawn there');
    run.shot(hit, null, false); assert.equal(run.stop.subject.bolt, e); assert.equal(run.startle.list.length, 0, 'once');
  }
});

test('from one close look to the next a big turn of the head is a cut: out on the one, back on the other', () => {
  assert.deepEqual(CUT, { out: 0.13, back: 0.3, turn: 45 });
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // how far the head turns, seen from where the lens is
  near(headTurn(V(0, 0, 0), V(0, 0, -1), V(1, 0, 0)), 90, 1e-9, 'a quarter turn:');
  near(headTurn(V(2, -5, 1), V(2, -5, -3), V(2, -5, 9)), 180, 1e-9, 'right round:');
  near(headTurn(V(0, 0, 0), V(0, 0, -2), V(0, 0, -7)), 0, 1e-9, 'further off along the same line:');
  near(headTurn(V(1, 1, 1), V(1, 1, 0), V(2, 1, 0)), 45, 1e-9, 'half a quarter, from a lens that is not at the middle of the world:');
  near(headTurn(V(0, 0, 0), V(0, 0, -3), V(0, 4, -4)), 45, 1e-9, 'and up as well as round:');
  assert.equal(headTurn(V(1, 1, 1), V(1, 1, 1), V(2, 1, 0)), 0, 'nothing to turn from');
  const floor = 430, dt = 1 / 30, base = 60;
  const shell = (id, x, z, size = 0.03) => ({ id, x, y: -floor + 0.05, z, r: Math.max(0.15, size), size, mid: [x, -floor + 0.06, z] });
  // at the first of two close looks, the head at rest on it: what the next one is, and how far round it lies
  const move = (wreck, opts = {}) => {
    const g = rig({ things: [], wreck, special: ['scallop'], ...opts }), { run } = g;
    toFloor(g); run.next(); g.settle(); for (let k = 0; k < 150; k++) g.tick();
    assert.equal(run.cam, 'still'); assert.equal(run.stop.kind, 'close'); assert.equal(run.hero.id, 'scallop');
    const to = run.stops[run.i + 1];
    assert.equal(to.kind, 'close');
    const next = middleOf(to.subject, new THREE.Vector3()), was = run.hero.at(new THREE.Vector3()).clone();
    assert.ok(run.aim.distanceTo(was) < 1e-4, 'the head is on the animal');
    return { g, run, sub: g.sub, to, next, was, held: run.view(base), turn: headTurn(g.camera.position, run.aim, next) };
  };
  const speed = (s) => Math.hypot(s.vx, s.vy, s.vz);

  // two shells a hand apart: the head swings across, the lens opening on the way, as it always did
  const a = move([shell('scallop', 5, 5), shell('whelk', 5.25, 4.8)]);
  assert.ok(a.turn < 30, 'a small turn: ' + a.turn);
  assert.ok(a.held < 40, 'closed down on the shell: ' + a.held);
  a.run.next();
  assert.equal(a.run.cut, null);
  const aT = a.run.move.T;
  a.g.tick(dt);
  assert.equal(a.run.dip, 0, 'no black');
  assert.equal(a.run.hero.id, 'whelk', 'the next one is looked at from the first');
  assert.ok(a.run.aim.distanceTo(a.was) > 1e-6, 'and the head is on its way');
  assert.equal(a.run.view(base), base, 'the lens opens on the way');
  near(a.run.move.t, dt, 1e-12, 'the sub is on its way too:');
  let aN = 1; while (a.run.mode !== 'hold') { a.g.tick(dt); aN++; assert.ok(aN < 200); }
  assert.ok(aN * dt >= aT - 1e-9 && aN * dt >= 1.1, 'a swing takes its second and more: ' + aN * dt);

  // two shells either side of the sub: a cut
  const b = move([shell('scallop', 5, 5), shell('whelk', 6, -7, 0.25)]);
  assert.ok(b.turn > 60, 'a big turn: ' + b.turn);
  const x0 = b.sub.x, z0 = b.sub.z, yaw0 = b.sub.yaw, aim0 = b.run.aim.clone();
  b.g.camera.fov = b.held;      // (as main.js has it by now)
  b.run.next();
  const m = b.run.move;
  assert.equal(b.run.cut.to, 'still'); assert.equal(b.run.cut.t, 0); assert.equal(b.run.cut.move, m);
  assert.equal(b.run.mode, 'glide');
  // going to black nothing stirs: the sub, the head, the lens, and nothing new is looked at. Three ticks of a
  // thirtieth are a tenth of a second, short of the dark
  for (let k = 1; k <= 3; k++) {
    b.g.tick(dt);
    near(b.run.dip, (k * dt) / CUT.out, 1e-9, 'going dark:');
    assert.equal(m.t, 0, 'the sub waits');
    assert.deepEqual([b.sub.x, b.sub.z, b.sub.yaw, speed(b.sub)], [x0, z0, yaw0, 0], 'where it was');
    assert.equal(b.run.hero, null, 'the next one is not looked at yet');
    assert.equal(b.run.aim.distanceTo(aim0), 0, 'the head keeps where it was');
    assert.equal(b.run.view(base), b.held, 'and the lens');
    assert.equal(b.run.tap(), false, 'it is not photographed in passing');
  }
  // the dark: on one black frame the sub is put three tenths of a second from the end of its way, the camera with it
  // (here a camera out on a post, to see that it is turned with the sub as well as carried), the next animal is the
  // one looked at, and the lens is set for it
  const S0 = V(b.sub.x, b.sub.y, b.sub.z), off = V(1.1, 0.4, -2.3);
  b.g.camera.position.copy(S0).add(off);
  b.run.step(dt);
  assert.equal(b.run.dip, 1, 'a frame that is wholly black');
  near(m.t, m.T - CUT.back, 1e-12, 'what is left of the way:');
  const u = ((t) => t * t * t * (t * (6 * t - 15) + 10))((m.T - CUT.back) / m.T);
  assert.ok(u > 0.8 && u < 1, 'most of the way there: ' + u);
  near(b.sub.x, m.x0 + (m.x1 - m.x0) * u, 1e-9, 'east:'); near(b.sub.z, m.z0 + (m.z1 - m.z0) * u, 1e-9, 'south:');
  const dyaw = b.sub.yaw - yaw0;
  assert.ok(Math.abs(dyaw) > 0.3, 'it has turned: ' + dyaw);
  near(Math.atan2(Math.sin(b.sub.yaw - m.yaw0), Math.cos(b.sub.yaw - m.yaw0)), Math.atan2(Math.sin(m.yaw1 - m.yaw0), Math.cos(m.yaw1 - m.yaw0)) * u, 1e-9, 'by as much of its turn:');
  assert.equal(speed(b.sub), 0, 'put there, not flung there');
  const want = V(b.sub.x, b.sub.y, b.sub.z).add(off.clone().applyAxisAngle(V(0, 1, 0), -dyaw));      // (the model is turned by -yaw: rig)
  assert.ok(b.g.camera.position.distanceTo(want) < 1e-9, 'the camera rode with it: ' + b.g.camera.position.toArray() + ' for ' + want.toArray());
  assert.equal(b.run.hero.id, 'whelk');
  assert.equal(b.run.aim.distanceTo(b.next), 0, 'the head is on the next one');
  assert.equal(b.run.cam, 'still');
  const lens = b.run.view(base);
  assert.ok(lens < 40, 'the lens is closed on it: ' + lens);
  assert.ok(Math.abs(lens - b.held) > 1, 'for the next one, a bigger shell, not as it was for the last: ' + lens + ', ' + b.held);
  near(b.g.camera.fov, lens, 1e-9, 'and set, not on its way:');
  // the picture comes back on the close look, the sub settling the last of its way; it is there as the picture is whole
  let n = 4, top = 0;
  while (b.run.mode !== 'hold') {
    b.g.tick(dt); n++; assert.ok(n < 30);
    top = Math.max(top, speed(b.sub));
    assert.equal(b.run.aim.distanceTo(b.next), 0, 'the head stays on it');
    const now = b.run.view(base);
    assert.ok(now < 40 && now / lens > 0.8 && now / lens < 1.5, 'and the lens keeps closed, opening a little as the sub comes near: ' + now + ' for ' + lens);
  }
  assert.ok(n * dt > CUT.out + CUT.back - 0.02 && n * dt < CUT.out + CUT.back + 0.08, 'how long the cut took: ' + n * dt);
  assert.ok(n * dt < aT / 2, 'half a swing and less');
  assert.ok(b.run.dip < 0.12, 'the picture is back: ' + b.run.dip);
  assert.ok(top > 0 && top < 8, 'the last of the way is a settling, not a rush: ' + top);
  assert.equal(b.run.stop.id, 'whelk');
  near(b.sub.x, m.x1, 1e-9, 'it is where it was going:');
  for (let k = 0; k < 3; k++) b.g.tick(dt);
  assert.equal(b.run.cut, null); assert.equal(b.run.dip, 0);

  // a slow frame at the wrong moment: what changes still changes on a black frame, not on one already coming back
  const c = move([shell('scallop', 5, 5), shell('whelk', 6, -7, 0.25)]);
  c.run.next(); c.g.tick(0.1);
  assert.equal(c.run.hero, null); assert.equal(c.run.move.t, 0);
  c.g.tick(0.1);
  assert.equal(c.run.dip, 1, 'black on the frame it changes');
  assert.equal(c.run.hero.id, 'whelk'); assert.equal(c.run.aim.distanceTo(c.next), 0);
  c.g.tick(0.1);
  near(c.run.dip, 1 - 0.1 / CUT.back, 1e-9, 'and coming back from there:');
  near(c.run.move.t, c.run.move.T - CUT.back + 0.1, 1e-9, 'the sub with it:');

  // the next one a long way up (a wall): it is not looked at before the dark, and it is in it; the camera rises with the sub
  const d = move([shell('scallop', 5, 5), shell('whelk', 6, -7, 0.25)]);
  d.to.pose.y += 30;
  const y0 = d.sub.y;
  d.run.next();
  for (let k = 0; k < 3; k++) { d.g.tick(dt); assert.equal(d.run.hero, null); assert.equal(d.sub.y, y0); }
  d.g.tick(dt);
  assert.equal(d.run.hero.id, 'whelk', 'looked at in the dark, however far off its depth');
  assert.ok(d.sub.y > y0 + 24 && d.sub.y < y0 + 30, 'up the wall: ' + (d.sub.y - y0));
  near(d.g.camera.position.y, d.sub.y, 1e-9, 'and the camera with it:');

  // moved on again before the last cut is over: the swipe waits, and is a cut of its own when the sub is there
  const e = move([shell('scallop', 5, 5), shell('whelk', 6, -7, 0.25), shell('brittle', -7, 6)]);
  const at = e.run.i + 1; if (e.run.stops[at].id !== 'whelk') e.run.stops.splice(at, 2, e.run.stops[at + 1], e.run.stops[at]);      // (which of the two comes first is as the dice fall)
  e.run.next();
  assert.equal(e.run.next(), false, 'a second swipe waits its turn');
  let en = 0; while (e.run.stop.id !== 'whelk') { e.g.tick(dt); en++; assert.ok(en < 30); }
  assert.equal(e.run.mode, 'glide', 'and is taken on arrival');
  assert.ok(e.run.cut && e.run.cut.move === e.run.move, 'as a cut of its own');
  assert.ok(e.run.dip > 0 && e.run.dip < 0.5, 'going dark again from that tick: ' + e.run.dip);

  // for a player who asked for less motion it is a cut too, through the lens they have
  const f = move([shell('scallop', 5, 5), shell('whelk', 6, -7, 0.25)], { calm: true });
  near(f.held, FRAME.tight, 1e-9, 'their lens:');
  f.run.next();
  assert.ok(f.run.cut && f.run.cut.move === f.run.move);
  for (let k = 0; k < 4; k++) f.g.tick(dt);
  assert.equal(f.run.hero.id, 'whelk');
  assert.ok(f.g.camera.fov >= FRAME.tight && f.g.camera.fov < 40, 'closed no further than their lens goes: ' + f.g.camera.fov);
  near(f.g.camera.fov, f.run.view(base), 1e-9, 'and set in the dark:');

  // where the line is drawn, asked of the lens where it stands and not of the sub: a degree short of it is a swing
  for (const [deg, cuts] of [[CUT.turn - 1, false], [CUT.turn + 1, true]]) {
    const h = move([shell('scallop', 5, 5), shell('whelk', 6, -7, 0.25)]), eye = h.g.camera.position;
    eye.add(V(1.4, 0.6, -2.1));
    const to = V(0, 0, 0).subVectors(h.run.aim, eye), side = V(0, 0, 0).crossVectors(to, V(0, 1, 0)).normalize();
    const p = to.applyAxisAngle(V(0, 0, 0).crossVectors(side, to).normalize(), (deg * Math.PI) / 180).multiplyScalar(2).add(eye);
    h.to.subject.mid = [p.x, p.y, p.z];
    near(headTurn(eye, h.run.aim, p), deg, 1e-6, 'as far round as was meant:');
    h.run.next();
    assert.equal(!!(h.run.cut && h.run.cut.move), cuts, deg + ' degrees');
  }

  // the lens set in the dark is the lens the black frame is drawn with, not only a number
  near(f.g.camera.projectionMatrix.elements[5], 1 / Math.tan((f.g.camera.fov * Math.PI) / 360), 1e-9, 'the projection is made afresh:');

  // swiped on while an earlier fade is still coming back: it goes dark from there, and never flashes bright on the way
  const j = move([shell('scallop', 5, 5), shell('whelk', 6, -7, 0.25)]);
  j.run.cut = { to: 'still', t: CUT.out + CUT.back / 2, done: true }; j.run.dip = 0.5;
  j.run.next();
  near(j.run.cut.t, CUT.out / 2, 1e-9, 'begun half way to black:');
  j.g.tick(dt);
  assert.ok(j.run.dip > 0.5, 'darker from the first tick: ' + j.run.dip);

  // main.js: a thumb's push on the picture does not outlast the dark
  const main = readFileSync(path.join(SRC, 'main.js'), 'utf8');
  assert.match(main, /G\.peekPitch -= G\.peekPitch \* ease;\n(?:\s*\/\/[^\n]*\n)*\s*if \(G\.quick\.dip >= 1\) G\.peekYaw = G\.peekPitch = 0;\n\s*G\.lookYaw = /);
});

test('the camera is ready at every new stop, however soon after the last picture it is come to; and no picture is taken through a fade', () => {
  let cuts = 0;
  for (const seed of [2, 5, 9]) {
    const g = rig({ rand: dice(seed) });
    while (!g.ended.length) {
      g.mission.cool = 1.1; g.run.next();      // a picture, and on in the same breath
      if (g.run.cut) cuts++;
      g.settle();
      if (!g.ended.length) assert.equal(g.mission.cool, 0, `stop ${g.run.i}: the first touch takes its picture`);
    }
  }
  assert.ok(cuts > 0, 'some of them reached by a cut');
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.equal((main.match(/const [sp]v = \{ \.\.\.view,[^\n]*fade: 0/g) || []).length, 2, 'both of the still camera\'s views');
});
