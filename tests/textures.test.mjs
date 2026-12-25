// The seabed's textures: the same pixels whether they are made on the page or on a thread beside it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.js';
import { seabedData } from '../src/texdata.js';
import { buildSeabedTextures, seabedTexturesLater } from '../src/textures.js';

const KEYS = ['sedA', 'sedN', 'sedW', 'rockA', 'rockN'];
const SIZES = { sedA: 64, sedN: 64, sedW: 32, rockA: 128, rockN: 128 };
const src = (name) => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const flat = (t) => t.image.width === 2;

test('mud and rock come out as five tiles of pixels, the same every time, with nothing in them that needs the page', () => {
  const d = seabedData(64);
  assert.deepEqual(Object.keys(d), KEYS);
  for (const k of KEYS) {
    assert.ok(d[k].data instanceof Uint8Array, k);
    assert.equal(d[k].size, SIZES[k], `${k}: the rock at twice the mud's detail, the wide mud at half`);
    assert.equal(d[k].data.length, SIZES[k] * SIZES[k] * 4);
  }
  const again = seabedData(64);
  for (const k of KEYS) assert.ok(same(d[k].data, again[k].data), `${k} is the same tile made twice`);
  // a colour tile is not one flat colour (the mud's is opaque; the rock's fourth number is put to another use);
  // a tile of slopes points up out of the ground on the whole
  for (const k of ['sedA', 'rockA']) {
    const px = d[k].data; let lo = 255, hi = 0;
    for (let i = 0; i < px.length; i += 4) { lo = Math.min(lo, px[i]); hi = Math.max(hi, px[i]); if (k === 'sedA') assert.equal(px[i + 3], 255); }
    assert.ok(hi - lo > 30, `${k} has light and dark in it (${lo} to ${hi})`);
  }
  for (const k of ['sedN', 'rockN', 'sedW']) {
    const px = d[k].data; let up = 0, tilt = 0;
    for (let i = 0; i < px.length; i += 4) { up += px[i + 2]; tilt += Math.abs(px[i] - 127.5) + Math.abs(px[i + 1] - 127.5); }
    assert.ok(up / (px.length / 4) > 170, `${k} faces up`);
    assert.ok(tilt / (px.length / 4) > 2, `${k} is not dead level`);
  }
  // the arithmetic and the thread it runs on touch neither the page nor the 3D library
  for (const name of ['texdata.js', 'texworker.js', 'noise.js']) {
    const text = src(name).replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(text, /\bTHREE\b|three\.module|\bdocument\b|\bwindow\b/, `${name} can run on a thread`);
    for (const m of text.matchAll(/^import .* from '(.*)';$/gm)) assert.match(m[1], /^\.\/(noise|texdata)\.js$/, `${name} imports only its own kind`);
  }
});

test('made on the page, the tiles are textures that repeat, with the same pixels', () => {
  const d = seabedData(64), t = buildSeabedTextures(64);
  assert.deepEqual(Object.keys(t), KEYS);
  for (const k of KEYS) {
    assert.ok(t[k].isDataTexture);
    assert.equal(t[k].image.width, SIZES[k]); assert.equal(t[k].image.height, SIZES[k]);
    assert.ok(same(t[k].image.data, d[k].data));
    assert.equal(t[k].wrapS, THREE.RepeatWrapping); assert.equal(t[k].wrapT, THREE.RepeatWrapping);
    assert.equal(t[k].generateMipmaps, true);
  }
});

test('made on a thread: flat colours at once, the real tiles when the thread answers, and the page does the work itself if it never does', async () => {
  const d = seabedData(64), had = globalThis.Worker;
  const made = [];
  class Thread {
    constructor(url, opts) { this.url = String(url); this.opts = opts; this.sent = []; this.ended = false; made.push(this); }
    postMessage(m) { this.sent.push(m); }
    terminate() { this.ended = true; }
  }
  const full = (textures) => KEYS.every((k) => textures[k].image.width === SIZES[k] && same(textures[k].image.data, d[k].data));
  try {
    // the thread answers
    globalThis.Worker = Thread;
    const ups = [];
    const a = seabedTexturesLater(64, (t) => { ups.push(t); if (ups.length === 2) throw new Error('the card would not take it'); });
    assert.deepEqual(Object.keys(a.textures), KEYS);
    assert.ok(KEYS.every((k) => flat(a.textures[k]) && a.textures[k].wrapS === THREE.RepeatWrapping), 'something to draw with from the first frame');
    assert.equal(made.length, 1);
    assert.match(made[0].url, /\/src\/texworker\.js$/); assert.deepEqual(made[0].opts, { type: 'module' }); assert.deepEqual(made[0].sent, [64]);
    const kept = { ...a.textures }, versions = KEYS.map((k) => a.textures[k].version);
    let done = false; a.ready.then(() => { done = true; });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(done, false, 'not ready until the thread has answered');
    made[0].onmessage({ data: seabedData(64) });
    assert.equal(made[0].ended, true, 'the thread is let go');
    assert.equal(a.textures.sedA.image.width, 64, 'the first is filled at once');
    assert.ok(flat(a.textures.rockN), 'the rest a moment apart, so the card takes them one at a time');
    const got = await a.ready;
    assert.equal(got, a.textures);
    assert.ok(full(a.textures));
    assert.ok(KEYS.every((k) => a.textures[k] === kept[k]), 'the same textures the seabed was already drawn with');
    assert.ok(KEYS.every((k, i) => a.textures[k].version > versions[i]), 'and each marked to be sent to the card again');
    assert.deepEqual(ups, KEYS.map((k) => a.textures[k]), 'each handed over as it was filled, in order, whatever the card said');
    made[0].onerror(); made[0].onmessage({ data: { sedA: { data: new Uint8Array(16), size: 2 } } });
    await new Promise((r) => setTimeout(r, 20));
    assert.ok(full(a.textures), 'a late word from the thread changes nothing');

    // the thread fails
    const b = seabedTexturesLater(64);
    made[1].onerror(new Error('no'));
    assert.ok(full(b.textures), 'made here instead, there and then'); assert.equal(made[1].ended, true);
    assert.ok(full(await b.ready));

    // the thread never answers
    const c = seabedTexturesLater(64, null, 40);
    assert.ok(flat(c.textures.sedA));
    assert.ok(full(await c.ready)); assert.equal(made[2].ended, true);

    // there are no threads to be had
    globalThis.Worker = class { constructor() { throw new Error('not here'); } };
    const e = seabedTexturesLater(64);
    assert.ok(full(e.textures)); assert.ok(full(await e.ready));
    delete globalThis.Worker;
    if (typeof Worker === 'undefined') { const f = seabedTexturesLater(64); assert.ok(full(f.textures)); await f.ready; }
  } finally { if (had) globalThis.Worker = had; else delete globalThis.Worker; }
});

test('the thread itself: asked for a size, it sends back the five tiles and gives their memory away with them', async () => {
  const had = globalThis.self, posts = [];
  globalThis.self = { postMessage: (d, give) => posts.push({ d, give }) };
  try {
    await import('../src/texworker.js');
    assert.equal(typeof globalThis.self.onmessage, 'function');
    globalThis.self.onmessage({ data: 64 });
    assert.equal(posts.length, 1);
    const want = seabedData(64);
    assert.deepEqual(Object.keys(posts[0].d), KEYS);
    for (const k of KEYS) { assert.equal(posts[0].d[k].size, SIZES[k]); assert.ok(same(posts[0].d[k].data, want[k].data)); }
    assert.deepEqual(posts[0].give, KEYS.map((k) => posts[0].d[k].data.buffer), 'handed over, not copied');
    assert.equal(new Set(posts[0].give).size, 5);
  } finally { if (had === undefined) delete globalThis.self; else globalThis.self = had; }
});
