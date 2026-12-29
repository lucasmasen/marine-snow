// The quick dive: the same sea, flown with one thumb.
//
// The full dive is a long, careful descent flown from a keyboard. This is the same water, the same
// animals at the same depths and the same seabed, taken as a string of meetings: swipe up and the sub
// falls to the next thing worth seeing, tap and the still camera takes its picture. Nothing is made
// up for it. Where an animal is met is a depth it really keeps to (life.js), how often it turns up
// follows how common the game already makes it, and the dive ends on the seabed at the thing the
// dive is named for. What is different is only who flies: the sub is carried down a line worked out
// here (subphysics.carry), not sunk by its own weight.
import * as THREE from '../vendor/three.module.js';
import * as phys from './subphysics.js';
import { SPECIES } from './species.js';
import { SITES } from './sites.js';
import { MIDWATER, LAMPFISH_LAYER } from './life.js';
import { ease } from './ease.js';
import { planRush, whaleFall, visitorAt, PASSERS, RUSH } from './rush.js';
import { LOOM, planLooms } from './loom.js';
import { Startle, chooseLooks } from './startle.js';
import { FLASH, flashFires } from './camera.js';

export const ZONES = [[0, 'sunlight zone'], [200, 'twilight zone'], [1000, 'midnight zone']];
export const zoneAt = (d) => { let z = ZONES[0][1]; for (const [top, name] of ZONES) if (d >= top) z = name; return z; };

export const DROP = {
  whale: 4.4,                      // s: the fall the whale climbs past in
  frenzy: 6,                       // s: the fall a dive can open with, in a ball of fish that a whale comes up through
  frenzyAgain: 0.7,                // the chance of it on a dive once that whale is in the logbook
  darkBy: 245,                     // m: how deep the last of the daylight is gone: no fall has its lamps out above this
  dark: 4.2,                         // s: a fall with the lamps out all the way
  darkFrom: 700, darkFar: 600,     // m: a second one, on a long dive: where it starts, at the least, and how far down it goes
  hunt: 4.8,                       // s: the fall in which something is heard clicking in the dark
  shot: 12,                        // m: nearer than this it is a picture: further off, a touch only lights it up
  huntAgain: 0.6,                  // the chance of it on a dive once the animal is in the logbook
  again: 0.72,                     // a second picture of it is taken from this share of the distance of the last, or nearer
  stay: 0.1,                       // held beside a giant the fall goes on at this share of its speed
  stayFor: 2.2,                    // s: for this long at the most, once to each giant
  twice: 0.6,                      // s: a tap this soon after a fish of the seabed was taken takes nothing else
  tap: 0.7,                        // s: a touch longer than this is not a tap
  stayAfter: 0.2,                  // s: a thumb down longer than this is holding, not tapping
  stayLens: 13,                    // degrees: how far the lens closes in on it
  whaleLamps: 0.9,                 // how far through it the lamps come up: till then it is seen by daylight
  lampsOut: 0.62,                  // how far through a fall into the dark the lamps go out
  lampsBelow: 80,        // m: the lamps come on by themselves below this (the still camera needs them from 90 m)
  clear: 45,             // m: the last meeting in open water is at least this far above the seabed
  first: [10, 20],       // m: the first meeting is this shallow whenever something lives there
  second: [90, 195],               // m: and where the second one is, at the deepest
  hover: 1.8,            // m: skids above the mud once the sub is down
  back: 4,               // m: how far short of the target's edge the sub comes down
  fallMin: 2.2, fallMax: 3.6,      // s: the shortest and the longest fall: long enough for what passes in it to be met and touched
  // Every fall is planned by those lengths, and what passes in it is planned with them (rush.js): cut a length short
  // and its second shoal no longer has room to come. So a fall is not made shorter to make the dive faster. It is
  // played faster: pace times as fast as planned, the sub, the snow and everything swimming past together, so that
  // all of it still comes and all of it comes sooner. hurry: and this many times as fast from a second swipe in the
  // same fall to its end: whoever swipes in a fall wants to be down there. (1 for a player who has asked for less
  // motion. No more than about 1.45 for pace: the hunter's clicks are half a second of the fall apart, and each is a
  // word on the glass.)
  pace: 1.3, hurry: 2,
  snow: 7,               // m/s: the fastest the snow is seen to pass the window, however fast the fall
  streak: 1.6,           // the longest the fall draws the snow out (1: as long as at the planned pace)
  near: 24,              // m: an animal is put in the water when the sub is this close to its depth
  closeStops: 3,         // the most things the sub noses up to on the seabed
  reach: 26,             // m: how far from where it came down it will go for one
  expose: 0.3,           // s: from a touch in the dark to the shutter, when the animal's light is at its height
  home: 5.5, rise: 15,   // s, m: the last of a dive: how long the sub is on its way up before the card, and how far it gets
  close: 1.45,           // of its own length: from this near it is worth a picture, and the prompt says so
  iris: 0.6, gone: 0.3,   // how much of the light the lens shuts out with it close by; s: from the last of it to the card
  homeAfter: 1.4,        // s: a swipe later than this into it goes straight to the card (one before that was a thumb still busy with the seabed)
  lead: 0.35,            // s: a dive that opens by itself waits this long at the surface, about as long as the loading card takes to lift
  rest: 0.45,            // s: the dark between two flashes of an animal that has been touched
};

// Animals of the open water this dive can meet: the depths they keep to, and how common they are.
export const OPEN_WATER = {
  ...Object.fromEntries(Object.entries(MIDWATER).map(([id, [lo, hi, w]]) => [id, { lo, hi, w }])),
  lampfish: { lo: LAMPFISH_LAYER[0], hi: LAMPFISH_LAYER[1], w: 1 },
};
// The ones that make their own light when something touches them: met once with the lamps off.
// (not the giant siphonophore: it is at its best going past, metre after metre of it, and that is how it is met in the dark)
export const GLOWS = ['atolla', 'helmet', 'vampire'];
// How far from the window each is met (m). The lens does the rest: see view().
export const MEET = { nettle: 2.7, larvacean: 2.6, nanomia: 1.7, praya: 4.6, comb: 1.3, helmet: 1.8, atolla: 1.7, vampire: 1.9, lampfish: 2.8 };
// How the picture is framed at a meeting: the animal takes this share of the window's height or of its width,
// whichever it reaches first, and the lens never closes down past `tight` degrees nor opens past the window's own.
// On the seabed the picture is the outside camera's, and that has a long lens: it closes down to `zoom` degrees.
// `ease`: how fast the lens goes to where it is wanted (1/s). `swing`: the lens (degrees) from which the outside
// camera's head turns at its full rate (see headRate).
export const FRAME = { tall: 0.5, wide: 0.62, tight: 22, zoom: 6, ease: 3.4, rush: 9, home: 8, swing: 40 };

// The angle of view (degrees, top to bottom) that frames something `w` by `h` metres, `d` metres off, in a
// window `aspect` times as wide as it is tall; never wider than `base`, the window's own, nor closer than `tight`.
export function lensFor(w, h, d, aspect, base, tight = FRAME.tight) {
  const need = Math.max(h / FRAME.tall, w / (FRAME.wide * aspect));
  return Math.min(base, Math.max(tight, (2 * Math.atan(need / (2 * Math.max(d, 0.1))) * 180) / Math.PI));
}
// The lens `dt` seconds on, on its way from `now` to `want` (degrees). It opens and closes by ratio: the same share
// of the picture each moment, and the same at any frame rate. (Moved by degrees, a degree is nothing at seventy
// and a sixth of the picture at six: a long lens let go jumped half open in a single frame.)
export const easeLens = (now, want, dt) => now * Math.pow(want / now, 1 - Math.exp(-FRAME.ease * dt));
// How fast the head turns to what it is looking at (1/s), through a lens of `fov` degrees. At a stop, at its full
// rate. On the move the lens may still be long (the player has just moved on from a close look, and it opens by
// ratio), and a turn of the head through a long lens is a whip of seabed across the window: it turns in proportion.
export const headRate = (fov, held) => 3 * (held ? 1 : Math.min(1, fov / FRAME.swing));
// A cut through black. `out`: the time the picture takes to go (s), `back`: to come back. `turn`: moving on from one
// close look to the next, the turn of the head (degrees) past which the move is a cut and not a swing.
export const CUT = { out: 0.13, back: 0.3, turn: 45 };
// How far the head has to turn (degrees) to look from `a` to `p`, both seen from `c`.
export function headTurn(c, a, p) {
  const ax = a.x - c.x, ay = a.y - c.y, az = a.z - c.z, px = p.x - c.x, py = p.y - c.y, pz = p.z - c.z;
  const n = Math.hypot(ax, ay, az) * Math.hypot(px, py, pz);
  return n > 0 ? (Math.acos(Math.min(1, Math.max(-1, (ax * px + ay * py + az * pz) / n))) * 180) / Math.PI : 0;
}
// One thing on the seabed, as the outside camera takes it. Where its middle is: a thing listed with its own size
// (the wreck's animals, targets.js) has it where it is listed; one with a model of its own on the mud (life.js)
// says where; for anything else the listed radius is taken for the thing's own, standing on the ground.
export const middleOf = (j, out) => (j.mid ? out.set(j.mid[0], j.mid[1], j.mid[2]) : out.set(j.x, j.y + (j.size ? 0 : j.r * 0.5), j.z));
// And the room it takes in the window from where the lens is: [across, up and down], in metres, with a little air
// round it. Something standing on the mud is looked down on: seen from above, its width is height in the picture too.
// (From above: along its own up, j.up, which on a cliff points out from the rock. The sub comes at a cliff bows on.)
export function outlineOf(j, lens, out = [0, 0]) {
  if (!j.box) { out[0] = out[1] = (j.size || j.r) * 2.3; return out; }
  const m = middleOf(j, _o), dx = lens.x - m.x, dy = lens.y - m.y, dz = lens.z - m.z, d = Math.max(Math.hypot(dx, dy, dz), 0.1);
  const u = j.up, s = Math.min(1, Math.abs(u ? dx * u[0] + dy * u[1] + dz * u[2] : dy) / d);
  out[0] = j.box[0] * 1.15; out[1] = (j.box[1] * Math.sqrt(1 - s * s) + j.box[0] * s) * 1.15;
  return out;
}

// The chance an animal turns up on one dive. The common ones nearly always do; the rare ones are a
// coin toss, which is what makes them worth a second dive. One not yet in the logbook is helped along.
export const chanceOf = (w, seen) => Math.min(1, Math.max(seen ? 0.4 : 0.8, 0.3 + 0.3 * w));
// The least water between two meetings (m): they thin out with depth, as the sea does.
export const gapAt = (d) => 16 + d * 0.14;
// How long a fall of so many metres takes (s): long enough to feel, never long enough to wait for.
export const fallTime = (m) => Math.min(DROP.fallMax, Math.max(DROP.fallMin, 1.9 + 0.32 * Math.log2(1 + Math.abs(m) / 12)));
export { ease };

// The meetings of one dive, shallowest first. floor = how deep the seabed is under the sub (m);
// seen = the logbook's species; rand = a source of numbers from 0 to 1.
export function planDrop({ floor, seen = {}, rand = Math.random }) {
  const deepest = floor - DROP.clear, picks = [];
  for (const [id, b] of Object.entries(OPEN_WATER)) {
    const lo = Math.max(b.lo + 4, 8), hi = Math.min(b.hi - 4, deepest);
    if (!(hi > lo)) continue;
    const roll = rand(), where = rand();
    if (roll > chanceOf(b.w, !!seen[id])) continue;
    // nearer the top of its range than the bottom: the upper sea is where the crowd is
    picks.push({ id, lo, hi, depth: lo + (hi - lo) * Math.pow(where, 1.7) });
  }
  // one of the light-makers again, with the lamps off, in the lower half of where it lives
  const dark = GLOWS.map((id) => ({ id, lo: Math.max(OPEN_WATER[id].lo + 4, 260), hi: Math.min(OPEN_WATER[id].hi - 4, deepest) })).filter((g) => g.hi > g.lo);
  if (dark.length) {
    const fresh = dark.filter((g) => !picks.some((p) => p.id === g.id));
    const from = fresh.length ? fresh : dark, g = from[Math.min(from.length - 1, Math.floor(rand() * from.length))];
    picks.push({ ...g, dark: true, depth: g.lo + (g.hi - g.lo) * (0.5 + 0.5 * rand()) });
  }
  // the first swipe always finds something, and finds it in daylight
  const top = picks.filter((p) => !p.dark && p.lo < DROP.first[1]).sort((a, b) => a.lo - b.lo)[0];
  if (top) top.depth = Math.max(top.lo, DROP.first[0]) + (Math.min(top.hi, DROP.first[1]) - Math.max(top.lo, DROP.first[0])) * rand();
  // and the second is never far down either: the fall to it goes through the whale's water (whaleFall in rush.js)
  const [near, far] = DROP.second, up = picks.filter((p) => !p.dark && p !== top);
  if (top && !up.some((p) => p.depth <= far)) {
    let p = up.filter((q) => q.lo < far && q.hi > near).sort((a, b) => a.depth - b.depth)[0];
    if (!p) { const l = Object.entries(OPEN_WATER).filter(([id, b]) => id !== top.id && b.lo + 4 < far && b.hi - 4 > near), [id, b] = l[Math.min(l.length - 1, Math.floor(rand() * l.length))]; p = { id, lo: b.lo + 4, hi: b.hi - 4 }; picks.push(p); }
    const a = Math.max(p.lo, near);
    p.depth = a + (Math.min(p.hi, far) - a) * rand();
  }
  picks.sort((a, b) => a.depth - b.depth);
  const stops = [], night = picks.find((p) => p.dark);
  let last = -Infinity, nightDone = !night;
  for (const p of picks) {
    const need = stops.length ? last + gapAt(last) : 0;
    if (p.depth < need) { if (need >= p.hi) continue; p.depth = need + (Math.min(p.hi, need + gapAt(need)) - need) * 0.5 * rand(); }
    // the meeting in the dark is the one a dive keeps: nothing above it is put so close that it is crowded out
    if (!nightDone && p !== night && p.depth + gapAt(p.depth) > night.depth) continue;
    if (p === night) nightDone = true;
    stops.push({ kind: p.dark ? 'glow' : p.id === 'lampfish' ? 'school' : 'swim', id: p.id, depth: Math.round(p.depth) });
    last = p.depth;
  }
  return stops;
}

// The falls between those stops, as what goes past is planned by them (rush.js): from, to, how long each lasts, and how
// deep it is watched from the pilot's seat (the last one is left for the camera outside, near the bottom). lit: how far
// through it the lamps stay on.
export function fallsOf(stops, hunts = false, frenzy = false) {
  let from = 0, last = -9;
  const list = stops.filter((st) => st.kind !== 'close').map((st, k) => {
    const whale = whaleFall(k, from, st.depth), f = { from, to: st.depth, whale, meets: st.id, lit: st.kind === 'glow' ? DROP.lampsOut : 9, until: st.kind === 'floor' ? st.depth - DROP.near : st.depth, T: whale ? DROP.whale : fallTime(st.depth - from) };
    // The one that ends at a meeting in the dark is in the dark all the way: the lamps go out as it begins.
    f.dark = st.kind === 'glow' && !whale;
    from = st.depth; return f;
  });
  // and on a long dive so is the longest of the others that nobody sees the floor in, unless it is next to that one
  const free = (k) => list[k].from >= DROP.darkFrom && list[k].to - list[k].from >= DROP.darkFar && k < list.length - 1 && ![k - 1, k, k + 1].some((q) => list[q] && list[q].dark);
  const more = list.map((f, k) => k).filter(free).sort((a, b) => list[b].to - list[b].from - (list[a].to - list[a].from))[0];
  if (more !== undefined) list[more].dark = true;
  // and in one that lies in the sperm whale's water all the way, on a dive that goes on well below it, that is what comes:
  // not next to one lit by the animals if there is another, nor (if there is) ending at the giant siphonophore, which
  // would come up across it
  if (hunts && from > PASSERS.sperm.band[1]) {
    const [lo, hi] = PASSERS.sperm.band, fit = list.map((f, k) => k).filter((k) => !list[k].dark && !list[k].whale && k < list.length - 1 && list[k].from >= lo && list[k].to <= hi);
    const alone = fit.filter((k) => !(list[k - 1] || {}).dark && !(list[k + 1] || {}).dark), k = alone.find((k) => list[k].meets !== 'praya') ?? (alone.length ? alone : fit)[0];
    if (k !== undefined) Object.assign(list[k], { hunt: true, T: DROP.hunt });
  }
  // (the dive that opens in a ball of fish: its first fall is long enough for the whale to come up through them)
  if (frenzy && list.length > 1 && !list[0].dark && !list[0].hunt && list[0].to <= PASSERS.humpback.band[1] && list[0].to >= 8) Object.assign(list[0], { frenzy: true, T: DROP.frenzy });
  // (how far through it the lamps go out: as it begins, or where it is dark enough)
  for (const f of list) if (f.dark) { f.T = DROP.dark; f.darkAt = 0; while (f.darkAt < 0.7 && f.from + (f.to - f.from) * ease(f.darkAt) < DROP.darkBy) f.darkAt += 0.01; }
  return list;
}

// Where the sub comes down: short of the target on the side the full dive comes at it from, facing it.
export function dropPoint(site, main) {
  const dx = site.start.dx - main.x, dz = site.start.dz - main.z, d = Math.hypot(dx, dz) || 1;
  const off = main.r + DROP.back, x = main.x + (dx / d) * off, z = main.z + (dz / d) * off;
  return { x, z, yaw: Math.atan2(main.x - x, -(main.z - z)) };
}

// The dive after this one: the sites in order of depth, and round again.
export function nextSite(site) {
  const order = [...SITES].sort((a, b) => a.targetDepth - b.targetDepth);
  return order[(order.findIndex((s) => s.id === site.id) + 1) % order.length];
}

const KEY = 'marine-snow-quick-v1';
export function loadQuick() {
  try { const q = JSON.parse(localStorage.getItem(KEY)); if (q && typeof q.dives === 'number') return q; } catch (e) { /* first visit, or storage is off */ }
  return { dives: 0, next: null };
}
export function saveQuick(q) { try { localStorage.setItem(KEY, JSON.stringify(q)); } catch (e) { /* the dive still works */ } }

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _o = new THREE.Vector3(), _t = new THREE.Vector3();
const _span = [0, 0];
const UP = new THREE.Vector3(0, 1, 0);
const _n = [0, 1, 0];
const OPEN = [3, 5, 7, 9, 12, 15].flatMap((a) => [-3, 0, 3].map((b) => [a, b])).concat([[4, -6], [4, 6], [6, -8], [6, 8]]);      // where the last one swims, before the window: ahead and across (m)
const STEEP = 0.45;      // how far the ground's normal leans from upright (0 level, 1 a cliff) before it counts as a face: a slope of about 1 in 2
const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// The photographs as the end card lays them out: the latest one of each kind; the visitor from the end of the dive first,
// then the big animals by their size, then the rest in the order they were met.
export function album(photos, visitor) {
  const last = new Map(); for (const p of photos) { const at = last.has(p.id) ? last.get(p.id).at : last.size; last.set(p.id, { p, at }); }
  const size = (id) => id === visitor ? 1e3 : PASSERS[id] && (PASSERS[id].form === 'giant' || PASSERS[id].form === 'escort') ? PASSERS[id].len : 0;
  return [...last.values()].sort((a, b) => size(b.p.id) - size(a.p.id) || a.at - b.at).map((e) => e.p);
}

export class Drop {
  // ui: the quick dive's own readouts (dropui.js), or null. shake: (pattern) => a buzz in the hand. still: where
  // the still camera's lens is on the sub, in the sub's own frame (x to starboard, y up, z astern).
  // auto: the first fall is not waited for. The dive opens on the surface and goes under by itself, so that the
  // first thing anyone is asked to do is touch an animal, not read how to start. (A page that opened on empty
  // water and a line of instructions had nothing alive on it until its visitor had worked out what to do.)
  constructor({ site, sub, seabed, life, targets, mission, camera, audio, env, ui = null, book, rand = Math.random, silt = null, groundAt = null, shake = () => {}, onEnd = () => {}, still = new THREE.Vector3(0.7, -0.6, -2.2), calm = false, auto = false, rush = null, parade = null, frenzy = false, hidden = null }) {
    this.hidden = hidden;      // (point) => is the sub's own basket between the pilot's eye and it? The page knows the sub's shape; nothing is hidden without it
    this.parade = parade; this.caught = -9; this.crossed = null;      // what swims past on the seabed (parade.js), and which of them the camera is to take
    this.rush = rush; this.snapped = null;      // what goes past in the falls (rush.js), and what of it was caught
    this.calm = calm;      // the player has asked their device for less motion: no streaked snow, no widening of the view in a fall
    this.auto = auto; this.lead = auto ? DROP.lead : 0;
    Object.assign(this, { site, sub, seabed, life, targets, mission, camera, audio, env, ui, book, rand, shake, onEnd, still });
    this.floor = -seabed.height(sub.x, sub.z);
    this.stops = planDrop({ floor: this.floor, seen: book.species, rand });
    this.stops.push({ kind: 'floor', id: targets.main.id, depth: Math.round(this.floor - phys.SUB.skid - DROP.hover) });
    // what will pass in each fall is settled now, so that every shape of it can be built before the dive begins
    const hunts = !rush || !book.species.sperm || rand() < DROP.huntAgain;
    // frenzy: the dive may open in a ball of anchovies (main.js asks for it; nothing else does). Always, till the whale
    // that comes up through it is in the logbook; most times after.
    this.frenzy = !!rush && frenzy && (!book.species.humpback || rand() < DROP.frenzyAgain); this.swept = false;
    this.falls = rush ? fallsOf(this.stops, hunts, this.frenzy) : [];
    this.passing = rush ? planRush({ calm, rand, seen: book.species, falls: this.falls }) : [];
    this.startle = new Startle({ life, targets, seabed, silt, groundAt, rand, calm });
    // and what comes by as it leaves the seabed again
    this.visitor = rush ? visitorAt(site.id) : null;
    // and what the flash brings at some of the stops on the way down (loom.js)
    this.looms = rush ? planLooms({ stops: this.stops, falls: this.falls, passing: this.passing, seen: book.species, visitor: this.visitor, calm, rand }) : {};
    this.brings = null;
    // (with nothing down there to see by its own light, the lamps go out only near the end of the fall)
    this.falls.forEach((f, k) => { if (f.dark && !this.passing[k].some((e) => e.as || PASSERS[e.id].spin)) f.darkAt = DROP.lampsOut; });
    this.i = -1; this.mode = 'hold'; this.move = null; this.queued = false; this.hurried = false;      // (hurried: a fall of this dive has been hurried by a second swipe)
    this.going = new Set();      // the kinds photographed as they went past in a fall
    this.hero = null; this.look = { yaw: 0, pitch: 0 };
    // which eyes the picture is seen through: the pilot's, or on the seabed the still camera's own, out on
    // its post beside the basket, which can look down at the mud without the basket in the way
    this.cam = 'pilot'; this.cut = null; this.dip = 0; this.aim = new THREE.Vector3(); this.aimed = false;
    this.t = 0; this.idle = 0; this.drag = 0; this.streak = 0;
    // a first dive is shown what a thumb can do as it goes; after that the prompt waits for a thumb gone still
    this.teach = !Object.keys(book.species).length;
    // keeping a giant company: how much of its speed the fall has (1: all of it), the thumb that is down, and the giant
    this.slow = 1; this.thumb = null; this.beside = null; this.kept = new Set(); this.stays = 0;
    this.taken = new Set(); this.fresh = []; this.shots = 0; this.photos = [];
    this.iris = 1; this.zone = zoneAt(0); this.lampsWere = false; this.ended = false;
    sub.lights = 0;
    if (ui) { ui.begin(this); ui.caption({ title: site.name, sub: `${Math.round(this.floor).toLocaleString('en-US')} m down`, hint: auto ? '' : 'swipe up to dive' }); }
  }

  get stop() { return this.i >= 0 ? this.stops[this.i] : null; }
  get depth() { return phys.depthOf(this.sub); }

  // The next meeting. A swipe during a fall is kept for when it lands, so a fast thumb is not ignored. Not so in
  // the fall a self-starting dive opens with: a swipe then was made before there was anything to swipe past (it is
  // what a thumb does to any page that has just opened), and kept, it carried the sub straight by the first animal.
  next() {
    const held = !!this.thumb, stayed = this.leave(); if (held) this.press();      // (stayed: it was beside a giant, and letting go of it has made the sound of the fall going on)
    if (this.ended) return false;
    if (this.move && this.move.home) { if (this.move.t > DROP.homeAfter) this.finish(); return false; }
    // (in the ball of fish a thumb pushed up the glass is sweeping them aside, not hurrying on)
    if (this.mode !== 'hold') {
      if (this.move && (this.move.opening || this.move.frenzy)) return false;
      // (and from here the fall is hurried, where it can be: see pace. The rush of water is cut to the time that is left)
      const was = this.pace; this.queued = true;
      if (this.pace > was) { this.hurried = true; if (this.audio && !stayed) this.audio.rush(Math.max(0.5, (this.move.T - this.move.t) / DROP.hurry), 0.7); this.shake(6); }
      return false;
    }
    if (this.i >= this.stops.length - 1) { if (!this.rise()) this.finish(); return true; }
    const s = this.sub, to = this.stops[this.i + 1]; this.brings = null;
    if (this.i < 0) phys.ventBallast(s);
    this.release();
    const opening = this.auto && this.i < 0;      // whether it went under by itself or a thumb hurried it
    const m = this.move = { x0: s.x, y0: s.y, z0: s.z, x1: s.x, y1: -to.depth, z1: s.z, yaw0: s.yaw, yaw1: s.yaw, t: 0, met: false, to, opening };
    // the open water is seen from the pilot's seat; the seabed, once the sub is down on it, from the camera outside
    const eyes = to.kind === 'close' ? 'still' : to.kind === 'floor' ? this.cam : 'pilot';
    if (eyes !== this.cam) this.cut = { to: eyes, t: 0 };
    // From one thing on the seabed to the next the eyes are the same eyes. A small turn of the head is a swing. A big
    // one is a cut, as an editor would make it: swung that far, a second and more of seabed streaked across the
    // window, and through a lens still long it was thrown clean off it (eight moves in eleven on the four sites
    // turned 60 degrees or more). The picture goes out on the animal as it was looked at, and comes back on the
    // next one: step() holds the sub till the dark, jump() is the dark. (met: the next one is not looked at before
    // that; nothing is, and the head and the lens keep where they are)
    else if (to.kind === 'close' && this.aimed && headTurn(this.camera.position, this.aim, middleOf(to.subject, _c)) > CUT.turn) {
      // (swiped on while the landing's own change of eyes is still coming back, it goes dark again from there)
      this.cut = { to: eyes, t: this.dip * CUT.out, move: m };
      m.met = m.framed = true;
    }
    if (to.kind === 'close') {
      Object.assign(m, { x1: to.pose.x, y1: to.pose.y, z1: to.pose.z, yaw1: to.pose.yaw });
      m.T = clamp(0.9 + Math.hypot(m.x1 - m.x0, m.z1 - m.z0) * 0.09, 1.1, 2.4);
      this.mode = 'glide';
    } else {
      const f = this.falls[this.i + 1]; this.kept.clear();
      m.T = f ? f.T : fallTime(m.y1 - m.y0); m.whale = !!f && f.whale; m.hunt = !!f && !!f.hunt; m.frenzy = !!f && !!f.frenzy;
      this.mode = 'fall';
      if (this.slow > DROP.pace) this.slow = DROP.pace;      // (a fall that was hurried does not hand its hurry to the next)
      if (this.audio) this.audio.rush(m.T / this.pace, m.hunt ? 0.35 : 1);
      if (this.rush) { const f = this.falls[this.i + 1] || {}; m.dark = !!f.dark; m.darkAt = f.darkAt || 0; this.rush.begin(this.passing[this.i + 1] || [], m.T, s.yaw, this.camera.position, s.y, m.dark); }
    }
    this.idle = 0;
    // (the fall a dive opens with keeps the site's name on the glass: it is the only time it is shown)
    if (this.ui && !opening) this.ui.leave();
    return true;
  }

  // A thumb on the glass in the ball of fish: they make way along the line it looks down. nx, ny: -1..1 on the window.
  // (unpart: the thumb is off the glass)
  part(nx, ny) { if (!this.rush || this.mode !== 'fall' || this.ended || !this.rush.part(nx, ny, this.camera)) { this.finger = null; return false; } this.finger = [nx, ny]; this.swept = true; return true; }
  unpart() { this.finger = null; }

  // The seabed is done with. The picture goes to the pilot's seat, the sub lifts off with its face to open water, and
  // something comes to look at it. Returns false where nothing does.
  rise() {
    const s = this.sub, d = this.visitor && PASSERS[this.visitor], deep = this.depth;
    if (!d || deep > d.band[1] || deep - DROP.rise < d.band[0]) return false;
    this.release();
    this.move = { home: true, to: { kind: 'home' }, met: true, x0: s.x, y0: s.y, z0: s.z, x1: s.x, y1: s.y + DROP.rise, z1: s.z, yaw0: s.yaw, yaw1: s.yaw + this.openWater(), t: 0, T: DROP.home };
    this.cut = { to: 'pilot', t: 0, move: this.move }; this.mode = 'glide'; this.idle = 0;
    if (this.ui) this.ui.leave();
    return true;
  }
  // How far to turn for the most open water: the least turn that has none of the ground, and nothing that stands on it,
  // where the visitor will swim; or else the way that has the least.
  openWater() {
    const s = this.sub; let best = 0, least = 1e9;
    for (let i = 0; i < 24; i++) {
      const a = (i % 2 ? -1 : 1) * Math.ceil(i / 2) * (Math.PI / 12), sy = Math.sin(s.yaw + a), cy = Math.cos(s.yaw + a); let up = -1e9;
      for (const [ahead, side] of OPEN) { const x = s.x + sy * ahead + cy * side, z = s.z - cy * ahead + sy * side, g = this.seabed.height(x, z); up = Math.max(up, (this.targets.top ? this.targets.top(x, z, g) : g) - s.y - ahead * 0.02); }
      const cost = Math.max(up, 0.4) + Math.abs(a) * 0.05; if (cost < least) { least = cost; best = a; }
    }
    return best;
  }
  // The black frame of that cut: the sub is turned, the lens opened out, and next tick, from the pilot's own seat, the
  // water is told what is in it.
  turnOut(m) { this.rush.clear(); if (this.parade) this.parade.clear(); this.sub.yaw = m.yaw0 = m.yaw1; this.look.yaw = 0; this.look.pitch = -0.3; this.mode = 'fall'; m.due = true; if (this.base) { this.camera.fov = this.view(this.base); this.camera.updateProjectionMatrix(); } }

  // While it is there: the lens stops down as it comes near (left to itself the camera makes anything that fills the middle
  // of the picture as bright as mud, and a dark animal white); and when it has gone, the dive is over.
  watch(m, dt) {
    const f = this.rush.visiting, d = f && this.rush.rowOf(f), far = f ? this.rush.at(f, _b).distanceTo(this.camera.position) : 1e9, near = f ? clamp((d.len * 2.4 - far) / (d.len * 1.6), 0, 1) : 0;
    this.iris += ((1 - DROP.iris * near) - this.iris) * Math.min(1, dt * 6);
    // (the edges of a wide window are out of the light of the lamps)
    const wide = this.camera.aspect > 1 ? 0.6 : 1; m.far = far;
    let seen = false; if (f) for (const a of [-0.5, -0.25, 0, 0.25, 0.5]) { this.rush.at(f, _b, a * d.len).project(this.camera); seen = seen || (_b.z < 1 && Math.abs(_b.x) < wide && Math.abs(_b.y) < 1); }
    m.near = seen && far < d.len * DROP.close;
    if (seen) { m.seen = true; m.gone = 0; } else if (m.seen && (m.gone = (m.gone || 0) + dt) > DROP.gone && m.t > m.T * 0.6) m.t = m.T;
  }

  // A tap: a photograph, or with the lamps off a nudge that makes the animal light up. Returns true
  // when the still camera should fire.
  tap(nx = 0, ny = 0) {
    if (this.ended) return false;
    const by = this.touching(nx, ny);
    if (this.mode === 'hold') this.idle = 0;
    // (a second tap straight after one was taken is the same thumb, not a picture of what is behind them)
    if ((this.wide || this.landing) && this.t - this.caught < DROP.twice) { this.parade.scare(this.camera.position); return false; }
    if (by) {
      if (!this.taken.has(this.parade.d.id)) { this.crossed = by; return true; }
      this.parade.scare(this.camera.position); if (this.audio) this.audio.switch();
      if (this.landing || this.stop.shot) return false;      // (one is in the album: the rest only bolt, and what they were in front of can be taken)
    }
    if (this.mode === 'fall') return this.landing ? false : this.snatch(nx, ny);
    if (this.mode !== 'hold') return false;
    // at the surface there is nothing to photograph: a touch there is taken to mean "go" (it used to fire the
    // camera at empty water and answer "Nothing in the frame")
    if (this.i < 0) { this.next(); return false; }
    if (this.looming) { const hit = this.loomAt(nx, ny); if (hit) return this.catch(hit); }
    const st = this.stop;
    if (st && st.kind === 'glow' && this.hero && this.hero.sw) {
      // touched, it lights up; and the camera, with nothing else to see by, opens on that light
      const sw = this.hero.sw;
      sw.calm = false; sw.flash = 1;
      this.pokes = (this.pokes || 0) + 1;
      if (this.audio) this.audio.glow(this.pokes);
      this.shake(12);
      if (!st.shot && !(this.expose > 0)) this.expose = DROP.expose;
      if (this.ui && this.pokes === 1) this.ui.caption({ title: SPECIES[st.id].name, sub: SPECIES[st.id].latin, text: SPECIES[st.id].fact, hint: 'swipe up to go on' });
      return false;
    }
    return true;
  }

  // the one going by at a stop, if it is under the thumb
  // (what is out of the light by then is not taken: Rush.litOf)
  loomAt(nx, ny) { const hit = this.rush.catchAt(nx, ny, this.camera, (id) => !this.taken.has(id)); return hit && hit.f.path && hit.f.path.by ? hit : null; }

  // A tap in a fall: whatever is going past under the thumb. The flash scatters a shoal every time; the picture is
  // taken the first time a kind is caught on this dive. Nothing there costs nothing.
  snatch(nx, ny) { const hit = this.under(nx, ny); return !!hit && this.catch(hit); }

  // what is going past under a thumb, if anything is
  under(nx, ny) {
    this.down = this.parade && (this.wide || this.landing) && !this.ended ? { f: this.reach(nx, ny), t: this.t } : null;
    if (this.landing) return null;      // (seen from outside by now: what was going past the window is behind it)
    // (the hunter's fall: wherever the thumb comes down, there is nothing else out there)
    if (this.rush && this.mode === 'fall' && this.move && this.move.hunt) return this.rush.hunter(this.camera, this.hidden);
    return this.mode !== 'fall' || this.blind || !this.rush ? null : this.rush.catchAt(nx, ny, this.camera, (id) => !this.taken.has(id), this.night, this.hidden);
  }

  // Is this the wide look at the seabed, before the sub noses up to anything?
  get wide() { return this.mode === 'hold' && !!this.stop && this.stop.kind === 'floor'; }
  // And the last of the way down to it, already seen by the camera outside: they are coming by.
  get landing() { return this.mode === 'fall' && this.cam === 'still' && !!this.move && this.move.to.kind === 'floor'; }
  // Is the first of them asked for on the glass? (That is said before what else there is to do here.)
  get calling() { return ((!!this.parade && this.wide && this.parade.sent < 2) || !!this.looming) && !!this.lure; }
  // The one of those swimming past that was under the thumb as it came down, or is now.
  touching(nx, ny) {
    if (!this.parade || !(this.wide || this.landing)) return null;
    const d = this.down; this.down = null;
    if (d && d.f && d.f.on && this.t - d.t < DROP.tap && this.parade.inView(d.f, this.camera)) return d.f;
    return this.reach(nx, ny) || (d && d.f ? this.parade.nearest(this.camera) : null);      // (a slow thumb: that one has gone, but another is here)
  }
  // (not while the picture is still black from the cut)
  reach(nx, ny) { return this.dip > 0.3 ? null : this.parade.catchAt(nx, ny, this.camera); }

  // A thumb comes down on the glass, and lifts. Held there while a giant goes by, the sub falls with it for a moment
  // instead of past it; lifting takes its picture and lets it go. Returns true if that is what the thumb was doing.
  // (small: it came down on something else that can be photographed: that is a tap until it has been too long for one)
  press(small = false) { this.thumb = { t: 0, after: small ? DROP.tap : DROP.stayAfter }; }
  lift() { this.thumb = null; return !!this.beside && this.leave(true); }
  leave(picture = false) {
    const b = this.beside; this.thumb = null; if (!b) return false;
    this.beside = null;
    if (this.audio && this.move) this.audio.rush(Math.max(0.6, (this.move.T - this.move.t) / this.pace), 0.7);
    const hit = picture && b.f.on ? this.rush.face(b.f, this.camera, this.hidden) : null;
    if (hit && this.catch(hit, true)) this.fire = true;
    return true;
  }
  // once a tick: is there a giant beside the window for the thumb that is held, and is there time left with this one?
  keep(dt) {
    const p = this.thumb, b = this.beside;
    if (p) p.t += dt;
    if (b) { b.t += dt; if (this.mode !== 'fall' || !b.f.on) this.leave(); else if (b.t >= DROP.stayFor) this.leave(true); else this.rush.level(b.f, this.camera, dt); }
    else if (p && p.t > p.after && this.canStay) {
      const f = this.rush.alongside(this.camera);
      if (f && !this.kept.has(f)) { this.beside = { f, t: 0 }; this.kept.add(f); this.stays++; this.shake([12, 60, 8]); if (this.audio) this.audio.linger(); }
      // too late to stay with it: the thumb that is down for it takes its picture there and then, while there is one to take
      else if (!f && this.rush.great && !this.rush.coming(this.camera) && !this.kept.has(this.rush.great)) { const hit = this.rush.face(this.rush.great, this.camera, this.hidden); if (hit) { this.kept.add(hit.f); if (!this.taken.has(hit.id) && this.catch(hit)) this.fire = true; } }
    }
    const want = this.beside ? DROP.stay : this.pace;
    this.slow += (want - this.slow) * Math.min(1, dt * (this.beside ? 9 : 5));
    if (!this.beside && Math.abs(this.slow - want) < 0.005) this.slow = want;
  }
  // How fast the fall is being played, against how it was planned (DROP.pace). Not the ride home, which is something
  // come to look at the sub and no fall; and not the last fall, onto the seabed: the sub is seen from outside for the
  // end of it, a second and a quarter as planned, and what lives on the seabed is first within reach in that time.
  // Hurried, not the falls an animal's own light or its clicks keep time in: at twice the pace the clicks came four
  // to the second, and a light had a fifth of a second to come up in.
  get pace() {
    const m = this.move;
    if (this.calm || this.mode !== 'fall' || !m || m.home || m.to.kind === 'floor') return 1;
    return this.queued && !m.dark && !m.hunt ? DROP.hurry : DROP.pace;
  }
  get left() { return this.beside ? 1 - this.beside.t / DROP.stayFor : 0; }      // the share of that time still to come
  // held, and the giant is not beside the sub yet
  get waiting() { const p = this.thumb; if (!p || this.beside || p.t < p.after || !this.canStay) return false; const f = this.rush.coming(this.camera); return !!f && !this.kept.has(f); }
  get canStay() { return !!this.rush && this.mode === 'fall' && !this.queued && !this.stalked && !this.night && !this.blind; }

  catch(hit, stayed = false) {
    if (!(this.mode === 'fall' || (hit.f.path && hit.f.path.by)) || !hit.f.on) return false;      // (the sub got there first)
    this.shake(10);
    // (one taken from beside it is a better picture than one snatched as it went, if its head is in it)
    if (stayed) { if (this.taken.has(hit.id) && !(hit.along > 0)) return false; this.snapped = hit; this.shotAt = hit.d; this.shotDark = false; return true; }
    // (one that fishes with a light brightens it like the rest, but there is an animal behind it that only the flash will show)
    if (hit.own || PASSERS[hit.id].lure) { this.rush.touch(hit); if (this.audio) this.audio.glow(this.sung = (this.sung || 0) + 1); if (this.taken.has(hit.id)) return false; }
    // every touch lights the hunter up; and a picture from much nearer takes the place of the one before
    if (hit.f.path && hit.f.path.hunt) { if (hit.d > DROP.shot || (this.taken.has(hit.id) && !(hit.along > 4 && (hit.d < this.shotAt * DROP.again || (this.shotDark && !this.stalked))))) { this.wink = hit; return false; } this.snapped = hit; this.shotAt = hit.d; this.shotDark = this.move.t < this.move.T * RUSH.up + 0.08; return true; }
    // the visitor at the end can be taken whatever was taken on the way down, and again from nearer: the best of them is kept
    if (hit.f.path && hit.f.path.visit) { const m = this.move, d = this.rush.at(hit.f, _b).distanceTo(this.camera.position); if (m.shotAt && d > m.shotAt * DROP.again) { if (this.audio) this.audio.switch(); return false; } m.shotAt = d; this.snapped = hit; return true; }
    if (this.taken.has(hit.id)) { this.rush.scare(hit); if (this.audio) this.audio.switch(); return false; }
    this.snapped = hit;
    return true;
  }

  // Nothing passing can be seen: the lamps are out, below the daylight. (The whale's own fall is by daylight all the way.)
  get blind() { return this.sub.lights === 0 && this.depth > FLASH.daylight && !(this.move && (this.move.whale || this.move.dark || this.move.hunt)); }

  // The part of the hunter's fall before the lamps come up: nothing to see by but the flash.
  get stalked() { const m = this.move; return !!m && m.hunt && this.mode === 'fall' && m.t < m.T * RUSH.up; }

  // The part of a fall that is in the dark: only what makes its own light can be seen, or caught.
  get night() { const m = this.move; return !!m && m.dark && this.mode === 'fall' && m.t >= m.T * m.darkAt; }

  // The prompt in a fall, for a pilot who has never caught anything going past: only while there is something to catch,
  // and not after the first few falls (it has been read by then).
  get lure() {
    if (this.beside) return 'let go to take its picture';
    if (this.looming) { const by = this.rush.showing, id = by && this.rush.idOf(by); return by && !this.taken.has(id) && !this.book.species[id] ? `tap the ${PASSERS[id].call}` : ''; }
    if ((this.wide || this.landing) && this.parade) { const id = this.parade.d.id; return !this.taken.has(id) && !this.book.species[id] && this.parade.shows(this.camera) ? `tap the ${this.parade.d.call}` : ''; }
    if (this.move && this.move.home) {
      const m = this.move, d = PASSERS[this.visitor]; if (!m.near || this.mode !== 'fall') return '';
      return m.shotAt ? (m.shotAt > d.len * 1.15 && m.far < m.shotAt * DROP.again ? 'closer now: tap again' : '') : this.book.species[this.visitor] ? '' : `tap the ${d.call}`;
    }
    if (this.rush && this.rush.great && !this.stays && this.canStay && this.move) { const f = this.rush.coming(this.camera); return !f || this.taken.has(this.rush.idOf(f)) ? '' : this.waiting ? 'keep holding' : 'hold to stay with it'; }
    if (this.rush && this.rush.ball && this.mode === 'fall' && !this.swept && this.rush.ball.t > 0.9) return 'sweep the fish aside';
    if (this.stalked) return this.rush.heard && this.rush.heard.n > 2 && !this.taken.has('sperm') ? 'tap the dark' : '';
    if (this.rush && this.mode === 'fall' && this.move && this.night) return this.rush.lights && !this.sung ? 'tap the lights' : '';
    // (and for one who has dived before, once a dive, in the fall after the second stop: a swipe in a fall hurries it)
    const m = this.move, hurry = !this.teach && !this.hurried && !this.queued && this.i === 1 && this.mode === 'fall' && !!m && m.t > 0.5 && this.pace === DROP.pace && !m.dark && !m.hunt && !m.whale ? 'swipe again to hurry on' : '';
    if (!this.rush || this.mode !== 'fall' || this.i > 2 || !this.rush.call || this.blind || (this.move && this.move.frenzy) || Object.keys(PASSERS).some((id) => SPECIES[id].passes && this.book.species[id])) return hurry;
    return this.rush.call === 'them' ? 'tap them as they pass' : `tap the ${this.rush.call}`;
  }

  // Is this a meeting in the dark, the animal seen by its own light and no other?
  get ownLight() { const st = this.stop; return !!st && st.kind === 'glow' && this.mode === 'hold'; }

  // What the still camera takes: the animal the sub came to see if it is in the window, else whatever is
  // under the cross-hairs. undefined while the flash is still charging; null for nothing at all.
  shoot(ctx) {
    // (where it has got to by now, not where it was under the thumb; and they take fright at the flash, not before it)
    if (this.snapped) { const h = this.snapped, p = this.rush.at(h.f, _b, h.along); this.snapped = null; this.fright = h; return { id: h.id, own: h.own, d: p.distanceTo(ctx.camera.position), r: h.r, x: p.x, y: p.y, z: p.z }; }
    if (this.crossed) { const f = this.crossed; this.crossed = null; if (!f.on) return undefined; this.crossing = f; return this.parade.hit(f, ctx.camera); }
    const base = this.mission.shoot(ctx);
    if (base === undefined) return undefined;
    const hero = this.heroHit(ctx);
    if (hero || !base) return hero || base;
    // (what is under the cross-hairs is found by the room given to aim at it, and through a long lens that room is
    // wider than the window: a thing with no part of it in the picture is not what was photographed)
    const cam = ctx.camera, real = base.size || base.r, t = Math.tan((cam.fov * Math.PI) / 360) * base.d, m = base.mid;
    if (m) _b.set(m[0], m[1], m[2]); else _b.set(base.x, base.y, base.z);
    _b.project(cam);
    // how far outside the window its middle is, across and up, in metres where it lies: off a corner, both count
    const ex = Math.max(0, Math.abs(_b.x) - 1) * t * cam.aspect, ey = Math.max(0, Math.abs(_b.y) - 1) * t;
    return _b.z < 1 && ex * ex + ey * ey < real * real ? base : null;
  }

  heroHit(ctx) {
    const h = this.hero;
    if (!h || !(flashFires(ctx.lampLevel, this.depth) || (h.sw && h.sw.flash > 0.15))) return null;
    const cam = ctx.camera;
    _b.copy(h.at(_a)).project(cam);
    if (!(_b.z < 1 && Math.abs(_b.x) < 0.96 && Math.abs(_b.y) < 0.96)) return null;
    // the camera is told where the animal is listed, as it is for any other photograph: it frames from there
    // (and, for one of the wreck's own, which says its size, where its middle is: see meet)
    const p = h.pos(_a), d = p.distanceTo(cam.position);
    if (d > 30 || d < 0.2) return null;
    return { id: h.id, d, r: h.r, size: h.size, mid: h.mid, x: p.x, y: p.y, z: p.z };
  }

  // The camera has fired. hit: what it took (null: nothing); fresh: new to the logbook.
  shot(hit, thumb, fresh) {
    const passing = !!this.fright || !!this.crossing;
    if (this.fright) { this.rush.scare(this.fright); this.fright = null; }
    if (this.crossing) { this.crossing = null; this.caught = this.t; this.parade.scare(this.camera.position); if (this.audio) this.audio.fright('dart'); }
    // (a miss winds no film on: the next touch can take its picture as soon as its own light is up)
    if (!hit && this.move && this.move.home) this.move.shotAt = 0;
    if (!hit) { this.mission.cool = 0; if (this.ui) this.ui.miss(this.ownLight ? 'It went dark. Tap it again' : passing ? 'Something was in the way' : this.sub.lights === 0 && this.depth > FLASH.daylight ? 'Too dark for the camera' : 'Nothing in the frame'); return; }
    this.shots++;
    if (passing) this.going.add(hit.id);      // (counted when there is a picture of it)
    const first = !this.taken.has(hit.id);
    this.taken.add(hit.id);
    const old = passing && !first ? this.photos.find((p) => p.id === hit.id) : null;
    if (thumb) { if (old) old.thumb = thumb; else this.photos.push({ id: hit.id, thumb }); }
    if (fresh) this.fresh.push(hit.id);
    if (!passing && this.stop && this.stop.id === hit.id) this.stop.shot = true;      // (in a fall, the stop is the one left behind)
    // each new kind on this dive rings one step higher up a five-note scale
    const step = [0, 2, 4, 7, 9][(this.taken.size - 1) % 5] + 12 * Math.min(1, Math.floor((this.taken.size - 1) / 5));
    if (this.audio && first) this.audio.snap(step, fresh);
    this.shake(fresh ? [14, 40, 22] : 14); this.buzzed = this.t;
    // the light of it has been seen by something out there
    if (!passing && this.mode === 'hold' && this.stop && this.looms[this.i] && this.stop.id === hit.id) { this.brings = { id: this.looms[this.i], in: LOOM.after }; delete this.looms[this.i]; }
    // and what the flash went off in front of, if it is one that can, goes
    const at = !passing && this.mode === 'hold' && this.stop && this.stop.kind === 'close' && this.stop.id === hit.id ? this.stop.subject : null;
    if (at && !at.bolt) { at.bolt = this.startle.begin(at.own, at.id, this.camera.position); if (at.bolt && this.audio) this.audio.fright(at.bolt.f.way); }
    if (this.ui) {
      const sp = SPECIES[hit.id];
      this.ui.card({ thumb, title: sp.name, latin: sp.latin, fact: sp.fact, fresh, passing, stay: this.landing, note: this.ownLight || hit.own ? 'Taken by its own light' : hit.id === 'humpback' && this.rush && this.rush.gaping ? 'Taken mid-lunge' : '', logged: Object.keys(this.book.species).length, of: Object.keys(SPECIES).length });
      this.ui.mark(this);
    }
  }

  // Once a tick, in place of the physics: carry the sub along its line and keep the dive's own things going.
  step(dt) {
    const s = this.sub;
    this.t += dt; this.idle += dt; this.keep(dt);
    if (this.lead > 0 && this.i < 0 && !this.move) { this.lead -= dt; if (this.lead <= 0) this.next(); }
    let x = s.x, y = s.y, z = s.z;
    if (this.move) {
      const m = this.move;
      if (m.due) { m.due = false; this.rush.begin([{ id: this.visitor, u: 0.01, visit: true }], m.T, s.yaw, this.camera.position, s.y); if (this.audio) this.audio.rush(m.T, 0.35); }
      // (a move that is a cut waits for the dark: nothing stirs while the picture goes)
      if (!(this.cut && this.cut.move === m && !this.cut.done)) m.t += dt * this.slow;
      // (the long fall a dive can open with: the site's name has been read by the time the whale comes, and goes)
      // (only the name: a picture taken in those two seconds keeps its card)
      if (m.frenzy && m.opening && !m.left && m.t > 2) { m.left = true; if (this.ui) this.ui.unname(); }
      // a thumb that stays where it is keeps its way through the fish open
      if (this.finger && this.rush && this.rush.ball) this.rush.part(this.finger[0], this.finger[1], this.camera);
      const u = ease(m.t / m.T);
      x = m.x0 + (m.x1 - m.x0) * u; y = m.y0 + (m.y1 - m.y0) * u; z = m.z0 + (m.z1 - m.z0) * u;
      s.yaw = m.yaw0 + turn(m.yaw1 - m.yaw0) * u;
      if (!m.met && Math.abs(m.y1 - y) < DROP.near) { m.met = true; this.meet(m); }
    }
    phys.carry(s, x, y, z, dt, this.env);
    if (this.move && this.move.home && !this.move.due) this.watch(this.move, dt);
    if (this.move && this.move.t >= this.move.T) this.arrive();
    // the air leaves the tanks as the sub goes under
    if (s.mbt > s.mbtTarget) s.mbt = Math.max(s.mbtTarget, s.mbt - dt / 3.2);
    const d = this.depth;
    // the weights go when the bottom is close, as the surface would call for on the long dive
    if (s.altitude < 38 && s.descentWeights > 0) { s.descentWeights = 0; if (this.audio) this.audio.clunk(); }
    // lamps: on in the dark, off for the animal that is to be seen by its own light
    // (into the dark the lamps go out on the way down, with what was passing still in them)
    const dark = (this.pending('glow') && !(this.rush && this.mode === 'fall' && this.move && !this.night)) || (this.stop && this.stop.kind === 'glow' && this.mode === 'hold');
    const dim = this.stalked || (this.mode === 'fall' && this.move && (this.move.whale || this.night) && this.move.t < this.move.T * DROP.whaleLamps);
    // (each click is shown where it comes from as well as heard: most phones are played with the sound off)
    const b = this.rush && this.rush.brushed; if (b && b !== this.felt) { if ((this.mode === 'fall' || this.looming) && !(this.t - this.buzzed < 0.4)) { this.buzzed = this.t; this.shake(Math.round(6 + 14 * b.k)); } this.felt = b; }
    const h = this.rush && this.rush.heard; if (h && h !== this.told && this.mode === 'fall') { this.told = h; this.shake(Math.round(4 + 14 * h.near)); if (this.ui && this.stalked) { this.rush.at(h.f, _b, 6).project(this.camera); this.ui.heard(_b.x, _b.y, h.near); } }
    const want = d > DROP.lampsBelow && !dark && !dim;
    if (want !== this.lampsWere) { this.lampsWere = want; s.lights = want ? 2 : 0; this.reveal = want && !!this.move && !!this.move.hunt; if (this.reveal && this.ui) this.ui.hush(); if (this.audio) this.audio.switch(); }
    // the snow: seen to pass at a speed the eye can follow, drawn out into streaks by the fall
    const vy = s.vy, seen = DROP.snow * this.slow, fast = Math.abs(vy) > seen;
    this.drag = fast ? vy - Math.sign(vy) * seen : 0;
this.streak += ((this.calm ? 0 : Math.min(DROP.streak, clamp((Math.abs(vy) - 1.2) / 5, 0, 1) * this.slow)) - this.streak) * Math.min(1, dt * 9);
    // each zone is called as the sub falls into it
    const zone = zoneAt(d);
    this.zone = zone;
    // a change of eyes is a cut through black, too quick to be a wait; so is a big turn of the head (next()). What
    // changes, changes all at once on a frame that is wholly black, however long the frame before it took
    if (this.cut) {
      const c = this.cut;
      c.t += dt;
      if (c.t >= CUT.out && !c.done) { c.done = true; c.t = CUT.out; this.cam = c.to; this.aimed = false; if (c.to !== 'pilot' && this.rush) this.rush.leave(); if (c.move && c.move === this.move) { if (c.move.home) this.turnOut(c.move); else this.jump(c.move); } }
      this.dip = c.t < CUT.out ? c.t / CUT.out : Math.max(0, 1 - (c.t - CUT.out) / CUT.back);
      if (c.t > CUT.out + CUT.back) { this.cut = null; this.dip = 0; }
    }
    if (this.brings && (this.brings.in -= dt) <= 0) this.bring();
    this.startle.step(dt);
    if (this.parade) this.march(dt);
    this.gaze(dt);
    // the camera's shutter, set going by a touch in the dark, opens when the light is at its height
    if (this.expose > 0) { this.expose -= dt; if (this.expose <= 0) { this.expose = 0; this.fire = this.mode === 'hold'; } }
    // once touched it goes on flashing while the sub sits beside it, with a breath of dark between
    if (this.ownLight && this.pokes && this.hero && this.hero.sw) {
      const sw = this.hero.sw;
      this.rest = sw.flash > 0 ? 0 : (this.rest || 0) + dt;
      if (this.rest > DROP.rest) { sw.flash = 1; this.rest = 0; }
    }
    if (this.hero && this.hero.settle) this.hero.settle(this);
    if (this.ui) this.ui.frame(this, dt);
  }

  // It comes: round behind the animal the sub is stopped at, if there is open water for it all the way.
  bring() {
    const { id } = this.brings, h = this.hero; this.brings = null;
    if (this.mode !== 'hold' || !h) return;
    const f = this.rush.come(id, h.at(_a).distanceTo(this.camera.position), Math.tan(((this.base || this.camera.fov) * Math.PI) / 360), this.camera, (x, y, z) => this.seabed.height(x, z) > y);
    if (f) this.shake([10, 90, 10]);
  }
  // The one that is going by at this stop, if one is.
  get looming() { return this.rush && this.mode === 'hold' ? this.rush.rounding : null; }

  // Those that swim past the wide look at the seabed: sent for as the sub comes down to it, and gone when it moves on.
  march(dt) {
    const m = this.move, p = this.parade, s = this.sub, t = this.targets.main;
    if (!p.lens && !p.told && m && m.to.kind === 'floor' && !this.queued && m.T - m.t < p.lead) {
      p.told = true; const sy = Math.sin(m.yaw1), cy = Math.cos(m.yaw1), k = this.still;
      _b.set(m.x1 + cy * k.x - sy * k.z, m.y1 + k.y, m.z1 + sy * k.x + cy * k.z);
      // what stands up near the lens, for them to go over
      p.stand = []; this.life.each((id, x, y, z, r, own) => { if (!own || Math.hypot(x - _b.x, z - _b.z) > 7) return; const o = this.life.outline(own); if (o && o.box[1] > 0.25) p.stand.push([o.mid[0], o.mid[2], o.box[0] / 2 + 0.2, o.mid[1] + o.box[1] / 2 - 0.12]); });
      p.begin(_b, Math.atan2(t.x - _b.x, -(t.z - _b.z)), clamp((_b.y - t.y) / Math.max(1, Math.hypot(t.x - _b.x, t.z - _b.z)), -0.5, 1), Math.tan(((this.base || this.camera.fov) * Math.PI) / 360), this.camera.aspect, m.T - m.t);
    }
    if (p.lens && this.wide) { p.lens.aspect = this.camera.aspect; p.lens.half = Math.tan(((this.base || this.camera.fov) * Math.PI) / 360); }      // (the phone may have been turned)
    if (p.lens && !this.wide && !(m && m.to.kind === 'floor')) p.end();
    if (p.live && this.i >= 0 && !this.wide && this.mode === 'hold') p.clear();
    p.step(m && this.mode === 'fall' ? dt * this.slow : dt, this.camera);      // (while a fall is held up, so are they)
  }

  // Is the sub on its way to a meeting of this kind?
  pending(kind) { return !!(this.move && this.move.to.kind === kind); }

  // Put the animal of the meeting ahead in the water, where the window will be when the sub stops.
  meet(m) {
    if (this.ended) return;
    const to = m.to, s = this.sub, cam = this.camera.position;
    if (to.kind === 'swim' || to.kind === 'glow') {
      const dist = MEET[to.id] || 2.2;
      const sy = Math.sin(m.yaw1), cy = Math.cos(m.yaw1), side = (this.rand() - 0.5) * 0.16 * dist;
      const ax = cam.x + (m.x1 - s.x), ay = cam.y + (m.y1 - s.y), az = cam.z + (m.z1 - s.z);
      const { d: def, geo } = this.life.jelly(to.id);
      const sc = def.scale[0] + (def.scale[1] - def.scale[0]) * (0.35 + 0.4 * this.rand());
      const mesh = this.life.place(to.id, ax, ay, az, sc);
      const sw = this.life.swimmers[this.life.swimmers.length - 1];
      // it swims the way its bell points, a little off upright and across the window
      mesh.rotation.set((this.rand() - 0.5) * 0.5, this.rand() * 6.28, (this.rand() - 0.5) * 0.5);
      sw.dir.set(0, 1, 0).applyEuler(mesh.rotation);
      sw.speed = def.speed;
      sw.calm = to.kind === 'glow';      // the one to be seen by its own light keeps dark until it is touched
      mesh.material.uniforms.uPhase.value = this.rand() * 6.28;
      // the whole of it, tentacles and all, is what the window is filled with: its middle goes on the line of sight
      if (!geo.boundingBox) geo.computeBoundingBox();
      const bb = geo.boundingBox, mid = new THREE.Vector3().addVectors(bb.min, bb.max).multiplyScalar(0.5 * sc);
      const span = [Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) * sc, (bb.max.y - bb.min.y) * sc];
      const at = (out) => out.copy(mid).applyEuler(mesh.rotation).add(mesh.position);
      mesh.position.set(ax + sy * dist + cy * side, ay + dist * 0.03, az - cy * dist + sy * side).sub(_c.copy(mid).applyEuler(mesh.rotation));
      this.hero = { id: to.id, r: sw.r, sw, span, at, pos: (out) => out.copy(mesh.position) };
    } else if (to.kind === 'school') {
      // the shoal is the sea's own (life.js makes it inside its layer): bring it across the window
      const at = (out) => (this.life.school ? out.copy(this.life.school.c) : out.set(s.x, s.y, s.z));
      this.hero = { id: 'lampfish', r: 2.5, span: [1.1, 1.3], at, pos: at, settle: (run) => {
        const sch = run.life.school, h = run.hero;
        if (!sch || h.set || run.mode !== 'hold') return;
        h.set = true;
        const sy = Math.sin(s.yaw), cy = Math.cos(s.yaw), dist = MEET.lampfish, c = run.camera.position;
        // a shoal the lamps have found closes up: the fish draw in to about a third of the room they kept
        for (const o of sch.off) { o[0] *= 0.36; o[1] *= 0.5; o[2] *= 0.36; }
        sch.c.set(c.x + sy * dist - cy * 0.9, c.y + 0.1, c.z - cy * dist - sy * 0.9);
        sch.heading = s.yaw + Math.PI / 2;
      } };
    } else if (to.kind === 'floor') {
      // the seabed comes up, and the picture goes to the camera outside: the pilot would be looking at it
      // over the sample basket
      const t = this.targets.main, at = (out) => out.set(t.x, t.y, t.z);
      this.hero = { id: t.id, r: t.r, span: null, at, pos: at };
      if (this.cam !== 'still') this.cut = { to: 'still', t: 0 };
    } else if (to.kind === 'close') {
      const j = to.subject, mid = middleOf(j, new THREE.Vector3());
      // (mid is for the print: a thing that says its own size is aimed at by its own middle too, where it says one.
      // The animals of the mud are aimed at as their kind always was: main.js STILL)
      this.hero = { id: j.id, r: j.r, size: j.size, mid: j.size ? j.mid : undefined, span: (lens) => outlineOf(j, lens, _span), own: j.own, at: (out) => { out.copy(mid); if (j.bolt) out.add(j.bolt.off); return out; }, pos: (out) => { out.set(j.x, j.y, j.z); if (j.bolt) out.add(j.bolt.off); return out; } };
    }
  }

  // The angle of view wanted now, given the window's own (degrees): opened out in a fall, so the water goes
  // by faster; closed down on a small animal at a meeting, so a thing the size of a fist fills the glass.
  view(base) {
    this.base = base;
    if (this.mode === 'fall' && this.move && this.move.home) return base - FRAME.home;
// (a fall played faster than planned opens the lens no further: rush.js is told where the window's sill is from
    // this lens, FRAME.rush open, and through a wider one what comes up would be seen to appear inside the picture)
    if (this.mode === 'fall') return this.calm ? base : base + FRAME.rush - (1 - Math.min(1, this.slow)) * (FRAME.rush + DROP.stayLens);
    const h = this.hero;
    // (a swing from one thing to the next opens the lens on the way. A cut keeps it closed: where it is while the
    // picture goes, with nothing looked at, and on the one come to after)
    const c = this.cut;
    if (c && c.move && c.move === this.move && !c.done) return this.camera.fov;
    if (!h || !h.span || (this.mode !== 'hold' && !(this.move && this.move.framed))) return base;
    if (this.looming) return base;      // (drawn back for what has come up behind it)
    const span = typeof h.span === 'function' ? h.span(this.camera.position) : h.span;
    // (the outside camera has the long lens; the pilot's own eyes, at the window, close no further than `tight`.
    // Nor does the lens for a player who has asked for less motion: no further for them than it ever did.)
    return lensFor(span[0], span[1], h.at(_a).distanceTo(this.camera.position), this.camera.aspect, base, this.cam === 'still' && !this.calm ? FRAME.zoom : FRAME.tight);
  }

  // Let go of the animal of the last meeting: it is left behind in the water where it was.
  release() { if (this.hero && this.hero.sw) this.hero.sw.calm = false; this.hero = null; this.pokes = 0; this.expose = 0; this.fire = false; }

  // The black frame of a cut between two close looks. The sub is put where it would be with CUT.back of its way
  // left, and the camera with it; the next thing becomes the one looked at; and the lens is set for it. What the
  // picture comes back on is the close look itself, the sub settling the last of its way, and it is there, to be
  // photographed, as the picture is whole.
  jump(m) {
    if (this.parade) this.parade.clear();
    const s = this.sub, c = this.camera.position, x0 = s.x, y0 = s.y, z0 = s.z, yaw0 = s.yaw;
    m.t = Math.max(m.t, m.T - CUT.back);
    const u = ease(m.t / m.T);
    s.yaw = m.yaw0 + turn(m.yaw1 - m.yaw0) * u;
    // (carried in no time: it is put there, not flung there, and its speed is the next tick's to give)
    phys.carry(s, m.x0 + (m.x1 - m.x0) * u, m.y0 + (m.y1 - m.y0) * u, m.z0 + (m.z1 - m.z0) * u, 0, this.env);
    // the camera rides the sub: carried and turned with it (main.js stands it on its post afresh after this tick;
    // it is moved here so that the lens can be set now, for where it will be)
    const a = s.yaw - yaw0, ca = Math.cos(a), sa = Math.sin(a), dx = c.x - x0, dz = c.z - z0;
    c.set(s.x + dx * ca - dz * sa, c.y + s.y - y0, s.z + dz * ca + dx * sa);
    this.meet(m);
    if (this.base) { this.camera.fov = this.view(this.base); this.camera.updateProjectionMatrix(); }
  }

  arrive() {
    if (this.ended) { this.move = null; return; }
    const to = this.move.to;
    if (this.move.home) { this.finish(); return; }
    this.move = null; this.mode = 'hold'; this.i++; this.idle = 0;
    this.mission.cool = 0;      // a cut is quicker than the camera winds on: at a new stop the first touch takes its picture
    if (this.audio) { this.audio.settle(this.i); if (to.kind === 'floor') this.audio.ping(6); }
    this.shake(8);
    if (to.kind === 'floor') this.survey();
    if (this.ui) {
      const sp = SPECIES[to.id];
      if (to.kind === 'glow') this.ui.caption({ title: this.falls[this.i] && this.falls[this.i].dark ? 'Right in front of you' : 'Lamps off', text: 'Something here makes its own light.', hint: 'tap the dark' });      // (after a dark fall the lamps have been out for seconds)
      else this.ui.caption({ title: sp.name, sub: sp.latin, text: this.taken.has(to.id) || this.book.species[to.id] ? sp.fact : '', hint: 'tap to photograph', fresh: !this.book.species[to.id] });
      this.ui.mark(this);
    }
    if (this.queued) { this.queued = false; this.next(); }
  }

  // On the seabed: what is within reach that the sub has not come to see already. One of the things the dive
  // is for comes first (the worms on the bones, the clams at the seep), then the rest as startle.js chooses, one of
  // each kind (the nearest), and nothing that would mean nosing into the steel or the skeleton.
  survey() {
    const s = this.sub, found = new Map(), special = this.mission ? this.mission.def.special : [];
    const see = (id, x, y, z, r, more) => {
      if (id === this.targets.main.id || id === 'rattail' || id === 'lampfish' || !(r > 0)) return;
      const d = Math.hypot(x - s.x, z - s.z);
      if (d > DROP.reach || d < 1.2) return;
      const had = found.get(id);
      if (!had || d < had.d) found.set(id, { id, x, y, z, r, d, more });
    };
    this.targets.each(see);
    this.life.each(see);
    const list = chooseLooks([...found.values()].sort((a, b) => a.d - b.d), special, this.book.species, this.rand);
    let px = s.x, pz = s.z, n = 0;
    for (const f of list) {
      if (n >= DROP.closeStops) break;
      const j = this.shape(f), pose = this.poseFor(j, px, pz);
      if (!pose) continue;
      this.stops.push({ kind: 'close', id: j.id, subject: j, pose, depth: Math.round(-pose.y) });
      px = pose.x; pz = pose.z; n++;
    }
  }

  // What is known of one thing found on the seabed: where it is listed and the room it is given and, where the sea
  // or the wreck can say, its own size, its outline and its middle.
  shape({ id, x, y, z, r, d, more }) {
    const o = more && this.life.outline ? this.life.outline(more) : null;
    return { id, x, y, z, r, d, own: more, size: more ? more.size : undefined, box: o ? o.box : undefined, mid: o ? o.mid : more ? more.mid : undefined, up: o ? o.up : undefined };
  }

  // Where the sub should sit for the still camera to look at one thing on the seabed, coming from (px, pz):
  // as low as it may hover, bows on, with the lens a little way short of the thing and looking down at it at
  // about 35 degrees, and nothing between the two. It tries the straight way in first (on a slope: straight at the
  // slope), then round to either side and higher. null if no such spot is clear of rock and steel.
  poseFor(j, px, pz) {
    const k = this.still, ground = this.seabed.height(j.x, j.z), t = middleOf(j, _t), tx = t.x, ty = t.y, tz = t.z;
    // On a steep face it comes in from open water, bows to the rock. The straight way in was as likely to bring it
    // over the top, where the least it may hover is metres above the thing, looking down the face at it from afar.
    const n = this.seabed.normal ? this.seabed.normal(j.x, j.z, _n) : null;
    const straight = n && Math.hypot(n[0], n[2]) > STEEP ? Math.atan2(-n[0], n[2]) : Math.atan2(j.x - px, -(j.z - pz));
    for (const turn of [0, 0.7, -0.7, 1.45, -1.45, 2.3, -2.3, Math.PI]) {
      const yaw = straight + turn, dx = Math.sin(yaw), dz = -Math.cos(yaw);       // the way the sub faces
      for (const lift of [0.45, 1.1, 1.9]) {
        // the lens is k.x to starboard and -k.z ahead of the middle of the sub: find where the middle goes
        const above = Math.max(0.35, ground + phys.SUB.skid + lift + k.y - ty);
        const off = clamp(above / 0.7, 1.2, 3.4);
        const cx = tx - dx * off, cz = tz - dz * off;                                 // the lens
        const x = cx + dx * k.z + dz * k.x, z = cz + dz * k.z - dx * k.x;             // the middle of the sub
        const under = this.env.heightAt(x, z);
        if (this.targets.top && this.targets.top(x, z, this.seabed.height(x, z)) > this.seabed.height(x, z) + 0.05) continue;
        const y = Math.max(under, ground - 0.4) + phys.SUB.skid + lift, cy = y + k.y;
        if (cy < ty + 0.2 || !this.sees(cx, cy, cz, tx, ty, tz)) continue;
        return { x, y, z, yaw };
      }
    }
    return null;
  }

  // Is there open water all the way from one point to another? (The ground, and whatever stands on it.)
  sees(x0, y0, z0, x1, y1, z1) {
    for (let i = 0; i < 8; i++) {
      const t = i / 8, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      if (y0 + (y1 - y0) * t < this.env.heightAt(x, z) + 0.08 + 0.2 * (1 - t)) return false;
    }
    return true;
  }

  // Where the eyes rest: on the animal, eased. For the pilot that is a turn of the head, level again when
  // there is nothing to look at; for the still camera it is a point in the water its head is trained on.
  gaze(dt) {
    let yaw = 0, pitch = this.mode === 'fall' ? 0.04 : 0;
    const h = this.hero, s = this.sub, c = this.camera.position, sy = Math.sin(s.yaw), cy = Math.cos(s.yaw);
    if (h) {
      const p = h.at(_a);
      const dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z;
      const ahead = dx * sy - dz * cy, right = dx * cy + dz * sy, flat = Math.hypot(ahead, right);
      // only once it is near: a thing still far below would have the pilot staring at the floor all the way down
      if (flat > 0.3 && Math.abs(dy) < Math.max(6, flat * 1.2)) { yaw = clamp(Math.atan2(right, ahead), -0.7, 0.7); pitch = clamp(Math.atan2(dy, flat), -0.95, 0.12); }
      if (this.aimed) this.aim.lerp(p, Math.min(1, dt * headRate(this.camera.fov, this.mode === 'hold') * (h.own && this.stop && this.stop.subject && this.stop.subject.bolt && this.stop.subject.bolt.f.lag || 1))); else { this.aim.copy(p); this.aimed = true; }
    } else if (!this.aimed) this.aim.set(s.x + sy * 6, s.y - 1.5, s.z - cy * 6);
    // (while things are going past, the pilot watches them: the eyes go down to the next meeting only as it comes up)
    if (this.rush && this.mode === 'fall' && this.move) { const e = this.move.dark && this.sub.lights === 0 ? 0 : clamp((this.move.t / this.move.T - 0.74) / 0.26, 0, 1); yaw *= e;
      // (the whale is looked down for as it comes, and up after as it goes)
      // (and so is the one that comes up through the fish)
      const u = this.move.t / this.move.T, idle = this.move.whale ? -0.17 + 0.52 * ease(clamp((u - 0.3) / 0.5, 0, 1)) : this.move.frenzy ? 0.04 - 0.17 * ease(clamp((u - 0.3) / 0.14, 0, 1)) + 0.55 * ease(clamp((u - 0.48) / 0.3, 0, 1)) : 0.04;
      pitch = idle + (pitch - idle) * e; }
    // (leaving, the pilot watches the seabed go, and then whatever is out there)
    if (this.move && this.move.home) {
      const m = this.move, f = this.rush.visiting; pitch = -0.3 + 0.32 * ease(clamp(m.t / 1.5, 0, 1)); yaw = 0;
      if (f) { const p = this.rush.at(f, _a, this.rush.rowOf(f).len * 0.3), dx = p.x - c.x, dz = p.z - c.z, ahead = dx * sy - dz * cy, right = dx * cy + dz * sy; if (ahead > 0.5) yaw = clamp(Math.atan2(right, ahead), -0.3, 0.3); }
    }
    // (beside a giant the pilot looks it in the eye)
    if (this.beside) {
      const p = this.rush.at(this.beside.f, _a, this.rush.eyeOf(this.beside.f)), dx = p.x - c.x, dz = p.z - c.z, ahead = dx * sy - dz * cy, right = dx * cy + dz * sy;
      yaw = clamp(Math.atan2(right, ahead), -0.55, 0.55); pitch = clamp(Math.atan2(p.y - c.y, Math.hypot(ahead, right)), -0.22, 0.24);
    }
    const k = Math.min(1, dt * 2.6);
    this.look.yaw += (yaw - this.look.yaw) * k;
    this.look.pitch += (pitch - this.look.pitch) * k;
  }

  // The dive is over: at the last stop on the seabed, or wherever the player ended it from the pause sheet. Ended
  // in the middle of a fall, the sub stops where it is (step() goes on being called, and holds it there), and
  // only what it had come to by then is counted. reached: did it get to the seabed?
  finish() {
    if (this.ended) return;
    this.ended = true; this.mode = 'end'; if (this.rush) this.rush.quiet = true;
    this.move = null; this.queued = false; this.cut = null; this.dip = 0;
    this.release(); this.iris = 1;
    const came = this.stops.slice(0, this.i + 1);
    const sum = {
      site: this.site, depth: Math.round(this.sub.maxDepth), shots: this.shots, kinds: [...this.taken], fresh: this.fresh.slice(), photos: album(this.photos, this.visitor),
      reached: came.some((st) => st.kind === 'floor'),
      passed: this.going.size, met: came.length, caught: came.filter((st) => st.shot).length, logged: Object.keys(this.book.species).length, of: Object.keys(SPECIES).length, next: nextSite(this.site),
    };
    this.onEnd(sum);
  }
}
