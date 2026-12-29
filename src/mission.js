// The dive itself: what the surface says, what there is to do, photographs, the logbook.
import * as THREE from '../vendor/three.module.js';
import { SPECIES, depthToLog } from './species.js';
import * as phys from './subphysics.js';
import * as ocean from './ocean.js';
import { metres, aimLine } from './hud.js';
import { FLASH, flashFires } from './camera.js';

const KEY = 'marine-snow-logbook-v1';
export function loadLogbook() {
  try {
    const b = JSON.parse(localStorage.getItem(KEY));
    if (b && b.species && b.dives) {
      for (const id of Object.keys(b.species)) if (!SPECIES[id]) delete b.species[id];      // (a kind the game no longer has is not counted)
      return b;
    }
  } catch (e) { /* first visit, or storage is off */ }
  return { species: {}, dives: [] };
}
export function saveLogbook(book) { try { localStorage.setItem(KEY, JSON.stringify(book)); } catch (e) { /* full or blocked: the dive still works */ } }

export const SHIP = 'Tidewater';
// The clock. The sub sinks at its own pace, about half a metre a second, and at that pace the open water over the
// shallowest site is a quarter of an hour and over the deepest an hour and a half, with nothing asked of the pilot in
// it. So the dive runs its clock fast through open water by itself (Clock, below), and gives the real pace back near
// the seabed, near the surface, and whenever the pilot has a hand on the sub.
// WARPS: the speeds the clock can run at. CLOCK: real: m above the seabed, below which it is real time; call: m above
// it, where the ship asks for the descent weights; top: m below the surface, above which it is real time; home: the
// same on the way up; sink: m/s the sub falls at with its tanks vented and both descent weights on; rise: m/s it comes
// up at with no ascent weight left, and with one (each is the slowest it is found to go, ballasted as the page
// launches it, between the surface and each site's seabed: tests/clock.test.mjs measures them, so a leg is not longer
// than it is reckoned here); within: s of the pilot's time a leg of open water is let take; hands: s of real pace
// after a flight key is let go; shot: and after a photograph, so that what was photographed can be looked at;
// weights: and after the weights key, so that a press too many is a press too many and no more.
export const WARPS = [1, 4, 16, 64];
export const CLOCK = { real: 25, call: 15, top: 8, home: 45, sink: 0.62, rise: [0.46, 0.2], within: 60, hands: 2, shot: 6, weights: 4 };
// The slowest of those speeds at which `metres` of water, crossed at `speed` m/s, takes no longer than that.
export const paceFor = (metres, speed) => WARPS.find((w) => metres / (speed * w) <= CLOCK.within) ?? WARPS[WARPS.length - 1];

// The clock of one dive. auto: the dive runs it (a pilot who has asked their device for less motion runs it by hand,
// as every pilot did before: the faster the clock, the faster the water goes by).
//   tick(dt, mission, busy): once a tick, before the sub is stepped. busy: a flight key is down. Returns how many
//     steps of the sub this tick takes. A flight key gives the real pace while it is down and for a moment after,
//     whoever set the clock: the keys are read on every step, so at 64 times a key held down turned the sub 64 times
//     as fast and flew it at 38 m/s.
//   key(mission): the pilot's key (T). The first press while the dive is running it fast gives the real pace back;
//     after that it goes round the speeds, and the clock is the pilot's for the rest of the dive. False where the
//     clock cannot be run fast.
//   shot(): a photograph was taken.
export class Clock {
  constructor(auto = true) { this.auto = auto; this.set = 1; this.warp = 1; this.hands = 0; }
  tick(dt, mission, busy = false) {
    this.hands = Math.max(busy ? CLOCK.hands : 0, this.hands - dt);      // (a key never cuts a photograph's time short)
    const max = mission.maxWarp();
    if (max === 1) this.set = 1;      // a clock set by hand is real time again once it has had to be, and stays so
    this.warp = this.hands > 0 ? 1 : Math.min(max, this.auto ? mission.autoWarp() : this.set);
    return this.warp;
  }
  key(mission) {
    if (mission.maxWarp() === 1) return false;
    // (the first press: by what the dive would be running the clock at, not by the moment's pace, which a hand on
    // the keys or a photograph may be holding at the real one)
    this.set = this.auto ? (mission.autoWarp() > 1 ? 1 : WARPS[1]) : WARPS[(WARPS.indexOf(this.set) + 1) % WARPS.length];
    this.auto = false;
    return true;
  }
  shot() { this.hold(CLOCK.shot); }
  hold(secs) { this.hands = Math.max(this.hands, secs); }
}

const TARGET = {
  wall: { label: 'the canyon wall', special: ['sponge', 'featherstar'], specialText: 'Photograph a sponge or a feather star',
    found: 'Bare rock. On a seabed that is nearly all mud, anything that needs a hard place to hold on crowds onto it.' },
  clamfield: { label: 'the cold seep', special: ['clam'], specialText: 'Photograph the seep clams',
    found: 'White mats of bacteria and beds of clams mark where sulphide leaks out of the mud. Both run on chemistry, not sunlight.' },
  container: { label: 'the container', special: ['tubeworm', 'scallop', 'whelk'], specialText: 'Photograph an animal living on the container',
    found: 'Upside down, as it was found in June 2004. Seven years after it was lost it carried tube worms and scallops that the mud around it could not house.' },
  whalefall: { label: 'the whale', special: ['osedax'], specialText: 'Photograph the bone-eating worms',
    found: 'Found on 6 February 2002. The red fringe on the bones is Osedax: worms with no mouth and no stomach, living on the skeleton.' },
};

// Things worth knowing on the way down. Each fires once, when the sub passes that depth.
const NOTES = [
  [12, () => 'Red is the first colour the water takes. Everything outside is already turning blue-green.'],
  [70, () => 'The specks drifting past are marine snow: dead plants and animals, droppings and dust sinking from the surface. Much of the life below feeds on it.'],
  [150, () => 'Giant larvaceans live at these depths. Each one builds a house of mucus that can be a metre wide to strain the water for food.'],
  [200, () => '200 metres. The sunlight zone ends here and the twilight zone begins.'],
  [600, () => 'Entering the oxygen minimum zone, 600 to 1,000 metres. The vampire squid lives right in it.'],
  [780, () => 'About three out of four animals in the open water can make their own light.'],
  [1000, () => '1,000 metres. The midnight zone. No sunlight reaches this deep.'],
  [1500, (d) => `Outside pressure is ${metres(ocean.absolutePressureBar(d))} bar: about ${metres(ocean.absolutePressureBar(d) * 1.02)} kilograms on every square centimetre of the hull.`],
  [2200, (d) => `Water temperature ${ocean.temperatureAt(d).toFixed(1)} °C. It barely changes from here to the bottom.`],
];
export const NOTE_DEPTHS = NOTES.map((n) => n[0]);
// A line about a depth is not said once the sub is this far past it (m). The lines are said one at a time, and with
// the clock run fast they fell behind the fall: at 64 times, '200 metres' was said at 561 m.
export const NOTE_LATE = 50;
// The next line to say with the sub at this depth, taken off the queue; null if nothing is left worth saying.
export function nextLine(queue, depth) {
  while (queue.length && queue[0].by !== undefined && depth > queue[0].by) queue.shift();
  return queue.shift() || null;
}

const _f = new THREE.Vector3();
// What the camera is pointed at: the smallest photographable thing under the cross-hairs.
export function findSubject(camera, life, targets) {
  camera.getWorldDirection(_f);
  const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
  let best = null;
  const test = (id, x, y, z, r, more) => {
    const dx = x - cx, dy = y - cy, dz = z - cz, d2 = dx * dx + dy * dy + dz * dz;
    const reach = Math.min(20, 3.2 + r * 9);
    if (d2 > reach * reach || d2 < 0.04) return;
    const d = Math.sqrt(d2), dot = (dx * _f.x + dy * _f.y + dz * _f.z) / d;
    if (dot < 0.86) return;
    const ang = Math.acos(Math.min(1, dot));
    if (ang > Math.max(Math.atan2(r, d) * 1.15, 0.07)) return;
    const score = r * 3 + ang;
    if (!best || score < best.score) best = { id, d, r, size: more ? more.size : undefined, mid: more ? more.mid : undefined, score, x, y, z };
  };
  life.each(test);
  targets.each(test);
  return best;
}

export class Mission {
  constructor({ site, hud, sub, targets, life, seabed, atBottom, book, audio }) {
    Object.assign(this, { site, hud, sub, targets, life, seabed, book, audio });
    this.def = TARGET[site.id];
    this.phase = atBottom ? 'bottom' : 'surface';
    this.atBottomStart = atBottom;
    this.queue = []; this.gap = 0.8;
    this.noteIndex = atBottom ? NOTES.length : 0;
    this.flags = {};
    this.pace = {};      // how fast the dive runs its clock on each of the long legs, once it is settled (autoWarp)
    this.downT = 0;      // s of the pilot's own time since the sub came to the bottom (the dive's time is no measure of it once the clock has run fast)
    this.done = { bottom: atBottom, found: false, target: false, special: false, three: false, surface: false };
    this.photos = [];
    this.shots = 0;
    this.kinds = new Set();
    this.newKinds = [];
    this.cool = 0;
    this.aim = null; this.aimT = 0;
    this.ended = false; this.endT = 0;
    this.startBattery = sub.battery;
    this.lampsOffT = 0;
    if (atBottom) {
      this.say(SHIP, `Otter, ${SHIP}. You are on station, ${metres(phys.depthOf(sub))} metres down. ${this.bearingLine()}`);
      this.say(null, site.brief);
    } else {
      this.say(SHIP, `Otter, this is ${SHIP}. Hatch is sealed and the divers are clear. Vent your tanks when you are ready.`);
      this.say(null, site.brief);
    }
  }

  say(who, text) { this.queue.push({ who, text }); }

  bearing() {
    const m = this.targets.main, s = this.sub;
    const dx = m.x - s.x, dz = m.z - s.z;
    const brg = Math.atan2(dx, -dz);
    let rel = brg - s.yaw;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    return { bearing: rel, range: Math.hypot(dx, dz), bearingTrue: ((brg * 180) / Math.PI + 360) % 360 };
  }
  bearingLine() { const b = this.bearing(); return `Target bears ${String(Math.round(b.bearingTrue)).padStart(3, '0')}, ${metres(b.range)} metres.`; }

  waypoint() { return this.done.found || this.phase === 'done' ? null : this.bearing(); }

  // The fastest the clock may run right now. Near the bottom and near the surface it is real time.
  maxWarp() {
    const s = this.sub, d = phys.depthOf(s);
    if (this.phase === 'surface' || this.phase === 'done') return 1;
    if (s.altitude < CLOCK.real || (this.phase === 'ascent' && d < CLOCK.home) || d < CLOCK.top) return 1;
    return WARPS[WARPS.length - 1];
  }

  // The speed the dive would run its own clock at right now (Clock.tick): fast on the two long legs, at a speed
  // settled once for each as it begins. Down: all the way. Up: once a weight has been dropped for home (rising
  // without that is a pilot going over a cliff, who has not asked to be anywhere else). Not while the sub is held
  // at a depth, nor on the ground.
  autoWarp() {
    const s = this.sub, leg = this.phase === 'descent' ? 'down' : this.phase === 'ascent' && s.ascentWeights < 2 ? 'up' : null;
    if (!leg || s.hover || s.grounded || this.maxWarp() === 1) return 1;
    if (!this.pace[leg]) {
      const d = phys.depthOf(s), under = Number.isFinite(s.altitude) ? s.altitude : this.site.targetDepth - d;
      this.pace[leg] = leg === 'down' ? paceFor(under - CLOCK.real, CLOCK.sink) : paceFor(d - CLOCK.home, CLOCK.rise[s.ascentWeights]);
    }
    return this.pace[leg];
  }

  tasks() {
    const d = this.done, t = this.def;
    return [
      { text: 'Reach the seabed', done: d.bottom },
      { text: `Find ${t.label}`, done: d.found },
      { text: `Photograph ${t.label}`, done: d.target },
      { text: t.specialText, done: d.special },
      { text: 'Photograph three other kinds of animal', done: d.three },
      { text: 'Return to the surface', done: d.surface },
    ];
  }
  tally() { return `${this.shots} photograph${this.shots === 1 ? '' : 's'}, ${this.kinds.size} kind${this.kinds.size === 1 ? '' : 's'} of animal`; }
  workDone() { const d = this.done; return d.found && d.target && d.special && d.three; }

  onEvent(e) {
    const s = this.sub;
    if (e.type === 'vent') { if (this.phase === 'surface') { this.phase = 'descent'; this.say(SHIP, `${SHIP} copies. Otter is leaving the surface.`); } }
    else if (e.type === 'blow') this.say(SHIP, 'Tanks blowing. You will ride high on the surface.');
    else if (e.type === 'blowRefused') this.say(SHIP, 'Too deep to blow the tanks: the air cannot push the water out below 40 metres. Drop weights to come up.');
    else if (e.type === 'weight') {
      // (how the sub is left depends on how deep it is: the hull is squeezed less than the water, so without its weights
      // it is a little heavy near the surface and a little light below about 600 m, where it has to be driven down)
      if (e.kind === 'descent' && e.left === 0) this.say(SHIP, phys.netBuoyancyKg(s) < 0 ? 'Descent weights away. You are trimmed a little heavy, so you will settle slowly. Press H to hold your depth when you can see the bottom.'
        : 'Descent weights away. You are a little light this deep: hold F to drive down, and press H to hold your depth when you can see the bottom.');
      if (e.kind === 'ascent' && e.left === 1) this.say(SHIP, 'One ascent weight away. You are light now and coming up.');
    } else if (e.type === 'impact') {
      if (!(this.flags.hitT > s.t - 6)) this.say(SHIP, e.damage > 8 ? 'That was a hard knock, Otter. Watch your hull.' : 'Easy. You touched something.');
      this.flags.hitT = s.t;
    } else if (e.type === 'touchdown') { if (!this.flags.touch) { this.flags.touch = 1; this.say(null, 'Touchdown. The skids are on the mud.'); } }
    else if (e.type === 'hover' && e.auto) this.say(null, 'Depth hold is off, so the sub is free to rise.');
    else if (e.type === 'powerLost') this.say(SHIP, 'Otter, your battery is flat. The weights release by themselves when the power goes. You are coming home.');
  }

  update(dt, ctx) {
    const s = this.sub, hud = this.hud, d = phys.depthOf(s);
    this.gap -= dt;
    const l = this.queue.length && this.gap <= 0 ? nextLine(this.queue, d) : null;
    if (l) {
      hud.say(l.who, l.text);
      if (this.audio) this.audio.radio(!!l.who);
      this.gap = l.who ? 3.2 : 4.2;
    }
    this.cool = Math.max(0, this.cool - dt);

    if (this.phase === 'surface' && d > 4) this.phase = 'descent';
    if (this.phase === 'descent') {
      while (this.noteIndex < NOTES.length && d >= NOTES[this.noteIndex][0]) {
        if (NOTES[this.noteIndex][0] < this.site.targetDepth - 60) this.queue.push({ who: null, text: NOTES[this.noteIndex][1](d), by: NOTES[this.noteIndex][0] + NOTE_LATE });
        this.noteIndex++;
      }
      if (s.altitude < CLOCK.call && s.descentWeights > 0 && !this.flags.dropCall) {
        this.flags.dropCall = 1;
        this.say(SHIP, `Otter, the bottom is ${metres(s.altitude)} metres below you. Drop both descent weights now.`);
      }
      if (s.altitude < 40 && s.descentWeights === 0) { this.phase = 'bottom'; this.say(SHIP, `${SHIP} has you near the bottom. ${this.bearingLine()}`); }
      if (s.grounded) this.phase = 'bottom';
      // a descent that turns round (a weight dropped early, a flat battery, the tanks blown at 30 metres)
      // is an ascent, so the dive can still end at the surface
      else if (s.ascentWeights < 2 || (s.mbtTarget === 1 && d < 3 && s.maxDepth > 8)) { this.phase = 'ascent'; this.flags.ascentT = s.t; }
    }
    // Reaching the bottom and finding the target count whenever they happen, not only before the first
    // ascent weight goes: a weight dropped early must not leave those two tasks open for good.
    if (this.phase === 'bottom' || this.phase === 'ascent') {
      if (!this.done.bottom && s.altitude < 25) this.done.bottom = true;
      if (!this.done.found && s.altitude < 14 && this.bearing().range < this.targets.main.r + 9) {
        this.done.found = true;
        this.say(null, this.def.found);
        if (this.audio) this.audio.chime();
      }
      if (this.workDone() && !this.flags.homeCall) {
        this.flags.homeCall = 1;
        this.say(SHIP, s.ascentWeights === 2 ? 'Good work, Otter. That is everything we came for. Drop your ascent weights whenever you want to come home.'
          : 'Good work, Otter. That is everything we came for. Come on home.');
      }
    }
    if (this.phase === 'bottom') {
      this.downT += dt;
      // (low: the sub has been brought down to the seabed, or held over it. Till then the pilot is told how: see the hints)
      if (!this.flags.low && (this.atBottomStart || s.altitude < 5 || s.hover || s.grounded)) this.flags.low = 1;
      if (s.ascentWeights < 2 || (s.altitude > 150 && s.vy > 0.25)) { this.phase = 'ascent'; this.flags.ascentT = s.t; }
      if (s.battery / phys.SUB.batteryKWh < 0.2 && !this.flags.lowBatt) { this.flags.lowBatt = 1; this.say(SHIP, 'Battery is at 20 percent. Time to start your ascent.'); }
      // lamps off in the dark: tell them what to look for, once
      if (s.lights === 0 && d > 250) { this.lampsOffT += dt; if (this.lampsOffT > 4 && !this.flags.dark) { this.flags.dark = 1; this.say(null, 'Lamps off. Give your eyes a moment and watch for blue flashes: animals answering the sub as it brushes past them.'); } }
    }
    if (this.phase === 'ascent') {
      // the time home depends on how many weights have gone, so wait a moment for the second one
      if (!this.flags.etaCall && s.t - this.flags.ascentT > 6 && s.vy > 0.05 && d > 60) {
        this.flags.etaCall = 1;
        // (minutes of the dive's own time: with the dive running the clock they are not the pilot's, and are not said)
        const mins = Math.max(1, Math.round(d / (s.ascentWeights === 0 ? 32 : 16)));
        this.say(SHIP, ctx.auto ? `Otter is off the bottom, with ${metres(d)} metres to climb.` : `Otter is off the bottom. About ${mins} minutes to the surface at this rate.`);
      }
      if (d < 38 && s.mbtTarget !== 1 && !this.flags.blowCall) { this.flags.blowCall = 1; this.say(SHIP, 'Forty metres. You can blow the tanks now.'); }
      if (d < 1.6) {
        this.endT += dt;
        if (this.endT > 2.5) { this.phase = 'done'; this.done.surface = true; this.ended = true; this.say(SHIP, `${SHIP} has you in sight. Welcome back.`); }
      }
      if (s.altitude < 30 && s.vy < -0.1 && s.ascentWeights === 2) this.phase = 'bottom';
    }

    // what is under the cross-hairs
    this.aimT -= dt;
    if (this.aimT <= 0) {
      this.aimT = 0.16;
      const lit = flashFires(ctx.lampLevel, d);
      this.aim = lit && ctx.view === 'pilot' ? findSubject(ctx.camera, this.life, this.targets) : null;
      if (this.aim) hud.setAim(SPECIES[this.aim.id].name, aimLine(this.aim.d));
      else hud.setAim(null);
    }

    // one prompt at a time, for whatever matters most right now
    if (this.phase === 'surface') hud.setHint('V', 'vent the ballast tanks and dive');
    else if (this.phase === 'descent' && s.altitude < CLOCK.call && s.descentWeights > 0) hud.setHint('G', s.descentWeights === 2 ? 'drop a descent weight (press twice for both)' : 'drop the second descent weight');
    else if (this.phase === 'descent' && s.descentWeights === 0 && s.altitude > 12) hud.setHint('F', 'drive down to the seabed, then H to hold your depth');
    else if (this.phase === 'descent' && s.lights === 0 && d > 110) hud.setHint('L', 'switch on the lamps');
    else if (this.phase === 'ascent' && s.hover && d > 2) hud.setHint('H', 'let go of depth hold to carry on up');
    else if (this.phase === 'ascent' && s.ascentWeights === 1 && this.workDone() && d > 60 && !s.hover) hud.setHint('G', 'drop the second ascent weight to come up twice as fast');
    else if ((this.phase === 'descent' || this.phase === 'ascent') && ctx.auto && ctx.warp > 1) hud.setHint('T', `the clock is running ${ctx.warp} times fast: T or any flight key for the real pace`);
    else if ((this.phase === 'descent' || this.phase === 'ascent') && !ctx.auto && ctx.warp === 1 && this.maxWarp() > 1 && s.t > 14) hud.setHint('T', 'run the clock faster');
    // (the weights go this near the seabed that the dive is "at the bottom" as they do, with the last metres still to fly)
    else if (this.phase === 'bottom' && !this.flags.low && s.descentWeights === 0) hud.setHint('F', 'drive down to the seabed, then H to hold your depth');
    else if (this.phase === 'bottom' && this.workDone() && s.ascentWeights === 2) hud.setHint('G', 'drop an ascent weight and head for the surface');
    else if (this.phase === 'bottom' && !this.flags.flown && this.downT < 40) hud.setHint('W A S D', 'to fly, R and F for up and down, drag to look around');
    else if (this.phase === 'ascent' && d < 38 && s.mbtTarget !== 1) hud.setHint('B', 'blow the ballast tanks');
    else hud.setHint(null);
    if (Math.hypot(s.vx, s.vz) > 0.25) this.flags.flown = 1;

    hud.setTasks(this.site, this.tasks(), this.tally());
  }

  // Take a photograph. Returns the subject, or null if the strobe is still charging.
  shoot(ctx) {
    if (this.cool > 0) return undefined;
    this.cool = 1.1;
    const d = phys.depthOf(this.sub);
    const lit = flashFires(ctx.lampLevel, d);
    const hit = lit ? findSubject(ctx.camera, this.life, this.targets) : null;
    return hit || null;
  }

  // The camera fired, but neither it nor the window had a clear line to what was in the brackets.
  blocked() { this.hud.say(null, 'Something is in the way of the camera. Move the sub for a clear view.'); }

  // Called once the frame holding the photograph has been drawn.
  record(hit, thumb) {
    const d = phys.depthOf(this.sub);
    // a miss is not a photograph: it is not counted and does not push a real one out of the report
    if (!hit) { this.hud.say(null, this.sub.lights === 0 && d > FLASH.daylight ? 'Too dark for a photograph. Lamps are on L.' : 'Nothing in the frame. Get closer and put it in the middle of the window.'); return; }
    this.shots++;
    this.photos.push({ id: hit.id, thumb, depth: d, seenAt: depthToLog(hit.id, d, hit.y), t: this.sub.t });
    if (this.photos.length > 24) {
      // keep one picture of every kind: let go of the oldest that has a later picture of the same thing
      const ph = this.photos;
      let drop = ph.findIndex((a, i) => ph.some((b, j) => j > i && b.id === a.id));
      ph.splice(drop < 0 ? 0 : drop, 1);
    }
    const sp = SPECIES[hit.id];
    const fresh = !this.book.species[hit.id];
    const closeness = hit.d / Math.max(0.05, hit.r);
    const had = this.book.species[hit.id];
    if (!had || closeness < (had.closeness ?? 1e9)) {
      this.book.species[hit.id] = { thumb, site: this.site.id, depth: depthToLog(hit.id, d, hit.y), closeness, date: had ? had.date : new Date().toISOString().slice(0, 10) };
      saveLogbook(this.book);
    }
    if (fresh) this.newKinds.push(hit.id);
    const def = this.def, main = this.targets.main.id;
    if (hit.id === main) this.done.target = true;
    else if (hit.id !== 'mat' && hit.id !== 'seep' && hit.id !== 'wall' && hit.id !== 'container' && hit.id !== 'whale') this.kinds.add(hit.id);
    if (def.special.includes(hit.id)) this.done.special = true;
    let others = 0;
    for (const k of this.kinds) if (!def.special.includes(k)) others++;
    if (others >= 3) this.done.three = true;
    this.hud.toast({ title: sp.name, latin: sp.latin, fact: sp.fact, thumb, isNew: fresh });
    if (this.audio && fresh) this.audio.chime();
  }

  report(endedEarly) {
    const s = this.sub;
    const entry = {
      site: this.site.id, date: new Date().toISOString().slice(0, 10), maxDepth: Math.round(s.maxDepth), minutes: Math.round(s.t / 60),
      photos: this.shots, kinds: this.kinds.size, surfaced: this.done.surface, complete: this.workDone() && this.done.surface,
    };
    this.book.dives.push(entry);
    if (this.book.dives.length > 60) this.book.dives.shift();
    saveLogbook(this.book);
    return {
      site: this.site, entry, endedEarly, tasks: this.tasks(), photos: this.photos, newKinds: this.newKinds, kinds: [...this.kinds],
      log: s.log.slice(), floor: s.floor.slice(), duration: s.t, distance: s.distance, maxDepth: s.maxDepth, endDepth: phys.depthOf(s), hull: s.hull,
      batteryUsed: this.startBattery - s.battery, impacts: s.impacts,
    };
  }
}
