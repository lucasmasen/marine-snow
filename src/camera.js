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
export const FLASH = { light: 2.4, reach: 7, expose: 1, stop: 0.6, open: 3, boost: 2, hot: 0.36 };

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
export function flashFor(eye, far, back, loss) {
  const expose = Math.min(FLASH.expose * FLASH.open, eye * FLASH.stop);
  const f = Math.min(FLASH.reach, far), b = Math.min(FLASH.reach, back);
  return { expose, power: FLASH.light * Math.min(FLASH.boost, FLASH.expose / expose) * f * f * Math.exp(loss * (f + b)) };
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
