// Where the outside camera may go, and how the still camera exposes a photograph.

// How high or low the outside camera swings round the sub, in radians above level. It is asked for `want`,
// and gets as much of that as there is water for: the camera stays `dist` metres off the sub, 0.5 m or
// more under the surface, and 0.6 m or more over the seabed the sub is above. (It used to swing the whole
// way and then be pushed flat against the surface or the mud over the same spot, which near either one
// brought it in until the hull filled the picture.) Heights are y, with the surface at 0.
export function orbitElevation(want, subY, groundY, dist) {
  const reach = (y) => Math.asin(Math.max(-1, Math.min(1, (y - 0.3 - subY) / dist)));      // the camera rides 0.3 m above the sub's own height
  const up = reach(-0.5), down = Math.min(reach(groundY + 0.6), up);
  return Math.max(down, Math.min(want, up));
}

// How far the eye opens up with the lamps on, as the most the exposure may be at full lamps. At half the
// lamps it may be twice that, and with them off there is no limit to speak of.
//   seat:    The lamps light a pool some ten metres across, and past it the sea is black. An eye that opened
//            further (it went to 30) turned the faint glow of the beams in empty water into a grey fog over
//            half the view, and lit the mud twenty metres off like a car park.
//   outside: The outside camera in open water. It is not behind the lamps looking into their pool: from
//            astern the glow of the beams is all there is to see, and held to the seat's limit the picture
//            was black from edge to edge. It opens up until the glow shows and the sub is a shape against it.
//   pool:    Metres. With ground this near for the lamps to light, the outside camera is held to the seat's
//            limit again: opened up over a lit seabed it burned the pool out to white, the hull with it, and
//            showed a canyon wall twenty metres off from end to end. Between here and the ground the limit
//            follows the light the ground throws back, which is what falls on the hull.
export const EYE = { seat: 14, outside: 110, pool: 14 };

// `reach` is how far the nearest ground the lamps can light is from the sub, in metres: see litReach.
// The seat's limit takes no account of it.
export function eyeLimit(view, lampLevel, reach = Infinity) {
  if (!(lampLevel > 0.02)) return 9000;
  if (view === 'pilot') return Math.min(9000, EYE.seat / lampLevel);
  const near = Math.max(0, 1 - Math.max(0, reach) / EYE.pool);
  return Math.min(9000, 1 / (near / EYE.seat + (1 - near) / EYE.outside) / lampLevel);
}

// How far the nearest ground the lamps can light is from the sub, in metres: the seabed straight below, and
// whatever rises ahead of the bow and to either side of it, as far round as the floods spread. A wall astern
// is not counted: no lamp points at it. `heightAt(x, z)` is the height of the ground; the sub is at (x, y, z)
// and its bow points along (sin yaw, -cos yaw). Past `far` metres the answer is no use to anyone, and the
// search stops there.
export function litReach(heightAt, x, y, z, yaw, far = EYE.pool) {
  let least = Math.max(0, y - heightAt(x, z));
  for (let off = -1; off <= 1; off += 0.5) {             // radians off the bow: the floods are that wide
    const dx = Math.sin(yaw + off), dz = -Math.cos(yaw + off);
    for (let d = far / 4; d <= far + 1e-6; d += far / 4) {
      const drop = Math.max(0, y - heightAt(x + dx * d, z + dz * d));
      least = Math.min(least, Math.hypot(d, drop));
    }
  }
  return least;
}

// The lit water as a light on what is near it. The beams light the water ahead of the lamps, and that water
// lights the hull in turn: a little, but in open water there is nothing else. `glow` is what a face would get
// from water lit all round it, at full lamps, in the lamps' own units. The rest are shares of it, rough ones,
// set from where the lit water lies and then by eye against the outside camera:
//   ahead, astern: a soft light from where the lit water is. A face looking straight into it gets `ahead`,
//                  one looking straight away gets `astern` (only light that has scattered twice), and a
//                  flank, which sees the outer edge of the beams, gets half way between: about a third.
//   bow:           on top of that, for faces looking into it, since they are also the ones close to the lamps
//   dip:           how far below level the middle of the lit water lies, as a slope
// (It used to be `glow` from straight above and below. In open water the stern was then lit as brightly as
// the bow, by nothing, and from astern the sub looked floodlit from the camera.) These are lights on the
// whole scene, so the seabed and the animals take them too, and take them as if they stood where the sub
// does. That is wrong for anything far off, but it is a hundredth of what the lamps themselves give.
export const HAZE = { glow: 0.006, ahead: 0.56, astern: 0.03, bow: 0.8, dip: 0.35 };

// The share of `glow` a face of the sub gets, by the way it looks: (nx, ny, nz) is its unit normal in the
// sub's own frame, x to starboard, y up, z aft. This is the sum of the two lights main.js builds from HAZE.
export function hazeShare(nx, ny, nz) {
  const c = (-nz - ny * HAZE.dip) / Math.hypot(1, HAZE.dip);      // cosine between the face and the way to the lit water
  return HAZE.astern + (HAZE.ahead - HAZE.astern) * (0.5 + 0.5 * c) + HAZE.bow * Math.max(0, c);
}

// The still camera's flash. Under the lamps it fires with every photograph, and it meters the way a camera's
// own flash does: the further off the subject, the harder it fires, so that the same light comes back to the
// lens from a crab at one metre and from a fish at five. Past its reach it is at full power, and what is
// further off falls away into the dark.
//   light:  what a subject is given, in the lamps' own units (kilocandela) at one metre
//   reach:  metres, as far as full power can give it that
//   expose: the exposure that goes with that light
//   stop:   the exposure without a flash, against what the pilot's eye has settled on
//   open:   how far past `expose` the camera opens up when it would have been wider than that without one
//   boost:  how far past `light` the flash can fire when the camera is stopped down below `expose`
//   hot:    the brightest a subject may come out, as the camera's meter reads it
//   sync:   the least of the daylight the shutter lets in when it is at its quickest (the flash is over before
//           any shutter closes, so a quick one costs it nothing)
//   daylight: m: above this there is daylight to frame a picture by, and the flash fires without the lamps
export const FLASH = { light: 2.4, reach: 7, expose: 1, stop: 0.6, open: 3, boost: 2, hot: 0.36, sync: 0.3, daylight: 90 };

// The exposure and the flash power for one photograph. `eye` is the exposure the pilot's eye has settled on,
// `far` the metres from the flash to the subject, `back` from the subject to the lens, and `loss` what the
// water takes from light per metre. The exposure is what the camera would have used without a flash, up to
// `open`: so a subject the flash cannot reach, behind the sub's own arm say, comes out as it did before there
// was a flash, and a picture in daylight near the surface is exposed for the daylight and not burnt out.
// The flash makes up the difference from the exposure it is rated for, firing weaker when the camera is
// wide open and harder, as far as `boost`, when it is stopped down: in the dark what it adds to the picture
// is the same either way, and in daylight it is a touch of fill. (The picture used to take the eye's
// exposure and nothing else, and the eye sets that by the bright pool under the spot lamp. Anything outside
// the pool was a shape in the dark.)
// `day` is the daylight falling on the subject, in the flash's own units, where there is any. A flash is over
// before a shutter can close, so a quick shutter keeps out daylight and none of the flash: the more the
// daylight outweighs what the flash can put on the subject, the quicker the shutter, as far as `sync`. That is
// what picks a jellyfish near the surface out of the water behind it: on the glass the two are one bright
// green. It does not give the animal its colours back. The flash is white when it leaves, but it goes three
// metres out and three back, and green water has most of its red by then. (Given in the one exposure the
// renderer has: the picture is stopped down by the shutter's share and the flash fired harder by as much,
// which comes to the same picture. Further down, where the eye has opened far past what the camera can, the
// sea behind a flash picture goes dark as it does in the deep. That is the camera's limit, not the shutter.)
export function flashFor(eye, far, back, loss, day = 0) {
  const open = Math.min(FLASH.expose * FLASH.open, eye * FLASH.stop);
  const fill = FLASH.light * Math.min(FLASH.boost, FLASH.expose / open);      // the flash's light on the subject
  const shut = 1 - (1 - FLASH.sync) * Math.min(1, day / fill);
  const f = Math.min(FLASH.reach, far), b = Math.min(FLASH.reach, back);
  return { expose: open * shut, power: (fill / shut) * f * f * Math.exp(loss * (f + b)) };
}

// Daylight, to the camera: above this the flash works against the sun, below it everything is as it is in the dark.
export const inDaylight = (depth) => depth < FLASH.daylight;
// Does the flash fire? By the lamps it always has. It fires in daylight too: the lamps are off there because
// the eye does not need them, but the camera does. Only in the dark with the lamps put out does it keep still:
// the pilot has done that to see an animal by its own light, and a flash would be the end of that.
export const flashFires = (lampLevel, depth) => lampLevel > 0.15 || inDaylight(depth);

// May the window go white again? Never more than three times in any second, whatever is tapped: two winks for what
// is going past, which leaves one for the animal at the stop. times: when the last ones were (ms), kept up here.
export function flashDue(times, now, wink = false) {
  while (times.length && now - times[0] >= 1000) times.shift();
  if (times.length >= (wink ? 2 : 3)) return false;
  times.push(now); return true;
}

// Can the outside camera take it? ahead, up: where the subject is from that camera, as cosines against the
// sub's bow and against straight up. Within 60 degrees of dead ahead it is clear of the frame and the lamps;
// steeply down it is clear of them further round, as long as it looks out past the front of the basket and
// not across it. In daylight, not high above either: the camera sits low, beside the basket, and what swims in
// daylight is a sea nettle, with two metres of arms and tentacles hanging from its bell. From thirty degrees
// or more underneath, the bell came out as a pale ring at the top of a curtain. That picture is the pilot's,
// through the window. In the dark (`dark`) there is no such limit, and never was: what is met there is
// compact, and seen from below by flash on black water it is the better picture than the window's, through
// the lamps' own haze. (The limit was on in the dark for a day. A giant larvacean that had drifted up while
// its visitor watched, and a helmet jelly a little over the eye line, came out grey.)
export const STILL_UP = 0.5;
export const stillSees = (ahead, up, dark = false) => (dark || up < STILL_UP) && (ahead > 0.5 || (ahead > 0.2 && up < -0.5));

// Where a picture through the window is cut from, along one side of the window. `at`: where the subject is
// (pixels along the window); `full`: the window; `crop`: how much of the window the frame takes in; `share`:
// how much of the frame, about its middle, is kept as the picture (a tall window keeps a wide strip across the
// middle of a tall frame). Gives where the frame starts. The subject goes in the middle if the picture can stay
// inside the window with it there, and the picture is slid along to the window's edge if not: it never shows
// what the window does not. The frame itself may hang over the edge, since what hangs over is cut off. (The
// whole frame used to be kept inside. In a tall window that left an animal in the top third of the glass
// above the top of its own photograph.) A frame wider than the window is not slid at all.
export function frameStart(at, full, crop, share = 1) {
  const start = at - crop / 2;
  if (crop > full) return start;
  const over = (crop * (1 - share)) / 2;
  return Math.max(0 - over, Math.min(full - crop + over, start));
}

// How many of its own pixels the picture is drawn with for each pixel of the page (CSS pixel). Never more than
// the screen has (`dpr`), nor than `most` (sharper than that is not seen through this water), and never more
// pixels in all than `budget`: what a frame costs to draw goes up with the pixels in it (measured on an M4 Pro,
// 12/28/2026: about 3 ms and another 1.45 ms for every million), so a big window used to cost several times a
// small one, and a 1440p monitor kept that machine's graphics chip busy nine tenths of the time. `scale` is what
// the page then gives up when frames still run slow (main.js).
export const PIXELS = 1.6e6;
export function drawRatio(cssW, cssH, dpr, most, scale = 1, budget = PIXELS) {
  const fit = Math.sqrt(budget / Math.max(1, cssW * cssH));
  return Math.min(dpr || 1, most, fit) * scale;
}

// A big animal's picture is taken through the window, and the sub's own sample basket is in the window's lower
// part. Where the picture's middle goes, along the window's height (pixels, counted down), so the basket is
// kept out of it: `at` is where the subject is, `half` half the picture's height, `top` where the top of the
// basket is on the glass (Infinity when it is not under the picture). The picture is slid up until its lower
// edge is at the basket's top, but never so far that the subject is more than `keep` of the way from the
// picture's middle to its edge: the subject stays in its own photograph. A subject that is not above the
// basket's top is left alone: sliding up from there would only bring more of the basket in.
export const GEAR_KEEP = 0.8;
export function frameClear(at, half, top, keep = GEAR_KEEP) {
  return at >= top ? at : Math.min(at, Math.max(top - half, at - half * keep));
}

// After the flash the camera meters its own picture on the subject, and stops down for one that came out too
// bright: a white anemone on pale mud, or a subject the lamps were already full on. `lum` is what the meter
// read at the middle of the picture, before exposure. Gives what to divide the exposure by: 1 leaves it be,
// and it will not take off more than a stop. It never opens up on a reading. A jelly is a few bright threads
// on black water, the meter reads it as nearly nothing, and opening up for that would burn it out.
export function flashStop(lum, expose) {
  const over = (lum * expose) / FLASH.hot;
  return over > 1.08 ? Math.min(over, 2) : 1;
}

// What a print is aimed at and how much it takes in, for a thing found (mission.js findSubject, drop.js heroHit)
// and its kind's own [lift, share] (main.js STILL): [x, y, z, radius]. A thing listed with its own size is framed
// by that, its radius being the room given to aim at it; and where it says where its middle is, the print is
// aimed there and not lifted from the spot it is listed at.
export function printAim(hit, lift = 0, share = 1, out = [0, 0, 0, 0]) {
  const real = hit.size || hit.r, mid = hit.mid;
  out[0] = mid ? mid[0] : hit.x; out[1] = mid ? mid[1] : hit.y + real * lift; out[2] = mid ? mid[2] : hit.z;
  out[3] = real * share;
  return out;
}

// How far the picture turns for a pixel of the thumb's drag (radians), through a lens of `fov` degrees in a
// window whose own is `base`: by as much of the window whatever the lens, so closed down it turns less.
export const PEEK = 0.003;
export const peekTurn = (fov, base) => PEEK * Math.min(1, fov / base);
