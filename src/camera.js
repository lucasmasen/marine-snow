// Where the outside camera may go.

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
