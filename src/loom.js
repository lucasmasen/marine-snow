// What the flash brings: at some of the stops in open water, as the light of the picture dies away, something big comes
// out of the dark behind the animal it was taken of, swims round it close by, and goes.
//
// Who: one that lives at that depth (the bands of rush.js) and is not in the fall just done or the one to come.
import { PASSERS } from './rush.js';

export const LOOM = {
  share: 0.6,        // of the stops that could have one, how many do
  after: 0.15,       // s: from the shutter till it is on its way
  haste: 1.35,       // how much faster than in a fall a giant swims by, and
  top: 4.6,          // m/s: the fastest that anything goes by
  small: [2.8, 4.2], // m/s: and what is not as long as a whale, past a narrow window and past a wide one: time to touch it
  calm: 0.6,         // the share of that speed for a player who has asked for less motion
  round: 13,         // m: how wide a turn it makes about the window: out of the dark, and off into it, and
  wide: 40,          // by daylight, where it has to come from outside the window
  clear: 1.1,        // m: water left between it and the animal in front of it
  near: 0.8,         // how near a giant comes, on how near it comes in a fall
  murk: 10.5,        // m: below the daylight it sets out from as near as this, all but unseen, and comes in
  rush: 0.6,         // so much faster than it goes by
  gone: 5.5,         // m: and once the sub has fallen on, only what is this close
  lit: 6.5, side: 4.5,      // m: how far off one going straight away can still be made out, and how much further a whale seen from the side (less for what is smaller)
  haze: 34,          // m: nor, by daylight, than this
  dark: 12,          // m: below the daylight nothing is seen from further off than this
  daylight: 200,     // m
  most: 3,           // of a pod
  big: 5,            // m: longer than this it is worth more than any other
};

// Can one of these come by at a stop so deep? (not what hangs in the water, fishes with a light, or is kept for the end; nor the blue whale, which has a fall to itself)
export const looms = (id, depth, table = PASSERS) => {
  const d = table[id];
  return id !== 'blue' && !d.feeds && (d.form === 'giant' || d.form === 'escort') && !d.hang && !d.lure && !d.level && !d.last && depth > d.band[0] + 4 && depth < d.band[1] - 4;
};

// stops, falls and passing as drop.js has them (stop i is where fall i ends). Gives back { stop: id }.
export function planLooms({ stops, falls, passing, seen = {}, visitor = null, calm = false, rand = Math.random }) {
  const out = {}, used = {}, sent = new Set(), heard = falls.some((f) => f.hunt);
  for (const l of passing) for (const e of l) used[e.id] = (used[e.id] || 0) + 1;
  const fits = (i) => {
    const st = stops[i], next = (l) => (l || []).map((e) => e.id);
    if (!st || (st.kind !== 'swim' && st.kind !== 'school')) return [];
    const near = [...next(passing[i]), ...next(passing[i + 1])];
    return Object.keys(PASSERS).filter((id) => looms(id, st.depth) && !near.includes(id) && !sent.has(id) && !(heard && id === 'sperm'));
  };
  const could = stops.map((_, i) => i).filter((i) => fits(i).length);
  for (let i = could.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [could[i], could[j]] = [could[j], could[i]]; }
  // (where a whale could come, one does: those stops are filled first)
  const big = (i) => fits(i).some((id) => PASSERS[id].len > LOOM.big); could.sort((a, b) => big(b) - big(a));
  let left = calm ? Math.min(1, could.length) : Math.ceil(could.length * LOOM.share);
  for (const i of could) {
    if (!left || !fits(i).length) continue;      // (each kind once: it is a surprise)
    // a whale before all else, then one not met on this dive yet, then one not in the logbook; and what ends the dive only
    // for want of another
    const cost = (id) => (PASSERS[id].len > LOOM.big ? 0 : 5) + (used[id] || 0) * 2 + (seen[id] ? 1 : 0) + (id === visitor ? 6 : 0) + rand() * 0.9;
    const id = fits(i).map((q) => [cost(q), q]).sort((a, b) => a[0] - b[0])[0][1];
    out[i] = id; sent.add(id); left--;
  }
  return out;
}

// Where it is on its turn, in the window's own frame (across, up, out behind: the pilot looks along -z). a: how far
// round (rad), 0 where it is nearest. It swims the way its body lies.
// R: how wide the turn is (m).
export const turnAt = (a, side, out, R, o) => { o.x = side * R * Math.sin(a); o.z = -(out + R * (1 - Math.cos(a))); o.h = Math.atan2(side * Math.cos(a), Math.sin(a)); return o; };
