// How far through a fall the sub is, a fraction `u` of the way through its time: away gently, fast in
// the middle, and settling at the end (its speed is nothing at both ends).
export const ease = (u) => { const t = Math.min(1, Math.max(0, u)); return t * t * t * (t * (6 * t - 15) + 10); };
