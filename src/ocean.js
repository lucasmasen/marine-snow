// Physical model of the water column in Monterey Bay.
// Pure functions, no rendering. Depth is metres below the surface (positive down).

export const G = 9.80665;          // m/s^2
export const ATM_BAR = 1.01325;    // one standard atmosphere in bar
export const LATITUDE = 36.7;      // degrees north, centre of the canyon

function lerpTable(table, x) {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    if (x <= table[i][0]) {
      const [x0, y0] = table[i - 1], [x1, y1] = table[i];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return table[table.length - 1][1];
}

// Typical profiles for Monterey Bay. Anchored to published values: 6.3 C and 34.25 at 500 m,
// 1.65-1.69 C and 97-110 umol/L oxygen at 2,891 m (Goffredi et al. 2004), oxygen minimum
// zone 600-1,000 m (NOAA sanctuary condition report). Values between anchors are interpolated.
const TEMPERATURE_C = [
  [0, 13.2], [20, 12.2], [50, 10.6], [100, 9.4], [200, 8.4], [300, 7.6], [500, 6.3],
  [700, 5.1], [1000, 3.9], [1500, 2.7], [2000, 2.1], [2500, 1.8], [2891, 1.67], [4000, 1.5],
];
const SALINITY_PSU = [
  [0, 33.4], [50, 33.6], [100, 33.8], [200, 34.05], [500, 34.2], [1000, 34.43],
  [1500, 34.55], [2000, 34.61], [3000, 34.67], [4000, 34.69],
];
// Dissolved oxygen in ml/L. The oxygen minimum zone sits roughly 500-1000 m down.
const OXYGEN_ML_L = [
  [0, 5.9], [50, 5.0], [100, 3.4], [200, 2.2], [400, 0.9], [600, 0.4], [750, 0.3],
  [1000, 0.5], [1500, 1.1], [2000, 1.7], [2891, 2.3], [4000, 3.0],
];

export const temperatureAt = (depth) => lerpTable(TEMPERATURE_C, Math.max(0, depth));
export const salinityAt = (depth) => lerpTable(SALINITY_PSU, Math.max(0, depth));
export const oxygenAt = (depth) => lerpTable(OXYGEN_ML_L, Math.max(0, depth));

// Gauge pressure in decibars from depth in metres (Saunders 1981, inverted).
export function gaugePressureDbar(depth, latDeg = LATITUDE) {
  const z = Math.max(0, depth);
  const s = Math.sin((latDeg * Math.PI) / 180);
  const c1 = (5.92 + 5.25 * s * s) * 1e-3;
  const c2 = 2.21e-6;
  const a = 1 - c1;
  return (a - Math.sqrt(a * a - 4 * c2 * z)) / (2 * c2);
}
export const gaugePressureBar = (depth) => gaugePressureDbar(depth) / 10;
export const absolutePressureBar = (depth) => gaugePressureBar(depth) + ATM_BAR;
export const BAR_TO_PSI = 14.5037738;

// Seawater density in kg/m^3 from the UNESCO 1983 equation of state (EOS-80).
// S practical salinity, T degrees C, p gauge pressure in bar.
export function seawaterDensity(S, T, pBar = 0) {
  const T2 = T * T, T3 = T2 * T, T4 = T3 * T, T5 = T4 * T;
  const S15 = S * Math.sqrt(S);
  const rhoW = 999.842594 + 6.793952e-2 * T - 9.095290e-3 * T2 + 1.001685e-4 * T3
    - 1.120083e-6 * T4 + 6.536332e-9 * T5;
  const rho0 = rhoW
    + (8.24493e-1 - 4.0899e-3 * T + 7.6438e-5 * T2 - 8.2467e-7 * T3 + 5.3875e-9 * T4) * S
    + (-5.72466e-3 + 1.0227e-4 * T - 1.6546e-6 * T2) * S15
    + 4.8314e-4 * S * S;
  if (pBar === 0) return rho0;
  const Kw = 19652.21 + 148.4206 * T - 2.327105 * T2 + 1.360477e-2 * T3 - 5.155288e-5 * T4;
  const K0 = Kw
    + (54.6746 - 0.603459 * T + 1.09987e-2 * T2 - 6.1670e-5 * T3) * S
    + (7.944e-2 + 1.6483e-2 * T - 5.3009e-4 * T2) * S15;
  const Aw = 3.239908 + 1.43713e-3 * T + 1.16092e-4 * T2 - 5.77905e-7 * T3;
  const A = Aw + (2.2838e-3 - 1.0981e-5 * T - 1.6078e-6 * T2) * S + 1.91075e-4 * S15;
  const Bw = 8.50935e-5 - 6.12293e-6 * T + 5.2787e-8 * T2;
  const B = Bw + (-9.9348e-7 + 2.0816e-8 * T + 9.1697e-10 * T2) * S;
  const K = K0 + A * pBar + B * pBar * pBar;
  return rho0 / (1 - pBar / K);
}

// In-situ density of the water around the sub at a given depth.
export function densityAt(depth) {
  return seawaterDensity(salinityAt(depth), temperatureAt(depth), gaugePressureBar(depth));
}

// Speed of sound in seawater, m/s (Mackenzie 1981, nine-term equation).
export function soundSpeed(T, S, D) {
  return 1448.96 + 4.591 * T - 5.304e-2 * T * T + 2.374e-4 * T * T * T
    + 1.340 * (S - 35) + 1.630e-2 * D + 1.675e-7 * D * D
    - 1.025e-2 * T * (S - 35) - 7.139e-13 * T * D * D * D;
}
export function soundSpeedAt(depth) {
  return soundSpeed(temperatureAt(depth), salinityAt(depth), Math.max(0, depth));
}

// ---- Light ------------------------------------------------------------------------------
// Downwelling sunlight fades exponentially. Coastal Monterey water is green and murky near
// the surface (plankton), then clearer and bluer below the mixed layer.
// Units: kilolux-ish linear RGB. Values are per-channel diffuse attenuation, 1/m.
export const SURFACE_LAYER_M = 40;
export const KD_SURFACE = [0.42, 0.105, 0.138];
export const KD_DEEP = [0.38, 0.052, 0.040];
export const SUN_E0 = [78, 80, 74];   // just below the surface, midday

export function downwellingAt(depth, out = [0, 0, 0]) {
  const z = Math.max(0, depth);
  const zs = Math.min(z, SURFACE_LAYER_M), zd = Math.max(0, z - SURFACE_LAYER_M);
  for (let i = 0; i < 3; i++) out[i] = SUN_E0[i] * Math.exp(-KD_SURFACE[i] * zs - KD_DEEP[i] * zd);
  return out;
}

// Fraction of surface light left at a depth (blue-green peak channel).
export function lightFractionAt(depth) {
  const e = downwellingAt(depth);
  return Math.max(e[1] / SUN_E0[1], e[2] / SUN_E0[2]);
}

// ---- The eye ----------------------------------------------------------------------------
// Sight settles toward the light it is living in, and a camera's white balance does the same: a
// diver in green water stops seeing green on everything. This is the von Kries rule, worked on
// the eye's three cone signals rather than on screen colours, because light that is "all green"
// to a screen still reaches the long-wave cones. Each cone signal is turned up or down until the
// ambient light `white` (linear sRGB) would look neutral; `degree` says how far along that road
// to go (0 = not at all, 1 = all the way). Returns a 3x3 matrix, row by row, that multiplies
// linear sRGB. The ambient light keeps its brightness: it only moves toward grey.
const mul3 = (a, b) => {
  const o = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  return o;
};
const inv3 = (m) => {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v / det);
};
const RGB_XYZ = [0.4124564, 0.3575761, 0.1804375, 0.2126729, 0.7151522, 0.0721750, 0.0193339, 0.1191920, 0.9503041];
const XYZ_LMS = [0.4002, 0.7076, -0.0808, -0.2263, 1.1653, 0.0457, 0, 0, 0.9182];   // Hunt-Pointer-Estevez, daylight white = (1,1,1)
const RGB_LMS = mul3(XYZ_LMS, RGB_XYZ), LMS_RGB = inv3(RGB_LMS);
const MAX_CONE_GAIN = 12;

export function adaptationMatrix(white, degree, out = new Array(9)) {
  const Y = RGB_XYZ[3] * white[0] + RGB_XYZ[4] * white[1] + RGB_XYZ[5] * white[2];
  if (!(degree > 0) || !(Y > 0)) {
    for (let i = 0; i < 9; i++) out[i] = i % 4 === 0 ? 1 : 0;
    return out;
  }
  const D = Math.min(1, degree);
  const scaled = RGB_LMS.slice();
  for (let r = 0; r < 3; r++) {
    const cone = RGB_LMS[r * 3] * white[0] + RGB_LMS[r * 3 + 1] * white[1] + RGB_LMS[r * 3 + 2] * white[2];
    const gain = 1 + D * (Y / Math.max(cone, Y / MAX_CONE_GAIN) - 1);
    for (let c = 0; c < 3; c++) scaled[r * 3 + c] *= gain;
  }
  const m = mul3(LMS_RGB, scaled);
  for (let i = 0; i < 9; i++) out[i] = m[i];
  return out;
}

// The colour of white lamp light once the water has had `path` metres of it (out to the scene and
// back). Which path? The one that leaves the share of red the picture shows: redShare is
// r / (r + g + b) over the lit part of the frame. A picture with as much red in it as white light
// has, or more (a red animal filling the frame, the yellow sample box), gives no path at all and
// plain white. So only the water can pull this white, and only toward its own blue-green: the
// eye's adaptation (main.js) can never be dragged off by the colour of one thing in view.
const MAX_LAMP_PATH = 16;
// How far sight goes toward that colour (0 = not at all, 1 = until lamp-lit mud is plain grey). Nine
// tenths: a crew that has spent hours under the same lamps, and a camera balanced for them, have all
// but stopped seeing the water's colour on what is near. The last tenth is the faint blue-green that
// film from these depths keeps, and it grows with distance, since only one distance can be balanced.
// (At six tenths the whale's bones, three metres off, were mint green, and the pale mud beside them
// the blue-green of a swimming pool: a tint laid over the whole picture. Bone is cream and mud is grey.)
export const LAMP_ADAPT = 0.9;
export function lampWhite(redShare, a, out = [1, 1, 1]) {
  const share = (L) => {
    const r = Math.exp(-a[0] * L), g = Math.exp(-a[1] * L), b = Math.exp(-a[2] * L);
    return r / (r + g + b);
  };
  let L = 0;
  if (redShare < 1 / 3) {
    let lo = 0, hi = MAX_LAMP_PATH;
    if (redShare > share(hi)) {
      for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (share(mid) > redShare) lo = mid; else hi = mid; }
    }
    L = hi;
  }
  for (let i = 0; i < 3; i++) out[i] = Math.exp(-a[i] * L);
  return out;
}

// Inherent optical properties used by the renderer: absorption a (rgb) and scattering b.
// altitude = metres above the seabed (a thin murky layer hugs the bottom).
// Red, 0.36 per metre, looks high next to pure water at the wavelength of a screen's red (0.26 at
// 611 nm; Pope and Fry, Applied Optics 36, 8710, 1997), but it is right for what a screen shows.
// Worked wavelength by wavelength (pure water plus a little dissolved matter, the CIE 1931
// observer), white light keeps 0.62, 0.37, 0.21 and 0.09 of its red-to-green balance after 2, 4, 6
// and 8 m, and past 10 m the colour is a blue-green no screen can reach. These three bands give
// 0.56, 0.31, 0.17 and 0.10. With 0.26 it would be 0.68, 0.46, 0.32, 0.22: far too much red.
export function waterOptics(depth, altitude = 1e9) {
  const surf = Math.max(0, 1 - Math.max(0, depth) / 70);      // productive surface layer
  const near = Math.max(0, 1 - Math.max(0, altitude) / 14);   // bottom nepheloid layer
  const a = [
    0.36 + 0.08 * surf,
    0.062 + 0.045 * surf + 0.006 * near,
    0.034 + 0.105 * surf + 0.010 * near,
  ];
  const b = 0.015 + 0.07 * surf * surf + 0.011 * near;
  return { a, b, c: [a[0] + b, a[1] + b, a[2] + b] };
}

// All the water between a depth and the surface, averaged: how fast daylight fades in it (k, per
// metre, rgb) and how fast a narrow beam does (c). The surface is seen through every metre of that
// water, the murky green top layer included, and not only through the clear water at the eye.
const _colE = [0, 0, 0];
export function columnAbove(depth, out = { k: [0, 0, 0], c: [0, 0, 0] }) {
  const z = Math.max(0.5, depth), E = downwellingAt(z, _colE), N = 24;
  for (let i = 0; i < 3; i++) { out.k[i] = Math.log(SUN_E0[i] / E[i]) / z; out.c[i] = 0; }
  for (let j = 0; j < N; j++) {
    const c = waterOptics(((j + 0.5) / N) * z).c;
    for (let i = 0; i < 3; i++) out.c[i] += c[i] / N;
  }
  return out;
}

export const ZONES = [
  { name: 'Sunlight zone', top: 0, bottom: 200 },
  { name: 'Twilight zone', top: 200, bottom: 1000 },
  { name: 'Midnight zone', top: 1000, bottom: 4000 },
  { name: 'Abyssal zone', top: 4000, bottom: 6000 },
];
export function zoneAt(depth) {
  for (const z of ZONES) if (depth < z.bottom) return z;
  return ZONES[ZONES.length - 1];
}
