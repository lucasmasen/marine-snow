// The dive that opens in a ball of anchovies, with a humpback whale coming up through it (src/rush.js, src/drop.js,
// src/pass-whales.js): node --test tests/frenzy.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as THREE from '../vendor/three.module.js';
import { PASSERS, RUSH, Rush, planRush, whaleFall } from '../src/rush.js';
import { planLooms } from '../src/loom.js';
import { Drop, DROP, FRAME, planDrop, fallsOf, fallTime } from '../src/drop.js';
import { SPECIES, whereToLook } from '../src/species.js';
import { SITES } from '../src/sites.js';
import { createSub, SUB } from '../src/subphysics.js';
import { humpback, blueWhale, HUMPBACK } from '../src/pass-whales.js';

const dice = (seed) => { let s = seed * 48271 % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const SLOPE = Math.tan((75 * Math.PI) / 360), B = RUSH.ball;
const stopsOf = (site, seed) => { const stops = planDrop({ floor: site.targetDepth, rand: dice(seed) }); stops.push({ kind: 'floor', id: 'floor', depth: Math.round(site.targetDepth - SUB.skid - DROP.hover) }); return stops; };
const live = (rush, id) => Object.values(rush.kinds).filter((k) => k.id === id).flatMap((k) => k.items.filter((f) => f.on));

// a sea with nothing in it but what a test sends: the eye stays where it is put, the sub sinks at vy
function sea({ calm = false, seed = 3, list, T = 20, deep = 100 }) {
  const rush = new Rush(new THREE.Scene(), { calm, rand: dice(seed) }), eye = new THREE.Vector3(5, 1 - deep, 8), s = { y: -deep };
  const camera = new THREE.PerspectiveCamera(75, 0.46, 0.05, 200);
  rush.ready([...new Set(list.map((e) => e.id))]);
  rush.begin(list, T, 0, eye, s.y);
  const look = () => { camera.position.set(eye.x, s.y + 1, eye.z); camera.rotation.set(0, 0, 0); camera.updateMatrixWorld(true); };
  const run = (secs, vy = 0, each = null, dt = 1 / 60) => { for (let n = Math.round(secs / dt); n > 0; n--) { s.y += vy * dt; look(); rush.update(dt, s.y, -vy, SLOPE, 0.46); if (each) each(); } };
  look();
  return { rush, camera, run, s };
}
const BALL = [{ id: 'anchovy', u: 0.01, ball: true }];

test('left alone, nothing changes: a dive opens in the ball of fish only where it is asked for, and then only its first fall is different', () => {
  let n = 0;
  for (const site of SITES) for (let k = 0; k < 80; k++) {
    const stops = stopsOf(site, k * 31 + 7), off = fallsOf(stops), on = fallsOf(stops, false, true);
    assert.deepEqual(fallsOf(stops, false, false), off);
    assert.ok(!off.some((f) => 'frenzy' in f), 'no fall is marked unless it is asked for');
    const plain = planRush({ falls: off, rand: dice(k + 1) });
    assert.ok(!plain.flat().some((e) => e.id === 'humpback' || e.ball || e.lunge), 'and the humpback is in none of them');
    // asked for: the same stops, the same falls after the first, and the first one longer
    assert.deepEqual(on.slice(1), off.slice(1));
    assert.deepEqual(on[0], { ...off[0], frenzy: true, T: DROP.frenzy });
    assert.ok(off[0].T < DROP.frenzy && off[0].T === fallTime(off[0].to));
    const plan = planRush({ falls: on, rand: dice(k + 1) });
    assert.deepEqual(plan[0].map((e) => e.id).filter((id) => PASSERS[id].form !== 'escort'), ['anchovy', 'humpback']);
    assert.deepEqual(plan[0][0], { id: 'anchovy', u: 0.01, ball: true });
    assert.deepEqual(plan[0].at(-1), { id: 'humpback', u: RUSH.lunge, climb: true, lunge: true });
    assert.equal(plan[0].length, 3, 'and between them, one of the hunters that keep pace with the sub');
    assert.ok(PASSERS[plan[0][1].id].form === 'escort' && plan[0][1].u > 0.05 && plan[0][1].u < RUSH.lunge);
    assert.deepEqual(plan[0].map((e) => e.u), plan[0].map((e) => e.u).sort((a, b) => a - b));
    assert.ok(!plan.slice(1).flat().some((e) => e.id === 'humpback' || e.ball || e.lunge), 'the whale that feeds is met nowhere else on the dive');
    assert.ok(plan.slice(1).flat().filter((e) => e.id === plan[0][1].id).length === 0, 'nor is its hunter met twice');
    if (whaleFall(1, on[1].from, on[1].to)) assert.deepEqual(plan[1].map((e) => [e.id, e.climb]), [['blue', true]], 'the blue whale still has the second fall to itself');
    // (and nothing brings it to a stop either)
    const brought = planLooms({ stops, falls: on, passing: plan, visitor: null, rand: dice(k + 3) });
    assert.ok(!Object.values(brought).includes('humpback'));
    n++;
  }
  assert.equal(n, 320);
  // nothing picks it for an ordinary fall, however the dice land
  // (also where no blue whale has the second fall, and a giant is picked for the first)
  for (const falls of [[{ from: 0, to: 16, T: 2.4 }, { from: 16, to: 60, T: 2.6 }, { from: 60, to: 140, T: 3 }], [{ from: 0, to: 16, T: 2.4 }, { from: 16, to: 260, T: 3 }, { from: 260, to: 400, T: 3 }], [{ from: 0, to: 6, T: 2.4 }, { from: 6, to: 60, T: 2.6 }, { from: 60, to: 140, T: 3 }]]) {
    let giants = 0;
    for (let k = 0; k < 300; k++) { const plan = planRush({ falls, rand: dice(k + 11) }).flat(); assert.ok(!plan.some((e) => e.id === 'humpback')); giants += plan.some((e) => PASSERS[e.id].form === 'giant'); }
    assert.ok(giants > 100, 'in falls where giants are picked');
  }
  assert.ok(PASSERS.humpback.feeds && PASSERS.humpback.form === 'giant');
});

test('the ball: every fish of the shoal, turning one way about a point ahead of the window, level with the sub as it sinks, and none against the lens', () => {
  for (const calm of [false, true]) {
    const g = sea({ calm, list: BALL }), near = [];
    g.run(0.3); assert.ok(g.rush.ball, 'it is there from the first moment of the fall');
    const n = live(g.rush, 'anchovy').length; assert.equal(n, calm ? Math.round(PASSERS.anchovy.n * RUSH.calmShare) : PASSERS.anchovy.n);
    g.run(B.rise + 0.3, -2.5, () => { for (const f of live(g.rush, 'anchovy')) near.push(Math.hypot(f.x, f.y, f.z)); });
    const fish = live(g.rush, 'anchovy'), was = fish.map((f) => Math.atan2(f.x, f.z + B.out));
    assert.equal(fish.length, n, 'none is lost as the sub sinks: they keep level with it');
    for (const f of fish) assert.ok(Math.hypot(f.x, f.y, f.z + B.out) < B.r + 1.2, 'all of them within the ball');
    assert.ok(fish.filter((f) => f.z < -1 && Math.abs(f.x) < -f.z * SLOPE * 0.46 && Math.abs(f.y) < -f.z * SLOPE).length > n * 0.3, 'and a good share of them in a phone\'s window');
    g.run(0.1, -2.5, () => { for (const f of live(g.rush, 'anchovy')) near.push(Math.hypot(f.x, f.y, f.z)); });
    const turn = fish.map((f, i) => { let d = Math.atan2(f.x, f.z + B.out) - was[i]; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; });
    const way = Math.sign(turn.reduce((a, b) => a + b, 0));
    assert.ok(turn.filter((d) => Math.sign(d) === way).length > n * 0.97, 'one way round');
    assert.ok(Math.min(...near) >= B.eye - 1e-6, `none nearer the lens than ${B.eye} m (${Math.min(...near).toFixed(2)})`);
    // slower for a player who asked for less motion
    const speed = turn.reduce((a, d) => a + Math.abs(d), 0) / n / 0.1;
    assert.ok(calm ? speed < 0.45 : speed > 0.5, `${speed.toFixed(2)} rad/s`);
  }
});

test('just under the surface, where the dive begins, no fish of the ball is in the air', () => {
  const g = sea({ list: BALL, deep: 1.3 }); let highest = -99, n = 0;
  g.run(3, -1.1, () => { for (const f of live(g.rush, 'anchovy')) { highest = Math.max(highest, g.s.y + 1 + f.y); n++; } });
  assert.ok(n > 60000 && highest < -0.2, `the highest fish is ${(-highest).toFixed(2)} m down`);
  assert.equal(live(g.rush, 'anchovy').length, PASSERS.anchovy.n);
});

test('a thumb opens a way through the fish along the line it looks down, at once, and it closes again in a second or so', () => {
  const g = sea({ list: BALL });
  assert.equal(new Rush(new THREE.Scene(), { rand: dice(2) }).part(0, 0, g.camera), false, 'with no ball of fish there is nothing to part');
  g.run(2);
  // the fish within half a metre of the line of sight through a point on the glass
  const inWay = (nx, ny) => { const d = new THREE.Vector3(nx, ny, 0.5).unproject(g.camera).sub(g.camera.position).normalize(); return live(g.rush, 'anchovy').filter((f) => { const t = f.x * d.x + f.y * d.y + f.z * d.z; return t > 1.3 && t < 7 && Math.hypot(f.x - d.x * t, f.y - d.y * t, f.z - d.z * t) < 0.5; }).length; };
  for (const [nx, ny] of [[0, 0], [0.5, -0.4], [-0.6, 0.5]]) {
    const before = inWay(nx, ny); assert.ok(before >= 8, `fish in the way at ${nx}, ${ny}: ${before}`);
    g.run(0.25, 0, () => assert.equal(g.rush.part(nx, ny, g.camera), true));
    assert.ok(inWay(nx, ny) <= before * 0.1, `a quarter of a second on, the way is open (${inWay(nx, ny)} of ${before})`);
    g.run(B.press + 0.02); assert.equal(g.rush.rays.length, 0, 'the thumb gone, nothing holds it open');
    g.run(1.5); const out = Math.max(...live(g.rush, 'anchovy').map((f) => Math.hypot(f.ball.ox, f.ball.oy, f.ball.oz)));
    assert.ok(out < 0.1, `and it has closed again: no fish is more than ${out.toFixed(2)} m out of its place`);
    assert.ok(inWay(nx, ny) >= before * 0.5, `with fish in the way again (${inWay(nx, ny)} of ${before})`);
  }
  // no more ways at once than a hand has thumbs for; a thumb that hardly moves keeps the one it has
  for (let i = 0; i < 6; i++) g.rush.part(-0.8 + i * 0.3, 0.1, g.camera);
  assert.equal(g.rush.rays.length, B.rays);
  g.run(B.press + 0.02); for (let i = 0; i < 6; i++) g.rush.part(0.2 + i * 0.001, 0.1, g.camera);
  assert.equal(g.rush.rays.length, 1);
  assert.equal(live(g.rush, 'anchovy').length, PASSERS.anchovy.n, 'and no fish is lost by it');
});

test('what hunts them swims through the ball and they keep clear of it', () => {
  for (const id of ['sealion', 'whitesided']) {
    const g = sea({ list: [...BALL, { id, u: 0.06 }], seed: 5 }), d = PASSERS[id]; let seen = 0, least = 9;
    g.run(6, 0, () => { for (const m of live(g.rush, id)) { if (m.y < -30 || Math.hypot(m.x, m.y, m.z + B.out) > B.r) continue; seen++; for (const f of live(g.rush, 'anchovy')) least = Math.min(least, Math.hypot(f.x - m.x, f.y - m.y, f.z - m.z)); } });
    assert.ok(seen > 30, `${id} goes through the ball (${seen} frames in it)`);
    assert.ok(least > d.len * 0.3, `no fish in its body: the nearest ${least.toFixed(2)} m from its middle, ${d.len} m long`);
    assert.equal(live(g.rush, 'anchovy').length, PASSERS.anchovy.n, 'and it takes none');
  }
});

test('the humpback comes up under the ball with its mouth open, takes what is in the way, and the rest bolt; its tail rolls the sub', () => {
  for (const [calm, vy] of [[false, -2.7], [true, -2.1], [false, -3.3]]) {
    const list = [...BALL, { id: 'humpback', u: RUSH.lunge, climb: true, lunge: true }], g = sea({ calm, list, T: DROP.frenzy }), n = calm ? 192 : 640;
    let t = 0, gape = [0, 0], broke = 0, nearest = 99, washed = 0, eaten = 0, sawBall = false, gone = 0, steep = 0;
    g.run(9, vy, () => {
      t += 1 / 60; const w = live(g.rush, 'humpback')[0];
      if (g.rush.ball) { sawBall = true; eaten = g.rush.ball.eaten; } else if (sawBall && !broke) broke = t;
      if (g.rush.gaping) { if (!gape[0]) gape[0] = t; gape[1] = t; }
      if (w) { nearest = Math.min(nearest, Math.hypot(w.x, w.z)); steep = w.tilt; } else if (t > 3 && !gone) gone = t;
      if (g.rush.wash && !washed) washed = t;
    });
    assert.ok(eaten >= n * 0.05 && eaten <= n * B.most, `it takes ${eaten} of ${n}`);
    assert.ok(steep > 1.1, 'nearly straight up');
    assert.ok(gape[0] > RUSH.lunge * DROP.frenzy && gape[1] - gape[0] > 0.5 && gape[1] <= broke + 0.05, `its mouth is in the fish from ${gape[0].toFixed(2)} to ${gape[1].toFixed(2)} s, and they bolt at ${broke.toFixed(2)}`);
    assert.ok(broke > 3 && broke < DROP.frenzy * 0.82, 'before the fall is over');
    assert.ok(nearest > 4.5, `never on the glass: ${nearest.toFixed(1)} m off at the nearest`);
    assert.ok(washed > broke && washed < 8, `its tail goes by at ${washed.toFixed(2)} s`);
    assert.ok(gone > 0 && gone < 9, 'and it is gone');
    assert.ok(!live(g.rush, 'anchovy').some((f) => f.z < 0 && Math.hypot(f.x, f.y, f.z) < RUSH.part), 'with the way clear for what the sub has come to see');
  }
  // with no whale the ball still breaks before the sub stops
  const g = sea({ list: BALL, T: DROP.frenzy }); g.run(DROP.frenzy * 0.82 - 0.1, -2.5); assert.ok(g.rush.ball); g.run(0.3, -2.5); assert.equal(g.rush.ball, null);
  assert.ok(live(g.rush, 'anchovy').length > 0); g.run(4, 0);
  assert.ok(!live(g.rush, 'anchovy').some((f) => f.z < 0 && Math.hypot(f.x, f.y, f.z) < RUSH.part));
});

test('the whale itself: as long as the table says, flippers a third of its length, the lower jaw dropped and the throat blown out, and light enough to draw', () => {
  const L = PASSERS.humpback.len, open = humpback(L), shut = humpback(L, 0), blue = blueWhale(PASSERS.blue.len);
  for (const g of [open, shut]) { g.computeBoundingBox(); assert.ok(![...g.attributes.position.array].some((v) => !Number.isFinite(v))); assert.ok(g.attributes.color && g.attributes.normal && g.index); }
  const a = open.boundingBox, b = shut.boundingBox;
  assert.ok(Math.abs(a.max.z - a.min.z - L) < L * 0.06, `${(a.max.z - a.min.z).toFixed(1)} m long`);
  assert.ok(L >= 13 && L <= 18, 'a grown one: NOAA gives up to about 18 m');
  assert.ok(HUMPBACK.flipper > 0.28 && HUMPBACK.flipper < 0.34, 'nearly a third of its length (NPS)');
  assert.ok(a.max.x > L * 0.24 && Math.abs(a.max.x + a.min.x) < 1e-3, 'flippers held out, the same on both sides');
  const chin = (g) => { const p = g.attributes.position; let y = 9; for (let i = 0; i < p.count; i++) if (p.getZ(i) < -L * 0.3 && Math.abs(p.getX(i)) < L * 0.1) y = Math.min(y, p.getY(i)); return y; };
  assert.ok(chin(open) < chin(shut) - L * 0.1, `the open jaw and throat hang ${(chin(shut) - chin(open)).toFixed(1)} m lower than the shut ones`);
  assert.ok(open.index.count / 3 <= blue.index.count / 3, 'no more triangles than the blue whale');
  assert.equal(PASSERS.humpback.make, humpback);
});

function rig({ book = { species: {} }, seed = 4, frenzy = true, ready = true, auto = true, hidden = null } = {}) {
  const floor = 430, aspect = 0.46, sub = createSub(0, 0, 0), camera = new THREE.PerspectiveCamera(75, aspect, 0.05, 200), rand = dice(seed), cards = [];
  const life = { swimmers: [], school: null, jelly: () => ({ d: { scale: [1, 1], speed: 0.03, r: 0.3 }, geo: { boundingBox: new THREE.Box3(new THREE.Vector3(-0.2, -1, -0.2), new THREE.Vector3(0.2, 0.2, 0.2)) } }),
    place(id, x, y, z, sc) { const mesh = { position: new THREE.Vector3(x, y, z), rotation: new THREE.Euler(), material: { uniforms: { uPhase: { value: 0 } } } }; life.swimmers.push({ id, mesh, dir: new THREE.Vector3(0, 1, 0), speed: 0, r: 0.3 * sc, flash: 0 }); return mesh; }, each() {}, outline: () => null };
  const mission = { def: { special: [] }, cool: 0, shots: 0, shoot() { mission.shots++; return null; } }, left = [];
  const ui = { begin() {}, caption() {}, mark() {}, frame() {}, hush() {}, leave() {}, unname() { left.push(run.move ? run.move.t : -1); }, banner() {}, miss() {}, card(c) { cards.push(c); }, heard() {} };
  const rush = new Rush(new THREE.Scene(), { rand });
  const run = new Drop({ rush, frenzy, auto, hidden, site: SITES[0], sub, seabed: { height: () => -floor }, life, targets: { main: { id: 'wall', x: 9, y: -floor + 2, z: 0, r: 5 }, each() {} }, mission, camera, audio: null, env: { heightAt: () => -floor }, ui, book, rand, shake() {}, onEnd() {} });
  if (ready) rush.ready([...new Set(run.passing.flat().map((e) => e.as || e.id))]);
  const tick = (dt = 1 / 60) => { camera.position.set(sub.x, sub.y + 0.5, sub.z); camera.rotation.set(0, -sub.yaw, 0); camera.updateMatrixWorld(true); const y = sub.y; run.step(dt); rush.update(dt * run.slow, sub.y, (y - sub.y) / dt / run.slow, Math.tan(((75 + FRAME.rush) * Math.PI) / 360), aspect); };
  const until = (ok, max = 900) => { let n = 0; while (!ok() && ++n < max) tick(); assert.ok(n < max, 'in time'); };
  return { run, rush, camera, cards, left, tick, until };
}

test('on a dive: always till the whale is in the logbook and most times after; the player is asked to sweep the fish aside till they have; a picture taken in the lunge says so', () => {
  // how often
  let again = 0;
  for (let k = 0; k < 200; k++) { assert.equal(rig({ seed: k + 1, ready: false }).run.frenzy, true); assert.equal(rig({ seed: k + 1, ready: false, frenzy: false }).run.frenzy, false); again += rig({ seed: k + 1, ready: false, book: { species: { humpback: 1 } } }).run.frenzy; }
  assert.ok(again > 120 && again < 160, `${again} of 200 dives once it is logged: most, not all`);
  // not asked for: the dive is planned exactly as it was, off the same dice
  // (the digest is of the same forty dives as the version before the ball of fish planned them, commit 40be6c8)
  const plans = [];
  for (let k = 0; k < 40; k++) for (const book of [{ species: {} }, { species: { humpback: 1 } }]) { const a = rig({ seed: k + 1, ready: false, frenzy: false, book }).run; plans.push([a.stops, a.falls, a.passing, a.visitor]); assert.ok(!a.falls[0].frenzy && a.falls[0].T === fallTime(a.falls[0].to) && !a.passing.flat().some((e) => e.id === 'humpback')); }
  assert.equal(createHash('sha1').update(JSON.stringify(plans)).digest('hex').slice(0, 12), 'b62952f8ee82');
  const g = rig({ seed: 4 });
  assert.equal(g.run.falls[0].T, DROP.frenzy); assert.equal(g.run.falls[0].meets, 'nettle');
  g.until(() => g.run.mode === 'fall'); g.until(() => g.rush.ball && g.rush.ball.t > 1);
  assert.equal(g.run.lure, 'sweep the fish aside');
  assert.equal(g.run.part(0.1, 0.1), true); g.tick();
  assert.notEqual(g.run.lure, 'sweep the fish aside', 'once is enough');
  // a thumb that stays down keeps its way open; lifted, it closes
  for (let n = 0; n < 40; n++) g.tick(); assert.equal(g.rush.rays.length, 1); g.run.unpart(); for (let n = 0; n < 40; n++) g.tick(); assert.equal(g.rush.rays.length, 0);
  // and pushing it up the glass in the fish does not hurry the dive on past its first stop
  assert.equal(g.run.next(), false); assert.ok(!g.run.queued);
  // (nor on a dive that waited at the surface for a swipe, as one does for a player who asked for less motion)
  const q = rig({ seed: 6, auto: false }); q.tick(); assert.equal(q.run.mode, 'hold'); assert.equal(q.run.next(), true); q.until(() => q.rush.ball && q.rush.ball.t > 1);
  assert.equal(q.run.next(), false); assert.ok(!q.run.queued, 'a thumb pushed up through the fish'); q.until(() => q.run.mode === 'hold'); assert.equal(q.run.stop.id, 'nettle'); for (let n = 0; n < 30; n++) q.tick(); assert.equal(q.run.mode, 'hold', 'and the sub stops at the first animal');
  // the site's name is off the glass before the whale is on it
  g.until(() => g.rush.gaping);
  assert.ok(g.left.length === 1 && g.left[0] > 1.9 && g.left[0] < 2.2, `the name goes at ${g.left[0]} s`);
  // the pilot looks down for it, and up after it
  const whale = () => live(g.rush, 'humpback')[0], P = new THREE.Vector3();
  let hit = null; g.until(() => { const w = whale(); if (!w || !g.rush.gaping) return false; for (const a of [0.3, 0.1, -0.1, 0.4]) { g.rush.at(w, P, PASSERS.humpback.len * a).project(g.camera); if (Math.abs(P.x) < 0.8 && Math.abs(P.y) < 0.8 && P.z < 1) { const h = g.run.under(P.x, P.y); if (h && g.rush.idOf(h.f) === 'humpback') { hit = h; return true; } } } return false; });
  assert.ok(g.run.catch(hit)); assert.ok(g.rush.gaping);
  const got = g.run.shoot({ camera: g.camera }); assert.equal(got.id, 'humpback'); g.run.shot(got, 'thumb', true);
  const card = g.cards.at(-1); assert.ok(card, 'a card for it'); assert.equal(card.title, 'Humpback whale'); assert.equal(card.note, 'Taken mid-lunge'); assert.equal(card.latin, 'Megaptera novaeangliae');
  g.until(() => !g.rush.ball); assert.equal(g.run.part(0, 0), false, 'and with the ball broken a thumb parts nothing');
  g.until(() => g.run.mode === 'hold'); assert.equal(g.run.stop.id, 'nettle');
  assert.equal(g.run.lure, '');
  // a second dive, watched all the way through its first fall: no prompt to tap anything, the pilot's eyes go down for
  // the whale and up after it, the fish close up as it comes, the hunters are out of its way, and a picture of it
  // once its mouth is through the fish says nothing about a lunge
  const h = rig({ seed: 9 }), said = new Set(), looks = []; let tight = 0, clash = 9, late = null;
  h.until(() => h.run.mode === 'fall'); h.until(() => h.rush.ball && h.rush.ball.t > 1); h.run.part(0, 0); h.run.unpart();
  h.until(() => {
    said.add(h.run.lure); looks.push(h.run.look.pitch); if (h.rush.ball) tight = Math.max(tight, h.rush.ball.tight);
    const w = live(h.rush, 'humpback')[0];
    if (w) { const c = Math.cos(w.tilt), ax = Math.sin(w.h) * c, ay = Math.sin(w.tilt), az = -Math.cos(w.h) * c, L = PASSERS.humpback.len; for (const id of Object.keys(PASSERS).filter((i) => PASSERS[i].form === 'escort')) for (const m of live(h.rush, id)) if (m.y > -30) for (let a = -0.4; a <= 0.5; a += 0.05) clash = Math.min(clash, Math.hypot(m.x - w.x - ax * a * L, m.y - w.y - ay * a * L, m.z - w.z - az * a * L)); }
    if (w && !h.rush.ball && !h.rush.gaping && !late) { for (const a of [0.1, -0.1, 0.3, -0.3]) { h.rush.at(w, P, PASSERS.humpback.len * a).project(h.camera); if (Math.abs(P.x) < 0.8 && Math.abs(P.y) < 0.8 && P.z < 1) { const t = h.run.under(P.x, P.y); if (t && h.rush.idOf(t.f) === 'humpback' && h.run.catch(t)) { late = h.run.shoot({ camera: h.camera }); h.run.shot(late, 'thumb', true); break; } } } }
    return h.run.mode === 'hold';
  });
  assert.ok(![...said].some((s) => s.startsWith('tap ')), `said: ${[...said].join(' | ')}`);
  assert.ok(Math.min(...looks) < -0.1 && Math.max(...looks) > 0.2, `the eyes go from ${Math.min(...looks).toFixed(2)} to ${Math.max(...looks).toFixed(2)} rad`);
  assert.ok(tight > 0.9, 'the fish close up');
  assert.ok(clash > 1.7, `the nearest a hunter comes to the whale's middle line: ${clash.toFixed(2)} m`);
  // (on the dives where, left to cross at their own pace, a dolphin or a sea lion would be inside its head)
  for (const seed of [3, 7, 10, 11, 29, 31]) {
    const c = rig({ seed }); let near = 9; c.until(() => c.run.mode === 'fall');
    c.until(() => { const w = live(c.rush, 'humpback')[0]; if (w) { const k = Math.cos(w.tilt), ax = Math.sin(w.h) * k, ay = Math.sin(w.tilt), az = -Math.cos(w.h) * k, L = PASSERS.humpback.len; for (const m of live(c.rush, c.run.passing[0][1].id)) if (m.y > -30) for (let a = -0.4; a <= 0.5; a += 0.05) near = Math.min(near, Math.hypot(m.x - w.x - ax * a * L, m.y - w.y - ay * a * L, m.z - w.z - az * a * L)); } return c.run.mode === 'hold'; });
    assert.ok(near > 1.7, `seed ${seed}: ${near.toFixed(2)} m`);
  }
  assert.ok(late && h.cards.at(-1).title === 'Humpback whale'); assert.equal(h.cards.at(-1).note, '');
});

test("what is still behind the sub's own basket is not caught through it, and a big animal's picture is slid up off the basket", async () => {
  const { frameClear, GEAR_KEEP } = await import('../src/camera.js');
  // the picture: left where it was if the basket is clear of it, slid up to the basket's top if that keeps the animal in it, and no further
  assert.equal(frameClear(300, 100, Infinity), 300);
  assert.equal(frameClear(300, 100, 400), 300, 'its lower edge only just reaches the basket');
  assert.equal(frameClear(300, 100, 360), 260, 'slid up to the top of the basket');
  assert.equal(frameClear(300, 100, 310), 300 - 100 * GEAR_KEEP, 'no further than keeps the animal in its own picture');
  assert.ok(GEAR_KEEP > 0.5 && GEAR_KEEP < 1);
  assert.equal(frameClear(450, 100, 400), 450, 'an animal that is not above the top of the basket: sliding up would only bring more basket in');
  assert.equal(frameClear(400, 100, 400), 400);
  for (let at = 0; at < 800; at += 37) for (const top of [100, 400, 900]) { const c = frameClear(at, 144, top); assert.ok(c <= at && at - c <= 144 * GEAR_KEEP + 1e-9 && (c === at || c + 144 >= top - 1e-9) && (at < top || c === at)); }

  // the thumb. A basket across the lower third of the window:
  const v = new THREE.Vector3(), q = new THREE.Vector3(), line = -0.3, L = PASSERS.humpback.len; let cam = null, asked = 0;
  const hid = (pt) => { asked++; return v.copy(pt).project(cam).y < line; };
  const g = rig({ seed: 4, hidden: hid }); cam = g.camera;
  const on = (f, a) => { g.rush.at(f, q, a * L); v.copy(q).project(cam); return [v.x, v.y, v.z]; };
  const whale = () => live(g.rush, 'humpback')[0];
  // (the shoal first: a thumb just above the basket gets a fish that is above it too, not the nearer one behind it)
  let fish = 0, swap = 0;
  g.until(() => g.rush.ball && g.rush.ball.t > 0.5);
  for (let k = 0; k < 50; k++) { g.tick(); for (let x = -0.8; x <= 0.81; x += 0.2) { const hit = g.rush.catchAt(x, line + 0.03, cam, () => true, false, hid); if (hit && hit.id === 'anchovy') { fish++; assert.ok(!hid(hit), 'a fish behind the basket is the picture'); const was = g.rush.catchAt(x, line + 0.03, cam); if (was && hid(was)) swap++; } } }
  assert.ok(fish > 50 && swap > 0, `fish caught just above the basket: ${fish}, of which ${swap} would have been one behind it`);
  // the whale's head is in the window, low down, and all of it is behind the basket still
  g.until(() => { const w = whale(); if (!w) return false; const [x, y, z] = on(w, 0.35); return z < 1 && Math.abs(x) < 0.9 && y > -0.9 && y < line - 0.03; });
  let [nx, ny] = on(whale(), 0.35);
  const open = g.rush.catchAt(nx, ny, cam);
  assert.equal(open && open.id, 'humpback', 'with nothing in the way, that thumb has the whale');
  const shut = g.rush.catchAt(nx, ny, cam, () => true, false, hid);
  assert.ok(!shut || (shut.id !== 'humpback' && !hid(shut)), 'behind the basket it is not there to be caught: ' + (shut && shut.id));
  asked = 0; const mine = g.run.under(nx, ny);
  assert.ok(asked > 0 && (!mine || mine.id !== 'humpback'), 'and the dive asks the same of the page');
  // whatever is caught from here on, with the basket there, is in the clear; and the whale is caught once its head is
  let got = 0, clear = 0, bigHid = 0, bigOpen = 0, n = 0, faced = 0, nose = 0;
  g.until(() => {
    const w = whale(); if (!w) return true;
    if (++n % 3 === 0) for (const a of [-0.36, -0.1, 0.2, 0.35, 0.42]) {
      const [x, y, z] = on(w, a); if (z > 1 || Math.abs(x) > 0.95 || Math.abs(y) > 0.95) continue;
      const hit = g.rush.catchAt(x, y, cam, () => true, false, hid);
      if (hit) { clear++; assert.ok(PASSERS[hit.id].r < RUSH.big || !hid(hit), `${hit.id} caught behind the basket`); if (hit.id === 'humpback') got++; }
      const all = g.rush.catchAt(x, y, cam, () => true, false, () => true); if (all) { assert.ok(PASSERS[all.id].r < RUSH.big, `${all.id} caught through a basket that hides everything`); bigHid++; }
      const none = g.rush.catchAt(x, y, cam); if (none && PASSERS[none.id].r >= RUSH.big) bigOpen++;
      // (a thumb held on it, which asks for the animal's face, is told the same)
      const held = g.rush.face(w, cam, hid), bare = g.rush.face(w, cam); if (held) assert.ok(!hid(held), 'its face, behind the basket'); if (bare && hid(bare)) faced++;
      // (and the whale is to be had by its nose, the first of it to come clear)
      if (a === 0.42 && y > line + 0.02 && on(w, 0.35)[1] < line - 0.02 && hit && hit.id === 'humpback') nose++;
    }
    return g.run.mode === 'hold';
  });
  assert.ok(got > 5, `the whale is caught once its head is clear of the basket: ${got} of ${clear}`);
  assert.ok(bigOpen > 20, 'and all the while there were big animals under those thumbs');
  assert.ok(faced > 0, 'a held thumb would have had its face through the basket');
  assert.ok(nose > 0, 'caught by its nose while the rest of it was behind the basket still');
  // the whale that hunts in the dark is found wherever the thumb comes down: the same is asked of each part of it
  const far = new THREE.PerspectiveCamera(75, 0.46, 0.05, 200); far.updateMatrixWorld(true);
  const dark = { kinds: { a: { id: 'sperm', d: PASSERS.sperm, items: [{ on: true, path: { hunt: true } }] } }, at: (f, out, l) => out.set(0, l * 0.6 - 2, -8) };
  const up = (pt) => v.copy(pt).project(far).y > 0, part = (h) => Rush.prototype.hunter.call(dark, far, h);
  assert.equal(part(null).along, 5.2); assert.equal(part(up).along, 2.8, 'the first part of it that is in the clear'); assert.equal(part(() => true), null);
  let passed = 'none'; const spy = rig({ seed: 4, hidden: hid }); spy.until(() => spy.run.mode === 'fall'); spy.run.move.hunt = true; spy.rush.hunter = (c, h) => { passed = h; return null; };
  assert.equal(spy.run.under(0, 0), null); assert.equal(passed, hid, 'and the dive hands the page\'s answer on for it');
  assert.equal(RUSH.big, 1.5, "the size from which the page's camera takes its picture through the window (main.js: small = hit.r < 1.5)");
  // the page: it knows where the basket is, tells the dive, and slides the picture
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /hidden: behindGear/); assert.match(main, /function behindGear\(p\) \{[^}]*G\.model\.basket|intersectBox\(G\.model\.basket, _hp\)/);
  assert.match(main, /frameClear\(oy \+ vh \/ 2, half, gearTop\(/); assert.match(main, /rush\.face\(rush\.great, camera, behindGear\)/); assert.match(main, /> gearTop\(1, 1, _hq\.x \* 0\.5 \+ 0\.5, _hq\.x \* 0\.5 \+ 0\.5\)/, 'lower on the glass than the basket is hidden too');
  const drop = readFileSync(new URL('../src/drop.js', import.meta.url), 'utf8'); assert.equal(drop.match(/this\.rush\.face\([^)]*, this\.camera, this\.hidden\)/g).length, 2, 'a held thumb asks too'); assert.match(main, /const small = hit\.r < 1\.5/);
});

test('the page asks for it, hands the thumb on, and can be told not to; the logbook has the whale, with what its sources say', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'), drop = readFileSync(new URL('../src/drop.js', import.meta.url), 'utf8');
  assert.match(main, /frenzy: params\.get\('frenzy'\) !== '0'/);
  assert.equal(main.match(/G\.quick\.part\(\(e\.clientX \/ window\.innerWidth\) \* 2 - 1, 1 - \(e\.clientY \/ window\.innerHeight\) \* 2\)/g).length, 2, 'as the thumb comes down, and as it moves');
  assert.match(drop, /frenzy = false, hidden = null \}\) \{/, 'off unless it is asked for, and nothing is hidden unless the page says so');
  const sp = SPECIES.humpback;
  assert.deepEqual([sp.name, sp.latin, sp.home, sp.passes], ['Humpback whale', 'Megaptera novaeangliae', 'near the surface', true]);
  assert.deepEqual(sp.band, PASSERS.humpback.band); assert.deepEqual(sp.band, SPECIES.blue.band);
  assert.match(sp.fact, /nearly a third/); assert.ok(sp.fact.length < 130);
  assert.match(whereToLook('humpback'), /It goes past the window as the sub falls, on any quick dive\.$/);
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  for (const s of ['fisheries.noaa.gov/species/humpback-whale', 'nps.gov/kefj/learn/nature/humpback-whale.htm', 'pmc.ncbi.nlm.nih.gov/articles/PMC6955359']) assert.ok(readme.includes(s), `the README names ${s}`);
  assert.match(readme, /\?frenzy=0/);
});
