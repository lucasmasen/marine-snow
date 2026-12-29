// The quick dive's falls are played faster than they are planned (DROP.pace), and faster again from a second swipe
// (DROP.hurry): node --test tests/pace.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.js';
import { RUSH, Rush } from '../src/rush.js';
import { Drop, DROP, FRAME } from '../src/drop.js';
import { SITES } from '../src/sites.js';
import { createSub, depthOf } from '../src/subphysics.js';

const dice = (seed) => { let s = seed * 48271 % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
// a dive with nothing drawn, and the passing water in it (as tests/rush.test.mjs has it), with a clock of the
// player's own seconds, the sounds asked for and the buzzes given
function rig({ book = { species: {} }, seed = 4, floor = 1285, aspect = 0.46, calm = false, frenzy = false } = {}) {
  const sub = createSub(0, 0, 0), camera = new THREE.PerspectiveCamera(75, aspect, 0.05, 200), rand = dice(seed), g = { real: 0, heard: [], rushes: [], buzz: [], top: 0, lens: 0, streak: 0 };
  const life = { swimmers: [], school: null, jelly: () => ({ d: { scale: [1, 1], speed: 0.03, r: 0.3 }, geo: { boundingBox: new THREE.Box3(new THREE.Vector3(-0.2, -1, -0.2), new THREE.Vector3(0.2, 0.2, 0.2)) } }),
    place(id, x, y, z, sc) { const mesh = { position: new THREE.Vector3(x, y, z), rotation: new THREE.Euler(), material: { uniforms: { uPhase: { value: 0 } } } }; life.swimmers.push({ id, mesh, dir: new THREE.Vector3(0, 1, 0), speed: 0, r: 0.3 * sc, flash: 0 }); return mesh; },
    each() {}, outline: () => null };
  const mission = { def: { special: [] }, cool: 0, shots: 0, shoot() { mission.shots++; return null; } };
  const ui = { begin() {}, caption() {}, mark() {}, frame() {}, hush() {}, leave() {}, banner() {}, miss() {}, card() {}, unname() {}, heard() { g.heard.push(g.real); } };
  const audio = new Proxy({}, { get: (o, k) => (k === 'rush' ? (dur, vol) => g.rushes.push([+g.real.toFixed(3), dur, vol]) : () => {}) });
  const rush = new Rush(new THREE.Scene(), { rand, calm });
  const run = new Drop({ rush, site: SITES[2], sub, seabed: { height: () => -floor }, life, targets: { main: { id: 'container', x: 9, y: -floor + 2, z: 0, r: 5 }, each() {} }, mission, camera, audio, env: { heightAt: () => -floor }, ui, book, rand, calm, frenzy, shake: (p) => g.buzz.push([+g.real.toFixed(3), p]), onEnd() {} });
  rush.ready([...new Set(run.passing.flat().map((e) => e.as || e.id))]);
  const tick = (dt = 1 / 60) => {
    camera.position.set(sub.x, sub.y + 0.5, sub.z); camera.rotation.set(0, -sub.yaw, 0); camera.updateMatrixWorld(true);
    const y = sub.y; run.step(dt); rush.update(dt * run.slow, sub.y, (y - sub.y) / dt / run.slow, Math.tan(((75 + FRAME.rush) * Math.PI) / 360), aspect);
    g.real += dt; g.top = Math.max(g.top, run.slow); g.lens = Math.max(g.lens, run.view(75)); g.streak = Math.max(g.streak, run.streak);
  };
  const until = (ok, max = 1500) => { let n = 0; while (!ok() && ++n < max) tick(); assert.ok(n < max, 'it came'); };
  // one fall, from the stop the sub is at to the next: the player's seconds it took. swipeAt: s into it, a second swipe
  const fall = (swipeAt = null) => { const t0 = g.real; run.next(); const m = run.move, i = run.i; let swiped = false; until(() => { if (swipeAt !== null && !swiped && g.real - t0 >= swipeAt) { swiped = true; run.next(); } return run.i > i && (run.mode === 'hold' || swiped); }); return { secs: g.real - t0, m, f: run.falls[i + 1] }; };
  tick();
  return Object.assign(g, { run, rush, sub, camera, tick, until, fall });
}
// how long a fall of T planned seconds takes at `pace` (the pace is come up to over a fifth of a second: Drop.keep)
const takes = (T, pace) => (T + (pace - 1) / 5) / pace;

test('every fall is played DROP.pace times as fast as it is planned, lands on its stop to the centimetre, and loses nothing of what was to pass in it', () => {
  assert.ok(DROP.pace > 1.15 && DROP.pace <= 1.45, 'faster than planned, and no faster than the hunter\'s clicks allow');
  assert.ok(RUSH.click / DROP.pace > 1 / 3, `a click every ${(RUSH.click / DROP.pace).toFixed(2)} s: fewer than three a second`);
  for (const seed of [3, 4, 6, 9]) {
    const g = rig({ seed }), { run } = g, plan = JSON.stringify([run.stops, run.falls, run.passing]);
    let planned = 0, took = 0, landed = 0, snow = 0; const came = new Set();
    while (run.stops[run.i + 1] && run.stops[run.i + 1].kind !== 'close') {
      const k = run.i + 1, want = run.passing[k].map((e) => e.id), t0 = g.real; run.next();
      const T = run.move.T, fast = run.stops[k].kind === 'floor' ? 1 : DROP.pace; assert.equal(T, run.falls[k].T, 'the plan\'s own length');
      assert.ok(Math.abs(g.rushes.at(-1)[1] - T / fast) < 1e-9, 'the rush of water lasts as long as the fall is played');
      g.until(() => {
        // (the snow is seen to pass at a speed the eye can follow, and that speed goes up with the pace of the fall)
        const vy = g.sub.vy, seen = DROP.snow * DROP.pace; if (run.mode === 'fall' && run.slow === DROP.pace && Math.abs(vy) > seen) { snow++; assert.ok(Math.abs(run.drag - (vy - Math.sign(vy) * seen)) < 1e-9, 'the snow is sped with the sub'); }
        for (const kind of Object.values(g.rush.kinds)) if (kind.live && kind.items.some((f) => f.on)) came.add(kind.id); return run.mode === 'hold'; });
      // (the last fall, onto the seabed, at the pace it was planned: the landing is seen from outside, for as long as it was)
      const secs = g.real - t0, landing = run.stops[k].kind === 'floor'; planned += T; took += secs; landed += landing;
      assert.ok(Math.abs(secs - (landing ? T : takes(T, DROP.pace))) < 0.06, `seed ${seed}, fall ${k}: ${secs.toFixed(2)} s for one planned at ${T.toFixed(2)}`);
      assert.ok(Math.abs(depthOf(g.sub) - run.stops[k].depth) < 0.01, `and it stops at ${run.stops[k].depth} m`);
      for (const id of want) assert.ok(came.has(id), `seed ${seed}, fall ${k}: the ${id} came`);
    }
    assert.equal(landed, 1, 'it came down on the seabed'); assert.ok(snow > 30, `${snow} ticks of fast snow`);
    assert.ok(planned / took > 1.2 && planned / took < DROP.pace + 0.01, `seed ${seed}: ${took.toFixed(1)} s of falling for ${planned.toFixed(1)} planned`);
    assert.equal(JSON.stringify([run.stops, run.falls, run.passing]), plan, 'and the plan is as it was laid');
    assert.equal(g.top, DROP.pace); assert.ok(g.lens <= 75 + FRAME.rush + 1e-9, `the lens opened to ${g.lens.toFixed(1)} degrees`); assert.ok(g.streak <= DROP.streak);
  }
});

test('a player who has asked for less motion gets every fall at its planned pace', () => {
  const g = rig({ seed: 4, calm: true }), { run } = g;
  for (let k = 0; k < 4; k++) { const { secs, m } = g.fall(); assert.ok(Math.abs(secs - m.T) < 0.03, `${secs.toFixed(2)} s for ${m.T.toFixed(2)}`); assert.ok(Math.abs(g.rushes.at(-1)[1] - m.T) < 1e-9, 'and the sound of it its planned length'); }
  const { secs, m } = g.fall(0.3); assert.ok(Math.abs(secs - m.T) < 0.03, 'and a second swipe does not hurry it');
  assert.equal(g.top, 1); assert.equal(run.hurried, false); assert.equal(g.streak, 0);
});

test('a second swipe in a fall hurries it: twice as fast from there, the stop gone straight past, and the next fall at the usual pace again', () => {
  const g = rig({ seed: 4 }), { run } = g;
  g.fall(); g.fall();
  // an ordinary fall, lit: find one
  let k = run.i + 1; while (run.falls[k].dark || run.falls[k].hunt || run.falls[k].whale) { g.fall(); k = run.i + 1; }
  const T = run.falls[k].T, sounds = g.rushes.length, buzz = g.buzz.length, t0 = g.real;
  run.next(); assert.equal(run.pace, DROP.pace); g.until(() => g.real - t0 >= 0.5);
  assert.ok(Math.abs(g.rushes.at(-1)[1] - T / DROP.pace) < 1e-9, 'the rush of water lasts as long as the fall does, not as long as it was planned');
  const done = run.move.t; assert.equal(run.next(), false, 'not a new fall'); assert.equal(run.queued, true); assert.equal(run.pace, DROP.hurry); assert.equal(run.hurried, true);
  // the rush of water is cut to what is left of it, and the hand feels it
  const [, dur, vol] = g.rushes.at(-1); assert.equal(g.rushes.length, sounds + 2); assert.ok(Math.abs(dur - (T - done) / DROP.hurry) < 1e-9 && vol === 0.7); assert.equal(g.buzz.length, buzz + 1);
  run.next(); assert.equal(g.rushes.length, sounds + 2, 'and a third swipe is nothing more');
  let landed = null; g.until(() => { if (run.i === k && landed === null) landed = [g.real - t0, depthOf(g.sub), run.slow]; return run.i === k; });
  const left = (T - done) / DROP.hurry;
  assert.ok(landed[0] > 0.5 + left - 0.05 && landed[0] < 0.5 + left + 0.25, `${landed[0].toFixed(2)} s in all, for a fall planned at ${T.toFixed(2)}`);
  assert.ok(landed[0] < takes(T, DROP.pace) - 0.3, 'sooner than it would have been');
  assert.ok(Math.abs(landed[1] - run.stops[k].depth) < 0.01, 'through its stop to the centimetre');
  // it went straight on (a swipe in a fall always did), and the fall it went on into is not hurried
  assert.equal(run.mode, 'fall'); assert.equal(run.queued, false); assert.ok(run.slow <= DROP.pace + 1e-9, `on into the next at ${run.slow.toFixed(2)}`); assert.equal(run.pace, DROP.pace);
  const t1 = g.real, T2 = run.move.T; g.until(() => run.mode === 'hold'); assert.ok(Math.abs(g.real - t1 - T2 / DROP.pace) < 0.12, 'which takes its usual time');
  assert.ok(g.lens <= 75 + FRAME.rush + 1e-9); assert.ok(g.streak <= DROP.streak + 1e-9 && g.streak > 1, `the snow drawn out ${g.streak.toFixed(2)} times`);
});

test('the falls an animal keeps time in are not hurried: the one in the dark, and the hunter\'s, whose clicks stay under three a second', () => {
  let hunts = 0, darks = 0;
  for (const seed of [3, 4, 6, 9, 11, 12, 14, 17, 21]) {
    const g = rig({ seed }), { run } = g;
    // (not the last fall, to the seabed: a swipe kept for that landing is the swipe that ends the dive)
    while (run.stops[run.i + 1] && run.stops[run.i + 1].kind !== 'floor') {
      const k = run.i + 1, f = run.falls[k], kept = f.dark || f.hunt, heard = g.heard.length;
      const { secs } = g.fall(0.3);      // a second swipe in every fall of the dive
      if (kept) {
        assert.ok(Math.abs(secs - takes(f.T, DROP.pace)) < 0.08, `seed ${seed}: the ${f.hunt ? 'hunt' : 'dark fall'} took ${secs.toFixed(2)} s, planned at ${f.T}`);
        if (f.hunt) { hunts++; const at = g.heard.slice(heard); assert.ok(at.length > 2, 'it was heard'); for (let n = 1; n < at.length; n++) assert.ok(at[n] - at[n - 1] > 0.34, `two clicks ${(at[n] - at[n - 1]).toFixed(2)} s apart`); } else darks++;
      } else if (k > 0) assert.ok(secs < takes(f.T, DROP.pace) - 0.25, `seed ${seed}, fall ${k}: hurried (${secs.toFixed(2)} s for ${f.T.toFixed(2)})`);
      if (run.mode !== 'hold') g.until(() => run.mode === 'hold' || run.i > k);
      if (run.mode !== 'hold') { const i = run.i; g.until(() => run.mode === 'hold'); assert.ok(run.i >= i); }
    }
    assert.ok(g.top <= DROP.hurry + 1e-9);
  }
  assert.ok(hunts >= 3 && darks >= 3, `${hunts} hunts and ${darks} dark falls were tried`);
});

test('beside a giant: the sound of going on is as long as what is left of the fall as it is played, and a swipe there is one rush of water, not two', () => {
  for (const seed of [4, 6, 9]) {
    // let go of by the clock: the fall goes on at its pace, and the sound ends with it or just before, as it did
    const g = rig({ seed }), { run } = g;
    run.next(); g.until(() => run.mode === 'hold'); run.press(); run.next(); g.until(() => run.beside); const n0 = g.rushes.length; g.until(() => !run.beside);
    assert.equal(g.rushes.length, n0 + 1); const [, dur] = g.rushes.at(-1), t0 = g.real; g.until(() => run.mode === 'hold');
    const left = g.real - t0; assert.ok(dur <= left + 0.05 && dur > left - 0.5, `seed ${seed}: a sound of ${dur.toFixed(2)} s for ${left.toFixed(2)} s of fall`);
    // swiped away from: hurried, with the one sound and the one buzz
    const h = rig({ seed }), r = h.run;
    r.next(); h.until(() => r.mode === 'hold'); r.press(); r.next(); h.until(() => r.beside); for (let n = 0; n < 30; n++) h.tick();
    const n1 = h.rushes.length, buzz = h.buzz.length; assert.equal(r.next(), false);
    assert.equal(h.rushes.length, n1 + 1, `seed ${seed}: one rush of water`); assert.equal(r.beside, null); assert.equal(r.hurried, true); assert.equal(r.pace, DROP.hurry);
    assert.ok(h.buzz.length > buzz, 'and the hand feels the hurry');
  }
});

test('the last fall, onto the seabed, is not hurried: a swipe in it is kept for the landing, as it always was', () => {
  const g = rig({ seed: 4 }), { run } = g;
  while (run.stops[run.i + 1].kind !== 'floor') g.fall();
  const t0 = g.real, sounds = g.rushes.length; run.next(); const T = run.move.T; assert.equal(run.pace, 1);
  assert.ok(Math.abs(g.rushes.at(-1)[1] - T) < 1e-9); g.until(() => g.real - t0 > 0.4);
  assert.equal(run.next(), false); assert.equal(run.queued, true); assert.equal(run.pace, 1); assert.equal(run.hurried, false); assert.equal(g.rushes.length, sounds + 1, 'no second rush of water');
  const k = run.i + 1; g.until(() => run.i === k); assert.ok(Math.abs(g.real - t0 - T) < 0.06, `${(g.real - t0).toFixed(2)} s for a landing planned at ${T.toFixed(2)}`);
  assert.ok(Math.abs(depthOf(g.sub) - run.stops[k].depth) < 0.01); assert.ok(g.top <= DROP.pace + 1e-9);
});

test('the fall a dive opens with is not hurried by a swipe, in the ball of fish or out of it, and the ride home is at its own pace', () => {
  for (const frenzy of [true, false]) {
    const g = rig({ seed: 4, frenzy }), { run } = g;
    run.auto = true; run.next(); assert.equal(!!run.move.frenzy, frenzy); assert.ok(run.move.opening);
    g.until(() => run.move.t > 0.4); assert.equal(run.next(), false); assert.equal(run.queued, false); assert.equal(run.pace, DROP.pace); assert.equal(run.hurried, false);
    const T = run.move.T, t0 = g.real - 0.4 / DROP.pace; g.until(() => run.mode === 'hold'); assert.equal(run.i, 0, 'and its first stop is stopped at');
    assert.ok(g.real - t0 > T / DROP.pace - 0.25, 'in its own time');
  }
  // the ride home, after a last fall that was swiped through: at the pace it was planned, from its first moment
  for (const swipe of [false, true]) {
    const g = rig({ seed: 6 }), { run } = g; g.rush.ready([run.visitor]);
    while (run.stops[run.i + 1] && run.stops[run.i + 1].kind !== 'floor') { run.next(); g.until(() => run.mode === 'hold'); }
    run.next(); if (swipe) { g.until(() => run.move.t > 0.5); run.next(); } else g.until(() => run.mode === 'hold');
    g.until(() => { if (run.mode === 'hold' && !run.ended) run.next(); return !!(run.move && run.move.home && !run.move.due); }, 4000);
    g.top = 0; const t0 = g.real; g.until(() => run.ended, 4000);
    assert.equal(g.top, 1, 'the ride home is not sped'); assert.ok(g.real - t0 > DROP.home - 0.7, `${(g.real - t0).toFixed(2)} s of it`);
  }
  const drop = readFileSync(new URL('../src/drop.js', import.meta.url), 'utf8');
  assert.match(drop, /if \(this\.calm \|\| this\.mode !== 'fall' \|\| !m \|\| m\.home \|\| m\.to\.kind === 'floor'\) return 1;/);
});

test('the prompt to hurry is for a player who has dived before, once a dive, and says what a mouse does where there is one', () => {
  const lures = (book) => { const g = rig({ seed: 4, book }), seen = []; for (let k = 0; k < 4; k++) { const i = g.run.i; g.run.next(); g.until(() => { if (g.run.mode === 'fall') seen.push([i, g.run.lure, g.run.move.t]); return g.run.mode === 'hold'; }); } return { g, seen }; };
  const first = lures({ species: {} });
  assert.ok(!first.seen.some(([, w]) => /hurry/.test(w)), 'not on a first dive: that one teaches the camera');
  const again = lures({ species: { nettle: 1, anchovy: 1, hake: 1, armhook: 1 } }), said = again.seen.filter(([, w]) => w === 'swipe again to hurry on');
  assert.ok(said.length > 20, 'said'); assert.ok(said.every(([i, , t]) => i === 1 && t > 0.5), 'in the fall after the second stop, once it is under way');
  assert.equal(again.g.run.falls[2].dark || again.g.run.falls[2].hunt || again.g.run.falls[2].whale || false, false);
  // (on a first dive not even in water with nothing in it to tap: nothing passing has a name there, so the camera's own prompt is silent)
  for (const [book, said] of [[{ species: {} }, false], [{ species: { nettle: 1 } }, true]]) {
    const q = rig({ seed: 4, book }); q.fall(); q.fall(); Object.defineProperty(q.rush, 'call', { get: () => '' });
    const seen = new Set(); q.run.next(); q.until(() => { seen.add(q.run.lure); return q.run.mode === 'hold'; });
    assert.equal(seen.has('swipe again to hurry on'), said, said ? 'a second dive' : 'a first dive');
  }
  // taken up, it is not said again on that dive
  const g = rig({ seed: 4, book: { species: { nettle: 1, anchovy: 1, hake: 1, armhook: 1 } } }); g.fall(); g.fall();
  g.run.next(); g.until(() => g.run.lure === 'swipe again to hurry on'); g.run.next(); assert.equal(g.run.lure, ''); assert.equal(g.run.hurried, true);
  const ui = readFileSync(new URL('../src/dropui.js', import.meta.url), 'utf8');
  assert.match(ui, /\.replace\('swipe up', 'press space'\)\.replace\('swipe again', 'press space again'\)/);
  assert.match(ui, /\$\{this\.mouse \? 'Click' : 'Tap'\} an animal, at a stop or as it goes past/, 'and the card at the end of a dive with no pictures says so too');
  assert.match(ui, /el\('i', \/swipe\|space\/\.test\(want\) \? 'q-up' : 'q-tap'\)/, 'and it wears the arrow, not the shutter');
});
