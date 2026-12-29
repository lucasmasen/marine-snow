// Marine Snow: a research-submersible dive in Monterey Canyon.
import * as THREE from '../vendor/three.module.js';
import { Renderer } from './render.js';
import { W, installWaterLighting } from './water.js';
import { seabedTexturesLater } from './textures.js';
import { Terrain, terrainMaterial, setStains } from './terrain.js';
import { createSnow } from './snow.js';
import { createBubbles } from './bubbles.js';
import { createSilt } from './silt.js';
import { orbitElevation, flashFor, flashStop, flashFires, flashDue, inDaylight, stillSees, frameStart, frameClear, HAZE, eyeLimit, litReach, printAim, peekTurn } from './camera.js';
import { buildSub } from './submodel.js';
import { buildShip } from './ship.js';
import { loadGrid, Seabed } from './bathy.js';
import { once } from './net.js';
import * as ocean from './ocean.js';
import * as phys from './subphysics.js';
import { SITES, siteById } from './sites.js';
import { SURFACE_VERT, SURFACE_FRAG } from './shaders.js';
import { Life, BED_IN_SIGHT } from './life.js';
import { Targets } from './targets.js';
import { Hud } from './hud.js';
import { Mission, loadLogbook, Clock, CLOCK } from './mission.js';
import { Chart } from './chart.js';
import { Screens } from './screens.js';
import { Audio } from './audio.js';
import { DROP, Drop, dropPoint, loadQuick, saveQuick, easeLens, FRAME } from './drop.js';
import { Rush } from './rush.js';
import { Parade, paradeAt } from './parade.js';
import { DropUi } from './dropui.js';
import { rng } from './noise.js';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('view');
const debugEl = document.getElementById('debug');
const veil = document.getElementById('veil'), veilText = document.getElementById('veil-text');
// The first time the veil is up it has the page's name on it, what there is to do, and snow falling: they are in
// index.html, so they are on the screen before a line of this has been fetched. Once the veil has lifted off the
// water or the chart they are done with, and it only ever says what is being waited for. They are taken off when it
// has faded (0.9 s, style.css); or at once, if the veil is wanted again before that (a dive asked for as the chart
// appears), so that it comes back as what it will be from then on. What is returned takes them off now: a load that
// has failed is not said under an invitation to dive.
function firstShowing(veil, Watch, later, never) {
  let lifted = false, timer = null;
  const plain = () => { never(timer); watch.disconnect(); veil.classList.remove('first'); };
  const watch = new Watch(() => {
    const clear = veil.classList.contains('clear');
    if (clear && !lifted) { lifted = true; timer = later(plain, 1200); }
    else if (!clear && lifted) plain();
  });
  watch.observe(veil, { attributes: true, attributeFilter: ['class'] });
  return plain;
}
const plainVeil = firstShowing(veil, MutationObserver, setTimeout, clearTimeout);
const hud = new Hud(document.getElementById('ui'));
if (params.has('clean')) document.getElementById('ui').style.opacity = '0';      // screenshots without instruments
const screens = new Screens(document.getElementById('overlay'));
const audio = new Audio();
const book = loadLogbook();
const settings = { quality: 'auto', muted: false };
let chart = null;
hud.show(false);
// A phone or a tablet: nothing to fly the full dive with, and a smaller graphics chip to draw it on.
const coarse = typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches;
const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;      // the player has asked for less motion
// The quick dive's own readouts (dropui.js), on a layer of their own over the picture.
const quickUi = new DropUi(document.getElementById('quick'), {
  pause: () => setPaused(true),
  next: (site) => { audio.start(); startDive(site, { quick: true }).catch(fail); },
  again: () => { audio.start(); startDive(G.site, { quick: true }).catch(fail); },
  chart: () => toChart().catch(fail),
  logbook: () => { if (G.state !== 'dive') return; G.paused = true; bookOpen = true; audio.suspend(true); screens.logbook(book, { onClose: shutBook, back: 'Back to the dive' }); },
});
// The logbook opened over a quick dive holds the dive still, and its sound; however it is shut (its button, or
// Esc), the dive goes on.
let bookOpen = false;
function shutBook() { screens.close(); if (bookOpen) { bookOpen = false; G.paused = false; audio.suspend(false); } }
quickUi.show(false);

installWaterLighting();
// Without a 3D drawing surface nothing below can run: say so instead of leaving "Loading" up for ever.
let renderer;
try { renderer = new Renderer(canvas); } catch (err) {
  fail(new Error('this browser would not give the game a 3D drawing surface (WebGL 2). Try another browser, or switch hardware acceleration on.'), true);
  throw err;
}
// A phone's screen has three pixels where a laptop's has one or two, and a fraction of its drawing power. The water
// is soft and dark and the words on the glass are the page's own, drawn sharp whatever this is: so start a phone
// nearer where the frame-rate watch below would take it anyway, instead of making its first seconds the slow ones.
if (coarse) renderer.maxPixelRatio = 1.25;
// (?pixels=4 draws with up to four million pixels, as every big window did before 12/28/2026; the usual budget is in camera.js)
if (params.has('pixels')) renderer.maxPixels = Math.min(12, Math.max(0.2, Number(params.get('pixels')) || 1.6)) * 1e6;
const PERF_STEP = coarse ? 0.2 : 0.12;      // how much sharpness is given up at a time when frames run slow
const scene = new THREE.Scene();
const postScene = new THREE.Scene();
let rush = null;      // what goes past in the quick dive's falls
let parade = null;    // and what swims past while it is down on the seabed
const camera = new THREE.PerspectiveCamera(62, 1, 0.08, 3000);
let baseFov = 62;      // the window's own angle of view, top to bottom: wider for a tall window (resize)
// where the quick dive looks from on the seabed: just ahead of the still camera's housing and a little above it,
// so none of the sub's own gear is in the picture (in the sub's frame: x to starboard, y up, z astern)
const STILL_EYE = new THREE.Vector3(0, 0.12, -0.3), stillEye = new THREE.Vector3();

const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
const sun = new THREE.DirectionalLight(0xffffff, 1);
const SUN_DIR = new THREE.Vector3(0.28, 0.9, 0.33).normalize();
sun.position.copy(SUN_DIR);
// the same sun as it appears from under water, bent toward the vertical by the surface
renderer.water.uniforms.uSunDir.value.copy(SUN_DIR);       // one sun: the glow and shafts under water follow the disc
const SUN_W = new THREE.Vector3(SUN_DIR.x / 1.333, 0, SUN_DIR.z / 1.333);
SUN_W.y = Math.sqrt(1 - SUN_W.x * SUN_W.x - SUN_W.z * SUN_W.z);
// Put the sun at a compass bearing (radians, clockwise from north), keeping its height.
function setSunBearing(az) {
  SUN_DIR.set(0.4328 * Math.sin(az), 0.9, -0.4328 * Math.cos(az)).normalize();
  renderer.water.uniforms.uSunDir.value.copy(SUN_DIR);
  SUN_W.set(SUN_DIR.x / 1.333, 0, SUN_DIR.z / 1.333);
  SUN_W.y = Math.sqrt(1 - SUN_W.x * SUN_W.x - SUN_W.z * SUN_W.z);
}
scene.add(hemi, sun, sun.target);
// Lamp light that comes back up off the lit seabed. The lit patch is ahead of the sub and below it,
// so this reaches the underside and the bow and leaves the stern in the dark. (It used to come from
// straight below on all sides, and from astern the hull shone as if it were lit from the camera.)
const bounceLight = new THREE.DirectionalLight(0xffffff, 1);
scene.add(bounceLight, bounceLight.target);
// Lamp light that the lit water throws back: a soft light from ahead of the sub and a little below, and a
// harder one from the same way for the faces that look straight into it. The shares are HAZE, in camera.js.
const hazeLight = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
const hazeBow = new THREE.DirectionalLight(0xffffff, 1);
scene.add(hazeLight, hazeBow, hazeBow.target);

const surface = new THREE.Mesh(
  new THREE.PlaneGeometry(6000, 6000),
  new THREE.ShaderMaterial({
    vertexShader: SURFACE_VERT, fragmentShader: SURFACE_FRAG,
    uniforms: {
      uTime: W.uTime, uSunDir: { value: SUN_DIR },
      uSkyZenith: { value: new THREE.Vector3(1.6, 3.4, 7.5) }, uSkyHorizon: { value: new THREE.Vector3(7, 9, 11) },
      uGlow: { value: new THREE.Vector3() }, uFade: { value: new THREE.Vector3(1, 1, 1) }, uKd: { value: new THREE.Vector3() },
      uScat: W.uScat, uExt: W.uExt, uColK: { value: new THREE.Vector3() }, uColC: { value: new THREE.Vector3() }, uShow: { value: 1 },
    },
  }));
surface.rotation.x = Math.PI / 2;
surface.frustumCulled = false;
scene.add(surface);

const snow = createSnow(coarse ? 16000 : 30000);      // a phone draws about half the flakes
postScene.add(snow);
const bubbles = createBubbles(snow.material.uniforms.uHull);
postScene.add(bubbles.points);
const silt = createSilt(snow.material.uniforms.uHull);
postScene.add(silt.mesh);

const G = {
  state: 'loading', site: null, seabed: null, terrain: null, sub: null, model: null,
  view: 'pilot', lookYaw: 0, lookPitch: 0, orbitAz: 0.6, orbitEl: 0.18, orbitDist: 9,
  warp: 1, time: 0, paused: false, regional: null, textures: null, terrainMat: null,
  flow: new THREE.Vector3(), flash: 0, fade: 0,
  quick: null, peekYaw: 0, peekPitch: 0,
};
window.__game = G;
G.bubbles = bubbles;
G.silt = silt;
Object.assign(G, { renderer, camera, W, hud, screens, audio, book, settings });

const keys = new Set();
G.keys = keys;
const input = { fwd: 0, side: 0, vert: 0, yaw: 0, pump: 0 };

function current(depth, out) {
  // canyon water sloshes up and down the axis with the tide; weaker and steadier at depth
  const sp = 0.03 + 0.10 * Math.exp(-depth / 260);
  const dir = 1.1 + depth * 0.0021 + Math.sin(G.time * 0.0007) * 0.5;
  out[0] = Math.cos(dir) * sp; out[1] = Math.sin(dir) * sp;
  return out;
}
const env = { heightAt: (x, z) => { const h = G.seabed.height(x, z); return G.targets ? G.targets.top(x, z, h) : h; }, current,
  fend: (x, top, z, reach, out) => (G.ship ? G.ship.fend(x, top, z, reach, out) : null) };

async function boot() {
  resize();
  audio.prepare();      // made now, behind the loading card, so that the first touch only has to set it running
  // The seabed's textures are several seconds of arithmetic: they are set going on a second thread before anything
  // else, and the page does not wait for them unless a dive begins on the seabed (startDive).
  const later = seabedTexturesLater(512, (t) => renderer.gl.initTexture(t));
  G.textures = later.textures; G.texturesReady = later.ready;
  G.terrainMat = terrainMaterial(G.textures);
  requestAnimationFrame(frame);
  const id = params.get('site'), q = params.get('quick');
  // The page opens straight into the water, on a phone and on a computer alike: the quick dive is on the seabed in
  // under a minute, and whoever has just arrived is shown an animal before a chart and a choice. (Till now only a
  // phone did. A computer opened on the chart, and a visitor who took "Dive from the surface" there was eleven
  // minutes above the shallowest seabed and eighty above the deepest.) ?chart asks for the chart, and the pause
  // sheet and the card at the end of a dive both lead to it. ?quick=<site> asks for one dive. (&auto=0 has a quick
  // dive wait at the surface to be swiped, as it does for a player who has asked for less motion: the automated
  // checks use it. &seed=<number> deals the same animals at the same depths every time, so that two versions can be
  // photographed side by side.)
  if (!id && (q !== null ? q !== '0' : !params.has('chart'))) {
    // It does not wait for the chart's survey (see canyon): that is sent for a second and a half after the dive has begun.
    await startDive(quickSite(q), { quick: true });
    setTimeout(() => canyon().catch((err) => console.warn(err)), CHART_AFTER);
    return;
  }
  await canyon();
  makeChart();
  if (id) await startDive(siteById(id), { atBottom: params.get('start') !== 'surface' });
  else await toChart();
}

// The survey of the whole canyon is what the chart is drawn from, and it is the largest thing the page fetches: half
// a megabyte down the wire, against about 70 KB for the survey of one dive site. A quick dive goes straight down
// through the middle of its own site's survey and never reads the canyon's, so a page that opens into one (as every
// phone does) is in the water first and has the canyon's sent after it. The long dive can be flown a long way: it
// is given both before it starts, as it always was.
// CHART_AFTER: milliseconds after a dive the page opened on has begun. The first animal is coming into the window
// by then (unless the dive is waiting at the surface to be swiped), the instruments' lettering has come, and nothing
// else is on the network. Until the survey is in, the chart has to be waited for if it is asked for: this keeps
// that to the first few seconds.
const CHART_AFTER = 1500;
// (asked for once, however many want it at a time; a try that fails is not kept, and the next to want it asks again)
const canyon = once(() => loadGrid('data', 'canyon').then((grid) => {
  G.regional = grid;
  if (G.seabed && !G.seabed.regional) G.seabed.regional = grid;      // the dive under way has it from now on
  return grid;
}));

// The chart is made the first time it is wanted, from the survey that is by then here.
function makeChart() {
  if (chart) return;
  chart = G.chart = new Chart(document.getElementById('chart'), G.regional, {
    sites: SITES, book,
    onDive: (site, atBottom) => { audio.start(); startDive(site, { atBottom }).catch(fail); },
    onQuick: (site) => { audio.start(); startDive(site, { quick: true }).catch(fail); },
    onLogbook: () => screens.logbook(book, { onClose: () => screens.close() }),
  });
}

// Which quick dive to open on: the one asked for, else the one after the last one finished, else the shallowest.
function quickSite(id) {
  const by = (k) => SITES.find((s) => s.id === k);
  return by(id) || by(loadQuick().next) || [...SITES].sort((a, b) => a.targetDepth - b.targetDepth)[0];
}

// Whoever is waiting for the chart's survey so that the chart can be opened: nobody, nearly always.
let chartWait = null;
async function toChart() {
  if (!chart && !G.regional) {
    // From a dive the page opened on, before the chart's survey has come (it was sent for a moment into that dive,
    // and is sent for again now if that try failed). The wait is said. If the survey cannot be had, the screen the
    // chart was asked from is given back. And if the player has meanwhile gone back to the dive or on to another
    // (the keyboard still works behind the veil), the chart is let go: they are left where they went.
    const mine = chartWait = {};
    veilText.textContent = 'Unrolling the chart';
    veil.classList.remove('clear');
    let lost = null;
    try { await canyon(); } catch (err) { lost = err; }
    if (chartWait !== mine) return;      // let go meanwhile (setPaused, startDive), or asked for again
    chartWait = null;
    if (lost) {
      console.error(lost);
      veilText.textContent = 'The chart would not load. Check your connection and try again.';
      // (with no screen under it the message stays; and it is not lifted off a dive or a chart that is by then loading)
      setTimeout(() => { if (G.state !== 'loading' && !chartWait) veil.classList.add('clear'); }, 2600);
      return;
    }
  }
  makeChart();
  G.state = 'chart';
  G.quick = null; G.glimpse = null; G.paused = false; G.view = 'pilot'; G.fade = 0;
  quickUi.show(false);
  renderer.adaptRate = 1;
  camera.fov = baseFov; camera.updateProjectionMatrix();
  screens.close();
  hud.show(false);
  audio.suspend(true);
  chart.show();
  veil.classList.add('clear');
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (G.state === 'chart') chart.draw(); });
}

const gridCache = new Map();
async function startDive(site, opts = {}) {
  const from = G.state;
  chartWait = null; G.glimpse = null;      // (a chart being waited for is let go: this dive is what is wanted now)
  G.state = 'loading';
  veilText.textContent = 'Sealing the hatch';
  veil.classList.remove('clear');
  screens.close();
  await new Promise((r) => setTimeout(r, 60));
  // a site's survey is loaded once: diving it again must not depend on the network still being there
  let local = gridCache.get(site.grid);
  // (nothing of the last dive or of the chart has been taken down yet: if a survey cannot be had, fail gives back
  // the screen this dive was asked from)
  try {
    if (!local) local = await loadGrid('data', site.grid);
    // The long dive can be flown a long way, past the edge of its own site's survey: it is never begun without the
    // canyon's, however it was come to.
    if (!opts.quick && !G.regional) await canyon();
  } catch (err) { err.from = from; throw err; }
  gridCache.set(site.grid, local);
  // a dive that begins on the seabed needs the seabed's look before its first frame; one from the surface will
  // have it long before there is a seabed to see
  if (opts.atBottom) await G.texturesReady;
  if (G.terrain) G.terrain.dispose();
  if (G.life) G.life.dispose();
  if (G.targets) G.targets.dispose();
  if (G.model) scene.remove(G.model.root);
  G.site = site; G.atBottom = !!opts.atBottom;
  G.seabed = new Seabed(G.regional, local, site.lon, site.lat, 11 + SITES.indexOf(site) * 7);
  G.terrain = new Terrain(scene, G.seabed, G.terrainMat);
  G.targets = new Targets(scene, G.seabed, site);
  setStains(G.targets.stains);
  G.life = new Life(scene, postScene, G.seabed, site, G.targets);
  // how high the thing on the seabed stands: from far enough above that, it is not drawn (see tick)
  G.targetsTop = Infinity;
  try { G.targets.group.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(G.targets.group); if (!box.isEmpty()) G.targetsTop = box.max.y; } catch (err) { console.warn(err); }
  G.terrain.onAdd = (c) => G.life.addChunk(c);
  G.terrain.onRemove = (c) => G.life.removeChunk(c);
  const quick = !!opts.quick;
  let sx = site.start.dx, sz = site.start.dz;
  let heading = Math.atan2(-sx, sz);       // face the target
  // the quick dive goes straight down: it starts over the spot where it will land, a little short of the target
  if (quick) { const at = dropPoint(site, G.targets.main); sx = at.x; sz = at.z; heading = at.yaw; }
  setSunBearing(heading + 0.61);              // the sun ahead and to starboard, so its shafts cross the first view under water
  const s = G.sub = phys.createSub(sx, sz, heading);
  bubbles.clear();
  silt.clear();
  if (opts.atBottom) {
    s.mbt = 0; s.mbtTarget = 0; s.descentWeights = 0;
    s.y = G.seabed.height(sx, sz) + phys.SUB.skid + 3.2;
    s.vb = phys.SUB.trimVb;
    // trim to neutral at this depth
    for (let i = 0; i < 40; i++) s.vb = Math.min(phys.SUB.vbCapacity, Math.max(0, s.vb + phys.netBuoyancyKg(s)));
    s.hover = true; s.hoverY = s.y;
  } else {
    // Ballasted before launch for this dive: with the descent weights gone at the bottom, the sub
    // should be a few kilograms heavy, so it settles instead of floating back up.
    phys.ballastFor(s, site.targetDepth);
    s.lights = 0;
  }
  if (!G.model) G.model = buildSub({ lean: coarse });          // the same sub every dive: built once, so nothing piles up in memory
  renderer.lamps = G.model.casters;
  G.model._level = 0; G.model.lampLevel = 0; G.model.warmFrames = 3;
  scene.add(G.model.root);
  if (!G.ship) { G.ship = buildShip(); scene.add(G.ship.root); }      // one ship, like the sub
  // (the quick dive leaves her astern: ahead, her hull would be the pale shape behind the first animal's picture)
  G.ship.launch(sx, sz, quick ? heading + Math.PI : heading);
  G.ship.follow(s.x, phys.depthOf(s), s.z);
  G.terrain.prime(s.x, s.z);
  G.weightT = null;
  G.warp = 1; G.clock = new Clock(!calm); G.paused = false; G.view = 'pilot'; G.lookYaw = 0; G.lookPitch = opts.atBottom ? -0.2 : 0; G.endT = 0; G.shot = false;
  hud.setSite(site, -G.seabed.height(0, 0));
  // on the quick dive the ship's radio and the task list are not on the glass, so their sounds are left out too
  G.mission = new Mission({ site, hud, sub: s, targets: G.targets, life: G.life, seabed: G.seabed, atBottom: !!opts.atBottom, book, audio: quick ? null : audio });
  G.peekYaw = G.peekPitch = 0; G.fade = 0;
  camera.fov = baseFov; camera.updateProjectionMatrix();
  if (parade) parade.dispose();
  if (rush) rush.dispose();
  rush = quick ? new Rush(scene, { calm, audio, post: postScene }) : null;
  parade = quick && paradeAt(site.id) ? new Parade(scene, paradeAt(site.id), { solid: env.heightAt, calm, audio, shake }) : null;
  G.quick = quick ? new Drop({ silt, groundAt, rush, parade, site, sub: s, seabed: G.seabed, life: G.life, targets: G.targets, mission: G.mission, camera, audio, env, ui: quickUi, book, shake, onEnd: endQuick, still: stillEye.copy(G.model.still).add(STILL_EYE), calm, auto: !calm && params.get('auto') !== '0', frenzy: params.get('frenzy') !== '0', hidden: behindGear, rand: params.has('seed') ? rng(Number(params.get('seed')) || 1) : undefined }) : null;
  // the animals this dive starts among are built behind the veil, and their program compiled with the rest below:
  // on the quick dive every one it will stop at, so no fall waits on a shape being made; on the long dive the
  // first kind that lives where it begins
  G.life.ready(G.quick ? G.quick.stops.filter((st) => st.kind === 'swim' || st.kind === 'glow').map((st) => st.id) : G.life.mix(Math.max(3, phys.depthOf(s))).slice(0, 1).map((m) => m[0]));
  if (rush) rush.ready([...new Set(G.quick.passing.flat().map((e) => e.as || e.id).concat(G.quick.visitor || [], Object.values(G.quick.looms)))]);
  if (chart) chart.hide();
  hud.show(!quick);
  quickUi.show(quick);
  if (!quick) hud.drawStrip();
  audio.suspend(false);
  G.state = 'dive';
  renderer.exposure = opts.atBottom ? 6 : 0.02;
  renderer.adaptRate = quick ? 3 : 1;      // the eye has two seconds, not two minutes, to follow the light down
  // build the shaders for lamps on and lamps off now, so the lamp switch never stalls the picture
  try { for (const on of [true, false]) { G.model.showLamps(on); renderer.warm(scene, camera, postScene); } } catch (err) { console.warn(err); }
  requestAnimationFrame(() => veil.classList.add('clear'));
}

function setPaused(p) {
  if (G.state !== 'dive') return;
  G.paused = p;
  if (!p && chartWait) { chartWait = null; veil.classList.add('clear'); }      // gone back to the dive while the chart was coming: the chart is let go, and its veil lifted
  audio.suspend(p);
  hud.show(!p && !G.quick);      // left up, the instruments show through the pause sheet and tangle with its text
  quickUi.show(!p && !!G.quick);
  if (!p) { screens.close(); return; }
  screens.pause({
    site: G.site, depth: phys.depthOf(G.sub), settings, quick: !!G.quick,
    onResume: () => setPaused(false),
    onEnd: () => { if (G.quick) { setPaused(false); G.quick.finish(); } else showReport(true); },
    onChart: () => toChart().catch(fail),
    onSetting: (k, v) => {
      settings[k] = v;
      if (k === 'muted') audio.setMuted(v);
      if (k === 'quality') { renderer.scale = v === 'half' ? 0.6 : 1; resize(); }
    },
  });
}

function showReport(early) {
  if (G.state !== 'dive') return;
  const r = G.mission.report(early);
  G.state = 'report'; G.paused = false;
  hud.show(false);
  audio.suspend(true);
  screens.report(r, { onChart: () => toChart().catch(fail), onAgain: () => startDive(G.site, { atBottom: G.atBottom }).catch(fail) });
}

// A buzz in the hand, where the phone has one to give (Android; an iPhone's browser has none).
function shake(pattern) {
  try { if (!settings.muted && navigator.vibrate) navigator.vibrate(pattern); } catch (err) { /* not allowed yet, or not there */ }
}

// The quick dive has reached the end of the seabed: its own card, and the next dive lined up.
function endQuick(sum) {
  // (ended from the pause sheet part-way down, it is not counted, and the next visit starts on the same dive)
  if (sum.reached) { const q = loadQuick(); q.dives++; q.next = sum.next.id; saveQuick(q); }
  quickUi.end(sum);
  audio.arrive(sum.fresh.length);
}

// final: there is nothing to go back to and nothing to try (no drawing surface): the message is all there is.
function fail(err, final = false) {
  console.error(err);
  const net = /fetch|network|load failed/i.test(String(err && err.message));
  plainVeil();
  veilText.textContent = net ? 'The dive data would not load. Check your connection and try again.' : `Could not start: ${err.message}`;
  veil.classList.remove('clear');
  // a dive that fails to load must not leave a dead screen: the chart or the end of the last dive, whichever it was
  // asked from, is still there under the message
  if (final) return;
  const from = err && err.from;
  setTimeout(() => {
    if (G.state !== 'loading') return;
    if (from === 'chart' || from === 'dive') { G.state = from; veil.classList.add('clear'); }
    else toChart().catch((e) => console.error(e));      // (anything else may have left the dive half made: the chart, if it can be had)
  }, 3500);
}

function readInput() {
  const k = (c) => (keys.has(c) ? 1 : 0);
  input.fwd = k('KeyW') - k('KeyS');
  input.yaw = k('KeyD') - k('KeyA');
  input.side = k('KeyE') - k('KeyQ');
  input.vert = (k('Space') || k('KeyR')) - (k('ShiftLeft') || k('ShiftRight') || k('KeyF'));
  input.pump = k('BracketRight') - k('BracketLeft');
}

const _q = new THREE.Quaternion(), _ql = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3();
const _cur = [0, 0];
const _vel = new THREE.Vector3();

// What the sub would stir up at (x, z): the height of the seabed there, and how much loose mud lies on
// it. None on bare rock, and none where the container or the whale is in the way.
const _ground = { h: 0, mud: 0 };
function groundAt(x, z) {
  const g = G.seabed.sample(x, z);
  _ground.h = g.h;
  _ground.mud = G.targets && G.targets.top(x, z, g.h) > g.h + 0.05 ? 0 : (1 - g.rock) * (1 - g.rock);
  return _ground;
}

function onSubEvent(e) {
  G.mission.onEvent(e);
  if (e.type === 'touchdown' || (e.type === 'impact' && e.where === 'bottom')) silt.land(G.sub, e.speed, groundAt);
  if (e.type === 'weight') audio.clunk();
  else if (e.type === 'vent' || e.type === 'blow') audio.vent();
  else if (e.type === 'impact') audio.thud(1 + e.damage / 10);
  else if (e.type === 'touchdown') audio.thud(0.6);
  else if (e.type === 'hover') audio.switch();
}

// A photograph, as a small picture for the logbook. The still camera rides on a pan and tilt head at the front
// corner of the sample basket, outside the sphere and clear of everything the pilot has to look past. It
// turns to whatever is in the brackets and zooms until that fills the picture. What it cannot do that for
// (something abeam or behind it, or hidden from down there) is taken through the window instead, and what is
// too big to fill a picture (the container, the wall) is taken wide, as the middle of the window. Under the
// lamps the still camera fires its flash (camera.js); a picture through the window is by the lamps alone. Gives back
// the picture, null if one could not be kept, or false if neither had a clear line to the subject: the pilot's
// brackets do not know what stands in the way, and a picture of the sub's own hull is not a photograph of a crab.
const thumbCanvas = document.createElement('canvas');
thumbCanvas.width = 384; thumbCanvas.height = 216;
const stillCam = new THREE.PerspectiveCamera(30, 1, 0.08, 3000);
// per kind: how far above the point it is listed at its middle is, and how much of it to frame (both in radii)
const STILL = { seadevil: [-0.75, 0.85], anchovy: [0, 0.22], hake: [0, 0.6], armhook: [0, 0.65],
  seapen: [0.85, 0.75], thorny: [0.1, 0.55], crab: [0, 0.9], pompom: [0.25, 0.85], seapig: [0.3, 0.95],
  nettle: [-0.2, 0.48], nanomia: [-0.35, 0.55], comb: [0.4, 0.55], helmet: [-0.15, 0.7], atolla: [-0.2, 0.8], vampire: [0, 0.75],
  rattail: [0, 0.62],
};
const FILL = 0.7;                      // how much of the picture's height the subject spans
const PRINT_WIDEST = Math.tan((25 * Math.PI) / 180);      // the widest a quick dive's print looks: the tangent of half its angle across
const _flashAt = new THREE.Vector3(), _flashTo = new THREE.Vector3();

// Fire the flash at (tx, ty, tz) for the picture about to be drawn. t: the tangent of half the picture's
// height; back: the metres from there to the lens; bias: the exposure bias to work from; day: in daylight;
// night: with the lamps out, at something that is not seen by its own light.
// Gives the exposure the picture is taken at. flashDone() afterwards.
function flashOn(tx, ty, tz, t, back, bias, day, night = false) {
  _flashAt.copy(G.model.flash).applyMatrix4(G.model.root.matrixWorld);
  _flashTo.set(tx, ty, tz);
  // the water takes its share of the flash on the way out and again on the way back; and in daylight the
  // shutter is quick, so that the subject stands out of the green behind it (in the dark there is no
  // daylight to speak of, and the camera is not told of the trace there is: those pictures are as they were)
  const { expose, power } = flashFor(renderer.exposure * bias, _flashAt.distanceTo(_flashTo), back, W.uExt.value.y, day ? W.uAmbE.value.y * 0.3 : 0);
  // wide enough to light the whole picture from where the flash sits, corner to corner and a little over
  G.model.flashOn(_flashTo, Math.min(0.95, Math.max(0.14, Math.atan(t * 2.04) * 1.25 + 0.04)), power * (night ? GLIMPSE.black : coat), night);
  renderer.exposureBias = expose / renderer.exposure; W.uExpose.value = expose * (night ? GLIMPSE.over : 1);
  return expose;
}
// The flash is over: the camera meters its own picture, and stops down for one that came out too bright.
function flashDone(exposed, sv) {
  G.model.flashOff();
  const down = flashStop(renderer.centreLum, exposed);
  if (down > 1) { renderer.exposureBias /= down; renderer.present(sv); }
}
const _sp = new THREE.Vector3(), _sd = new THREE.Vector3(), _sf = new THREE.Vector3(), _sh = new THREE.Vector3();
const _aim = [0, 0, 0, 0];
const _sray = new THREE.Ray(), _sinv = new THREE.Matrix4();
// Is the sub's own sample basket between the pilot's eye and this point, or is the point lower on the glass than
// the basket's top and no further to either side than the basket is? (Under the basket there is only more of the
// sub: its rim and hull.) The quick dive asks before a big animal is caught: its picture is taken through the
// window, and would be of the basket.
const _hray = new THREE.Ray(), _hinv = new THREE.Matrix4(), _hp = new THREE.Vector3(), _hq = new THREE.Vector3();
function behindGear(p) {
  if (G.view !== 'pilot') return false;
  _hinv.copy(G.model.root.matrixWorld).invert();
  _hray.origin.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(_hinv);
  _hp.copy(p).applyMatrix4(_hinv);
  const far = _hp.distanceTo(_hray.origin);
  _hray.direction.copy(_hp).sub(_hray.origin).normalize();
  const at = _hray.intersectBox(G.model.basket, _hp);
  if (at && at.distanceTo(_hray.origin) < far) return true;
  _hq.copy(p).project(camera);
  if (_hq.z > 1) return false;
  return (0.5 - _hq.y * 0.5) > gearTop(1, 1, _hq.x * 0.5 + 0.5, _hq.x * 0.5 + 0.5);
}
// Where the top of that basket is on the glass (pixels down the window of height h), if any of it is between
// x0 and x1 (pixels across a window w wide); Infinity if not.
function gearTop(w, h, x0, x1) {
  const b = G.model.basket, root = G.model.root.matrixWorld; let top = Infinity, lo = Infinity, hi = -Infinity;
  for (let i = 0; i < 8; i++) {
    _hp.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(root).project(camera);
    if (_hp.z > 1) continue;
    const x = (_hp.x * 0.5 + 0.5) * w, y = (0.5 - _hp.y * 0.5) * h;
    lo = Math.min(lo, x); hi = Math.max(hi, x); top = Math.min(top, y);
  }
  return hi >= x0 && lo <= x1 ? top : Infinity;
}
const flashes = [];      // when the last few went off
// In the dark falls the flash shows the pilot what the camera saw: for a third of a second its light dies away on the
// animal it went off at, once. hit: what was caught (rush.js); as much light on the glass as on the print, less a little.
// over: how far the flash outshines what the animals make themselves. black: how much harder it fires than for
// anything else: skin made to give no light back gives very little
const GLIMPSE = { long: 0.42, light: 0.85, over: 5, black: 4 };
function glimpse(dt) {
  const g = G.glimpse, u = g ? g.t / GLIMPSE.long : 1;
  if (u >= 1 || !g.f.on) { G.glimpse = null; return false; }
  g.t += dt; rush.at(g.f, _flashTo, g.along);
  const far = _flashAt.copy(G.model.flash).applyMatrix4(G.model.root.matrixWorld).distanceTo(_flashTo), eye = renderer.exposure * renderer.exposureBias;
  const { expose, power } = flashFor(eye, far, _flashTo.distanceTo(camera.position), W.uExt.value.y);
  const fade = 1 - u * u * (3 - 2 * u); W.uExpose.value = eye * (1 + (GLIMPSE.over - 1) * fade * 0.5);
  G.model.flashOn(_flashTo, 0.5, (power * expose / eye) * GLIMPSE.black * GLIMPSE.light * fade, true);
  return true;
}
// (a coat as dark and as dull as a wet seal's gives little of the flash back)
let coat = 1; const DARK_COAT = { seal: 3 };
// undo: what is to be put back before the pilot's own view is drawn again.
function takeStill(hit, view, undo = null) {
  coat = DARK_COAT[hit.id] || 1;
  const w = canvas.width, h = canvas.height;
  if (!w || !h || (camera.view && camera.view.enabled)) { if (undo) undo(); return null; }
  // the picture is cut from the middle of the frame to its own shape, so nothing is squeezed in a tall window
  const pw = Math.min(w, (h * 16) / 9), ph = (pw * 9) / 16;
  const [lift, size] = (!hit.own && STILL[hit.id]) || [0, 1];
  // (where a thing is listed with its own size, that is what is framed, and where it says where its middle is,
  // that is what is aimed at: camera.js)
  const [tx, ty, tz, r] = printAim(hit, lift, size, _aim);
  const su = snow.material.uniforms, px = su.uPx.value, bias = renderer.exposureBias, ue = W.uExpose.value;
  const root = G.model.root.matrixWorld;
  _sp.copy(G.model.still).applyMatrix4(root);
  _sd.set(tx, ty, tz).sub(_sp);
  const d = _sd.length();
  const ahead = _sd.dot(_sf.set(0, 0, -1).transformDirection(root)) / Math.max(d, 1e-3);
  const up = _sd.dot(_sf.set(0, 1, 0).transformDirection(root)) / Math.max(d, 1e-3);
  const small = hit.r < 1.5, margin = Math.max(0.3, hit.r * 1.5);
  let taken = false;
  // the flash fires by the lamps, and in daylight without them (camera.js)
  const day = inDaylight(-camera.position.y), fall = !!(G.quick && G.quick.fright), fire = fall || flashFires(G.model._level, -camera.position.y), night = fall && (G.quick.night || G.quick.stalked) && !hit.own;
  // the outside camera, when it has a clear line to the subject, and in daylight a level enough one (camera.js)
  if (small && d > 0.4 && stillSees(ahead, up, !day)) {
    // tan of half the picture's height, from widest (about what the eye takes in at a glance) to a long lens
    const t = Math.min(0.5, Math.max(0.035, r / d / FILL));
    stillCam.position.copy(_sp);
    stillCam.lookAt(tx, ty, tz);
    stillCam.fov = (Math.atan((t * h) / ph) * 360) / Math.PI;
    stillCam.aspect = camera.aspect;
    stillCam.updateProjectionMatrix();
    stillCam.updateMatrixWorld(true);
    su.uPx.value = ph / (2 * t);
    const exposed = fire ? flashOn(tx, ty, tz, t, d, bias, day, night) : 0;
    const sv = { ...view, port: 0, flash: 0, fade: 0, meter: fire ? 0.4 : 0 };
    renderer.render(scene, postScene, stillCam, sv, 0);
    if (fire) flashDone(exposed, sv);
    renderer.exposureBias = bias; W.uExpose.value = ue;
    // the pilot sits higher than this camera: what is plain from the sphere can be behind a wall or a ledge from here
    taken = renderer.centreDistance() > d - margin;
  }
  if (!taken) {
    const wide = pw / Math.min(w, (0.56 * h * 16) / 9);          // the widest: the middle of the window
    _sd.set(tx, ty, tz).project(camera);
    const rPx = (r / hit.d) * (h / (2 * Math.tan((camera.fov * Math.PI) / 360)));
    // The quick dive has the window's own lens closed down on the animal already, and a tall window besides:
    // there the picture may need to take in more than the window shows, so the whole animal is in it.
    // (never so much more that the print is a wide-angle view with the sub's own gear in its corners: fifty
    // degrees across at the most)
    const least = G.quick ? Math.min(wide, Math.max(0.3, (Math.tan((camera.fov * Math.PI) / 360) * camera.aspect * (pw / w)) / PRINT_WIDEST)) : wide;
    const k = Math.min(12, Math.max(least, (FILL * ph) / (2 * rPx)));
    const vw = w / k, vh = h / k;
    const ox = (_sd.x * 0.5 + 0.5) * w - vw / 2, oy = (0.5 - _sd.y * 0.5) * h - vh / 2;
    // the picture is the middle of this frame, pw of its w and ph of its h (camera.js says where the frame goes);
    // a large thing's frame is kept whole inside the window, as it always was
    // (a big animal low in the window: the picture is slid up off the sub's own basket, as far as keeps the animal in it)
    const half = ((ph / h) * vh) / 2, wide2 = ((pw / w) * vw) / 2, cx = ox + vw / 2;
    const cy = !small && G.quick && G.view === 'pilot' ? frameClear(oy + vh / 2, half, gearTop(w, h, cx - wide2, cx + wide2) - h * 0.02) : oy + vh / 2;
    camera.setViewOffset(w, h, frameStart(cx, w, vw, small ? pw / w : 1), frameStart(cy, h, vh, small ? ph / h : 1), vw, vh);
    su.uPx.value = px * k;
    // Through the window a picture in the dark is by the lamps, or by the animal's own light. In daylight a
    // small thing has the flash: it is on the hull outside, and fires for either camera. (With the lamps off
    // the flash lights what is drawn by the lamps' own numbers: the jellies, the snow, the glow in the water.
    // That is all there is to photograph in daylight. It is given the whole frame's angle, wider than the
    // picture: at the window's edge the picture is not centred on what the flash is aimed at.)
    const lit = (small || (night && fall)) && (day || fall) && !hit.own, streak = su.uStreak.value; if (night) su.uStreak.value = 0;      // (the flash is too quick for the snow to smear)
    // (what is caught in a fall may be anywhere in the window, out of the lamps)
    const exposed = lit ? flashOn(tx, ty, tz, Math.tan((camera.fov * Math.PI) / 360) / k, hit.d, bias, day, night) : 0;
    const pv = { ...view, port: k > wide * 1.01 || k < wide * 0.99 ? 0 : view.port, flash: 0, fade: 0, ...(lit ? { meter: 0.4 } : {}) };
    renderer.render(scene, postScene, camera, pv, 0);
    if (lit) { flashDone(exposed, pv); renderer.exposureBias = bias; W.uExpose.value = ue; }
    camera.clearViewOffset(); su.uStreak.value = streak;
    taken = !small || renderer.centreDistance() > hit.d * Math.max(0.2, _sf.set(0, 0, -1).applyQuaternion(camera.quaternion).dot(_sd.set(tx, ty, tz).sub(camera.position).normalize())) - margin;
    if (taken && small) {          // the basket's mesh floor passes that test: look for it on the line of sight
      _sinv.copy(root).invert();
      _sray.origin.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(_sinv);
      _sray.direction.set(tx, ty, tz).applyMatrix4(_sinv).sub(_sray.origin).normalize();
      const at = _sray.intersectBox(G.model.basket, _sh);
      if (at && at.distanceTo(_sray.origin) < hit.d) taken = false;
    }
  }
  let thumb = false;
  if (taken) {
    try {
      thumbCanvas.getContext('2d').drawImage(canvas, (w - pw) / 2, (h - ph) / 2, pw, ph, 0, 0, 384, 216);
      thumb = thumbCanvas.toDataURL('image/jpeg', 0.82);
    } catch (err) { thumb = null; }
  }
  // and the pilot's own view goes back on the glass
  if (undo) undo();
  su.uPx.value = px;
  renderer.render(scene, postScene, camera, view, 0);
  return thumb;
}

function placeCamera() {
  const m = G.model, s = G.sub;
  m.root.position.set(s.x, s.y, s.z);
  m.root.rotation.set(s.pitch, -s.yaw, s.roll + (rush ? rush.rock : 0), 'YXZ');
  m.root.updateMatrixWorld(true);
  if (G.view === 'pilot') {
    camera.position.copy(m.eye).applyMatrix4(m.root.matrixWorld);
    m.root.getWorldQuaternion(_q);
    _ql.setFromEuler(_e.set(G.lookPitch, -G.lookYaw, 0, 'YXZ'));
    camera.quaternion.copy(_q).multiply(_ql);
  } else if (G.view === 'still' && G.quick) {
    // the still camera's own eye, out on its post beside the basket: what the quick dive sees the seabed through
    camera.position.copy(G.quick.still).applyMatrix4(m.root.matrixWorld);
    const a = G.quick.aim, dx = a.x - camera.position.x, dy = a.y - camera.position.y, dz = a.z - camera.position.z;
    camera.quaternion.setFromEuler(_e.set(Math.atan2(dy, Math.hypot(dx, dz)) + G.peekPitch, -(Math.atan2(dx, -dz) + G.peekYaw), 0, 'YXZ'));
  } else {
    const az = G.orbitAz - s.yaw, d = G.orbitDist, el = orbitElevation(G.orbitEl, s.y, G.seabed.height(s.x, s.z), d);
    _v.set(Math.sin(az) * Math.cos(el) * d, Math.sin(el) * d + 0.3, Math.cos(az) * Math.cos(el) * d);
    camera.position.set(s.x + _v.x, s.y + _v.y, s.z + _v.z);
    const floor = G.seabed.height(camera.position.x, camera.position.z) + 0.6;
    if (camera.position.y < floor) camera.position.y = floor;
    if (camera.position.y > -0.5) camera.position.y = -0.5;
    camera.lookAt(s.x, s.y + 0.2, s.z);
  }
  camera.updateMatrixWorld(true);
  m.setInterior(G.view === 'pilot');
}

let last = performance.now(), fpsT = 0, fpsN = 0, fps = 0;
const _Ed = [0, 0, 0], _Kd = [0, 0, 0], _col = { k: [0, 0, 0], c: [0, 0, 0] };

let perfT = 0, perfN = 0, perfBase = null, perfLocked = false;
let perfSkip = 0;      // frames not to judge the machine by: the one a photograph is taken in (the scene is drawn three or four times over), and the one after the picture changes size
let lastDpr = window.devicePixelRatio;
function frame(now) {
  requestAnimationFrame(frame);
  // moved to a screen with a different pixel density: not every browser sends a resize for that
  if (window.devicePixelRatio !== lastDpr) { lastDpr = window.devicePixelRatio; resize(); }
  const real = (now - last) / 1000;
  last = now;
  fpsT += real; fpsN++;
  if (fpsT > 0.5) { fps = fpsN / fpsT; fpsT = 0; fpsN = 0; }
  // keep the picture smooth: trade a little sharpness when the machine cannot keep up
  // (a frame that stalled counts as a slow one, not as nothing: the machine below ten frames a second is the one
  // that most needs this. Only a gap of a second or more, the tab coming back, is left out.)
  if (settings.quality === 'auto' && real < 1 && G.state === 'dive' && !G.paused && !params.has('debug')) {
    if (perfSkip > 0) perfSkip--; else { perfT += Math.min(real, 0.1); perfN++; }
    if (perfT >= 2) {
      const avg = perfT / perfN;
      perfT = 0; perfN = 0;
      let sc = renderer.scale;
      if (!perfLocked) {
        if (avg > 1 / 42) {
          if (!perfBase) perfBase = { avg, from: sc };
          // Two steps down (or at the floor) and no faster than before: it is not the drawing that is slow but
          // the display (a 30-frame cap, a power-saving mode) or the processor. Give the sharpness back and
          // leave it alone, rather than walk all the way down first.
          if ((perfBase.from - sc > PERF_STEP * 1.9 || sc <= 0.5) && avg > perfBase.avg * 0.92) { sc = perfBase.from; perfLocked = true; }
          else if (sc > 0.5) sc = Math.max(0.5, sc - PERF_STEP);
        } else {
          perfBase = null;
          if (avg < 1 / 57 && sc < 1) sc = Math.min(1, sc + 0.06);
        }
      }
      if (sc !== renderer.scale) { renderer.scale = sc; resize(); perfSkip = 2; }
    }
  }
  tick(Math.min(0.05, real));
}
// Run game time forward without waiting for the display (used by the automated checks).
G.advance = (seconds, step = 1 / 30) => { for (let t = 0; t < seconds; t += step) tick(step); return G.time; };

const SUN_ADAPT = 0.3;       // how far the eye settles toward the colour of sunlit water (0..1)
const _wb = [1, 1, 1];
const _adapt = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const _white = [1, 1, 1];
const _lampWhite = [1, 1, 1];
function tick(dt) {
  if (G.state !== 'dive') return;
  const s = G.sub;
  let vented = 0;      // how much of a tankful of ballast air left in this tick

  if (G.paused) { input.fwd = input.side = input.vert = input.yaw = input.pump = 0; } else readInput();
  if (!G.paused && G.quick) {
    // the quick dive flies the sub itself: no forces, no keys, and the clock at its own pace
    G.warp = 1;
    const air = s.mbt;
    G.quick.step(dt);
    quickUi.linger(drag ? drag.x : 0, drag ? drag.y : 0, drag ? G.quick.left : 0, !!drag && G.quick.waiting);
    if (G.quick.fire) { G.quick.fire = false; G.shot = true; }      // a touch in the dark set the shutter going
    if (s.events.length) { for (const e of s.events) onSubEvent(e); s.events.length = 0; }
    vented = Math.max(0, air - s.mbt);
    G.time += dt;
    G.flow.y += G.quick.drag * dt;       // most of the fall is taken out of the snow's sight: see drop.js
    // the eyes follow the animal; a drag of the thumb looks round it, and lets go
    const ease = drag ? 0 : Math.min(1, dt * 2.2);
    G.peekYaw -= G.peekYaw * ease; G.peekPitch -= G.peekPitch * ease;
    // (a cut through black: the picture comes back on what is looked at, not on where the thumb that swiped had
    // pushed it. A swing has a second and more to let that go; a cut has none)
    if (G.quick.dip >= 1) G.peekYaw = G.peekPitch = 0;
    G.lookYaw = G.quick.look.yaw + G.peekYaw; G.lookPitch = G.quick.look.pitch + G.peekPitch;
    G.view = G.quick.cam; G.fade = G.quick.dip;
    // and the lens: wide in a fall, closed down on a small animal (it goes there by ratio: drop.js easeLens)
    const lens = G.quick.view(baseFov);
    if (Math.abs(lens - camera.fov) > 0.02) { camera.fov = easeLens(camera.fov, lens, dt); camera.updateProjectionMatrix(); }
    current(phys.depthOf(s), _cur);
    G.flow.x += _cur[0] * dt; G.flow.z += _cur[1] * dt;
  } else if (!G.paused) {
    // the dive runs its own clock fast through open water, and gives the real pace back to a hand on the keys (mission.js Clock)
    const was = G.warp;
    G.warp = G.clock.tick(dt, G.mission, !!(input.fwd || input.side || input.vert || input.yaw || input.pump));
    if (G.clock.auto && G.warp > 1 && was === 1 && !G.clock.told) { G.clock.told = true; hud.say(null, `The clock is running ${G.warp} times fast through the open water. T or any flight key gives you the real pace.`); }
    renderer.adaptRate = G.warp > 4 ? 3 : 1;      // and the eye is hurried with it: at 64 times the light falls faster than an eye at its own pace can follow
    const steps = G.warp;
    const air = s.mbt;
    for (let i = 0; i < steps; i++) {
      phys.stepSub(s, input, dt, env);
      if (s.events.length) { for (const e of s.events) onSubEvent(e); s.events.length = 0; }
    }
    vented = Math.max(0, air - s.mbt);
    G.time += dt * steps;
    current(phys.depthOf(s), _cur);
    G.flow.x += _cur[0] * dt * steps; G.flow.z += _cur[1] * dt * steps;
  }
  if (!G.paused) G.vtime = (G.vtime || 0) + dt * Math.min(G.warp, 2);
  W.uTime.value = G.vtime || 0;

  placeCamera();
  if (!G.paused) bubbles.update(dt * G.warp, vented, s.mbt, G.model.root.matrixWorld, G.model.vents);
  if (!G.paused) silt.update(dt * G.warp, s, groundAt, _cur);
  G.terrain.update(s.x, s.z, 4);
  _vel.set(s.vx, s.vy, s.vz);
  if (!G.paused) {
    G.life.update(dt * Math.min(G.warp, 4), camera.position, _vel, G.model._level);
    if (rush && G.quick) rush.update(dt * G.quick.slow, s.y, -s.vy / G.quick.slow, Math.tan(((baseFov + FRAME.rush) * Math.PI) / 360), camera.aspect);
    if (parade && rush) parade.wake(rush);
    // the thing on the seabed, like its animals, is not drawn from far above it
    G.targets.group.visible = G.life.group.visible || camera.position.y - G.targetsTop < BED_IN_SIGHT;
  }

  // water and light at the camera
  const depth = Math.max(0, -camera.position.y);
  const alt = camera.position.y - G.seabed.height(camera.position.x, camera.position.z);
  const opt = ocean.waterOptics(depth, alt);
  W.uExt.value.fromArray(opt.c); W.uAbs.value.fromArray(opt.a); W.uScat.value = opt.b;
  ocean.downwellingAt(depth, _Ed);
  const t = Math.min(1, Math.max(0, (depth - 30) / 20));
  for (let i = 0; i < 3; i++) _Kd[i] = ocean.KD_SURFACE[i] * (1 - t) + ocean.KD_DEEP[i] * t;
  W.uAmbE.value.fromArray(_Ed);
  W.uKd.value.fromArray(_Kd);
  renderer.exposureBias = G.quick ? G.quick.iris : 1;
  W.uExpose.value = renderer.exposure * renderer.exposureBias;
  // light that reaches the hull second-hand: off the lit seabed and out of the lit water
  const lampOn = G.model._level;
  const bounce = lampOn * 0.11 * Math.max(0, 1 - s.altitude / 14), haze = lampOn * HAZE.glow;
  W.uBounce.value.set(bounce * 0.5 + haze * 0.4, bounce * 0.85 + haze * 0.9, bounce * 0.8 + haze);
  hemi.color.setRGB(_Ed[0] * 0.75, _Ed[1] * 0.75, _Ed[2] * 0.75);
  // out of the lit water: from ahead and a little below, where the beams go (a hemisphere light takes its
  // position as the way its light comes from)
  hazeLight.position.set(Math.sin(s.yaw), -HAZE.dip, -Math.cos(s.yaw));
  hazeLight.color.setRGB(haze * HAZE.ahead * 0.45, haze * HAZE.ahead * 0.875, haze * HAZE.ahead * 0.9);
  hazeLight.groundColor.setRGB(haze * HAZE.astern * 0.45, haze * HAZE.astern * 0.875, haze * HAZE.astern * 0.9);
  hazeBow.color.setRGB(haze * HAZE.bow * 0.45, haze * HAZE.bow * 0.875, haze * HAZE.bow * 0.9);
  hazeBow.target.position.set(s.x, s.y, s.z);
  hazeBow.position.set(s.x + Math.sin(s.yaw) * 10, s.y - HAZE.dip * 10, s.z - Math.cos(s.yaw) * 10);
  // A face on the hull's side sees about a third of the lit patch; the stern and the top see none of it.
  // One share has to do for both sides and stern, so they get the sides' third from every side below.
  const around = bounce * 0.3;
  hemi.groundColor.setRGB(_Ed[0] * 0.06 + around * 0.5, _Ed[1] * 0.07 + around * 0.85, _Ed[2] * 0.08 + around * 0.8);
  const ahead = 1.5 + Math.min(10, 0.9 * Math.max(0, s.altitude));      // how far in front the middle of the lit patch is
  bounceLight.color.setRGB(bounce * 0.5, bounce * 0.85, bounce * 0.8);
  bounceLight.target.position.set(s.x, s.y, s.z);
  bounceLight.position.set(s.x + Math.sin(s.yaw) * ahead, s.y - Math.max(0.5, Math.min(14, s.altitude)), s.z - Math.cos(s.yaw) * ahead);
  W.uBounceDir.value.set(Math.sin(s.yaw) * ahead, -Math.max(0.5, Math.min(14, s.altitude)), -Math.cos(s.yaw) * ahead).normalize();
  sun.color.setRGB(_Ed[0] * 0.55, _Ed[1] * 0.55, _Ed[2] * 0.55);
  sun.position.copy(camera.position).addScaledVector(SUN_W, 50);
  sun.target.position.copy(camera.position);
  surface.visible = depth < 160;
  G.ship.follow(s.x, phys.depthOf(s), s.z);
  G.ship.root.visible = depth < 160;
  if (!G.paused) G.ship.ride(W.uTime.value, dt * Math.min(G.warp, 2));
  surface.position.set(camera.position.x, 0, camera.position.z);
  // what the underside of the surface mirrors: the same glow the water pass gives the open water
  const top = surface.material.uniforms;
  for (let i = 0; i < 3; i++) {
    top.uGlow.value.setComponent(i, opt.b * ocean.SUN_E0[i] * 0.03);
    top.uFade.value.setComponent(i, opt.a[i] + 0.18 * opt.b);
    top.uKd.value.setComponent(i, _Kd[i]);
  }
  // and what its light has come down through to reach the eye
  ocean.columnAbove(depth, _col);
  top.uColK.value.fromArray(_col.k); top.uColC.value.fromArray(_col.c);
  const sink = Math.min(1, Math.max(0, (depth - 100) / 60));
  top.uShow.value = 1 - sink * sink * (3 - 2 * sink);
  W.uCaus.value.set(SUN_W.x / SUN_W.y, SUN_W.z / SUN_W.y, W.uTime.value, Math.max(0, 1 - depth / 45));

  G.model.updateLamps(s.lights, dt, s.battery > 0);
  // how far the eye may open with the lamps on: the outside camera's limit depends on how near the ground is
  renderer.maxExposure = G.view === 'pilot' || !(G.model._level > 0.02) ? eyeLimit('pilot', G.model._level)
    : eyeLimit(G.view, G.model._level, litReach(env.heightAt, s.x, s.y, s.z, s.yaw));
  // (lamps come on while the eye is still wide open to the dark: it is not left so for the frames that would be white)
  if (G.model._level > 0.02 && renderer.exposure > renderer.maxExposure) renderer.exposure = renderer.maxExposure;
  G.model.spinProps({ fwd: s.thrF, yaw: s.thrY, vert: s.thrV, side: s.thrS }, dt);
  G.model.crewLife(W.uTime.value);
  G.model.setWeights(s.descentWeights, s.ascentWeights);

  const su = snow.material.uniforms;
  su.uCamPos.value.copy(camera.position);
  su.uPx.value = renderer.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
  su.uFlow.value.copy(G.flow);
  su.uStreak.value = G.quick ? G.quick.streak : 0;
  _sp.copy(G.model.ball).applyMatrix4(G.model.root.matrixWorld);
  for (let i = 0; i < 4; i++) { const w = rush && rush.wakes[i]; if (w) { su.uWake.value[i].copy(w.at); su.uWakeAt.value[i].copy(w.way); } else su.uWake.value[i].w = 0; }
  su.uHull.value.set(_sp.x, _sp.y, _sp.z, G.model.ballR);
  su.uDensity.value = 0.45 + 0.55 * Math.max(Math.max(0, 1 - depth / 120), Math.max(0, 1 - alt / 25));
  if (G.quick) su.uDensity.value = Math.max(su.uDensity.value, Math.min(1, 0.45 + G.quick.streak * (1 - 0.8 * (rush ? rush.full : 0))));      // a fall is seen by what goes past: animals, and where there are none the snow, thicker
  // lamps off where the sun does not reach: the faster the sub moves, the more plankton it sets blinking
  const sparkAim = (G.model._level < 0.02 ? 1 : 0) * Math.min(1, Math.max(0, (depth - 120) / 150))
    * (0.15 + 0.85 * Math.min(1, Math.hypot(s.vx, s.vy, s.vz) / 0.5));
  su.uSpark.value += (sparkAim * (G.quick && G.quick.night ? 8 : 1) - su.uSpark.value) * Math.min(1, dt * (rush && rush.dark ? 5 : 1.5));

  G.flash = Math.max(0, G.flash - dt * 6);
  // colour adaptation: under the lamps the eye pulls back some of the red the water took
  const ambLum = _Ed[1] * 0.02, lampLum = lampOn * 0.05;
  const k = lampLum / (lampLum + ambLum + 1e-6) * (rush && rush.dark ? Math.min(1, G.model._level * 4) : 1);
  _wb[0] = 1 + 1.25 * k; _wb[1] = 1; _wb[2] = 1 - 0.04 * k;
  // ...and in sunlit water it settles toward the green of the sunlight that is left. Without this
  // the screen paints the whole upper ocean in one pure primary, a neon no diver or camera sees.
  // In the top of the sea the lamp switch has no say in it: the lamps light nothing there, and the eye
  // goes on living in the daylight. It fades out with the last of that daylight, below about 110 m,
  // and sooner with the lamps on: from about 60 m their own haze is the brightest thing in view, and
  // that haze is white. (An eye still held to the green of the daylight saw it as pink, for the two
  // minutes it takes to sink from 60 m to 140 m.)
  const day = Math.min(1, Math.max(0, (Math.log10(Math.max(_Ed[1], 1e-9)) + 3.2) / 1.6));
  const lampsRule = Math.min(1, Math.max(0, (k - 0.8) / 0.2));
  const sunD = (G.adapt ?? SUN_ADAPT) * day * day * (3 - 2 * day) * (1 - lampsRule * lampsRule * (3 - 2 * lampsRule));
  // In the dark the lamps are all there is to adapt to, and what they send back is blue-green:
  // the water has taken the red out of the light on the way there and back. The eye leans toward
  // that, by as much as the lit part of the picture has lost its red (ocean.lampWhite) and nearly
  // all the way (ocean.LAMP_ADAPT), so lit mud reads as mud and not as neon, bone is the colour of
  // bone, and a yellow float eight metres off is yellow again. With the lamps off in the dark there
  // is nothing to settle toward and the picture is left alone.
  const lampD = (G.lampAdapt ?? ocean.LAMP_ADAPT) * lampOn * (1 - day) * (rush && rush.dark ? Math.min(1, G.model._level * 4) : 1);
  // (the hunter is seen all at once and is gone in two seconds: the eye has no time to settle to lamplight that has come from
  // so far off, and starts where it would have settled)
  if (G.quick && G.quick.reveal) { G.quick.reveal = false; renderer.litRed = Math.min(renderer.litRed, 0.07); }
  ocean.lampWhite(renderer.litRed, opt.a, _lampWhite);
  const sunY = 0.2126 * _Ed[0] + 0.7152 * _Ed[1] + 0.0722 * _Ed[2];
  const lampY = 0.2126 * _lampWhite[0] * _wb[0] + 0.7152 * _lampWhite[1] * _wb[1] + 0.0722 * _lampWhite[2] * _wb[2];
  for (let i = 0; i < 3; i++) {
    _white[i] = (sunD > 0 && sunY > 0 ? sunD * _Ed[i] / sunY : 0) + (lampD > 0 ? lampD * _lampWhite[i] * _wb[i] / lampY : 0);
  }
  ocean.adaptationMatrix(_white, sunD + lampD, _adapt);
  renderer.keyMax = 1 - 0.77 * k;
  const frameView = {
    Ed: _Ed, Kd: _Kd, rays: Math.max(0, 1 - depth / 90), port: G.view === 'pilot' ? 1 : 0,
    flash: G.flash, fade: G.fade, march: 34, wb: _wb, adapt: _adapt, guard: lampD / (lampD + sunD + 1e-9),
    busy: !!(parade && parade.live),      // what swims past throws a shadow that moves: every lamp's shadow map is drawn each frame (render.js shadows)
  };
  // (it is over before the eye can settle on it: the exposure is left where it was)
  const shown = G.glimpse && glimpse(G.paused ? 0 : dt);
  renderer.render(scene, postScene, camera, frameView, shown ? 0 : dt);
  if (shown) G.model.flashOff();

  // (a touch that takes no picture still sets the flash off at what is out there)
  if (G.quick && G.quick.wink) { const h = G.quick.wink; G.quick.wink = null; if (!G.glimpse && flashDue(flashes, performance.now(), true)) { G.glimpse = { t: 0, f: h.f, along: h.along }; audio.shutter(); } }
  if (!G.paused) {
    const ctx = { camera, lampLevel: G.model._level, warp: G.warp, auto: G.clock.auto, view: G.view };
    if (G.shot) {
      G.shot = false;
      const q = G.quick;
      perfSkip = 2;
      const hit = q ? q.shoot(ctx) : G.mission.shoot(ctx), going = q && !!q.fright, near = going && (q.night || q.stalked) && !hit.own ? q.fright : null;      // going: taken of something passing in a fall
      if (hit !== undefined) {
        const front = parade && parade.live && hit ? parade.part(q.crossing || null) : null;      // (nothing swims into a picture of something else)
        const thumb = hit ? takeStill(hit, frameView, front) : null;
        const fresh = !!hit && !book.species[hit.id];
        if (thumb === false) { if (q) q.shot(null); else G.mission.blocked(); }
        else { G.mission.record(hit, thumb); if (q) q.shot(hit, thumb, fresh); }
        G.flash = (q && q.ownLight) || (hit && hit.own) ? 0 : flashDue(flashes, performance.now(), going) ? (near ? 0.12 : going ? 0.28 : 1) : 0;      // (in a fall only a wink of it: the view is what is going past)
        G.glimpse = near && thumb !== false && G.flash ? { t: 0, f: near.f, along: near.along } : null;
             // no strobe for a picture taken by the animal's own light
        audio.shutter();
      }
    }
    G.mission.update(dt, ctx);
    // The quick dive has none of the instruments on the glass. All it wants of them is the range the sonar's ping
    // comes back from, which one beam a frame keeps: the full panel was a sixteen-hundred-point survey of the
    // seabed every frame, for a display nobody could see.
    if (G.quick) hud.sonar.update(s, env.heightAt, 1);
    else hud.update(dt, { sub: s, heightAt: env.heightAt, waypoint: G.mission.waypoint(), warp: G.warp, bright: (renderer.meterLum || 0) * renderer.exposure });
    audio.update({
      thrF: s.thrF, thrV: s.thrV, thrS: s.thrS, thrY: s.thrY, speed: Math.hypot(s.vx, s.vz), vy: s.vy, depth: phys.depthOf(s),
      sonarOn: s.sonarOn, sonarNearest: hud.sonar.nearest, powered: s.battery > 0, dt,
    });
    if (G.mission.ended) { G.endT += dt; if (G.endT > 3.5) showReport(false); }
  }

  if (debugEl && params.has('debug')) {
    debugEl.textContent = `${fps.toFixed(0)} fps  ${renderer.width}x${renderer.height}\n`
      + `depth ${phys.depthOf(s).toFixed(1)} m  alt ${s.altitude.toFixed(1)} m  hdg ${(((s.yaw * 180) / Math.PI + 360) % 360).toFixed(0)}\n`
      + `vy ${s.vy.toFixed(2)}  spd ${Math.hypot(s.vx, s.vz).toFixed(2)}  vb ${s.vb.toFixed(0)}  net ${phys.netBuoyancyKg(s).toFixed(0)} kg\n`
      + `exposure ${renderer.exposure.toFixed(3)}  lum ${renderer.meterLum.toExponential(2)}  chunks ${G.terrain.chunks.size}`;
  }
}

function resize() {
  renderer.resize(window.innerWidth, window.innerHeight);
  const a = window.innerWidth / window.innerHeight;
  camera.aspect = a;
  // a tall window sees a narrow slot of water at the usual angle: open the view out for it
  baseFov = a < 1 ? 62 + Math.min(1, (1 - a) / 0.55) * 12 : 62;
  if (!G.quick) camera.fov = baseFov;      // (the quick dive works its own lens from this: see tick)
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

// One key press. Also what the automated checks call.
function press(code) {
  const s = G.sub;
  if (G.state !== 'dive' || !s) return;
  if (code === 'Escape') { setPaused(!G.paused); return; }
  if (G.paused) return;
  audio.start();
  if (G.quick) {
    // the quick dive's whole keyboard: down to the next meeting, the camera, the sound
    if (code === 'Space' || code === 'ArrowDown' || code === 'Enter' || code === 'KeyS') G.quick.next();
    else if (code === 'KeyP') { if (G.quick.tap()) G.shot = true; }
    else if (code === 'KeyM') { settings.muted = !settings.muted; audio.setMuted(settings.muted); }
    return;
  }
  if (code === 'KeyL') { s.lights = (s.lights + 1) % 3; audio.switch(); }
  else if (code === 'KeyC') {
    G.view = G.view === 'pilot' ? 'chase' : 'pilot';
    // the seat and the outside camera are two pairs of eyes: the pilot's were never open as wide as the
    // outside camera may have been
    if (G.view === 'pilot') renderer.exposure = Math.min(renderer.exposure, eyeLimit('pilot', G.model._level));
  }
  else if (code === 'KeyH') phys.toggleHover(s);
  else if (code === 'KeyV') phys.ventBallast(s);
  else if (code === 'KeyB') phys.blowBallast(s);
  else if (code === 'KeyG') {
    // one press too many while dropping the descent weights must not start the ascent. (Three seconds of the
    // dive's, which are three of the pilot's own: a hand on the weights is a hand on the sub, so the clock is held
    // at the real pace for longer than that from each press. Run fast, three of the dive's seconds are no time at all.)
    if (s.descentWeights > 0) { phys.dropDescentWeight(s); G.weightT = s.t; }
    else if (s.t - (G.weightT ?? -99) > 3) phys.dropAscentWeight(s);
    G.clock.hold(CLOCK.weights);
  }
  else if (code === 'KeyN') { hud.sonar.cycleRange(); audio.switch(); }
  else if (code === 'KeyO') { s.sonarOn = !s.sonarOn; audio.switch(); }
  else if (code === 'KeyP') { G.shot = true; G.clock.shot(); }
  else if (code === 'KeyM') { settings.muted = !settings.muted; audio.setMuted(settings.muted); }
  else if (code === 'KeyT') {
    // (the clock's speed itself is set at the next tick: Clock.tick)
    if (!G.clock.key(G.mission)) hud.say(null, 'The clock only runs fast in open water, clear of the bottom and the surface.');
  }
}
G.press = press;
G.startQuick = (id) => startDive(quickSite(id), { quick: true });
G.show = (id, dist = 2.5, scale) => {
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  return G.life.place(id, camera.position.x + f.x * dist, camera.position.y + f.y * dist, camera.position.z + f.z * dist, scale);
};
G.setStains = setStains;
// Put the sub somewhere, hovering `alt` metres up and facing the point `face` = [x, z] (for checks).
G.teleport = (x, z, alt = 1.5, face = null) => {
  const s = G.sub;
  s.x = x; s.z = z; s.y = env.heightAt(x, z) + phys.SUB.skid + alt;
  s.vx = s.vy = s.vz = 0; s.yawRate = 0; s.hover = true; s.hoverY = s.y;
  if (face) s.yaw = Math.atan2(face[0] - x, -(face[1] - z));
};
// Look closely at part of the frame (for checking detail): fx, fy = centre 0..1, k = magnification.
G.zoom = (fx = 0.5, fy = 0.5, k = 1) => {
  if (k <= 1) camera.clearViewOffset(); else { const w = renderer.width, h = renderer.height; camera.setViewOffset(w, h, Math.max(0, Math.min(w - w / k, fx * w - w / k / 2)), Math.max(0, Math.min(h - h / k, fy * h - h / k / 2)), w / k, h / k); }
  camera.updateProjectionMatrix();
};

let hasKeys = false;
window.addEventListener('keydown', (e) => {
  // a held Space or Enter must not go on to press whichever button a screen has just put the focus on
  if (e.repeat) { if (e.code === 'Space' || e.code === 'Enter') e.preventDefault(); return; }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  // a touch screen that turns out to have real keys (a tablet with a keyboard) is shown the dives that need them
  if (coarse && !hasKeys && e.isTrusted) { hasKeys = true; document.getElementById('chart').classList.add('has-keys'); }
  // A key pressed on a button, a menu or a field belongs to it: it is not swallowed, and the sub is not flown with it.
  const onControl = e.target instanceof Element && !!e.target.closest('button, select, input, a');
  if (G.state === 'dive' && !G.paused && !onControl) {
    // The long dive flies on Space, Tab and the brackets. The quick dive falls on Space and Enter and leaves Tab
    // alone, since it has buttons on the glass to reach with it (Enter is taken so that the key which ends the
    // dive does not also press the button the end card then puts the focus on). Once it has ended, every key is
    // the page's again.
    const mine = !G.quick ? ['Space', 'Tab', 'BracketLeft', 'BracketRight'] : G.quick.ended ? [] : ['Space', 'Enter'];
    if (mine.includes(e.code)) e.preventDefault();
  }
  if (screens.open && screens.open !== 'pause') { if (e.code === 'Escape' && screens.open === 'logbook') shutBook(); return; }
  if (onControl && (e.code === 'Space' || e.code === 'Enter')) return;
  keys.add(e.code);
  press(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

// How much of the light a thumb stirs up in the water can be seen (0 to 1). The small things that flash when
// the water is disturbed are there at every depth, but their light is far too faint for daylight, and all
// but lost in the lamps.
function stirred() {
  const d = phys.depthOf(G.sub), dark = Math.min(1, Math.max(0, (d - 40) / 60));
  return dark * (1 - 0.72 * Math.min(1, G.model._level));
}

let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  // A second finger on the glass (a pinch, a palm) is not a swipe and not the camera: while it is down the first
  // finger's touch counts for nothing either.
  if (drag && e.pointerId !== drag.id) { drag.multi = true; if (G.quick) G.quick.leave(); return; }
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, x0: e.clientX, y0: e.clientY, t0: performance.now(), swiped: false, multi: false };
  canvas.setPointerCapture(e.pointerId);
  // touching the water takes the keys back from whichever button was last used
  if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) document.activeElement.blur();
  audio.start();
  if (G.quick && G.state === 'dive' && !G.paused) quickUi.stir(e.clientX, e.clientY, 0, 0, stirred());
  if (G.quick && G.state === 'dive' && !G.paused) G.quick.part((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2);
  // (in a fall the animal is the one under the thumb as it came down: by the time it lifts, that one has gone on)
  if (G.quick && G.state === 'dive' && !G.paused) drag.on = G.quick.under((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2);
  if (G.quick && G.state === 'dive' && !G.paused) G.quick.press(!!(drag.on && rush && rush.rowOf(drag.on.f).form !== 'giant'));
});
canvas.addEventListener('pointerup', (e) => {
  audio.start();      // a finger lifting is the first thing a phone's browser will start sound for
  if (drag && e.pointerId !== drag.id) return;
  if (G.quick && (G.paused || (drag && drag.multi))) G.quick.leave();
  if (G.quick) G.quick.unpart();
  if (e.button === 0 && drag && !drag.multi && G.state === 'dive' && !G.paused) {
    // the quick dive: a short touch that went nowhere is the camera; one that travelled was a swipe or a look
    if (G.quick) { const quick = performance.now() - drag.t0 < DROP.tap * 1000, missed = G.quick.canStay && !G.quick.kept.size, still = drag.on || (G.quick.down && G.quick.down.f) ? Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 44 : drag.moved < 14;      // (a thumb goes along with what it is following)
      if (G.quick.lift() || drag.swiped) { /* it was beside a giant, or on its way down */ }
      // (held for a giant, and let go before the sub was beside it: its picture as it is)
      else if (!quick) { const hit = missed && rush && rush.great ? rush.face(rush.great, camera, behindGear) : null; if (hit && G.quick.catch(hit)) G.shot = true; }
      else if (still) { quickUi.ring(e.clientX, e.clientY); if (drag.on && G.quick.mode === 'fall' ? G.quick.catch(drag.on) : G.quick.tap((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2)) G.shot = true; } }
    else if (drag.moved < 5) { G.shot = true; G.clock.shot(); }
  }
  drag = null;
});
canvas.addEventListener('pointercancel', (e) => { if (drag && e.pointerId === drag.id) { drag = null; if (G.quick) { G.quick.leave(); G.quick.unpart(); } } });
canvas.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id || drag.multi) return;
  if (e.pointerType === 'mouse' && !(e.buttons & 1)) { drag = null; if (G.quick) { G.quick.leave(); G.quick.unpart(); } return; }      // the button came up somewhere we did not see
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
  if (G.quick) {
    if (G.state === 'dive' && !G.paused) quickUi.stir(e.clientX, e.clientY, dx, dy, stirred());
    // (not the swipe that set the dive going. And a thumb that is sweeping fish aside is not one held down to stay beside a whale)
    if (G.state === 'dive' && !G.paused && !drag.swiped && G.quick.part((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2) && drag.moved > 30 && !drag.swept) { drag.swept = true; G.quick.leave(); }
    // a thumb pushed up the glass: down to the next meeting, as soon as it is plainly a swipe
    // (following a giant it may creep up by any amount: only a flick is a swipe then)
    if (G.quick.beside || G.quick.waiting) { const now = performance.now(); if (now - (drag.at || 0) > 180) { drag.at = now; drag.y0 = e.clientY; drag.x0 = e.clientX; } }
    const up = drag.y0 - e.clientY, across = Math.abs(e.clientX - drag.x0);
    if (!drag.swiped && up > 44 && up > across * 1.3 && G.state === 'dive' && !G.paused) { drag.swiped = true; G.quick.next(); }
    if (!drag.swiped) {
      // (the picture goes with the thumb by as much whatever the lens: closed down on something small, it turns less)
      const turn = peekTurn(camera.fov, baseFov);
      G.peekYaw = Math.max(-0.55, Math.min(0.55, G.peekYaw + dx * turn));
      G.peekPitch = Math.max(-0.4, Math.min(0.4, G.peekPitch - dy * turn));
    }
    return;
  }
  if (G.view === 'pilot') {
    G.lookYaw = Math.max(-2.0, Math.min(2.0, G.lookYaw + dx * 0.004));
    G.lookPitch = Math.max(-1.1, Math.min(1.1, G.lookPitch - dy * 0.004));
  } else {
    G.orbitAz -= dx * 0.006;
    G.orbitEl = Math.max(-1.2, Math.min(1.3, G.orbitEl + dy * 0.005));
  }
});
let wheelT = -1e9, wheelSum = 0, wheelFell = false;
canvas.addEventListener('wheel', (e) => {
  if (G.quick) {
    // A scroll down is a swipe up: one fall for one gesture of the wheel or the pad, however many events it sends
    // and however long it coasts (a pad goes on sending them for a second after the fingers have left it, longer
    // than a short fall takes). A gesture is over when the wheel has been quiet for a quarter of a second.
    const now = performance.now(), dy = e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1);      // (some browsers count in lines or pages)
    if (dy > 0) {
      if (now - wheelT > 250) { wheelSum = 0; wheelFell = false; }
      wheelT = now; wheelSum += dy;
      if (!wheelFell && wheelSum > 24 && G.state === 'dive' && !G.paused) { wheelFell = true; audio.start(); G.quick.next(); }
    }
  } else if (G.view !== 'pilot') G.orbitDist = Math.max(4, Math.min(30, G.orbitDist * (1 + Math.sign(e.deltaY) * 0.1)));
  e.preventDefault();
}, { passive: false });

document.addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'dive' && !G.paused && !params.has('debug')) setPaused(true); });
boot().catch(fail);
