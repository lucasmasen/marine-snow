// The lamps' shadow maps take turns (render.js Renderer.shadows): what the rule draws, and when.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.js';
import { Renderer, SHADOW } from '../src/render.js';
import { TERRAIN_FRAG_PARS } from '../src/shaders.js';

// a rig of lamps on one body, as the sub carries them, and the part of the renderer the rule needs
function rig(n) {
  const body = new THREE.Group(), lamps = [];
  for (let i = 0; i < n; i++) {
    const l = new THREE.SpotLight(0xffffff, 1, 30, 0.6);
    l.castShadow = true; l.position.set(i - 1, 0.5, 0); l.target.position.set(i - 1, -0.5, -6);
    l.shadow.map = {};                       // a map has been drawn before
    body.add(l, l.target); lamps.push(l);
  }
  const r = { lamps, shadowTurn: 0, shadowsDrawn: 0 };
  // one frame: which lamps are asked for, then the maps are "drawn" as three.js does it
  const frame = (all) => { Renderer.prototype.shadows.call(r, all); const drawn = lamps.map((l) => l.shadow.needsUpdate && l.visible); for (const l of lamps) if (l.visible) l.shadow.needsUpdate = false; return drawn; };
  return { body, lamps, r, frame };
}
const count = (rows) => rows.reduce((s, row) => s + row.filter(Boolean).length, 0);

test('lamps that keep still take turns: one shadow map a frame, each lamp every third frame', () => {
  const g = rig(3); g.frame(true);
  const rows = []; for (let i = 0; i < 30; i++) rows.push(g.frame(false));
  assert.equal(count(rows), 30);
  for (const row of rows) assert.equal(row.filter(Boolean).length, 1);
  for (let k = 0; k < 3; k++) for (let i = 0; i + 3 < 30; i++) assert.equal(rows[i][k], rows[i + 3][k]);
  for (const l of g.lamps) assert.equal(l.shadow.autoUpdate, false);
});

test('a lone lamp (the phone) is drawn every other frame', () => {
  const g = rig(1); g.frame(true);
  const rows = []; for (let i = 0; i < 20; i++) rows.push(g.frame(false));
  assert.equal(count(rows), 10);
  for (let i = 0; i + 1 < 20; i++) assert.notEqual(rows[i][0], rows[i + 1][0]);
});

test('a sub under way has every map every frame, as before', () => {
  const g = rig(3); g.frame(true);
  for (let i = 0; i < 20; i++) { g.body.position.x += SHADOW.move * 1.5; assert.deepEqual(g.frame(false), [true, true, true]); }
  // and one that turns on the spot
  for (let i = 0; i < 20; i++) { g.body.rotation.y += SHADOW.turn * 1.5; assert.deepEqual(g.frame(false), [true, true, true]); }
});

test('a lamp is never further from where its map was drawn than the allowance', () => {
  const g = rig(3); g.frame(true);
  const at = g.lamps.map((l) => l.getWorldPosition(new THREE.Vector3())), p = new THREE.Vector3();
  let worst = 0;
  for (let i = 0; i < 600; i++) {
    g.body.position.x += 0.0013; g.body.position.z -= 0.0007 * Math.sin(i / 9);      // creeping, as on depth hold
    const drawn = g.frame(false);
    g.lamps.forEach((l, k) => { l.getWorldPosition(p); if (drawn[k]) at[k].copy(p); worst = Math.max(worst, p.distanceTo(at[k])); });
  }
  assert.ok(worst <= SHADOW.move + 1e-9, `${worst} m`);
  assert.ok(g.r.shadowsDrawn < 600 * 3 * 0.6, `${g.r.shadowsDrawn} maps in 600 frames`);
});

test('a photograph, the flash and fish swimming past get every map at once', () => {
  const g = rig(3); g.frame(true);
  for (let i = 0; i < 5; i++) assert.deepEqual(g.frame(true), [true, true, true]);
});

test('a lamp whose cone changes, or that has no map yet, is drawn at once', () => {
  const g = rig(3); g.frame(true); g.frame(false);
  g.lamps[0].angle = 0.7; g.lamps[1].angle = 0.7; g.lamps[2].angle = 0.7;
  assert.deepEqual(g.frame(false), [true, true, true]);
  const h = rig(3); for (const l of h.lamps) l.shadow.map = null;
  assert.deepEqual(h.frame(false), [true, true, true]);
});

test('a lamp that is off is asked for and waits: it is drawn the moment it comes on', () => {
  const g = rig(3); g.frame(true);
  g.lamps[1].visible = false;
  const before = g.r.shadowsDrawn;
  for (let i = 0; i < 9; i++) g.frame(false);
  assert.equal(g.r.shadowsDrawn - before, 6);           // the two that are on, in their turns
  assert.equal(g.lamps[1].shadow.needsUpdate, true);
  g.lamps[1].visible = true;
  assert.equal(g.frame(false)[1], true);
});

test('the game hands the sub\'s shadow lamps to the renderer, and says when fish are in sight', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /renderer\.lamps = G\.model\.casters;/);
  assert.match(main, /busy: !!\(parade && parade\.live\)/);
  const render = readFileSync(new URL('../src/render.js', import.meta.url), 'utf8');
  assert.match(render, /this\.shadows\(dt === 0 \|\| !!view\.busy\);/);
});

test('the seabed reads only the texture sides that show: a side under one five-hundredth of the blend is skipped', () => {
  assert.match(TERRAIN_FRAG_PARS, /#define TRI_LEAST 0\.002/);
  assert.match(TERRAIN_FRAG_PARS, /#if __VERSION__ >= 300/);
  assert.match(TERRAIN_FRAG_PARS, /#else/);                       // the older phones' path is the one it always was
  const grads = TERRAIN_FRAG_PARS.match(/textureGrad\(/g) || [];
  assert.ok(grads.length >= 6, `${grads.length} guarded reads`);
  // the slopes are taken outside the tests (inside one they are undefined), once per function
  for (const fn of TERRAIN_FRAG_PARS.split(/\n(?=vec[34] tri)/).slice(1)) { const body = fn.slice(0, fn.indexOf('#else')); if (body.includes('textureGrad')) assert.ok(body.indexOf('dFdx(p)') < body.indexOf('if ('), 'slopes first'); }
});
