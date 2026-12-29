// The full dive runs its own clock fast through open water, and a computer opens in the quick dive.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as phys from '../src/subphysics.js';
import { SITES } from '../src/sites.js';
import { Mission, Clock, WARPS, CLOCK, paceFor } from '../src/mission.js';

const read = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
// A dive of the full simulation, stepped as the page steps it (main.js tick: the clock is asked how many steps this
// tick takes, the sub is stepped that often with the keys as they are, the dive is told). Nobody is at the keys but
// the ones pressed here.
function dive(site, { atBottom = false, floor = site.targetDepth, auto = true } = {}) {
  const said = [], hud = new Proxy({}, { get: (o, k) => (k === 'say' ? (who, text) => said.push(text) : k === 'setHint' ? (key, text) => { g.hint = key ? `${key}: ${text}` : null; if (key && g.hints.at(-1) !== g.hint) g.hints.push(g.hint); } : () => {}) });
  const s = phys.createSub(0, 0), env = { heightAt: () => -floor };
  // (the sub as the page launches it, main.js startDive: ballasted for the site; or near the bottom, trimmed and holding its depth)
  if (atBottom) { s.mbt = 0; s.mbtTarget = 0; s.descentWeights = 0; s.y = -floor + phys.SUB.skid + 3.2; s.vb = phys.SUB.trimVb; for (let i = 0; i < 40; i++) s.vb = Math.min(phys.SUB.vbCapacity, Math.max(0, s.vb + phys.netBuoyancyKg(s))); s.hover = true; s.hoverY = s.y; }
  else phys.ballastFor(s, site.targetDepth);
  const targets = { main: { id: 'x', x: 40, y: -floor, z: 40, r: 5 }, each() {} }, life = { each() {} };
  const m = new Mission({ site, hud, sub: s, targets, life, seabed: { height: () => -floor }, atBottom, book: { species: {}, dives: [] }, audio: null });
  const g = { s, m, said, clock: new Clock(auto), warp: 1, real: 0, input: {}, hint: null, hints: [], fastest: 1, hits: 0 };
  g.tick = (dt = 1 / 30) => {
    const i = g.input;
    g.warp = g.clock.tick(dt, m, !!(i.fwd || i.side || i.vert || i.yaw || i.pump)); g.fastest = Math.max(g.fastest, g.warp);
    for (let k = 0; k < g.warp; k++) { phys.stepSub(s, i, dt, env); for (const e of s.events) { if (e.type === 'impact') g.hits++; m.onEvent(e); } s.events.length = 0; }
    m.update(dt, { camera: null, lampLevel: 0, warp: g.warp, auto: g.clock.auto, view: 'chase' });
    g.real += dt;
  };
  g.until = (ok, most = 3 * 3600) => { const t0 = g.real; while (!ok() && g.real - t0 < most) g.tick(); return g.real - t0; };
  g.wait = (secs) => g.until(() => false, secs);
  g.depth = () => phys.depthOf(s);
  return g;
}
// what a pilot does on the way down, as the ship and the prompts say: the tanks, then both weights three seconds after
// the ship asks, then driven down (F) and held over the mud (H)
function fly(g) {
  phys.ventBallast(g.s);
  const t0 = g.real; let asked = null;
  g.until(() => {
    if (asked === null && g.m.flags.dropCall) asked = g.real;
    if (asked !== null && g.real - asked > 3 && g.s.descentWeights) { phys.dropDescentWeight(g.s); phys.dropDescentWeight(g.s); }
    g.input = g.s.descentWeights === 0 && g.s.altitude >= 4 && !g.s.hover ? { vert: -1 } : {};
    if (g.s.descentWeights === 0 && g.s.altitude < 4 && !g.s.hover) phys.toggleHover(g.s);
    return g.s.hover && Math.abs(g.s.vy) < 0.05;
  }, 6 * 3600);
  g.input = {};
  return g.real - t0;
}

test('the numbers the clock is set by are the sub\'s own, at their slowest: how fast it sinks, and how fast it comes up on one weight and on none', () => {
  const flat = { heightAt: () => -5000 }, run = (s, secs) => { for (let t = 0; t < secs; t += 0.1) phys.stepSub(s, {}, 0.1, flat); };
  const got = { sink: [], 1: [], 0: [] };
  // each site's own sub, ballasted as the page launches it, near the top of its water, in the middle and near the bottom
  for (const site of SITES) for (const depth of [CLOCK.home + 20, site.targetDepth / 2, site.targetDepth - 30]) {
    const s = phys.ballastFor(phys.createSub(0, 0), site.targetDepth); phys.ventBallast(s); s.y = -depth; s.mbt = 0;
    run(s, 600); got.sink.push(-s.vy);
    phys.dropDescentWeight(s); phys.dropDescentWeight(s);
    for (const left of [1, 0]) { phys.dropAscentWeight(s); assert.equal(s.ascentWeights, left); run(s, 400); got[left].push(s.vy); }
  }
  for (const [name, said, list] of [['sinks', CLOCK.sink, got.sink], ['rises on one weight', CLOCK.rise[1], got[1]], ['rises on none', CLOCK.rise[0], got[0]]]) {
    const least = Math.min(...list), most = Math.max(...list);
    assert.ok(said <= least + 0.005 && said > least - 0.03, `it ${name} at ${least.toFixed(3)} to ${most.toFixed(3)} m/s, and the clock is set by ${said}`);
  }
});

test('the clock for a leg is the slowest that brings it inside a minute, or the fastest there is', () => {
  assert.deepEqual(WARPS, [1, 4, 16, 64]);
  assert.equal(paceFor(25, 0.6), 1, 'a short one is left at the real pace'); assert.equal(paceFor(0, 0.6), 1); assert.equal(paceFor(-30, 0.6), 1);
  const far = (site) => site.targetDepth - CLOCK.real - CLOCK.top;
  assert.deepEqual(SITES.map((s) => paceFor(far(s), CLOCK.sink)), [16, 64, 64, 64]);
  for (const site of SITES.slice(0, 3)) {
    const w = paceFor(far(site), CLOCK.sink), i = WARPS.indexOf(w);
    assert.ok(far(site) / (CLOCK.sink * w) <= CLOCK.within, `${site.id}: ${(far(site) / (CLOCK.sink * w)).toFixed(0)} s at ${w} times`);
    assert.ok(far(site) / (CLOCK.sink * WARPS[i - 1]) > CLOCK.within, `${site.id}: and no slower would do`);
  }
  assert.equal(paceFor(1e6, 0.1), 64, 'never faster than the fastest');
  assert.ok(CLOCK.call < CLOCK.real, 'the ship asks for the weights with the clock at the real pace');
});

test('from the surface to holding over the seabed is about two minutes at every site, with nothing pressed but what the ship asks for', () => {
  const took = {};
  for (const site of SITES) {
    const g = dive(site);
    g.wait(2); assert.equal(g.warp, 1, 'on the surface the clock is real time'); assert.equal(g.m.autoWarp(), 1);
    const t = fly(g); took[site.id] = t;
    assert.ok(t < 190, `${site.id}: ${t.toFixed(0)} s from venting the tanks to holding ${g.s.altitude.toFixed(1)} m over the seabed`);
    assert.equal(g.fastest, paceFor(site.targetDepth - CLOCK.real - CLOCK.top, CLOCK.sink), 'at the speed settled for it, and no other');
    assert.equal(g.hits, 0); assert.equal(g.s.hull, 100); assert.equal(g.s.descentWeights, 0);
    assert.ok(g.hints.includes('F: drive down to the seabed, then H to hold your depth'), `${site.id}: and the pilot was told how to fly the last of it`);
    g.wait(1); assert.doesNotMatch(g.hint || '', /drive down/, 'till it was flown');
    assert.ok(g.s.altitude > 1 && g.s.altitude < 4.5, 'held clear of the mud');
    // at the sub's own pace the same pilot took this long
    const h = dive(site, { auto: false }), was = fly(h);
    assert.equal(h.fastest, 1); assert.ok(was / t > 5 && was > 10 * 60, `${site.id}: it was ${(was / 60).toFixed(1)} minutes`);
    if (process.env.SHOW) console.log(`${site.id}: ${t.toFixed(0)} s now, ${(was / 60).toFixed(1)} min at the sub's own pace`);
    assert.ok(Math.abs(was / 60 - site.targetDepth / 40) < 2.5, `${site.id}: the chart says ${Math.round(site.targetDepth / 40)} minutes, and it is ${(was / 60).toFixed(1)}`);
  }
  assert.ok(Math.max(...Object.values(took)) - Math.min(...Object.values(took)) < 90, 'and the deep sites are no long wait beside the shallow one');
});

test('near the seabed the clock is at the real pace before the ship asks for the weights, and a pilot who does nothing gets a knock, not a wreck', () => {
  const g = dive(SITES[2]); phys.ventBallast(g.s);
  g.until(() => g.warp > 1, 60); assert.equal(g.warp, 64);
  g.until(() => g.warp === 1); assert.ok(g.s.altitude < CLOCK.real && g.s.altitude > CLOCK.real - 1, `real time from ${g.s.altitude.toFixed(1)} m up`);
  assert.ok(!g.m.flags.dropCall, 'the ship has not asked yet');
  const t0 = g.real; g.until(() => g.m.flags.dropCall, 60);
  assert.ok(g.s.altitude < CLOCK.call && g.s.altitude > CLOCK.call - 0.5); assert.equal(g.warp, 1);
  g.wait(5); assert.match(g.said.join(' | '), /Drop both descent weights now/); assert.match(g.hint, /^G: drop a descent weight/);
  const lead = g.until(() => g.hits > 0 || g.s.grounded, 120);
  assert.ok(lead > 15, `${lead.toFixed(0)} s from the call to the mud for a pilot who does nothing`);
  g.wait(3); assert.ok(g.s.hull >= 85 && g.s.hull < 100, `hull ${g.s.hull}`); assert.equal(g.m.phase, 'bottom'); assert.equal(g.warp, 1);
  assert.ok(g.real - t0 > 0);
});

test('a hand on the keys gives the real pace: a flight key held does not fly the sub sixty-four times as fast', () => {
  for (const auto of [true, false]) {
    const g = dive(SITES[3], { auto }); phys.ventBallast(g.s);
    if (!auto) { g.until(() => g.m.maxWarp() > 1, 60); g.clock.key(g.m); g.clock.key(g.m); g.clock.key(g.m); assert.equal(g.clock.set, 64); }
    g.until(() => g.warp === 64, 60); g.wait(2);
    const x0 = g.s.x, z0 = g.s.z, yaw0 = g.s.yaw, d0 = g.depth();
    g.input = { fwd: 1, yaw: 1 }; g.tick(); assert.equal(g.warp, 1, 'at once'); g.wait(5); assert.equal(g.warp, 1);
    const went = Math.hypot(g.s.x - x0, g.s.z - z0), turned = Math.abs(g.s.yaw - yaw0);
    assert.ok(went < 8 && went > 0.2, `${went.toFixed(1)} m in five seconds at full ahead`); assert.ok(turned < 3, `turned ${turned.toFixed(2)} rad`);
    assert.ok(g.depth() - d0 < 5, 'and sinking at its own pace meanwhile');
    g.input = {}; g.wait(CLOCK.hands - 0.2); assert.equal(g.warp, 1, 'for a moment after the key is let go');
    g.wait(0.4); assert.equal(g.warp, 64, 'and then fast again');
    // a photograph holds the water still for longer, so that the picture can be looked at
    g.clock.shot(); g.wait(CLOCK.shot - 0.3); assert.equal(g.warp, 1); g.wait(0.6); assert.equal(g.warp, 64);
    // and a key touched after the photograph, or held while it is taken, does not cut that short
    g.clock.shot(); g.wait(0.5); g.input = { yaw: 1 }; g.wait(0.2); g.input = {}; g.wait(CLOCK.shot - 1); assert.equal(g.warp, 1, 'a tap of a key half a second after the picture'); g.wait(0.6); assert.equal(g.warp, 64);
    g.input = { yaw: -1 }; g.wait(0.3); g.clock.shot(); g.wait(0.2); g.input = {}; g.wait(CLOCK.shot - 0.5); assert.equal(g.warp, 1, 'a key held as the picture is taken'); g.wait(0.6); assert.equal(g.warp, 64);
  }
});

test('T gives the real pace back the first time, then goes round the speeds, and from then on the clock is the pilot\'s', () => {
  const g = dive(SITES[1]);
  assert.equal(g.clock.key(g.m), false, 'on the surface the clock cannot be run fast'); assert.equal(g.clock.auto, true, 'and that was no choice of pace');
  phys.ventBallast(g.s); g.until(() => g.warp > 1, 60); assert.equal(g.warp, 64);
  assert.match(g.hint, /^T: the clock is running 64 times fast: T or any flight key for the real pace$/);
  assert.equal(g.clock.key(g.m), true); g.tick(); assert.equal(g.warp, 1, 'the first press: the real pace'); assert.equal(g.clock.auto, false);
  g.wait(20); assert.equal(g.warp, 1, 'and it stays there'); assert.match(g.hint, /^T: run the clock faster$/);
  for (const w of [4, 16, 64, 1, 4]) { g.clock.key(g.m); g.tick(); assert.equal(g.warp, w); }
  // pressed with a hand on the keys, or just after a photograph, when the pace of the moment is the real one
  // already: the dive was running the clock, so it is still the real pace that T gives, and for good
  for (const how of ['key', 'shot']) {
    const k = dive(SITES[2]); phys.ventBallast(k.s); k.until(() => k.warp === 64, 60); k.wait(1);
    if (how === 'key') { k.input = { fwd: 1 }; k.wait(0.5); } else { k.clock.shot(); k.wait(1); }
    assert.equal(k.warp, 1); assert.equal(k.clock.key(k.m), true); k.input = {}; k.wait(8);
    assert.equal(k.warp, 1, `T pressed ${how === 'key' ? 'with a key down' : 'a second after a photograph'}`); assert.equal(k.clock.set, 1); assert.equal(k.clock.auto, false);
  }
  // (holding a depth in open water the dive is not running the clock, and T there runs it faster, as the hint says)
  const hv = dive(SITES[2]); phys.ventBallast(hv.s); hv.until(() => hv.warp === 64, 60); phys.toggleHover(hv.s); hv.wait(1); assert.equal(hv.warp, 1);
  hv.clock.key(hv.m); hv.tick(); assert.equal(hv.warp, 4);
  // set by hand, it is real time for good once the seabed is near, as it always was
  g.clock.key(g.m); g.clock.key(g.m); g.tick(); assert.equal(g.warp, 64);
  g.until(() => g.s.altitude < CLOCK.real); g.tick(); assert.equal(g.warp, 1); assert.equal(g.clock.set, 1);
  // and nothing sets it for the pilot on the way up
  phys.dropDescentWeight(g.s); phys.dropDescentWeight(g.s); phys.dropAscentWeight(g.s);
  g.until(() => g.m.phase === 'ascent' && g.s.altitude > 200, 1200); g.wait(10); assert.equal(g.warp, 1);
  // a player who has asked for less motion runs the clock by hand from the start
  const c = dive(SITES[0], { auto: false }); phys.ventBallast(c.s); c.until(() => c.depth() > 120, 600); assert.equal(c.fastest, 1);
  assert.match(read('main.js'), /G\.clock = new Clock\(!calm\);/);
});

test('the way up is run fast too once a weight has been dropped for home, and not for a pilot who is only rising, or holding a depth', () => {
  // from a dive started near the bottom, and from one flown down from the surface: a weight or both
  for (const site of [SITES[0], SITES[3]]) for (const flown of [false, true]) for (const drops of [1, 2]) {
    const g = dive(site, { atBottom: !flown }), what = `${site.id}, ${flown ? 'flown down' : 'started near the bottom'}, ${drops} dropped`;
    if (flown) fly(g);
    assert.equal(g.m.phase, 'bottom'); assert.equal(g.s.hover, true); g.fastest = 1; g.wait(5); assert.equal(g.fastest, 1, 'nothing on the seabed');
    for (let k = 0; k < drops; k++) phys.dropAscentWeight(g.s);
    assert.equal(g.s.hover, false, 'the weight going lets go of depth hold');
    const up = g.until(() => g.depth() < CLOCK.home, 3 * 3600), pace = paceFor(site.targetDepth - CLOCK.home, CLOCK.rise[2 - drops]);
    assert.equal(g.fastest, pace, what); assert.ok(up < (pace === 64 && site === SITES[3] ? 240 : 100), `${what}: ${up.toFixed(0)} s to ${CLOCK.home} m`);
    if (process.env.SHOW) console.log(`${what}: ${up.toFixed(0)} s up at ${pace} times`);
    g.tick(); assert.equal(g.warp, 1, 'and the last of it is at the real pace');
    assert.match(g.said.join(' | '), /Otter is off the bottom, with [\d,]+ metres to climb\./); assert.doesNotMatch(g.said.join(' | '), /minutes to the surface/);
  }
  // rising with both ascent weights still on: the phase turns to ascent 150 m off the ground, and the clock is left alone
  const g = dive(SITES[3], { atBottom: true }); phys.toggleHover(g.s);
  g.input = { vert: 1 }; g.until(() => g.m.phase === 'ascent', 900); assert.equal(g.m.phase, 'ascent');
  g.input = {}; g.wait(30); assert.equal(g.fastest, 1); assert.equal(g.m.autoWarp(), 1);
  // on the way down, holding a depth: nothing is waited for there
  const h = dive(SITES[3]); phys.ventBallast(h.s); h.until(() => h.warp === 64, 60); h.wait(3);
  phys.toggleHover(h.s); h.tick(); assert.equal(h.warp, 1); h.wait(10); assert.equal(h.warp, 1);
  phys.toggleHover(h.s); h.wait(1); assert.equal(h.warp, 64);
});

test('the page keeps the dive\'s clock: asked every tick with the keys as they are, T is its key, and a photograph is told to it', () => {
  const main = read('main.js');
  assert.match(main, /G\.warp = G\.clock\.tick\(dt, G\.mission, !!\(input\.fwd \|\| input\.side \|\| input\.vert \|\| input\.yaw \|\| input\.pump\)\);/);
  assert.match(main, /if \(!G\.clock\.key\(G\.mission\)\) hud\.say\(null, 'The clock only runs fast in open water/);
  assert.equal(main.match(/G\.shot = true; G\.clock\.shot\(\);/g).length, 2, 'the key and the click');
  assert.match(main, /warp: G\.warp, auto: G\.clock\.auto, view: G\.view/);
  assert.ok(!/WARPS/.test(main), 'one list of speeds, the dive\'s');
  // the weights key: a press too many, 3 of the dive's seconds after the last, must not start the way home, and with
  // the clock running fast three of the dive's seconds are a twentieth of one of the pilot's. So each press holds it.
  assert.match(main, /if \(s\.descentWeights > 0\) \{ phys\.dropDescentWeight\(s\); G\.weightT = s\.t; \}\s*\n\s*else if \(s\.t - \(G\.weightT \?\? -99\) > 3\) phys\.dropAscentWeight\(s\);\s*\n\s*G\.clock\.hold\(CLOCK\.weights\);/);
  assert.ok(CLOCK.weights > 3, 'for longer than that');
  {
    const g = dive(SITES[3]); phys.ventBallast(g.s); g.until(() => g.warp === 64, 60); g.wait(1);
    // (the key, as main.js has it)
    let last = null; const press = () => { if (g.s.descentWeights > 0) { phys.dropDescentWeight(g.s); last = g.s.t; } else if (g.s.t - (last ?? -99) > 3) phys.dropAscentWeight(g.s); g.clock.hold(CLOCK.weights); };
    press(); g.wait(0.25); press(); g.wait(0.25); press(); g.wait(1); press(); g.wait(1);
    assert.equal(g.s.descentWeights, 0); assert.equal(g.s.ascentWeights, 2, 'three and four presses in open water are two'); assert.equal(g.m.phase, 'descent');
    g.wait(2.5); press(); assert.equal(g.s.ascentWeights, 1, 'and one meant, seconds later, is taken');
  }
  // the launch ballast is the one these tests fly
  assert.match(main, /phys\.ballastFor\(s, site\.targetDepth\);/);
  // what the pause sheet and the chart say of the clock is what it does
  assert.match(read('screens.js'), /\['T', 'change how fast the clock runs'\]/); assert.ok(!/run the clock faster/.test(read('screens.js')));
  const chart = read('chart.js');
  assert.match(chart, /calm \? `The whole dive, flown from the keyboard: about \$\{mins\} minutes to the seabed, or a couple with the clock run fast \(T\)\.`/, 'a player who runs the clock by hand is not promised one that runs itself');
  assert.match(chart, /const mins = Math\.round\(s\.targetDepth \/ 40\);/);
  // the quick dive has no such clock
  assert.match(main, /if \(!G\.paused && G\.quick\) \{\s*\n[^\n]*\n\s*G\.warp = 1;/);
});

test('a computer opens in the quick dive as a phone does, and the chart is still a word away', () => {
  const main = read('main.js');
  assert.match(main, /if \(!id && \(q !== null \? q !== '0' : !params\.has\('chart'\)\)\) \{\s*\n[^\n]*\n\s*await startDive\(quickSite\(q\), \{ quick: true \}\);/);
  assert.ok(!/coarse && !params\.has\('chart'\)/.test(main));
  // the two ways back to the chart from a quick dive: the card at its end, and the pause sheet
  assert.match(read('dropui.js'), /chart\.addEventListener\('click', \(\) => this\.on\.chart && this\.on\.chart\(\)\)/);
  assert.match(read('screens.js'), /onChart/);
});
