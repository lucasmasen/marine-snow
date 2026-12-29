// What goes past in a fall of the quick dive: shoals, hunters, giants.
//
// The sub falls at up to a hundred metres a second there, and nothing met at that speed would be seen for more than a
// frame. The snow already passes at a speed the eye can follow, however fast the fall (DROP.snow), and so do these:
// they are carried in the water the snow is drawn in, a few metres outside the window, and swim in it by themselves.
// Each is only sent past while the depth on the glass is inside the depths its source gives.
import * as THREE from '../vendor/three.module.js';
import { waterize, W } from './water.js';
import { ease } from './ease.js';
import { Halos } from './halo.js';
import * as P from './passers.js';
import { ropeLie, ropeRun } from './pass-glow.js';
import { LOOM, turnAt } from './loom.js';

export const RUSH = {
  seen: 7,                // m/s: the fastest the water is seen to rise past the window
  giantGap: 1,            // falls between two giants, at the least
  giantOdds: 0.85,        // the chance of one in a fall that could have one
  calmShare: 0.3,         // the share of a shoal shown to a player who has asked for less motion
  top: 5,                 // m: a kind whose band begins this near the surface is met from the surface down
  calmReach: 0.29,        // and for a player who has asked for less motion, who is shown fewer of them
  comes: 0.8,             // s into its crossing: one that keeps pace with the sub begins to be heard
  nearest: 1.31,          // s: and is nearest the glass
  reach: 0.17,            // how near a tap has to come, in half-heights of the window
  rock: 0.11,             // rad: how far the wake of a whale's tail rolls the sub, at the first swing
  brush: 0.05,            // rad: how far one that swims by close rolls the sub, for one as big as a beaked whale
  lean: 0.075,            // and the most that a whole pod can
  part: 5,                // m: how far out the way is cleared before the sub stops at an animal
  burst: 3.2,             // m: how far round a tap the fish take fright
  lure: [0.65, 0.3],      // how often the anglerfish is there in a dark fall that could have it: till it has been met, and after
  round: [2.6, 1.7],      // s of fall the lights are spread over, in a narrow window and in a wide one: one gone by comes round again
  narrow: 0.6,            // the share of them that a tall, narrow window has room for
  latest: 0.7,            // how far through a dark fall the last of its lights may come in
  up: 0.5,                // how far through the hunter's fall the lamps come up, on what it was
  glints: 110,            // sparks of plankton that its skin sets off in the dark
  click: 0.5,             // s: between two clicks of the sperm whale that is heard in the dark
  swell: 0.45,            // s: how long an animal's own light takes to come up. Slow, and one by one: a glow, never a strobe
  big: 1.5,               // m: an animal this far across or more has its picture taken through the window (main.js), where the sub's own basket can be in front of it
  lunge: 0.36,            // how far through the fall the dive opens with the whale comes up under the fish
  // The ball of fish a dive can open in. r: how far out from its middle the fish turn (m); flat: how much lower it is than
  // wide; out: how far ahead of the window its middle is; eye: no fish comes nearer the lens than this; hole: how wide a
  // way a thumb opens, at the glass (it widens with distance); press: s a touch keeps it open; back: s for it to close;
  // rays: how many of them at once; mouth, body: how far from the whale's jaws a fish is taken, and from the rest of it
  // how far it keeps; most: the share of the school one mouthful can be; rise: s for the sub to sink into the ball,
  // from so far above it; deep: how far beyond its middle the whale comes up
  ball: { r: 3.3, flat: 0.85, out: 4.3, eye: 1, hole: 0.8, press: 0.35, back: 0.5, rays: 3, mouth: 1.3, body: 2.3, most: 0.38, rise: 1.3, from: 7.5, deep: 1.7 },
};

// id -> how it passes. band: the depths it is sent past in (m). len: its length (m). n: how many. near, far: how far out
// (m). v: how fast it swims (m/s). form: a 'river' of fish, a loose 'pack', one 'giant', or an
// 'escort': a few that keep pace with the sub and cross close by the window (gap: s between two of them).
export const PASSERS = {
  // form 'light': met with the lamps out, each by the light it makes itself, spread all through the water of the fall.
  // spin: how the light runs in it: turns a second, how many arms or waves of it there are, and how deep they are (0: a
  // steady glow).
  atolla: { form: 'light', band: [500, 3300], len: 0.34, n: 50, near: 1.05, far: 9, v: 0.12, halo: 0.34, heart: 0.18, make: P.crownJelly, spin: [0.7, 2, 0.95], bend: 'x', amp: 0.02, rate: 3, waves: 0.8, rough: 1, metal: 0.6, r: 0.24 },
  nanomia: { form: 'light', band: [30, 700], len: 0.3, n: 42, near: 1.02, far: 7, v: 0.1, halo: 0.42, heart: 0.32, make: P.commonSiphonophore, spin: [0.9, 1], bend: 'x', amp: 0.03, rate: 3, waves: 0.8, rough: 0.4, metal: 0, r: 0.18 },
  // a colony as long as forty metres, a string of small lights: it comes up past the window for as long as the fall lasts
  praya: { form: 'light', rope: true, band: [300, 600], len: 24, n: 1, near: 2.6, far: 2.8, v: 0, halo: 0.6, heart: 0, make: P.sirenRope, spin: [0.3, 4, 0.15], bend: 'x', amp: 0.008, rate: 0.8, waves: 2.1, rough: 0.4, metal: 0, r: 0.32 },
  // seen by nothing but the light it fishes with, until the flash goes off
  seadevil: { form: 'escort', lure: true, band: [580, 2000], len: 0.18, n: 1, near: 1.05, far: 1.4, v: 0.5, level: true, halo: 0.2, heart: 0.44, make: P.blackSeadevil, spin: [0.4, 1], bend: 'x', amp: 0.04, rate: 3, waves: 0.8, rough: 0.5, metal: 0, r: 0.09, call: 'light' },
  helmet: { form: 'light', band: [350, 3300], len: 0.46, n: 34, near: 1.1, far: 10, v: 0.15, halo: 0.5, heart: -0.44, make: P.helmetJelly, spin: [0.35, 1, 0.85], bend: 'x', amp: 0.02, rate: 3, waves: 0.8, rough: 1, metal: 0.6, r: 0.27 },
  anchovy: { form: 'river', band: [2, 200], len: 0.13, n: 640, near: 1.2, far: 6.5, v: 1.6, long: 10, wide: 2.2, make: P.anchovy, bend: 'x', amp: 0.1, rate: 24, waves: 0.9, rough: 0.6, metal: 0, r: 1.5 },
  sealion: { form: 'escort', band: [2, 74], len: 2.1, n: 2, near: 3.26, far: 6, v: 7, gap: 0.55, cross: true, make: P.seaLion, bend: 'y', amp: 0.05, rate: 9, waves: 0.7, rough: 0.35, metal: 0, r: 0.8, call: 'sea lion' },
  whitesided: { form: 'escort', band: [2, 100], len: 2.3, n: 4, near: 3.26, far: 6, v: 7, gap: 0.24, make: P.whiteSided, bend: 'y', amp: 0.075, rate: 13, waves: 0.7, rough: 0.35, metal: 0, r: 1.2, call: 'dolphins' },
  blueshark: { form: 'escort', band: [2, 350], len: 2.5, n: 1, near: 3.26, far: 6, v: 7, make: P.blueShark, bend: 'x', amp: 0.06, rate: 5, waves: 0.75, rough: 0.6, metal: 0.18, r: 1.3, call: 'shark' },
  risso: { form: 'escort', band: [200, 500], len: 3.3, n: 3, near: 3.26, far: 6, v: 7, gap: 0.26, make: P.risso, bend: 'y', amp: 0.075, rate: 8.5, waves: 0.7, rough: 0.6, metal: 0, r: 1.45, call: 'dolphins' },
  seal: { form: 'escort', band: [450, 1500], len: 3, n: 1, near: 3.5, far: 6, v: 7, make: P.elephantSeal, bend: 'x', amp: 0.09, rate: 7, waves: 0.7, rough: 0.75, metal: 0.8, r: 1.4, call: 'seal' },
  cuvier: { form: 'escort', also: ['whalefall'], band: [900, 2990], len: 6, n: 2, near: 5.6, far: 9, v: 7, gap: 0.5, make: P.cuviersWhale, bend: 'y', amp: 0.06, rate: 5, waves: 0.6, rough: 0.6, metal: 0, r: 2.4, call: 'whales' },
  // last: the dives that one of these comes by at the end of, as the sub leaves the seabed (it is met nowhere else)
  sixgill: { form: 'escort', last: ['wall'], band: [380, 520], len: 4.5, n: 1, near: 3.5, far: 6, v: 2, make: P.sixgill, bend: 'x', amp: 0.05, rate: 2.6, waves: 0.7, rough: 0.75, metal: 0, r: 1.7, call: 'shark' },
  sleeper: { form: 'escort', last: ['clamfield', 'container'], band: [800, 1300], len: 4.2, n: 1, near: 3.5, far: 6, v: 2, make: P.sleeper, bend: 'x', amp: 0.05, rate: 2.2, waves: 0.7, rough: 0.8, metal: 0, r: 1.7, call: 'shark' },
  viperfish: { form: 'escort', band: [200, 1500], len: 0.3, n: 1, near: 1.5, far: 2.8, v: 3, level: true, make: P.viperfish, bend: 'x', amp: 0.05, rate: 7, waves: 0.9, rough: 0.7, metal: 0, r: 0.15, call: 'viperfish' },
  hake: { form: 'river', band: [50, 500], len: 0.5, n: 110, near: 2.4, far: 8.5, v: 1.1, long: 11, wide: 4, make: P.hake, bend: 'x', amp: 0.09, rate: 9, waves: 0.9, rough: 1, metal: 0, r: 0.6 },
  armhook: { form: 'pack', band: [100, 2000], len: 0.55, n: 12, near: 1.5, far: 5, v: 1.5, long: 10, wide: 2.2, make: P.armhookSquid, bend: 'y', amp: 0.04, rate: 8, waves: 0.8, rough: 0.35, metal: 0, r: 0.45, back: true },
  lampfish: { form: 'river', band: [700, 1000], len: 0.095, n: 420, near: 1.4, far: 4, v: 0.9, long: 9, wide: 1.7, make: P.lanternfish, bend: 'x', amp: 0.1, rate: 18, waves: 0.9, rough: 0.8, metal: 0.9, r: 0.5 },
  gossamer: { form: 'pack', band: [500, 3700], len: 0.45, n: 8, near: 1.2, far: 3.2, v: 0.4, long: 11, wide: 1.5, make: P.gossamerWorm, bend: 'y', amp: 0.1, rate: 5, waves: 1.4, rough: 0.8, metal: 0.9, r: 0.2,
    // with the lamps out it is seen by its own light, and that is yellow (the ones tested here came from 269 to 1,316 m)
    night: { form: 'light', band: [500, 1316], n: 26, near: 1.02, far: 6, v: 0.3, own: P.glowTips, spin: [0.7, 4], halo: 0.4, heart: 0, hue: [0.8, 0.42, 0.01] } },
  // (it comes only to the ball of fish a dive can open in: feeds)
  humpback: { form: 'giant', band: [2, 200], len: 14, n: 1, near: 4.9, far: 4.9, v: 3.6, make: P.humpback, call: 'whale', feeds: true, bend: 'y', amp: 0.03, rate: 1.2, waves: 0.5, rough: 0.6, metal: 0, r: 4 },
  blue: { form: 'giant', band: [2, 200], len: 24, n: 1, near: 9.5, far: 10.5, v: 4.6, make: P.blueWhale, call: 'whale', bend: 'y', amp: 0.06, rate: 1.4, waves: 0.55, rough: 0.55, metal: 0, r: 4.5 },
  baird: { form: 'giant', band: [760, 1220], len: 11, n: 5, near: 7.5, far: 8, v: 3, make: P.bairdsWhale, call: 'whales', eye: 0.38, bend: 'y', amp: 0.06, rate: 2.1, waves: 0.55, rough: 0.55, metal: 0, r: 2 },
  phantom: { form: 'giant', hang: true, once: true, band: [1000, 3300], len: 9, n: 1, near: 4.1, far: 4.4, v: 0.25, make: P.phantomJelly, call: 'jelly', eye: 0.42, bend: 'y', amp: 0.045, rate: 1, waves: 1.4, rough: 1, metal: 0.9, r: 1.2 },
  sperm: { form: 'giant', band: [300, 800], len: 14, n: 1, near: 8, far: 9.5, v: 3.6, make: P.spermWhale, call: 'whale', bend: 'y', amp: 0.07, rate: 1.7, waves: 0.55, rough: 0.6, metal: 0, r: 3 },
};

// What passes in each fall of a dive. falls: [{ from, to, T }], depths in metres. Returns one list per fall of
// { id, u }: who, and how far through the fall's time it comes up over the sill.
// The fall that belongs to the whale: the second of a dive, where all of it is in the whale's water. Alone in it, lamps
// out, it climbs nose up past the window: a tall screen has the whole animal in it at once, where one swimming level
// is a grey slab. (The angle is the game's staging.)
export const whaleFall = (k, from, to) => k === 1 && from >= 8 && to <= PASSERS.blue.band[1];

// How long it is in the window from when it is sent (s).
export const stay = (d) => (d.form === 'escort' ? 2 + (d.n - 1) * (d.gap || 0) : d.form === 'giant' && !d.hang ? 2.1 : 1.2);

export function planRush({ falls, rand = Math.random, calm = false, seen = {}, table = PASSERS }) {
  const climbs = falls.some((f, k) => whaleFall(k, f.from, f.to));
  const used = {}, ids = Object.keys(table);
  const heard = falls.some((f) => f.hunt);
  let since = 9;
  const pick = (list) => {
    // the one seen least so far on this dive; between equals, a throw
    const least = Math.min(...list.map((id) => used[id] || 0)), from = list.filter((id) => (used[id] || 0) === least);
    const id = from[Math.min(from.length - 1, Math.floor(rand() * from.length))];
    used[id] = (used[id] || 0) + 1;
    return id;
  };
  let before = [];
  return falls.map(({ from, to, T, until = to, lit = 9, dark = false, darkAt = 0, meets = '', hunt = false, frenzy = false }, k) => {
    if (frenzy && table.anchovy && table.humpback) { const out = feast(from, to, T, lit); before = out.map((e) => e.id); return out; }
    if (hunt) { used.sperm = 1; since = 0; before = ['sperm']; return [{ id: 'sperm', u: 0.02, hunt: true }]; }      // (it has the fall to itself, as the blue whale has)
    const out = (dark && night(from, to, T, darkAt, meets)) || plan(from, to, T, until, k, lit); before = out.map((e) => e.id); return out;
  });
  // a fall with the lamps out: everything that makes its own light and lives anywhere in it
  // (one that has a night of its own in the table goes by that: `as` is what Rush knows it by.)
  // (not the one the sub is on its way to meet: that is kept for the end of it)
  function night(from, to, T, at, meets) {
    const row = (id) => table[id].night || table[id], deep = (u) => from + (to - from) * ease(Math.min(1, u));
    const lights = (id) => { let u = Math.max(0.01, at); while (u < 1 && deep(u) < row(id).band[0]) u += 0.01; return u; };
    const l = ids.filter((id) => (row(id).form === 'light' || (table[id].lure && !used[id] && rand() < RUSH.lure[seen[id] ? 1 : 0])) && id !== meets && lights(id) <= RUSH.latest && deep(lights(id) + (row(id).rope ? 2 : 1) / T) < row(id).band[1]);
    if (!l.length) return null;      // (none lives here: a fall like any other)
    since++;
    // (and before they go out, a school for them to go out on)
    const early = at * T > 0.9 ? ids.filter((id) => ['river', 'pack'].includes(table[id].form) && from >= table[id].band[0] && from + (to - from) * ease(at) <= table[id].band[1] + 40) : [];
    if (early.length) early.splice(0, 9, pick(early));
    return [...early.map((id) => ({ id, u: 0.01 })), ...l.map((id) => { used[id] = (used[id] || 0) + 1; return { id, u: lights(id), ...(table[id].night ? { as: id + '*' } : {}) }; })].sort((a, b) => a.u - b.u);
  }
  // The fall a dive can open with: the sub goes under into a ball of anchovies, something that hunts them comes through
  // it, and a humpback whale comes up under it with its mouth open.
  function feast(from, to, T, lit) {
    used.anchovy = 1; used.humpback = 1; since = 0;
    const out = [{ id: 'anchovy', u: 0.01, ball: true }], l = ids.filter((id) => table[id].form === 'escort' && !table[id].last && !table[id].lure && table[id].band[0] <= RUSH.top && table[id].band[1] >= to), fresh = l.filter((id) => !seen[id]);
    if (l.length) out.push({ id: pick(fresh.length ? fresh : l), u: 0.14 });
    out.push({ id: 'humpback', u: RUSH.lunge, climb: true, lunge: true });
    return out;
  }
  function plan(from, to, T, until, k, lit) {
    if (whaleFall(k, from, to)) { used.blue = 1; since = 0; return [{ id: 'blue', u: 0.02, climb: true }]; }
    const depth = (u) => from + (to - from) * ease(u);
    let out = [];
    // it is in its own water from when it comes over the sill till it is well past the middle of the window
    const lives = (id, u) => { const [lo, hi] = table[id].band, a = depth(u), b = depth(Math.min(1, u + stay(table[id]) / T)); return (a >= lo || lo <= RUSH.top) && b <= hi; };
    // a long fall goes through an animal's whole water in a second: one that is not at home at the moment asked for is
    // given the nearest moment when it is
    const when = (id, u) => [0, 0.06, -0.06, 0.12, 0.18, 0.24, 0.3, 0.36].map((d) => u + d).find((w) => w > 0.01 && w <= 0.6 && lives(id, w));
    const crowd = (u) => { let l = ids.filter((id) => !['giant', 'escort', 'light'].includes(table[id].form) && when(id, u) !== undefined && !out.some((e) => e.id === id)); if (l.some((id) => !before.includes(id))) l = l.filter((id) => !before.includes(id)); if (l.length) { const id = pick(l); out.push({ id, u: when(id, u) }); } };
    crowd(0.12);
    if (T > 2.9 && !calm) crowd(0.5);
    since++;
    // the ones that keep pace with the sub. In the first fall always, and later in a fall with no giant in it: one that is
    // not in the logbook yet before one that is; and none that the lamps would go out on
    const guest = (u) => {
      const l = ids.filter((id) => table[id].form === 'escort' && !table[id].last && !table[id].lure && !used[id] && (lit - when(id, u)) * T > 1.5), fresh = l.filter((id) => !seen[id]);
      if (l.length) { const id = pick(fresh.length ? fresh : l); out.push({ id, u: when(id, u) }); }
    };
    if (k === 0 && climbs) { guest(0.2); return out.sort((a, b) => a.u - b.u); }
    // (the first of the dive is on its way up as the sub goes under; and so is one that would else be cut short by the landing)
    const fits = (at) => ids.filter((id) => table[id].form === 'giant' && !table[id].feeds && !((table[id].once || (climbs && id === 'blue')) && used[id]) && !(heard && id === 'sperm') && when(id, at) !== undefined && depth(Math.min(1, when(id, at) + 1.7 / T)) <= until);
    let at = k === 0 ? 0.05 : 0.2, l = fits(at);
    if (!l.length) l = fits(at = 0.03);
    if (l.length && (k === 0 || (since > RUSH.giantGap && rand() < RUSH.giantOdds))) { const id = pick(l); out.push({ id, u: when(id, at) }); since = 0; }
    else guest(0.03);
    return out.sort((a, b) => a.u - b.u);
  }
}

// Who comes by at the end of a dive there.
export const visitorAt = (site) => Object.keys(PASSERS).find((id) => (PASSERS[id].last || PASSERS[id].also || []).includes(site));

// How it comes, as HUNT is told, but its body lies the way it goes: [share of its time, out, up, across (m, for one
// four metres and a bit long), rolled over]. Out of the dark straight at the window, and at the last it swings aside and
// all of it goes by. (edge: that much of the way from the middle of the window to clear outside it)
export const VISIT = [[0, -14, 0.5, 1.6, 0, 0], [0.22, -9.6, 0.2, 0.9, 0, 0], [0.42, -6.2, 0, 0.35, 0, 0], [0.56, -4.4, -0.1, 0.05, 0.08, 0], [0.68, -3.3, 0.1, 0, 0.2, 0.18], [0.82, -2.9, 0.7, 0, 0.25, 0.5], [1, -3.4, 2, 0, 0, 1.06]];
// How the hunter in the dark comes: at each share of its time, where its middle is (out, up and across, in metres) and how
// its body lies (nose down, rolled over). Between them it goes smoothly.
export const HUNT = [[0, -25, 6.6, 2.4, -0.2, 0], [0.24, -18.5, 5.2, 1.6, -0.3, 0.1], [0.42, -12.6, 3.9, 0.8, -0.5, 0.7], [0.56, -8.8, 1.8, 0.4, -0.85, 1.6], [0.68, -7.3, -1.2, 0.2, -1.15, 1.5], [0.8, -7.4, -4.6, 0.2, -1.2, 0.35], [0.9, -7.4, -9.5, 0.2, -1.25, 0.1], [1, -7.4, -15, 0.4, -1.3, 0]];
export function along(keys, u) {
  let i = 0; while (i < keys.length - 2 && u > keys[i + 1][0]) i++;
  const a = keys[Math.max(0, i - 1)], b = keys[i], c = keys[i + 1], d = keys[Math.min(keys.length - 1, i + 2)], h = c[0] - b[0], t = Math.max(0, Math.min(1, (u - b[0]) / h)), t2 = t * t, t3 = t2 * t;
  return b.slice(1).map((v, j) => { const q = j + 1, m0 = (c[q] - a[q]) / Math.max(1e-6, c[0] - a[0]) * h, m1 = (d[q] - b[q]) / Math.max(1e-6, d[0] - b[0]) * h; return v * (2 * t3 - 3 * t2 + 1) + m0 * (t3 - 2 * t2 + t) + c[q] * (3 * t2 - 2 * t3) + m1 * (t3 - t2); });
}

export function passerMaterial(d) {
  const hook = (sh) => {
    sh.uniforms.uTime = W.uTime;
    // (numbers in uniforms, not in the text: every body that bends the same way is one program)
    sh.uniforms.uBody = { value: new THREE.Vector4(d.len, d.amp * d.len, d.rate, d.waves * Math.PI * 2) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform vec4 uBody;').replace('#include <begin_vertex>', `#include <begin_vertex>
      float passPh = instanceMatrix[0].x * 41.0 + instanceMatrix[2].z * 29.0 + float(gl_InstanceID) * 2.399;
      float passS = clamp(position.z / uBody.x + 0.5, 0.0, 1.0);
      transformed.${d.bend} += sin(uTime * uBody.z + passPh - passS * uBody.w) * passS * passS * uBody.y;`);
    if (!d.spin) return;
    // its own light: painted on the body (own.rgb), running round it or along it (own.w is how far round), as bright as
    // the animal is lit just now. It is set against the eye's own exposure, as the sparks in the snow are.
    sh.uniforms.uSpin = { value: new THREE.Vector3(d.spin[0], d.spin[1], d.spin[2] ?? 0.78) }; sh.uniforms.uExpose = W.uExpose;
    sh.vertexShader = sh.vertexShader.replace('uniform vec4 uBody;', 'uniform vec4 uBody;\nuniform vec3 uSpin;\nattribute vec4 own;\nattribute float lit;\nvarying vec3 vOwn;')
      .replace('float passS =', 'float passRun = 0.5 + 0.5 * cos(6.28318 * (own.w * uSpin.y - uTime * uSpin.x) + passPh);\n      vOwn = own.rgb * lit * (own.w < 0.0 ? 0.6 : 1.0 - uSpin.z + uSpin.z * passRun * passRun);\n      float passS =');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOwn;\nuniform float uExpose;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vOwn * 5.0 / uExpose;');
  };
  return waterize(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: d.rough, metalness: d.metal, side: THREE.DoubleSide }), Object.assign(hook, { cacheKey: `passer-${d.bend}${d.spin ? '-own' : ''}` }));
}

// nothing an animal that makes light has done yet: dark, not touched, and ready to light
const unlit = (f) => { f.left = false; f.lit = f.flare = f.ebb = f.wake = 0; f.woke = null; f.at = -99; };
const BLUE = [0.02, 0.3, 1], ROPE = Array.from({ length: 57 }, (_, i) => i / 56 - 0.5);      // the places along a rope where it is looked for
const _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _turn = {}, _hid = new THREE.Matrix4().makeScale(0, 0, 0);

export class Rush {
  constructor(scene, { calm = false, rand = Math.random, audio = null, post = null } = {}) {
    Object.assign(this, { scene, calm, rand, audio });
    this.halos = post ? new Halos(post) : null;
    this.kinds = {};             // id (and id+ for a second lot of the same, while the first is still going by) -> { id, d, mesh, items, live }
    this.due = []; this.t = 0; this.fresh = 0; this.yaw = 0; this.dark = false;
    this.wakes = []; this.spare = Array.from({ length: 4 }, () => ({ at: new THREE.Vector4(), way: new THREE.Vector4() }));      // the bodies that the snow makes way for
    this.gusts = []; this.brushed = null;      // the water pushed by what has just swum by, and the last to be felt in the hand
    this.ball = null; this.rays = []; this.bodies = []; this.gaping = false;      // the ball of fish a dive can open in: the ways thumbs have opened in it, and what swims through it
    this.wash = null; this.rock = 0;      // the wake of a whale's tail, and how far over it has the sub (rad)
    this.sight = null; this.full = 0;      // what is in the window, and how settled it is there (0..1)
    this.o = new THREE.Vector3(); this.eye = 0;      // the middle of the water they pass in: the pilot's eyes, as the fall began
  }

  // Built before the dive starts, and drawn for its first frames where nothing can see them: a shape made or a program
  // finished in mid-fall is a frame that stalls.
  ready(ids) {
    for (const id of ids) { this.kind(id); if (this.kinds[id].d.form !== 'light') this.kind(id, true); }
    this.fresh = 4;
  }

  kind(id, again = false) {
    const slot = again ? id + '+' : id;
    if (this.kinds[slot]) return this.kinds[slot];
    const plain = id.replace('*', ''), d = plain === id ? PASSERS[id] : { ...PASSERS[plain], ...PASSERS[plain].night }, first = this.kinds[id], n = this.calm && d.n > 20 ? Math.round(d.n * RUSH.calmShare) : d.n;
    const mesh = new THREE.InstancedMesh(first ? first.mesh.geometry : d.make(d.len), first ? first.mesh.material : passerMaterial(d), n);
    if (d.own && !first) d.own(mesh.geometry, d.len);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false; mesh.visible = false;
    for (let i = 0; i < n; i++) mesh.setMatrixAt(i, _hid);
    this.scene.add(mesh);
    if (d.spin) mesh.geometry.setAttribute('lit', new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
    const items = Array.from({ length: n }, () => ({ lit: 0, x: 0, y: 0, z: 0, h: 0, tilt: 0, roll: 0, s: 1, v: 0, bx: 0, by: 0, bz: 0, on: false }));
    return (this.kinds[slot] = { id: plain, d, mesh, items, live: 0 });
  }

  // A fall begins: what will pass in it.
  // (what was shining in the fall before is left where it is, to go dark there: the lamps may be on by now)
  // The picture goes to the camera outside: whatever was still passing the pilot's window is not in that one.
  // (and all of it is let go when the pilot next looks out from somewhere else)
  clear() { this.leave(); this.ball = null; this.rays.length = 0; this.bodies.length = 0; for (const k of Object.values(this.kinds)) if (k.live) { k.live = 0; k.mesh.visible = false; k.items.forEach((f, i) => { f.on = false; k.mesh.setMatrixAt(i, _hid); }); k.mesh.instanceMatrix.needsUpdate = true; } }
  leave() { for (const k of Object.values(this.kinds)) for (const f of k.items) if (f.on && f.path && (k.d.form === 'escort' || f.path.by)) f.path.t = 99; this.gusts.length = 0; this.brushed = null; this.shut = true; }

  begin(list, T, yaw, eye, subY, dark = false) {
    this.shut = false; this.T = T; this.dark = dark; this.few = list.filter((e) => e.as || PASSERS[e.id].form === 'light').length <= 2;
    if (this.ball) this.scatter();
    this.hurry = false;
    this.due = list.map((e) => ({ id: e.as || e.id, at: e.u * T, climb: e.climb, hunt: e.hunt, visit: e.visit, ball: e.ball, lunge: e.lunge })); this.t = 0; this.heard = null;
    for (const k of Object.values(this.kinds)) if (k.d.spin) for (const f of k.items) if (f.on) f.left = true;
    this.settle(yaw, eye, subY);
  }

  // Anything still in sight from the fall before is told again from where the eyes are now, and stays where it is.
  settle(yaw, eye, subY) {
    for (const k of Object.values(this.kinds)) for (const f of k.items) if (f.on) {
      this.at(f, _p); const dx = _p.x - eye.x, dz = _p.z - eye.z, s = Math.sin(yaw), c = Math.cos(yaw);
      f.x = dx * c + dz * s; f.z = -dx * s + dz * c; f.y = _p.y - eye.y; f.h += this.yaw - yaw;
    }
    this.yaw = yaw; this.o.copy(eye); this.eye = eye.y - subY;
  }

  // Sent up from just under the sill. slope: half the window's height at one metre out.
  send(id, slope, climb = false, hunt = false, visit = false, ball = false, lunge = false) {
    // (with two lots of a kind still in the water a third is not sent: it would be one of those, whisked out of sight)
    const first = this.kind(id), k = (first.d.form === 'light' ? [first] : [first, this.kind(id, true)]).find((q) => !q.live || !q.items.some((f) => f.on && this.shows(f, q.d)));
    if (!k) return;
    const d = k.d, r = this.rand, side = r() < 0.5 || d.lure ? -1 : 1, bow = r() * 6.28;
    if (d.form === 'light') { this.light(k, slope); return; }
    const lean = d.form === 'giant' ? 0.12 : 0.35, h0 = side * (Math.PI / 2 + (r() - 0.5) * lean);
    k.items.forEach((f, i) => {
      const u = k.items.length > 1 ? r() : 0, out = d.near + (d.far - d.near) * Math.pow(r(), d.form === 'river' ? 0.7 : 1);
      f.z = -out;
      f.s = d.form === 'giant' || d.n === 1 ? 1 : d.form === 'escort' ? 0.88 + r() * 0.14 : 0.8 + r() * 0.45;
      f.v = d.v * (0.85 + r() * 0.3);
      const sill = -out * slope;
      if (d.hang) { f.x = side * 0.7; f.y = sill - d.len * 0.5 - 0.3; }      // upright, its arms trailing down after it
      else if (d.form === 'giant') { f.z -= (i % 3) * d.len * 0.22; f.x = -side * d.len * (0.62 + i * 0.36); f.y = -f.z * -slope - d.len * 0.09 - (i % 2) * d.len * 0.13; }      // a pod comes one behind another
      else {
        // a river of fish: it winds as it comes, wider the further out it runs, and streams across as it rises
        const w = d.wide * (0.45 + out / d.far);
        f.x = (r() + r() - 1) * w + Math.sin(u * 4.4 + bow) * w * 0.5 - side * f.v * (0.7 + u * d.long / RUSH.seen);
        f.y = sill - 0.3 - u * d.long + (d.form === 'pack' ? (r() - 0.5) * 2 : 0);
      }
      f.h = h0 + (r() - 0.5) * (d.form === 'giant' ? 0 : 0.3); f.tilt = d.hang ? Math.PI / 2 : d.form === 'giant' ? 0.1 : (r() - 0.35) * 0.4; f.roll = d.form === 'giant' ? side * -0.14 : 0;
      f.bx = f.by = f.bz = 0; f.on = true; f.path = null; f.ball = null; f.felt = false; f.was = 99; unlit(f);
      if (climb) { const up = 1.17; f.tilt = up; f.v = 2.2; f.z = -11; f.x = -side * 2.2; f.y = -11 * slope - Math.sin(up) * d.len * 0.5; f.roll = -side * 0.5; }
      // (the one that feeds comes up under the middle of the ball, steeper, and rolled on its side as they do)
      if (lunge) { const B = RUSH.ball, up = 1.3; f.tilt = up; f.v = d.v; f.z = -B.out - B.deep; f.x = -side * 1.1; f.y = -(B.r * B.flat + 3.6) - Math.sin(up) * d.len * 0.5; f.roll = side * 0.75; f.lunge = true; } else f.lunge = false;
      if (hunt) { f.path = { hunt: true, t: 0, T: this.T * 0.98 - this.t, side, next: 0.12 }; f.s = 1; f.y = -99; }
      if (visit) { f.path = { visit: true, t: -i * 0.7, T: this.T * 0.985 - this.t - (k.items.length - 1) * 0.7, side, out: i * 1.9 }; f.felt = true; f.y = -99; }
      else if (d.form === 'escort') { f.path = { t: -i * (d.gap || 0), side: d.cross && i % 2 ? -side : side, low: d.cross ? i * 0.2 : [0, 0.22, -0.12, 0.12][i % 4], out: i * (d.cross ? 1.5 : 0.9) }; f.y = -99; }      // (each further out than the last: they pass, and not through one another)
    });
    k.climb = climb; k.unheard = true; k.live = k.items.length; k.mesh.visible = true;
    if (ball) this.swarm(k);
    if (lunge && this.ball) this.ball.hunted = 0;
    if (lunge) this.hurry = true;      // (and what was hunting them gets out of its way)
    if (this.audio && d.form === 'giant' && !hunt) this.audio.giant(id);
  }

  // The fish of a river made a ball instead: they turn about its middle, all one way, a little ahead of the window, and
  // the ball keeps level with the sub as it sinks. (It would not: see the README.)
  swarm(k) {
    const B = RUSH.ball, r = this.rand, way = r() < 0.5 ? -1 : 1;
    for (const f of k.items) {
      let x, y, z; do { x = r() * 2 - 1; y = r() * 2 - 1; z = r() * 2 - 1; } while (x * x + y * y + z * z > 1 || x * x + z * z < 0.04);
      const out = Math.hypot(x, z) * B.r;
      f.ball = { a: Math.atan2(x, z), r: out, y: y * B.r * B.flat, w: (way * f.v) / Math.max(1.2, out), ox: 0, oy: 0, oz: 0, ph: r() * 6.28 };
      f.tilt = 0; f.roll = 0; f.path = null; f.on = true; f.x = 0; f.z = -B.out; f.y = -B.from; f.s = 1.1 + r() * 0.28;      // (grown fish: up to 18 cm)
    }
    this.ball = { k, t: 0, way, tight: 0, hunted: -1, eaten: 0, n: k.items.length, y: -B.from, parted: 0 };
  }
  // One fish of it, for this frame: where its turning has it, pushed out of every way a thumb has opened, clear of
  // whatever swims through, and never up against the lens. The whale's mouth takes what is in it.
  school(f, dt, k, i) {
    const B = RUSH.ball, b = f.ball, o = this.ball, sq = 1 - 0.3 * o.tight;
    b.a += b.w * dt * (this.calm ? 0.5 : 1) * (1 + 0.6 * o.tight);
    const R = b.r * sq, x = Math.sin(b.a) * R, y = o.y + b.y * sq + Math.sin(o.t * 1.3 + b.ph) * 0.16, z = -B.out + Math.cos(b.a) * R;
    let X = x + b.ox, Y = y + b.oy, Z = z + b.oz, px = 0, py = 0, pz = 0;
    for (const ray of this.rays) {
      const t = X * ray.x + Y * ray.y + Z * ray.z; if (t < 0.2) continue;
      const ex = X - ray.x * t, ey = Y - ray.y * t, ez = Z - ray.z * t, q = Math.hypot(ex, ey, ez) + 1e-4, hole = B.hole + 0.07 * t;
      if (q < hole) { const g = (hole - q) / q; px += ex * g; py += ey * g; pz += ez * g; }
    }
    for (const m of this.bodies) {
      const ex = X - m.x, ey = Y - m.y, ez = Z - m.z, q = Math.hypot(ex, ey, ez) + 1e-4;
      if (q >= m.r) continue;
      // (they do not make way for the jaws: by the time a fish takes fright at them it is inside)
      if (m.eats) { if (o.eaten < o.n * B.most) { o.eaten++; f.on = false; f.ball = null; k.mesh.setMatrixAt(i, _hid); return false; } continue; }
      const g = (m.r - q) / q; px += ex * g; py += ey * g; pz += ez * g;
    }
    const go = Math.min(1, dt * 14), back = Math.exp(-dt / B.back);
    b.ox = b.ox * back + px * go; b.oy = b.oy * back + py * go; b.oz = b.oz * back + pz * go;
    X = x + b.ox; Y = y + b.oy; Z = z + b.oz;
    // (none of them in the air: what would be above the surface is folded back under it)
    const top = -0.35 - this.o.y; if (Y > top) Y = top - (Y - top) * 0.5;
    const e = Math.hypot(X, Y, Z); if (e < B.eye) { const g = B.eye / (e + 1e-4); X *= g; Y *= g; Z *= g; }
    f.x = X; f.y = Y; f.z = Z; f.h = Math.sign(b.w) * Math.PI / 2 - b.a; f.tilt = Math.max(-0.7, Math.min(0.7, py * 0.8));
    return true;
  }
  // A thumb on the glass opens a way through the ball along the line it looks down. nx, ny: where on the window, -1..1.
  part(nx, ny, camera) {
    const o = this.ball; if (!o || o.gone || this.shut) return false;
    _p.set(nx, ny, 0.5).unproject(camera).sub(camera.position).normalize();
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), ray = { x: _p.x * cy + _p.z * sy, y: _p.y, z: -_p.x * sy + _p.z * cy, t: 0 };
    const last = this.rays[this.rays.length - 1];
    if (last && last.x * ray.x + last.y * ray.y + last.z * ray.z > 0.9994) { Object.assign(last, ray); return true; }      // (the same thumb, hardly moved)
    this.rays.push(ray); if (this.rays.length > RUSH.ball.rays) this.rays.shift();
    if (this.audio && this.t - (o.swished === undefined ? -9 : o.swished) > 0.7) { o.swished = this.t; this.audio.flurry(); }
    o.parted++;
    return true;
  }
  // The ball breaks: every fish of it goes its own way, out from where the whale came through.
  scatter(x = 0, z = -RUSH.ball.out) {
    const o = this.ball; if (!o) return; this.ball = null; this.rays.length = 0; this.bodies.length = 0; if (this.swum) this.swum.length = 0;
    for (const f of o.k.items) {
      if (!f.ball) continue;
      const dx = f.x - x, dz = f.z - z, q = Math.hypot(dx, dz) + 1e-4, r = this.rand;
      f.ball = null; f.h = Math.atan2(dx, -dz) + (r() - 0.5) * 0.7; f.tilt = (r() - 0.5) * 0.9; f.v = (this.calm ? 1.6 : 3) + r() * 1.6;
      f.bx = (dx / q) * 5; f.bz = (dz / q) * 5; f.by = (r() - 0.3) * 3;
    }
    if (this.audio && !this.shut && !this.quiet) this.audio.flurry();
  }

  // The lamps are out. They are all through the water of this fall already, above the sill and far below it, and dark;
  // each lights as the sub comes by it, those in sight one after another.
  light(k, slope) {
    const d = k.d, r = this.rand, side = () => (r() < 0.5 ? -1 : 1), n = d.rope || this.few || (this.wide || 1) > 1 ? k.items.length : Math.round(k.items.length * RUSH.narrow), deep = RUSH.seen * Math.min(d.rope ? 99 : RUSH.round[(this.wide || 1) > 1 ? 1 : 0], Math.max(0, this.T - this.t));
    k.items.forEach((f, i) => {
      if (i >= n) { f.on = false; k.mesh.setMatrixAt(i, _hid); return; }
      const out = (d.near + (d.far - d.near) * Math.pow((i + r()) / n, 1.9)) * (d.rope && this.wide > 1 ? 0.8 : 1), e = out * slope;
      f.z = -out; f.x = (r() * 2 - 1) * (e * (this.wide || 1) * 1.05 + 0.15);
      f.y = e * 0.8 - ((i * 0.618 + r() * 0.3) % 1) * (deep + e * 1.4);
      f.s = 0.75 + r() * 0.5; f.v = d.v; f.h = r() * 6.28; f.tilt = 0.2 + r() * 1.3; f.roll = r() * 6.28;
      // (the rope comes up over the sill head first and lit, its curtain toward the middle of the window; a wide window has room
      // for its curves from closer by)
      if (d.rope) { f.x = side() * e * Math.min(0.42, (this.wide || 1) * 0.5); f.h = 0; f.tilt = 1.53; f.roll = f.x > 0 ? Math.PI : 0; f.s = 1; f.y = -e - 1.6 - d.len * 0.5; }
      f.bx = f.by = f.bz = 0; f.on = true; f.path = null; unlit(f); f.round = deep + e * 1.4;
      f.wake = d.rope ? 0 : f.y > -e ? 0.35 + r() * 1.1 : 0; f.at = d.rope ? -99 : -e * (0.35 + r() * 0.75);
    });
    k.climb = false; k.live = n; k.mesh.count = n; k.mesh.visible = true;
  }

  // One that has been touched lights up all over, and the eye of the camera is on it as it does.
  touch(hit) {
    const k = Object.values(this.kinds).find((q) => q.items.includes(hit.f)); if (!k || !k.d.spin) return;
    hit.f.flare = k.d.lure ? 0.3 : 1; const a = k.mesh.geometry.attributes.lit; a.setX(k.items.indexOf(hit.f), 1 + hit.f.flare * 1.4); a.needsUpdate = true;
  }

  // fall: how fast the sub is falling (m/s; it is seen to fall at RUSH.seen and no faster). slope as in send().
  update(dt, subY, fall, slope, aspect = 1) {
    this.wide = aspect; this.slope = slope; this.depth = -subY; this.sinking = this.t < this.T;      // (between two stops)
    const landing = this.t > this.T * 0.84;      // the sub is slowing for what it has come to see
    const cam = this.o; cam.y = subY + this.eye;
    if (this.fresh > 0) { this.fresh--; for (const k of Object.values(this.kinds)) if (!k.live) { k.mesh.visible = this.fresh > 0; if (this.fresh > 0) { _m.makeTranslation(cam.x, cam.y + 3000, cam.z); k.mesh.setMatrixAt(0, _m); k.mesh.instanceMatrix.needsUpdate = true; } } }
    this.t += dt; this.sight = null; this.great = null; this.lights = 0;      // what is in the window, for the prompt: a giant by its name before a shoal
    if (this.halos) this.halos.begin();
    this.wakes.length = 0;
    while (this.due.length && this.t >= this.due[0].at) { const e = this.due.shift(); this.send(e.id, slope, e.climb, e.hunt, e.visit, e.ball, e.lunge); }
    this.gaping = false;
    if (this.ball) {
      const o = this.ball, B = RUSH.ball; o.t += dt;
      o.y = -B.from * (1 - ease(Math.min(1, o.t / B.rise)));      // the sub sinks into it
      if (o.hunted >= 0) { o.hunted += dt; o.tight = ease(Math.min(1, o.hunted / 0.7)); }      // they close up as it comes
      for (const ray of this.rays) ray.t += dt;
      while (this.rays.length && this.rays[0].t > B.press) this.rays.shift();
      // (and with no whale, or one that never reached them, it breaks before the sub stops)
      if (this.t > this.T * 0.82) this.scatter();
    }
    // (the fish keep clear of what was there a frame ago: it is found as it is drawn, after them)
    const swum = this.bodies; this.bodies = this.swum || []; this.swum = swum; swum.length = 0;
    const up = Math.max(-RUSH.seen, Math.min(RUSH.seen, fall)) * dt, sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), slow = Math.exp(-dt * 1.7);
    for (const k of Object.values(this.kinds)) {
      if (!k.live) continue;
      const d = k.d, over = this.depth > d.band[1], past = d.hang || k.climb || d.rope ? d.len * 0.55 : d.form === 'giant' ? d.len * 0.16 : 1;
      k.live = 0; const own = d.spin && k.mesh.geometry.attributes.lit;
      for (let i = 0; i < k.items.length; i++) {
        const f = k.items[i];
        if (!f.on) continue;
        if (f.path) { if (!this.pace(f, this.hurry && d.form === 'escort' && !f.path.by ? dt * 3.2 : dt, up / dt, slope, d)) { f.on = false; k.mesh.setMatrixAt(i, _hid); continue; } }
        else if (f.ball) { if (!this.ball || this.ball.k !== k) f.ball = null; else if (!this.school(f, dt, k, i)) continue; }
        else {
        if (d.form !== 'giant') {
          // out of its own water by now: what has not come up into the window yet does not, and what is in it hurries off
          // (one that makes its own light goes dark there instead, where it is)
          // (and all of them do once the sub is still: with nothing to disturb them, none of them shines)
          const still = this.t > this.T || f.left;
          if (own) { if (over || still) f.ebb = Math.min(1, (f.ebb || 0) + dt * (over ? 2.5 : 1.8)); if ((over || still) && (f.woke === null || f.ebb >= 1)) { f.on = false; k.mesh.setMatrixAt(i, _hid); continue; } }
          else if (over && f.y < f.z * slope - 0.2) { f.on = false; k.mesh.setMatrixAt(i, _hid); continue; }
          // and what is between the window and the next meeting parts before it
          if ((over && !own) || (landing && f.z > -RUSH.part && !d.rope)) {
            const go = Math.min(1, dt * 4.5), sx = Math.sign(f.x) || 1;
            f.bx += (sx * 7 - f.bx) * go; f.by += (3 - f.by) * go;
            if (d.v > 0.5) f.h += Math.atan2(Math.sin(sx * 1.45 - f.h), Math.cos(sx * 1.45 - f.h)) * go;
          }
        }
        // (a squid swims fins first: it is drawn facing the other way from the way it goes)
        const go = f.v * (1 + Math.hypot(f.bx, f.bz) * 0.1);
        const lv = go * Math.cos(f.tilt);
        f.x += (Math.sin(f.h) * lv + f.bx) * dt; f.z += (-Math.cos(f.h) * lv + f.bz) * dt; f.y += up + (Math.sin(f.tilt) * go + f.by) * dt;
        f.bx *= slow; f.by *= slow; f.bz *= slow;
        }
        // (one that makes light and has gone by comes up again from below, while there is fall left to meet it in)
        if (own && !d.rope && !f.path && !over && !f.left && f.y > -f.z * slope + past && f.round > 2 && this.T - this.t > 0.9) { const e = -f.z * slope; f.y = Math.min(f.y - f.round, -e - 0.4); f.x = (this.rand() * 2 - 1) * (e * (this.wide || 1) * 1.05 + 0.15); unlit(f); f.at = -e * (0.35 + this.rand() * 0.75); }
        const across = Math.max(8, -f.z * 2.4) + d.len;
        if (!f.path && !f.ball && (f.y > -f.z * slope + past || f.x * Math.sin(f.h) > across || f.z > -0.6 || f.z < -40)) { f.on = false; k.mesh.setMatrixAt(i, _hid); continue; }
        k.live++;
        if (own) {
          if (f.woke === null && (f.wake -= dt) <= 0 && f.y > f.at) { f.woke = 0; if (this.audio && f.z > -4) this.audio.kindle(-f.z); }
          if (f.woke !== null) f.woke += dt;
          f.flare = Math.max(0, f.flare - dt * 0.9);
          const up = f.woke === null ? 0 : Math.min(1, f.woke / RUSH.swell); f.lit = up * up * (3 - 2 * up) * (1 - (f.ebb || 0));
          own.setX(i, f.lit + f.flare * 1.4);
        }
        // what swims through the ball of fish: they keep clear of it, and the whale's open mouth takes what it meets
        if (this.ball && (d.form === 'escort' || d.form === 'giant') && f.y > -30) {
          if (f.lunge) {
            const B = RUSH.ball, c = Math.cos(f.tilt), ax = Math.sin(f.h) * c, ay = Math.sin(f.tilt), az = -Math.cos(f.h) * c, L = d.len;
            for (let a = 0.46; a > -0.4; a -= 0.09) swum.push({ x: f.x + ax * a * L, y: f.y + ay * a * L, z: f.z + az * a * L, r: a > 0.26 ? B.mouth : B.body, eats: a > 0.26 });
            const nose = f.y + ay * 0.5 * L;
            this.gaping = nose > this.ball.y - B.r * B.flat - 1 && f.y + ay * 0.2 * L < this.ball.y + B.r * B.flat;
            if (f.y + ay * 0.24 * L > this.ball.y + 0.6) { this.scatter(f.x, f.z); }      // its jaws are through: the rest bolt
          } else swum.push({ x: f.x, y: f.y, z: f.z, r: d.len * 0.5 + 0.45 });
        }
        if (k.climb && !this.wash && f.y > Math.sin(f.tilt) * d.len * 0.5) { this.wash = { t: 0, side: Math.sign(f.x) || 1 }; if (this.audio) this.audio.swash(); }      // its tail goes by the window
        // the push of the water it brings with it: heard as it comes, felt as it goes by
        if (f.path && !f.path.hunt && !d.level && !f.path.felt && f.path.t > RUSH.comes && this.shows(f, d)) { f.path.felt = true; this.push(Math.min(1, Math.pow(d.len / 6, 0.6) * 3.26 / (3.26 + f.path.out)), f.path.side, RUSH.nearest - f.path.t); }
        else if (d.form === 'giant' && !d.hang && !k.climb && !f.felt) { const q = Math.hypot(f.x, f.y, f.z); if (q > f.was && q < 18 && this.shows(f, d)) { f.felt = true; this.push(Math.min(1.5, 11 / q), (f.path ? 0.3 : 1) * (-Math.sign(Math.sin(f.h)) || 1), 0.25); } f.was = q; }      // (a giant is felt as its middle goes by)
        else if ((d.form === 'river' || d.form === 'pack') && k.unheard && f.z > -3.4 && this.shows(f, d)) { k.unheard = false; if (this.audio && !this.quiet && !this.shut) this.audio.flurry(); }
        if (d.form === 'giant' && !(f.path && f.path.by) && this.shows(f, d) && !(this.great && Math.hypot(this.great.x, this.great.z) < Math.hypot(f.x, f.z))) this.great = f;
        if (own && this.shows(f, d)) this.lights++;
        else if (!(this.sight && this.sight !== 'them') && this.shows(f, d)) this.sight = d.call || 'them';
        _p.set(cam.x + f.x * cy - f.z * sy, cam.y + f.y, cam.z + f.x * sy + f.z * cy);
        _q.setFromEuler(_e.set(d.back ? -f.tilt : f.tilt, -(this.yaw + f.h) + (d.back ? Math.PI : 0), f.roll, 'YXZ'));
        // (one that has not lit yet is not there to be seen: with the lamps still going down it would be a black shape on the glass)
        if (d.len > 1 && (d.form === 'escort' || d.form === 'giant') && !d.hang && !d.rope && !(f.path && f.path.hunt)) this.wake(f, d, _p, _q);      // (the hunter swings its whole length round at the window: the snow would jump with it)
        _m.compose(_p, _q, _s.setScalar(f.s)); k.mesh.setMatrixAt(i, own && f.woke === null ? _hid : _m);
        if (f.path && f.path.hunt && this.halos) this.glints(k, f, _m, dt);
        // (a rope's glow is a row of them along the part in the window, each as bright as the light in it there)
        if (own && this.halos && d.rope && f.lit > 0) {
          f.lies = { d, m: (f.lies ? f.lies.m : new THREE.Matrix4()).copy(_m), ph: _m.elements[0] * 41 + _m.elements[10] * 29 };
          const ph = f.lies.ph, t = W.uTime.value, mid = -f.y / Math.sin(f.tilt), step = 0.16, span = -f.z * slope + 0.4;
          for (let l = Math.ceil((mid - span) / step) * step; l < mid + span; l += step) {
            const z = d.len / 2 - l; if (z < 0 || z > d.len) continue;
            const run = 0.5 + 0.5 * Math.cos(6.28318 * (ropeRun(z) * d.spin[1] - t * d.spin[0]) + ph), g = (f.lit + f.flare * 1.4) * (1 - d.spin[2] + d.spin[2] * run * run) * 0.08;
            this.halos.put(this.at(f, _p, l), d.halo, ...BLUE.map((v) => v * g));
          }
        // (one that is touched shines brighter itself: more glow in front of it as well would hide it)
        } else if (own && this.halos && f.lit > 0) { const g = f.lit * (1 - f.flare * 0.45) * 0.55; this.at(f, _p, d.len * f.s * d.heart); this.halos.put(_p, d.halo * f.s * (1 + f.flare * 0.5), ...(d.hue || BLUE).map((v) => v * g)); }
      }
      k.mesh.instanceMatrix.needsUpdate = true; if (own) own.needsUpdate = true;
      k.mesh.visible = k.live > 0;
    }
    if (this.halos) this.halos.end();
    // rolled over by the water the tail threw, and back, and still again in a few seconds
    let roll = 0;
    if (this.wash) { const w = this.wash; w.t += dt; roll = RUSH.rock * w.side * Math.sin(w.t * 2.6) * Math.exp(-w.t * 0.75); if (w.t > 7) this.wash = null; }
    let lean = 0;
    for (const g of this.gusts) { g.t += dt; if (this.t > this.T * 0.84) g.a *= Math.exp(-dt * 5); if (g.t > 0) { lean += RUSH.brush * g.a * g.k * g.side * Math.sin(g.t * 3.6) * Math.exp(-g.t * 1.5) * 1.75; if (!g.told) { g.told = true; this.brushed = g; } } }
    if (this.gusts.length && this.gusts[0].t > 4) this.gusts.shift();
    this.rock = this.calm ? 0 : roll + RUSH.lean * Math.tanh(lean / RUSH.lean);
    this.full += ((this.sight ? 1 : 0) - this.full) * Math.min(1, dt * 5);
  }

  // Up to four of the bodies near by are told to the snow (it is drawn about the window, and one far off has none round it).
  wake(f, d, p, q) {
    const out = Math.hypot(f.x, f.y, f.z) - d.len * 0.4, full = Math.max(0, Math.min(1, (9 - out) / 3)); if (!full || this.wakes.length > 3) return;
    const w = this.spare[this.wakes.length]; this.wakes.push(w); _v.set(0, 0, -1).applyQuaternion(q);
    w.at.set(p.x, p.y, p.z, d.len * (d.stout || 0.1) * f.s * full); w.way.set(_v.x, _v.y, _v.z, d.len * 0.36 * f.s);
  }

  // Something is on its way across the glass, and is nearest in `lead` seconds. k: how much water it moves, more the bigger
  // it is and the nearer it comes (1: a beaked whale at arm's length). side: which side it comes from.
  push(k, side, lead) {
    if (this.shut) return;
    this.gusts.push({ t: -lead, k, side, told: false, a: 1 });
    if (this.audio && !this.quiet) this.audio.brush(Math.min(1, k), side, Math.max(0.12, lead));
  }

  // The one that has come to look at the sub, if there is one.
  get visiting() { for (const k of Object.values(this.kinds)) if (k.live) for (const f of k.items) if (f.on && f.path && f.path.visit && f.path.t > 0) return f; return null; }

  // Is any of it inside the window? A long body is asked about all along it.
  shows(f, d) {
    if (d.spin && !(f.lit > 0.3)) return false;
    for (const a of d.rope ? ROPE : d.form === 'giant' || d.form === 'escort' ? [-0.42, -0.2, 0, 0.2, 0.42] : [0]) {
      const l = a * d.len, lv = l * Math.cos(f.tilt), z = -(f.z - Math.cos(f.h) * lv), e = z * this.slope;
      if (z > 0.3 && Math.abs(f.y + Math.sin(f.tilt) * l) < e && Math.abs(f.x + Math.sin(f.h) * lv) < e * this.wide) return true;
    }
    return false;
  }

  // What to tell a thumb to tap: the one worth naming, and while one is on its way up nothing less is named first.
  get call() {
    if (this.sight !== 'them') return this.sight;
    return this.due.some((e) => (PASSERS[e.id] || {}).call) || Object.values(this.kinds).some((k) => k.live && k.d.call && k.items.some((f) => f.on && (f.path ? f.path.t < 0.4 : f.y < 0))) ? null : 'them';
  }

  // One that keeps pace with the sub: swimming down as fast as the sub is seen to fall, it crosses the window slowly
  // while the water streams up, in from one side, close by the glass, and off the other. (When the sub slows, it does not:
  // it goes on down at the angle it came at.)
  pace(f, dt, up, slope, d) {
    if (f.path.hunt) return this.stalk(f, dt);
    if (f.path.visit) return this.visit(f, dt, slope, d);
    if (f.path.by) return this.round(f, dt, up, slope, d);
    const T = 2.3, p = f.path, k = d.near / 3.26; p.t += dt * (f.left ? 3 : this.t > this.T ? 1.7 : 1);      // (it leaves when the sub has stopped for something else)
    if (p.t > T) return false;
    const u = Math.max(0, p.t) / T, s = p.side, at = (u, o) => {
      const z = -(6 - 9.6 * u + 8.4 * u * u + p.out), hw = -z * slope * this.wide;
      return o.set(s * (1.75 - 3.5 * u) * (hw * 0.75 + 0.6), -z * slope * (0.55 - 1.5 * u + 0.85 * u * u - p.low), z).multiplyScalar(k);
    };
    at(Math.min(1, u + 0.02), _v); at(u, _p);
    f.x = _p.x; f.y = _p.y; f.z = _p.z;
    const vx = (_v.x - _p.x) / (0.02 * T), vy = (_v.y - _p.y) / (0.02 * T) - Math.max(up, 5), vz = (_v.z - _p.z) / (0.02 * T), v = Math.hypot(vx, vy, vz) + 1e-6;
    f.h = Math.atan2(vx, -vz); f.tilt = Math.asin(vy / v); f.roll = s * (0.9 - 2.2 * u);
    // (small, and upright it would be one more white streak among the falling snow: it lies across them)
    if (d.level) { f.tilt = -0.3; f.roll = 0; f.h = (Math.sin(f.h) < 0 ? -1 : 1) * (d.lure ? 1.9 : 1.35); if (d.lure) f.y += 0.014 * Math.sin(p.t * 5.2) + 0.006 * Math.sin(p.t * 11); }      // (what fishes with a light is turned a little to the window: the face is what there is to see. And the rod nods)
    return true;
  }

  // What a flash has brought (loom.js): it comes round behind the animal at a stop, and goes. from: how far off that animal
  // is (m); camera: the eyes it goes round, wherever they are turned. Gives back the first of them, or null if there is no
  // room for it among what is there already.
  come(id, from, slope, camera, blocked = () => false) {
    const k = [this.kind(id), this.kind(id, true)].find((q) => !q.live || !q.items.some((f) => f.on && this.shows(f, q.d)));
    if (!k) return null;
    const d = k.d, deep = this.depth > LOOM.daylight, narrow = !((this.wide || 1) > 1), R = deep ? LOOM.round : LOOM.wide;
    const v = Math.min(d.len > LOOM.big ? LOOM.top : LOOM.small[narrow ? 0 : 1], d.v * (d.form === 'giant' ? LOOM.haste : 1)) * (this.calm ? LOOM.calm : 1);
    const out = Math.max(from + d.len * 0.1 + LOOM.clear, d.near * (d.form === 'giant' ? LOOM.near : 1));
    // the turn is about the way the pilot is looking, and the pilot looks at the animal, not straight ahead
    camera.getWorldDirection(_v); const head = Math.atan2(_v.x, -_v.z) - this.yaw, sh = Math.sin(head), ch = Math.cos(head);
    // it is sent from the first place on its turn where none of it is in the window, or none of it near enough to be seen
    // (and a little further, for the head may still be turning)
    const hid = (a, side, o) => [-0.42, 0, 0.42, 0.5].every((q) => { const x = o.x + Math.sin(o.h) * q * d.len, z = o.z - Math.cos(o.h) * q * d.len; return (deep && Math.hypot(x, z) > LOOM.murk) || -side * x > -z * (slope * (this.wide || 1) + 0.08) + 0.3; });      // (all of it still to come: a long body can have its ends out on either side of a narrow window)
    const first = this.rand() < 0.5 ? -1 : 1;
    for (const side of [first, -first]) {
      let a = -2 / R; while (a > -1.5 && !hid(a, side, turnAt(a, side, out, R, _turn))) a -= 0.5 / R;
      let shut = false; for (let q = a; q <= -a && !shut; q += 1.5 / R) { turnAt(q, side, out, R, _turn); for (const y of [0, 0.45, -0.45]) { const sy = Math.sin(this.yaw + head), cy = Math.cos(this.yaw + head), x = _turn.x + Math.sin(_turn.h) * y * d.len, z = _turn.z - Math.cos(_turn.h) * y * d.len; shut = shut || blocked(this.o.x + x * cy - z * sy, this.o.y - d.len * 0.2 - 1, this.o.z + x * sy + z * cy); } }
      if (shut) continue;
      k.items.forEach((f, i) => {
        if (i >= LOOM.most) { f.on = false; k.mesh.setMatrixAt(i, _hid); return; }
        const far = out + i * d.len * 0.24, back = a - (i * d.len * 0.62) / R; turnAt(back, side, far, R, _turn);
        f.x = _turn.x * ch - _turn.z * sh; f.z = _turn.x * sh + _turn.z * ch; f.h = _turn.h + head;
        f.y = far * 0.05 + [0, 0.13, -0.09][i] * d.len; f.tilt = 0.03; f.roll = -side * 0.12; f.s = i ? 0.9 : 1; f.v = v; f.bx = f.by = f.bz = 0; f.on = true; f.felt = true; f.was = 99; unlit(f);
        f.path = { by: true, felt: true, t: 0, a: back, side, out: far, R, w: v / R, yaw: this.yaw + head, camera };
      });
      k.climb = false; k.unheard = false; k.live = Math.min(LOOM.most, k.items.length); k.mesh.visible = true;
      if (this.audio && !this.quiet && d.form === 'giant') this.audio.giant(id);
      return k.items[0];
    }
    return null;
  }
  // The one that is coming by now, or null.
  get rounding() { for (const k of Object.values(this.kinds)) if (k.live) for (const f of k.items) if (f.on && f.path && f.path.by) return f; return null; }
  // Is any of it on the glass, by the eyes as they are turned now: from the tip of its nose to the end of its flukes, bent as
  // it swims? edge: how much more than the window, or less, is asked about.
  onGlass(f, d, edge = 1) {
    const cam = f.path.camera, t = Math.tan((cam.fov * Math.PI) / 360);
    for (let a = -0.56; a < 0.53; a += 0.106) {
      this.at(f, _p, a * d.len * f.s); const far = _p.distanceTo(cam.position);
      _v.copy(_p).project(cam); const more = edge > 1 ? (d.len * 0.09) / (far * t) : 0;      // (half its thickness, and the spread of its flukes)
      if (_v.z < 1 && Math.abs(_v.x) < edge + more / cam.aspect && Math.abs(_v.y) < edge + more) return true;
    }
    return false;
  }
  // And the nearest of them that is there to be seen, for the prompt.
  get showing() {
    let best = null, near = 1e9; const deep = this.depth > LOOM.daylight;
    for (const k of Object.values(this.kinds)) if (k.live) for (const f of k.items) if (f.on && f.path && f.path.by && (deep ? this.litPart(f, k.d, 0, 0, f.path.camera) : this.onGlass(f, k.d, 0.95))) { const q = Math.hypot(f.x, f.y, f.z); if (q < near) { near = q; best = f; } }
    return best;
  }
  // It is moved on by as much as it swims, not put where the turn has it: when the sub falls on it is left behind like the rest.
  // It is gone when all of it is off the glass, or lost in the dark, and not before.
  round(f, dt, up, slope, d) {
    const p = f.path, deep = this.depth > LOOM.daylight; p.t += dt; if (p.t > 40) return false;
    turnAt(p.a, p.side, p.out, p.R, _turn); const x = _turn.x, z = _turn.z; p.a += p.w * (1 + LOOM.rush * Math.max(0, Math.min(1, -p.a * p.R / 5 - 1))) * dt; turnAt(p.a, p.side, p.out, p.R, _turn);
    const dx = _turn.x - x, dz = _turn.z - z, q = p.yaw - this.yaw, sq = Math.sin(q), cq = Math.cos(q);
    f.x += dx * cq - dz * sq; f.z += dx * sq + dz * cq; f.h = _turn.h + q; f.y += (up + Math.sin(f.tilt) * f.v) * dt;
    if (!p.told && p.a * p.R > -6) { p.told = true; if (f.s === 1) this.push(Math.min(1, Math.pow(d.len / 6, 0.6)), -p.side, 3.5 / f.v); }
    if (p.a * p.R < 4 && f.y < -f.z * slope + d.len * 0.5) return true;
    return Math.hypot(f.x, f.z) < (deep ? LOOM.dark + d.len * 0.5 : LOOM.haze) && this.onGlass(f, d, 1.02);
  }

  // The last thing a dive meets, with the sub on its way up: it keeps level with the window all the way.
  visit(f, dt, slope, d) {
    const p = f.path, k = d.len / 4.2, clear = 3.6 * k * slope * this.wide + d.len * 0.5 + 0.6; p.t += dt;
    if (p.t > p.T) return false;
    const lie = (u, o) => { const [z, y, x, roll, edge] = along(VISIT, u); p.roll = roll; return o.set(p.side * (x * k - edge * clear), y * k, z * k - p.out); };
    const u = Math.max(0, p.t) / p.T, h = 0.015; lie(Math.min(1, u + h), _v); lie(Math.max(0, u - h), _s); lie(u, _p);
    f.x = _p.x; f.y = _p.y; f.z = _p.z; f.h = Math.atan2(_v.x - _s.x, _s.z - _v.z); f.tilt = Math.atan2(_v.y - _s.y, Math.hypot(_v.x - _s.x, _v.z - _s.z)); f.roll = p.side * p.roll;
    if (!p.told && u > 0.6) { p.told = true; this.push(Math.min(1, Math.pow(d.len / 6, 0.6)), p.side, 0.74 * p.T - p.t); }      // (heard as it turns, felt as it goes by)
    return true;
  }

  // The sperm whale in the dark. It is heard before it is seen, and it comes from far off straight at the window, its
  // clicks louder all the way; then its nose goes down and all of it goes by, brow, eye, flank and flukes, and under.
  stalk(f, dt) {
    const p = f.path; p.t += dt * (f.left ? 3 : 1); const u = p.t / p.T;
    if (u >= 1) return false;
    const [z, y, x, tilt, roll] = along(HUNT, u), s = p.side;
    f.z = z; f.y = y; f.x = s * x; f.tilt = tilt; f.roll = s * roll; f.h = Math.PI + s * 0.22;
    p.far = Math.hypot(f.x + Math.sin(f.h) * 6 * Math.cos(tilt), f.y + Math.sin(tilt) * 6, f.z - Math.cos(f.h) * 6 * Math.cos(tilt));      // (from its brow, where the sound comes out)
    if ((p.next -= dt) <= 0 && u < 0.86) {
      p.next = RUSH.click; const near = Math.min(1, (7 / p.far) ** 1.5); this.heard = { f, near, n: (this.heard ? this.heard.n : 0) + 1 };
      if (this.audio && !this.quiet) this.audio.click(near);
    }
    return true;
  }

  // The dark is full of small life that flashes when it is touched, and a whale going through it touches a great deal: before
  // the lamps are up it is there to be seen as sparks running back along its skin, thickest at the brow.
  glints(k, f, m, dt) {
    const p = f.path, seen = Math.min(1, p.t * 1.5) * Math.max(0, Math.min(1, (RUSH.up - p.t / p.T) * 12)), at = k.mesh.geometry.attributes.position;
    if (!p.sparks) p.sparks = Array.from({ length: this.calm ? 40 : RUSH.glints }, () => ({ v: 0, t: 9, life: 0 }));
    if (!seen) return;
    for (const s of p.sparks) {
      s.t += dt;
      if (s.t > s.life) { for (let n = 0; n < 4; n++) { s.v = Math.floor(this.rand() * at.count); if (this.rand() < 0.35 + 0.65 * (at.getZ(s.v) < -k.d.len * 0.2)) break; } s.t = -this.rand() * 0.25; s.life = 0.35 + this.rand() * 0.6; s.k = 0.3 + this.rand() * 0.7; }
      if (s.t < 0) continue;
      const u = s.t / s.life, g = seen * s.k * Math.min(1, s.t * 12) * (1 - u) * (1 - u);
      this.halos.put(_p.fromBufferAttribute(at, s.v).applyMatrix4(m), 0.5 * s.k, 0.1 * g, 1.1 * g, 2.6 * g);
    }
  }

  // Where in the world a thing in the passing water is.
  at(f, out, along) {
    const cam = this.o;
    // (a rope lies in curves about its own middle line, and is found where it lies)
    if (f.lies && along !== undefined) {
      const d = f.lies.d, z = d.len / 2 - along, s = z / d.len, [x, y] = ropeLie(z);
      return out.set(x + Math.sin(W.uTime.value * d.rate + f.lies.ph - s * d.waves * 6.28318) * s * s * d.amp * d.len, y, -along).applyMatrix4(f.lies.m);
    }
    along = along || 0;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), lv = along * Math.cos(f.tilt), x = f.x + Math.sin(f.h) * lv, z = f.z - Math.cos(f.h) * lv;
    return out.set(cam.x + x * cy - z * sy, cam.y + f.y + Math.sin(f.tilt) * along, cam.z + x * sy + z * cy);
  }

  // Whose it is.
  idOf(f) { return Object.values(this.kinds).find((k) => k.items.includes(f)).id; }
  rowOf(f) { return Object.values(this.kinds).find((k) => k.items.includes(f)).d; }
  // where along it the pilot looks, beside it (m from its middle): by its eye, or whatever is known of it first
  eyeOf(f) { const d = this.rowOf(f); return d.len * (d.eye || 0.26); }
  // The nearest giant in the window, if its eye is still on its way to where it is seen best, or there: up the window,
  // or for the one that dives past, down it. (after that it is too late to start keeping it company)
  coming(camera) {
    const f = this.great; if (!f) return null;
    const y = this.at(f, _p, this.eyeOf(f)).project(camera).y;
    return (f.path && f.path.hunt ? y > -0.3 : y < this.lit(camera)) ? f : null;
  }
  lit(camera) { return camera.position.y > -200 ? 0.5 : 0.3; }      // (below the daylight only the middle of the window is lit)
  // Beside one, the sub keeps level with it: its eye comes to a little above the middle of the window, where the lamps
  // are, and stays there. (not with the one that dives past: its way is its own, and all in the light)
  level(f, camera, dt) {
    if (f.path) return;
    this.at(f, _p, this.eyeOf(f)); const away = 0.1 * Math.hypot(_p.x - camera.position.x, _p.z - camera.position.z) - (_p.y - camera.position.y);
    f.y += Math.max(-2.4, Math.min(2.4, away * 2)) * dt;
  }
  // The giant beside the window: the one with most of its length in it, if that is a good part of one, and its eye is
  // in the middle of it: clear of the sub's own frame, and in the light.
  alongside(camera) {
    let best = null, most = 2;
    const top = this.lit(camera);
    for (const k of Object.values(this.kinds)) if (k.live && k.d.form === 'giant') for (const f of k.items) {
      if (!f.on || (f.path && f.path.by) || k.items.some((o) => o.on && Math.hypot(o.x, o.z) < Math.hypot(f.x, f.z))) continue;      // the nearest of a group, or none
      const ey = this.at(f, _p, this.eyeOf(f)).project(camera).y; if (_p.z > 1 || !(ey > -0.3) || ey > top) continue;
      let n = 0; for (const a of [-0.4, -0.25, -0.1, 0.05, 0.2, 0.35]) { this.at(f, _p, a * k.d.len); _v.copy(_p).project(camera); if (_v.z < 1 && Math.abs(_v.x) < 0.95 && Math.abs(_v.y) < 0.95) n += a > 0 ? 1.1 : 1; }
      if (n > most) { most = n; best = f; }
    }
    return best;
  }
  // What a picture of a giant is aimed at: as near its head as the window has.
  face(f, camera, hid = null) {
    const k = Object.values(this.kinds).find((q) => q.items.includes(f));
    for (const a of [this.eyeOf(f) / k.d.len, 0.36, 0.28, 0.2, 0.1, 0, -0.12, -0.36]) {
      this.at(f, _p, a * k.d.len); const d = _p.distanceTo(camera.position); _v.copy(_p).project(camera);
      if (_v.z < 1 && Math.abs(_v.x) < 0.9 && _v.y > -0.45 && _v.y < 0.8 && !(hid && k.d.r >= RUSH.big && hid(_p))) return { id: k.id, own: false, d, r: k.d.r, x: _p.x, y: _p.y, z: _p.z, f, along: a * k.d.len };
    }
    return null;
  }

  // The one that is clicking in the dark, for the flash: aimed at its brow, and once that has gone by at its flank.
  hunter(camera, hid = null) {
    for (const k of Object.values(this.kinds)) for (const f of k.items) if (f.on && f.path && f.path.hunt) for (const l of [5.2, 4, 2.8, 1.4, 0, -1.5]) {
      this.at(f, _p, l); const dist = _p.distanceTo(camera.position); _v.copy(_p).project(camera);
      if (_v.z < 1 && Math.abs(_v.x) < 1 && _v.y < 0.95 && _v.y > (l > 0 ? -0.3 : -0.95) && !(hid && k.d.r >= RUSH.big && hid(_p))) return { id: k.id, own: false, d: dist, r: k.d.r, x: _p.x, y: _p.y, z: _p.z, f, along: l };
    }
    return null;
  }

  // The part of one that a flash has brought that is nearest the thumb, of those on the glass and in the light, or null. A
  // whale's side shows from further off than its tail does when it is going away.
  litPart(f, d, nx, ny, camera) {
    let best = null, near = 1e9; this.at(f, _e1, d.len * 0.4); this.at(f, _e2, -d.len * 0.4); _e1.sub(_e2).normalize();
    for (let a = -0.56; a < 0.53; a += 0.106) {
      this.at(f, _p, a * d.len * f.s); const x = _p.x, y = _p.y, z = _p.z, far = _p.distanceTo(camera.position), end = _e2.copy(_p).sub(camera.position).dot(_e1) / far;
      if (far > (this.sinking ? LOOM.gone : LOOM.lit + LOOM.side * Math.min(1, d.len / 8) * Math.sqrt(Math.max(0, 1 - end * end)))) continue;      // (a seal's side is not a whale's)
      _p.project(camera); if (_p.z > 1 || Math.abs(_p.x) > 0.95 || Math.abs(_p.y) > 0.95) continue;
      const q = Math.hypot((_p.x - nx) * camera.aspect, _p.y - ny); if (q < near) { near = q; best = { f, d: far, x, y, z, along: a * d.len * f.s }; }
    }
    return best;
  }
  // What a picture of it is taken of: the place aimed at, if that is in the light (by daylight it always is), or the part of
  // it that is; or failing that, of the nearest of those with it. Null if there is nothing of any of them to be seen.
  litOf(k, f, nx, ny, camera, aim = null) {
    if (this.depth <= LOOM.daylight) return aim || { f };
    if (aim) { _v.set(aim.x, aim.y, aim.z).project(camera); const p = this.litPart(f, k.d, _v.x, _v.y, camera); if (p && Math.abs(p.along - aim.along) < k.d.len * 0.06) return aim; }
    const own = this.litPart(f, k.d, nx, ny, camera); if (own) return own;
    let best = null; for (const g of k.items) if (g !== f && g.on && g.path && g.path.by) { const q = this.litPart(g, k.d, nx, ny, camera); if (q && (!best || q.d < best.d)) best = q; }
    return best;
  }
  // A tap at (nx, ny), in the window's own -1..1: what passes there, as the camera wants it told, or null. want: ids
  // not caught yet on this dive, which are taken before one that has been.
  // own: the lamps are out, and only what makes its own light is there to be caught.
  // hid(point): is the sub's own gear between the eye and this point? Asked of the big ones, whose pictures are
  // taken through the window: one still behind the basket is not there to be caught yet. (A small one has the
  // outside camera, which looks for the basket itself.)
  catchAt(nx, ny, camera, want = () => true, own = false, hid = null) {
    let best = null, score = 1e9;
    for (const k of Object.values(this.kinds)) {
      if (!k.live || this.depth > k.d.band[1] + 25 || (own && !k.d.spin)) continue;      // (not one that is well out of its own water by the gauge)
      const d = k.d, t = Math.tan((camera.fov * Math.PI) / 360);
      for (const f of k.items) {
        if (!f.on || (d.spin && !(f.lit > 0.2))) continue;
        if (f.path && f.path.by && !this.litOf(k, f, nx, ny, camera)) continue;      // (one gone out of the light is no picture: what else is under the thumb?)
        // a long body is asked about all along it, not only at its middle
        for (const a of d.rope ? ROPE : d.form === 'giant' ? [-0.4, -0.25, -0.1, 0.05, 0.2, 0.35, 0.42] : d.form === 'escort' ? [-0.36, -0.18, 0, 0.18, 0.36] : [0]) {
          this.at(f, _p, a * d.len);
          const dist = _p.distanceTo(camera.position);
          _v.copy(_p).project(camera);
          if (_v.z > 1 || Math.abs(_v.x) > 1 || Math.abs(_v.y) > 1) continue;
          if (hid && d.r >= RUSH.big && hid(_p)) continue;
          const wide = (d.form === 'giant' ? d.len * 0.08 : d.form === 'escort' ? d.len * 0.15 : d.rope ? 0.35 : d.len * 0.5) / (dist * t);
          const off = Math.hypot((_v.x - nx) * camera.aspect, _v.y - ny) - wide;
          if (off > (this.calm ? RUSH.calmReach : RUSH.reach)) continue;
          const s = Math.max(0, off) + dist * 0.004 + (want(k.id) ? 0 : 1) + (d.form === 'giant' ? -0.1 : d.form === 'escort' ? -0.05 : 0);
          if (s < score) { score = s; best = { id: k.id, k, own: !!d.spin && !d.lure, d: dist, r: d.r, x: _p.x, y: _p.y, z: _p.z, f, along: a * d.len }; }
        }
      }
    }
    // a giant is known by its head, or failing that by its tail: wherever it was tapped, that is what the picture is of
    if (best && PASSERS[best.id].form === 'giant') for (const a of [0.42, -0.36]) {
      const l = a * PASSERS[best.id].len; this.at(best.f, _p, l); const dist = _p.distanceTo(camera.position); _v.copy(_p).project(camera);
      if (_v.z < 1 && Math.abs(_v.x) < 0.95 && _v.y < 0.95 && _v.y > -0.4 && !(hid && hid(_p))) { best = { ...best, d: dist, x: _p.x, y: _p.y, z: _p.z, along: l }; break; }
    }
    // (and a rope by its two bells, while they are there to be seen)
    if (best && PASSERS[best.id].rope) { const l = PASSERS[best.id].len / 2 - 0.3; this.at(best.f, _p, l); const dist = _p.distanceTo(camera.position); _v.copy(_p).project(camera); if (_v.z < 1 && Math.abs(_v.x) < 0.9 && Math.abs(_v.y) < 0.85) best = { ...best, d: dist, x: _p.x, y: _p.y, z: _p.z, along: l }; }
    // (one that keeps pace with the sub swims steeply down: aimed at its middle, the picture would lose its head. And one with a lure is behind and below its light)
    if (best && PASSERS[best.id].form === 'escort') { const l = (PASSERS[best.id].lure ? -0.1 : 0.2) * PASSERS[best.id].len; this.at(best.f, _p, l); if (!(hid && PASSERS[best.id].r >= RUSH.big && hid(_p))) best = { ...best, d: _p.distanceTo(camera.position), x: _p.x, y: _p.y, z: _p.z, along: l }; }
    if (best && best.f.path && best.f.path.by) best = { ...best, ...this.litOf(best.k, best.f, nx, ny, camera, best) };
    // one fish of a shoal is as good as the next to a thumb: the picture is of the one near it that shows best, close by
    // and against the light
    if (best && PASSERS[best.id].form === 'river') {
      let top = 1e9; const at = best.f, near = best;
      for (const k of Object.values(this.kinds)) if (k.live && k.id === near.id) for (const f of k.items) {
        if (!f.on) continue;
        this.at(f, _p); const dist = _p.distanceTo(camera.position); _v.copy(_p).project(camera);
        if (_v.z > 1 || Math.abs(_v.x) > 0.85 || Math.abs(_v.y) > 0.85 || dist < 1 || Math.hypot((_v.x - nx) * camera.aspect, _v.y - ny) > RUSH.reach * 4) continue;
        if (hid && k.d.r >= RUSH.big && hid(_p)) continue;
        const s = dist - _v.y * 1.2 + (f === at ? -0.3 : 0);
        if (s < top) { top = s; best = { ...near, d: dist, x: _p.x, y: _p.y, z: _p.z, f }; }
      }
    }
    return best;
  }

  // The flash goes off among them: a shoal breaks away from it on every side. (An anchovy's own answer to a fright. A
  // whale takes no notice, nor a sea lion, which came to look.)
  scare(hit) {
    for (const k of Object.values(this.kinds)) {
      if (!k.live || k.d.form === 'giant' || k.d.form === 'escort' || k.d.spin) continue;
      for (const f of k.items) {
        // (the one that was photographed is nowhere from itself: it goes the way it was going, and away)
        const own = f === hit.f, dx = own ? Math.sin(f.h) * 0.3 : f.x - hit.f.x, dy = own ? 0 : f.y - hit.f.y, dz = own ? -0.2 : f.z - hit.f.z, d = Math.hypot(dx, dy, dz) + 0.05;
        if (!f.on || d > RUSH.burst) continue;
        const v = (1 - d / RUSH.burst) * 7;
        f.bx += (dx / d) * v; f.by += (dy / d) * v; f.bz += Math.min(0, dz / d) * v;
        f.h = Math.atan2(f.bx, -f.bz); f.tilt = Math.asin(Math.max(-0.9, Math.min(0.9, f.by / (Math.hypot(f.bx, f.by, f.bz) + 1e-6))));
      }
    }
  }

  dispose() { if (this.halos) this.halos.dispose(); for (const k of Object.values(this.kinds)) { this.scene.remove(k.mesh); k.mesh.geometry.dispose(); k.mesh.material.dispose(); k.mesh.dispose(); } this.kinds = {}; this.due = []; }
}
