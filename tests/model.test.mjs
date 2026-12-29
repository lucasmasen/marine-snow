import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import * as ocean from '../src/ocean.js';
import { gnoise, hash2, vnoiseTile, rng } from '../src/noise.js';
import { Grid, Seabed, packGrid, unpackGrid, loadGrid } from '../src/bathy.js';
import { fetchBytes, once, QUIET } from '../src/net.js';
import { createHash } from 'node:crypto';
import { SITES } from '../src/sites.js';
import { gzipSync } from 'node:zlib';
import {
  SUB, createSub, stepSub, netBuoyancyKg, depthOf, ventBallast, blowBallast,
  dropDescentWeight, dropAscentWeight, terminalVerticalSpeed, toggleHover,
} from '../src/subphysics.js';

import { ClimbGauge, aimLine, wayLine } from '../src/hud.js';
import { BubbleSim, riseSpeed } from '../src/bubbles.js';
import { SiltSim } from '../src/silt.js';
import { profileScale } from '../src/screens.js';
import { Targets, near as nearBone, rootOn, siltDepth, flipper, WORM_CLUSTERS, TANGLE, SHELL, PAINT, paintPatches, containerPaint, VALVE_REST, restValve } from '../src/targets.js';
import { orbitElevation, FLASH, flashFor, flashStop, flashFires, inDaylight, stillSees, STILL_UP, frameStart, EYE, eyeLimit, litReach, HAZE, hazeShare } from '../src/camera.js';
import * as THREE from '../vendor/three.module.js';
import { bakeWear, buildSub, LAMPS, FLASH_POS, skinOver, gazeAt } from '../src/submodel.js';
import { W } from '../src/water.js';
import { combJelly, vampireSquid, VAMPIRE, tubeWorm, clamShell, CLAM, CLAM_CROWN } from '../src/creatures.js';
import { SHIP, halfBeam, keelDepth, skin, depthUnder, berth, fend, hullGeometry, buildShip } from '../src/ship.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} expected ${b} +/- ${tol}, got ${a}`);
const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const SRC = path.join(DATA, '..', 'src');
const flat = { heightAt: () => -5000 };

function run(s, seconds, input = {}, env = flat, dt = 1 / 30) {
  for (let t = 0; t < seconds; t += dt) stepSub(s, input, dt, env);
  return s;
}
function submerged(depth) {
  const s = createSub();
  s.mbt = 0; s.mbtTarget = 0; s.y = -depth;
  return s;
}

test('seawater density matches the UNESCO 1983 check values', () => {
  near(ocean.seawaterDensity(0, 5, 0), 999.96675, 2e-4);
  near(ocean.seawaterDensity(35, 5, 0), 1027.67547, 2e-4);
  near(ocean.seawaterDensity(35, 25, 0), 1023.34306, 2e-4);
  near(ocean.seawaterDensity(35, 5, 1000), 1069.48914, 2e-4);
  near(ocean.seawaterDensity(35, 25, 1000), 1062.53817, 2e-4);
});

test('pressure grows about one bar every ten metres', () => {
  near(ocean.gaugePressureDbar(0), 0, 1e-9);
  near(ocean.gaugePressureDbar(1000), 1010, 3);
  near(ocean.gaugePressureBar(2891), 293.6, 2.5);
  assert.ok(ocean.absolutePressureBar(10) > 2.0 && ocean.absolutePressureBar(10) < 2.03);
});

test('sound speed matches the Mackenzie check value', () => {
  near(ocean.soundSpeed(25, 35, 1000), 1550.744, 0.01);
  const c = ocean.soundSpeedAt(1000);
  assert.ok(c > 1470 && c < 1495, `sound speed at 1000 m was ${c}`);
});

test('water gets colder, denser and darker with depth', () => {
  let lastT = Infinity, lastRho = 0, lastE = Infinity;
  for (const d of [0, 50, 200, 600, 1000, 2000, 3000]) {
    const T = ocean.temperatureAt(d), rho = ocean.densityAt(d), e = ocean.downwellingAt(d)[2];
    assert.ok(T <= lastT, 'temperature'); assert.ok(rho > lastRho, 'density'); assert.ok(e < lastE, 'light');
    lastT = T; lastRho = rho; lastE = e;
  }
  near(ocean.densityAt(0), 1025.1, 0.6);
  assert.ok(ocean.lightFractionAt(200) < 1e-4, 'under 0.01% of sunlight at 200 m');
  assert.equal(ocean.zoneAt(150).name, 'Sunlight zone');
  assert.equal(ocean.zoneAt(700).name, 'Twilight zone');
  assert.equal(ocean.zoneAt(2891).name, 'Midnight zone');
  const o = ocean.waterOptics(1000);
  assert.ok(o.a[0] > o.a[1] && o.a[1] > o.a[2], 'red is absorbed first, blue last');
});

test('the water above a depth, averaged, is the water daylight and a beam really came through', () => {
  for (const d of [3, 30, 60, 120]) {
    const col = ocean.columnAbove(d), E = ocean.downwellingAt(d);
    for (let i = 0; i < 3; i++) {
      // fading at the column's rate over the whole depth gives back the daylight model exactly
      assert.ok(Math.abs(ocean.SUN_E0[i] * Math.exp(-col.k[i] * d) / E[i] - 1) < 1e-9, `daylight at ${d} m, channel ${i}`);
      // a beam always fades at least as fast as the glow, and the murky top layer counts against a deep eye
      assert.ok(col.c[i] > col.k[i] * 0.95, `beam against glow at ${d} m, channel ${i}`);
      assert.ok(col.c[i] >= ocean.waterOptics(d).c[i] - 1e-9, `column against the water at the eye, ${d} m, channel ${i}`);
    }
  }
  const top = ocean.columnAbove(0), here = ocean.waterOptics(0.25);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(top.c[i] - here.c[i]) < 0.002, 'just under the surface the column is the water at the eye');
  // looking up from 60 m, blue has lost more than green on the way down: the surface must not glow blue
  const deep = ocean.columnAbove(60);
  assert.ok(deep.k[2] > deep.k[1], 'the column takes more blue than green');
});

test('the eye settles toward green water without changing how bright it is', () => {
  const apply = (m, v) => [0, 1, 2].map((r) => m[r * 3] * v[0] + m[r * 3 + 1] * v[1] + m[r * 3 + 2] * v[2]);
  const lum = (v) => 0.2126729 * v[0] + 0.7151522 * v[1] + 0.072175 * v[2];
  const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const green = ocean.downwellingAt(30);                 // sunlight at 30 m: almost no red left
  assert.ok(green[0] < green[1] * 1e-3, 'red is gone by 30 m');
  // not adapting at all, or having no light to adapt to, changes nothing
  assert.deepEqual(ocean.adaptationMatrix(green, 0), identity);
  assert.deepEqual(ocean.adaptationMatrix([0, 0, 0], 0.5), identity);
  // white daylight is already neutral: nothing to do
  ocean.adaptationMatrix([1, 1, 1], 0.7).forEach((v, i) => near(v, identity[i], 1e-3, 'daylight'));
  // all the way: the ambient light itself comes out grey, at the same brightness
  const full = apply(ocean.adaptationMatrix(green, 1), green);
  near(full[0], full[1], lum(green) * 1e-3, 'grey r=g'); near(full[2], full[1], lum(green) * 1e-3, 'grey b=g');
  near(lum(full), lum(green), lum(green) * 1e-3, 'brightness kept');
  // part of the way: still green, but red is back on the screen and the brightness has not moved
  const part = apply(ocean.adaptationMatrix(green, 0.3), green);
  near(lum(part), lum(green), lum(green) * 1e-3, 'brightness kept part-way');
  assert.ok(part[1] > part[0] && part[1] > part[2], 'still green');
  assert.ok(part[0] > 0.15 * part[1], 'no longer one pure screen colour');
  // the deep blue of the dark zone is handled the same way, and no cone signal is pushed without limit
  for (const w of [[0, 0.1, 1], [0, 1, 0], [1, 0, 0]]) {
    const m = ocean.adaptationMatrix(w, 1);
    assert.ok(m.every((v) => Number.isFinite(v) && Math.abs(v) < 40), 'bounded');
  }
});


test('lamp light loses its red to the water, and nothing but the water can pull it', () => {
  const a = ocean.waterOptics(1280, 3).a;
  const round = (w) => w.map((v) => +v.toFixed(6));
  const share = (w) => w[0] / (w[0] + w[1] + w[2]);
  // a picture with as much red as white light has, or more (a red animal filling the frame): plain white
  assert.deepEqual(round(ocean.lampWhite(1 / 3, a)), [1, 1, 1]);
  assert.deepEqual(round(ocean.lampWhite(0.8, a)), [1, 1, 1]);
  // less red in the picture means more water in the way, and a bluer green
  const mid = ocean.lampWhite(0.1, a, []), far = ocean.lampWhite(0.01, a, []), most = ocean.lampWhite(0, a, []);
  assert.ok(mid[0] < mid[1] && mid[1] < mid[2], 'red goes first, then green, blue last');
  assert.ok(far[0] < mid[0] && most[0] < far[0]);
  // the path it settles on leaves the share of red it was shown
  assert.ok(Math.abs(share(mid) - 0.1) < 1e-4 && Math.abs(share(far) - 0.01) < 1e-4);
  // it stops at a fixed length of water, so the eye's matrix for it stays within bounds
  assert.ok(most.every((v) => v > 0 && Number.isFinite(v)));
  const m = ocean.adaptationMatrix([most[0] * 2.25, most[1], most[2] * 0.96], ocean.LAMP_ADAPT);
  assert.ok(m.every(Number.isFinite) && Math.max(...m.map(Math.abs)) < 3, `matrix ${m.map((v) => v.toFixed(2))}`);
  // and it only ever adds red for things that have lost it: green and blue are not raised
  assert.ok(m[0] > 1 && m[1] > 0 && m[4] <= 1 && m[8] <= 1);
});

test('noise is deterministic and bounded', () => {
  assert.equal(hash2(12, -7, 3), hash2(12, -7, 3));
  assert.notEqual(hash2(12, -7, 3), hash2(13, -7, 3));
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < 4000; i++) { const n = gnoise(i * 0.137, i * 0.091, 4); lo = Math.min(lo, n); hi = Math.max(hi, n); }
  assert.ok(lo >= -1.05 && hi <= 1.05 && hi - lo > 1.0, `range ${lo}..${hi}`);
  near(vnoiseTile(0.3, 0.7, 8, 2), vnoiseTile(8.3, 16.7, 8, 2), 1e-12, 'tiles');
});

test('grid interpolation reproduces a tilted plane exactly', () => {
  const nx = 20, ny = 16;
  const meta = { lonW: -122, latN: 37, dLon: 0.001, dLat: 0.001, nx, ny, elevOffset: 5000, elevScale: 10 };
  const data = new Uint16Array(nx * ny);
  const plane = (ix, iy) => -1000 - 3 * ix + 2 * iy;
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) data[y * nx + x] = Math.round((plane(x, y) + 5000) * 10);
  const g = new Grid(meta, data);
  for (const [u, v] of [[5.5, 6.5], [7.25, 4.1], [11.9, 9.33]]) {
    const lon = meta.lonW + u * meta.dLon, lat = meta.latN - v * meta.dLat;
    near(g.sample(lon, lat), plane(u - 0.5, v - 0.5), 1e-6, 'bicubic');
    near(g.sampleLinear(lon, lat), plane(u - 0.5, v - 0.5), 1e-6, 'bilinear');
  }
  const sb = new Seabed(g, null, -121.99, 36.992);
  near(sb.toX(sb.toLon(123.4)), 123.4, 1e-6); near(sb.toZ(sb.toLat(-77)), -77, 1e-6);
  const n = sb.normal(0, 0);
  near(Math.hypot(n[0], n[1], n[2]), 1, 1e-9, 'unit normal');
});

const survey = (name) => {
  const meta = JSON.parse(readFileSync(path.join(DATA, `${name}.json`), 'utf8'));
  return { meta, bytes: new Uint8Array(readFileSync(path.join(DATA, `${name}.packed.bin`))) };
};

test('the real canyon grid has the canyon in it', { skip: !existsSync(path.join(DATA, 'canyon.packed.bin')) }, () => {
  const { meta, bytes } = survey('canyon');
  const g = new Grid(meta, unpackGrid(bytes, meta.nx, meta.ny));
  assert.ok(g.sample(-121.89, 36.60) > -5, 'Monterey is on land');
  assert.ok(g.sample(-122.0, 36.78) < -500, 'canyon axis is deep');
  assert.ok(g.sample(-122.434, 36.613) < -2700, 'lower canyon is very deep');
  assert.ok(g.slope(-122.0, 36.78) >= 0);
});

test('a survey packed for the wire comes back number for number, and the five real ones are what NOAA sent', () => {
  // every 16-bit value next to every other, in both directions: the differences wrap, and must unwrap
  const edge = [0, 1, 2, 255, 256, 257, 32767, 32768, 32769, 65534, 65535];
  const nx = edge.length * 2, ny = edge.length + 3, data = new Uint16Array(nx * ny);
  const rand = rng(5);
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) data[y * nx + x] = y < edge.length ? (x & 1 ? edge[y] : edge[x >> 1]) : Math.floor(rand() * 65536);
  const packed = packGrid(data, nx, ny);
  assert.equal(packed.length, data.length * 2, 'as long as the plain numbers');
  assert.deepEqual(unpackGrid(packed, nx, ny), data);
  // one row, one column, one sounding
  for (const [w, h] of [[7, 1], [1, 7], [1, 1]]) {
    const d = Uint16Array.from({ length: w * h }, (_, i) => (i * 40503 + 65530) & 65535);
    assert.deepEqual(unpackGrid(packGrid(d, w, h), w, h), d, `${w} x ${h}`);
  }
  // a smooth slope is stored as (nearly) nothing: the first row and column carry it, the rest is noughts
  const slope = Uint16Array.from({ length: 40 * 30 }, (_, i) => 20000 + (i % 40) * 13 - Math.floor(i / 40) * 7);
  const flat = packGrid(slope, 40, 30);
  let rest = 0;
  for (let y = 1; y < 30; y++) for (let x = 1; x < 40; x++) rest += flat[y * 40 + x] + flat[1200 + y * 40 + x];
  assert.equal(rest, 0, 'a plane leaves nothing over');
  // the wrong shape is refused, not read as something else
  assert.throws(() => unpackGrid(packed, nx, ny + 1), /bytes/);
  assert.throws(() => packGrid(data, nx + 1, ny), /soundings/);
  // The surveys in data/ were plain 16-bit numbers until they were packed. These are the fingerprints of those plain
  // files: what comes out of the packed ones is the same numbers, to the last one.
  const SHA = {
    canyon: '04393f7a50f2559ede3de644f860e8e20a8d117397e736ceb73e9275ec81769b',
    wall: 'c259c21bb214be51a9066a0a55c28b33e5f25d31f9783e60b0498e272de97569',
    clamfield: '0e3846c040101da085d09c95f7ee1d53f07e2c9d52c2b5fe2ed603a1584a972b',
    container: '6955e1785a5636e44dc280b973f2f501a4593cca1dbd08cdfeec1869b3fbcda2',
    whalefall: '48dd2a8d624b2f050575b7cdaffb8252b4d2f7b787d30b773e808b54f4e87b96',
  };
  assert.deepEqual(SITES.map((st) => st.grid).sort(), Object.keys(SHA).filter((k) => k !== 'canyon').sort(), 'every dive site has its survey here');
  for (const [name, sha] of Object.entries(SHA)) {
    const { meta, bytes } = survey(name);
    const back = unpackGrid(bytes, meta.nx, meta.ny);
    const plain = Buffer.from(back.buffer, back.byteOffset, back.byteLength);
    assert.equal(createHash('sha256').update(plain).digest('hex'), sha, `${name} is the survey it was`);
    // and the packing is worth having: less than half as much to send as the plain numbers, compressed the same way
    const sent = gzipSync(bytes, { level: 6 }).length, was = gzipSync(plain, { level: 6 }).length;
    assert.ok(sent < was * (name === 'canyon' ? 0.5 : 0.6), `${name}: ${sent} bytes against ${was}`);
    // The plain files are still in data/ for pages that were opened before the packed ones were published (a tab
    // left open asks for them by the old name). Nothing in the page reads them now. While they are here they must
    // say what the packed ones say; once those pages are gone (a few days) they can be deleted, and this with them.
    const old = path.join(DATA, `${name}.bin`);
    if (existsSync(old)) assert.ok(readFileSync(old).equals(plain), `${name}: the plain file and the packed one are the same survey`);
  }
  // the page asks for the packed files, and the tool that fetches a survey writes them
  const bathy = readFileSync(path.join(SRC, 'bathy.js'), 'utf8'), tool = readFileSync(path.join(SRC, '..', 'tools', 'fetch_bathy.mjs'), 'utf8');
  assert.match(bathy, /fetchBytes\(`\$\{baseUrl\}\/\$\{name\}\.packed\.bin`, quiet, fetchFn\)/);
  assert.match(tool, /\$\{name\}\.packed\.bin`\), packGrid\(packed, nx, ny\)\)/);
  assert.ok(!/\$\{name\}\.bin/.test(bathy + tool), 'nothing asks for, or writes, the plain file');
});

test('the first thing on the page says what the page is, before any of the game has come', () => {
  const page = readFileSync(path.join(DATA, '..', 'index.html'), 'utf8');
  const css = readFileSync(path.join(DATA, '..', 'css', 'style.css'), 'utf8');
  const main = readFileSync(path.join(SRC, 'main.js'), 'utf8');
  // it is in the page itself, ahead of the game's code, and it needs nothing fetched to be drawn
  assert.ok(page.indexOf('<div id="veil" class="first">') > 0, 'marked as the first showing');
  assert.ok(page.indexOf('<div id="veil"') < page.indexOf('<script type="module"'), 'ahead of the game');
  const veil = page.slice(page.indexOf('<div id="veil"'), page.indexOf('<pre id="debug">'));
  assert.ok(!/<img|<script|src=|url\(|<link/.test(veil), 'nothing in it is fetched');
  // the name, what there is to do, and that it is real
  assert.match(veil, /<h1>Marine Snow<\/h1>/);
  assert.equal(page.match(/<h1>/g).length, 1);
  // (words that belong together are tied, so that a narrow phone or an older one cannot leave a last word alone on its line)
  assert.match(veil, /<span class="by-thumb">Sink through Monterey&nbsp;Canyon one&nbsp;swipe&nbsp;at&nbsp;a&nbsp;time\.<\/span>/);
  assert.match(veil, /<span class="by-keys">Pilot a research submersible into Monterey&nbsp;Canyon\.<\/span>/);
  assert.match(veil, /<span>Photograph what lives&nbsp;there\.<\/span>/);
  assert.match(veil, /<p class="veil-real">Real&nbsp;seafloor\. Real&nbsp;species\. Real&nbsp;depths\.<\/p>/);
  // every line of it can be read: small print needs 4.5 to 1 against what is behind it (the veil's ink, below the glow)
  const rgb = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (m) return m[1].split(',').map(Number); const h = c.match(/#([0-9a-f]{6})/i)[1]; return [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16)); };
  const named = (c) => (/^var\(/.test(c) ? css.match(new RegExp(`\\n\\s*${c.slice(4, -1)}: ([^;]+);`))[1] : c);
  const ink = rgb(named('var(--ink)'));
  const lum = (c) => c.slice(0, 3).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((n, v, k) => n + v * [0.2126, 0.7152, 0.0722][k], 0);
  const against = (sel) => {
    const c = rgb(named(css.match(new RegExp(`\\n${sel.replace(/[.#]/g, '\\$&')} \\{[^}]*[; ]color: ([^;]+);`))[1])), al = c[3] === undefined ? 1 : c[3];
    return (lum(c.map((v, k) => v * al + ink[k] * (1 - al))) + 0.05) / (lum(ink) + 0.05);
  };
  for (const sel of ['.veil-first h1', '.veil-do', '.veil-real', '#veil-text']) assert.ok(against(sel) >= 4.5, `${sel}: ${against(sel).toFixed(2)} to 1`);
  // what is being waited for is still said, and is the last thing in it
  assert.match(veil, /<\/div>\n<p id="veil-text">Loading the survey<\/p>\n<\/div>\s*$/);
  // a thumb is told of swipes on exactly the pages that open into the quick dive, a keyboard of piloting
  const coarse = main.match(/const coarse = typeof matchMedia === 'function' && matchMedia\('([^']+)'\)\.matches;/)[1];
  assert.ok(css.includes(`@media ${coarse} { .veil-do .by-thumb { display: block; } .veil-do .by-keys { display: none; } }`), 'the same test as main.js makes');
  assert.match(css, /\n\.veil-do \.by-thumb \{ display: none; \}\n/);
  // and on those other pages, which are often there in a blink, the name waits a moment: it is not flashed across
  // the chart, nor faded in over it once the veil is lifting (an animation would otherwise outrank the fading out)
  assert.ok(css.includes(`@media not all and ${coarse} { .veil-first { animation: veil-name 0.3s ease 0.2s backwards; } #veil.clear .veil-first { animation: none; } }\n@keyframes veil-name { from { opacity: 0; } }`));
  // the snow: enough flakes to read as snow, few enough to cost nothing, spread across the width, each already falling
  const flakes = [...veil.matchAll(/<i style="--x:([\d.]+);--s:([\d.]+);--a:([\d.]+);--d:([\d.]+);--o:([\d.]+);--w:(-?\d+)"><\/i>/g)].map((m) => m.slice(1).map(Number));
  assert.equal(flakes.length, veil.match(/<i /g).length, 'every flake is given all six numbers');
  assert.ok(flakes.length >= 20 && flakes.length <= 40, `${flakes.length} flakes`);
  for (const [x, s, a, d, o, w] of flakes) {
    assert.ok(x >= 0 && x <= 100 && s >= 1 && s <= 7 && a >= 0.1 && a <= 0.8 && Math.abs(w) <= 30, `a flake at ${x}%`);
    assert.ok(d >= 6 && d <= 20, `takes ${d} s to fall: slow, and plainly moving`);
    assert.ok(o >= 0 && o <= d, 'part of the way down when the page is first drawn');
  }
  const thirds = [0, 0, 0];
  for (const [x] of flakes) thirds[Math.min(2, Math.floor(x / (100 / 3)))]++;
  assert.ok(Math.min(...thirds) >= flakes.length / 5, `spread across the width: ${thirds}`);
  // moved by transform alone (the browser can do that while the page's thread is busy), down the whole height
  assert.match(css, /\.veil-snow i \{[^}]*animation: veil-snow calc\(var\(--d\) \* 1s\) linear calc\(var\(--o\) \* -1s\) infinite; \}/);
  assert.match(css, /@keyframes veil-snow \{ from \{ transform: translate3d\(0, 0, 0\); \} to \{ transform: translate3d\(calc\(var\(--w\) \* 1px\), calc\(100vh \+ 24px\), 0\); \} \}/);
  // nothing on it sends for a typeface the page was not already fetching for its first frame: the name and the
  // line being waited for share the chart's italic, and the rest is in faces the phone has
  const faces = (sel) => css.match(new RegExp(`\\n${sel.replace(/[.#]/g, '\\$&')} \\{[^}]*font: ([^;]+);`))[1];
  assert.match(faces('.veil-first h1'), /^italic 400 [^/]+\/[\d.]+ var\(--serif\)$/);
  assert.match(faces('#veil-text'), /^italic [^/]+\/[\d.]+ var\(--serif\)$/);
  for (const sel of ['.veil-do', '.veil-real']) assert.ok(!/var\(|B612|Caslon/.test(faces(sel)), `${sel}: ${faces(sel)}`);
  // not for someone who has asked for less motion
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\n\s+#veil\.first \.veil-snow \{ display: none; \}/);
  // only the first time: the name and the snow are not drawn unless the veil is marked first, ...
  assert.match(css, /\n\.veil-first, \.veil-snow \{ display: none; \}\n/);
  assert.match(css, /\n#veil\.first \.veil-first \{ display: block;/);
  assert.match(css, /\n#veil\.first \.veil-snow \{ display: block;/);
  // ... its words go with the veil's, quickly, so that they do not hang over the water, ...
  assert.match(css, /#veil-text, \.veil-first \{ transition: opacity 0\.2s ease; \}\n#veil\.clear #veil-text, #veil\.clear \.veil-first \{ opacity: 0; \}/);
  // ... (they stand in front of the snow, and only while there is snow: the veil's later showings are as they were)
  assert.match(css, /\n#veil\.first #veil-text, \.veil-first \{ position: relative; \}/);
  assert.ok(!/\n#veil-text[^{]*\{[^}]*position:/.test(css));
  assert.ok(!/\n#veil \{[^}]*overflow/.test(css) && /\n#veil\.first \{ overflow: hidden; /.test(css), 'nor is the veil cut at its edges except for the snow');
  // in a window a few lines tall the line being waited for is the last thing to go
  const low = css.match(/@media \(max-height: (\d+)px\) \{\n([^@]*?)\n\}\n@keyframes veil-snow/);
  assert.ok(Number(low[1]) >= 300 && Number(low[1]) <= 400, `under ${low[1]} px`);
  assert.match(low[2], /\.veil-real \{ display: none; \}/);
  assert.match(low[2], /\.veil-first h1 \{[^}]*font-size: 30px; \}/);
  // with scripts off nothing would ever lift it: it is not put up, and the line that says what the page needs is seen
  assert.match(page.slice(0, page.indexOf('</head>')), /<noscript><style>#veil \{ display: none; \}<\/style><\/noscript>/);
  assert.match(page, /<noscript><p class="noscript">Marine Snow needs JavaScript and WebGL 2\.<\/p><\/noscript>/);
  // and if a file of the game cannot be fetched, the page says so, on the plain veil, instead of waiting for ever
  const lost = page.match(/<script type="module" src="src\/main\.js" onerror="([^"]+)"><\/script>/)[1];
  const said = { veil: { className: 'first' }, 'veil-text': { textContent: 'Loading the survey' } };
  new Function('document', lost)({ getElementById: (id) => said[id] });
  assert.equal(said.veil.className, '');
  assert.match(said['veil-text'].textContent, /^The game would not load\. .*reload the page\.$/);
  // ... and once the veil has lifted for the first time the mark is taken off: main.js's own lines, run here on a
  // veil that is only a list of classes. (A browser tells the watcher of every write to the classes, changed or not.)
  const firstShowing = new Function(`${main.match(/\nfunction firstShowing\(veil, Watch, later, never\) \{\n[^]*?\n\}\n/)[0]}; return firstShowing;`)();
  assert.match(main, /\nconst plainVeil = firstShowing\(veil, MutationObserver, setTimeout, clearTimeout\);\n/);
  const fade = Number(css.match(/\n#veil \{[^}]*transition: opacity ([\d.]+)s ease; \}/)[1]);
  const stage = () => {
    const st = { classes: new Set(['first']), timers: [], dropped: [], watching: false, told: null };
    const tell = () => { if (st.watching) st.told(); };
    st.veil = { classList: { contains: (c) => st.classes.has(c), add: (c) => { st.classes.add(c); tell(); }, remove: (c) => { st.classes.delete(c); tell(); } } };
    class Watch { constructor(fn) { st.told = fn; } observe(el, how) { assert.equal(el, st.veil); assert.deepEqual(how, { attributes: true, attributeFilter: ['class'] }); st.watching = true; } disconnect() { st.watching = false; } }
    st.plain = firstShowing(st.veil, Watch, (fn, ms) => { st.timers.push({ fn, ms }); return st.timers.length; }, (id) => { if (id) st.dropped.push(id); });
    return st;
  };
  let st = stage();      // the page opens into a dive: the veil's line changes, then it lifts
  st.veil.classList.remove('clear');
  assert.ok(st.classes.has('first') && st.timers.length === 0, 'the name stays while the page has not been seen');
  st.veil.classList.add('clear');
  assert.ok(st.classes.has('first'), 'and while the veil is fading off the water');
  assert.equal(st.timers.length, 1);
  assert.ok(st.timers[0].ms > fade * 1000 && st.timers[0].ms <= 2000, `taken off after the fade, not during it: ${st.timers[0].ms} ms`);
  st.veil.classList.add('clear');
  assert.equal(st.timers.length, 1, 'once');
  st.timers[0].fn();
  assert.ok(!st.classes.has('first') && st.classes.has('clear') && !st.watching, 'then it is gone for good');
  st = stage();      // a dive asked for as the chart appears: the veil is wanted again before it has faded
  st.veil.classList.add('clear');
  st.veil.classList.remove('clear');
  assert.ok(!st.classes.has('first') && !st.watching, 'it comes back without the name');
  assert.deepEqual(st.dropped, [1], 'and the wait for the fade is called off');
  st = stage();      // a load that fails before the veil has ever lifted
  st.plain();
  assert.ok(!st.classes.has('first') && !st.watching);
  st.veil.classList.add('clear');
  assert.equal(st.timers.length, 0);
  assert.match(main, /\nfunction fail\(err, final = false\) \{\n[^]*?\n  plainVeil\(\);\n  veilText\.textContent = net \?/, 'a failure is said on the plain veil');
  // and the page's own description says what the veil says
  assert.match(page, /<meta name="description" content="Pilot a research submersible into Monterey Canyon\./);
});

test('a link to the page shows a picture of the game where it is shared', () => {
  const root = path.join(DATA, '..');
  const page = readFileSync(path.join(root, 'index.html'), 'utf8'), readme = readFileSync(path.join(root, 'README.md'), 'utf8');
  const head = page.slice(0, page.indexOf('</head>'));
  // (Open Graph's own tags are written with property=, the card's with name=: a scraper looks for each under its own)
  const prop = (name) => { const m = head.match(new RegExp(`<meta ${name.startsWith('og:') ? 'property' : 'name'}="${name}" content="([^"]*)">`)); assert.ok(m, `${name} is given`); return m[1]; };
  // the address is the one the page is really served at (the README's link), written whole: a scraper does not
  // know where it is, and a picture's address that is not whole is not fetched
  const live = readme.match(/https:\/\/[a-z0-9-]+\.github\.io\/marine-snow\//)[0];
  assert.equal(prop('og:url'), live);
  assert.equal(prop('og:image'), `${live}og.jpg`);
  assert.equal(prop('og:type'), 'website');
  assert.equal(prop('twitter:card'), 'summary_large_image', 'shown as a wide picture, not a thumbnail');
  // it says what the page says
  assert.equal(prop('og:title'), page.match(/<title>([^<]+)<\/title>/)[1]);
  // (not the thumb's line: a link is read on laptops too, and they open on the chart)
  const real = page.match(/<p class="veil-real">([^<]+)<\/p>/)[1].replace(/&nbsp;/g, ' ');
  assert.equal(prop('og:description'), `Sink through Monterey Canyon and photograph what lives there. ${real.replace(/\. Real/g, ', real')}`);
  assert.equal(prop('apple-mobile-web-app-title'), 'Marine Snow', 'the name under the home-screen mark');
  assert.ok(prop('og:description').length <= 160, 'short enough not to be cut');
  assert.match(prop('og:image:alt'), /giant larvacean/);
  assert.equal((head.match(/property="og:image"/g) || []).length, 1);
  // the picture: there, a JPEG, the size the tags say and the shape previews are cut to (1.91 to 1), and not heavy
  const jpg = readFileSync(path.join(root, 'og.jpg'));
  assert.ok(jpg[0] === 0xff && jpg[1] === 0xd8, 'a JPEG');
  assert.equal(prop('og:image:type'), 'image/jpeg');
  let at = 2, size = null;
  while (at < jpg.length && !size) {
    assert.equal(jpg[at], 0xff);
    const marker = jpg[at + 1], len = jpg.readUInt16BE(at + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) size = [jpg.readUInt16BE(at + 7), jpg.readUInt16BE(at + 5)];
    at += 2 + len;
  }
  assert.deepEqual(size, [1200, 630]);
  assert.deepEqual([prop('og:image:width'), prop('og:image:height')], ['1200', '630']);
  assert.ok(jpg.length > 30000 && jpg.length < 300000, `${Math.round(jpg.length / 1024)} KB`);
  assert.ok(jpg[jpg.length - 2] === 0xff && jpg[jpg.length - 1] === 0xd9, 'and whole: it ends where a JPEG ends');
  // nothing in it says where it was made (a photograph's notes can carry a machine's name)
  assert.ok(!jpg.includes('Exif') && !jpg.includes('/Users/') && !jpg.includes('<x:xmpmeta'));
  // the tab's mark is written into the page: the page does not ask for an icon that is not there
  const icon = head.match(/<link rel="icon" href="(data:image\/svg\+xml,[^"]+)">/)[1];
  const svg = decodeURIComponent(icon.slice('data:image/svg+xml,'.length));
  assert.match(svg, /^<svg xmlns='http:\/\/www\.w3\.org\/2000\/svg' viewBox='0 0 32 32'>.*<\/svg>$/);
  assert.ok((svg.match(/<circle /g) || []).length >= 3, 'snow');
  // and the mark a phone puts on its home screen: a square picture, the size phones ask for, with no see-through corners
  assert.match(head, /<link rel="apple-touch-icon" href="apple-touch-icon\.png">/);
  const png = readFileSync(path.join(root, 'apple-touch-icon.png'));
  assert.equal(png.subarray(0, 8).toString('latin1'), '\x89PNG\r\n\x1a\n');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [180, 180]);
  assert.equal(png[25], 2, 'plain colour: no see-through corners (a phone fills those with black)');
  assert.ok(!png.includes('tRNS'), 'and no colour named as see-through');
  assert.ok(png.length < 80000 && !png.includes('/Users/'));
  // none of it is in the way of the first frame: the picture and the home-screen mark are not fetched by the page itself
  assert.ok(!/og\.jpg|apple-touch-icon/.test(page.slice(page.indexOf('<body>'))) && !/og\.jpg|apple-touch-icon/.test(readFileSync(path.join(root, 'css', 'style.css'), 'utf8')));
  for (const f of readdirSync(path.join(root, 'src'))) assert.ok(!/og\.jpg|apple-touch-icon/.test(readFileSync(path.join(root, 'src', f), 'utf8')), `${f} does not fetch them either`);
});

test('a quick dive is in the water before the chart of the canyon has come', () => {
  // the site's survey alone is a whole seabed: the canyon's is only ever read near its edge, 1.8 km out
  const { meta, bytes } = survey('wall'), c = survey('canyon');
  const site = SITES.find((st) => st.grid === 'wall');
  const local = new Grid(meta, unpackGrid(bytes, meta.nx, meta.ny)), regional = new Grid(c.meta, unpackGrid(c.bytes, c.meta.nx, c.meta.ny));
  const alone = new Seabed(null, local, site.lon, site.lat, 11), both = new Seabed(regional, local, site.lon, site.lat, 11);
  for (const [x, z] of [[0, 0], [site.start.dx, site.start.dz], [300, -400], [-900, 700], [1200, 1200], [-1500, -1500]]) {
    assert.equal(alone.height(x, z), both.height(x, z), `the same seabed at ${x}, ${z}`);
    assert.deepEqual(alone.normal(x, z), both.normal(x, z));
    assert.equal(alone.sample(x, z).rock, both.sample(x, z).rock);
  }
  // past the edge it has only its own edge to go on, and says something finite; given the canyon's, it uses it
  assert.ok(Number.isFinite(alone.height(5000, 0)) && Number.isFinite(alone.sample(0, -5000).slope));
  alone.regional = regional;
  assert.equal(alone.height(5000, 0), both.height(5000, 0));
  assert.notEqual(new Seabed(null, local, site.lon, site.lat, 11).height(5000, 0), both.height(5000, 0));
  // every site's survey reaches at least 1.5 km to every side of where its quick dive goes down
  for (const st of SITES) {
    const g = survey(st.grid).meta, sb = new Seabed(null, new Grid(g, new Uint16Array(g.nx * g.ny)), st.lon, st.lat);
    const west = sb.toX(g.lonW), east = sb.toX(g.lonW + g.nx * g.dLon), north = sb.toZ(g.latN), south = sb.toZ(g.latN - g.ny * g.dLat);
    assert.ok(Math.min(-west, east, -north, south) > 1500, `${st.id}: ${[west, east, north, south].map(Math.round)}`);
  }
  const main = readFileSync(path.join(SRC, 'main.js'), 'utf8');
  const boot = main.slice(main.indexOf('async function boot()'), main.indexOf('function quickSite('));
  // the quick dive is started with nothing asked of the canyon's survey; that is sent for afterwards, and a failure
  // to get it then is nobody's problem until the chart is wanted
  const quick = boot.slice(boot.indexOf('if (!id && ('), boot.indexOf('await canyon();'));
  assert.match(quick, /await startDive\(quickSite\(q\), \{ quick: true \}\);\n\s+setTimeout\(\(\) => canyon\(\)\.catch\(/);
  assert.ok(!/canyon\(|makeChart\(|loadGrid\(/.test(boot.slice(0, boot.indexOf('await startDive(quickSite(q)'))), 'nothing waits on the canyon before the quick dive');
  assert.match(quick, /return;\n\s+\}\n\s*$/);
  const after = Number(main.match(/const CHART_AFTER = (\d+);/)[1]);
  assert.ok(after >= 1000 && after <= 6000, `sent for once the dive is under way, and before anyone could want the chart: ${after} ms`);
  // the chart and a long dive opened by its address still have the canyon's survey first
  assert.match(boot, /await canyon\(\);\n\s+makeChart\(\);\n\s+if \(id\) await startDive\(siteById\(id\)/);
  // and no long dive begins without it, however it was come to: every dive is given what there is, and a long one waits
  const start = main.slice(main.indexOf('async function startDive('), main.indexOf('function setPaused('));
  assert.match(start, /if \(!opts\.quick && !G\.regional\) await canyon\(\);/);
  assert.equal(main.match(/new Seabed\(/g).length, 1);
  assert.match(start, /G\.seabed = new Seabed\(G\.regional, local, site\.lon, site\.lat,/);
  assert.ok(start.indexOf('await canyon()') < start.indexOf('new Seabed('), 'waited for before the seabed is made');
  // when it comes it is given to the dive under way, and it is asked for through once(): a try that fails is not kept
  assert.match(main, /const canyon = once\(\(\) => loadGrid\('data', 'canyon'\)\.then\(\(grid\) => \{\n\s+G\.regional = grid;\n\s+if \(G\.seabed && !G\.seabed\.regional\) G\.seabed\.regional = grid;/);
  assert.equal(main.match(/loadGrid\('data', 'canyon'\)/g).length, 1, 'the canyon is fetched in one place');
  // the chart is made once, the first time it is opened, and a dive that opens without one does not try to hide it
  assert.match(main, /function makeChart\(\) \{\n\s+if \(chart\) return;\n\s+chart = G\.chart = new Chart\(document\.getElementById\('chart'\), G\.regional,/);
  assert.equal(main.match(/new Chart\(/g).length, 1);
  assert.match(main, /if \(chart\) chart\.hide\(\);/);
  assert.ok(!/[^(]chart\.hide\(\)/.test(main.replace('if (chart) chart.hide();', '')), 'no bare chart.hide()');
  // asked for before its survey has come: the wait is said; a survey that cannot be had, or a player who has gone
  // back to the dive meanwhile, does not end on the chart
  const to = main.slice(main.indexOf('async function toChart()'), main.indexOf('const gridCache'));
  assert.match(to, /if \(!chart && !G\.regional\) \{/);
  assert.match(to, /veilText\.textContent = 'Unrolling the chart';\n\s+veil\.classList\.remove\('clear'\);/);
  assert.match(to, /try \{ await canyon\(\); \} catch \(err\) \{ lost = err; \}/);
  assert.match(to, /const mine = chartWait = \{\};\n\s+veilText\.textContent = 'Unrolling the chart';/);
  assert.match(to, /if \(chartWait !== mine\) return;[^\n]*\n\s+chartWait = null;\n\s+if \(lost\) \{/);
  assert.match(to, /setTimeout\(\(\) => \{ if \(G\.state !== 'loading' && !chartWait\) veil\.classList\.add\('clear'\); \}, 2600\);\n\s+return;\n\s+\}\n\s+\}\n\s+makeChart\(\);\n\s+G\.state = 'chart';/);
  assert.match(main, /if \(!p && chartWait\) \{ chartWait = null; veil\.classList\.add\('clear'\); \}/);
  assert.equal(main.match(/chartWait = null;/g).length, 4, 'let go by a dive gone back to, by a new dive, and when the wait is over; and nobody waiting to begin with');
  // a survey that cannot be had gives back the screen the dive was asked from: where it was asked from is read
  // before the state is changed, and given back only if the page is still waiting
  assert.match(start, /^async function startDive\(site, opts = \{\}\) \{\n\s+const from = G\.state;\n\s+chartWait = null;[^\n]*\n\s+G\.state = 'loading';/);
  assert.match(start, /\} catch \(err\) \{ err\.from = from; throw err; \}/);
  const failed = main.slice(main.indexOf('function fail('), main.indexOf('function readInput('));
  assert.match(failed, /if \(final\) return;\n\s+const from = err && err\.from;\n\s+setTimeout\(\(\) => \{\n\s+if \(G\.state !== 'loading'\) return;\n\s+if \(from === 'chart' \|\| from === 'dive'\) \{ G\.state = from; veil\.classList\.add\('clear'\); \}\n\s+else toChart\(\)\.catch\(/);
  // (with no drawing surface there is no game to go back to: that message is the last word)
  assert.match(main, /\(WebGL 2\)\. Try another browser, or switch hardware acceleration on\.'\), true\);/);
  // nothing that opens the chart lets a fault in it go unsaid
  assert.equal(main.match(/toChart\(\)\.catch\(fail\)/g).length, 3);
});

// A stand-in for the browser's fetch: `plan` says what the server does. Bytes come in the chunks given, each after its
// wait; 'stall' never answers (or never sends the next chunk) until the request is given up.
function fakeFetch(plan) {
  const calls = [];
  const fn = (url, { signal } = {}) => {
    const call = { url, aborted: false };
    calls.push(call);
    const gone = new Promise((_, no) => signal && signal.addEventListener('abort', () => { call.aborted = true; no(Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' })); }));
    gone.catch(() => {});
    const p = typeof plan === 'function' ? plan(url, calls.length) : plan;
    if (p === 'stall') return gone;
    if (p === 'down') return Promise.reject(new TypeError('Failed to fetch'));
    const chunks = [...(p.chunks || [])];
    const body = p.plain ? null : { getReader: () => ({ read: () => {
      if (!chunks.length) return Promise.resolve({ done: true });
      const c = chunks.shift();
      if (c === 'stall') return gone;
      return Promise.race([gone, new Promise((ok) => setTimeout(() => ok({ done: false, value: Uint8Array.from(c.bytes) }), c.after || 0))]);
    } }) };
    const whole = Uint8Array.from((p.chunks || []).flatMap((c) => c.bytes || []));
    return Promise.race([gone, new Promise((ok) => setTimeout(() => ok({ ok: (p.status || 200) < 400, status: p.status || 200, body, arrayBuffer: async () => whole.buffer }), p.after || 0))]);
  };
  fn.calls = calls;
  return fn;
}

test('a file that stops coming is given up on, and one that is slow but coming is not', async () => {
  assert.ok(QUIET >= 5000 && QUIET <= 15000, 'long enough for a bad patch, short enough that somebody is still there');
  // whole and in order, however it is cut up
  let f = fakeFetch({ chunks: [{ bytes: [1, 2, 3] }, { bytes: [] }, { bytes: [4] }, { bytes: [5, 6] }] });
  assert.deepEqual([...(await fetchBytes('a.bin', 50, f))], [1, 2, 3, 4, 5, 6]);
  assert.equal(f.calls[0].url, 'a.bin');
  assert.equal(f.calls[0].aborted, false, 'a fetch that finished is not given up afterwards');
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(f.calls[0].aborted, false, 'nor once its time has run out');
  // a browser with no stream to read is read in one piece
  assert.deepEqual([...(await fetchBytes('a.bin', 50, fakeFetch({ plain: true, chunks: [{ bytes: [7, 8] }] })))], [7, 8]);
  // the server's refusal is said with its number, and is not waited on
  await assert.rejects(fetchBytes('gone.bin', 50, fakeFetch({ status: 404 })), /gone\.bin 404/);
  await assert.rejects(fetchBytes('gone.bin', 50, fakeFetch({ status: 500 })), /500/);
  // no connection: the browser's own error, unchanged
  await assert.rejects(fetchBytes('a.bin', 50, fakeFetch('down')), /Failed to fetch/);
  // never answered: given up after the quiet time, in words the page takes for the connection's fault
  f = fakeFetch('stall');
  let t0 = Date.now();
  await assert.rejects(fetchBytes('a.bin', 40, f), (err) => /network stalled/.test(err.message) && /fetch/.test(err.message) && /a\.bin/.test(err.message) && /fetch|network|load failed/i.test(err.message));
  assert.ok(Date.now() - t0 >= 35 && Date.now() - t0 < 400, `given up at the quiet time: ${Date.now() - t0} ms`);
  assert.equal(f.calls[0].aborted, true, 'and the request itself is dropped, not left open');
  // answered, then nothing more: the same
  f = fakeFetch({ chunks: [{ bytes: [1] }, 'stall'] });
  await assert.rejects(fetchBytes('a.bin', 40, f), /network stalled/);
  assert.equal(f.calls[0].aborted, true);
  // answered, and then not a byte of it
  f = fakeFetch({ chunks: ['stall'] });
  await assert.rejects(fetchBytes('a.bin', 40, f), /network stalled/);
  assert.equal(f.calls[0].aborted, true);
  // slow, but coming: ten pieces 20 ms apart take five times the quiet time, and arrive
  f = fakeFetch({ after: 25, chunks: Array.from({ length: 10 }, (_, k) => ({ bytes: [k], after: 20 })) });
  t0 = Date.now();
  assert.deepEqual([...(await fetchBytes('a.bin', 40, f))], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.ok(Date.now() - t0 >= 190, `it really did take longer than the quiet time: ${Date.now() - t0} ms`);
  // a survey is its two files, both through the same door: a real one comes back whole
  const { meta, bytes } = survey('wall');
  const half = bytes.length >> 1;
  const site = (url) => (url.endsWith('.json')
    ? { chunks: [{ bytes: [...new TextEncoder().encode(JSON.stringify(meta))] }] }
    : { chunks: [{ bytes: bytes.subarray(0, half) }, { bytes: bytes.subarray(half), after: 5 }] });
  f = fakeFetch(site);
  const g = await loadGrid('data', 'wall', 50, f);
  assert.deepEqual(f.calls.map((c) => c.url).sort(), ['data/wall.json', 'data/wall.packed.bin']);
  assert.equal(g.nx, meta.nx);
  assert.deepEqual(g.data, unpackGrid(bytes, meta.nx, meta.ny));
  // and one whose numbers stall is a survey that could not be had
  await assert.rejects(loadGrid('data', 'wall', 40, fakeFetch((url) => (url.endsWith('.json') ? site(url) : { chunks: [{ bytes: [1, 2] }, 'stall'] }))), /network stalled/);
  await assert.rejects(loadGrid('data', 'wall', 40, fakeFetch((url) => (url.endsWith('.json') ? { status: 404 } : site(url)))), /wall\.json 404/);
});

test('what is fetched once is fetched once, and a fetch that failed is tried again', async () => {
  let n = 0, fail = false;
  const get = once(async () => { n++; await new Promise((r) => setTimeout(r, 5)); if (fail) throw new Error('no'); return { n }; });
  const [a, b] = await Promise.all([get(), get()]);
  assert.equal(n, 1, 'two at once are one fetch');
  assert.equal(a, b);
  assert.equal(await get(), a, 'and it is kept');
  assert.equal(n, 1);
  // one that fails: everyone waiting is told, and the next to ask starts another
  n = 0; fail = true;
  const lost = once(async () => { n++; if (fail) throw new Error('no'); return 'here'; });
  await assert.rejects(Promise.all([lost(), lost()]), /no/);
  assert.equal(n, 1);
  await assert.rejects(lost(), /no/);
  assert.equal(n, 2, 'asked again');
  fail = false;
  assert.equal(await lost(), 'here');
  assert.equal(await lost(), 'here');
  assert.equal(n, 3, 'and kept once it has come');
  // a loader that throws before it has anything to wait for is a failed fetch like any other
  let m = 0;
  const thrown = once(() => { m++; throw new Error('at once'); });
  await assert.rejects(thrown(), /at once/);
  await assert.rejects(thrown(), /at once/);
  assert.equal(m, 2);
});

test('the sub is neutral at its trim point and gains lift going deeper', () => {
  const s = submerged(SUB.trimDepth); s.descentWeights = 0;
  near(netBuoyancyKg(s), 0, 0.01, 'trim');
  const deep = submerged(3000); deep.descentWeights = 0;
  const gain = netBuoyancyKg(deep);
  assert.ok(gain > 25 && gain < 220, `lift gained by 3000 m was ${gain} kg`);
  run(s, 120);
  assert.ok(Math.abs(s.vy) < 0.01 && Math.abs(depthOf(s) - SUB.trimDepth) < 2, 'stays put when trimmed');
});

test('it floats at the surface, sinks when vented, and descends at a realistic rate', () => {
  const s = createSub();
  run(s, 60);
  assert.ok(s.y > -2.2 && s.y < 0.2, `floating at y=${s.y}`);
  assert.ok(ventBallast(s));
  run(s, 240);
  assert.ok(depthOf(s) > 60, `depth after 4 min was ${depthOf(s)}`);
  const rate = -s.vy * 60;
  assert.ok(rate > 22 && rate < 50, `descent rate ${rate} m/min`);
  near(s.vy, terminalVerticalSpeed(s), 0.03, 'terminal speed');
});

test('dropping descent weights stops the fall, ascent weights bring it home', () => {
  const s = submerged(590);
  run(s, 60);
  assert.ok(s.vy < -0.3);
  dropDescentWeight(s); dropDescentWeight(s);
  assert.equal(s.descentWeights, 0);
  run(s, 240);
  assert.ok(Math.abs(s.vy) < 0.12, `nearly neutral, vy=${s.vy}`);
  dropAscentWeight(s); dropAscentWeight(s);
  run(s, 120);
  assert.ok(s.vy > 0.3, `rising at ${s.vy}`);
  assert.equal(dropAscentWeight(s), false, 'no weights left');
});

test('ballast air cannot be blown at depth but works near the surface', () => {
  const deep = submerged(500);
  assert.equal(blowBallast(deep), false);
  const shallow = submerged(20);
  assert.equal(blowBallast(shallow), true);
  run(shallow, 60);
  assert.ok(shallow.mbt > 0.99);
});

test('thrusters: top speed about two knots, and it turns', () => {
  const s = submerged(SUB.trimDepth); s.descentWeights = 0;
  run(s, 60, { fwd: 1 });
  const v = Math.hypot(s.vx, s.vz);
  assert.ok(v > 0.9 && v < 1.5, `top speed ${v} m/s`);
  assert.ok(s.z < -30 && Math.abs(s.x) < 1, 'heading 0 moves north (-z)');
  const t = submerged(SUB.trimDepth); t.descentWeights = 0;
  run(t, 3, { yaw: 1 });
  assert.ok(t.yaw > 0.2 && t.yaw < 1.2, `positive yaw command turns clockwise, to the east (yaw=${t.yaw})`);
  assert.ok(Math.abs(t.yawRate) < 0.6, `yaw rate ${t.yawRate} rad/s`);
});

test('hover holds depth and trims the ballast', () => {
  const s = submerged(1200); s.descentWeights = 0;
  toggleHover(s);
  run(s, 600);
  near(depthOf(s), 1200, 1.5, 'depth held');
  assert.ok(Math.abs(s.thrV) < 0.2, `thrusters relaxed after trimming (${s.thrV})`);
  assert.ok(s.vb > SUB.trimVb, 'took on water to cancel the extra lift at depth');
});

test('the seabed stops the sub and hard landings hurt', () => {
  const env = { heightAt: () => -300 };
  const soft = submerged(290); soft.descentWeights = 0; soft.vb = 175;
  run(soft, 400, {}, env);
  assert.ok(soft.grounded && soft.y >= -300 + SUB.skid - 1e-6);
  assert.equal(soft.hull, 100, 'gentle touchdown does no damage');
  const hard = submerged(250);
  run(hard, 200, {}, env);
  assert.ok(hard.hull < 100 && hard.impacts > 0, 'full-speed landing damages the hull');
  assert.ok(hard.y >= -300 + SUB.skid - 1e-6);
});

function neutralAt(depth, env) {
  const s = submerged(depth); s.descentWeights = 0;
  for (let i = 0; i < 40; i++) s.vb = Math.min(SUB.vbCapacity, Math.max(0, s.vb + netBuoyancyKg(s)));
  return s;
}

test('dropping an ascent weight lets go of depth hold, so the sub comes up', () => {
  const s = neutralAt(1200);
  toggleHover(s);
  run(s, 120);
  near(depthOf(s), 1200, 1.5, 'holding');
  dropAscentWeight(s);
  assert.equal(s.hover, false, 'hold released');
  run(s, 120);
  assert.ok(s.vy > 0.2 && depthOf(s) < 1185, `rising: vy ${s.vy}, depth ${depthOf(s)}`);
});

test('a stop on the way up does not strand the sub: releasing the hold clears the water it took on', () => {
  const s = neutralAt(1200);
  dropAscentWeight(s);
  run(s, 60);
  toggleHover(s);                       // stop to look at something
  run(s, 300);
  assert.ok(Math.abs(s.vy) < 0.05, `held, vy ${s.vy}`);
  toggleHover(s);                       // carry on
  run(s, 240);
  assert.ok(s.vy > 0.2, `rising again at ${s.vy}`);
});

test('depth hold stops a fast ascent, even with both weights gone', () => {
  const s = neutralAt(1200);
  dropAscentWeight(s); dropAscentWeight(s);
  run(s, 60);
  assert.ok(s.vy > 0.5, `rising fast: ${s.vy}`);
  toggleHover(s);
  const want = -s.hoverY;
  run(s, 200);
  assert.ok(Math.abs(s.vy) < 0.03, `stopped, vy ${s.vy}`);
  near(depthOf(s), want, 2, 'back at the hold depth');
});

test('depth hold does not pin the sub to the seabed', () => {
  const env = { heightAt: () => -300 };
  const s = neutralAt(298.5);
  const vb0 = s.vb;
  s.hover = true; s.hoverY = -300.5;      // a hold depth below the mud, as after flying into rising ground
  run(s, 300, {}, env);
  assert.ok(s.grounded, 'resting on the bottom');
  assert.ok(s.vb < vb0 + 15, `trim tank did not flood (${vb0.toFixed(0)} -> ${s.vb.toFixed(0)})`);
  run(s, 30, { vert: 1 }, env);
  assert.ok(s.altitude > 0.5, `lifts off under thrust, altitude ${s.altitude}`);
});

test('with every weight gone the sub floats, however full the trim tank', () => {
  for (const depth of [3, 60, 900, 2891]) {
    const s = submerged(depth); s.descentWeights = 0; s.ascentWeights = 0; s.vb = SUB.vbCapacity;
    assert.ok(netBuoyancyKg(s) > 10, `light at ${depth} m: ${netBuoyancyKg(s).toFixed(1)} kg`);
  }
});

test('driving down onto the seabed as the pilot is told to is a touchdown, not a crash', () => {
  const env = { heightAt: () => -300 };
  const s = neutralAt(285); s.vb += 26;
  run(s, 120, { vert: -1 }, env);
  assert.ok(s.grounded, 'landed');
  assert.equal(s.hull, 100, 'no damage');
});

test('depth hold cannot be switched on with a flat battery', () => {
  const s = neutralAt(500); s.battery = 0;
  assert.equal(toggleHover(s), false);
  assert.equal(s.hover, false);
});

test('the battery drains and fails safe', () => {
  const s = submerged(800); s.descentWeights = 0;
  run(s, 600, { fwd: 1 });
  assert.ok(s.battery < SUB.batteryKWh - 0.8 && s.battery > SUB.batteryKWh - 2.5, `used ${SUB.batteryKWh - s.battery} kWh in 10 min`);
  s.battery = 0.0001;
  run(s, 5, { fwd: 1 });
  assert.equal(s.ascentWeights, 0, 'weights release when power is lost');
  run(s, 200);
  assert.ok(s.vy > 0.2, 'and the sub floats up on its own');
});

test('a full descent to the whale fall takes a believable time', () => {
  const s = createSub(); ventBallast(s);
  let t = 0;
  while (depthOf(s) < 2800 && t < 4 * 3600) { stepSub(s, {}, 0.1, flat); t += 0.1; }
  const minutes = t / 60;
  assert.ok(minutes > 60 && minutes < 150, `descent took ${minutes.toFixed(0)} minutes`);
  assert.ok(s.log.length > 100, 'dive profile is being logged');
  assert.equal(s.floor.length * 2, s.log.length, 'with the depth of the seabed under the sub beside each entry');
  assert.ok(s.floor.every((f) => f === 5000), 'and it is the seabed that is there');
});

test('the depth chart in the report shows a whole dive from the surface down, and a dive along the bottom close up', () => {
  // from the surface to the lost container
  const full = profileScale({ log: [0, 0, 600, 400, 1200, 900, 1800, 1274], floor: [1281, 1281, 1281, 1281], maxDepth: 1274, endDepth: 1274 });
  assert.ok(full.whole && full.top === 0 && full.bottom > 1274 && full.bottom < 1500, `whole dive: 0 to ${full.bottom}`);
  assert.equal(full.step, 500);
  // three minutes flown a few metres over the mud: one flat line on that chart
  const low = { log: [0, 1273, 5, 1274, 10, 1270, 15, 1266, 20, 1272], floor: [1281, 1281, 1280, 1279, 1281], maxDepth: 1274, endDepth: 1272 };
  const near = profileScale(low);
  assert.ok(!near.whole && near.top > 1240 && near.top < 1266, `it starts just above the shallowest point, at ${near.top}`);
  assert.ok(near.bottom > 1281 && near.bottom < 1300, `and ends just under the seabed, at ${near.bottom}`);
  assert.ok(near.step <= 10 && (near.bottom - near.top) / near.step >= 2, `with a few lines across it, every ${near.step} m`);
  // holding still is not blown up until the bobbing fills the chart
  const still = profileScale({ log: [0, 900, 5, 900.1, 10, 899.9], floor: [903, 903, 903], maxDepth: 900.1, endDepth: 900 });
  assert.ok(still.bottom - still.top >= 20, `a still sub gets ${(still.bottom - still.top).toFixed(1)} m of chart`);
  // out over a cliff the seabed falls away, and the track keeps its room
  const cliff = profileScale({ ...low, floor: [1281, 1281, 1280, 1900, 1900] });
  assert.ok(cliff.bottom < 1340, `the drop is cut off at ${cliff.bottom}`);
  // begun at the bottom and brought back up: the whole way is drawn again
  const up = profileScale({ log: [0, 1273, 600, 800, 1200, 300, 1800, 2], floor: [1281, 1281, 1281, 1281], maxDepth: 1274, endDepth: 0 });
  assert.ok(up.whole && up.top === 0);
  // nothing logged yet, and a log from before the seabed was kept
  assert.ok(profileScale({ log: [], maxDepth: 0, endDepth: 0 }).bottom >= 50);
  assert.ok(!profileScale({ log: low.log, maxDepth: 1274, endDepth: 1272 }).whole);
});

test('a line of the display that says two things keeps them apart: a web page closes a run of spaces up to one', () => {
  // under the camera brackets: how far, the key, what the key does, each a part of its own
  assert.deepEqual(aimLine(4.56), { range: '4.6 m', key: 'P', does: 'to photograph' });
  assert.equal(aimLine(12.04).range, '12.0 m');
  for (const part of Object.values(aimLine(3))) assert.equal(part, part.trim(), 'no part carries its own spacing');

  // under the depth: the target, then the clock when it runs fast
  assert.deepEqual(wayLine(null, 1), [], 'nothing to say: no target yet and the clock at its ordinary rate');
  assert.deepEqual(wayLine({ bearingTrue: 92.6, range: 117.4 }, 1), [['target', '093°', '117 m']]);
  assert.deepEqual(wayLine({ bearingTrue: 4.2, range: 1234.5 }, 16), [['target', '004°', '1,235 m'], ['time', 'x16']]);
  assert.deepEqual(wayLine(null, 4), [['time', 'x4']]);

  const read = (...p) => readFileSync(path.join(DATA, '..', ...p), 'utf8');
  const hud = read('src', 'hud.js'), mission = read('src', 'mission.js'), css = read('css', 'style.css');
  // the display builds both lines from those parts, an element each, and the style sheet sets the gaps
  assert.ok(mission.includes('hud.setAim(SPECIES[this.aim.id].name, aimLine(this.aim.d))'), 'the mission hands over the parts');
  const code = (src) => src.split('\n').map((line) => line.replace(/\/\/.*$/, '')).join('\n');
  assert.ok(!/P to photograph/.test(code(mission) + code(hud)), 'the key is not spelled into a sentence');
  const setAim = hud.slice(hud.indexOf('  setAim(name, line) {'), hud.indexOf('  setAim(name, line) {') + 700);
  assert.match(setAim, /el\('em'\), far = el\('b'\), kb = el\('kbd'\)/);
  assert.match(setAim, /this\.aimText\.append\(em, far, kb, document\.createTextNode\(line\.does\)\)/);
  assert.match(hud, /wayLine\(wp, st\.warp\)\.map\(\(\[label, \.\.\.values\]\) => `<span>\$\{label\} /, 'a span for the target and one for the clock');
  const rule = (sel) => { const i = css.indexOf(`\n${sel} {`); assert.ok(i >= 0, `${sel} is styled`); return css.slice(i, css.indexOf('}', i)); };
  assert.match(rule('.aim span b'), /margin-right: 1[0-9]px/, 'the range stands clear of the key');
  assert.match(rule('.aim span kbd'), /border|padding/, 'the key is drawn as a key');
  assert.match(rule('.primary .way span + span'), /margin-left: 1[0-9]px/, 'the clock stands clear of the target');
  // over pale mud under the lamps the words need a dark edge all round, not one soft shadow below
  assert.ok((rule('.aim span').match(/#000|rgba\(0, 0, 0/g) || []).length >= 3, 'a close dark glow and a wide one');

  // anywhere else a string holds a run of spaces, it goes where the style sheet keeps runs of spaces
  const runs = (src) => src.split('\n').map((line) => line.replace(/\/\/.*$/, '')).filter((line) => [...line.matchAll(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g)].some((m) => /\S {2,}\S/.test(m[0])));
  assert.deepEqual(runs(mission), [], 'none in what the mission says');
  assert.deepEqual(runs(read('src', 'screens.js')), [], 'none on the pause, logbook and report screens');
  const kept = runs(hud);
  assert.equal(kept.length, 2, 'the battery row and the outside row, and no others');
  assert.ok(kept.every((line) => /set\(this\.(batt|sea)\.lastChild, /.test(line)), 'both are values in the systems panel');
  assert.match(rule('.systems .val'), /white-space: pre;/, 'where both spaces are kept');
});

test('the rate-of-climb reading sits at zero while the sub bobs afloat, and follows a real descent', () => {
  // afloat, nudged so that it bobs: the speed of the instant swings, the reading does not
  const s = createSub();
  run(s, 20);
  s.y -= 0.07;
  const gauge = new ClimbGauge();
  let swing = 0, worst = 0;
  for (let t = 0; t < 30; t += 1 / 30) {
    stepSub(s, {}, 1 / 30, flat);
    const r = gauge.read(s.t, s.y);
    if (t > 5) { swing = Math.max(swing, Math.abs(s.vy * 60)); worst = Math.max(worst, Math.abs(r)); }
  }
  assert.ok(swing > 2, `the floating sub should bob, peak ${swing.toFixed(2)} m/min`);
  assert.ok(worst < 0.5, `the reading should stay at 0 afloat, got ${worst.toFixed(2)} m/min`);

  // sinking under water: the reading is the sub's own speed, within the second
  const d = submerged(300);
  d.vb = 60;
  const deep = new ClimbGauge();
  let r = 0;
  for (let t = 0; t < 60; t += 1 / 30) { stepSub(d, {}, 1 / 30, flat); r = deep.read(d.t, d.y); }
  assert.ok(d.vy * 60 < -3, `the heavy sub should be sinking, ${(d.vy * 60).toFixed(1)} m/min`);
  near(r, d.vy * 60, Math.abs(d.vy * 60) * 0.05, 'reading against the true rate of descent');
});

test('air let out of the ballast tanks climbs to the surface and is gone, and never rises out of the sea', () => {
  // small bubbles all climb at about a quarter of a metre a second; fat ones climb faster, and none sinks
  let last = 0;
  for (let mm = 1; mm <= 30; mm++) {
    const v = riseSpeed(mm / 1000);
    assert.ok(v >= 0.2 && v <= 0.6, `a bubble ${mm} mm in radius climbs at ${v.toFixed(2)} m/s`);
    assert.ok(v >= last, 'a bigger bubble never climbs slower');
    last = v;
  }
  const sim = new BubbleSim(600, 3);
  for (let i = 0; i < 400; i++) sim.spray(1.5, -2, 0, 0.34, 0.94, 0);
  assert.equal(sim.alive, 400);
  const size = Array.from({ length: 400 }, (_, i) => sim.info[i * 2]);
  let t = 0;
  for (; t < 2; t += 1 / 30) sim.step(1 / 30);
  assert.equal(sim.alive, 400, 'two metres down, none has reached the surface in two seconds');
  for (let i = 0; i < 400; i++) {
    assert.ok(sim.pos[i * 3 + 1] > -2 + 0.3, 'every one has climbed');
    assert.ok(sim.pos[i * 3 + 1] < 0, 'and none is above the surface');
    assert.ok(sim.info[i * 2] > size[i], 'each has swelled a little on the way up');
    assert.ok(Math.hypot(sim.pos[i * 3] - 1.5, sim.pos[i * 3 + 2]) < 1.2, 'and the plume has not blown away sideways');
  }
  for (; t < 12; t += 1 / 30) {
    sim.step(1 / 30);
    for (let i = 0; i < 400; i++) if (sim.info[i * 2] > 0) assert.ok(sim.pos[i * 3 + 1] < 0);
  }
  assert.equal(sim.alive, 0, 'the slowest is up within twelve seconds');
  // a full pool takes the place of its oldest bubble, and the count stays honest
  for (let i = 0; i < 1500; i++) sim.spray(0, -5, 0, 0, 1, 0);
  assert.equal(sim.alive, 600);
  sim.clear();
  assert.equal(sim.alive, 0);
});

test('mud the sub throws up hangs over the bottom, spreads, thins and is gone, and bare rock gives none', () => {
  const sim = new SiltSim(64, 3);
  assert.equal(sim.puff(0, 0.1, 0, 1, 0.2, 0, 0.2, 0, 0), -1, 'no mud to throw: no cloud');
  assert.equal(sim.alive, 0);
  for (let i = 0; i < 20; i++) sim.puff(i * 0.1, 0.1, 0, 1, 0.2, 0, 0.2, 2, 0);
  assert.equal(sim.alive, 20);
  const r0 = sim.info[0], thick0 = sim.info[1];
  for (let i = 0; i < 100; i++) sim.step(0.05, 0.05, 0, () => 0);      // five seconds, in a slow current
  assert.equal(sim.alive, 20, 'it is still hanging there five seconds on');
  assert.ok(sim.info[0] > r0 * 2, 'it has billowed out');
  assert.ok(sim.info[1] < thick0, 'and is thinner for it');
  for (let i = 0; i < 20; i++) {
    const moved = sim.pos[i * 3] - i * 0.1;
    assert.ok(moved > 0.5 && moved < 3, `thrown clear of the skid but not across the canyon: ${moved}`);
    assert.ok(sim.pos[i * 3 + 1] >= sim.info[i * 4] * 0.3 - 1e-6, 'it lies on the mud, not in it');
    assert.ok(sim.pos[i * 3 + 1] < 2, 'and does not climb away like smoke');
  }
  let steps = 0;
  while (sim.alive && steps++ < 4000) sim.step(0.05, 0, 0, () => 0);
  assert.equal(sim.alive, 0, 'the water clears again');
  assert.ok(steps * 0.05 > 20 && steps * 0.05 < 180, `in a minute or so, not at once and not never: ${steps * 0.05} s`);
  for (let i = 0; i < 500; i++) sim.puff(0, 0.1, 0, 0, 0, 0, 0.2, 2, 0);
  assert.equal(sim.alive, 64, 'however long the thrusters blow, only so many puffs are ever drawn');
  sim.clear();
  assert.equal(sim.alive, 0);
});

test('silt on the container lies a finger deep between the cross members, deepest against the steel, and never over them', () => {
  const L = 12.19, half = 2.44 / 2 - 0.1, step = (L - 0.6) / 37;
  let n = 0, sum = 0, max = -1, min = 1, thin = 0, lee = 0, mid = 0, rows = 0;
  for (let i = 0; i < 37; i++) {
    const x0 = -L / 2 + 0.3 + i * step + 0.025, x1 = x0 + step - 0.05;
    for (let b = 0; b <= 40; b++) {
      const z = -half + 2 * half * b / 40;
      lee += siltDepth(x1 - 0.005, z, x0, x1, half); mid += siltDepth((x0 + x1) / 2, z, x0, x1, half); rows++;
      for (let a = 0; a <= 12; a++) {
        const d = siltDepth(x0 + (x1 - x0) * a / 12, z, x0, x1, half);
        n++; sum += d; max = Math.max(max, d); min = Math.min(min, d); if (d < 0.004) thin++;
      }
    }
  }
  assert.ok(sum / n > 0.012 && sum / n < 0.045, `it lies ${(sum / n * 100).toFixed(1)} cm deep on average`);
  assert.ok(max < 0.11, `the cross members stand 12.5 cm proud and the deepest drift is ${(max * 100).toFixed(1)} cm`);
  assert.ok(min > -0.008, 'a bare patch is the plate showing, not a hole');
  assert.ok(thin > 0 && thin / n < 0.15, `the current has swept ${(thin / n * 100).toFixed(1)}% of it thin`);
  assert.ok(lee / rows > 1.5 * (mid / rows), 'and it has drifted against the steel');
  assert.equal(siltDepth(0, 2, -1, 1, half), 0, 'none outside the bay');
  assert.equal(siltDepth(2, 0, -1, 1, half), 0);
});
test('the paint on the container is worked out, not drawn: no fixed checker of pixels in it, the patches where they were, silt along the bottom', () => {
  // the closed end of the box: 2.14 m by 2.29 m of steel, 736 by 767 pixels of paint
  const W = 736, H = 767, wide = 2.14, tall = 2.29, px = containerPaint(W, H, wide, tall), patches = paintPatches(W, H, wide, tall);
  assert.equal(px.length, W * H * 4);
  for (let i = 3; i < px.length; i += 4) assert.equal(px[i], 255, 'the paint is opaque');

  // The browser's canvas drew this as some 200 to 1,100 see-through gradient fills, and dithers every
  // gradient with one fixed checker; stacked that deep the checker stood 10 to 13 levels tall and the
  // steel looked woven. Measured the same way here: how far each of the four places in a 2 by 2 tile
  // (and of the sixteen in a 4 by 4) sits from its neighbourhood, on average over the picture.
  const fixedPattern = (tile) => {
    const sum = new Float64Array(tile * tile), n = new Float64Array(tile * tile);
    for (let by = 0; by + 8 <= H - PAINT.siltRows; by += 8) for (let bx = 0; bx + 8 <= W; bx += 8) {
      let mean = 0;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) mean += px[((by + y) * W + bx + x) * 4 + 1];
      mean /= 64;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const k = (y % tile) * tile + (x % tile); sum[k] += px[((by + y) * W + bx + x) * 4 + 1] - mean; n[k]++; }
    }
    const off = Array.from(sum, (v, k) => v / n[k]);
    return Math.max(...off) - Math.min(...off);
  };
  assert.ok(fixedPattern(2) < 0.2, `no checker: ${fixedPattern(2).toFixed(3)} levels`);
  assert.ok(fixedPattern(4) < 0.3, `nor a coarser one: ${fixedPattern(4).toFixed(3)} levels`);
  // and nothing in it at the scale of a pixel at all: that is the rust look's work, which has no pixels to run out of
  let step = 0;
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) for (let ch = 0; ch < 3; ch++) {
    const o = (y * W + x) * 4 + ch;
    step = Math.max(step, Math.abs(px[o] - px[o + 4]), Math.abs(px[o] - px[o + W * 4]));
  }
  assert.ok(step <= 2, `neighbouring pixels differ by at most ${step} levels`);

  // the patches are the ones the canvas was given, in the same order: same middles, reach, colours and cover
  const r = rng(77 + W), drawn = [];
  for (let i = 0; i < Math.round(wide * tall * 40); i++) {
    const x = r() * W, y = r() * H, rad = 30 + r() * 220, chalk = r() < 0.45;
    const tone = chalk ? [170 + r() * 40 | 0, 124 + r() * 30 | 0, 104 + r() * 30 | 0] : [46 + r() * 30 | 0, 22 + r() * 16 | 0, 12 + r() * 12 | 0];
    drawn.push({ x, y, rad, tone, cover: 0.05 + r() * 0.1 });
  }
  assert.deepEqual(patches, drawn);
  assert.equal(patches.length, 196);
  assert.equal(paintPatches(4090, 767, 11.89, 2.29).length, 1089, 'and the long wall has its 1,089');
  const chalky = patches.filter((p) => p.tone[0] >= 170).length;
  assert.ok(chalky > 60 && chalky < 120, `some chalky, some stained: ${chalky} of 196 chalky`);

  // Worked out at every fourth pixel and read off between, it is the same picture as working every
  // pixel out in full: each patch laid over what is under it, thinning evenly to its edge, then the silt.
  const exact = (x, y, silted = true) => {
    const c = [...PAINT.base];
    for (const p of patches) {
      const d = Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y);
      if (d >= p.rad) continue;
      const a = p.cover * (1 - d / p.rad);
      for (let ch = 0; ch < 3; ch++) c[ch] += (p.tone[ch] - c[ch]) * a;
    }
    const s = silted ? 0.9 * Math.max(0, (y + 0.5 - (H - 150)) / 150) : 0;
    return c.map((v, ch) => v + ([118, 112, 92][ch] - v) * s);
  };
  const pick = rng(9);
  let worst = 0;
  for (let k = 0; k < 1500; k++) {
    const x = Math.floor(pick() * W), y = Math.floor(pick() * H), want = exact(x, y);
    for (let ch = 0; ch < 3; ch++) worst = Math.max(worst, Math.abs(px[(y * W + x) * 4 + ch] - want[ch]));
  }
  assert.ok(worst < 0.8, `within a level of the full working, rounding included: ${worst.toFixed(2)}`);
  for (const [x, y] of [[0, 0], [W - 1, 0], [0, H - 1], [W - 1, H - 1], [W - 1, 300], [300, H - 1]]) {
    const want = exact(x, y);
    for (let ch = 0; ch < 3; ch++) assert.ok(Math.abs(px[(y * W + x) * 4 + ch] - want[ch]) < 0.8, `and at the picture's edges: ${x}, ${y}`);
  }

  // oxide red, redder than it is green and greener than it is blue, wherever the silt has not reached
  const mean = [0, 0, 0];
  let n = 0;
  for (let y = 0; y < H - 150; y++) for (let x = 0; x < W; x++, n++) for (let ch = 0; ch < 3; ch++) mean[ch] += px[(y * W + x) * 4 + ch];
  assert.ok(mean[0] / n > 110 && mean[0] / n < 150 && mean[1] / n > 60 && mean[1] / n < 90 && mean[2] / n > 40 && mean[2] / n < 70, `oxide red: ${mean.map((v) => (v / n).toFixed(0))}`);
  // silt lies thick along the bottom, where the wall meets the mud, and thins to nothing 150 rows up
  for (const x of [20, 300, 700]) {
    const bottom = [0, 1, 2].map((ch) => px[((H - 1) * W + x) * 4 + ch]), bare = exact(x, H - 1, false);
    for (let ch = 0; ch < 3; ch++) assert.ok(Math.abs(bottom[ch] - (bare[ch] + ([118, 112, 92][ch] - bare[ch]) * 0.9 * (149.5 / 150))) < 0.8, 'nine tenths silt at the foot of the wall');
    assert.ok(Math.abs(bottom[0] - 118) < 6 && Math.abs(bottom[2] - 92) < 6, `the colour of silt: ${bottom}`);
    const above = exact(x, H - 151, false);
    for (let ch = 0; ch < 3; ch++) assert.ok(Math.abs(px[((H - 151) * W + x) * 4 + ch] - above[ch]) < 0.8, 'and none above the band');
    assert.ok(px[((H - 76) * W + x) * 4 + 1] > exact(x, H - 76, false)[1] + 5, 'half way up the band the wall is already greyer');
  }

  // and the texture is made from it: nothing on that canvas is a gradient, so nothing on it is dithered
  const src = readFileSync(path.join(DATA, '..', 'src', 'targets.js'), 'utf8');
  const make = src.slice(src.indexOf('function containerTexture('), src.indexOf('// Smooth 3D noise'));
  assert.ok(make.length > 400 && make.length < 2500, 'found the function that makes the texture');
  assert.ok(make.includes('g.putImageData(new ImageData(containerPaint(c.width, c.height, wide, tall), c.width, c.height), 0, 0);'), 'the paint goes down as pixels');
  assert.ok(!/Gradient|fillRect|globalAlpha/.test(make), 'no gradient, and no see-through fill');
  assert.ok(make.indexOf('putImageData') < make.indexOf('fillText'), 'the lettering goes on over the paint');
});

test('the outside camera keeps its distance: it swings only as high as the surface and as low as the seabed allow', () => {
  const camY = (el, subY, dist) => subY + Math.sin(el) * dist + 0.3;
  // afloat at the start of a dive, asked to look down on the sub from above
  for (const want of [0.18, 0.7, 1.3]) {
    const el = orbitElevation(want, -1.4, -900, 9);
    assert.ok(camY(el, -1.4, 9) <= -0.5 + 1e-9, `asked for ${want}, the camera stays under the surface`);
    assert.ok(el > 0 && el < 0.1, `and looks on from level, at ${el.toFixed(3)}`);
  }
  // a few metres down there is room for some of it, and by twenty metres for all of it
  const some = orbitElevation(1.3, -5, -900, 9);
  assert.ok(some > 0.4 && some < 0.6 && camY(some, -5, 9) <= -0.5 + 1e-9);
  assert.equal(orbitElevation(1.3, -20, -900, 9), 1.3);
  assert.equal(orbitElevation(-1.2, -400, -900, 9), -1.2, 'in mid-water it goes where it is asked');
  // landed, asked to look up at the sub from underneath
  const low = orbitElevation(-1.2, -898.65, -900, 9);
  assert.ok(low < 0 && low > -0.2 && camY(low, -898.65, 9) >= -900 + 0.6 - 1e-9, `it stops ${(camY(low, -898.65, 9) + 900).toFixed(2)} m over the mud`);
  assert.equal(orbitElevation(0.5, -898.65, -900, 9), 0.5);
  // pulled right back, the limits close in with the distance
  assert.ok(orbitElevation(1.3, -1.4, -900, 30) < orbitElevation(1.3, -1.4, -900, 9));
});

test('wear on the hull is laid out in the boat\'s own frame, so it stays put wherever the boat goes', () => {
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} against ${b}`);
  const root = new THREE.Group();
  root.position.set(100, -400, 50); root.rotation.set(0.1, 1.1, -0.05);      // the boat is somewhere, heading somewhere, heeled a little
  const worn = new THREE.MeshBasicMaterial(); worn.userData.worn = true;
  const pattern = new THREE.BoxGeometry(0.8, 2.9, 0.8);
  // two pods cut from one pattern, laid on their sides either side of the boat, one of them inside a holder
  const stbd = new THREE.Mesh(pattern, worn); stbd.position.set(1.38, -0.5, 0.35); stbd.rotation.x = Math.PI / 2;
  const port = new THREE.Mesh(pattern, worn); port.rotation.x = Math.PI / 2;
  const holder = new THREE.Group(); holder.position.set(-1.38, -0.5, 0.35); holder.add(port);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  root.add(stbd, holder, frame);
  assert.equal(bakeWear(root), 2, 'both pods are given their place');
  assert.ok(!frame.geometry.getAttribute('wearP'), 'a part that does not wear is left alone');
  assert.notEqual(stbd.geometry, port.geometry, 'two parts cut from one pattern each carry their own place');
  for (const [mesh, x] of [[stbd, 1.38], [port, -1.38]]) {
    const P = mesh.geometry.getAttribute('position'), N = mesh.geometry.getAttribute('normal');
    const at = mesh.geometry.getAttribute('wearP'), up = mesh.geometry.getAttribute('wearN');
    assert.equal(at.count, P.count);
    for (let i = 0; i < P.count; i++) {      // laid over on its side: what was up the pattern now runs aft
      near(at.getX(i), x + P.getX(i), 'x'); near(at.getY(i), -0.5 - P.getZ(i), 'y'); near(at.getZ(i), 0.35 + P.getY(i), 'z');
      near(up.getX(i), N.getX(i), 'nx'); near(up.getY(i), -N.getZ(i), 'ny'); near(up.getZ(i), N.getY(i), 'nz');
    }
  }
  // move the boat and bake again: nothing changes, because none of it was ever in the world's frame
  const before = Array.from(stbd.geometry.getAttribute('wearP').array);
  root.position.set(-30, -900, 7); root.rotation.set(0, -2, 0);
  bakeWear(root);
  Array.from(stbd.geometry.getAttribute('wearP').array).forEach((v, i) => near(v, before[i], 'after moving'));
});

test('the comb jelly is a solid body of dyed jelly, and the jelly shader has a way to draw one', () => {
  const kinds = new Map(), marks = combJelly().getAttribute('aAnim');
  for (let i = 0; i < marks.count; i++) { const k = Math.round(marks.getZ(i) * 10) / 10; kinds.set(k, (kinds.get(k) || 0) + 1); }
  assert.deepEqual([...kinds.keys()].sort((a, b) => a - b), [1, 3, 5, 5.4], 'combs, stomach, the lining of the lobes, and the body');
  assert.ok(kinds.get(5.4) > kinds.get(5) && kinds.get(5.4) > kinds.get(1), 'the body is the most of it');
  // the body's mark means nothing unless the shader gives it its own shading: without that it falls
  // back to a thick bell, which is the red capsule this replaced
  const shader = readFileSync(path.join(DATA, '..', 'src', 'life.js'), 'utf8');
  assert.match(shader, /if \(vKind > 5\.3 && vKind < 5\.5\)/);
});

test('in daylight the flash fires without the lamps, behind a quick shutter; and a picture through a tall window keeps its subject', () => {
  const loss = 0.1;
  // when it fires: by the lamps at any depth, in daylight without them, and never in the dark with the lamps out
  assert.equal(flashFires(1, 400), true); assert.equal(flashFires(1, 5), true);
  assert.equal(flashFires(0, 12), true, 'a jellyfish near the surface is photographed by flash');
  assert.equal(flashFires(0, FLASH.daylight - 1), true); assert.equal(flashFires(0, FLASH.daylight + 1), false);
  assert.equal(flashFires(0.1, 400), false, 'lamps that are only just dying down do not count');
  assert.equal(flashFires(0, 400), false, 'the dark is left dark for an animal that makes its own light');
  assert.equal(inDaylight(15), true); assert.equal(inDaylight(89), true); assert.equal(inDaylight(90), false); assert.equal(inDaylight(123), false);

  // what reaches the picture from the flash, and from the daylight, for a subject three metres off
  const far = 3, back = 3;
  const parts = (eye, day) => {
    const { expose, power } = flashFor(eye, far, back, loss, day);
    return { expose, flash: (power / (far * far)) * Math.exp(-loss * (far + back)) * expose, sun: day * expose };
  };
  // with no daylight it is the camera it always was: wide open at 3, the flash at a third of its rated light
  for (const dark of [flashFor(5, far, back, loss, 0), flashFor(5, far, back, loss)]) {
    near(dark.expose, 3, 1e-12, 'no shutter in the dark:'); near(dark.power, 0.8 * 9 * Math.exp(0.6), 1e-9, 'and the flash as it was:');
  }
  // twenty metres down the eye is stopped well down and the daylight outweighs the flash: the shutter goes to its quickest
  const eye = 0.66, open = eye * FLASH.stop, most = FLASH.light * FLASH.boost;
  const slow = parts(eye, 0), quick = parts(eye, most * 3);
  near(quick.expose, open * FLASH.sync, 1e-12, 'stopped down by the shutter:');
  near(quick.flash, slow.flash, 1e-9, 'which costs the flash nothing:');
  assert.ok(quick.flash > quick.sun * 0.5, 'so the flash is a real share of what the subject is seen by: it stands out of the water');
  assert.ok(quick.expose >= 0.15 * eye, 'and near the surface the sea behind it is still a sea: a sixth of what the eye has, or more');
  // further down the eye has opened far past what the camera can: there the sea behind goes dark, as in the deep
  assert.ok(flashFor(15.8, far, back, loss, 0.5).expose <= FLASH.expose * FLASH.open);
  // less daylight, less shutter, in proportion
  near(parts(eye, most / 2).expose, open * (1 - (1 - FLASH.sync) / 2), 1e-12, 'half the flash, half the way:');
  // deep in the twilight the camera is wide open, the flash is firing soft, and what daylight there is hardly counts
  const dusk = flashFor(14, far, back, loss, 0.02);
  assert.ok(dusk.expose > 0.97 * flashFor(14, far, back, loss).expose);
  // never quicker than its quickest, however bright the day
  near(flashFor(0.03, far, back, loss, 1e6).expose, 0.03 * FLASH.stop * FLASH.sync, 1e-12);

  // which camera: in daylight the outside one looks ahead and down, not up
  assert.equal(stillSees(1, 0), true, 'dead ahead');
  assert.equal(stillSees(0.55, 0.2), true, 'a little above, off to one side');
  // (the sea nettles the outside camera could otherwise take sit from 0.65 up, by 200,000 placements of the meeting)
  assert.equal(stillSees(0.51, 0.653), false, 'the lowest sea nettle of them: from underneath, through its own arms');
  assert.equal(stillSees(0.6, 0.86), false, 'and the highest');
  assert.ok(STILL_UP <= 0.55, 'with room to spare under the lowest of them');
  // in the dark it is the camera it always was, however high the animal has drifted while its visitor watched
  assert.equal(stillSees(0.51, 0.653, true), true);
  assert.equal(stillSees(0.75, 0.59, true), true, 'a giant larvacean as the sub arrives');
  assert.equal(stillSees(0.70, 0.656, true), true, 'and the same one half a minute later');
  assert.equal(stillSees(0.6, 0.74, true), true, 'a helmet jelly a little over the eye line, at 300 m');
  assert.equal(stillSees(0.45, 0, true), false); assert.equal(stillSees(0.1, -0.9, true), false);
  assert.equal(stillSees(0.45, 0), false, 'too far round');
  assert.equal(stillSees(0.3, -0.7), true, 'steeply down it sees further round');
  assert.equal(stillSees(0.1, -0.9), false);
  assert.equal(stillSees(0.6, STILL_UP + 0.01), false, 'well above it in daylight: that one is the pilot\'s, through the window');
  assert.equal(stillSees(0.47, 0.83), false, 'too far round, in daylight or the dark'); assert.equal(stillSees(0.47, 0.83, true), false);

  // where the frame goes in the window. A phone held upright: the window 1055 tall, the frame 721 of it, and
  // the picture the middle 26% of the frame
  const full = 1055, crop = 721, share = 274.5 / 1055;
  const middle = (at, sh = share) => frameStart(at, full, crop, sh) + crop / 2;
  near(middle(527), 527, 1e-9, 'a subject in the middle of the window is in the middle of the picture:');
  near(middle(216), 216, 1e-9, 'and so is one in the top third (it was left above the picture\'s top edge):');
  near(middle(840), 840, 1e-9, 'or the bottom third:');
  // right at the window's edge the picture stops at the edge: it does not show what the window does not
  const top = frameStart(10, full, crop, share) + (crop * (1 - share)) / 2;
  near(top, 0, 1e-9, 'the picture\'s own top edge is the window\'s:');
  near(frameStart(1050, full, crop, share) + (crop * (1 + share)) / 2, full, 1e-9, 'and its bottom edge the window\'s:');
  // a window as wide as the picture keeps the whole frame, as it always did
  assert.equal(frameStart(100, 1280, 640, 1), 0); assert.equal(frameStart(1200, 1280, 640, 1), 640); assert.equal(frameStart(640, 1280, 640, 1), 320);
  // and a frame that takes in more than the window is not slid at all
  assert.equal(frameStart(100, 1055, 2000, share), -900);

  // main.js does as these say (the pictures themselves are looked at in a browser)
  const main = readFileSync(path.join(DATA, '..', 'src', 'main.js'), 'utf8');
  assert.match(main, /flashFor\(renderer\.exposure \* bias, [^;]+, day \? W\.uAmbE\.value\.y \* 0\.3 : 0\);/, 'the camera is told how much daylight there is, and in the dark that there is none');
  assert.match(main, /const day = inDaylight\(-camera\.position\.y\), fall = !!\(G\.quick && G\.quick\.fright\), fire = fall \|\| flashFires\(G\.model\._level, -camera\.position\.y\), night = fall && \(G\.quick\.night \|\| G\.quick\.stalked\) && !hit\.own;/);
  assert.match(main, /if \(small && d > 0\.4 && stillSees\(ahead, up, !day\)\) \{/);
  assert.match(main, /const exposed = fire \? flashOn\(tx, ty, tz, t, d, bias, day, night\) : 0;/);
  assert.match(main, /const cy = !small && G\.quick && G\.view === 'pilot' \? frameClear\(oy \+ vh \/ 2, half, gearTop\(w, h, cx - wide2, cx \+ wide2\) - h \* 0\.02\) : oy \+ vh \/ 2;\s+camera\.setViewOffset\(w, h, frameStart\(cx, w, vw, small \? pw \/ w : 1\), frameStart\(cy, h, vh, small \? ph \/ h : 1\), vw, vh\)/, 'a small thing may be anywhere in a tall window; a large thing is framed as it always was');
  assert.match(main, /const lit = \(small \|\| \(night && fall\)\) && \(day \|\| fall\) && !hit\.own, streak = /, 'through the window: the flash in daylight and in a fall, and at a giant when the lamps are out; the lamps in the dark');
  assert.match(main, /const exposed = lit \? flashOn\([^;]+, hit\.d, bias, day, night\) : 0;/);
  const [, lift, size] = main.match(/nettle: \[(-?[\d.]+), ([\d.]+)\]/).map(Number);
  assert.ok(lift > -0.5 && size < 0.7, 'a sea nettle is framed on its bell, not on two metres of tentacles');
  // and the long dive's camera goes by the same rule as the quick one's
  const mission = readFileSync(path.join(DATA, '..', 'src', 'mission.js'), 'utf8');
  assert.equal(mission.match(/const lit = flashFires\(ctx\.lampLevel, d\);/g).length, 2);
  assert.match(mission, /^import \{ FLASH, flashFires \} from '\.\/camera\.js';$/m);
  assert.equal(mission.match(/flashFires/g).length, 3, 'and has no rule of its own by that name');
});

test('the flash puts the same light on a crab at one metre and a fish at five, and does not burn out a picture in daylight', () => {
  const loss = 0.1;
  // what comes back to the lens from the flash: out through the water, off the subject, back, and through the exposure
  const seen = (eye, far, back) => {
    const { expose, power } = flashFor(eye, far, back, loss);
    return (power / (far * far)) * Math.exp(-loss * (far + back)) * expose;
  };
  // in the dark, with the eye wide open: the same at any distance within reach, and whatever the eye had settled on
  for (const eye of [2, 5, 14]) for (const d of [0.6, 1, 3, 5, FLASH.reach]) near(seen(eye, d, d), FLASH.light * FLASH.expose, 1e-9, `eye ${eye} at ${d} m:`);
  assert.ok(seen(14, 12, 12) < 0.25 * seen(14, 5, 5), 'past its reach the subject falls away into the dark');
  // the picture is exposed as it would have been without a flash, so what the flash misses is no darker than it was
  assert.equal(flashFor(2, 3, 3, loss).expose, 2 * FLASH.stop);
  assert.equal(flashFor(100, 3, 3, loss).expose, FLASH.expose * FLASH.open, 'but it only opens up so far');
  // the wider the exposure, the weaker it fires
  assert.ok(flashFor(5, 3, 3, loss).power < flashFor(2, 3, 3, loss).power);
  // in daylight near the surface the eye is stopped right down, and the picture stays exposed for the daylight:
  // the flash cannot make that up (it has a top power), so it is a touch of fill and nothing more
  const day = flashFor(0.03, 3, 3, loss);
  assert.equal(day.expose, 0.03 * FLASH.stop);
  near(day.power, FLASH.boost * flashFor(1 / FLASH.stop, 3, 3, loss).power, 1e-9, 'top power:');
  assert.ok(seen(0.03, 3, 3) < 0.05 * FLASH.light, 'fill, not a second sun');

  // after the flash it meters the subject and stops down for what came out too bright, by a stop at most
  assert.equal(flashStop(FLASH.hot * 0.5, 1), 1, 'a dim reading is left alone: it never opens up on one');
  assert.equal(flashStop(0, 3), 1, 'black water with a jelly in it reads as nothing, and is left alone');
  assert.equal(flashStop(FLASH.hot, 1), 1, 'on the mark');
  near(flashStop(FLASH.hot * 1.5, 1), 1.5, 1e-9);
  near(flashStop(FLASH.hot * 0.5, 3), 1.5, 1e-9, 'the reading counts through the exposure:');
  assert.equal(flashStop(FLASH.hot * 9, 1), 2, 'no more than a stop');
});

test('the flash borrows the spot lamp for one picture and hands it back exactly as it was', () => {
  // the sub's decals are drawn on a canvas: out of a browser, a canvas that draws nothing will do
  const ctx = new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : k === 'measureText' ? () => ({ width: 10 })
      : k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) })
        : /Gradient$/.test(String(k)) ? () => ({ addColorStop() {} }) : () => {}),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  const had = globalThis.document;
  globalThis.document = { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx }) };
  let sub;
  try { sub = buildSub(); } finally { if (had === undefined) delete globalThis.document; else globalThis.document = had; }

  // it sits on the camera's own side of the sub, up by the flood and well away from the lens
  assert.deepEqual(sub.flash.toArray(), FLASH_POS);
  assert.ok(sub.flash.x > 0 && sub.still.x > 0, 'starboard, like the camera: the arm is folded to port');
  assert.ok(sub.flash.distanceTo(sub.still) > 1.2, 'a flash beside the lens lights the snow and flattens the subject');
  assert.ok(sub.flash.y > sub.still.y + 1 && sub.flash.y < LAMPS[1].pos[1], 'above the lens, under the flood');

  sub.root.position.set(40, -880, -12); sub.root.rotation.set(0.05, 2.2, -0.03);
  for (let i = 0; i < 30; i++) sub.updateLamps(2, 0.1);
  const lights = []; sub.root.traverse((o) => { if (o.isSpotLight) lights.push(o); });
  assert.equal(lights.length, LAMPS.length, 'the flash is not a fourth light: the shaders are built for three');
  const spot = lights[2];
  const state = () => JSON.stringify([
    lights.map((L) => [L.position.toArray(), L.target.position.toArray(), L.intensity, L.angle, L.penumbra, L.color.toArray(), L.visible]),
    W.uLampPos.value.map((v) => v.toArray()), W.uLampDir.value.map((v) => v.toArray()), W.uLampCol.value.map((v) => v.toArray()),
    W.uLampCone.value.map((v) => v.toArray()), [...W.uLampBack.value],
  ]);
  const before = state(), others = () => JSON.stringify([0, 1].map((i) => [W.uLampPos.value[i].toArray(), W.uLampCol.value[i].toArray(), lights[i].intensity]));
  const floods = others();
  assert.ok(spot.intensity > 30, 'the spot is lit to begin with');

  const target = new THREE.Vector3(43, -882.5, -15), at = sub.flash.clone().applyMatrix4(sub.root.matrixWorld);
  sub.flashOn(target, 0.3, 55);
  assert.notEqual(state(), before);
  assert.equal(others(), floods, 'the floods burn on through the picture');
  near(W.uLampPos.value[2].distanceTo(at), 0, 1e-9, 'the water is lit from where the flash is:');
  near(W.uLampDir.value[2].angleTo(target.clone().sub(at)), 0, 1e-6, 'toward the subject:');
  assert.equal(spot.intensity, 55);
  near(W.uLampCol.value[2].y, 55 * 0.985, 1e-9, 'at its power:');
  near(spot.angle, 0.3, 1e-12);
  near(W.uLampCone.value[2].x, Math.cos(0.3), 1e-12, 'and no wider than it is opened:');
  near(spot.getWorldPosition(new THREE.Vector3()).distanceTo(at), 0, 1e-9, 'the light itself is there too:');
  near(spot.target.getWorldPosition(new THREE.Vector3()).distanceTo(target), 0, 1e-6, 'aimed at the subject:');

  // a second picture before the first is cleared away must not lose the lamp for good
  sub.flashOn(new THREE.Vector3(38, -883, -9), 0.6, 9);
  sub.flashOff();
  assert.equal(state(), before, 'every setting of the lamp and of the water it lights is back');
  sub.flashOff();
  assert.equal(state(), before, 'and clearing away twice does no harm');
  // the lamps carry on as before
  sub.updateLamps(2, 0.1);
  assert.equal(state(), before);
});

test('a whale flipper is an arm of bones lying on the mud: blade, upper arm, forearm, wrist and four fingers', () => {
  const mud = 0.045;
  for (const side of [1, -1]) {
    const at = new THREE.Vector3(-0.4, mud, side * 1.4), swing = side > 0 ? 0.68 : 1.02;
    const { bones, spots } = flipper(at, swing, side, rng(side > 0 ? 193 : 211));
    // in order: shoulder blade and the tongue on its neck, upper arm, two forearm bones, six wrist bones, fingers of 3, 5, 5 and 3
    assert.equal(bones.length, 2 + 1 + 2 + 6 + 16);
    const along = new THREE.Vector3(Math.sin(swing), 0, side * Math.cos(swing));
    const info = bones.map(([g]) => {
      const p = g.getAttribute('position'), c = new THREE.Vector3(), v = new THREE.Vector3();
      let lo = Infinity, hi = -Infinity, reach = 0;
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); assert.ok(Number.isFinite(v.x + v.y + v.z)); c.add(v); lo = Math.min(lo, v.y); hi = Math.max(hi, v.y); }
      c.divideScalar(p.count);
      for (let i = 0; i < p.count; i++) reach = Math.max(reach, v.fromBufferAttribute(p, i).distanceTo(c));
      return { lo, hi, size: reach * 2, out: c.clone().sub(at).dot(along) };
    });
    // every one of them shows above the mud and rests on it or in it: none buried, none hanging in the water
    info.forEach((b, i) => { assert.ok(b.hi > mud + 0.012, `bone ${i} is under the mud (top at ${b.hi})`); assert.ok(b.lo < mud + 0.03, `bone ${i} floats (bottom at ${b.lo})`); });
    const [blade, , upper, fore1, fore2] = info, wrist = info.slice(5, 11), fingers = [info.slice(11, 14), info.slice(14, 19), info.slice(19, 24), info.slice(24, 27)];
    // the blade lies back from the joint toward the body; everything else runs out from it in order
    assert.ok(blade.out < -0.15 && upper.out > 0.1, 'the joint is between the blade and the upper arm');
    assert.ok(upper.out < fore1.out && upper.out < fore2.out);
    for (const w of wrist) assert.ok(w.out > Math.max(fore1.out, fore2.out) && w.size < 0.09, 'the wrist bones are pebbles past the forearm');
    assert.ok(blade.size > 0.5 && blade.size > 1.5 * upper.size, 'the blade is the big one');
    assert.ok(fore1.size > upper.size * 0.9, 'the forearm is as long as the upper arm or longer');
    for (const f of fingers) {
      for (let k = 1; k < f.length; k++) assert.ok(f[k].size < f[k - 1].size, 'each finger bone is smaller than the one before it');
      assert.ok(f[0].size < 0.16 && f[0].out > Math.min(...wrist.map((w) => w.out)), 'fingers are short bones past the wrist');
    }
    const tip = Math.max(...info.map((b) => b.out));
    assert.ok(tip > 1.2 && tip < 1.6, `a flipper about a metre and a half from shoulder to fingertip, got ${tip}`);
    assert.ok(spots.length >= 2 && spots.every((q) => q[1] > mud), 'worms have somewhere on it to grow, above the mud');
  }
  // the two flippers are not mirror images of each other
  const size = (side, swing, seed) => flipper(new THREE.Vector3(0, mud, 0), swing, side, rng(seed)).bones.map(([g]) => { g.computeBoundingBox(); return g.boundingBox.max.x - g.boundingBox.min.x; });
  assert.notDeepEqual(size(1, 0.68, 193), size(-1, 1.02, 211));
});

test('the outside camera opens up in open water, and is held to the seat\'s limit over ground the lamps light', () => {
  // the seat: as it was, whatever is near
  for (const level of [0.3, 1]) for (const reach of [0, 5, 50, undefined]) {
    assert.ok(Math.abs(eyeLimit('pilot', level, reach) - EYE.seat / level) < 1e-9, `the seat at ${level} lamps, ground ${reach} m off`);
  }
  // lamps off: no limit to speak of, from either place
  for (const view of ['pilot', 'chase']) for (const level of [0, 0.01, NaN]) assert.equal(eyeLimit(view, level, 3), 9000);
  // open water: the outside camera opens several times further than the seat, and not without end
  for (const level of [0.3, 1]) {
    const open = eyeLimit('chase', level);
    assert.ok(Math.abs(open - EYE.outside / level) < 1e-9, 'with no ground given, it is open water');
    assert.ok(open > 4 * eyeLimit('pilot', level), 'held to the seat\'s limit the picture from astern was black');
    assert.ok(open < 20 * eyeLimit('pilot', level), 'opened much further the sub looks floodlit');
    assert.equal(eyeLimit('chase', level, EYE.pool), open);
    assert.equal(eyeLimit('chase', level, 500), open);
  }
  // on the ground: the seat's limit again, and in between it never falls as the ground drops away
  assert.ok(Math.abs(eyeLimit('chase', 1, 0) - EYE.seat) < 1e-9);
  assert.ok(Math.abs(eyeLimit('chase', 1, -2) - EYE.seat) < 1e-9, 'a sub pressed into the mud is on the ground');
  let last = 0;
  for (let reach = 0; reach <= 20; reach += 0.25) {
    const lim = eyeLimit('chase', 1, reach);
    assert.ok(lim >= last - 1e-9 && lim >= EYE.seat - 1e-9 && lim <= EYE.outside + 1e-9, `limit ${lim} with ground ${reach} m off`);
    last = lim;
  }
  // a sub working at a site sits a few metres off the mud: there the outside camera is still close to the seat's
  assert.ok(eyeLimit('chase', 1, 3.5) < 1.4 * EYE.seat, 'over a lit seabed the pool and the hull burned out to white');
  assert.ok(eyeLimit('chase', 1, 10) < 0.5 * EYE.outside);
  // half the lamps, twice the opening: the picture comes out the same
  assert.ok(Math.abs(eyeLimit('chase', 0.5, 6) - 2 * eyeLimit('chase', 1, 6)) < 1e-9);
});

test('the ground the lamps can light: straight below, and ahead and abeam of the bow, not astern', () => {
  const flat = () => -100;
  assert.ok(Math.abs(litReach(flat, 0, -97, 0, 0) - 3) < 1e-9, 'three metres over flat mud');
  assert.ok(Math.abs(litReach(flat, 40, -70, -12, 2.2) - 30) < 1e-9, 'thirty metres up: nothing nearer than the mud below');
  assert.equal(litReach(flat, 0, -103, 0, 0), 0, 'under the mud counts as on it');
  // a cliff to the north, rising far above the sub, with the mud thirty metres below
  const cliff = (x, z) => (z < -5 ? -20 : -100);
  const north = litReach(cliff, 0, -70, 0, 0), south = litReach(cliff, 0, -70, 0, Math.PI);
  assert.ok(north > 5 - 1e-9 && north <= 7 + 1e-9, `bow to the cliff five metres off: ${north}`);
  assert.ok(Math.abs(south - 30) < 1e-9, `stern to the cliff, no lamp points at it: ${south}`);
  for (const yaw of [Math.PI / 2, -Math.PI / 2]) {
    const abeam = litReach(cliff, 0, -70, 0, yaw);
    assert.ok(abeam < 12, `the floods spread wide enough to light a cliff abeam: ${abeam}`);
  }
  // the bow points along (sin yaw, -cos yaw): a cliff to the east is ahead of a sub heading east
  const east = (x) => (x > 6 ? -20 : -100);
  assert.ok(litReach(east, 0, -70, 0, Math.PI / 2) <= 7 + 1e-9);
  assert.ok(Math.abs(litReach(east, 0, -70, 0, -Math.PI / 2) - 30) < 1e-9);
  // a cliff out of the lamps' reach is not looked for
  const far = (x, z) => (z < -40 ? -20 : -100);
  assert.ok(Math.abs(litReach(far, 0, -70, 0, 0) - 30) < 1e-9);
  // nearer ground never reads as further: coming down on flat mud, the answer falls with the height
  let was = Infinity;
  for (let y = -60; y >= -100; y -= 2) { const r = litReach(flat, 0, y, 0, 0.7); assert.ok(r <= was + 1e-9 && r >= 0); was = r; }
});

test('the lit water lights the bow, a third as much the flanks, and all but nothing the stern', () => {
  const bow = hazeShare(0, 0, -1), stern = hazeShare(0, 0, 1), port = hazeShare(-1, 0, 0), stbd = hazeShare(1, 0, 0);
  const top = hazeShare(0, 1, 0), under = hazeShare(0, -1, 0);
  assert.ok(bow > 1 && bow < 2, `the bow looks into the lit water: ${bow}`);
  assert.ok(stern < 0.1 && stern > 0, `the stern looks away from it: ${stern}`);
  assert.ok(Math.abs(port - stbd) < 1e-12 && port > 0.2 && port < 0.45, `a flank sees the edge of the beams: ${port}`);
  assert.ok(under > top && top > stern && top < port, `the lit water lies below level, so the belly sees more of it than the top: ${under}, ${top}`);
  assert.ok(bow > 20 * stern, 'from astern the sub is a dark shape against the glow');
  // every face gets something and none more than the bow; turning a face toward the lit water never dims it
  const len = Math.hypot(1, HAZE.dip), tx = 0, ty = -HAZE.dip / len, tz = -1 / len;      // the way to the lit water
  assert.ok(hazeShare(tx, ty, tz) >= bow, 'the face that looks straight at the lit water gets the most');
  let last = -1;
  for (let a = 180; a >= 0; a -= 5) {
    const r = a * Math.PI / 180, share = hazeShare(Math.sin(r), ty * Math.cos(r), tz * Math.cos(r));
    assert.ok(share > 0 && share >= last - 1e-12, `a face ${a} degrees off the lit water gets ${share}`);
    last = share;
  }
  assert.ok(HAZE.glow > 0 && HAZE.glow < 0.02, 'it is a little light: a hundredth of what the lamps give');
});

test('the vampire squid: ear fins that beat and nothing else does, no neck, arm tips clear of the web, and a feeler longer than the rest of it', () => {
  const g = vampireSquid(), p = g.getAttribute('position'), mark = g.getAttribute('aAnim'), flap = g.getAttribute('aFlap'), thread = g.getAttribute('aThread');
  assert.ok(flap && thread, 'every part carries the fin and thread marks, or merging the parts drops them');
  const V = VAMPIRE, SKIN = 6;
  let finReach = 0, sides = new Set(), feelerEnd = 0, hem = 0;
  const widthAt = new Map(), lowest = { arm: 0, web: 0 };
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f = flap.getX(i), r = thread.getW(i), kind = mark.getZ(i);
    assert.ok(Number.isFinite(x + y + z), 'no point of it is nowhere');
    if (f !== 0) {
      assert.ok(Math.abs(x) > 0.04 && y > 0.07, `only the fins beat, and they are up near the tip of the mantle: ${x}, ${y}`);
      assert.equal(Math.sign(f), Math.sign(x), 'each fin swings about its own side');
      finReach = Math.max(finReach, Math.abs(f)); sides.add(Math.sign(x));
    }
    if (r > 0) {
      near(Math.hypot(thread.getX(i), thread.getY(i), thread.getZ(i)), 1, 1e-3, 'the way out from the thread is a direction');
      assert.ok(r < 0.002, 'the feeler is a thread, not a rope');
      feelerEnd = Math.min(feelerEnd, y);
      continue;
    }
    if (kind !== SKIN || f !== 0) continue;
    // the outline of the body, read fore and aft, where there is no eye, fin or feeler on it
    if (Math.abs(x) < 0.008 && y > 0.002 && y < 0.08) { const k = Math.round(y * 250); widthAt.set(k, Math.max(widthAt.get(k) || 0, Math.abs(z))); }
    // the hem of the cloak: down an arm, and half way between two arms
    const th = Math.atan2(z, x), R = Math.hypot(x, z);
    if (R > 0.06 && Math.abs(th) < 0.04) { lowest.arm = Math.min(lowest.arm, y); if (y < V.armY + 0.0005) hem = Math.max(hem, R); }
    if (R > 0.06 && Math.abs(th - Math.PI / 8) < 0.04) lowest.web = Math.min(lowest.web, y);
  }
  assert.deepEqual([...sides].sort(), [-1, 1], 'a fin on each side');
  assert.ok(finReach > 0.04 && V.fin.long > V.mantleR, `the fins are paddles longer than the mantle is wide in the half: ${finReach}`);
  const widths = [...widthAt.entries()].sort((a, b) => a[0] - b[0]).map(([, w]) => w);
  assert.ok(widths.length > 10);
  for (let i = 1; i < widths.length; i++) assert.ok(widths[i] >= widths[i - 1] - 2e-4, `no neck: the head runs into the mantle without drawing in (${widths[i - 1]} then ${widths[i]})`);
  near(lowest.arm, V.armY, 1e-3, 'an arm reaches the hem;');
  assert.ok(lowest.web > V.armY + 0.03, `the web stops well short of the arm tips: ${lowest.web}`);
  near(hem, V.armR, 5e-4, 'the hem is where the shader is told it is;');
  assert.ok(V.eye * 2 > 0.28 * V.mantleR * 2 && V.eye * 2 < 0.42 * V.mantleR * 2, 'eyes about a third as wide as the head');
  near(-feelerEnd, V.feeler, 2e-3, 'the feeler ends where it is said to;');
  assert.ok(-feelerEnd > V.mantleTop - V.armY, `and trails further than the animal is long: ${-feelerEnd}`);
  // none of this moves or stays whole unless the shader acts on the marks
  const shader = readFileSync(path.join(DATA, '..', 'src', 'life.js'), 'utf8');
  assert.match(shader, /p\.z \+= abs\(aFlap\) \* sin\(fa\)/);
  assert.match(shader, /float r = max\(aThread\.w \* size, 0\.8 \* px\)/);
  assert.match(shader, /hollow: \[C\.VAMPIRE\.armY, C\.VAMPIRE\.armR/);
});

test('the worms on the container: eight clusters from one worm to a tangle, no two alike, each set down by its middle and lying on the steel', () => {
  const shapes = new Set();
  let clusters = 0, worms = 0;
  for (const [count, seed, n] of WORM_CLUSTERS) {
    const g = tubeWorm(seed, count), p = g.getAttribute('position'), hug = g.getAttribute('aHug');
    assert.ok(hug, 'every point knows where on the wall it is stuck');
    // a worm's crown and the lip of its tube all ride on one spot, its mouth: more points share it than share any ring of a tube
    const riders = new Map();
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, reach = 0, low = Infinity;
    for (let i = 0; i < p.count; i++) {
      assert.ok(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i)));
      const k = hug.getX(i).toFixed(6) + ',' + hug.getY(i).toFixed(6);
      riders.set(k, (riders.get(k) || 0) + 1);
      x0 = Math.min(x0, hug.getX(i)); x1 = Math.max(x1, hug.getX(i)); z0 = Math.min(z0, hug.getY(i)); z1 = Math.max(z1, hug.getY(i));
      reach = Math.max(reach, Math.hypot(p.getX(i), p.getZ(i))); low = Math.min(low, p.getY(i));
    }
    assert.equal([...riders.values()].filter((v) => v >= 45).length, count, `a cluster of ${count} has ${count} mouths`);
    assert.ok(Math.abs(x0 + x1) < 0.012 && Math.abs(z0 + z1) < 0.012, `cluster ${count}/${seed} is set down by its middle: ${x0 + x1}, ${z0 + z1}`);
    assert.ok(low > -0.0015, `it lies on the steel, not in it: ${low}`);
    assert.ok(reach > 0.02 && reach < 0.13, `a cluster is a hand's width at most: ${reach}`);
    shapes.add(p.count + ':' + reach.toFixed(4));
    clusters += n; worms += n * count;
  }
  assert.equal(shapes.size, WORM_CLUSTERS.length, 'no two clusters are the same shape');
  assert.ok(WORM_CLUSTERS.length >= 6, 'enough shapes that a wall of them is not a pattern');
  const sizes = WORM_CLUSTERS.map((c) => c[0]);
  assert.ok(Math.min(...sizes) === 1 && Math.max(...sizes) >= 10, 'from one worm alone to a tangle');
  assert.deepEqual(sizes, [...sizes].sort((a, b) => b - a), 'the tangles go down first, for the rest to settle beside');
  assert.ok(clusters > 400 && clusters < 650 && worms > 1000 && worms < 1700, `${clusters} clusters, ${worms} worms`);
  // the same seed grows the same cluster, or the wall would be different on every dive
  assert.deepEqual(Array.from(tubeWorm(7, 13).getAttribute('position').array.slice(0, 60)), Array.from(tubeWorm(7, 13).getAttribute('position').array.slice(0, 60)));
  // and they are put on the box in patches, each kind beside what has already settled
  const src = readFileSync(path.join(DATA, '..', 'src', 'targets.js'), 'utf8');
  assert.match(src, /onBox\(list, n, 0\.62, reach, true, 0\.62, settled\)/);
  assert.match(src, /for \(const \[count, seed, n\] of WORM_CLUSTERS\)/);
});

test('the crew: a trunk in one smooth skin, and heads that look from one thing to the next, each in its own time', () => {
  // the trunk: every face looks outward, it widens to the shoulders and closes in to the collar with no rim or step, and it is closed on top
  const lean = (y) => -0.1 * Math.min(1, y / 0.42);
  const g = skinOver([[0, 0.136, 0.086], [0.1, 0.139, 0.089], [0.22, 0.156, 0.098], [0.34, 0.177, 0.104], [0.395, 0.19, 0.1], [0.428, 0.166, 0.088], [0.452, 0.106, 0.07], [0.466, 0.06, 0.056]], lean);
  const p = g.getAttribute('position'), nr = g.getAttribute('normal'), wide = new Map();
  let top = -Infinity, capped = false;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i) - lean(y);
    assert.ok(Number.isFinite(x + y + z));
    if (Math.hypot(x, z) > 0.03 && y < 0.44) assert.ok(nr.getX(i) * x + nr.getZ(i) * z > 0, `the skin faces outward at ${x}, ${y}, ${z}`);
    const k = Math.round(y * 200); wide.set(k, Math.max(wide.get(k) || 0, Math.abs(x)));
    top = Math.max(top, y); if (Math.hypot(x, z) < 1e-6) capped = true;
  }
  assert.ok(capped, 'closed on top');
  const levels = [...wide.entries()].sort((a, b) => a[0] - b[0]), widths = levels.map(([, w]) => w), peak = widths.indexOf(Math.max(...widths));
  assert.ok(levels[peak][0] / 200 > 0.75 * top && peak < widths.length - 3, `widest at the shoulders, near the top: ${levels[peak][0] / 200} of ${top}`);
  for (let i = 1; i <= peak; i++) assert.ok(widths[i] >= widths[i - 1] - 0.0015, `no rim on the way up to the shoulders: ${widths[i - 1]} then ${widths[i]}`);
  for (let i = peak + 1; i < widths.length; i++) assert.ok(widths[i] <= widths[i - 1] + 0.0015, 'and it only narrows from there to the collar');

  // a head: goes to each thing it looks at and holds there, never snaps, never stops dead, and rests most on the first
  const gaze = [[0, -0.1], [0, -0.4], [0.5, -0.16], [-0.5, -0.14], [0.14, 0.1], [-0.2, -0.3]], dt = 0.05;
  const held = new Array(gaze.length).fill(0);
  let still = 0, n = 0, last = gazeAt(gaze, 5.3, 0, 0);
  for (let t = dt; t < 900; t += dt, n++) {
    const now = gazeAt(gaze, 5.3, t, 0), step = Math.hypot(now[0] - last[0], now[1] - last[1]);
    assert.ok(step < 0.16, `no snap: ${step} radians in a twentieth of a second at ${t}`);
    assert.ok(Math.abs(now[0]) < 0.95 && now[1] > -0.6 && now[1] < 0.2, `a head turns only as far as a neck does: ${now}`);
    if (step < 0.003) { still++; const near = gaze.map((q) => Math.hypot(q[0] - now[0], q[1] - now[1])); held[near.indexOf(Math.min(...near))]++; }
    last = now;
  }
  assert.ok(still / n > 0.6 && still / n < 0.97, `it holds each look, and moves between them: still ${still / n} of the time`);
  assert.ok(held.every((h) => h > 0), `it gets round to everything on its list: ${held}`);
  assert.equal(held.indexOf(Math.max(...held)), 0, 'and rests most on the first thing');
  assert.deepEqual(gazeAt(gaze, 5.3, 123.4, 0), gazeAt(gaze, 5.3, 123.4, 0), 'the same moment, the same look');
  assert.notDeepEqual(gazeAt(gaze, 5.3, 0, 0), gazeAt(gaze, 5.3, 0, 0.5 + 0.5), 'the breath alone moves it: two people are never in step');

  // on the sub: three heads apart from the bodies, in the cabin, each turning on its own neck
  // (the sub's decals are drawn on a canvas: out of a browser, a canvas that draws nothing will do)
  const ctx = new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : k === 'measureText' ? () => ({ width: 10 })
      : k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) })
        : /Gradient$/.test(String(k)) ? () => ({ addColorStop() {} }) : () => {}),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  const had = globalThis.document;
  globalThis.document = { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx }) };
  let sub;
  try { sub = buildSub(); } finally { if (had === undefined) delete globalThis.document; else globalThis.document = had; }
  assert.equal(sub.heads.length, 3);
  for (const h of sub.heads) { assert.equal(h.mesh.parent, sub.cabin); assert.ok(h.gaze.length >= 4 && h.every > 3); }
  sub.crewLife(0);
  const before = sub.heads.map((h) => h.mesh.quaternion.clone());
  let moved = 0, together = 0;
  for (let t = 0.25; t < 240; t += 0.25) {
    const prev = sub.heads.map((h) => h.mesh.quaternion.clone());
    sub.crewLife(t);
    const turning = sub.heads.filter((h, i) => h.mesh.quaternion.angleTo(prev[i]) > 0.02).length;
    if (turning) moved++;
    if (turning === 3) together++;
  }
  assert.ok(sub.heads.every((h, i) => h.mesh.quaternion.angleTo(before[i]) >= 0), 'they are somewhere');
  assert.ok(moved > 60, `somebody looks round every few seconds: ${moved}`);
  assert.ok(together < moved * 0.1, `and they do not all turn at once: ${together} of ${moved}`);
  assert.match(readFileSync(path.join(DATA, '..', 'src', 'main.js'), 'utf8'), /G\.model\.crewLife\(W\.uTime\.value\)/);
});

test('the logbook says where to look: every hint names the dives the game really puts that animal on', async () => {
  const { SPECIES, whereToLook } = await import('../src/species.js');
  const { SITES } = await import('../src/sites.js');
  const { BENTHIC, MIDWATER, LAMPFISH_LAYER, RATTAIL } = await import('../src/life.js');
  const ids = Object.keys(SPECIES), sites = SITES.map((s) => s.id);
  assert.equal(ids.length, 48);
  assert.equal(whereToLook('sleeper'), 'in open water, surface to 2,000 m (in this game, below 800 m). It comes by as the sub leaves the seabed, on the quick dives to Clam Field and the lost container.');
  assert.ok(whereToLook('sixgill').endsWith('It comes by as the sub leaves the seabed, on the quick dive to the canyon wall.'));

  // every entry is one of three kinds: on the seabed at named sites, adrift in a band of depths, or a dive's own target
  for (const id of ids) {
    const sp = SPECIES[id], kinds = [sp.at ? 1 : 0, sp.band ? 1 : 0, sp.target ? 1 : 0].reduce((a, b) => a + b);
    assert.equal(kinds, 1, `${id} is exactly one kind of thing`);
    if (sp.at) { assert.ok(sp.on && sp.at.length >= 1 && sp.at.every((s) => sites.includes(s)) && new Set(sp.at).size === sp.at.length, `${id}: real sites, each once`); }
    if (sp.band) assert.ok(sp.home && sp.band[0] < sp.band[1], `${id}: a band and the range the sources give`);
    if (sp.target) assert.ok(sites.includes(sp.target));
  }
  assert.deepEqual(ids.filter((id) => SPECIES[id].target).map((id) => SPECIES[id].target).sort(), [...sites].sort(), 'one target to a dive');

  // the scattered animals: listed at a site exactly when the rule that scatters them puts some within reach of
  // its target. (Those that need rock too: they are scattered only on the two dives they are listed at.)
  const rules = new Map();
  for (const d of BENTHIC) { if (!SPECIES[d.id]) continue; if (!rules.has(d.id)) rules.set(d.id, []); rules.get(d.id).push(d); }      // (the list scatters stones too)
  assert.deepEqual([...rules.keys()].sort(), ['brittle', 'crab', 'featherstar', 'pompom', 'seapen', 'seapig', 'sponge', 'thorny']);
  for (const [id, defs] of rules) {
    const here = SITES.filter((s) => defs.some((d) => d.count({ site: s.id, depth: s.targetDepth, near: 30 }) > 0)).map((s) => s.id);
    assert.ok(SPECIES[id].at, `${id} is in the logbook as a seabed animal`);
    assert.deepEqual([...SPECIES[id].at].sort(), [...here].sort(), `${id}: the logbook and the scatter rule name the same dives`);
  }
  // rattails patrol the bottom of every dive deeper than their limit
  assert.deepEqual([...SPECIES.rattail.at].sort(), SITES.filter((s) => s.targetDepth > RATTAIL.deeperThan).map((s) => s.id).sort());

  // the drifters: the band in the logbook is the band the game keeps them to
  for (const [id, [lo, hi]] of Object.entries(MIDWATER)) assert.deepEqual(SPECIES[id].band, [lo, hi], `${id}'s band`);
  assert.deepEqual(SPECIES.lampfish.band, LAMPFISH_LAYER);
  assert.deepEqual(ids.filter((id) => SPECIES[id].band && !SPECIES[id].passes).sort(), [...Object.keys(MIDWATER), 'lampfish'].sort(), 'and no drifter is left out');

  // the sentences
  const names = { wall: 'the canyon wall', clamfield: 'Clam Field', container: 'the lost container', whalefall: 'the whale fall' };
  for (const id of ids) {
    const text = whereToLook(id), sp = SPECIES[id];
    assert.match(text, /^[a-z].*\.$/, `${id}: carries on from 'Look for it: ' and ends as a sentence`);
    assert.ok(!/the the|undefined|NaN|\[object/.test(text), `${id}: ${text}`);
    assert.ok(text.length < 190, `${id}: short enough for its card (${text.length})`);
    assert.ok(/every dive|any dive|any quick dive/.test(text) || Object.values(names).some((n) => text.includes(n)) || /Clam Field|lost container|whale fall|canyon wall/.test(text), `${id} names a dive: ${text}`);
    if (sp.at && sp.at.length < sites.length) for (const s of sites) assert.equal(text.includes(names[s]), sp.at.includes(s), `${id}: ${names[s]} is named only if it is there`);
    if (sp.band && !sp.passes) {      // (what goes past in the falls has its own test: rush.test.mjs)
      // a dive is named as 'near the bottom' only when its seabed lies inside the band, and the sub near that seabed would be given one
      const [lo, hi] = sp.band, near = (text.split('Near the bottom at ')[1] || '').split(', and on the way')[0];
      for (const s of SITES) {
        const inside = s.targetDepth >= lo && s.targetDepth <= hi;
        assert.equal(near.includes('every dive site') || near.includes(names[s.id]), inside, `${id}: ${names[s.id]} near the bottom? ${text}`);
      }
      assert.equal(/on the way down|On the way down/.test(text), SITES.some((s) => s.targetDepth > hi), `${id}: deeper dives pass through its band`);
    }
  }
  assert.equal(whereToLook('seapig'), 'on the mud at the lost container and the whale fall.');
  assert.equal(whereToLook('nettle'), 'in open water, near the surface. On the way down, on any dive from the surface.');
  assert.equal(whereToLook('vampire'), 'in open water, 600 to 900 m. Near the bottom at Clam Field, and on the way down to the deeper dives.');
  assert.equal(whereToLook('helmet'), 'in open water, surface to 4,000 m (in this game, below 350 m). Near the bottom at every dive site.');
  assert.equal(whereToLook('praya'), 'in open water, surface to 600 m (in this game, below 300 m). Near the bottom at the canyon wall, and on the way down to the deeper dives.');
  assert.ok(whereToLook('nanomia').startsWith('in open water, surface to 700 m. '), 'said only where the gap is a real one: this one is drawn from 30 m');
  assert.equal(whereToLook('whale'), 'the target of the whale fall dive, 2,891 m down.');
  // and the logbook prints it
  assert.match(readFileSync(path.join(DATA, '..', 'src', 'screens.js'), 'utf8'), /Look for it: \$\{whereToLook\(id\)\}/);
});

test('the logbook keeps to what its sources say: no animal is met outside the depths printed for it', async () => {
  const { SPECIES } = await import('../src/species.js');
  const { MIDWATER } = await import('../src/life.js');
  const root = path.join(DATA, '..'), read = (...p) => readFileSync(path.join(root, ...p), 'utf8');
  const readme = read('README.md'), mission = read('src', 'mission.js'), sites = read('src', 'sites.js');
  // the range the logbook prints is the one its source gives; the band the game keeps the animal to is never wider
  const printed = (home) => {
    const m = home.match(/^(?:about )?(surface|[\d,]+) to (?:more than )?([\d,]+) m$/);
    return m && [m[1] === 'surface' ? 0 : Number(m[1].replace(/,/g, '')), Number(m[2].replace(/,/g, ''))];
  };
  const drifters = Object.keys(SPECIES).filter((id) => SPECIES[id].band);
  // the nine ranges as their sources print them, written out here too: a range is changed in two places, on purpose
  const PRINTED = {
    nettle: 'near the surface',          // MBARI's log has it in surface waters; no page gives a figure
    larvacean: 'about 50 to 300 m',      // MBARI, midwater ecology log, 2018: in Monterey Bay
    nanomia: 'surface to 700 m',         // MBARI's page for the animal
    praya: 'surface to 600 m',           // MBARI, Meet the siphonophores
    comb: '250 to 1,500 m',              // MBARI's page for the animal
    lampfish: '700 to 1,000 m',          // Monterey Bay Aquarium
    vampire: '600 to 900 m',             // MBARI's page for the animal
    atolla: '500 to 5,000 m',            // MBARI's page for the animal
    helmet: 'surface to 4,000 m',        // Monterey Bay Aquarium
    grenadier: '140 to 2,189 m',          // MBARI's Deep-Sea Guide: the published range
    // what goes past in the falls of the quick dive, checked page by page on 27 December 2026
    anchovy: 'near the surface',         // NOAA gives no figure
    sealion: 'near the surface',         // SeaWorld: feeds at about 26 to 74 m
    whitesided: 'surface to more than 100 m',      // Oceana: deeper than 100 metres
    blueshark: 'surface to 350 m',       // Florida Museum
    risso: 'surface to 656 m',           // the deepest dive of any tagged
    seal: 'surface to 1,735 m',          // Robinson and others, 2012: the deepest dive in their study
    cuvier: 'surface to 2,992 m',        // Schorr and others, 2014: the deepest dive of those tagged
    sixgill: 'surface to 2,000 m',      // Florida Museum
    sleeper: 'surface to 2,000 m',      // the tagging paper, 2024: thought to go down to 2,000 m
    viperfish: '200 to 1,500 m',         // MBARI's page for the animal
    hake: '50 to 500 m',                 // NOAA: most common between 164 and 1,640 feet
    armhook: 'surface to 2,000 m',       // MBARI's page for the animal
    blue: 'near the surface',            // NOAA gives no figure
    humpback: 'near the surface',        // NOAA gives no figure
    baird: '760 to 1,220 m',             // NOAA: feeds between 2,500 and 4,000 feet
    phantom: 'surface to 6,700 m',       // MBARI's page for the animal
    sperm: '300 to 800 m',               // Wikipedia
    seadevil: '100 to 4,500 m',         // Fishes of Australia; the one filmed here was at about 580 m
    gossamer: 'surface to 3,700 m',      // MBARI's page for the animal
  };
  assert.deepEqual(Object.fromEntries(drifters.map((id) => [id, SPECIES[id].home])), PRINTED);
  for (const id of drifters) {
    const sp = SPECIES[id], range = printed(sp.home);
    if (['nettle', 'anchovy', 'blue', 'humpback', 'sealion'].includes(id)) { assert.equal(sp.home, 'near the surface'); assert.ok(sp.band[1] <= 200); continue; }
    assert.ok(range, `${id}: its range is printed as depths, with nothing added (${sp.home})`);
    assert.ok(sp.band[0] >= range[0] && sp.band[1] <= range[1], `${id}: kept to ${sp.band}, inside the ${sp.home} its source gives`);
  }
  // the sea nettle's source gives no figure, and the page that says what is made up says so
  assert.ok(SPECIES.nettle.band[1] <= 100 && /sea nettle is kept between 2 and 90 m\. That band is the game's choice/.test(readme.replace(/\n\s*/g, ' ')));
  assert.deepEqual(SPECIES.nettle.band, [2, 90]);
  // the figures a check against the sources changed (December 2026), held where the sources put them:
  // MBARI gives the giant siphonophore surface to 600 m (it was drawn to 1,000 m), and giant larvaceans about 50 to 300 m
  assert.equal(SPECIES.praya.home, 'surface to 600 m');
  assert.ok(MIDWATER.praya[1] <= 600 && MIDWATER.larvacean[1] <= 300 && MIDWATER.larvacean[0] >= 50);
  assert.equal(SPECIES.larvacean.home, 'about 50 to 300 m');
  // no source gives a daytime depth in metres for the lampfish or the helmet jelly, so no range is printed 'by day'
  for (const id of drifters) assert.ok(!/by day|by night/.test(SPECIES[id].home), `${id}: ${SPECIES[id].home}`);
  assert.ok(!/spends the day/.test(SPECIES.lampfish.fact));
  // the helmet jelly is drawn to 3,300 m: its card does not say it keeps to the twilight zone over a gauge that reads 2,000
  assert.ok(MIDWATER.helmet[1] > 1000 && !/twilight zone/.test(SPECIES.helmet.fact));
  // the survey counted no Tanner crab on the container, only on the mud around it
  assert.match(SPECIES.crab.fact, /around the lost container/);
  assert.ok(!/on the lost container/.test(SPECIES.crab.fact));
  // sizes the sources give as the largest are not printed as the usual
  assert.match(SPECIES.vampire.fact, /up to 30 cm/); assert.match(SPECIES.atolla.fact, /Up to 15 cm/);
  // what the check took out, each where it was: the seep paper never says gills; no page gives a herd of hundreds, a
  // wait in ambush, or a need for bare rock (eleven glass sponges grew on the steel container)
  assert.ok(!/gills/.test(SPECIES.clam.fact + sites));
  assert.ok(!/herd|hundred|flock/.test(SPECIES.seapig.fact));
  assert.ok(!/waits|ambush|very still/.test(SPECIES.thorny.fact));
  assert.ok(!/needs bare rock/.test(SPECIES.sponge.fact));
  // the survey names the container's thornyheads by genus only, so the entry is the genus
  assert.deepEqual([SPECIES.thorny.name, SPECIES.thorny.latin], ['Thornyhead', 'Sebastolobus']);
  // the Neptune snail lives on the mud around the container too (18 in the nearest ring): only the tube worms and
  // scallops are said to need the steel
  assert.ok(!/snails that the mud/.test(mission) && /tube worms and scallops that the mud around it could not house/.test(mission));
  assert.ok(!/Nothing in this patch depends on the sun|Almost everything below/.test(mission));
  for (const sp of Object.values(SPECIES)) assert.ok(sp.fact.length <= 215 && /\.$/.test(sp.fact), `${sp.name}: a card's worth, on a phone 320 wide too, where 228 letters reached the photograph (${sp.fact.length})`);
  // what the pilot is told on the way down: in order of depth, and the larvacean's line is said where larvaceans are
  const notes = [...mission.matchAll(/^  \[(\d+), \(/gm)].map((m) => Number(m[1]));
  assert.ok(notes.length >= 8 && notes.every((d, i) => !i || d > notes[i - 1]), `${notes}`);
  const told = mission.match(/^  \[(\d+), \(\) => 'Giant larvaceans live at these depths/m);
  assert.ok(told, 'the pilot is still told where giant larvaceans live, in those words');
  const said = Number(told[1]);
  assert.ok(said >= SPECIES.larvacean.band[0] && said <= SPECIES.larvacean.band[1], `${said} m`);
  assert.ok(!/more than a metre/.test(mission + SPECIES.larvacean.fact), 'the house can be a metre wide: one source says up to, one says more');
  // the README claims no more than this: the wall is the game's own spot, two animals are placed by range, and the
  // papers the records come from are listed
  const flat = readme.replace(/\n\s*/g, ' ');
  assert.ok(!/really visited/.test(flat));
  assert.match(flat, /The canyon wall dive is a spot the game picked on the real chart/);
  assert.match(flat, /placed on the wall and at Clam Field by their depth range, not from a record at those two spots/);
  assert.match(flat, /Each open-water animal is put into the water only inside the depth range its source gives \(the sources for the sea nettle, the northern anchovy, the blue whale and the humpback whale give none: see below\)/);
  assert.ok(!/line by line/.test(flat), 'the check read paraphrases of the pages, and two sources it never opened');
  assert.match(flat, /Nearly half the entries are a group/);
  assert.ok(Object.values(SPECIES).filter((sp) => !sp.target && !/^[A-Z][a-z]+ [a-z]+$/.test(sp.latin)).length > 12, 'which they are');
  for (const source of ['100167_manuscript1.pdf', 'TaylorEtAl2014.pdf', 'IQVx-CzUeGW3Ig', 'midwater-ecology-expedition-2018-log-4', 'noaa_50841_DS1.pdf', 'whoi.edu/ocean-learning-hub/ocean-facts/helmet-jellyfish']) assert.ok(readme.includes(source), source);
  // every entry with a page of its own on the list is still on it
  for (const page of ['sea-pig', 'pom-pom-anemone', 'rattail-fish', 'vampire-squid', 'bloody-belly-comb-jelly', 'deep-sea-crown-jelly', 'common-siphonophore', 'giant-siphonophore', 'helmet-jelly', 'northern-lampfish', 'droopy-sea-pen', 'sea-nettle', 'shortspine-thornyhead']) assert.ok(readme.includes(`/${page}`), page);
});

test('in the full dive too, no open-water animal is put in the water, swims, or is logged outside its band', async () => {
  const { Life, MIDWATER, LAMPFISH_LAYER, SHOAL_HALF } = await import('../src/life.js');
  const { SPECIES, depthToLog, shownDepth } = await import('../src/species.js');
  const seabed = (h) => ({ sample: () => ({ h, rock: 0, slope: 0 }), height: () => h, normal(x, z, out) { out[0] = 0; out[1] = 1; out[2] = 0; return out; } });
  const life = (h) => new Life(new THREE.Scene(), new THREE.Scene(), seabed(h), { id: 'whalefall', lon: -122.4 }, { main: { x: 0, z: 0 }, blocked: () => false });
  const inside = (l, where) => {
    for (const s of l.swimmers) { const d = -s.mesh.position.y, [lo, hi] = MIDWATER[s.id]; assert.ok(d >= lo - 1e-6 && d <= hi + 1e-6, `${where}: a ${s.id} at ${d.toFixed(1)} m, band ${lo} to ${hi}`); }
    if (l.school) assert.ok(-l.school.c.y >= LAMPFISH_LAYER[0] + SHOAL_HALF - 0.02 && -l.school.c.y <= LAMPFISH_LAYER[1] - SHOAL_HALF + 0.02, `${where}: the shoal at ${-l.school.c.y}`);
  };
  // a sub falling free (0.7 m/s) throws its animals 15 m ahead of itself: that carried each kind past the foot of its band
  const met = new Set();
  // (and under way as it sinks, when the ring is thrown ahead and to one side)
  for (const [vx, vy, from, to] of [[0, -0.71, 3, 1150], [0, 0.9, 1150, 3], [0.5, -0.5, 240, 720]]) {
    const l = life(-5000), cam = new THREE.Vector3(0, -from, 0), vel = new THREE.Vector3(vx, vy, 0), dt = 0.1;
    for (let t = 0; vy < 0 ? -cam.y < to : -cam.y > to; t += dt) { cam.addScaledVector(vel, dt); l.update(dt, cam, vel, 1); inside(l, `${vy} m/s at ${Math.round(-cam.y)} m`); for (const s of l.swimmers) met.add(s.id); if (l.school) met.add('lampfish'); }
    l.dispose();
  }
  assert.deepEqual([...met].sort(), [...Object.keys(MIDWATER), 'lampfish'].sort(), 'and every kind is still met on the way');
  // holding still at the very edge of a band, where the ring's own scatter (7 m up or down) used to cross it
  for (const d of [100, 300, 600, 700, 900, 1000]) {
    const l = life(-5000), cam = new THREE.Vector3(0, -d, 0), vel = new THREE.Vector3(0, 0, 0);
    for (let i = 0; i < 400; i++) { l.spawn(cam, vel); l.swimmers.length > 60 && l.swimmers.splice(0, 30); }
    for (let i = 0; i < 300; i++) l.update(0.1, cam, vel, 1);
    inside(l, `holding at ${d} m`);
    l.dispose();
  }
  // where the ground stands above a band's shallow end, that kind is not put there at all: it is neither lifted
  // out of its band to clear the mud nor pushed down into it. (A rise to 296 m beside water 340 m deep.)
  { const rise = (x) => (x > 4 ? -296 : -340), stepped = { sample: (x) => ({ h: rise(x), rock: 0, slope: 0 }), height: rise, normal(x, z, out) { out[0] = 0; out[1] = 1; out[2] = 0; return out; } };
    const l = new Life(new THREE.Scene(), new THREE.Scene(), stepped, { id: 'wall', lon: -121.9 }, { main: { x: 0, z: 0 }, blocked: () => false });
    const cam = new THREE.Vector3(0, -304, 0), vel = new THREE.Vector3(0, 0, 0), kinds = { over: new Set(), beside: new Set() };
    for (let i = 0; i < 600; i++) {
      l.spawn(cam, vel);
      for (const s of l.swimmers) { const p = s.mesh.position; assert.ok(p.y > rise(p.x), `a ${s.id} at ${(-p.y).toFixed(1)} m is in the ground`); (p.x > 4 ? kinds.over : kinds.beside).add(s.id); }
      inside(l, 'beside a rise'); l.swimmers.length = 0;
    }
    assert.ok(kinds.beside.has('praya') && !kinds.over.has('praya') && kinds.over.size > 0, `${[...kinds.over]} over the rise, ${[...kinds.beside]} beside it`);
    l.dispose(); }
  // an animal is never brought back to within sight of the sub by being kept to its band: under way and sinking
  // at 295 m, a larvacean thrown ahead to 311 m and brought up to 300 m would be five metres under the window
  { const l = life(-5000), cam = new THREE.Vector3(0, -295, 0), vel = new THREE.Vector3(0.6, -0.71, 0); let seen = 0;
    for (let i = 0; i < 900; i++) {
      l.spawn(cam, vel);
      for (const s of l.swimmers) { seen += s.id === 'larvacean'; assert.ok(s.mesh.position.distanceTo(cam) >= 14 - 1e-9, `a ${s.id} appears ${s.mesh.position.distanceTo(cam).toFixed(1)} m away`); }
      inside(l, 'under way at 295 m'); l.swimmers.length = 0;
    }
    assert.ok(seen > 5, `larvaceans are still met there (${seen})`);
    l.dispose(); }

  // a shoal that rising ground lifts out of its layer is gone, and none is made over ground that high (not one a frame)
  { let h = -5000, made = 0;
    const bed = { sample: () => ({ h, rock: 0, slope: 0 }), height: () => h, normal(x, z, out) { out[0] = 0; out[1] = 1; out[2] = 0; return out; } };
    const scene = new THREE.Scene(), add = scene.add.bind(scene);
    const l = new Life(scene, new THREE.Scene(), bed, { id: 'clamfield', lon: -122 }, { main: { x: 0, z: 0 }, blocked: () => false });
    scene.add = (o) => { made += o.geometry === l.schoolGeo; return add(o); };
    const cam = new THREE.Vector3(0, -700.6, 0), vel = new THREE.Vector3(0, 0, 0);
    l.update(0.1, cam, vel, 1);
    assert.ok(l.school && made === 1, 'a shoal at the very top of its layer');
    h = -702.5;
    for (let i = 0; i < 200; i++) { l.update(0.1, cam, vel, 1); inside(l, 'over ground that has come up'); }
    assert.ok(!l.school && made === 1, `no shoal there, and none made and thrown away (${made})`);
    l.dispose(); }

  // the logbook: an open-water animal goes in at its own depth, not the sub's, and inside its band
  assert.equal(depthToLog('praya', 612, -598.4), 598);
  assert.equal(depthToLog('praya', 612, -600.6), 600, 'the rounding at a band\'s edge does not put it over');
  assert.equal(depthToLog('vampire', 596, -599.6), 600);
  assert.equal(depthToLog('crab', 437.6, -440), 438, 'a seabed animal goes in at the depth the sub was at, as before');
  assert.equal(depthToLog('praya', 471.2, undefined), 471);
  for (const id of Object.keys(SPECIES)) if (SPECIES[id].band) for (const y of [-1, -95, -305, -650, -1100, -3400]) { const d = depthToLog(id, 500, y); assert.ok(d >= SPECIES[id].band[0] && d <= SPECIES[id].band[1], `${id} at ${d}`); }
  assert.match(readFileSync(path.join(DATA, '..', 'src', 'mission.js'), 'utf8'), /depth: depthToLog\(hit\.id, d, hit\.y\)/);
  // and an entry logged before a band was corrected is shown by its dive alone, not at a depth the logbook now denies
  assert.equal(shownDepth('praya', 917), null); assert.equal(shownDepth('larvacean', 387), null);
  assert.equal(shownDepth('praya', 471), 471); assert.equal(shownDepth('crab', 917), 917); assert.equal(shownDepth('whale', 2891), 2891);
  assert.match(readFileSync(path.join(DATA, '..', 'src', 'screens.js'), 'utf8'), /shownDepth\(id, e\.depth\) === null \? where : /);
  // the report of a full dive says the same of each photograph: the animal's depth, kept beside the sub's for the chart
  assert.match(readFileSync(path.join(DATA, '..', 'src', 'mission.js'), 'utf8'), /depth: d, seenAt: depthToLog\(hit\.id, d, hit\.y\), t: /);
  assert.match(readFileSync(path.join(DATA, '..', 'src', 'screens.js'), 'utf8'), /metres\(p\.seenAt \?\? p\.depth\)/);
});

test('what lives on the seabed is put only where the logbook says: rock dwellers on the two rocky dives, each kind inside the depths printed for it', async () => {
  const { Life, BENTHIC } = await import('../src/life.js');
  const { SPECIES } = await import('../src/species.js');
  // a seabed in stripes of rock and mud, falling away to the south from `top` metres down, half a metre to the metre
  const depthAt = (top, z) => top + Math.max(0, z) * 0.5;
  const bed = (top) => ({ _o: {}, sample(x, z) { const o = this._o; o.h = -depthAt(top, z); o.rock = Math.floor(x / 16) % 2 ? 1 : 0; o.slope = 0.5; return o; }, height(x, z) { return this.sample(x, z).h; }, normal(x, z, out) { out[0] = 0; out[1] = 1; out[2] = 0; return out; } });
  const scatter = (site, top) => {
    const life = new Life(new THREE.Scene(), new THREE.Scene(), bed(top), { id: site, lon: -122 }, { main: { x: 900, z: 900 }, blocked: () => false }), all = [];
    for (let cx = -3; cx < 3; cx++) for (let cz = 0; cz < 6; cz++) { const key = `${cx},${cz}`; life.addChunk({ cx, cz, key }); all.push(...life.chunks.get(key)); }
    return all;
  };
  const n = (all, id) => all.filter((it) => it.id === id).length;
  // sponges and feather stars: where the logbook says to look, and on no other rock (they stood at 2,880 m by the whale)
  for (const id of ['sponge', 'featherstar']) assert.deepEqual(SPECIES[id].at, ['wall', 'clamfield']);
  for (const [site, top] of [['wall', 400], ['clamfield', 880]]) { const all = scatter(site, top); assert.ok(n(all, 'sponge') > 20 && n(all, 'featherstar') > 5, `${site}: ${n(all, 'sponge')} sponges, ${n(all, 'featherstar')} feather stars`); }
  for (const [site, top] of [['container', 1250], ['whalefall', 2850]]) {
    const all = scatter(site, top);
    assert.equal(n(all, 'sponge') + n(all, 'featherstar'), 0, `${site}: none on its rock`);
    assert.ok(n(all, 'boulder') > 50 && n(all, 'brittle') > 50, 'the rock and the mud are there, with what else lives on them');
  }
  assert.match(readFileSync(path.join(DATA, '..', 'README.md'), 'utf8').replace(/\n\s*/g, ' '), /glass sponges and feather stars are placed on the wall and at Clam Field by their depth range/);
  // each kind inside the depths printed on its card, one by one: a chunk's middle can be inside them and its edge not
  const deep = (id) => BENTHIC.find((d) => d.id === id).deep, figure = (id, re) => SPECIES[id].fact.match(re).slice(1).map((v) => Number(v.replace(/,/g, '')));
  assert.deepEqual(deep('seapig'), figure('seapig', /from ([\d,]+) to ([\d,]+) m/));
  assert.deepEqual(deep('seapen'), figure('seapen', /from ([\d,]+) to ([\d,]+) m/));
  assert.deepEqual(deep('pompom'), figure('pompom', /from ([\d,]+) to ([\d,]+) m/));
  assert.deepEqual(deep('thorny'), [0, ...figure('thorny', /down to ([\d,]+) m/)]);
  assert.deepEqual(deep('featherstar'), [10, 1252]);      // (the README's page for how deep feather stars live)
  for (const [site, top, id] of [['clamfield', 950, 'seapig'], ['wall', 150, 'seapen'], ['wall', 60, 'pompom'], ['container', 1455, 'thorny'], ['clamfield', 1200, 'featherstar']]) {
    const got = scatter(site, top).filter((it) => it.id === id), [lo, hi] = deep(id);
    assert.ok(got.length > 3, `${id}: ${got.length} put down on ground from ${top} to ${top + 96} m`);
    for (const it of got) assert.ok(depthAt(top, it.z) >= lo && depthAt(top, it.z) <= hi, `a ${id} on ground ${depthAt(top, it.z).toFixed(1)} m down, where its card says ${lo} to ${hi} m`);
  }
});

test('a line about a depth is said near that depth or not at all, however fast the clock is run', async () => {
  const { nextLine, NOTE_LATE, NOTE_DEPTHS } = await import('../src/mission.js');
  // the rule: a line with a depth to be said by is dropped once the sub is past it; the ship's lines are always said
  const q = [{ text: 'a', by: 120 }, { text: 'b', by: 200 }, { who: 'ship', text: 'c' }, { text: 'd', by: 250 }];
  assert.equal(nextLine(q, 192).text, 'b', 'the first is past, the second is not');
  assert.equal(nextLine(q, 900).text, 'c');
  assert.equal(nextLine(q, 900), null, 'and nothing is said in place of a line that came up too late');
  assert.equal(q.length, 0);
  assert.equal(nextLine([{ text: 'e', by: 250 }], 250).text, 'e');
  // a dive at each speed of the clock: the sub sinks 0.7 m a second of the dive's time, and a line takes 4.2 s of the pilot's
  const run = (warp) => {
    const queue = [], said = [], dt = 1 / 60;
    let gap = 0.8, i = 0;
    for (let d = 0; d < 2400; d += 0.7 * warp * dt) {
      gap -= dt;
      const l = queue.length && gap <= 0 ? nextLine(queue, d) : null;
      if (l) { said.push([l.at, d]); gap = 4.2; }
      while (i < NOTE_DEPTHS.length && d >= NOTE_DEPTHS[i]) { queue.push({ at: NOTE_DEPTHS[i], by: NOTE_DEPTHS[i] + NOTE_LATE }); i++; }
    }
    return said;
  };
  for (const warp of [1, 4, 16, 64]) {
    const said = run(warp);
    for (const [at, d] of said) assert.ok(d >= at && d <= at + NOTE_LATE + 1, `at ${warp} times, the line for ${at} m is said at ${d.toFixed(0)} m`);
    assert.ok(said.length >= 6, `at ${warp} times ${said.length} of the ${NOTE_DEPTHS.length} are said`);
  }
  assert.equal(run(1).length, NOTE_DEPTHS.length); assert.equal(run(16).length, NOTE_DEPTHS.length, 'every line is still said at 16 times');
  assert.ok(NOTE_LATE >= 30 && NOTE_LATE <= 60);
  // and the dive uses it: the lines on the way down are queued with the depth to be said by
  const mission = readFileSync(path.join(DATA, '..', 'src', 'mission.js'), 'utf8');
  assert.match(mission, /const l = this\.queue\.length && this\.gap <= 0 \? nextLine\(this\.queue, d\) : null;/);
  assert.match(mission, /this\.queue\.push\(\{ who: null, text: NOTES\[this\.noteIndex\]\[1\]\(d\), by: NOTES\[this\.noteIndex\]\[0\] \+ NOTE_LATE \}\)/);
});

test('what holds on to rock is dealt out by the rock: a cliff carries its share, in patches, and the wall dive\'s target is crowded', async () => {
  const { Life, BENTHIC, ROCK_LIFE, rockShare, rockPatch, rockCrowd } = await import('../src/life.js');
  const { CHUNK } = await import('../src/terrain.js');
  const near = (a, b, tol) => Math.abs(a - b) <= tol * b;

  // one try: kept in proportion to the rock really there, up to the steepest face counted, and never more than surely
  assert.ok(near(rockShare(1) * ROCK_LIFE.tries, ROCK_LIFE.tries / ROCK_LIFE.share, 1e-9));
  for (const a of [1.5, 2, 4, ROCK_LIFE.steepest]) assert.ok(near(rockShare(a) / a, rockShare(1), 1e-9), `a face with ${a} m of rock to the metre keeps ${a} times as many`);
  assert.equal(rockShare(40), rockShare(ROCK_LIFE.steepest));
  assert.ok(rockShare(ROCK_LIFE.steepest, 2.4, 1) <= 1 && rockShare(99, 99, 99) === 1);
  assert.ok(near(rockShare(2, 0.5, 0.5), rockShare(2) / 4, 1e-9), 'patchiness and crowd each scale it');
  // the patchiness: about 1 on average, with real bare places and real crowded ones a few metres across
  let sum = 0, n = 0, bare = 0, thick = 0, lo = 9, hi = 0, turn = 0;
  for (let x = -150; x < 150; x += 0.9) for (let z = -150; z < 150; z += 0.9) { const v = rockPatch(x, z); sum += v; n++; if (v < 0.5) bare++; if (v > 1.6) thick++; lo = Math.min(lo, v); hi = Math.max(hi, v); turn += Math.abs(rockPatch(x + 1, z) - v); }
  assert.ok(near(sum / n, 1, 0.1), `patchiness averages 1: ${sum / n}`);
  assert.ok(bare / n > 0.12 && thick / n > 0.12 && lo >= 0.1 && hi <= 2.5, `bare ${bare / n}, crowded ${thick / n}, ${lo} to ${hi}`);
  assert.ok(turn / n < 0.5, 'a patch is metres across, not speckle');
  assert.ok(rockCrowd(0, 0) === 1 && near(rockCrowd(ROCK_LIFE.crowdReach, 0), Math.exp(-0.5), 1e-9) && rockCrowd(40, 0) < 1e-4);
  // which kinds: the sponges and the feather stars, each with a crowd of its own; not the stones
  const holders = BENTHIC.filter((d) => d.ground === 'rock' && d.id !== 'boulder');
  assert.deepEqual([...new Set(holders.map((d) => d.id))].sort(), ['featherstar', 'sponge']);
  assert.ok(holders.every((d) => d.crowd > 0) && !BENTHIC.find((d) => d.id === 'boulder').crowd);

  // on a seabed of bare rock, level where x < 0 and a face of the given slope where x > 0
  const seabed = (steep) => ({ _o: {}, sample(x) { const o = this._o; o.h = -430 + (x > 0 ? x * steep : 0); o.rock = 1; o.slope = x > 0 ? steep : 0; return o; }, height(x, z) { return this.sample(x, z).h; },
    normal(x, z, out) { const g = x > 0 ? steep : 0, l = Math.hypot(1, g); out[0] = -g / l; out[1] = 1 / l; out[2] = 0; return out; } });
  const scatter = (site, bed, heart, x0, x1, z0, z1) => {
    const life = new Life(new THREE.Scene(), new THREE.Scene(), bed, { id: site, lon: -121.9 }, { main: heart, blocked: () => false }), all = [];
    for (let cx = x0; cx < x1; cx++) for (let cz = z0; cz < z1; cz++) { const key = `${cx},${cz}`; life.addChunk({ cx, cz, key }); all.push(...life.chunks.get(key)); }
    return all;
  };
  const holds = (it) => it.id === 'sponge' || it.id === 'featherstar';
  const asked = holders.reduce((a, d) => a + d.count({ site: 'wall', depth: 430, near: 500 }), 0) / (CHUNK * CHUNK);      // to the chart metre, as the counts ask
  for (const steep of [1, 3]) {
    const all = scatter('wall', seabed(steep), { x: 900, z: 900 }, -6, 6, -6, 6), chart = 6 * 12 * CHUNK * CHUNK;
    const level = all.filter((it) => holds(it) && it.x < 0).length / chart, face = all.filter((it) => holds(it) && it.x > 0).length / chart / Math.hypot(1, steep);
    assert.ok(near(level, asked * ROCK_LIFE.tries / ROCK_LIFE.share, 0.12), `level rock: ${level} to the metre`);
    assert.ok(near(face, level, 0.12), `a face of slope ${steep} carries as many to the metre of rock as level rock: ${face} against ${level}`);
    assert.ok(near(all.filter((it) => it.id === 'boulder').length / 144, 95, 0.05), 'and the stones lie as they did');
  }
  // the crowd: put the target on the barest spot there is, where the patchiness alone would leave next to nothing
  const flat = seabed(0);
  let spot = null;
  for (let x = 40; x < 90; x += 0.5) for (let z = 40; z < 90; z += 0.5) { const worst = Math.max(...[[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].map(([dx, dz]) => rockPatch(x + dx, z + dz))); if (!spot || worst < spot.worst) spot = { x, z, worst }; }
  assert.ok(spot.worst < 0.3);
  const ring = (all, a, b) => all.filter((it) => holds(it) && Math.hypot(it.x - spot.x, it.z - spot.z) >= a && Math.hypot(it.x - spot.x, it.z - spot.z) < b).length / (Math.PI * (b * b - a * a));
  const wall = scatter('wall', flat, spot, -3, 9, -3, 9), seep = scatter('clamfield', flat, spot, -3, 9, -3, 9);
  const far = ring(wall, 30, 90);
  assert.ok(near(far, asked * ROCK_LIFE.tries / ROCK_LIFE.share, 0.12), `away from the target, the wall dive is as any rock: ${far}`);
  assert.ok(ring(wall, 0, 4) > 3 * far && ring(wall, 4, 8) > 4 * far, `round the wall dive's target they crowd: ${ring(wall, 0, 4)}, ${ring(wall, 4, 8)} against ${far}`);
  assert.ok(ring(wall, 8, 16) > ring(wall, 30, 90) && ring(wall, 8, 16) < ring(wall, 4, 8), 'thinning with distance');
  assert.ok(ring(seep, 0, 4) < far && near(ring(seep, 30, 90), far, 0.15), `no other dive's target draws a crowd, and a bare patch there stays bare: ${ring(seep, 0, 4)}`);
  // nothing is asked of the drawing that it cannot hold: the most of one kind within sight of the wall target fits its mesh
  const real = scatter('wall', seabed(3), { x: 0, z: 0 }, -2, 2, -2, 2);
  BENTHIC.forEach((d, di) => { if (d.ground !== 'rock' || d.id === 'boulder') return; const seen = real.filter((it) => it.di === di && Math.hypot(it.x, it.z) < d.see + 3).length; assert.ok(seen < d.cap, `${d.id} ${di}: ${seen} within sight, room for ${d.cap}`); });
});

test('a fallen block is broken rock: flat faces that meet in sharp edges, flaked and nicked, under a film of mud with drifts on it', async () => {
  const { Life, ROCK_MUD, rockMud } = await import('../src/life.js');
  const { boulder, boulderFaces, boulderFacet, facetArea, BOULDER } = await import('../src/creatures.js');
  const deg = Math.PI / 180;

  // the shape: what is left inside all of its faces
  const { faces } = boulderFaces(7), polys = faces.map((_, i) => boulderFacet(faces, i)), areas = polys.map((p) => (p.length < 3 ? 0 : facetArea(p)));
  const base = 11;                                                   // two beds, six joints, three corners gone in the fall
  assert.equal(faces.length, base + BOULDER.spalls + BOULDER.nicks);
  assert.ok(areas.every((a) => a > 0), 'every face is there to see');
  const edges = new Map();
  for (const p of polys) p.forEach((a, k) => { const b = p[(k + 1) % p.length], key = [a, b].map((q) => [q.x, q.y, q.z].map((v) => Math.round(v * 1e3)).join(',')).sort().join('|'); edges.set(key, (edges.get(key) || 0) + 1); });
  assert.ok([...edges.values()].every((n) => n === 2), 'it is closed: every edge is where exactly two faces meet');
  const bed = Math.min(areas[0], areas[1]);
  assert.ok(Math.abs(faces[0][1]) > 0.98 && Math.abs(faces[1][1]) > 0.98 && bed > 1.5 && areas.slice(2).every((a) => a < bed), 'a slab: its two bedding faces are its biggest, and they lie across y');
  const flakes = areas.slice(base);
  assert.ok(flakes.every((a) => a < 0.25 * bed), `a flake is a small face: ${flakes.map((a) => a.toFixed(2))}`);
  assert.ok(areas.slice(base + BOULDER.spalls).every((a) => a <= BOULDER.most), 'and a nick a smaller one');
  assert.ok(flakes.filter((a) => a > 0.01).length >= 5, 'but enough of them are big enough to see');

  // the mesh made of it
  const g = boulder(7), P = g.attributes.position, N = g.attributes.normal, tris = P.count / 3;
  assert.ok(tris <= 520, `it costs no more to draw than the block it replaces (500 triangles): ${tris}`);
  g.computeBoundingBox();
  const bb = g.boundingBox;
  assert.ok(bb.min.y > -0.62 && bb.max.y < 0.62 && bb.max.x - bb.min.x > 1.7 && bb.max.z - bb.min.z > 1.7 && Math.max(bb.max.x, bb.max.z, -bb.min.x, -bb.min.z) < 1.15, 'a slab about two across and one thick');
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), vn = new THREE.Vector3();
  let flat = 0, all = 0, outward = 0;
  for (let i = 0; i < P.count; i += 3) {
    a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1); c.fromBufferAttribute(P, i + 2);
    n.copy(b).sub(a).cross(c.clone().sub(a));
    const area = n.length() / 2;
    if (n.dot(a.clone().add(b).add(c)) > 0) outward++;
    let onFace = true;
    for (let k = 0; k < 3; k++) { vn.fromBufferAttribute(N, i + k); if (!faces.some((f) => vn.x * f[0] + vn.y * f[1] + vn.z * f[2] > Math.cos(12 * deg))) onFace = false; }
    all += area; if (onFace) flat += area;
  }
  assert.equal(outward, tris, 'every triangle faces out');
  assert.ok(flat / all > 0.9, `nearly all of it is lit as one flat face or another, not as a curve from face to face: ${flat / all}`);
  const at = new Map();
  for (let i = 0; i < P.count; i++) { const k = [P.getX(i), P.getY(i), P.getZ(i)].map((v) => Math.round(v * 1e4)).join(','); if (!at.has(k)) at.set(k, []); at.get(k).push([N.getX(i), N.getY(i), N.getZ(i)]); }
  let sharp = 0;
  for (const ns of at.values()) { let least = 1; for (const p of ns) for (const q of ns) least = Math.min(least, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]); if (least < Math.cos(30 * deg)) sharp++; }
  assert.ok(sharp > 60, `its edges are edges: the light turns sharply across them at ${sharp} places`);

  // the mud on it
  assert.equal(rockMud(ROCK_MUD.lies[0] - 0.05, 1, 1), 0, 'nothing stays on a steep face');
  assert.ok(rockMud(1, 0, 0) > 0.05 && rockMud(1, 1, 0) < 0.45, `away from a drift the rock shows through the film: ${rockMud(1, 0, 0)} to ${rockMud(1, 1, 0)} of it hidden`);
  assert.ok(rockMud(1, 0.5, 1) > 0.9, 'a drift hides it');
  assert.ok(rockMud(ROCK_MUD.level[0], 0.5, 1) < 0.45 && rockMud(ROCK_MUD.level[0], 0.5, 1) < rockMud(0.9, 0.5, 1), 'and a drift needs somewhere level to lie');
  for (let up = 0; up < 1; up += 0.05) assert.ok(rockMud(up + 0.05, 0.5, 0.7) >= rockMud(up, 0.5, 0.7) - 1e-9, 'the nearer level, the more mud');
  let hidden = 0, drifted = 0, count = 0;      // over the top of a level block: most of it is rock seen through a film
  for (let i = 0; i < 4000; i++) { const fine = 0.5 + 0.3 * Math.sin(i * 1.7), broad = 0.5 + 0.17 * Math.sin(i * 0.37) + 0.08 * Math.sin(i * 2.9); const m = rockMud(1, fine, broad); hidden += m; if (m > 0.8) drifted++; count++; }
  assert.ok(drifted / count > 0.1 && drifted / count < 0.5 && hidden / count < 0.6, `drifts cover part of a level top, never all of it: ${drifted / count} of it, ${hidden / count} hidden over all`);

  // and the block in the sea is drawn with these numbers
  const level = { _o: {}, sample() { const o = this._o; o.h = -430; o.rock = 1; o.slope = 0; return o; }, height() { return -430; }, normal(x, z, out) { out[0] = 0; out[1] = 1; out[2] = 0; return out; } };
  const life = new Life(new THREE.Scene(), new THREE.Scene(), level, { id: 'wall', lon: -121.9 }, { main: { x: 900, z: 900 }, blocked: () => false });
  const stones = life.benthic.find((q) => q.def.id === 'boulder');
  assert.equal(stones.mesh.geometry.attributes.position.count / 3, tris);
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  stones.mesh.material.onBeforeCompile(sh, {});
  const f2 = (v) => v.toFixed(2);
  for (const line of [
    `float rkLie = smoothstep(${f2(ROCK_MUD.lies[0])}, ${f2(ROCK_MUD.lies[1])}, rkUp`,
    `float rkFilm = rkLie * mix(${f2(ROCK_MUD.film[0])}, ${f2(ROCK_MUD.film[1])},`,
    `float rkDrift = smoothstep(${f2(ROCK_MUD.drift[0])}, ${f2(ROCK_MUD.drift[1])}, rkDriftAt) * smoothstep(${f2(ROCK_MUD.level[0])}, ${f2(ROCK_MUD.level[1])}, rkUp);`,
    `float rkDust = max(rkFilm, rkDrift * ${f2(ROCK_MUD.thick)});`,
  ]) assert.ok(sh.fragmentShader.includes(line), `the rock look lays its mud by ROCK_MUD: ${line}`);
});

test('the ship is there when the hatch is sealed: a hull the sub can see and cannot pass through, and overhead again when it comes home', () => {
  const L = SHIP.length, B = SHIP.beam / 2, T = SHIP.draft, pad = SUB.sideReach + SHIP.clear;

  // her lines: full amidships, a narrower stern that rises to let water to her screws, a stem at the bow
  near(halfBeam(0.4), B, 1e-9, 'she has her full breadth amidships:');
  near(halfBeam(1), 0, 1e-9, 'she ends in a stem, not a wall:');
  assert.ok(halfBeam(0) > 0.7 * B && halfBeam(0) < 0.95 * B, `her stern is narrower than her middle, but still a broad transom: ${halfBeam(0)}`);
  near(keelDepth(0.5), T, 1e-9, 'she draws her full draft amidships:');
  near(keelDepth(0), SHIP.transom, 1e-9, 'only the foot of her transom is under water:');
  near(keelDepth(1), 0, 1e-9, 'her forefoot rounds up to the waterline:');
  assert.ok(SHIP.transom > 0.3 && SHIP.transom < T / 3, 'her transom is under water, but not deep');
  for (let u = 0.01; u <= 1; u += 0.01) {
    if (u <= SHIP.run) assert.ok(keelDepth(u) >= keelDepth(u - 0.01) - 1e-9, `her bottom only gets deeper going forward from the stern (${u.toFixed(2)})`);
    if (u > 0.56) assert.ok(halfBeam(u) <= halfBeam(u - 0.01) + 1e-9, `she only gets finer toward the bow (${u.toFixed(2)})`);
    assert.ok(keelDepth(u) <= T + 1e-9 && halfBeam(u) <= B + 1e-9, 'nothing of her is wider or deeper than her figures');
  }
  for (let u = 0.02; u < 1; u += 0.07) for (let k = 0; k <= 10; k++) {
    const t = k / 10, p = skin(u, t);
    near(p[0], (u - 0.5) * L, 1e-9, 'a station is where it says along her:');
    assert.ok(p[1] <= 1e-9 && p[1] >= -T - 1e-9 && p[2] >= -1e-9 && p[2] <= B + 1e-9, `her skin is inside her figures: ${p}`);
    if (k === 0) { near(p[2], 0, 1e-9, 'her keel is on her centreline:'); near(p[1], -keelDepth(u), 1e-9, 'and as deep as her bottom:'); }
    else if (k === 10) { near(p[1], 0, 1e-6, 'her skin comes up to the waterline:'); near(p[2], halfBeam(u), 1e-9, 'at her breadth:'); }
    else near(depthUnder(u, p[2]), -p[1], 1e-6, `what is over a point is her skin there (${u.toFixed(2)}, ${t}):`);
  }
  near(depthUnder(0.5, 0), T, 1e-9, 'her keel is over a point under her middle:');
  assert.equal(depthUnder(0.5, B + 0.01), 0, 'nothing is over a point beyond her side');
  assert.equal(depthUnder(-0.01, 0), 0, 'nor astern of her');
  const box = 0.4 + 0.42;      // amidships she is a box with a turned bilge
  assert.ok(depthUnder(0.45, B * 0.6) > 0.97 * T, 'her bottom is flat most of the way out amidships');
  assert.ok(depthUnder(0.93, halfBeam(0.93) * 0.6) < 0.9 * keelDepth(0.93), 'and a V toward the bow');
  assert.ok(box < 1, 'her stern is rounder than her middle, without going to a V');

  // her plating: all of it facing out, and no hole anywhere under water
  const g = hullGeometry(), p = g.attributes.position, tris = p.count / 3;
  assert.ok(tris > 2000 && tris < 6000, `enough plating to curve, little enough to draw for nothing: ${tris}`);
  g.computeBoundingBox();
  near(g.boundingBox.min.x, -L / 2, 1e-6, 'she starts at her transom:'); near(g.boundingBox.max.x, L / 2, 1e-6, 'and ends at her stem:');
  near(g.boundingBox.min.y, -T, 1e-3, 'she draws her draft:');
  near(g.boundingBox.max.z, B, 0.06, 'she has her beam to starboard:'); near(g.boundingBox.min.z, -B, 0.06, 'and to port:');
  assert.ok(g.boundingBox.max.y > 0.2 && g.boundingBox.max.y < 1, 'a little of her stands above the water, so the waterline is not an open edge');
  const A = new THREE.Vector3(), Bv = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3(), edges = new Map();
  const key = (v) => `${Math.round(v.x * 1e4)},${Math.round(v.y * 1e4)},${Math.round(v.z * 1e4)}`;
  let inward = 0, checked = 0, astern = 0;
  for (let i = 0; i < p.count; i += 3) {
    A.fromBufferAttribute(p, i); Bv.fromBufferAttribute(p, i + 1); C.fromBufferAttribute(p, i + 2);
    N.subVectors(Bv, A).cross(new THREE.Vector3().subVectors(C, A));
    if (N.length() < 1e-9) continue;      // the sliver where her plating closes on the stem
    const ks = [key(A), key(Bv), key(C)];
    for (let k = 0; k < 3; k++) { const e = [ks[k], ks[(k + 1) % 3]].sort().join('|'); edges.set(e, (edges.get(e) || 0) + 1); }
    const cy = (A.y + Bv.y + C.y) / 3, cz = (A.z + Bv.z + C.z) / 3;
    if (Math.max(A.x, Bv.x, C.x) < -L / 2 + 1e-6) { astern++; if (N.x >= 0) inward++; continue; }
    if (Math.abs(cz) < 0.05 && cy > -0.05) continue;
    checked++;
    if (N.y * cy + N.z * cz <= 0) inward++;
  }
  assert.ok(checked > 2000 && astern >= 20, 'her skin and her transom were both looked at');
  assert.equal(inward, 0, 'every plate faces the water');
  let holes = 0;
  for (const [e, n] of edges) if (n !== 2) { const ys = e.split('|').map((k) => +k.split(',')[1] / 1e4); if (Math.min(...ys) < 0.49) holes++; }
  assert.equal(holes, 0, 'under water every plate edge is joined to the next plate');

  // where she lies: stern to the sub she has just put in the water, off its port bow, clear of it
  const h0 = 0.7, b = berth(10, -20, h0), sternX = b.x - Math.sin(b.heading) * L / 2, sternZ = b.z + Math.cos(b.heading) * L / 2;
  const bowX = b.x + Math.sin(b.heading) * L / 2, bowZ = b.z - Math.cos(b.heading) * L / 2;
  near(Math.hypot(sternX - 10, sternZ + 20), SHIP.standOff, 1e-9, 'her stern is a short way off the sub:');
  assert.ok(SHIP.standOff > 8 && SHIP.standOff < 18, 'near enough to see in this water, far enough to be clear');
  assert.ok(Math.hypot(bowX - 10, bowZ + 20) > SHIP.standOff + 0.7 * L, 'and she heads away from it');
  const ahead = (sternX - 10) * Math.sin(h0) - (sternZ + 20) * Math.cos(h0), toStbd = (sternX - 10) * Math.cos(h0) + (sternZ + 20) * Math.sin(h0);
  assert.ok(ahead > 0.6 * SHIP.standOff && toStbd < -0.3 * SHIP.standOff, `she is ahead of the pilot and to port, where the first look out of the window finds her: ${ahead}, ${toStbd}`);
  assert.equal(fend(b, 10, 0.3, -20, SUB.sideReach), null, 'nothing of her is in the way of the sub she has just launched');

  // fending off. Heading north her bow is toward -z and her starboard side toward +x.
  const pose = { x: 0, z: 0, heading: 0 };
  assert.equal(fend(pose, 30, 0.2, 0, SUB.sideReach), null, 'a sub well off her side is clear of her');
  assert.equal(fend(pose, 0, -(T + SHIP.clear + 0.01), 0, SUB.sideReach), null, 'so is one passing under her keel');
  assert.equal(fend(pose, B + pad + 0.01, 0.2, 0, SUB.sideReach), null, 'and one that is just not touching her side');
  let f = fend(pose, 0, -T + 0.2, 0, SUB.sideReach);
  assert.ok(f && f.ny === -1 && f.nx === 0 && f.nz === 0, 'a sub that comes up under her is pushed down');
  near(f.by, 0.2 + SHIP.clear, 1e-9, 'by as much as it is too high:');
  f = fend(pose, B + 1, 0.2, 0, SUB.sideReach);
  assert.ok(f && f.ny === 0, 'a sub that runs into her side is pushed out, not down');
  near(f.nx, 1, 1e-9, 'away from her, to starboard:'); near(f.nz, 0, 1e-9, 'square to her side:'); near(f.by, pad - 1, 1e-9, 'by as much as it is too close:');
  f = fend(pose, -(B + 1), 0.2, 0, SUB.sideReach);
  near(f.nx, -1, 1e-9, 'and to port on her port side:');
  f = fend(pose, 0, 0.2, L / 2 + 1, SUB.sideReach);
  near(f.nz, 1, 1e-9, 'a sub that runs into her stern is pushed astern:'); near(f.by, pad - 1, 1e-9, 'by as much as it is too close:');
  f = fend(pose, 0, 0.2, -(L / 2 + 1), SUB.sideReach);
  near(f.nz, -1, 1e-9, 'and one that meets her stem is pushed ahead:');
  assert.ok(fend(pose, SHIP.prop.z, -2.2, L / 2 - 3, SUB.sideReach), 'her screws and rudders are part of her: a sub cannot sit among them');
  assert.equal(fend(pose, SHIP.prop.z, -2.2 - 3, L / 2 - 3, SUB.sideReach), null, 'but it can pass under them');
  f = fend({ x: 5, z: -3, heading: Math.PI / 2 }, 5, 0.2, -3 + B + 1, SUB.sideReach);      // heading east, her starboard side is to the south (+z)
  near(f.nz, 1, 1e-9, 'whichever way she heads, out is away from her:'); near(f.nx, 0, 1e-9, 'whichever way she heads:');

  // and with the sub's own weight and thrust behind it
  const env = { heightAt: () => -5000, fend: (x, top, z, reach, out) => fend(pose, x, top, z, reach, out) };
  let s = createSub(B + 7, 0, -Math.PI / 2), closest = Infinity;      // on the surface off her starboard side, heading west into her
  for (let t = 0; t < 90; t += 1 / 30) { stepSub(s, { fwd: 1 }, 1 / 30, env); closest = Math.min(closest, s.x); }
  assert.ok(closest > B + SUB.noseReach, `a sub driven nose first at her side stops before its nose is in her plating: its middle got to ${closest - B} m from it`);
  assert.ok(Math.abs(s.x - (B + SHIP.clear + SUB.noseReach)) < 0.4, `and stays held off it by its own length ahead: ${s.x - B}`);
  assert.ok(s.impacts >= 1 && s.hull < 100 && s.events.some((e) => e.type === 'impact' && e.where === 'ship'), 'hitting her at speed is felt, and reported as hitting the ship');
  s = createSub(B + 6, 0, 0); closest = Infinity;      // alongside, heading the way she heads, and pushed sideways at her
  for (let t = 0; t < 90; t += 1 / 30) { stepSub(s, { side: -1 }, 1 / 30, env); closest = Math.min(closest, s.x); }
  assert.ok(closest > B + SUB.sideReach, `a sub pushed sideways at her stops before its side is in her plating: ${closest - B}`);
  assert.ok(Math.abs(s.x - (B + SHIP.clear + SUB.sideReach)) < 0.4, `and lies nearer than it could nose first, since it is narrower than it is long: ${s.x - B}`);
  s = createSub(0, 0, 0); s.y = -15; s.mbt = 0; s.mbtTarget = 0; s.descentWeights = 0; s.ascentWeights = 0; s.vb = 0;      // light, and right under her
  let highest = -Infinity;
  for (let t = 0; t < 150; t += 1 / 30) { stepSub(s, {}, 1 / 30, env); highest = Math.max(highest, s.y + SUB.top); }
  assert.ok(highest > -T - SHIP.clear - 0.3, `the sub did come up under her: ${highest}`);
  assert.ok(highest < -T - SHIP.clear + 0.35, `and her bottom stopped it: its top got to ${highest}, her keel is at ${-T}`);
  assert.ok(Number.isFinite(s.x + s.y + s.z + s.vy), 'nothing blew up');

  // the ship herself: she holds her place while she can be seen, then keeps station over the sub
  const ship = buildShip();
  ship.launch(100, 50, 0.3);
  const was = { ...ship.pose };
  assert.deepEqual(was, berth(100, 50, 0.3), 'she is put where a ship lies for that sub');
  ship.follow(400, SHIP.lost - 1, 80);
  assert.deepEqual({ ...ship.pose }, was, 'while the sub can still see her she stays where she is');
  ship.follow(400, SHIP.lost + 1, 80);
  near(ship.pose.x - 400, was.x - 100, 1e-9, 'once it cannot, she keeps the same station over it:'); near(ship.pose.z - 80, was.z - 50, 1e-9, 'the same way off:');
  assert.equal(ship.pose.heading, was.heading, 'on the same heading');
  near(ship.root.position.x, ship.pose.x, 1e-9, 'and what is drawn is where she is:'); near(ship.root.position.z, ship.pose.z, 1e-9, 'what is drawn:');
  assert.equal(ship.fend(400, 0.3, 80, SUB.sideReach, {}), null, 'so a sub that comes straight up finds her beside it, not on top of it');
  const bowAt = new THREE.Vector3(L / 2, 0, 0).applyMatrix4(ship.root.updateMatrixWorld(true) || ship.root.matrixWorld);
  near(bowAt.x, ship.pose.x + Math.sin(ship.pose.heading) * L / 2, 1e-6, 'her drawn bow points the way she heads:');
  near(bowAt.z, ship.pose.z - Math.cos(ship.pose.heading) * L / 2, 1e-6, 'her drawn bow:');
  assert.ok(SHIP.lost > 40 && SHIP.lost < 150, 'she moves only when she is far out of sight, and before the surface is put away');
  assert.equal(ship.screws.length, 2, 'she has two screws');
  ship.ride(3, 0.5);
  assert.ok(ship.screws[0].rotation.x * ship.screws[1].rotation.x < 0, 'turning opposite ways, as twin screws do');
  assert.ok(Math.abs(ship.root.rotation.x) < 0.05 && Math.abs(ship.root.position.y) < 0.2, 'she rides the swell a little, no more');
  let all = 0, painted = null;
  ship.root.traverse((o) => { if (o.geometry) { all += o.geometry.attributes.position.count / 3; if (o.material.customProgramCacheKey && o.material.customProgramCacheKey() === 'ship-paint') painted = o; } });
  assert.ok(all < 12000, `all of her is cheap to draw: ${all} triangles`);
  assert.ok(painted, 'her plating wears her paint');
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  painted.material.onBeforeCompile(sh, {});
  const th = SHIP.thruster;
  for (const line of [
    `vec2 tq = vec2(sp.x - (${((th.u - 0.5) * L).toFixed(2)}), sp.y - (${th.y.toFixed(2)}));`,
    'float boot = smoothstep(-0.36,',
    'diffuseColor.rgb = coat;',
  ]) assert.ok(sh.fragmentShader.includes(line), `her paint is laid on in the shader: ${line}`);
  assert.ok(sh.vertexShader.includes('vShipP = position;'), 'by where each point is on her, so it is as sharp close up as far off');
  assert.ok(th.y - th.r > -keelDepth(th.u) && th.y + th.r < -0.4, 'the mouth of her bow tunnel is on her side, under water');
});

test('the sea nettle\'s arms are frilled gutters of thin tissue: many shallow folds and none a thorn, sheer at the edge, hung from the roof of the bell', async () => {
  const { seaNettle, nettleArm, nettleArmStations, nettleArmWidth, nettleFrill, nettleSheer, NETTLE_ARM: A } = await import('../src/creatures.js');
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = (v) => Math.hypot(...v), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (len(a) * len(b))))) * 180 / Math.PI;
  const at = (xs, q) => xs.slice().sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * q))];

  // the frill itself: nothing down the middle of the arm, the inner half hardly moved, and no two folds alike
  let inner = 0, edge = 0; const tops = [];
  for (let i = 0, was = 0, before = 0; i < 6000; i++) {
    const ph = i * 0.011, off = nettleFrill(1, ph)[0];
    assert.deepEqual(nettleFrill(0, ph).map((v) => Math.abs(v)), [0, 0, 0], 'the middle of the arm takes no part in the frill');
    inner = Math.max(inner, Math.abs(nettleFrill(0.45, ph)[0])); edge = Math.max(edge, Math.abs(off));
    if (was > before && was > off && was > 0) tops.push(was);
    before = was; was = off;
  }
  assert.ok(inner < 0.27 * edge, `a side bends as it goes out, it does not swing like a door: the inner half moves ${(inner / edge).toFixed(2)} of what the edge does`);
  assert.ok(Math.max(...tops) > 2 * Math.min(...tops), 'no two folds alike: some swing the edge more than twice as far as others');
  assert.ok(A.depth / A.fold < 0.2, `folds are shallow, about a sixth as deep as they are long, not ${(A.depth / A.fold).toFixed(2)}`);
  assert.ok(A.cup > 0.08 && A.curl < 0.1 && A.scallop < 0.1, 'each side curls in a little, and its edge neither rolls nor runs out far');
  assert.ok(A.sway > 2 * A.depth && A.sway < 0.45, 'the whole side sways too, further than any one fold swings it');
  assert.ok(A.perFold >= 8, 'a fold drawn with fewer points than eight is a zigzag');

  // how sheer: none of it down the middle, half the tissue gone at the edge, and never thinner going in
  assert.equal(nettleSheer(0), 0); assert.equal(nettleSheer(A.sheerFrom), 0);
  assert.ok(A.sheer >= 0.35 && A.sheer <= 0.65, 'the edge lets about half the water through: more and the arm is a ghost in daylight');
  assert.ok(Math.abs(nettleSheer(1) - A.sheer) < 1e-9);
  for (let e = 0.02; e <= 1; e += 0.02) assert.ok(nettleSheer(e) >= nettleSheer(e - 0.02) - 1e-12, 'thinner toward the edge, all the way');

  // an arm is narrow where it leaves the bell, widest just under it, and thin again at its end
  const widest = Math.max(...Array.from({ length: 101 }, (_, i) => nettleArmWidth(i / 100)));
  assert.ok(nettleArmWidth(0) < 0.3 * widest && nettleArmWidth(1) < 0.2 * widest && widest > 0.045 && widest < 0.07);

  for (const [a0, L, turns, ph] of [[0.4, 0.85, 1.3, 0.5], [2, 1.2, 1.6, 1], [3.5, 1.55, 2, 5]]) {
    const st = nettleArmStations(L, ph), arm = nettleArm(a0, L, turns, ph);
    assert.equal(st[0][0], 0); assert.equal(st[st.length - 1][0], 1);
    for (let i = 1; i < st.length; i++) {
      assert.ok(st[i][0] > st[i - 1][0], 'the points run down the arm in order');
      assert.ok(st[i][1] - st[i - 1][1] <= (2 * Math.PI) / A.perFold + 1e-6, `every fold has its ${A.perFold} points`);
    }
    // a fold every two or three centimetres all the way down, where there used to be one every ten
    for (let i = A.perFold; i < st.length - 1; i++) {
      const fold = (st[i][0] - st[i - A.perFold][0]) * L;
      assert.ok(fold > 0.015 && fold < 0.04, `a fold ${(fold * 100).toFixed(1)} cm long`);
    }
    assert.equal(arm.sides.length, 2, 'two sides to the gutter');
    assert.deepEqual(arm.stations, st);
    const P = (s, i, c) => { const q = (i * s.cols + c) * 3; return [s.pos[q], s.pos[q + 1], s.pos[q + 2]]; };
    let top = -Infinity, low = Infinity;
    for (const s of arm.sides) {
      assert.equal(s.rows, st.length); assert.equal(s.cols, A.across.length); assert.equal(s.pos.length, s.rows * s.cols * 3);
      assert.ok(s.pos.every(Number.isFinite));
      let mid = 0, rim = 0; const steep = A.across.map(() => []);
      for (let i = 0; i < s.rows; i++) {
        top = Math.max(top, P(s, i, 0)[1]); low = Math.min(low, P(s, i, 0)[1]);
        if (!i) continue;
        const m = sub(P(s, i, 0), P(s, i - 1, 0));
        mid += len(m); rim += len(sub(P(s, i, s.cols - 1), P(s, i - 1, s.cols - 1)));
        for (let c = 1; c < s.cols; c++) { const e = sub(P(s, i, c), P(s, i - 1, c)); steep[c].push(Math.min(angle(m, e), 180 - angle(m, e))); }
      }
      // the edge has grown longer than the middle it hangs from: that is what a frill is
      assert.ok(rim / mid > 1.3 && rim / mid < 1.8, `the edge is ${(rim / mid).toFixed(2)} times as long as the middle of the arm`);
      // and it is folded at the edge, hardly at all half way in, and nowhere into walls that stand square to the arm
      const last = s.cols - 1;
      assert.ok(at(steep[last], 0.5) > 25 && at(steep[last], 0.5) < 50, `the edge runs ${at(steep[last], 0.5).toFixed(0)} degrees off the line of the arm, as often as not`);
      assert.ok(at(steep[1], 0.5) < 20, `half way in it runs ${at(steep[1], 0.5).toFixed(0)} degrees off`);
      assert.ok(at(steep[last - 1], 0.95) < 66, `short of the edge a fold is never a wall across the arm: ${at(steep[last - 1], 0.95).toFixed(0)} degrees at its steepest`);
    }
    // it hangs from the roof of the bell's hollow (0.078 m over the rim), not from mid water under it
    assert.ok(Math.abs(top - A.top) < 1e-9 && A.top > 0.066 && A.top < 0.078, `the arm starts ${top.toFixed(3)} m above the rim`);
    assert.ok(Math.abs((top - low) - L) < 0.01, 'and is as long as it was asked to be');
    // the gutter: its two sides stand well apart, and curl in toward each other as they go out
    const [s0, s1] = arm.sides; let open = 0, openEdge = 0, n = 0;
    for (let i = 0; i < s0.rows; i++) {
      if (st[i][0] < 0.1 || st[i][0] > 0.9) continue;
      const m = P(s0, i, 0);
      assert.ok(len(sub(m, P(s1, i, 0))) < 1e-9, 'both sides hang from one middle line');
      open += angle(sub(P(s0, i, 1), m), sub(P(s1, i, 1), m)); openEdge += angle(sub(P(s0, i, s0.cols - 1), m), sub(P(s1, i, s1.cols - 1), m)); n++;
    }
    assert.ok(open / n > 90 && open / n < 135, `the gutter stands open ${(open / n).toFixed(0)} degrees`);
    assert.ok(open / n - openEdge / n > 5, `its sides curl in ${(open / n - openEdge / n).toFixed(1)} degrees by the edge`);
  }

  // the animal as the game draws it
  const g = seaNettle(), p = g.getAttribute('position'), sheer = g.getAttribute('aSheer');
  assert.ok(sheer && sheer.itemSize === 1 && sheer.count === p.count, 'every point of the nettle says how sheer it is');
  assert.ok(Array.from(p.array).every(Number.isFinite));
  assert.ok(p.count / 3 < 32000, `the nettle is ${p.count / 3} triangles`);
  let thin = 0, most = 0;
  for (let i = 0; i < sheer.count; i++) { const v = sheer.getX(i); assert.ok(v >= 0 && v <= A.sheer + 1e-6); if (v > 0) { thin++; most = Math.max(most, v); assert.ok(p.getY(i) < A.top + 0.01, 'only the arms are sheer: nothing of the bell above them'); } }
  assert.ok(Math.abs(most - A.sheer) < 1e-6 && thin / sheer.count > 0.2 && thin / sheer.count < 0.6, `${(100 * thin / sheer.count).toFixed(0)}% of the nettle is sheer tissue`);
  assert.equal(combJelly().getAttribute('aSheer'), undefined, 'no other animal has to carry it');

  // and the shader thins what it draws by it, for every animal that does not carry it too
  const src = readFileSync(new URL('../src/life.js', import.meta.url), 'utf8');
  assert.ok(src.includes('attribute float aSheer;') && src.includes('vThin = 1.0 - aSheer;'), 'the jelly shader reads aSheer');
  assert.ok(src.includes('mat.defaultAttributeValues.aSheer = [0, 0];'), 'and takes it as none where an animal has none');
  assert.ok(src.indexOf('vThin = 1.0 - aSheer;') < src.indexOf('vThin = aThread.w * size / r;'), 'a thread still sets its own thinness after it');
});

test('the water glows in front of an animal too: one piece of code draws that glow, and whatever is drawn over the water puts its share back', async () => {
  const { VEIL_GLSL, WATER_FRAG, LAMP_GLSL } = await import('../src/shaders.js');
  const { veilUniforms, lampUniforms } = await import('../src/water.js');
  const read = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  const count = (s, part) => s.split(part).length - 1;

  // the glow of the water along a line of sight, from the sun and from the lamps, as far as a given distance
  assert.ok(VEIL_GLSL.includes('vec3 seaVeil(vec3 rd, float dist) {') && VEIL_GLSL.includes('vec3 lampVeil(vec3 ro, vec3 rd, float dist, float j) {'));
  assert.ok(VEIL_GLSL.includes('return Linf * (1.0 - exp(-k * dist));'), 'daylight: none at the eye, all of it far off');
  assert.ok(VEIL_GLSL.includes('float tmax = min(dist, uMarch);') && VEIL_GLSL.includes('vec2 span = coneSpan(-op, rd, uLampDir[l], uLampCone[l].x, tmax);'), 'the lamps: only the water this side of the distance');
  assert.ok(VEIL_GLSL.includes('vec3 pane = uLampPos[l] - ro;') && !VEIL_GLSL.includes('uCamPos'), 'from wherever the eye is, not from the water pass\'s own camera');

  // the water pass draws it with that code and has no second copy to drift away from it
  assert.ok(WATER_FRAG.includes(LAMP_GLSL + '\n' + VEIL_GLSL), 'the water pass carries the shared piece');
  assert.ok(WATER_FRAG.includes('col += seaVeil(rd, dist);') && WATER_FRAG.includes('col += lampVeil(uCamPos, rd, dist, ign(gl_FragCoord.xy + uFrame * 5.588238));'));
  for (const once of ['1.0 - exp(-k * dist)', 'float tt = D * tan(th);', 'vec2 coneSpan(', 'float hg(', 'vec3 beamAt(']) assert.equal(count(WATER_FRAG, once), 1, `${once} is written once`);

  // every number it reads is one both shaders are handed, and the very same one
  const asked = [...VEIL_GLSL.matchAll(/uniform \w+ (\w+)/g)].map((m) => m[1]);
  assert.deepEqual(asked.sort(), ['uEd', 'uKd', 'uLampBack', 'uMarch', 'uRays', 'uSteps', 'uSunDir']);
  const given = { ...lampUniforms(), ...veilUniforms() };
  for (const name of asked) assert.ok(given[name], `${name} is handed over`);
  for (const [name, u] of Object.entries(veilUniforms())) assert.equal(u, W[name], `${name} is the one shared value, not a copy`);
  const render = read('render.js');
  assert.ok(render.includes('...lampUniforms(), ...veilUniforms(),'), 'the water pass is given them');
  assert.ok(!/u(Ed|Kd|SunDir|Rays|March|Steps): \{ value/.test(render), 'and keeps no private ones');
  for (const set of ['wu.uEd.value.fromArray(view.Ed);', 'wu.uKd.value.fromArray(view.Kd);', 'wu.uRays.value = view.rays || 0;', 'wu.uMarch.value = view.march || 30;', 'wu.uSteps.value = this.steps;']) assert.ok(render.includes(set), `the renderer still sets it each frame: ${set}`);

  // the animals of the open water are drawn after the water, over it: each works out the glow between the eye and itself
  const life = read('life.js');
  const vert = life.slice(life.indexOf('const JELLY_VERT'), life.indexOf('const JELLY_FRAG'));
  const frag = life.slice(life.indexOf('const JELLY_FRAG'), life.indexOf('function jellyMaterial('));
  assert.ok(vert.includes('${LAMP_GLSL}\n${VEIL_GLSL}\nvoid main() {'), 'the shared piece is in the animal\'s shader');
  assert.ok(vert.includes('vec3 toHere = w.xyz - cameraPosition;') && vert.includes('float away = max(length(toHere), 1e-4);'));
  assert.ok(vert.includes('vVeil = seaVeil(toHere / away, away) + lampVeil(cameraPosition, toHere / away, away, 0.5);'), 'both glows, as far as the animal and no farther');
  // and lays it over as much of the pixel as it covers, after its own light has been faded by the water
  const fade = frag.indexOf('col *= exp(-uExt * dist);'), veil = frag.indexOf('col += clamp(a, 0.0, 1.0) * vVeil;'), out = frag.indexOf('gl_FragColor = vec4(col, clamp(a, 0.0, 1.0)) * vThin;');
  assert.ok(fade > 0 && veil > fade && out > veil, 'faded, then veiled, then drawn');
  assert.equal(count(frag, 'vVeil'), 2, 'the glow is added once');
  assert.ok(frag.slice(veil, out).split('\n').length === 2, 'nothing comes between the veil and the pixel');
  const mat = life.slice(life.indexOf('function jellyMaterial('), life.indexOf('function jellyMaterial(') + 1600);
  assert.ok(mat.includes('...lampUniforms(), ...depthUniforms(), ...veilUniforms(),'), 'and its material is given the numbers');
  assert.ok(mat.includes('blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor'), 'what it adds is added whole; what it hides, it hides by its cover');
});

test('the glow round a lamp seen from in front is smooth: samples go where the water throws the light, and add up to the same light', async () => {
  const { VEIL_GLSL, LOBE, lobeWidth2 } = await import('../src/shaders.js');
  // the water's forward lobe, and the numbers the shader is built with
  assert.deepEqual(LOBE, { g: 0.85, reach: 0.9, steps: 4 });
  near(lobeWidth2(), 0.15 * 0.15 / 0.85, 1e-12);
  for (const line of [`#define LOBE_G ${LOBE.g.toFixed(4)}`, `#define LOBE2 ${lobeWidth2().toFixed(7)}`, `#define LOBE ${Math.sqrt(lobeWidth2()).toFixed(7)}`, `#define LOBE_REACH ${LOBE.reach.toFixed(4)}`, `#define LOBE_STEPS ${LOBE.steps.toFixed(1)}`]) assert.ok(VEIL_GLSL.includes(line + '\n'), line);
  assert.ok(VEIL_GLSL.includes('float ph = 0.95 * hg(ct, LOBE_G) + 0.05 * hg(ct, -0.20);'), 'the lobe the samples follow is the lobe the water scatters by');
  // a third of the peak at that width, as the placing assumes: hg ~ (width^2 + angle^2)^-1.5 near the line to the eye
  const hg = (c, g) => (1 - g * g) / (12.566371 * Math.pow(1 + g * g - 2 * g * c, 1.5));
  near(hg(Math.cos(Math.sqrt(lobeWidth2())), LOBE.g) / hg(1, LOBE.g), Math.pow(2, -1.5), 0.01);

  // Run the shader's own lines. They are plain arithmetic: with the types taken off they are JavaScript.
  const a = VEIL_GLSL.indexOf('    float thA = atan('), end = 'acc += lc * sum / D;', b = VEIL_GLSL.indexOf(end);
  assert.ok(a > 0 && b > a);
  const body = VEIL_GLSL.slice(a, b + end.length).replace(/\b(float|int|vec3)\s+(?=[A-Za-z_]\w*\s*=)/g, 'let ');
  assert.equal(body.split('beamAt(').length - 1, 2, 'two ways of placing a sample');
  assert.equal(body.split('/ (even + lobe * pow(LOBE2 + f * f, -1.5))').length - 1, 2, 'and each sample weighed by both');
  const estimate = new Function('span', 'delta', 'D', 'j', 'uSteps', 'beam', 'LOBE2', 'LOBE', 'LOBE_REACH', 'LOBE_STEPS', `
    const { atan, sqrt, max, pow } = Math, fract = (x) => x - Math.floor(x), mix = (p, q, u) => p + (q - p) * u, float = (x) => x, int = Math.trunc, vec3 = (x) => x;
    const l = 0, lc = 1, rd = 0, op = 0, uLampDir = [0], uLampCone = [0], beamAt = (rd, op, delta, D, th) => beam(th);
    let acc = 0;
    ${body}
    return acc * D;`);
  // a lamp `delta` metres along a line of sight and D off it, lighting the line from t0 to t1
  const look = (delta, D, t0, t1) => {
    const beam = (th) => { const tt = D * Math.tan(th); return (0.95 * hg(-Math.sin(th), LOBE.g) + 0.05 * hg(-Math.sin(th), -0.2)) * Math.exp(-0.1 * (D / Math.cos(th) + delta + tt)); };
    const thA = Math.atan((t0 - delta) / D), thB = Math.atan((t1 - delta) / D), N = 100000;
    let truth = 0; for (let i = 0; i < N; i++) truth += beam(thA + (thB - thA) * (i + 0.5) / N);
    truth *= (thB - thA) / N;
    const over = (reach) => {
      const v = []; for (let k = 0; k < 256; k++) v.push(estimate({ x: t0, y: t1 }, delta, D, (k + 0.5) / 256, 8, beam, lobeWidth2(), Math.sqrt(lobeWidth2()), reach, LOBE.steps) / truth);
      const mean = v.reduce((p, q) => p + q, 0) / v.length;
      return { v, mean, rough: Math.sqrt(v.reduce((p, q) => p + (q - mean) ** 2, 0) / v.length) };
    };
    return { off: thA + Math.PI / 2, even: over(-1), both: over(LOBE.reach) };
  };
  // looking toward a lamp: evenly spaced samples are rough from pixel to pixel; with the lobe's they are not, and the light is the same
  for (const [delta, D, t1] of [[6, 0.25, 5.9], [6, 1, 5.5], [3, 0.05, 2.95], [12, 3, 11]]) {
    const r = look(delta, D, 0, t1);
    assert.ok(r.off < LOBE.reach);
    near(r.even.mean, 1, 0.005, 'evenly spaced, the right light on average:');
    near(r.both.mean, 1, 0.005, 'and the same with the lobe\'s samples:');
    assert.ok(r.even.rough > 0.15, `evenly spaced it is rough: ${r.even.rough.toFixed(3)}`);
    assert.ok(r.both.rough < 0.08 && r.both.rough < r.even.rough / 3, `with the lobe's samples it is not: ${r.both.rough.toFixed(3)} against ${r.even.rough.toFixed(3)}`);
  }
  // from behind the lamp, where the pilot sits, nothing is taken and nothing changes
  const behind = look(-1, 0.5, 0, 12);
  assert.ok(behind.off > LOBE.reach);
  assert.deepEqual(behind.both.v, behind.even.v);
  // and either side of the reach the light is the same
  for (const delta of [0.8, 0.78]) { const r = look(delta, 1, 0, 0.7); near(r.both.mean, 1, 0.005); assert.ok(r.both.rough <= r.even.rough + 1e-12); }
});

test('under the lamps, bone is the colour of bone and pale mud is grey: sight goes nearly all the way to the colour the water leaves', async () => {
  const { COMPOSITE_FRAG } = await import('../src/shaders.js');
  const main = readFileSync(path.join(DATA, '..', 'src', 'main.js'), 'utf8');
  // one setting, in one place, and the game uses it
  assert.ok(ocean.LAMP_ADAPT >= 0.85 && ocean.LAMP_ADAPT < 1, `nearly, not wholly: ${ocean.LAMP_ADAPT}`);
  assert.ok(main.includes('const lampD = (G.lampAdapt ?? ocean.LAMP_ADAPT) * lampOn * (1 - day) * (rush'));
  assert.ok(!/const LAMP_ADAPT\b/.test(main), 'no second copy to drift');
  // The picture as the game makes it, for one thing in view: lamp light out and back through the water,
  // the fixed lift of red under the lamps, the eye's matrix for the white the lit picture shows, and the
  // guard that keeps red from rising past green. These lines are the game's own:
  for (const line of ['_wb[0] = 1 + 1.25 * k; _wb[1] = 1; _wb[2] = 1 - 0.04 * k;', 'ocean.lampWhite(renderer.litRed, opt.a, _lampWhite);',
    '_white[i] = (sunD > 0 && sunY > 0 ? sunD * _Ed[i] / sunY : 0) + (lampD > 0 ? lampD * _lampWhite[i] * _wb[i] / lampY : 0);', 'ocean.adaptationMatrix(_white, sunD + lampD, _adapt);']) assert.ok(main.includes(line), line);
  for (const line of ['col *= uExposure * uWB;', 'vec3 seen = max(uAdapt * col, vec3(0.0));', 'seen.r = mix(seen.r, min(seen.r, max(col.r, seen.g)), uGuard);']) assert.ok(COMPOSITE_FRAG.includes(line), line);
  const { a, c } = ocean.waterOptics(2891, 1.5), WB = [2.25, 1, 0.96];
  const through = (albedo, path) => albedo.map((v, i) => v * Math.exp(-c[i] * path));
  const sight = (albedo, path, balancedFor, degree) => {
    const lit = through([1, 1, 1], balancedFor), lw = ocean.lampWhite(lit[0] / (lit[0] + lit[1] + lit[2]), a, []);
    const lampY = 0.2126 * lw[0] * WB[0] + 0.7152 * lw[1] * WB[1] + 0.0722 * lw[2] * WB[2];
    const M = ocean.adaptationMatrix(lw.map((v, i) => degree * v * WB[i] / lampY), degree);
    const col = through(albedo, path).map((v, i) => v * WB[i]);
    const seen = [0, 1, 2].map((r) => Math.max(0, M[r * 3] * col[0] + M[r * 3 + 1] * col[1] + M[r * 3 + 2] * col[2]));
    seen[0] = Math.min(seen[0], Math.max(col[0], seen[1]));
    return { red: seen[0] / seen[1], blue: seen[2] / seen[1] };
  };
  const lin = (hex) => [hex >> 16, (hex >> 8) & 255, hex & 255].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  const bone = lin(0xd9cfae), white = [1, 1, 1], D = ocean.LAMP_ADAPT;
  // the lit part of the picture is 2.5 to 4 m away: lamp light has made a round trip of 5 to 8 m
  for (const trip of [5, 6, 8]) {
    // left alone, a white thing at that distance is blue-green: most of its red is gone
    const raw = sight(white, trip, trip, 0);
    assert.ok(raw.red < 0.55, `untouched, white after ${trip} m has ${raw.red.toFixed(2)} of its red`);
    // with the eye settled it is all but grey
    const w = sight(white, trip, trip, D);
    assert.ok(w.red >= 0.88 && w.red <= 1.0001 && Math.abs(w.blue - 1) < 0.06, `white after ${trip} m: red ${w.red.toFixed(2)}, blue ${w.blue.toFixed(2)}`);
    // (the old six tenths left it a third short of its red)
    assert.ok(sight(white, trip, trip, 0.6).red < 0.82);
    // bone a little nearer or further than that is cream: as much red as green, and less blue. Never green.
    for (const at of [trip - 1, trip, trip + 0.5]) {
      const b = sight(bone, at, trip, D);
      assert.ok(b.red >= 0.89 && b.red <= 1.0001 && b.blue < 0.8, `bone at ${at} m in a picture balanced for ${trip}: red ${b.red.toFixed(2)}, blue ${b.blue.toFixed(2)}`);
    }
    // what is well beyond the lit ground keeps the water's colour: one distance can be balanced, not all
    const far = sight(white, trip + 6, trip, D);
    assert.ok(far.red < 0.8 && far.blue > 1.05, `white ${trip + 6} m off: red ${far.red.toFixed(2)}, blue ${far.blue.toFixed(2)}`);
    // and nothing is painted pink: a red thing stays red, and a white thing close by turns a little warm at most
    const redThing = [0.7, 0.05, 0.04];
    assert.ok(sight(redThing, 4, trip, D).red > 5);
    const near = sight(white, 3, trip, D);
    assert.ok(near.red >= 0.95 && near.red <= 1.16 && near.blue >= 0.9, `white 1.5 m off: red ${near.red.toFixed(2)}, blue ${near.blue.toFixed(2)}`);
  }
});

test('an empty clam shell lies on the mud that is drawn: hollow up it shows its whole hollow, not a ring of rim with mud in it', async () => {
  const { Terrain, facet, FACET, CHUNK } = await import('../src/terrain.js');
  // rumpled mud on a slope, like the canyon wall the seeps are on
  const height = (x, z) => -900 + 0.35 * x - 0.2 * z + 0.04 * Math.sin(x * 7.1) * Math.cos(z * 5.3) + 0.015 * Math.sin(x * 23 + z * 17);
  const sb = { height, sample: (x, z) => ({ h: height(x, z), rock: 0 }) };
  assert.ok(Math.abs(FACET - 1 / 3) < 1e-12, 'the near seabed is drawn in facets a third of a metre across');

  // facet() is the drawn mesh: build a real chunk and compare inside its triangles
  const gen = Terrain.prototype.build.call({ seabed: sb, material: undefined }, 0, 0, 0);
  let step = gen.next(); while (!step.done) step = gen.next();
  const mesh = step.value, pos = mesh.geometry.attributes.position, idx = mesh.geometry.index, res = Math.round(CHUNK / FACET);
  const r = rng(93), corner = (k) => [pos.getX(k) + mesh.position.x, pos.getY(k) + mesh.position.y, pos.getZ(k) + mesh.position.z];
  let worst = 0, apart = 0;
  for (let n = 0; n < 400; n++) {
    const t = Math.floor(r() * res * res * 2) * 3;       // the first res * res * 2 triangles are the seabed, the rest its skirts
    const [A, B, Cc] = [corner(idx.getX(t)), corner(idx.getX(t + 1)), corner(idx.getX(t + 2))];
    let u = 0.05 + r() * 0.9, v = 0.05 + r() * 0.9; if (u + v > 0.95) { u = 0.95 - u * 0.9; v = 0.95 - v * 0.9; if (u + v > 0.95) { u *= 0.5; v *= 0.5; } }
    const x = A[0] + u * (B[0] - A[0]) + v * (Cc[0] - A[0]), z = A[2] + u * (B[2] - A[2]) + v * (Cc[2] - A[2]), y = A[1] + u * (B[1] - A[1]) + v * (Cc[1] - A[1]);
    const f = facet(sb, x, z);
    worst = Math.max(worst, Math.abs(f.h - y)); apart = Math.max(apart, Math.abs(height(x, z) - y));
    // and it faces the way the triangle faces
    const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [Cc[0] - A[0], Cc[1] - A[1], Cc[2] - A[2]];
    assert.ok(Math.abs(f.nx * e1[0] + f.ny * e1[1] + f.nz * e1[2]) < 2e-4 && Math.abs(f.nx * e2[0] + f.ny * e2[1] + f.nz * e2[2]) < 2e-4, 'square to the facet');
    assert.ok(f.ny > 0 && Math.abs(Math.hypot(f.nx, f.ny, f.nz) - 1) < 1e-9);
  }
  assert.ok(worst < 3e-4, `facet() is the drawn seabed to a third of a millimetre: ${worst}`);
  assert.ok(apart > 0.01, `while the worked-out height stands more than a centimetre off it in places: ${apart}`);

  // an empty valve: one shell, its hollow deeper than the 11 mm it used to be lifted by
  const shape = clamShell().attributes.position, deep = Math.max(...Array.from({ length: shape.count }, (_, i) => shape.getX(i)));
  assert.ok(deep > CLAM.halfWidth && deep < CLAM.halfWidth * 1.15 && deep > 0.011 + 0.004, `hollow ${deep} m deep`);
  assert.ok(Array.from({ length: shape.count }, (_, i) => i).some((i) => Math.abs(shape.getX(i) - CLAM.halfWidth) < 1e-6 && Math.abs(shape.getY(i) - CLAM_CROWN[0]) < 1e-6 && Math.abs(shape.getZ(i) - CLAM_CROWN[1]) < 1e-6), 'the crown is where CLAM_CROWN says');
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), sc3 = new THREE.Vector3(), out = new THREE.Vector3();
  let rocked = 0;
  for (let n = 0; n < 300; n++) {
    const px = 2 + r() * 20, pz = 2 + r() * 20, sc = 0.6 + r() * 0.7, hollowUp = n % 2 === 0;
    const rock = r() - 0.5, roll = r() - 0.5;
    restValve(sb, shape, px, pz, sc, hollowUp, rock, r(), roll, m);
    const f = facet(sb, px, pz), off = (v) => (v.x - px) * f.nx + (v.y - f.h) * f.ny + (v.z - pz) * f.nz;      // height above the facet, square to it
    m.decompose(p, q, sc3);
    assert.ok(Math.abs(sc3.x - sc) < 1e-6 && Math.abs(sc3.y - sc) < 1e-6 && Math.abs(sc3.z - sc) < 1e-6);
    const face = out.set(1, 0, 0).applyQuaternion(q), up = face.x * f.nx + face.y * f.ny + face.z * f.nz;      // which way the outer face points
    let low = Infinity, high = -Infinity;
    for (let i = 0; i < shape.count; i++) { const d = off(out.fromBufferAttribute(shape, i).applyMatrix4(m)); low = Math.min(low, d); high = Math.max(high, d); }
    if (hollowUp) {
      assert.ok(up < -0.98, 'the round of its back is down');
      assert.ok(Math.abs(low - VALVE_REST.clear) < 2e-6, `it rests a hair clear of the mud on its lowest point, however it is rocked: ${low}`);
      assert.ok(high > low + deep * sc * 0.95, 'and the rim stands a hollow\'s depth above that');
      if (Math.abs(rock) > 0.3 || Math.abs(roll) > 0.3) rocked++;
    } else {
      assert.ok(up > 0.9, 'the round of its back is up');
      assert.ok(Math.abs(off(p) + VALVE_REST.sunk * sc) < 1e-6, 'its rim pressed a little way into the mud');
      assert.ok(low < 0 && high > deep * sc * 0.7 && high < deep * sc + 0.02, `the dome stands up off the mud: ${low} to ${high}`);
    }
  }
  assert.ok(rocked > 40, 'well rocked ones among them');
  assert.ok(VALVE_REST.clear > 0 && VALVE_REST.clear <= 0.001 && VALVE_REST.rockUp <= 0.3);

  // the seep sets its shells by it, and the look of the hollow no longer depends on the faces it is made of
  const src = readFileSync(path.join(DATA, '..', 'src', 'targets.js'), 'utf8');
  const seep = src.slice(src.indexOf('  seep() {'), src.indexOf('  seep() {') + 7000);
  assert.match(seep, /dead\.push\(restValve\(sb, valve\.attributes\.position, px, pz, sc, hollowUp, rc\(\) - 0\.5, rc\(\), rc\(\) - 0\.5\)\)/);
  assert.match(seep, /live\.push\(new THREE\.Matrix4\(\)\.compose\(_p\.set\(px, facet\(sb, px, pz, _f\)\.h, pz\)/, 'the living are dug into the drawn mud too');
  assert.ok(!/hollowUp \? 0\.011/.test(src), 'no fixed lift');
  const look = src.slice(src.indexOf('const shellLook = (empty) => {'), src.indexOf('// How an empty valve lies on the mud'));
  assert.match(look, /\.replace\('#include <shadowmap_vertex>', `\$\{empty \? `#ifdef USE_INSTANCING\s+transformedNormal = normalize\(mat3\(viewMatrix\) \* aGround\);/, 'an empty valve\'s shadow is looked up off the mud, not through its own back');
  assert.match(look, /float shFloor = length\(\(vShellP\.yz - vec2\(\$\{\(C\.CLAM_CROWN\[0\]\)\.toFixed\(5\)\}, \$\{\(C\.CLAM_CROWN\[1\]\)\.toFixed\(5\)\}\)\) \/ vec2\(/, 'silt lies by where the floor of the hollow is');
  assert.ok(!/smoothstep\(0\.34, 0\.08, shR/.test(look), 'not by the few flat faces');
});


test('what can be photographed says how big it is: the wreck\'s shells by their own models, the tube worms as tangles, and each animal on the mud by its outline', async () => {
  const { scallop, whelk, osedax } = await import('../src/creatures.js');
  const { Life } = await import('../src/life.js');
  const { findSubject } = await import('../src/mission.js');
  const reach = (geo) => { const p = geo.getAttribute('position'); let m = 0; for (let i = 0; i < p.count; i++) m = Math.max(m, Math.hypot(p.getX(i), p.getZ(i))); return m; };
  // a shell's size on the list is its model's: how far it reaches from its middle, flat on the steel
  near(reach(scallop()), SHELL.scallop, 0.0015, 'scallop:'); near(reach(whelk()), SHELL.whelk, 0.0015, 'whelk:'); near(reach(osedax(4)), SHELL.osedax, 0.0015, 'bone worm:');
  const src = readFileSync(path.join(SRC, 'targets.js'), 'utf8');
  assert.match(src, /onBox\(scallops, 70, 0\.3, SHELL\.scallop\); onBox\(whelks, 34, 0\.75, SHELL\.whelk\);/, 'the room a shell is given on the steel is the same figure');
  // a bone worm stands up off the bone: its middle is up its stalk (the sites as they are built are asked below)
  { const g = osedax(4); g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()); assert.ok(c.y > 0.015 && c.y > 4 * Math.hypot(c.x, c.z) * 0.5, `the worm's middle is up its stalk: ${c.toArray()}`); }
  // the tube worms listed are the tangles, each by its own cluster's reach: a lone worm is not what a camera comes for
  assert.equal(TANGLE, 5, 'five or more is a tangle');
  assert.ok(WORM_CLUSTERS.some(([count]) => count >= TANGLE) && WORM_CLUSTERS.some(([count]) => count < TANGLE));
  assert.ok(WORM_CLUSTERS.filter(([count]) => count >= TANGLE).reduce((a, c) => a + c[2], 0) >= 40, 'no fewer are listed than were');
  for (const [count, seed] of WORM_CLUSTERS) if (count >= TANGLE) assert.ok(reach(tubeWorm(seed, count)) > 0.06, `a tangle of ${count} is worth a picture`);
  const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  cam.lookAt(0, 0, -3); cam.updateMatrixWorld(true);
  const wreck = (s) => ({ each(fn) { fn(s.id, s.x, s.y, s.z, s.r, s); } }), none = { each() {} };
  const hit = findSubject(cam, none, wreck({ id: 'scallop', x: 0, y: 0, z: -3, r: 0.15, size: 0.03 }));
  assert.equal(hit.id, 'scallop'); assert.equal(hit.r, 0.15); assert.equal(hit.size, 0.03, 'the long dive\'s camera is told the size too');
  assert.equal(findSubject(cam, { each(fn) { fn('crab', 0, 0, -3, 0.3); } }, none).size, undefined);
  assert.equal(findSubject(cam, { each(fn) { fn('crab', 0, 0, -3, 0.3, { m: 1 }); } }, none).size, undefined);

  // on the mud: each kind's outline is its own model's, at the size it was set down, and its middle is inside it
  // (level ground in stripes of rock and mud, so that what lives on either is set down)
  const bed = (deep) => ({ _o: {}, sample(x) { const o = this._o; o.h = -deep; o.rock = Math.floor(x / 16) % 2 ? 1 : 0; o.slope = 0; return o; }, height() { return -deep; }, normal(x, z, out) { out[0] = 0; out[1] = 1; out[2] = 0; return out; } });
  const kinds = new Map();
  for (const [site, deep] of [['wall', 900], ['container', 1260]]) {
    const life = new Life(new THREE.Scene(), new THREE.Scene(), bed(deep), { id: site, lon: -122 }, { main: { x: 900, z: 900 }, blocked: () => false });
    for (let cx = -2; cx < 2; cx++) for (let cz = -2; cz < 2; cz++) life.addChunk({ cx, cz, key: `${cx},${cz}` });
    let listed = 0;
    life.each((id, x, y, z, r, it) => {
      listed++;
      assert.ok(it && it.id === id && it.r === r, 'the record is handed over with it');
      const b = life.benthic[it.di], bb = b.mesh.geometry.boundingBox, sc = r / b.def.radius, o = life.outline(it);
      near(o.box[0], Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) * sc, 1e-9, `${id} across:`);
      near(o.box[1], (bb.max.y - bb.min.y) * sc, 1e-9, `${id} tall:`);
      assert.ok(Math.hypot(o.mid[0] - x, o.mid[2] - z) <= o.box[0] / 2 + 1e-9, `${id}: its middle is over where it is listed`);
      assert.ok(o.mid[1] > y - 0.05 - o.box[1] * 0.2 && o.mid[1] < y - 0.05 + o.box[1], `${id}: and between the mud and its top (${o.mid[1] - y})`);
      near(Math.hypot(...o.up), 1, 1e-9); near(o.up[1], 1, 1e-9, `${id}: on level ground its top points up:`);
      if (!kinds.has(id)) kinds.set(id, o);
    });
    assert.ok(listed > 50);
    assert.equal(life.outline(null), null); assert.equal(life.outline(undefined), null);
    assert.equal(life.outline({ id: 'scallop', x: 0, y: 0, z: 0, r: 0.15, size: 0.03 }), null, 'the wreck\'s own say their size themselves');
  }
  for (const id of ['brittle', 'seapig', 'pompom', 'seapen', 'crab', 'thorny', 'sponge', 'featherstar']) assert.ok(kinds.has(id), `${id} was set down and asked`);
  // on a slope, what lies on the ground leans with it (its top points out from the rock), and what stands upright nearly does not
  {
    const tilt = { _o: {}, sample(x) { const o = this._o; o.h = -900 + x * 0.75; o.rock = Math.floor(x / 16) % 2 ? 1 : 0; o.slope = 0.75; return o; }, height(x, z) { return this.sample(x, z).h; }, normal(x, z, out) { out[0] = -0.6; out[1] = 0.8; out[2] = 0; return out; } };
    const life = new Life(new THREE.Scene(), new THREE.Scene(), tilt, { id: 'wall', lon: -122 }, { main: { x: 900, z: 900 }, blocked: () => false });
    for (let cx = -2; cx < 2; cx++) for (let cz = -2; cz < 2; cz++) life.addChunk({ cx, cz, key: `${cx},${cz}` });
    const ups = {};
    life.each((id, x, y, z, r, it) => { if (!ups[id]) ups[id] = life.outline(it).up; });
    assert.ok(ups.crab && ups.seapen, 'a crab and a sea pen are on the slope');
    near(ups.crab[0], -0.6, 1e-6); near(ups.crab[1], 0.8, 1e-6); near(ups.crab[2], 0, 1e-6);
    assert.ok(ups.seapen[1] > 0.97, `a sea pen stands nearly straight: ${ups.seapen}`);
  }
  // a sea pen stands three times as tall as it is wide; a brittle star lies flat
  assert.ok(kinds.get('seapen').box[1] > 2.5 * kinds.get('seapen').box[0]);
  assert.ok(kinds.get('brittle').box[1] < 0.1 * kinds.get('brittle').box[0]);
});

// The sites as they are built. (The box paints its markings on a canvas: a stand-in that takes the calls and draws nothing.)
const levelBed = (deep) => ({ height() { return -deep; }, normal(x, z, out) { out[0] = 0; out[1] = 1; out[2] = 0; return out; }, sample() { return { h: -deep, rock: 0, slope: 0 }; } });
function builtSite(id, deep) {
  const had = globalThis.document, hadImage = globalThis.ImageData;
  const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
  globalThis.ImageData = class { constructor(data, w, h) { this.data = data; this.width = w; this.height = h; } };
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
  try { return new Targets(new THREE.Scene(), levelBed(deep), { id, lon: -122 }); } finally { globalThis.document = had; globalThis.ImageData = hadImage; }
}
const listedBy = (t) => { const by = {}; t.each((id, x, y, z, r, s) => { assert.ok(s && s.id === id && s.x === x && s.y === y && s.z === z && s.r === r, 'the record is handed over with it'); (by[id] ||= []).push(s); }); return by; };
// every small thing's mesh is hung at the site's depth, and what the graphics card is told of each (to seven figures)
// is where it is to a few thousandths of a millimetre. Told as depths, they would be out by a tenth of a millimetre.
function hungAtDepth(t, deep) {
  const M = new THREE.Matrix4(), hung = [];
  let n = 0;
  t.group.traverse((m) => {
    if (!m.isInstancedMesh) return;
    if (m.parent !== t.group) { assert.equal(m.position.y, 0, 'a thing placed in a frame of its own is left there'); return; }
    assert.deepEqual(m.position.toArray(), [0, -deep, 0]);
    for (let i = 0; i < m.count; i++, n++) { m.getMatrixAt(i, M); assert.ok(Math.abs(M.elements[13]) < 6, `a few metres from the site's depth at most: ${M.elements[13]}`); }
    hung.push(m);
  });
  assert.equal(t.deep, -deep);
  return { hung, n, where(mesh, i) { mesh.getMatrixAt(i, M); return [M.elements[12], M.elements[13] + t.deep, M.elements[14]]; } };
}

test('the whale fall as it is built: every bone worm listed is its own worm, on the bones, its middle up its own stalk, and told to the graphics card from the site\'s depth', () => {
  const deep = 2891, t = builtSite('whalefall', deep);
  const worms = listedBy(t).osedax;
  assert.ok(worms.length > 100);
  assert.equal(new Set(worms.map((w) => `${w.x},${w.y},${w.z}`)).size, worms.length, 'no worm is listed twice');
  for (const w of worms) {
    assert.ok(w.y > -deep - 0.6 && w.y < -deep + 1.6, `on the skeleton, not ${w.y + deep} m off the mud`);
    assert.ok(Math.hypot(w.x, w.z) < 9, 'and within the whale');
    assert.ok(w.size >= SHELL.osedax * 0.6 - 1e-9 && w.size <= SHELL.osedax * 1.9 + 1e-9, `as big as it was set down: ${w.size}`);
    const off = Math.hypot(w.mid[0] - w.x, w.mid[1] - w.y, w.mid[2] - w.z);
    assert.ok(off > 0.3 * w.size && off < 1.1 * w.size, `its middle is up its stalk, within its own reach: ${off / w.size}`);
  }
  const { hung, where } = hungAtDepth(t, deep);
  assert.equal(hung.length, 1); assert.ok(hung[0].count > 6 * (worms.length - 1));
  let worst = 0;
  worms.forEach((w, k) => { const at = where(hung[0], k * 6); worst = Math.max(worst, Math.abs(at[0] - w.x), Math.abs(at[1] - w.y), Math.abs(at[2] - w.z)); });      // one worm in six is listed
  assert.ok(worst < 5e-6, `where the card is told a worm is, against where it is: ${worst} m`);
});

test('an animal that moves is drawn where it has gone: the right one of its kind, and still there when the drawing is made up again; and a worm knows its neighbours', async () => {
  const { Life } = await import('../src/life.js');
  const life = new Life(new THREE.Scene(), new THREE.Scene(), levelBed(1200), { id: 'container', lon: -122 }, { main: { x: 900, z: 900 }, blocked: () => false }), M = new THREE.Matrix4();
  for (let cx = -1; cx <= 0; cx++) for (let cz = -1; cz <= 0; cz++) life.addChunk({ key: cx + ',' + cz, cx, cz });
  life.rebuild(0, 0);
  const all = [...life.chunks.values()].flat(), crabs = all.filter((it) => it.id === 'thorny' && it.ix >= 0), far = all.find((it) => it.ix < 0); assert.ok(crabs.length > 1 && far);
  const it = crabs[1], mesh = life.benthic[it.di].mesh, other = crabs[0], drawn = (q) => { mesh.getMatrixAt(q.ix, M); return [M.elements[12], M.elements[14]]; }, still = drawn(other);
  it.m.elements[12] += 1.5; it.x += 1.5; life.put(it);
  near(drawn(it)[0], it.m.elements[12], 1e-5); assert.deepEqual(drawn(other), still, 'and no other');
  life.rebuild(1, 1); near(drawn(it)[0], it.m.elements[12], 1e-5, 'made up again:');
  const version = life.benthic[far.di].mesh.instanceMatrix.version; life.rebuild(0, 0); far.ix = -1; const v2 = life.benthic[far.di].mesh.instanceMatrix.version; life.put(far); assert.equal(life.benthic[far.di].mesh.instanceMatrix.version, v2, 'one too far off to be drawn is left be'); assert.ok(v2 > version);
  const stone = all.find((q) => q.id === 'boulder'); assert.ok(stone); assert.ok(life.stones(stone.x, stone.z, 0.1).some(([x, z, k]) => x === stone.x && z === stone.z && k > 0)); assert.equal(life.stones(stone.x + 500, stone.z, 1).length, 0);

  const t = builtSite('whalefall', 2891), worms = listedBy(t).osedax, w = worms[4], kin = t.kin(w, 0.45);
  assert.equal(kin[0], w); assert.ok(kin.length > 3, 'nine to a spot: ' + kin.length); assert.equal(new Set(kin.map((q) => q.ix)).size, kin.length, 'itself once');
  assert.ok(kin.every((q) => Math.hypot(q.x - w.x, q.y - w.y, q.z - w.z) < 0.45));
  w.m.elements[13] += 0.2; t.put(w); w.mesh.getMatrixAt(w.ix, M); near(M.elements[13] + t.deep, w.m.elements[13], 1e-4);
  // and every worm of them is rooted on bone: none stands in the water beside it
  const bone = t.group.children.find((c) => c.isMesh && !c.isInstancedMesh && c.geometry.attributes.position.count > 5000), inv = bone.matrixWorld.clone().invert(), p = new THREE.Vector3(); w.m.elements[13] -= 0.2;
  let worst = 0; for (const q of t.worms) { p.setFromMatrixPosition(q.m).applyMatrix4(inv); worst = Math.max(worst, rootOn(nearBone(bone.geometry, p.x, p.y, p.z, 0.05), p.clone())); }
  assert.ok(worst < 0.0101, 'the worst of them stands off the bone by ' + worst);
});

test('the container as it is built: the tube worms listed are the tangles and nothing else, each shell says the size it was set down at and where its middle is', () => {
  const deep = 1260, t = builtSite('container', deep), by = listedBy(t);
  assert.equal(by.tubeworm.length, WORM_CLUSTERS.filter(([count]) => count >= TANGLE).reduce((a, c) => a + c[2], 0));
  assert.equal(new Set(by.tubeworm.map((w) => `${w.x},${w.y},${w.z}`)).size, by.tubeworm.length, 'each tangle once');
  for (const w of by.tubeworm) assert.ok(w.size > 0.04 && w.size < 0.25 && w.r === 0.25, `a tangle's own reach: ${w.size}`);
  assert.equal(by.scallop.length, 30); assert.equal(by.whelk.length, 20);
  for (const s of by.scallop) assert.ok(s.size >= SHELL.scallop * 0.5 && s.size <= SHELL.scallop * 2 && s.size < s.r && s.r === 0.15, `scallop ${s.size}`);
  for (const s of by.whelk) assert.ok(s.size >= SHELL.whelk * 0.5 && s.size <= SHELL.whelk * 2 && s.size < s.r && s.r === 0.15, `whelk ${s.size}`);
  assert.ok(new Set(by.scallop.map((s) => s.size.toFixed(5))).size > 5, 'and not one size for all of them');
  assert.ok(new Set(by.scallop.map((s) => `${s.x},${s.z}`)).size > 15 && new Set(by.whelk.map((s) => `${s.x},${s.z}`)).size > 8, 'nor one shell listed over and over');
  assert.ok(Math.max(...by.whelk.map((s) => s.size)) > Math.max(...by.scallop.map((s) => s.size)), 'a whelk is the bigger shell');
  // each says where its middle is: within its own reach of where it is listed, and for a whelk, which stands, well off it
  for (const s of [...by.tubeworm, ...by.scallop, ...by.whelk]) {
    const off = Math.hypot(s.mid[0] - s.x, s.mid[1] - s.y, s.mid[2] - s.z);
    assert.ok(off > 0.1 * s.size && off < 0.5 * s.size, `${s.id}: its middle is ${off / s.size} of its reach from where it is listed`);
  }
  for (const s of by.whelk) near(Math.hypot(s.mid[0] - s.x, s.mid[1] - s.y, s.mid[2] - s.z) / s.size, 0.31, 0.03, 'a whelk\'s middle:');
  // their meshes: eleven kinds of tube cluster, the scallops and the whelks at the site's depth; the box's own beams in the box's frame
  const { hung, where } = hungAtDepth(t, deep);
  assert.equal(hung.length, WORM_CLUSTERS.length + 2);
  for (const s of [...by.scallop, ...by.whelk, ...by.tubeworm]) {
    let best = Infinity;
    for (const m of hung) for (let i = 0; i < m.count; i++) { const at = where(m, i); best = Math.min(best, Math.max(Math.abs(at[0] - s.x), Math.abs(at[1] - s.y), Math.abs(at[2] - s.z))); }
    assert.ok(best < 5e-6, `${s.id}: where the card is told it is, against where it is listed: ${best} m`);
  }
  // what a shader reads of where a thing is, it reads in the world and not from the depth its mesh hangs at
  const src = readFileSync(path.join(SRC, 'targets.js'), 'utf8'), lifeSrc = readFileSync(path.join(SRC, 'life.js'), 'utf8');
  assert.match(src, /HUG\.at\.value\.setFromMatrixPosition\(group\.matrixWorld\);\r?\n\s+HUG\.at\.value\.y -= this\.deep;/);
  assert.match(src, /vShellSeed = \(instanceMatrix\[3\]\.xyz \+ vec3\(0\.0, modelMatrix\[3\]\.y, 0\.0\)\) \* 7\.31;/);
  assert.match(lifeSrc, /vRockSeed = fract\(dot\(instanceMatrix\[3\]\.xyz \+ vec3\(0\.0, modelMatrix\[3\]\.y, 0\.0\), vec3\(0\.7310, 0\.3770, 0\.5130\)\)\) \* 40\.0;/);
});

test('the seep and the wall as they are built: their small things hang at the site\'s depth too', () => {
  for (const [id, deep] of [['clamfield', 900], ['wall', 430]]) {
    const t = builtSite(id, deep), { hung, n } = hungAtDepth(t, deep);
    if (id === 'clamfield') { assert.ok(hung.length > 20 && n > 2000, 'the clams, patch by patch'); for (const m of hung) { assert.ok(m.boundingSphere && m.boundingSphere.radius < 20 && Math.abs(m.boundingSphere.center.y) < 3, 'each patch is known by where it lies under its mesh'); } }
  }
});

test('what lies on the seabed is hung at the site\'s depth: the graphics card is told how far each thing is from there, and that is where it is', async () => {
  const { Life } = await import('../src/life.js');
  const deep = 2891;
  const bed = { _o: {}, sample(x) { const o = this._o; o.h = -deep; o.rock = Math.floor(x / 16) % 2 ? 1 : 0; o.slope = 0; return o; }, height() { return -deep; }, normal(x, z, out) { out[0] = 0; out[1] = 1; out[2] = 0; return out; } };
  const life = new Life(new THREE.Scene(), new THREE.Scene(), bed, { id: 'whalefall', lon: -122.4 }, { main: { x: 900, z: 900 }, blocked: () => false });
  for (let cx = -2; cx < 2; cx++) for (let cz = -2; cz < 2; cz++) life.addChunk({ cx, cz, key: `${cx},${cz}` });
  life.rebuild(0, 0);
  assert.equal(life.deep, -deep);
  const all = [...life.chunks.values()].flat(), M = new THREE.Matrix4();
  let n = 0, worst = 0;
  life.benthic.forEach((b, di) => {
    assert.deepEqual(b.mesh.position.toArray(), [0, -deep, 0]);
    const own = all.filter((it) => it.di === di);
    for (let i = 0; i < b.mesh.count; i++, n++) {
      b.mesh.getMatrixAt(i, M);
      const e = M.elements;
      assert.ok(Math.abs(e[13]) < 5, `${b.def.id}: a little way from the site's depth, not ${e[13]}`);
      const it = own.find((o) => Math.abs(o.m.elements[12] - e[12]) < 1e-4 && Math.abs(o.m.elements[14] - e[14]) < 1e-4);
      assert.ok(it, `${b.def.id}: it is one of the things set down`);
      worst = Math.max(worst, Math.abs(e[13] + life.deep - it.m.elements[13]));
      assert.equal(it.m.elements[13] < -deep + 5 && it.m.elements[13] > -deep - 5, true, 'and the record keeps its place in the world');
    }
  });
  assert.ok(n > 100, `things drawn: ${n}`);
  assert.ok(worst < 5e-6, `where the card is told a thing is, against where it is: ${worst} m`);
});

test('findSubject: with more than one thing under the cross-hairs, the size and the middle told are the chosen one\'s own', async () => {
  const { findSubject } = await import('../src/mission.js');
  const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  cam.lookAt(0, 0, -3); cam.updateMatrixWorld(true);
  const none = { each() {} };
  const both = { each(fn) { fn('whelk', 0, 0, -3, 0.15, { size: 0.05, mid: [9, 9, 9] }); fn('scallop', 0, 0, -3, 0.1, { size: 0.03, mid: [0, 0.01, -3] }); fn('whelk', 0.02, 0, -3, 0.15, { size: 0.07 }); } };
  const hit = findSubject(cam, none, both);
  assert.equal(hit.id, 'scallop'); assert.equal(hit.size, 0.03); assert.deepEqual(hit.mid, [0, 0.01, -3]);
  assert.deepEqual([hit.x, hit.y, hit.z], [0, 0, -3], 'and where it is listed, as ever');
  const mixed = { each(fn) { fn('whelk', 0, 0, -3, 0.15, { size: 0.05, mid: [1, 1, 1] }); fn('crab', 0, 0, -3, 0.1, { m: 1 }); } };
  const crab = findSubject(cam, mixed, none);
  assert.equal(crab.id, 'crab'); assert.equal(crab.size, undefined, 'a crab found after a whelk is not given the whelk\'s size'); assert.equal(crab.mid, undefined, 'nor its middle');
});

test('the picture has a budget of pixels whatever the size of the window: a big monitor costs no more to draw than a laptop', async () => {
  const { PIXELS, drawRatio } = await import('../src/camera.js');
  assert.ok(PIXELS >= 1.2e6 && PIXELS <= 2.2e6, 'about a 1080p picture at the most');
  const drawn = (w, h, dpr, most, scale) => { const r = drawRatio(w, h, dpr, most, scale); return w * h * r * r; };
  // a phone and a small window are as sharp as they were (the screen's own pixels, up to the cap)
  assert.equal(drawRatio(390, 844, 3, 1.25), 1.25);
  assert.equal(drawRatio(800, 600, 2, 1.5), 1.5);
  assert.equal(drawRatio(800, 600, 1, 1.5), 1, 'never more pixels than the screen has');
  // a laptop's full window, a 1440p and a 4K monitor: all drawn with the budget, where they were 3.3, 8.3 and 18.7 million
  for (const [w, h] of [[1512, 982], [2560, 1440], [3840, 2160]]) assert.ok(Math.abs(drawn(w, h, 2, 1.5) - PIXELS) < 1, `${w}x${h}`);
  assert.ok(drawn(2560, 1440, 2, 1.5) < 0.2 * 2560 * 1440 * 1.5 * 1.5, 'a 1440p monitor draws less than a fifth of what it did');
  // what the page gives up when frames run slow comes off that, not off the screen's own size
  assert.ok(Math.abs(drawRatio(2560, 1440, 2, 1.5, 0.5) - drawRatio(2560, 1440, 2, 1.5) * 0.5) < 1e-12);
  assert.ok(drawRatio(0, 0, 2, 1.5) <= 1.5 && drawRatio(1512, 982, undefined, 1.5) === 1);
  // the page draws by it, and can be asked for more
  const render = readFileSync(new URL('../src/render.js', import.meta.url), 'utf8'), main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(render, /const pr = drawRatio\(cssW, cssH, window\.devicePixelRatio \|\| 1, this\.maxPixelRatio, this\.scale, this\.maxPixels\);/);
  assert.match(render, /this\.maxPixels = PIXELS;/); assert.match(main, /if \(params\.has\('pixels'\)\) renderer\.maxPixels = /);
});
