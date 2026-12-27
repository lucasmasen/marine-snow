import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.js';
import { Parade, PARADE, PASS, paradeAt } from '../src/parade.js';
import { Drop, DROP } from '../src/drop.js';
import { SPECIES, whereToLook } from '../src/species.js';
import { SITES } from '../src/sites.js';
import { RATTAIL } from '../src/life.js';
import { createSub } from '../src/subphysics.js';
import { Rush } from '../src/rush.js';
import { W } from '../src/water.js';

const dice = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const HALF = Math.tan((62 * Math.PI) / 360), FLAT = () => -400;
// a camera two metres over the mud, looking a little down at something eight metres ahead
function sea({ solid = FLAT, aspect = 0.46, seed = 3, calm = false, d = PARADE.wall, yaw = 0 } = {}) {
  const scene = new THREE.Scene(), felt = [], heard = [], camera = new THREE.PerspectiveCamera(62, aspect, 0.05, 200), dip = 0.2;
  camera.position.set(0, -398, 0); camera.rotation.set(-Math.atan(dip), -yaw, 0, 'YXZ'); camera.updateMatrixWorld(true);
  const p = new Parade(scene, d, { solid, rand: dice(seed), calm, audio: { brush: (...a) => heard.push(a) }, shake: (n) => felt.push(n) });
  const go = () => p.begin(camera.position, yaw, dip, HALF, aspect), run = (t, each = () => {}) => { for (let k = 0; k < Math.round(t * 60); k++) { p.step(1 / 60, camera); each(k / 60); } };
  return { scene, p, camera, felt, heard, go, run };
}
const out = (g) => g.p.fish.filter((f) => f.on && f.shown);

test('who comes by at each site lives that deep, grows that long, and has a card that says where it is met', () => {
  assert.deepEqual(Object.keys(PARADE).sort(), SITES.map((s) => s.id).sort()); assert.equal(paradeAt('nowhere'), null);
  for (const s of SITES) {
    const d = paradeAt(s.id), sp = SPECIES[d.id]; assert.ok(sp, d.id);
    if (d.id === 'grenadier') { assert.ok(s.targetDepth > sp.band[0] && s.targetDepth < sp.band[1], s.id); assert.ok(d.len <= 2.1, 'no longer than the longest on record'); assert.ok(sp.passes.includes(s.id)); }
    else { assert.equal(d.id, 'rattail'); assert.ok(s.targetDepth > RATTAIL.deeperThan && sp.at.includes(s.id)); assert.ok(d.len < 1); }
    const g = d.make(d.len); g.computeBoundingBox(); const b = g.boundingBox; assert.ok(Math.abs(b.max.z - b.min.z - d.len) < 1e-4 && Math.abs(b.max.z + b.min.z) < 1e-4, 'its length, and its middle at 0');
    for (const n in g.attributes) assert.ok(g.attributes[n].array.every(Number.isFinite), n);
  }
  assert.equal(whereToLook('grenadier'), 'over the seabed, 140 to 2,189 m. It swims past as the sub comes down, on the quick dives to the canyon wall, Clam Field and the lost container.');
});

test('they come in from the dark, pass near the lens and in the window, and are gone; and others follow while the player stays', () => {
  for (const aspect of [0.46, 1.78]) for (const d of [PARADE.wall, PARADE.whalefall]) for (let seed = 1; seed < 9; seed++) {
    const g = sea({ aspect, d, seed }), v = new THREE.Vector3(); g.go(); let near = 99, at = 0, first = 99, waves = 1, was = null, most = 0;
    g.run(PASS.lead + 14, (t) => {
      if (g.p.path !== was) { if (was) waves++; was = g.p.path; }
      let n = 0; for (const f of out(g)) { v.copy(f.at).project(g.camera); if (v.z < 1 && Math.abs(v.x) < 0.9 && Math.abs(v.y) < 0.9) { n++; const m = f.at.distanceTo(g.camera.position); if (m < near) { near = m; at = t; } if (first > 90) first = t; } } most = Math.max(most, n);
    });
    assert.ok(near < 1.2 + 0.75 * d.len && near > 0.7, `near: ${near.toFixed(2)} m`); assert.ok(first < PASS.lead + 0.7, `seen ${(first - PASS.lead).toFixed(2)} s after the sub is down`); assert.ok(most >= 3, `${most} at once`); assert.ok(waves >= 2, 'and another string');
    assert.ok(g.felt.length >= 2 && g.heard.length === g.felt.length);
  }
});

test('none of them goes into the mud, the rock or the steel, or jumps, and each goes the way it faces', () => {
  const box = (x, z) => (Math.abs(x) < 6 && z < -7 && z > -9.5 ? -397.4 : -400), cliff = (x, z) => -402 + 1.1 * Math.max(0, -z - 1) + 0.3 * Math.sin(x), slope = (x) => -400 + 0.35 * x;
  for (const solid of [FLAT, box, cliff, slope]) for (let seed = 1; seed < 7; seed++) {
    const g = sea({ solid, seed, yaw: seed }), was = new Map(); g.go(); let turn = 0, n = 0;
    g.run(9, () => { for (const f of out(g)) {
      assert.ok(f.at.y >= solid(f.at.x, f.at.z) + PASS.clear * 0.5, `${(f.at.y - solid(f.at.x, f.at.z)).toFixed(2)} m clear`);
      const o = was.get(f); if (o && o.go < f.go) { const dx = f.at.x - o.x, dz = f.at.z - o.z, m = Math.hypot(dx, dz); assert.ok(m < 0.2, `a step of ${m}`); turn += (dx * Math.sin(f.h) - dz * Math.cos(f.h)) / m; n++; } was.set(f, { go: f.go, x: f.at.x, z: f.at.z });
    } });
    if (n) assert.ok(turn / n > 0.93, `nose first: ${(turn / n).toFixed(2)}`);
  }
  // with rock on every side nothing is sent
  const shut = sea({ solid: () => -380 }); shut.go(); shut.run(5); assert.equal(shut.p.live, 0); assert.equal(shut.p.lens, null); assert.equal(shut.p.mesh.visible, false);
});

test('asked for less motion there are few of them, slow, and further off', () => {
  const near = (calm) => { const g = sea({ calm }); g.go(); let m = 99, v = 0, was = null; g.run(6, () => { const f = g.p.fish[0]; if (f.on && f.shown) { m = Math.min(m, f.at.distanceTo(g.camera.position)); if (was) v = Math.max(v, f.at.distanceTo(was) * 60); was = f.at.clone(); } else was = null; }); return { m, v, n: g.p.n }; };
  const a = near(false), b = near(true); assert.ok(b.n < a.n / 2 && b.v < a.v * 0.6 && b.m > a.m * 1.15, JSON.stringify([a, b]));
});

test('a thumb finds the fish under it, the flash sends them all off, and a picture has nothing in front of its subject', () => {
  const g = sea(); g.go(); g.run(PASS.lead + 1); const v = new THREE.Vector3(), f = out(g).sort((a, b) => a.at.distanceTo(g.camera.position) - b.at.distanceTo(g.camera.position)).find((e) => { v.copy(g.p.on(e, 0.1, new THREE.Vector3())).project(g.camera); return Math.abs(v.x) < 0.8 && Math.abs(v.y) < 0.8 && v.z < 1; });
  assert.ok(f); assert.equal(g.p.catchAt(v.x, v.y, g.camera), f); assert.equal(g.p.catchAt(-0.9, -0.95, g.camera), null, 'the mud is not a fish');
  const h = g.p.hit(f, g.camera); assert.equal(h.id, 'grenadier'); assert.ok(Math.abs(new THREE.Vector3(h.x, h.y, h.z).distanceTo(g.camera.position) - h.d) < 1e-9); assert.ok(new THREE.Vector3(h.x, h.y, h.z).distanceTo(f.at) < 0.6);
  const all = () => [...g.p.mesh.instanceMatrix.array], before = all(), m = new THREE.Matrix4(), size = (i) => { g.p.mesh.getMatrixAt(i, m); return m.elements[0] || m.elements[2]; };
  const back = g.p.part(null); for (const e of out(g)) assert.equal(size(g.p.fish.indexOf(e)), 0); back(); assert.deepEqual(all(), before);
  const again = g.p.part(f); assert.ok(size(g.p.fish.indexOf(f))); again(); assert.deepEqual(all(), before);
  const go = f.go; g.run(0.3); const calm = f.go - go; if (f.on) { const at = f.go; g.p.scare(g.camera.position); g.run(0.3); assert.ok(!f.on || f.go - at > calm * 1.8, 'it bolts'); }
  g.run(2.5); assert.equal(out(g).length, 0, 'and all of them are gone');
});

// ---- on a dive ----
function dive({ seed = 3, book = { species: {} }, queue = false, things = [['sponge', 6, 5], ['crab', 5, -7], ['thorny', 14, 4]], landing = null, each = null, falls = false } = {}) {
  const floor = 430, sub = createSub(0, 0, 0), camera = new THREE.PerspectiveCamera(62, 0.46, 0.05, 200), rand = dice(seed), still = new THREE.Vector3(0.7, -0.6, -2.2), cards = [], ended = [];
  const life = { swimmers: [], school: null, jelly: () => ({ d: { scale: [1, 1], speed: 0.03, r: 0.3 }, geo: { boundingBox: new THREE.Box3(new THREE.Vector3(-0.2, -1, -0.2), new THREE.Vector3(0.2, 0.2, 0.2)) } }),
    place(id, x, y, z, sc) { const mesh = { position: new THREE.Vector3(x, y, z), rotation: new THREE.Euler(), material: { uniforms: { uPhase: { value: 0 } } } }; life.swimmers.push({ id, mesh, dir: new THREE.Vector3(0, 1, 0), speed: 0, r: 0.3 * sc, flash: 0 }); return mesh; },
    each(see) { for (const [id, x, z] of things) see(id, x, -floor, z, 0.3); }, outline: () => null, put() {} };
  const mission = { def: { special: [] }, cool: 0, shot: 0, shoot() { mission.shot++; return { id: 'wall', d: 9, r: 5, size: 5, x: 0, y: -floor + 2, z: -9 }; } };
  const ui = { begin() {}, caption() {}, mark() {}, frame() {}, hush() {}, leave() {}, miss(t) { cards.push({ miss: t }); }, card(c) { cards.push(c); }, heard() {} };
  const parade = new Parade(new THREE.Scene(), PARADE.wall, { solid: () => -floor, rand });
  const rush = falls ? new Rush(new THREE.Scene(), { rand }) : null;
  const run = new Drop({ rush, parade, site: SITES[0], sub, seabed: { height: () => -floor }, life, targets: { main: { id: 'wall', x: 0, y: -floor + 1.5, z: -9, r: 5 }, each() {} }, mission, camera, audio: null, env: { heightAt: () => -floor }, ui, book, rand, still, onEnd: (s) => ended.push(s) });
  if (rush) rush.ready([...new Set(run.passing.flat().map((e) => e.as || e.id))]);
  const tick = (dt = 1 / 60) => { if (run.cam === 'still') { camera.position.copy(still).applyEuler(new THREE.Euler(0, -sub.yaw, 0)).add(new THREE.Vector3(sub.x, sub.y, sub.z)); camera.lookAt(run.aim); } else { camera.position.set(sub.x, sub.y, sub.z); camera.rotation.set(0, -sub.yaw, 0); } camera.updateMatrixWorld(true); const y0 = sub.y; run.step(dt); if (rush) rush.update(dt * run.slow, sub.y, (y0 - sub.y) / dt / run.slow, 0.8, 0.46); if (each) each(run, parade, camera); };
  const until = (ok, max = 900) => { let n = 0; while (!ok() && ++n < max) tick(); assert.ok(n < max, 'in time'); };
  while (!(run.move && run.move.to.kind === 'floor')) { run.next(); if (run.move.to.kind === 'floor') break; until(() => run.mode === 'hold'); }
  if (queue) run.next();
  if (landing) { until(() => run.landing && landing(parade, camera, run)); return { run, parade, camera, mission, cards, ended, book, tick, until, still }; }
  until(() => run.mode === 'hold' && run.stop.kind !== 'glow' && run.stop.kind !== 'swim');
  return { run, parade, camera, mission, cards, ended, book, tick, until, still };
}

test('on a dive: the sub comes down among them, a tap takes one, and the thing the dive is for can still be photographed', () => {
  const g = dive(), { run, parade } = g; assert.ok(run.wide && parade.live, 'they are on their way before the sub is down');
  g.until(() => parade.shows(g.camera)); assert.equal(run.lure, 'tap the big fish');
  let p = null; g.until(() => (p = parade.best(g.camera)));
  run.under(...p); assert.equal(run.tap(...p), true); const hit = run.shoot({ camera: g.camera }); assert.equal(hit.id, 'grenadier'); assert.equal(g.mission.shot, 0, 'the camera on the rail is not asked');
  g.book.species.grenadier = {}; run.shot(hit, 'pic', true); assert.equal(g.cards[0].title, 'Giant grenadier'); assert.ok(g.cards[0].passing); assert.ok(!run.stop.shot); assert.equal(run.lure, ''); assert.equal(run.crossing, null);
  assert.ok(parade.fish.some((f) => f.haste > 0.9)); assert.deepEqual(run.photos.map((e) => e.id), ['grenadier']);
  // the next string: a tap on one of those takes what is behind it, once, and then only sends them off
  g.until(() => !parade.live); g.until(() => (p = parade.best(g.camera))); assert.equal(run.tap(...p), true); const wall = run.shoot({ camera: g.camera }); assert.equal(wall.id, 'wall'); run.shot(wall, 'wall', true); assert.ok(run.stop.shot); assert.ok(parade.fish.some((f) => f.haste > 0.9));
  g.until(() => !parade.live); g.until(() => (p = parade.best(g.camera))); const n = g.mission.shot; assert.equal(run.tap(...p), false); assert.equal(g.mission.shot, n);
  while (!g.ended.length) { run.next(); g.until(() => run.mode === 'hold' || g.ended.length); } assert.equal(g.ended[0].passed, 1);
});

test('a touch is on the fish that was under the thumb as it came down, not where the fish has got to', () => {
  const g = dive(), { run, parade } = g; let p; g.until(() => (p = parade.best(g.camera)));
  run.under(...p); const f = run.down.f; assert.ok(f); for (let k = 0; k < 9; k++) g.tick(); assert.equal(run.tap(...p), true); assert.equal(run.crossed, f);
  assert.equal(run.shoot({ camera: g.camera }).id, 'grenadier');
});

test('moving on, they are not in the close looks, and a player who has already swiped on is not met by them', () => {
  const g = dive(), { run, parade } = g; for (let k = 0; k < 40; k++) g.tick(); assert.ok(parade.live);
  run.next(); let left = 0; g.until(() => { left++; return run.mode === 'hold'; }); g.tick(); assert.equal(run.stop.kind, 'close'); assert.equal(parade.live, 0); assert.equal(parade.lens, null); for (let k = 0; k < 400; k++) g.tick(); assert.equal(parade.live, 0, 'nor later'); assert.equal(run.touching(0, 0), null);
  let seen = 0; dive({ queue: true, each: (r, p) => { if (r.move && r.move.to.kind === 'floor') { seen++; assert.ok(!p.live && !p.lens, 'in the landing that is swiped past'); } } }); assert.ok(seen > 60);
  // a small turn to what is near by is seen all the way, with no cut to hide them
  const s = dive({ things: [['crab', 2, -7]] }); let cut = 0; const was = s.run.jump; s.run.jump = function (...a) { cut++; return was.apply(this, a); };
  s.until(() => s.parade.live); s.run.next(); s.tick(); assert.equal(s.parade.lens, null); assert.ok(s.parade.fish.some((f) => f.haste > 0.8), 'they are off at once'); s.until(() => s.run.mode === 'hold'); s.tick(); assert.equal(s.run.stop.kind, 'close'); assert.equal(cut, 0); assert.equal(s.parade.live, 0);
  // and with nothing near by to look at, the sub goes up without them
  const u = dive({ things: [], falls: true }); u.until(() => u.parade.live); while (!u.ended.length) { u.run.next(); u.until(() => u.run.mode === 'hold' || u.ended.length); } assert.equal(u.parade.live, 0); assert.equal(u.parade.lens, null);
});

test('the page wires it up: made for the quick dive, asked for the wake after the falls are, stood aside for other pictures, and let go', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /if \(parade\) parade\.dispose\(\);/); assert.match(main, /import \{ Parade, paradeAt \} from '\.\/parade\.js'/); assert.match(main, /new Drop\(\{[^}]*\bparade\b/); assert.match(main, /parade = quick && paradeAt\(site\.id\) \? new Parade\(scene, paradeAt\(site\.id\), \{ solid: env\.heightAt, calm, audio, shake \}\) : null;/);
  assert.ok(main.indexOf('rush.update(dt') < main.indexOf('    if (parade && rush) parade.wake(rush);')); assert.match(main, /parade\.part\(q\.crossing \|\| null\) : null;[^\n]*\n\s+const thumb = hit \? takeStill\(hit, frameView, front\) : null;/);
  assert.match(main, /if \(undo\) undo\(\);\n  su\.uPx\.value = px;\n  renderer\.render/, 'put back before the glass is drawn again'); assert.match(main, /drag\.on \|\| \(G\.quick\.down && G\.quick\.down\.f\) \? /, 'a thumb may go along with one');
  const g = sea(); let let_go = 0; g.p.mesh.geometry.addEventListener('dispose', () => let_go++); g.p.mesh.material.addEventListener('dispose', () => let_go++); g.p.dispose(); assert.equal(g.scene.children.length, 0); assert.equal(let_go, 2);
});

test('they keep clear of each other: no two that swim side by side are in the same place', () => {
  for (const aspect of [0.46, 1.78]) for (let seed = 1; seed < 25; seed++) { const g = sea({ aspect, seed }); g.go(); let bad = 0, n = 0;
    g.run(5, () => { const l = out(g); for (const a of l) for (const b of l) if (a !== b && a.at.distanceTo(g.camera.position) < 5) { n++; const x = new THREE.Vector3(), y = new THREE.Vector3(); let m = 9; for (const u of [0.4, 0.2, 0]) for (const w of [0.4, 0.2, 0, -0.2]) m = Math.min(m, g.p.on(a, u, x).distanceTo(g.p.on(b, w, y))); if (m < 0.22) bad++; } });
    assert.ok(n > 50 && bad / n < 0.02, `seed ${seed}: ${bad} of ${n}`); }
});

test('whoever turns to look after them sees them go: none is put out in the window', () => {
  for (const peek of [-0.55, 0.55]) for (const aspect of [0.46, 1.78]) for (let seed = 1; seed < 7; seed++) {
    const g = sea({ aspect, seed }), v = new THREE.Vector3(); g.go(); g.camera.rotation.set(-0.2, -peek, 0, 'YXZ'); g.camera.updateMatrixWorld(true); const was = new Set();
    g.run(8, () => { for (const f of g.p.fish) { if (was.has(f) && !f.on) { v.copy(f.at).project(g.camera); assert.ok(v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1, `put out at ${v.x.toFixed(2)}`); } if (f.on && f.shown) was.add(f); else was.delete(f); } });
  }
});

test('the lens they are sent past is the one the player looks through, and the first is there just after the sub is down', () => {
  for (const seed of [1, 3, 5]) { const g = dive({ seed }), L = g.parade.lens, to = new THREE.Vector3(); g.tick(); g.tick(); assert.ok(L.p.distanceTo(g.camera.position) < 0.05, String(L.p.distanceTo(g.camera.position))); g.camera.getWorldDirection(to);
    assert.ok(Math.abs(Math.atan2(to.x, -to.z) - L.yaw) < 0.02); assert.ok(Math.abs(-to.y / Math.hypot(to.x, to.z) - L.dip) < 0.03, 'and looks as far down');
    g.camera.aspect = 2.1; g.tick(); assert.equal(L.aspect, 2.1, 'a phone that is turned'); }
  for (const d of [PARADE.wall, PARADE.whalefall]) { const g = sea({ d }); g.go(); let at = null; g.run(6, (t) => { const f = g.p.fish[0]; if (at === null && f.shown) { const v = f.at.clone().project(g.camera); if (v.z < 1 && Math.abs(v.x) < 0.15) at = t - PASS.lead; } }); assert.ok(at > 0.1 && at < 0.8, `in the middle ${at} s after`); }
});

test('one that is in the window before the sub is quite down can be taken there and then, and nothing else is', () => {
  let p = null; const g = dive({ landing: (parade, camera, r) => (p = parade.best(camera)) && r.reach(...p) }), { run } = g; assert.equal(run.mode, 'fall');
  assert.equal(run.under(...p), null); assert.ok(run.down.f); assert.equal(run.tap(...p), true); const hit = run.shoot({ camera: g.camera }); assert.equal(hit.id, 'grenadier'); run.shot(hit, 'pic', true); assert.ok(g.cards[0].stay && g.cards[0].passing);
  const h = dive({ landing: () => true }); assert.equal(h.run.tap(-0.9, 0.9), false); assert.ok(!h.run.fright);
});

test('nearer ones are stopped down for, and a picture leaves every one lit as it was', () => {
  const eye = W.uExpose.value; W.uExpose.value = 8; const g = sea(); g.go(); g.run(PASS.lead + 0.9); const c = new THREE.Color(), lit = (f) => { g.p.mesh.getColorAt(g.p.fish.indexOf(f), c); return c.r; }, by = out(g).sort((a, b) => a.at.distanceTo(g.camera.position) - b.at.distanceTo(g.camera.position)), near = by[0], far = by[by.length - 1];
  assert.ok(lit(near) < lit(far)); const was = [...g.p.mesh.instanceColor.array], back = g.p.part(far); assert.ok(lit(far) > 1); g.p.mesh.getMatrixAt(g.p.fish.indexOf(near), sea.m = new THREE.Matrix4()); assert.equal(sea.m.elements[5], 0, 'the near one stands aside'); back(); assert.deepEqual([...g.p.mesh.instanceColor.array], was); W.uExpose.value = eye;
});

test('one too far off to be seen is not taken, nor any while the picture is still black from the cut', () => {
  const w = sea(); w.go(); w.run(PASS.lead + 0.6); const at = w.p.best(w.camera); assert.ok(w.p.catchAt(...at, w.camera)); w.camera.position.z += 12; w.camera.updateMatrixWorld(true); const off = w.p.best(w.camera); assert.ok(off, 'still in the window'); assert.equal(w.p.catchAt(...off, w.camera), null);
  const g = dive(), { run, parade } = g;
  let p; g.until(() => (p = parade.best(g.camera)) && run.reach(...p)); run.dip = 0.6; assert.equal(run.reach(...p), null); run.dip = 0; assert.ok(run.reach(...p));
});

test('a second tap straight after one is taken takes nothing else, and a while later it does', () => {
  const g = dive(), { run, parade } = g; let p; g.until(() => (p = parade.best(g.camera)) && run.reach(...p)); assert.equal(run.tap(...p), true); run.shot(run.shoot({ camera: g.camera }), 'pic', true);
  for (let k = 0; k < 12; k++) g.tick(); assert.equal(run.tap(...p), false); assert.equal(run.tap(-0.8, -0.8), false, 'nor where there is no fish'); assert.equal(g.mission.shot, 0); for (let k = 0; k < 40; k++) g.tick(); assert.equal(run.tap(-0.8, -0.8), true);
});

test('a slow thumb whose fish has gone out of the window gets one that is still in it', () => {
  const g = dive(), { run, parade } = g; let p; g.until(() => (p = parade.best(g.camera)) && run.reach(...p)); run.under(...p); const f = run.down.f; assert.ok(f);
  f.go = parade.path.long + 5; parade.step(1 / 600, g.camera); if (f.on) assert.ok(!parade.inView(f, g.camera)); const by = run.touching(...p); assert.notEqual(by, f); if (by) assert.ok(parade.inView(by, g.camera));
  // one that is put out between the tap and the shutter: nothing is taken, not what is behind it
  run.crossed = f; f.on = false; assert.equal(run.shoot({ camera: g.camera }), undefined); assert.equal(g.mission.shot, 0);
});

test('they go over a rise and over what stands on it smoothly: no hop, and no way through', () => {
  const ledge = (x, z) => -400 + 1.6 / (1 + Math.exp(-(x + 1) * 4)); for (const solid of [FLAT, ledge]) for (let seed = 1; seed < 9; seed++) {
    const g = sea({ solid, seed }), s = [0.2, -3, 0.45, -398.9]; g.p.stand = [s]; g.go(); const was = new Map(); let top = 0;
    g.run(7, () => { for (const f of out(g)) { const o = was.get(f); if (o !== undefined) top = Math.max(top, Math.abs(f.at.y - o) * 60); was.set(f, f.at.y); if (Math.hypot(f.at.x - s[0], f.at.z - s[1]) < 0.3) assert.ok(f.at.y > s[3] + 0.1, `over it: ${f.at.y}`); } for (const f of g.p.fish) if (!f.on) was.delete(f); });
    assert.ok(top < 3.4, `never faster up than along: ${top.toFixed(1)} m/s`); }
});

test('each comes up out of the dark: none is there all at once', () => {
  const g = sea(); g.go(); const seen = new Set(), m = new THREE.Matrix4(), s = new THREE.Vector3(); let n = 0;
  g.run(5, () => { for (const f of out(g)) if (!seen.has(f)) { seen.add(f); n++; g.p.mesh.getMatrixAt(g.p.fish.indexOf(f), m); assert.ok(s.setFromMatrixColumn(m, 1).length() < 0.45 * f.s, 'small at first'); } }); assert.ok(n >= 8);
});
